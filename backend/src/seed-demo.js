// Fills a LOCAL database with sample people, plans and transactions so every screen has something to show.
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { db, migrate, one } from './db.js';
import * as funds from './funds.js';
import { getSite, saveSite } from './site.js';

if (config.production || config.databaseUrl) {
  console.error('Sample data is only for the embedded local database. Unset DATABASE_URL and NODE_ENV to use it.');
  process.exit(1);
}
await migrate();
if (await one(db, 'SELECT 1 FROM users LIMIT 1')) {
  console.error('The local database already has data. Delete the backend/.data folder to start again.');
  process.exit(1);
}

const DEMO_PASSWORD = 'demo-password-1';
const hash = await hashPassword(DEMO_PASSWORD);
const addUser = (email, name, role, kyc = 'none', country = 'Nigeria') => one(db,
  `INSERT INTO users (email, password_hash, full_name, role, kyc_status, country, phone, email_verified_at, terms_accepted_at, email_notifications) VALUES ($1,$2,$3,$4,$5,$6,'+000 000 0000',now(),now(),false) RETURNING *`,
  [email, hash, name, role, kyc, country]);

const admin = await addUser('admin@demo.local', 'Demo Admin', 'super_admin');
await addUser('finance@demo.local', 'Demo Finance', 'finance');
const customer = await addUser('customer@demo.local', 'Demo Customer', 'customer', 'approved');
const others = [];
for (const [i, [name, kyc, country]] of [['Sample Person A', 'approved', 'Ghana'], ['Sample Person B', 'approved', 'Nigeria'], ['Sample Person C', 'approved', 'Kenya'], ['Sample Person D', 'none', 'Nigeria'], ['Sample Person E', 'none', 'South Africa']].entries()) {
  others.push(await addUser(`sample${i + 1}@demo.local`, name, 'customer', kyc, country));
}

const req = { user: admin, ip: '127.0.0.1' };
await saveSite(db, 'settings', { ...(await getSite(db, 'settings')), accepting_funds: true });

const risk = 'Crypto prices can fall sharply in a short time. You may get back less than you invest, or nothing.';
const addPlan = (name, summary, description, min, max, days, model, bps, level) => one(db,
  `INSERT INTO plans (name, summary, description, min_cents, max_cents, duration_days, return_model, return_bps, risk_level, risk_note, terms, is_active, is_visible) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,true) RETURNING *`,
  [name, summary, description, min * 100, max * 100, days, model, bps, level, risk,
    model === 'fixed' ? `The rate applies to the full term and is paid with the principal when the plan is settled. Payment depends on the platform meeting its obligations and is not insured. Principal is committed for ${days} days.` : `Actual results are recorded during or at the end of the term and may be higher or lower than the target, including losses. Principal is committed for ${days} days and returned, less any losses, at settlement.`]);
const short = await addPlan('Stablecoin 30', 'A short plan held in dollar-pegged stablecoins.', 'Funds are held in major dollar-pegged stablecoins for a 30-day term. Stablecoins aim to track the US dollar but can lose their peg.', 100, 5000, 30, 'fixed', 40, 'medium');
const mid = await addPlan('Bitcoin 90', 'Bitcoin exposure over one quarter.', 'A 90-day plan that follows the price of Bitcoin. The result depends on the market over the term.', 250, 25000, 90, 'variable', 400, 'high');
const long = await addPlan('Digital Basket 180', 'A spread of large crypto assets over six months.', 'A 180-day plan spread across several large crypto assets by market value, rebalanced monthly.', 500, 50000, 180, 'variable', 900, 'high');

const bank = await one(db, `INSERT INTO payment_methods (kind, name, currency, units_per_usd, bank_name, account_name, account_number, instructions, is_active) VALUES ('bank','Bank transfer','USD',1,'Demo Bank','Demo account, do not pay','0000000000','Use your deposit reference as the payment description. This is sample data: do not send money.',true) RETURNING *`);
const btc = await one(db, `INSERT INTO payment_methods (kind, name, currency, network, address, instructions, is_active) VALUES ('crypto','Bitcoin','BTC','bitcoin','demo-address-do-not-send-funds','Send only BTC on the Bitcoin network. This is sample data: do not send money.',true) RETURNING *`);

const backdate = []; // [table-agnostic user id, days ago] applied at the end
let n = 0;
async function deposit(user, dollars, daysAgo) {
  const d = await db.tx((c) => funds.createDeposit(c, user, { method_id: bank.id, amount_cents: dollars * 100 }));
  const f = await one(db, `INSERT INTO files (owner_id, purpose, mime, size, storage_key) VALUES ($1,'receipt','image/png',0,$2) RETURNING id`, [user.id, `demo-${++n}`]);
  await db.tx((c) => funds.submitDeposit(c, user, d.id, { receiptId: f.id, note: null }));
  await db.query('DELETE FROM risk_flags WHERE source_id=$1', [d.id]);
  await db.tx((c) => funds.approveDeposit(c, req, d.id, { payment_reference: `DEMO-${n}`, credited_cents: dollars * 100 }));
  backdate.push([d.reference, daysAgo, 'deposits', d.id]);
}
async function invest(user, plan, dollars, daysAgo, results = []) {
  const { investment: i } = await db.tx((c) => funds.createInvestment(c, user, { plan_id: plan.id, amount_cents: dollars * 100, funding: 'balance' }));
  await db.tx((c) => funds.approveInvestment(c, req, i.id));
  for (const [amount, basis] of results) await db.tx((c) => funds.recordReturn(c, req, i.id, { amount_cents: amount * 100, basis, request_key: crypto.randomUUID() }));
  await db.query(`UPDATE investments SET created_at=now()-make_interval(days=>$2), starts_at=now()-make_interval(days=>$2), matures_at=now()-make_interval(days=>$2)+make_interval(days=>$3) WHERE id=$1`, [i.id, daysAgo, plan.duration_days]);
  if (daysAgo > plan.duration_days) {
    await funds.runInvestments(db);
    if (plan.return_model === 'variable') await db.tx((c) => funds.settleInvestment(c, req, i.id));
    await db.tx((c) => funds.endInvestment(c, user, i.id));
    await db.query(`UPDATE investments SET completed_at=matures_at WHERE id=$1`, [i.id]);
  }
  backdate.push([i.reference, daysAgo, 'investments', i.id, plan.duration_days]);
}

await deposit(customer, 4000, 320);
await invest(customer, mid, 2500, 310, [[118, 'Sample result: position closed above entry price']]);
await deposit(customer, 3500, 205);
await invest(customer, long, 3000, 195, [[-140, 'Sample result: basket value fell during the period']]);
await deposit(customer, 2500, 70);
await invest(customer, long, 4000, 62);
await invest(customer, short, 1200, 12);
const amounts = [[1800, 290], [5200, 240], [2600, 180], [7400, 150], [3900, 100], [6100, 64], [4300, 33], [2900, 8]];
for (const [k, [a, days]] of amounts.entries()) {
  const u = others[k % 3];
  await deposit(u, a, days);
  await invest(u, [mid, long, short][k % 3], Math.min(4500, Math.round(a * 0.7)), Math.max(1, days - 3));
}
const dest = await one(db, `INSERT INTO destinations (user_id, kind, label, details) VALUES ($1,'bank','My bank account',$2) RETURNING id`, [customer.id, JSON.stringify({ bank_name: 'Sample Bank', account_name: 'Demo Customer', account_number: '0000000000', routing_info: null })]);
const w = await db.tx((c) => funds.createWithdrawal(c, customer, { amount_cents: 60000, destination_id: dest.id }));
await db.query('DELETE FROM risk_flags WHERE source_id=$1', [w.id]);
await db.tx((c) => funds.approveWithdrawal(c, req, w.id));
await db.tx((c) => funds.completeWithdrawal(c, req, w.id, 'DEMO-PAYOUT-1'));
backdate.push([w.reference, 40, 'withdrawals', w.id]);

// Work waiting for the admin
await db.tx((c) => funds.createWithdrawal(c, customer, { amount_cents: 35000, destination_id: dest.id }));
await db.tx(async (c) => {
  const { deposit: d } = await funds.createInvestment(c, others[0], { plan_id: mid.id, amount_cents: 120000, funding: 'deposit', method_id: btc.id });
  await funds.submitDeposit(c, others[0], d.id, { tx_hash: 'ab'.repeat(32), note: 'Sample transaction hash', receiptId: null });
});
await db.tx((c) => funds.createInvestment(c, others[1], { plan_id: short.id, amount_cents: 50000, funding: 'balance' }));

// Spread the sample history over the past year. Only this script, on a local database, lifts the append-only guard.
await db.tx(async (c) => {
  await c.query('ALTER TABLE ledger_transactions DISABLE TRIGGER append_only');
  for (const [ref, days, table, rowId, term] of backdate) {
    if (table !== 'investments') await c.query(`UPDATE ${table} SET created_at=now()-make_interval(days=>$2) WHERE id=$1`, [rowId, days]);
    await c.query(`UPDATE ledger_transactions SET created_at = now() - make_interval(days => CASE WHEN kind IN ('principal_return','earnings_release','return','return_held','loss') THEN greatest($2::int - $3::int, 0) ELSE $2::int END) WHERE source_reference=$1`, [ref, days, term ?? 0]);
  }
  await c.query('ALTER TABLE ledger_transactions ENABLE TRIGGER append_only');
  await c.query(`UPDATE notifications SET read_at=now() WHERE created_at < (SELECT max(created_at) FROM notifications)`);
  await c.query(`UPDATE users SET created_at = now() - make_interval(days => 330) WHERE role='customer' AND kyc_status='approved'`);
});
await db.close();
console.log(`\nSample data ready. Password for every account: ${DEMO_PASSWORD}\n  Admin:    admin@demo.local\n  Finance:  finance@demo.local\n  Customer: customer@demo.local`);

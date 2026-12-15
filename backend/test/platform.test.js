import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

// Set TEST_DATABASE_URL to an EMPTY throwaway database to run against real PostgreSQL.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';
process.env.LOCAL_DATA_DIR = 'memory';
process.env.DISABLE_RATE_LIMIT = 'true';
const { db, migrate, one, many } = await import('../src/db.js');
const { app } = await import('../src/app.js');
const { hashPassword } = await import('../src/auth.js');
const { runInvestments, earnedBy } = await import('../src/funds.js');
const { verifyDeposit, formatUnits } = await import('../src/chain.js');
const { toCsv } = await import('../src/http.js');

let server, base;
const PASSWORD = 'correct-horse-9';
const PNG = new Blob([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex')], { type: 'image/png' });

function client() {
  const jar = new Map();
  return async function call(method, path, body, headers = {}) {
    const form = body instanceof FormData;
    const res = await fetch(base + path, {
      method, body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      headers: { ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
    });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); v ? jar.set(k, v) : jar.delete(k); }
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), jar };
  };
}
const staff = async (role) => {
  await db.query(`INSERT INTO users (email, password_hash, full_name, role, email_verified_at) VALUES ($1,$2,$3,$4,now())`, [`${role}@t.test`, await hashPassword(PASSWORD), role, role]);
  const c = client();
  assert.equal((await c('POST', '/api/auth/login', { email: `${role}@t.test`, password: PASSWORD })).status, 200);
  return c;
};
let seq = 0;
async function customer({ cleared = true } = {}) {
  const c = client();
  const email = `c${++seq}@t.test`;
  const r = await c('POST', '/api/auth/register', { full_name: 'Test Person', email, phone: '0800000000', country: 'Nigeria', password: PASSWORD, accept_terms: true });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  if (cleared) await db.query(`UPDATE users SET email_verified_at=now(), kyc_status='approved' WHERE id=$1`, [r.body.id]);
  return Object.assign(c, { id: r.body.id, email });
}
const bal = async (c) => (await c('GET', '/api/account/overview')).body.balances;

let admin, finance, support, plan, fixedPlan, bank, btc;
const planBody = { name: 'Variable 90', summary: 'A plan', description: 'A plan', min_cents: 10000, max_cents: 1000000, duration_days: 90, return_model: 'variable', return_bps: 400, risk_level: 'high', terms: 'These are the terms of the plan.', is_active: true, is_visible: true };
const bankBody = { kind: 'bank', name: 'Bank', currency: 'usd', units_per_usd: 1, bank_name: 'B', account_name: 'A', account_number: '1', instructions: 'Pay', min_cents: 1000, is_active: true, verified_only: false };

before(async () => {
  await migrate();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await staff('super_admin'); finance = await staff('finance'); support = await staff('support');
  plan = (await admin('POST', '/api/admin/plans', planBody)).body;
  fixedPlan = (await admin('POST', '/api/admin/plans', { ...planBody, name: 'Fixed 30', return_model: 'fixed', return_bps: 250, duration_days: 30 })).body;
  bank = (await admin('POST', '/api/admin/payment-methods', bankBody)).body;
  btc = (await admin('POST', '/api/admin/payment-methods', { ...bankBody, kind: 'crypto', name: 'Bitcoin', currency: 'BTC', units_per_usd: 0.00001, network: 'bitcoin', address: 'bc1qplatform' })).body;
  assert.ok(plan.id && fixedPlan.id && bank.id && btc.id);
});
after(async () => { server.closeAllConnections(); server.close(); await db.close(); });

async function openFunds(on = true) {
  const { integrations, ...s } = (await admin('GET', '/api/admin/settings')).body;
  assert.equal((await admin('PUT', '/api/admin/settings', { ...s, accepting_funds: on, aml_large_cents: 5000000, aml_daily_count: 100 })).status, 200);
}
const receipt = () => { const f = new FormData(); f.set('receipt', PNG, 'r.png'); return f; };
async function fund(c, amount, ref = `BANK-${++seq}`) {
  const d = await c('POST', '/api/account/deposits', { method_id: bank.id, amount_cents: amount });
  assert.equal(d.status, 201, JSON.stringify(d.body));
  assert.equal((await c('POST', `/api/account/deposits/${d.body.id}/submit`, receipt())).status, 200);
  const a = await finance('POST', `/api/admin/deposits/${d.body.id}/approve`, { credited_cents: amount, payment_reference: ref });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal((await finance('GET', `/api/admin/deposits/${d.body.id}`)).body.method_name, 'Bank');
  return d.body.id;
}

test('money features stay closed until an admin opens them, and need a verified customer', async () => {
  const c = await customer();
  assert.equal((await c('POST', '/api/account/deposits', { method_id: bank.id, amount_cents: 5000 })).status, 403);
  await openFunds();
  const fresh = await customer({ cleared: false });
  const ask = () => fresh('POST', '/api/account/deposits', { method_id: bank.id, amount_cents: 5000 });
  assert.equal((await ask()).status, 201, 'payment details do not need a confirmed email or identity check');
  const { integrations, ...settings } = (await admin('GET', '/api/admin/settings')).body;
  await admin('PUT', '/api/admin/settings', { ...settings, kyc_for_investment: true });
  const r = await ask();
  assert.deepEqual([r.status, r.body.code], [403, 'kyc'], 'unless the admin asks for it');
  await admin('PUT', '/api/admin/settings', settings);
  const dest = (await fresh('POST', '/api/account/destinations', { kind: 'bank', label: 'Mine', bank_name: 'Bank', account_name: 'Me', account_number: '12345' })).body.id;
  const w = await fresh('POST', '/api/account/withdrawals', { amount_cents: 5000, destination_id: dest, password: PASSWORD });
  assert.deepEqual([w.status, w.body.code], [403, 'verify_email'], 'withdrawals do');
  await db.query('UPDATE users SET email_verified_at=now() WHERE id=$1', [fresh.id]);
  assert.equal((await fresh('POST', '/api/account/withdrawals', { amount_cents: 5000, destination_id: dest, password: PASSWORD })).body.code, 'kyc');
});

test('customer investment workflow: request, pay, verify, activate, record, settle', async () => {
  const c = await customer();
  const r = await c('POST', '/api/account/investments', { plan_id: plan.id, amount_cents: 50000, funding: 'deposit', method_id: bank.id, accept_risk: true });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const { investment_id: inv, deposit_id: dep } = r.body;
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/approve`)).status, 409, 'cannot start without confirmed payment');
  assert.equal((await c('POST', `/api/account/deposits/${dep}/submit`, new FormData())).status, 400, 'receipt required');
  assert.equal((await c('POST', `/api/account/deposits/${dep}/submit`, receipt())).status, 200);
  assert.equal((await bal(c)).total, 0, 'nothing credited before verification');
  const approve = () => finance('POST', `/api/admin/deposits/${dep}/approve`, { credited_cents: 50000, payment_reference: 'WF-1' });
  const results = await Promise.all([approve(), approve(), approve()]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409, 409], 'credited exactly once');
  assert.deepEqual(await bal(c), { available: 0, invested: 50000, withdrawal_hold: 0, total: 50000 });

  const key = crypto.randomUUID();
  const gain = { amount_cents: 1500, basis: 'Closed position, see statement 12', request_key: key };
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, gain)).status, 200);
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, gain)).status, 409, 'double click is ignored');
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, { amount_cents: -60000, basis: 'Larger than principal', request_key: crypto.randomUUID() })).status, 400);
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, { amount_cents: -2000, basis: 'Market fell in week 3', request_key: crypto.randomUUID() })).status, 200);
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/settle`)).status, 409, 'not matured yet');
  await db.query(`UPDATE investments SET matures_at=now() WHERE id=$1`, [inv]);
  assert.equal(await runInvestments(db), 1);
  assert.equal((await c('POST', `/api/account/investments/${inv}/end`)).status, 409, 'the final result is confirmed first');
  assert.deepEqual(await bal(c), { available: 0, invested: 49500, withdrawal_hold: 0, total: 49500 }, 'returns stay in the plan until it ends');
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/settle`)).status, 200);
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, { amount_cents: 100, basis: 'Too late to add this', request_key: crypto.randomUUID() })).status, 409);
  const other = await customer();
  assert.equal((await other('POST', `/api/account/investments/${inv}/end`)).status, 404);
  const ends = await Promise.all([1, 2, 3].map(() => c('POST', `/api/account/investments/${inv}/end`)));
  assert.deepEqual(ends.map((x) => x.status).sort(), [200, 409, 409], 'paid out exactly once');
  assert.deepEqual(await bal(c), { available: 49500, invested: 0, withdrawal_hold: 0, total: 49500 });
  const detail = (await c('GET', `/api/account/investments/${inv}`)).body;
  assert.deepEqual([detail.status, detail.earnings_cents, detail.loss_cents, detail.transactions.length], ['completed', 1500, 2000, 5]);
});

test('fixed plans pay exactly the contract rate, even if the plan is edited later', async () => {
  const c = await customer();
  await fund(c, 100000);
  const { investment_id: inv } = (await c('POST', '/api/account/investments', { plan_id: fixedPlan.id, amount_cents: 100000, funding: 'balance', accept_risk: true })).body;
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/approve`)).status, 200);
  await admin('PUT', `/api/admin/plans/${fixedPlan.id}`, { ...planBody, name: 'Fixed 30', return_model: 'fixed', return_bps: 9000, duration_days: 30 });
  assert.equal((await finance('POST', `/api/admin/investments/${inv}/returns`, { amount_cents: 999, basis: 'Not allowed here', request_key: crypto.randomUUID() })).status, 409);
  await db.query(`UPDATE investments SET matures_at=now() WHERE id=$1`, [inv]);
  await runInvestments(db);
  assert.equal((await c('POST', `/api/account/investments/${inv}/end`)).body.amount_cents, 102500);
  assert.equal((await bal(c)).available, 102500);
});

test('weekly returns are added on schedule, stay in the plan, and the customer renews or ends it', async () => {
  const body = { ...planBody, name: 'Weekly 180', return_model: 'fixed', return_period: 'weekly', return_bps: 50, duration_days: 180 };
  const weekly = (await admin('POST', '/api/admin/plans', body)).body;
  const c = await customer();
  await fund(c, 100001);
  const { investment_id: inv } = (await c('POST', '/api/account/investments', { plan_id: weekly.id, amount_cents: 100001, funding: 'balance', accept_risk: true })).body;
  await finance('POST', `/api/admin/investments/${inv}/approve`);
  const at = (days) => db.query(`UPDATE investments SET starts_at=now()-make_interval(days=>$2), matures_at=now()-make_interval(days=>$2)+interval '180 days' WHERE id=$1`, [inv, days]);
  const get = async () => (await c('GET', `/api/account/investments/${inv}`)).body;
  await at(6); await runInvestments(db);
  assert.equal((await get()).earnings_cents, 0);
  await at(22); await runInvestments(db); await runInvestments(db);
  let d = await get();
  assert.deepEqual([d.periods_paid, d.earnings_cents, d.returns.length, d.next_return.amount_cents], [3, 1500, 3, 500], 'late or repeated runs add each week once');
  assert.deepEqual(await bal(c), { available: 0, invested: 101501, withdrawal_hold: 0, total: 101501 });
  assert.equal((await c('GET', '/api/account/overview')).body.totals.earnings, 1500);
  assert.equal((await c('POST', `/api/account/investments/${inv}/end`)).status, 409, 'not before the plan ends');
  await at(181); await runInvestments(db);
  d = await get();
  const total = earnedBy(weekly, 100001, 26);
  assert.equal(total, Math.floor((100001 * 50 * 180) / (7 * 10000)), '25 full weeks and the last 5 days');
  assert.deepEqual([d.status, Boolean(d.final_at), d.earnings_cents, d.returns.length], ['matured', true, total, 26]);
  const renew = (amount_cents, accept_risk = true) => c('POST', `/api/account/investments/${inv}/renew`, { amount_cents, accept_risk });
  assert.equal((await renew(100001, false)).status, 400);
  assert.equal((await renew(100001 + total + 1)).status, 400);
  assert.equal((await get()).status, 'matured', 'a refused renewal changes nothing');
  await admin('PUT', `/api/admin/plans/${weekly.id}`, { ...body, is_active: false });
  assert.equal((await renew(100001)).status, 400, 'closed plans cannot be renewed');
  await admin('PUT', `/api/admin/plans/${weekly.id}`, body);
  const r = await renew(100001);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await get()).status, 'completed');
  assert.deepEqual(await bal(c), { available: total, invested: 100001, withdrawal_hold: 0, total: 100001 + total });
  assert.equal((await c('GET', `/api/account/investments/${r.body.investment_id}`)).body.status, 'pending_approval');
  assert.equal((await admin('GET', '/api/admin/reports?from=2020-01-01&to=2099-01-01')).body.position.balanced, true);
});

test('plans save unfinished, but customers only see finished ones', async () => {
  const bare = { return_model: 'fixed', risk_level: 'high', is_active: true, is_visible: true };
  const draft = await admin('POST', '/api/admin/plans', bare);
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  assert.deepEqual([draft.body.is_visible, draft.body.is_active, draft.body.hidden, draft.body.needs.length], [false, false, true, 6]);
  const listed = async () => (await client()('GET', '/api/public/plans')).body.find((x) => x.id === draft.body.id);
  assert.equal(await listed(), undefined);
  const full = { ...planBody, name: 'Any rate', return_model: 'fixed', return_period: 'daily', return_bps: 12.5, duration_days: 10 };
  const put = (b) => admin('PUT', `/api/admin/plans/${draft.body.id}`, b);
  assert.deepEqual((await put({ ...full, max_cents: 1 })).body.needs, ['a maximum that is not below the minimum']);
  assert.deepEqual((await put({ ...full, return_bps: 500000, return_period: 'monthly' })).body, { needs: [], hidden: false }, 'no limit on the rate, or on a term shorter than one period');
  assert.equal((await put(full)).status, 200);
  assert.equal((await listed()).return_bps, 12.5);
  assert.equal(earnedBy(full, 100000, 10), 1250, '0.125% a day for 10 days');
  await assert.rejects(db.query('UPDATE plans SET duration_days=NULL WHERE id=$1', [draft.body.id]), /plans_ready/);
  await put({ ...full, is_visible: false });
});

test('a bank reference or transaction hash can only be used once', async () => {
  const [a, b] = [await customer(), await customer()];
  await fund(a, 20000, 'SAME-REF');
  const d = (await b('POST', '/api/account/deposits', { method_id: bank.id, amount_cents: 20000 })).body.id;
  await b('POST', `/api/account/deposits/${d}/submit`, receipt());
  assert.equal((await finance('POST', `/api/admin/deposits/${d}/approve`, { credited_cents: 20000, payment_reference: 'same-ref' })).status, 409);
  const hash = 'a1'.repeat(32);
  const submit = async (c) => {
    const id = (await c('POST', '/api/account/deposits', { method_id: btc.id, amount_cents: 20000 })).body.id;
    const f = new FormData(); f.set('tx_hash', hash);
    return { id, ...(await c('POST', `/api/account/deposits/${id}/submit`, f)) };
  };
  const first = await submit(a);
  assert.equal(first.status, 200);
  assert.equal((await submit(b)).status, 409);
  const r = await finance('POST', `/api/admin/deposits/${first.id}/approve`, { credited_cents: 20000 });
  assert.deepEqual([r.status, r.body.code], [409, 'override'], 'crypto needs an on-chain check or a recorded reason');
});

test('blockchain check reads the real outputs and warns on reused or unconfirmed payments', async (t) => {
  const tx = { vout: [{ scriptpubkey_address: 'bc1qplatform', value: 200000 }, { scriptpubkey_address: 'other', value: 9 }], status: { confirmed: true, block_height: 100, block_time: 1000 } };
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (u) => Response.json(String(u).endsWith('/height') ? 105 : tx);
  const dep = { tx_hash: 'x', pay_amount: '0.00200000', created_at: new Date(900e3), method_snapshot: { network: 'bitcoin', address: 'bc1qplatform', currency: 'BTC' } };
  const good = await verifyDeposit(dep);
  assert.deepEqual([good.confirmed, good.received, good.warnings], [true, '0.002', []]);
  assert.equal((await verifyDeposit({ ...dep, created_at: new Date() })).warnings.length, 1);
  assert.equal((await verifyDeposit({ ...dep, method_snapshot: { ...dep.method_snapshot, address: 'nope' } })).confirmed, false);
  tx.status = { confirmed: false };
  assert.equal((await verifyDeposit(dep)).confirmed, false);
  assert.equal(formatUnits('1500000', 6), '1.5');
});

test('withdrawals cannot exceed the balance, even when requested at the same time', async () => {
  const c = await customer();
  await fund(c, 30000);
  await db.query(`DELETE FROM risk_flags WHERE user_id=$1`, [c.id]);
  const dest = (await c('POST', '/api/account/destinations', { kind: 'bank', label: 'Mine', bank_name: 'Bank', account_name: 'Me', account_number: '12345' })).body.id;
  const ask = () => c('POST', '/api/account/withdrawals', { amount_cents: 20000, destination_id: dest, password: PASSWORD });
  assert.deepEqual((await Promise.all([ask(), ask(), ask()])).map((r) => r.status).sort(), [201, 409, 409]);
  assert.deepEqual(await bal(c), { available: 10000, invested: 0, withdrawal_hold: 20000, total: 30000 });
  const w = (await c('GET', '/api/account/withdrawals')).body.items[0].id;
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/complete`, { payment_reference: 'PAY-1' })).status, 409, 'must be approved first');
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/approve`)).status, 200);
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/reject`, { reason: 'Bank returned it' })).status, 200);
  assert.equal((await bal(c)).available, 30000, 'declined money comes back');
});

test('rapid in and out is flagged and blocks approval until compliance clears it', async () => {
  const c = await customer();
  await fund(c, 30000);
  const dest = (await c('POST', '/api/account/destinations', { kind: 'bank', label: 'Mine', bank_name: 'Bank', account_name: 'Me', account_number: '12345' })).body.id;
  const w = (await c('POST', '/api/account/withdrawals', { amount_cents: 30000, destination_id: dest, password: PASSWORD })).body.id;
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/approve`)).status, 409);
  const flag = await one(db, 'SELECT id FROM risk_flags WHERE source_id=$1', [w]);
  assert.equal((await finance('POST', `/api/admin/flags/${flag.id}`, { status: 'cleared', reason: 'Looks fine' })).status, 403, 'finance cannot clear its own flags');
  assert.equal((await admin('POST', `/api/admin/flags/${flag.id}`, { status: 'cleared', reason: 'Checked with customer' })).status, 200);
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/approve`)).status, 200);
  assert.equal((await finance('POST', `/api/admin/withdrawals/${w}/complete`, { payment_reference: 'PAY-2' })).status, 200);
  assert.equal((await bal(c)).total, 0);
});

test('underpaid investment is not started; the money is kept as available balance', async () => {
  const c = await customer();
  const { investment_id, deposit_id } = (await c('POST', '/api/account/investments', { plan_id: plan.id, amount_cents: 50000, funding: 'deposit', method_id: bank.id, accept_risk: true })).body;
  await c('POST', `/api/account/deposits/${deposit_id}/submit`, receipt());
  const body = { credited_cents: 40000, payment_reference: 'UNDER-1' };
  assert.equal((await finance('POST', `/api/admin/deposits/${deposit_id}/approve`, body)).status, 400);
  assert.equal((await finance('POST', `/api/admin/deposits/${deposit_id}/approve`, { ...body, override_reason: 'Only 400 arrived' })).status, 200);
  assert.equal((await c('GET', `/api/account/investments/${investment_id}`)).body.status, 'cancelled');
  assert.equal((await bal(c)).available, 40000);
});

test('deposit reversal adds a correcting entry and is limited to super admins', async () => {
  const c = await customer();
  const d = await fund(c, 25000);
  assert.equal((await finance('POST', `/api/admin/deposits/${d}/reverse`, { reason: 'Wrong customer' })).status, 403);
  assert.equal((await admin('POST', `/api/admin/deposits/${d}/reverse`, { reason: 'Wrong customer' })).status, 200);
  assert.equal((await bal(c)).total, 0);
  assert.equal((await c('GET', '/api/account/transactions')).body.total, 2);
});

test('ledger and audit rows cannot be changed, unbalanced or overdrawn', async () => {
  await assert.rejects(db.query('UPDATE ledger_transactions SET amount_cents=1'), /append-only/);
  await assert.rejects(db.query('DELETE FROM ledger_entries'), /append-only/);
  await assert.rejects(db.query('DELETE FROM audit_logs'), /append-only/);
  const c = await customer();
  const raw = (entries) => db.tx(async (x) => {
    const t = await one(x, `INSERT INTO ledger_transactions (reference, idempotency_key, user_id, kind, amount_cents, description) VALUES ($1,$1,$2,'deposit',5,'x') RETURNING id`, [crypto.randomUUID(), c.id]);
    for (const [a, u, v] of entries) await x.query('INSERT INTO ledger_entries (transaction_id, account, user_id, amount_cents) VALUES ($1,$2,$3,$4)', [t.id, a, u, v]);
  });
  await assert.rejects(raw([['available', c.id, 5]]), /not balanced/);
  await assert.rejects(raw([['available', c.id, -5], ['platform_cash', null, 5]]), /negative/);
  assert.equal((await one(db, 'SELECT sum(amount_cents)::int AS s FROM ledger_entries')).s, 0);
  assert.equal((await admin('GET', '/api/admin/reports?from=2020-01-01&to=2099-01-01')).body.position.balanced, true);
});

test('access control: customers, roles, other people\'s records, foreign origins', async () => {
  const [a, b] = [await customer(), await customer()];
  const d = await fund(a, 20000);
  assert.equal((await b('GET', `/api/account/deposits/${d}`)).status, 404);
  assert.equal((await a('GET', '/api/admin/overview')).status, 403);
  assert.equal((await client()('GET', '/api/admin/overview')).status, 401);
  assert.equal((await support('POST', `/api/admin/deposits/${d}/reject`, { reason: 'Not mine to do' })).status, 403);
  assert.equal((await finance('GET', '/api/admin/team')).status, 403);
  assert.equal((await finance('PUT', '/api/admin/settings', {})).status, 403);
  assert.equal((await a('POST', '/api/account/notifications/read', {}, { origin: 'https://evil.test' })).status, 403);
  const { receipt_file_id } = (await a('GET', `/api/account/deposits/${d}`)).body;
  assert.equal((await b('GET', `/api/account/files/${receipt_file_id}`)).status, 404);
  assert.equal((await a('GET', `/api/account/files/${receipt_file_id}`)).status, 200);
});

test('suspension signs the customer out at once and blocks login', async () => {
  const c = await customer();
  assert.equal((await admin('POST', `/api/admin/customers/${c.id}/suspend`, { reason: 'Under review' })).status, 200);
  assert.equal((await c('GET', '/api/account/overview')).status, 401);
  assert.equal((await c('POST', '/api/auth/refresh')).status, 401);
  assert.equal((await c('POST', '/api/auth/login', { email: c.email, password: PASSWORD })).status, 403);
  await admin('POST', `/api/admin/customers/${c.id}/reactivate`);
  assert.equal((await c('POST', '/api/auth/login', { email: c.email, password: PASSWORD })).status, 200);
});

test('email verification, password reset, session refresh and lockout', async () => {
  const c = await customer({ cleared: false });
  const mail = async (s) => (await one(db, 'SELECT body FROM email_outbox WHERE recipient=$1 AND subject ILIKE $2 ORDER BY created_at DESC LIMIT 1', [c.email, s])).body.match(/token=(\S+)/)[1];
  const t = await mail('Confirm%');
  assert.equal((await c('POST', '/api/auth/verify-email', { token: t })).status, 200);
  assert.equal((await c('POST', '/api/auth/verify-email', { token: t })).status, 400, 'single use');
  assert.equal((await c('GET', '/api/auth/me')).body.email_verified, true);
  assert.equal((await c('POST', '/api/auth/refresh')).status, 200);
  assert.equal((await client()('POST', '/api/auth/forgot-password', { email: 'nobody@t.test' })).status, 200);
  await c('POST', '/api/auth/forgot-password', { email: c.email });
  assert.equal((await client()('POST', '/api/auth/reset-password', { token: await mail('Reset%'), password: 'another-pass-77' })).status, 200);
  assert.equal((await c('GET', '/api/auth/me')).status, 401, 'other sessions end');
  const bad = client();
  for (let i = 0; i < 8; i++) assert.equal((await bad('POST', '/api/auth/login', { email: c.email, password: 'wrong' })).status, 401);
  assert.equal((await bad('POST', '/api/auth/login', { email: c.email, password: 'another-pass-77' })).status, 429);
});

test('KYC: upload, staff-only access to documents, approval', async () => {
  const c = await customer({ cleared: false });
  const form = (file) => { const f = new FormData(); for (const [k, v] of Object.entries({ legal_name: 'Legal Name', address: '1 Test Street', country: 'Nigeria', document_number: 'A123', document_type: 'passport', date_of_birth: '1990-01-01' })) f.set(k, v); f.set('document', file, 'd.png'); f.set('selfie', file, 's.png'); return f; };
  assert.equal((await c('POST', '/api/account/kyc', form(new Blob(['<script>alert(1)</script>'], { type: 'image/png' })))).status, 400, 'content is checked, not the label');
  assert.equal((await c('POST', '/api/account/kyc', form(PNG))).status, 201);
  const k = (await admin('GET', '/api/admin/kyc?status=pending')).body.items[0];
  assert.equal((await finance('GET', `/api/account/files/${k.document_file_id}`)).status, 404);
  assert.equal((await admin('GET', `/api/account/files/${k.document_file_id}`)).status, 200);
  assert.equal((await admin('POST', `/api/admin/kyc/${k.id}/approve`)).status, 200);
  assert.equal((await c('GET', '/api/auth/me')).body.kyc_status, 'approved');
});

test('phone numbers are checked at sign-up and in the profile', async () => {
  const body = { full_name: 'Phone Person', email: 'phone@t.test', country: 'Nigeria', password: PASSWORD, accept_terms: true };
  for (const phone of ['+234 12', 'not a number', '']) {
    const r = await client()('POST', '/api/auth/register', { ...body, phone });
    assert.equal(r.status, 400); assert.ok(r.body.fields.phone);
  }
  const c = client();
  assert.equal((await c('POST', '/api/auth/register', { ...body, phone: '+234 801 234 5678' })).body.phone, '+234 801 234 5678');
  const profile = { full_name: 'Phone Person', country: 'Nigeria', address: '', email_notifications: true };
  assert.equal((await c('PATCH', '/api/account/profile', { ...profile, phone: 'abc' })).status, 400);
  assert.equal((await c('PATCH', '/api/account/profile', { ...profile, phone: '' })).body.phone, null);
});

test('support: staff see the message, the customer gets the reply in the dashboard and by email', async () => {
  const c = await customer();
  await db.query('UPDATE users SET email_notifications=false WHERE id=$1', [c.id]);
  const t = (await c('POST', '/api/account/tickets', { subject: 'My deposit', message: 'Where is it?' })).body;
  const open = (await support('GET', '/api/admin/tickets?status=open')).body;
  assert.ok(open.total >= 1 && open.items.some((x) => x.id === t.id));
  assert.equal((await support('POST', `/api/admin/tickets/${t.id}/messages`, { message: 'It was credited today.' })).status, 200);
  assert.equal((await c('GET', `/api/account/tickets/${t.id}`)).body.messages.at(-1).body, 'It was credited today.');
  assert.ok((await c('GET', '/api/account/notifications')).body.unread >= 1);
  const { rows } = await db.query("SELECT body, sent_at FROM email_outbox WHERE recipient=$1 AND subject LIKE 'Re: My deposit%'", [c.email]);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].sent_at || rows[0].body.includes('It was credited today.')); // the body is cleared once sent
  assert.equal((await (await customer())('GET', `/api/account/tickets/${t.id}`)).status, 404);
});

test('admin screens, exports, content, team, support and announcements all respond', async () => {
  for (const p of ['overview', 'plans', 'payment-methods', 'customers?q=test', 'kyc', 'flags', 'deposits', 'investments', 'investments?status=active', 'withdrawals', 'announcements', 'content', 'settings', 'tickets', 'team', 'audit']) {
    assert.equal((await admin('GET', `/api/admin/${p}`)).status, 200, p);
  }
  const u = (await admin('GET', '/api/admin/customers')).body.items[0];
  assert.equal((await admin('GET', `/api/admin/customers/${u.id}`)).status, 200);
  for (const n of ['ledger', 'deposits', 'withdrawals', 'investments']) {
    const r = await admin('GET', `/api/admin/reports/${n}?from=2020-01-01&to=2099-01-01`);
    assert.equal(r.status, 200, n);
  }
  const content = (await admin('GET', '/api/admin/content')).body;
  assert.equal((await admin('PUT', '/api/admin/content', { ...content, hero_title: 'A new headline' })).status, 200);
  assert.equal((await client()('GET', '/api/public/site')).body.content.hero_title, 'A new headline');
  assert.equal((await client()('POST', '/api/public/contact', { name: 'V', email: 'v@t.test', subject: 'Hi', message: 'Hello there, a question' })).status, 201);
  const t = (await admin('GET', '/api/admin/tickets?status=open')).body.items[0];
  assert.equal((await support('POST', `/api/admin/tickets/${t.id}/messages`, { message: 'An answer' })).status, 200);
  assert.equal((await admin('POST', '/api/admin/team', { full_name: 'New Staff', email: 'new@t.test', role: 'content' })).status, 201);
  assert.ok((await admin('POST', '/api/admin/announcements', { title: 'Notice', body: 'Scheduled work', email: true })).body.recipients > 0);
  assert.ok((await many(db, 'SELECT 1 FROM audit_logs')).length > 20);
  assert.equal(toCsv([{ a: '=1+1' }]), "a\r\n'=1+1");
});

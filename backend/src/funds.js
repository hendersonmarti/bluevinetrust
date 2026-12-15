// Deposit, investment and withdrawal workflows. Every function runs inside the
// caller's transaction (`c`), so a record and its ledger entries commit together.
import { many, one } from './db.js';
import { fail, money, reference } from './http.js';
import { post } from './ledger.js';
import { audit, notify } from './notify.js';
import { canVerify, validHash } from './chain.js';
import { getSite } from './site.js';

const lock = async (c, table, id) => (await one(c, `SELECT * FROM ${table} WHERE id = $1 FOR UPDATE`, [id])) ?? fail(404, 'Not found.');
const expect = (row, statuses) => statuses.includes(row.status) || fail(409, `This request is already ${row.status.replace('_', ' ')}. Refresh to see the latest status.`);

async function requireCleared(c, user, setting) {
  const s = await getSite(c, 'settings');
  if (!user.email_verified_at) fail(403, 'Please confirm your email address first.', { code: 'verify_email' });
  if (s[setting] && user.kyc_status !== 'approved') fail(403, 'Please complete identity verification first.', { code: 'kyc' });
  return s;
}

// ------------------------------------------------------------------ AML screening
async function screen(c, type, row, settings) {
  const flag = (rule, detail) => c.query(
    `INSERT INTO risk_flags (user_id, source_type, source_id, source_reference, rule, detail) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (source_id, rule) DO NOTHING`,
    [row.user_id, type, row.id, row.reference, rule, detail]);
  if (row.amount_cents >= settings.aml_large_cents) await flag('Large amount', `${money(row.amount_cents)} is at or above the ${money(settings.aml_large_cents)} review threshold.`);
  const table = type === 'deposit' ? 'deposits' : 'withdrawals';
  const { n } = await one(c, `SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1 AND created_at > now() - interval '24 hours'`, [row.user_id]);
  if (n >= settings.aml_daily_count) await flag('High frequency', `${n} ${type} requests in 24 hours.`);
  if (type === 'withdrawal') {
    const recent = await one(c, `SELECT coalesce(sum(amount_cents),0)::bigint AS s FROM ledger_transactions WHERE user_id = $1 AND kind = 'deposit' AND created_at > now() - interval '24 hours'`, [row.user_id]);
    if (recent.s > 0 && row.amount_cents >= recent.s * 0.8) await flag('Rapid in and out', `Withdrawal follows ${money(recent.s)} deposited in the last 24 hours.`);
  }
}
async function requireNoFlags(c, sourceId) {
  const f = await one(c, `SELECT 1 FROM risk_flags WHERE source_id = $1 AND status <> 'cleared' LIMIT 1`, [sourceId]);
  if (f) fail(409, 'A compliance flag on this request must be cleared before it can be approved.');
}

// ------------------------------------------------------------------ Deposits
export async function createDeposit(c, user, { method_id, amount_cents, investmentId = null }) {
  const s = await requireCleared(c, user, 'kyc_for_investment');
  if (!s.accepting_funds) fail(403, 'Deposits are not open yet. Please check back later.');
  const m = await one(c, 'SELECT * FROM payment_methods WHERE id = $1 AND is_active AND deleted_at IS NULL', [method_id]);
  if (!m || (m.verified_only && user.kyc_status !== 'approved')) fail(400, 'This payment method is not available.');
  if (amount_cents < m.min_cents) fail(400, `The minimum for ${m.name} is ${money(m.min_cents)}.`);
  const payAmount = m.units_per_usd ? ((amount_cents / 100) * Number(m.units_per_usd)).toFixed(m.kind === 'crypto' ? 8 : 2) : null;
  const d = await one(c,
    `INSERT INTO deposits (reference, user_id, method_id, method_snapshot, investment_id, amount_cents, pay_amount) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [reference('DEP'), user.id, m.id, JSON.stringify(m), investmentId, amount_cents, payAmount]);
  return d;
}

export async function submitDeposit(c, user, id, { tx_hash, note, receiptId }) {
  const d = await lock(c, 'deposits', id);
  if (d.user_id !== user.id) fail(404, 'Not found.');
  expect(d, ['awaiting_payment']);
  const crypto = d.method_snapshot.kind === 'crypto';
  if (crypto && !tx_hash) fail(400, 'Enter the transaction hash.', { fields: { tx_hash: 'Enter the transaction hash.' } });
  if (crypto && !validHash(d.method_snapshot.network, tx_hash)) fail(400, 'That does not look like a transaction hash for this network.', { fields: { tx_hash: 'Check the transaction hash.' } });
  if (!crypto && !receiptId) fail(400, 'Attach your payment receipt.', { fields: { receipt: 'Attach your payment receipt.' } });
  if (crypto && (await one(c, `SELECT 1 FROM deposits WHERE lower(tx_hash) = lower($1) AND status IN ('submitted','approved','reversed')`, [tx_hash]))) {
    fail(409, 'This transaction has already been submitted. If it is yours, please contact support.');
  }
  const row = await one(c,
    `UPDATE deposits SET status='submitted', tx_hash=$2, customer_note=$3, receipt_file_id=$4, submitted_at=now() WHERE id=$1 RETURNING *`,
    [id, crypto ? tx_hash : null, note, receiptId]);
  await screen(c, 'deposit', row, await getSite(c, 'settings'));
  await notify(c, user.id, 'deposit', 'Deposit submitted', `We received your payment details for ${money(row.amount_cents)} (${row.reference}). We will let you know once it is verified.`, `/dashboard/deposits/${row.id}`);
  return row;
}

async function closeLinkedInvestment(c, investmentId, status, note) {
  if (investmentId) await c.query(`UPDATE investments SET status=$2, status_note=$3 WHERE id=$1 AND status='pending_payment'`, [investmentId, status, note]);
}

export async function cancelDeposit(c, user, id) {
  const d = await lock(c, 'deposits', id);
  if (d.user_id !== user.id) fail(404, 'Not found.');
  expect(d, ['awaiting_payment']);
  await c.query(`UPDATE deposits SET status='cancelled' WHERE id=$1`, [id]);
  await closeLinkedInvestment(c, d.investment_id, 'cancelled', 'You cancelled the payment.');
}

export async function approveDeposit(c, req, id, { payment_reference, credited_cents, override_reason }) {
  const d = await lock(c, 'deposits', id);
  expect(d, ['submitted']);
  await requireNoFlags(c, id);
  const isCrypto = d.method_snapshot.kind === 'crypto';
  const verified = isCrypto && d.chain_check?.confirmed && !d.chain_check.warnings.length;
  if (isCrypto && !verified && !override_reason) {
    fail(409, canVerify(d.method_snapshot) ? 'Verify the payment on the blockchain first, or give a reason for approving without it.' : 'This network is not checked automatically. Confirm it on a block explorer and record what you checked.', { code: 'override' });
  }
  const ref = isCrypto ? d.tx_hash : payment_reference;
  if (!ref) fail(400, 'Enter the bank or provider payment reference.', { fields: { payment_reference: 'Enter the payment reference.' } });
  if (credited_cents !== d.amount_cents && !override_reason) fail(400, 'Give a reason for crediting a different amount.', { code: 'override' });
  if (await one(c, `SELECT 1 FROM deposits WHERE method_id=$1 AND lower(payment_reference)=lower($2) AND status IN ('approved','reversed')`, [d.method_id, ref])) {
    fail(409, 'A deposit with this payment reference has already been credited.');
  }
  await c.query(
    `UPDATE deposits SET status='approved', credited_cents=$2, payment_reference=$3, internal_note=$4, reviewed_by=$5, reviewed_at=now() WHERE id=$1`,
    [id, credited_cents, ref, override_reason, req.user.id]);
  await post(c, { userId: d.user_id, kind: 'deposit', amount: credited_cents, key: `deposit:${id}`, description: `Deposit via ${d.method_snapshot.name}`, sourceReference: d.reference, actorId: req.user.id });
  await audit(c, req, 'deposit.approve', 'deposit', d.reference, { credited_cents, requested_cents: d.amount_cents, payment_reference: ref, chain_verified: isCrypto ? Boolean(verified) : undefined, override_reason });

  await notify(c, d.user_id, 'deposit', 'Deposit approved', `${money(credited_cents)} has been credited to your account (${d.reference}).`, `/dashboard/deposits/${id}`);
  if (!d.investment_id) return;
  const inv = await lock(c, 'investments', d.investment_id);
  if (inv.status !== 'pending_payment') return; // cancelled meanwhile: the money stays in the available balance
  if (credited_cents < inv.amount_cents) {
    const note = `The payment received (${money(credited_cents)}) was below the investment amount. It was added to your available balance.`;
    await closeLinkedInvestment(c, inv.id, 'cancelled', note);
    await notify(c, d.user_id, 'investment', 'Investment not started', note, `/dashboard/investments/${inv.id}`);
    return;
  }
  await commitFunds(c, inv);
  await activate(c, inv);
}

export async function rejectDeposit(c, req, id, reason) {
  const d = await lock(c, 'deposits', id);
  expect(d, ['submitted']);
  await c.query(`UPDATE deposits SET status='rejected', review_note=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1`, [id, reason, req.user.id]);
  await closeLinkedInvestment(c, d.investment_id, 'rejected', `Payment not accepted: ${reason}`);
  await audit(c, req, 'deposit.reject', 'deposit', d.reference, { reason });
  await notify(c, d.user_id, 'deposit', 'Deposit not approved', `Your deposit ${d.reference} for ${money(d.amount_cents)} was not approved. Reason: ${reason}`, `/dashboard/deposits/${id}`);
}

/** Corrects a deposit credited by mistake. The original entry stays; a reversing entry is added. */
export async function reverseDeposit(c, req, id, reason) {
  const d = await lock(c, 'deposits', id);
  expect(d, ['approved']);
  await post(c, { userId: d.user_id, kind: 'deposit_reversal', amount: d.credited_cents, key: `deposit_reversal:${id}`, description: `Correction: ${reason}`, sourceReference: d.reference, actorId: req.user.id });
  await c.query(`UPDATE deposits SET status='reversed', review_note=$2 WHERE id=$1`, [id, reason]);
  await audit(c, req, 'deposit.reverse', 'deposit', d.reference, { reason, amount_cents: d.credited_cents });
  await notify(c, d.user_id, 'deposit', 'Deposit corrected', `The credit of ${money(d.credited_cents)} for ${d.reference} was reversed. Reason: ${reason}`, `/dashboard/deposits/${id}`);
}

// ------------------------------------------------------------------ Investments
const commitFunds = (c, inv) => post(c, { userId: inv.user_id, kind: 'investment', amount: inv.amount_cents, key: `investment:${inv.id}`, description: `Invested in ${inv.plan_snapshot.name}`, sourceReference: inv.reference, investmentId: inv.id });

async function activate(c, inv) {
  const row = await one(c,
    `UPDATE investments SET status='active', starts_at=now(), matures_at=now() + make_interval(days => $2) WHERE id=$1 RETURNING *`, [inv.id, inv.plan_snapshot.duration_days]);
  await notify(c, inv.user_id, 'investment', 'Investment active', `Your ${money(inv.amount_cents)} investment in ${inv.plan_snapshot.name} is now active. It matures on ${new Date(row.matures_at).toUTCString().slice(5, 16)}.`, `/dashboard/investments/${inv.id}`);
}

export async function createInvestment(c, user, { plan_id, amount_cents, funding, method_id }) {
  const s = await requireCleared(c, user, 'kyc_for_investment');
  if (!s.accepting_funds) fail(403, 'Investments are not open yet. Please check back later.');
  const plan = await one(c, 'SELECT * FROM plans WHERE id=$1 AND is_active AND is_visible AND deleted_at IS NULL', [plan_id]);
  if (!plan) fail(400, 'This plan is not open for investment.');
  if (amount_cents < plan.min_cents || amount_cents > plan.max_cents) fail(400, `Enter an amount between ${money(plan.min_cents)} and ${money(plan.max_cents)}.`, { fields: { amount_cents: 'Amount is outside the plan limits' } });
  const { id, name, summary, duration_days, return_model, return_bps, risk_level, risk_note, terms } = plan;
  const inv = await one(c,
    `INSERT INTO investments (reference, user_id, plan_id, plan_snapshot, amount_cents, funding, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [reference('INV'), user.id, id, JSON.stringify({ name, summary, duration_days, return_model, return_bps, risk_level, risk_note, terms }), amount_cents, funding, funding === 'balance' ? 'pending_approval' : 'pending_payment']);
  if (funding === 'balance') {
    await commitFunds(c, inv);
    await notify(c, user.id, 'investment', 'Investment requested', `Your ${money(amount_cents)} investment in ${name} is waiting for approval. The amount has been set aside.`, `/dashboard/investments/${inv.id}`);
    return { investment: inv };
  }
  return { investment: inv, deposit: await createDeposit(c, user, { method_id, amount_cents, investmentId: inv.id }) };
}

async function stopInvestment(c, inv, status, note, actorId) {
  if (inv.status === 'pending_approval') {
    await post(c, { userId: inv.user_id, kind: 'investment_refund', amount: inv.amount_cents, key: `investment_refund:${inv.id}`, description: `Investment in ${inv.plan_snapshot.name} not started`, sourceReference: inv.reference, investmentId: inv.id, actorId });
  } else {
    await c.query(`UPDATE deposits SET status='cancelled' WHERE investment_id=$1 AND status='awaiting_payment'`, [inv.id]);
  }
  await c.query('UPDATE investments SET status=$2, status_note=$3 WHERE id=$1', [inv.id, status, note]);
}

export async function cancelInvestment(c, user, id) {
  const inv = await lock(c, 'investments', id);
  if (inv.user_id !== user.id) fail(404, 'Not found.');
  expect(inv, ['pending_payment', 'pending_approval']);
  if (inv.status === 'pending_payment' && (await one(c, `SELECT 1 FROM deposits WHERE investment_id=$1 AND status='submitted'`, [id]))) fail(409, 'Your payment is being verified, so this can no longer be cancelled here. Please contact support.');
  await stopInvestment(c, inv, 'cancelled', 'Cancelled by you.', user.id);
}

export async function approveInvestment(c, req, id) {
  const inv = await lock(c, 'investments', id);
  expect(inv, ['pending_approval']); // deposit-funded requests start only when the payment is verified
  await activate(c, inv);
  await audit(c, req, 'investment.approve', 'investment', inv.reference, { amount_cents: inv.amount_cents });
}
export async function rejectInvestment(c, req, id, reason) {
  const inv = await lock(c, 'investments', id);
  expect(inv, ['pending_payment', 'pending_approval']);
  await stopInvestment(c, inv, 'rejected', reason, req.user.id);
  await audit(c, req, 'investment.reject', 'investment', inv.reference, { reason });
  await notify(c, inv.user_id, 'investment', 'Investment not approved', `Your investment ${inv.reference} was not approved. Reason: ${reason}`, `/dashboard/investments/${id}`);
}

/** Positive amounts are credited to the customer; negative amounts reduce their principal. */
async function applyReturn(c, inv, amount, basis, key, actorId) {
  const r = await one(c, `INSERT INTO investment_returns (investment_id, amount_cents, basis, request_key, recorded_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (request_key) DO NOTHING RETURNING id`, [inv.id, amount, basis, key, actorId]);
  if (!r) fail(409, 'This result has already been recorded.');
  if (amount < 0 && -amount > inv.amount_cents - inv.loss_cents) fail(400, 'The loss is larger than the remaining principal.');
  await post(c, { userId: inv.user_id, kind: amount > 0 ? 'return' : 'loss', amount: Math.abs(amount), key: `return:${r.id}`, description: `${inv.plan_snapshot.name}: ${basis}`, sourceReference: inv.reference, investmentId: inv.id, actorId });
  await c.query(`UPDATE investments SET ${amount > 0 ? 'earnings_cents = earnings_cents' : 'loss_cents = loss_cents'} + $2 WHERE id = $1`, [inv.id, Math.abs(amount)]);
  await notify(c, inv.user_id, 'return', amount > 0 ? 'Return credited' : 'Loss recorded', `${money(Math.abs(amount))} ${amount > 0 ? 'was credited to your available balance from' : 'was deducted from the principal of'} ${inv.plan_snapshot.name} (${inv.reference}). Basis: ${basis}`, `/dashboard/investments/${inv.id}`);
}

export async function recordReturn(c, req, id, { amount_cents, basis, request_key }) {
  const inv = await lock(c, 'investments', id);
  expect(inv, ['active', 'matured']);
  if (inv.plan_snapshot.return_model === 'fixed') fail(409, 'This plan pays a fixed contract rate, which is calculated automatically at settlement.');
  await applyReturn(c, inv, amount_cents, basis, request_key, req.user.id);
  await audit(c, req, 'investment.return', 'investment', inv.reference, { amount_cents, basis });
}

export async function settleInvestment(c, req, id) {
  let inv = await lock(c, 'investments', id);
  expect(inv, ['matured']);
  const p = inv.plan_snapshot;
  if (p.return_model === 'fixed') {
    const due = Math.floor((inv.amount_cents * p.return_bps) / 10000);
    if (due > 0) await applyReturn(c, inv, due, `Contract rate of ${p.return_bps / 100}% for ${p.duration_days} days`, `settle:${id}`, req.user.id);
    inv = await lock(c, 'investments', id);
  }
  const principal = inv.amount_cents - inv.loss_cents;
  if (principal > 0) await post(c, { userId: inv.user_id, kind: 'principal_return', amount: principal, key: `principal:${id}`, description: `Principal returned from ${p.name}`, sourceReference: inv.reference, investmentId: id, actorId: req.user.id });
  await c.query(`UPDATE investments SET status='completed', completed_at=now() WHERE id=$1`, [id]);
  await audit(c, req, 'investment.settle', 'investment', inv.reference, { principal_cents: principal, earnings_cents: inv.earnings_cents, loss_cents: inv.loss_cents });
  await notify(c, inv.user_id, 'investment', 'Investment completed', `Your investment in ${p.name} is settled. Principal returned: ${money(principal)}. Earnings: ${money(inv.earnings_cents)}.`, `/dashboard/investments/${id}`);
}

export async function markMatured(c) {
  const rows = await many(c, `UPDATE investments SET status='matured' WHERE status='active' AND matures_at <= now() RETURNING *`);
  for (const i of rows) await notify(c, i.user_id, 'investment', 'Investment matured', `Your investment in ${i.plan_snapshot.name} (${i.reference}) has reached maturity. We are finalising the result and will notify you when it is settled.`, `/dashboard/investments/${i.id}`);
  return rows.length;
}

// ------------------------------------------------------------------ Withdrawals
export async function createWithdrawal(c, user, { amount_cents, destination_id }) {
  const s = await requireCleared(c, user, 'kyc_for_withdrawal');
  if (amount_cents < s.min_withdrawal_cents) fail(400, `The minimum withdrawal is ${money(s.min_withdrawal_cents)}.`, { fields: { amount_cents: 'Below the minimum' } });
  const dest = await one(c, 'SELECT * FROM destinations WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL', [destination_id, user.id]);
  if (!dest) fail(400, 'Choose a withdrawal destination.');
  const w = await one(c, `INSERT INTO withdrawals (reference, user_id, amount_cents, destination_id, destination_snapshot) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [reference('WDR'), user.id, amount_cents, dest.id, JSON.stringify({ kind: dest.kind, label: dest.label, details: dest.details })]);
  await post(c, { userId: user.id, kind: 'withdrawal_request', amount: amount_cents, key: `withdrawal:${w.id}`, description: `Withdrawal to ${dest.label}`, sourceReference: w.reference });
  await screen(c, 'withdrawal', w, s);
  await notify(c, user.id, 'withdrawal', 'Withdrawal requested', `Your request to withdraw ${money(amount_cents)} to ${dest.label} (${w.reference}) is being reviewed. If you did not make this request, contact support immediately.`, '/dashboard/withdraw');
  return w;
}

const release = (c, w, description, actorId) => post(c, { userId: w.user_id, kind: 'withdrawal_release', amount: w.amount_cents, key: `withdrawal_release:${w.id}`, description, sourceReference: w.reference, actorId });

export async function cancelWithdrawal(c, user, id) {
  const w = await lock(c, 'withdrawals', id);
  if (w.user_id !== user.id) fail(404, 'Not found.');
  expect(w, ['pending']);
  await c.query(`UPDATE withdrawals SET status='cancelled' WHERE id=$1`, [id]);
  await release(c, w, 'Withdrawal cancelled', user.id);
}
export async function approveWithdrawal(c, req, id) {
  const w = await lock(c, 'withdrawals', id);
  expect(w, ['pending']);
  await requireNoFlags(c, id);
  await c.query(`UPDATE withdrawals SET status='approved', reviewed_by=$2, reviewed_at=now() WHERE id=$1`, [id, req.user.id]);
  await audit(c, req, 'withdrawal.approve', 'withdrawal', w.reference, { amount_cents: w.amount_cents });
  await notify(c, w.user_id, 'withdrawal', 'Withdrawal approved', `Your withdrawal of ${money(w.amount_cents)} (${w.reference}) is approved and will be paid shortly.`, '/dashboard/withdraw');
}
export async function rejectWithdrawal(c, req, id, reason) {
  const w = await lock(c, 'withdrawals', id);
  expect(w, ['pending', 'approved']);
  await c.query(`UPDATE withdrawals SET status='rejected', review_note=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1`, [id, reason, req.user.id]);
  await release(c, w, 'Withdrawal declined, amount returned', req.user.id);
  await audit(c, req, 'withdrawal.reject', 'withdrawal', w.reference, { reason });
  await notify(c, w.user_id, 'withdrawal', 'Withdrawal declined', `Your withdrawal of ${money(w.amount_cents)} (${w.reference}) was declined and the money is back in your available balance. Reason: ${reason}`, '/dashboard/withdraw');
}
export async function completeWithdrawal(c, req, id, paymentReference) {
  const w = await lock(c, 'withdrawals', id);
  expect(w, ['approved']);
  if (await one(c, 'SELECT 1 FROM withdrawals WHERE payment_reference=$1', [paymentReference])) fail(409, 'This payment reference is already used on another withdrawal.');
  await c.query(`UPDATE withdrawals SET status='completed', payment_reference=$2, completed_at=now() WHERE id=$1`, [id, paymentReference]);
  await post(c, { userId: w.user_id, kind: 'withdrawal_paid', amount: w.amount_cents, key: `withdrawal_paid:${id}`, description: `Withdrawal paid to ${w.destination_snapshot.label}`, sourceReference: w.reference, actorId: req.user.id });
  await audit(c, req, 'withdrawal.complete', 'withdrawal', w.reference, { payment_reference: paymentReference, amount_cents: w.amount_cents });
  await notify(c, w.user_id, 'withdrawal', 'Withdrawal paid', `${money(w.amount_cents)} has been sent to ${w.destination_snapshot.label}. Payment reference: ${paymentReference}`, '/dashboard/withdraw');
}

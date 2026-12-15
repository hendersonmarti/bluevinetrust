import { Router } from 'express';
import { z } from 'zod';
import { db, many, one } from '../db.js';
import { cents, fail, id, optText, paged, pageOf, parse, sendCsv, text } from '../http.js';
import { allow, hashPassword, issueToken, requireStaff, requireUser } from '../auth.js';
import { canVerify, verifyDeposit } from '../chain.js';
import { config } from '../config.js';
import * as funds from '../funds.js';
import { balances } from '../ledger.js';
import { audit, emailProblem, emailReady, notify, queueEmail } from '../notify.js';
import { ROLES, STAFF_ROLES } from '../permissions.js';
import { DEFAULTS, getSite, saveSite } from '../site.js';
import { saveFile, upload } from '../storage.js';
import { password } from './auth.js';

export const adminRoutes = Router();
adminRoutes.use(requireUser, requireStaff);

const ok = (res) => res.json({ ok: true });
const reason = z.object({ reason: text(500, 5) });
const search = (req) => (typeof req.query.q === 'string' && req.query.q.trim() ? `%${req.query.q.trim().slice(0, 100).replace(/[\\%_]/g, '\\$&')}%` : null);
const oneOf = (v, list) => (list.includes(v) ? v : null);

// ---------------------------------------------------------------- Overview
adminRoutes.get('/overview', allow('overview'), async (_req, res) => {
  const [stats, position, series, activity] = await Promise.all([
    one(db, `SELECT
      (SELECT count(*)::int FROM users WHERE role='customer') AS customers,
      (SELECT count(*)::int FROM users WHERE role='customer' AND status='active') AS active_customers,
      (SELECT count(*)::int FROM users WHERE role='customer' AND created_at > now() - interval '30 days') AS new_customers,
      (SELECT coalesce(sum(CASE kind WHEN 'deposit' THEN amount_cents WHEN 'deposit_reversal' THEN -amount_cents END),0)::bigint FROM ledger_transactions) AS deposited,
      (SELECT coalesce(sum(CASE kind WHEN 'investment' THEN amount_cents WHEN 'investment_refund' THEN -amount_cents END),0)::bigint FROM ledger_transactions) AS invested,
      (SELECT coalesce(sum(amount_cents),0)::bigint FROM ledger_transactions WHERE kind='withdrawal_paid') AS withdrawn,
      (SELECT count(*)::int FROM deposits WHERE status='submitted') AS pending_deposits,
      (SELECT coalesce(sum(amount_cents),0)::bigint FROM deposits WHERE status='submitted') AS pending_deposit_cents,
      (SELECT count(*)::int FROM withdrawals WHERE status IN ('pending','approved')) AS pending_withdrawals,
      (SELECT coalesce(sum(amount_cents),0)::bigint FROM withdrawals WHERE status IN ('pending','approved')) AS pending_withdrawal_cents,
      (SELECT count(*)::int FROM plans WHERE is_active AND deleted_at IS NULL) AS active_plans,
      (SELECT count(*)::int FROM investments WHERE status='pending_approval') AS pending_investments,
      (SELECT count(*)::int FROM investments WHERE status='active') AS active_investments,
      (SELECT count(*)::int FROM investments WHERE status='matured' AND final_at IS NULL) AS matured_investments,
      (SELECT count(*)::int FROM investments WHERE status='completed') AS completed_investments,
      (SELECT count(*)::int FROM kyc_submissions WHERE status='pending') AS pending_kyc,
      (SELECT count(*)::int FROM risk_flags WHERE status<>'cleared') AS open_flags,
      (SELECT count(*)::int FROM tickets WHERE status='open') AS open_tickets`),
    one(db, `SELECT coalesce(sum(amount_cents) FILTER (WHERE account='available'),0)::bigint AS available,
      coalesce(sum(amount_cents) FILTER (WHERE account='invested'),0)::bigint AS invested,
      coalesce(sum(amount_cents) FILTER (WHERE account='withdrawal_hold'),0)::bigint AS withdrawal_hold FROM ledger_entries`),
    many(db, `SELECT to_char(m,'Mon') AS label, to_char(m,'FMMonth YYYY') AS title,
        coalesce(sum(CASE t.kind WHEN 'deposit' THEN t.amount_cents WHEN 'deposit_reversal' THEN -t.amount_cents END),0)::bigint AS deposits,
        coalesce(sum(CASE t.kind WHEN 'investment' THEN t.amount_cents WHEN 'investment_refund' THEN -t.amount_cents END),0)::bigint AS investments,
        coalesce(sum(CASE t.kind WHEN 'withdrawal_paid' THEN t.amount_cents END),0)::bigint AS withdrawals,
        coalesce(sum(CASE t.kind WHEN 'return' THEN t.amount_cents WHEN 'return_held' THEN t.amount_cents WHEN 'loss' THEN -t.amount_cents END),0)::bigint AS returns
      FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), '1 month') m
      LEFT JOIN ledger_transactions t ON t.created_at >= m AND t.created_at < m + interval '1 month' GROUP BY m ORDER BY m`),
    many(db, `SELECT t.id, t.reference, t.kind, t.amount_cents, t.description, t.created_at, u.full_name FROM ledger_transactions t JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC LIMIT 8`),
  ]);
  res.json({ stats, position, series, activity });
});

// ---------------------------------------------------------------- Plans
// A plan saves with whatever has been filled in. Anything a customer needs to see only matters once it is shown to them.
const note = (max) => z.string().trim().max(max, `Must be ${max} characters or fewer`).default('');
const draftCents = z.number().int('Use at most two decimal places').min(0, 'Enter an amount').max(100_000_000_00, 'Amount is too large').nullish().transform((v) => v ?? null);
const planBody = z.object({
  name: note(80), summary: note(200), description: note(4000), min_cents: draftCents, max_cents: draftCents,
  duration_days: z.number().int('Enter whole days').min(0, 'Enter the number of days').max(36500, 'Enter fewer days').nullish().transform((v) => v ?? null),
  return_model: z.enum(['variable', 'fixed']), return_period: z.enum(['daily', 'weekly', 'monthly', 'end']).default('end'),
  return_bps: z.number().min(0, 'Enter a percentage').max(1e9, 'Enter a smaller percentage').nullish().transform((v) => v ?? null),
  risk_level: z.enum(['low', 'medium', 'high']), risk_note: note(1000), terms: note(10000),
  is_active: z.boolean(), is_visible: z.boolean(),
});
const missing = (b) => [
  !b.name && 'a name', !b.min_cents && 'a minimum amount', !b.max_cents && 'a maximum amount', b.min_cents && b.max_cents && b.max_cents < b.min_cents && 'a maximum that is not below the minimum',
  !b.duration_days && 'the duration', b.return_bps === null && 'the return rate', !b.terms && 'the terms and conditions',
].filter(Boolean);
/** Unfinished plans stay hidden and closed, so customers never see or buy one. */
function readPlan(req) {
  const b = parse(planBody, req.body);
  const needs = missing(b);
  const hidden = needs.length > 0 && (b.is_visible || b.is_active);
  return { b: needs.length ? { ...b, is_visible: false, is_active: false } : b, result: { needs, hidden } };
}
const planValues = (b) => [b.name, b.summary, b.description, b.min_cents, b.max_cents, b.duration_days, b.return_model, b.return_bps, b.risk_level, b.risk_note, b.terms, b.is_active, b.is_visible, b.return_period];

adminRoutes.get('/plans', allow('plans.read'), async (_req, res) => {
  res.json(await many(db, `SELECT p.*, (SELECT count(*)::int FROM investments i WHERE i.plan_id=p.id AND i.status IN ('active','matured')) AS open_investments FROM plans p WHERE deleted_at IS NULL ORDER BY created_at DESC`));
});
adminRoutes.post('/plans', allow('plans'), async (req, res) => {
  const { b, result } = readPlan(req);
  const p = await db.tx(async (c) => {
    const row = await one(c, `INSERT INTO plans (name, summary, description, min_cents, max_cents, duration_days, return_model, return_bps, risk_level, risk_note, terms, is_active, is_visible, return_period) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`, planValues(b));
    await audit(c, req, 'plan.create', 'plan', row.id, b);
    return row;
  });
  res.status(201).json({ ...p, ...result });
});
adminRoutes.put('/plans/:id', allow('plans'), async (req, res) => {
  const { b, result } = readPlan(req);
  await db.tx(async (c) => {
    const row = await one(c, `UPDATE plans SET name=$1, summary=$2, description=$3, min_cents=$4, max_cents=$5, duration_days=$6, return_model=$7, return_bps=$8, risk_level=$9, risk_note=$10, terms=$11, is_active=$12, is_visible=$13, return_period=$14 WHERE id=$15 AND deleted_at IS NULL RETURNING id`, [...planValues(b), id(req)]);
    if (!row) fail(404, 'Plan not found.');
    await audit(c, req, 'plan.update', 'plan', row.id, b); // running investments keep the terms they were sold with
  });
  res.json(result);
});
adminRoutes.post('/plans/:id/image', allow('plans'), upload.single('image'), async (req, res) => {
  if (!req.file) fail(400, 'Choose an image.');
  await db.tx(async (c) => {
    const fileId = await saveFile(c, req.file, 'plan_image', req.user.id);
    (await one(c, 'UPDATE plans SET image_file_id=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING id', [id(req), fileId])) ?? fail(404, 'Plan not found.');
    await audit(c, req, 'plan.image', 'plan', req.params.id);
  });
  ok(res);
});
adminRoutes.delete('/plans/:id', allow('plans'), async (req, res) => {
  await db.tx(async (c) => {
    (await one(c, 'UPDATE plans SET deleted_at=now(), is_active=false, is_visible=false WHERE id=$1 AND deleted_at IS NULL RETURNING id', [id(req)])) ?? fail(404, 'Plan not found.');
    await audit(c, req, 'plan.delete', 'plan', req.params.id);
  });
  ok(res);
});

// ---------------------------------------------------------------- Payment methods
const methodBody = z.object({
  kind: z.enum(['bank', 'crypto', 'other']), name: text(80, 2), currency: text(12, 2).transform((v) => v.toUpperCase()),
  units_per_usd: z.number().positive().max(1e12).nullish().transform((v) => v ?? null),
  bank_name: optText(100), account_name: optText(120), account_number: optText(60), routing_info: optText(200),
  network: z.enum(['bitcoin', 'ethereum', 'bsc', 'tron', 'other']).nullish().transform((v) => v ?? null),
  address: optText(150), token_contract: optText(100), token_decimals: z.number().int().min(0).max(30).nullish().transform((v) => v ?? null),
  instructions: text(2000), min_cents: cents, is_active: z.boolean(), verified_only: z.boolean(),
}).superRefine((m, ctx) => {
  const need = m.kind === 'bank' ? ['bank_name', 'account_name', 'account_number'] : m.kind === 'crypto' ? ['network', 'address'] : [];
  for (const k of need) if (!m[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'This field is required' });
});
const M_COLS = ['kind', 'name', 'currency', 'units_per_usd', 'bank_name', 'account_name', 'account_number', 'routing_info', 'network', 'address', 'token_contract', 'token_decimals', 'instructions', 'min_cents', 'is_active', 'verified_only'];

adminRoutes.get('/payment-methods', allow('payment_methods.read'), async (_req, res) => {
  const rows = await many(db, 'SELECT * FROM payment_methods WHERE deleted_at IS NULL ORDER BY created_at DESC');
  res.json(rows.map((m) => ({ ...m, auto_verify: canVerify(m) })));
});
adminRoutes.post('/payment-methods', allow('payment_methods'), async (req, res) => {
  const b = parse(methodBody, req.body);
  const row = await db.tx(async (c) => {
    const r = await one(c, `INSERT INTO payment_methods (${M_COLS}) VALUES (${M_COLS.map((_, i) => `$${i + 1}`)}) RETURNING id`, M_COLS.map((k) => b[k]));
    await audit(c, req, 'payment_method.create', 'payment_method', r.id, b);
    return r;
  });
  res.status(201).json(row);
});
adminRoutes.put('/payment-methods/:id', allow('payment_methods'), async (req, res) => {
  const b = parse(methodBody, req.body);
  await db.tx(async (c) => {
    const before = (await one(c, 'SELECT * FROM payment_methods WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id(req)])) ?? fail(404, 'Payment method not found.');
    await c.query(`UPDATE payment_methods SET ${M_COLS.map((k, i) => `${k}=$${i + 2}`)} WHERE id=$1`, [before.id, ...M_COLS.map((k) => b[k])]);
    await audit(c, req, 'payment_method.update', 'payment_method', before.id, { before: { address: before.address, account_number: before.account_number, is_active: before.is_active }, after: b });
  });
  ok(res);
});
adminRoutes.delete('/payment-methods/:id', allow('payment_methods'), async (req, res) => {
  await db.tx(async (c) => {
    (await one(c, 'UPDATE payment_methods SET deleted_at=now(), is_active=false WHERE id=$1 AND deleted_at IS NULL RETURNING id', [id(req)])) ?? fail(404, 'Payment method not found.');
    await audit(c, req, 'payment_method.delete', 'payment_method', req.params.id);
  });
  ok(res);
});

// ---------------------------------------------------------------- Customers
adminRoutes.get('/customers', allow('customers.read'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT u.id, u.full_name, u.email, u.country, u.status, u.kyc_status, u.email_verified_at, u.created_at,
      (SELECT coalesce(sum(amount_cents),0)::bigint FROM ledger_entries e WHERE e.user_id=u.id) AS balance_cents, count(*) OVER()::int AS _total
    FROM users u WHERE role='customer' AND ($1::text IS NULL OR full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1)
      AND ($2::text IS NULL OR status=$2) AND ($3::text IS NULL OR kyc_status=$3) ORDER BY created_at DESC LIMIT $4 OFFSET $5`,
  [search(req), oneOf(req.query.status, ['active', 'suspended']), oneOf(req.query.kyc, ['none', 'pending', 'approved', 'rejected']), p.size, p.offset]), p));
});
adminRoutes.get('/customers/:id', allow('customers.read'), async (req, res) => {
  const u = (await one(db, `SELECT id, full_name, email, phone, country, address, status, status_reason, kyc_status, email_verified_at, last_login_at, created_at FROM users WHERE id=$1 AND role='customer'`, [id(req)])) ?? fail(404, 'Customer not found.');
  const [bal, investments, deposits, withdrawals, transactions, flags] = await Promise.all([
    balances(db, u.id),
    many(db, `SELECT id, reference, plan_snapshot->>'name' AS plan_name, amount_cents, status, created_at FROM investments WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [u.id]),
    many(db, `SELECT id, reference, method_snapshot->>'name' AS method_name, amount_cents, status, created_at FROM deposits WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [u.id]),
    many(db, `SELECT id, reference, destination_snapshot->>'label' AS destination, amount_cents, status, created_at FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [u.id]),
    many(db, 'SELECT id, reference, kind, amount_cents, description, created_at FROM ledger_transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [u.id]),
    one(db, `SELECT count(*)::int AS n FROM risk_flags WHERE user_id=$1 AND status<>'cleared'`, [u.id]),
  ]);
  res.json({ ...u, balances: bal, investments, deposits, withdrawals, transactions, open_flags: flags.n });
});
adminRoutes.post('/customers/:id/suspend', allow('customers.manage'), async (req, res) => {
  const b = parse(reason, req.body);
  await db.tx(async (c) => {
    const u = (await one(c, `UPDATE users SET status='suspended', status_reason=$2 WHERE id=$1 AND role='customer' RETURNING id, email, full_name`, [id(req), b.reason])) ?? fail(404, 'Customer not found.');
    await c.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [u.id]);
    await audit(c, req, 'customer.suspend', 'user', u.id, b);
    await queueEmail(c, u.email, 'Account suspended', `Hello ${u.full_name},\n\nYour account has been suspended. Reason: ${b.reason}\n\nReply through our contact page if you think this is a mistake:\n${config.appUrl}/contact`);
  });
  ok(res);
});
adminRoutes.post('/customers/:id/reactivate', allow('customers.manage'), async (req, res) => {
  await db.tx(async (c) => {
    const u = (await one(c, `UPDATE users SET status='active', status_reason=NULL WHERE id=$1 AND role='customer' RETURNING id`, [id(req)])) ?? fail(404, 'Customer not found.');
    await audit(c, req, 'customer.reactivate', 'user', u.id);
    await notify(c, u.id, 'account', 'Account reactivated', 'Your account is active again. You can log in as usual.');
  });
  ok(res);
});

// ---------------------------------------------------------------- Compliance (KYC + AML)
adminRoutes.get('/kyc', allow('compliance'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT k.*, u.email, u.full_name, count(*) OVER()::int AS _total FROM kyc_submissions k JOIN users u ON u.id=k.user_id WHERE ($1::text IS NULL OR k.status=$1) ORDER BY k.created_at DESC LIMIT $2 OFFSET $3`, [oneOf(req.query.status, ['pending', 'approved', 'rejected']), p.size, p.offset]), p));
});
adminRoutes.post('/kyc/:id/:decision', allow('compliance'), async (req, res) => {
  const decision = { approve: 'approved', reject: 'rejected' }[req.params.decision] ?? fail(404, 'Not found.');
  const note = decision === 'rejected' ? parse(reason, req.body).reason : null;
  await db.tx(async (c) => {
    const k = (await one(c, `UPDATE kyc_submissions SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=now() WHERE id=$1 AND status='pending' RETURNING *`, [id(req), decision, note, req.user.id])) ?? fail(409, 'This submission has already been reviewed.');
    await c.query('UPDATE users SET kyc_status=$2, full_name=CASE WHEN $2=\'approved\' THEN $3 ELSE full_name END WHERE id=$1', [k.user_id, decision, k.legal_name]);
    await audit(c, req, `kyc.${req.params.decision}`, 'user', k.user_id, { note });
    await notify(c, k.user_id, 'account', decision === 'approved' ? 'Identity verified' : 'Identity verification declined',
      decision === 'approved' ? 'Your identity has been verified. You now have full access to your account.' : `We could not verify your identity. Reason: ${note} You can submit new documents from your profile.`, '/dashboard/profile');
  });
  ok(res);
});
adminRoutes.get('/flags', allow('compliance'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT f.*, u.full_name, u.email, count(*) OVER()::int AS _total FROM risk_flags f JOIN users u ON u.id=f.user_id WHERE ($1::text IS NULL OR f.status=$1) ORDER BY f.created_at DESC LIMIT $2 OFFSET $3`, [oneOf(req.query.status, ['open', 'cleared', 'escalated']), p.size, p.offset]), p));
});
adminRoutes.post('/flags/:id', allow('compliance'), async (req, res) => {
  const b = parse(z.object({ status: z.enum(['cleared', 'escalated']), reason: text(500, 5) }), req.body);
  await db.tx(async (c) => {
    const f = (await one(c, `UPDATE risk_flags SET status=$2, resolution_note=$3, resolved_by=$4, resolved_at=now() WHERE id=$1 AND status<>'cleared' RETURNING source_reference, rule`, [id(req), b.status, b.reason, req.user.id])) ?? fail(409, 'This flag is already cleared.');
    await audit(c, req, `flag.${b.status}`, 'risk_flag', f.source_reference, { rule: f.rule, reason: b.reason });
  });
  ok(res);
});

// ---------------------------------------------------------------- Deposits
const DEPOSIT_STATUS = ['awaiting_payment', 'submitted', 'approved', 'rejected', 'cancelled', 'reversed'];
adminRoutes.get('/deposits', allow('deposits.read'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT d.id, d.reference, d.amount_cents, d.credited_cents, d.status, d.method_snapshot->>'name' AS method_name, d.created_at, d.submitted_at, u.full_name, u.email,
      EXISTS (SELECT 1 FROM risk_flags f WHERE f.source_id=d.id AND f.status<>'cleared') AS flagged, count(*) OVER()::int AS _total
    FROM deposits d JOIN users u ON u.id=d.user_id WHERE ($1::text IS NULL OR d.status=$1) AND ($2::text IS NULL OR d.reference ILIKE $2 OR u.full_name ILIKE $2 OR u.email ILIKE $2 OR d.tx_hash ILIKE $2)
    ORDER BY d.created_at DESC LIMIT $3 OFFSET $4`, [oneOf(req.query.status, DEPOSIT_STATUS), search(req), p.size, p.offset]), p));
});
adminRoutes.get('/deposits/:id', allow('deposits.read'), async (req, res) => {
  const d = (await one(db, `SELECT d.*, d.method_snapshot->>'name' AS method_name, u.full_name, u.email, u.kyc_status, r.full_name AS reviewer, i.reference AS investment_reference FROM deposits d JOIN users u ON u.id=d.user_id LEFT JOIN users r ON r.id=d.reviewed_by LEFT JOIN investments i ON i.id=d.investment_id WHERE d.id=$1`, [id(req)])) ?? fail(404, 'Deposit not found.');
  const flags = await many(db, 'SELECT id, rule, detail, status, resolution_note FROM risk_flags WHERE source_id=$1', [d.id]);
  res.json({ ...d, flags, can_verify: canVerify(d.method_snapshot) });
});
adminRoutes.post('/deposits/:id/verify', allow('deposits'), async (req, res) => {
  const d = (await one(db, 'SELECT * FROM deposits WHERE id=$1', [id(req)])) ?? fail(404, 'Deposit not found.');
  if (d.status !== 'submitted' || !d.tx_hash || !canVerify(d.method_snapshot)) fail(409, 'This deposit cannot be checked automatically.');
  let check;
  try { check = await verifyDeposit(d); } catch (err) { console.error('Chain lookup failed:', err.message); fail(502, 'The blockchain service could not be reached. Try again shortly.'); }
  await db.tx(async (c) => {
    await c.query('UPDATE deposits SET chain_check=$2 WHERE id=$1', [d.id, JSON.stringify(check)]);
    await audit(c, req, 'deposit.verify', 'deposit', d.reference, { confirmed: check.confirmed, received: check.received, warnings: check.warnings });
  });
  res.json(check);
});
adminRoutes.post('/deposits/:id/approve', allow('deposits'), async (req, res) => {
  const b = parse(z.object({ payment_reference: optText(120), credited_cents: cents, override_reason: optText(500) }), req.body);
  if (b.override_reason && b.override_reason.length < 5) fail(400, 'Give a fuller reason.');
  await db.tx((c) => funds.approveDeposit(c, req, id(req), b));
  ok(res);
});
adminRoutes.post('/deposits/:id/reject', allow('deposits'), async (req, res) => {
  const b = parse(reason, req.body);
  await db.tx((c) => funds.rejectDeposit(c, req, id(req), b.reason));
  ok(res);
});
adminRoutes.post('/deposits/:id/reverse', async (req, res) => {
  if (req.user.role !== 'super_admin') fail(403, 'Only a super admin can reverse a credited deposit.');
  const b = parse(reason, req.body);
  await db.tx((c) => funds.reverseDeposit(c, req, id(req), b.reason));
  ok(res);
});

// ---------------------------------------------------------------- Investments
const INVESTMENT_STATUS = ['pending_payment', 'pending_approval', 'active', 'matured', 'completed', 'rejected', 'cancelled'];
adminRoutes.get('/investments', allow('investments.read'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT i.id, i.reference, i.plan_snapshot->>'name' AS plan_name, i.amount_cents, i.earnings_cents, i.loss_cents, i.status, i.funding, i.final_at, i.starts_at, i.matures_at, i.created_at, u.full_name, u.email, count(*) OVER()::int AS _total
    FROM investments i JOIN users u ON u.id=i.user_id WHERE ($1::text IS NULL OR i.status=$1) AND ($2::text IS NULL OR i.reference ILIKE $2 OR u.full_name ILIKE $2 OR u.email ILIKE $2)
    ORDER BY CASE WHEN $1 IN ('active','matured') THEN i.matures_at END NULLS LAST, i.created_at DESC LIMIT $3 OFFSET $4`, [oneOf(req.query.status, INVESTMENT_STATUS), search(req), p.size, p.offset]), p));
});
adminRoutes.get('/investments/:id', allow('investments.read'), async (req, res) => {
  const i = (await one(db, 'SELECT i.*, u.full_name, u.email FROM investments i JOIN users u ON u.id=i.user_id WHERE i.id=$1', [id(req)])) ?? fail(404, 'Investment not found.');
  const [returns, deposit] = await Promise.all([
    many(db, 'SELECT r.id, r.amount_cents, r.basis, r.created_at, u.full_name AS recorded_by FROM investment_returns r LEFT JOIN users u ON u.id=r.recorded_by WHERE investment_id=$1 ORDER BY r.created_at DESC', [i.id]),
    one(db, 'SELECT id, reference, status FROM deposits WHERE investment_id=$1', [i.id]),
  ]);
  res.json({ ...i, returns, deposit: deposit ?? null });
});
adminRoutes.post('/investments/:id/approve', allow('investments'), async (req, res) => { await db.tx((c) => funds.approveInvestment(c, req, id(req))); ok(res); });
adminRoutes.post('/investments/:id/reject', allow('investments'), async (req, res) => {
  const b = parse(reason, req.body);
  await db.tx((c) => funds.rejectInvestment(c, req, id(req), b.reason));
  ok(res);
});
adminRoutes.post('/investments/:id/returns', allow('investments'), async (req, res) => {
  const b = parse(z.object({
    amount_cents: z.number('Enter an amount').int().min(-10_000_000_000).max(10_000_000_000).refine((n) => n !== 0, 'Enter an amount'),
    basis: text(500, 10), request_key: z.uuid(),
  }), req.body);
  await db.tx((c) => funds.recordReturn(c, req, id(req), b));
  ok(res);
});
adminRoutes.post('/investments/:id/settle', allow('investments'), async (req, res) => { await db.tx((c) => funds.settleInvestment(c, req, id(req))); ok(res); });

// ---------------------------------------------------------------- Withdrawals
adminRoutes.get('/withdrawals', allow('withdrawals.read'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, `SELECT w.id, w.reference, w.amount_cents, w.destination_snapshot AS destination, w.status, w.payment_reference, w.review_note, w.created_at, w.reviewed_at, w.completed_at, w.user_id, u.full_name, u.email, u.kyc_status,
      (SELECT coalesce(json_agg(json_build_object('id', f.id, 'rule', f.rule, 'detail', f.detail, 'status', f.status)), '[]') FROM risk_flags f WHERE f.source_id=w.id) AS flags, count(*) OVER()::int AS _total
    FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE ($1::text IS NULL OR w.status=$1) AND ($2::text IS NULL OR w.reference ILIKE $2 OR u.full_name ILIKE $2 OR u.email ILIKE $2)
    ORDER BY w.created_at DESC LIMIT $3 OFFSET $4`, [oneOf(req.query.status, ['pending', 'approved', 'completed', 'rejected', 'cancelled']), search(req), p.size, p.offset]), p));
});
adminRoutes.post('/withdrawals/:id/approve', allow('withdrawals'), async (req, res) => { await db.tx((c) => funds.approveWithdrawal(c, req, id(req))); ok(res); });
adminRoutes.post('/withdrawals/:id/reject', allow('withdrawals'), async (req, res) => {
  const b = parse(reason, req.body);
  await db.tx((c) => funds.rejectWithdrawal(c, req, id(req), b.reason));
  ok(res);
});
adminRoutes.post('/withdrawals/:id/complete', allow('withdrawals'), async (req, res) => {
  const b = parse(z.object({ payment_reference: text(200, 3) }), req.body);
  await db.tx((c) => funds.completeWithdrawal(c, req, id(req), b.payment_reference));
  ok(res);
});

// ---------------------------------------------------------------- Notifications
adminRoutes.get('/announcements', allow('notifications'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, 'SELECT a.*, u.full_name AS author, count(*) OVER()::int AS _total FROM announcements a JOIN users u ON u.id=a.created_by ORDER BY a.created_at DESC LIMIT $1 OFFSET $2', [p.size, p.offset]), p));
});
adminRoutes.post('/announcements', allow('notifications'), async (req, res) => {
  const b = parse(z.object({ title: text(120, 3), body: text(2000, 5), email: z.boolean() }), req.body);
  const n = await db.tx(async (c) => {
    const r = await c.query(`INSERT INTO notifications (user_id, type, title, body) SELECT id, 'announcement', $1, $2 FROM users WHERE role='customer' AND status='active' RETURNING id`, [b.title, b.body]);
    if (b.email) await c.query(`INSERT INTO email_outbox (recipient, subject, body) SELECT email, $1, $2 FROM users WHERE role='customer' AND status='active' AND email_notifications AND email_verified_at IS NOT NULL`, [b.title, `${b.body}\n\nBluevine Trust`]);
    await c.query('INSERT INTO announcements (title, body, recipients, created_by) VALUES ($1,$2,$3,$4)', [b.title, b.body, r.rows.length, req.user.id]);
    await audit(c, req, 'announcement.send', null, null, { title: b.title, recipients: r.rows.length, email: b.email });
    return r.rows.length;
  });
  res.status(201).json({ recipients: n });
});

// ---------------------------------------------------------------- Reports
const EXPORTS = {
  ledger: `SELECT t.created_at AS date, t.reference, u.email AS customer, t.kind AS type, (t.amount_cents/100.0)::numeric(20,2)::text AS amount_usd, t.description, t.source_reference AS related FROM ledger_transactions t JOIN users u ON u.id=t.user_id WHERE t.created_at >= $1 AND t.created_at < $2 ORDER BY t.created_at`,
  deposits: `SELECT d.created_at AS date, d.reference, u.email AS customer, d.method_snapshot->>'name' AS method, d.status, (d.amount_cents/100.0)::numeric(20,2)::text AS requested_usd, (d.credited_cents/100.0)::numeric(20,2)::text AS credited_usd, d.payment_reference, d.tx_hash, d.reviewed_at FROM deposits d JOIN users u ON u.id=d.user_id WHERE d.created_at >= $1 AND d.created_at < $2 ORDER BY d.created_at`,
  withdrawals: `SELECT w.created_at AS date, w.reference, u.email AS customer, w.destination_snapshot->>'label' AS destination, w.status, (w.amount_cents/100.0)::numeric(20,2)::text AS amount_usd, w.payment_reference, w.completed_at FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.created_at >= $1 AND w.created_at < $2 ORDER BY w.created_at`,
  investments: `SELECT i.created_at AS date, i.reference, u.email AS customer, i.plan_snapshot->>'name' AS plan, i.status, (i.amount_cents/100.0)::numeric(20,2)::text AS amount_usd, (i.earnings_cents/100.0)::numeric(20,2)::text AS earnings_usd, (i.loss_cents/100.0)::numeric(20,2)::text AS loss_usd, i.starts_at, i.matures_at FROM investments i JOIN users u ON u.id=i.user_id WHERE i.created_at >= $1 AND i.created_at < $2 ORDER BY i.created_at`,
};
const range = (req) => {
  const r = parse(z.object({ from: z.iso.date('Choose a start date'), to: z.iso.date('Choose an end date') }), req.query);
  if (r.from > r.to) fail(400, 'The start date must be before the end date.');
  return [`${r.from}T00:00:00Z`, new Date(Date.parse(`${r.to}T00:00:00Z`) + 864e5).toISOString()];
};
adminRoutes.get('/reports', allow('reports'), async (req, res) => {
  const [totals, accounts] = await Promise.all([
    many(db, 'SELECT kind, count(*)::int AS count, sum(amount_cents)::bigint AS total_cents FROM ledger_transactions WHERE created_at >= $1 AND created_at < $2 GROUP BY kind ORDER BY total_cents DESC', range(req)),
    many(db, 'SELECT account, sum(amount_cents)::bigint AS balance_cents FROM ledger_entries GROUP BY account'),
  ]);
  const a = Object.fromEntries(accounts.map((x) => [x.account, x.balance_cents]));
  const owed = (a.available ?? 0) + (a.invested ?? 0) + (a.withdrawal_hold ?? 0);
  // Cash received from customers less cash paid out. If it is below what is owed, returns were credited that this cash does not cover.
  const net_cash = -(a.platform_cash ?? 0);
  res.json({ totals, position: { owed, net_cash, net_returns: -(a.platform_returns ?? 0), balanced: owed === net_cash - (a.platform_returns ?? 0) } });
});
adminRoutes.get('/reports/:name', allow('reports'), async (req, res) => {
  const sql = Object.hasOwn(EXPORTS, req.params.name) ? EXPORTS[req.params.name] : fail(404, 'Report not found.');
  const rows = await many(db, sql, range(req));
  await audit(db, req, 'report.export', 'report', req.params.name, { from: req.query.from, to: req.query.to, rows: rows.length });
  sendCsv(res, `bluevine-${req.params.name}-${req.query.from}-to-${req.query.to}.csv`, rows);
});

// ---------------------------------------------------------------- Website content, settings
adminRoutes.get('/content', allow('content'), async (_req, res) => res.json(await getSite(db, 'content')));
adminRoutes.put('/content', allow('content'), async (req, res) => {
  const long = text(30000, 20);
  const b = parse(z.object({ hero_title: text(120, 5), hero_subtitle: text(300, 5), about: long, terms: long, privacy: long, withdrawal_policy: long, risk: long, faqs: z.array(z.object({ q: text(200, 3), a: text(2000, 3) })).max(40) }), req.body);
  await db.tx(async (c) => {
    const before = await getSite(c, 'content');
    await saveSite(c, 'content', b);
    await audit(c, req, 'content.update', null, null, { changed: Object.keys(b).filter((k) => JSON.stringify(b[k]) !== JSON.stringify(before[k])) });
  });
  ok(res);
});
adminRoutes.get('/settings', allow('settings'), async (_req, res) => res.json({ ...(await getSite(db, 'settings')), integrations: { email: emailReady, email_problem: await emailProblem(), storage: Boolean(config.s3) || config.production, bitcoin: true, ethereum: Boolean(config.rpcUrls.ethereum), bsc: Boolean(config.rpcUrls.bsc) } }));
adminRoutes.put('/settings', allow('settings'), async (req, res) => {
  const opt = z.string().trim().max(300);
  const b = parse(z.object({
    accepting_funds: z.boolean(), kyc_for_investment: z.boolean(), kyc_for_withdrawal: z.boolean(), min_withdrawal_cents: cents, aml_large_cents: cents, aml_daily_count: z.number().int().min(1).max(1000),
    legal_entity: opt, registration_number: opt, support_email: z.union([z.literal(''), z.email('Enter a valid email address')]), support_phone: opt, office_address: opt,
  }), req.body);
  await db.tx(async (c) => {
    const before = await getSite(c, 'settings');
    await saveSite(c, 'settings', b);
    const changes = Object.fromEntries(Object.keys(DEFAULTS.settings).filter((k) => b[k] !== before[k]).map((k) => [k, { from: before[k], to: b[k] }]));
    await audit(c, req, 'settings.update', null, null, changes);
  });
  ok(res);
});

// ---------------------------------------------------------------- Support
adminRoutes.get('/tickets', allow('support'), async (req, res) => {
  const p = pageOf(req);
  res.json(paged(await many(db, 'SELECT *, count(*) OVER()::int AS _total FROM tickets WHERE ($1::text IS NULL OR status=$1) ORDER BY updated_at DESC LIMIT $2 OFFSET $3', [oneOf(req.query.status, ['open', 'answered', 'closed']), p.size, p.offset]), p));
});
adminRoutes.get('/tickets/:id', allow('support'), async (req, res) => {
  const t = (await one(db, 'SELECT * FROM tickets WHERE id=$1', [id(req)])) ?? fail(404, 'Request not found.');
  res.json({ ...t, messages: await many(db, 'SELECT m.id, m.from_staff, m.body, m.created_at, u.full_name AS author FROM ticket_messages m LEFT JOIN users u ON u.id=m.author_id WHERE ticket_id=$1 ORDER BY m.created_at', [t.id]) });
});
adminRoutes.post('/tickets/:id/messages', allow('support'), async (req, res) => {
  const b = parse(z.object({ message: text(4000) }), req.body);
  await db.tx(async (c) => {
    const t = (await one(c, `UPDATE tickets SET status='answered', updated_at=now() WHERE id=$1 RETURNING *`, [id(req)])) ?? fail(404, 'Request not found.');
    await c.query('INSERT INTO ticket_messages (ticket_id, author_id, from_staff, body) VALUES ($1,$2,true,$3)', [t.id, req.user.id, b.message]);
    if (t.user_id) await c.query(`INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1,'support','Support replied',$2,'/dashboard/support')`, [t.user_id, `There is a reply to "${t.subject}" (${t.reference}).`]);
    // They asked the question, so the answer is emailed even when they have turned notification emails off.
    const answer = t.user_id ? `To answer, open Support in your dashboard:\n${config.appUrl}/dashboard/support` : `To write to us again, use our contact page:\n${config.appUrl}/contact`;
    await queueEmail(c, t.email, `Re: ${t.subject} (${t.reference})`, `Hello ${t.name},\n\n${b.message}\n\nBluevine Trust Support\n\n${answer}`);
  });
  ok(res);
});
adminRoutes.post('/tickets/:id/close', allow('support'), async (req, res) => {
  (await one(db, `UPDATE tickets SET status='closed', updated_at=now() WHERE id=$1 RETURNING id`, [id(req)])) ?? fail(404, 'Request not found.');
  ok(res);
});

// ---------------------------------------------------------------- Team and audit log
const invite = async (c, email, name, userId) => {
  const t = await issueToken(c, userId, 'reset', 72);
  await queueEmail(c, email, 'Your Bluevine Trust staff account', `Hello ${name},\n\nA staff account was created for you. Choose your password here:\n\n${config.appUrl}/reset-password?token=${t}\n\nThe link works for 72 hours.`);
};
adminRoutes.get('/team', allow('team'), async (_req, res) => {
  res.json({ members: await many(db, `SELECT id, full_name, email, role, status, last_login_at, created_at FROM users WHERE role<>'customer' ORDER BY created_at`), roles: STAFF_ROLES.map((r) => ({ value: r, label: ROLES[r].label, can: ROLES[r].can })) });
});
adminRoutes.post('/team', allow('team'), async (req, res) => {
  const b = parse(z.object({ full_name: text(100, 2), email: z.email('Enter a valid email address').transform((v) => v.toLowerCase()), role: z.enum(STAFF_ROLES) }), req.body);
  const unusable = await hashPassword(crypto.randomUUID() + crypto.randomUUID());
  await db.tx(async (c) => {
    const u = await one(c, 'INSERT INTO users (email, password_hash, full_name, role) VALUES ($1,$2,$3,$4) ON CONFLICT (lower(email)) DO NOTHING RETURNING id', [b.email, unusable, b.full_name, b.role]);
    if (!u) fail(409, 'This email is already in use.', { fields: { email: 'Already in use' } });
    await invite(c, b.email, b.full_name, u.id);
    await audit(c, req, 'team.invite', 'user', u.id, b);
  });
  res.status(201).json({ ok: true });
});
adminRoutes.patch('/team/:id', allow('team'), async (req, res) => {
  const b = parse(z.object({ role: z.enum(STAFF_ROLES), status: z.enum(['active', 'suspended']) }), req.body);
  if (id(req) === req.user.id) fail(409, 'You cannot change your own access.');
  await db.tx(async (c) => {
    const u = (await one(c, `UPDATE users SET role=$2, status=$3 WHERE id=$1 AND role<>'customer' RETURNING id`, [req.params.id, b.role, b.status])) ?? fail(404, 'Team member not found.');
    if (b.status === 'suspended') await c.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [u.id]);
    await audit(c, req, 'team.update', 'user', u.id, b);
  });
  ok(res);
});
adminRoutes.get('/audit', allow('audit'), async (req, res) => {
  const p = pageOf(req, 25);
  res.json(paged(await many(db, `SELECT a.*, u.full_name AS actor, u.email AS actor_email, count(*) OVER()::int AS _total FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE ($1::text IS NULL OR a.action ILIKE $1 OR a.target_id ILIKE $1 OR u.full_name ILIKE $1 OR u.email ILIKE $1) ORDER BY a.id DESC LIMIT $2 OFFSET $3`, [search(req), p.size, p.offset]), p));
});

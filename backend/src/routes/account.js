import { Router } from 'express';
import { z } from 'zod';
import { db, many, one } from '../db.js';
import { cents, fail, id, optText, paged, pageOf, parse, phone, reference, sendCsv, text } from '../http.js';
import { checkPassword, hashPassword, requireCustomer, requireUser } from '../auth.js';
import * as funds from '../funds.js';
import { balances, LEDGER_KINDS } from '../ledger.js';
import { limits } from '../limits.js';
import { audit, notify } from '../notify.js';
import { can } from '../permissions.js';
import { getSite } from '../site.js';
import { saveFile, sendFile, upload } from '../storage.js';
import { password, publicUser } from './auth.js';

export const accountRoutes = Router();
accountRoutes.use(requireUser);

// ---------------------------------------------------------------- Shared by customers and staff
accountRoutes.post('/password', limits.login, async (req, res) => {
  const b = parse(z.object({ current_password: z.string().min(1, 'Enter your current password').max(200), password }), req.body);
  const { password_hash } = await one(db, 'SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await checkPassword(b.current_password, password_hash))) fail(400, 'Your current password is incorrect.', { fields: { current_password: 'Incorrect password' } });
  const hash = await hashPassword(b.password);
  await db.tx(async (c) => {
    await c.query('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, hash]);
    await c.query('UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL', [req.user.id, req.sessionId]);
    await audit(c, req, 'account.password_change');
    await notify(c, req.user.id, 'security', 'Password changed', 'Your password was changed and other devices were signed out. If this was not you, contact support immediately.');
  });
  res.json({ ok: true });
});
accountRoutes.get('/sessions', async (req, res) => {
  const rows = await many(db, 'SELECT id, user_agent, ip, last_used_at, created_at FROM sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY last_used_at DESC LIMIT 50', [req.user.id]);
  res.json(rows.map((s) => ({ ...s, current: s.id === req.sessionId })));
});
accountRoutes.delete('/sessions/:id', async (req, res) => {
  await db.query('UPDATE sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2', [id(req), req.user.id]);
  res.json({ ok: true });
});
accountRoutes.patch('/profile', async (req, res) => {
  const b = parse(z.object({ full_name: text(100, 2), phone: z.union([z.literal('').transform(() => null), phone]).nullish().transform((v) => v || null), country: optText(60), address: optText(300), email_notifications: z.boolean() }), req.body);
  if (req.user.kyc_status === 'approved' && b.full_name !== req.user.full_name) fail(409, 'Your name is locked because your identity is verified. Contact support to change it.');
  const u = await one(db, 'UPDATE users SET full_name=$2, phone=$3, country=$4, address=$5, email_notifications=$6 WHERE id=$1 RETURNING *', [req.user.id, b.full_name, b.phone, b.country, b.address, b.email_notifications]);
  res.json(publicUser(u));
});
accountRoutes.get('/notifications', async (req, res) => {
  const p = pageOf(req, 20);
  const rows = await many(db, 'SELECT id, type, title, body, link, read_at, created_at, count(*) OVER()::int AS _total FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [req.user.id, p.size, p.offset]);
  const { unread } = await one(db, 'SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ ...paged(rows, p), unread });
});
accountRoutes.post('/notifications/read', async (req, res) => {
  await db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
});
accountRoutes.get('/files/:id', async (req, res) => {
  const f = await one(db, 'SELECT * FROM files WHERE id=$1', [id(req)]);
  const staffOk = f && can(req.user.role, f.purpose === 'kyc' ? 'compliance' : 'deposits.read');
  if (!f || (f.owner_id !== req.user.id && !staffOk)) fail(404, 'Not found.');
  if (f.purpose === 'kyc' && f.owner_id !== req.user.id) await audit(db, req, 'kyc.view_document', 'user', f.owner_id, { file: f.id });
  await sendFile(res, f);
});

// ---------------------------------------------------------------- Customers only
accountRoutes.use(requireCustomer);

accountRoutes.get('/overview', async (req, res) => {
  const u = req.user.id;
  const [bal, totals, counts, recent, series, upcoming] = await Promise.all([
    balances(db, u),
    one(db, `SELECT coalesce(sum(CASE kind WHEN 'investment' THEN amount_cents WHEN 'investment_refund' THEN -amount_cents END),0)::bigint AS invested,
                    coalesce(sum(CASE kind WHEN 'return' THEN amount_cents WHEN 'return_held' THEN amount_cents WHEN 'loss' THEN -amount_cents END),0)::bigint AS earnings
             FROM ledger_transactions WHERE user_id=$1`, [u]),
    one(db, `SELECT (SELECT count(*)::int FROM investments WHERE user_id=$1 AND status IN ('active','matured')) AS active,
                    (SELECT count(*)::int FROM investments WHERE user_id=$1 AND status='completed') AS completed,
                    (SELECT count(*)::int FROM deposits WHERE user_id=$1 AND status IN ('awaiting_payment','submitted')) AS pending_deposits,
                    (SELECT coalesce(sum(amount_cents),0)::bigint FROM deposits WHERE user_id=$1 AND status IN ('awaiting_payment','submitted')) AS pending_deposit_cents`, [u]),
    many(db, 'SELECT id, reference, kind, amount_cents, description, created_at FROM ledger_transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 6', [u]),
    many(db, `SELECT to_char(m,'Mon') AS label, to_char(m,'FMMonth YYYY') AS title,
                (SELECT coalesce(sum(e.amount_cents),0)::bigint FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id
                 WHERE e.user_id=$1 AND t.created_at < m + interval '1 month') AS value
              FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), '1 month') m`, [u]),
    many(db, `SELECT id, reference, plan_snapshot->>'name' AS plan_name, amount_cents, earnings_cents, status, final_at, starts_at, matures_at FROM investments WHERE user_id=$1 AND status IN ('active','matured') ORDER BY matures_at LIMIT 4`, [u]),
  ]);
  res.json({ balances: bal, totals, counts, recent, series, upcoming });
});

accountRoutes.get('/kyc', async (req, res) => {
  res.json({ status: req.user.kyc_status, latest: (await one(db, 'SELECT legal_name, document_type, status, review_note, created_at, reviewed_at FROM kyc_submissions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1', [req.user.id])) ?? null });
});
accountRoutes.post('/kyc', limits.money, upload.fields([{ name: 'document', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]), async (req, res) => {
  const b = parse(z.object({
    legal_name: text(120, 2), address: text(300, 5), country: text(60, 2), document_number: text(60, 3),
    document_type: z.enum(['passport', 'national_id', 'drivers_licence', 'voters_card'], 'Choose a document type'),
    date_of_birth: z.iso.date('Enter your date of birth').refine((d) => { const a = new Date(); a.setFullYear(a.getFullYear() - 18); return new Date(d) <= a && d > '1900'; }, 'You must be at least 18'),
  }), req.body);
  const [doc, selfie] = [req.files?.document?.[0], req.files?.selfie?.[0]];
  if (!doc) fail(400, 'Attach a photo of your document.', { fields: { document: 'Required' } });
  if (!selfie) fail(400, 'Attach a photo of yourself.', { fields: { selfie: 'Required' } });
  await db.tx(async (c) => {
    const u = await one(c, 'SELECT kyc_status FROM users WHERE id=$1 FOR UPDATE', [req.user.id]);
    if (['pending', 'approved'].includes(u.kyc_status)) fail(409, 'Your verification has already been submitted.');
    const docId = await saveFile(c, doc, 'kyc', req.user.id);
    const selfieId = await saveFile(c, selfie, 'kyc', req.user.id);
    await c.query(`INSERT INTO kyc_submissions (user_id, legal_name, date_of_birth, address, country, document_type, document_number, document_file_id, selfie_file_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [req.user.id, b.legal_name, b.date_of_birth, b.address, b.country, b.document_type, b.document_number, docId, selfieId]);
    await c.query(`UPDATE users SET kyc_status='pending' WHERE id=$1`, [req.user.id]);
  });
  res.status(201).json({ ok: true });
});

accountRoutes.get('/payment-methods', async (req, res) => {
  // Payment details are only revealed on a deposit, so each payment carries its own reference.
  res.json(await many(db, 'SELECT id, kind, name, currency, network, min_cents, units_per_usd FROM payment_methods WHERE is_active AND deleted_at IS NULL AND (NOT verified_only OR $1) ORDER BY kind, name', [req.user.kyc_status === 'approved']));
});

// Investments
const INV = `id, reference, plan_id, plan_snapshot, amount_cents, funding, status, earnings_cents, loss_cents, held_cents, periods_paid, final_at, status_note, starts_at, matures_at, completed_at, created_at`;
accountRoutes.get('/investments', async (req, res) => {
  const p = pageOf(req, 10);
  const group = { open: ['active', 'matured'], pending: ['pending_payment', 'pending_approval'], closed: ['completed', 'rejected', 'cancelled'] }[req.query.group] ?? null;
  res.json(paged(await many(db, `SELECT ${INV}, count(*) OVER()::int AS _total FROM investments WHERE user_id=$1 AND ($2::text[] IS NULL OR status = ANY($2)) ORDER BY created_at DESC LIMIT $3 OFFSET $4`, [req.user.id, group, p.size, p.offset]), p));
});
accountRoutes.get('/investments/:id', async (req, res) => {
  const inv = (await one(db, `SELECT ${INV} FROM investments WHERE id=$1 AND user_id=$2`, [id(req), req.user.id])) ?? fail(404, 'Investment not found.');
  const [transactions, returns, deposit] = await Promise.all([
    many(db, 'SELECT id, reference, kind, amount_cents, description, created_at FROM ledger_transactions WHERE investment_id=$1 ORDER BY created_at DESC', [inv.id]),
    many(db, 'SELECT id, amount_cents, basis, created_at FROM investment_returns WHERE investment_id=$1 ORDER BY created_at DESC', [inv.id]),
    one(db, 'SELECT id, reference, status FROM deposits WHERE investment_id=$1', [inv.id]),
  ]);
  let next_return = null;
  if (inv.status === 'active' && inv.plan_snapshot.return_model === 'fixed') {
    const { days, count } = funds.schedule(inv.plan_snapshot);
    const k = inv.periods_paid + 1;
    if (k <= count) next_return = { at: k === count ? inv.matures_at : new Date(+new Date(inv.starts_at) + k * days * 864e5), amount_cents: funds.earnedBy(inv.plan_snapshot, inv.amount_cents, k) - funds.earnedBy(inv.plan_snapshot, inv.amount_cents, k - 1) };
  }
  res.json({ ...inv, transactions, returns, next_return, deposit: deposit ?? null });
});
accountRoutes.post('/investments', limits.money, async (req, res) => {
  const b = parse(z.object({
    plan_id: z.uuid('Choose a plan'), amount_cents: cents, funding: z.enum(['deposit', 'balance']), method_id: z.uuid().nullish(),
    accept_risk: z.literal(true, 'Please confirm that you accept the plan terms and risks'),
  }).refine((v) => v.funding === 'balance' || v.method_id, { message: 'Choose a payment method', path: ['method_id'] }), req.body);
  const r = await db.tx((c) => funds.createInvestment(c, req.user, b));
  res.status(201).json({ investment_id: r.investment.id, deposit_id: r.deposit?.id ?? null });
});
accountRoutes.post('/investments/:id/cancel', async (req, res) => {
  await db.tx((c) => funds.cancelInvestment(c, req.user, id(req)));
  res.json({ ok: true });
});
accountRoutes.post('/investments/:id/end', limits.money, async (req, res) => {
  res.json({ amount_cents: await db.tx((c) => funds.endInvestment(c, req.user, id(req))) });
});
accountRoutes.post('/investments/:id/renew', limits.money, async (req, res) => {
  const b = parse(z.object({ amount_cents: cents, accept_risk: z.literal(true, 'Please confirm that you accept the plan terms and risks') }), req.body);
  res.status(201).json({ investment_id: (await db.tx((c) => funds.renewInvestment(c, req.user, id(req), b.amount_cents))).id });
});

// Deposits
const DEP = `d.id, d.reference, d.amount_cents, d.pay_amount, d.credited_cents, d.status, d.tx_hash, d.customer_note, d.receipt_file_id, d.payment_reference, d.review_note, d.submitted_at, d.reviewed_at, d.created_at, d.investment_id, d.method_snapshot->>'name' AS method_name`;
accountRoutes.get('/deposits', async (req, res) => {
  const p = pageOf(req, 10);
  res.json(paged(await many(db, `SELECT ${DEP}, count(*) OVER()::int AS _total FROM deposits d WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`, [req.user.id, p.size, p.offset]), p));
});
accountRoutes.get('/deposits/:id', async (req, res) => {
  const d = await one(db, `SELECT ${DEP}, d.method_snapshot AS method, i.reference AS investment_reference FROM deposits d LEFT JOIN investments i ON i.id=d.investment_id WHERE d.id=$1 AND d.user_id=$2`, [id(req), req.user.id]);
  if (!d) fail(404, 'Deposit not found.');
  const { kind, name, currency, bank_name, account_name, account_number, routing_info, network, address, token_contract, instructions } = d.method;
  res.json({ ...d, method: { kind, name, currency, bank_name, account_name, account_number, routing_info, network, address, token_contract, instructions } });
});
accountRoutes.post('/deposits', limits.money, async (req, res) => {
  const b = parse(z.object({ method_id: z.uuid('Choose a payment method'), amount_cents: cents }), req.body);
  res.status(201).json({ id: (await db.tx((c) => funds.createDeposit(c, req.user, b))).id });
});
accountRoutes.post('/deposits/:id/submit', limits.money, upload.single('receipt'), async (req, res) => {
  const b = parse(z.object({ tx_hash: optText(200), note: optText(500) }), req.body);
  await db.tx(async (c) => {
    const receiptId = req.file ? await saveFile(c, req.file, 'receipt', req.user.id) : null;
    await funds.submitDeposit(c, req.user, id(req), { ...b, receiptId });
  });
  res.json({ ok: true });
});
accountRoutes.post('/deposits/:id/cancel', async (req, res) => {
  await db.tx((c) => funds.cancelDeposit(c, req.user, id(req)));
  res.json({ ok: true });
});

// Withdrawals
accountRoutes.get('/destinations', async (req, res) => {
  res.json(await many(db, 'SELECT id, kind, label, details, created_at FROM destinations WHERE user_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC', [req.user.id]));
});
accountRoutes.post('/destinations', async (req, res) => {
  const b = parse(z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('bank'), label: text(60), bank_name: text(100, 2), account_name: text(120, 2), account_number: text(50, 4), routing_info: optText(100) }),
    z.object({ kind: z.literal('crypto'), label: text(60), currency: text(20, 2), network: text(40, 2), address: text(150, 20) }),
  ]), req.body);
  const { kind, label, ...details } = b;
  const d = await db.tx(async (c) => {
    const row = await one(c, 'INSERT INTO destinations (user_id, kind, label, details) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, kind, label, JSON.stringify(details)]);
    await notify(c, req.user.id, 'security', 'Withdrawal destination added', `"${label}" was added as a withdrawal destination. If this was not you, contact support immediately.`, '/dashboard/withdraw');
    return row;
  });
  res.status(201).json(d);
});
accountRoutes.delete('/destinations/:id', async (req, res) => {
  await db.query('UPDATE destinations SET deleted_at=now() WHERE id=$1 AND user_id=$2', [id(req), req.user.id]);
  res.json({ ok: true });
});
accountRoutes.get('/withdrawals', async (req, res) => {
  const p = pageOf(req, 10);
  const rows = await many(db, 'SELECT id, reference, amount_cents, destination_snapshot AS destination, status, payment_reference, review_note, completed_at, created_at, count(*) OVER()::int AS _total FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [req.user.id, p.size, p.offset]);
  const [b, s] = [await balances(db, req.user.id), await getSite(db, 'settings')];
  res.json({ ...paged(rows, p), available_cents: b.available, min_cents: s.min_withdrawal_cents });
});
accountRoutes.post('/withdrawals', limits.money, async (req, res) => {
  const b = parse(z.object({ amount_cents: cents, destination_id: z.uuid('Choose a destination'), password: z.string().min(1, 'Enter your password').max(200) }), req.body);
  const { password_hash } = await one(db, 'SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await checkPassword(b.password, password_hash))) fail(400, 'Your password is incorrect.', { fields: { password: 'Incorrect password' } });
  res.status(201).json({ id: (await db.tx((c) => funds.createWithdrawal(c, req.user, b))).id });
});
accountRoutes.post('/withdrawals/:id/cancel', async (req, res) => {
  await db.tx((c) => funds.cancelWithdrawal(c, req.user, id(req)));
  res.json({ ok: true });
});

// Ledger history
accountRoutes.get('/transactions', async (req, res) => {
  const kind = LEDGER_KINDS.includes(req.query.kind) ? req.query.kind : null;
  const p = req.query.format === 'csv' ? { size: 10000, offset: 0, page: 1 } : pageOf(req);
  const rows = await many(db, 'SELECT id, reference, kind, amount_cents, description, source_reference, created_at, count(*) OVER()::int AS _total FROM ledger_transactions WHERE user_id=$1 AND ($2::text IS NULL OR kind=$2) ORDER BY created_at DESC LIMIT $3 OFFSET $4', [req.user.id, kind, p.size, p.offset]);
  if (req.query.format === 'csv') return sendCsv(res, 'bluevine-transactions.csv', rows.map((r) => ({ date: r.created_at, reference: r.reference, type: r.kind, amount_usd: (r.amount_cents / 100).toFixed(2), description: r.description, related: r.source_reference })));
  res.json(paged(rows, p));
});

// Support
accountRoutes.get('/tickets', async (req, res) => {
  const p = pageOf(req, 10);
  res.json(paged(await many(db, 'SELECT id, reference, subject, status, updated_at, count(*) OVER()::int AS _total FROM tickets WHERE user_id=$1 ORDER BY updated_at DESC LIMIT $2 OFFSET $3', [req.user.id, p.size, p.offset]), p));
});
accountRoutes.get('/tickets/:id', async (req, res) => {
  const t = (await one(db, 'SELECT id, reference, subject, status, created_at FROM tickets WHERE id=$1 AND user_id=$2', [id(req), req.user.id])) ?? fail(404, 'Request not found.');
  res.json({ ...t, messages: await many(db, 'SELECT id, from_staff, body, created_at FROM ticket_messages WHERE ticket_id=$1 ORDER BY created_at', [t.id]) });
});
accountRoutes.post('/tickets', limits.money, async (req, res) => {
  const b = parse(z.object({ subject: text(150), message: text(4000) }), req.body);
  const t = await db.tx(async (c) => {
    const row = await one(c, 'INSERT INTO tickets (reference, user_id, name, email, subject) VALUES ($1,$2,$3,$4,$5) RETURNING id', [reference('SUP'), req.user.id, req.user.full_name, req.user.email, b.subject]);
    await c.query('INSERT INTO ticket_messages (ticket_id, author_id, body) VALUES ($1,$2,$3)', [row.id, req.user.id, b.message]);
    return row;
  });
  res.status(201).json(t);
});
accountRoutes.post('/tickets/:id/messages', limits.money, async (req, res) => {
  const b = parse(z.object({ message: text(4000) }), req.body);
  await db.tx(async (c) => {
    const t = (await one(c, `UPDATE tickets SET status='open', updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING id`, [id(req), req.user.id])) ?? fail(404, 'Request not found.');
    await c.query('INSERT INTO ticket_messages (ticket_id, author_id, body) VALUES ($1,$2,$3)', [t.id, req.user.id, b.message]);
  });
  res.status(201).json({ ok: true });
});

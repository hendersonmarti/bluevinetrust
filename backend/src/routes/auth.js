import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db, one } from '../db.js';
import { fail, parse, sha256, text } from '../http.js';
import { checkPassword, clearCookies, consumeToken, hashPassword, issueToken, refreshSession, requireUser, startSession } from '../auth.js';
import { limits } from '../limits.js';
import { audit, notify, queueEmail } from '../notify.js';
import { isStaff, ROLES } from '../permissions.js';

export const authRoutes = Router();

const email = z.email('Enter a valid email address').max(200).transform((v) => v.toLowerCase());
export const password = z.string().min(10, 'Use at least 10 characters').max(200)
  .refine((p) => /[a-z]/i.test(p) && /\d/.test(p), 'Use at least one letter and one number');
const token = z.string().min(20, 'This link is invalid.').max(200);

export const publicUser = (u) => ({
  id: u.id, email: u.email, full_name: u.full_name, phone: u.phone, country: u.country, address: u.address, role: u.role,
  kyc_status: u.kyc_status, email_verified: Boolean(u.email_verified_at), email_notifications: u.email_notifications, created_at: u.created_at,
  permissions: ROLES[u.role]?.can ?? [],
});

export async function sendVerification(c, user) {
  const t = await issueToken(c, user.id, 'verify', 24);
  await queueEmail(c, user.email, 'Confirm your email address', `Hello ${user.full_name},\n\nConfirm your email address to finish setting up your Bluevine Trust account:\n\n${config.appUrl}/verify-email?token=${t}\n\nThe link works for 24 hours. If you did not create this account, ignore this email.`);
}

authRoutes.post('/register', limits.register, async (req, res) => {
  const b = parse(z.object({
    full_name: text(100, 2), email, phone: text(30, 6), country: text(60, 2), password,
    accept_terms: z.literal(true, 'Please accept the terms and the risk disclosure'),
  }), req.body);
  const hash = await hashPassword(b.password);
  const user = await db.tx(async (c) => {
    const u = await one(c,
      `INSERT INTO users (email, password_hash, full_name, phone, country, terms_accepted_at) VALUES ($1,$2,$3,$4,$5, now())
       ON CONFLICT (lower(email)) DO NOTHING RETURNING *`, [b.email, hash, b.full_name, b.phone, b.country]);
    if (!u) fail(409, 'An account with this email already exists. Try logging in.', { fields: { email: 'Already registered' } });
    await sendVerification(c, u);
    await notify(c, u.id, 'account', 'Welcome to Bluevine Trust', 'Your account is ready. Confirm your email and verify your identity to start investing.', '/dashboard/profile');
    return u;
  });
  await startSession(req, res, user.id);
  res.status(201).json(publicUser(user));
});

authRoutes.post('/login', limits.login, async (req, res) => {
  const b = parse(z.object({ email, password: z.string().min(1, 'Enter your password').max(200) }), req.body);
  const u = await one(db, 'SELECT *, locked_until > now() AS locked FROM users WHERE lower(email) = $1', [b.email]);
  if (u?.locked) fail(429, 'Too many failed attempts. Try again in 15 minutes or reset your password.');
  if (!(await checkPassword(b.password, u?.password_hash))) {
    if (u) await db.query(
      `UPDATE users SET locked_until = CASE WHEN failed_logins + 1 >= 8 THEN now() + interval '15 minutes' END,
       failed_logins = CASE WHEN failed_logins + 1 >= 8 THEN 0 ELSE failed_logins + 1 END WHERE id = $1`, [u.id]);
    fail(401, 'The email or password is incorrect.');
  }
  if (u.status !== 'active') fail(403, 'This account is suspended. Please contact support.');
  await db.query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  if (isStaff(u.role)) await audit(db, { user: u, ip: req.ip }, 'staff.login');
  await startSession(req, res, u.id);
  res.json(publicUser(u));
});

authRoutes.post('/refresh', async (req, res) => {
  await refreshSession(req, res);
  res.json({ ok: true });
});

authRoutes.post('/logout', async (req, res) => {
  if (req.cookies.bv_refresh) await db.query('UPDATE sessions SET revoked_at = now() WHERE refresh_hash = $1', [sha256(req.cookies.bv_refresh)]);
  clearCookies(res);
  res.json({ ok: true });
});

authRoutes.get('/me', requireUser, (req, res) => res.json(publicUser(req.user)));

authRoutes.post('/verify-email', limits.email, async (req, res) => {
  const b = parse(z.object({ token }), req.body);
  await db.tx(async (c) => {
    const userId = await consumeToken(c, b.token, 'verify');
    await c.query('UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1', [userId]);
  });
  res.json({ ok: true });
});

authRoutes.post('/resend-verification', requireUser, limits.email, async (req, res) => {
  if (req.user.email_verified_at) fail(409, 'Your email is already confirmed.');
  await db.tx((c) => sendVerification(c, req.user));
  res.json({ ok: true });
});

authRoutes.post('/forgot-password', limits.email, async (req, res) => {
  const b = parse(z.object({ email }), req.body);
  await db.tx(async (c) => {
    const u = await one(c, `SELECT id, email, full_name FROM users WHERE lower(email) = $1 AND status = 'active'`, [b.email]);
    if (!u) return;
    const t = await issueToken(c, u.id, 'reset', 1);
    await queueEmail(c, u.email, 'Reset your password', `Hello ${u.full_name},\n\nUse this link to choose a new password:\n\n${config.appUrl}/reset-password?token=${t}\n\nThe link works for 1 hour. If you did not ask for this, ignore this email.`);
  });
  res.json({ ok: true }); // same answer whether or not the account exists
});

authRoutes.post('/reset-password', limits.email, async (req, res) => {
  const b = parse(z.object({ token, password }), req.body);
  const hash = await hashPassword(b.password);
  await db.tx(async (c) => {
    const userId = await consumeToken(c, b.token, 'reset');
    // Following the emailed link also proves ownership of the address.
    await c.query('UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1', [userId, hash]);
    await c.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    await notify(c, userId, 'security', 'Password changed', 'Your password was reset and all devices were signed out. If this was not you, contact support immediately.');
  });
  clearCookies(res);
  res.json({ ok: true });
});

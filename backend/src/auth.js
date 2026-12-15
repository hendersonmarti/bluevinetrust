import crypto from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db, one } from './db.js';
import { fail, sha256 } from './http.js';
import { can, isStaff } from './permissions.js';

const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, 32, PARAMS);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
// Used when the account doesn't exist, so response time doesn't reveal it.
const dummyHash = await hashPassword(crypto.randomBytes(12).toString('hex'));
export async function checkPassword(password, stored) {
  const [, salt, key] = (stored || dummyHash).split('$');
  const actual = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), 32, PARAMS);
  return crypto.timingSafeEqual(actual, Buffer.from(key, 'base64')) && Boolean(stored);
}

const REFRESH_DAYS = 14;
const cookie = { httpOnly: true, sameSite: 'lax', secure: config.production };
const sign = (userId, sessionId) => jwt.sign({ sid: sessionId }, config.jwtSecret, { subject: userId, expiresIn: '15m', algorithm: 'HS256' });

function setCookies(res, userId, sessionId, refresh) {
  res.cookie('bv_access', sign(userId, sessionId), { ...cookie, path: '/api', maxAge: 15 * 60e3 });
  if (refresh) res.cookie('bv_refresh', refresh, { ...cookie, path: '/api/auth', maxAge: REFRESH_DAYS * 864e5 });
}
export function clearCookies(res) {
  res.clearCookie('bv_access', { ...cookie, path: '/api' });
  res.clearCookie('bv_refresh', { ...cookie, path: '/api/auth' });
}

export async function startSession(req, res, userId) {
  const refresh = crypto.randomBytes(32).toString('base64url');
  const s = await one(db,
    `INSERT INTO sessions (user_id, refresh_hash, user_agent, ip, expires_at) VALUES ($1,$2,$3,$4, now() + make_interval(days => $5)) RETURNING id`,
    [userId, sha256(refresh), (req.get('user-agent') || '').slice(0, 300), req.ip, REFRESH_DAYS]);
  setCookies(res, userId, s.id, refresh);
}

export async function refreshSession(req, res) {
  const token = req.cookies.bv_refresh;
  if (!token) fail(401, 'Please log in.');
  const hash = sha256(token);
  const next = crypto.randomBytes(32).toString('base64url');
  const s = await one(db,
    `UPDATE sessions s SET refresh_hash = $2, previous_hash = $1, rotated_at = now(), last_used_at = now()
     FROM users u WHERE s.refresh_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.id = s.user_id AND u.status = 'active'
     RETURNING s.id, s.user_id`, [hash, sha256(next)]);
  if (s) return setCookies(res, s.user_id, s.id, next);

  const old = await one(db,
    `SELECT s.id, s.user_id, s.rotated_at > now() - interval '30 seconds' AS recent FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.previous_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status = 'active'`, [hash]);
  // Two tabs refreshing together is normal; a late replay means the token was copied.
  if (old?.recent) return setCookies(res, old.user_id, old.id);
  if (old) await db.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [old.id]);
  clearCookies(res);
  fail(401, 'Your session has ended. Please log in again.');
}

export async function requireUser(req, _res, next) {
  let claims;
  try {
    claims = jwt.verify(req.cookies.bv_access || '', config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    fail(401, 'Please log in.');
  }
  // Checked on every request so suspensions and sign-outs take effect immediately.
  const user = await one(db,
    `SELECT u.id, u.email, u.full_name, u.phone, u.country, u.address, u.role, u.status, u.kyc_status, u.email_notifications, u.email_verified_at, u.created_at
     FROM users u JOIN sessions s ON s.user_id = u.id
     WHERE u.id = $1 AND s.id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()`, [claims.sub, claims.sid]);
  if (!user) fail(401, 'Please log in.');
  if (user.status !== 'active') fail(403, 'This account is suspended. Please contact support.');
  req.user = user;
  req.sessionId = claims.sid;
  next();
}
export const requireCustomer = (req, _res, next) => (req.user.role === 'customer' ? next() : fail(403, 'This area is for customer accounts.'));
export const requireStaff = (req, _res, next) => (isStaff(req.user.role) ? next() : fail(403, 'You do not have access to this area.'));
export const allow = (permission) => (req, _res, next) => (can(req.user.role, permission) ? next() : fail(403, 'Your role does not allow this action.'));

export async function issueToken(c, userId, kind, hours) {
  const token = crypto.randomBytes(32).toString('base64url');
  await c.query('UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL', [userId, kind]);
  await c.query('INSERT INTO auth_tokens (user_id, kind, token_hash, expires_at) VALUES ($1,$2,$3, now() + make_interval(hours => $4))', [userId, kind, sha256(token), hours]);
  return token;
}
export async function consumeToken(c, token, kind) {
  const t = await one(c, 'UPDATE auth_tokens SET used_at = now() WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [sha256(token), kind]);
  return t?.user_id ?? fail(400, 'This link is invalid or has expired. Please request a new one.');
}

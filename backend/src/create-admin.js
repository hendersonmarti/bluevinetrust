// Creates the first super admin, or resets an existing staff member's password.
// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' npm run create-admin
import { hashPassword } from './auth.js';
import { db, migrate, one } from './db.js';
import { parse } from './http.js';
import { password } from './routes/auth.js';
import { z } from 'zod';

await migrate();
try {
  const { email, password: pw, name } = parse(z.object({ email: z.email('Set ADMIN_EMAIL'), password, name: z.string().default('Administrator') }),
    { email: process.env.ADMIN_EMAIL?.toLowerCase(), password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME });
  const existing = await one(db, 'SELECT id, role FROM users WHERE lower(email)=$1', [email]);
  if (existing?.role === 'customer') throw new Error('That email belongs to a customer account. Use a different one.');
  const hash = await hashPassword(pw);
  if (existing) await db.query(`UPDATE users SET password_hash=$2, status='active', role='super_admin' WHERE id=$1`, [existing.id, hash]);
  else await db.query(`INSERT INTO users (email, password_hash, full_name, role, email_verified_at) VALUES ($1,$2,$3,'super_admin',now())`, [email, hash, name]);
  console.log(`Super admin ready: ${email}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
await db.close();

import nodemailer from 'nodemailer';
import { config } from './config.js';
import { db, many } from './db.js';

/** Queue an email in the caller's transaction; it is only sent if that commits. */
export const queueEmail = (c, to, subject, body) =>
  c.query('INSERT INTO email_outbox (recipient, subject, body) VALUES ($1,$2,$3)', [to, subject, body]);

export async function notify(c, userId, type, title, body, link = null) {
  await c.query('INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)', [userId, type, title, body, link]);
  const { rows: [u] } = await c.query('SELECT email, full_name, email_notifications FROM users WHERE id = $1', [userId]);
  if (u.email_notifications) {
    await queueEmail(c, u.email, title, `Hello ${u.full_name},\n\n${body}${link ? `\n\n${config.appUrl}${link}` : ''}\n\nBluevine Trust`);
  }
}

export const audit = (c, req, action, targetType = null, targetId = null, details = {}) =>
  c.query('INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [req.user?.id ?? null, action, targetType, targetId, JSON.stringify(details), req.ip ?? null]);

const smtp = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;
const escapeHtml = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const toHtml = (s) => `<div style="font:15px/1.6 Arial,sans-serif;color:#1c2536;max-width:560px">${escapeHtml(s).replace(/(https?:\/\/\S+)/g, '<a href="$1" style="color:#1d4ed8">$1</a>').replace(/\n/g, '<br>')}</div>`;

async function sendBrevo(m) {
  const [, name, email] = config.mailFrom.match(/^(.*?)\s*<(.+)>$/) ?? [null, 'Bluevine Trust', config.mailFrom];
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': config.brevoApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { name, email }, to: [{ email: m.recipient }], subject: m.subject, textContent: m.body, htmlContent: toHtml(m.body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`Brevo returned ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
export const emailReady = Boolean(config.brevoApiKey || smtp);

let retry;
export async function deliverEmails() {
  if (!emailReady && config.production) return; // stays queued until email is configured
  let failed = false;
  const batch = await many(db,
    `UPDATE email_outbox SET attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => 2 * (attempts + 1))
     WHERE id IN (SELECT id FROM email_outbox WHERE sent_at IS NULL AND attempts < 8 AND next_attempt_at <= now() ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED)
     RETURNING *`);
  for (const m of batch) {
    try {
      if (config.brevoApiKey) await sendBrevo(m);
      else if (smtp) await smtp.sendMail({ from: config.mailFrom, to: m.recipient, subject: m.subject, text: m.body, html: toHtml(m.body) });
      else console.log(`\n--- email to ${m.recipient}: ${m.subject}\n${m.body}\n---`);
      // The body may hold a one-time link, so drop it once delivered.
      await db.query(`UPDATE email_outbox SET sent_at = now(), body = '', last_error = NULL WHERE id = $1`, [m.id]);
    } catch (err) {
      failed = true;
      console.error(`Email failed: ${err.message}`);
      await db.query('UPDATE email_outbox SET last_error = $2 WHERE id = $1', [m.id, String(err.message).slice(0, 500)]);
    }
  }
  if (batch.length === 10) return deliverEmails();
  if (failed && !retry) {
    retry = setTimeout(() => { retry = undefined; deliverEmails().catch((err) => console.error(err.message)); }, 5 * 60e3);
    retry.unref();
  }
}

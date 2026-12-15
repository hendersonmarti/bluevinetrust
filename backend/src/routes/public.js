import { Router } from 'express';
import { z } from 'zod';
import { db, many, one } from '../db.js';
import { fail, id, parse, reference, text } from '../http.js';
import { limits } from '../limits.js';
import { getSite } from '../site.js';
import { sendFile } from '../storage.js';

export const publicRoutes = Router();

export const PLAN_COLUMNS = 'id, name, summary, description, min_cents, max_cents, duration_days, return_model, return_period, return_bps, risk_level, risk_note, terms, image_file_id, is_active';

publicRoutes.get('/site', async (_req, res) => {
  const [content, s] = [await getSite(db, 'content'), await getSite(db, 'settings')];
  const { accepting_funds, min_withdrawal_cents, legal_entity, registration_number, support_email, support_phone, office_address } = s;
  res.json({ content, settings: { accepting_funds, min_withdrawal_cents, legal_entity, registration_number, support_email, support_phone, office_address } });
});
publicRoutes.get('/plans', async (_req, res) => {
  res.json(await many(db, `SELECT ${PLAN_COLUMNS} FROM plans WHERE is_visible AND deleted_at IS NULL ORDER BY is_active DESC, min_cents, name`));
});
publicRoutes.get('/plans/:id', async (req, res) => {
  res.json((await one(db, `SELECT ${PLAN_COLUMNS} FROM plans WHERE id=$1 AND is_visible AND deleted_at IS NULL`, [id(req)])) ?? fail(404, 'Plan not found.'));
});
publicRoutes.get('/files/:id', async (req, res) => {
  const f = await one(db, `SELECT * FROM files WHERE id=$1 AND purpose IN ('plan_image','media')`, [id(req)]);
  await sendFile(res, f ?? fail(404, 'Not found.'), true);
});
publicRoutes.post('/contact', limits.contact, async (req, res) => {
  const b = parse(z.object({ name: text(100), email: z.email('Enter a valid email address').max(200), subject: text(150), message: text(4000, 10) }), req.body);
  const ref = await db.tx(async (c) => {
    const t = await one(c, 'INSERT INTO tickets (reference, name, email, subject) VALUES ($1,$2,$3,$4) RETURNING id, reference', [reference('SUP'), b.name, b.email, b.subject]);
    await c.query('INSERT INTO ticket_messages (ticket_id, body) VALUES ($1,$2)', [t.id, b.message]);
    return t.reference;
  });
  res.status(201).json({ reference: ref });
});

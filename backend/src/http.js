import crypto from 'node:crypto';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const fail = (status, message, extra) => { throw new ApiError(status, message, extra); };

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  const fields = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] ??= i.message;
  throw new ApiError(400, Object.values(fields)[0] || 'Please check the form and try again.', { fields });
}

export const text = (max = 200, min = 1) =>
  z.string('This field is required').trim().min(min, min > 1 ? `Enter at least ${min} characters` : 'This field is required').max(max, `Must be ${max} characters or fewer`);
export const phone = text(30).refine((v) => /^\+?[\d\s().-]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g, '')), 'Enter a valid phone number');
export const optText = (max = 500) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const cents = z.number('Enter an amount').int('Use at most two decimal places').positive('Enter an amount above zero').max(100_000_000_00, 'Amount is too large');
export const id = (req, name = 'id') => {
  const r = z.uuid().safeParse(req.params[name]);
  return r.success ? r.data : fail(404, 'Not found.');
};

export function pageOf(req, size = 15) {
  const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
  return { page, size, offset: (page - 1) * size };
}
/** Rows must select `count(*) OVER()::int AS _total`. */
export function paged(rows, { page, size }) {
  const total = rows[0]?._total ?? 0;
  return { items: rows.map(({ _total, ...r }) => r), page, pages: Math.max(1, Math.ceil(total / size)), total };
}

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const reference = (prefix) => `${prefix}-${Array.from(crypto.randomBytes(10), (b) => ALPHABET[b % 32]).join('')}`;
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const money = (c) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function toCsv(rows) {
  if (!rows.length) return '';
  const cell = (v) => {
    if (v == null) return '';
    let s = v instanceof Date ? v.toISOString() : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((k) => cell(r[k])).join(','))].join('\r\n');
}
export function sendCsv(res, name, rows) {
  res.type('text/csv').set('Content-Disposition', `attachment; filename="${name}"`).send(toCsv(rows));
}

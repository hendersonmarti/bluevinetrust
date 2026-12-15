import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { config } from './config.js';
import { ApiError } from './http.js';
import { limits } from './limits.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes } from './routes/public.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
// Deliberately does not touch the database, so keep-awake pings let a free Neon database sleep.
app.get('/health', (_req, res) => res.json({ ok: true }));

// The browser reaches this API through the website's own domain, so a request
// that changes data and names a different origin is not ours.
const origins = new Set([config.appUrl, ...config.allowedOrigins]);
app.use((req, _res, next) => {
  const origin = req.get('origin');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && !origins.has(origin)) throw new ApiError(403, 'Request blocked: unrecognised origin.');
  next();
});
// Anything that changed data may have queued an email: send it now instead of polling.
app.use((req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => app.get('afterWrite')?.());
  next();
});
app.use(limits.all);
app.use(express.json({ limit: '300kb' }), cookieParser());
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/admin', adminRoutes);

app.use((_req, _res) => { throw new ApiError(404, 'Not found.'); });
app.use((err, _req, res, _next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ error: err.message, ...err.extra });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Files must be 4 MB or smaller.' : 'The upload was not accepted.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too much data.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request could not be read.' });
  if (err.code === '23505') return res.status(409).json({ error: 'This has already been recorded.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

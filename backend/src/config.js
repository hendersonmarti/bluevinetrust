import crypto from 'node:crypto';
import fs from 'node:fs';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const e = process.env;
const production = e.NODE_ENV === 'production';

if (production) {
  const missing = ['DATABASE_URL', 'JWT_SECRET', 'APP_URL'].filter((k) => !e[k]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (e.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
}

export const config = {
  production,
  port: Number(e.PORT || 4200),
  databaseUrl: e.DATABASE_URL || '',
  localDataDir: e.LOCAL_DATA_DIR || './.data',
  // Random in development when unset; refresh tokens live in the database, so logins still survive restarts.
  jwtSecret: e.JWT_SECRET || crypto.randomBytes(48).toString('hex'),
  appUrl: (e.APP_URL || 'http://localhost:3200').replace(/\/$/, ''),
  allowedOrigins: (e.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  trustProxy: Number(e.TRUST_PROXY || (production ? 1 : 0)),
  brevoApiKey: e.BREVO_API_KEY || '', // sends over HTTPS, so it works where SMTP ports are blocked
  smtpUrl: e.SMTP_URL || '',
  mailFrom: e.MAIL_FROM || 'Bluevine Trust <no-reply@localhost>',
  s3: e.S3_BUCKET
    ? { bucket: e.S3_BUCKET, region: e.S3_REGION || 'auto', endpoint: e.S3_ENDPOINT || undefined, accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY }
    : null,
  btcApiUrl: (e.BTC_API_URL || 'https://blockstream.info/api').replace(/\/$/, ''),
  rpcUrls: { ethereum: e.ETH_RPC_URL || '', bsc: e.BSC_RPC_URL || '' },
  rateLimit: production || e.DISABLE_RATE_LIMIT !== 'true',
};

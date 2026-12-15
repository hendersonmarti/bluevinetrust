import { app } from './app.js';
import { config } from './config.js';
import { db, migrate } from './db.js';
import { runInvestments } from './funds.js';
import { deliverEmails, emailReady } from './notify.js';

await migrate();
if (!config.databaseUrl) console.log(`No DATABASE_URL set: using the embedded database in ${config.localDataDir}`);
if (config.production && !emailReady) console.warn('Neither BREVO_API_KEY nor SMTP_URL is set: emails will queue and not be sent.');
if (config.production && !config.s3) console.warn('S3 storage is not set: uploads are kept in the database.');

const server = app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`Bluevine API listening on port ${config.port}`);
});

/** Run now, then again `ms` after each run finishes, so runs never overlap. */
let stopping = false;
const timers = new Set();
async function every(ms, name, job) {
  await job().catch((err) => console.error(`${name} failed:`, err.message));
  if (stopping) return;
  const t = setTimeout(() => { timers.delete(t); every(ms, name, job); }, ms);
  timers.add(t);
}
app.set('afterWrite', () => deliverEmails().catch((err) => console.error('Email delivery failed:', err.message)));
// Hourly, so a free Neon database can sleep in between.
every(3_600_000, 'Hourly jobs', async () => { await runInvestments(db); await deliverEmails(); });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    timers.forEach(clearTimeout);
    server.close(async () => { await db.close(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}

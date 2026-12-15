import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

/** Same small interface over Neon/Postgres (pg) and the embedded local database (PGlite). */
async function connect() {
  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    pg.types.setTypeParser(20, Number); // BIGINT -> number (cents stay far below 2^53)
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10, connectionTimeoutMillis: 15000 });
    pool.on('error', (err) => console.error('Idle database client error:', err.message));
    return {
      query: (text, params) => pool.query(text, params),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn({ query: (t, p) => client.query(t, p), exec: (t) => client.query(t) });
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const memory = config.localDataDir === 'memory';
  if (!memory) fs.mkdirSync(config.localDataDir, { recursive: true });
  const lite = await PGlite.create(memory ? undefined : path.join(config.localDataDir, 'pg'));
  return {
    query: (text, params) => lite.query(text, params),
    tx: (fn) => lite.transaction((t) => fn({ query: (q, p) => t.query(q, p), exec: (q) => t.exec(q) })),
    close: () => lite.close(),
  };
}

export const db = await connect();

export async function migrate() {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  for (const name of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(724001)');
      const { rows } = await c.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
      if (rows.length) return;
      await c.exec(fs.readFileSync(path.join(migrationsDir, name), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      console.log(`Applied migration ${name}`);
    });
  }
}

export const one = async (c, text, params) => (await c.query(text, params)).rows[0];
export const many = async (c, text, params) => (await c.query(text, params)).rows;

import { db, migrate } from './db.js';
await migrate();
await db.close();
console.log('Database is up to date.');

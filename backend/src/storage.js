import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { config } from './config.js';
import { db, one } from './db.js';
import { fail } from './http.js';

const dir = path.join(config.localDataDir === 'memory' ? './.data/test' : config.localDataDir, 'files');
let s3;
async function client() {
  const sdk = await import('@aws-sdk/client-s3');
  const { accessKeyId, secretAccessKey, region, endpoint } = config.s3;
  s3 ??= new sdk.S3Client({ region, endpoint, forcePathStyle: Boolean(endpoint), credentials: { accessKeyId, secretAccessKey } });
  return { s3, sdk };
}
const inDatabase = config.production && !config.s3;
async function put(c, key, body, mime) {
  if (config.s3) {
    const { s3, sdk } = await client();
    await s3.send(new sdk.PutObjectCommand({ Bucket: config.s3.bucket, Key: key, Body: body, ContentType: mime }));
  } else if (inDatabase) {
    await c.query('INSERT INTO file_blobs (storage_key, body) VALUES ($1,$2)', [key, body]);
  } else {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, key), body);
  }
}
async function get(key) {
  if (inDatabase) return Buffer.from((await one(db, 'SELECT body FROM file_blobs WHERE storage_key=$1', [key])).body);
  if (!config.s3) return fs.readFile(path.join(dir, key));
  const { s3, sdk } = await client();
  const r = await s3.send(new sdk.GetObjectCommand({ Bucket: config.s3.bucket, Key: key }));
  return Buffer.from(await r.Body.transformToByteArray());
}

// Trust the bytes, not the filename or the browser's content type.
function sniff(b) {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 2, fields: 20 } });

export async function saveFile(c, file, purpose, ownerId) {
  const mime = sniff(file.buffer);
  const pdfAllowed = purpose === 'receipt' || purpose === 'kyc';
  if (!mime || (mime === 'application/pdf' && !pdfAllowed)) fail(400, pdfAllowed ? 'Upload a JPG, PNG, WebP or PDF file.' : 'Upload a JPG, PNG or WebP image.');
  const key = crypto.randomUUID();
  await put(c, key, file.buffer, mime);
  return (await one(c, 'INSERT INTO files (owner_id, purpose, mime, size, storage_key) VALUES ($1,$2,$3,$4,$5) RETURNING id', [ownerId, purpose, mime, file.size, key])).id;
}

export async function sendFile(res, file, isPublic = false) {
  const body = await get(file.storage_key);
  res.set({
    'Content-Type': file.mime,
    'Content-Disposition': 'inline',
    'Cache-Control': isPublic ? 'public, max-age=86400' : 'private, no-store',
  }).send(body);
}

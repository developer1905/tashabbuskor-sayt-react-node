import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Yig'ilgan fayl dist/server.mjs ichida turadi, loyiha ildizi undan bir pog'ona yuqorida.
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const SEED_DIR = path.join(ROOT, 'seed');
/** Barcha o'zgaruvchan ma'lumot (baza, yuklangan fayllar) shu bitta papkada. */
export const DATA_DIR = path.resolve(process.env.SITE_DATA_DIR || path.join(ROOT, 'data'));
export const PORT = process.env.PORT || '3000';
const onPaaS = Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME);
export const HOST = process.env.HOST || (onPaaS ? '0.0.0.0' : '127.0.0.1');
/** Faqat server proksi (nginx, hosting paneli) orqasida turganda yoqiladi. */
export const TRUST_PROXY = process.env.TRUST_PROXY === '1' || (onPaaS && process.env.TRUST_PROXY !== '0');
export const SITE_URL = (process.env.SITE_URL || '').replace(/\/+$/, '');

fs.mkdirSync(path.join(DATA_DIR, 'tmp'), { recursive: true, mode: 0o700 });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true, mode: 0o755 });

/** "media/..." va "uploads/..." manzillarining diskdagi joyi. Avval safePath() bilan tekshiriladi. */
export const diskPath = (p) => path.join(p.startsWith('uploads/') ? DATA_DIR : PUBLIC_DIR, p);

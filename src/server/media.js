import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, diskPath } from './config.js';
import { all, run, content } from './db.js';
import { json } from './http.js';
import { log } from './auth.js';
import { cleanText, safePath } from './sanitize.js';
import { now } from './util.js';

const CHUNK_MAX = 1048576;
const SIZE_LIMITS = { image: 20 * 1048576, video: 500 * 1048576, file: 50 * 1048576 };
const starts = (b, bytes, at = 0) => bytes.every((x, i) => b[at + i] === x);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const isZip = (b) => starts(b, [0x50, 0x4b, 3, 4]);
const isOle = (b) => starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const isText = (b) => !b.includes(0) && !/^\s*<(!doctype|html|script|svg|\?xml)/i.test(b.toString('utf8', 0, 512).replace(/^﻿/, ''));
/* Ruxsat etilgan kengaytmalar va fayl ichidagi haqiqiy turini tekshirish */
export const TYPES = {
  jpg: ['image', (b) => starts(b, [0xff, 0xd8, 0xff])], png: ['image', (b) => starts(b, [0x89, 0x50, 0x4e, 0x47])],
  webp: ['image', (b) => starts(b, ascii('RIFF')) && starts(b, ascii('WEBP'), 8)], gif: ['image', (b) => starts(b, ascii('GIF87a')) || starts(b, ascii('GIF89a'))],
  mp4: ['video', (b) => starts(b, ascii('ftyp'), 4)], webm: ['video', (b) => starts(b, [0x1a, 0x45, 0xdf, 0xa3])],
  mp3: ['file', (b) => starts(b, ascii('ID3')) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)], pdf: ['file', (b) => starts(b, ascii('%PDF-'))],
  doc: ['file', isOle], xls: ['file', isOle], ppt: ['file', isOle],
  docx: ['file', isZip], xlsx: ['file', isZip], pptx: ['file', isZip], odt: ['file', isZip], ods: ['file', isZip], zip: ['file', isZip],
  txt: ['file', isText], csv: ['file', isText],
};
TYPES.jpeg = TYPES.jpg;

const fail = (error, status = 400) => json({ error }, status);
/** Katta fayllar 1 MB li bo'laklarda keladi, shuning uchun hostingdagi yuklash chegarasi xalaqit bermaydi. */
export async function handleChunk(ctx, user) {
  const id = ctx.field('upload_id');
  const [index, total, size] = ['index', 'total', 'size'].map((k) => (/^\d{1,10}$/.test(ctx.field(k)) ? Number(ctx.field(k)) : -1));
  const name = cleanText(ctx.field('name'), 180);
  const ext = path.extname(name).slice(1).toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(id) || !Object.hasOwn(TYPES, ext)) fail('Bu turdagi faylni yuklab bo‘lmaydi.');
  const [kind, matches] = TYPES[ext];
  if (size < 1 || size > SIZE_LIMITS[kind]) fail(`Fayl hajmi chegaradan katta (${SIZE_LIMITS[kind] / 1048576} MB).`);
  if (total < 1 || total > Math.floor(size / 1024) + 1 || index < 0 || index >= total) fail('Noto‘g‘ri so‘rov.');
  const chunk = ctx.form.files.get('chunk')?.data;
  if (!chunk || chunk.length === 0 || chunk.length > CHUNK_MAX) fail('Fayl bo‘lagi qabul qilinmadi.');
  const tmp = path.join(DATA_DIR, 'tmp');
  for (const f of fs.readdirSync(tmp)) {
    const p = path.join(tmp, f);
    if (f.endsWith('.part') && fs.statSync(p).mtimeMs < Date.now() - 86400000) fs.rmSync(p, { force: true });
  }
  const part = path.join(tmp, `${user.id}_${id}.part`);
  if (index === 0) fs.rmSync(part, { force: true });
  const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (index > 0 && have === 0) fail('Yuklash uzilib qoldi. Faylni qayta yuklang.', 409);
  if (have + chunk.length > size) { fs.rmSync(part, { force: true }); fail('Fayl hajmi mos kelmadi.'); }
  fs.appendFileSync(part, chunk, { mode: 0o600 });
  if (index + 1 < total) json({ ok: true });
  if (fs.statSync(part).size !== size) { fs.rmSync(part, { force: true }); fail('Fayl to‘liq yuklanmadi.'); }
  let item;
  try { item = await storeFile(part, name, ext === 'jpeg' ? 'jpg' : ext, kind, matches); }
  catch (e) { if (!(e instanceof UploadError)) throw e; fail(e.message); }
  finally { fs.rmSync(part, { force: true }); }
  log(ctx, `Fayl yukladi: ${item.path}`);
  json({ ok: true, item });
}
class UploadError extends Error {}

function readHead(file, n = 65536) {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(n); return b.subarray(0, fs.readSync(fd, b, 0, n, 0)); } finally { fs.closeSync(fd); }
}
async function storeFile(tmp, name, ext, kind, matches) {
  if (!matches(readHead(tmp))) throw new UploadError(`Fayl ichidagi ma’lumot uning “.${ext}” kengaytmasiga mos emas.`);
  const month = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 7).replace('-', '/');
  const rel = `uploads/${month}/${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const dest = diskPath(rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o755 });
  if (kind === 'image') await processImage(tmp, dest, ext);
  else fs.renameSync(tmp, dest);
  fs.chmodSync(dest, 0o644);
  const row = { path: rel, kind, name, size: fs.statSync(dest).size, created: now() };
  const r = run('INSERT INTO media(path,kind,name,size,created) VALUES(?,?,?,?,?)', row.path, row.kind, row.name, row.size, row.created);
  return { ...row, id: Number(r.lastInsertRowid) };
}
/** Rasm qaytadan kodlanadi: yashirin ma'lumotlar (jumladan GPS joylashuvi) o'chadi. */
async function processImage(src, dest, ext) {
  let sharp;
  try { sharp = (await import('sharp')).default; }
  catch { throw new UploadError('Serverda rasm kutubxonasi (sharp) o‘rnatilmagan. “npm install” buyrug‘ini bajaring.'); }
  try {
    const input = fs.readFileSync(src);
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.width || meta.width * meta.height > 40_000_000) throw new Error('large');
    if (ext === 'gif') { fs.writeFileSync(dest, input); return; }
    let img = sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true });
    img = ext === 'jpg' ? img.jpeg({ quality: 86 }) : ext === 'png' ? img.png({ compressionLevel: 7 }) : img.webp({ quality: 86 });
    await img.toFile(dest);
  } catch {
    fs.rmSync(dest, { force: true });
    throw new UploadError('Rasm buzilgan yoki juda katta (40 megapikseldan oshmasin).');
  }
}
/** Fayl saytning qayerida ishlatilganini topadi. */
export function mediaUsage(p) {
  const found = [];
  if (JSON.stringify(content()).includes(p)) found.push('Sayt matnlari va bo‘limlari');
  for (const r of all('SELECT data FROM entries WHERE instr(data, ?) > 0', p)) found.push(`“${JSON.parse(r.data).title?.uz || 'Nomsiz'}”`);
  return found;
}
export function deleteFile(p) { if (safePath(p)) fs.rmSync(diskPath(p), { force: true }); }

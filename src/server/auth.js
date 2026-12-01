import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA_DIR } from './config.js';
import { get, run, val, audit } from './db.js';
import { isHttps, clientIp, Halt } from './http.js';
import { now, len } from './util.js';

const IDLE_LIMIT = 3600;      // 1 soat harakatsizlikdan keyin chiqariladi
const ABSOLUTE_LIMIT = 43200; // har qanday sessiya 12 soatdan oshmaydi
const ANON_LIMIT = 3600;      // tizimga kirmagan sessiya
export const MIN_PASSWORD = 12;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const random = (n) => crypto.randomBytes(n).toString('hex');
export const safeEqual = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(String(a))), Buffer.from(sha(String(b))));

/* Sessiyalar bazada saqlanadi; cookie'da faqat tasodifiy kalit, bazada esa uning xeshi turadi. */
const cookieName = (req) => (isHttps(req) ? '__Host-sid' : 'sid');
function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
function setCookie(ctx, token) {
  ctx.res.setHeader('Set-Cookie', `${cookieName(ctx.req)}=${token}; Path=/; HttpOnly; SameSite=Strict${isHttps(ctx.req) ? '; Secure' : ''}`);
}
/** Yangi kalit beradi (sessiyani "o'g'irlab o'rnatish" hujumiga qarshi), eskisini o'chiradi. */
export function newSession(ctx, data = {}) {
  if (ctx.sid) run('DELETE FROM sessions WHERE id=?', ctx.sid);
  const token = random(32), t = now();
  ctx.sid = sha(token);
  ctx.session = { csrf: random(32), born: t, ...data };
  run('INSERT INTO sessions(id,uid,data,born,seen) VALUES(?,?,?,?,?)', ctx.sid, ctx.session.uid ?? null, JSON.stringify(ctx.session), t, t);
  setCookie(ctx, token);
}
export function startSession(ctx) {
  const t = now();
  run('DELETE FROM sessions WHERE born<? OR seen<? OR (uid IS NULL AND born<?)', t - ABSOLUTE_LIMIT, t - IDLE_LIMIT, t - ANON_LIMIT);
  const token = readCookie(ctx.req, cookieName(ctx.req));
  const row = /^[a-f0-9]{64}$/.test(token) ? get('SELECT data FROM sessions WHERE id=?', sha(token)) : null;
  if (row) { ctx.sid = sha(token); ctx.session = JSON.parse(row.data); return; }
  // Kirmagan sessiyalar soni cheklanadi, aks holda bazani to'ldirib yuborish mumkin bo'lardi.
  run('DELETE FROM sessions WHERE uid IS NULL AND id NOT IN (SELECT id FROM sessions WHERE uid IS NULL ORDER BY born DESC, rowid DESC LIMIT 2000)');
  newSession(ctx);
}
/** UPDATE ishlatiladi: o'chirilgan sessiya parallel so'rov tufayli qayta tiklanib qolmaydi. */
export function saveSession(ctx) {
  if (ctx.sid) run('UPDATE sessions SET uid=?, data=?, seen=? WHERE id=?', ctx.session.uid ?? null, JSON.stringify(ctx.session), now(), ctx.sid);
}
export function currentUser(ctx) {
  const s = ctx.session;
  if (!s.uid) return null;
  const u = get('SELECT * FROM users WHERE id=? AND active=1', s.uid);
  if (!u || u.sess !== s.sver || now() - s.born > ABSOLUTE_LIMIT) { newSession(ctx); return null; }
  return u;
}
/** Ochiq sahifalarda cookie qo'ymasdan faqat mavjud sessiyani o'qiydi. */
export function peekUser(req) {
  const token = readCookie(req, cookieName(req));
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const t = now();
  const row = get('SELECT data FROM sessions WHERE id=? AND born>=? AND seen>=?', sha(token), t - ABSOLUTE_LIMIT, t - IDLE_LIMIT);
  if (!row) return null;
  const s = JSON.parse(row.data);
  if (!s.uid) return null;
  const u = get('SELECT id, username, role, sess FROM users WHERE id=? AND active=1', s.uid);
  if (!u || u.sess !== s.sver) return null;
  return u;
}
export const log = (ctx, action, user) => audit(action, user ?? ctx.session?.uname ?? '-', clientIp(ctx.req));
export function loginUser(ctx, u) {
  newSession(ctx, { uid: u.id, uname: u.username, sver: u.sess });
  run('UPDATE users SET last_login=? WHERE id=?', now(), u.id);
  log(ctx, 'Tizimga kirdi', u.username);
}
export function checkCsrf(ctx, token) {
  const { req } = ctx;
  const from = req.headers.origin ?? '';
  const originOk = from === '' || from.replace(/^https?:\/\//i, '').toLowerCase() === String(req.headers.host ?? '').toLowerCase();
  const site = req.headers['sec-fetch-site'] ?? 'same-origin';
  if (!token || !safeEqual(ctx.session.csrf, token) || !originOk || site === 'cross-site')
    throw new Halt(403, 'So‘rov rad etildi: xavfsizlik belgisi mos kelmadi. Sahifani yangilab, qayta urinib ko‘ring.', { 'Content-Type': 'text/plain; charset=utf-8' });
}

/* Parolni taxmin qilishga qarshi cheklov */
export function tooMany(key, max, window = 900) {
  run('DELETE FROM attempts WHERE t<?', now() - 86400);
  return val('SELECT COUNT(*) FROM attempts WHERE k=? AND t>?', key, now() - window) >= max;
}
export const addAttempt = (key) => run('INSERT INTO attempts(k,t) VALUES(?,?)', key, now());
export const clearAttempts = (key) => run('DELETE FROM attempts WHERE k=?', key);
/** Urinishni avval yozib, keyin sanaydi: bir vaqtda yuborilgan so'rovlar cheklovdan o'tib ketolmaydi. */
export const overLimit = (key, max) => { addAttempt(key); return tooMany(key, max + 1); };

/* Parollar scrypt bilan xeshlanadi (OWASP tavsiyasidagi N=2^15, r=8, p=3 sozlamasi). */
const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
// Xotirani tejash uchun bir vaqtda ko'pi bilan 2 ta parol hisoblanadi.
let running = 0; const waiting = [];
async function derive(password, salt, params) {
  if (waiting.length >= 20) throw new Halt(503, 'Server band. Bir daqiqadan keyin qayta urinib ko‘ring.', { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' });
  while (running >= 2) await new Promise((r) => waiting.push(r));
  running++;
  try { return await scrypt(password.normalize('NFKC'), salt, 32, params); } finally { running--; waiting.shift()?.(); }
}
export async function hashPassword(p) {
  const salt = crypto.randomBytes(16);
  const key = await derive(p, salt, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(p, stored) {
  const [type, N, r, pp, salt, key] = String(stored).split('$');
  if (type !== 'scrypt') return false;
  const got = await derive(p, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +pp, maxmem: PARAMS.maxmem });
  const want = Buffer.from(key, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
/** Mavjud bo'lmagan login uchun ham xuddi shuncha vaqt sarflanadi. */
let dummy;
export const dummyHash = () => (dummy ??= hashPassword(random(16)));
export function passwordProblem(p, username) {
  if (len(p) < MIN_PASSWORD) return `Parol kamida ${MIN_PASSWORD} ta belgidan iborat bo‘lishi kerak.`;
  if (p.length > 200) return 'Parol juda uzun.';
  if (username && p.toLowerCase().includes(username.toLowerCase())) return 'Parolda login qatnashmasligi kerak.';
  if (new Set(p).size < 6 || /^(password|qwerty|parol|admin|123456)/i.test(p)) return 'Bu parol juda oson. Bir nechta tasodifiy so‘zdan iborat parol tanlang.';
  return '';
}
/** Joriy foydalanuvchi parolini qayta so'raydi (muhim amallar uchun). */
export async function confirmPassword(u, p) {
  const key = `confirm:${u.id}`;
  if (overLimit(key, 6)) return false;
  if (await verifyPassword(p.slice(0, 200), u.password)) { clearAttempts(key); return true; }
  return false;
}

/* Ikki bosqichli himoya (TOTP, RFC 6238) */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const base32Secret = (n = 32) => Array.from({ length: n }, () => B32[crypto.randomInt(32)]).join('');
function base32Decode(s) {
  const bits = Array.from(s, (c) => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}
export function totpCode(secret, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
/** Mos kelsa, ishlatilgan vaqt oralig'i raqamini qaytaradi; bir kod ikki marta o'tmaydi. */
export function totpMatch(secret, code, last = 0) {
  const t = Math.floor(now() / 30);
  for (let c = t - 1; c <= t + 1; c++) if (c > last && safeEqual(totpCode(secret, c), code)) return c;
  return 0;
}
export const recoveryHash = (code) => sha(code);
export function checkSecondFactor(ctx, u, input) {
  const code = input.replaceAll(' ', '').trim().toLowerCase();
  if (/^\d{6}$/.test(code)) {
    const c = totpMatch(u.totp, code, u.totp_last);
    return !!c && run('UPDATE users SET totp_last=? WHERE id=? AND totp_last<?', c, u.id, c).changes === 1;
  }
  const list = JSON.parse(u.recovery || '[]');
  const i = list.indexOf(sha(code.replaceAll('-', '')));
  if (i < 0) return false;
  list.splice(i, 1);
  run('UPDATE users SET recovery=? WHERE id=?', JSON.stringify(list), u.id);
  log(ctx, 'Zaxira kod ishlatildi', u.username);
  return true;
}
/** Birinchi sozlash va parolni tiklash faqat hosting fayllariga kira oladigan odamga ochiq. */
export function secretFile(name) {
  const f = path.join(DATA_DIR, name);
  if (!fs.existsSync(f)) fs.writeFileSync(f, `${random(12)}\n`, { mode: 0o600 });
  return fs.readFileSync(f, 'utf8').trim();
}
export const removeSecret = (name) => fs.rmSync(path.join(DATA_DIR, name), { force: true });

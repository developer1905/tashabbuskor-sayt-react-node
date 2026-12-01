import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { TRUST_PROXY, SITE_URL } from './config.js';

/** So'rovni to'xtatib, tayyor javob qaytarish uchun. */
export class Halt extends Error {
  constructor(status, body = '', headers = {}) { super('halt'); Object.assign(this, { status, body, headers }); }
}
export const redirectTo = (location) => { throw new Halt(303, '', { Location: location }); };
export const html = (body, status = 200, headers = {}) => { throw new Halt(status, body, { 'Content-Type': 'text/html; charset=utf-8', ...headers }); };
export const plain = (body, status = 200) => { throw new Halt(status, body, { 'Content-Type': 'text/plain; charset=utf-8' }); };
export const json = (data, status = 200) => { throw new Halt(status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); };

const lastForwarded = (v) => String(v ?? '').split(',').pop().trim();
export const isHttps = (req) => !!req.socket.encrypted || SITE_URL.startsWith('https://') || (TRUST_PROXY && lastForwarded(req.headers['x-forwarded-proto']) === 'https');
export const clientIp = (req) => (TRUST_PROXY && lastForwarded(req.headers['x-forwarded-for'])) || req.socket.remoteAddress || '-';
export function origin(req) {
  if (SITE_URL) return SITE_URL;
  const host = /^[A-Za-z0-9.-]+(:\d+)?$/.test(req.headers.host ?? '') ? req.headers.host : 'localhost';
  return `${isHttps(req) ? 'https://' : 'http://'}${host}`;
}

export function securityHeaders(req, res, nonce) {
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; media-src 'self'; frame-src https://www.youtube-nocookie.com; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (isHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}
export const newNonce = () => crypto.randomBytes(16).toString('base64');

const zipped = new Map(); // o'zgarmas fayllar bir marta siqiladi
export function send(req, res, status, body, headers, compress, cacheKey) {
  if (res.headersSent) return;
  let data = Buffer.from(body ?? '');
  // Ochiq sahifalar siqiladi. Maxfiy belgi turadigan admin sahifalari ataylab siqilmaydi.
  if (compress && data.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    const cached = cacheKey && zipped.get(cacheKey);
    data = cached || zlib.gzipSync(data);
    if (cacheKey && !cached) { if (zipped.size > 20) zipped.clear(); zipped.set(cacheKey, data); }
    headers = { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' };
  }
  res.writeHead(status, { ...headers, 'Content-Length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}

export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const tooBig = () => new Halt(413, 'Yuborilgan ma’lumot juda katta.', { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' });
    if (Number(req.headers['content-length'] ?? 0) > limit) { reject(tooBig()); return; }
    const chunks = []; let size = 0, over = false;
    req.on('data', (c) => { size += c.length; if (size > limit) { if (!over) { over = true; reject(tooBig()); } } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
    req.on('aborted', () => reject(new Halt(400)));
  });
}

/** urlencoded va multipart shakllar. Natija: { fields: Map(nom -> [qiymatlar]), files: Map(nom -> {name, data}) } */
export function parseForm(contentType, body) {
  const fields = new Map(), files = new Map();
  const add = (k, v) => { if (fields.size < 500 || fields.has(k)) fields.set(k, [...(fields.get(k) ?? []), v]); };
  const type = String(contentType ?? '');
  if (type.startsWith('application/x-www-form-urlencoded')) {
    for (const [k, v] of new URLSearchParams(body.toString('utf8'))) add(k, v);
  } else if (type.startsWith('multipart/form-data')) {
    const m = /boundary=(?:"([^"]{1,200})"|([^;\s]{1,200}))/.exec(type);
    if (!m) throw new Halt(400);
    const mark = Buffer.from(`--${m[1] ?? m[2]}`);
    let pos = body.indexOf(mark), parts = 0;
    while (pos >= 0 && parts++ < 100) {
      let start = pos + mark.length;
      if (body.subarray(start, start + 2).toString() === '--') break;
      start += 2;
      const headEnd = body.indexOf('\r\n\r\n', start);
      if (headEnd < 0 || headEnd - start > 4096) break;
      const next = body.indexOf(Buffer.concat([Buffer.from('\r\n'), mark]), headEnd + 4);
      if (next < 0) break;
      const head = body.subarray(start, headEnd).toString('utf8');
      const name = /\bname="([^"]*)"/i.exec(head)?.[1];
      const filename = /\bfilename="([^"]*)"/i.exec(head)?.[1];
      const data = body.subarray(headEnd + 4, next);
      if (name !== undefined) { if (filename !== undefined) files.set(name, { name: filename, data }); else add(name, data.toString('utf8')); }
      pos = next + 2;
    }
  }
  return { fields, files };
}

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, PUBLIC_DIR, PORT, HOST, diskPath } from './config.js';
import { get } from './db.js';
import { safePath } from './sanitize.js';
import { Halt, send, securityHeaders, newNonce, readBody, parseForm, clientIp, redirectTo, json } from './http.js';
import * as auth from './auth.js';
import { publicRoute } from './public.js';
import { adminPage, aurl } from './ui.jsx';
import * as C from './admin-content.jsx';
import * as S from './admin-system.jsx';

const MIME = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', pdf: 'application/pdf', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', zip: 'application/zip', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8' };
const DOWNLOAD = /^(docx?|xlsx?|pptx?|odt|ods|zip|txt|csv)$/;
const ASSETS = new Set(['assets/site.css', 'assets/pages.css', 'assets/admin.css', 'assets/site.js', 'assets/admin.js']);

/** Statik fayllar: faqat ro'yxatdagi manzillar beriladi, boshqa hech qanday faylga yo'l yo'q. */
function serveFile(req, res, p) {
  const upload = p.startsWith('uploads/');
  const allowed = ASSETS.has(p) || (safePath(p) === p && p !== '');
  const ext = p.split('.').pop();
  if (!allowed || !Object.hasOwn(MIME, ext) || !['GET', 'HEAD'].includes(req.method)) return false;
  const file = ASSETS.has(p) ? path.join(PUBLIC_DIR, p) : diskPath(p);
  let stat; try { stat = fs.lstatSync(file); } catch { return false; }
  if (!stat.isFile()) return false;
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff', ETag: etag, 'Cache-Control': ASSETS.has(p) ? 'public, max-age=86400' : 'public, max-age=604800', 'Accept-Ranges': 'bytes' };
  if (upload) {
    // PDF brauzerda ochilishi uchun sandbox faqat boshqa turlarga qo'yiladi.
    headers['Content-Security-Policy'] = `default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'${ext === 'pdf' ? '' : '; sandbox'}`;
    if (DOWNLOAD.test(ext)) headers['Content-Disposition'] = 'attachment';
  }
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }
  if (ASSETS.has(p)) { send(req, res, 200, fs.readFileSync(file), headers, true, `${p}:${etag}`); return true; }
  let start = 0, end = stat.size - 1, status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    if (!range[1]) start = Math.max(0, stat.size - Number(range[2]));
    else { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    if (start > end || start >= stat.size) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); res.end(); return true; }
    status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = Math.max(0, end - start + 1);
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || stat.size === 0) res.end();
  else { const stream = fs.createReadStream(file, { start, end }); stream.on('error', () => res.destroy()); res.on('close', () => stream.destroy()); stream.pipe(res); }
  return true;
}

const ROUTES = {
  '': C.dashboard, posts: (c, u) => C.entries(c, u, 'post'), pages: (c, u) => C.entries(c, u, 'page'),
  'posts/edit': (c, u) => C.entryEdit(c, u, 'post'), 'pages/edit': (c, u) => C.entryEdit(c, u, 'page'),
  preview: C.preview, media: C.media, 'media/list': C.mediaList, 'media/chunk': C.mediaChunk, 'media/action': C.mediaAction,
  site: C.site, 'site/edit': C.siteEdit, 'site/history': C.history,
  applications: S.applications, users: S.users, account: S.account, backup: S.backup, log: S.auditLog, help: S.help,
};
const ADMIN_ONLY = new Set(['site', 'users', 'backup', 'log']);
const OPEN = { login: S.login, '2fa': S.twoFactor, reset: S.reset };

async function adminRoute(ctx, p) {
  ctx.res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'POST'].includes(ctx.req.method)) throw new Halt(405, '', { Allow: 'GET, HEAD, POST' });
  auth.startSession(ctx);
  if (ctx.post) {
    // Katta so'rov faqat tizimga kirgan foydalanuvchidan va faqat kerakli manzilda qabul qilinadi.
    const user = auth.currentUser(ctx);
    const limit = !user ? 16 * 1024 : p === 'media/chunk' ? 1.5 * 1048576 : p === 'backup' && user.role === 'admin' ? 21 * 1048576 : 4 * 1048576;
    ctx.form = parseForm(ctx.req.headers['content-type'], await readBody(ctx.req, limit));
    auth.checkCsrf(ctx, ctx.field('_csrf') || ctx.req.headers['x-csrf-token']);
  }
  if (!get('SELECT 1 x FROM users LIMIT 1')) { if (p !== 'setup') redirectTo(aurl('setup')); await S.setup(ctx); return; }
  if (Object.hasOwn(OPEN, p)) { await OPEN[p](ctx); return; }
  const u = auth.currentUser(ctx);
  if (!u) { if (p.startsWith('media/')) json({ error: 'Sessiya tugagan. Qaytadan kiring.' }, 401); redirectTo(aurl('login')); }
  if (p === 'logout') { if (ctx.post) { auth.log(ctx, 'Tizimdan chiqdi'); auth.newSession(ctx); } redirectTo(u.role === 'user' ? '/' : aurl('login')); }
  if (!['admin', 'editor'].includes(u.role)) {
    if (p.startsWith('media/')) json({ error: 'Ruxsat yo‘q.' }, 403);
    throw new Halt(403, '<!DOCTYPE html><meta charset="utf-8"><title>Ruxsat yo‘q</title><p>Oddiy foydalanuvchilar admin panelga kira olmaydi. <a href="/profile">Profilga o‘tish</a> · <a href="/">Bosh sahifa</a></p>', { 'Content-Type': 'text/html; charset=utf-8' });
  }
  if (ADMIN_ONLY.has(p.split('/')[0]) && u.role !== 'admin') adminPage(ctx, 'Ruxsat yo‘q', <p>Bu bo‘lim faqat administrator uchun.</p>, u, '', 403);
  if (!Object.hasOwn(ROUTES, p)) adminPage(ctx, 'Sahifa topilmadi', <p><a className="b" href={aurl()}>Bosh panelga qaytish</a></p>, u, '', 404);
  await ROUTES[p](ctx, u);
}

function logError(e) {
  console.error(e);
  try { fs.appendFileSync(path.join(DATA_DIR, 'error.log'), `${new Date().toISOString()} ${e?.stack ?? e}\n`, { mode: 0o600 }); } catch { /* */ }
}

const server = http.createServer(async (req, res) => {
  let ctx;
  try {
    const nonce = newNonce();
    securityHeaders(req, res, nonce);
    let url, p;
    try { url = new URL(`http://x${req.url.startsWith('/') ? req.url : '/'}`); p = decodeURIComponent(url.pathname).replace(/^\/+|\/+$/g, ''); }
    catch { throw new Halt(400, 'Noto‘g‘ri manzil.', { 'Content-Type': 'text/plain; charset=utf-8' }); }
    if (serveFile(req, res, p)) return;
    ctx = {
      req, res, nonce, ip: clientIp(req), post: req.method === 'POST', session: null, sid: null,
      form: { fields: new Map(), files: new Map() },
      field(k) { return this.form.fields.get(k)?.[0] ?? ''; },
      fields(k) { return this.form.fields.get(k) ?? []; },
      arg: (k) => url.searchParams.get(k) ?? '',
    };
    if (p === 'admin' || p.startsWith('admin/')) await adminRoute(ctx, p.slice(6));
    else await publicRoute(ctx, p);
    if (!res.headersSent) throw new Error('Javob qaytarilmadi');
  } catch (e) {
    if (e instanceof Halt) {
      if (ctx?.sid) { try { auth.saveSession(ctx); } catch (x) { logError(x); } }
      const isAdmin = !!ctx?.session;
      send(req, res, e.status, e.body, e.headers, !isAdmin);
      return;
    }
    logError(e);
    if (!res.headersSent) send(req, res, 500, '<!DOCTYPE html><meta charset="utf-8"><title>Xatolik</title><p>Texnik xatolik yuz berdi. Birozdan keyin qayta urinib ko‘ring.</p>', { 'Content-Type': 'text/html; charset=utf-8' });
    else res.destroy();
  }
});
server.headersTimeout = 20_000;
server.requestTimeout = 120_000;
server.maxRequestsPerSocket = 1000;
process.on('unhandledRejection', logError);
// Ba'zi hosting panellari PORT o'rniga soket manzilini beradi.
if (/^\d+$/.test(PORT)) server.listen(Number(PORT), HOST, () => console.log(`Sayt ishga tushdi: http://${HOST}:${PORT}/`));
else server.listen(PORT, () => console.log('Sayt ishga tushdi.'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });

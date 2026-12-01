/* Ochiq sahifalar uchun ma'lumot tayyorlash. Brauzerga faqat e'lon qilingan, ko'rinadigan ma'lumot yuboriladi. */
import { content, all, get, run, val } from './db.js';
import { POST_TYPES } from './schema.js';
import { sanitizeHtml, htmlToText, cleanText, youtubeId } from './sanitize.js';
import { html, plain, origin, Halt, readBody, parseForm, redirectTo } from './http.js';
import { sitePage } from './render.jsx';
import * as auth from './auth.js';
import { now, fmtDate, when, len, escapeLike, pageNumber, query } from './util.js';

export const liveWhere = () => `deleted IS NULL AND status='published' AND published_at<=${now()}`;
const row = (r) => ({ ...r, data: JSON.parse(r.data) });
const has = (v) => `${v?.uz ?? ''}${v?.en ?? ''}`.trim() !== '';
const typeLabel = (k) => { const t = POST_TYPES[k] ?? POST_TYPES.news; return { uz: t[0], en: t[1] }; };
const richValue = (v) => {
  const fix = (s) => sanitizeHtml(s).replace(/(src|href)="((?:media|uploads)\/)/g, '$1="/$2');
  return { uz: fix(v?.uz ?? ''), en: fix(v?.en || v?.uz || '') };
};
const shorten = (s) => (len(s) <= 180 ? s : `${Array.from(s).slice(0, 179).join('')}…`);

function card(r) {
  const d = r.data;
  let excerpt = d.excerpt;
  if (!has(excerpt)) excerpt = { uz: shorten(htmlToText(d.body?.uz).trim()), en: shorten(htmlToText(d.body?.en).trim()) };
  return { href: `/news/${r.slug}`, image: d.cover || d.gallery?.[0]?.image || '', type: typeLabel(r.type), date: fmtDate(r.published_at), title: d.title, excerpt };
}
export function entryView(r) {
  const d = r.data;
  return { type: r.kind === 'post' ? typeLabel(r.type) : null, date: fmtDate(r.published_at), title: d.title, excerpt: d.excerpt, cover: d.cover, body: richValue(d.body), gallery: d.gallery, videos: d.videos.map((v) => ({ ...v, youtube: youtubeId(v.youtube) ? v.youtube : '' })), files: d.files };
}
const postsOf = (type, limit) => all(`SELECT * FROM entries WHERE kind='post' AND type=? AND ${liveWhere()} ORDER BY pinned DESC, published_at DESC LIMIT ${limit | 0}`, type).map(row);
const sectionView = (s) => ({ id: s.id, type: s.type, bg: s.bg, data: s.type === 'custom' ? { ...s.data, body: richValue(s.data.body) } : s.data });

export function renderPage(ctx, c, page, { title, active = '', description, noindex, status = 200 }) {
  const nav = c.sections.filter((s) => s.visible && s.in_menu).map((s) => ({ href: `/${s.id}`, label: s.menu, current: s.id === active }));
  nav.push({ href: '/news', label: c.site.news_menu, current: active === 'news' });
  for (const p of all(`SELECT slug,data FROM entries WHERE kind='page' AND ${liveWhere()} ORDER BY id`)) {
    const d = JSON.parse(p.data);
    if (d.in_menu) nav.push({ href: `/page/${p.slug}`, label: has(d.menu) ? d.menu : d.title, current: active === `page/${p.slug}` });
  }
  const u = ctx.session ? auth.currentUser(ctx) : auth.peekUser(ctx.req);
  if (!u) {
    nav.push({ href: '/login', label: { uz: 'Kirish', en: 'Login' }, current: active === 'login', auth: true });
    nav.push({ href: '/register', label: { uz: 'Ro‘yxatdan o‘tish', en: 'Register' }, current: active === 'register', auth: true });
  } else if (u.role === 'user') {
    nav.push({ href: '/profile', label: { uz: `Profil (${u.username})`, en: `Profile (${u.username})` }, current: active === 'profile', auth: true });
  } else {
    nav.push({ href: '/admin', label: { uz: 'Admin panel', en: 'Admin panel' }, current: false, auth: true });
  }
  const data = { site: { name: c.site.name, logo: c.site.logo, footer: c.site.footer }, nav, page };
  html(sitePage(data, { title, description: description ?? c.site.description.uz, noindex, design: c.design, nonce: ctx.nonce }), status);
}

function newsPage(ctx, c) {
  const type = Object.hasOwn(POST_TYPES, ctx.arg('type')) ? ctx.arg('type') : '';
  const search = cleanText(ctx.arg('q'), 100);
  const page = pageNumber(ctx.arg('page'));
  let where = `kind='post' AND ${liveWhere()}`; const p = [];
  if (type) { where += ' AND type=?'; p.push(type); }
  if (search) { where += " AND search LIKE ? ESCAPE '\\'"; p.push(`%${escapeLike(search.toLowerCase())}%`); }
  const total = val(`SELECT COUNT(*) FROM entries WHERE ${where}`, ...p);
  const cards = all(`SELECT * FROM entries WHERE ${where} ORDER BY pinned DESC, published_at DESC LIMIT 12 OFFSET ${(page - 1) * 12}`, ...p).map(row).map(card);
  const tabs = [{ href: '/news', on: !type, label: { uz: 'Hammasi', en: 'All' } }, ...Object.keys(POST_TYPES).map((k) => ({ href: `/news?type=${k}`, on: type === k, label: typeLabel(k) }))];
  const count = Math.ceil(total / 12);
  const pages = count > 1 ? Array.from({ length: Math.min(count, 200) }, (_, i) => ({ n: i + 1, on: i + 1 === page, href: `/news?${query({ type, q: search, page: i + 1 })}` })) : [];
  renderPage(ctx, c, { view: 'news', label: c.site.news_menu, type, search, tabs, cards, pages }, { title: `${c.site.news_menu.uz} — ${c.site.name.uz}`, active: 'news' });
}
function sitemap(ctx, c) {
  const urls = ['/', '/news', ...c.sections.filter((s) => s.visible).map((s) => `/${s.id}`), ...all(`SELECT kind,slug FROM entries WHERE ${liveWhere()} LIMIT 5000`).map((r) => `/${r.kind === 'post' ? 'news' : 'page'}/${r.slug}`)];
  const base = origin(ctx.req);
  throw new Halt(200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`, { 'Content-Type': 'application/xml; charset=utf-8' });
}
const pubFlash = (ctx, msg, type = 'ok') => { (ctx.session.pubFlash ??= []).push([type, msg]); };
const popFlash = (ctx) => { const f = ctx.session.pubFlash ?? []; delete ctx.session.pubFlash; return f; };
const STATUS_LABELS = { new: { uz: 'Yangi', en: 'New' }, review: { uz: 'Ko‘rib chiqilmoqda', en: 'In review' }, done: { uz: 'Hal qilindi', en: 'Resolved' } };

async function publicAuthRoute(ctx, c, p) {
  ctx.res.setHeader('Cache-Control', 'no-store');
  auth.startSession(ctx);
  if (ctx.post) {
    ctx.form = parseForm(ctx.req.headers['content-type'], await readBody(ctx.req, 64 * 1024));
    auth.checkCsrf(ctx, ctx.field('_csrf'));
  }
  const name = c.site.name.uz;
  if (p === 'logout') {
    if (ctx.post) { auth.log(ctx, 'Tizimdan chiqdi'); auth.newSession(ctx); }
    redirectTo('/');
  }
  const current = auth.currentUser(ctx);
  if (p === 'login') {
    if (current) redirectTo(current.role === 'user' ? '/profile' : '/admin');
    if (ctx.post) {
      const uname = ctx.field('username').trim(), pw = ctx.field('password'), key = `pub_login:${ctx.ip}`;
      if (auth.tooMany(key, 8)) {
        pubFlash(ctx, 'Juda ko‘p muvaffaqiyatsiz urinish. 15 daqiqadan keyin qayta urinib ko‘ring.', 'err');
      } else {
        const u = get('SELECT * FROM users WHERE username=? AND active=1', uname);
        const ok = await auth.verifyPassword(pw, u?.password ?? (await auth.dummyHash()));
        if (!u || !ok) { auth.addAttempt(key); pubFlash(ctx, 'Login yoki parol noto‘g‘ri.', 'err'); }
        else {
          auth.clearAttempts(key);
          if (u.role !== 'user' && u.totp) {
            ctx.session.pending = { uid: u.id, until: now() + 300 };
            redirectTo('/admin/2fa');
          }
          auth.loginUser(ctx, u);
          redirectTo(u.role === 'user' ? '/profile' : '/admin');
        }
      }
    }
    renderPage(ctx, c, { view: 'login', csrf: ctx.session.csrf, msgs: popFlash(ctx), username: ctx.field('username') }, { title: `Kirish — ${name}`, active: 'login', noindex: true });
  }
  if (p === 'register') {
    if (current) redirectTo(current.role === 'user' ? '/profile' : '/admin');
    if (ctx.post) {
      const uname = ctx.field('username').trim(), pw = ctx.field('password'), pw2 = ctx.field('password2'), key = `register:${ctx.ip}`;
      if (auth.tooMany(key, 8)) {
        pubFlash(ctx, 'Juda ko‘p urinish. Keyinroq qayta urinib ko‘ring.', 'err');
      } else if (!/^[A-Za-z0-9_.-]{4,40}$/.test(uname)) {
        pubFlash(ctx, 'Login 4–40 ta lotin harfi, raqam yoki _ . - belgilaridan iborat bo‘lsin.', 'err');
      } else if (len(pw) < 8 || pw.length > 200) {
        pubFlash(ctx, 'Parol kamida 8 ta belgidan iborat bo‘lsin.', 'err');
      } else if (pw !== pw2) {
        pubFlash(ctx, 'Parollar mos kelmadi.', 'err');
      } else if (get('SELECT 1 x FROM users WHERE username=?', uname)) {
        pubFlash(ctx, 'Bu login band. Boshqa login tanlang.', 'err');
      } else {
        auth.addAttempt(key);
        const hash = await auth.hashPassword(pw);
        const r = run("INSERT INTO users(username,password,role,created) VALUES(?,?,'user',?)", uname, hash, now());
        const u = get('SELECT * FROM users WHERE id=?', r.lastInsertRowid);
        auth.loginUser(ctx, u);
        pubFlash(ctx, 'Muvaffaqiyatli ro‘yxatdan o‘tdingiz! Endi ariza qoldirishingiz mumkin.');
        redirectTo('/profile');
      }
    }
    renderPage(ctx, c, { view: 'register', csrf: ctx.session.csrf, msgs: popFlash(ctx), username: ctx.field('username') }, { title: `Ro‘yxatdan o‘tish — ${name}`, active: 'register', noindex: true });
  }
  if (p === 'profile') {
    if (!current) redirectTo('/login');
    if (ctx.post) {
      const subject = cleanText(ctx.field('subject'), 150);
      const phone = cleanText(ctx.field('phone'), 40);
      const message = cleanText(ctx.field('message'), 2000, true);
      if (len(subject) < 3) pubFlash(ctx, 'Ariza mavzusini kamida 3 ta belgi bilan kiriting.', 'err');
      else if (len(message) < 5) pubFlash(ctx, 'Ariza matnini kamida 5 ta belgi bilan kiriting.', 'err');
      else {
        const t = now();
        run("INSERT INTO applications(uid,subject,phone,message,status,reply,created,updated) VALUES(?,?,?,?,'new','',?,?)", current.id, subject, phone, message, t, t);
        auth.log(ctx, `Ariza yubordi: ${subject}`);
        pubFlash(ctx, 'Arizangiz qabul qilindi!');
        redirectTo('/profile');
      }
    }
    const items = all('SELECT id,subject,phone,message,status,reply,created FROM applications WHERE uid=? ORDER BY id DESC LIMIT 100', current.id)
      .map((r) => ({ ...r, date: when(r.created), statusLabel: STATUS_LABELS[r.status] ?? STATUS_LABELS.new }));
    renderPage(ctx, c, { view: 'profile', csrf: ctx.session.csrf, msgs: popFlash(ctx), user: { username: current.username, role: current.role }, items }, { title: `Profil — ${name}`, active: 'profile', noindex: true });
  }
}

export async function publicRoute(ctx, p) {
  const c = content();
  if (['login', 'register', 'profile', 'logout'].includes(p)) {
    if (!['GET', 'HEAD', 'POST'].includes(ctx.req.method)) throw new Halt(405, '', { Allow: 'GET, HEAD, POST' });
    await publicAuthRoute(ctx, c, p);
    return;
  }
  if (!['GET', 'HEAD'].includes(ctx.req.method)) throw new Halt(405, '', { Allow: 'GET, HEAD' });
  const name = c.site.name.uz;
  if (p === '') {
    const latest = c.site.show_latest_news ? all(`SELECT * FROM entries WHERE kind='post' AND ${liveWhere()} ORDER BY pinned DESC, published_at DESC LIMIT 3`).map(row).map(card) : [];
    renderPage(ctx, c, { view: 'home', logo: c.site.logo, hero: c.hero, facts: c.facts, sections: c.sections.filter((s) => s.visible).map(sectionView), latest, newsLabel: c.site.news_menu }, { title: c.site.page_title || name });
  }
  if (p === 'robots.txt') plain(`User-agent: *\nDisallow: /admin\nSitemap: ${origin(ctx.req)}/sitemap.xml\n`);
  if (p === 'sitemap.xml') sitemap(ctx, c);
  const s = c.sections.find((x) => x.id === p && x.visible);
  if (s) {
    const type = { projects: 'project', open: 'report' }[s.id];
    const cards = type ? postsOf(type, 60).map(card) : [];
    renderPage(ctx, c, { view: 'section', section: sectionView(s), cards }, { title: `${s.data.title.uz || s.menu.uz} — ${name}`, active: s.id });
  }
  if (p === 'news') newsPage(ctx, c);
  const m = /^(news|page)\/([a-z0-9-]{1,90})$/.exec(p);
  if (m) {
    const kind = m[1] === 'news' ? 'post' : 'page';
    const r = get(`SELECT * FROM entries WHERE kind=? AND slug=? AND ${liveWhere()}`, kind, m[2]);
    if (r) {
      const e = row(r);
      renderPage(ctx, c, { view: 'entry', entry: entryView(e), back: kind === 'post', preview: false }, { title: `${e.data.title.uz} — ${name}`, active: kind === 'post' ? 'news' : p, description: e.data.excerpt.uz });
    }
  }
  renderPage(ctx, c, { view: 'missing' }, { title: 'Sahifa topilmadi', noindex: true, status: 404 });
}

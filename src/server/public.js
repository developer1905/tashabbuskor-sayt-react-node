/* Ochiq sahifalar uchun ma'lumot tayyorlash. Brauzerga faqat e'lon qilingan, ko'rinadigan ma'lumot yuboriladi. */
import { content, all, get, val } from './db.js';
import { POST_TYPES } from './schema.js';
import { sanitizeHtml, htmlToText, cleanText, youtubeId } from './sanitize.js';
import { html, plain, origin, Halt } from './http.js';
import { sitePage } from './render.jsx';
import { now, fmtDate, len, escapeLike, pageNumber, query } from './util.js';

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
export function publicRoute(ctx, p) {
  if (!['GET', 'HEAD'].includes(ctx.req.method)) throw new Halt(405, '', { Allow: 'GET, HEAD' });
  const c = content();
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

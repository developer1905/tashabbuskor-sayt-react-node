import { cut } from './util.js';

/** Faqat ruxsat etilgan havolalarni qaytaradi. */
export function safeUrl(value) {
  const u = String(value ?? '').trim();
  if (u === '' || u.length > 600 || /[\x00-\x20\x7f"<>\\`]/.test(u)) return '';
  if (/^https?:\/\/[^/]/i.test(u) || /^mailto:[^:]+@[^:]+$/i.test(u) || /^tel:\+?[0-9\-()]+$/i.test(u)) return u;
  if (/^#[A-Za-z0-9_-]*$/.test(u)) return u;
  if (/^\/(?!\/)[A-Za-z0-9_\-./?=&%#]*$/.test(u)) return u;
  return safePath(u);
}
/** Saytga yuklangan faylning ichki manzili. */
export function safePath(value) {
  const p = String(value ?? '');
  return p.length <= 300 && /^(media|uploads)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.[a-z0-9]{2,5}$/.test(p) && !p.includes('..') ? p : '';
}
export function youtubeId(u) {
  const m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/.exec(String(u ?? '').trim());
  return m ? m[1] : '';
}
export function cleanText(s, max, multiline = false) {
  const t = String(s ?? '').toWellFormed().replace(/\r/g, '').replace(multiline ? /[\x00-\x08\x0B-\x1F\x7F]/g : /[\x00-\x1F\x7F]/g, ' ').trim();
  return cut(t, max);
}

const ALLOWED = new Set('p br h2 h3 h4 strong b em i u s ul ol li blockquote a img figure figcaption table thead tbody tr th td hr'.split(' '));
const DROP = new Set('script style iframe object embed template noscript noembed noframes svg math form input button select textarea link meta base title frame frameset applet audio video source xmp plaintext'.split(' '));
const RAW = new Set('script style textarea title xmp iframe noscript noembed noframes plaintext'.split(' '));
const VOID = new Set('br hr img input meta link base source embed frame area col wbr track param'.split(' '));
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', laquo: '«', raquo: '»', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©' };

const decode = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e) => {
  if (e[0] !== '#') return Object.hasOwn(ENTITIES, e) ? ENTITIES[e] : all;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\ufffd';
});
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));

/* Tegni belgima-belgi, bir yo'nalishda o'qiydi: har qanday buzuq matnda ham vaqt matn uzunligiga mutanosib bo'ladi. */
const NAME = /<(\/?)([a-zA-Z][^\s/>]*)/y;
const SKIP = /[\s/]*/y;
const ATTR = /[^\s/>][^\s/>=]*/y;
const EQUALS = /\s*=\s*/y;
const BARE = /[^\s>]*/y;
const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
function readTag(html, start) {
  const head = at(NAME, html, start);
  if (!head) return null;
  const attrs = Object.create(null);
  let i = start + head[0].length;
  for (;;) {
    i += at(SKIP, html, i)[0].length;
    if (i >= html.length) return undefined;
    if (html[i] === '>') return { closing: head[1] === '/', tag: head[2].toLowerCase(), attrs, end: i + 1 };
    const name = at(ATTR, html, i)[0];
    i += name.length;
    let value = '';
    const eq = at(EQUALS, html, i);
    if (eq) {
      i += eq[0].length;
      if (html[i] === '"' || html[i] === "'") {
        const close = html.indexOf(html[i], i + 1);
        if (close < 0) return undefined;
        value = html.slice(i + 1, close); i = close + 1;
      } else { value = at(BARE, html, i)[0]; i += value.length; }
    }
    const key = name.toLowerCase();
    if (!(key in attrs)) attrs[key] = decode(value);
  }
}

/* HTML'ni oddiy daraxtga ajratadi. Chiqishdagi har bir belgi quyida qaytadan yasaladi,
   shuning uchun bu yerdagi tahlil brauzernikidan farq qilsa ham xavfli kod o'tib ketmaydi. */
function parse(html) {
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const text = (s) => { if (s) top().children.push(decode(s)); };
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { text(html.slice(i)); break; }
    text(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); i = end < 0 ? html.length : end + 3; continue; }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') { const end = html.indexOf('>', lt); i = end < 0 ? html.length : end + 1; continue; }
    const found = readTag(html, lt);
    if (found === null) { text('<'); i = lt + 1; continue; }
    if (found === undefined) break; // yopilmay qolgan teg: brauzer ham qolganini tashlab yuboradi
    i = found.end;
    const { tag, attrs } = found;
    if (found.closing) {
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].tag === tag) { stack.length = k; break; }
      continue;
    }
    if (RAW.has(tag)) {
      const close = new RegExp(`</${tag}(?=[\\s/>])`, 'ig');
      close.lastIndex = i;
      const end = close.exec(html) ? html.indexOf('>', close.lastIndex) : -1;
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    if ((tag === 'li' || tag === 'p') && top().tag === tag) stack.pop();
    const node = { tag, attrs, children: [] };
    top().children.push(node);
    if (!VOID.has(tag) && stack.length < 60) stack.push(node);
  }
  return root;
}

function render(node, depth) {
  if (depth > 30) return '';
  let out = '';
  for (const c of node.children) {
    if (typeof c === 'string') { out += escapeHtml(c); continue; }
    let tag = c.tag;
    if (DROP.has(tag)) continue;
    if (tag === 'div') tag = 'p';
    if (tag === 'h1') tag = 'h2';
    const inner = render(c, depth + 1);
    if (!ALLOWED.has(tag)) { out += inner; continue; }
    if (tag === 'br' || tag === 'hr') { out += `<${tag}>`; continue; }
    if (tag === 'img') {
      const src = safePath((c.attrs.src ?? '').replace(/^.*?\/((?:media|uploads)\/)/, '$1'));
      if (src) out += `<img src="${src}" alt="${escapeHtml(c.attrs.alt ?? '')}">`;
      continue;
    }
    if (tag === 'a') {
      const href = safeUrl(c.attrs.href ?? '');
      out += href === '' ? inner : `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${inner}</a>`;
      continue;
    }
    if (tag === 'p' && /<(p|ul|ol|h[234]|blockquote|table|figure|hr)\b/.test(inner)) { out += inner; continue; }
    out += `<${tag}>${inner}</${tag}>`;
  }
  return out;
}
/** Matn muharriridan kelgan HTML'ni noldan qayta quradi: faqat oq ro'yxatdagi teg va atributlar chiqadi. */
export function sanitizeHtml(value) {
  const html = cut(String(value ?? '').toWellFormed().replace(/\0/g, ''), 200000);
  if (html.trim() === '') return '';
  const out = render(parse(html), 0).trim();
  return out.replace(/<(?!img\b|hr\b)[^>]*>/g, '').trim() === '' ? '' : out;
}
export const htmlToText = (html) => decode(String(html ?? '').replace(/</g, ' <').replace(/<[^<>]*>/g, ''));
export const slugMap = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'j',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'x',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'i',ь:'',э:'e',ю:'yu',я:'ya',ў:'o',қ:'q',ғ:'g',ҳ:'h' };
export function slugify(value) {
  const s = String(value).toLowerCase().replace(/[‘’ʻʼ'`]/g, '').replace(/[а-яёўқғҳ]/g, (c) => slugMap[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return s || `material-${Math.random().toString(16).slice(2, 8)}`;
}

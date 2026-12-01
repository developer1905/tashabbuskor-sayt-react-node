export const now = () => Math.floor(Date.now() / 1000);
const OFFSET = 5 * 3600; // Toshkent vaqti (UTC+5, yozgi vaqt yo'q)
const local = (t) => new Date((t + OFFSET) * 1000).toISOString();
export const fmtDate = (t) => { const s = local(t); return `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`; };
export const when = (t) => (t ? `${fmtDate(t)} ${local(t).slice(11, 16)}` : '—');
export const inputTime = (t = now()) => local(t).slice(0, 16);
export const parseLocal = (s) => { const t = Date.parse(`${s}:00+05:00`); return Number.isNaN(t) ? 0 : Math.floor(t / 1000); };
export const cut = (s, n) => (s.length <= n ? s : Array.from(s).slice(0, n).join(''));
export const len = (s) => Array.from(s).length;
export const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');
export const pageNumber = (v) => Math.max(1, Math.min(10000, parseInt(v, 10) || 1));
export const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

/* Tahrirlanadigan har bir maydon shu yerda tavsiflanadi.
   Admin paneldagi React shakllar ham, serverdagi tekshiruv ham shu tavsifdan foydalanadi. */
import { cleanText, sanitizeHtml, safeUrl, safePath } from './sanitize.js';
import { cut } from './util.js';

export const POST_TYPES = {
  news: ['Yangilik', 'News'], post: ['Post', 'Post'], announcement: ['E’lon', 'Announcement'],
  project: ['Loyiha', 'Project'], material: ['Material', 'Resource'], report: ['Hisobot', 'Report'],
};
const F = (k, t, l, o = {}) => ({ k, t, l, ...o });
export const iconOptions = { lead:'Yetakchilik', law:'Huquq (tarozi)', book:'Kitob', care:'G‘amxo‘rlik (yurak)', shield:'Himoya (qalqon)', biz:'Tadbirkorlik', sport:'Sport (kubok)', leaf:'Ekologiya (barg)', chip:'Texnologiya', star:'Yulduz', flag:'Bayroq' };
const sceneOptions = { ...iconOptions, mind: 'Bilim (g‘oya)', join: 'Jamoa' };
export const siteSchema = () => {
  
  return [
        F('name', 'bi', 'Tashkilot nomi'),
        F('logo', 'image', 'Logotip'),
        F('page_title', 'text', 'Brauzer yorlig‘idagi sarlavha'),
        F('description', 'biarea', 'Sayt tavsifi (qidiruv tizimlari uchun)'),
        F('footer', 'bi', 'Sahifa pastidagi yozuv'),
        F('news_menu', 'bi', 'Yangiliklar bo‘limining menyudagi nomi'),
        F('show_latest_news', 'bool', 'Bosh sahifada so‘nggi 3 ta yangilikni ko‘rsatish'),
    ];
};
export const heroSchema = () => {
  const chip = [F('icon', 'select', 'Belgi', { 'options': iconOptions }), F('text', 'bi', 'Matn')];
  return [
        F('line1', 'bi', 'Sarlavha, 1-qator'), F('line2', 'bi', 'Sarlavha, 2-qator'), F('accent', 'bi', 'Sarlavhaning rangli qismi'),
        F('text', 'biarea', 'Sarlavha ostidagi matn'),
        F('button1', 'bi', '1-tugma yozuvi'), F('url1', 'url', '1-tugma havolasi'),
        F('button2', 'bi', '2-tugma yozuvi'), F('url2', 'url', '2-tugma havolasi'),
        F('chips', 'list', 'Logotip atrofidagi yorliqlar (ko‘pi bilan 4 ta)', { 'fields': chip, 'max': 4 }),
        F('ticker', 'list', 'Harakatlanuvchi yozuvlar tasmasi', { 'fields': chip, 'max': 20 }),
    ];
};
export const factsSchema = () => {
  
  return [F('facts', 'list', 'Qisqa ma’lumot kataklari', { 'fields': [F('label', 'bi', 'Nomi'), F('value', 'bi', 'Qiymati')], 'max': 12 })];
};
export const designSchema = () => {
  
  return [F('navy', 'color', 'Asosiy to‘q rang'), F('blue', 'color', 'Ko‘k rang'), F('green', 'color', 'Yashil rang'), F('lime', 'color', 'Och yashil rang'),
        F('custom_css', 'code', 'Qo‘shimcha CSS (dizaynni mayda detallarigacha sozlash uchun)')];
};

export function sectionSchema(type) {
    const title = F('title', 'bi', 'Bo‘lim sarlavhasi');
    const para = [F('text', 'biarea', 'Matn')];
    const line = [F('text', 'bi', 'Matn')];
  switch (type) {
    case 'about': return [title, F('mission', 'biarea', 'Asosiy vazifa (ko‘k katak)'), F('paragraphs', 'list', 'Xatboshilar', { 'fields': para })];
    case 'goals': return [title, F('intro', 'biarea', 'Kirish matni'), F('items', 'list', 'Maqsadlar', { 'fields': [F('title', 'bi', 'Nomi'), F('text', 'biarea', 'Matni'), F('scene', 'select', 'Animatsiya', { 'options': sceneOptions })] }),
            F('join_title', 'bi', 'Oxirgi katak sarlavhasi'), F('join_text', 'bi', 'Oxirgi katak matni'), F('join_button', 'bi', 'Tugma yozuvi'), F('join_url', 'url', 'Tugma havolasi'), F('join_scene', 'select', 'Oxirgi katak animatsiyasi', { 'options': sceneOptions })];
    case 'areas': return [title, F('intro', 'biarea', 'Kirish matni'), F('items', 'list', 'Yo‘nalishlar', { 'fields': [F('title', 'bi', 'Nomi'), F('text', 'biarea', 'Qisqa matni'), F('scene', 'select', 'Animatsiya', { 'options': sceneOptions }), F('tasks', 'list', 'Vazifalar', { 'fields': line }), F('target', 'bi', 'Maqsadli guruh')] }),
            F('view_button', 'bi', '“Vazifalarni ko‘rish” tugmasi'), F('tasks_title', 'bi', 'Oynadagi sarlavha'), F('target_label', 'bi', '“Maqsadli guruh” yozuvi'), F('close_button', 'bi', '“Yopish” tugmasi')];
    case 'projects': return [title, F('items', 'list', 'Loyihalar', { 'fields': [F('date_label', 'bi', 'Sana va ruknlar'), F('title', 'bi', 'Nomi'), F('paragraphs', 'list', 'Xatboshilar', { 'fields': para }), F('photos', 'list', 'Rasmlar', { 'fields': [F('image', 'image', 'Rasm'), F('alt', 'bi', 'Rasm tavsifi')], 'max': 60 })] })];
    case 'course': return [title, F('lead', 'biarea', 'Ajratib ko‘rsatilgan gap'), F('text', 'biarea', 'Matn'), F('list_title', 'bi', 'Ro‘yxat sarlavhasi'), F('items', 'list', 'O‘rganiladigan mavzular', { 'fields': line }), F('strong', 'bi', 'Yakuniy shior'), F('button', 'bi', 'Tugma yozuvi'), F('url', 'url', 'Tugma havolasi')];
    case 'videos': return [title, F('intro', 'biarea', 'Kirish matni'), F('items', 'list', 'Videolar', { 'fields': [F('video', 'video', 'Video fayl'), F('youtube', 'url', 'yoki YouTube havolasi'), F('poster', 'image', 'Muqova rasmi'), F('caption', 'bi', 'Nomi')] }), F('button', 'bi', 'Tugma yozuvi'), F('url', 'url', 'Tugma havolasi')];
    case 'leader': return [title, F('photo', 'image', 'Rahbar rasmi'), F('name', 'bi', 'Ism-familiya'), F('role', 'bi', 'Lavozimi'), F('bio', 'biarea', 'Qisqa ma’lumot'),
            F('edu_title', 'bi', '“Ta’lim” sarlavhasi'), F('education', 'list', 'Ta’lim', { 'fields': [F('period', 'bi', 'Yil'), F('text', 'biarea', 'Matn')] }),
            F('job_title', 'bi', '“Mehnat faoliyati” sarlavhasi'), F('jobs', 'list', 'Mehnat faoliyati', { 'fields': [F('period', 'bi', 'Yillar'), F('text', 'biarea', 'Lavozim')] })];
    case 'gov': return [title, F('items', 'list', 'Boshqaruv organlari', { 'fields': [F('title', 'bi', 'Nomi'), F('text', 'biarea', 'Matni')] })];
    case 'table': return [title, F('rows', 'list', 'Qatorlar', { 'fields': [F('label', 'bi', 'Nomi'), F('value', 'biarea', 'Qiymati'), F('url', 'url', 'Havola (ixtiyoriy)')], 'max': 80 })];
    default: return [title, F('intro', 'biarea', 'Kirish matni'), F('body', 'bihtml', 'Asosiy matn'), F('image', 'image', 'Rasm'),
            F('cards', 'list', 'Kataklar', { 'fields': [F('title', 'bi', 'Sarlavha'), F('text', 'biarea', 'Matn'), F('scene', 'select', 'Animatsiya', { 'options': { '': 'Animatsiyasiz', ...sceneOptions } })] }),
            F('files', 'list', 'Fayllar', { 'fields': [F('file', 'file', 'Fayl'), F('label', 'bi', 'Fayl nomi')] }), F('button', 'bi', 'Tugma yozuvi'), F('url', 'url', 'Tugma havolasi')];
  }
}
export const sectionMetaSchema = () => {
  
  return [F('menu', 'bi', 'Menyudagi nomi'), F('visible', 'bool', 'Bo‘limni saytda ko‘rsatish'), F('in_menu', 'bool', 'Menyuda ko‘rsatish'), F('bg', 'bool', 'Muqobil fon uslubi')];
};


export function entrySchema(kind) {
  const base = [
    F('title', 'bi', 'Sarlavha', { required: true }),
    F('excerpt', 'biarea', 'Qisqa mazmuni (ro‘yxatlarda ko‘rinadi)'),
    F('body', 'bihtml', 'Asosiy matn'),
    F('cover', 'image', 'Muqova rasmi'),
    F('gallery', 'list', 'Rasmlar to‘plami', { fields: [F('image', 'image', 'Rasm'), F('alt', 'bi', 'Rasm tavsifi')], max: 100, multi: 'image' }),
    F('videos', 'list', 'Videolar', { fields: [F('video', 'video', 'Video fayl'), F('youtube', 'url', 'yoki YouTube havolasi'), F('caption', 'bi', 'Nomi')], max: 30 }),
    F('files', 'list', 'Biriktirilgan fayllar', { fields: [F('file', 'file', 'Fayl'), F('label', 'bi', 'Fayl nomi')], max: 60, multi: 'file' }),
  ];
  const meta = [
    F('status', 'select', 'Holati', { options: { draft: 'Qoralama', published: 'E’lon qilingan' } }),
    F('published_at', 'datetime', 'E’lon qilish vaqti (kelajakdagi vaqt tanlansa, o‘sha paytda chiqadi)'),
    F('slug', 'text', 'Sahifa manzili (bo‘sh qoldirilsa, sarlavhadan yasaladi)'),
  ];
  if (kind === 'post') {
    meta.unshift(F('type', 'select', 'Turi', { options: Object.fromEntries(Object.entries(POST_TYPES).map(([k, v]) => [k, v[0]])) }));
    meta.push(F('pinned', 'bool', 'Ro‘yxat boshiga mahkamlash'));
  } else meta.push(F('menu', 'bi', 'Menyudagi nomi'), F('in_menu', 'bool', 'Menyuda ko‘rsatish'));
  return [...base, ...meta];
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const scalar = (v) => (['string', 'number', 'boolean'].includes(typeof v) ? String(v) : '');
/** Kelgan ma'lumotdan faqat tavsifdagi maydonlarni, tekshirilgan holda oladi. */
export function cleanBySchema(schema, input) {
  const src = isObject(input) ? input : {};
  const out = {};
  for (const f of schema) {
    const v = Object.hasOwn(src, f.k) ? src[f.k] : undefined;
    const s = scalar(v);
    const bi = (fn) => { const a = isObject(v) ? v : {}; return { uz: fn(scalar(a.uz)), en: fn(scalar(a.en)) }; };
    switch (f.t) {
      case 'bi': out[f.k] = bi((x) => cleanText(x, 600)); break;
      case 'biarea': out[f.k] = bi((x) => cleanText(x, 8000, true)); break;
      case 'bihtml': out[f.k] = bi(sanitizeHtml); break;
      case 'text': out[f.k] = cleanText(s, 300); break;
      case 'code': out[f.k] = cut(cleanText(s, 20000, true).replaceAll('<', ''), 20000); break;
      case 'url': out[f.k] = safeUrl(s); break;
      case 'image': out[f.k] = /\.(jpe?g|png|webp|gif)$/.test(s) ? safePath(s) : ''; break;
      case 'video': out[f.k] = /\.(mp4|webm)$/.test(s) ? safePath(s) : ''; break;
      case 'file': out[f.k] = safePath(s); break;
      case 'bool': out[f.k] = v === true || v === 1 || v === '1'; break;
      case 'color': out[f.k] = /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : '#000000'; break;
      case 'select': out[f.k] = Object.hasOwn(f.options, s) ? s : Object.keys(f.options)[0]; break;
      case 'datetime': out[f.k] = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? s : ''; break;
      case 'list': out[f.k] = (Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []).filter(isObject).slice(0, f.max ?? 50).map((row) => cleanBySchema(f.fields, row)); break;
    }
  }
  return out;
}

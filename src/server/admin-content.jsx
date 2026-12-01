/* Bosh panel, materiallar, media va sayt matnlarini tahrirlash. */
import { all, get, run, val, content, contentRev, saveContent, transaction } from './db.js';
import { POST_TYPES, entrySchema, siteSchema, heroSchema, factsSchema, designSchema, sectionSchema, sectionMetaSchema, cleanBySchema } from './schema.js';
import { slugify, cleanText, htmlToText, safePath } from './sanitize.js';
import { redirectTo, json, html, Halt } from './http.js';
import { log } from './auth.js';
import { handleChunk, mediaUsage, deleteFile } from './media.js';
import { liveWhere, entryView, renderPage } from './public.js';
import { adminPage, aurl, flash, Form, Hidden, Action, Pager, Badge } from './ui.jsx';
import { securityChecklist } from './admin-system.jsx';
import { now, when, cut, inputTime, parseLocal, escapeLike, pageNumber } from './util.js';

const go = (p) => redirectTo(aurl(p));
const parse = (s) => JSON.parse(s);

function StatusBadge({ r }) {
  if (r.deleted) return <Badge color="red">Chiqindi qutisida</Badge>;
  if (r.status !== 'published') return <Badge>Qoralama</Badge>;
  return r.published_at > now() ? <Badge color="blue">Rejalashtirilgan</Badge> : <Badge color="green">E’lon qilingan</Badge>;
}
export function dashboard(ctx, u) {
  const n = (w) => val(`SELECT COUNT(*) FROM entries WHERE ${w}`);
  const stats = [['E’lon qilingan', n(liveWhere())], ['Rejalashtirilgan', n(`deleted IS NULL AND status='published' AND published_at>${now()}`)], ['Qoralamalar', n("deleted IS NULL AND status='draft'")], ['Media fayllar', val('SELECT COUNT(*) FROM media')]];
  const rows = all('SELECT * FROM entries WHERE deleted IS NULL ORDER BY updated DESC LIMIT 6');
  adminPage(ctx, 'Bosh panel', <>
    <div className="stats">{stats.map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}</div>
    <div className="quick"><a className="b" href={aurl('posts/edit')}>Yangi yangilik yoki post</a><a className="b ghost" href={aurl('pages/edit')}>Yangi sahifa</a><a className="b ghost" href={aurl('media')}>Fayl yuklash</a>{u.role === 'admin' && <a className="b ghost" href={aurl('site')}>Sayt matnlarini tahrirlash</a>}</div>
    <section className="panel"><h2>So‘nggi o‘zgartirilganlar</h2>
      {rows.length === 0 ? <p>Hozircha material yo‘q. Birinchi yangilikni qo‘shing.</p> : <ul className="plain">{rows.map((r) => (
        <li key={r.id}><a href={`${aurl(`${r.kind === 'post' ? 'posts' : 'pages'}/edit`)}?id=${r.id}`}>{parse(r.data).title.uz}</a> <StatusBadge r={r} /> <small>{when(r.updated)}</small></li>
      ))}</ul>}
    </section>
    {u.role === 'admin' && securityChecklist(ctx)}
  </>, u, '');
}

function uniqueSlug(kind, slug, id) {
  let s = slug;
  for (let i = 2; get('SELECT 1 x FROM entries WHERE kind=? AND slug=? AND id<>?', kind, s, id); i++) s = `${slug}-${i}`;
  return s;
}
function columns(kind, d) {
  const at = (d.published_at && parseLocal(d.published_at)) || now();
  const text = ['uz', 'en'].map((l) => `${d.title[l]} ${d.excerpt[l]} ${htmlToText(d.body[l])}`).join(' ');
  return [kind === 'post' ? d.type : 'page', d.status, at, d.pinned ? 1 : 0, JSON.stringify(d), text.toLowerCase()];
}
export function insertEntry(kind, d, slug) {
  const data = { ...d, slug };
  const r = run('INSERT INTO entries(kind,slug,type,status,published_at,pinned,data,search,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)', kind, slug, ...columns(kind, data), now(), now());
  return Number(r.lastInsertRowid);
}
const ACTIONS = { publish: 'E’lon qildi', draft: 'Qoralamaga o‘tkazdi', trash: 'Chiqindi qutisiga tashladi', restore: 'Tikladi', destroy: 'Butunlay o‘chirdi', duplicate: 'Nusxa oldi' };
function setStatus(r, status, extra = {}) {
  const d = { ...parse(r.data), status, ...extra };
  run('UPDATE entries SET status=?, data=?, published_at=?, updated=?, rev=rev+1 WHERE id=?', status, JSON.stringify(d), extra.published_at ? parseLocal(extra.published_at) : r.published_at, now(), r.id);
}

export function entries(ctx, u, kind) {
  const base = kind === 'post' ? 'posts' : 'pages';
  const heading = kind === 'post' ? 'Yangiliklar va postlar' : 'Sahifalar';
  if (ctx.post) {
    const picked = ctx.fields('ids[]');
    const ids = (picked.length ? picked : [ctx.field('id')]).map((x) => parseInt(x, 10)).filter((x) => x > 0).slice(0, 200);
    const act = ctx.field('act'); let done = 0;
    for (const id of ids) {
      const r = get('SELECT * FROM entries WHERE id=? AND kind=?', id, kind);
      if (!r || !Object.hasOwn(ACTIONS, act)) continue;
      const title = parse(r.data).title.uz;
      // Rejalashtirilgan material "E'lon qilish" bilan shu zahoti chiqadi.
      if (act === 'publish' && !r.deleted) setStatus(r, 'published', r.published_at > now() ? { published_at: inputTime() } : {});
      else if (act === 'draft' && !r.deleted) setStatus(r, 'draft');
      else if (act === 'trash') run('UPDATE entries SET deleted=?, rev=rev+1 WHERE id=?', now(), id);
      else if (act === 'restore') { setStatus(r, 'draft'); run('UPDATE entries SET deleted=NULL WHERE id=?', id); }
      else if (act === 'destroy' && r.deleted) run('DELETE FROM entries WHERE id=?', id);
      else if (act === 'duplicate') {
        const d = parse(r.data);
        d.title.uz = cut(`${d.title.uz} (nusxa)`, 600); d.status = 'draft';
        insertEntry(kind, d, uniqueSlug(kind, `${r.slug}-nusxa`, 0));
      } else continue;
      log(ctx, `${ACTIONS[act]}: ${title}`); done++;
    }
    flash(ctx, done ? `Bajarildi: ${done} ta material.` : 'Hech narsa o‘zgarmadi. Avval materiallarni tanlang.', done ? 'ok' : 'warn');
    go(base + (ctx.field('back') === 'trash' ? '?view=trash' : ''));
  }
  const view = ['trash', 'draft', 'published'].includes(ctx.arg('view')) ? ctx.arg('view') : '';
  const search = cleanText(ctx.arg('q'), 100);
  const type = Object.hasOwn(POST_TYPES, ctx.arg('type')) ? ctx.arg('type') : '';
  const page = pageNumber(ctx.arg('page'));
  let where = `kind=?${view === 'trash' ? ' AND deleted IS NOT NULL' : ' AND deleted IS NULL'}`; const p = [kind];
  if (view === 'draft' || view === 'published') { where += ' AND status=?'; p.push(view); }
  if (type) { where += ' AND type=?'; p.push(type); }
  if (search) { where += " AND search LIKE ? ESCAPE '\\'"; p.push(`%${escapeLike(search.toLowerCase())}%`); }
  const total = val(`SELECT COUNT(*) FROM entries WHERE ${where}`, ...p);
  const rows = all(`SELECT * FROM entries WHERE ${where} ORDER BY pinned DESC, published_at DESC, id DESC LIMIT 20 OFFSET ${(page - 1) * 20}`, ...p);
  const bulk = view === 'trash' ? [['restore', 'Tiklash'], ['destroy', 'Butunlay o‘chirish']] : [['publish', 'E’lon qilish'], ['draft', 'Qoralamaga o‘tkazish'], ['trash', 'Chiqindi qutisiga tashlash']];
  adminPage(ctx, heading, <>
    <div className="toolbar"><a className="b" href={aurl(`${base}/edit`)}>{kind === 'post' ? 'Yangi qo‘shish' : 'Yangi sahifa'}</a>
      <div className="tabs">{[['', 'Hammasi'], ['published', 'E’lon qilingan'], ['draft', 'Qoralama'], ['trash', 'Chiqindi qutisi']].map(([k, v]) => <a key={k} href={aurl(base) + (k ? `?view=${k}` : '')} className={view === k ? 'on' : undefined}>{v}</a>)}</div>
      <form method="get" className="search">{view && <input type="hidden" name="view" value={view} />}
        {kind === 'post' && <select name="type" aria-label="Turi" defaultValue={type}><option value="">Barcha turlar</option>{Object.entries(POST_TYPES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>}
        <input type="search" name="q" defaultValue={search} placeholder="Qidirish" aria-label="Qidirish" /><button className="b ghost">Izlash</button></form></div>
    {rows.length === 0 ? <p className="panel">Bu ro‘yxatda material yo‘q.</p> : <>
      <Form ctx={ctx} to={base} confirm="Tanlangan materiallarga amal qo‘llansinmi?">
        {view === 'trash' && <input type="hidden" name="back" value="trash" />}
        <div className="bulk"><select name="act" aria-label="Amal">{bulk.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="b small ghost">Tanlanganlarga qo‘llash</button></div>
        <div className="tablewrap"><table><thead><tr><th><input type="checkbox" data-check-all="" aria-label="Hammasini tanlash" /></th><th>Sarlavha</th>{kind === 'post' && <th>Turi</th>}<th>Holati</th><th>Sana</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td><input type="checkbox" name="ids[]" value={r.id} aria-label="Tanlash" /></td>
              <td><a href={`${aurl(`${base}/edit`)}?id=${r.id}`}><b>{parse(r.data).title.uz}</b></a>{r.pinned ? <> <Badge color="blue">Mahkamlangan</Badge></> : null}</td>
              {kind === 'post' && <td>{POST_TYPES[r.type]?.[0] ?? ''}</td>}<td><StatusBadge r={r} /></td><td>{when(r.published_at)}</td>
              <td className="actions"><a className="b small ghost" href={`${aurl('preview')}?id=${r.id}`} target="_blank">Ko‘rish</a></td></tr>
          ))}</tbody></table></div>
      </Form>
      <Pager total={total} per={20} page={page} base={aurl(base)} params={{ view, q: search, type }} />
    </>}
  </>, u, base);
}

/** Tavsif asosida chiziladigan shakl. Maydonlarni brauzerdagi React komponenti chizadi. */
function SchemaForm({ ctx, to, groups, value, hidden, buttons, draftKey }) {
  const data = JSON.stringify({ groups, value }).replaceAll('<', '\\u003c').replaceAll('&', '\\u0026');
  return <>
    <Form ctx={ctx} to={to} id="schema-form" data-draft={draftKey}><Hidden values={hidden} /><input type="hidden" name="json" />
      <div id="form-root"><p>Shakl yuklanmoqda…</p></div><div className="savebar">{buttons}<span id="dirty" aria-live="polite" /></div></Form>
    <script type="application/json" id="form-data" dangerouslySetInnerHTML={{ __html: data }} />
  </>;
}
function ClearDraft({ ctx }) {
  const key = ctx.session.clear_draft;
  delete ctx.session.clear_draft;
  return key ? <span hidden data-clear-draft={key} /> : null;
}
function formJson(ctx) { try { return JSON.parse(ctx.field('json')); } catch { return {}; } }

export function entryEdit(ctx, u, kind) {
  const base = kind === 'post' ? 'posts' : 'pages';
  let id = parseInt(ctx.post ? ctx.field('id') : ctx.arg('id'), 10) || 0;
  const row = id ? get('SELECT * FROM entries WHERE id=? AND kind=? AND deleted IS NULL', id, kind) : null;
  if (id && !row) { flash(ctx, 'Material topilmadi (balki chiqindi qutisidadir).', 'warn'); go(base); }
  const schema = entrySchema(kind);
  let value = row ? parse(row.data) : cleanBySchema(schema, { published_at: inputTime(), in_menu: false });
  const rev = row ? row.rev : 0;
  const draftKey = `${kind}:${id}:${rev}`;
  if (ctx.post) {
    // Tekshirish ham, yozish ham await'siz: ikki so'rov bir-birining ustiga yozib yubormaydi.
    value = cleanBySchema(schema, formJson(ctx));
    const button = ctx.field('go');
    if (button === 'publish') value.status = 'published';
    if (button === 'draft') value.status = 'draft';
    if (value.title.uz === '') flash(ctx, 'O‘zbekcha sarlavhani yozing.', 'err');
    else if (row && parseInt(ctx.field('rev'), 10) !== rev) flash(ctx, 'Diqqat: bu materialni boshqa oynada yoki boshqa foydalanuvchi o‘zgartirgan. Matningiz quyida turibdi. Qayta saqlasangiz, o‘sha o‘zgarishlar ustidan yoziladi.', 'err');
    else {
      if (!value.published_at || !parseLocal(value.published_at)) value.published_at = inputTime();
      transaction(() => {
        const slug = uniqueSlug(kind, slugify(value.slug || value.title.uz), id);
        value.slug = slug;
        if (row) run('UPDATE entries SET slug=?,type=?,status=?,published_at=?,pinned=?,data=?,search=?,updated=?,rev=rev+1 WHERE id=?', slug, ...columns(kind, value), now(), id);
        else id = insertEntry(kind, value, slug);
      });
      log(ctx, `${row ? 'Tahrirladi: ' : 'Yaratdi: '}${value.title.uz}`);
      flash(ctx, value.status !== 'published' ? 'Qoralama saqlandi. U saytda ko‘rinmaydi.' : parseLocal(value.published_at) > now() ? 'Saqlandi. Belgilangan vaqtda saytga chiqadi.' : 'Saqlandi va saytda e’lon qilindi.');
      ctx.session.clear_draft = draftKey;
      go(`${base}/edit?id=${id}`);
    }
  }
  const buttons = <>
    <button className="b" name="go" value="publish">E’lon qilish</button><button className="b ghost" name="go" value="draft">Qoralama sifatida saqlash</button><button className="b ghost" name="go" value="keep">Saqlash</button>
    {row && <a className="b ghost" href={`${aurl('preview')}?id=${id}`} target="_blank">Oldindan ko‘rish</a>}
  </>;
  const groups = [{ title: 'Mazmuni', fields: schema.slice(0, 7) }, { title: 'E’lon qilish sozlamalari', fields: schema.slice(7) }];
  adminPage(ctx, row ? 'Tahrirlash' : kind === 'post' ? 'Yangi material' : 'Yangi sahifa', <>
    <ClearDraft ctx={ctx} />
    <SchemaForm ctx={ctx} to={`${base}/edit`} groups={groups} value={value} hidden={{ id, rev }} buttons={buttons} draftKey={draftKey} />
    {row && <div className="below"><Action ctx={ctx} to={base} fields={{ id, act: 'duplicate' }} label="Nusxa olish" /><Action ctx={ctx} to={base} fields={{ id, act: 'trash' }} label="Chiqindi qutisiga tashlash" className="b small danger" confirm="Material chiqindi qutisiga tashlansinmi?" /></div>}
  </>, u, base);
}
export function preview(ctx) {
  const r = get('SELECT * FROM entries WHERE id=?', parseInt(ctx.arg('id'), 10) || 0);
  if (!r) throw new Halt(404, 'Topilmadi', { 'Content-Type': 'text/plain; charset=utf-8' });
  const e = { ...r, data: parse(r.data) };
  renderPage(ctx, content(), { view: 'entry', entry: entryView(e), back: false, preview: true }, { title: `Oldindan ko‘rish: ${e.data.title.uz}`, noindex: true });
}

/* Media kutubxona */
function mediaQuery(ctx) {
  const kind = ['image', 'video', 'file'].includes(ctx.arg('kind')) ? ctx.arg('kind') : '';
  const search = cleanText(ctx.arg('q'), 100);
  const page = pageNumber(ctx.arg('page'));
  let where = '1=1'; const p = [];
  if (kind) { where += ' AND kind=?'; p.push(kind); }
  if (search) { where += " AND name LIKE ? ESCAPE '\\'"; p.push(`%${escapeLike(search)}%`); }
  const total = val(`SELECT COUNT(*) FROM media WHERE ${where}`, ...p);
  const rows = all(`SELECT * FROM media WHERE ${where} ORDER BY id DESC LIMIT 30 OFFSET ${(page - 1) * 30}`, ...p);
  return { rows, total, page, kind, search };
}
export function mediaList(ctx) { const q = mediaQuery(ctx); json({ items: q.rows, pages: Math.ceil(q.total / 30), page: q.page }); }
export async function mediaChunk(ctx, u) { if (!ctx.post) json({ error: 'Noto‘g‘ri so‘rov.' }, 405); await handleChunk(ctx, u); }
export function media(ctx, u) {
  const { rows, total, page, kind, search } = mediaQuery(ctx);
  const thumb = (r) => r.kind === 'image' ? <img src={`/${r.path}`} alt="" loading="lazy" /> : r.kind === 'video' ? <video src={`/${r.path}`} preload="metadata" controls /> : <div className="ext">{r.path.split('.').pop().toUpperCase()}</div>;
  adminPage(ctx, 'Media kutubxona', <>
    <div id="upload-root" />
    <div className="toolbar"><div className="tabs">{[['', 'Hammasi'], ['image', 'Rasmlar'], ['video', 'Videolar'], ['file', 'Hujjatlar']].map(([k, v]) => <a key={k} href={aurl('media') + (k ? `?kind=${k}` : '')} className={kind === k ? 'on' : undefined}>{v}</a>)}</div>
      <form method="get" className="search">{kind && <input type="hidden" name="kind" value={kind} />}<input type="search" name="q" defaultValue={search} placeholder="Fayl nomi" aria-label="Fayl nomi" /><button className="b ghost">Izlash</button></form></div>
    <div className="mgrid">{rows.map((r) => (
      <figure key={r.id}>{thumb(r)}<figcaption>
        <Form ctx={ctx} to="media/action" className="rename"><Hidden values={{ id: r.id, act: 'rename' }} /><input name="name" defaultValue={r.name} aria-label="Fayl nomi" /><button className="b small ghost">Nomini saqlash</button></Form>
        <small>{(r.size / 1048576).toFixed(1)} MB · {when(r.created)}</small>
        <div><button type="button" className="b small ghost" data-copy={`/${r.path}`}>Havolani nusxalash</button><Action ctx={ctx} to="media/action" fields={{ id: r.id, act: 'delete' }} label="O‘chirish" className="b small danger" confirm="Fayl butunlay o‘chirilsinmi? Uni qaytarib bo‘lmaydi." /></div>
      </figcaption></figure>
    ))}</div>
    {rows.length === 0 && <p className="panel">Fayl topilmadi.</p>}
    <Pager total={total} per={30} page={page} base={aurl('media')} params={{ kind, q: search }} />
  </>, u, 'media');
}
export function mediaAction(ctx) {
  if (!ctx.post) go('media');
  const r = get('SELECT * FROM media WHERE id=?', parseInt(ctx.field('id'), 10) || 0);
  if (!r) { flash(ctx, 'Fayl topilmadi.', 'err'); go('media'); }
  if (ctx.field('act') === 'rename') {
    const name = cleanText(ctx.field('name'), 180);
    if (name) { run('UPDATE media SET name=? WHERE id=?', name, r.id); flash(ctx, 'Nomi saqlandi.'); }
  } else if (ctx.field('act') === 'delete') {
    const use = mediaUsage(r.path);
    if (use.length) flash(ctx, `Fayl o‘chirilmadi, chunki u ishlatilmoqda: ${use.slice(0, 5).join(', ')}. Avval o‘sha joydan olib tashlang.`, 'err');
    else if (safePath(r.path)) {
      deleteFile(r.path);
      run('DELETE FROM media WHERE id=?', r.id);
      log(ctx, `Faylni o‘chirdi: ${r.name}`);
      flash(ctx, 'Fayl o‘chirildi.');
    }
  }
  go('media');
}

/* Saytni tahrirlash */
const FIXED_PARTS = { site: 'Umumiy sozlamalar (nom, logotip, pastki yozuv)', hero: 'Bosh ekran (katta sarlavha, tugmalar, tasma)', facts: 'Qisqa ma’lumot kataklari', design: 'Ranglar va dizayn' };
const FIXED_SCHEMAS = { site: siteSchema, hero: heroSchema, facts: factsSchema, design: designSchema };
export const RESERVED_IDS = ['admin', 'news', 'page', 'media', 'uploads', 'assets', 'latest', 'lg', 'root', 'page-data', 'robots', 'sitemap', 'index'];
const META_KEYS = ['menu', 'visible', 'in_menu', 'bg'];

export function site(ctx, u) {
  const c = content();
  if (ctx.post) {
    const act = ctx.field('act');
    const i = c.sections.findIndex((s) => s.id === ctx.field('sid'));
    const rev = parseInt(ctx.field('rev'), 10) || 0;
    let note = '';
    if (act === 'add') {
      const title = cleanText(ctx.field('title'), 120);
      if (!title) { flash(ctx, 'Yangi bo‘lim nomini yozing.', 'err'); go('site'); }
      const base = slugify(title); let id = base;
      for (let n = 2; c.sections.some((s) => s.id === id) || RESERVED_IDS.includes(id); n++) id = `${base}-${n}`;
      const data = cleanBySchema(sectionSchema('custom'), { title: { uz: title } });
      c.sections.push({ id, type: 'custom', menu: { uz: title, en: '' }, bg: false, visible: false, in_menu: true, data });
      if (saveContent(c, rev, `Bo‘lim qo‘shdi: ${title}`, u.username)) { log(ctx, `Bo‘lim qo‘shdi: ${title}`); flash(ctx, 'Bo‘lim yaratildi. Hozircha u yashirin: ma’lumot kiritib, “Bo‘limni saytda ko‘rsatish” belgisini qo‘ying.'); go(`site/edit?part=section&id=${id}`); }
    } else if (i >= 0) {
      const label = c.sections[i].menu.uz;
      if ((act === 'up' && i > 0) || (act === 'down' && i < c.sections.length - 1)) {
        const j = act === 'up' ? i - 1 : i + 1;
        [c.sections[i], c.sections[j]] = [c.sections[j], c.sections[i]];
        note = `Tartibni o‘zgartirdi: ${label}`;
      } else if (act === 'toggle') { c.sections[i].visible = !c.sections[i].visible; note = `Ko‘rinishini o‘zgartirdi: ${label}`; }
      else if (act === 'delete') { c.sections.splice(i, 1); note = `Bo‘limni o‘chirdi: ${label}`; }
      if (note && saveContent(c, rev, note, u.username)) { log(ctx, note); flash(ctx, 'Saqlandi.'); go('site'); }
    }
    flash(ctx, 'Saqlanmadi. Sahifani yangilab, qayta urinib ko‘ring.', 'err'); go('site');
  }
  const rev = contentRev();
  adminPage(ctx, 'Saytni tahrirlash', <>
    <section className="panel"><h2>Asosiy qismlar</h2><ul className="rows">{Object.entries(FIXED_PARTS).map(([k, v]) => <li key={k}><span>{v}</span><a className="b small" href={`${aurl('site/edit')}?part=${k}`}>Tahrirlash</a></li>)}</ul></section>
    <section className="panel"><h2>Bo‘limlar</h2><p>Tartib bosh sahifada va menyuda bir xil. Har bir bo‘lim alohida sahifada ham ochiladi.</p>
      <ul className="rows">{c.sections.map((s, i) => {
        const f = (act) => ({ act, sid: s.id, rev });
        return <li key={s.id}><span><b>{s.menu.uz}</b> {s.visible ? <Badge color="green">Ko‘rinadi</Badge> : <Badge>Yashirin</Badge>}</span><span className="actions">
          {i > 0 && <Action ctx={ctx} to="site" fields={f('up')} label="Yuqoriga" />}{i < c.sections.length - 1 && <Action ctx={ctx} to="site" fields={f('down')} label="Pastga" />}
          <Action ctx={ctx} to="site" fields={f('toggle')} label={s.visible ? 'Yashirish' : 'Ko‘rsatish'} />
          <a className="b small" href={`${aurl('site/edit')}?part=section&id=${s.id}`}>Tahrirlash</a>
          <Action ctx={ctx} to="site" fields={f('delete')} label="O‘chirish" className="b small danger" confirm={`“${s.menu.uz}” bo‘limi o‘chirilsinmi? Uni “O‘zgarishlar tarixi”dan qaytarish mumkin.`} /></span></li>;
      })}</ul>
      <Form ctx={ctx} to="site" className="addrow"><Hidden values={{ act: 'add', rev }} /><label>Yangi bo‘lim nomi <input name="title" maxLength="120" required /></label><button className="b">Bo‘lim qo‘shish</button></Form>
    </section>
    <p><a className="b ghost" href={aurl('site/history')}>O‘zgarishlar tarixi</a></p>
  </>, u, 'site');
}
export function siteEdit(ctx, u) {
  const c = content();
  const part = ctx.post ? ctx.field('part') : ctx.arg('part');
  const sid = ctx.post ? ctx.field('sid') : ctx.arg('id');
  let i = -1, groups, value, title;
  if (part === 'section') {
    i = c.sections.findIndex((s) => s.id === sid);
    if (i < 0) { flash(ctx, 'Bo‘lim topilmadi.', 'err'); go('site'); }
    const s = c.sections[i];
    groups = [{ title: 'Bo‘lim sozlamalari', fields: sectionMetaSchema() }, { title: 'Mazmuni', fields: sectionSchema(s.type) }];
    value = { menu: s.menu, visible: s.visible, in_menu: s.in_menu, bg: s.bg, ...s.data };
    title = `Bo‘lim: ${s.menu.uz}`;
  } else if (Object.hasOwn(FIXED_PARTS, part)) {
    groups = [{ title: FIXED_PARTS[part], fields: FIXED_SCHEMAS[part]() }];
    value = part === 'facts' ? { facts: c.facts } : c[part];
    title = FIXED_PARTS[part];
  } else go('site');
  if (ctx.post) {
    value = cleanBySchema(groups.flatMap((g) => g.fields), formJson(ctx));
    if (part === 'section') {
      for (const k of META_KEYS) c.sections[i][k] = value[k];
      c.sections[i].data = Object.fromEntries(Object.entries(value).filter(([k]) => !META_KEYS.includes(k)));
    } else if (part === 'facts') c.facts = value.facts;
    else c[part] = value;
    const old = parseInt(ctx.field('rev'), 10) || 0;
    if (saveContent(c, old, `Tahrirladi: ${title}`, u.username)) {
      log(ctx, `Tahrirladi: ${title}`); flash(ctx, 'Saqlandi. O‘zgarishlar saytda ko‘rinadi.');
      ctx.session.clear_draft = `site:${part}:${sid}:${old}`;
      go(`site/edit?part=${part}${sid ? `&id=${encodeURIComponent(sid)}` : ''}`);
    }
    flash(ctx, 'Diqqat: sayt matnlari boshqa oynada o‘zgartirilgan. Kiritganlaringiz quyida turibdi. Qayta saqlasangiz, shu qismdagi o‘zgarishlar ustidan yoziladi.', 'err');
  }
  const rev = contentRev();
  const buttons = <><button className="b">Saqlash</button><a className="b ghost" href={part === 'section' ? `/${c.sections[i].id}` : '/'} target="_blank">Saytda ko‘rish</a><a className="b ghost" href={aurl('site')}>Orqaga</a></>;
  adminPage(ctx, title, <><ClearDraft ctx={ctx} /><SchemaForm ctx={ctx} to="site/edit" groups={groups} value={value} hidden={{ part, sid, rev }} buttons={buttons} draftKey={`site:${part}:${sid}:${rev}`} /></>, u, 'site');
}
export function history(ctx, u) {
  if (ctx.post) {
    const r = get('SELECT v FROM revisions WHERE id=?', parseInt(ctx.field('id'), 10) || 0);
    if (r && saveContent(parse(r.v), parseInt(ctx.field('rev'), 10) || 0, 'Eski holatni tikladi', u.username)) { log(ctx, 'Saytning eski holatini tikladi'); flash(ctx, 'Tanlangan holat tiklandi.'); }
    else flash(ctx, 'Tiklab bo‘lmadi. Qayta urinib ko‘ring.', 'err');
    go('site/history');
  }
  const rows = all('SELECT id,note,user,created FROM revisions ORDER BY id DESC');
  const rev = contentRev();
  adminPage(ctx, 'O‘zgarishlar tarixi', <>
    <p>Har bir o‘zgarishdan oldingi holat saqlanadi (oxirgi 100 tasi). “Shu o‘zgarishdan oldingi holatga qaytarish” tugmasi sayt matnlarini o‘sha paytga qaytaradi.</p>
    <ul className="rows panel">{rows.map((r) => <li key={r.id}><span><b>{r.note}</b><br /><small>{when(r.created)} · {r.user}</small></span><Action ctx={ctx} to="site/history" fields={{ id: r.id, rev }} label="Shu o‘zgarishdan oldingi holatga qaytarish" confirm="Sayt matnlari eski holatga qaytarilsinmi?" /></li>)}{rows.length === 0 && <li>Hozircha o‘zgarish yo‘q.</li>}</ul>
  </>, u, 'site');
}

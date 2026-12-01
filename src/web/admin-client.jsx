/* Admin panelning brauzerdagi React komponentlari: shakllar, matn muharriri, media tanlash va yuklash. */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const CSRF = () => document.body.dataset.csrf ?? '';
const extOf = (p) => p.split('.').pop().toUpperCase();
const Btn = ({ className, children, ...rest }) => <button type="button" className={className} {...rest}>{children}</button>;

/* ---------- Bo'laklab yuklash ---------- */
async function uploadFile(file, progress) {
  const CHUNK = 1048576, total = Math.max(1, Math.ceil(file.size / CHUNK));
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  for (let i = 0; ; i++) {
    const f = new FormData();
    for (const [k, v] of Object.entries({ _csrf: CSRF(), upload_id: id, index: i, total, size: file.size, name: file.name })) f.append(k, v);
    f.append('chunk', file.slice(i * CHUNK, (i + 1) * CHUNK), 'chunk');
    const r = await fetch('/admin/media/chunk', { method: 'POST', body: f, credentials: 'same-origin' });
    const d = await r.json().catch(() => ({ error: `Server javob bermadi (${r.status}).` }));
    if (!r.ok || d.error) throw new Error(d.error || 'Yuklashda xatolik.');
    progress(Math.round(((i + 1) / total) * 100));
    if (i + 1 >= total) return d.item;
  }
}
function useUploads() {
  const [lines, setLines] = useState([]);
  async function upload(fileList) {
    const files = Array.from(fileList), base = Date.now();
    setLines((l) => [...l, ...files.map((f, i) => ({ id: `${base}-${i}`, text: `${f.name}: navbatda`, cls: '' }))]);
    const set = (i, text, cls = '') => setLines((l) => l.map((x) => (x.id === `${base}-${i}` ? { ...x, text, cls } : x)));
    const items = []; let failed = 0;
    for (const [i, file] of files.entries()) {
      try { items.push(await uploadFile(file, (p) => set(i, `${file.name}: ${p}%`))); set(i, `${file.name}: yuklandi`, 'ok'); }
      catch (e) { failed++; set(i, `${file.name}: ${e.message}`, 'err'); }
    }
    return { items, failed };
  }
  return [lines.map((x) => <p key={x.id} className={`upline ${x.cls}`}>{x.text}</p>), upload];
}
function Dropzone() {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [partial, setPartial] = useState(false);
  const [lines, upload] = useUploads();
  async function go(files) {
    const { items, failed } = await upload(files);
    if (!failed && items.length) location.reload(); else if (items.length) setPartial(true);
  }
  const hover = (e) => { e.preventDefault(); setOver(true); };
  return <>
    <div className={over ? 'drop over' : 'drop'} id="dropzone" tabIndex={0} role="button"
      onClick={(e) => { if (e.target !== input.current) input.current.click(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current.click(); } }}
      onDragOver={hover} onDragEnter={hover} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); go(e.dataTransfer.files); }}>
      <b>Fayllarni shu yerga sudrab tashlang yoki bosib tanlang</b>
      <span>Rasm: JPG, PNG, WEBP, GIF (20 MB gacha). Video: MP4, WEBM (500 MB gacha). Hujjat: PDF, Word, Excel, PowerPoint, ZIP, TXT, CSV, MP3 (50 MB gacha).</span>
      <input type="file" id="drop-input" multiple hidden ref={input} onChange={(e) => go(e.target.files)} />
    </div>
    <div id="upload-log" aria-live="polite">{lines}{partial && <p>Yuklangan fayllarni ko‘rish uchun sahifani yangilang.</p>}</div>
  </>;
}

/* ---------- Media tanlash oynasi ---------- */
function Picker({ kind, multi, onDone }) {
  const dialog = useRef(null), file = useRef(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ loading: true, items: [], pages: 0 });
  const [chosen, setChosen] = useState([]);
  const [version, setVersion] = useState(0);
  const [lines, upload] = useUploads();
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      fetch(`/admin/media/list?kind=${kind === 'file' ? '' : kind}&q=${encodeURIComponent(query)}&page=${page}`, { credentials: 'same-origin' })
        .then((r) => r.json()).then((d) => { if (alive) setResult(d.error ? { items: [], error: d.error } : d); })
        .catch(() => { if (alive) setResult({ items: [], error: 'Ro‘yxatni yuklab bo‘lmadi. Internetni tekshiring.' }); });
    }, query ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [kind, query, page, version]);
  const toggle = (m) => {
    if (!multi) return onDone([m]);
    setChosen((c) => (c.some((x) => x.path === m.path) ? c.filter((x) => x.path !== m.path) : [...c, m]));
  };
  async function add(files) {
    const { items } = await upload(files);
    const fit = items.filter((m) => kind === 'file' || m.kind === kind);
    if (!multi && fit.length) return onDone([fit[0]]);
    setChosen((c) => [...c, ...fit]); setQuery(''); setPage(1); setVersion((v) => v + 1);
  }
  return <dialog className="picker" ref={dialog} onCancel={(e) => { e.preventDefault(); onDone([]); }}>
    <div className="phead"><Btn className="b" onClick={() => file.current.click()}>Yangi fayl yuklash</Btn>
      <input type="search" placeholder="Fayl nomi" aria-label="Fayl nomi" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      <Btn className="b ghost" onClick={() => onDone([])}>Yopish</Btn></div>
    <input type="file" hidden ref={file} multiple={multi} accept={kind === 'image' ? '.jpg,.jpeg,.png,.webp,.gif' : kind === 'video' ? '.mp4,.webm' : undefined} onChange={(e) => add(e.target.files)} />
    <div>{lines}</div>
    <div className="pgrid">
      {result.loading ? 'Yuklanmoqda…' : result.error ? result.error : !result.items.length ? 'Fayl topilmadi. “Yangi fayl yuklash” tugmasini bosing.' : result.items.map((m) => (
        <Btn key={m.path} className={chosen.some((x) => x.path === m.path) ? 'pitem on' : 'pitem'} onClick={() => toggle(m)}>
          {m.kind === 'image' ? <img src={`/${m.path}`} alt="" loading="lazy" /> : <span className="ext">{extOf(m.path)}</span>}<small>{m.name}</small>
        </Btn>))}
    </div>
    <div className="pager">{result.pages > 1 && Array.from({ length: result.pages }, (_, i) => <Btn key={i} className={i + 1 === result.page ? 'on' : ''} onClick={() => setPage(i + 1)}>{i + 1}</Btn>)}</div>
    {multi && <Btn className="b" onClick={() => onDone(chosen)}>Tanlanganlarni qo‘shish</Btn>}
  </dialog>;
}
function pickMedia(kind, multi) {
  return new Promise((resolve) => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    root.render(<Picker kind={kind} multi={multi} onDone={(list) => { root.unmount(); host.remove(); resolve(list); }} />);
  });
}

/* ---------- Matn muharriri ---------- */
function RichEditor({ initial, onChange }) {
  const area = useRef(null);
  useEffect(() => {
    // Server matnni saqlashda va chiqarishda qayta tozalaydi; bu yerda ham xavfli qismlar olib tashlanadi.
    const doc = new DOMParser().parseFromString(initial || '', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((n) => Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name); }));
    doc.querySelectorAll('img').forEach((i) => { const s = i.getAttribute('src') || ''; if (/^(media|uploads)\//.test(s)) i.setAttribute('src', `/${s}`); });
    area.current.replaceChildren(...Array.from(doc.body.childNodes, (n) => document.importNode(n, true)));
  }, []);
  const sync = () => onChange(area.current.innerHTML);
  const cmd = (c, v) => { area.current.focus(); document.execCommand(c, false, v ?? null); sync(); };
  const saveRange = () => { const s = window.getSelection(); return s.rangeCount && area.current.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; };
  const restore = (range) => { area.current.focus(); if (range) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(range); } };
  const link = () => {
    const range = saveRange();
    const u = window.prompt('Havola manzili (https://…)', 'https://');
    if (!u || u === 'https://') return;
    restore(range);
    if (window.getSelection().isCollapsed) { const a = document.createElement('a'); a.href = u; a.textContent = u; cmd('insertHTML', a.outerHTML); } else cmd('createLink', u);
  };
  const image = async () => {
    const range = saveRange();
    const [m] = await pickMedia('image', false);
    if (!m) return;
    restore(range);
    const img = document.createElement('img'); img.setAttribute('src', `/${m.path}`); img.alt = '';
    cmd('insertHTML', img.outerHTML);
  };
  const tools = [
    ['Qalin', () => cmd('bold')], ['Qiya', () => cmd('italic')], ['Tagiga chizilgan', () => cmd('underline')],
    ['Sarlavha', () => cmd('formatBlock', 'h2')], ['Kichik sarlavha', () => cmd('formatBlock', 'h3')], ['Oddiy matn', () => cmd('formatBlock', 'p')],
    ['• Ro‘yxat', () => cmd('insertUnorderedList')], ['1. Ro‘yxat', () => cmd('insertOrderedList')], ['Iqtibos', () => cmd('formatBlock', 'blockquote')],
    ['Havola', link], ['Havolani olib tashlash', () => cmd('unlink')], ['Rasm', image],
    ['Chiziq', () => cmd('insertHorizontalRule')], ['Formatni tozalash', () => cmd('removeFormat')], ['Bekor qilish', () => cmd('undo')], ['Qaytarish', () => cmd('redo')],
  ];
  return <div className="rte">
    <div className="tbar">{tools.map(([label, fn]) => <Btn key={label} className="tool" onMouseDown={(e) => e.preventDefault()} onClick={fn}>{label}</Btn>)}</div>
    {/* Boshqa joydan ko'chirilgan matn oddiy matn sifatida qo'yiladi */}
    <div className="editor rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" ref={area} onInput={sync}
      onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} />
  </div>;
}

/* ---------- Tavsif asosidagi shakl ---------- */
const isBi = (t) => t === 'bi' || t === 'biarea' || t === 'bihtml';
function blank(f) {
  if (f.t === 'list') return [];
  if (f.t === 'bool') return false;
  if (isBi(f.t)) return { uz: '', en: '' };
  if (f.t === 'select') return Object.keys(f.options)[0];
  return '';
}
const newRow = (fields) => Object.fromEntries(fields.map((f) => [f.k, blank(f)]));
let counter = 0;
const nextKey = () => ++counter;

/* update(fn) har doim eng so'nggi qiymatdan yangisini yasaydi, shuning uchun kech kelgan javob ham hech narsani o'chirib yubormaydi. */
function SchemaField({ f, value, update }) {
  const set = (v) => update(() => v);
  if (f.t === 'bool') return <div className="field bool"><label className="check"><input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} /> {f.l}</label></div>;
  let control;
  if (isBi(f.t)) {
    const v = value && typeof value === 'object' && !Array.isArray(value) ? value : { uz: '', en: '' };
    control = <div className={f.t === 'bihtml' ? 'pair stack' : 'pair'}>{[['uz', 'O‘zbekcha'], ['en', 'Inglizcha']].map(([l, name]) => {
      const props = { lang: l, spellCheck: true, 'aria-label': `${f.l} (${name})`, value: v[l] ?? '', onChange: (e) => { const x = e.target.value; update((o) => ({ ...o, [l]: x })); } };
      return <div key={l}><span className="lang">{name}</span>
        {f.t === 'bihtml' ? <RichEditor initial={v[l]} onChange={(x) => update((o) => ({ ...o, [l]: x }))} /> : f.t === 'bi' ? <input {...props} /> : <textarea rows={3} {...props} />}</div>;
    })}</div>;
  } else if (f.t === 'select') control = <select aria-label={f.l} value={value} onChange={(e) => set(e.target.value)}>{Object.entries(f.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>;
  else if (f.t === 'image' || f.t === 'video' || f.t === 'file') control = <>
    <div className="preview">{!value ? <em>Tanlanmagan</em> : f.t === 'image' ? <img src={`/${value}`} alt="" /> : f.t === 'video' ? <video src={`/${value}`} controls preload="metadata" /> : <a href={`/${value}`} target="_blank" rel="noopener">{`${extOf(value)} faylini ochish`}</a>}</div>
    <Btn className="b small" onClick={async () => { const [m] = await pickMedia(f.t, false); if (m) set(m.path); }}>Tanlash yoki yuklash</Btn>
    <Btn className="b small ghost" onClick={() => set('')}>Olib tashlash</Btn></>;
  else if (f.t === 'color') control = <input type="color" aria-label={f.l} value={value} onChange={(e) => set(e.target.value)} />;
  else if (f.t === 'code') control = <textarea rows={12} className="code" spellCheck={false} aria-label={f.l} value={value} onChange={(e) => set(e.target.value)} />;
  else if (f.t === 'list') control = <ListField f={f} list={Array.isArray(value) ? value : []} update={update} />;
  else control = <input type={f.t === 'datetime' ? 'datetime-local' : 'text'} aria-label={f.l} placeholder={f.t === 'url' ? 'https://… yoki #bo‘lim' : undefined} value={value ?? ''} onChange={(e) => set(e.target.value)} />;
  return <div className={`field ${f.t}`}><div className="flabel">{f.l + (f.required ? ' *' : '')}</div>{control}</div>;
}
function Fields({ fields, value, update }) {
  return fields.map((f) => <SchemaField key={f.k} f={f} value={value[f.k] ?? blank(f)}
    update={(fn) => update((o) => ({ ...o, [f.k]: fn(o[f.k] ?? blank(f)) }))} />);
}
function titleOf(f, row, i) {
  for (const x of f.fields) { const v = row[x.k]; if (v && typeof v === 'object' && v.uz) return v.uz.slice(0, 70); }
  return `${i + 1}-element`;
}
function ListField({ f, list, update }) {
  // Har bir qatorga o'zgarmas kalit beriladi: joyi almashganda ochiq holati va muharriri adashmaydi.
  const [keys, setKeys] = useState(() => list.map(nextKey));
  const [open, setOpen] = useState(() => new Set());
  if (keys.length !== list.length) setKeys(list.map((_, i) => keys[i] ?? nextKey()));
  const full = !!f.max && list.length >= f.max;
  const toggle = (k, on) => setOpen((s) => { if (s.has(k) === on) return s; const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; });
  const change = (edit) => { const k = [...keys], l = [...list]; edit(k, l); setKeys(k); update(() => l); };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= list.length) return; change((k, l) => { [k[i], k[j]] = [k[j], k[i]]; [l[i], l[j]] = [l[j], l[i]]; }); };
  const append = (rows, openThem) => {
    const added = rows.map(nextKey);
    setKeys((k) => [...k, ...added].slice(0, f.max || 10000));
    if (openThem) setOpen((s) => new Set([...s, ...added]));
    update((l) => [...l, ...rows].slice(0, f.max || 10000));
  };
  const hasImage = f.fields.some((x) => x.k === 'image');
  return <div className="list">
    {list.map((row, i) => {
      const k = keys[i] ?? `x${i}`, isOpen = open.has(k);
      return <details className="item" key={k} open={isOpen} onToggle={(e) => { if (e.target === e.currentTarget) toggle(k, e.currentTarget.open); }}>
        <summary>{hasImage && row.image ? <img src={`/${row.image}`} alt="" /> : null}<span>{titleOf(f, row, i)}</span></summary>
        {isOpen && <div className="ibody">
          <Fields fields={f.fields} value={row} update={(fn) => update((l) => l.map((x, n) => (n === i ? fn(x) : x)))} />
          <div className="itools">
            <Btn className="b small ghost" onClick={() => move(i, -1)}>Yuqoriga</Btn><Btn className="b small ghost" onClick={() => move(i, 1)}>Pastga</Btn>
            <Btn className="b small ghost" onClick={() => { if (full) return; const nk = nextKey(); change((kk, l) => { kk.splice(i + 1, 0, nk); l.splice(i + 1, 0, structuredClone(row)); }); toggle(nk, true); }}>Nusxalash</Btn>
            <Btn className="b small danger" onClick={() => { if (window.confirm('Shu element o‘chirilsinmi?')) change((kk, l) => { kk.splice(i, 1); l.splice(i, 1); }); }}>O‘chirish</Btn>
          </div></div>}
      </details>;
    })}
    <div className="itools">{!full && <>
      <Btn className="b small" onClick={() => append([newRow(f.fields)], true)}>Yangi element qo‘shish</Btn>
      {f.multi && <Btn className="b small ghost" onClick={async () => {
        const items = await pickMedia(f.multi, true);
        if (items.length) append(items.map((m) => ({ ...newRow(f.fields), [f.multi === 'image' ? 'image' : 'file']: m.path })), false);
      }}>Bir nechta faylni birdan qo‘shish</Btn>}
    </>}</div>
  </div>;
}

function readDraft(key) { try { return localStorage.getItem(key); } catch { return null; } }
function SchemaForm({ form, groups, initial }) {
  const key = `draft:${form.dataset.draft}`;
  const [value, setValue] = useState(initial);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(() => { const s = readDraft(key); return s && s !== JSON.stringify(initial) ? s : null; });
  const latest = useRef(value), isDirty = useRef(false);
  latest.current = value; isDirty.current = dirty;
  const update = (fn) => { setValue((v) => { const n = fn(v); latest.current = n; return n; }); setDirty(true); isDirty.current = true; };
  useEffect(() => { document.getElementById('dirty').textContent = dirty ? 'Saqlanmagan o‘zgarishlar bor' : ''; }, [dirty]);
  useEffect(() => {
    if (!dirty) return undefined;
    const t = setTimeout(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* */ } }, 800);
    return () => clearTimeout(t);
  }, [value, dirty]);
  useEffect(() => {
    const submit = () => { form.elements.json.value = JSON.stringify(latest.current); isDirty.current = false; };
    const shortcut = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); form.requestSubmit(form.querySelector('.savebar button[value="keep"]') ?? form.querySelector('.savebar button')); } };
    // Bitta qatorli maydonda Enter bosilganda shakl tasodifan yuborilmasin
    const enter = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); };
    const leave = (e) => { if (isDirty.current) { e.preventDefault(); e.returnValue = ''; } };
    form.addEventListener('submit', submit); form.addEventListener('keydown', enter);
    document.addEventListener('keydown', shortcut); window.addEventListener('beforeunload', leave);
    return () => { form.removeEventListener('submit', submit); form.removeEventListener('keydown', enter); document.removeEventListener('keydown', shortcut); window.removeEventListener('beforeunload', leave); };
  }, []);
  const forget = () => { try { localStorage.removeItem(key); } catch { /* */ } setDraft(null); };
  return <>
    {draft && <div className="msg warn"><span>Bu qurilmada saqlanmay qolgan qoralama bor. </span>
      <Btn className="b small" onClick={() => { try { const d = JSON.parse(draft); update(() => d); setVersion((v) => v + 1); } catch { /* */ } setDraft(null); }}>Qoralamani tiklash</Btn>
      <Btn className="b small ghost" onClick={forget}>O‘chirib tashlash</Btn></div>}
    <div key={version}>{groups.map((g) => <section className="panel" key={g.title}><h2>{g.title}</h2><Fields fields={g.fields} value={value} update={update} /></section>)}</div>
  </>;
}

/* ---------- Sahifaga ulash ---------- */
document.addEventListener('submit', (e) => { const m = e.target.dataset?.confirm; if (m && !window.confirm(m)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-copy]');
  if (!b) return;
  const full = location.origin + b.dataset.copy;
  if (navigator.clipboard) navigator.clipboard.writeText(full).then(() => { b.textContent = 'Nusxalandi'; });
  else window.prompt('Havolani nusxalang:', full);
});
const all = document.querySelector('[data-check-all]');
all?.addEventListener('change', () => document.querySelectorAll('input[name="ids[]"]').forEach((c) => { c.checked = all.checked; }));
const menu = document.getElementById('menu-btn');
menu?.addEventListener('click', () => menu.setAttribute('aria-expanded', document.body.classList.toggle('menu-open')));
const clear = document.querySelector('[data-clear-draft]');
if (clear) { try { localStorage.removeItem(`draft:${clear.dataset.clearDraft}`); } catch { /* */ } }
const upload = document.getElementById('upload-root');
if (upload) createRoot(upload).render(<Dropzone />);
const form = document.getElementById('schema-form');
if (form) {
  const { groups, value } = JSON.parse(document.getElementById('form-data').textContent);
  createRoot(document.getElementById('form-root')).render(<SchemaForm form={form} groups={groups} initial={value} />);
}

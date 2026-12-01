/* Ochiq sayt: serverda ham, brauzerda ham shu React komponentlari ishlaydi. */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import art from '../../seed/art.json';
import { safeUrl, safePath, youtubeId } from '../server/sanitize.js';

const Page = createContext({ en: false, home: false, zoom: () => {} });
const has = (v) => `${v?.uz ?? ''}${v?.en ?? ''}`.trim() !== '';
const src = (p) => (safePath(p) ? `/${p}` : undefined);
const lines = (s) => s.split('\n').flatMap((x, i) => (i ? [<br key={`b${i}`} />, `\n${x}`] : [x]));

/* Ikki tilli matn: ikkalasi ham chiqadi, ko'rinishini CSS boshqaradi. */
export function T({ v, br }) {
  const uz = v?.uz ?? '', en = v?.en || uz;
  return <><span className="u">{br ? lines(uz) : uz}</span><span className="e">{br ? lines(en) : en}</span></>;
}
function Rich({ v }) {
  return <><div className="u rich" dangerouslySetInnerHTML={{ __html: v.uz }} /><div className="e rich" dangerouslySetInnerHTML={{ __html: v.en }} /></>;
}
/* Ichki va tashqi havolalar. "#bo'lim" boshqa sahifada turganda o'sha bo'lim sahifasiga olib boradi. */
function useLink() {
  const { home } = useContext(Page);
  return (value) => {
    const u = safeUrl(value);
    if (u === '') return { href: '/' };
    if (u.startsWith('#')) return { href: home ? u : `/${u.slice(1)}` };
    if (u.startsWith('/')) return { href: u };
    if (safePath(u)) return { href: `/${u}` };
    if (/^http/i.test(u)) return { href: u, target: '_blank', rel: 'noopener noreferrer' };
    return { href: u };
  };
}
function Button({ label, url, className = 'btn' }) {
  const link = useLink();
  return has(label) && url ? <a className={className} {...link(url)}><T v={label} /></a> : null;
}
const Icon = ({ name }) => <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art.icons[name] ?? art.icons.star }} />;
const Scene = ({ name }) => (art.scenes[name] ? <div className="scene"><svg viewBox="0 0 240 130" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art.scenes[name] }} /></div> : null);

function Rows({ rows }) {
  const link = useLink();
  return <dl>{rows.map((r, i) => {
    const value = <T v={r.value ?? r.text} br />;
    return <div key={i}><dt><T v={r.label ?? r.period} /></dt><dd>{r.url ? <a {...link(r.url)}>{value}</a> : value}</dd></div>;
  })}</dl>;
}
function Video({ v, poster }) {
  const yt = youtubeId(v.youtube);
  let media = null;
  if (v.video) media = <video controls playsInline preload={poster ? 'none' : 'metadata'} poster={poster ? src(poster) : undefined} src={src(v.video)} />;
  else if (yt) media = <iframe className="yt" src={`https://www.youtube-nocookie.com/embed/${yt}`} title="YouTube video" allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />;
  return media && <figure>{media}{has(v.caption) && <figcaption><T v={v.caption} /></figcaption>}</figure>;
}
function Gallery({ photos }) {
  const { home, zoom } = useContext(Page);
  const list = photos.filter((p) => p.image);
  if (!list.length) return null;
  return <div className="gal">{list.map((p, i) => (
    <img key={i} src={src(p.image)} alt={p.alt?.uz ?? ''} loading="lazy" data-zoom="" tabIndex={home ? undefined : 0}
      onClick={home ? undefined : (e) => zoom(e.currentTarget)} onKeyDown={home ? undefined : (e) => { if (e.key === 'Enter') zoom(e.currentTarget); }} />
  ))}</div>;
}
function Files({ files }) {
  const list = files.filter((f) => f.file);
  if (!list.length) return null;
  return <ul className="files">{list.map((f, i) => (
    <li key={i}><a href={src(f.file)} download><b>{f.file.split('.').pop().toUpperCase()}</b> <T v={has(f.label) ? f.label : { uz: 'Faylni yuklab olish', en: 'Download file' }} /></a></li>
  ))}</ul>;
}

/* Yo'nalishlar: har bir kartaning vazifalari alohida oynada ochiladi. */
function Areas({ id, d }) {
  const dialogs = useRef([]);
  return <>
    <p className="intro"><T v={d.intro} br /></p>
    <ul className="eq">{d.items.map((x, i) => (
      <li className="card" key={i}><h3><T v={x.title} /></h3><p><T v={x.text} br /></p><Scene name={x.scene} />
        <button type="button" className="more" data-d={`dlg-${id}-${i}`} onClick={() => dialogs.current[i].showModal()}><T v={d.view_button} /></button></li>
    ))}</ul>
    {d.items.map((x, i) => (
      <dialog id={`dlg-${id}-${i}`} key={i} ref={(el) => { dialogs.current[i] = el; }}>
        <h3><T v={x.title} /></h3><h4><T v={d.tasks_title} /></h4><ul>{x.tasks.map((t, k) => <li key={k}><T v={t.text} /></li>)}</ul>
        {has(x.target) && <p><b><T v={d.target_label} /></b> <T v={x.target} /></p>}
        <form method="dialog"><button className="more"><T v={d.close_button} /></button></form>
      </dialog>
    ))}
  </>;
}
const paragraphs = (list) => list.map((x, i) => <p key={i}><T v={x.text} br /></p>);
const BODIES = {
  about: ({ d }) => <div className="split"><p className="mission"><T v={d.mission} br /></p><div>{paragraphs(d.paragraphs)}</div></div>,
  goals: ({ d }) => <>
    <p className="intro"><T v={d.intro} br /></p>
    <ul className="eq">
      {d.items.map((x, i) => <li className="card" key={i}><h3><T v={x.title} /></h3><p><T v={x.text} br /></p><Scene name={x.scene} /></li>)}
      {has(d.join_title) && <li className="card"><h3><T v={d.join_title} /></h3><p><T v={d.join_text} /></p><Button label={d.join_button} url={d.join_url} /><Scene name={d.join_scene} /></li>}
    </ul>
  </>,
  areas: Areas,
  projects: ({ d }) => d.items.map((x, i) => <article key={i}><p className="role"><T v={x.date_label} /></p><h3><T v={x.title} /></h3>{paragraphs(x.paragraphs)}<Gallery photos={x.photos} /></article>),
  course: ({ d }) => <>
    <p className="lead"><T v={d.lead} br /></p><p><T v={d.text} br /></p><h3><T v={d.list_title} /></h3>
    <ul className="learn">{d.items.map((x, i) => <li key={i}><T v={x.text} /></li>)}</ul><p><b><T v={d.strong} /></b></p><Button label={d.button} url={d.url} />
  </>,
  videos: ({ d }) => <><p><T v={d.intro} br /></p><div className="g">{d.items.map((x, i) => <Video key={i} v={x} poster={x.poster || null} />)}</div><Button label={d.button} url={d.url} className="btn o" /></>,
  leader: ({ d }) => <div className="ld">
    {d.photo ? <img src={src(d.photo)} alt={d.name.uz} /> : <div />}
    <div><h3><T v={d.name} /></h3><p className="role"><T v={d.role} /></p><p><T v={d.bio} br /></p><h4><T v={d.edu_title} /></h4><Rows rows={d.education} /><h4><T v={d.job_title} /></h4><Rows rows={d.jobs} /></div>
  </div>,
  gov: ({ d }) => <div className="g">{d.items.map((x, i) => <article className="c" key={i}><h3><T v={x.title} /></h3><p><T v={x.text} br /></p></article>)}</div>,
  table: ({ d }) => <Rows rows={d.rows} />,
  custom: ({ d }) => <>
    {has(d.intro) && <p className="intro"><T v={d.intro} br /></p>}
    {d.image && <img className="wide" src={src(d.image)} alt="" />}
    <Rich v={d.body} />
    {d.cards.length > 0 && <ul className="eq">{d.cards.map((x, i) => <li className={x.scene === '' ? 'card flat' : 'card'} key={i}><h3><T v={x.title} /></h3><p><T v={x.text} br /></p><Scene name={x.scene} /></li>)}</ul>}
    <Files files={d.files} /><Button label={d.button} url={d.url} />
  </>,
};
function Section({ s, children }) {
  const Body = BODIES[s.type] ?? BODIES.custom;
  return <section id={s.id} className={s.bg ? 'alt' : ''}><div className="w"><h2><T v={s.data.title} /></h2><Body id={s.id} d={s.data} />{children}</div></section>;
}

function PostCards({ cards }) {
  return <ul className="posts">{cards.map((c) => (
    <li className="post" key={c.href}><a href={c.href}>
      {c.image ? <img src={src(c.image)} alt="" loading="lazy" /> : <div className="noimg"><Icon name="star" /></div>}
      <div><p className="role"><T v={c.type} /> <time>{c.date}</time></p><h3><T v={c.title} /></h3><p><T v={c.excerpt} /></p></div>
    </a></li>
  ))}</ul>;
}
function Entry({ e }) {
  const videos = e.videos.filter((x) => x.video || youtubeId(x.youtube));
  return <article className="entry">
    {e.type && <p className="role"><T v={e.type} /> <time>{e.date}</time></p>}
    <h2><T v={e.title} /></h2>
    {has(e.excerpt) && <p className="lead"><T v={e.excerpt} br /></p>}
    {e.cover && <img className="wide" src={src(e.cover)} alt={e.title.uz} />}
    <Rich v={e.body} /><Gallery photos={e.gallery} />
    {videos.length > 0 && <div className="g vids">{videos.map((x, i) => <Video key={i} v={x} />)}</div>}
    <Files files={e.files} />
  </article>;
}

function Home({ p }) {
  const h = p.hero;
  const tick = (k) => h.ticker.map((x, i) => <span key={`${k}${i}`}><Icon name={x.icon} /><T v={x.text} /></span>);
  return <>
    <div className="hero"><div className="w hg">
      <div><h1><T v={h.line1} /><br /><T v={h.line2} /><br /><em><T v={h.accent} /></em></h1><p><T v={h.text} br /></p><Button label={h.button1} url={h.url1} /><Button label={h.button2} url={h.url2} className="btn ghost" /></div>
      <div className="orb"><div className="disc"><img src={src(p.logo)} alt="" /></div>{h.chips.slice(0, 4).map((x, i) => <span className={`chip c${i + 1}`} key={i}><Icon name={x.icon} /><T v={x.text} /></span>)}</div>
    </div></div>
    {h.ticker.length > 0 && <div className="tick" aria-hidden="true"><div>{tick('a')}{tick('b')}</div></div>}
    {p.facts.length > 0 && <div className="w"><dl className="facts">{p.facts.map((x, i) => <div key={i}><dt><T v={x.label} /></dt><dd><T v={x.value} /></dd></div>)}</dl></div>}
    {p.sections.map((s) => <Section key={s.id} s={s} />)}
    {p.latest.length > 0 && <section id="latest"><div className="w"><h2><T v={p.newsLabel} /></h2><PostCards cards={p.latest} /><a className="btn o" href="/news"><T v={{ uz: 'Barcha yangiliklar', en: 'All news' }} /></a></div></section>}
  </>;
}
function News({ p }) {
  const { en } = useContext(Page);
  const none = p.search || p.type ? { uz: 'So‘rovingizga mos material topilmadi.', en: 'No matching items found.' } : { uz: 'Tez orada bu yerda yangiliklar paydo bo‘ladi.', en: 'News will appear here soon.' };
  return <section id="news"><div className="w"><h2><T v={p.label} /></h2>
    <div className="filters">
      <div className="tabs-f">{p.tabs.map((t) => <a key={t.href} href={t.href} className={t.on ? 'on' : undefined}><T v={t.label} /></a>)}</div>
      <form method="get" action="/news" role="search">
        {p.type && <input type="hidden" name="type" value={p.type} />}
        <input type="search" name="q" defaultValue={p.search} aria-label="Qidirish" placeholder={en ? 'Search' : 'Qidirish'} />
        <button className="more"><T v={{ uz: 'Izlash', en: 'Search' }} /></button>
      </form>
    </div>
    {p.cards.length ? <PostCards cards={p.cards} /> : <p className="todo"><T v={none} /></p>}
    {p.pages.length > 0 && <div className="pager">{p.pages.map((x) => <a key={x.n} href={x.href} className={x.on ? 'on' : undefined}>{x.n}</a>)}</div>}
    <p><a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p>
  </div></section>;
}
function FlashList({ msgs }) {
  if (!msgs?.length) return null;
  return <div className="flash-list">{msgs.map(([t, m], i) => <div key={i} className={`flash ${t}`} role="status">{m}</div>)}</div>;
}
function PasswordField({ label, name, autoComplete }) {
  const [show, setShow] = useState(false);
  return <label><T v={label} />
    <div className="pw-wrap">
      <input type={show ? 'text' : 'password'} name={name} required autoComplete={autoComplete} />
      <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {show
            ? <><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C5 20 1 12 1 12a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></>
            : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>}
        </svg>
      </button>
    </div>
  </label>;
}
function LoginView({ p }) {
  return <section><div className="w auth-wrap"><div className="auth-card">
    <h2><T v={{ uz: 'Tizimga kirish', en: 'Sign in' }} /></h2>
    <FlashList msgs={p.msgs} />
    <form method="post" action="/login" className="pub-form">
      <input type="hidden" name="_csrf" value={p.csrf} />
      <label><T v={{ uz: 'Login', en: 'Username' }} /><input type="text" name="username" required autoComplete="username" defaultValue={p.username} /></label>
      <PasswordField label={{ uz: 'Parol', en: 'Password' }} name="password" autoComplete="current-password" />
      <button className="btn"><T v={{ uz: 'Kirish', en: 'Sign in' }} /></button>
    </form>
    <p className="auth-alt"><T v={{ uz: 'Hisobingiz yo‘qmi?', en: 'No account yet?' }} /> <a href="/register"><T v={{ uz: 'Ro‘yxatdan o‘tish', en: 'Register' }} /></a></p>
    <p><a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p>
  </div></div></section>;
}
function RegisterView({ p }) {
  return <section><div className="w auth-wrap"><div className="auth-card">
    <h2><T v={{ uz: 'Ro‘yxatdan o‘tish', en: 'Register' }} /></h2>
    <p className="intro"><T v={{ uz: 'Ariza qoldirish uchun shaxsiy profil yarating.', en: 'Create a personal profile to submit applications.' }} /></p>
    <FlashList msgs={p.msgs} />
    <form method="post" action="/register" className="pub-form">
      <input type="hidden" name="_csrf" value={p.csrf} />
      <label><T v={{ uz: 'Login (4–40 ta lotin harfi yoki raqam)', en: 'Username' }} /><input type="text" name="username" required autoComplete="username" defaultValue={p.username} /></label>
      <PasswordField label={{ uz: 'Parol (kamida 8 ta belgi)', en: 'Password (min 8 chars)' }} name="password" autoComplete="new-password" />
      <PasswordField label={{ uz: 'Parolni takrorlang', en: 'Confirm password' }} name="password2" autoComplete="new-password" />
      <button className="btn"><T v={{ uz: 'Ro‘yxatdan o‘tish', en: 'Create account' }} /></button>
    </form>
    <p className="auth-alt"><T v={{ uz: 'Allaqachon hisobingiz bormi?', en: 'Already have an account?' }} /> <a href="/login"><T v={{ uz: 'Kirish', en: 'Sign in' }} /></a></p>
    <p><a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p>
  </div></div></section>;
}
function ProfileView({ p }) {
  return <section><div className="w">
    <div className="prof-head">
      <div><h2><T v={{ uz: `Shaxsiy profil: ${p.user.username}`, en: `Profile: ${p.user.username}` }} /></h2>
        <p><T v={{ uz: 'Bu yerdan markazga ariza yuborishingiz va javoblarini kuzatishingiz mumkin.', en: 'Submit applications and track replies here.' }} /></p></div>
      <div className="prof-actions">
        {p.user.role !== 'user' && <a className="btn o" href="/admin"><T v={{ uz: 'Admin panelga o‘tish', en: 'Go to Admin' }} /></a>}
        <form method="post" action="/logout" className="inline-form"><input type="hidden" name="_csrf" value={p.csrf} /><button className="btn ghost"><T v={{ uz: 'Chiqish', en: 'Sign out' }} /></button></form>
      </div>
    </div>
    <FlashList msgs={p.msgs} />
    <div className="prof-grid">
      <div className="auth-card">
        <h3><T v={{ uz: 'Yangi ariza qoldirish', en: 'Submit an application' }} /></h3>
        <form method="post" action="/profile" className="pub-form">
          <input type="hidden" name="_csrf" value={p.csrf} />
          <label><T v={{ uz: 'Ariza mavzusi', en: 'Subject' }} /><input type="text" name="subject" required maxLength={150} placeholder="Masalan: To‘garakka yozilish" /></label>
          <label><T v={{ uz: 'Telefon raqamingiz', en: 'Phone number' }} /><input type="tel" name="phone" maxLength={40} placeholder="+998 90 123 45 67" /></label>
          <label><T v={{ uz: 'Ariza matni', en: 'Message' }} /><textarea name="message" rows={5} required maxLength={2000} placeholder="Murojaatingizni batafsil yozing..." /></label>
          <button className="btn"><T v={{ uz: 'Ariza yuborish', en: 'Send application' }} /></button>
        </form>
      </div>
      <div>
        <h3><T v={{ uz: 'Mening arizalarim', en: 'My applications' }} /></h3>
        {p.items.length ? <ul className="app-list">{p.items.map((a) => (
          <li className="app-card" key={a.id}>
            <div className="app-top"><strong>{a.subject}</strong><span className={`st st-${a.status}`}><T v={a.statusLabel} /></span></div>
            <p className="app-meta">{a.date}{a.phone ? ` · ${a.phone}` : ''}</p>
            <p className="app-msg">{a.message}</p>
            {a.reply && <div className="app-reply"><b><T v={{ uz: 'Markaz javobi:', en: 'Reply:' }} /></b> {a.reply}</div>}
          </li>
        ))}</ul> : <p className="todo"><T v={{ uz: 'Hozircha yuborilgan arizalar yo‘q.', en: 'No applications submitted yet.' }} /></p>}
      </div>
    </div>
    <p><a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p>
  </div></section>;
}
const VIEWS = {
  home: Home,
  section: ({ p }) => <Section s={p.section}>{p.cards.length > 0 && <div className="more-posts"><PostCards cards={p.cards} /></div>}<p><a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p></Section>,
  news: News,
  entry: ({ p }) => <section><div className="w">
    {p.preview && <p className="todo">Oldindan ko‘rish rejimi. Bu sahifani faqat tizimga kirganlar ko‘radi.</p>}
    <Entry e={p.entry} />
    <p>
      {p.back && <a className="btn o" href="/news"><T v={{ uz: 'Barcha yangiliklar', en: 'All news' }} /></a>}
      <a className="btn ghost" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a>
    </p>
  </div></section>,
  login: LoginView,
  register: RegisterView,
  profile: ProfileView,
  missing: () => <section><div className="w"><h2><T v={{ uz: 'Sahifa topilmadi', en: 'Page not found' }} /></h2><p><a className="btn" href="/"><T v={{ uz: '← Bosh sahifaga qaytish', en: '← Back to home' }} /></a></p></div></section>,
};

export function SiteApp({ data }) {
  const { site, nav, page } = data;
  const home = page.view === 'home';
  const [en, setEn] = useState(false);
  const [zoomed, setZoomed] = useState(null);
  const box = useRef(null), navRef = useRef(null);
  useEffect(() => {
    try { setEn(localStorage.getItem('lang') === 'en'); } catch { /* saqlash o'chirilgan brauzer */ }
  }, []);
  useEffect(() => {
    document.body.classList.toggle('en', en);
    document.documentElement.lang = en ? 'en' : 'uz';
    // Menyu tanlangan tildagi kengliklar bo'yicha joriy bo'limga suriladi.
    const current = navRef.current?.querySelector('[aria-current]');
    if (current) navRef.current.scrollLeft = current.offsetLeft - navRef.current.offsetLeft - 40;
  }, [en]);
  useEffect(() => { if (zoomed) box.current.showModal(); }, [zoomed]);
  const toggle = () => { setEn(!en); try { localStorage.setItem('lang', en ? 'uz' : 'en'); } catch { /* */ } };
  const View = VIEWS[page.view];
  const menuNav = nav.filter((n) => !n.auth);
  const authNav = nav.filter((n) => n.auth);
  return <Page.Provider value={{ en, home, zoom: (img) => setZoomed({ src: img.src, alt: img.alt }) }}>
    <header>
      <div className="w top">
        <a className="home" href="/" aria-label="Bosh sahifa"><img src={src(site.logo)} alt="Logo" /></a>
        <div className="brand"><a href="/"><T v={site.name} /></a></div>
        <div className="top-auth">
          {authNav.map((n, i) => <a key={n.href} href={n.href} className={i === 1 ? 'auth-btn primary' : 'auth-btn'} aria-current={n.current ? 'page' : undefined}><T v={n.label} /></a>)}
        </div>
        <button id="lg" type="button" onClick={toggle}>{en ? 'UZ' : 'EN'}</button>
      </div>
      <nav className="w" ref={navRef}>
        <a href="/" aria-current={home ? 'page' : undefined}><T v={{ uz: 'Bosh sahifa', en: 'Home' }} /></a>
        {menuNav.map((n) => <a key={n.href} href={n.href} aria-current={n.current ? 'page' : undefined}><T v={n.label} /></a>)}
      </nav>
    </header>
    <main><View p={page} /></main>
    <footer><div className="w"><T v={site.footer} /></div></footer>
    {zoomed && <dialog className="zoom" ref={box} onClick={() => box.current.close()} onClose={() => setZoomed(null)}><img src={zoomed.src} alt={zoomed.alt} /></dialog>}
  </Page.Provider>;
}

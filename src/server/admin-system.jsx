/* Kirish, hisob, foydalanuvchilar, zaxira nusxa, jurnal va yordam. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, PUBLIC_DIR, ROOT, diskPath } from './config.js';
import { all, get, run, val, content, contentRev, saveContent, transaction } from './db.js';
import { siteSchema, heroSchema, factsSchema, designSchema, sectionSchema, sectionMetaSchema, entrySchema, cleanBySchema } from './schema.js';
import { slugify, cleanText, safePath } from './sanitize.js';
import { redirectTo, isHttps, Halt } from './http.js';
import * as auth from './auth.js';
import { TYPES } from './media.js';
import { prepareZip } from './zip.js';
import { insertEntry, RESERVED_IDS } from './admin-content.jsx';
import { adminPage, aurl, flash, Form, Field, Pager, Badge } from './ui.jsx';
import { now, when, inputTime, pageNumber } from './util.js';

const go = (p) => redirectTo(aurl(p));
const { log } = auth;
const validUsername = (n) => /^[A-Za-z0-9_.-]{4,40}$/.test(n);
const tooManyText = 'Urinishlar ko‘payib ketdi. 15 daqiqadan keyin qayta urinib ko‘ring.';
const limited = (ctx) => { ctx.status = 429; flash(ctx, tooManyText, 'err'); };
const ipKey = (ctx, prefix) => `${prefix}:ip:${ctx.ip}`;

function AuthForm({ ctx, to, button, children }) {
  return <Form ctx={ctx} to={to}>{children}<button className="b wide">{button}</button></Form>;
}
const authPage = (ctx, title, body) => adminPage(ctx, title, body, null, '', ctx.status ?? 200);

export async function setup(ctx) {
  if (ctx.post) {
    const name = ctx.field('username').trim(), pw = ctx.field('password'), key = ipKey(ctx, 'setup');
    let problem;
    if (auth.tooMany(key, 8)) limited(ctx);
    else if (!validUsername(name)) flash(ctx, 'Login 4–40 ta lotin harfi, raqam yoki _ . - belgilaridan iborat bo‘lsin.', 'err');
    else if ((problem = auth.passwordProblem(pw, name))) flash(ctx, problem, 'err');
    else if (pw !== ctx.field('password2')) flash(ctx, 'Parollar mos kelmadi.', 'err');
    else {
      const hash = await auth.hashPassword(pw);
      const created = transaction(() => {
        if (get('SELECT 1 x FROM users LIMIT 1')) return false;
        run("INSERT INTO users(username,password,role,created) VALUES(?,?,'admin',?)", name, hash, now());
        return true;
      });
      if (!created) go('login');
      log(ctx, 'Birinchi administrator yaratildi', name);
      flash(ctx, 'Administrator yaratildi. Endi tizimga kiring va “Mening hisobim” bo‘limida ikki bosqichli himoyani yoqing.');
      go('login');
    }
  }
  authPage(ctx, 'Birinchi sozlash', <>
    <p>Saytning birinchi administrator hisobini yarating. Sayt ishga tushishi bilan bu sahifani darhol to‘ldiring.</p>
    <AuthForm ctx={ctx} to="setup" button="Administrator yaratish">
      <Field label="Login" name="username" required autoComplete="username" defaultValue={ctx.field('username')} />
      <Field label="Parol (kamida 12 ta belgi)" name="password" type="password" required autoComplete="new-password" />
      <Field label="Parolni takrorlang" name="password2" type="password" required autoComplete="new-password" />
    </AuthForm></>);
}
export async function login(ctx) {
  if (auth.currentUser(ctx)) go('');
  if (ctx.post) {
    const name = ctx.field('username').trim(), pw = ctx.field('password');
    const ik = ipKey(ctx, 'login'), uk = `login:u:${name.slice(0, 40).toLowerCase()}`;
    const a = auth.overLimit(ik, 8), b = auth.overLimit(uk, 30);
    if (a || b) limited(ctx);
    else {
      const found = get('SELECT * FROM users WHERE username=?', name);
      const correct = await auth.verifyPassword(pw.slice(0, 200), found ? found.password : await auth.dummyHash());
      // Xesh hisoblanayotganda hisob bloklangan yoki o'zgargan bo'lishi mumkin: qayta o'qiladi.
      const u = found && get('SELECT * FROM users WHERE id=? AND password=? AND active=1', found.id, found.password);
      if (!correct || !u) {
        log(ctx, `Muvaffaqiyatsiz kirish urinishi: ${name.slice(0, 40)}`, '-');
        await new Promise((r) => setTimeout(r, crypto.randomInt(200, 500)));
        flash(ctx, 'Login yoki parol noto‘g‘ri.', 'err');
      } else {
        auth.clearAttempts(ik); auth.clearAttempts(uk);
        if (u.totp) { auth.newSession(ctx, { pre: u.id, pre_t: now(), pre_v: u.sess }); go('2fa'); }
        auth.loginUser(ctx, u); go('');
      }
    }
  }
  authPage(ctx, 'Tizimga kirish', <>
    <AuthForm ctx={ctx} to="login" button="Kirish">
      <Field label="Login" name="username" required autoComplete="username" autoFocus />
      <Field label="Parol" name="password" type="password" required autoComplete="current-password" />
    </AuthForm><p><a href={aurl('reset')}>Parolni unutdingizmi?</a></p></>);
}
export function twoFactor(ctx) {
  const id = ctx.session.pre ?? 0;
  if (!id || now() - (ctx.session.pre_t ?? 0) > 300) { delete ctx.session.pre; go('login'); }
  if (ctx.post) {
    const key = `2fa:${id}`;
    const u = get('SELECT * FROM users WHERE id=? AND active=1 AND sess=?', id, ctx.session.pre_v);
    if (auth.overLimit(key, 6)) limited(ctx);
    else if (u && u.totp && auth.checkSecondFactor(ctx, u, ctx.field('code'))) { auth.clearAttempts(key); auth.loginUser(ctx, u); go(''); }
    else flash(ctx, 'Kod noto‘g‘ri yoki eskirgan.', 'err');
  }
  authPage(ctx, 'Tasdiqlash kodi', <><p>Telefoningizdagi autentifikator ilovasida ko‘rsatilgan 6 xonali kodni yoki zaxira kodni kiriting.</p>
    <AuthForm ctx={ctx} to="2fa" button="Tasdiqlash"><Field label="Kod" name="code" required autoComplete="one-time-code" autoFocus /></AuthForm></>);
}
export async function reset(ctx) {
  const code = auth.secretFile('reset_code.txt');
  if (ctx.post) {
    const name = ctx.field('username').trim(), pw = ctx.field('password'), key = ipKey(ctx, 'reset');
    const u = get('SELECT * FROM users WHERE username=?', name);
    let problem;
    if (auth.tooMany(key, 6)) limited(ctx);
    else if (!auth.safeEqual(code, ctx.field('code').trim()) || !u) { auth.addAttempt(key); flash(ctx, 'Tiklash kodi yoki login noto‘g‘ri.', 'err'); }
    else if ((problem = auth.passwordProblem(pw, name))) flash(ctx, problem, 'err');
    else {
      auth.removeSecret('reset_code.txt'); // kod bir marta ishlaydi
      run('UPDATE users SET password=?, totp=NULL, recovery=NULL, active=1, sess=sess+1 WHERE id=?', await auth.hashPassword(pw), u.id);
      auth.clearAttempts(`login:u:${name.toLowerCase()}`); auth.clearAttempts(ipKey(ctx, 'login'));
      log(ctx, 'Parol server fayli orqali tiklandi', name);
      flash(ctx, 'Parol yangilandi. Ikki bosqichli himoya o‘chirildi: kirgach, uni qayta yoqing.');
      go('login');
    }
  }
  authPage(ctx, 'Parolni tiklash', <><p>Tiklash kodi serverdagi <code>data/reset_code.txt</code> faylida. Bu faylni faqat hosting hisobiga kira oladigan odam ocha oladi.</p>
    <AuthForm ctx={ctx} to="reset" button="Parolni yangilash">
      <Field label="Tiklash kodi" name="code" required autoComplete="off" /><Field label="Login" name="username" required />
      <Field label="Yangi parol" name="password" type="password" required autoComplete="new-password" />
    </AuthForm><p><a href={aurl('login')}>Kirish sahifasiga qaytish</a></p></>);
}

const Current = ({ label = 'Joriy parol' }) => <Field label={label} name="current" type="password" required autoComplete="current-password" />;

export async function account(ctx, user) {
  let u = user, codes = null;
  const bump = () => { ctx.session.sver++; auth.newSession(ctx, { ...ctx.session, csrf: ctx.session.csrf, born: ctx.session.born }); };
  if (ctx.post) {
    const act = ctx.field('act');
    if (act === '2fa_confirm') {
      const secret = ctx.session.totp_new ?? '';
      const c = secret ? auth.totpMatch(secret, ctx.field('code').trim()) : 0;
      if (!c) { flash(ctx, 'Kod mos kelmadi. Telefoningizda vaqt avtomatik sozlanganini tekshiring.', 'err'); go('account'); }
      codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
      run('UPDATE users SET totp=?, totp_last=?, recovery=?, sess=sess+1 WHERE id=?', secret, c, JSON.stringify(codes.map(auth.recoveryHash)), u.id);
      delete ctx.session.totp_new; bump();
      log(ctx, 'Ikki bosqichli himoyani yoqdi');
      u = get('SELECT * FROM users WHERE id=?', u.id);
    } else {
      if (!(await auth.confirmPassword(u, ctx.field('current')))) { flash(ctx, 'Joriy parol noto‘g‘ri (yoki urinishlar soni oshib ketgan).', 'err'); go('account'); }
      if (act === 'password') {
        const pw = ctx.field('password'), problem = auth.passwordProblem(pw, u.username);
        if (problem) flash(ctx, problem, 'err');
        else if (pw !== ctx.field('password2')) flash(ctx, 'Yangi parollar mos kelmadi.', 'err');
        else { run('UPDATE users SET password=?, sess=sess+1 WHERE id=?', await auth.hashPassword(pw), u.id); bump(); log(ctx, 'Parolini o‘zgartirdi'); flash(ctx, 'Parol o‘zgartirildi. Boshqa qurilmalardagi sessiyalar yopildi.'); }
      } else if (act === '2fa_start') ctx.session.totp_new = auth.base32Secret();
      else if (act === '2fa_off') { run('UPDATE users SET totp=NULL, recovery=NULL, sess=sess+1 WHERE id=?', u.id); bump(); log(ctx, 'Ikki bosqichli himoyani o‘chirdi'); flash(ctx, 'Ikki bosqichli himoya o‘chirildi.', 'warn'); }
      go('account');
    }
  }
  const AForm = ({ act, children, button, className = 'b' }) => <Form ctx={ctx} to="account" className="narrow"><input type="hidden" name="act" value={act} />{children}<button className={className}>{button}</button></Form>;
  const secret = ctx.session.totp_new;
  adminPage(ctx, 'Mening hisobim', <>
    <section className="panel"><h2>Ikki bosqichli himoya</h2>
      {codes && <><div className="msg warn"><b>Zaxira kodlarni hozir yozib oling yoki chop eting.</b> Ular qayta ko‘rsatilmaydi. Telefoningiz yo‘qolsa, har bir koddan bir marta foydalanib kirasiz.</div><ul className="codes">{codes.map((x) => <li key={x}>{`${x.slice(0, 5)}-${x.slice(5)}`}</li>)}</ul></>}
      {u.totp ? <><p><Badge color="green">Yoqilgan</Badge> Kirishda paroldan tashqari telefoningizdagi kod ham so‘raladi.</p><AForm act="2fa_off" button="Himoyani o‘chirish" className="b danger"><Current /></AForm></>
        : secret ? <>
          <ol><li>Telefoningizga Google Authenticator yoki Microsoft Authenticator ilovasini o‘rnating.</li><li>Ilovada “Kalitni qo‘lda kiritish”ni tanlang va quyidagi kalitni yozing (turi: vaqtga asoslangan):</li></ol>
          <p className="secret">{secret.match(/.{1,4}/g).join(' ')}</p>
          <p><a href={`otpauth://totp/Boshqaruv%20paneli:${encodeURIComponent(u.username)}?secret=${secret}&issuer=Tashabbuskor%20yoshlar%20markazi`}>Telefondan ochgan bo‘lsangiz, ilovaga qo‘shish uchun shu havolani bosing</a></p>
          <AForm act="2fa_confirm" button="Tasdiqlash va yoqish"><Field label="Ilovadagi 6 xonali kod" name="code" required inputMode="numeric" autoComplete="one-time-code" /></AForm></>
          : <><p><Badge color="red">O‘chirilgan</Badge> Parolingiz o‘g‘irlansa ham hisobingizga kirib bo‘lmasligi uchun uni yoqing.</p><AForm act="2fa_start" button="Himoyani yoqish"><Current /></AForm></>}
    </section>
    <section className="panel"><h2>Parolni o‘zgartirish</h2><AForm act="password" button="Parolni o‘zgartirish"><Current /><Field label="Yangi parol (kamida 12 ta belgi)" name="password" type="password" required autoComplete="new-password" /><Field label="Yangi parolni takrorlang" name="password2" type="password" required autoComplete="new-password" /></AForm></section>
  </>, u, 'account');
}

export function users(ctx, u) {
  return usersPage(ctx, u);
}
export function applications(ctx, u) {
  const STATUS = { new: ['Yangi', 'lime'], review: ['Ko‘rib chiqilmoqda', 'blue'], done: ['Hal qilindi', 'green'] };
  if (ctx.post) {
    const id = parseInt(ctx.field('id'), 10) || 0;
    const act = ctx.field('act');
    if (act === 'delete') {
      run('DELETE FROM applications WHERE id=?', id);
      log(ctx, `Arizani o‘chirdi (#${id})`);
      flash(ctx, 'Ariza o‘chirildi.');
    } else if (act === 'save') {
      const st = Object.hasOwn(STATUS, ctx.field('status')) ? ctx.field('status') : 'new';
      const reply = cleanText(ctx.field('reply'), 2000, true);
      run('UPDATE applications SET status=?, reply=?, updated=? WHERE id=?', st, reply, now(), id);
      log(ctx, `Arizani yangiladi (#${id})`);
      flash(ctx, 'Ariza holati va javob saqlandi.');
    }
    go('applications');
  }
  const rows = all('SELECT a.*, u.username FROM applications a LEFT JOIN users u ON u.id=a.uid ORDER BY a.id DESC LIMIT 200');
  adminPage(ctx, 'Foydalanuvchi arizalari', rows.length ? rows.map((r) => {
    const [label, color] = STATUS[r.status] ?? STATUS.new;
    return <details className="panel" key={r.id} open={r.status === 'new'}>
      <summary><b>#{r.id} · {r.subject}</b> — {r.username || 'Noma’lum'} <Badge color={color}>{label}</Badge> <small>{when(r.created)}</small></summary>
      <p><b>Telefon:</b> {r.phone || '—'}</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{r.message}</p>
      <Form ctx={ctx} to="applications" className="narrow"><input type="hidden" name="id" value={r.id} />
        <label>Holati<select name="status" defaultValue={r.status}>{Object.entries(STATUS).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Javob matni<textarea name="reply" rows="3" defaultValue={r.reply} placeholder="Foydalanuvchiga javob yozing..." /></label>
        <button className="b" name="act" value="save">Saqlash</button> <button className="b danger" name="act" value="delete">O‘chirish</button>
      </Form>
    </details>;
  }) : <section className="panel"><p>Hozircha arizalar yo‘q.</p></section>, u, 'applications');
}
async function usersPage(ctx, u) {
  if (ctx.post) {
    const act = ctx.field('act');
    if (!(await auth.confirmPassword(u, ctx.field('current')))) { flash(ctx, 'O‘zingizning parolingiz noto‘g‘ri kiritildi.', 'err'); go('users'); }
    const role = ['admin', 'editor', 'user'].includes(ctx.field('role')) ? ctx.field('role') : 'editor';
    const pw = ctx.field('password');
    if (act === 'add') {
      const name = ctx.field('username').trim(); let problem;
      if (!validUsername(name)) flash(ctx, 'Login 4–40 ta lotin harfi, raqam yoki _ . - belgilaridan iborat bo‘lsin.', 'err');
      else if ((problem = auth.passwordProblem(pw, name))) flash(ctx, problem, 'err');
      else {
        const hash = await auth.hashPassword(pw);
        if (get('SELECT 1 x FROM users WHERE username=?', name)) flash(ctx, 'Bu login band.', 'err');
        else { run('INSERT INTO users(username,password,role,created) VALUES(?,?,?,?)', name, hash, role, now()); log(ctx, `Foydalanuvchi qo‘shdi: ${name} (${role})`); flash(ctx, 'Foydalanuvchi qo‘shildi.'); }
      }
    } else {
      const t = get('SELECT * FROM users WHERE id=?', parseInt(ctx.field('id'), 10) || 0);
      if (!t || t.id === u.id) flash(ctx, 'O‘z hisobingizni bu yerda o‘zgartira olmaysiz.', 'err');
      else if (act === 'delete') { run('DELETE FROM users WHERE id=?', t.id); run('DELETE FROM sessions WHERE uid=?', t.id); log(ctx, `Foydalanuvchini o‘chirdi: ${t.username}`); flash(ctx, 'Foydalanuvchi o‘chirildi.'); }
      else if (act === 'save') {
        const problem = pw && auth.passwordProblem(pw, t.username);
        if (problem) { flash(ctx, problem, 'err'); go('users'); }
        const hash = pw ? await auth.hashPassword(pw) : null;
        run('UPDATE users SET role=?, active=?, sess=sess+1 WHERE id=?', role, ctx.field('active') === '1' ? 1 : 0, t.id);
        if (hash) run('UPDATE users SET password=?, totp=NULL, recovery=NULL WHERE id=?', hash, t.id);
        log(ctx, `Foydalanuvchini o‘zgartirdi: ${t.username}`); flash(ctx, 'Saqlandi.');
      }
    }
    go('users');
  }
  const Roles = ({ selected }) => <label>Roli<select name="role" defaultValue={selected}><option value="user">Foydalanuvchi: faqat ariza qoldirish</option><option value="editor">Muharrir: yangiliklar, sahifalar, fayllar</option><option value="admin">Administrator: hamma narsa</option></select></label>;
  const Mine = () => <Current label="Sizning parolingiz (tasdiqlash uchun)" />;
  adminPage(ctx, 'Foydalanuvchilar', <>
    {all('SELECT * FROM users ORDER BY id').map((t) => (
      <details className="panel" key={t.id}><summary><b>{t.username}</b> — {t.role === 'admin' ? 'Administrator' : t.role === 'editor' ? 'Muharrir' : 'Foydalanuvchi'}{t.active ? null : <> <Badge color="red">Bloklangan</Badge></>}{t.totp ? <> <Badge color="green">2 bosqichli</Badge></> : null} <small>Oxirgi kirish: {when(t.last_login)}</small></summary>
        {t.id === u.id ? <p>Bu sizning hisobingiz. Parolni “Mening hisobim” bo‘limida o‘zgartiring.</p> : (
          <Form ctx={ctx} to="users" className="narrow"><input type="hidden" name="id" value={t.id} /><Roles selected={t.role} />
            <label>Holati<select name="active" defaultValue={t.active ? '1' : '0'}><option value="1">Faol</option><option value="0">Bloklangan</option></select></label>
            <Field label="Yangi parol (o‘zgartirmasangiz, bo‘sh qoldiring)" name="password" type="password" autoComplete="new-password" /><Mine />
            <button className="b" name="act" value="save">Saqlash</button> <button className="b danger" name="act" value="delete">Foydalanuvchini o‘chirish</button></Form>)}
      </details>))}
    <section className="panel"><h2>Yangi foydalanuvchi</h2><Form ctx={ctx} to="users" className="narrow"><input type="hidden" name="act" value="add" />
      <Field label="Login" name="username" required autoComplete="off" /><Field label="Parol (kamida 12 ta belgi)" name="password" type="password" required autoComplete="new-password" /><Roles selected="editor" /><Mine /><button className="b">Qo‘shish</button></Form></section>
  </>, u, 'users');
}

/* Zaxira nusxa */
const exportData = () => ({ format: 'tym-backup-1', date: `${inputTime()}:00+05:00`, content: content(), entries: all('SELECT kind,slug,data,deleted FROM entries ORDER BY id'), media: all('SELECT path,kind,name,size,created FROM media ORDER BY id') });
const object = (v) => (v && typeof v === 'object' ? v : {});
/** Zaxiradagi ma'lumot ishonchsiz deb qaraladi: hammasi qayta tekshiriladi. */
function cleanContent(input) {
  const i = object(input);
  const out = { site: cleanBySchema(siteSchema(), i.site), hero: cleanBySchema(heroSchema(), i.hero), facts: cleanBySchema(factsSchema(), { facts: i.facts }).facts, design: cleanBySchema(designSchema(), i.design), sections: [] };
  const types = ['about', 'goals', 'areas', 'projects', 'course', 'videos', 'leader', 'gov', 'table', 'custom'];
  const seen = new Set();
  for (const s of (Array.isArray(i.sections) ? i.sections : []).slice(0, 60).map(object)) {
    const id = String(s.id ?? '');
    if (!/^[a-z0-9-]{1,90}$/.test(id) || seen.has(id) || RESERVED_IDS.includes(id) || !types.includes(s.type)) continue;
    seen.add(id);
    out.sections.push({ id, type: s.type, ...cleanBySchema(sectionMetaSchema(), s), data: cleanBySchema(sectionSchema(s.type), s.data) });
  }
  return out;
}
class RestoreError extends Error {}
function importData(d, username) {
  if (d?.format !== 'tym-backup-1' || !Array.isArray(d.content?.sections)) throw new RestoreError('Bu fayl shu saytning zaxira nusxasi emas.');
  if (!saveContent(cleanContent(d.content), contentRev(), 'Zaxiradan tikladi', username)) throw new RestoreError('Sayt matnlarini tiklab bo‘lmadi.');
  let count = 0;
  for (const e of (Array.isArray(d.entries) ? d.entries : []).slice(0, 20000).map(object)) {
    const kind = e.kind === 'page' ? 'page' : 'post';
    let raw; try { raw = JSON.parse(String(e.data)); } catch { continue; }
    const v = cleanBySchema(entrySchema(kind), raw);
    if (!v.title.uz) continue;
    const slug = slugify(String(e.slug || v.title.uz));
    if (get('SELECT 1 x FROM entries WHERE kind=? AND slug=?', kind, slug)) continue; // mavjud material ustidan yozilmaydi
    const id = insertEntry(kind, v, slug);
    if (e.deleted) run('UPDATE entries SET deleted=? WHERE id=?', now(), id);
    count++;
  }
  for (const m of (Array.isArray(d.media) ? d.media : []).slice(0, 50000).map(object)) {
    const p = safePath(String(m.path ?? ''));
    const ext = p.split('.').pop();
    if (!p || !Object.hasOwn(TYPES, ext) || !fs.existsSync(diskPath(p))) continue;
    run('INSERT OR IGNORE INTO media(path,kind,name,size,created) VALUES(?,?,?,?,?)', p, TYPES[ext][0], cleanText(m.name, 180), fs.statSync(diskPath(p)).size, Number(m.created) | 0);
  }
  return count;
}
async function download(ctx, withFiles) {
  const list = [{ name: 'backup.json', data: Buffer.from(JSON.stringify(exportData())) }];
  if (withFiles) for (const m of all('SELECT path FROM media')) if (safePath(m.path) && fs.existsSync(diskPath(m.path))) list.push({ name: m.path, file: diskPath(m.path) });
  const zip = await prepareZip(list);
  log(ctx, 'Zaxira nusxa yuklab oldi');
  const name = `sayt-zaxira-${inputTime().replace('T', '-').replace(':', '')}.zip`;
  ctx.res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': zip.total, 'Cache-Control': 'no-store' });
  await zip.writeTo(ctx.res).catch(() => ctx.res.destroy());
}
export async function backup(ctx, u) {
  if (ctx.post) {
    if (!(await auth.confirmPassword(u, ctx.field('current')))) { flash(ctx, 'Parol noto‘g‘ri.', 'err'); go('backup'); }
    if (ctx.field('act') === 'download') { await download(ctx, ctx.field('files') === '1'); return; }
    if (ctx.field('act') === 'restore') {
      try {
        const f = ctx.form.files.get('backup');
        if (!f || !f.data.length || f.data.length > 20 * 1048576) throw new RestoreError('Faylni yuklab bo‘lmadi. backup.json faylini tanlang (20 MB dan oshmasin).');
        let d; try { d = JSON.parse(f.data.toString('utf8')); } catch { throw new RestoreError('Fayl buzilgan yoki JSON emas.'); }
        const n = importData(d, u.username);
        log(ctx, 'Zaxiradan tikladi'); flash(ctx, `Sayt matnlari tiklandi, ${n} ta yo‘q material qo‘shildi.`);
      } catch (e) { if (!(e instanceof RestoreError)) throw e; flash(ctx, e.message, 'err'); }
    }
    go('backup');
  }
  adminPage(ctx, 'Zaxira nusxa', <>
    <section className="panel"><h2>Zaxira nusxani yuklab olish</h2><p>Haftada kamida bir marta yuklab oling va kompyuteringizda saqlang. Nusxaga foydalanuvchilar va parollar kirmaydi.</p>
      <Form ctx={ctx} to="backup" className="narrow"><input type="hidden" name="act" value="download" /><label className="check"><input type="checkbox" name="files" value="1" defaultChecked /> Rasm, video va hujjatlarni ham qo‘shish</label><Current label="Parolingiz" /><button className="b">Yuklab olish</button></Form></section>
    <section className="panel"><h2>Zaxiradan tiklash</h2><p>ZIP faylni ochib, ichidagi <code>backup.json</code> faylini tanlang. Sayt matnlari zaxiradagi holatga qaytadi, saytda yo‘q materiallar qo‘shiladi, mavjudlari o‘zgarmaydi. Rasm va fayllarni kerak bo‘lsa, ZIP ichidagi <code>uploads</code> papkasidan hosting fayl menejeri orqali serverdagi <code>data/uploads</code> papkasiga ko‘chiring.</p>
      <Form ctx={ctx} to="backup" encType="multipart/form-data" className="narrow" confirm="Sayt matnlari zaxiradagi holatga qaytarilsinmi?"><input type="hidden" name="act" value="restore" /><Field label="backup.json" name="backup" type="file" required accept=".json" /><Current label="Parolingiz" /><button className="b ghost">Tiklash</button></Form></section>
  </>, u, 'backup');
}
export function auditLog(ctx, u) {
  const page = pageNumber(ctx.arg('page'));
  const total = val('SELECT COUNT(*) FROM log');
  adminPage(ctx, 'Harakatlar jurnali', <>
    <div className="tablewrap"><table><thead><tr><th>Vaqt</th><th>Foydalanuvchi</th><th>IP manzil</th><th>Harakat</th></tr></thead>
      <tbody>{all(`SELECT * FROM log ORDER BY id DESC LIMIT 50 OFFSET ${(page - 1) * 50}`).map((r) => <tr key={r.id}><td>{when(r.t)}</td><td>{r.user}</td><td>{r.ip}</td><td>{r.action}</td></tr>)}</tbody></table></div>
    <Pager total={total} per={50} page={page} base={aurl('log')} />
  </>, u, 'log');
}
export function securityChecklist(ctx) {
  const without = val("SELECT COUNT(*) FROM users WHERE role='admin' AND active=1 AND totp IS NULL");
  const real = (p) => fs.realpathSync(p) + path.sep;
  const inside = real(DATA_DIR).startsWith(real(PUBLIC_DIR));
  const [major, minor] = process.versions.node.split('.').map(Number);
  const items = [
    [isHttps(ctx.req), 'Sayt HTTPS (qulfcha) orqali ochilmoqda', 'Hostingda SSL sertifikatni yoqing. Usiz parol ochiq holda uzatiladi. Sayt proksi ortida bo‘lsa, TRUST_PROXY=1 sozlamasini ham tekshiring.'],
    [!without, 'Barcha administratorlarda ikki bosqichli himoya yoqilgan', '“Mening hisobim” bo‘limida yoqing.'],
    [!inside, 'Maxfiy ma’lumotlar papkasi saytning ochiq papkasidan tashqarida', '“data” papkasini “public” papkasidan tashqarida saqlang.'],
    [major > 22 || (major === 22 && minor >= 13), `Node.js versiyasi talabga mos (${process.versions.node})`, 'Hosting panelida Node.js 22.13 yoki undan yangisini tanlang.'],
    [process.getuid?.() !== 0, 'Sayt “root” huquqisiz ishlayapti', 'Serverda saytni alohida oddiy foydalanuvchi nomidan ishga tushiring.'],
  ];
  return <section className="panel"><h2>Xavfsizlik holati</h2><ul className="plain">{items.map(([ok, label, fix]) => <li key={label}><Badge color={ok ? 'green' : 'red'}>{ok ? 'Joyida' : 'E’tibor bering'}</Badge> {label}{!ok && <><br /><small>{fix}</small></>}</li>)}</ul></section>;
}
export function help(ctx, u) {
  const items = [
    ['Yangilik qanday qo‘shiladi?', '“Yangiliklar va postlar” → “Yangi qo‘shish”. O‘zbekcha sarlavhani yozing, matn, rasm, video va fayllarni qo‘shing, so‘ng “E’lon qilish” tugmasini bosing.'],
    ['Inglizcha matn shartmi?', 'Yo‘q. Inglizcha maydon bo‘sh qolsa, saytning inglizcha ko‘rinishida o‘zbekcha matn chiqadi.'],
    ['Loyiha va hisobotlar qayerda chiqadi?', 'Turi “Loyiha” bo‘lgan materiallar “Loyihalar” sahifasida, turi “Hisobot” bo‘lganlari “Shaffoflik” sahifasida ham ko‘rinadi. Barchasi “Yangiliklar” sahifasida turadi.'],
    ['Bosh sahifadagi matn qanday o‘zgartiriladi?', '“Saytni tahrirlash” bo‘limidan kerakli qismni tanlang. Xato qilsangiz, “O‘zgarishlar tarixi” orqali qaytaring.'],
    ['Katta video yuklasam bo‘ladimi?', 'Ha, fayl kichik bo‘laklarga bo‘lib yuklanadi (500 MB gacha). Hostingdagi bo‘sh joyni hisobga oling. Juda katta videolarni YouTube’ga joylab, havolasini qo‘yish qulayroq.'],
    ['Xavfsizlik qoidalari', 'Uzun va boshqa joyda ishlatilmagan parol tanlang, ikki bosqichli himoyani yoqing, parolni hech kimga yubormang, ishni tugatgach “Chiqish” tugmasini bosing va zaxira nusxa olib turing. Odamlarning rasmini joylashdan oldin roziligini oling; bolalar uchun ota-onasining yozma roziligi kerak.'],
  ];
  adminPage(ctx, 'Yordam', items.map(([k, v]) => <section className="panel" key={k}><h2>{k}</h2><p>{v}</p></section>), u, 'help');
}

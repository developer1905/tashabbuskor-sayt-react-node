/* Admin panelning umumiy React qismlari. */
import { Fragment } from 'react';
import { content } from './db.js';
import { safePath } from './sanitize.js';
import { html } from './http.js';
import { asset, document_, FONT } from './render.jsx';
import { query } from './util.js';

export const aurl = (p = '') => `/admin${p ? `/${p}` : ''}`;
export const flash = (ctx, msg, type = 'ok') => { (ctx.session.flash ??= []).push([type, msg]); };

export const Csrf = ({ ctx }) => <input type="hidden" name="_csrf" value={ctx.session.csrf} />;
export function Form({ ctx, to, children, confirm, ...rest }) {
  return <form method="post" action={aurl(to)} data-confirm={confirm || undefined} {...rest}><Csrf ctx={ctx} />{children}</form>;
}
export const Hidden = ({ values }) => Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={String(v)} />);
/** Bitta tugmali shakl (har bir o'zgartirish POST va CSRF belgisi bilan yuboriladi). */
export function Action({ ctx, to, fields = {}, label, className = 'b small ghost', confirm }) {
  return <Form ctx={ctx} to={to} className="inline" confirm={confirm}><Hidden values={fields} /><button className={className}>{label}</button></Form>;
}
export function Field({ label, name, type = 'text', ...rest }) {
  return <label>{label}<input type={type} name={name} {...rest} /></label>;
}
export function Pager({ total, per, page, base, params = {} }) {
  const n = Math.ceil(total / per);
  if (n < 2) return null;
  return <div className="pager">{Array.from({ length: Math.min(n, 300) }, (_, i) => <a key={i} href={`${base}?${query({ ...params, page: i + 1 })}`} className={i + 1 === page ? 'on' : undefined}>{i + 1}</a>)}</div>;
}
export const Badge = ({ color, children }) => <span className={color ? `badge ${color}` : 'badge'}>{children}</span>;

export function adminPage(ctx, title, body, user = null, active = '', status = 200) {
  const c = content();
  const logo = safePath(c.site.logo) ? `/${c.site.logo}` : undefined;
  const messages = ctx.session.flash ?? [];
  delete ctx.session.flash;
  const msgs = messages.map(([type, m], i) => <div key={i} className={`msg ${type}`} role="status">{m}</div>);
  const menu = [['', 'Bosh panel'], ['posts', 'Yangiliklar va postlar'], ['pages', 'Sahifalar'], ['media', 'Media kutubxona'], ['applications', 'Arizalar'],
    ...(user?.role === 'admin' ? [['site', 'Saytni tahrirlash'], ['users', 'Foydalanuvchilar'], ['backup', 'Zaxira nusxa'], ['log', 'Harakatlar jurnali']] : []),
    ['account', 'Mening hisobim'], ['help', 'Yordam']];
  const page = (
    <html lang="uz">
      <head>
        <meta charSet="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="robots" content="noindex,nofollow" />
        <title>{`${title} — Boshqaruv paneli`}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" /><link href={FONT} rel="stylesheet" /><link rel="stylesheet" href={asset('assets/admin.css')} /><link rel="icon" href={logo} />
      </head>
      {!user ? (
        <body className="auth"><main className="authbox"><img src={logo} alt="Logo" width="90" /><h1>{title}</h1>{msgs}{body}<p><a className="b ghost" href="/">← Bosh sahifaga qaytish</a></p></main></body>
      ) : (
        <body data-csrf={ctx.session.csrf}>
          <div className="shell">
            <aside>
              <div className="logo"><img src={logo} alt="" /><b>Boshqaruv paneli</b><button type="button" id="menu-btn" aria-expanded="false">Menyu</button></div>
              <nav>{menu.map(([k, v]) => <a key={k} href={aurl(k)} aria-current={k === active ? 'page' : undefined}>{v}</a>)}</nav>
              <div className="who"><span>{user.username} · {user.role === 'admin' ? 'Administrator' : 'Muharrir'}</span><a href="/" target="_blank" rel="noopener">Saytni ochish</a><Action ctx={ctx} to="logout" label="Chiqish" className="b small lime" /></div>
            </aside>
            <main><h1>{title}</h1>{msgs}<Fragment>{body}</Fragment></main>
          </div>
          <script src={asset('assets/admin.js')} defer />
        </body>
      )}
    </html>
  );
  // Admin sahifalarida parol yuboriladigan shakllar bor: manzil boshqa saytlarga uzatilmaydi.
  html(document_(page), status, { 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store' });
}

import fs from 'node:fs';
import path from 'node:path';
import { renderToString, renderToStaticMarkup } from 'react-dom/server';
import { PUBLIC_DIR } from './config.js';
import { safePath } from './sanitize.js';
import { cut } from './util.js';
import { SiteApp } from '../web/site.jsx';

export function asset(p) {
  try { return `/${p}?v=${Math.floor(fs.statSync(path.join(PUBLIC_DIR, p)).mtimeMs / 1000)}`; } catch { return `/${p}`; }
}
export const document_ = (node) => `<!DOCTYPE html>${renderToStaticMarkup(node)}`;
export const FONT = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&display=swap';

export function sitePage(data, { title, description, noindex, design, nonce }) {
  const vars = `:root{${['navy', 'blue', 'green', 'lime'].filter((k) => /^#[0-9a-f]{6}$/i.test(design[k])).map((k) => `--${k}:${design[k]};`).join('')}}`;
  const logo = safePath(data.site.logo) ? `/${data.site.logo}` : undefined;
  const app = renderToString(<SiteApp data={data} />);
  const props = JSON.stringify(data).replaceAll('<', '\\u003c');
  return document_(
    <html lang="uz">
      <head>
        <meta charSet="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>{title}</title>
        {description ? <meta name="description" content={cut(description, 300)} /> : null}
        {noindex ? <meta name="robots" content="noindex" /> : null}
        <meta property="og:title" content={title} /><link rel="icon" href={logo} />
        <link rel="preconnect" href="https://fonts.googleapis.com" /><link href={FONT} rel="stylesheet" />
        <link rel="stylesheet" href={asset('assets/site.css')} /><link rel="stylesheet" href={asset('assets/pages.css')} />
        <style nonce={nonce} dangerouslySetInnerHTML={{ __html: vars + String(design.custom_css).replaceAll('<', '') }} />
      </head>
      <body className={data.page.view === 'home' ? undefined : 'inner'}>
        <div id="root" dangerouslySetInnerHTML={{ __html: app }} />
        <script type="application/json" id="page-data" dangerouslySetInnerHTML={{ __html: props }} />
        <script src={asset('assets/site.js')} defer />
      </body>
    </html>,
  );
}

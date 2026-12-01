// Server va brauzer fayllarini yig'adi. Ishga tushirish: npm run build
import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const common = { absWorkingDir: root, bundle: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning', charset: 'utf8', legalComments: 'linked' };
await esbuild.build({ ...common, entryPoints: ['src/server/main.jsx'], outfile: 'dist/server.mjs', platform: 'node', format: 'esm', target: 'node22', external: ['sharp'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
for (const [from, to] of [['site-client', 'site'], ['admin-client', 'admin']])
  await esbuild.build({ ...common, entryPoints: [`src/web/${from}.jsx`], outfile: `public/assets/${to}.js`, platform: 'browser', format: 'iife', target: ['es2020'], minify: true });
console.log('Yig‘ildi: dist/server.mjs, public/assets/site.js, public/assets/admin.js');

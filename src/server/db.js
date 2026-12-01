import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, PUBLIC_DIR, SEED_DIR } from './config.js';
import { now, cut } from './util.js';

const file = path.join(DATA_DIR, 'site.sqlite');
const isNew = !fs.existsSync(file);
export const db = new DatabaseSync(file);
if (isNew) fs.chmodSync(file, 0o600);
db.exec('PRAGMA busy_timeout=5000');
db.exec('PRAGMA foreign_keys=ON');
db.exec(`
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY, v TEXT NOT NULL, note TEXT, user TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, slug TEXT NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL, published_at INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL, search TEXT NOT NULL DEFAULT '', rev INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER, UNIQUE(kind,slug));
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, totp TEXT, totp_last INTEGER NOT NULL DEFAULT 0, recovery TEXT, sess INTEGER NOT NULL DEFAULT 1, last_login INTEGER, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, uid INTEGER, data TEXT NOT NULL, born INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(k TEXT NOT NULL, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_k ON attempts(k,t);
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, user TEXT, ip TEXT, action TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY, uid INTEGER NOT NULL, subject TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', reply TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL);
`);

// Barcha so'rovlar tayyorlangan (parametrli) ko'rinishda bajariladi.
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
export const val = (sql, ...p) => { const r = get(sql, ...p); return r ? Object.values(r)[0] : undefined; };
/** fn ichida await bo'lmasligi kerak: shunda amal bo'linmasdan bajariladi. */
export function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function seed() {
  run("INSERT OR IGNORE INTO settings(k,v) VALUES('content',?)", fs.readFileSync(path.join(SEED_DIR, 'content.json'), 'utf8'));
  for (const name of fs.readdirSync(path.join(PUBLIC_DIR, 'media'))) {
    const ext = path.extname(name).slice(1).toLowerCase();
    const kind = ['mp4', 'webm'].includes(ext) ? 'video' : ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ? 'image' : 'file';
    run('INSERT OR IGNORE INTO media(path,kind,name,size,created) VALUES(?,?,?,?,?)', `media/${name}`, kind, name, fs.statSync(path.join(PUBLIC_DIR, 'media', name)).size, now());
  }
}
if (!get("SELECT 1 x FROM settings WHERE k='content'")) transaction(seed);

export const content = () => JSON.parse(val("SELECT v FROM settings WHERE k='content'"));
export const contentRev = () => val("SELECT rev FROM settings WHERE k='content'");
/** Sayt matnlarini saqlaydi; avvalgi holat tarixga yoziladi. rev mos kelmasa false qaytaradi. */
export function saveContent(c, rev, note, user) {
  return transaction(() => {
    const row = get("SELECT v,rev FROM settings WHERE k='content'");
    if (row.rev !== rev) return false;
    run('INSERT INTO revisions(v,note,user,created) VALUES(?,?,?,?)', row.v, note, user, now());
    run("UPDATE settings SET v=?, rev=rev+1 WHERE k='content'", JSON.stringify(c));
    run('DELETE FROM revisions WHERE id NOT IN (SELECT id FROM revisions ORDER BY id DESC LIMIT 100)');
    return true;
  });
}
export function audit(action, user = '-', ip = '-') {
  run('INSERT INTO log(t,user,ip,action) VALUES(?,?,?,?)', now(), user, ip, cut(action, 300));
  if (crypto.randomInt(50) === 0) run('DELETE FROM log WHERE id NOT IN (SELECT id FROM log ORDER BY id DESC LIMIT 3000)');
}

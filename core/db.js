import fs from 'node:fs';
import path from 'node:path';
import { rmSync } from './rm.js';

// Node 22 會對內建 SQLite 印實驗性警告，對使用者沒有意義
const emit = process.emitWarning;
process.emitWarning = (w, ...a) => (/SQLite is an experimental/.test(String(w?.message ?? w)) ? undefined : emit.call(process, w, ...a));
export const { DatabaseSync } = await import('node:sqlite');

const bind = (v) => (v === undefined ? null : typeof v === 'boolean' ? +v : v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

export function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
  const db = {
    exec: (sql) => raw.exec(sql),
    all: (sql, ...p) => raw.prepare(sql).all(...p.map(bind)).map((r) => ({ ...r })),
    get: (sql, ...p) => { const r = raw.prepare(sql).get(...p.map(bind)); return r ? { ...r } : undefined; },
    run: (sql, ...p) => { const r = raw.prepare(sql).run(...p.map(bind)); return { changes: Number(r.changes), id: Number(r.lastInsertRowid) }; },
    tx(fn) { raw.exec('BEGIN'); try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; } },
    backupTo(target) { fs.mkdirSync(path.dirname(target), { recursive: true }); rmSync(target, { force: true }); raw.prepare('VACUUM INTO ?').run(target); },
    close: () => raw.close(),
  };
  db.exec(`
    CREATE TABLE IF NOT EXISTS threads(id INTEGER PRIMARY KEY, app TEXT NOT NULL, title TEXT, private INTEGER DEFAULT 0, channel TEXT DEFAULT 'web', created TEXT, updated TEXT);
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE, body TEXT NOT NULL, created TEXT);
    CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY, text TEXT NOT NULL, private INTEGER DEFAULT 0, created TEXT);
    CREATE TABLE IF NOT EXISTS skills(id INTEGER PRIMARY KEY, app TEXT NOT NULL, name TEXT NOT NULL, description TEXT, body TEXT NOT NULL, private INTEGER DEFAULT 0, pinned INTEGER DEFAULT 1, uses INTEGER DEFAULT 0, updated TEXT, UNIQUE(app,name));
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, key TEXT UNIQUE, name TEXT NOT NULL, kind TEXT NOT NULL, app TEXT, payload TEXT, time TEXT, every_min INTEGER, days TEXT DEFAULT '0123456', enabled INTEGER DEFAULT 1, push INTEGER DEFAULT 0, last_run TEXT, last_status TEXT, last_output TEXT);
    CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY, title TEXT, body TEXT, app TEXT, private INTEGER DEFAULT 0, created TEXT, seen INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY, name TEXT NOT NULL, format TEXT NOT NULL, size INTEGER, private INTEGER DEFAULT 0, app TEXT, created TEXT);
    CREATE TABLE IF NOT EXISTS proposals(id INTEGER PRIMARY KEY, app TEXT, summary TEXT, files TEXT, status TEXT DEFAULT 'pending', error TEXT, created TEXT);
  `);
  // 舊資料庫補上新欄位
  const have = new Set(db.all('PRAGMA table_info(threads)').map((c) => c.name));
  for (const [c, t] of [['summary', 'TEXT'], ['summary_upto', 'INTEGER'], ['note', 'TEXT'], ['note_upto', 'INTEGER']]) if (!have.has(c)) db.exec(`ALTER TABLE threads ADD COLUMN ${c} ${t}`);
  if (!db.all('PRAGMA table_info(jobs)').some((c) => c.name === 'at')) db.exec('ALTER TABLE jobs ADD COLUMN at TEXT');
  return db;
}

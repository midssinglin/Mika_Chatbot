// 加密備份與還原。整份資料先壓縮，再用 AES-256-GCM 加密；密碼經 scrypt 轉成金鑰，密碼本身不會存下來。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { createGzip, createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable, Writable } from 'node:stream';
import { DatabaseSync } from './db.js';
import { UserError, now, ymd } from './util.js';
import { rmSync } from './rm.js';

const MAGIC = Buffer.from('MIKA1\n'), HEAD = MAGIC.length + 16 + 12, TAG = 16;
export const derive = (password, salt, n = 32768) => new Promise((ok, no) => scrypt(String(password).normalize('NFKC'), salt, 32, { N: n, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
const ENTRY = /^((family\/[0-9a-f]{10}\/)?(chat\.db|files\/\d+\.(xlsx|csv|html|md|txt)|wardrobe\/(list\.json|[a-z0-9]{2,12}\/[\w-]+\.(webp|png)))|settings\.json)$/;

/** files: [{ name, path }]。先寫暫存檔，讀回來驗證過才換成正式檔名 */
export async function seal({ files, target, key, salt }) {
  const nonce = randomBytes(12), head = Buffer.concat([MAGIC, salt, nonce]), tmp = target + '.tmp', list = files.map((f) => ({ name: f.name, path: f.path, size: fs.statSync(f.path).size }));
  async function* body() {
    const meta = Buffer.from(JSON.stringify({ v: 1, created: now(), files: list.map(({ name, size }) => ({ name, size })) })), len = Buffer.alloc(4); len.writeUInt32LE(meta.length); yield len; yield meta;
    for (const f of list) if (f.size) yield* fs.createReadStream(f.path, { end: f.size - 1 });
  }
  try {
    const c = createCipheriv('aes-256-gcm', key, nonce); c.setAAD(head); fs.writeFileSync(tmp, head);
    await pipeline(Readable.from(body()), createGzip({ level: 6 }), c, fs.createWriteStream(tmp, { flags: 'a' }));
    fs.appendFileSync(tmp, c.getAuthTag()); await check(tmp, key); fs.renameSync(tmp, target);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
  return fs.statSync(target).size;
}
function opener(file, key) {
  const size = fs.statSync(file).size, fd = fs.openSync(file, 'r'), head = Buffer.alloc(HEAD), tag = Buffer.alloc(TAG);
  try { fs.readSync(fd, head, 0, HEAD, 0); fs.readSync(fd, tag, 0, TAG, size - TAG); } finally { fs.closeSync(fd); }
  const d = createDecipheriv('aes-256-gcm', key, head.subarray(MAGIC.length + 16)); d.setAAD(head); d.setAuthTag(tag);
  return [fs.createReadStream(file, { start: HEAD, end: size - TAG - 1 }), d];
}
const check = (file, key) => pipeline(...opener(file, key), new Writable({ write: (_c, _e, ok) => ok() }));

/** 解開到 outDir。先整份驗證密碼與完整性，通過才解壓縮 */
export async function unseal({ file, password, outDir }) {
  const size = fs.statSync(file).size, head = Buffer.alloc(HEAD), fd = fs.openSync(file, 'r'); fs.readSync(fd, head, 0, HEAD, 0); fs.closeSync(fd);
  if (size < HEAD + TAG + 1 || !head.subarray(0, MAGIC.length).equals(MAGIC)) throw new UserError('這不是 Mika_Chatbot 的加密備份檔');
  const key = await derive(password, head.subarray(MAGIC.length, MAGIC.length + 16));
  try { await check(file, key); } catch { throw new UserError('密碼不對，或檔案不完整'); }
  let buf = Buffer.alloc(0), meta = null, at = 0, left = 0, out = null;
  const next = () => {
    if (out !== null) { fs.closeSync(out); out = null; }
    while (at < meta.files.length) { const f = meta.files[at++]; if (!ENTRY.test(f.name)) throw new UserError('備份內容不正確'); const p = path.join(outDir, f.name); fs.mkdirSync(path.dirname(p), { recursive: true }); if (f.size) { out = fs.openSync(p, 'w'); left = f.size; return; } fs.writeFileSync(p, ''); }
    left = 0;
  };
  try {
    await pipeline(...opener(file, key), createGunzip(), new Writable({ write(chunk, _e, ok) {
      try {
        buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
        if (!meta) { if (buf.length < 4) return ok(); const n = buf.readUInt32LE(0); if (buf.length < 4 + n) return ok(); meta = JSON.parse(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); next(); }
        while (buf.length && left) { const part = buf.subarray(0, left); fs.writeSync(out, part); left -= part.length; buf = buf.subarray(part.length); if (!left) next(); }
        ok();
      } catch (e) { ok(e); }
    } }));
  } finally { if (out !== null) fs.closeSync(out); }
  if (!meta || left || at < meta.files.length) throw new UserError('備份檔不完整');
  return meta;
}

const NAME = /^Mika_Chatbot 備份-\d{4}-\d{2}-\d{2}\.mikachat$/, inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
const SECRETS = ['claudeKey', 'youtubeKey', 'openaiKey', 'geminiKey', 'telegram', 'discord', 'lock', 'backup', 'update', 'youtube', 'steam'];

export function createVault({ db, config, dataDir, rootDir, family, character }) {
  const exists = (p) => Promise.race([fs.promises.stat(p).then((s) => s.isDirectory(), () => false), new Promise((r) => setTimeout(r, 1500, false))]);
  let busy = null;
  return {
    status() { const b = config.get().backup; return { dir: b.dir, ready: !!(b.dir && b.key), keep: b.keep, last: b.last, size: b.size, error: b.error }; },
    /** 找出這台電腦上適合放備份的地方 */
    async places() {
      const home = os.homedir(), e = process.env, list = [['OneDrive', e.OneDrive || path.join(home, 'OneDrive')], ['Dropbox', path.join(home, 'Dropbox')], ['Google 雲端硬碟', path.join(home, 'Google Drive')], ['iCloud 雲碟', process.platform === 'darwin' ? path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs') : path.join(home, 'iCloudDrive')]];
      if (process.platform === 'win32') for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') list.push(['Google 雲端硬碟', `${l}:\\我的雲端硬碟`], ['Google 雲端硬碟', `${l}:\\My Drive`], [`${l} 槽（隨身碟或另一顆硬碟）`, `${l}:\\`]);
      const ok = await Promise.all(list.map(([, p]) => exists(p)));
      return list.filter((_x, i) => ok[i]).map(([name, p]) => ({ name, dir: path.join(p, 'Mika_Chatbot 備份') }));
    },
    async setup({ dir, password, keep }) {
      const b = config.get().backup; dir = String(dir || '').trim().replace(/^"|"$/g, '');
      if (!path.isAbsolute(dir)) throw new UserError('請填完整的資料夾位置，例如 D:\\Mika_Chatbot 備份');
      if (inside(dir, rootDir) || inside(dir, dataDir)) throw new UserError('不能放在 Mika_Chatbot 自己的資料夾裡，請選雲端硬碟或隨身碟');
      if (!b.key && !password) throw new UserError('請設定備份密碼'); if (password && String(password).length < 8) throw new UserError('備份密碼至少 8 個字');
      try { fs.mkdirSync(dir, { recursive: true }); const t = path.join(dir, `.mikachat-test-${process.pid}`); fs.writeFileSync(t, 'ok'); rmSync(t); } catch (e) { throw new UserError(`這個資料夾不能寫入：${e.code || e.message}`); }
      const patch = { dir, keep: Math.min(60, Math.max(1, Number(keep) || b.keep)), error: '' };
      if (password) { const salt = randomBytes(16); patch.salt = salt.toString('base64'); patch.key = (await derive(password, salt)).toString('base64'); }
      config.set({ backup: patch });
    },
    off() { config.set({ backup: { dir: '', key: '', salt: '', error: '' } }); },
    run() {
      busy ||= (async () => {
        const b = config.get().backup; if (!b.dir || !b.key) return '還沒設定位置，請到「設定 → 加密備份」';
        const tmp = path.join(dataDir, 'backup-tmp'); rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
        try {
          if (!fs.existsSync(path.parse(b.dir).root)) throw new UserError('找不到備份用的磁碟，隨身碟可能沒插上');
          fs.mkdirSync(b.dir, { recursive: true }); db.backupTo(path.join(tmp, 'chat.db'));
          fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify(Object.fromEntries(Object.entries(config.get()).filter(([k]) => !SECRETS.includes(k)))));
          const kin = (family?.stores() || []).filter((m) => m.db).flatMap((m) => { const t = path.join(tmp, `${m.id}.db`), fd = path.join(m.dir, 'files'); m.db.backupTo(t); return [{ name: `family/${m.id}/chat.db`, path: t }, ...(fs.existsSync(fd) ? fs.readdirSync(fd).map((f) => ({ name: `family/${m.id}/files/${f}`, path: path.join(fd, f) })) : [])]; }).filter((f) => ENTRY.test(f.name));
          const fdir = path.join(dataDir, 'files'), files = [...kin, { name: 'chat.db', path: path.join(tmp, 'chat.db') }, { name: 'settings.json', path: path.join(tmp, 'settings.json') }, ...(fs.existsSync(fdir) ? fs.readdirSync(fdir).map((f) => ({ name: `files/${f}`, path: path.join(fdir, f) })).filter((f) => ENTRY.test(f.name)) : []), ...(character?.files() || []).filter((f) => ENTRY.test(f.name))];
          const size = await seal({ files, target: path.join(b.dir, `Mika_Chatbot 備份-${ymd()}.mikachat`), key: Buffer.from(b.key, 'base64'), salt: Buffer.from(b.salt, 'base64') });
          for (const f of fs.readdirSync(b.dir).filter((x) => NAME.test(x)).sort().reverse().slice(b.keep)) rmSync(path.join(b.dir, f), { force: true });
          config.set({ backup: { last: now(), size, error: '' } }); return `已加密備份到 ${b.dir}，保留最近 ${b.keep} 份`;
        } catch (e) { const m = e instanceof UserError ? e.message : e.code === 'ENOSPC' ? '備份位置的空間不夠' : `寫入失敗：${e.code || e.message}`; config.set({ backup: { error: m } }); throw new UserError(m); }
        finally { rmSync(tmp, { recursive: true, force: true }); }
      })().finally(() => { busy = null; });
      return busy;
    },
    /** 收下備份檔並驗證，放到待還原區；真正替換在下次啟動、資料庫還沒打開時進行 */
    async prepare(stream, password) {
      const dir = path.join(dataDir, 'restore'), up = path.join(dir, 'upload.mikachat'), next = path.join(dir, 'new'); rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(next, { recursive: true });
      try {
        await pipeline(stream, fs.createWriteStream(up)); const meta = await unseal({ file: up, password, outDir: next }); rmSync(up);
        let t; try { const x = new DatabaseSync(path.join(next, 'chat.db'), { readOnly: true }); try { if (x.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw 0; t = x.prepare('SELECT count(*) n FROM threads').get().n; } finally { x.close(); } } catch { throw new UserError('備份裡的資料庫讀不出來'); }
        return { created: meta.created, threads: t, files: meta.files.filter((f) => f.name.startsWith('files/')).length };
      } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
    },
    confirm() { const dir = path.join(dataDir, 'restore'); if (!fs.existsSync(path.join(dir, 'new', 'chat.db'))) throw new UserError('沒有等待還原的備份，請重新選擇檔案'); fs.writeFileSync(path.join(dir, 'go'), now()); },
    cancel() { rmSync(path.join(dataDir, 'restore'), { recursive: true, force: true }); },
  };
}

/** 啟動時執行：把確認過的備份換上來，原本的資料移到 before-restore-日期 */
export async function applyRestore(dataDir) {
  const dir = path.join(dataDir, 'restore'), next = path.join(dir, 'new'); if (!fs.existsSync(path.join(dir, 'go'))) return false;
  const old = path.join(dataDir, `before-restore-${now().replace(/[:.]/g, '-')}`), moved = []; fs.mkdirSync(old, { recursive: true });
  const move = async (a, b) => { for (let i = 0; ; i++) { try { fs.renameSync(a, b); moved.push([a, b]); return; } catch (e) { if (i > 20 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; await new Promise((r) => setTimeout(r, 300)); } } };
  try {
    for (const f of ['chat.db', 'chat.db-wal', 'chat.db-shm', 'files', ...(fs.existsSync(path.join(next, 'wardrobe')) ? ['wardrobe'] : []), ...(fs.existsSync(path.join(next, 'family')) ? ['family'] : [])]) if (fs.existsSync(path.join(dataDir, f))) await move(path.join(dataDir, f), path.join(old, f));
    for (const f of ['chat.db', 'files', 'family', 'wardrobe']) if (fs.existsSync(path.join(next, f))) await move(path.join(next, f), path.join(dataDir, f));
  } catch (e) { for (const [a, b] of moved.reverse()) try { fs.renameSync(b, a); } catch { /* 盡力還原 */ } rmSync(path.join(dir, 'go'), { force: true }); console.error('還原失敗，保留原本的資料', e); return false; }
  try { const f = path.join(dataDir, 'config.json'), cur = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}, back = JSON.parse(fs.readFileSync(path.join(next, 'settings.json'), 'utf8')); for (const k of SECRETS) delete back[k]; fs.writeFileSync(f, JSON.stringify({ ...cur, ...back }, null, 2), { mode: 0o600 }); } catch (e) { console.error('設定沒有還原', e.message); }
  rmSync(dir, { recursive: true, force: true }); console.log(`已從備份還原，原本的資料在 ${old}`); return true;
}

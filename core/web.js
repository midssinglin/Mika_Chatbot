import { ensureOllama, resetOllama } from './ollama.js';
import { decent } from './persona.js';
import { copySettings, usedByBubu } from './copy.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { UserError, now, clip } from './util.js';
import { hardware } from './hardware.js';
import { dreamsOf } from '../web/tone.js';
import { autostart, launchBackground, openFolder } from './launch.js';
import { CLAUDE_MODELS, listOllama, isLocal, claudeRefused } from './models.js';
import { CATALOG, chatOnly, installed } from './chatty.js';
import { rmSync } from './rm.js';

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.bcmap': 'application/octet-stream', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
const UNPAIRED = { telegram: { chatId: null, offset: 0, pairCode: '' }, discord: { ownerId: null, pairCode: '' } };
const CSP = "default-src 'self'; img-src 'self' https: data: blob:; media-src https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

async function readJson(req, limit = 30e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new UserError('內容太大了'); chunks.push(c); }
  if (!n) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new UserError('格式錯誤'); }
}

export function createWeb({ db, config, agent, files, recall, scheduler, reminders, phones, voice, studio, scene, cares, character, control, vault, lock, rootDir, dataDir, from }) {
  const webDir = path.join(rootDir, 'web');
  const publicMsg = (m) => ({ id: m.id, role: m.role, text: m.text, via: m.via, by: m.by, failed: m.failed, sources: m.sources, files: m.files, scene: m.scene, images: m.images?.map((i) => `data:${i.type};base64,${i.data}`), calls: m.calls?.map((c) => ({ id: c.id, name: c.name, args: c.args })), results: m.results?.map((r) => ({ id: r.id, error: r.error ? clip(r.content, 200) : undefined })) });

  const canRestart = () => { if (!control.quit) throw new UserError('這個模式不能從這裡重新啟動'); }, restart = () => { canRestart(); launchBackground({ wait: true }); setTimeout(control.quit, 300); };
  const routes = {
    'GET /api/state': async () => {
      const cfg = config.get(), ol = await listOllama(cfg);
      return {
        config: config.public(), character: character.brief(), phones: phones.status(), system: { background: control.background, canControl: !!control.quit, autostart: autostart.status() }, safety: { lock: lock.status(), backup: vault.status() }, version: VERSION,
        models: { claude: cfg.claudeKey ? CLAUDE_MODELS : [], claudeAll: CLAUDE_MODELS, ollama: ol.models.map((m) => ({ id: m, label: m, local: isLocal({ provider: 'ollama', model: m }, cfg), chat: chatOnly({ provider: 'ollama', model: m }) })), ollamaOk: ol.ok, claudeRefused: claudeRefused(cfg) },
        ready: (cfg.general.provider === 'claude' ? !!cfg.claudeKey : !!cfg.general.model) || !!cfg.private.model,
        chat: agent.current() || null,
        unread: db.get('SELECT count(*) n FROM inbox WHERE seen=0').n, remind: db.get(`SELECT id, body, private FROM inbox WHERE seen=0 AND title='提醒' ORDER BY id DESC LIMIT 1`) || null,
      };
    },
    'GET /api/hardware': hardware,
    'GET /api/ollama/chatty': async () => { const l = (await listOllama(config.get())).models; return CATALOG.map((c) => ({ ...c, have: installed(l, c.id) || '' })); },
    'POST /api/ollama/remove': async (b) => {
      const cfg = config.get(), name = installed((await listOllama(cfg)).models, String(b.id)); if (!CATALOG.some((c) => c.id === b.id) || !name) throw new UserError('找不到這個模型'); let r; try { r = await fetch(new URL('/api/delete', cfg.ollamaUrl), { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(30000) }); } catch { throw new UserError('連不上 Ollama'); } if (!r.ok) throw new UserError(`移除失敗（${r.status}）`);
      if (cfg.general.model === name) config.set({ general: cfg.private.model ? cfg.private : { provider: 'claude', model: CLAUDE_MODELS[0].id } }); return { ok: true };
    },
    'POST /api/config': async (b) => {
      const before = { telegram: config.get().telegram.token, discord: config.get().discord.token };
      if (b.telegram?.token && !/^\d+:[\w-]{30,}$/.test(b.telegram.token.trim()) && !b.telegram.token.startsWith('•')) throw new UserError('Telegram Token 格式不對，應該像 123456:ABC-DEF…');
      if (b.discord?.token && !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(b.discord.token.trim()) && !b.discord.token.startsWith('•')) throw new UserError('Discord Token 格式不對，應該是用兩個點隔開的一長串');
      const key = (v) => typeof v === 'string' && v.trim() && !v.startsWith('•') ? v.trim() : ''; if (key(b.claudeKey) && !/^sk-ant-/.test(key(b.claudeKey))) throw new UserError('這不是 Claude 的 API Key，它的開頭是 sk-ant-。是不是貼到別的服務的 Key 了？');
      if (b.pictures?.site && !/^https:\/\/[^\s]+$/.test(b.pictures.site.trim())) throw new UserError('生圖網站要是 https:// 開頭的網址'); for (const k of ['dir', 'inbox']) if (b.pictures?.[k]?.trim() && !path.isAbsolute(b.pictures[k].trim())) throw new UserError('資料夾請填完整位置，例如 D:\\圖片'); if (b.pictures?.quality && !['low', 'medium', 'high'].includes(b.pictures.quality)) delete b.pictures.quality;
      if (b.ollamaUrl) { try { if (!/^https?:$/.test(new URL(b.ollamaUrl).protocol)) throw 0; } catch { throw new UserError('Ollama 網址不正確'); } }
      delete b.lock; delete b.backup; delete b.scene; delete b.character; delete b.copied; // 只能走各自的流程修改
      if (b.persona !== undefined) decent(b.persona, '個性'); if (b.secretaryName !== undefined) decent(b.secretaryName, '名字');
      for (const k of ['telegram', 'discord']) if (b[k]?.token && !b[k].token.startsWith('•') && usedByBubu(from, k, b[k].token.trim())) throw new UserError('這個機器人正由卜卜使用。同一個機器人不能給兩個程式用，請另外建立一個新的。');
      for (const k of ['telegram', 'discord']) for (const f of ['chatId', 'ownerId', 'offset', 'pairCode']) delete b[k]?.[f];
      config.set(b);
      for (const k of ['telegram', 'discord']) if (config.get()[k].token !== before[k]) { config.set({ [k]: UNPAIRED[k] }); phones[k].restart(); }
      return { config: config.public() };
    },
    'POST /api/unpair': async (b) => { if (!Object.hasOwn(UNPAIRED, b.kind)) throw new UserError('沒有這個入口'); config.set({ [b.kind]: b.kind === 'telegram' ? { chatId: null, pairCode: '' } : UNPAIRED.discord }); phones[b.kind].restart(); return { config: config.public() }; },
    'GET /api/character': async () => character.status(),
    'POST /api/character': async (b) => character.do(b),
    'POST /api/copy': async () => copySettings({ config, from }),
    'GET /api/ping': async () => ({ app: 'mikachat' }),
    'POST /api/autostart': async (b) => autostart.set(!!b.on),
    'POST /api/restart': async () => { restart(); return { ok: true }; },
    'GET /api/backup/places': async () => vault.places(),
    'POST /api/backup': async (b) => { if (b.off) vault.off(); else await vault.setup(b); return vault.status(); },
    'POST /api/backup/run': async () => ({ message: await vault.run(), ...vault.status() }),
    'POST /api/backup/confirm': async () => { canRestart(); vault.confirm(); restart(); return { ok: true }; },
    'POST /api/backup/cancel': async () => { vault.cancel(); return { ok: true }; },
    'POST /api/quit': async () => { if (!control.quit) throw new UserError('這個模式不能從這裡關閉'); setTimeout(control.quit, 300); return { ok: true }; },
    'GET /api/threads': async (_b, q) => db.all(`SELECT id,app,title,private,channel,updated FROM threads WHERE (app=? OR ?='all') AND title IS NOT NULL AND channel<>'job' ORDER BY updated DESC LIMIT 80`, q.get('app') || 'home', q.get('app') || 'home'),
    'GET /api/thread': async (_b, q) => { const t = agent.getThread(+q.get('id')); if (!t) throw new UserError('找不到這段對話'); return { ...t, running: agent.isRunning(t.id), asks: agent.asks(t.id), messages: agent.messagesOf(t.id).map(publicMsg) }; },
    // Mika 睡覺時夢到的話題：看今天的非私密對話，只回傳話題代號
    'GET /api/dreams': async () => { const d = new Date(); d.setHours(0, 0, 0, 0); return dreamsOf(db.all(`SELECT json_extract(m.body,'$.text') t FROM messages m JOIN threads t ON t.id=m.thread_id WHERE m.created>=? AND t.private=0 AND t.channel<>'job' AND json_extract(m.body,'$.role')='user' ORDER BY m.id DESC LIMIT 200`, d.toISOString()).filter((r) => r.t).map((r) => r.t)); },
    'GET /api/chats/search': async (_b, q) => (q.get('q')?.trim() ? recall.search({ q: q.get('q'), seePrivate: true, limit: 20 }) : []),
    'GET /api/files': async () => files.list(),
    'POST /api/files/delete': async (b) => { files.remove(+b.id); return { ok: true }; },
    'POST /api/thread/delete': async (b) => { agent.stop(+b.id); recall.drop(+b.id); db.run('DELETE FROM threads WHERE id=?', +b.id); return { ok: true }; },
    'POST /api/chat/stop': async (b) => { agent.stop(+b.id); return { ok: true }; },
    'GET /api/cares': async () => cares.list(),
    'POST /api/cares/delete': async (b) => ({ ok: !!cares.remove(b.id) }),
    'GET /api/memories': async () => db.all('SELECT * FROM memories ORDER BY id DESC'),
    'POST /api/memories': async (b) => { if (!b.text?.trim()) throw new UserError('請寫下要記住的事'); db.run('INSERT INTO memories(text,private,created) VALUES(?,?,?)', b.text.trim(), b.private ? 1 : 0, now()); return { ok: true }; },
    'POST /api/memories/delete': async (b) => { db.run('DELETE FROM memories WHERE id=?', b.id); return { ok: true }; },
    'GET /api/studio': async () => studio.status(),
    'GET /api/studio/list': async () => studio.list(),
    'POST /api/studio/draw': async (b) => { const l = await studio.draw(b); return { message: studio.said(l) }; },
    'POST /api/studio/hunt': async (b) => { if (b.stop) studio.stopHunt(); else studio.hunt(b); return studio.status(); },
    'POST /api/studio/collect': async () => studio.collect(),
    'POST /api/ollama/start': async () => { resetOllama(); if (!(await ensureOllama({ ...config.get(), ollamaAuto: true }))) throw new UserError('沒辦法打開 Ollama。請確認已安裝，或從開始功能表手動打開。'); return { ok: true }; },
    'GET /api/scene': async () => scene.status(),
    'POST /api/scene': async (b) => (b.make ? scene.make() : b.reset ? scene.reset() : b.sample ? scene.sample(String(b.sample)) : 'probe' in b ? scene.probe(b.probe) : b.show ? openFolder(scene.dir()) : scene.set(b)),
    'GET /api/voice': async () => voice.status(),
    'POST /api/voice': async (b) => { if (b.test) return voice.test(Array.isArray(b.args) && b.args.length <= 20 && b.args.every((x) => /^(-(l|nt|np|sns|t|ac|bs|bo|nf)|zh|\d{1,4})$/.test(x)) ? b.args : undefined); if (b.remove) voice.remove(); else voice.install(); return voice.status(); },
    'GET /api/reminders': async () => reminders.rows(),
    'POST /api/reminders': async (b) => {
      if (b.say) { const r = reminders.fromText(String(b.say).slice(0, 200)); if (!r) throw new UserError('看不出時間。試試「明天下午三點 繳信用卡」'); return { message: reminders.said(r) }; }
      const at = new Date(`${b.date}T${b.time || '09:00'}`); if (Number.isNaN(+at)) throw new UserError('請選日期和時間');
      const repeat = { day: { days: '0123456' }, week: { days: String(at.getDay()) }, work: { days: '12345' }, month: { unit: 'month', day: at.getDate() }, year: { unit: 'year', day: at.getDate() } }[b.repeat]; return { message: reminders.said(reminders.add({ text: b.text, at, repeat })) };
    },
    'POST /api/reminders/delete': async (b) => { reminders.remove(+b.id); return { ok: true }; },
    'GET /api/jobs': async () => db.all(`SELECT * FROM jobs WHERE kind<>'remind' ORDER BY key IS NULL, id`).map((j) => ({ ...j, payload: JSON.parse(j.payload || '{}') })),
    'POST /api/jobs': async (b) => {
      if (b.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) throw new UserError('時間格式要是 HH:MM');
      if (b.days !== undefined && !/^[0-6]{1,7}$/.test(b.days)) throw new UserError('請至少選一天');
      if (b.id) { const j = db.get('SELECT * FROM jobs WHERE id=?', b.id); if (!j) throw new UserError('找不到這個任務'); const retimed = (b.time && b.time !== j.time) || (b.enabled && !j.enabled); db.run('UPDATE jobs SET enabled=?, push=?, time=?, days=?, last_run=? WHERE id=?', b.enabled ?? j.enabled, b.push ?? j.push, b.time ?? j.time, b.days ?? j.days, retimed && j.time ? now() : j.last_run, b.id); }
      else { if (!b.name?.trim() || !b.prompt?.trim() || !b.time) throw new UserError('請填名稱、時間和要做的事'); db.run(`INSERT INTO jobs(name,kind,app,payload,time,days,push,last_run) VALUES(?,'agent',?,?,?,?,?,?)`, b.name.trim(), 'home', JSON.stringify({ prompt: b.prompt }), b.time, b.days || '0123456', b.push ? 1 : 0, now()); }
      return { ok: true };
    },
    'POST /api/jobs/run': async (b) => { const j = db.get('SELECT * FROM jobs WHERE id=?', b.id); if (!j) throw new UserError('找不到這個任務'); return scheduler.runJob(j, { manual: true }); },
    'POST /api/jobs/delete': async (b) => { db.run('DELETE FROM jobs WHERE id=? AND key IS NULL', b.id); return { ok: true }; },
    'GET /api/inbox': async () => { const r = db.all('SELECT * FROM inbox ORDER BY id DESC LIMIT 60'); db.run('UPDATE inbox SET seen=1 WHERE seen=0'); return r; },
    'POST /api/inbox/delete': async (b) => { db.run('DELETE FROM inbox WHERE id=?', b.id); return { ok: true }; },
  };

  async function chatStream(req, res) {
    const b = await readJson(req);
    const images = (b.images || []).slice(0, 6).map((i) => { if (!/^image\/(jpeg|png|webp|gif)$/.test(i.type) || typeof i.data !== 'string') throw new UserError('只支援 JPG、PNG、WebP、GIF 圖片'); return { type: i.type, data: i.data }; });
    if (!b.text?.trim() && !images.length) throw new UserError('請先輸入內容');
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    const send = (e) => { if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(e)}\n\n`); };
    const beat = setInterval(() => { if (!res.destroyed) res.write(': hi\n\n'); }, 15000);
    // 關掉分頁不會中斷任務；要中斷請按停止
    try { await agent.run({ threadId: b.threadId || undefined, text: b.text || '', images, choice: b.choice, onEvent: send }); }
    catch (e) { send({ type: 'error', message: e instanceof UserError ? e.message : '發生錯誤：' + e.message }); if (!(e instanceof UserError)) console.error(e); }
    clearInterval(beat); res.end();
  }

  /** 透過 Ollama 下載模型，把進度轉給畫面 */
  async function pullStream(req, res) {
    const { model } = await readJson(req);
    if (!/^[\w.\-/]+(:[\w.\-]+)?$/.test(model || '')) throw new UserError('模型名稱不正確');
    let r; try { r = await fetch(new URL('/api/pull', config.get().ollamaUrl), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: true }) }); } catch { throw new UserError('連不上 Ollama，請先安裝並打開它。'); }
    if (!r.ok) throw new UserError((await r.json().catch(() => ({}))).error || `Ollama 錯誤 ${r.status}`);
    res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
    try { for await (const c of r.body) if (!res.destroyed) res.write(c); } catch { if (!res.destroyed) res.write('\n{"error":"下載中斷，再按一次會從中斷處繼續"}\n'); }
    res.end();
  }

  const serveFile = (res, base, rel) => {
    const f = path.normalize(path.join(base, rel));
    if (!f.startsWith(base + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res); return true;
  };

  return http.createServer(async (req, res) => {
    const json = (code, v) => { if (res.headersSent) return res.end(); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(v ?? null)); };
    res.setHeader('content-security-policy', CSP); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer');
    try {
      // 只接受從本機瀏覽器來的請求，擋掉其他網站偷打本機服務
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) return json(403, { error: '只允許從本機開啟' });
      const url = new URL(req.url, 'http://localhost');
      let p; try { p = decodeURIComponent(url.pathname); } catch { return json(400, { error: '網址錯誤' }); }
      if (p.startsWith('/api/')) {
        if (req.headers['x-mikachat'] !== '1' && !['/api/export', '/api/file', '/api/scene/pic'].includes(p)) return json(403, { error: '來源不明的請求' });
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(403, { error: '來源不明的請求' });
        // 開啟密碼：除了這幾個，其他資料介面都要先解鎖
        if (p === '/api/lock' && req.method === 'GET') return json(200, { name: config.get().secretaryName, locked: !lock.allowed(req, false), ...lock.status() });
        if (p === '/api/lock/open' && req.method === 'POST') { const c = await lock.unlock((await readJson(req, 4096)).password); if (c) res.setHeader('set-cookie', c); return json(200, { ok: true }); }
        if (p !== '/api/ping' && !lock.allowed(req, req.headers['x-mikachat-idle'] !== '1')) return json(401, { error: '已上鎖，請輸入密碼', locked: true });
        if (p === '/api/lock' && req.method === 'POST') { const c = await lock.set(await readJson(req, 4096)); if (c) res.setHeader('set-cookie', c); return json(200, lock.status()); }
        if (p === '/api/lock/close' && req.method === 'POST') { lock.close(req); return json(200, { ok: true }); }
        if (p === '/api/lock/touch' && req.method === 'POST') return json(200, { ok: true });
        if (p === '/api/backup/restore' && req.method === 'POST') return json(200, await vault.prepare(req, decodeURIComponent(req.headers['x-backup-password'] || '')));
      }
      if (req.method === 'POST' && p === '/api/chat') return await chatStream(req, res);
      if (req.method === 'POST' && p === '/api/ollama/pull') return await pullStream(req, res);
      const r = routes[`${req.method} ${p}`];
      if (r) return json(200, await r(req.method === 'POST' ? await readJson(req) : null, url.searchParams, req));
      let m;
      if (req.method === 'GET' && p === '/api/scene/pic') { const f = scene.get(+url.searchParams.get('id')); if (!f) return json(404, { error: '這張圖片已經不在了' }); res.writeHead(200, { 'content-type': f.mime, 'content-length': f.size, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' }); return fs.createReadStream(f.path).pipe(res); }
      if (req.method === 'GET' && p === '/api/file') {
        if (!['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return json(403, { error: '來源不明的請求' });
        const f = files.get(+url.searchParams.get('id')), view = /^(html|png|jpg|webp)$/.test(f.format) && url.searchParams.has('view');
        res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox allow-modals allow-popups");
        res.writeHead(200, { 'content-type': f.mime, 'content-length': fs.statSync(f.path).size, 'cache-control': 'no-store', 'content-disposition': `${view ? 'inline' : 'attachment'}; filename="mikachat-${f.id}.${f.format}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}` });
        return fs.createReadStream(f.path).pipe(res);
      }
      if (req.method === 'GET' && p === '/api/export') {
        if (!['same-origin', undefined].includes(req.headers['sec-fetch-site'])) return json(403, { error: '來源不明的請求' });
        const f = path.join(dataDir, 'export.db'); db.backupTo(f);
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="mikachat-${now().slice(0, 10)}.db"`, 'content-length': fs.statSync(f).size });
        return fs.createReadStream(f).on('close', () => rmSync(f, { force: true })).pipe(res);
      }
      if (req.method === 'GET') {
        if (p === '/') p = '/index.html';
        if ((m = p.match(/^\/mika\/(?:([a-z0-9]+)\/)?([\w-]+\.(?:webp|png))$/))) { const own = character.file(m[2], m[1]); if (m[1] === 'base') p = `/mika/${m[2]}`; if (own) { res.writeHead(200, { 'content-type': MIME[path.extname(own)], 'cache-control': 'no-store' }); return fs.createReadStream(own).pipe(res); } }
        if (serveFile(res, webDir, p.slice(1))) return;
      }
      json(404, { error: '找不到' });
    } catch (e) {
      if (!(e instanceof UserError)) console.error(req.method, req.url, e);
      json(e instanceof UserError ? 400 : 500, { error: e instanceof UserError ? e.message : '程式發生錯誤：' + e.message });
    }
  });
}

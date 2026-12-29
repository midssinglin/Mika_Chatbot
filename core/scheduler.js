import { ensureOllama } from './ollama.js';
import fs from 'node:fs';
import path from 'node:path';
import { UserError, ymd, now, clip } from './util.js';
import { rmSync } from './rm.js';
const BUILTIN = [
  { key: 'morning', name: '早安問候', kind: 'agent', payload: { prompt: '現在是早上，用一兩句話跟主人說早安，自然地開個話題。如果你記得他最近在忙的事，可以關心一下。不要列清單。' }, time: '08:00', push: 1, enabled: 0 },
  { key: 'night', name: '晚安問候', kind: 'agent', payload: { prompt: '現在是晚上，用一兩句話問問主人今天過得怎麼樣，提醒他早點休息。不要列清單。' }, time: '22:30', push: 1, enabled: 0 },
  { key: 'notes', name: '整理對話筆記（本地模型）', kind: 'notes', payload: {}, time: '02:15' },
  { key: 'offsite', name: '加密備份到其他地方', kind: 'offsite', payload: {}, time: '03:45', push: 1 },
  { key: 'backup', name: '備份資料庫', kind: 'backup', payload: {}, time: '03:15' },
];
/** 是否該執行。電腦關機錯過的時間，開機後同一天內會補跑一次。 */
export function isDue(job, at = new Date()) {
  if (!job.enabled) return false; if (job.at) return at >= new Date(job.at); const last = job.last_run ? new Date(job.last_run) : null; if (job.every_min) return !last || at - last >= job.every_min * 60e3 - 1000;
  if (!job.time || !(job.days || '0123456').includes(String(at.getDay()))) return false; const [h, m] = job.time.split(':').map(Number), slot = new Date(at); slot.setHours(h, m, 0, 0); return at >= slot && (!last || last < slot);
}
export function createScheduler({ db, config, agent, recall, vault, dataDir, phones, reminders }) {
  for (const j of BUILTIN) db.run(`INSERT INTO jobs(key,name,kind,app,payload,time,days,enabled,push,last_run) VALUES(?,?,?,'home',?,?,'0123456',?,?,?) ON CONFLICT(key) DO NOTHING`, j.key, j.name, j.kind, JSON.stringify(j.payload), j.time, j.enabled ?? 1, j.push ?? 0, now());
  const busy = new Set(), inbox = (title, body) => db.run('INSERT INTO inbox(title,body,app,private,created) VALUES(?,?,?,0,?)', title, body, 'home', now()), send = (job, out) => phones.push(async () => out && `${job.name}\n\n${out}`); let timer;
  async function runJob(job, { manual = false } = {}) {
    if (busy.has(job.id)) throw new UserError('這個任務正在執行'); busy.add(job.id); db.run('UPDATE jobs SET last_run=? WHERE id=?', now(), job.id); const payload = JSON.parse(job.payload || '{}'); let out = '', status = 'ok';
    try {
      if (job.kind === 'remind') out = reminders.fire(job).text; else if (job.kind === 'notes') { await ensureOllama(config.get()); status = await recall.writeNotes(); } else if (job.kind === 'offsite') status = await vault.run();
      else if (job.kind === 'backup') { const dir = path.join(dataDir, 'backups'); db.backupTo(path.join(dir, `chat-${ymd()}.db`)); for (const f of fs.readdirSync(dir).filter((x) => /^chat-\d.*\.db$/.test(x)).sort().reverse().slice(7)) rmSync(path.join(dir, f)); status = '已備份，保留最近 7 份'; }
      else { const r = await agent.run({ text: payload.prompt, channel: 'job' }); out = r.text; }
      if (out) { inbox(job.name, out); if (job.push && !manual) await send(job, out); }
    } catch (e) { status = '失敗：' + clip(e.message, 200); if (!(e instanceof UserError)) console.error(job.name, e); if (job.kind === 'offsite' && !manual) { out = `加密備份沒有成功：${e.message}。處理好後可以在「設定 → 加密備份」按「立即備份」。`; inbox(job.name, out); if (job.push) await send(job, out).catch(() => {}); } }
    finally { busy.delete(job.id); }
    db.run('UPDATE jobs SET last_status=?, last_output=? WHERE id=?', status, clip(out, 500), job.id); return { status, output: out };
  }
  async function tick() { reminders.sweep(); for (const j of db.all('SELECT * FROM jobs WHERE enabled=1')) if (!busy.has(j.id) && isDue(j)) await runJob(j).catch((e) => console.error(j.name, e.message)); }
  let ticking = false; const safeTick = async () => { if (ticking) return; ticking = true; try { await tick(); } finally { ticking = false; } };
  return { runJob, tick: safeTick, start() { setTimeout(safeTick, 3000).unref?.(); timer = setInterval(safeTick, 30000); }, stop: () => clearInterval(timer) };
}

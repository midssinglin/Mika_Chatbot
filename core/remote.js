// 從手機改設定。只放日常會調、改錯也沒有危險的；金鑰、角色、資料夾、密碼只能在電腦前改。
import { CLAUDE_MODELS, listOllama, isLocal, claudeRefused } from './models.js';
import { chatOnly, CATALOG } from './chatty.js';
import { now } from './util.js';
const PACE = { few: '少一點', normal: '普通', many: '多一點' }, on = (v) => (v ? '開' : '關');
export function createRemote({ config, db, scene, agent }) {
  let shown = [];
  const same = (a, b) => a.provider === b.provider && a.model === b.model;
  async function choices() { const c = config.get(), o = await listOllama(c); return [...o.models.map((m) => ({ provider: 'ollama', model: m, name: m, note: chatOnly({ provider: 'ollama', model: m }) ? '只能聊天，辦事會自動換人' : isLocal({ provider: 'ollama', model: m }, c) ? '本地' : '雲端' })), ...(c.claudeKey && !claudeRefused(c) ? CLAUDE_MODELS.map((m) => ({ provider: 'claude', model: m.id, name: m.label.replace(/（.*/, ''), note: '雲端，另外計費' })) : [])]; }
  const using = () => { try { return agent.resolveModel({ app: 'home' }).model; } catch { return '還沒設定'; } };
  const jobs = () => db.all(`SELECT * FROM jobs WHERE time IS NOT NULL AND (push=1 OR kind='agent') ORDER BY time, id LIMIT 25`);
  const toggles = () => { const c = config.get(); return [
    ['沉浸對話', on(c.scene.on), () => scene.set({ on: !c.scene.on })], ['沉浸對話在手機傳圖', on(c.scene.phone), () => scene.set({ phone: !c.scene.phone })], ['心情圖頻率', PACE[c.scene.pace] || PACE.normal, () => scene.set({ pace: { few: 'normal', normal: 'many', many: 'few' }[c.scene.pace] || 'normal' })],
    ['回答前先深入思考（比較慢）', on(c.ollamaThink), () => config.set({ ollamaThink: !c.ollamaThink })], ['Ollama 沒開時自動打開', on(c.ollamaAuto), () => config.set({ ollamaAuto: !c.ollamaAuto })]]; };
  const menu = () => `設定（點藍字就會切換）

目前模型：${using()}
換模型 /model

${toggles().map(([n, v], i) => `/t${i + 1} ${n}：${v}`).join('\n')}

定時推送
${jobs().map((j) => `/j${j.id} ${j.name} ${j.time}：${on(j.enabled)}`).join('\n') || '還沒有'}

改時間：傳「/j編號 07:30」。
換造型 /look
API Key、圖片資料夾和密碼，只能在電腦的「設定」改。`;
  async function models() { shown = await choices(); if (!shown.length) return '現在讀不到任何模型。請確認電腦上的 Ollama 有開。'; const g = config.get().general; return `一般對話要用哪個模型？\n\n${shown.map((m, i) => `/m${i + 1} ${m.name}（${m.note}）${same(m, g) || (!shown.some((x) => same(x, g)) && m.model === using()) ? ' ← 目前' : ''}`).join('\n')}\n\n電腦和手機共用這個設定。${CATALOG.some((c) => !shown.some((m) => m.model.startsWith(c.id.split(':')[0]))) ? '\n更多聊天模型要在電腦的「設定」下載。' : ''}`; }
  return async function handle(text) {
    let m; if (/^\/settings?\b/.test(text) || /^(更改|修改|打開|看)?(Mika_Chatbot 的?)?設定$/.test(text)) return menu(); if (/^\/model\b/.test(text) || /^(換|切換|更換)模型$/.test(text)) return models();
    if ((m = text.match(/^\/m(\d{1,2})$/))) { if (!shown.length) shown = await choices(); const x = shown[m[1] - 1]; if (!x || !(await choices()).some((y) => same(x, y))) return '沒有這個編號，傳 /model 再看一次。'; config.set({ general: { provider: x.provider, model: x.model } }); return `好，一般對話改用 ${x.name}。${chatOnly(x) ? `\n它只能聊天，查資料、設提醒這些事會自動交給 ${config.get().private.model || '會用工具的模型'}。第一次回答要載入，會比較久。` : ''}`; }
    if ((m = text.match(/^\/t(\d)$/))) { const t = toggles()[m[1] - 1]; if (!t) return '沒有這個編號，傳 /settings 再看一次。'; t[2](); const [n, v] = toggles()[m[1] - 1]; return `${n}：${v}\n再點一次 /t${m[1]} 可以改回來。`; }
    if ((m = text.match(/^\/j(\d{1,6})(?:\s+(\d{1,2})[:：](\d{2}))?$/))) {
      const j = jobs().find((x) => x.id === +m[1]); if (!j) return '沒有這個編號，傳 /settings 再看一次。'; if (m[2] && (+m[2] > 23 || +m[3] > 59)) return '時間格式像這樣：/j3 07:30';
      const time = m[2] ? `${m[2].padStart(2, '0')}:${m[3]}` : j.time, e = m[2] ? 1 : j.enabled ? 0 : 1; db.run('UPDATE jobs SET enabled=?, time=?, last_run=? WHERE id=?', e, time, now(), j.id); return e ? `好，「${j.name}」${time} 會執行。` : `好，「${j.name}」先暫停。再點一次 /j${j.id} 就會恢復。`;
    }
    return null;
  };
}

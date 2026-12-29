import fs from 'node:fs';
import path from 'node:path';
import { NAME, PERSONA } from './persona.js';

const DEFAULTS = {
  owner: '', secretaryName: NAME, persona: PERSONA,
  character: { custom: false, look: '', note: '', faces: [], ver: 0 },
  stage: { layout: 'vn', background: 'room' },
  general: { provider: 'claude', model: 'claude-sonnet-5-6' },
  private: { provider: 'ollama', model: '' }, // 會用工具的本地模型
  allowCloudForPrivate: true,
  claudeKey: '', claudeWebSearch: true,
  ollamaUrl: 'http://127.0.0.1:11434', ollamaCtx: 16384, ollamaThink: false, ollamaAuto: true,
  scene: { on: true, dir: '', phone: true, pace: 'normal', length: 'auto', base: {}, cats: null, mood: null },
  openaiKey: '', geminiKey: '',
  pictures: { dir: '', inbox: '', site: 'https://perchance.org/ai-character-generator', provider: 'openai', openaiModel: 'gpt-image-2.6-flare', geminiModel: 'gemini-nano-banana-2.1', quality: 'medium', daily: 20 },
  telegram: { token: '', chatId: null, pairCode: '', offset: 0, allowPrivate: true },
  discord: { token: '', ownerId: null, pairCode: '', allowPrivate: true },
  backup: { dir: '', key: '', salt: '', keep: 14, last: '', size: 0, error: '' },
  lock: { hash: '', salt: '', idle: 15 },
  copied: { from: '', at: '' }, // 從卜卜複製設定的紀錄
};
const SECRET = '••••••', isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function openConfig(dir) {
  const file = path.join(dir, 'config.json'); let data = structuredClone(DEFAULTS), isNew = false;
  try { const saved = JSON.parse(fs.readFileSync(file, 'utf8')); for (const [k, v] of Object.entries(saved)) if (k in DEFAULTS) data[k] = isObj(DEFAULTS[k]) ? { ...data[k], ...v } : v; }
  catch (e) { if (e.code === 'ENOENT') isNew = true; else { fs.copyFileSync(file, file + '.broken'); console.error('設定檔讀不懂，已另存為 config.json.broken，改用預設值'); } }
  if (!data.claudeKey && process.env.ANTHROPIC_API_KEY) data.claudeKey = process.env.ANTHROPIC_API_KEY;
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2), { mode: 0o600 }); fs.renameSync(file + '.tmp', file); };
  const hide = (v) => (v ? SECRET : '');
  return {
    isNew, get: () => data,
    set(patch) {
      for (const [k, v] of Object.entries(patch)) {
        if (!(k in DEFAULTS) || v === SECRET) continue;
        if (isObj(DEFAULTS[k])) { for (const [k2, v2] of Object.entries(v || {})) if (k2 in DEFAULTS[k] && v2 !== SECRET) data[k][k2] = typeof v2 === 'string' ? v2.trim() : v2; } else data[k] = typeof v === 'string' ? v.trim() : v;
      }
      save();
    },
    /** 給前端看的版本：金鑰一律遮住 */
    public: () => ({ ...data, backup: undefined, lock: undefined, claudeKey: hide(data.claudeKey), openaiKey: hide(data.openaiKey), geminiKey: hide(data.geminiKey), telegram: { hasToken: !!data.telegram.token, token: hide(data.telegram.token), paired: !!data.telegram.chatId, pairCode: data.telegram.pairCode }, discord: { hasToken: !!data.discord.token, token: hide(data.discord.token), paired: !!data.discord.ownerId, pairCode: data.discord.pairCode } }),
  };
}

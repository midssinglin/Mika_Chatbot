// 第一次啟動時，把旁邊「bubu」資料夾裡的模型、個性、心情規則和 API Key 複製一份過來。只讀不寫，之後兩邊各改各的。
// 手機的 Bot Token 不複製：同一個機器人只能由一個程式接收訊息，共用會互相搶。
import fs from 'node:fs';
import path from 'node:path';
import { UserError, now } from './util.js';
import { LEWD } from './studio.js';
import { rmSync } from './rm.js';
const WHOLE = ['owner', 'general', 'private', 'claudeKey', 'claudeWebSearch', 'ollamaUrl', 'ollamaCtx', 'ollamaThink', 'ollamaAuto', 'openaiKey', 'geminiKey'];
export const siblingOf = (rootDir) => path.join(path.dirname(rootDir), 'bubu', 'data');
const read = (from) => { try { return JSON.parse(fs.readFileSync(path.join(from, 'config.json'), 'utf8')); } catch { return null; } };
export function copySettings({ config, from }) {
  const s = read(from); if (!s) throw new UserError(`找不到卜卜的設定：${from}`);
  const p = Object.fromEntries(WHOLE.filter((k) => s[k] !== undefined && s[k] !== '').map((k) => [k, s[k]]));
  if (s.persona && !LEWD.test(s.persona)) p.persona = s.persona; if (s.secretaryName) p.secretaryName = s.secretaryName;
  if (s.scene) p.scene = Object.fromEntries(['phone', 'pace', 'base', 'cats', 'mood'].filter((k) => k in s.scene).map((k) => [k, s.scene[k]]));
  if (s.pictures) p.pictures = Object.fromEntries(['site', 'provider', 'openaiModel', 'geminiModel', 'quality', 'daily'].filter((k) => k in s.pictures).map((k) => [k, s.pictures[k]]));
  config.set({ ...p, copied: { from, at: now() } }); return { model: (p.private?.model || p.general?.model || '') };
}
/** 語音辨識程式（約 200 MB）也複製一份，不用重新下載 */
export async function copyVoice({ dataDir, from }) {
  const a = path.join(from, 'voice'), b = path.join(dataDir, 'voice'); if (!fs.existsSync(a) || fs.existsSync(b)) return false;
  const tmp = b + '.copying'; rmSync(tmp, { recursive: true, force: true }); await fs.promises.cp(a, tmp, { recursive: true }); fs.renameSync(tmp, b); return true;
}
/** 貼上的 Token 如果正被卜卜使用就擋下來 */
export function usedByBubu(from, kind, token) { const s = read(from); return !!token && s?.[kind]?.token === token; }

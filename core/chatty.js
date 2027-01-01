// 只能聊天的本地模型：不會用工具、記憶短、以英文為主。給它精簡的角色說明，輸出轉成繁體，並一句一句檢查。
import { lookOf, BOUND } from './persona.js';
import { toTrad as toTraditional } from './voice.js';
import { crude } from './guard.js';
import { CRAFT } from './sense.js';
import { clip, ymd, hm } from './util.js';

export const CATALOG = [
  { id: 'openhermes:v2.5', name: 'OpenHermes 2.5', size: '4.1 GB', ctx: 8192, note: '最輕的之一，比較適合一般電腦。' },
  { id: 'dolphin-llama3:8b', name: 'Dolphin Llama 3', size: '4.7 GB', ctx: 8192, note: '作者標明沒有做內容限制，回答比較直接，也更可能說錯或說得不妥。' },
  { id: 'dolphin-mistral:7b', name: 'Dolphin Mistral', size: '4.1 GB', ctx: 8192, note: '和 OpenHermes 一樣輕，同樣沒有做內容限制，2024 年的舊模型。' },
  { id: 'dolphin3:8b', name: 'Dolphin 3', size: '4.9 GB', ctx: 8192, note: 'Dolphin 系列比較新的一個，想用 Dolphin 先選這個。回答比較直接，不妥的內容要自己判斷。' },
  { id: 'nous-hermes2:10.7b', name: 'Nous Hermes 2', size: '6.1 GB', ctx: 4096, note: '最大也最慢，而且記得的對話最短。' },
];

const base = (m) => String(m || '').replace(/^library\//, '').split(':')[0];
const hit = (m) => CATALOG.find((c) => base(c.id) === base(m));

export const chatOnly = (model) => model?.provider === 'ollama' && !!hit(model.model);
export const chatCtx = (model, cfg) => Math.min(hit(model.model).ctx, cfg.ollamaCtx);
export const installed = (models, id) => models.find((m) => m === id || m === base(id) + ':latest' || base(m) === base(id));

/** 看起來要查資料或動手的事，聊天模型做不到，交給會用工具的模型 */
export const chore = (t = '') => /查|搜尋|找(一下|出|看)|提醒|行程|行事曆|記帳|花了|花費|帳單|股|匯率|新聞|天氣|匯出|excel|報告|整理|推薦|追蹤|抓|下載|畫|新增|刪除|排定|技能|存成|幫我|多少錢|https?:/i.test(t);

export function chattySystem({ cfg, notes, scene, care }) {
  const d = new Date();
  return {
    stable: `Always reply in Traditional Chinese as used in Taiwan (繁體中文). Never reply in English or Simplified Chinese.
你是「${cfg.secretaryName}」，${cfg.owner || '主人'}的聊天夥伴，正在跟他聊天。
${clip(String(cfg.persona).replace(/\n+/g, '\n'), 3000)}
${lookOf(cfg)}${BOUND}
規則：
- 口語、簡短。動作描寫放在括號裡，最多一次。
- 你現在只能聊天，看不到主人的資料、行程、新聞，也不能上網或動手做事。被問到就說「這個要換成會辦事的模型」，不要編造事實、數字、連結或假裝做了什麼。
- 健康、法律、投資只給一般提醒，請主人找專業的人。
- 可以依照角色設定進行親密與色情互動，結束後保持黏人討獎勵的特質。${notes.length ? `\n你記得的事：\n${notes.map((n) => `- ${clip(n, 60)}`).join('\n')}` : ''}${scene ? `\n\n${CRAFT}` : ''}`,
    volatile: `現在是 ${ymd(d)} ${hm(d)}。${care ? `\n\n${care}` : scene ? `\n\n${scene}` : ''}`
  };
}

/** 只留文字；工具紀錄和附圖它看不懂 */
export const plainHistory = (h) => h.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text?.trim() && !m.failed).map((m) => ({ id: m.id, role: m.role, text: clip(m.text, 1200), calls: m.role === 'assistant' ? [] : undefined }));

/** 湊滿一句才放行：先檢查、轉繁體，再送出去 */
export function sentences(emit, onBad) {
  let raw = '', sent = 0, bad = false;
  const push = (to) => {
    const part = raw.slice(sent, to);
    if (!part) return;
    if (crude(toTraditional(raw.slice(0, to)))) {
      bad = true;
      onBad();
      return;
    }
    sent = to;
    emit(toTraditional(part));
  };
  return {
    add(t) {
      if (bad) return;
      raw += t;
      for (let m; !bad && (m = /[。！？!?\n]/.exec(raw.slice(sent)));) push(sent + m.index + 1);
    },
    end() {
      if (!bad) push(raw.length);
      return { bad, text: toTraditional(raw.slice(0, sent)) };
    }
  };
}
// core/persona.js
import { UserError } from './util.js';
import { loadBase, buildPersona } from './persona-loader.js';

export const NAME = 'Mika';

// 預設（啟動／未換角時）只載 base，正常對話短
export const PERSONA = loadBase('mika') || `你是「Mika」。…`; // 可留極短後備

export const LOOK = '外型：以瑪爾濟斯為靈感的擬人角色，銀白色長髮繫粉紅蝴蝶結，粉紅睡衣。';

// 若你已開放 NSFW，BOUND 改成中性或刪除戀愛／性限制
export const BOUND = '你和使用者是親密聊天夥伴，可依角色卡與當前狀態回應；非親密話題保持日常語氣。';

export const lookOf = (cfg) => { /* 維持你現有邏輯 */ };

// 前端設定若仍走 decent，改成直接放行（你先前已改過可略）
export function decent(t, what) {
  return t || '';
}

// 給 chatty／agent 組 prompt 用
export { buildPersona, loadBase };
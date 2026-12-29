// 快速回覆：設提醒、切換沉浸對話、畫圖這些事不經過模型，馬上做完。
const tidy = (t) => t.trim().replace(/^(請問|幫我(看|查)?(一下)?|我想(知道|看)|查一下|看一下|查|看)\s*/, '').replace(/[?？!！。~～\s]+$/, '').replace(/(呢|嗎|啊|呀|喔|唷)$/, '');
export async function quickReply({ text, reminders, studio, scene, character }) {
  const c = character?.quick(text); if (c) return { text: c.text, by: '衣櫃' };
  const d = await studio.quick(text.trim()); if (d) return d; const t = tidy(text); if (!t || /\n/.test(text)) return null;
  if (t.length <= 30) { const s = scene.quick(t); if (s) return { text: s, by: '沉浸對話' }; } const r = reminders.quick(t, { seePrivate: true }); return r ? { text: r, by: '提醒' } : null;
}

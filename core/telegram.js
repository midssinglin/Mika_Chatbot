// Telegram：用長輪詢收訊息，電腦不需要對外開放任何連接埠
import { UserError } from './util.js';
import { splitText, newPairCode, COMMANDS } from './phones.js';

export function createTelegram({ config, receive }) {
  let gen = 0, status = { state: 'off' }, abort;
  const api = async (method, body, signal) => {
    const token = config.get().telegram.token;
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(65000)]) : AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
    if (!j.ok) { const e = new UserError(`Telegram：${j.description}`); e.code = j.error_code; throw e; }
    return j.result;
  };
  const send = async (chatId, text) => { for (const part of splitText(text, 3900)) await api('sendMessage', { chat_id: chatId, text: part, link_preview_options: { is_disabled: true } }); };

  async function sendFile(chatId, { name, mime, data }) {
    const gif = mime === 'image/gif', pic = /^image\//.test(mime), f = new FormData(); f.set('chat_id', String(chatId)); f.set(gif ? 'animation' : pic ? 'photo' : 'document', new Blob([data], { type: mime }), name);
    const r = await fetch(`https://api.telegram.org/bot${config.get().telegram.token}/${gif ? 'sendAnimation' : pic ? 'sendPhoto' : 'sendDocument'}`, { method: 'POST', body: f, signal: AbortSignal.timeout(60000) }), j = await r.json().catch(() => ({}));
    if (!j.ok) throw new UserError(`Telegram：${j.description || r.status}`);
  }
  /** 一則可以更新、可以收掉的進度訊息，不會響鈴 */
  function noter(chatId) { let id = null, q = Promise.resolve(); const go = (fn) => (q = q.then(fn, fn).catch(() => {})); return { set: (text) => go(async () => { if (id) await api('editMessageText', { chat_id: chatId, message_id: id, text }); else id = (await api('sendMessage', { chat_id: chatId, text, disable_notification: true })).message_id; }), clear: () => go(async () => { if (id) await api('deleteMessage', { chat_id: chatId, message_id: id }); id = null; }) }; }
  async function audio(v) {
    if (v.duration > 300) throw new UserError('語音最長 5 分鐘，請分段傳'); if (v.file_size > 15e6) throw new UserError('這段語音太大了');
    const f = await api('getFile', { file_id: v.file_id }), r = await fetch(`https://api.telegram.org/file/bot${config.get().telegram.token}/${f.file_path}`, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new UserError('語音下載失敗'); return Buffer.from(await r.arrayBuffer());
  }
  async function photo(msg) {
    const p = msg.photo?.at(-1) || msg.document;
    if (p.file_size > 5e6) throw new UserError('圖片超過 5 MB，請壓縮後再傳');
    const f = await api('getFile', { file_id: p.file_id });
    const r = await fetch(`https://api.telegram.org/file/bot${config.get().telegram.token}/${f.file_path}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new UserError('圖片下載失敗');
    return [{ type: msg.photo ? 'image/jpeg' : msg.document.mime_type, data: Buffer.from(await r.arrayBuffer()).toString('base64') }];
  }
  async function handle(msg) {
    if (msg.chat.type !== 'private') return;
    const id = msg.chat.id, act = () => api('sendChatAction', { chat_id: id, action: 'typing' }).catch(() => {});
    return receive('telegram', { from: id, text: msg.text || msg.caption || '', hasImage: !!msg.photo || /^image\/(jpeg|png|webp|gif)$/.test(msg.document?.mime_type || ''), hasOther: true, voice: msg.voice ? () => audio(msg.voice) : null, note: noter(id), reply: (t) => send(id, t), images: () => photo(msg), sendFile: (f) => sendFile(id, f), typing: () => { act(); const t = setInterval(act, 4500); return () => clearInterval(t); } });
  }
  async function loop(id) {
    let wait = 2000;
    while (id === gen) {
      try {
        if (status.state !== 'on') { const me = await api('getMe'); if (id !== gen) return; status = { state: 'on', username: me.username }; api('setMyCommands', { commands: COMMANDS.map(([command, description]) => ({ command, description })) }).catch(() => {}); }
        const updates = await api('getUpdates', { offset: config.get().telegram.offset || undefined, timeout: 50, allowed_updates: ['message'] }, abort.signal);
        wait = 2000;
        for (const u of updates) {
          if (id !== gen) return;
          config.set({ telegram: { offset: u.update_id + 1 } });
          if (u.message) handle(u.message).catch((e) => console.error('telegram', e.message));
        }
      } catch (e) {
        if (id !== gen) return;
        if (e.code === 401 || e.code === 404) { status = { state: 'error', error: 'Token 不正確，請到 BotFather 重新複製' }; return; }
        if (e.name !== 'TimeoutError') { status = { state: 'error', error: e.code === 409 ? '另一個程式正在使用同一個機器人' : '連線中斷，正在重試' }; await new Promise((r) => setTimeout(r, wait)); wait = Math.min(wait * 2, 60000); }
      }
    }
  }
  return {
    status: () => status, handle,
    restart() {
      gen++; abort?.abort(); abort = new AbortController();
      const tg = config.get().telegram;
      if (!tg.token) { status = { state: 'off' }; return; }
      if (!tg.chatId && !tg.pairCode) config.set({ telegram: { pairCode: newPairCode() } });
      status = { state: 'connecting' }; loop(gen);
    },
    stop() { gen++; abort?.abort(); },
    sendTo: send, push: (text) => send(config.get().telegram.chatId, text),
  };
}

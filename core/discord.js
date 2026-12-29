// Discord：主動連到 Discord 的 Gateway（WebSocket）收私訊，電腦不需要對外開放。只收私訊，不讀伺服器頻道。
import { UserError } from './util.js';
import { splitText, newPairCode } from './phones.js';

const API = 'https://discord.com/api/v10', DIRECT_MESSAGES = 1 << 12;
const FATAL = { 4004: 'Token 不正確，請到 Discord 開發者頁面重新產生', 4010: '連線設定錯誤', 4011: '連線設定錯誤', 4012: '連線版本過舊', 4013: '連線權限設定錯誤', 4014: '機器人缺少必要權限' };

export function createDiscord({ config, receive, Socket = globalThis.WebSocket }) {
  let gen = 0, ws, beat, status = { state: 'off' }, session = null, seq = null, dmChannel = null;
  const api = async (method, path, body, retry = 2) => {
    const r = await fetch(API + path, { method, headers: { authorization: `Bot ${config.get().discord.token}`, 'content-type': 'application/json', 'user-agent': 'DiscordBot (https://github.com/midssinglin/Mika_Chatbot, 0.2)' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
    if (r.status === 429 && retry) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.min(30, j.retry_after || 1) * 1000)); return api(method, path, body, retry - 1); }
    if (!r.ok) { const e = new UserError(`Discord 錯誤 ${r.status}`); e.code = r.status; throw e; }
    return r.status === 204 ? null : r.json().catch(() => null);
  };
  const send = async (channel, text) => { for (const part of splitText(text, 1900)) await api('POST', `/channels/${channel}/messages`, { content: part, flags: 4, allowed_mentions: { parse: [] } }); };

  function noter(channel) { let id = null, q = Promise.resolve(); const go = (fn) => (q = q.then(fn, fn).catch(() => {})); return { set: (text) => go(async () => { const b = { content: text, flags: 4 | 4096, allowed_mentions: { parse: [] } }; if (id) await api('PATCH', `/channels/${channel}/messages/${id}`, { content: text }); else id = (await api('POST', `/channels/${channel}/messages`, b))?.id; }), clear: () => go(async () => { if (id) await api('DELETE', `/channels/${channel}/messages/${id}`); id = null; }) }; }
  const dms = new Map(), sendTo = async (user, text) => { if (!dms.has(user)) dms.set(user, (await api('POST', '/users/@me/channels', { recipient_id: user })).id); await send(dms.get(user), text); };

  async function sendFile(channel, { name, mime, data }) {
    const f = new FormData(); f.set('payload_json', JSON.stringify({ allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: name }] })); f.set('files[0]', new Blob([data], { type: mime }), name);
    const r = await fetch(`${API}/channels/${channel}/messages`, { method: 'POST', headers: { authorization: `Bot ${config.get().discord.token}` }, body: f, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new UserError(`Discord 錯誤 ${r.status}`);
  }
  async function handle(m) {
    if (m.guild_id || m.author?.bot || !m.author) return;
    const vo = (m.attachments || []).find((a) => /^audio\/ogg/.test(a.content_type || '') && a.duration_secs);
    const pics = (m.attachments || []).filter((a) => /^image\/(jpeg|png|webp|gif)/.test(a.content_type || '')), act = () => api('POST', `/channels/${m.channel_id}/typing`).catch(() => {});
    return receive('discord', {
      from: m.author.id, text: m.content || '', hasImage: pics.length > 0, hasOther: !!m.attachments?.length, note: noter(m.channel_id), voice: vo ? async () => { if (vo.duration_secs > 300) throw new UserError('語音最長 5 分鐘，請分段傳'); if (!/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(vo.url)) throw new UserError('語音來源不明'); const r = await fetch(vo.url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new UserError('語音下載失敗'); return Buffer.from(await r.arrayBuffer()); } : null, reply: (t) => send(m.channel_id, t), sendFile: (f) => sendFile(m.channel_id, f),
      typing: () => { act(); const t = setInterval(act, 8000); return () => clearInterval(t); },
      images: () => Promise.all(pics.slice(0, 4).map(async (a) => {
        if (a.size > 5e6) throw new UserError('圖片超過 5 MB，請壓縮後再傳');
        if (!/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(a.url)) throw new UserError('圖片來源不明');
        const r = await fetch(a.url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new UserError('圖片下載失敗');
        return { type: a.content_type.split(';')[0], data: Buffer.from(await r.arrayBuffer()).toString('base64') };
      })),
    });
  }

  function connect(id, wait = 2000) {
    if (id !== gen) return;
    let acked = true, opened = false, closed = false;
    const url = session?.url || 'wss://gateway.discord.gg';
    const sock = (ws = new Socket(`${url}/?v=10&encoding=json`));
    const tx = (op, d) => { if (sock.readyState === 1) sock.send(JSON.stringify({ op, d })); };
    const again = (code) => {
      if (closed) return; closed = true; clearInterval(beat); clearTimeout(beat);
      if (id !== gen) return;
      if (FATAL[code]) { status = { state: 'error', error: FATAL[code] }; return; }
      if (code === 4007 || code === 4009) { session = null; seq = null; }
      status = { ...status, state: 'error', error: '連線中斷，正在重試' };
      setTimeout(() => connect(id, opened ? 2000 : Math.min(wait * 2, 60000)), wait).unref?.();
    };
    sock.addEventListener('close', (e) => again(e.code));
    sock.addEventListener('error', () => { setTimeout(() => again(0), 50); });
    sock.addEventListener('message', (e) => {
      if (id !== gen) return;
      let p; try { p = JSON.parse(e.data); } catch { return; }
      if (p.s != null) seq = p.s;
      if (p.op === 10) {
        const every = p.d.heartbeat_interval;
        const pulse = () => { if (!acked) { sock.close(4900); again(4900); return; } acked = false; tx(1, seq); };
        beat = setTimeout(() => { pulse(); beat = setInterval(pulse, every); }, every * Math.random());
        const token = config.get().discord.token;
        if (session) tx(6, { token, session_id: session.id, seq }); else tx(2, { token, intents: DIRECT_MESSAGES, properties: { os: process.platform, browser: 'mikachat', device: 'mikachat' } });
      } else if (p.op === 11) acked = true;
      else if (p.op === 1) tx(1, seq);
      else if (p.op === 7) { sock.close(4901); again(4901); }
      else if (p.op === 9) { if (!p.d) { session = null; seq = null; } sock.close(4902); wait = 5000; again(4902); }
      else if (p.op === 0 && p.t === 'READY') { opened = true; session = { id: p.d.session_id, url: p.d.resume_gateway_url }; status = { state: 'on', username: p.d.user.username, invite: `https://discord.com/oauth2/authorize?client_id=${p.d.application.id}&scope=bot&permissions=0` }; }
      else if (p.op === 0 && p.t === 'RESUMED') { opened = true; status = { ...status, state: 'on', error: undefined }; }
      else if (p.op === 0 && p.t === 'MESSAGE_CREATE') handle(p.d).catch((er) => console.error('discord', er.message));
    });
  }
  const shut = () => { gen++; clearTimeout(beat); clearInterval(beat); try { ws?.close(1000); } catch { /* 已經關了 */ } ws = null; session = null; seq = null; dmChannel = null; };
  return {
    status: () => status, handle,
    restart() {
      shut(); const c = config.get().discord;
      if (!c.token) { status = { state: 'off' }; return; }
      if (!Socket) { status = { state: 'error', error: 'Node.js 版本太舊，沒有 WebSocket' }; return; }
      if (!c.ownerId && !c.pairCode) config.set({ discord: { pairCode: newPairCode() } });
      status = { state: 'connecting' }; connect(gen);
    },
    stop: shut, sendTo,
    async push(text) { dmChannel ||= (await api('POST', '/users/@me/channels', { recipient_id: config.get().discord.ownerId })).id; await send(dmChannel, text); },
  };
}

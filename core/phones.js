// 手機入口的共用邏輯：配對、指令、對話、推播。各家只要負責收發。
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import { UserError, clip, now } from './util.js';
import { createTelegram } from './telegram.js';
import { createDiscord } from './discord.js';
import { createRemote } from './remote.js';

export const PHONE = { telegram: 'Telegram', discord: 'Discord' };
export const splitText = (t, n) => { const out = []; while (t.length > n) { let i = t.lastIndexOf('\n', n); if (i < n / 2) i = n; out.push(t.slice(0, i)); t = t.slice(i).replace(/^\n/, ''); } if (t.trim()) out.push(t); return out; };
export const plain = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, a, u) => (u.length > 160 ? a : `${a}\n${u}`)).replace(/^#{1,4}\s+/gm, '').replace(/^\s*[-*]\s+/gm, '・');
export const newPairCode = () => String(randomInt(100000, 1000000));

/** 等待時的進度訊息：超過幾秒才出現，隨步驟更新，答案出來就收掉 */
export function createProgress(note, name, { after = 2500, every = 1300 } = {}) {
  if (!note) return { on() {}, async end() {} };
  const t0 = Date.now(), steps = []; let shown = '', writing = false, stopped = false;
  const text = () => `${name}正在處理${Date.now() - t0 > 30000 ? '，這題比較久' : ''}（傳 /stop 可以停）${steps.slice(-6).map((s) => `\n${s.error ? '✕' : s.done ? '✓' : '…'} ${s.title}${s.detail ? `：${clip(s.detail.replace(/\s+/g, ' '), 40)}` : ''}`).join('')}${writing ? '\n… 寫回覆' : ''}`;
  const paint = () => { if (stopped || Date.now() - t0 < after) return; const t = text(); if (t !== shown) { shown = t; note.set(t); } }, timer = setInterval(paint, every); timer.unref?.();
  return {
    on(e) { if (e.type === 'step') { const o = steps.find((s) => s.id === e.id); if (o) { if (e.done) o.done = true; if (e.error) o.error = true; } else steps.push({ id: e.id, title: e.title, detail: e.detail, done: e.done }); } else if (e.type === 'text') writing = true; else if (e.type === 'flush') writing = false; },
    async end() { stopped = true; clearInterval(timer); if (shown) await note.clear(); },
  };
}
const HELP = () => `我在！直接跟我說話就行，也可以傳語音和照片。這裡會接著你在電腦上聊到一半的話題。

試試看：
・陪我聊聊今天的事
・10 分鐘後提醒我關火
・心情怎麼樣
・結束沉浸模式

/look 換角色、換造型
/mood 看我現在的心情
/remind 看提醒（收到提醒後回「10 分鐘後再提醒」可以延後）
/chats 接別段對話
/new 開新對話
/settings 更改設定、換模型
/stop 停止目前的回答`;
export const COMMANDS = [['look', '換角色、換造型'], ['mood', '看現在的心情'], ['remind', '看提醒'], ['chats', '接別段對話'], ['new', '開新對話'], ['settings', '更改設定'], ['model', '換模型'], ['stop', '停止目前的回答'], ['help', '可以做什麼']];

export function createPhones({ config, agent, registry, db, files, reminders, voice, scene, character }) {
  const tries = new Map(), remote = createRemote({ config, db, scene, agent });
  const recent = (c) => db.all(`SELECT id, title FROM threads WHERE app='home' AND channel<>'job' AND title IS NOT NULL AND (private=0 OR ?) ORDER BY updated DESC, id DESC LIMIT 8`, c.allowPrivate ? 1 : 0);
  /** from：對方帳號；reply(文字)；typing() 開始顯示輸入中並回傳停止函式；images()、voice() 需要時才下載；note：可更新的進度訊息 */
  async function receive(kind, m) {
    const { from, hasImage, hasOther, reply, typing, images, sendFile, note } = m; let text = (m.text || '').trim();
    const c = config.get()[kind], owner = c.ownerId ?? c.chatId;
    if (!owner) {
      const n = (tries.get(kind + from) || 0) + 1; tries.set(kind + from, n);
      if (n > 10) return; // 猜太多次就不再理會
      if (c.pairCode && text.replace(/^\/start\s*/, '') === c.pairCode) {
        config.set({ [kind]: { [kind === 'telegram' ? 'chatId' : 'ownerId']: from, pairCode: '' } }); tries.clear();
        return reply(`配對成功！我是${config.get().secretaryName}，以後傳訊息我都會第一個衝過來！\n\n${HELP()}`);
      }
      return reply('請輸入電腦上「Mika_Chatbot → 設定 → 手機對話」顯示的配對碼。');
    }
    if (from !== owner) return; // 陌生人：完全不回應
    if (/^\/(start|help)\b/.test(text)) return reply(HELP());
    { const s = await remote(text); if (s) return reply(s); }
    if (/^\/stop\b/.test(text)) { const t = agent.current(); if (t && agent.isRunning(t.id)) { agent.stop(t.id); return; } return reply('現在沒有在跑的回答。'); }
    if (/^\/remind\b/.test(text)) return reply(reminders.list(c.allowPrivate));
    if (character && text) { const c = character.quick(text); if (c) { await reply(c.text); const f = c.swapped && character.card(); if (f) try { await sendFile({ name: `look.${f.ext}`, mime: f.mime, data: fs.readFileSync(f.path) }); } catch (e) { console.error(`${kind} 造型圖`, e.message); } return; } }
    if (/^\/mood\b/.test(text)) { const x = scene.status(); return reply(x.on ? `現在是「${x.state}」。\n${Object.entries(x.names).map(([k, n]) => `${n} ${x.meters[k]}`).join('\n')}` : '沉浸對話沒有開。說「開啟沉浸模式」就會開始。'); }
    if (/^\/new\b/.test(text)) { agent.newThread('home', kind); return reply('好，新的一局！要我做什麼？'); }
    if (/^\/chats\b/.test(text)) { const l = recent(c); return reply(l.length ? `最近的對話，點一下就接著聊：\n\n${l.map((x, i) => `/c${x.id} ${x.title}${i ? '' : '（目前這段）'}`).join('\n')}` : '還沒有對話。'); }
    const pick = text.match(/^\/c(\d+)$/);
    if (pick) { const x = recent(c).find((y) => y.id === +pick[1]); if (!x) return reply('找不到這段對話，傳 /chats 再看一次。'); db.run('UPDATE threads SET updated=? WHERE id=?', now(), x.id); return reply(`好，接著聊「${x.title}」。`); }
    if (!text && !hasImage && !m.voice) return reply(hasOther ? '這個我還看不懂，文字、語音和圖片我就很行。' : '咦，是空白的耶，再傳一次給我？');
    { const q = agent.current(), a = q && agent.asks(q.id)[0]; if (a && text) { const yes = /^(可以|好了?|好的|允許|同意|行|ok|yes|y|嗯|完成了?|處理好了)[。!！~]*$/i.test(text), no = /^(不要|不可以|不行|不好|不同意|取消|no|n|先不要)[。!！~]*$/i.test(text); if (!yes && !no) return reply(`我正在等你回答：\n${a.text}\n\n回「${a.kind === 'wait' ? '好了' : '可以'}」或「不要」。要整個停掉就傳 /stop。`); agent.answer(a.id, yes); return reply(yes ? '好，繼續。' : '好，這一步不做。'); } }
    const stop = typing(); let prog;
    try {
      if (m.voice) { const said = await voice.transcribe(await m.voice()); if (!said) return await reply('我沒有聽到說話的聲音，再錄一次好嗎？'); text = text ? `${text}\n${said}` : said; await reply(`我聽到的是：「${said}」`); }
      const pics = hasImage ? await images() : [];
      // 和電腦接同一段；前一句還在回答就先等它說完
      let t = agent.current(); for (let i = 0; t && agent.isRunning(t.id) && i < 600; i++) { await new Promise((ok) => setTimeout(ok, 500)); t = agent.current(); }
      prog = createProgress(note, config.get().secretaryName + ' ');
      const r = await agent.run({ app: 'home', threadId: t?.id, text, images: pics, channel: kind, onEvent: (e) => { prog.on(e); if (e.type === 'ask') reply(`${e.text}\n\n回「${e.kind === 'wait' ? '好了' : '可以'}」或「不要」。`).catch(() => {}); } });
      await prog.end(); const src = r.sources.slice(0, 5).map((s) => `・${clip(s.title, 40)} ${s.url}`).join('\n');
      await reply(plain(r.text) + (src ? `\n\n來源\n${src}` : ''));
      const pic = r.scene?.pic && scene?.get(r.scene.pic); if (pic) try { if (pic.size > 8e6) throw new Error('圖片超過 8 MB'); await sendFile({ name: `mika.${pic.ext}`, mime: pic.mime, data: fs.readFileSync(pic.path) }); } catch (e) { console.error(`${kind} 情境圖片`, e.message); }
      for (const x of r.files) { try { const f = files.get(x.id); if (f.size > 8e6) throw new UserError('檔案太大'); await sendFile({ name: f.name, mime: f.mime.split(';')[0], data: fs.readFileSync(f.path) }); } catch (e) { console.error(kind, e.message); await reply(`「${x.name}」傳不過去，${'請到電腦的「檔案」頁下載。'}`); } }
    } catch (e) { await prog?.end(); await reply(e instanceof UserError ? e.message : '處理時出了問題，沒有完成。請回電腦看一下。'); if (!(e instanceof UserError)) console.error(kind, e); }
    finally { stop(); }
  }
  const lines = { telegram: createTelegram({ config, receive }), discord: createDiscord({ config, receive }) };
  return {
    ...lines, receive,
    status: () => Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, v.status()])),
    restartAll: () => Object.values(lines).forEach((x) => x.restart()),
    stop: () => Object.values(lines).forEach((x) => x.stop()),
    sendTo: (kind, to, text) => lines[kind].sendTo(to, plain(text)),
    paired: () => Object.keys(lines).filter((k) => { const c = config.get()[k]; return c.token && (c.chatId ?? c.ownerId); }),
    /** 推播到每個已配對的入口；text(allowPrivate) 依各入口的權限決定內容 */
    async push(text) { for (const k of this.paired()) { const t = await text(config.get()[k].allowPrivate); if (t) await lines[k].push(plain(t)).catch((e) => console.error(k, e.message)); } },
  };
}

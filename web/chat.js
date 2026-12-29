import { h, sec, api, toast, btn, act, markdown, link, show, ago, readText, pickFile, fileCard } from './ui.js';
import { toneOf, HEAD_OF } from './tone.js';
import { mascot } from './mascot.js';
import { moodBar, sceneCard } from './scene.js';
import { isPdf, readPdf } from './pdf.js';

const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 無痕模式 */ } } };

async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 1568 / Math.max(img.width, img.height));
  const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.88).split(',')[1], name: file.name };
}

export function createChat(root, { state, reload, go }) {
  let threadId = null, busy = null, files = [], seq = 0, seen = 0, next = false;
  const face = h('span.face'), who = h('b'), sub = h('small'), msgs = h('div.msgs', { 'aria-live': 'polite' }), chips = h('div.files'), model = h('select', { 'aria-label': '選擇模型' });
  const input = h('textarea', { placeholder: `跟${sec()}說話，或把檔案拖進來`, 'aria-label': '訊息', rows: 2 }), sendBtn = h('button.btn.primary', { type: 'button', onClick: () => (busy ? api('/api/chat/stop', { id: busy.id }) : send()) }, '送出');
  const moods = moodBar(), sceneBtn = h('button.btn.quiet', { type: 'button', title: '心情會隨對話變化，並傳你準備的圖片', onClick: act(async () => { const on = !state().config.scene?.on; await api('/api/scene', { on }); await reload(); paintScene(); toast(on ? '沉浸對話開始' : '沉浸對話結束'); if (location.hash === '#settings') go('settings'); }) }, '沉浸');
  const paintScene = () => { const s = state().config.scene; sceneBtn.hidden = !s; sceneBtn.classList.toggle('on', !!s?.on); sceneBtn.setAttribute('aria-pressed', !!s?.on); moods.load(!!s?.on); };
  root.append(h('div.chat-head', face, h('div.who', who, sub), btn('新對話', () => open(null), 'quiet'), btn('紀錄', history, 'quiet')), msgs,
    h('div.composer', h('div.box', chips, input, h('div.tools', btn('附檔', async () => { const f = await pickFile('image/*,.pdf,.csv,.txt,.md,.json,.xml'); if (f) await addFile(f); }, 'quiet'), sceneBtn, model, h('span.push'), sendBtn))));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(200, input.scrollHeight) + 'px'; });
  input.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); f.forEach((x) => act(addFile)(x)); } });
  for (const ev of ['dragover', 'dragleave', 'drop']) root.addEventListener(ev, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); root.classList.toggle('drop', ev === 'dragover'); if (ev === 'drop') [...e.dataTransfer.files].forEach((x) => addFile(x).catch((er) => toast(er.message, true))); });
  model.addEventListener('change', () => store.set('model', model.value));

  const paintHead = () => { who.textContent = state().config.secretaryName; sub.textContent = ''; input.placeholder = `跟${sec()}說話，或把檔案拖進來`; };
  const mood = (m) => { face.innerHTML = mascot(m); }, tell = (type, o = {}) => dispatchEvent(new CustomEvent('mika', { detail: { type, ...o } }));
  function paintModels() {
    const s = state(), opts = [['', '自動選模型']];
    for (const m of s.models.claude) opts.push([`claude|${m.id}`, m.label.replace(/（.*/, '')]);
    for (const m of s.models.ollama) opts.push([`ollama|${m.id}`, m.label + (m.chat ? '（只能聊天）' : m.local ? '（本地）' : '（雲端）')]);
    model.replaceChildren(...opts.map(([v, l]) => h('option', { value: v }, l))); const saved = store.get('model'); model.value = opts.some((o) => o[0] === saved) ? saved : '';
  }
  const bottom = (force) => { if (force || msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 140) msgs.scrollTop = msgs.scrollHeight; };

  function welcome() {
    const ready = state().ready, go1 = (t) => h('button.btn', { type: 'button', onClick: () => { input.value = t; send(); } }, t);
    msgs.replaceChildren(h('div.start', h('b', ready ? '你來啦！今天過得怎麼樣？' : '……我還沒接上模型'), ready ? h('div.row', ['跟我說說你今天在忙什麼', '陪我玩猜謎', '心情怎麼樣'].map(go1)) : h('div', '設定一個 AI 模型就能聊天。', h('div', { style: 'margin-top:12px' }, btn('去設定模型', () => go('settings'), 'primary')))));
  }
  const userBubble = (m) => h('div.msg.me', (m.images || []).map((src) => h('img', { src, alt: '附圖' })), m.text, m.via ? h('small.via', '手機傳來') : null);
  const srcList = (list) => (list?.length ? h('div.src', h('b', '來源'), list.map((s) => link(s.url, s.title))) : null);
  const stepRow = (title, detail) => { const icon = h('span', h('span.spin')); return { icon, el: h('div', icon, h('span', { class: 'nowrap' }, title), h('span.d', detail || '')) }; };

  /** 打開一段舊對話，或 null 開新的。正在回答的那段會在背景繼續做完 */
  async function open(tid) {
    const me = ++seq; busy = null; next = false; sendBtn.textContent = '送出'; threadId = null;
    let t = null; if (tid) { t = await api('/api/thread?id=' + tid); if (me !== seq) return; threadId = t.id; } store.set('thread', threadId || ''); store.set('threadAt', new Date().toISOString()); seen = Math.max(0, ...(t?.messages || []).filter((m) => m.via).map((m) => m.id));
    mood('idle'); paintHead(); paintModels(); msgs.replaceChildren(); if (!t) { welcome(); return; }
    const titles = {}, errs = {}; for (const m of t.messages) for (const r of m.results || []) errs[r.id] = r.error;
    let folded = !t.summary;
    for (const m of t.messages) {
      if (!folded && m.id > t.summary_upto) { folded = true; msgs.append(h('details.memo', h('summary', `以上內容已整理成備忘，${sec()}會照著接下去`), markdown(t.summary))); }
      if (m.role === 'user') msgs.append(userBubble(m));
      else if (m.role === 'assistant') { if (m.text) msgs.append(h('div.msg' + (m.failed ? '.fail' : ''), markdown(m.text), srcList(m.sources))); for (const f of m.files || []) msgs.append(fileCard(f)); if (m.scene?.pic) msgs.append(sceneCard(m.scene, () => me === seq && bottom())); if (m.calls?.length) msgs.append(h('div.steps', m.calls.map((c) => h('div', h('span', errs[c.id] ? '✕' : '✓'), h('span.nowrap', toolName(c.name)), h('span.d', Object.values(c.args || {}).join('，').replace(/\s+/g, ' ').slice(0, 80)))))); }
    }
    if (t.running) { const w = h('div.steps', h('div', h('span', h('span.spin')), h('span', '還在處理，好了會自動出現'))); msgs.append(w); mood('think'); (async () => { while (me === seq) { await new Promise((ok) => setTimeout(ok, 1500)); if (me !== seq || busy) return; const n = await api('/api/thread?id=' + t.id, undefined, false, { idle: true }).catch(() => null); if (n && !n.running) { if (me === seq && !busy) open(t.id); return; } } })(); }
    bottom(true);
  }
  const toolName = (n) => ({ remember: '記下來', forget: '忘掉', draw: '畫圖', remind_me: '設提醒', list_reminders: '看提醒', cancel_reminder: '取消提醒', look_up: '上網查證', search_chats: '翻舊對話', read_chat: '讀舊對話', make_file: '產生檔案' }[n] || n);

  async function addFile(f) {
    if (/^image\//.test(f.type)) files.push(await shrink(f).catch(() => { throw new Error('這張圖片打不開，請改用 JPG 或 PNG'); }));
    else if (isPdf(f)) {
      const d = await readPdf(f);
      try {
        if (d.scanned) { files.push(...await d.images(4)); toast(d.total > 4 ? '這是掃描檔，先附上前 4 頁的圖片' : '這是掃描檔，已轉成圖片'); }
        else { const s = state(), cloud = model.value ? model.value.startsWith('claude') : !!s.config.claudeKey && s.config.general.provider === 'claude', max = cloud ? 60000 : 9000; if (d.text.length > max) toast(`內容比較長，${cloud ? '' : '本地模型'}一次先看前 ${max.toLocaleString()} 字`); files.push({ name: f.name, text: d.text.slice(0, max) }); }
      } finally { d.close(); }
    }
    else if (/\.(csv|txt|md|json|xml|log)$/i.test(f.name)) { const t = await readText(f); if (t.length > 60000) throw new Error('檔案太長了，請分成小一點的檔案。'); files.push({ name: f.name, text: t }); }
    else throw new Error('目前支援圖片、PDF、CSV 和文字檔');
    paintFiles();
  }
  function paintFiles() { chips.replaceChildren(...files.map((f, i) => h('span.chip', f.name, ' ', h('button.btn.quiet', { type: 'button', 'aria-label': `移除 ${f.name}`, style: 'padding:0 4px', onClick: () => { files.splice(i, 1); paintFiles(); } }, '×')))); }


  async function send(textIn) {
    const typed = (textIn ?? input.value).trim(), att = files; if (busy && textIn === undefined && typed) { next = true; sub.textContent = '說完就送出你這句'; return null; } if ((!typed && !att.length) || busy) return null;
    const images = att.filter((f) => f.data), text = [typed, ...att.filter((f) => f.text).map((f) => `【附件 ${f.name}】\n${f.text}`)].filter(Boolean).join('\n\n');
    if (!threadId) msgs.replaceChildren();
    msgs.append(userBubble({ text: typed || (images.length ? '' : att.map((f) => f.name).join('、')), images: images.map((i) => `data:${i.type};base64,${i.data}`) }));
    if (textIn === undefined) { input.value = ''; input.style.height = 'auto'; } files = []; paintFiles(); mood('think'); tell('user', { text: typed });
    const me = seq, mine = { id: threadId }, [provider, id] = model.value.split('|'); busy = mine; sendBtn.textContent = '停止'; let quick = false, fail = '', all = '';
    let cur = null, buf = '', steps = null, spoke = 0; const rows = {}, made = [], wait = h('div.steps', h('div', h('span', h('span.spin')), h('span', '正在想'))); msgs.append(wait); bottom(true);
    const on = (e) => {
      if (e.type === 'text') all += e.text; if (e.type === 'flush') all = '';
      if (e.type === 'start') { mine.id = e.threadId; quick = !!e.quick; if (me === seq) { threadId = e.threadId; store.set('thread', threadId); } sub.textContent = e.quick ? e.model : `${e.model}${e.local ? '，本地模型' : '，雲端模型'}`; }
      if (me !== seq) return;
      if (e.type === 'text') { wait.remove(); if (!cur) { cur = h('div.msg'); msgs.append(cur); buf = ''; spoke = 0; steps = null; } buf += e.text; tell('stream'); for (let m; (m = /[。！？!?～…]+[」』）)]*|\n+/.exec(buf.slice(spoke))) && spoke + m.index + m[0].length <= buf.length;) { const line = buf.slice(spoke, spoke + m.index + m[0].length); spoke += line.length; if (line.trim()) tell('line', { text: line }); } cur.replaceChildren(markdown(buf.replace(/<think>[\s\S]*?(<\/think>|$)/g, ''))); }
      if (e.type === 'flush') cur = null;
      if (e.type === 'mood') moods.paint(e); if (e.type === 'file') made.push(e.file); if (e.type === 'scene') { moods.paint(e); if (e.pic) { made.scene = e; tell('pic', { pic: e }); } }
      if (e.type === 'step') { if (!e.done && !rows[e.id]) tell('step', { title: e.title }); wait.remove(); if (rows[e.id]) { rows[e.id].icon.replaceChildren(e.error ? '✕' : '✓'); if (e.error) rows[e.id].el.append(h('span.bad', e.error)); } else { cur = null; if (!steps || steps !== msgs.lastElementChild) { steps = h('div.steps'); msgs.append(steps); } rows[e.id] = stepRow(e.title, e.detail); if (e.done) rows[e.id].icon.replaceChildren('✓'); steps.append(rows[e.id].el); } }
      if (e.type === 'done') { mood(HEAD_OF[toneOf(buf)]); tell('done', { text: buf }); for (const f of made) msgs.append(fileCard(f)); if (made.scene) msgs.append(sceneCard(made.scene, () => me === seq && bottom(true))); if (e.quick && /沉浸/.test(typed)) reload().then(paintScene); setTimeout(() => me === seq && !busy && mood('idle'), 6000); if (cur && e.sources?.length) cur.append(srcList(e.sources)); }
      if (e.type === 'stopped') { mood('idle'); tell('stop'); msgs.append(h('p.muted', '已停止')); }
      if (e.type === 'error') throw new Error(e.message);
      bottom();
    };
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mikachat': '1' }, body: JSON.stringify({ threadId, text, images: images.map(({ type, data }) => ({ type, data })), choice: provider ? { provider, model: id } : undefined }) });
      if (r.status === 401) dispatchEvent(new Event('mikachat-locked'));
      if (!r.headers.get('content-type')?.includes('event-stream')) throw new Error((await r.json()).error || '沒有送出成功');
      const rd = r.body.getReader(), dec = new TextDecoder(); let b = '';
      for (;;) { const { done, value } = await rd.read(); if (done) break; b += dec.decode(value, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 2); if (l.startsWith('data:')) on(JSON.parse(l.slice(5))); } }
    } catch (e) { fail = e.message === 'Failed to fetch' ? '連不上 Mika_Chatbot，請確認它還在執行。' : e.message; if (me === seq) { mood('worry'); tell('fail', { text: fail }); msgs.append(h('div.msg.fail', fail)); } else toast(fail, true); }
    finally { wait.remove(); if (busy === mine) { busy = null; sendBtn.textContent = '送出'; } if (me === seq) { bottom(true); const go = next && !fail; next = false; if (go) setTimeout(() => { if (!busy) send(); }, 400); } else if (!fail) toast('剛才那題答好了，在「紀錄」裡'); }
    return { text: all, fail };
  }

  async function history() {
    const list = await api('/api/threads?app=all');
    const hits = h('div'), box = h('input', { type: 'search', placeholder: '搜尋所有對話', 'aria-label': '搜尋所有對話' }); let timer, turn = 0;
    const jump = (x) => { d.close(); open(x.thread_id).catch((e) => toast(e.message, true)); };
    const find = async () => { const q = box.value.trim(), me = ++turn; if (!q) { hits.replaceChildren(); all.hidden = false; return; } const r = await api('/api/chats/search?q=' + encodeURIComponent(q)); if (me !== turn) return; all.hidden = true; hits.replaceChildren(r.length ? h('ul.list', r.map((x) => h('li', h('div.grow', h('a', { href: '#', onClick: (e) => { e.preventDefault(); jump(x); } }, x.title || '對話'), h('div.small.muted', ago(x.date)), x.hits.length ? x.hits.map((y) => h('div.small', `${y.who === '主人' ? '你' : `${sec()}`}：${y.text}`)) : x.note ? h('div.small', x.note) : null)))) : h('p.muted', '找不到，換個關鍵詞試試。')); };
    box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => find().catch((e) => toast(e.message, true)), 250); });
    const all = h('div', list.length ? h('ul.list', list.map((t) => { const li = h('li', h('div.grow', h('a', { href: '#', onClick: (e) => { e.preventDefault(); d.close(); open(t.id).catch((er) => toast(er.message, true)); } }, t.title), h('div.small.muted', ago(t.updated), t.channel === 'telegram' || t.channel === 'discord' ? '，來自手機' : '')), btn('刪除', async () => { await api('/api/thread/delete', { id: t.id }); li.remove(); if (t.id === threadId) open(null); }, 'quiet danger')); return li; })) : h('p.muted', '還沒有對話。'));
    const d = show('對話紀錄', h('div', { style: 'margin-bottom:10px' }, box), hits, all);
  }
  /** 開啟 Mika_Chatbot 時接回上次那段對話；已經刪掉就開新的 */
  async function start() { paintScene(); const c = state().chat, last = c && c.updated > (store.get('threadAt') || '') ? c.id : Number(store.get('thread')); try { await open(last || null); } catch { await open(null); } }
  /** 定時比對：手機在同一段對話說了話就更新畫面；手機開了別段就提示 */
  function sync() {
    const c = state().chat; if (!c || busy || c.phone <= seen) return;
    if (c.id === threadId) { seen = c.phone; open(c.id).catch(() => {}); return; }
    if (c.updated > (store.get('threadAt') || '') && !msgs.querySelector('.from-phone')) { msgs.append(h('div.note.from-phone', `手機上正在聊「${c.title || '新的對話'}」`, btn('接著聊', () => open(c.id).catch((e) => toast(e.message, true))))); bottom(true); }
  }
  return {
    moodEl: moods.el, open, start, sync, down: () => bottom(true), send, say: send, attach: addFile, get busy() { return !!busy; }, ask: (t) => { input.value = t; input.focus(); },
    fresh: () => { if (!busy) open(null); },
    repaint: () => { paintHead(); mood('idle'); paintScene(); paintModels(); if (!threadId && !busy) welcome(); },
  };
}

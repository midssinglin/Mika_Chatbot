import * as ui from './ui.js';
import { createChat } from './chat.js';
import { mascot, setVer } from './mascot.js';
import { createPet } from './pet.js';
import { inbox, files } from './home.js';
import { settings, jobs, memories } from './settings.js';
import { studio } from './studio.js';
import { character, prepare } from './character.js';
import { roomArt, partOf } from './room.js';
const { h, api, toast, btn } = ui, $ = (id) => document.getElementById(id), PAGES = { character: ['換角色', character], settings: ['設定', settings], jobs: ['提醒與任務', jobs], memories: ['記得的事', memories], studio: ['畫圖', studio], files: ['檔案', files], inbox: ['收件匣', inbox] };
let S, chat, pet, page = '', turn = 0, sky = '';
/** 剛更新、程式還沒重新啟動時，舊的後端不認得衣櫃；先用原本的造型，才進得了設定頁按重新啟動 */
const whole = (s) => { if (!s.character?.art) s.character = { ver: 0, ...s.character, art: { id: 'base', kind: 'mika', set: 'base' } }; return s; };
const reload = async () => { S = whole(await api('/api/state')); ui.setSec(S.config.secretaryName); setVer(S.character.ver); paint(); };
const go = (p) => { if (location.hash.slice(1) === p) render(p); else location.hash = p; };

function paintRoom() { const own = S.character.background, k = own ? `own${S.character.ver}` : partOf(); if (k === sky) return; sky = k; $('room').replaceChildren(own ? h('img', { src: `/mika/background.webp?v=${S.character.ver}`, alt: '' }) : h('div', { svg: roomArt() })); }
function paint() {
  const vn = S.config.stage.layout !== 'side'; document.body.classList.toggle('vn', vn); document.body.classList.toggle('side', !vn); paintRoom(); document.querySelector('link[rel=icon]').href = `/mika/icon.png?v=${S.character.ver}`; const more = h('details.more', h('summary.btn', '更多', S.unread ? h('i', S.unread) : null), h('div', ['jobs', 'memories', 'inbox', 'studio', 'files'].map((id) => btn(id === 'inbox' && S.unread ? `收件匣（${S.unread}）` : PAGES[id][0], () => go(id), 'quiet')), S.safety.lock.enabled ? btn('上鎖', () => api('/api/lock/close', {}).then(lockScreen), 'quiet') : null));
  $('hud').replaceChildren(chat.moodEl, h('nav', { 'aria-label': '功能' }, btn(vn ? '對話放右邊' : '對話放下面', async () => { await api('/api/config', { stage: { layout: vn ? 'side' : 'vn' } }); await reload(); pet?.fit(); chat.down(); }), btn('換角色', () => go('character')), btn('設定', () => go('settings')), more));
}
async function render(p) {
  const me = ++turn; page = PAGES[p] ? p : ''; $('sheet').hidden = !page; document.body.classList.toggle('reading', !!page); document.title = page ? `${PAGES[page][0]}｜${S.config.secretaryName}` : S.config.secretaryName; if (!page) return pet?.fit();
  const root = h('div'), ctx = { ui, get pet() { return pet; }, room: true, state: S, latest: () => S, go, reload, chat, restage, refresh: () => me === turn && render(p) }, y = $('page').dataset.p === p ? $('sheet').scrollTop : 0; try { await PAGES[page][1](root, ctx); } catch (e) { root.append(h('div.note', h('b', '這個畫面載入失敗：'), e.message)); console.error(e); } if (me !== turn) return; $('page').dataset.p = p; $('page').replaceChildren(root); $('sheet').scrollTop = y;
}
/** 換了角色：重新載入圖片和名字 */
async function restage(fresh = true) { await reload(); pet?.close(); pet = createPet({ go, chat, character: S.character, fresh }); chat.repaint(); }
/** 情境圖放上舞台，像遊戲的事件圖；按一下收起來 */
function showPic(s) { const el = $('cg'); el.replaceChildren(h('button', { type: 'button', 'aria-label': '收起圖片', onClick: () => { el.hidden = true; } }, h('img', { src: `/api/scene/pic?id=${s.pic}`, alt: s.cat || '', onError: () => { el.hidden = true; } }))); el.hidden = false; }

async function begin() {
  S = whole(await api('/api/state')); ui.setSec(S.config.secretaryName); setVer(S.character.ver); chat = createChat($('chat'), { state: () => S, reload, go }); paint(); pet = createPet({ go, chat, character: S.character });
  $('chat').addEventListener('click', (e) => { if (e.target.closest('.face') && !pet.pref.on) pet.set({ on: true }); }); $('sheet-x').onclick = () => go(''); $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) go(''); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { if (!$('cg').hidden) $('cg').hidden = true; else if (page) go(''); } }); addEventListener('mika', (e) => { if (e.detail.type === 'pic') showPic(e.detail.pic); if (e.detail.type === 'user') $('cg').hidden = true; });
  // 選完或點到別處，「更多」就收起來
  addEventListener('click', (e) => { for (const d of document.querySelectorAll('details.more[open]')) if (!e.target.closest?.('summary') && (!d.contains(e.target) || e.target.closest('button'))) d.open = false; });
  addEventListener('hashchange', () => render(decodeURIComponent(location.hash.slice(1)))); await render(decodeURIComponent(location.hash.slice(1))); chat.start(); setTimeout(() => prepare(() => document.hidden || !!page).catch(() => {}), 9000); // 有空時先把還沒做的頭像做好，手機才換得到
  setInterval(async () => { if (document.hidden) return; try { const n = whole(await api('/api/state', undefined, false, { idle: true })), d = n.unread !== S.unread || ['telegram', 'discord'].some((k) => n.phones[k].state !== S.phones[k].state || n.config[k].paired !== S.config[k].paired); if (n.remind && n.remind.id !== S.remind?.id) { pet?.remind(n.remind); if (!pet?.pref.on) toast(`提醒：${n.remind.body}`); } else if (n.unread > S.unread) pet?.news(n.unread); const worn = n.character.ver !== S.character.ver; S = n; if (worn) await restage(); chat.sync(); paintRoom(); if (d) { paint(); if (page === 'settings' && !$('page').contains(document.activeElement)) render('settings'); } } catch { /* 下次再試 */ } }, 10000);
  let last = Date.now(); const touch = () => { if (S.safety.lock.enabled && Date.now() - last > 60e3) { last = Date.now(); api('/api/lock/touch', {}).catch(() => {}); } }; for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, touch, { passive: true });
}
let shut = false;
function lockScreen() {
  if (shut) return; shut = true; pet?.close(); for (const d of document.querySelectorAll('dialog')) d.remove(); document.title = '已上鎖'; const pw = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': '密碼', required: true }), msg = h('p.small.bad', { role: 'alert' }), face = h('div.face'); face.innerHTML = mascot('idle', true); const ok = h('button.btn.primary', { type: 'submit' }, '解鎖');
  document.body.className = ''; document.body.replaceChildren(h('main.locked', face, h('h1', `${ui.sec()}在門口守著`), h('p.muted', '輸入密碼才能進來。'), h('form', { onSubmit: async (e) => { e.preventDefault(); ok.disabled = true; msg.textContent = ''; try { await api('/api/lock/open', { password: pw.value }); location.reload(); } catch (err) { msg.textContent = err.message; pw.select(); } finally { ok.disabled = false; } } }, pw, ok), msg, h('details.small.muted', h('summary', '忘記密碼'), '在這台電腦打開 Mika_Chatbot 資料夾，雙擊 reset-password.bat，再重新整理這個畫面。資料不會受影響。'))); pw.focus();
}
addEventListener('mikachat-locked', lockScreen);
try { const k = await api('/api/lock').catch(() => ({})); ui.setSec(k.name); if (k.locked) lockScreen(); else await begin(); } catch (e) { if (!shut) $('chat').replaceChildren(h('div.note', e.message)); console.error(e); }

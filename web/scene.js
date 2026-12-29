// 沉浸對話的畫面：設定頁的面板，以及對話框上方的心情條和圖片
import { h, api, btn, toast, act, confirmBox, show } from './ui.js';
import { moodEditor } from './mood-edit.js';
const picUrl = (id) => `/api/scene/pic?id=${id}`;
/** 對話裡的一張圖。檔案後來被移走就整個不顯示 */
export function sceneCard(s, onLoad) { const el = h('figure.scene', h('a', { href: picUrl(s.pic), target: '_blank', rel: 'noopener', title: '看原圖' }, h('img', { src: picUrl(s.pic), alt: s.cat, onLoad: () => onLoad?.(), onError: () => el.remove() }))); return el; }
/** 心情條：平常只有一行，點開看各項數值 */
export function moodBar() {
  const name = h('b'), bars = h('div.meters'), el = h('details.moodbar', { hidden: true }, h('summary', '現在的心情：', name), bars); let names = {};
  const paint = (x) => { name.textContent = x.state; bars.replaceChildren(...Object.entries(names).map(([k, n]) => h('div', h('span', n), h('meter', { min: 0, max: 100, value: x.meters[k] || 0, 'aria-label': n }), h('span.small.muted', String(x.meters[k] || 0))))); };
  return { el, async load(on) { el.hidden = !on; if (!on) return; const s = await api('/api/scene').catch(() => null); if (!s) { el.hidden = true; return; } names = s.names; paint(s); }, paint };
}

export async function scenePanel(root, ctx) {
  let s = await api('/api/scene').catch(() => null); if (!s) return; const box = h('section.panel'); root.append(box);
  let opened = false; const put = async (b, msg) => { s = await api('/api/scene', b); await ctx.reload(); ctx.chat.repaint(); if (msg) toast(msg); paint(); };
  const cond = (c) => (c.state ? `s:${c.state}` : c.attr ? `a:${c.attr}` : '');
  function paint() {
    const on = h('input', { type: 'checkbox', checked: s.on, onChange: act(() => put({ on: on.checked }, on.checked ? '沉浸對話開始' : '已關閉')) }), phone = h('input', { type: 'checkbox', checked: s.phone, onChange: act(() => put({ phone: phone.checked })) }), dir = h('input', { value: s.custom ? s.dir : '', placeholder: s.dir, 'aria-label': '圖片資料夾' });
    const long = h('select.narrow', { 'aria-label': '回覆長度', onChange: act(() => put({ length: long.value }, '已儲存')) }, [['short', '精簡'], ['auto', '看情況'], ['long', '多聊一點']].map(([v, l]) => h('option', { value: v, selected: v === (s.length || 'auto') }, l)));
    const pace = h('select.narrow', { 'aria-label': '心情圖的頻率', onChange: act(() => put({ pace: pace.value })) }, [['few', '少一點'], ['normal', '普通'], ['many', '多一點']].map(([v, l]) => h('option', { value: v, selected: v === s.pace }, l)));
    const rows = s.cats.map((c) => { const words = h('input', { value: c.words.join('、'), placeholder: '沒有關鍵詞', 'aria-label': `${c.name} 的關鍵詞` }), sel = h('select', { 'aria-label': `${c.name} 的心情條件` }, h('option', { value: '' }, '不看心情'), h('optgroup', { label: '進入這個狀態時' }, s.states.map((x) => h('option', { value: `s:${x}`, selected: cond(c) === `s:${x}` }, x))), h('optgroup', { label: '數值達到時' }, Object.entries(s.names).map(([k, n]) => h('option', { value: `a:${k}`, selected: cond(c) === `a:${k}` }, n)))), min = h('input', { type: 'number', min: 1, max: 100, value: c.min || 70, 'aria-label': `${c.name} 的門檻`, hidden: !c.attr }); sel.onchange = () => { min.hidden = !sel.value.startsWith('a:'); };
      const el = h('li.sc-cat', h('div', h('b', c.name), h('div.small.muted', c.n ? `${c.n} 張圖` : '沒有圖')), words, sel, min, h('div.row', btn('試看', async () => { const p = await api('/api/scene', { sample: c.name }); show(c.name, sceneCard(p)); }, 'quiet', { disabled: !c.n }), btn('移除', async () => { if (await confirmBox(`移除「${c.name}」？`, c.found ? '這個分類來自資料夾。要讓它消失，請到圖片資料夾把它搬走。' : '只會移除分類設定，資料夾和圖片都會留著。資料夾還在的話，會變成「說到名稱就傳圖」。', c.found ? '知道了' : '移除') && !c.found) await put({ cats: read().filter((x) => x.name !== c.name) }, '已移除'); }, 'quiet danger'))); el.read = () => ({ name: c.name, words: words.value.split(/[、,，\n]/), ...(sel.value.startsWith('s:') ? { state: sel.value.slice(2) } : sel.value.startsWith('a:') ? { attr: sel.value.slice(2), min: +min.value } : {}) }); el.found = c.found; el.was = JSON.stringify([c.words, cond(c)]); return el; });
    // 資料夾自動帶進來的分類，有改過才存成設定
    const read = () => rows.map((r) => [r, r.read()]).filter(([r, v]) => !r.found || JSON.stringify([v.words.map((w) => w.trim()).filter(Boolean), v.state ? `s:${v.state}` : v.attr ? `a:${v.attr}` : '']) !== r.was).map(([, v]) => v);
    const fresh = h('input', { placeholder: '新分類，例如：下雨天', 'aria-label': '新分類名稱', maxLength: 20 }), add = act(async () => { const n = fresh.value.trim(); if (!n) return fresh.focus(); opened = true; await put({ cats: [...read(), { name: n, words: [n] }] }); if (s.exists) await put({ make: true }, `已加入「${n}」並建立資料夾`); else toast('已加入'); }); fresh.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) add(); };
    const total = s.cats.reduce((n, c) => n + c.n, 0);
    box.replaceChildren(h('h2', '沉浸對話', h('span.chip', s.on ? `進行中，${s.state}` : '未開啟')), h('p', { style: 'margin-bottom:12px' }, '心情會隨你說的話累積變化，語氣跟著變。進入某個狀態或你說到關鍵詞時，會從你準備的資料夾隨機挑一張圖放上舞台。'),
      h('label.check', on, h('span', '開啟沉浸對話', h('div.small.muted', '也可以直接說「開啟沉浸模式」「結束沉浸模式」。聊到錢、程式這類正事時，會自動切回認真的語氣，也不傳圖。'))), h('label.check', phone, h('span', '在手機上也傳圖', h('div.small.muted', '圖片會經過 Telegram 或 Discord 的伺服器。'))),
      h('h3.sc-h', '圖片資料夾'), h('p.small.muted', { style: 'margin-bottom:8px' }, `每個分類是一個子資料夾，把圖放進去就好。支援 JPG、PNG、WebP、GIF。${s.exists ? `目前共 ${total} 張。` : '資料夾還沒建立。'}`), h('div.bar', dir, btn('儲存位置', () => put({ dir: dir.value }, '已儲存')), btn(s.exists ? '補齊子資料夾' : '建立資料夾', () => put({ make: true }, '資料夾建好了'), s.exists ? '' : 'primary'), s.exists ? btn('打開資料夾', () => api('/api/scene', { show: true }), 'quiet') : null, btn('重新整理', async () => { s = await api('/api/scene'); paint(); }, 'quiet')),
      h('h3.sc-h', '什麼時候傳哪一類'), h('div.bar', fresh, btn('加入分類', () => add())), h('details', { open: opened, onToggle: (e) => { opened = e.currentTarget.open; } }, h('summary', `${rows.length} 個分類，${s.cats.filter((c) => c.n).length} 個有圖`), h('ul.list', rows), h('div.row', { style: 'margin:10px 0' }, btn('儲存分類', () => put({ cats: read() }, '已儲存'), 'primary'))), h('p.small.muted', '關鍵詞用頓號分開。直接在資料夾裡新增子資料夾也行，名稱就是關鍵詞。這裡是夥伴和朋友的互動，不接受戀愛或性方面的分類，也請不要放這類圖片。'),
      h('h3.sc-h', '自訂心情'), moodEditor(s, put), h('div.row', { style: 'margin-top:16px' }, h('label', { style: 'display:flex;align-items:center;gap:8px;white-space:nowrap' }, '回覆長度', long), h('label', { style: 'display:flex;align-items:center;gap:8px;white-space:nowrap' }, '心情圖的頻率', pace), btn('心情重新開始', async () => { if (await confirmBox('心情重新開始？', '所有數值和默契會回到一開始。對話和圖片不受影響。', '重新開始')) await put({ reset: true }, '已重新開始'); }, 'quiet')));
  }
  paint();
}

// 介面小工具。文字一律用 textContent 放進畫面，外來資料不會被當成 HTML。
const SVG = 'http://www.w3.org/2000/svg';
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props instanceof Node || typeof props !== 'object' || Array.isArray(props) || props === null) { kids.unshift(props); props = {}; }
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'svg') el.innerHTML = v; // 只用於程式內建的圖
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && !['list', 'form'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
let secretary = 'Mika';
export const setSec = (n) => { if (n) secretary = n; };
/** 夥伴的名字；英文名字前後留一點空隙 */
export const sec = () => (/^[\x20-\x7e]+$/.test(secretary) ? `\u2009${secretary}\u2009` : secretary);
const locked = () => dispatchEvent(new Event('mikachat-locked'));
/** raw：直接送檔案；idle：畫面自動更新，不算使用者有在操作 */
export async function api(path, body, raw, { idle, headers } = {}) {
  let r;
  try { r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-mikachat': '1', ...(idle ? { 'x-mikachat-idle': '1' } : {}), ...headers, ...(raw ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); }
  catch { throw new Error('連不上 Mika_Chatbot，請確認它還在執行。'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j?.locked) locked();
  if (!r.ok) throw new Error(j?.error || `錯誤 ${r.status}`);
  return j;
}
export function toast(text, bad) { const t = h('div.toast' + (bad ? '.bad' : ''), text); document.getElementById('toasts').append(t); setTimeout(() => t.remove(), bad ? 6500 : 3200); }
/** 包住按鈕動作：處理中停用、出錯顯示訊息 */
export const act = (fn) => async (e) => { const b = e?.currentTarget; if (b instanceof HTMLButtonElement) { if (b.disabled) return; b.disabled = true; } try { return await fn(e); } catch (err) { toast(err.message, true); } finally { if (b instanceof HTMLButtonElement) b.disabled = false; } };
export const btn = (label, fn, cls = '', props = {}) => h('button.btn', { type: 'button', class: cls, onClick: act(fn), ...props }, label);
export const link = (href, ...kids) => (/^https?:\/\//.test(href || '') ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, ...kids) : h('span', ...kids));
export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
export const num = (n, d = 2) => (n == null ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
export function ago(iso) { const s = (Date.now() - Date.parse(iso)) / 1000; if (!Number.isFinite(s)) return ''; if (s < 60) return '剛剛'; if (s < 3600) return `${Math.floor(s / 60)} 分鐘前`; if (s < 86400) return `${Math.floor(s / 3600)} 小時前`; if (s < 86400 * 7) return `${Math.floor(s / 86400)} 天前`; return new Date(iso).toLocaleDateString('zh-TW'); }
const kb = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
export const fileCard = (f, ...more) => h('div.file', /^(png|jpg|webp)$/.test(f.format) ? h('a', { href: `/api/file?id=${f.id}&view=1`, target: '_blank', rel: 'noopener' }, h('img.thumb', { src: `/api/file?id=${f.id}&view=1`, alt: f.name })) : h('span.ext', { xlsx: 'Excel', csv: 'CSV', html: '報告', md: 'MD', txt: '文字' }[f.format] || f.format), h('div.grow', h('b', f.name), h('div.small.muted', kb(f.size), f.private ? '，含私密資料' : '')), f.format === 'html' ? h('a.btn.quiet', { href: `/api/file?id=${f.id}&view=1`, target: '_blank', rel: 'noopener' }, '打開') : null, h('a.btn', { href: `/api/file?id=${f.id}`, download: f.name }, '下載'), more);
export const empty = (title, text, ...buttons) => h('div.empty', h('b', title), text, buttons.length ? h('div.row', buttons) : null);

/** 表單對話框。fields: [{name,label,type,options,value,hint,required,placeholder}] */
export function form(title, fields, { ok = '儲存', intro } = {}) {
  return new Promise((done) => {
    const inputs = {};
    const body = fields.map((f) => {
      const el = f.type === 'textarea' ? h('textarea', { value: f.value ?? '', placeholder: f.placeholder || '', rows: f.rows || 4 }) : f.type === 'select' ? h('select', f.options.map(([v, l]) => h('option', { value: v, selected: v === f.value }, l))) : f.type === 'check' ? h('input', { type: 'checkbox', checked: !!f.value }) : h('input', { type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder || '', step: f.type === 'number' ? 'any' : undefined, autocomplete: 'off' });
      inputs[f.name] = el; if (f.required) el.required = true;
      return f.type === 'check' ? h('label.check', el, h('span', f.label, f.hint ? h('div.small.muted', f.hint) : null)) : h('label.field', h('span', f.label), el, f.hint ? h('small', f.hint) : null);
    });
    let result = null;
    const d = h('dialog', h('h2', title), intro ? h('p.muted', { style: 'margin-bottom:12px' }, intro) : null, h('form', { method: 'dialog', onSubmit: () => { result = Object.fromEntries(fields.map((f) => [f.name, f.type === 'check' ? inputs[f.name].checked : f.type === 'number' ? (inputs[f.name].value === '' ? undefined : Number(inputs[f.name].value)) : inputs[f.name].value.trim()])); } }, body, h('div.foot', h('button.btn', { type: 'button', onClick: () => d.close() }, '取消'), h('button.btn.primary', { type: 'submit' }, ok))));
    d.addEventListener('close', () => { d.remove(); done(result); });
    document.body.append(d); d.showModal();
  });
}
export const confirmBox = async (title, text, ok = '確定') => !!(await form(title, [], { ok, intro: text }));
export function show(title, ...content) { const d = h('dialog', h('h2', title), content, h('div.foot', h('button.btn', { type: 'button', onClick: () => d.close() }, '關閉'))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d; }

export function pickFile(accept) { return new Promise((r) => { const i = h('input', { type: 'file', accept }); i.onchange = () => r(i.files[0]); i.oncancel = () => r(null); i.click(); }); }
/** 台灣的銀行 CSV 常是 Big5，先試 UTF-8，不行就改用 Big5 */
export async function readText(file) { const b = await file.arrayBuffer(); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('big5').decode(b); } }

export function tabs(items, onPick, current) {
  const el = h('div.tabs', { role: 'tablist' });
  const set = (id) => { for (const b of el.children) b.setAttribute('aria-selected', b.dataset.id === id); };
  for (const [id, label] of items) { const b = h('button', { type: 'button', role: 'tab', onClick: () => { set(id); onPick(id); } }, label); b.dataset.id = id; el.append(b); }
  set(current ?? items[0][0]); return el;
}

export function lineChart(points, { height = 170, color = 'var(--accent)', format = (v) => num(v), label = (x) => x, zero = false } = {}) {
  if (points.length < 2) return h('p.muted', '資料還不夠畫圖。');
  const ys = points.map((p) => p[1]), H = height; let lo = zero ? 0 : Math.min(...ys), hi = Math.max(...ys); if (lo === hi) { lo -= 1; hi += 1; }
  const n = (t, a, txt) => { const e = document.createElementNS(SVG, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt != null) e.textContent = txt; return e; };
  const s = n('svg', { height: H, role: 'img', 'aria-label': `走勢圖，最低 ${format(lo)}，最高 ${format(hi)}，最後 ${format(ys.at(-1))}` }), tip = h('div.tip', { hidden: true }), box = h('div.chart', s, tip); let W = 0, x, y, dot;
  const draw = () => {
    const w = Math.round(box.clientWidth); if (!w || w === W) return; W = w; s.replaceChildren(); s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    x = (i) => 3 + (i / (points.length - 1)) * (W - 6); y = (v) => 20 + (1 - (v - lo) / (hi - lo)) * (H - 48);
    for (const v of [lo, hi]) s.append(n('line', { x1: 0, x2: W, y1: y(v), y2: y(v), stroke: 'var(--line)' }), n('text', { x: 1, y: y(v) - 4, 'font-size': 12, fill: 'var(--muted)' }, format(v)));
    s.append(n('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(''), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    s.append(n('text', { x: 1, y: H - 5, 'font-size': 12, fill: 'var(--muted)' }, label(points[0][0])), n('text', { x: W - 1, y: H - 5, 'font-size': 12, 'text-anchor': 'end', fill: 'var(--muted)' }, label(points.at(-1)[0])));
    dot = n('circle', { r: 4.5, fill: color, stroke: 'var(--card)', 'stroke-width': 2, visibility: 'hidden' }); s.append(dot);
  };
  new ResizeObserver(draw).observe(box);
  box.addEventListener('pointermove', (e) => { if (!W) return; const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(points.length - 1, Math.round((e.clientX - r.left - 3) / (W - 6) * (points.length - 1)))), p = points[i]; dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p[1])); dot.setAttribute('visibility', 'visible'); tip.hidden = false; tip.textContent = `${label(p[0])}　${format(p[1])}`; tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, x(i) - tip.offsetWidth / 2))}px`; });
  box.addEventListener('pointerleave', () => { tip.hidden = true; dot?.setAttribute('visibility', 'hidden'); });
  return box;
}
export function spark(values, up) { if (!values || values.length < 2) return ''; const lo = Math.min(...values), hi = Math.max(...values), d = values.map((v, i) => `${i ? 'L' : 'M'}${(i / (values.length - 1) * 90).toFixed(1)} ${(26 - (hi === lo ? .5 : (v - lo) / (hi - lo)) * 22).toFixed(1)}`).join(''); return h('span', { svg: `<svg width="90" height="28" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--${up ? 'up' : 'down'})" stroke-width="2"/></svg>` }); }
export function barList(rows, format = money) { const max = Math.max(...rows.map((r) => r.total), 1); return h('div.bars', rows.flatMap((r) => [h('span', r.name), h('i', { style: `width:${(r.total / max) * 100}%` }), h('b', format(r.total))])); }

/** 極簡 Markdown：逐段建立節點，不使用 innerHTML */
export function markdown(text) {
  const root = h('div.md');
  const inline = (s) => { const out = [], re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()（）「」，。、]+)/g; let i = 0, m; while ((m = re.exec(s))) { if (m.index > i) out.push(s.slice(i, m.index)); const t = m[0]; if (t.startsWith('**')) out.push(h('b', t.slice(2, -2))); else if (t[0] === '`') out.push(h('code', t.slice(1, -1))); else if (t[0] === '[') { const k = t.indexOf(']('); out.push(link(t.slice(k + 2, -1), t.slice(1, k))); } else out.push(link(t, t.length > 48 ? t.slice(0, 46) + '…' : t)); i = m.index + t.length; } if (i < s.length) out.push(s.slice(i)); return out; };
  const L = text.split('\n'); let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; root.append(h('pre', h('code', b.join('\n')))); continue; }
    if (/^#{1,6}\s/.test(l)) { root.append(h('h3', inline(l.replace(/^#+\s*/, '')))); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] || '')) { const c = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim()); const head = c(l), b = []; i += 2; while (i < L.length && /^\s*\|/.test(L[i])) b.push(c(L[i++])); root.append(h('div.scroll', h('table', h('tr', head.map((x) => h('th', inline(x)))), b.map((r) => h('tr', r.map((x) => h('td', inline(x)))))))); continue; }
    const li = /^\s*([-*・•]|\d+[.)、])\s+/;
    if (li.test(l) || /^・/.test(l)) { const ord = /^\s*\d/.test(l), items = []; while (i < L.length && (li.test(L[i]) || /^・/.test(L[i]))) items.push(h('li', inline(L[i++].replace(li, '').replace(/^・/, '')))); root.append(h(ord ? 'ol' : 'ul', items)); continue; }
    const p = []; while (i < L.length && L[i].trim() && !/^(```|#{1,6}\s)/.test(L[i]) && !li.test(L[i]) && !/^・/.test(L[i]) && !(p.length && /^\s*\|/.test(L[i]))) { if (p.length) p.push(h('br')); p.push(...inline(L[i++])); } root.append(h('p', p));
  }
  return root;
}

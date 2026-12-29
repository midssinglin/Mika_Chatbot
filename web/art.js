// 把一套造型變成畫面要用的圖：rig 需要的身體和表情，還有頭像、半身、睡覺圖。全部在這台電腦的瀏覽器裡完成。
import { drawDoll, strideOf, wear, tidy } from './doll.js';
export const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const W = 920, H = 2120; // 一格 2 像素；座標範圍 x 205–665、y 55–1115
/** 表情圖集的排列，和 rig.js 共用 */
export const CELLS = ['a-smile', 'a-blink', 'a-happy', 'a-talk', 'a-worry', 'a-surprise', 'a-angry', 'a-sad', 'a-cry', 'a-star', 'a-dizzy', 'a-ouch', 'a-focus', 'a-proud', 'a-eat', 'a-bored', 'w-smile', 'w-blink', 'w-happy', 'w-star', 'w-sad', 't-smile', 't-blink', 't-happy', 't-talk', 't-worry', 't-focus', 't-surprise', 't-angry', 't-bored', 'a-shy', 'a-wink'];
export const cellX = (view) => (view === 't' ? 335 : 350);
/** 女僕裝的頭飾比較高，整個人縮小一點，臉的位置低 13 */
export const cellY = (art) => (/^maid/.test(art.set || '') ? 143 : 130);
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('圖片載入失敗')); i.src = src; });
const pic = (id, n, ver) => load(`/mika/${id}/${n}.webp?v=${ver || 0}`);
// 內建 Mika 各個角度的臉和脖子在哪裡
const SPOT = { a: { at: { x: 431.6, y: 199, s: 1.1 }, neck: { x: 432, y: 286, s: 1 } }, t: { at: { x: 421, y: 198, s: 1.08 }, neck: { x: 422, y: 286, s: .98 } }, s: { at: { x: 430, y: 197, s: 1.1 }, neck: { x: 420, y: 288, s: .8 } }, b: { at: { x: 434, y: 199, s: 1.1 }, neck: { x: 434, y: 286, s: 1 } } }; SPOT.w = SPOT.a;
const spots = (art, view) => { if (art.kind !== 'mika') return { at: art.at, neck: art.neck }; const p = SPOT[view], d = cellY(art) - 130; return { at: { ...p.at, y: p.at.y + d }, neck: { ...p.neck, y: p.neck.y + d } }; };

/** 換衣服顏色：只動粉紅色的布，臉和手不動 */
function tint(g, w, h, color, inFace) {
  const im = g.getImageData(0, 0, w, h), d = im.data, t = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), tl = Math.max(60, t[0] * .3 + t[1] * .59 + t[2] * .11);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] < 8) continue; const r = d[i], a = d[i + 1], b = d[i + 2], hi = Math.max(r, a, b), lo = Math.min(r, a, b), s = hi - lo; if (s < 10 || hi !== r) continue; let hue = ((a - b) / s) * 60; if (hue < 0) hue += 360; const k = Math.min(1, Math.max(0, (hue < 180 ? 5 - hue : hue - 318) / 7)) * Math.min(1, (s - 10) / 16); if (k <= 0 || inFace(x, y)) continue;
    const l = (r * .3 + a * .59 + b * .11) / 186, m = Math.min(1, s / 46); for (let c = 0; c < 3; c++) { const v = l <= 1 ? t[c] * l : t[c] + (255 - t[c]) * Math.min(1, (l - 1) * 2.6); d[i + c] += (Math.min(255, v) * m + d[i + c] * (1 - m) - d[i + c]) * k; } if (tl < 90) { /* 深色布保留一點亮部 */ d[i] = Math.min(255, d[i] + 6 * k); } }
  g.putImageData(im, 0, 0);
}
/** 在圖上加配飾。M 把原圖座標換成這張圖的像素：[a,b,c,d,e,f] */
function dress(c, art, view, M) {
  const o = art.over; if (!o) return c; const g = c.getContext('2d'), S = spots(art, view), low = cellY(art) > 130, m = new DOMMatrix(M), back = m.inverse();
  if (o.tint) tint(g, c.width, c.height, o.tint, (x, y) => { const p = back.transformPoint(new DOMPoint(x, y)); if (p.y > (low ? 735 : 690) || (p.y > 607 && (low ? p.x < 292 - (p.y - 607) * .45 || p.x > 574 + (p.y - 607) * .45 : p.x < 303 || p.x > 565)) || (view === 'w' && p.x > 556 && p.y > 270 && p.y < 362)) return true; return ((p.x - S.at.x) / 62) ** 2 + ((p.y - S.at.y - 13) / 60) ** 2 < 1; });
  g.save(); g.setTransform(m); wear(g, o.wear, o.wearC, { ...S, view, under: art.kind === 'mika' ? '#dfe2ee' : '#8a5a3c' }); g.restore(); return c;
}
const copy = (i, w = i.width, h = i.height) => { const c = cv(w, h); c.getContext('2d').drawImage(i, 0, 0, w, h); return c; };

/** 自己畫或加了帽子的圖從 y=15 開始，留位置給頭頂的東西；原圖從 55 開始 */
const UP = 15;
/** 給 rig 用：{ base: {a,t,w,s,b 或 a-表情}, faces, views, atlas, limbs, stride } */
export async function bodyOf(art) {
  if (art.kind === 'doll') {
    const d = tidy(art.doll), base = {}, faces = cv(8 * 330, 4 * 260), g = faces.getContext('2d'); for (const v of ['a', 'w', 'b']) { const c = base[v] = cv(W, 2200), x = c.getContext('2d'); x.setTransform(2, 0, 0, 2, -410, -2 * UP); drawDoll(x, d, { view: v }); }
    CELLS.forEach((n, i) => { const [v, f] = n.split('-'); if (v === 't') return; const cx = i % 8 * 330, cy = Math.floor(i / 8) * 260; g.save(); g.beginPath(); g.rect(cx, cy, 330, 260); g.clip(); g.setTransform(2, 0, 0, 2, cx - 700, cy - 260); drawDoll(g, d, { view: v, face: f }); g.restore(); });
    return { base, faces, views: ['a', 'w', 'b'], atlas: true, limbs: true, stride: strideOf(d), top: UP };
  }
  const mika = art.kind === 'mika', src = mika ? art.set || 'base' : art.src || art.id, atlas = mika || art.atlas, views = art.views || ['a', 't', 'w', 's', 'b'], ver = mika ? 0 : art.ver, over = art.over && (art.over.tint || art.over.wear.length), names = [...views.map((v) => [v, `base-${v}`, v]), ...(atlas ? [] : art.faces.map((f) => [`a-${f}`, `base-a-${f}`, 'a']))];
  const got = await Promise.all([...names.map(([, n]) => pic(src, n, ver)), ...(atlas ? [pic(src, 'faces', ver)] : [])]), base = {}; names.forEach(([k, , v], i) => { if (!over) { base[k] = got[i]; return; } const w = got[i].width, z = got[i].height / 1060, c = cv(w, Math.round(1100 * z)); c.getContext('2d').drawImage(got[i], 0, (55 - UP) * z, w, got[i].height); base[k] = dress(c, art, v, [w / 460, 0, 0, z, -205 * w / 460, -UP * z]); });
  let faces = atlas ? got.at(-1) : null; if (faces && over) { const big = copy(faces, 8 * 264, 4 * 208), g = big.getContext('2d'), o = { ...art, over: { ...art.over, tint: '' } }; CELLS.forEach((n, i) => { const v = n[0], cx = i % 8 * 264, cy = Math.floor(i / 8) * 208; if (!views.includes(v)) return; g.save(); g.beginPath(); g.rect(cx, cy, 264, 208); g.clip(); dress(big, o, v, [1.6, 0, 0, 1.6, cx - cellX(v) * 1.6, cy - cellY(art) * 1.6]); g.restore(); }); if (art.over.tint) tint(g, big.width, big.height, art.over.tint, (x, y) => ((x % 264 / 1.6 + 350 - 431) / 66) ** 2 + ((y % 208 / 1.6 + 130 - 212) / 62) ** 2 < 1); faces = big; }
  return { base, faces, views, atlas, limbs: mika || art.limbs, stride: 1, top: over ? UP : 55 };
}

const HEAD = { idle: 'smile', happy: 'happy', ouch: 'ouch', proud: 'proud', sad: 'sad', sleep: 'blink', star: 'star', surprise: 'surprise', think: 'focus', worry: 'worry' }, BUST = { idle: 'smile', happy: 'happy', sleep: 'blink', think: 'focus' }, LIE = { calm: 'blink', happy: 'happy', talk: 'talk', worry: 'worry' }, LESS = { ouch: 'worry', proud: 'happy', star: 'happy', focus: 'worry', surprise: 'happy', sad: 'worry', worry: 'sad', blink: 'smile' };
export const toB64 = async (c, type = 'image/webp') => { const b = await new Promise((r) => c.toBlob(r, type, .9)), u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
/** 頭像、半身、睡覺圖和傳到手機的圖。put(名稱) → 畫布 */
export async function portraits(art) {
  const out = {}; if (art.kind === 'mika') {
    // 內建圖已經有各種頭像，直接在上面加；數字是頭像在原圖上的位置
    const low = cellY(art) > 130, one = async (n, M, a = art) => dress(copy(await pic(art.set || 'base', n, 0)), a, 'a', M), z = 200 / 280; for (const k in HEAD) out[`head-${k}`] = await one(`head-${k}`, [z, 0, 0, z, -292 * z, -(low ? 52 : 58) * z]); for (const k in BUST) out[`bust-${k}`] = await one(`bust-${k}`, [1, 0, 0, 1, -222, -(low ? 52 : 60)]);
    const lie = new DOMMatrix().translate(225, 150).rotate(-76).scale(.75).translate(-432, -200 - (low ? 13 : 0)), L = [lie.a, lie.b, lie.c, lie.d, lie.e, lie.f]; for (const k in LIE) out[`lie-${k}`] = await one(`lie-${k}`, L);
  } else {
    const body = art.kind === 'doll' ? null : await bodyOf(art), d = art.doll && tidy(art.doll), at = art.kind === 'doll' ? { x: 434, y: 205, s: 1 } : art.at;
    const paint = (g, f) => { if (d) return drawDoll(g, d, { face: f }); if (body.atlas) { g.drawImage(body.base.a, 205, body.top, 460, 1115 - body.top); const i = CELLS.indexOf(`a-${f}`), w = body.faces.width / 8, h = body.faces.height / 4; g.drawImage(body.faces, i % 8 * w + w * .06, Math.floor(i / 8) * h + h * .06, w * .88, h * .88, 350 + 165 * .06, 130 + 130 * .06, 165 * .88, 130 * .88); return; } let n = f; for (let i = 0; i < 3 && !body.base[`a-${n}`]; i++) n = LESS[n] || 'smile'; g.drawImage(body.base[`a-${n}`] || body.base['a-smile'], 205, body.top, 460, 1115 - body.top); };
    const crop = (f, cy, size, px) => { const c = cv(px, px), g = c.getContext('2d'), k = px / size; g.setTransform(k, 0, 0, k, -(at.x - size / 2) * k, -(cy - size / 2) * k); paint(g, f); return c; }; for (const k in HEAD) out[`head-${k}`] = crop(HEAD[k], at.y - 20 * at.s, 262 * at.s, 200); for (const k in BUST) out[`bust-${k}`] = crop(BUST[k], at.y + 58 * at.s, 430 * at.s, 420);
    for (const k in LIE) { const c = cv(1216, 798), g = c.getContext('2d'), s = 1.62 / at.s; g.save(); g.translate(470, 410); g.rotate(-80 * Math.PI / 180); g.scale(s, s); g.translate(-at.x, -at.y); paint(g, LIE[k]); g.restore(); g.globalCompositeOperation = 'destination-in'; const m = g.createLinearGradient(900, 0, 1180, 0); m.addColorStop(0, '#000'); m.addColorStop(1, 'transparent'); g.fillStyle = m; g.fillRect(0, 0, 1216, 798); out[`lie-${k}`] = c; }
  }
  const small = (n, px, bg) => { const c = cv(px, px), g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, px, px); } g.drawImage(out[n], 0, 0, px, px); return c; }; out.icon = small('head-idle', 128); out.card = small('bust-happy', 512, '#f7e9e6'); return out;
}
export async function portraitFiles(art) { const p = await portraits(art), f = {}; for (const [k, c] of Object.entries(p)) f[k] = await toB64(c, ['icon', 'card'].includes(k) ? 'image/png' : 'image/webp'); return f; }
/** 衣櫃和預覽用的全身小圖 */
export async function fullBody(art, h = 420, face = 'smile') {
  const c = cv(Math.round(h * 460 / 1108), h), g = c.getContext('2d'), k = h / 1108; g.setTransform(k, 0, 0, k, -205 * k, -10 * k); if (art.kind === 'doll') drawDoll(g, art.doll, { face }); else { const b = await bodyOf(art); g.drawImage(b.base.a || b.base[`a-${face}`] || b.base['a-smile'], 205, b.top, 460, 1115 - b.top); } return c;
}

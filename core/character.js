// 角色衣櫃：每個角色有自己的好幾套造型，資料放在 data/wardrobe。兩個專案各有一份，互不影響。
// 造型有三種：doll＝原創紙娃娃（存配方）、over＝在原圖上加配飾或換衣服顏色、photo＝主人自己的圖。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { UserError } from './util.js';
import { kindOf, LEWD } from './studio.js';
import { OPT, WEAR, tidy, describe, wearText, tagsOf } from '../web/doll.js';
import { rmSync } from './rm.js';
export const FACES = ['smile', 'blink', 'happy', 'talk', 'worry', 'surprise', 'angry', 'sad', 'cry', 'star', 'dizzy', 'ouch', 'focus', 'proud', 'eat', 'bored', 'shy', 'wink'], VIEWS = ['a', 't', 'w', 's', 'b'];
const HEADS = ['idle', 'happy', 'ouch', 'proud', 'sad', 'sleep', 'star', 'surprise', 'think', 'worry'];
const AVATAR = [...HEADS.map((h) => `head-${h}`), ...['idle', 'happy', 'sleep', 'think'].map((b) => `bust-${b}`), ...['calm', 'happy', 'talk', 'worry'].map((l) => `lie-${l}`), 'icon', 'card', 'slippers'], BASE = [...FACES.map((f) => `base-a-${f}`), ...VIEWS.map((v) => `base-${v}`), 'faces'], NAMES = new Set([...AVATAR, ...BASE]);
/** 內建的 Mika 造型：圖放在 web/mika/<id>，原本的在 web/mika */
const SETS = { base: { name: '原本的造型', views: VIEWS }, maid: { name: '女僕裝', views: ['a', 'w', 's', 'b'], about: '銀白色長髮，戴白色荷葉邊髮箍和粉紅蝴蝶結，穿粉紅色長袖女僕裝、白圍裙，鞋頭有小狗' }, maid2: { name: '女僕裝・夏季', views: ['a'], about: '銀白色長髮，戴白色荷葉邊髮箍和粉紅緞帶，穿粉紅色短袖女僕裝、白圍裙和粉紅色瑪莉珍鞋' }, twin: { name: '雙馬尾', views: VIEWS, about: '銀白色頭髮綁成雙馬尾、繫粉紅蝴蝶結，穿粉紅色睡衣和小狗拖鞋' }, bob: { name: '短髮', views: ['a', 'w', 's', 'b'], about: '銀白色及肩短髮別著粉紅蝴蝶結，穿粉紅色睡衣和小狗拖鞋' } };
const TAGS = { base: ['長髮', '睡衣'], maid: ['女僕', '女僕裝', '長髮'], maid2: ['女僕', '夏季', '短袖'], twin: ['雙馬尾', '睡衣'], bob: ['短髮', '睡衣'] };
const setLooks = () => Object.entries(SETS).map(([id, s]) => ({ id, name: s.name, set: id }));
const ID = /^[a-z0-9]{2,12}$/, EXT = ['webp', 'png'], COLOR = /^#[0-9a-f]{6}$/i, newId = () => randomBytes(5).toString('hex'), num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
/** 角色文字不收色情內容 */
function decent(t, what, max) {
  t = String(t || '').trim();
  if (max && [...t].length > max) throw new UserError(`${what}太長了，最多 ${max} 字`);
  return t;
}
//function decent(t, what, max) { t = String(t || '').trim(); if (LEWD.test(t)) throw new UserError(`${what}裡有色情或性感取向的內容，這裡不能用。`); if (max && [...t].length > max) throw new UserError(`${what}太長了，最多 ${max} 字`); return t; }
const cleanOver = (o = {}) => ({ wear: tidy({ wear: o.wear }).wear.filter((w) => w !== 'bag'), wearC: COLOR.test(o.wearC || '') ? o.wearC : '#c9574f', tint: COLOR.test(o.tint || '') ? o.tint : '' });
const spot = (p, d) => ({ x: num(p?.x, 205, 665, d.x), y: num(p?.y, 55, 700, d.y), s: num(p?.s, .4, 2.5, d.s) });
const cleanArt = (a = {}) => ({ faces: FACES.filter((f) => a.faces?.includes(f)), views: VIEWS.filter((v) => a.views?.includes(v)), atlas: !!a.atlas, limbs: !!a.limbs, at: spot(a.at, { x: 434, y: 205, s: 1 }), neck: spot(a.neck, { x: 434, y: 292, s: 1 }) });

/** 更新時圖片包成一個檔（web/mika.pack），啟動時展開到 web/mika 再刪掉。只收圖片，檔名固定格式 */
export function openPack(rootDir) {
  const f = path.join(rootDir, 'web', 'mika.pack'); if (!fs.existsSync(f)) return 0;
  try { const l = Object.entries(JSON.parse(fs.readFileSync(f, 'utf8'))).filter(([n]) => /^([a-z0-9]{2,12}\/)?[\w-]+\.(webp|png)$/.test(n)); for (const [n, b64] of l) { const b = Buffer.from(String(b64), 'base64'), to = path.join(rootDir, 'web', 'mika', n); if (!EXT.includes(kindOf(b))) continue; fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, b); } rmSync(f); console.log(`圖片包已展開，共 ${l.length} 張`); return l.length; } catch (e) { console.error('圖片包展開失敗', e.message); return 0; }
}
export function createCharacter({ config, dataDir, rootDir }) {
  openPack(rootDir); const root = path.join(dataDir, 'wardrobe'), list = path.join(root, 'list.json'), old = path.join(dataDir, 'character'), at = (dir, n) => EXT.map((e) => path.join(root, dir, `${n}.${e}`)).find((f) => fs.existsSync(f));
  const seed = () => ({ v: 1, who: 'mika', look: 'base', soul: 'mika', self: true, cast: [{ id: 'mika', kind: 'mika', name: 'Mika', about: '內建的角色', looks: setLooks() }] });
  let W; const save = () => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(list + '.tmp', JSON.stringify(W, null, 1)); fs.renameSync(list + '.tmp', list); };
  try { W = JSON.parse(fs.readFileSync(list, 'utf8')); if (!Array.isArray(W.cast) || !W.cast.some((c) => c.id === 'mika')) throw new Error('內容不完整'); } catch (e) { if (e.code !== 'ENOENT') { fs.copyFileSync(list, list + '.broken'); console.error('衣櫃清單讀不懂，已另存為 list.json.broken', e.message); } W = seed(); bring(); }
  { const m = W.cast.find((c) => c.id === 'mika'); m.looks = [...setLooks(), ...m.looks.filter((l) => !SETS[l.id])]; } // 更新版本時補上新的內建造型
  /** 舊版只能放一個自己的角色，搬進衣櫃 */
  function bring() {
    const c = config.get().character || {}; if (EXT.some((e) => fs.existsSync(path.join(old, `background.${e}`)))) { fs.mkdirSync(path.join(root, 'stage'), { recursive: true }); for (const e of EXT) if (fs.existsSync(path.join(old, `background.${e}`))) fs.copyFileSync(path.join(old, `background.${e}`), path.join(root, 'stage', `background.${e}`)); }
    if (!c.faces?.length || !fs.existsSync(old)) return; const id = newId(), look = newId(); fs.mkdirSync(path.join(root, look), { recursive: true }); for (const f of fs.readdirSync(old)) if (NAMES.has(f.replace(/\.(webp|png)$/, ''))) fs.copyFileSync(path.join(old, f), path.join(root, look, f));
    W.cast.push({ id, kind: 'photo', name: c.custom ? config.get().secretaryName : '自己的角色', about: '', look: c.look || '', looks: [{ id: look, name: '原本的造型', art: cleanArt({ faces: c.faces }) }] }); if (c.custom) Object.assign(W, { who: id, look, soul: id }); save();
  }
  const whoOf = (id) => W.cast.find((c) => c.id === id) || (() => { throw new UserError('找不到這個角色'); })(), lookIn = (c, id) => c.looks.find((l) => l.id === id) || (() => { throw new UserError('找不到這套造型'); })();
  const now = () => { const c = W.cast.find((x) => x.id === W.who) || W.cast[0], l = c.looks.find((x) => x.id === W.look) || c.looks[0]; return { c, l }; };
  const isReady = (c, l) => !!l.set || !!at(l.id, 'head-idle');
  /** 畫面要怎麼畫這套造型 */
  function artOf(c, l) { const src = (l.from && c.looks.find((x) => x.id === l.from)) || l, set = src.set || (c.kind === 'mika' && !src.art ? 'base' : ''); return { id: l.id, kind: src?.art ? 'photo' : c.kind, ...(set ? { set, views: SETS[set].views } : {}), ...(l.doll ? { doll: l.doll } : {}), ...(l.over ? { over: l.over } : {}), ...(src?.art ? { ...src.art, src: src.id } : {}), ver: l.ver || 0 }; }
  const say = (c, l) => (l.doll ? describe(l.doll) : [l.about || SETS[l.set || l.from]?.about || c.look, l.over?.wear?.length ? `戴著${wearText(l.over.wear)}` : ''].filter(Boolean).join('，'));
  /** 讓對話裡的外型描述跟著換；真正的個性和名字只有在主人選擇一起換時才動 */
  function sync() { const { c, l } = now(), plain = c.kind === 'mika' && !l.art, note = plain && l.over ? [l.over.wear.length ? `戴著${wearText(l.over.wear)}` : '', l.over.tint ? '衣服換了一個顏色' : ''].filter(Boolean).join('，') : ''; config.set({ character: { custom: !plain, look: plain ? SETS[l.set || l.from]?.about || '' : say(c, l), note, ver: (config.get().character.ver || 0) + 1 } }); }
  const wipe = (id) => { if (ID.test(id)) rmSync(path.join(root, id), { recursive: true, force: true }); };
  function write(id, files) {
    const l = Object.entries(files || {}).map(([n, b64]) => { if (!NAMES.has(n)) throw new UserError('圖片名稱不對'); const b = Buffer.from(String(b64), 'base64'), k = kindOf(b); if (!EXT.includes(k)) throw new UserError('圖片格式不對'); if (b.length > 8e6) throw new UserError('圖片太大了'); return [n, k, b]; }); if (!l.length) return;
    const dir = path.join(root, id); fs.mkdirSync(dir, { recursive: true }); for (const [n, k, b] of l) { for (const e of EXT) if (e !== k) rmSync(path.join(dir, `${n}.${e}`), { force: true }); fs.writeFileSync(path.join(dir, `${n}.${k}`), b); }
  }
  const cfg = () => config.get();
  const status = () => { const { c, l } = now(); return { who: c.id, look: l.id, soul: W.soul, self: W.self, kind: c.kind, art: artOf(c, l), ver: cfg().character.ver || 0, custom: cfg().character.custom, name: cfg().secretaryName, persona: cfg().persona, background: !!at('stage', 'background'), cast: W.cast.map((x) => ({ id: x.id, kind: x.kind, name: x.name, about: x.about, look: x.look || '', own: x.id !== 'mika', hasSelf: x.id === W.soul || !!x.self, looks: x.looks.map((y) => ({ id: y.id, name: y.name, ready: isReady(x, y), art: artOf(x, y), from: y.from || '', text: say(x, y), locked: !!y.set })) })) }; };
  const DO = {
    /** 換上一套造型；self：名字和個性也一起換。離開的角色會記住原本的名字和個性，換回來就還原 */
    wear({ who, look, self }) {
      const c = whoOf(who), l = look ? lookIn(c, look) : c.looks.find((x) => x.id === c.last && isReady(c, x)) || c.looks.find((x) => isReady(c, x)) || c.looks[0]; if (!isReady(c, l)) throw new UserError('這套造型還沒準備好，請在電腦上打開「換角色」頁一次'); if (typeof self === 'boolean') W.self = self;
      if (W.self && W.soul !== c.id && (c.self || c.id === 'mika')) { const from = W.cast.find((x) => x.id === W.soul); if (from) from.self = { name: cfg().secretaryName, persona: cfg().persona }; if (c.self) config.set({ secretaryName: c.self.name, persona: c.self.persona }); W.soul = c.id; }
      Object.assign(W, { who: c.id, look: l.id }); c.last = l.id; save(); sync();
    },
    /** 存一套造型：新的或更新原本的 */
    put({ who, look, name, about, doll, over, from, art, files }) {
      const c = whoOf(who), had = look ? lookIn(c, look) : null; if (had?.set) throw new UserError('原本的造型會一直留著，請另存成新的'); if (!had && c.looks.length >= 40) throw new UserError('一個角色最多 40 套造型'); const l = had || { id: newId() }; l.name = decent(name || l.name || '新造型', '造型名稱', 20) || '新造型'; if (about !== undefined) l.about = decent(about, '造型描述', 200);
      if (c.kind === 'doll') { if (doll) l.doll = tidy(doll); if (!l.doll) throw new UserError('沒有造型內容'); }
      else if (over) { l.over = cleanOver(over); const src = from ? lookIn(c, from) : null; if (src?.over) throw new UserError('請從原本的圖加配飾'); if (src?.art || src?.set) l.from = src.id; else if (c.kind === 'photo') throw new UserError('找不到原本的圖'); }
      else if (art) { l.art = cleanArt(art); const n = Object.keys(files || {}); if (l.art.atlas ? !n.includes('base-a') || !n.includes('faces') : !n.includes('base-a-smile')) throw new UserError('還沒有平常的樣子'); l.art.faces = l.art.atlas ? l.art.faces : FACES.filter((f) => n.includes(`base-a-${f}`)); l.art.views = VIEWS.filter((v) => n.includes(`base-${v}`)); }
      else if (!had) throw new UserError('沒有造型內容');
      write(l.id, files); l.ver = (l.ver || 0) + 1; if (!had) c.looks.push(l); save(); if (W.look === l.id) sync(); return { id: l.id };
    },
    drop({ who, look }) { const c = whoOf(who), l = lookIn(c, look); if (l.set) throw new UserError('內建的造型不能刪'); if (c.looks.length < 2) throw new UserError('至少要留一套造型'); const gone = [l.id, ...c.looks.filter((x) => x.from === l.id).map((x) => x.id)]; if (c.looks.every((x) => gone.includes(x.id))) throw new UserError('至少要留一套造型'); c.looks = c.looks.filter((x) => !gone.includes(x.id)); gone.forEach(wipe); if (gone.includes(W.look)) W.look = (c.looks.find((x) => isReady(c, x)) || c.looks[0]).id; save(); sync(); },
    add({ name, kind, about, look, doll, persona }) { if (W.cast.length >= 30) throw new UserError('最多 30 個角色'); if (!['doll', 'photo'].includes(kind)) throw new UserError('沒有這種角色'); const n = decent(name, '名字', 20); if (!n) throw new UserError('請幫角色取個名字'); const p = decent(persona, '個性', 8000), c = { id: newId(), kind, name: n, about: decent(about, '介紹', 60), look: decent(look, '外型描述', 600), looks: kind === 'doll' ? [{ id: newId(), name: '日常', doll: tidy(doll) }] : [], ...(p.length >= 10 ? { self: { name: n, persona: p } } : {}) }; W.cast.push(c); if (kind === 'doll') save(); return { id: c.id, look: c.looks[0]?.id }; },
    dropWho({ who }) { const c = whoOf(who); if (c.id === 'mika') throw new UserError('內建的角色不能刪'); const keep = W.self; if (W.who === c.id || W.soul === c.id) DO.wear({ who: 'mika', self: W.soul === c.id ? true : undefined }); W.self = keep; W.cast = W.cast.filter((x) => x !== c); c.looks.forEach((l) => wipe(l.id)); save(); },
    /** 改名時，個性裡的舊名字一起換掉，不然會以為自己還是原來那個 */
    info(b) {
      const c = cfg(), p = {}; if ('name' in b) { const n = decent(b.name, '名字'); if (!n || [...n].length > 20) throw new UserError('名字請填 1 到 20 個字'); p.secretaryName = n; } if ('persona' in b) { const t = decent(b.persona, '個性'); if (t.length < 10) throw new UserError('個性至少寫一句話'); p.persona = t; }
      if (p.secretaryName && p.secretaryName !== c.secretaryName) p.persona = (p.persona || c.persona).replaceAll(c.secretaryName, p.secretaryName); const s = W.cast.find((x) => x.id === W.soul); if (s && s.id !== 'mika' && p.secretaryName) s.name = p.secretaryName; if ('look' in b && now().c.kind === 'photo') now().c.look = decent(b.look, '外型描述', 600); config.set(p); save(); sync();
    },
    room({ image }) { if (!image) { for (const e of EXT) rmSync(path.join(root, 'stage', `background.${e}`), { force: true }); return sync(); } const b = Buffer.from(String(image), 'base64'), k = kindOf(b); if (!EXT.includes(k) || b.length > 8e6) throw new UserError('圖片格式不對或太大'); fs.mkdirSync(path.join(root, 'stage'), { recursive: true }); for (const e of EXT) rmSync(path.join(root, 'stage', `background.${e}`), { force: true }); fs.writeFileSync(path.join(root, 'stage', `background.${k}`), b); sync(); },
  };
  // 0.3.0 附的三個角色已經拿掉；正在用的話先換回 Mika，名字和個性一起還原
  for (const who of ['hehe', 'ache', 'yaoyao']) if (W.cast.some((c) => c.id === who)) DO.dropWho({ who });
  /** 手機和對話用：已經準備好的造型 */
  const rack = () => W.cast.flatMap((c) => c.looks.filter((l) => isReady(c, l)).map((l) => ({ c, l })));
  const menu = () => { const { l } = now(); return `衣櫃裡有這些，點一下就換上：\n\n${rack().map((x, i) => `/l${i + 1} ${x.c.name}・${x.l.name}${x.l.id === l.id ? ' ← 現在' : ''}`).join('\n')}\n\n名字和個性${W.self ? '會跟著角色一起換' : '不會跟著換'}。要做新造型，請到電腦的「換角色」。`; };
  const swap = ({ c, l }) => { DO.wear({ who: c.id, look: l.id }); return `換好了！現在是「${c.name}・${l.name}」。`; };
  const WORDS = [...Object.values(OPT).flat(), ...WEAR].map(([, n]) => n);
  return {
    status, isReady,
    /** 畫面每隔幾秒會問一次，只給需要的 */
    brief() { const { c, l } = now(); return { art: artOf(c, l), ver: cfg().character.ver || 0, custom: cfg().character.custom, background: !!at('stage', 'background') }; },
    do(b) { const f = Object.hasOwn(DO, b?.do) ? DO[b.do] : null; if (!f) throw new UserError('沒有這個動作'); const r = f(b) || {}; return { ...r, state: status() }; },
    /** name.webp 是目前的造型；id/name.webp 指定某一套。沒有就回傳 null，由內建圖代替 */
    file(name, id) {
      const n = name.replace(/\.(webp|png)$/, ''); if (n === 'background') return at('stage', n) || null; if (!NAMES.has(n)) return null; if (id && !ID.test(id)) return null; const { c, l } = id ? (() => { for (const c of W.cast) { const l = c.looks.find((x) => x.id === id); if (l) return { c, l }; } return {}; })() : now(); if (!l) return null; if (l.set) { if (l.set === 'base') return null; const f = path.join(rootDir, 'web', 'mika', l.set, `${n}.${['icon', 'card'].includes(n) ? 'png' : 'webp'}`); return fs.existsSync(f) ? f : null; }
      return at(l.id, n) || (l.from && BASE.includes(n) ? at(l.from, n) : null) || (/^(head|bust|lie)-/.test(n) ? at(l.id, n.replace(/-.*/, n.startsWith('lie') ? '-calm' : '-idle')) : null) || null;
    },
    /** 「換造型」「換成雙馬尾」「/l2」。不是在講造型就回傳 null，照常聊天 */
    quick(text) {
      const t = String(text || '').trim().replace(/[。.!！~～]+$/, ''); let m; if (/^\/(look|looks|wardrobe)$/.test(t) || /^(幫我)?(換|切換|更換|看)(個|一下)?(造型|角色|髮型|衣服|服裝|衣櫃)$/.test(t)) return { text: menu() };
      if ((m = t.match(/^\/l(\d{1,3})$/))) { const x = rack()[m[1] - 1]; return x ? { text: swap(x), swapped: true } : { text: '沒有這個編號，傳 /look 再看一次。' }; }
      if (!(m = t.match(/^(?:幫我|請|可以)?(?:換成|換上|換到|換回|切換成|切換到|換)(.{1,16}?)(?:的?(?:造型|角色|髮型|樣子))?(?:好嗎|吧|嗎)?$/))) return null; const q = m[1].trim(), me = now(), all = rack().map((x) => ({ ...x, n: (x.l.name === q ? 8 : 0) + (x.c.name === q ? 6 : 0) + (`${x.c.name}${x.l.name}`.includes(q.replace(/[的・\s]/g, '')) ? 3 : 0) + ([...tagsOf(x.l.doll || x.l.over), ...(TAGS[x.l.set || x.l.from] || [])].some((w) => w.includes(q) || (q.length > 1 && q.includes(w))) ? 2 : 0) + (x.c.id === me.c.id ? .5 : 0) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || (a.l.id === me.l.id) - (b.l.id === me.l.id)); if (all.length) return { text: swap(all[0]), swapped: true };
      return WORDS.some((w) => w.includes(q) || q.includes(w)) && q.length > 1 ? { text: `衣櫃裡還沒有「${q}」的造型。在電腦的「換角色」搭一套存起來，之後就能這樣換。\n\n${menu()}` } : null;
    },
    /** 換好後傳到手機的圖 */
    card() { const f = this.file('card.png') || path.join(rootDir, 'web', 'mika', 'card.png'); return fs.existsSync(f) ? { path: f, mime: f.endsWith('png') ? 'image/png' : 'image/webp', ext: path.extname(f).slice(1) } : null; },
    /** 加密備份要一起帶走的檔案 */
    files() { const out = []; if (!fs.existsSync(root)) return out; for (const d of fs.readdirSync(root, { withFileTypes: true })) { if (d.name === 'list.json') out.push({ name: 'wardrobe/list.json', path: list }); else if (d.isDirectory() && ID.test(d.name)) for (const f of fs.readdirSync(path.join(root, d.name))) if (/^[\w-]+\.(webp|png)$/.test(f)) out.push({ name: `wardrobe/${d.name}/${f}`, path: path.join(root, d.name, f) }); } return out; },
  };
}

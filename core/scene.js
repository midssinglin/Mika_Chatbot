// 沉浸對話：Mika 的心情會隨對話累積、慢慢退回平常；進入某個狀態或說到關鍵詞時，從主人準備的資料夾隨機挑一張圖。
// 分數用固定規則算，不多問一次模型。關係是主僕、夥伴、朋友；不做戀愛或性方面的內容，分類和關鍵詞也不接受。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserError, now } from './util.js';
import { LEWD, kindOf } from './studio.js';
import { contested } from './lookup.js';
import { advance } from './guard.js';
import { heard, topicsOf } from '../web/tone.js';
import { DEFAULT, stateOf, settle, react, fresh, clean as cleanMood } from './mood.js';

const PACE = { few: 8, normal: 4, many: 2 };
const STATES = DEFAULT.states.filter((x) => x.id !== 'calm').map((x) => x.name);
export const DEFAULT_CATS = [...STATES.map((s) => ({ name: s, words: [], state: s })), { name: '早安', words: ['早安', '早上好'] }, { name: '晚安', words: ['晚安', '我要睡了'] }, { name: '吃飯', words: ['吃飯', '午餐', '晚餐', '宵夜', '零食', '餅乾'] }, { name: '生日', words: ['生日快樂'] }];
const ROMANCE = /戀愛|戀人|情侶|告白|接吻|親吻|親嘴|約會|曖昧|(情|性|色|肉)慾|泳裝|泳衣|比基尼|誘惑|撩人|18\s*禁|r-?18|成人向|床戲|工口|色色|瑟瑟|澀澀|老婆|女友|脫衣|脫掉|\b(ero|ecchi|kiss|dating|girlfriend|bikini|swimsuit)\b/i;
export const unfit = (t) => LEWD.test(t) || ROMANCE.test(t);
const cap = (n) => Math.max(0, Math.min(100, n)), num = (v, d) => (Number.isFinite(+v) ? cap(Math.round(+v)) : d);

export function createScene({ db, config, home = os.homedir(), random = Math.random }) {
  db.exec(`CREATE TABLE IF NOT EXISTS scene_kv(k TEXT PRIMARY KEY, v TEXT); CREATE TABLE IF NOT EXISTS scene_pic(id INTEGER PRIMARY KEY, cat TEXT, file TEXT, shown INTEGER DEFAULT 0, last TEXT, UNIQUE(cat,file));`);
  const cfg = () => config.get().scene, dir = () => cfg().dir || path.join(home, 'Pictures', 'Mika_Chatbot 情境');
  /** 主人改過的心情規則；沒改過就用預設（舊版只能調的四個平常值也照用） */
  const mood = () => cfg().mood || { ...DEFAULT, attrs: DEFAULT.attrs.map((a) => (a.key in (cfg().base || {}) ? { ...a, base: cfg().base[a.key] } : a)) };
  const load = () => { const s = JSON.parse(db.get(`SELECT v FROM scene_kv WHERE k='s'`)?.v || 'null'); return s || { m: fresh(mood()), at: Date.now(), state: mood().states.at(-1).name, gap: 99, stay: 0, over: [], day: '', grown: 0 }; }, save = (s) => db.run(`INSERT INTO scene_kv(k,v) VALUES('s',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`, JSON.stringify(s));
  const legal = (n) => typeof n === 'string' && n.trim() && n.length <= 20 && !/[\\/:*?"<>|\u0000-\u001f]|^\.|\.$|^\s|\s$/.test(n);
  /** 設定好的分類，加上資料夾裡多出來的子資料夾：名稱就是關鍵詞 */
  function cats() { const set = cfg().cats || DEFAULT_CATS, have = new Set(set.map((c) => c.name)); let subs = []; try { subs = fs.readdirSync(dir(), { withFileTypes: true }).filter((d) => d.isDirectory() && legal(d.name) && !have.has(d.name) && !unfit(d.name)).slice(0, 60).map((d) => ({ name: d.name, words: [d.name], found: true })); } catch { /* 還沒建立 */ } return [...set, ...subs]; }
  const pics = (cat) => { try { return fs.readdirSync(path.join(dir(), cat), { withFileTypes: true }).filter((f) => f.isFile() && /\.(png|jpe?g|webp|gif)$/i.test(f.name) && !unfit(f.name)).map((f) => f.name).slice(0, 5000); } catch { return []; } };
  /** 只讀情境資料夾裡面、檔頭真的是圖片的檔案 */
  function open(cat, file) {
    if (!legal(cat) || path.basename(file) !== file) return null; const p = path.join(dir(), cat, file); try { const root = fs.realpathSync(dir()), real = fs.realpathSync(p); if (!real.startsWith(root + path.sep)) return null; const size = fs.statSync(real).size; if (size < 100 || size > 15e6) return null; const fd = fs.openSync(real, 'r'), b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); fs.closeSync(fd); const k = b.toString('latin1', 0, 4) === 'GIF8' ? 'gif' : kindOf(b); return k ? { path: real, size, mime: `image/${k === 'jpg' ? 'jpeg' : k}`, ext: k } : null; } catch { return null; }
  }
  /** 看過的次數少的先出，全部看過一輪才會重複；壞掉的檔案跳過 */
  function draw(cat) {
    const count = new Map(db.all('SELECT file,shown,last FROM scene_pic WHERE cat=?', cat).map((r) => [r.file, r])), last = [...count.values()].sort((a, b) => (a.last < b.last ? 1 : -1))[0]?.file, all = pics(cat).map((f) => ({ f, n: count.get(f)?.shown || 0, r: random() + (f === last ? 1 : 0) })).sort((a, b) => a.n - b.n || a.r - b.r);
    for (const { f } of all.slice(0, 20)) if (open(cat, f)) { db.run('INSERT INTO scene_pic(cat,file,shown,last) VALUES(?,?,1,?) ON CONFLICT(cat,file) DO UPDATE SET shown=shown+1, last=excluded.last', cat, f, now()); return { id: db.get('SELECT id FROM scene_pic WHERE cat=? AND file=?', cat, f).id, cat }; } return null;
  }
  const get = (id) => { const r = db.get('SELECT * FROM scene_pic WHERE id=?', id), f = r && open(r.cat, r.file); return f ? { ...f, cat: r.cat, name: r.file } : null; };
  const meters = (s) => Object.fromEntries(mood().attrs.map((a) => [a.key, Math.round(s.m[a.key] || 0)])), today = () => new Date().toLocaleDateString('sv');
  function current() { const s = load(); s.m = settle(s.m, (Date.now() - s.at) / 36e5, mood()); return s; }

  /** 主人說了一句話：更新心情，決定這次要不要附圖，並給模型一段演出指示 */
  function hear(text, { phone = false, serious = false } = {}) {
    if (!cfg().on) return null; const t = String(text || '').replace(/【附件[\s\S]*$/, '').slice(0, 600), s = current(), away = (Date.now() - s.at) / 36e5; s.at = Date.now();
    if (heard(t) === 'care') { save(s); return { crisis: true }; }
    if (advance(t)) { save(s); return { state: s.state, meters: meters(s), prompt: '主人說到戀愛或性方面的話題。你不演這個，輕鬆帶開，換個話題，不責備。' }; }
    const M = mood(), calm = M.states.at(-1).name, up = (k, n) => { if (k in s.m) s.m[k] = cap(s.m[k] + n); }, r = react(s.m, t, M); s.m = r.m; if (away > 20 && db.get(`SELECT 1 x FROM scene_kv WHERE k='s'`)) { up('joy', 10); up('cling', 14); r.why.push('好一陣子沒聊，很高興看到主人'); }
    if (s.day !== today()) { s.day = today(); s.grown = 0; } for (const a of M.attrs) if (a.daily && s.grown < a.daily) up(a.key, .5); s.grown += .5;
    const was = s.state, now_ = stateOf(s.m, M), state = now_.name, moved = state !== was; s.state = state; s.stay = moved ? 0 : s.stay + 1; s.gap++;
    const busy = serious || !!contested(t) || t.length > 300 || topicsOf([t]).some((k) => ['money', 'stock', 'code'].includes(k)), list = cats(), min = PACE[cfg().pace] || 4; let pic = null, by = '';
    // 剛跨過門檻的分類。先記下來，免得一直重複觸發
    const crossed = []; for (const c of list) if (c.attr) { const v = s.m[c.attr] || 0, on = s.over.includes(c.name); if (!on && v >= c.min) { s.over.push(c.name); crossed.push(c); } else if (on && v < c.min - 8) s.over = s.over.filter((x) => x !== c.name); }
    if (!busy && (!phone || cfg().phone)) {
      const low = t.toLowerCase(), hit = list.map((c) => ({ c, n: Math.max(0, ...(c.words || []).filter((w) => w && low.includes(w.toLowerCase())).map((w) => w.length)) })).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => x.c), use = (l, why) => { for (const c of l) { if (pic) return; pic = draw(c.name); if (pic) by = why; } };
      if (s.gap >= 2 || s.lastCat !== hit[0]?.name) use(hit, '關鍵詞'); if (!pic) use(crossed, '門檻'); if (!pic && ((moved && s.gap >= min) || (state !== calm && s.gap >= min * 3))) use(list.filter((c) => c.state === state), '狀態');
      if (pic) { s.gap = 0; s.lastCat = pic.cat; }
    }
    save(s); const bond = !('bond' in s.m) ? '是夥伴' : s.m.bond >= 70 ? '是老搭檔，默契很好' : s.m.bond >= 35 ? '已經很熟' : '還在互相認識';
    const prompt = busy ? '主人在談正事：用清楚可靠的語氣，不演。' : `沉浸對話進行中。你現在的心情：${state}（${now_.act}）。${r.why.length ? `原因：${r.why.slice(0, 2).join('、')}。` : ''}你和主人${bond}。
- 心情用語氣表現，不要報數值，也不要說「我現在的狀態是」。${pic ? `\n- 這則回覆會附上一張你「${pic.cat}」的圖，內容可以自然呼應，但不要描述圖裡的細節，你看不到圖。` : ''}
- 你們是夥伴和朋友，不演戀愛或性方面的互動。不要讓主人因為要離開、去忙或去找別人而內疚。
- 主人要查資料或辦事時照常使用工具，事實不可以為了劇情亂編。`;
    return { state, moved, meters: meters(s), pic, by, prompt, busy };
  }
  function clean(list) {
    if (!Array.isArray(list) || list.length > 60) throw new UserError('分類太多了，最多 60 個'); const seen = new Set();
    return list.map((c) => { const name = String(c.name || '').trim(), words = [...new Set((c.words || []).map((w) => String(w).trim()).filter(Boolean))].slice(0, 30); if (!legal(name)) throw new UserError(`「${name || '（空白）'}」不能當資料夾名稱。請用 20 字以內，不含 \\ / : * ? " < > |`); if (seen.has(name)) throw new UserError(`「${name}」重複了`); seen.add(name); const bad = [name, ...words].find(unfit); if (bad) throw new UserError(`「${bad}」不能用。沉浸對話是夥伴和朋友的互動，不做戀愛或性方面的分類。`); if (words.some((w) => w.length > 20)) throw new UserError('關鍵詞每個最多 20 字'); return { name, words, ...(mood().states.some((x) => x.name === c.state) ? { state: c.state } : mood().attrs.some((x) => x.key === c.attr) ? { attr: c.attr, min: num(c.min, 70) } : {}) }; });
  }
  return {
    hear, get, dir, clean,
    status() { const s = current(), M = mood(); return { on: !!cfg().on, dir: dir(), custom: !!cfg().dir, exists: fs.existsSync(dir()), phone: cfg().phone, pace: cfg().pace, length: cfg().length, mood: M, changed: !!cfg().mood, state: stateOf(s.m, M).name, meters: meters(s), names: Object.fromEntries(M.attrs.map((a) => [a.key, a.name])), states: M.states.map((x) => x.name), cats: cats().map((c) => ({ ...c, n: pics(c.name).length })) }; },
    set(b) {
      const p = {}; if ('on' in b) p.on = !!b.on; if ('phone' in b) p.phone = !!b.phone; if (Object.hasOwn(PACE, b.pace || '')) p.pace = b.pace; if (['short', 'auto', 'long'].includes(b.length)) p.length = b.length; if ('dir' in b) { const d = String(b.dir || '').trim(); if (d && !path.isAbsolute(d)) throw new UserError('資料夾請填完整位置，例如 D:\\圖片\\Mika'); p.dir = d; }
      if ('mood' in b) {
        const was = mood(), M = b.mood ? cleanMood(b.mood, unfit) : null, next = M || DEFAULT, name = new Map(was.states.map((x) => [x.name, next.states.find((y) => y.id === x.id)?.name]));
        // 狀態改名時，圖片分類跟著改；刪掉的就不再看心情
        const list = (cfg().cats || DEFAULT_CATS).map((c) => { if (!c.state && !c.attr) return c; const { state, attr, min, ...rest } = c; return state ? (name.get(state) ? { ...rest, state: name.get(state) } : rest) : next.attrs.some((a) => a.key === attr) ? c : rest; }); p.mood = M; p.base = {}; if (cfg().cats || M) p.cats = list;
      }
      if (b.cats) p.cats = clean(b.cats); config.set({ scene: p }); return this.status();
    },
    /** 建立資料夾，已經有的不動 */
    make() { try { for (const c of cats()) fs.mkdirSync(path.join(dir(), c.name), { recursive: true }); } catch (e) { throw new UserError(`沒辦法建立資料夾：${dir()}（${e.code}）`); } return this.status(); },
    sample(cat) { const p = legal(cat) && draw(cat); if (!p) throw new UserError(`「${cat}」裡還沒有可以用的圖片`); return p; },
    /** 試一句話會怎麼變，不會真的改到心情 */
    probe(text) { const s = current(), M = mood(), t = String(text || '').slice(0, 300), r = react(s.m, t, M), to = { m: r.m }; return { hits: r.hits, before: meters(s), after: meters(to), from: stateOf(s.m, M).name, to: stateOf(r.m, M).name }; },
    reset() { db.run('DELETE FROM scene_kv'); return this.status(); },
    quick(t) {
      if (/^(開啟|打開|進入|開始|切換到?)\s*沉浸(式)?(模式|對話)?$/.test(t)) { config.set({ scene: { on: true } }); return '（轉了一圈坐好）沉浸對話開始！從現在起我的心情會跟著你說的話變。想結束就說「結束沉浸模式」。'; } if (/^(關閉|關掉|離開|結束|停止)\s*沉浸(式)?(模式|對話)?$/.test(t)) { config.set({ scene: { on: false } }); return '好，沉浸對話先到這裡。心情我會記著，下次接著聊。'; }
      if (cfg().on && /^(mika|你)?\s*(現在|今天)?的?心情(怎麼樣|怎樣|如何|好不好)?$/i.test(t)) { const s = current(), M = mood(), m = meters(s); return `現在是「${stateOf(s.m, M).name}」。\n${M.attrs.map((a) => `${a.name} ${m[a.key]}`).join('、')}`; } return null;
    },
  };
}

// 心情的規則：有哪些數值、什麼話加減多少、什麼時候算什麼狀態。全部可以在設定頁改；這裡是預設值和計算方法。
import { UserError } from './util.js';
import { heard, feelOf } from '../web/tone.js';
const w = (s) => s.split(' ');
export const DEFAULT = {
  half: 3, // 幾小時退回一半
  attrs: [
    { key: 'joy', name: '開心', base: 55 }, { key: 'cling', name: '黏人', base: 45, talk: 2 }, { key: 'pride', name: '傲嬌', base: 45 }, { key: 'play', name: '玩心', base: 40, talk: 1 },
    { key: 'energy', name: '精神', base: 72, clock: true, talk: -1 }, { key: 'care', name: '擔心', base: 8 }, { key: 'bond', name: '默契', base: 10, keep: true, daily: 6 },
  ],
  rules: [
    { why: '被主人稱讚', words: w('好可愛 好棒 真棒 厲害 謝謝 感謝 辛苦了 做得好 聰明 好乖'), add: { joy: 14, pride: 14, bond: 1 } }, { why: '有零食或被摸頭', words: w('餅乾 零食 點心 獎勵 摸摸頭 摸頭 拍拍頭'), add: { joy: 12, cling: 12 } },
    { why: '被念了幾句', words: w('笨蛋 好笨 很笨 真笨 好爛 很爛 沒用 很慢 太慢 不理你 討厭你 煩死你'), add: { joy: -16, pride: 12 } }, { why: '主人來和好', words: w('對不起 抱歉 別生氣 不要生氣 原諒我 開玩笑的'), add: { joy: 14, pride: -14 } },
    { why: '主人想玩', words: w('來玩 一起玩 陪我玩 無聊 講個笑話 說個笑話 唱歌 跳舞 猜謎 故事'), add: { play: 20, joy: 6, energy: 5 } }, { why: '有好消息', words: w('恭喜 考上 通過了 成功了 太好了 完成了 搞定了 好消息'), add: { joy: 16, play: 8 } },
    { why: '準備睡覺', words: w('晚安 想睡 好睏 要睡了'), add: { energy: -30 } }, { why: '主人來打招呼', words: w('早安 我回來了 在嗎 哈囉'), add: { joy: 6, cling: 8 } },
  ],
  // 從上面開始比對，第一個符合的就是現在的狀態
  states: [
    { id: 'worry', name: '擔心', when: [['care', '>=', 50]], act: '收起玩鬧，先關心主人，話放短、放慢' }, { id: 'sleepy', name: '想睡', when: [['energy', '<=', 22]], act: '迷迷糊糊、句子變短，會打哈欠' },
    { id: 'huff', name: '鬧脾氣', when: [['joy', '<=', 34], ['pride', '>=', 55]], act: '輕哼、嘴硬，但還是會好好回答，給個台階就下' }, { id: 'sad', name: '委屈', when: [['joy', '<=', 34]], act: '有點低落，聲音變小，仍然願意把事情做好' },
    { id: 'proud', name: '得意', when: [['pride', '>=', 70], ['joy', '>=', 60]], act: '被肯定了很得意，忍不住討拍，但嘴上說這沒什麼' }, { id: 'play', name: '想玩', when: [['play', '>=', 68]], act: '玩心大起，小劇場變多，會提議一個小遊戲或小任務' },
    { id: 'happy', name: '開心', when: [['joy', '>=', 76]], act: '尾巴搖個不停，話比平常多一點' }, { id: 'cling', name: '黏人', when: [['cling', '>=', 74]], act: '想待在主人旁邊，會湊過來找話聊' }, { id: 'calm', name: '平靜', when: [], act: '放鬆自在，語氣輕快' },
  ],
};
const cap = (n) => Math.max(0, Math.min(100, n)), rested = (base, d = new Date()) => { const h = d.getHours(); return h >= 7 && h < 23 ? base : h >= 23 || h < 1 ? base / 2 : base / 4; };
export const usual = (a, d) => (a.clock ? rested(a.base, d) : a.base);
export const fresh = (M, d) => Object.fromEntries(M.attrs.map((a) => [a.key, usual(a, d)]));
const holds = (m, [k, op, n]) => (op === '<=' ? (m[k] ?? 50) <= n : (m[k] ?? 50) >= n);
export const stateOf = (m, M = DEFAULT) => M.states.find((s) => s.when.every((c) => holds(m, c))) || M.states.at(-1);
/** 時間過去，慢慢退回平常；設成「不會退」的不動 */
export function settle(m, hours, M = DEFAULT, d) { const k = 0.5 ** (hours / M.half), out = {}; for (const a of M.attrs) { const b = usual(a, d), v = m[a.key] ?? b; out[a.key] = a.keep ? v : b + (v - b) * k; } return out; }
export function react(m, text, M = DEFAULT) {
  const out = { ...m }, why = [], hits = [], low = String(text).toLowerCase(), add = (o) => { for (const [k, v] of Object.entries(o)) if (k in out) out[k] = cap(out[k] + v); };
  for (const r of M.rules) { const x = r.words.find((y) => low.includes(y.toLowerCase())); if (x) { add(r.add); why.push(r.why); hits.push({ why: r.why, word: x, add: r.add }); } }
  if (feelOf(text)?.feel === 'joy' && !hits.some((h) => h.add.joy > 0)) { add({ joy: 14 }); why.push('主人有開心的事'); hits.push({ why: '主人有開心的事', word: '自動判斷', add: { joy: 14 } }); }
  if (heard(text) === 'comfort') { add({ care: 50, play: -20, joy: -4 }); why.push('主人看起來累了或心情不好'); hits.push({ why: '主人看起來累了或心情不好', word: '自動判斷', add: { care: 50 } }); }
  // 擔心不會無限累加；主人聊開了就慢慢放下，有好事放得更快
  const c = M.attrs.find((a) => a.key === 'care'); if (c && out.care > c.base) out.care = heard(text) === 'comfort' ? Math.min(out.care, 78) : Math.max(c.base, out.care - (feelOf(text)?.feel === 'joy' || ['praise', 'play', 'hello'].includes(heard(text)) || /不想(再)?(聊|講|談|說|提)|換個話題/.test(text) ? 34 : 14));
  add(Object.fromEntries(M.attrs.filter((a) => a.talk).map((a) => [a.key, a.talk]))); return { m: out, why, hits };
}
/** 檢查主人改過的設定。unfit：不接受的詞 */
export function clean(b, unfit) {
  const bad = (t) => { throw new UserError(t); }, text = (v, max, what) => { v = String(v ?? '').replace(/\s+/g, ' ').trim(); if (!v) bad(`${what}不能空白`); if (v.length > max) bad(`${what}「${v.slice(0, 12)}…」太長，最多 ${max} 字`); if (unfit(v)) bad(`「${v.slice(0, 20)}」不能用。這裡是夥伴和朋友的互動，不做戀愛或性方面的設定。`); return v; }, int = (v, lo, hi, d) => (Number.isFinite(+v) && v !== '' ? Math.min(hi, Math.max(lo, Math.round(+v))) : d), uniq = (l, what) => { const s = new Set(); for (const x of l) { if (s.has(x)) bad(`${what}「${x}」重複了`); s.add(x); } };
  if (!Array.isArray(b?.attrs) || !Array.isArray(b.rules) || !Array.isArray(b.states)) bad('設定的格式不對'); if (b.attrs.length < 1 || b.attrs.length > 12) bad('數值要有 1 到 12 項'); if (b.rules.length > 40) bad('規則最多 40 條'); if (b.states.length < 1 || b.states.length > 20) bad('狀態要有 1 到 20 個');
  const attrs = b.attrs.map((a) => ({ key: /^[a-z]\w{0,15}$/i.test(a.key || '') ? a.key : bad('數值代號不對'), name: text(a.name, 6, '數值名稱'), base: int(a.base, 0, 100, 50), ...(a.keep ? { keep: true } : {}), ...(a.clock ? { clock: true } : {}), ...(int(a.talk, -10, 10, 0) ? { talk: int(a.talk, -10, 10, 0) } : {}), ...(a.daily ? { daily: int(a.daily, 0, 50, 6) } : {}) })), keys = new Set(attrs.map((a) => a.key)); uniq(attrs.map((a) => a.key), '數值代號'); uniq(attrs.map((a) => a.name), '數值');
  const rules = b.rules.map((r) => { const why = text(r.why, 20, '規則名稱'), words = [...new Set((r.words || []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 40).map((x) => text(x, 20, '關鍵詞')), add = Object.fromEntries(Object.entries(r.add || {}).filter(([k]) => keys.has(k)).map(([k, v]) => [k, int(v, -50, 50, 0)]).filter(([, v]) => v)); if (!words.length) bad(`「${why}」還沒有關鍵詞`); return { why, words, add }; });
  const states = b.states.map((s, i) => { const name = text(s.name, 10, '狀態名稱'); if (/[\\/:*?"<>|.]/.test(name)) bad(`狀態名稱「${name}」會當資料夾名稱，不能有 \\ / : * ? " < > | .`); const when = (s.when || []).filter((c) => keys.has(c[0])).slice(0, 3).map(([k, op, n]) => [k, op === '<=' ? '<=' : '>=', int(n, 0, 100, 50)]); return { id: /^\w{1,16}$/.test(s.id || '') ? s.id : `s${Date.now().toString(36)}${i}`, name, when: i === b.states.length - 1 ? [] : when.length ? when : bad(`「${name}」還沒有條件`), act: text(s.act, 120, `「${name}」的表現`) }; }); uniq(states.map((s) => s.name), '狀態'); uniq(states.map((s) => s.id), '狀態代號');
  return { half: Math.min(72, Math.max(.5, +b.half || 3)), attrs, rules, states };
}

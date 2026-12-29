// 看懂中文的日期時間：「明天下午三點」「10 分鐘後」「下週五」「每月 5 號」。不經過模型，所以不會算錯日期。
const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const N = '(\\d{1,4}|[零〇一二兩两三四五六七八九十]{1,4})', W = '(?:週|周|星期|禮拜|礼拜)', P = '(凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜裡|半夜|午夜|睡前)';
const num = (s) => { if (/^\d+$/.test(s)) return +s; const i = s.indexOf('十'); if (i < 0) return [...s].reduce((a, c) => a * 10 + CN[c], 0); return (i ? CN[s[0]] : 1) * 10 + (i + 1 < s.length ? CN[s[i + 1]] : 0); };
const DEF = { 凌晨: 1, 清晨: 6, 早上: 9, 早晨: 8, 上午: 10, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20, 夜裡: 22, 半夜: 24, 午夜: 24, 睡前: 22 };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; }, dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()), lastDay = (y, m) => new Date(y, m + 1, 0).getDate();
const wday = (c) => ('日天'.includes(c) ? 0 : /\d/.test(c) ? +c % 7 : CN[c]);
/** 下一個月或年的同一天；沒有那一天就取月底 */
export function nextSame(at, unit, day = at.getDate()) { const y = at.getFullYear() + (unit === 'year' ? 1 : 0), m = at.getMonth() + (unit === 'month' ? 1 : 0), f = new Date(y, m, 1); return new Date(f.getFullYear(), f.getMonth(), Math.min(day, lastDay(f.getFullYear(), f.getMonth())), at.getHours(), at.getMinutes()); }

/**
 * 回傳 { at, end, hasDay, hasTime, repeat, rest }，看不出時間就回傳 null。
 * repeat：{ days: '12345' } 或 { unit: 'month' | 'year' }；rest：去掉時間後剩下的字
 */
export function parseWhen(input, base = new Date()) {
  let s = String(input || '').replace(/[０-９：／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/点/g, '點').replace(/号/g, '號').replace(/后/g, '後').replace(/钟/g, '鐘').replace(/时/g, '時').replace(/分钟/g, '分鐘');
  const take = (re) => { const m = s.match(re); if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return m; };
  let day = null, at = null, period = '', repeat = null, m, today = dayOf(base), soft = false, minutes = 0;
  // 多久之後
  if ((m = take(new RegExp(`(?:再?過\\s*)?(?:(半)\\s*(?:個)?\\s*(小時|鐘頭)|${N}\\s*(?:個)?\\s*(半)?\\s*(分鐘|分|小時|鐘頭|天|日|週|周|星期|禮拜|月)(半)?)\\s*(?:鐘)?\\s*(?:之後|以後|後)`))) || (m = take(new RegExp(`再?過\\s*(?:(半)\\s*(?:個)?\\s*(小時|鐘頭)|${N}\\s*(?:個)?\\s*(半)?\\s*(分鐘|小時|鐘頭|天|週|星期|禮拜|月)(半)?)`)))) {
    const n = m[1] ? .5 : num(m[3]) + (m[4] || m[6] ? .5 : 0), u = m[2] || m[5];
    if (/分/.test(u)) at = new Date(+base + n * 60e3); else if (/時|頭/.test(u)) at = new Date(+base + n * 36e5);
    else if (u === '月') { day = dayOf(nextSame(addDays(today, 0), 'month')); for (let i = 1; i < Math.floor(n); i++) day = dayOf(nextSame(day, 'month', today.getDate())); } else day = addDays(today, Math.round(n * (/天|日/.test(u) ? 1 : 7)));
  }
  // 重複
  if (!at && !day) {
    if ((m = take(new RegExp(`(?:每個?)?(?:平日|工作日|上班日)(?:的)?(?:每天)?`)))) repeat = { days: '12345' };
    else if ((m = take(new RegExp(`每個?(?:${W})\\s*([一二三四五六日天1-7](?:[、,和跟 ]*(?:${W})?[一二三四五六日天])*)`)))) repeat = { days: [...new Set([...m[1].replace(new RegExp(W, 'g'), '')].filter((c) => /[一二三四五六日天1-7]/.test(c)).map(wday))].sort().join('') };
    else if ((m = take(/每個?週末|每個?周末/))) repeat = { days: '06' };
    else if ((m = take(new RegExp(`每個?月\\s*(?:的)?\\s*(?:${N}\\s*[號日]|(月底|最後一天))`)))) { const d = m[2] ? 31 : num(m[1]); if (d < 1 || d > 31) return null; const f = (y, mo) => new Date(y, mo, Math.min(d, lastDay(y, mo))); day = f(today.getFullYear(), today.getMonth()); repeat = { unit: 'month', day: d }; soft = 'month'; }
    else if ((m = take(new RegExp(`每年\\s*(?:的)?\\s*${N}\\s*月\\s*${N}\\s*[號日]?`)))) { day = new Date(today.getFullYear(), num(m[1]) - 1, num(m[2])); repeat = { unit: 'year', day: num(m[2]) }; soft = 'year'; }
    else if ((m = take(/每(天|日|晚|早)(上)?/))) { repeat = { days: '0123456' }; if (m[1] === '晚') period = '晚上'; if (m[1] === '早') period = '早上'; }
  }
  // 哪一天
  if (!at && !day && !repeat) {
    if ((m = take(/大後天/))) day = addDays(today, 3); else if ((m = take(/後天/))) day = addDays(today, 2);
    else if ((m = take(/明(天|日|早|晚)(?:上)?/))) { day = addDays(today, 1); period = { 早: '早上', 晚: '晚上' }[m[1]] || ''; } else if ((m = take(/今(天|日|早|晚)(?:上)?/))) { day = today; period = { 早: '早上', 晚: '晚上' }[m[1]] || ''; }
    else if ((m = take(new RegExp(`(下下|下|這|本)?\\s*個?\\s*${W}\\s*(末|[一二三四五六日天1-7])`)))) {
      const w = m[2] === '末' ? 6 : wday(m[2]), mon = addDays(today, -((today.getDay() + 6) % 7)), off = (w + 6) % 7;
      if (m[1]) day = addDays(mon, off + ({ 下: 7, 下下: 14 }[m[1]] || 0)); else { day = addDays(today, (w - today.getDay() + 7) % 7); soft = 'week'; }
    } else if ((m = take(new RegExp(`(下下|下)\\s*個?\\s*${W}(?!末)`)))) day = addDays(today, -((today.getDay() + 6) % 7) + (m[1] === '下' ? 7 : 14));
    else if ((m = take(/(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*[日號]?(?:T|\b)?/))) day = new Date(+m[1], +m[2] - 1, +m[3]);
    else if ((m = take(new RegExp(`(明年|今年)?\\s*${N}\\s*月\\s*${N}\\s*[號日]?`)))) { day = new Date(today.getFullYear() + (m[1] === '明年' ? 1 : 0), num(m[2]) - 1, num(m[3])); if (!m[1]) soft = 'year'; if (day.getDate() !== num(m[3])) return null; }
    else if ((m = take(/(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/)) && +m[1] <= 12 && +m[2] <= 31) { day = new Date(today.getFullYear(), +m[1] - 1, +m[2]); soft = 'year'; }
    else if ((m = take(new RegExp(`(下個?月|這個?月|本月)?\\s*(?:的)?\\s*(?:${N}\\s*[號]|(月?底))`))) && (m[2] || m[1] || m[3] === '月底')) { const add = /下/.test(m[1] || '') ? 1 : 0, f = new Date(today.getFullYear(), today.getMonth() + add, 1), d = m[3] ? 31 : num(m[2]); if (d < 1 || d > 31) return null; day = new Date(f.getFullYear(), f.getMonth(), Math.min(d, lastDay(f.getFullYear(), f.getMonth()))); if (!m[1]) soft = 'month'; }
  }
  // 幾點
  const CLOCK = `(?:${P})?\\s*(?:的)?\\s*(?:(\\d{1,2}):(\\d{2})(?::\\d{2})?\\s*(am|pm)?|${N}\\s*(?:點|時(?!間|候))\\s*(?:(半)|(整)|([一三])刻|${N}\\s*分?)?(?:鐘)?|(\\d{1,2})\\s*(am|pm))`;
  const read = (x, per) => { const p = x[1] || per || (/pm/i.test(x[4] || x[11] || '') ? '下午' : /am/i.test(x[4] || x[11] || '') ? '早上' : ''), h = x[2] ? +x[2] : x[5] ? num(x[5]) : +x[10], mi = x[2] ? +x[3] : x[6] ? 30 : x[8] ? CN[x[8]] * 15 : x[9] ? num(x[9]) : 0; if (h > 24 || mi > 59) return null; let hh = h; if (/下午|傍晚|晚上|夜裡|睡前/.test(p) && h < 12) hh = h + 12; else if (/晚上|夜裡|睡前|半夜|午夜/.test(p) && h === 12) hh = 24; else if (/凌晨|早上/.test(p) && h === 12) hh = /凌晨/.test(p) ? 0 : 12; else if (p === '中午' && h < 5) hh = h + 12; return { h: hh, mi, p, vague: !p && h >= 1 && h <= 12 && !(x[2]?.length === 2 && x[2][0] === '0') }; };
  let t = null, end = null;
  if (!at) {
    const re = new RegExp(CLOCK, 'i'), x = s.match(re);
    if (x) {
      t = read(x, period); if (!t) return null; let tail = s.slice(x.index + x[0].length); const y = tail.match(new RegExp(`^\\s*(?:到|至|~|～|-|–|—)\\s*${CLOCK}`, 'i'));
      if (y) { const e = read(y, y[1] || (t.p && !/早|上午/.test(t.p) ? t.p : '')); if (e) { end = e; tail = tail.slice(y[0].length); } } s = s.slice(0, x.index) + ' ' + tail;
    } else if ((m = take(new RegExp(P))) || period) { const p = m?.[1] || period; t = { h: DEF[p], mi: 0, p, guess: true }; }
    if (!day && !repeat && !t) return null;
    if (t?.vague) { const pm = t.h < 7 || t.h === 12 ? t.h % 12 + 12 : t.h; if (day && +day !== +today) t.h = pm; else { const go = [t.h, t.h % 12 + 12].find((h) => (h >= 7 || base.getHours() < 5) && +new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, t.mi) > +base); if (go !== undefined && !repeat) t.h = go; else t.h = pm; } }
    if (t && /晚上|夜裡/.test(period) && t.h < 6) t.h += 24;
    if (t && /半夜|午夜/.test(t.p) && t.h < 6 && day) t.h += 24;
    const d0 = day || today, hh = t ? t.h : 9; at = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), hh, t?.mi || 0);
    if (at <= base) { if (!day && !repeat) at = addDays(at, 1); else if (soft === 'week') at = addDays(at, 7); else if (soft) at = nextSame(at, soft, repeat?.day || at.getDate()); }
  }
  if (end) { let e = new Date(at.getFullYear(), at.getMonth(), at.getDate(), end.h, end.mi); if (end.vague && e <= at) e = new Date(+e + 12 * 36e5); if (e <= at) e = addDays(e, 1); end = e; }
  else if (t && (m = take(new RegExp(`(?:開|共|約|大約)?\\s*(?:(半)\\s*個?小時|${N}\\s*個?(半)?\\s*(小時|鐘頭|分鐘))`)))) { minutes = m[1] ? 30 : /分/.test(m[4]) ? num(m[2]) : num(m[2]) * 60 + (m[3] ? 30 : 0); end = new Date(+at + minutes * 60e3); }
  if (Number.isNaN(+at)) return null;
  return { at, end, hasDay: !!day, hasTime: !day && !repeat ? true : !!t, repeat, rest: s.replace(/\s+/g, ' ').trim() };
}
const WD = '日一二三四五六', two = (n) => String(n).padStart(2, '0');
/** 唸給人聽的時間：今天／明天／1 月 5 日（週一）15:00 */
export function sayWhen(d, base = new Date(), { time = true } = {}) {
  const n = Math.round((dayOf(d) - dayOf(base)) / 864e5), head = { 0: '今天', 1: '明天', 2: '後天' }[n] || `${d.getFullYear() !== base.getFullYear() ? d.getFullYear() + ' 年 ' : ''}${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return `${head}（週${WD[d.getDay()]}）${time ? ` ${two(d.getHours())}:${two(d.getMinutes())}` : ''}`;
}
export const sayRepeat = (r) => (r?.unit === 'month' ? `每月 ${r.day >= 31 ? '最後一天' : r.day + ' 號'}` : r?.unit === 'year' ? '每年' : r?.days === '0123456' ? '每天' : r?.days === '12345' ? '平日' : r?.days ? `每週${[...r.days].map((d) => WD[d]).join('、')}` : '');

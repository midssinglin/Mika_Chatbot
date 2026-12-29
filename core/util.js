// 共用小工具：時間、CSV、RSS、網路抓取、工具參數定義

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const now = () => new Date().toISOString();
export const daysAgo = (n, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() - n); return ymd(d); };
export const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
export const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };

/** 拋出這個錯誤時，訊息會原樣給使用者看 */
export class UserError extends Error {}

// ---------- 工具參數定義 ----------
export const str = (description) => ({ type: 'string', description });
export const num = (description) => ({ type: 'number', description });
export const int = (description) => ({ type: 'integer', description });
export const bool = (description) => ({ type: 'boolean', description });
export const pick = (values, description) => ({ type: 'string', enum: values, description });
export const opt = (schema) => ({ ...schema, _opt: true });
export function params(props = {}) {
  const properties = {}, required = [];
  for (const [k, v] of Object.entries(props)) {
    const { _opt, ...rest } = v;
    properties[k] = rest;
    if (!_opt) required.push(k);
  }
  return { type: 'object', properties, required };
}

/** 檢查並轉型參數；本地模型常把數字寫成字串，這裡一併處理 */
export function checkArgs(schema, args) {
  const out = {};
  if (args == null || typeof args !== 'object' || Array.isArray(args)) args = {};
  for (const [k, s] of Object.entries(schema.properties)) {
    let v = args[k];
    if (v === undefined || v === null || v === '') {
      if (schema.required.includes(k)) throw new UserError(`缺少必要欄位「${k}」（${s.description || ''}）`);
      continue;
    }
    if (s.type === 'number' || s.type === 'integer') {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
      if (!Number.isFinite(n)) throw new UserError(`「${k}」要是數字，收到的是「${clip(v, 30)}」`);
      v = s.type === 'integer' ? Math.round(n) : n;
    } else if (s.type === 'boolean') v = v === true || v === 'true' || v === 1;
    else if (s.type === 'string') v = typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (s.enum && !s.enum.includes(v)) throw new UserError(`「${k}」只能是：${s.enum.join('、')}`);
    out[k] = v;
  }
  return out;
}

// ---------- 日期解析（西元、民國、無分隔） ----------
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  let m = s.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/) || s.match(/^(\d{4})\D(\d{1,2})\D(\d{1,2})/) || s.match(/^(\d{2,3})\D(\d{1,2})\D(\d{1,2})/) || s.match(/^(\d{3})(\d{2})(\d{2})$/);
  if (!m) return null;
  let y = +m[1]; const mo = +m[2], d = +m[3];
  if (y < 1000) y += 1911;
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}
export const parseTime = (raw) => { const m = String(raw ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m && +m[1] < 24 ? `${pad(+m[1])}:${m[2]}${m[3] ? ':' + m[3] : ''}` : null; };
export function parseMoney(raw) {
  if (raw == null || String(raw).trim() === '') return null;
  let s = String(raw).replace(/[,\s$＄元]|NT|TWD/gi, '');
  if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// ---------- CSV ----------
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.slice(0, 2000).split(/\r?\n/).find((l) => l.trim()) || '';
  const delim = [',', '\t', ';', '|'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

/** 依關鍵字找欄位；回傳 {欄名: 索引} 與表頭所在列 */
export function findHeader(rows, spec, need) {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const map = {}, used = new Set();
    for (const [key, words] of Object.entries(spec)) {
      for (const w of words) {
        const at = rows[i].findIndex((c, j) => !used.has(j) && c.toLowerCase().includes(w.toLowerCase()));
        if (at >= 0) { map[key] = at; used.add(at); break; }
      }
    }
    if (need.every((k) => (Array.isArray(k) ? k.some((x) => x in map) : k in map))) return { map, row: i };
  }
  return null;
}

// ---------- RSS / Atom ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decodeEntities = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
export const stripTags = (s) => decodeEntities(decodeEntities(String(s ?? '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
export function parseFeed(xml) {
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
  };
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.map((b) => {
    let link = decodeEntities(tag(b, 'link'));
    if (!link) link = decodeEntities((b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '');
    const date = new Date(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    return { title: stripTags(tag(b, 'title')), link, source: stripTags(tag(b, 'source')), summary: stripTags(tag(b, 'description') || tag(b, 'summary')), published: isNaN(date) ? now() : date.toISOString() };
  }).filter((x) => x.title && /^https?:\/\//.test(x.link));
}

// ---------- 網路 ----------
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
export async function fetchText(url, { headers = {}, timeout = 15000 } = {}) {
  let r;
  try { r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*', ...headers }, signal: AbortSignal.timeout(timeout) }); }
  catch (e) { throw new UserError(`連不上 ${new URL(url).host}（${e.name === 'TimeoutError' ? '逾時' : '網路錯誤'}）`); }
  if (!r.ok) throw new UserError(`${new URL(url).host} 回應錯誤 ${r.status}${r.status === 429 ? '，查詢太頻繁，請稍後再試' : ''}`);
  return r.text();
}
export async function fetchJson(url, o) {
  const t = await fetchText(url, o);
  try { return JSON.parse(t); } catch { throw new UserError(`${new URL(url).host} 回傳的格式看不懂`); }
}

/** 逐行差異，給「改造應用」的預覽用 */
export function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n');
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a1 = A.slice(s, A.length - e), b1 = B.slice(s, B.length - e), out = [];
  for (const l of A.slice(Math.max(0, s - 2), s)) out.push([' ', l]);
  if (a1.length * b1.length > 4e6) { a1.forEach((l) => out.push(['-', l])); b1.forEach((l) => out.push(['+', l])); }
  else {
    const n = a1.length, m = b1.length, L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a1[i] === b1[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a1[i] === b1[j]) { out.push([' ', a1[i]]); i++; j++; }
      else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) out.push(['-', a1[i++]]);
      else out.push(['+', b1[j++]]);
    }
  }
  for (const l of A.slice(A.length - e, A.length - e + 2)) out.push([' ', l]);
  return out;
}

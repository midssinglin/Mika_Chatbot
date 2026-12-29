// 輸出檔案：Excel、CSV、Markdown、純文字、可列印的報告。全部在本機產生，存在 data/files/
import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { UserError, parseCsv, clip, now, ymd, daysAgo, str, opt, pick, params } from './util.js';
import { rmSync } from './rm.js';

export const FORMATS = { xlsx: ['Excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], csv: ['CSV', 'text/csv; charset=utf-8'], html: ['可列印報告', 'text/html; charset=utf-8'], md: ['Markdown', 'text/markdown; charset=utf-8'], txt: ['文字檔', 'text/plain; charset=utf-8'] };

// ---------- ZIP 與 Excel ----------
export function zip(entries) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46), crc = crc32(raw);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, d, e]);
}
const xml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const width = (v) => [...String(v ?? '')].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2.1 : 1.1), 0);
/** sheets: [{ name, rows: [[標題…], [值…]] }]，第一列當標題 */
export function xlsx(sheets) {
  const used = new Set(), names = sheets.map((s, i) => { const base = (s.name || `工作表${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || `工作表${i + 1}`; let n = base, k = 2; while (used.has(n.toLowerCase())) n = `${base} ${k++}`; used.add(n.toLowerCase()); return n; });
  const sheet = ({ rows }, i) => {
    const cols = Math.max(1, ...rows.map((r) => r.length)), ref = `A1:${col(cols - 1)}${Math.max(1, rows.length)}`;
    const cell = (v, r, c) => { const at = `${col(c)}${r + 1}`; if (v === null || v === undefined || v === '') return ''; if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${at}" s="${r ? 2 : 1}"><v>${v}</v></c>`; return `<c r="${at}" t="inlineStr"${r ? '' : ' s="1"'}><is><t xml:space="preserve">${xml(clip(v, 32000))}</t></is></c>`; };
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${Array.from({ length: cols }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(60, Math.max(8, ...rows.slice(0, 300).map((r) => width(r[c]) + 2))).toFixed(1)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, y, x)).join('')}</row>`).join('')}</sheetData>${rows.length > 1 ? `<autoFilter ref="${ref}"/>` : ''}</worksheet>`;
  };
  const NS = 'http://schemas.openxmlformats.org', head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ['[Content_Types].xml', `${head}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${head}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${head}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${head}<Relationships xmlns="${NS}/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${head}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##;-#,##0.##;0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EEE9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s, i)]),
  ]);
}
/** 開頭是 = + - @ 的文字，Excel 打開 CSV 時會當成公式執行，前面補一個單引號 */
export const toCsv = (rows) => '\ufeff' + rows.map((r) => r.map((v) => { let s = v === null || v === undefined ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?[\d,]+(\.\d+)?%?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n') + '\r\n';
/** 看起來是數字才轉；保留 0912…、超長編號這類文字 */
const typed = (v) => { const s = v.trim(); return /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(s) && !/^-?0\d/.test(s) && s.replace(/\D/g, '').length <= 15 ? Number(s.replace(/,/g, '')) : s; };
export function sheetsFromText(text, title) {
  const out = []; let cur = { name: title, lines: [] };
  for (const l of text.replace(/^```\w*\n|\n```\s*$/g, '').split('\n')) { const m = l.match(/^#+\s*(.+?)\s*$/); if (m) { if (cur.lines.some((x) => x.trim())) out.push(cur); cur = { name: m[1], lines: [] }; } else cur.lines.push(l); }
  if (cur.lines.some((x) => x.trim())) out.push(cur);
  return out.map(({ name, lines }) => {
    const L = lines.filter((x) => x.trim());
    const rows = L.every((x) => /^\s*\|/.test(x)) ? L.filter((x) => !/^\s*\|[\s:|-]+\|?\s*$/.test(x)).map((x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())) : parseCsv(L.join('\n'));
    return { name, rows: rows.map((r, i) => (i ? r.map(typed) : r)) };
  }).filter((s) => s.rows.length);
}

// ---------- 可列印報告 ----------
const inline = (s) => xml(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
export function mdToHtml(text) {
  const L = text.replace(/\r/g, '').split('\n'), out = [], li = /^\s*(?:[-*・•]\s*|\d+[.)、]\s+)/; let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const b = []; i++; while (i < L.length && !/^```/.test(L[i])) b.push(L[i++]); i++; out.push(`<pre>${xml(b.join('\n'))}</pre>`); continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(l)) { out.push('<hr>'); i++; continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/); if (h) { const n = Math.min(4, h[1].length); out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
    if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+\|?\s*$/.test(L[i + 1] || '')) { const c = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim()), head = c(l), b = []; i += 2; while (i < L.length && /^\s*\|/.test(L[i])) b.push(c(L[i++])); const isNum = (x) => /^[-+$]?[\d,.]+%?$/.test(x), td = (x) => `<td${isNum(x) ? ' class="n"' : ''}>${inline(x)}</td>`; out.push(`<table><thead><tr>${head.map((x, k) => `<th${b.length && b.every((r) => !r[k] || isNum(r[k])) && b.some((r) => r[k]) ? ' class="n"' : ''}>${inline(x)}</th>`).join('')}</tr></thead><tbody>${b.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</tbody></table>`); continue; }
    if (/^>\s?/.test(l)) { const b = []; while (i < L.length && /^>\s?/.test(L[i])) b.push(inline(L[i++].replace(/^>\s?/, ''))); out.push(`<blockquote>${b.join('<br>')}</blockquote>`); continue; }
    if (li.test(l) && !/^\s*\*\*/.test(l)) { const tag = /^\s*\d/.test(l) ? 'ol' : 'ul', b = []; while (i < L.length && li.test(L[i]) && !/^\s*\*\*/.test(L[i])) b.push(`<li>${inline(L[i++].replace(li, ''))}</li>`); out.push(`<${tag}>${b.join('')}</${tag}>`); continue; }
    const p = [inline(l)]; i++; while (i < L.length && L[i].trim() && !/^(```|#{1,6}\s|>|\s*\|)/.test(L[i]) && !li.test(L[i])) p.push(inline(L[i++])); out.push(`<p>${p.join('<br>')}</p>`);
  }
  return out.join('\n');
}
const report = (title, text) => { const body = mdToHtml(text); return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${xml(title)}</title><style>
@page{size:A4;margin:18mm 17mm}body{font:12pt/1.75 "Microsoft JhengHei","PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif;color:#1c2723;max-width:44em;margin:36px auto;padding:0 22px}
h1{font-size:22pt;line-height:1.3;margin:0 0 .5em}h2{font-size:15pt;margin:1.5em 0 .4em}h3,h4{font-size:12.5pt;margin:1.2em 0 .3em}h1,h2,h3,h4{break-after:avoid}p,ul,ol{margin:0 0 .8em}
table{border-collapse:collapse;width:100%;margin:.4em 0 1.1em;font-size:11pt}th,td{border-bottom:1px solid #cbd6d1;padding:6px 8px;text-align:left;vertical-align:top}th{border-bottom:2px solid #245246}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}tr{break-inside:avoid}thead{display:table-header-group}
pre,code{font-family:Consolas,monospace;font-size:10.5pt;background:#f0f4f2}pre{padding:10px;white-space:pre-wrap}blockquote{margin:0 0 .8em;padding-left:14px;border-left:3px solid #b9cbc3}a{color:#1d5c49}footer{margin-top:2.5em;color:#66766f;font-size:10pt}.tip{background:#eef4f1;padding:8px 12px;font-size:11pt}
@media print{.tip{display:none}body{margin:0;padding:0;max-width:none}}</style></head><body><p class="tip">按 Ctrl+P 可以列印，或在印表機選「另存為 PDF」。</p>${/^<h1/.test(body) ? '' : `<h1>${xml(title)}</h1>`}
${body}<footer>由 Mika_Chatbot 整理，${ymd()}</footer></body></html>`; };

// ---------- 期間 ----------
export function period(word, d = new Date()) {
  const m = (n) => [ymd(new Date(d.getFullYear(), d.getMonth() + n, 1)), ymd(new Date(d.getFullYear(), d.getMonth() + n + 1, 0))];
  return { 本月: m(0), 這個月: m(0), 這月: m(0), 上個月: m(-1), 上月: m(-1), 今年: [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`], 去年: [`${d.getFullYear() - 1}-01-01`, `${d.getFullYear() - 1}-12-31`], 最近30天: [daysAgo(29, d), ymd(d)] }[word] || null;
}

/** 整月寫成 2026-12，整年寫成 2026，其他寫起訖日 */
const spanName = (a, b) => { if (!a && !b) return ''; if (!a || !b) return a ? ` ${a} 起` : ` 到 ${b}`; if (a.slice(5) === '01-01' && b === `${a.slice(0, 4)}-12-31`) return ` ${a.slice(0, 4)}`; if (a.slice(8) === '01' && b === ymd(new Date(+a.slice(0, 4), +a.slice(5, 7), 0))) return ` ${a.slice(0, 7)}`; return ` ${a} 到 ${b}`; };
export const IMAGES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
export function createFiles({ db, dataDir, registry }) {
  const dir = path.join(dataDir, 'files'), full = (f) => path.join(dir, `${f.id}.${f.format}`), pub = (f) => ({ id: f.id, name: f.name, format: f.format, size: f.size, private: !!f.private, created: f.created });
  const clean = (n) => clip(String(n || '').replace(/\.(xlsx|csv|html?|md|txt)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, ''), 60).replace('…', '') || '未命名';
  function save({ name, format, data, priv, app }) {
    if (data.length > 20e6) throw new UserError('檔案太大，請縮小範圍');
    fs.mkdirSync(dir, { recursive: true });
    const f = { name: `${clean(name)}.${format}`, format, size: data.length, private: priv ? 1 : 0, created: now() };
    f.id = db.run('INSERT INTO files(name,format,size,private,app,created) VALUES(?,?,?,?,?,?)', f.name, format, f.size, f.private, app || 'home', f.created).id;
    try { fs.writeFileSync(full(f), data); } catch (e) { db.run('DELETE FROM files WHERE id=?', f.id); throw new UserError(`存檔失敗：${e.message}`); }
    return pub(f);
  }
  const fromRows = (format, name, sheets) => (format === 'xlsx' ? xlsx(sheets) : Buffer.from(toCsv(sheets.flatMap((s, i) => (sheets.length > 1 ? [...(i ? [[]] : []), [s.name], ...s.rows] : s.rows)))));
  /** 每個應用可以匯出哪些表：[{ key: 'finance.tx', title, dated, app }] */
  const tables = (seePrivate = true) => [...registry.apps.values()].filter((a) => seePrivate || a.sensitivity !== 'private').flatMap((a) => Object.entries(a.exports || {}).map(([k, e]) => ({ key: `${a.id}.${k}`, title: e.title, words: [e.title, ...(e.words || [])], dated: !!e.dated, app: a.id })));
  return {
    dir, tables, image: ({ name, format, data }) => save({ name, format, data, app: 'studio' }),
    list: () => db.all('SELECT * FROM files ORDER BY id DESC LIMIT 200').map(pub),
    get(id) { const f = db.get('SELECT * FROM files WHERE id=?', id); if (!f || !fs.existsSync(full(f))) throw new UserError('找不到這個檔案，可能已經刪除'); return { ...pub(f), path: full(f), mime: IMAGES[f.format] || FORMATS[f.format][1] }; },
    remove(id) { const f = db.get('SELECT * FROM files WHERE id=?', id); if (f) { rmSync(full(f), { force: true }); db.run('DELETE FROM files WHERE id=?', id); } },
    /** 內容由模型寫好 */
    write({ name, format, content, priv, app }) {
      if (!FORMATS[format]) throw new UserError('不支援這種格式'); if (!content?.trim()) throw new UserError('內容是空的'); if (content.length > 400000) throw new UserError('內容太長');
      const title = clean(name); let data;
      if (format === 'xlsx' || format === 'csv') { const s = sheetsFromText(content, title); if (!s.length) throw new UserError('表格內容看不懂，請用 CSV 格式，第一行是欄位名稱'); data = fromRows(format, title, s); }
      else data = Buffer.from(format === 'html' ? report(title, content) : content);
      return save({ name: title, format, data, priv, app });
    },
    /** 直接從資料庫匯出，數字不經過模型 */
    async table({ key, from, to, format = 'xlsx', seePrivate = true, name }) {
      const t = tables(seePrivate).find((x) => x.key === key); if (!t) throw new UserError('沒有這份資料可以匯出'); if (!['xlsx', 'csv'].includes(format)) throw new UserError('資料表只能匯出成 Excel 或 CSV');
      for (const d of [from, to]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new UserError('日期格式要是 YYYY-MM-DD');
      const [app, k] = key.split('.'), rows = await registry.exportRows(app, k, { from: from || '0000-00-00', to: to || '9999-12-31' });
      if (!rows.length) throw new UserError(`「${t.title}」在這個範圍沒有資料`);
      const heads = Object.keys(rows[0]), title = name || `${t.title}${spanName(from, to)}`;
      const file = save({ name: title, format, data: fromRows(format, title, [{ name: t.title, rows: [heads, ...rows.map((r) => heads.map((h) => r[h]))] }]), priv: registry.apps.get(app).sensitivity === 'private', app });
      return { file, count: rows.length, title: t.title, private: file.private };
    },
    /** 給夥伴用的工具 */
    tools(run) {
      const list = tables(run.seePrivate).filter((t) => run.app === 'home' || t.app === run.app), T = {};
      if (list.length) T.export_table = {
        title: '匯出資料表', description: `把 Mika_Chatbot 裡的資料直接匯出成 Excel 或 CSV，數字最準確。匯出現有資料時一定用這個，不要自己抄。可匯出：${list.map((t) => `${t.key}＝${t.title}`).join('、')}`,
        input: params({ data: pick(list.map((t) => t.key), '要匯出的資料'), from: opt(str('起日 YYYY-MM-DD')), to: opt(str('迄日 YYYY-MM-DD')), format: opt(pick(['xlsx', 'csv'], '預設 xlsx')) }),
        run: async (a) => { const r = await this.table({ key: a.data, from: a.from, to: a.to, format: a.format, seePrivate: run.seePrivate }); if (r.private) run.taint(); run.addFile(r.file); return `已產生「${r.file.name}」，${r.count} 筆。檔案會自動附在對話裡，不用貼連結。`; },
      };
      T.make_file = {
        title: '產生檔案', description: '把你整理好的內容存成檔案給主人下載。主人要報告、清單、表格、文件時使用。', input: params({ name: str('檔名，不含副檔名'), format: pick(Object.keys(FORMATS), 'html 可列印報告、xlsx Excel 表格、csv、md Markdown、txt 文字檔'), content: str('完整內容。html、md 用 Markdown 寫；xlsx、csv 用 CSV 寫，第一行是欄位名稱，多張工作表用「# 工作表名稱」隔開') }),
        run: (a) => { const f = this.write({ ...a, priv: run.tainted(), app: run.app }); run.addFile(f); return `已產生「${f.name}」。檔案會自動附在對話裡，不用貼連結，也不用重複內容。`; },
      };
      return T;
    },
    /** 「匯出本月收支」這類短句，不經過模型 */
    async quick(t, { app, seePrivate }) {
      const m = t.match(/^(?:匯出|下載|輸出)\s*(本月|這個月|這月|上個月|上月|今年|去年|全部|所有)?的?\s*(.+?)\s*(?:成|為|到)?\s*(excel|xlsx|csv|試算表)?(?:檔案|檔)?$/i); if (!m) return null;
      const hit = tables(seePrivate).filter((x) => (app === 'home' || x.app === app) && x.words.includes(m[2])); if (hit.length !== 1) return null;
      const [from, to] = (hit[0].dated && period(m[1])) || [], r = await this.table({ key: hit[0].key, from, to, format: /csv/i.test(m[3] || '') ? 'csv' : 'xlsx', seePrivate });
      return { text: `「${r.title}」匯出好了，共 ${r.count.toLocaleString()} 筆。`, files: [r.file], private: r.private, by: '匯出檔案' };
    },
  };
}

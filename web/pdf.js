// 在瀏覽器裡讀 PDF（Mozilla pdf.js），檔案不會離開這台電腦。支援有密碼的帳單；掃描檔會改轉成圖片。
import { form } from './ui.js';
let lib;
const load = async () => { if (!lib) { lib = await import('/vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs'; } return lib; };
export const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

// 有些 PDF 會把「日、金、車」存成長得一樣的部首字，換回一般的字才搜尋得到
const common = (s) => s.replace(/[\u2e80-\u2fdf\uf900-\ufaff]/g, (c) => c.normalize('NFKC'));
/** 把散落的文字塊依位置拼回一行一行，保留每塊的左右座標，之後才能對齊表格欄位 */
export function toLines(items) {
  const rows = [];
  for (const i of items) {
    if (!i.str?.trim()) continue;
    const size = Math.abs(i.transform[3]) || Math.abs(i.transform[1]) || 10, c = { s: common(i.str.trim()), x: i.transform[4], r: i.transform[4] + i.width, y: i.transform[5], size };
    const row = rows.find((r) => Math.abs(r.y - c.y) < Math.max(2, size * 0.45)); if (row) row.cells.push(c); else rows.push({ y: c.y, cells: [c] });
  }
  return rows.sort((a, b) => b.y - a.y).map(({ cells }) => {
    cells.sort((a, b) => a.x - b.x); const out = [];
    for (const c of cells) { const p = out.at(-1), gap = p ? c.x - p.r : 0; if (p && gap < c.size * 0.9) { p.s += (gap > c.size * 0.2 ? ' ' : '') + c.s; p.r = Math.max(p.r, c.r); } else out.push({ s: c.s, x: c.x, r: c.r, size: c.size }); }
    return out;
  });
}

export async function readPdf(file) {
  const pdfjs = await load(), task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true, useWasm: false, isEvalSupported: false, enableXfa: false });
  let cancelled = false;
  task.onPassword = async (reply, why) => { const v = await form(why === 2 ? '密碼不對，再試一次' : '這份 PDF 有密碼', [{ name: 'pw', label: '密碼', type: 'password', required: true, hint: '銀行帳單的密碼通常寫在寄件信裡。密碼只在這台電腦上用來開檔，不會儲存。' }], { ok: '打開' }); if (v) reply(v.pw); else { cancelled = true; task.destroy(); } };
  let doc; try { doc = await task.promise; } catch (e) { throw new Error(cancelled ? '已取消開啟 PDF' : e.name === 'PasswordException' ? '密碼不正確' : '這份 PDF 打不開，檔案可能損壞'); }
  const pages = [], n = Math.min(doc.numPages, 40);
  for (let i = 1; i <= n; i++) pages.push(toLines((await (await doc.getPage(i)).getTextContent()).items));
  const text = pages.map((p) => p.map((l) => l.map((c) => c.s).join('  ')).join('\n')).join('\n\n');
  return {
    pages, text, total: doc.numPages, scanned: text.replace(/\s/g, '').length < 25 * n,
    async images(max = 4) {
      const out = [];
      for (let i = 1; i <= Math.min(max, doc.numPages); i++) { const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: 1500 / Math.max(v0.width, v0.height) }), canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height; await p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, background: '#fff' }).promise; out.push({ type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1], name: `${file.name} 第 ${i} 頁` }); }
      return out;
    },
    close: () => task.destroy(),
  };
}

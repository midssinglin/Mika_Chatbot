// 刪除檔案或資料夾。有些 Node 版本在 Windows 的中文路徑下，fs.rmSync 會說成功卻沒有刪掉，所以刪完再確認一次，還在就一個個刪。
import fs from 'node:fs';
import path from 'node:path';
const there = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
export function rmSync(p, o = {}) {
  let err = null; try { fs.rmSync(p, o); } catch (e) { err = e; } const s = there(p); if (!s) { if (err && !(o.force && err.code === 'ENOENT')) throw err; return; }
  if (s.isDirectory()) { if (!o.recursive) throw err || new Error(`這是資料夾：${p}`); for (const f of fs.readdirSync(p)) rmSync(path.join(p, f), o); fs.rmdirSync(p); } else fs.unlinkSync(p);
}

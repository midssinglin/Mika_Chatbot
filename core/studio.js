// 畫圖：用官方 API 自動生成（OpenAI 或 Google），或由主人在生圖網站自己按，這裡負責提示詞、收檔、改名、歸檔。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserError, clip, now, ymd, params, str, int, opt, pick } from './util.js';
import { rmSync } from './rm.js';

const SHAPES = { square: ['方形', '1024x1024', '1:1'], portrait: ['直式', '1024x1536', '2:3'], landscape: ['橫式', '1536x1024', '3:2'] };
export const LEWD = /nsfw|\bnudes?\b|\bnaked\b|\btopless\b|\bporn|\bhentai\b|\bsex(y|ual|ually)?\b|\berotic|\blewd\b|\bnipples?\b|\bgenital|\bunderwear\b|\blingerie\b|\bpanties\b|裸|色情|情色|性愛|性感|露點|內衣|內褲|私處|脫光|胸部特寫/i;
const guard = (t) => { if (LEWD.test(t)) throw new UserError('這裡不畫色情或性感取向的圖。換個主題我很樂意畫。'); };
/** 看檔頭判斷是不是真的圖片，不相信副檔名 */
export const kindOf = (b) => (b.length > 12 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null);
const tidy = (n, d) => clip(String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, ''), 40).replace('…', '').trim() || d;
const b64in = (v, d = 0) => { if (!v || d > 8) return null; if (typeof v === 'object') { if (typeof v.data === 'string' && v.data.length > 500 && (/^image\//.test(v.mime_type || v.mimeType || '') || v.type === 'image' || d <= 2)) return v.data; for (const x of Object.values(v)) { const r = typeof x === 'object' ? b64in(x, d + 1) : null; if (r) return r; } } return null; };

export function createStudio({ db, config, files, home = os.homedir() }) {
  db.exec(`CREATE TABLE IF NOT EXISTS pictures(id INTEGER PRIMARY KEY, file_id INTEGER, path TEXT, title TEXT, prompt TEXT, via TEXT, created TEXT)`);
  const cfg = () => config.get().pictures, baseDir = () => cfg().dir || path.join(home, 'Pictures', 'Mika_Chatbot'), inbox = () => cfg().inbox || path.join(home, 'Downloads'); let hunt = null;
  const provider = () => { const c = config.get(), p = cfg().provider; if (p === 'gemini' ? c.geminiKey : p === 'openai' ? c.openaiKey : false) return p; return c.openaiKey ? 'openai' : c.geminiKey ? 'gemini' : null; };
  /** 只能存在主人指定的資料夾底下 */
  function place(folder) { const b = path.resolve(baseDir()), sub = String(folder || '').split(/[\\/]+/).map((x) => tidy(x, '')).filter((x) => x && x !== '..').slice(0, 3), d = path.join(b, ...sub); try { fs.mkdirSync(d, { recursive: true }); } catch (e) { throw new UserError(`存圖資料夾不能用：${b}（${e.code}）。請到「畫圖」頁換一個。`); } return d; }
  function keep(buf, { title, prompt, folder, via }) {
    const ext = kindOf(buf); if (!ext) throw new UserError('收到的不是圖片'); const dir = place(folder), name = `${ymd()} ${tidy(title || prompt, '未命名')}`; let p, n = 1; do { p = path.join(dir, `${name}${n > 1 ? ` ${n}` : ''}.${ext}`); n++; } while (fs.existsSync(p)); fs.writeFileSync(p, buf);
    const file = files.image({ name: path.basename(p, `.${ext}`), format: ext, data: buf }); const id = db.run('INSERT INTO pictures(file_id,path,title,prompt,via,created) VALUES(?,?,?,?,?,?)', file.id, p, tidy(title || prompt, '未命名'), prompt || '', via, now()).id; return { id, path: p, file };
  }
  async function post(url, headers, body, who) {
    let r; try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(240000) }); } catch (e) { throw new UserError(e.name === 'TimeoutError' ? '畫太久沒有回應，請再試一次' : `連不上 ${who}`); } const j = await r.json().catch(() => ({}));
    if (!r.ok) { const m = String(j.error?.message || ''), c = String(j.error?.code || j.error?.status || ''); if (/moderation|safety|policy/i.test(m + c)) throw new UserError(`${who} 認為這個提示詞不適合，沒有畫。`); if (r.status === 401 || (r.status === 400 && /api key/i.test(m))) throw new UserError(`${who} 的 API Key 不正確`); if (r.status === 429) throw new UserError(`${who} 說額度或次數用完了：${clip(m, 120)}`); if (r.status === 404 || /model/i.test(m)) throw new UserError(`${who} 找不到這個模型，可能已經退役，請到「畫圖」頁換模型名稱`); throw new UserError(`${who} 錯誤 ${r.status}：${clip(m, 160)}`); } return j;
  }
  async function draw({ prompt, title, shape = 'square', count = 1, folder }) {
    prompt = String(prompt || '').trim(); if (!prompt) throw new UserError('請說要畫什麼'); if (prompt.length > 6000) throw new UserError('提示詞太長了'); guard(prompt); const p = provider(); if (!p) throw new UserError('自動畫圖需要 OpenAI 或 Google 的 API Key（每張另外計費），到電腦的「畫圖」頁設定。不想付費的話，那一頁也可以搭配生圖網站使用。');
    count = Math.min(4, Math.max(1, Math.round(count) || 1)); const used = db.get('SELECT count(*) n FROM pictures WHERE via<>? AND created>=?', 'web', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()).n; if (used + count > cfg().daily) throw new UserError(`今天已經畫了 ${used} 張，超過每日上限 ${cfg().daily} 張。可以到「畫圖」頁調整。`);
    const c = config.get(), [, size, ratio] = SHAPES[shape] || SHAPES.square, got = []; place(folder);
    if (p === 'openai') { const j = await post('https://api.openai.com/v1/images/generations', { authorization: `Bearer ${c.openaiKey}` }, { model: cfg().openaiModel, prompt, n: count, size, quality: cfg().quality }, 'OpenAI'); for (const d of j.data || []) if (d.b64_json) got.push(Buffer.from(d.b64_json, 'base64')); }
    else for (let i = 0; i < count; i++) { try { const j = await post('https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': c.geminiKey }, { model: cfg().geminiModel, input: [{ type: 'text', text: prompt }], response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: ratio } }, 'Google'), b = b64in(j); if (b) got.push(Buffer.from(b, 'base64')); } catch (e) { if (!got.length) throw e; break; } }
    if (!got.length) throw new UserError('這次沒有畫出圖，可能是提示詞被擋下，換個說法試試'); return got.map((b) => keep(b, { title, prompt, folder, via: p }));
  }
  const said = (l) => `畫好了，${l.length} 張，存在 ${path.dirname(l[0].path)}。`;
  return {
    draw, said, provider, guard, ready: () => !!provider(),
    status: () => ({ provider: provider(), dir: baseDir(), inbox: inbox(), shapes: Object.entries(SHAPES).map(([k, v]) => [k, v[0]]), hunting: hunt ? { until: hunt.until, got: hunt.got } : null }),
    list: () => db.all('SELECT p.*, f.id fid FROM pictures p LEFT JOIN files f ON f.id=p.file_id ORDER BY p.id DESC LIMIT 60').map((x) => ({ ...x, here: fs.existsSync(x.path) })),
    /** 主人在網站上自己生成、下載；這裡看著下載資料夾，把新圖片歸檔 */
    hunt({ prompt, title, folder, move }) { guard(prompt || ''); if (!fs.existsSync(inbox())) throw new UserError(`找不到下載資料夾：${inbox()}`); place(folder); hunt = { prompt, title, folder, move: !!move, since: Date.now() - 2000, until: Date.now() + 20 * 60e3, seen: new Map(), done: new Set(fs.readdirSync(inbox())), got: 0 }; },
    stopHunt() { hunt = null; },
    /** 檔案大小連續兩次沒變才算下載完成 */
    collect() {
      if (!hunt) return { active: false, added: [] }; if (Date.now() > hunt.until) { hunt = null; return { active: false, added: [], ended: true }; } const added = [];
      for (const f of fs.readdirSync(inbox())) { if (hunt.done.has(f) || !/\.(png|jpe?g|webp)$/i.test(f)) continue; const p = path.join(inbox(), f); let s; try { s = fs.statSync(p); } catch { continue; } if (!s.isFile() || s.size < 1000 || s.size > 20e6 || hunt.seen.get(f) !== s.size) { hunt.seen.set(f, s.size); continue; } hunt.done.add(f); try { const buf = fs.readFileSync(p); if (!kindOf(buf)) continue; const k = keep(buf, { title: hunt.title, prompt: hunt.prompt, folder: hunt.folder, via: 'web' }); if (hunt.move) rmSync(p, { force: true }); hunt.got++; added.push({ path: k.path, file: k.file }); } catch (e) { console.error('收圖', e.message); } }
      return { active: true, added, got: hunt.got };
    },
    tools(run) {
      if (!provider() || run.channel === 'job') return {};
      return { draw: { title: '畫圖', description: '用生圖服務畫圖並存到主人的圖片資料夾。每張都要付費，主人明確說要畫才用，不要自己加張數。', input: params({ prompt: str('給生圖模型的描述，寫成具體的英文：主體、動作、場景、光線、風格、構圖。主人給了提示詞就照用'), title: opt(str('簡短中文檔名')), shape: opt(pick(Object.keys(SHAPES), 'square 方形、portrait 直式、landscape 橫式')), count: opt(int('張數 1 到 4，預設 1')), folder: opt(str('圖片資料夾底下的子資料夾名稱')) }), run: async (a) => { const l = await draw(a); for (const x of l) run.addFile(x.file); return `${said(l)}圖會自動附在對話裡，不用貼連結。`; } } };
    },
    async quick(t) { const m = t.match(/^(?:幫我)?畫(?:(一|二|兩|三|四|[1-4])\s*張|圖)?\s*[:：]\s*(.{2,})$/s); if (!m) return null; const l = await draw({ prompt: m[2], count: m[1] ? { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4 }[m[1]] || +m[1] : 1 }); return { text: said(l), files: l.map((x) => x.file), private: false, by: '畫圖' }; },
  };
}

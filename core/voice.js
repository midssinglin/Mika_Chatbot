// 語音轉文字：手機的語音訊息在這台電腦上用 whisper.cpp 辨識，聲音不會傳到別的地方。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { inflateRawSync } from 'node:zlib';
import { UserError } from './util.js';
import { FROM, TO, SHARED } from './vendor/s2t.js';
import { rmSync } from './rm.js';

// 官方發布的固定版本，下載後核對 SHA-256，對不上就不使用
const REL = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/';
const ENGINE = {
  'win32-x64': [REL + 'whisper-bin-x64.zip', '6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb'], 'win32-arm64': [REL + 'whisper-bin-win-cpu-arm64.zip', '28c37e7b598c3d9bbfef94f3bd67f2ee6f12b7c86f3da5edcf5e4308d615ff6d'],
};
const MODEL = ['https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin', 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'];

// ---------- 聲音格式 ----------
/** 從 Ogg 取出 Opus 封包 */
export function oggPackets(buf) {
  const out = []; let at = 0, part = [], channels = 1, preSkip = 0;
  while (at + 27 <= buf.length && buf.toString('latin1', at, at + 4) === 'OggS') {
    const n = buf[at + 26], table = buf.subarray(at + 27, at + 27 + n); let p = at + 27 + n;
    for (const len of table) { part.push(buf.subarray(p, p + len)); p += len; if (len < 255) { out.push(Buffer.concat(part)); part = []; } } at = p;
  }
  if (out[0]?.toString('latin1', 0, 8) !== 'OpusHead') throw new UserError('這個語音格式讀不懂，請用 Telegram 的麥克風錄音傳送');
  channels = out[0][9]; preSkip = out[0].readUInt16LE(10); return { channels: channels === 2 ? 2 : 1, preSkip, packets: out.slice(2).filter((x) => x.length) };
}
/** 48 kHz 降到 16 kHz，先濾掉高頻避免雜訊 */
export function to16k(x) {
  const T = 47, c = (T - 1) / 2, f = Float32Array.from({ length: T }, (_v, i) => { const k = i - c, s = k ? Math.sin(Math.PI * k * .3) / (Math.PI * k) : .3; return s * (.54 - .46 * Math.cos(2 * Math.PI * i / (T - 1))); }), sum = f.reduce((a, b) => a + b, 0), out = new Float32Array(Math.floor(x.length / 3));
  for (let i = 0; i < out.length; i++) { let v = 0; for (let j = 0; j < T; j++) v += (x[i * 3 + j - c] || 0) * f[j]; out[i] = v / sum; } return out;
}
export function wav(x, rate = 16000) { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2); return b; }
export async function opusToPcm(buf) {
  const { channels, preSkip, packets } = oggPackets(buf); if (!packets.length) throw new UserError('語音是空的'); const { OpusDecoder } = await import('./vendor/opus-decoder.mjs'), d = new OpusDecoder({ channels, streamCount: 1, coupledStreamCount: channels - 1, channelMappingTable: channels === 2 ? [0, 1] : [0], preSkip }); await d.ready;
  try { const r = d.decodeFrames(packets.map((p) => new Uint8Array(p))), [l, rr] = r.channelData; if (!r.samplesDecoded) throw new UserError('語音解不開'); return to16k(rr ? l.map((v, i) => (v + rr[i]) / 2) : l); } finally { d.free(); }
}

// ---------- 文字整理 ----------
const MAP = new Map([...FROM].map((c, i) => [c, [...TO][i]])), both = new Set(SHARED), PHRASE = [['干净', '乾淨'], ['干燥', '乾燥'], ['饼干', '餅乾'], ['干杯', '乾杯'], ['头发', '頭髮'], ['理发', '理髮'], ['洗发', '洗髮'], ['剪发', '剪髮'], ['面条', '麵條'], ['面包', '麵包'], ['拉面', '拉麵'], ['泡面', '泡麵'], ['牛肉面', '牛肉麵'], ['手表', '手錶'], ['制造', '製造'], ['制作', '製作'], ['复制', '複製'], ['复杂', '複雜'], ['重复', '重複'], ['复诊', '複診'], ['复习', '複習'], ['台风', '颱風'], ['日历', '日曆'], ['行事历', '行事曆'], ['月历', '月曆'], ['联系', '聯繫'], ['关系', '關係'], ['注册', '註冊'], ['冲咖啡', '沖咖啡'], ['冲澡', '沖澡'], ['批准', '批准'], ['皇后', '皇后'], ['一只', '一隻'], ['两只', '兩隻'], ['公里', '公里'], ['里长', '里長'], ['信用卡账单', '信用卡帳單'], ['账单', '帳單'], ['记账', '記帳'], ['账号', '帳號'], ['转账', '轉帳'], ['杂志', '雜誌'], ['标志', '標誌'], ['游泳', '游泳'], ['白干', '白幹'], ['总台', '總台']];
/** 辨識結果常是簡體，轉成台灣繁體；本來就是繁體的不動 */
export function toTrad(t) { t = t.replace(/后天/g, '後天').replace(/(以|之|然|最|今)后/g, '$1後'); if (![...t].some((c) => MAP.has(c) && !both.has(c))) return t; let s = t; const keep = []; for (const [a, b] of PHRASE) s = s.replaceAll(a, () => { keep.push(b); return String.fromCharCode(0xe000 + keep.length - 1); }); return [...s].map((c) => { const k = c.charCodeAt(0) - 0xe000; return k >= 0 && k < keep.length ? keep[k] : MAP.get(c) || c; }).join(''); }
/** 沒有人說話時，模型常編出的句子 */
const GHOST = /字幕|amara|訂閱.*(點贊|按讚|頻道|打賞)|點贊.*訂閱|謝謝(觀看|收看|大家)|感謝(觀看|收看)|下(期|集)再見|^\s*[\[(（【][^\])）】]*[\])）】]\s*$/i;
export function clean(raw) { const l = toTrad(raw).split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !GHOST.test(x)); return l.join('').replace(/([\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, '$1').replace(/,(?=\p{Script=Han})/gu, '，').replace(/\?$/, '？').trim(); }

// ---------- 安裝 ----------
/** 只取出需要的執行檔，不照壓縮檔裡的路徑寫 */
function unzip(buf, want) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new UserError('下載的檔案不完整'); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) { const how = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + n), base = name.split(/[\\/]/).pop(); p += 46 + n + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); if (!base || !want(base)) continue; const s = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(s, s + size); out.push([base, how === 8 ? inflateRawSync(raw) : raw]); }
  return out;
}
/** 依長度決定要「聽」多寬：短句不必每次都處理滿 30 秒的空白，這是最花時間的地方。留兩秒餘裕，太窄會漏字或重複 */
export const span = (seconds) => Math.min(1500, Math.max(512, Math.ceil((seconds + 2) * 50 / 64) * 64));
export const settingsFor = (seconds, cores = os.cpus().length) => ['-l', 'zh', '-nt', '-np', '-sns', '-t', String(Math.max(2, Math.min(8, Math.ceil(cores / 2)))), ...(seconds < 26 ? ['-ac', String(span(seconds))] : [])];
/** 測試用：請 Windows 內建的中文語音唸一句，再讓自己聽寫 */
const SAY = ['明天下午三點提醒我打電話給媽媽', '昨天晚餐花了兩百八十元', '推薦幾部好看的影片給我'];
const speak = (text, file) => new Promise((ok) => { if (process.platform !== 'win32') return ok(false); const ps = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;$v=$s.GetInstalledVoices()|Where-Object{$_.Enabled -and $_.VoiceInfo.Culture.Name -like 'zh-*'}|Select-Object -First 1;if(-not $v){exit 3};$s.SelectVoice($v.VoiceInfo.Name);$f=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);$s.SetOutputToWaveFile($env:MIKACHAT_WAV,$f);$s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:MIKACHAT_SAY)));$s.Dispose()`; execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, timeout: 30000, env: { ...process.env, MIKACHAT_WAV: file, MIKACHAT_SAY: Buffer.from(text).toString('base64') } }, (e) => ok(!e && fs.existsSync(file))); });
const bare = (t) => t.replace(/[\s，。！？、,.!?]/g, ''), NUM = { 280: '兩百八十', 3: '三' }, plainNum = (t) => bare(t).replace(/280/g, NUM[280]).replace(/二百八十/g, NUM[280]).replace(/3/g, NUM[3]).replace(/塊錢?|元/g, '元');
/** 幾成的字聽對了（編輯距離） */
export function match(a, b) { a = [...plainNum(a)]; b = [...plainNum(b)]; let p = b.map((_x, i) => i + 1); p.unshift(0); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return Math.max(0, Math.round((1 - p[b.length] / Math.max(1, a.length)) * 100)); }
export function createVoice({ dataDir, engine = ENGINE[`${process.platform}-${process.arch}`], model = MODEL }) {
  const dir = path.join(dataDir, 'voice'), exe = path.join(dir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'), bin = path.join(dir, 'model.bin'); let job = null, state = { step: '', done: 0, total: 0, error: '' }, line = Promise.resolve();
  const ready = () => fs.existsSync(exe) && fs.existsSync(bin);
  async function pull(url, sha, target, step) {
    const part = target + '.part'; let have = fs.existsSync(part) ? fs.statSync(part).size : 0; const hash = createHash('sha256'); if (have) for await (const c of fs.createReadStream(part)) hash.update(c);
    let r; try { r = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {} }); } catch { throw new UserError('下載失敗，請檢查網路後再按一次，會從中斷處繼續'); }
    if (r.status === 416) { rmSync(part, { force: true }); return pull(url, sha, target, step); } if (!r.ok) throw new UserError(`下載失敗（${r.status}）`); if (have && r.status !== 206) { rmSync(part); return pull(url, sha, target, step); }
    state = { step, done: have, total: have + (+r.headers.get('content-length') || 0), error: '' }; const f = fs.createWriteStream(part, { flags: 'a' });
    try { for await (const c of r.body) { hash.update(c); state.done += c.length; if (!f.write(c)) await new Promise((ok) => f.once('drain', ok)); } } catch { throw new UserError('下載中斷，再按一次會從中斷處繼續'); } finally { await new Promise((ok) => f.end(ok)); }
    if (hash.digest('hex') !== sha) { rmSync(part, { force: true }); throw new UserError('下載的檔案和官方版本對不上，為了安全已刪除，請再試一次'); } fs.renameSync(part, target);
  }
  const whisper = (args, timeout) => new Promise((ok, no) => execFile(exe, args, { cwd: dir, timeout, windowsHide: true, maxBuffer: 1e6, encoding: 'utf8' }, (e, out, err) => (e ? no(Object.assign(e, { tail: String(err).slice(-300) })) : ok(out))));
  /** 裝好先跑一次，免得等到手機傳語音才發現不能用 */
  async function probe() { const f = path.join(dir, 'probe.wav'); fs.writeFileSync(f, wav(new Float32Array(16000))); try { await whisper(['-m', 'model.bin', '-f', 'probe.wav', ...settingsFor(1)], 120000); } catch (e) { console.error('語音試跑', e.code, e.message, e.tail); throw new UserError(/3221225781|3221225595/.test(String(e.code)) ? '這台電腦缺少 Microsoft Visual C++ 執行元件。請從微軟官網安裝「Visual C++ Redistributable（x64）」，再按一次。' : '辨識程式在這台電腦上跑不起來，錯誤已寫進記錄檔'); } finally { rmSync(f, { force: true }); } }
  return {
    async test(args) { if (!ready()) throw new UserError('語音功能還沒安裝'); const job = line.then(async () => {
      const f = path.join(dir, 'say.wav'), rows = []; try { for (const text of SAY) { rmSync(f, { force: true }); if (!(await speak(text, f))) break; const sec = (fs.statSync(f).size - 44) / 32000, t = Date.now(), heard = clean(await whisper(['-m', 'model.bin', '-f', 'say.wav', ...(args || settingsFor(sec))], 240000)); rows.push({ said: text, heard, ms: Date.now() - t, right: match(text, heard) }); } } finally { rmSync(f, { force: true }); }
      if (!rows.length) { const t = Date.now(); await probe(); return { ok: true, ms: Date.now() - t, rows }; } return { ok: true, ms: Math.round(rows.reduce((n, r) => n + r.ms, 0) / rows.length), rows };
    }); line = job.catch(() => {}); return job; },
    status: () => ({ supported: !!engine || ready(), ready: ready(), busy: !!job, ...state }),
    install() {
      if (!engine) throw new UserError('這個作業系統還不能自動安裝語音辨識'); if (ready()) return { ok: true };
      job ||= (async () => {
        fs.mkdirSync(dir, { recursive: true }); if (!fs.existsSync(exe)) { const z = path.join(dir, 'engine.zip'); await pull(engine[0], engine[1], z, '辨識程式'); const got = unzip(fs.readFileSync(z), (n) => n === path.basename(exe) || /\.dll$/i.test(n)); if (!got.some(([n]) => n === path.basename(exe))) throw new UserError('官方檔案的內容和預期不同，沒有安裝'); for (const [n, b] of got.sort(([a]) => (a === path.basename(exe) ? 1 : -1))) fs.writeFileSync(path.join(dir, n), b, { mode: 0o755 }); rmSync(z, { force: true }); }
        if (!fs.existsSync(bin)) await pull(model[0], model[1], bin, '語音模型'); state = { step: '試跑', done: 0, total: 0, error: '' }; await probe(); state = { step: '', done: 0, total: 0, error: '' };
      })().catch((e) => { state = { step: '', done: 0, total: 0, error: e instanceof UserError ? e.message : `安裝失敗：${e.code || e.message}` }; if (!(e instanceof UserError)) console.error('語音', e); }).finally(() => { job = null; });
      return { ok: true };
    },
    remove() { if (job) throw new UserError('正在下載，請等它完成'); rmSync(dir, { recursive: true, force: true }); state = { step: '', done: 0, total: 0, error: '' }; },
    /** Ogg/Opus → 文字。一次只辨識一段，免得搶 CPU */
    transcribe(buf) {
      const run = async () => {
        if (!ready()) throw new UserError('語音功能還沒安裝。請到電腦的「設定 → 語音訊息」按「下載並啟用」。'); const pcm = await opusToPcm(buf); let e = 0; for (const v of pcm) e += v * v; if (pcm.length < 4800 || Math.sqrt(e / pcm.length) < .0015) return '';
        const name = `in-${process.pid}-${Date.now()}.wav`, file = path.join(dir, name); fs.writeFileSync(file, wav(pcm));
        // 檔名用相對路徑：使用者資料夾有中文時，Windows 的命令列參數可能會亂碼
        try { return clean(await whisper(['-m', 'model.bin', '-f', name, ...settingsFor(pcm.length / 16000)], 240000)); }
        catch (er) { console.error('語音辨識', er.message, er.tail); throw new UserError(er.killed ? '這段語音太長，辨識超時了' : '語音辨識沒有成功，請改用文字'); }
        finally { rmSync(file, { force: true }); }
      };
      const p = line.then(run, run); line = p.catch(() => {}); return p;
    },
  };
}

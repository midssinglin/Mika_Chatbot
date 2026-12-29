// 背景執行、重新啟動、開機自動啟動
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { UserError } from './util.js';
import { rmSync } from './rm.js';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const serverFile = path.join(rootDir, 'server.js');
const logFile = () => path.join(process.env.MIKACHAT_DATA || path.join(rootDir, 'data'), 'chat.log');

export async function isRunning(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/ping`, { headers: { 'x-mikachat': '1' }, signal: AbortSignal.timeout(1500) }); return (await r.json()).app === 'mikachat'; } catch { return false; }
}
export function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref();
}
/** 用檔案總管打開資料夾。只給主人在電腦前按的按鈕用 */
export function openFolder(dir) { if (!fs.existsSync(dir)) throw new UserError('資料夾還沒建立'); if (!process.env.NO_OPEN) spawn(process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open', [dir], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); return { ok: true }; }
/** 背景執行時沒有視窗，訊息改寫到 data/chat.log（超過 2 MB 就重新開始） */
export function startLog() {
  const f = logFile(); fs.mkdirSync(path.dirname(f), { recursive: true });
  try { if (fs.statSync(f).size > 2e6) fs.renameSync(f, f + '.old'); } catch { /* 還沒有記錄檔 */ }
  const write = (...a) => { try { fs.appendFileSync(f, `${new Date().toLocaleString('sv')} ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')}\n`); } catch { /* 磁碟滿了也不能讓程式停下來 */ } };
  console.log = write; console.error = write; console.warn = write;
}
export function launchBackground({ wait = false } = {}) {
  const f = logFile(); fs.mkdirSync(path.dirname(f), { recursive: true });
  const out = fs.openSync(f, 'a');
  const p = spawn(process.execPath, [serverFile, '--background', ...(wait ? ['--wait'] : [])], { cwd: rootDir, detached: true, windowsHide: true, stdio: ['ignore', out, out], env: process.env });
  p.on('error', (e) => console.error(e)); p.unref(); fs.closeSync(out);
  return f;
}

// ---------- 開機自動啟動 ----------
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 純函式，方便測試：各系統要放的檔案與內容 */
export function autostartFile({ platform = process.platform, home = os.homedir(), appData = process.env.APPDATA, node = process.execPath, server = serverFile } = {}) {
  if (platform === 'win32') {
    const q = (s) => s.replace(/"/g, '""');
    // UTF-16 帶 BOM：資料夾路徑有中文時 Windows 才讀得對
    return { file: path.win32.join(appData || path.win32.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Mika_Chatbot.vbs'), content: Buffer.from(`\ufeff' Mika_Chatbot 開機自動啟動，刪掉這個檔案就會停用\r\nSet s = CreateObject("WScript.Shell")\r\ns.CurrentDirectory = "${q(path.win32.dirname(server))}"\r\ns.Run """${q(node)}"" ""${q(server)}"" --background", 0, False\r\n`, 'utf16le') };
  }
  if (platform === 'darwin') return { file: path.join(home, 'Library', 'LaunchAgents', 'app.mikachatbot.plist'), content: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>Label</key><string>app.mikachatbot</string><key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(server)}</string><string>--background</string></array><key>RunAtLoad</key><true/></dict></plist>\n`) };
  return null;
}
export const autostart = {
  status() { const a = autostartFile(); return { supported: !!a, enabled: !!a && fs.existsSync(a.file) }; },
  set(on) {
    const a = autostartFile(); if (!a) throw new UserError('這個系統還不支援自動啟動');
    if (on) { fs.mkdirSync(path.dirname(a.file), { recursive: true }); fs.writeFileSync(a.file, a.content); } else rmSync(a.file, { force: true });
    return this.status();
  },
  /** 資料夾搬家後，自動啟動還指著舊位置。舊位置已經沒有程式時才改，免得搶走另一份的設定 */
  repair(o) {
    const a = autostartFile(o); if (!a || !fs.existsSync(a.file)) return false; const b = fs.readFileSync(a.file); if (b.equals(a.content)) return false;
    const old = b.toString(b[0] === 0xff && b[1] === 0xfe ? 'utf16le' : 'utf8').match(/[^"<>\r\n]+server\.js/)?.[0]; if (!old || fs.existsSync(old)) return false;
    fs.writeFileSync(a.file, a.content); return true;
  },
};

// 本地模型的程式（Ollama）沒開時，自動打開它。只處理這台電腦上的 Ollama，也不會關掉或重裝任何東西。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mine = (cfg) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(cfg.ollamaUrl).hostname); } catch { return false; } };
export async function ollamaUp(cfg) { try { return (await fetch(new URL('/api/version', cfg.ollamaUrl), { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; } }

/** 官方安裝程式放的位置。回傳依序嘗試的 [執行檔, 參數]；hidden 讓它只待在工作列，不跳視窗 */
export function programs(env = process.env, platform = process.platform, exists = fs.existsSync) {
  if (platform === 'win32') { const d = [env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs', 'Ollama'), env.ProgramFiles && path.win32.join(env.ProgramFiles, 'Ollama')].filter(Boolean); return d.flatMap((x) => [[path.win32.join(x, 'ollama app.exe'), ['hidden']], [path.win32.join(x, 'ollama.exe'), ['serve']]]).filter(([f]) => exists(f)); }
  if (platform === 'darwin') return exists('/Applications/Ollama.app') ? [['/usr/bin/open', ['-g', '-j', '-a', '/Applications/Ollama.app']]] : [];
  return ['/usr/local/bin/ollama', '/usr/bin/ollama'].filter(exists).map((f) => [f, ['serve']]);
}
const launch = (file, args) => new Promise((ok) => { try { const p = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }); p.once('error', () => ok(false)); p.once('spawn', () => { p.unref(); ok(true); }); } catch { ok(false); } });

let job = null, failed = 0;
/** 確認 Ollama 有在執行，沒有就打開並等它準備好。同時很多人問也只會開一次；失敗後一分鐘內不再重試 */
export async function ensureOllama(cfg, { find = programs, start = launch, each = 20000, step = 500, onStart } = {}) {
  if (await ollamaUp(cfg)) return true;
  if (!mine(cfg) || cfg.ollamaAuto === false || Date.now() - failed < 60e3) return false;
  onStart?.();
  job ||= (async () => {
    for (const [file, args] of find()) { if (!(await start(file, args))) continue; for (let t = 0; t < each; t += step) { await sleep(step); if (await ollamaUp(cfg)) { console.log('Ollama 沒有開，已自動打開'); return true; } } }
    failed = Date.now(); return false;
  })().finally(() => { job = null; });
  return job;
}
export const resetOllama = () => { failed = 0; };

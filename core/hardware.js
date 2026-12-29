// 偵測硬體並推薦合適的本地模型
import os from 'node:os';
import { execFile } from 'node:child_process';

const gpu = () => new Promise((ok) => execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { timeout: 5000, windowsHide: true }, (e, out) => {
  const [name, mb] = e ? [] : String(out).trim().split('\n')[0].split(',').map((x) => x.trim());
  ok(name ? { name, vram: Math.round(Number(mb) / 1024) } : null);
}));

/** 模型要放得進顯示卡才跑得快；放不下會改用 CPU 分擔，所以保守選小一級 */
export function recommend({ ram, vram }) {
  if (vram >= 8) return { model: 'qwen3.5:9b', size: '約 6.6 GB', why: '顯示卡放得下，工具使用能力較好' };
  if (vram >= 4 || ram >= 12) return { model: 'qwen3.5:4b', size: '約 3.4 GB', why: vram >= 4 ? '大小剛好適合這張顯示卡，看得懂圖片也會用工具' : '用處理器也跑得動，速度會慢一些' };
  return { model: 'qwen3.5:2b', size: '約 2.7 GB', why: '記憶體較少，先用最小的' };
}
export async function hardware() {
  const g = await gpu(), ram = Math.round(os.totalmem() / 2 ** 30);
  return { cpu: os.cpus()[0]?.model.trim() || '', ram, gpu: g?.name || '', vram: g?.vram || 0, ...recommend({ ram, vram: g?.vram || 0 }) };
}

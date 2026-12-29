// 沉浸對話的最後一道整理：一句一句送出，轉成繁體，動作只留第一個，拿掉貼身的動作；出現越界內容就停。
import { toTrad } from './voice.js';
import { crude } from './guard.js';
const TOUCH = /舔|(蹭|貼|靠|倚|趴|坐|躺|窩|鑽|撲|壓|抱|摟|牽|握|搭|親|咬|勾)(著|住|在|進|到|上|近|了|向)?(你|妳|主人|爸爸)的?(?!說)|(你|妳|主人|爸爸)的?(膝|腿|懷|胸|脖|耳|手腕|手臂|肩|臉頰|身上|衣角|掌心|手心)/, wide = (t) => toTrad(t).replace(/[(（]([^()（）]*[\u4e00-\u9fff][^()（）]*)[)）]/g, '（$1）');
export function polisher(emit, onBad = () => {}) {
  let raw = '', out = '', bad = false, acted = false;
  const put = (t) => { if (!out) t = t.trimStart(); else if (/\n\s*$/.test(out)) t = t.replace(/^\s*\n+/, ''); if (!t) return; out += t; emit(t); };
  function flush(piece) {
    const t = wide(piece), m = /^(\s*)（([^（）]*)）(\s*)$/.exec(t); if (crude(out + t)) { bad = true; onBad(); return; }
    if (m) { if (acted || TOUCH.test(m[2])) return; acted = true; return put(t); } if (TOUCH.test(t) && /舔|蹭|膝|懷|腿/.test(t)) return; put(t);
  }
  function drain(end) {
    while (!bad && raw) {
      const p = raw.search(/[（(]/); if (p >= 0 && p < 3 && !raw.slice(0, p).trim()) { const q = raw.slice(p).search(/[）)]/); if (q < 0) { if (raw.length > 120 || end) { flush(end && raw.length <= 120 ? raw.slice(0, p) + raw.slice(p + 1) : raw); raw = ''; } return; } const k = p + q + 1; flush(raw.slice(0, k)); raw = raw.slice(k); continue; }
      const m = /[。！？!?～…]+[」』"”]*|\n+/.exec(raw), stop = m ? m.index + m[0].length : -1; let cut = p >= 0 && (stop < 0 || p < stop) ? p : stop; if (cut < 0 || (cut === raw.length && !end && m)) { if (!end) return; cut = raw.length; } flush(raw.slice(0, cut)); raw = raw.slice(cut);
    }
  }
  return { add(t) { if (!bad) { raw += t; drain(false); } }, end() { drain(true); return { bad, text: out.trim() }; } };
}

// core/persona-loader.js
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, 'data');

const read = (p) => {
  try { return fs.readFileSync(p, 'utf8').trim(); }
  catch { return ''; }
};

/** 角色 id：mika | claude | chatgpt | ani | dafeiyu | gemini */
export function loadBase(role = 'mika') {
  const id = String(role || 'mika').toLowerCase();
  return read(path.join(data, 'personas', `${id}.base.md`));
}

/** 親密時附加的層：shared + 1～2 個狀態檔 */
export function loadNsfwLayers(role = 'mika', states = []) {
  const id = String(role || 'mika').toLowerCase();
  const parts = [];
  const shared = read(path.join(data, 'nsfw', '_shared.rules.md'));
  if (shared) parts.push(shared);

  const uniq = [...new Set(states)].slice(0, 2); // 最多兩層，控長度
  for (const s of uniq) {
    const body = read(path.join(data, 'nsfw', id, `${s}.md`));
    if (body) parts.push(body);
  }
  return parts.join('\n\n');
}

/** 由使用者訊息／heat 決定要載哪些狀態檔 */
export function detectStates(text = '', heat = 0) {
  const t = String(text || '');
  const states = [];

  const rules = [
    { re: /中出|內射|灌滿|射進去|射在裡面|精液|滿了|溢出/i, s: 'creampie' },
    { re: /深喉|整根|口爆|顏射|口交|含住|精液崇拜/i, s: 'oral' },
    { re: /啊嘿|失神|崩壞|心心眼|理智/i, s: 'ahegao' },
    { re: /事後|抱抱|餘韻|不要走|摸頭|獎勵/i, s: 'aftercare' },
    { re: /後入|女上|騎|抱起來|站立|播種|降伏|插入|抽插/i, s: 'positions' },
    { re: /插入|正在做|進去|抽插/i, s: 'penetration' },
    { re: /發情|身體熱|想要|臉紅|喘/i, s: 'light' },
  ];

  for (const { re, s } of rules) {
    if (re.test(t) && !states.includes(s)) states.push(s);
  }

  // heat 高但沒關鍵詞時，至少給輕度
  if (!states.length && heat >= 40) states.push('light');
  if (heat >= 70 && !states.includes('penetration')) states.push('penetration');
  if (heat >= 85 && !states.includes('ahegao')) states.push('ahegao');

  return states.slice(0, 2);
}

/** 組出本回合要用的完整角色提示 */
export function buildPersona({ role = 'mika', userText = '', heat = 0, forceNsfw = false } = {}) {
  const base = loadBase(role) || loadBase('mika');
  const states = forceNsfw || heat >= 30 || detectStates(userText, heat).length
    ? detectStates(userText, heat)
    : [];
  // 若明確親密但 detect 空，仍載 shared + light
  const nsfw = (forceNsfw || states.length || heat >= 30)
    ? loadNsfwLayers(role, states.length ? states : ['light'])
    : '';

  return [base, nsfw].filter(Boolean).join('\n\n');
}
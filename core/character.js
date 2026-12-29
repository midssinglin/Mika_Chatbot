// 自己的角色：畫面把圖片處理好（去背、對齊、裁頭像）後存在 data/character。只收 WebP 和 PNG，檔名固定。
import fs from 'node:fs';
import path from 'node:path';
import { UserError } from './util.js';
import { kindOf } from './studio.js';
import { decent } from './persona.js';
export const FACES = ['smile', 'blink', 'happy', 'talk', 'worry', 'surprise', 'angry', 'sad'];
const HEADS = ['idle', 'happy', 'ouch', 'proud', 'sad', 'sleep', 'star', 'surprise', 'think', 'worry'], NAMES = new Set([...FACES.map((f) => `base-a-${f}`), ...HEADS.map((h) => `head-${h}`), ...['idle', 'happy', 'sleep', 'think'].map((b) => `bust-${b}`), ...['calm', 'happy', 'talk', 'worry'].map((l) => `lie-${l}`), 'icon', 'background']);
export function createCharacter({ config, dataDir }) {
  const dir = path.join(dataDir, 'character'), at = (n) => ['webp', 'png'].map((e) => path.join(dir, `${n}.${e}`)).find((f) => fs.existsSync(f));
  const ready = () => !!at('base-a-smile');
  function write(files) {
    const l = Object.entries(files || {}).map(([n, b64]) => { if (!NAMES.has(n)) throw new UserError('圖片名稱不對'); const b = Buffer.from(String(b64), 'base64'), k = kindOf(b); if (!['webp', 'png'].includes(k)) throw new UserError('圖片格式不對'); if (b.length > 8e6) throw new UserError('圖片太大了'); return [n, k, b]; }); if (!l.length) throw new UserError('沒有圖片');
    fs.mkdirSync(dir, { recursive: true }); for (const [n, k, b] of l) { for (const e of ['webp', 'png']) fs.rmSync(path.join(dir, `${n}.${e}`), { force: true }); fs.writeFileSync(path.join(dir, `${n}.${k}`), b); } return l.map(([n]) => n);
  }
  const status = () => { const c = config.get(); return { custom: c.character.custom, ready: ready(), faces: c.character.faces, ver: c.character.ver, look: c.character.look, name: c.secretaryName, persona: c.persona, background: !!at('background') }; };
  return {
    status,
    /** 目前角色的圖；沒換角色、或這張沒有時回傳 null，由內建圖代替 */
    file(name) { const n = name.replace(/\.(webp|png)$/, ''); if (!NAMES.has(n)) return null; if (n === 'background') return at(n) || null; return config.get().character.custom ? at(n) || null : null; },
    save(b) {
      const c = config.get(), p = {}; if ('name' in b) { const n = String(b.name || '').trim(); if (!n || [...n].length > 20) throw new UserError('名字請填 1 到 20 個字'); p.secretaryName = decent(n, '名字'); }
      if ('persona' in b) { const t = String(b.persona || '').trim(); if (t.length < 10) throw new UserError('個性至少寫一句話'); p.persona = decent(t, '個性'); } if ('look' in b) p.character = { look: decent(String(b.look || '').trim().slice(0, 600), '外型描述') };
      // 改名時，個性裡的舊名字一起換掉，不然會以為自己還是原來那個
      if (p.secretaryName && p.secretaryName !== c.secretaryName) p.persona = (p.persona || c.persona).replaceAll(c.secretaryName, p.secretaryName);
      if (b.files) { const names = write(b.files); const faces = FACES.filter((f) => names.includes(`base-a-${f}`)); if (faces.length) { if (!faces.includes('smile')) throw new UserError('還沒有平常的樣子'); for (const f of FACES) if (!faces.includes(f)) for (const e of ['webp', 'png']) fs.rmSync(path.join(dir, `base-a-${f}.${e}`), { force: true }); p.character = { ...p.character, faces, custom: true }; } p.character = { ...p.character, ver: c.character.ver + 1 }; }
      if ('custom' in b) { if (b.custom && !ready()) throw new UserError('還沒有自己的角色圖片'); p.character = { ...p.character, custom: !!b.custom, ver: c.character.ver + 1 }; }
      if (b.noBackground) for (const e of ['webp', 'png']) fs.rmSync(path.join(dir, `background.${e}`), { force: true }); config.set(p); return status();
    },
  };
}

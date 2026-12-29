// 開啟密碼。擋住「剛好坐在這台電腦前的人」；資料檔本身沒有加密，電腦本身仍要設 Windows 登入密碼。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { UserError } from './util.js';
import { derive } from './vault.js';
import { rmSync } from './rm.js';

export function createLock({ config, dataDir }) {
  const open = new Map(), flag = path.join(dataDir, 'reset-lock'), id = (t) => createHash('sha256').update(t).digest('hex'); let bad = 0, until = 0, checking = false;
  const cfg = () => config.get().lock, enabled = () => !!cfg().hash, idle = () => cfg().idle * 60e3;
  /** 忘記密碼：能動到 data 資料夾的人（雙擊 reset-password.bat）可以清除 */
  const reset = () => { if (enabled() && fs.existsSync(flag)) { config.set({ lock: { hash: '', salt: '' } }); open.clear(); bad = 0; until = 0; } rmSync(flag, { force: true }); };
  const tokenOf = (req) => (req.headers.cookie || '').match(/(?:^|;\s*)mikachat_key=([\w-]{40,})/)?.[1];
  const issue = () => { const t = randomBytes(32).toString('base64url'); open.set(id(t), Date.now()); return `mikachat_key=${t}; Path=/; HttpOnly; SameSite=Strict`; };
  async function verify(password) {
    if (Date.now() < until) throw new UserError(`試太多次了，請等 ${Math.ceil((until - Date.now()) / 1000)} 秒`); if (checking) throw new UserError('正在檢查，請稍等');
    checking = true;
    try {
      const ok = timingSafeEqual(await derive(password ?? '', Buffer.from(cfg().salt, 'base64')), Buffer.from(cfg().hash, 'base64'));
      if (!ok) { if (++bad >= 5) until = Date.now() + Math.min(900, 30 * 2 ** (bad - 5)) * 1000; throw new UserError('密碼不對'); }
      bad = 0; until = 0;
    } finally { checking = false; }
  }
  reset();
  return {
    enabled, reset, status: () => ({ enabled: enabled(), idle: cfg().idle }),
    /** touch=false 用在畫面自動更新，不算使用者有在操作 */
    allowed(req, touch = true) {
      reset(); if (!enabled()) return true; const t = tokenOf(req); if (!t) return false; const k = id(t), at = open.get(k); if (at === undefined) return false;
      if (Date.now() - at > idle()) { open.delete(k); return false; } if (touch) open.set(k, Date.now()); return true;
    },
    async unlock(password) { if (!enabled()) return ''; await verify(password); return issue(); },
    close(req) { const t = tokenOf(req); if (t) open.delete(id(t)); },
    async set({ password, current, idle: min, off }) {
      if (enabled()) await verify(current);
      const patch = {}; if (min !== undefined) { if (![5, 15, 30, 60, 240].includes(Number(min))) throw new UserError('請選擇上鎖時間'); patch.idle = Number(min); }
      if (off) { patch.hash = ''; patch.salt = ''; } else if (password) { if (String(password).length < 6) throw new UserError('密碼至少 6 個字'); const salt = randomBytes(16); patch.salt = salt.toString('base64'); patch.hash = (await derive(password, salt)).toString('base64'); } else if (!enabled()) throw new UserError('請輸入密碼');
      config.set({ lock: patch }); if (off || password) open.clear(); return enabled() && password ? issue() : '';
    },
  };
}

// 掛心的事：主人說過的考試、交件、不順心的事，過了那天再順口問一句。只問一次，主人不想談就不再提。
import { clip, now, ymd } from './util.js';
import { parseWhen } from './when.js';
import { pointOf } from './sense.js';
const EVENT = /考試|期中|期末|面試|口試|口委|報告|簡報|上台|開會|meeting|會議|截止|交(報告|作業|稿|件|論文|初稿)|投稿|看醫生|回診|搬家|出差|旅行|出國|比賽|演講|聚餐|發表|第一天/i, TODO = /重寫|重做|補考|修改|趕(報告|稿|工|論文)|準備|被退|退回|退稿|卡住|吵架|找工作|搬家/, SKIP = /提醒我|不想(聊|講|談|說|提)/;
export function createCares({ db }) {
  db.exec('CREATE TABLE IF NOT EXISTS cares(id INTEGER PRIMARY KEY, text TEXT NOT NULL, due TEXT NOT NULL, asked INTEGER DEFAULT 0, created TEXT NOT NULL)');
  const open = () => db.all('SELECT * FROM cares WHERE asked=0 ORDER BY due'), alike = (a, b) => { const g = (s) => new Set([...s].slice(0, -1).map((_c, i) => s.slice(i, i + 2))), x = g(a), y = g(b); let n = 0; for (const k of x) if (y.has(k)) n++; return n / Math.max(1, Math.min(x.size, y.size)) >= .5; };
  return {
    /** 從主人的話裡找出之後值得問的事 */
    hear(text, s, at = new Date()) {
      const t = String(text || '').trim(); if (s.act === 'shift') { db.run('UPDATE cares SET asked=1 WHERE asked=0 AND id=(SELECT max(id) FROM cares)'); return null; } if (t.length > 200 || SKIP.test(t) || /[?？]$/.test(t)) return null;
      const w = EVENT.test(t) ? parseWhen(t, at) : null, trouble = s.neg && TODO.test(t); if (!w && !trouble) return null; const due = new Date(w ? w.at : at); if (w) { if (due - at < 36e5 || due - at > 60 * 864e5) return null; due.setHours(Math.max(20, due.getHours() + 2), 0, 0, 0); } else { due.setDate(due.getDate() + 1); due.setHours(17, 0, 0, 0); }
      const what = clip((w ? t.split(/[。！？!?\n]/).find((x) => EVENT.test(x)) : pointOf(t, '')) || t, 36), old = open().find((c) => alike(c.text, what)); if (old) db.run('UPDATE cares SET text=?, due=? WHERE id=?', what, due.toISOString(), old.id); else db.run('INSERT INTO cares(text,due,created) VALUES(?,?,?)', what, due.toISOString(), now()); return what;
    },
    /** 現在可以問的一件事。正在訴苦、求助或要離開時不插話 */
    next(s, at = new Date()) {
      db.run('UPDATE cares SET asked=1 WHERE asked=0 AND due<?', new Date(at - 7 * 864e5).toISOString()); if (['vent', 'advice', 'bye', 'shift', 'you', 'ask'].includes(s.act)) return null; const c = open().find((x) => new Date(x.due) <= at); if (!c) return null; db.run('UPDATE cares SET asked=1 WHERE id=?', c.id);
      const n = Math.round((Date.parse(ymd(at)) - Date.parse(ymd(new Date(c.created)))) / 864e5); return { text: c.text, when: n <= 0 ? '今天稍早' : n === 1 ? '昨天' : n === 2 ? '前天' : `${n} 天前` };
    },
    list: () => open().map((c) => ({ id: c.id, text: c.text, due: c.due })), remove: (id) => db.run('DELETE FROM cares WHERE id=?', id).changes,
  };
}

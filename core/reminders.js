// 提醒：單次或重複。存在 jobs 資料表，由排程在時間到時放進收件匣並推到手機。
import { UserError, clip, now, hm } from './util.js';
import { parseWhen, sayWhen, sayRepeat, nextSame } from './when.js';

const ASK = /提醒|叫我|鬧鐘|鬧鈴/, tidy = (t) => t.replace(/(?:請|麻煩|幫我|幫忙|可以|記得|到時候?|的時候)/g, ' ').replace(/(?:設定?|加|新增|建立|來)?\s*(?:一個|個)?\s*(?:提醒(?:一下)?我?|叫我|鬧鐘|鬧鈴)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s，,、。:：的要得在於]+|[\s，,、。!！?？~～:：的]+$/g, '').trim();

export function createReminders({ db }) {
  const rows = () => db.all(`SELECT * FROM jobs WHERE kind='remind' AND enabled=1`).map(view).sort((a, b) => a.next - b.next);
  function view(j) {
    const p = JSON.parse(j.payload || '{}'); let next = j.at ? new Date(j.at) : null;
    if (!next) { const [h, m] = j.time.split(':').map(Number), last = j.last_run ? new Date(j.last_run) : null; next = new Date(); next.setHours(h, m, 0, 0); for (let i = 0; i < 8 && (!j.days.includes(String(next.getDay())) || (last && last >= next)); i++) next.setDate(next.getDate() + 1); }
    const rep = j.at ? (p.unit ? { unit: p.unit, day: p.day } : null) : { days: j.days };
    return { id: j.id, text: p.text, private: !!p.private, next, repeat: rep, when: rep ? `${sayRepeat(rep)}${rep.unit === 'year' ? ` ${next.getMonth() + 1} 月 ${next.getDate()} 日` : ''} ${hm(next)}` : sayWhen(next) };
  }
  function add({ text, at, repeat, private: priv }) {
    text = clip((text || '').trim() || '時間到了', 300); if (!repeat && +at <= Date.now() - 60e3) throw new UserError(`${sayWhen(at)} 已經過了，換個時間好嗎？`); if (+at > Date.now() + 5 * 366 * 864e5) throw new UserError('最遠只能設五年內');
    if (db.get(`SELECT count(*) n FROM jobs WHERE kind='remind' AND enabled=1`).n >= 200) throw new UserError('提醒太多了，請先刪掉一些');
    const p = { text, ...(priv ? { private: true } : {}), ...(repeat?.unit ? { unit: repeat.unit, day: repeat.day } : {}) }, daily = repeat?.days;
    // 重複的提醒若今天的時間還沒到，last_run 留在過去；已經過了就從下一次開始
    const slot = new Date(); if (daily) slot.setHours(at.getHours(), at.getMinutes(), 0, 0);
    const id = db.run(`INSERT INTO jobs(name,kind,app,payload,time,days,at,push,last_run) VALUES('提醒','remind','home',?,?,?,?,1,?)`, JSON.stringify(p), daily ? hm(at) : null, daily || '0123456', daily ? null : at.toISOString(), daily ? now() : null).id;
    return view(db.get('SELECT * FROM jobs WHERE id=?', id));
  }
  const remove = (id) => { const j = db.get(`SELECT * FROM jobs WHERE id=? AND kind='remind'`, id); if (!j) throw new UserError('找不到這個提醒'); db.run('DELETE FROM jobs WHERE id=?', id); return view(j); };
  const said = (r) => `好，${r.when} 提醒你「${r.text}」。`;
  /** 一句話建立提醒；看不出時間回傳 null */
  function fromText(say, opts = {}) { const w = parseWhen(say); if (!w) return null; let at = w.at; if (!w.hasTime && !w.repeat && +at <= Date.now()) at = new Date(Math.ceil((Date.now() + 36e5) / 9e5) * 9e5); return add({ text: opts.text || tidy(w.rest), at, repeat: w.repeat, ...opts }); }
  const list = (seePrivate = true) => { const l = rows(); return l.length ? `接下來的提醒：\n${l.map((r, i) => `${i + 1}. ${r.when}　${r.private && !seePrivate ? '（私密，請在電腦上看）' : r.text}`).join('\n')}\n\n要取消就說「取消第 1 個提醒」。` : '目前沒有提醒。說「明天下午三點提醒我繳費」就會記下來。'; };
  return {
    add, remove, rows, fromText, said, list,
    /** 不經過模型的快速處理 */
    quick(t, { seePrivate = true } = {}) {
      if (/^(?:我)?(?:現在)?(?:有|設了?)?(?:哪些|什麼|所有|全部|目前)?(?:的)?提醒(?:清單|列表|有哪些|有什麼)?$/.test(t)) return list(seePrivate);
      let m = t.match(/^(?:取消|刪除|刪掉|不要)\s*(?:第)?\s*(\d{1,3}|[一二三四五六七八九十])\s*(?:個|則|條)?\s*提醒$/) || t.match(/^(?:取消|刪除|刪掉)\s*(?:提醒)\s*(\d{1,3})$/);
      if (m) { const n = /\d/.test(m[1]) ? +m[1] : '一二三四五六七八九十'.indexOf(m[1]) + 1, r = rows()[n - 1]; if (!r) return '沒有這個編號。\n\n' + list(seePrivate); remove(r.id); return `已取消「${r.private && !seePrivate ? '那則私密提醒' : r.text}」。`; }
      if ((m = t.match(/^(?:(.{1,12}?)\s*(?:之?後|以後)?\s*)?再(?:提醒|叫|說)(?:我)?(?:一次|一下)?$/)) || (m = t.match(/^(?:延後|晚點再?提醒我?|等一下再?提醒我?)\s*(.{0,12})$/))) {
        const j = db.get(`SELECT * FROM jobs WHERE kind='remind' AND last_run>? AND last_status IS NOT NULL ORDER BY last_run DESC LIMIT 1`, new Date(Date.now() - 12 * 36e5).toISOString()); if (!j) return null;
        const p = JSON.parse(j.payload), w = m[1] ? parseWhen(m[1]) || parseWhen(m[1] + '後') : null; if (m[1] && !w) return null; return said(add({ text: p.text, private: p.private, at: w ? w.at : new Date(Date.now() + 10 * 60e3) }));
      }
      if (!ASK.test(t) || t.length > 90 || /提醒(?:你|他|她)|為什麼|怎麼|什麼是|[?？]/.test(t)) return null;
      const r = fromText(t); return r && said(r);
    },
    /** 時間到：回傳要說的話，並排好下一次 */
    fire(j) {
      const p = JSON.parse(j.payload || '{}'); let late = '';
      if (j.at) {
        const at = new Date(j.at); if (Date.now() - at > 10 * 60e3) late = `\n（原本是 ${sayWhen(at)}，當時電腦沒開）`;
        if (p.unit) { let n = nextSame(at, p.unit, p.day); while (+n <= Date.now()) n = nextSame(n, p.unit, p.day); db.run('UPDATE jobs SET at=? WHERE id=?', n.toISOString(), j.id); } else db.run('UPDATE jobs SET enabled=0 WHERE id=?', j.id);
      } else { const [h, m] = j.time.split(':').map(Number), s = new Date(); s.setHours(h, m, 0, 0); if (Date.now() - s > 10 * 60e3) late = `\n（原本是今天 ${j.time}，當時電腦沒開）`; }
      return { text: p.text + late, private: !!p.private };
    },
    sweep: () => db.run(`DELETE FROM jobs WHERE kind='remind' AND enabled=0 AND at<?`, new Date(Date.now() - 7 * 864e5).toISOString()),
  };
}

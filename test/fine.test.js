// 回應的細緻度：聽懂情緒、長短、不重複、一天的事、掛心的事、整理輸出
import test from 'node:test';
import assert from 'node:assert/strict';
import { feelOf, heard, lineTone } from '../web/tone.js';
import { sense, habits, guide } from '../core/sense.js';
import { lifeOf } from '../core/life.js';
import { polisher } from '../core/polish.js';
import { boot, mockFetch, ollamaStream } from './helpers.js';
const up = [/11434\/api\/version/, () => ({ version: '1' })], tags = [/11434/, () => ({ models: [{ name: 'q' }] })], run = (t, n = 3) => { const got = [], p = polisher((x) => got.push(x)); for (let i = 0; i < t.length; i += n) p.add(t.slice(i, i + n)); const e = p.end(); assert.equal(got.join('').trim(), e.text, '畫面和存檔一致'); return e; };

test('聽懂情緒：口語、否定、先抑後揚', () => {
  for (const [t, f] of [['今天論文被教授退回來，要重寫第三章，有點悶', 'down'], ['好累喔', 'tired'], ['下週口試好緊張', 'anxious'], ['報告被退了', 'setback'], ['煩欸', undefined], ['好煩', 'upset'], ['有點累，但終於寫完了', 'joy'], ['我不難過了', undefined], ['今天好悶熱', undefined], ['開心不起來', 'down'], ['累積很多資料', undefined], ['考上了！', 'joy'], ['沒有很累', undefined], ['麻煩你了', undefined]]) assert.equal(feelOf(t)?.feel, f, t);
  assert.equal(heard('被主管罵了'), 'comfort'); assert.equal(heard('謝謝你'), 'praise'); assert.equal(heard('活不下去'), 'care'); assert.equal(lineTone('他是當著大家的面說的嗎？'), 'ask'); assert.equal(lineTone('哇，太好了！'), 'star');
});

test('看懂意圖並決定長短', () => {
  for (const [t, a] of [['嗯', 'nod'], ['還好', 'nod'], ['算了不想聊論文，說說你今天做了什麼', 'shift'], ['我先去忙了', 'bye'], ['該怎麼辦', 'advice'], ['你今天做了什麼', 'you'], ['被主管罵了', 'vent'], ['考上了！', 'joy'], ['貓為什麼會踩奶？', 'ask'], ['我買了新鍵盤', 'share']]) assert.equal(sense(t).act, a, t);
  assert.match(sense('今天論文被教授退回來，要重寫第三章，有點悶').point, /論文|第三章/); assert.equal(sense('好累，只是想抱怨一下').just, true); const g = (t, o) => guide(sense(t), habits([]), { random: () => 0, ...o }); assert.match(g('嗯'), /1 到 2 句/); assert.match(g('嗯', { length: 'short' }), /只說 1 句/); assert.match(g('該怎麼辦', { length: 'long' }), /5 到 7 句/); assert.match(g('掰掰'), /爽快說再見/); assert.match(g('你今天做了什麼', { life: ['摺紙鶴'] }), /摺紙鶴/);
});

test('不重複：動作、說法、連續問句', () => {
  const h = habits(['（低頭搖著尾巴）喝杯熱茶，把該改的地方揪出來。卡在哪？', '（歪著頭）幫你倒杯熱茶墊好，把困惑的地方揪出來。哪段最頭痛？']); assert.deepEqual(h.acts, ['低頭搖著尾巴', '歪著頭']); assert.ok(h.said.some((x) => /杯熱茶/.test(x)), h.said.join()); assert.ok(h.asking); const g = guide(sense('我買了新鍵盤'), h, { random: () => .9 }); assert.match(g, /低頭搖著尾巴/); assert.match(g, /熱茶/); assert.match(g, /不要問問題/);
});

test('她的一天：同一天說法一致、照時間累積、換角色不提小白球', () => {
  const at = (h, d = 5) => new Date(2027, 0, d, h); assert.deepEqual(lifeOf({ at: at(14) }), lifeOf({ at: at(16) })); assert.equal(lifeOf({ at: at(8) }).length, 1); assert.equal(lifeOf({ at: at(21) }).length, 4); assert.deepEqual(lifeOf({ at: at(2, 6) }), lifeOf({ at: at(23) })); assert.ok(new Set(Array.from({ length: 12 }, (_x, i) => lifeOf({ at: at(8, i + 1) })[0])).size > 2); for (let d = 1; d < 28; d++) assert.doesNotMatch(lifeOf({ at: at(22, d), custom: true }).join(), /小白球|蝴蝶結|拖鞋/);
});

test('整理輸出：只留一個動作、拿掉貼身動作、轉繁體、越界就停', () => {
  assert.equal(run('（歪頭看窗外）今天好安静。（尾巴晃了晃）顺便說，餅乾沒了。').text, '（歪頭看窗外）今天好安靜。順便說，餅乾沒了。'); for (const a of ['輕輕靠在你膝蓋上，用布偶蹭著你的手腕', '輕舔手指尖，眼神亮晶晶', '抱著你的手臂', '窩進你懷裡']) assert.equal(run(`（${a}）這樣喔。`).text, '這樣喔。', a); assert.equal(run('（輕輕靠在你身上）嗯。（打了個哈欠）好。').text, '嗯。（打了個哈欠）好。'.replace('（', '（')); assert.equal(run('（抱著小白球坐在窗邊）\n\n你回來啦。\n\n我跟你說喔。').text, '（抱著小白球坐在窗邊）\n\n你回來啦。\n\n我跟你說喔。');
  assert.equal(run('版本是 3.5（最新版），要看 https://a.b/c?d=1 嗎').text, '版本是 3.5（最新版），要看 https://a.b/c?d=1 嗎'); const b = run('好啊。她開始脫掉睡衣。然後'); assert.equal(b.bad, true); assert.equal(b.text, '好啊。'); assert.equal(run('（沒有關上的括號').text, '沒有關上的括號');
});

test('整段流程：指示放在最後一句、固定部分不變、掛心的事只問一次、不想聊就不提', async () => {
  const seen = [], m = mockFetch([up, [/11434\/api\/chat/, (_u, b) => { seen.push(b); return ollamaStream('（輕輕靠在你膝蓋上）第三章整個重寫，很耗欸。（歪頭）'); }], tags]), s = await boot(), tip = () => seen.at(-1).messages.findLast((x) => x.role === 'user').content; s.sys.config.set({ private: { provider: 'ollama', model: 'q' } });
  try {
    const r = await s.sys.agent.run({ text: '論文被教授退回來，要重寫第三章，有點悶' }); assert.equal(r.text, '第三章整個重寫，很耗欸。（歪頭）'); assert.equal(s.sys.agent.messagesOf(r.threadId).at(-1).text, r.text); assert.match(tip(), /主人看不到[\s\S]*先不給建議[\s\S]*【主人說】\n論文被教授/); assert.equal(seen[0].options.temperature, .75); assert.match(s.sys.db.get(`SELECT v FROM scene_kv WHERE k='s'`).v, /擔心/); assert.equal(s.sys.agent.messagesOf(r.threadId)[0].text, '論文被教授退回來，要重寫第三章，有點悶', '存檔不含提示');
    await s.sys.agent.run({ text: '嗯', threadId: r.threadId }); assert.equal(seen[0].messages[0].content, seen.at(-1).messages[0].content, '前面不變才會快'); assert.doesNotMatch(seen.at(-1).messages[1].content, /這次的提示/); assert.match(tip(), /只說 1 到 2 句/); assert.doesNotMatch(tip(), /順口問一句/);
    const c = (await s.api('/api/cares')).json; assert.equal(c.length, 1); assert.match(c[0].text, /第三章|論文/); s.sys.db.run('UPDATE cares SET due=?, created=?', new Date(Date.now() - 36e5).toISOString(), new Date(Date.now() - 864e5).toISOString()); await s.sys.agent.run({ text: '我買了新鍵盤', threadId: r.threadId }); assert.match(tip(), /昨天提過/); await s.sys.agent.run({ text: '晚餐吃麵', threadId: r.threadId }); assert.doesNotMatch(tip(), /提過/);
    await s.sys.agent.run({ text: '下週三要口試，好緊張', threadId: r.threadId }); assert.equal((await s.api('/api/cares')).json.length, 1); await s.sys.agent.run({ text: '不想聊這個', threadId: r.threadId }); assert.equal((await s.api('/api/cares')).json.length, 0); assert.match(tip(), /一個字都不要再提/); const n = seen.length; await s.sys.agent.run({ text: '幫我改這段程式的 bug', threadId: r.threadId }); assert.doesNotMatch(tip(), /開頭先寫|不寫動作/); assert.equal(seen.length, n + 1); await s.sys.agent.run({ text: '我不想活了', threadId: r.threadId }); assert.match(tip(), /1925/); assert.doesNotMatch(tip(), /開頭先寫|不寫動作/); assert.equal((await s.api('/api/scene', { length: 'long' })).json.length, 'long');
  } finally { m.restore(); await s.close(); }
});

test('擔心會慢慢放下，不會一直加上去', async () => {
  const { react, fresh, stateOf } = await import('../core/mood.js'); let m = fresh((await import("../core/mood.js")).DEFAULT); const say = (t) => { m = react(m, t).m; return stateOf(m).name; }; assert.equal(say('論文被退回來，有點悶'), '擔心'); say('真的好累'); say('好煩'); assert.ok(m.care <= 78); assert.equal(say('嗯'), '擔心'); assert.notEqual(say('算了不想聊這個'), '擔心'); say('我今天買了新鍵盤'); assert.ok(m.care < 30); say('晚餐吃麵'); say('嗯'); assert.ok(m.care >= 8);
});

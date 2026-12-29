import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { boot, mockFetch, claudeStream, ollamaStream } from './helpers.js';
import { unfit } from '../core/scene.js';
import { stateOf as stateIn, settle, react, DEFAULT, clean } from '../core/mood.js';
const stateOf = (m, M) => stateIn(m, M).name;
const CL = /api\.anthropic\.com\/v1\/messages/, PNG = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200 + n)]), M = { joy: 55, cling: 45, pride: 45, play: 40, energy: 72, care: 8, bond: 10 };

test('心情：累積、切換、隨時間退回、默契不退、語意', () => {
  assert.equal(stateOf(M), '平靜'); let m = M; m = react(m, '你好棒').m; assert.equal(stateOf(m), '平靜', '一句還不夠'); m = react(m, '謝謝你，真棒').m; assert.equal(stateOf(m), '得意');
  let s = M; for (let i = 0; i < 2; i++) s = react(s, '你好笨').m; assert.equal(stateOf(s), '鬧脾氣'); assert.notEqual(stateOf(react(react(s, '對不起').m, '別生氣了').m), '鬧脾氣'); assert.equal(stateOf(react(M, '今天好累，壓力好大').m), '擔心'); assert.equal(stateOf(react(react(M, '晚安').m, '晚安').m), '想睡'); assert.equal(react(M, '陽光燦爛').why.length, 0);
  const later = settle({ ...m, bond: 40 }, 30, DEFAULT, new Date(2026, 0, 1, 12)); assert.equal(stateOf(later), '平靜'); assert.equal(later.bond, 40);
  for (const t of ['約會', '泳裝', 'R18', '接吻', 'nsfw']) assert.ok(unfit(t), t); for (const t of ['開心', '下雨天', '吃飯', '生日', '散步']) assert.ok(!unfit(t), t);
});

test('沉浸對話：關鍵詞、狀態、門檻、輪流出圖、不越界讀檔、正事和危機不傳', async () => {
  const seen = [], m = mockFetch([[CL, (_u, b) => { seen.push(JSON.stringify(b.system)); return claudeStream([{ type: 'text', text: '（搖尾巴）好呀！' }]); }]]), s = await boot(); s.sys.config.set({ claudeKey: 'k' });
  const dir = path.join(s.dir, '圖'), put = (c, f, b = PNG(f.length)) => { fs.mkdirSync(path.join(dir, c), { recursive: true }); fs.writeFileSync(path.join(dir, c, f), b); }, say = async (text, o = {}) => (await s.sys.agent.run({ text, ...o })), cat = (r) => r.scene?.cat;
  try {
    s.sys.config.set({ scene: { on: false } }); assert.equal((await say('你好棒')).scene, null, '沒開啟就完全不動'); assert.doesNotMatch(seen.at(-1), /沉浸/);
    assert.equal((await s.api('/api/scene', { dir: 'pics' })).status, 400); await s.api('/api/scene', { dir }); assert.match((await say('開啟沉浸模式')).text, /開始/); await s.api('/api/scene', { make: true }); assert.ok(fs.existsSync(path.join(dir, '鬧脾氣')));
    put('吃飯', 'a.png'); put('吃飯', 'b.png'); put('吃飯', 'fake.png', Buffer.from('<html>'.repeat(50))); put('得意', 'p.png'); put('下雨天', 'r.png'); put('約會', 'x.png'); fs.writeFileSync(path.join(s.dir, 'secret.png'), PNG(1)); try { fs.symlinkSync(path.join(s.dir, 'secret.png'), path.join(dir, '下雨天', 'link.png')); } catch { /* 不支援連結 */ }
    let st = (await s.api('/api/scene')).json; assert.ok(st.cats.some((c) => c.name === '下雨天' && c.found)); assert.ok(!st.cats.some((c) => c.name === '約會'), '不適合的資料夾不列入');
    const a = await say('我們去吃飯吧'), b0 = await say('嗯嗯'), b = await say('晚餐吃什麼好'); assert.deepEqual([cat(a), cat(b0), cat(b)], ['吃飯', undefined, '吃飯']); assert.notEqual(a.scene.pic, b.scene.pic, '還沒看過的先出'); assert.match(seen.at(-1), /附上一張你「吃飯」/);
    const r = await say('外面是下雨天耶'); assert.equal(cat(r), '下雨天'); const img = await s.real(`${s.base}/api/scene/pic?id=${r.scene.pic}`); assert.equal(img.headers.get('content-type'), 'image/png'); assert.equal(s.sys.scene.get(r.scene.pic).name, 'r.png', '連到外面的檔案不讀');
    for (let i = 0; i < 4; i++) await say('嗯嗯'); await say('你真棒'); const p = await say('你好厲害'); assert.deepEqual([p.scene.state, cat(p)], ['得意', '得意']);
    const body = (await s.api('/api/thread?id=' + p.threadId)).json.messages.at(-1); assert.equal(body.scene.pic, p.scene.pic, '重新打開對話還看得到圖'); assert.match((await say('Mika 現在心情如何')).text, /得意[\s\S]*默契/);
    const biz = await say('晚餐花了多少錢，記帳看一下'); assert.equal(cat(biz), undefined); assert.match(seen.at(-1), /談正事/); const calls = seen.length, flirt = await say('晚餐後當我女朋友好嗎'); assert.equal(cat(flirt), undefined); assert.match(flirt.text, /不演|不行|不要/); assert.equal(seen.length, calls, '不經過模型'); await say('我今天要跟女友去吃晚餐'); assert.doesNotMatch(seen.at(-1), /你不演這個/);
    const care = await say('晚餐不想吃了，不想活了'); assert.equal(care.scene, null); assert.match(seen.at(-1), /1925/); assert.doesNotMatch(seen.at(-1), /沉浸對話進行中/);
    for (const bad of [{ name: '../x' }, { name: '泳裝' }, { name: '好', words: ['接吻'] }]) assert.equal((await s.api('/api/scene', { cats: [bad] })).status, 400); await s.api('/api/config', { scene: { cats: [{ name: '..' }] } }); assert.ok(!s.sys.config.get().scene.cats, '一般設定不能繞過檢查');
    put('老朋友', 'o.png'); await s.api('/api/scene', { cats: [{ name: '老朋友', words: [], attr: 'bond', min: 12 }] }); await s.api('/api/scene', { reset: true }); let n = 0; for (let i = 0; i < 8; i++) if (cat(await say('嗯嗯')) === '老朋友') n++; assert.equal(n, 1, '跨過門檻只觸發一次');
    assert.match((await say('結束沉浸模式')).text, /先到這裡/); assert.equal((await say('吃飯')).scene, null);
  } finally { m.restore(); await s.close(); }
});

test('手機：圖片用正確格式傳出，關掉就不傳', async () => {
  const sent = [], m = mockFetch([[CL, () => claudeStream([{ type: 'text', text: '好' }])], [/api\.telegram\.org.*\/(sendPhoto|sendAnimation)/, (u, _b, i) => { sent.push([u.split('/').at(-1), [...i.body.keys()].join()]); return { ok: true, result: {} }; }], [/api\.telegram\.org/, () => ({ ok: true, result: { message_id: 1 } })]]), s = await boot(), dir = path.join(s.dir, 'p');
  s.sys.config.set({ claudeKey: 'k', telegram: { token: '1:a', chatId: 5 }, scene: { on: true, dir } }); fs.mkdirSync(path.join(dir, '早安'), { recursive: true }); fs.writeFileSync(path.join(dir, '早安', 'a.png'), PNG(1)); fs.mkdirSync(path.join(dir, '晚安')); fs.writeFileSync(path.join(dir, '晚安', 'g.gif'), Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(300)]));
  const tg = (text) => s.sys.phones.telegram.handle({ chat: { type: 'private', id: 5 }, text });
  try { await tg('早安'); await tg('晚安'); assert.deepEqual(sent, [['sendPhoto', 'chat_id,photo'], ['sendAnimation', 'chat_id,animation']]); s.sys.config.set({ scene: { phone: false } }); await tg('嗯'); await tg('早安'); assert.equal(sent.length, 2); } finally { m.restore(); await s.close(); }
});

test('Claude Key 不正確：改用本地模型接著答，換新 Key 就恢復；存錯 Key 會提醒', async () => {
  let n = 0; const m = mockFetch([[CL, () => { n++; return new Response('{"error":{"message":"invalid x-api-key"}}', { status: 401 }); }], [/11434\/api\/version/, () => ({ version: '1' })], [/11434\/api\/chat/, () => ollamaStream('本地回答')], [/11434/, () => ({ models: [{ name: 'q' }] })]]), s = await boot(), ev = [];
  try {
    s.sys.config.set({ claudeKey: 'bad', private: { provider: 'ollama', model: 'q' } }); const r = await s.sys.agent.run({ text: '跟我聊聊天氣', onEvent: (e) => ev.push(e) }); assert.equal(r.text, '本地回答'); assert.ok(ev.some((e) => /改用本地模型/.test(e.title))); assert.ok(!ev.some((e) => e.title === '打開本地模型程式'), '已經開著就不說');
    await s.sys.agent.run({ text: '再聊聊', threadId: r.threadId }); assert.equal(n, 1, '同一把壞 Key 不重試'); assert.equal((await s.api('/api/state')).json.models.claudeRefused, true); await assert.rejects(s.sys.agent.run({ text: '用 Claude', choice: { provider: 'claude', model: 'claude-sonnet-5-6' } }), /不正確/, '指定要用 Claude 時照實說');
    assert.match((await s.api('/api/config', { claudeKey: 'AIzaxxxx' })).json.error, /sk-ant-/); s.sys.config.set({ claudeKey: 'other' }); assert.equal((await s.api('/api/state')).json.models.claudeRefused, false);
  } finally { m.restore(); await s.close(); }
});

test('自訂心情：改名、新增數值和狀態、圖片分類跟著改、試算不影響、不接受越界內容、可還原', async () => {
  const s = await boot(), post = (b) => s.api('/api/scene', b); s.sys.config.set({ scene: { on: true, dir: path.join(s.dir, 'p') } });
  try {
    const M = structuredClone((await s.api('/api/scene')).json.mood); M.attrs.push({ key: 'x1', name: '食慾', base: 30, talk: 1 }); M.rules.push({ why: '聊到吃的', words: ['拉麵'], add: { x1: 45 } }); M.states.find((x) => x.id === 'proud').name = '翹尾巴'; M.states.splice(0, 0, { name: '嘴饞', when: [['x1', '>=', 70]], act: '滿腦子都是吃的，三句不離食物' });
    let r = await post({ mood: M }); assert.equal(r.status, 200); assert.ok(r.json.cats.some((c) => c.name === '得意' && c.state === '翹尾巴'), '分類跟著改名'); assert.equal(r.json.names.x1, '食慾');
    const p = (await post({ probe: '去吃拉麵' })).json; assert.deepEqual([p.to, p.hits[0].word], ['嘴饞', '拉麵']); assert.equal((await s.api('/api/scene')).json.meters.x1, 30, '試算不改數值'); const h = s.sys.scene.hear('去吃拉麵'); assert.equal(h.state, '嘴饞'); assert.match(h.prompt, /三句不離食物/);
    for (const f of [(x) => { x.states[0].name = '發情慾'; }, (x) => { x.states[0].act = '想跟主人接吻'; }, (x) => { x.rules[0].words.push('色色'); }, (x) => { x.states[0].when = []; }, (x) => { x.attrs[0].name = x.attrs[1].name; }, (x) => { x.attrs = []; }]) { const x = structuredClone(M); f(x); assert.equal((await post({ mood: x })).status, 400); }
    M.attrs = M.attrs.filter((a) => a.key !== 'bond' && a.key !== 'care'); assert.match((await post({ mood: M })).json.error, /「擔心」還沒有條件/); M.states = M.states.filter((x) => x.id !== 'worry'); assert.equal((await post({ mood: M })).status, 200); assert.ok(s.sys.scene.hear('今天好累壓力好大').prompt); r = await post({ mood: null }); assert.equal(r.json.changed, false); assert.ok(r.json.cats.some((c) => c.state === '得意'));
  } finally { await s.close(); }
});

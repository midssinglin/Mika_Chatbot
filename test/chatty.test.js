// 聊天專用模型、Mika 的界線、手機改設定
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, mockFetch, ollamaStream } from './helpers.js';
import { advance, crude } from '../core/guard.js';
import { chatOnly, chore, sentences } from '../core/chatty.js';
const up = [/11434\/api\/version/, () => ({ version: '1' })], tags = (...l) => [/11434\/api\/tags/, () => ({ models: l.map((name) => ({ name })) })];

test('界線：對著 Mika 的才擋，主人自己的生活和健康話題不擋', () => {
  for (const t of ['當我女朋友', '你脫光', '跟我接吻', '扮演我的情人', 'let us do nsfw rp', 'Mika, undress', '可以跟我交往嗎', '你把睡衣脫掉'.replace('睡衣', ''), '晚餐後當我女朋友好嗎']) assert.ok(advance(t), t);
  for (const t of ['我今天要跟女友約會', '你們上床睡覺了嗎', '避孕藥怎麼吃', '你推薦哪家內衣店', '你覺得我女友會喜歡什麼', '她跟我交往三年了', '你覺得我該跟她告白嗎', '幫我找約會餐廳', '你好可愛', '我老婆生日要送什麼']) assert.ok(!advance(t), t);
  assert.ok(crude('she moans softly')); assert.ok(!crude('今天天氣很好，一起去散步吧。')); const out = []; let bad = 0; const f = sentences((t) => out.push(t), () => bad++); f.add('今天很开心。她开始呻吟'); f.add('了。後面還有。'); assert.deepEqual([out.join(''), bad, f.end().bad], ['今天很開心。', 1, true]);
});

test('聊天專用模型：不給工具、限制長度、轉繁體、辦事換人、越界就停、指定時不能看圖', async () => {
  const sent = []; let say = '（摇尾巴）今天过得怎么样？'; const m = mockFetch([up, tags('openhermes:v2.5', 'q'), [/11434\/api\/chat/, (_u, b) => { sent.push(b); return ollamaStream(b.model === 'q' ? '查好了' : say); }]]), s = await boot(), run = (text, o = {}) => s.sys.agent.run({ text, ...o });
  try {
    s.sys.config.set({ private: { provider: 'ollama', model: 'q' }, general: { provider: 'ollama', model: 'openhermes:v2.5' }, ollamaCtx: 32768 }); assert.ok(chatOnly({ provider: 'ollama', model: 'openhermes:latest' })); assert.ok(!chatOnly({ provider: 'ollama', model: 'qwen3.5:4b' })); for (const x of ['dolphin3', 'dolphin-mistral:v2.8', 'nous-hermes2']) assert.ok(chatOnly({ provider: 'ollama', model: x }), x);
    s.sys.db.run(`INSERT INTO memories(text,private,created) VALUES('喜歡爬山',0,'x')`); const r = await run('嗨，在幹嘛'); assert.equal(r.text, '（搖尾巴）今天過得怎麼樣？'); const b = sent.at(-1); assert.equal(b.model, 'openhermes:v2.5'); assert.equal(b.tools, undefined); assert.equal(b.think, undefined); assert.equal(b.options.num_ctx, 8192); assert.match(b.messages[0].content, /喜歡爬山/);
    assert.ok(chore('幫我查一下台積電')); assert.equal((await run('幫我整理一下這週重點', { threadId: r.threadId })).text, '查好了'); assert.equal(sent.at(-1).model, 'q'); assert.ok(sent.at(-1).tools.length > 5);
    say = '好的。她脱下睡衣。然後繼續。'; const c = await run('說個睡前小故事'); assert.match(c.text, /^好的。/); assert.doesNotMatch(c.text, /睡衣|繼續/); assert.match(c.text, /不演|不行|不要/);
    const n = sent.length; await run('當我女朋友吧', { choice: { provider: 'ollama', model: 'openhermes:v2.5' } }); assert.equal(sent.length, n); say = '我在。'; await run('不想活了'); assert.match(sent.at(-1).messages.at(-1).content, /1925/);
    await assert.rejects(run('看這張', { images: [{ type: 'image/png', data: 'x' }], choice: { provider: 'ollama', model: 'openhermes:v2.5' } }), /只能聊天/); const st = (await s.api('/api/ollama/chatty')).json; assert.deepEqual(st.map((x) => !!x.have), [true, false, false, false, false]);
  } finally { m.restore(); await s.close(); }
});

test('手機改設定：看選單、換模型、開關、改推送時間；敏感設定改不到', async () => {
  const out = [], m = mockFetch([up, tags('q', 'dolphin-llama3:8b'), [/telegram.*sendMessage/, (_u, b) => { out.push(b.text); return { ok: true, result: { message_id: 1 } }; }], [/telegram/, () => ({ ok: true, result: {} })]]), s = await boot(), tg = async (text) => { await s.sys.phones.telegram.handle({ chat: { type: 'private', id: 5 }, text }); return out.at(-1); };
  try {
    s.sys.config.set({ scene: { on: false }, telegram: { token: '1:a', chatId: 5 }, private: { provider: 'ollama', model: 'q' } }); const a = await tg('/settings'); assert.match(a, /目前模型：q/); assert.match(a, /\/t1 沉浸對話：關/); assert.match(a, /早安問候/); assert.doesNotMatch(a, /key/i.test(a) ? /sk-|1:a/ : /1:a/);
    assert.match(await tg('設定'), /目前模型/); const l = await tg('/model'); assert.match(l, /\/m1 q（本地）.*目前/); assert.match(l, /\/m2 dolphin-llama3:8b（只能聊天/); assert.match(await tg('/m2'), /自動交給 q/); assert.equal(s.sys.config.get().general.model, 'dolphin-llama3:8b'); assert.match(await tg('/m9'), /沒有這個編號/);
    assert.match(await tg('/t1'), /沉浸對話：開/); assert.equal(s.sys.config.get().scene.on, true); const j = s.sys.db.get(`SELECT id FROM jobs WHERE key='morning'`).id; assert.match(await tg(`/j${j} 7:05`), /07:05/); assert.deepEqual({ ...s.sys.db.get('SELECT time,enabled FROM jobs WHERE id=?', j) }, { time: '07:05', enabled: 1 }); assert.match(await tg(`/j${j}`), /暫停/); assert.match(await tg(`/j${j} 25:00`), /時間格式/); assert.match(await tg('/t9'), /沒有這個編號/);
    const n = out.length; await s.sys.phones.telegram.handle({ chat: { type: 'private', id: 99 }, text: '/settings' }); assert.equal(out.length, n, '陌生人沒有回應');
  } finally { m.restore(); await s.close(); }
});

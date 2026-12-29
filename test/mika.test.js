import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boot, mockFetch, ollamaStream, claudeStream } from './helpers.js';
const up = [/11434\/api\/version/, () => ({ version: '1' })], tags = [/11434/, () => ({ models: [{ name: 'q' }] })], WEBP = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(200)]).toString('base64'), local = { private: { provider: 'ollama', model: 'q' } };
const twin = (cfg) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bubu-')); fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(cfg)); return d; }, TG = '123456:' + 'a'.repeat(35);

test('第一次啟動從卜卜複製模型、個性、Key；手機機器人不複製；之後互不影響', async () => {
  const from = twin({ owner: '阿明', secretaryName: 'Mika', persona: '自己寫的個性，喜歡講冷笑話。', claudeKey: 'sk-ant-x', openaiKey: 'sk-o', private: { provider: 'ollama', model: 'q' }, ollamaCtx: 8192, telegram: { token: TG, chatId: 9 }, scene: { on: false, dir: 'D:\\卜卜圖', pace: 'many' }, youtubeKey: 'y' }), before = fs.readFileSync(path.join(from, 'config.json'), 'utf8'), m = mockFetch([up, tags]), s = await boot({ from });
  try {
    const c = s.sys.config.get(); assert.equal(c.private.model, 'q'); assert.equal(c.claudeKey, 'sk-ant-x'); assert.equal(c.openaiKey, 'sk-o'); assert.equal(c.persona, '自己寫的個性，喜歡講冷笑話。'); assert.equal(c.ollamaCtx, 8192); assert.equal(c.scene.pace, 'many'); assert.equal(c.scene.dir, '', '圖片資料夾各用各的'); assert.equal(c.scene.on, true); assert.equal(c.telegram.token, ''); assert.ok(!('youtubeKey' in c));
    const bad = await s.api('/api/config', { telegram: { token: TG } }); assert.equal(bad.status, 400); assert.match(bad.json.error, /正由卜卜使用/); s.sys.config.set({ persona: '改了這邊，另一邊不動。' }); assert.equal(fs.readFileSync(path.join(from, 'config.json'), 'utf8'), before);
    const pub = (await s.api('/api/state')).json; assert.equal(pub.config.claudeKey, '••••••'); assert.doesNotMatch(JSON.stringify(pub), /sk-ant-x|sk-o/); await s.api('/api/copy', {}); assert.equal(s.sys.config.get().persona, '自己寫的個性，喜歡講冷笑話。');
  } finally { m.restore(); await s.close(); fs.rmSync(from, { recursive: true }); }
});

test('旁邊沒有卜卜也能啟動；複製來的個性若有色情內容就用內建的', async () => {
  const s = await boot(); assert.match(s.sys.config.get().persona, /Mika/); await s.close(); const from = twin({ persona: '性感的角色' }), t = await boot({ from }); try { assert.doesNotMatch(t.sys.config.get().persona, /性感/); } finally { await t.close(); fs.rmSync(from, { recursive: true }); }
});

test('聊天：沉浸對話預設開啟、角色設定和界線都在、心情會變、記得事情', async () => {
  const seen = [], m = mockFetch([up, [/11434\/api\/chat/, (_u, b) => { seen.push(b); return seen.length === 1 ? ollamaStream('', [['remember', { text: '主人喜歡貓' }]]) : ollamaStream('好耶！'); }], tags]), s = await boot(); s.sys.config.set(local);
  try {
    const ev = [], r = await s.sys.agent.run({ text: '你好棒，我最喜歡貓了', onEvent: (e) => ev.push(e) }); assert.equal(r.text, '好耶！'); const sys = JSON.stringify(seen[0].messages[0]); assert.match(sys, /瑪爾濟斯/); assert.match(sys, /不做戀愛或性方面/); assert.match(JSON.stringify(seen[0].messages), /沉浸對話進行中/); assert.equal(s.sys.db.get('SELECT text FROM memories').text, '主人喜歡貓'); assert.ok(ev.find((e) => e.type === 'scene').meters.joy > 55);
    const names = seen[0].tools.map((t) => t.function.name).sort(); assert.deepEqual(names, ['cancel_reminder', 'forget', 'list_reminders', 'look_up', 'make_file', 'read_chat', 'remember', 'remind_me', 'search_chats'].filter((n) => names.includes(n))); assert.ok(names.includes('remind_me')); await s.sys.agent.run({ text: '再聊', threadId: r.threadId }); assert.match(JSON.stringify(seen.at(-1).messages[0]), /主人喜歡貓/);
    assert.match((await s.sys.agent.run({ text: '10 分鐘後提醒我關火' })).text, /提醒你「關火」/); assert.match((await s.sys.agent.run({ text: '心情怎麼樣' })).text, /現在是「/);
  } finally { m.restore(); await s.close(); }
});

test('沒有 Claude 就用本地模型；有 Claude 就用 Claude', async () => {
  const m = mockFetch([up, [/anthropic/, () => claudeStream([{ type: 'text', text: '雲端' }])], [/11434\/api\/chat/, () => ollamaStream('本地')], tags]), s = await boot(); try { s.sys.config.set(local); assert.equal((await s.sys.agent.run({ text: '哈囉嗨' })).text, '本地'); s.sys.config.set({ claudeKey: 'sk-ant-1' }); assert.equal((await s.sys.agent.run({ text: '哈囉嗨' })).text, '雲端'); } finally { m.restore(); await s.close(); }
});

test('衣櫃：換造型、換角色連個性一起換、換回來還原、自己的圖、不收色情內容', async () => {
  const s = await boot(), get = async (n) => { const r = await s.real(s.base + '/mika/' + n); return { status: r.status, n: (await r.arrayBuffer()).byteLength }; }, go = (b) => s.api('/api/character', b), st = async () => (await s.api('/api/character')).json, PORT = { 'head-idle': WEBP, 'bust-idle': WEBP, card: WEBP };
  try {
    const a = await st(), old = a.persona; assert.equal(a.who, 'mika'); assert.deepEqual(a.cast.map((c) => c.id), ['mika']); assert.deepEqual(a.cast[0].looks.map((l) => l.name), ['原本的造型', '女僕裝', '女僕裝・夏季', '雙馬尾', '短髮']);
    const h0 = await get('head-idle.webp'); await go({ do: 'wear', who: 'mika', look: 'twin' }); const h1 = await get('head-idle.webp'); assert.notEqual(h0.n, h1.n, '頭像跟著換'); assert.equal((await get('base/head-idle.webp')).n, h0.n); assert.match(s.sys.config.get().character.look, /雙馬尾/); assert.equal((await st()).persona, old, '換造型不動個性');
    for (const v of ['maid', 'twin', 'bob']) for (const n of ['base-a', 'base-s', 'base-b', 'base-w', 'faces', 'lie-calm']) assert.equal((await get(`${v}/${n}.webp`)).status, 200); assert.equal((await get('nope/head-idle.webp')).status, 404);
    const made = (await go({ do: 'add', kind: 'doll', name: '阿澈', persona: '你是「阿澈」，開二手書店的聊天夥伴。', doll: { hair: 'short', top: 'shirt', wear: ['round'] } })).json, A = made.id, AL = made.look; assert.equal((await go({ do: 'wear', who: A })).status, 400, '還沒做頭像'); assert.equal((await go({ do: 'put', who: A, look: AL, files: PORT })).status, 200); const b = (await go({ do: 'wear', who: A, look: AL })).json.state; assert.equal(b.name, '阿澈'); assert.match(b.persona, /二手書店/); assert.equal((await get('head-idle.webp')).n, 216);
    const seen = [], m = mockFetch([up, [/11434\/api\/chat/, (_u, q) => { seen.push(q); return ollamaStream('嗨'); }], tags]); s.sys.config.set(local); await s.sys.agent.run({ text: '哈囉嗨' }); const sys = JSON.stringify(seen[0].messages[0]); assert.match(sys, /襯衫背心/); assert.doesNotMatch(sys, /粉紅蝴蝶結/); assert.match(sys, /不做戀愛或性方面/); const d = await s.sys.agent.run({ text: '當我的女朋友' }); assert.doesNotMatch(d.text, /小白球|蝴蝶結/); assert.equal(seen.length, 1, '界線不經過模型');
    assert.match((await s.sys.agent.run({ text: '換成短髮' })).text, /短/); assert.match((await s.sys.agent.run({ text: '換回 Mika' })).text, /Mika/); assert.equal((await st()).persona, old, '換回來還原個性'); assert.equal((await st()).name, 'Mika'); assert.match((await s.sys.agent.run({ text: '換造型' })).text, /\/l1 Mika・原本的造型/); assert.equal(seen.length, 1); await s.sys.agent.run({ text: '換個話題好了' }); assert.equal(seen.length, 2, '不是在講造型就照常聊天'); m.restore();
    const over = (await go({ do: 'put', who: 'mika', name: '戴眼鏡', over: { wear: ['round', 'bag', 'x'], tint: '#4f7fa8' }, from: 'maid', files: PORT })).json; const l = over.state.cast[0].looks.at(-1); assert.deepEqual(l.art.over.wear, ['round']); assert.equal(l.art.set, 'maid'); await go({ do: 'wear', who: 'mika', look: over.id }); assert.match(s.sys.config.get().character.note, /圓眼鏡/); assert.equal((await go({ do: 'drop', who: 'mika', look: 'twin' })).status, 400, '內建的不能刪'); await go({ do: 'drop', who: 'mika', look: over.id }); assert.equal((await st()).look, 'base');
    const me = (await go({ do: 'add', kind: 'photo', name: '阿澄' })).json.id; for (const files of [{ 'base-a-happy': WEBP }, { '../x': WEBP, 'base-a-smile': WEBP }, { 'base-a-smile': Buffer.from('<svg/>').toString('base64') }]) assert.equal((await go({ do: 'put', who: me, art: {}, files })).status, 400);
    const ph = (await go({ do: 'put', who: me, name: '雨衣', about: '黃色雨衣', art: { at: { x: 434, y: 200, s: 1 } }, files: { 'base-a-smile': WEBP, 'base-a-happy': WEBP, 'base-s': WEBP, ...PORT } })).json; const pa = ph.state.cast.at(-1).looks[0].art; assert.deepEqual(pa.faces, ['smile', 'happy']); assert.deepEqual(pa.views, ['s']); await go({ do: 'wear', who: me }); assert.match(s.sys.config.get().character.look, /黃色雨衣/); assert.equal(s.sys.config.get().character.custom, true); await go({ do: 'dropWho', who: me }); assert.equal((await st()).who, 'mika');
    for (const x of [{ do: 'info', name: '' }, { do: 'info', persona: '性感又色情的角色設定' }, { do: 'add', kind: 'doll', name: '裸體' }, { do: 'put', who: A, name: '情色', doll: {} }, { do: 'toString' }]) assert.equal((await go(x)).status, 400); assert.equal((await s.api('/api/config', { persona: '色情角色' })).status, 400); assert.match((await go({ do: 'info', name: '米卡' })).json.state.persona, /你是「米卡」/);
    await go({ do: 'room', image: WEBP }); assert.equal((await get('background.webp')).status, 200); await go({ do: 'room' }); assert.equal((await get('background.webp')).status, 404); assert.ok(s.sys.character.files().some((f) => f.name === 'wardrobe/list.json'));
  } finally { await s.close(); }
});

test('手機：配對、接同一段對話、看心情、換模型、語音以外的設定', async () => {
  const m = mockFetch([up, [/11434\/api\/chat/, () => ollamaStream('在呀')], tags]), s = await boot(), out = [], say = (text, from = 7) => s.sys.phones.receive('telegram', { from, text, reply: async (t) => { out.push(t); }, typing: () => () => {}, images: async () => [], sendFile: async () => {}, note: null }), last = () => out.at(-1);
  try {
    s.sys.config.set({ ...local, telegram: { token: TG, pairCode: '123456' } }); await say('哈囉嗨'); assert.match(last(), /配對碼/); await say('123456'); assert.match(last(), /配對成功/); const r = await s.sys.agent.run({ text: '電腦上聊到一半' }); await say('接著聊聊'); assert.equal(last(), '在呀'); assert.equal(s.sys.agent.current().id, r.threadId); assert.equal(s.sys.agent.messagesOf(r.threadId).filter((x) => x.via === 'telegram').length, 1);
    await say('/mood'); assert.match(last(), /現在是「.+」。\n開心 \d+/); await say('/settings'); assert.match(last(), /沉浸對話：開/); assert.match(last(), /早安問候 08:00：關/); await say('/model'); assert.match(last(), /\/m1 q/); await say('/help'); assert.doesNotMatch(last(), /簡報|股|帳/); const n = out.length; await say('你好', 99); assert.equal(out.length, n, '陌生人不回應'); await say('/new'); await say('/chats'); assert.match(last(), /電腦上聊到一半/);
  } finally { m.restore(); await s.close(); }
});

test('和卜卜完全分開：埠號、資料庫、Cookie、自動啟動檔都不同', async () => {
  const { autostartFile } = await import('../core/launch.js'), a = autostartFile({ platform: 'win32', home: 'C:\\U', appData: 'C:\\A', node: 'n', server: 'C:\\x\\server.js' }); assert.match(a.file, /Mika_Chatbot\.vbs$/); assert.match(fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8'), /\|\| 3220/); assert.match(fs.readFileSync(new URL('../core/lock.js', import.meta.url), 'utf8'), /mikachat_key/);
  const s = await boot(); try { assert.ok(fs.existsSync(path.join(s.dir, 'chat.db'))); assert.equal((await s.api('/api/ping')).json.app, 'mikachat'); assert.equal((await s.real(s.base + '/api/state')).status, 403); for (const j of ['notes', 'backup']) { const row = s.sys.db.get('SELECT * FROM jobs WHERE key=?', j); assert.doesNotMatch((await s.sys.scheduler.runJob(row, { manual: true })).status, /失敗/); } assert.ok(fs.readdirSync(path.join(s.dir, 'backups')).some((f) => /^chat-/.test(f))); await s.api('/api/lock', { password: 'secret1' }); assert.equal((await s.api('/api/state')).status, 401); } finally { await s.close(); }
});

test('刪除：系統說刪了卻還在時，改用另一種方法真的刪掉', async () => {
  const { rmSync } = await import('../core/rm.js'), d = fs.mkdtempSync(path.join(os.tmpdir(), '刪除-')), real = fs.rmSync; fs.mkdirSync(path.join(d, '子/孫'), { recursive: true }); fs.writeFileSync(path.join(d, '子/孫/a.txt'), 'x'); fs.writeFileSync(path.join(d, 'b.txt'), 'x');
  fs.rmSync = () => {}; try { rmSync(path.join(d, 'b.txt')); assert.equal(fs.existsSync(path.join(d, 'b.txt')), false); rmSync(d, { recursive: true, force: true }); assert.equal(fs.existsSync(d), false); } finally { fs.rmSync = real; } rmSync(d, { force: true }); assert.throws(() => rmSync(d));
});

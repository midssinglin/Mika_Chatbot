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

test('換角色：存圖、送出自己的圖、改名連個性一起改、可換回來', async () => {
  const s = await boot(), get = async (n) => { const r = await s.real(s.base + '/mika/' + n); return { status: r.status, n: (await r.arrayBuffer()).byteLength }; }, builtin = await get('head-idle.webp');
  try {
    assert.equal((await s.api('/api/character', { custom: true })).status, 400); assert.equal((await s.api('/api/character', { files: { 'base-a-happy': WEBP } })).status, 400, '一定要有平常的樣子'); assert.equal((await s.api('/api/character', { files: { '../x': WEBP } })).status, 400); assert.equal((await s.api('/api/character', { files: { 'base-a-smile': Buffer.from('<svg/>').toString('base64') } })).status, 400);
    const r = (await s.api('/api/character', { files: { 'base-a-smile': WEBP, 'base-a-happy': WEBP, 'head-idle': WEBP }, name: '阿澄', look: '短黑髮，深藍外套' })).json; assert.equal(r.custom, true); assert.deepEqual(r.faces, ['smile', 'happy']); assert.match(r.persona, /你是「阿澄」/); assert.doesNotMatch(r.persona, /Mika/); assert.equal((await get('head-idle.webp')).n, 216); assert.equal((await get('faces.webp')).status, 200, '沒換的圖用內建的');
    const seen = [], m = mockFetch([up, [/11434\/api\/chat/, (_u, b) => { seen.push(b); return ollamaStream('嗨'); }], tags]); s.sys.config.set(local); await s.sys.agent.run({ text: '哈囉嗨' }); const sys = JSON.stringify(seen[0].messages[0]); assert.match(sys, /短黑髮，深藍外套/); assert.doesNotMatch(sys, /粉紅蝴蝶結/); assert.match(sys, /不做戀愛或性方面/); const d = await s.sys.agent.run({ text: '當我的女朋友' }); assert.doesNotMatch(d.text, /小白球|蝴蝶結/); assert.equal(seen.length, 1, '界線不經過模型'); m.restore();
    for (const b of [{ look: '裸體' }, { persona: '性感又色情的角色設定' }, { name: '' }]) assert.equal((await s.api('/api/character', b)).status, 400); assert.equal((await s.api('/api/config', { persona: '色情角色' })).status, 400); await s.api('/api/character', { custom: false }); assert.equal((await get('head-idle.webp')).n, builtin.n); assert.equal((await s.api('/api/character', { custom: true })).json.custom, true); await s.api('/api/character', { files: { background: WEBP } }); assert.equal((await get('background.webp')).status, 200); await s.api('/api/character', { noBackground: true }); assert.equal((await get('background.webp')).status, 404);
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

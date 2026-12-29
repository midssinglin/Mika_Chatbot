import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSystem } from '../core/system.js';
const real = globalThis.fetch;
/** 攔截對外連線：routes 是 [正則, (url, body, init) => 回應]。沒列到的一律失敗，確保測試不碰外網 */
export function mockFetch(routes) {
  const log = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url); if (/^http:\/\/127\.0\.0\.1:(?!11434)/.test(url)) return real(url, init);
    if (init.signal?.aborted) throw init.signal.reason;
    let body; try { body = init.body ? JSON.parse(init.body) : undefined; } catch { /* 非 JSON */ }
    log.push({ url, body, headers: init.headers });
    for (const [re, fn] of routes) if (re.test(url)) { const r = await fn(url, body, init); return r instanceof Response ? r : new Response(typeof r === 'string' ? r : JSON.stringify(r)); }
    throw new TypeError('blocked ' + url);
  };
  return { log, restore: () => { globalThis.fetch = real; } };
}
export async function boot(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mikachat-')), sys = await createSystem({ dataDir: dir, from: '/nonexistent', ...opts }), port = await sys.listen(0), base = `http://127.0.0.1:${port}`;
  const api = async (p, body, headers = {}) => { const r = await real(base + p, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-mikachat': '1', 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };
  return { sys, dir, base, api, real, close: async () => { await sys.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
/** 產生 Claude 串流回應 */
export function claudeStream(blocks, stop = 'end_turn') {
  const ev = [{ type: 'message_start', message: {} }];
  blocks.forEach((b, i) => {
    if (b.type === 'text') { ev.push({ type: 'content_block_start', index: i, content_block: { type: 'text', text: '' } }); for (const t of b.text.match(/.{1,5}/gs) || []) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: t } }); for (const c of b.citations || []) ev.push({ type: 'content_block_delta', index: i, delta: { type: 'citations_delta', citation: c } }); }
    else if (b.type === 'tool_use' || b.type === 'server_tool_use') { ev.push({ type: 'content_block_start', index: i, content_block: { ...b, input: {} } }); const j = JSON.stringify(b.input); ev.push({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: j.slice(0, 4) } }, { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: j.slice(4) } }); }
    else if (b.type === 'thinking') { ev.push({ type: 'content_block_start', index: i, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_delta', index: i, delta: { type: 'thinking_delta', thinking: b.thinking } }, { type: 'content_block_delta', index: i, delta: { type: 'signature_delta', signature: b.signature } }); }
    else ev.push({ type: 'content_block_start', index: i, content_block: b });
    ev.push({ type: 'content_block_stop', index: i });
  });
  ev.push({ type: 'message_delta', delta: { stop_reason: stop } }, { type: 'message_stop' });
  return ev.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
}
export const ollamaStream = (text, calls) => [{ message: { role: 'assistant', content: text } }, ...(calls ? [{ message: { role: 'assistant', content: '', tool_calls: calls.map(([name, args]) => ({ function: { name, arguments: args } })) } }] : []), { message: { content: '' }, done: true }].map((x) => JSON.stringify(x)).join('\n') + '\n';

// 模型轉接層：把 Claude API 與 Ollama 統一成同一種訊息格式
// 中性訊息：{role:'user',text,images:[{type,data}]} | {role:'assistant',text,calls:[{id,name,args}],raw} | {role:'tool',results:[{id,name,content,error}]}
import { UserError, clip } from './util.js';

export const CLAUDE_MODELS = [
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6（建議）' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6（最聰明）' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5（最便宜）' },
];

/** 只有「跑在這台電腦上」的模型才算本地；Ollama 的 cloud 模型會把內容送出去，不算 */
/** Claude 退回過的 Key。換一把新的，或過了一小時，就會再試 */
let refused = '', refusedAt = 0;
export const claudeRefused = (cfg) => !!cfg.claudeKey && cfg.claudeKey === refused && Date.now() - refusedAt < 36e5;
export function isLocal(choice, cfg) {
  if (choice?.provider !== 'ollama' || !choice.model) return false;
  if (/(^|[:\-])cloud$/i.test(choice.model)) return false;
  try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(cfg.ollamaUrl).hostname); } catch { return false; }
}

export async function listOllama(cfg) {
  try {
    const r = await fetch(new URL('/api/tags', cfg.ollamaUrl), { signal: AbortSignal.timeout(2500) });
    const j = await r.json();
    return { ok: true, models: (j.models || []).map((m) => m.name) };
  } catch { return { ok: false, models: [] }; }
}

async function* lines(body) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { yield buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); }
  }
  buf += dec.decode();
  if (buf.trim()) yield buf;
}

// ---------- Claude ----------
function searchesSettled(m, next) {
  // 有搜尋呼叫卻沒有結果（例如中途按了停止）時，原始區塊不能再送回去
  const done = new Set([...m.raw.content, ...(next?.raw?.content || [])].map((b) => b.tool_use_id).filter(Boolean));
  return m.raw.content.every((b) => b.type !== 'server_tool_use' || done.has(b.id));
}
function toClaude(messages, model) {
  return messages.map((m, at) => {
    if (m.role === 'user') {
      const content = (m.images || []).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } }));
      content.push({ type: 'text', text: m.text || '（請看附圖）' });
      return { role: 'user', content };
    }
    if (m.role === 'tool') return { role: 'user', content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content || '（無內容）', ...(r.error ? { is_error: true } : {}) })) };
    // 同一個模型的原始區塊要原封不動送回（含思考簽章與搜尋結果）；換過模型就只留文字與工具呼叫
    if (m.raw?.provider === 'claude' && m.raw.model === model && (at >= messages.length - 2 || searchesSettled(m, messages.slice(at + 1).find((x) => x.role === 'assistant')))) return { role: 'assistant', content: m.raw.content };
    const content = [];
    if (m.text?.trim()) content.push({ type: 'text', text: m.text });
    for (const c of m.calls || []) content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.args });
    return { role: 'assistant', content: content.length ? content : [{ type: 'text', text: '（略）' }] };
  });
}

async function claude({ cfg, model, system, messages, tools, webSearch, noTools, signal, onText, onServerTool }) {
  if (!cfg.claudeKey) throw new UserError('還沒有設定 Claude API Key。請到「設定」貼上，或改用本地模型。');
  const wire = toClaude(messages, model);
  const all = [], sources = new Map(); let text = '';
  for (let hop = 0; hop < 6; hop++) {
    const body = {
      model, max_tokens: 16000, stream: true, messages: wire,
      system: [{ type: 'text', text: system.stable, cache_control: { type: 'ephemeral' } }, { type: 'text', text: system.volatile }],
      tools: [...tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })), ...(webSearch ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }] : [])],
    };
    if (!body.tools.length) delete body.tools; else if (noTools) body.tool_choice = { type: 'none' };
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-api-key': cfg.claudeKey, 'anthropic-version': '2026-10-21' }, body: JSON.stringify(body) });
    } catch (e) { if (signal?.aborted) throw e; throw new UserError('連不上 Claude API，請檢查網路。'); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const why = { 401: 'API Key 不正確', 403: '這把 Key 沒有權限', 429: '用量超過限制，請稍後再試', 529: 'Claude 目前忙線，請稍後再試' }[r.status];
      if (r.status === 401) { refused = cfg.claudeKey; refusedAt = Date.now(); } throw Object.assign(new UserError(`Claude API 錯誤 ${r.status}：${why || clip(j.error?.message, 300) || '未知錯誤'}`), { auth: r.status === 401 });
    }
    const blocks = []; let stop = null;
    for await (const line of lines(r.body)) {
      if (!line.startsWith('data:')) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
      if (ev.type === 'error') throw new UserError(`Claude 中途回報錯誤：${ev.error?.message || ''}`);
      if (ev.type === 'content_block_start') { blocks[ev.index] = structuredClone(ev.content_block); blocks[ev.index]._json = ''; }
      else if (ev.type === 'content_block_delta') {
        const b = blocks[ev.index], d = ev.delta;
        if (d.type === 'text_delta') { b.text += d.text; text += d.text; onText?.(d.text); }
        else if (d.type === 'input_json_delta') b._json += d.partial_json;
        else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking;
        else if (d.type === 'signature_delta') b.signature = (b.signature || '') + d.signature;
        else if (d.type === 'citations_delta') { (b.citations ||= []).push(d.citation); if (d.citation.url) sources.set(d.citation.url, d.citation.title || d.citation.url); }
      } else if (ev.type === 'content_block_stop') {
        const b = blocks[ev.index];
        if (b._json) { try { b.input = JSON.parse(b._json); } catch { b.input = {}; b._bad = true; } }
        delete b._json;
        if (b.type === 'server_tool_use') onServerTool?.(b.name, b.input);
      } else if (ev.type === 'message_delta') stop = ev.delta?.stop_reason ?? stop;
    }
    const content = blocks.filter(Boolean).filter((b) => !(b.type === 'text' && !b.text));
    const bad = content.some((b) => b._bad); content.forEach((b) => { delete b._bad; delete b._json; });
    all.push(...content);
    if (stop === 'pause_turn') { wire.push({ role: 'assistant', content }); continue; }
    if (stop === 'refusal') throw new UserError('Claude 婉拒了這個請求，請換個說法或開新對話。');
    if (stop === 'max_tokens' && (bad || content.at(-1)?.type === 'tool_use')) throw new UserError('回覆太長被截斷了，請把任務拆小一點。');
    break;
  }
  const calls = all.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input || {} }));
  return { text, calls, sources: [...sources].map(([url, title]) => ({ url, title })), raw: { provider: 'claude', model, content: all } };
}

// ---------- Ollama ----------
function toOllama(messages, system) {
  // 每次都會變的提示放在最後一句，前面的內容不變，模型就不用從頭重讀，回得比較快
  const at = messages.findLastIndex((m) => m.role === 'user'), out = [{ role: 'system', content: system.stable || system.volatile }], tip = system.stable && system.volatile ? `【這次的提示，主人看不到，不要念出來】\n${system.volatile}\n\n【主人說】\n` : '';
  for (const [i, m] of messages.entries()) {
    if (m.role === 'user') out.push({ role: 'user', content: (i === at ? tip : '') + (m.text || '請看附圖'), ...(m.images?.length ? { images: m.images.map((x) => x.data) } : {}) });
    else if (m.role === 'tool') for (const r of m.results) out.push({ role: 'tool', tool_name: r.name, content: r.content });
    else out.push({ role: 'assistant', content: m.text || '', ...(m.calls?.length ? { tool_calls: m.calls.map((c, i) => ({ type: 'function', function: { index: i, name: c.name, arguments: c.args } })) } : {}) });
  }
  return out;
}

async function ollama({ cfg, model, system, messages, tools, noTools, signal, onText, chatty, vivid }) {
  if (noTools) tools = [];
  if (!model) throw new UserError('還沒有選本地模型。請先安裝 Ollama 並下載模型，再到「設定」選擇。');
  let r;
  try {
    r = await fetch(new URL('/api/chat', cfg.ollamaUrl), { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: true, keep_alive: '20m', ...(cfg.ollamaThink || chatty ? {} : { think: false }), messages: toOllama(messages, system), options: { num_ctx: chatty || cfg.ollamaCtx, ...(chatty ? { num_predict: 500, repeat_penalty: 1.15 } : vivid ? { temperature: .8, top_p: .92, repeat_penalty: 1.08, num_predict: 900 } : {}) }, ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}) }) });
  } catch (e) { if (signal?.aborted) throw e; throw new UserError('連不上 Ollama，請確認它有在執行。'); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    if (/does not support tools/.test(j.error || '')) throw new UserError(`「${model}」不支援使用工具，請換一個支援工具的模型。`);
    if (/not found/.test(j.error || '')) throw new UserError(`Ollama 裡找不到「${model}」，請先執行 ollama pull ${model}`);
    throw new UserError(`Ollama 錯誤 ${r.status}：${clip(j.error, 200)}`);
  }
  let text = ''; const calls = [];
  for await (const line of lines(r.body)) {
    if (!line.trim()) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.error) throw new UserError(`Ollama：${clip(j.error, 200)}`);
    if (j.message?.content) { text += j.message.content; onText?.(j.message.content); }
    for (const c of j.message?.tool_calls || []) {
      let args = c.function?.arguments ?? {};
      if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = {}; } }
      calls.push({ id: `call_${Date.now().toString(36)}_${calls.length}`, name: c.function?.name, args });
    }
  }
  return { text: text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), calls, sources: [], raw: null };
}

export const chat = (opts) => (opts.provider === 'claude' ? claude(opts) : ollama(opts));

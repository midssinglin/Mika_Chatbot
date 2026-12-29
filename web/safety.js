// 設定頁：開啟密碼、加密備份、更新
import { h, api, btn, toast, form, confirmBox, ago, pickFile, act } from './ui.js';
const field = (label, el, hint) => h('label.field', h('span', label), el, hint ? h('small', hint) : null);
const mb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export function away(msg) { document.body.replaceChildren(h('div', { style: 'grid-column:1/-1;margin:auto;text-align:center;padding:40px' }, h('h1', msg))); }
/** 等 Mika_Chatbot 重新啟動完成再載入畫面 */
export async function comeBack(msg = '重新啟動中…') { away(msg); await new Promise((r) => setTimeout(r, 2500)); for (let i = 0; i < 80; i++) { try { await api('/api/ping'); location.reload(); return; } catch { await new Promise((r) => setTimeout(r, 500)); } } away('沒有成功啟動，請雙擊 start.bat 再開一次。'); }

export async function safety(root, ctx) {
  const { lock, backup: b } = ctx.state.safety, redo = async () => { await ctx.reload(); ctx.go('settings'); };
  // ---------- 開啟密碼 ----------
  const mins = [[5, '5 分鐘'], [15, '15 分鐘'], [30, '30 分鐘'], [60, '1 小時'], [240, '4 小時']], ask = async (title, fields, ok) => form(title, fields, { ok }), now = { name: 'current', label: '目前的密碼', type: 'password', required: true };
  const setPw = async () => { const v = await ask(lock.enabled ? '換密碼' : '設定開啟密碼', [...(lock.enabled ? [now] : []), { name: 'password', label: '新密碼（至少 6 個字）', type: 'password', required: true }, { name: 'again', label: '再輸入一次', type: 'password', required: true }, ...(lock.enabled ? [] : [{ name: 'idle', label: '多久沒操作就上鎖', type: 'select', value: 15, options: mins }])], '儲存'); if (!v) return; if (v.password !== v.again) throw new Error('兩次輸入的密碼不一樣'); await api('/api/lock', { password: v.password, current: v.current, idle: v.idle }); toast('密碼設好了'); await redo(); };
  root.append(h('section.panel', h('h2', '開啟密碼', h('span.chip', lock.enabled ? `已開啟，${mins.find(([m]) => m === lock.idle)?.[1] || lock.idle + ' 分鐘'}沒操作就上鎖` : '未開啟')), h('p', { style: 'margin-bottom:10px' }, '打開 Mika_Chatbot 要先輸入密碼，避免別人用你的電腦時看到你們的對話。資料檔本身沒有加密，所以電腦也要設 Windows 登入密碼。手機對話不受影響。'),
    h('div.row', btn(lock.enabled ? '換密碼' : '設定密碼', setPw, lock.enabled ? '' : 'primary'), lock.enabled ? btn('改上鎖時間', async () => { const v = await ask('多久沒操作就上鎖', [now, { name: 'idle', label: '時間', type: 'select', value: lock.idle, options: mins }], '儲存'); if (v) { await api('/api/lock', v); await redo(); } }) : null, lock.enabled ? btn('關閉密碼', async () => { const v = await ask('關閉開啟密碼', [now], '關閉'); if (v) { await api('/api/lock', { ...v, off: true }); toast('已關閉'); await redo(); } }, 'quiet danger') : null)));
  // ---------- 加密備份 ----------
  const setup = async () => {
    const places = await api('/api/backup/places'), v = await form('加密備份', [...(places.length ? [{ name: 'pick', label: '放在哪裡', type: 'select', value: places.some((p) => p.dir === b.dir) ? b.dir : b.dir ? '' : places[0].dir, options: [...places.map((p) => [p.dir, `${p.name}：${p.dir}`]), ['', '自己填位置']] }] : []), { name: 'dir', label: places.length ? '自己填的位置' : '備份資料夾', value: places.some((p) => p.dir === b.dir) ? '' : b.dir, placeholder: '例如 E:\\Mika_Chatbot 備份', hint: '選雲端硬碟的資料夾就會自動同步到雲端；雲端公司看不到內容。' }, { name: 'password', label: b.ready ? '新的備份密碼（不換就留空）' : '備份密碼（至少 8 個字）', type: 'password', required: !b.ready, hint: '忘記就救不回來，請另外記下來。不要和開啟密碼一樣。' }, { name: 'again', label: '再輸入一次', type: 'password', required: !b.ready }, { name: 'keep', label: '保留幾份', type: 'select', value: b.keep, options: [[7, '7 份'], [14, '14 份'], [30, '30 份']] }], { ok: '儲存並備份一次' });
    if (!v) return; if (v.password !== v.again) throw new Error('兩次輸入的密碼不一樣'); await api('/api/backup', { dir: v.pick || v.dir, password: v.password || undefined, keep: v.keep }); const r = await api('/api/backup/run', {}); toast(`備份好了，${mb(r.size)}`); await redo();
  };
  const restore = async () => {
    const f = await pickFile('.mikachat'); if (!f) return; const v = await form('從備份還原', [{ name: 'pw', label: '備份密碼', type: 'password', required: true }], { ok: '檢查備份', intro: f.name }); if (!v) return;
    const r = await api('/api/backup/restore', f, true, { headers: { 'x-backup-password': encodeURIComponent(v.pw) } });
    if (!(await confirmBox('要用這份備份取代現在的資料嗎？', `備份時間 ${new Date(r.created).toLocaleString('zh-TW')}，有 ${r.threads} 段對話、${r.files} 個檔案。現在的資料會先移到 data 裡的 before-restore 資料夾，不會刪掉。`, '還原並重新啟動'))) { await api('/api/backup/cancel', {}); return; }
    await api('/api/backup/confirm', {}); await comeBack('正在還原…');
  };
  root.append(h('section.panel', h('h2', '加密備份', h('span.chip', b.error ? '上次失敗' : b.ready ? (b.last ? `上次 ${ago(b.last)}` : '尚未備份') : '未設定')), b.error ? h('div.note', b.error) : null, h('p', { style: 'margin-bottom:10px' }, b.ready ? `每天 03:30 自動備份到 ${b.dir}，保留 ${b.keep} 份${b.size ? `，每份約 ${mb(b.size)}` : ''}。電腦沒開會在當天開機後補做。` : '把對話、記憶和檔案加密後，每天自動存到雲端硬碟或隨身碟。這台電腦壞了也救得回來。金鑰和密碼不會放進備份。'),
    h('div.row', btn(b.ready ? '修改' : '設定備份', setup, b.ready ? '' : 'primary'), b.ready ? btn('立即備份', async () => { const r = await api('/api/backup/run', {}); toast(`備份好了，${mb(r.size)}`); await redo(); }) : null, ctx.state.system.canControl ? btn('從備份還原', restore) : null, b.ready ? btn('停用', async () => { if (await confirmBox('停用加密備份？', '已經存好的備份會留在原處，之後不再自動新增。', '停用')) { await api('/api/backup', { off: true }); await redo(); } }, 'quiet danger') : null)));
}

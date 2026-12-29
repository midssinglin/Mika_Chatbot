import { h, sec, api, btn, ago, markdown, empty, fileCard, confirmBox } from './ui.js';

export async function inbox(root, { reload, state }) {
  const list = await api('/api/inbox'); root.append(h('div.head', h('h1', '收件匣'), h('p', '提醒和問候都在這裡。')));
  if (!list.length) root.append(empty('目前沒有訊息', '提醒和定時問候的結果會出現在這裡。'));
  for (const m of list) { const el = h('section.panel', h('h2', m.title, h('span.small.muted', ago(m.created)), m.private ? h('span.lock', '私密') : null, btn('刪除', async () => { await api('/api/inbox/delete', { id: m.id }); el.remove(); }, 'quiet push')), markdown(m.body || '')); root.append(el); }
  if (state.unread) setTimeout(reload, 50);
}

export async function files(root) {
  const list = await api('/api/files'); root.append(h('div.head', h('h1', '檔案'), h('p', `${sec()}做給你的檔案都在這裡，存在這台電腦的 data/files 資料夾。`)));
  if (!list.length) root.append(empty('還沒有檔案', `跟${sec()}說「把這些整理成報告」就會產生。`));
  else root.append(h('section.panel', list.map((f) => { const el = fileCard(f, btn('刪除', async () => { if (!(await confirmBox('刪除這個檔案？', f.name, '刪除'))) return; await api('/api/files/delete', { id: f.id }); el.remove(); }, 'quiet danger')); return el; })));
}

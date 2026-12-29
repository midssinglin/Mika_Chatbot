import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { openConfig } from './config.js';
import { createFiles } from './files.js';
import { createRecall } from './recall.js';
import { createVault, applyRestore } from './vault.js';
import { createLock } from './lock.js';
import { createAgent } from './agent.js';
import { createScheduler } from './scheduler.js';
import { createPhones } from './phones.js';
import { createReminders } from './reminders.js';
import { createVoice } from './voice.js';
import { createStudio } from './studio.js';
import { createScene } from './scene.js';
import { createCares } from './cares.js';
import { createCharacter } from './character.js';
import { createWeb } from './web.js';
import { siblingOf, copySettings, copyVoice } from './copy.js';
const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** from：旁邊那份卜卜的 data 資料夾；第一次啟動時複製設定，之後只用來檢查手機機器人有沒有重複 */
export async function createSystem({ dataDir = path.join(rootDir, 'data'), from = siblingOf(rootDir) } = {}) {
  await applyRestore(dataDir); const db = openDb(path.join(dataDir, 'chat.db')), config = openConfig(dataDir);
  if (config.isNew) { try { copySettings({ config, from }); console.log('已從卜卜複製模型、個性和 API Key'); } catch { config.set({}); } copyVoice({ dataDir, from }).catch((e) => console.error('複製語音程式', e.message)); }
  const registry = { apps: new Map() }, files = createFiles({ db, dataDir, registry }), recall = createRecall({ db, config, registry }), reminders = createReminders({ db }), studio = createStudio({ db, config, files }), scene = createScene({ db, config }), cares = createCares({ db }), character = createCharacter({ rootDir, config, dataDir });
  const agent = createAgent({ character, scene, cares, studio, db, config, files, recall, reminders }), voice = createVoice({ dataDir }), phones = createPhones({ config, agent, registry, db, files, reminders, voice, scene, character });
  const vault = createVault({ db, config, dataDir, rootDir, character }), lock = createLock({ config, dataDir }), control = { background: false, quit: null }, scheduler = createScheduler({ db, config, agent, recall, vault, dataDir, phones, reminders });
  const server = createWeb({ db, config, agent, files, recall, scheduler, reminders, phones, voice, studio, scene, cares, character, control, vault, lock, rootDir, dataDir, from });
  return {
    db, config, reminders, voice, studio, scene, cares, character, vault, lock, files, recall, agent, phones, control, scheduler, server, rootDir, dataDir,
    listen: (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok(server.address().port)); }),
    async close() { scheduler.stop(); phones.stop(); await recall.stop(); server.closeAllConnections(); if (server.listening) await new Promise((r) => server.close(r)); db.close(); },
  };
}

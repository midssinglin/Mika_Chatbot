// 用法：node server.js            前景執行（關掉視窗就停止）
//       node server.js --detach   轉到背景執行，視窗可以關掉
//       node server.js --background  由開機啟動或重新啟動使用
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) { console.error(`\nMika_Chatbot 需要 Node.js 22.13 以上，你的是 ${process.versions.node}。\n請到 https://nodejs.org 下載 LTS 版安裝後再試一次。\n`); process.exit(1); }
const { launchBackground, openBrowser, isRunning, startLog, autostart } = await import('./core/launch.js');
const has = (f) => process.argv.includes(f), want = Number(process.env.MIKACHAT_PORT) || 3220, home = `http://127.0.0.1:${want}`;
if (has('--check')) {
  const { createSystem } = await import('./core/system.js'), sys = await createSystem({ dataDir: process.env.MIKACHAT_DATA }), port = await sys.listen(0), ok = await isRunning(port); await sys.close();
  if (ok) console.log('MIKACHAT-CHECK-OK'); else process.exitCode = 1;
} else if (has('--detach')) {
  if (await isRunning(want)) { console.log('\n  已經在執行，幫你打開畫面。\n'); openBrowser(home); }
  else {
    console.log('\n  Mika_Chatbot 啟動中…'); const log = launchBackground(); for (let i = 0; i < 40 && !(await isRunning(want)); i++) await new Promise((r) => setTimeout(r, 500));
    if (await isRunning(want)) { console.log('  已在背景執行，這個視窗會自動關閉。\n  要停止請到「設定」按「關閉」。\n'); openBrowser(home); } else { console.error(`\n  啟動失敗，原因記在：${log}\n`); process.exitCode = 1; }
  }
} else {
  const background = has('--background'); if (background) startLog();
  // 重新啟動：等舊的程式結束、放開資料庫再開始
  if (has('--wait')) for (let i = 0; i < 40 && (await isRunning(want)); i++) await new Promise((r) => setTimeout(r, 300));
  const { createSystem } = await import('./core/system.js'), sys = await createSystem({ dataDir: process.env.MIKACHAT_DATA || undefined }); sys.control.background = background;
  const listen = async () => { for (let i = 0; ; i++) { try { return await sys.listen(want); } catch (e) { if (e.code !== 'EADDRINUSE' || !has('--wait') || i >= 30) throw e; await new Promise((r) => setTimeout(r, 500)); } } };
  try {
    await listen(); try { if (autostart.repair()) console.log('資料夾換了位置，已更新開機自動啟動'); } catch (e) { console.error('開機自動啟動', e.message); }
    sys.scheduler.start(); sys.phones.restartAll(); const c = sys.config.get(); if (c.private.model || c.general.provider === 'ollama') import('./core/ollama.js').then((m) => m.ensureOllama(c)).catch((e) => console.error('Ollama', e));
    console.log(`\n  Mika_Chatbot 已啟動：${home}\n${background ? '' : '  關閉這個視窗就會停止。\n'}`); if (!background) openBrowser(home);
  } catch (e) { if (e.code !== 'EADDRINUSE') throw e; console.log(`\n  已經在執行：${home}\n`); if (!background) openBrowser(home); sys.db.close(); }
  process.on('unhandledRejection', (e) => console.error('未處理的錯誤', e));
  const quit = () => { sys.close().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 1500); }; sys.control.quit = quit; for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, quit);
}

// 從文字判斷 Mika 該有什麼表情。順序有意義：先看需要認真的，再看開心的
const RULES = [
  ['care', /想死|不想活|活不下去|自殺|自殘|傷害自己/], ['worry', /風險|小心|留意|超支|重複扣款|疑似|異常|偏高|偏低|過期|逾期|就醫|看醫生|警告|不建議|下跌|大跌/], ['sad', /找不到|查不到|沒有資料|還沒有|抱歉|對不起|失敗|沒辦法|無法|讀不到|不支援/],
  ['proud', /已(記下|存成|建立|排定|新增|加入|產生)|做好了|完成|整理好|匯出好|搞定/], ['star', /恭喜|太棒|成功|新高|達標|破紀錄|生日|好消息|最低價/], ['ask', /[?？]\s*$/],
];
export const toneOf = (text, fail) => (fail ? 'worry' : RULES.find(([, re]) => re.test(text || ''))?.[0] || 'happy');
/** 主人的心情。一句話有好幾種時看最後一個（「累，但終於寫完了」是開心），前面有「不、沒、別」的不算 */
const FEEL = [
  ['down', /難過|傷心|想哭|沮喪|失落|低落|心情(不好|很差|不太好|好差)|開心不起來|鬱悶|悶悶的|(有點|好|很|蠻|超|覺得)悶(?!熱|燒)|失望|難受|委屈|崩潰|不好受|鬱卒/], ['tired', /累死|(好|很|超|太|有點|真的|蠻|快)累(?!積|計)|累(了|爆|癱|垮)|疲憊|疲倦|沒力|撐不住|失眠|沒睡好|睡不著|爆肝|心累/], ['anxious', /壓力|焦慮|緊張|害怕|好怕|不安|來不及|好慌|(好|很|有點)擔心/],
  ['upset', /(好|很|有點|超|真)煩|煩死(?!你)|煩躁|氣死|(好|很|有點|超)氣(?!質)|生氣|火大|受不了|傻眼|不爽/], ['setback', /被退|退回來|退稿|要重寫|要重做|被.{0,6}(罵|念了|唸|拒絕|打槍|刷掉|退)|搞砸|失敗了|沒(考|過|上)(好|了|關)|不順利?|卡(住|關)|白費|吵架|分手|弄丟|不見了/], ['lonely', /孤單|寂寞|沒人陪|沒有人懂/],
  ['joy', /(好|很|超|真|太)開心|太好了|好消息|恭喜|考上|通過了|終於|成功了|搞定|(寫|做|弄|考|忙)完了|完成了|好期待|超讚|放假了|中獎/],
];
export function feelOf(text = '') { let best = null; const t = String(text); for (const [feel, re] of FEEL) for (const m of t.matchAll(new RegExp(re.source, 'g'))) { if (/(不|沒|別|沒有|不會|不再|不要|沒那麼|不太)$/.test(t.slice(Math.max(0, m.index - 3), m.index)) || /^不起來/.test(t.slice(m.index + m[0].length))) continue; if (!best || m.index >= best.at) best = { feel, word: m[0], at: m.index }; } return best; }
/** 主人說的話：累了先安靜陪，稱讚就得意，被念會低落 */
export const heard = (t) => [['care', /想死|不想活|活不下去|自殺|自殘|傷害自己/], ['comfort', { test: (x) => !['joy', undefined].includes(feelOf(x)?.feel) }], ['praise', /可愛|好棒|厲害|謝謝|感謝|辛苦了|做得好|聰明|愛你|喜歡你/], ['scold', /笨|爛|錯了|不對|沒用|很慢|太慢/], ['hello', /^(嗨|哈囉|你好|早安|午安|晚安|hi|hello|在嗎)/i], ['play', /玩|無聊|笑話|唱歌|跳舞/]].find(([, re]) => re.test(t || ''))?.[0];
/** 她說的一句話該配什麼表情，邊說邊換 */
export const lineTone = (s = '') => [['worry', /擔心|小心|記得(吃|睡|喝|休息)|別太晚|不舒服|難受|辛苦/], ['sad', /唉|可惜|難過|委屈|好耗|耗欸|對不起|抱歉/], ['proud', /哼|才不是|才沒有|當然|厲害吧|看吧|本來就/], ['star', /哇|太好了|好棒|恭喜|真的假的|天啊|好期待/], ['surprise', /咦|欸[？?！!]|什麼[？?！!]|居然|竟然/], ['focus', /我想想|應該是|先.{1,12}再|我會選|我覺得/], ['ask', /[?？]/], ['happy', /嘿嘿|哈哈|嘻|開心|喜歡|好吃|好玩|[！!～]/]].find(([, re]) => re.test(s))?.[0] || 'smile';
/** 正在用哪個工具，對應到情緒泡泡裡的圖 */
export const jobOf = (title = '') => (/查證|搜尋|新聞|找/.test(title) ? 'search' : /財務|帳|收支/.test(title) ? 'bill' : /健康|睡眠|體檢/.test(title) ? 'pulse' : /看盤|股|報價/.test(title) ? 'chart' : /書|技能|筆記|對話/.test(title) ? 'book' : /檔案|匯出|程式/.test(title) ? 'file' : /音樂|歌/.test(title) ? 'note' : 'dots');
export const HEAD_OF = { care: 'sad', worry: 'worry', sad: 'sad', proud: 'proud', star: 'star', ask: 'idle', happy: 'happy' };
/** 稱讚她做的事（不是外表），才會不好意思 */
export const kudos = (t = '') => t.length <= 40 && !/[?？嗎呢]/.test(t) && /好棒|真棒|厲害|好強|謝謝|感謝|辛苦了|做得好|聰明|幫了大忙|多虧/.test(t);
/** 今天聊過的話題，睡覺時會夢到。只回傳代號，不帶原文 */
const TOPICS = [
  ['trip', /旅行|旅遊|行程|機票|飯店|民宿|訂房|出國|花蓮|台東|日本|東京|大阪|京都|韓國|露營|爬山|海邊/], ['food', /吃|餐廳|食譜|料理|早餐|午餐|晚餐|宵夜|咖啡|火鍋|拉麵|甜點|飲料/], ['money', /花費|花了|記帳|帳單|預算|存錢|信用卡|薪水|發票|訂閱/], ['stock', /股|大盤|台積電|ETF|匯率|外匯|投資|報價|基金/i],
  ['code', /程式|代碼|github|bug|開源|網站|python|部署|伺服器|api/i], ['study', /論文|作業|考試|報告|讀書|上課|研究|教授|簡報檔/], ['game', /遊戲|麻將|撲克|steam|switch|關卡/i], ['music', /音樂|歌|專輯|演唱會|樂團/], ['book', /書|小說|漫畫|閱讀/], ['film', /電影|影集|動畫|影片|youtube/i],
  ['weather', /天氣|下雨|颱風|氣溫|好冷|好熱/], ['move', /運動|跑步|健身|睡眠|步數|瑜珈|推拿/], ['pet', /貓|狗|寵物|毛孩/], ['news', /新聞|時事|頭條/],
];
export const topicsOf = (texts) => { const n = new Map(); for (const t of texts) for (const [k, re] of TOPICS) if (re.test(t)) n.set(k, (n.get(k) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k); };
/** 今天要是過得不好，就做安靜的夢 */
export const dreamsOf = (texts) => (texts.some((t) => ['care', 'comfort'].includes(heard(t))) ? ['calm'] : topicsOf(texts));

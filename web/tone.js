// 從文字判斷 Mika 該有什麼表情。順序有意義：先看需要認真的，再看開心的
const RULES = [
  ['care', /想死|不想活|活不下去|自殺|自殘|傷害自己/], ['worry', /風險|小心|留意|超支|重複扣款|疑似|異常|偏高|偏低|過期|逾期|就醫|看醫生|警告|不建議|下跌|大跌/], ['sad', /找不到|查不到|沒有資料|還沒有|抱歉|對不起|失敗|沒辦法|無法|讀不到|不支援/],
  ['proud', /已(記下|存成|建立|排定|新增|加入|產生)|做好了|完成|整理好|匯出好|搞定/], ['star', /恭喜|太棒|成功|新高|達標|破紀錄|生日|好消息|最低價/], ['ask', /[?？]\s*$/],
];
export const toneOf = (text, fail) => (fail ? 'worry' : RULES.find(([, re]) => re.test(text || ''))?.[0] || 'happy');
/** 主人說的話：累了先安靜陪，稱讚就得意，被念會低落 */
export const heard = (t) => [['care', /想死|不想活|活不下去|自殺|自殘|傷害自己/], ['comfort', /好累|很累|累死|難過|好煩|煩死|壓力|想哭|失眠|心情不好|崩潰|沮喪/], ['praise', /可愛|好棒|厲害|謝謝|感謝|辛苦了|做得好|聰明|愛你|喜歡你/], ['scold', /笨|爛|錯了|不對|沒用|很慢|太慢|生氣/], ['hello', /^(嗨|哈囉|你好|早安|午安|晚安|hi|hello|在嗎)/i], ['play', /玩|無聊|笑話|唱歌|跳舞/]].find(([, re]) => re.test(t || ''))?.[0];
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

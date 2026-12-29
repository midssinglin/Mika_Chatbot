// 回覆前先看懂主人這句話：什麼心情、想要什麼、該回多長，再看看最近說過什麼，避免重複。全部用規則算，不多花時間。
import { feelOf } from '../web/tone.js';
import { clip } from './util.js';
const ACTS = [
  ['nod', /^(嗯+|恩+|喔+|哦+|噢+|好+(的|啊|喔|吧|啦)?|對(啊|呀|喔)?|是(啊|喔|的)?|哈+|呵+|ok|okay|了解|知道了|還好|沒事|沒什麼|隨便|不知道|真的|這樣啊?)[。.~～!！…\s]*$/i],
  ['shift', /不想(再)?(聊|講|談|說|提|管)|別(再)?(聊|提|講|說)(這|那|了)|換個話題|(先)?不(說|聊|講|提)(這|那|了)|聊點別的|先不管/], ['bye', /(我)?(先|要|該)去?(忙|睡|洗澡|吃飯|上課|上班|開會|出門)(了|囉|啦)|晚點(再)?(聊|說)|掰掰|拜拜|再見|晚安|下次聊/],
  ['advice', /怎麼辦|該怎麼|該不該|要不要.{0,14}[?？]|有(什麼|沒有)(建議|辦法|推薦)|給我.{0,4}(建議|意見)|幫我想|你覺得.{0,20}(好|比較|應該|可以)/], ['you', /(你|妳)(今天|剛剛|剛才|現在|最近|平常|昨天|都|平時)?.{0,5}(在幹嘛|在幹麼|做了?(什麼|啥)|過得|喜歡(什麼|吃)|在想(什麼|啥)|在做(什麼|啥))|^(那)?(你|妳)呢/],
];
const JUST = /只是想(說|講|抱怨|發洩)|不用(給)?建議|聽我(說|講)|不用安慰/, NEG = new Set(['down', 'tired', 'anxious', 'upset', 'setback', 'lonely']);
/** 挑出最值得回應的那一小段，讓模型有具體的東西可以接 */
export function pointOf(t, word) { const l = t.split(/[，。！？,.!?\n;；、\s]+/).map((x) => x.replace(/^(然後|而且|可是|但是|不過|因為|所以|今天|就是|我|有點|好像)+/, '')).filter((x) => x.length >= 3); if (!l.length) return ''; const score = (x) => Math.min(x.length, 14) + (word && x.includes(word) ? 3 : 0) + (/\d|第.章|教授|老師|同事|主管|朋友|家人|爸|媽|論文|考試|報告|工作/.test(x) ? 5 : 0); return clip(l.sort((a, b) => score(b) - score(a))[0], 20); }
export function sense(text) {
  const t = String(text || '').trim(), f = feelOf(t), act = ACTS.find(([, re]) => re.test(t))?.[0], size = [...t.replace(/\s/g, '')].length, neg = NEG.has(f?.feel);
  return { feel: f?.feel || '', act: act || (neg ? 'vent' : f?.feel === 'joy' ? 'joy' : /[?？]|(嗎|呢)$/.test(t) ? 'ask' : 'share'), neg, size, just: JUST.test(t), point: act === 'nod' ? '' : pointOf(t, f?.word) };
}

const acts = (t) => [...String(t).matchAll(/[（(]([^（）()]{2,60})[）)]/g)].map((m) => m[1]), COMMON = /[你我妳他她它的了是在就不這那有沒嗎呢吧啊喔什麼怎可以要會想說個一也都還很，。！？、～…（）「」\s]/;
/** 最近幾則回覆裡用過的動作、重複的說法、是不是一直用問句收尾 */
export function habits(replies, mine = '') {
  const last = replies.slice(-4), grams = new Map(); last.forEach((t, i) => { const s = t.replace(/[（(][^）)]*[）)]/g, '，'), seen = new Set(); for (let n = 5; n >= 2; n--) for (let k = 0; k + n <= s.length; k++) { const g = s.slice(k, k + n); if (!/^[\u4e00-\u9fff]+$/.test(g) || COMMON.test(g[0]) || COMMON.test(g.at(-1)) || seen.has(g)) continue; seen.add(g); if (!grams.has(g)) grams.set(g, new Set()); grams.get(g).add(i); } });
  const said = []; for (const [g] of [...grams].filter(([g, s]) => s.size >= 2 && !mine.includes(g)).sort((a, b) => b[0].length - a[0].length || b[1].size - a[1].size)) { if (!said.some((x) => x.includes(g))) said.push(g); if (said.length >= 5) break; }
  const tail = last.slice(-2); return { acts: last.flatMap(acts).slice(-4).map((x) => clip(x, 16)), said, asking: tail.length === 2 && tail.every((t) => /[?？][）)」\s]*$/.test(t)), acted: acts(last.at(-1) || '').length > 0 };
}

const VIEW = { morning: ['陽光斜斜照在地板上', '窗簾被風吹得鼓起來', '桌上的杯子冒著熱氣'], day: ['窗外的雲慢慢飄過去', '盆栽的葉子朝著光', '書架上有本書歪了'], dusk: ['窗外的天變成橘紫色', '對面大樓開始亮燈', '落地燈剛打開'], night: ['窗外只剩幾盞燈', '落地燈的光暖暖的', '月亮掛在窗框邊', '房間安靜得聽得到時鐘'] };
export const slotOf = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night');
const LONG = { short: ['1 句', '1 到 2 句', '2 句'], auto: ['1 到 2 句', '2 到 3 句', '3 到 5 句'], long: ['2 句', '3 到 5 句', '5 到 7 句'] };
/** 寫給模型的這一則指示。life：她今天做過的事；care：該關心一下的舊事 */
export function guide(s, h, { life = [], care = null, length = 'auto', hour = new Date().getHours(), random = Math.random } = {}) {
  const n = LONG[length] || LONG.auto, p = s.point ? `「${s.point}」` : '他說的事', view = VIEW[slotOf(hour)], out = [];
  const how = {
    nod: `主人只回了短短一句，可能累了。你也只說 ${n[0]}：說一件你眼前正在看的小事，或安靜陪著。不追問，不重複剛才說過的。`,
    shift: `主人想換話題。剛才那件事一個字都不要再提。${life.length ? `第一句爽快答應，接著說你今天的事：「${life.at(-1)}」，講出畫面。` : '第一句爽快答應，馬上說一件別的事。'}${n[1]}。`,
    bye: `主人要離開了。爽快說再見，加一句剛好的關心，${n[0]}，不要問問題。`,
    vent: `主人在說不順心的事。第一句講出${p}這件事實際上麻煩在哪裡（花掉的時間、當下的場面），第二句說你自己的感覺，${s.just ? '然後就好。他只想有人聽，不要給建議。' : '最後可以問一個跟這件事有關、很好回答的小問題。先不給建議。'}${n[1]}，每句都要說完整。`,
    advice: `主人想聽你的看法。第一句直接說你會怎麼選，後面給一兩個今天就能做的步驟。${n[2]}。`, joy: `主人有開心的事。第一句為${p}高興，說出這件事難得在哪裡，再問一個具體的小細節。${n[1]}。`,
    you: `主人在問你。${life.length ? `你今天真的做過：${life.map((x) => `「${x}」`).join('')}。挑一件，用自己的話講出畫面和你當時的心情。` : '說一件具體的小事。'}${n[1]}。`, ask: `第一句直接回答問題，接著說你自己的想法。${s.size > 40 ? n[2] : n[1]}。`, share: `第一句回應${p}，要提到裡面的具體內容，再說你的反應或想法。${s.size > 60 ? n[2] : n[1]}。`,
  }; out.push(how[s.act]);
  const still = ['bye', 'nod', 'vent'].includes(s.act) ? h.acted || random() < .6 : h.acted && random() < .5; out.push(still ? '直接開口說話，這次不寫動作。' : `開頭先寫一個動作，一定要放在括號裡，例如「（${view[Math.floor(random() * view.length)]}，我把書闔上）」，自己換一個新的。後面都是說出口的話。`);
  if (h.acts.length && !still) out.push(`這些動作剛用過，不要再用：${h.acts.join('、')}。`); if (h.said.length) out.push(`這些說法剛說過，換別的：${h.said.join('、')}。`); if (h.asking && !['advice', 'joy'].includes(s.act)) out.push('你已經連續問了好幾個問題，這次用一句話收尾，不要問問題。');
  if (care) out.push(`主人${care.when}提過：「${care.text}」。這次順口問一句後來怎麼樣，只問一次，不要追問。`); return out.filter(Boolean).map((x) => `- ${x}`).join('\n');
}
/** 固定附在角色設定後面：什麼叫回得細 */
export const CRAFT = `說話的樣子：
- 抓住主人話裡一個具體的地方來回，不要回成對誰都能說的話。
- 句子有長有短，像真的在講話。一次只說一個重點，最多問一個問題。
- 有自己的喜好和意見，可以不同意，也可以承認不知道。
- 不說客套話、不總結、不列點、不用「加油」「別擔心」收尾。
例子（學回法，不要照抄內容）：
主人：今天被主管念了
不好：別難過，明天會更好！
好：被念完還要撐完整個下午，那個最耗。他是當著大家的面說的嗎？
主人：嗯
好：那我在旁邊看書，你想說再說。
主人：我買了新鍵盤
好：新鍵盤！敲起來是清脆的，還是悶悶的那種？我想聽聲音。`;

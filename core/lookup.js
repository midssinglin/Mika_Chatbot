// 給沒有內建上網搜尋的模型用：維基百科（中、英）加 Google 新聞，附來源
import { fetchJson, fetchText, parseFeed, clip, UserError } from './util.js';
const enc = encodeURIComponent, UA = { headers: { 'user-agent': 'mikachat/0.4 (personal local app)' } };
async function wiki(lang, q, n) {
  const j = await fetchJson(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit=${n}&gsrsearch=${enc(q)}&prop=extracts%7Cinfo&inprop=url&exintro=1&explaintext=1&exlimit=${n}${lang === 'zh' ? '&variant=zh-tw&converttitles=1' : ''}`, UA);
  return (j.query?.pages || []).sort((a, b) => a.index - b.index).filter((p) => p.extract?.trim()).map((p) => ({ title: `${p.title}（${lang === 'zh' ? '中文' : '英文'}維基百科）`, url: p.fullurl, text: clip(p.extract.replace(/\s+/g, ' '), 650) }));
}
async function news(q) { return parseFeed(await fetchText(`https://news.google.com/rss/search?q=${enc(q + ' when:1y')}&hl=zh-TW&gl=TW&ceid=TW:zh-Hant`)).slice(0, 7).map((a) => ({ title: a.title, url: a.link, text: `${a.source}，${a.published.slice(0, 10)}（只有標題）` })); }
export async function lookUp(q) {
  q = clip(q.trim(), 80); if (!q) throw new UserError('請給關鍵詞');
  const done = await Promise.allSettled([wiki('zh', q, 3), news(q), /[a-z]{3}/i.test(q) ? wiki('en', q, 2) : []]), list = done.flatMap((d) => (d.status === 'fulfilled' ? d.value : []));
  if (!list.length) throw new UserError(done.some((d) => d.status === 'rejected') ? '現在連不上搜尋來源' : '查不到資料，換個關鍵詞試試');
  return list.filter((x) => /^https:\/\//.test(x.url));
}
/** 爭議話題：在當次提問加一句提醒，小模型才不會忘記先查證 */
export const contested = (t) => /政治|政黨|民進黨|國民黨|民眾黨|共產黨|共和黨|選舉|公投|罷免|總統|主席|統獨|台獨|臺獨|兩岸|統一|主權|六四|天安門|文革|新疆|維吾爾|西藏|達賴|香港|反送中|法輪功|二二八|慰安婦|南海|釣魚台|俄烏|烏克蘭|以巴|以色列|巴勒斯坦|加薩|宗教|教會|基督|天主教|伊斯蘭|穆斯林|佛教|猶太|無神論|邪教|墮胎|死刑|同婚|同性婚姻|跨性別|移民政策|難民|核電|廢核|槍枝|安樂死|代理孕母|種族|歧視|陰謀論/.test(t);

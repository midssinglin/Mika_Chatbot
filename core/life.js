// 角色自己的一天。用日期決定，同一天問幾次都是同一套，不會前後矛盾。
const MIKA = {
  morning: ['拉開窗簾時被太陽照得連打三個噴嚏', '幫小白球梳毛，梳出一顆像雲的毛球', '早上找了好久的拖鞋，結果一隻在床底、一隻在書架上', '把早餐的吐司烤成深咖啡色，還是吃完了', '幫窗邊的盆栽澆水，發現冒出一片新葉子', '蝴蝶結綁了四次才對稱'],
  day: ['數了餅乾罐，少了一片，兇手還沒找到', '看漫畫看到睡著，書直接蓋在臉上', '把書架依顏色重排，藍色那排最難', '追著地板上的一塊陽光換了三次位置坐', '跟小白球開了毛絨絨會議，決議是下午要吃點心', '學摺紙鶴，摺壞四隻，第五隻有點像雞'],
  dusk: ['坐在窗邊看天色從橘變紫，看到忘記開燈', '聽到樓下有人練琴，同一段彈錯七次', '把落地燈擦乾淨，房間亮了一點點'], night: ['數對面大樓的燈，數到二十三盞就亂了', '泡了熱可可，棉花糖放太多浮成一座島', '把明天要看的書放在枕頭邊', '窗外下過一點雨，玻璃上有兩條水痕在賽跑'],
};
const OWN = {
  morning: ['拉開窗簾時被太陽照得瞇起眼睛', '把吐司烤過頭，還是吃完了', '幫窗邊的盆栽澆水，發現冒出一片新葉子', '早上找東西找了半天，結果就在桌上'], day: ['把書架依顏色重排，藍色那排最難', '看書看到睡著，醒來書還蓋在臉上', '學摺紙鶴，摺壞四隻，第五隻有點像雞', '追著地板上的一塊陽光換了三次位置坐'],
  dusk: MIKA.dusk, night: ['數對面大樓的燈，數到二十三盞就亂了', '泡了熱可可，棉花糖放太多浮成一座島', '把明天要看的書放在床邊', '窗外下過一點雨，玻璃上有兩條水痕在賽跑'],
};
const pick = (l, seed) => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return l[(h >>> 0) % l.length]; }, FROM = { morning: 7, day: 13, dusk: 18, night: 20 };
export function lifeOf({ custom = false, at = new Date() } = {}) {
  const d = new Date(at); if (d.getHours() < 5) d.setDate(d.getDate() - 1); const late = at.getHours() < 5, key = d.toLocaleDateString('sv'), L = custom ? OWN : MIKA, done = Object.keys(FROM).filter((k) => late || at.getHours() >= FROM[k]).map((k) => pick(L[k], key + k)); return done.length ? done : ['剛睡醒，頭髮還是翹的'];
}

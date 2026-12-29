// 桌面寵物 Mika：動作由 rig.js 的骨架產生，這裡負責行為、丟接球、睡覺做夢、情緒泡泡，以及和聊天連動
import { h, btn, toast, sec, api } from './ui.js';
import { createRig, VIEW } from './rig.js';
import { toneOf, heard, jobOf, kudos, lineTone } from './tone.js';
import { PROPS, TOPIC_DREAMS } from './pet-art.js';

const RATIO = 460 / 1060, SIZE = { s: .5, m: .68, l: .86 }; // 佔舞台高度的比例
const SAY = {
  morning: ['早安！今天有什麼計畫？', '早！今天第一個看到你的是我。'], day: ['你來啦！我剛巡邏完一圈。', '有事叫我，我就在這裡。'], night: ['晚上好，今天辛苦了。', '你回來啦！先坐一下。'], late: ['這麼晚還在忙呀？我陪你，早點睡喔。'],
  pat: ['嘿嘿，再一下下。', '這裡這裡，就是這裡。', '好啦，今天多幫你跑一趟。', '頭髮會亂掉啦……不過沒關係。', '再摸要收餅乾囉。'], bow: ['蝴蝶結不可以拉啦！', '歪掉了嗎？我照一下。', '這是今天特別綁的。'], hair: ['看我甩！', '很蓬吧，吹了好久。'], hand: ['握手！', '擊掌嗎？來！'],
  dog: ['汪！……是牠說的，不是我。', '牠叫小白球，借你摸一下。', '毛絨絨會議，現在開始。', '牠說牠也要餅乾。'], feet: ['拖鞋上的小狗在看你。', '踏踏踏！', '這雙走路沒有聲音喔。'], snack: ['零食交換成立！', '嗯，好吃。電力補滿！', '這塊不分給小狗喔。'],
  sulk: ['哼，按太多下了。', '不理你了，三秒鐘。'], calm: ['……好啦，不生氣了。'], forgive: ['好吧，看在餅乾的份上。'], drag: ['要帶我去哪裡？', '飛起來了！', '哇、哇、慢一點！'], drop: ['安全著陸！', '落地滿分。'], hard: ['好暈……世界在轉。', '呼，地板還在。'], sleep: ['那我瞇一下，有事按我。'], half: ['唔……再五分鐘……', '餅乾……不要跑……'], wake: ['我醒了！我沒睡著。', '早……現在幾點了？'],
  ball: ['球！給我給我！', '準備好了，丟過來！'], hold: ['快丟快丟！', '我看到你要丟了。'], hit: ['痛……才怪，再來！', '這球太快了吧！'], tired: ['呼，先休息一下。'], five: ['耶！合作愉快。', '啪！手感很好。'], miss: ['手舉好久耶。'], comfort: ['先坐一下，我陪你。', '今天先做到這裡也可以。'], praise: ['嘿嘿，再說一次？', '那當然，也不看看我是誰。'], long: ['這題有點繞，我再找找。', '還在跑，沒有偷懶喔。'], shy: ['欸、突然這樣說……', '等、等一下，我先躲一下。', '不要看我，我在忙著開心。'], shy2: ['嘿嘿……嘿嘿嘿。', '（偷笑中，請稍候）'], shy3: ['咳，我下次也會做得這麼好！', '好，再來一件，我現在電力全滿！'],
  crunch: ['喀滋。', '喀滋喀滋……', '（四處張望）'], caught: ['我、我沒有在吃喔！', '這塊餅乾……是證物！'], share: ['……好啦，分你一半。', '被看到就要分，這是規矩。'], reading: ['噗。', '這頁太好笑了……', '再一頁就好。'], caught2: ['我在查資料！真的！', '這、這是參考資料！'], back: ['看完這頁了，我去巡邏！', '好，休息結束，要做什麼？'],
  peek: ['盯——', '', '嗯，還在忙。我只是路過。'], found: ['哇，被發現了！', '你看到我啦！'], knock: ['叩叩，有人在嗎？', '叩叩，玻璃好乾淨喔。'], knock2: ['沒事，我就看看你在做什麼。', '不急，忙完再找我。'], again: ['你忙完啦！', '來了來了！要做什麼？'],
  new: ['換好了，好看嗎？', '怎麼樣？轉一圈給你看。', '今天是這一套！'], maidnew: ['女僕小隊上工！要先喝茶嗎？', '圍裙綁好了，今天歸我照顧你。'], twinnew: ['雙馬尾！甩起來很有份量喔。', '兩邊綁得一樣高吧？我量過的。'], bobnew: ['剪短了，脖子涼涼的。', '輕好多！搖頭完全沒有聲音。'],
  tea: ['請用茶，小心燙。', '今天是蜂蜜紅茶，糖放一顆。', '端茶任務完成，一滴都沒灑！'], dust: ['這裡擦亮亮……', '巡邏兼打掃，很有效率吧。', '灰塵退散！'], tail: ['呀！那是方向盤，不可以轉。', '甩到你的話不負責喔！', '左邊右邊，雷達啟動。'], bobhair: ['短短的，一撥就回來了。', '嘿，很順吧？', '脖子會癢啦。'], wink: ['收到。', '交給我。', '這是我們的暗號。'],
  dance: ['音樂在我腦袋裡，你聽不到。'],
};
/** 自己的角色沒有小狗、蝴蝶結和拖鞋，跳過提到這些的台詞 */
const THINGS = /小白球|小狗|蝴蝶結|拖鞋|汪|毛絨絨|牠|叼|綁的/; let plainTalk = false;
const one = (l) => { const f = plainTalk && typeof l[0] === 'string' ? l.filter((x) => !THINGS.test(x)) : l, a = f.length ? f : ['嗯？']; return a[Math.floor(Math.random() * a.length)]; }, clamp = (n, a, b) => Math.max(a, Math.min(b, n)), rnd = (a, b) => a + Math.random() * (b - a), INK = '#5b4a55', PK = '#ec6f8c';
const st = (d, c = INK, w = 2.4) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ART = {
  ...PROPS,
  heart: `<path d="M12 20S3 14.500 3 8.400A4.700 4.700 0 0 1 12 6a4.700 4.700 0 0 1 9 2.400C21 14.500 12 20 12 20z" fill="${PK}"/>`, star: '<path d="M12 2.500l2.800 6.500 7 .6-5.300 4.600 1.600 6.900L12 17.400l-6.100 3.700 1.600-6.900L2.200 9.600l7-.6z" fill="#f0b93a"/>', note: st('M9 18V5l10-2v12', '#6c7fd8') + '<ellipse cx="6.500" cy="18" rx="3" ry="2.300" fill="#6c7fd8"/><ellipse cx="16.500" cy="15.500" rx="3" ry="2.300" fill="#6c7fd8"/>',
  cookie: '<path d="M5 8.500a3.500 3.500 0 1 1 3.500-5.300h7A3.500 3.500 0 1 1 19 8.500v7a3.500 3.500 0 1 1-3.500 5.300h-7A3.500 3.500 0 1 1 5 15.500z" fill="#dda763" stroke="#a8743a"/><g fill="#8f5f2c"><circle cx="9.500" cy="9.500" r="1.200"/><circle cx="14.500" cy="13" r="1.200"/><circle cx="10" cy="15.500" r="1.200"/></g>',
  ball: `<circle cx="12" cy="12" r="10.500" fill="${PK}" stroke="#c04a68"/><path d="M2.500 9.500q9.500 6 19 0M5 19.500q7-7.500 14 0" fill="none" stroke="#fff" stroke-width="2"/><circle cx="8" cy="6.500" r="1.800" fill="#fff" opacity=".7"/>`, sweat: '<path d="M12 3q7 9 7 13a7 7 0 0 1-14 0q0-4 7-13z" fill="#7cc4e8"/><path d="M9 16q.5 3 3 3.500" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/>', anger: st('M9 3q0 6-6 6M15 3q0 6 6 6M9 21q0-6-6-6M15 21q0-6 6-6', '#e2574c', 3), question: st('M7.500 8.500a4.500 4.500 0 1 1 6.500 4q-2 1-2 3', '#6c7fd8', 3) + '<circle cx="12" cy="20" r="1.900" fill="#6c7fd8"/>', bang: st('M12 3v11', '#e2574c', 3.600) + '<circle cx="12" cy="20" r="2.200" fill="#e2574c"/>',
  dots: '<g fill="#8a7a86"><circle class="d1" cx="5" cy="12" r="2.500"/><circle class="d2" cx="12" cy="12" r="2.500"/><circle class="d3" cx="19" cy="12" r="2.500"/></g>', zzz: st('M4 6h6l-6 7h6M14 12h5l-5 6h5', '#7c9a90'), tangle: st('M3 13c2-9 14-10 16-3s-10 11-12 5 9-8 10-2-6 7-9 5 1-12 9-11', '#8a7a86', 1.900), bulb: '<path d="M12 2.500a6.500 6.500 0 0 1 4 11.600V17H8v-2.900a6.500 6.500 0 0 1 4-11.600z" fill="#ffd75e" stroke="#c99a1e"/><path d="M9 19.500h6M10.500 22h3" stroke="#8a7a86" stroke-width="1.800" stroke-linecap="round"/>', tear: '<path d="M7 5q4 5.500 4 8a4 4 0 0 1-8 0q0-2.500 4-8zM17 9q3.500 5 3.500 7.300a3.500 3.500 0 0 1-7 0Q13.500 14 17 9z" fill="#7cc4e8"/>',
  search: st('M15.500 15.500L21 21', INK, 3) + '<circle cx="10" cy="10" r="6.500" fill="#d9f0f7" stroke="#5b4a55" stroke-width="2.400"/>', bill: '<path d="M5 2.500l2.300 1.500L9.700 2.500 12 4l2.300-1.500L16.700 4 19 2.500v19L16.700 20l-2.400 1.500L12 20l-2.300 1.500L7.300 20 5 21.500z" fill="#fff" stroke="#5b4a55" stroke-width="1.600"/><path d="M8 8.500h8M8 12h8M8 15.500h4" stroke="#1d6a55" stroke-width="1.700" stroke-linecap="round"/>', pulse: st('M2 13h4.500L9 6l4.500 13L16 13h6', PK), chart: st('M3 3v18h18', INK) + st('M6.500 15l4-4.500 3.500 3L20 7', '#1d6a55', 2.600), book: '<path d="M12 6Q8 3 2.500 4.500v14Q8 17 12 20q4-3 9.500-1.500v-14Q16 3 12 6z" fill="#fff" stroke="#5b4a55" stroke-width="1.700"/><path d="M12 6v14" stroke="#5b4a55" stroke-width="1.700"/>', file: '<path d="M5 2.500h9l5 5v14H5z" fill="#fff" stroke="#5b4a55" stroke-width="1.700"/><path d="M14 2.500v5h5M8.500 12h7M8.500 16h7" fill="none" stroke="#5b4a55" stroke-width="1.700"/>', moon: '<path d="M15.500 3.500a9 9 0 1 0 5 12.500 7.500 7.500 0 0 1-5-12.500z" fill="#f0c95a"/>',
  dog: '<path d="M5 8q-4 1-3 7 3 2 4-2zM19 8q4 1 3 7-3 2-4-2z" fill="#efe6dc" stroke="#b9a99a"/><circle cx="12" cy="12" r="8" fill="#fff" stroke="#b9a99a"/><circle cx="9" cy="11" r="1.300" fill="#2b2320"/><circle cx="15" cy="11" r="1.300" fill="#2b2320"/><ellipse cx="12" cy="13.800" rx="1.600" ry="1.200" fill="#2b2320"/><path d="M9.500 16q2.500 2 5 0" fill="none" stroke="#2b2320" stroke-linecap="round"/>', bone: '<path d="M7 9.500a3 3 0 1 0-3.500 4 3 3 0 1 0 4.500 3L17 9.500a3 3 0 1 0 3.500-4 3 3 0 1 0-4.500-1z" fill="#fff" stroke="#b9a99a" transform="translate(0 2)"/>',
};
const icon = (k, n = 24) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" aria-hidden="true">${ART[k]}</svg>`;
const BED = `<svg viewBox="0 0 600 360" aria-hidden="true"><ellipse cx="300" cy="334" rx="285" ry="20" fill="#000" opacity=".13"/><path d="M20 268C20 205 120 190 300 190s280 15 280 78-90 78-280 78S20 331 20 268z" fill="#eda3b4"/><path d="M50 262c0-46 100-58 250-58s250 12 250 58-90 56-250 56S50 308 50 262z" fill="#fff4ef"/><ellipse cx="165" cy="238" rx="112" ry="40" fill="#fff" stroke="#ecd7d2" stroke-width="3"/>
<g class="nod"><image href="/mika/lie-calm.webp" x="-125" y="-2" width="608" height="399"/></g><g class="huff"><path d="M268 300C246 214 282 128 372 116c98-12 176 52 180 152-60 44-210 56-284 32z" fill="#cfe0f5" stroke="#9db6d6" stroke-width="3"/><path d="M268 300C246 214 282 128 372 116l22 0C312 134 282 214 300 306z" fill="#fff" stroke="#9db6d6" stroke-width="3"/><g fill="#fff" opacity=".85"><circle cx="380" cy="190" r="11"/><circle cx="366" cy="174" r="5"/><circle cx="380" cy="169" r="5"/><circle cx="394" cy="174" r="5"/><circle cx="470" cy="236" r="11"/><circle cx="456" cy="220" r="5"/><circle cx="470" cy="215" r="5"/><circle cx="484" cy="220" r="5"/><circle cx="398" cy="262" r="9"/><circle cx="387" cy="249" r="4"/><circle cx="398" cy="245" r="4"/><circle cx="409" cy="249" r="4"/></g>
<g transform="translate(428 66) scale(3)"><ellipse cx="17" cy="20" rx="15" ry="7" fill="#fff" stroke="#cdbfb0"/><path d="M3 9q-4 3-1 9 4 0 4-6zM19 9q4 3 1 9-4 0-4-6z" fill="#f3ebe3" stroke="#cdbfb0"/><circle cx="11" cy="13" r="8" fill="#fff" stroke="#cdbfb0"/><path d="M6.500 13q1.500 1.500 3 0M12.500 13q1.500 1.500 3 0" fill="none" stroke="#2b2320" stroke-linecap="round"/><ellipse cx="11" cy="15.500" rx="1.400" ry="1" fill="#2b2320"/></g></g>
<path d="M22 280c14 44 116 54 278 54s264-10 278-54c4 48-88 70-278 70S18 328 22 280z" fill="#f3b7c5"/><image href="/mika/slippers.webp" x="8" y="292" width="140" height="66"/></svg>`;
const DREAMS = [['cookie', 'cookie', 'heart'], ['ball', 'dog', 'star'], ['bone', 'dog', 'heart'], ['moon', 'star', 'note'], ['ball', 'ball', 'sweat'], ['book', 'zzz', 'moon'], ['dog', 'dog', 'dog']];

export function createPet({ go, chat, character, fresh }) {
  const look = character.art, own = look.kind !== 'mika', suit = own ? '' : look.set || 'base', ver = character.ver, plush = suit === 'base', stage = document.getElementById('stage'); plainTalk = !!own;
  const KEY = 'mikachat-pet', pref = { on: true, walk: true, size: 'l', at: .5, best: 0, ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() }, keep = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* 存不了就用預設 */ } };
  const canvas = h('canvas.pet-canvas'), body = h('button.pet-body', { type: 'button', 'aria-label': `${sec().trim()}，按一下和她互動` }), bed = h('div.pet-bed', { hidden: true, svg: own ? BED.replace(/<image href="\/mika\/slippers[^>]*>/, '').replace('lie-calm.webp', `lie-calm.webp?v=${ver}`) : BED.replace('lie-calm.webp', `lie-calm.webp?v=${ver}`).replace('slippers.webp', `slippers.webp?v=${ver}`), onClick: () => wakeUp() }), shade = h('span.pet-shade'), bubble = h('div.pet-bubble', { role: 'status', hidden: true }), emo = h('div.pet-emo', { hidden: true, 'aria-hidden': 'true' }), dream = h('div.pet-dream', { hidden: true, 'aria-hidden': 'true' }), menu = h('div.pet-menu'), pet = h('div.pet', shade, canvas, bed, body, emo, dream, menu, bubble), toy = h('button.pet-ball', { type: 'button', 'aria-label': '球，抓起來丟', hidden: true, svg: icon('ball', 40) }), room = h('div.pet-room', pet, toy);
  let rig = null, pip = null, H = 400, x = 0, y = 0, vy = 0, tk = 0, mode = 'stand', raf = 0, prev = 0, drag = null, run = null, phase = 0, stopped = false, busy = false, hideAt = 0, emoAt = 0, taps = [], rub = 0, rubAt = 0, rubX = null, lastTouch = Date.now(), nextBlink = 0, nextIdle = Date.now() + 6000, stream = 0, ball = null, mouse = null, wokeAt = 0, shook = 0, sink = 0, sinkTo = 0, zoom = 1, zoomTo = 1, prop = null, dreams = [], shy = null, lonely = 0, showAt = 0;
  const win = () => pip || window, calm = () => win().matchMedia('(prefers-reduced-motion: reduce)').matches, W = () => H * RATIO, G = () => H * 6.2, wide = () => room.clientWidth, cx = () => x + W() / 2, later = (ms) => new Promise((r) => win().setTimeout(r, ms)), jump = (n) => { if (!calm()) vy = Math.sqrt(2 * G() * H * n); };
  const place = () => { x = clamp(x, 0, Math.max(0, wide() - W())); pet.style.transform = `translate(${x}px,${sink - y}px) scale(${zoom})`; shade.style.transform = `translateY(${y}px) scale(${clamp(1 - y / (H * 1.6), .35, 1)})`; pet.classList.toggle('left', cx() > wide() / 2); };
  const resize = () => { H = pip ? clamp(room.clientHeight - 84, 150, 340) : clamp(room.clientHeight * (SIZE[pref.size] || .86), 150, 780); pet.style.setProperty('--h', `${H}px`); toy.style.setProperty('--r', `${H * .2}px`); };

  // ---------- 泡泡與特效 ----------
  function say(text, { ms = 0, actions = [] } = {}) { if (!text) return; bubble.replaceChildren(h('div.say', text), actions.length ? h('div.row', actions.map(([label, fn]) => btn(label, () => { hush(); return fn(); }, 'small'))) : ''); bubble.hidden = false; hideAt = Date.now() + (ms || Math.min(16000, 2400 + text.length * 130 + actions.length * 5000)); }
  const hush = () => { bubble.hidden = true; };
  /** 頭旁邊的情緒小雲；ms=0 會一直留到換下一個 */
  function feel(k, ms = 2600) { if (!k) { emo.hidden = true; return; } emo.replaceChildren(h('span', { svg: icon(k, 26) })); emo.className = `pet-emo e-${k}`; emo.hidden = false; emoAt = ms ? Date.now() + ms : Infinity; }
  function puff(k, n = 5, at = .85) { if (calm()) n = 1; for (let i = 0; i < n; i++) { const e = h('span.fx', { svg: icon(k, 15 + Math.random() * 13) }), dx = rnd(-.75, .75) * W(); pet.append(e); e.style.left = `${W() / 2 - 11 + dx * .35}px`; e.style.bottom = `${H * at}px`; e.animate([{ transform: 'translate(0,0) scale(.2)', opacity: 0 }, { opacity: 1, offset: .2 }, { transform: `translate(${dx}px,${-H * rnd(.2, .5)}px) scale(1.1) rotate(${rnd(-40, 40)}deg)`, opacity: 0 }], { duration: rnd(1000, 1700), delay: i * 70, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' }).finished.then(() => e.remove(), () => e.remove()); } }

  // ---------- 動作的骨幹 ----------
  function begin(m, keepSay) { tk++; hold(null); sinkTo = 0; zoomTo = 1; shy = null; mode = m; pet.dataset.mode = m; run?.done(); run = null; if (!keepSay) hush(); feel(null); rig.reset(); bed.hidden = true; dream.hidden = true; canvas.hidden = false; pet.classList.remove('asleep'); return tk; }
  const stand = (keepSay) => { begin('stand', keepSay === true); nextIdle = Date.now() + rnd(5000, 11000); };
  async function perform(m, fn) { if (ball && m !== 'play') putAway(); const me = begin(m), ok = () => me === tk && !stopped; await fn(ok); if (ok()) stand(true); }
  /** 依序擺姿勢：[毫秒, 參數, 表情?] */
  async function beats(ok, list) { for (const [ms, o, f] of list) { if (!ok()) return; if (f) rig.face(f); rig.aim(o); if (o.jump) jump(o.jump); if (o.turn !== undefined) rig.turn(o.turn, o.spin); await later(ms); } }
  const act = (fn) => perform('act', fn);
  const goTo = (to, ok, speed = 1) => new Promise((done) => { to = clamp(to, 0, Math.max(0, wide() - W())); if (calm() || Math.abs(to - x) < 4) { x = to; place(); return done(); } run = { to, speed, ok, done }; });
  function gait(dir, px, fast) { phase += px / (H * (fast ? .15 : .115)) * Math.PI; const s = Math.sin(phase), c = Math.cos(phase), a = fast ? 105 : 62, b = fast ? 58 : 30; rig.aim({ legL: Math.max(0, s) * a, legR: Math.max(0, -s) * a, stepL: c * b * dir, stepR: -c * b * dir, lift: Math.abs(s) * (fast ? 26 : 9), lean: dir * (fast ? 11 : 4), head: -dir * (fast ? 5 : 1) + c * 2.5, hip: c * (fast ? 9 : 6), arm: c * (fast ? 24 : 13), sq: -Math.abs(s) * .012 }); }

  // ---------- 反應 ----------
  const R = {
    pat: (ok) => { say(one(SAY.pat)); feel('heart'); puff('heart', 5); return one([
      () => beats(ok, [[350, { head: 13, crouch: 16, sq: .03 }, 'happy'], [350, { head: -13, crouch: 16, sq: .03 }], [350, { head: 13, crouch: 16 }], [350, { head: -10, crouch: 10 }], [700, { head: 6, hy: -10 }, 'proud']]),
      () => beats(ok, [[300, { crouch: 55, head: 6 }, 'blink'], [500, { sq: -.05, hy: -16, jump: .22 }, 'happy'], [450, { crouch: 20 }], [900, { turn: 0, spin: 1, sq: -.03, arm: 20 }, 'happy'], [500, { head: 10 }, 'proud']]),
      () => beats(ok, [[900, { hy: -20, head: 15, lean: 7, sq: -.03 }, 'blink'], [500, { hy: -12, head: 9, lean: 4 }, 'happy'], [600, { hip: 14, head: -8 }], [500, { hip: -14, head: 8 }]])])(); },
    bow: (ok) => { say(one(SAY.bow)); feel('bang', 1500); return beats(ok, [[260, { hy: 6, crouch: 30, jump: .12 }, 'surprise'], [150, { head: 17 }, 'ouch'], [150, { head: -17 }], [150, { head: 17 }], [150, { head: -15 }], [700, { head: 11, lean: 5, turn: 38 }, 'angry'], [700, { head: -4, turn: 0 }, 'proud']]); },
    hair: (ok) => { say(one(SAY.hair)); feel('star'); return beats(ok, [[260, { head: -14, lean: -8, crouch: 15 }, 'smile'], [420, { head: 20, lean: 10, hy: -12, sq: -.03 }, 'proud'], [1000, { turn: 0, spin: 1, arm: 22 }, 'happy'], [700, { head: 9, hip: 12 }, 'proud']]); },
    dog: (ok) => { say(one(SAY.dog)); feel('dog'); return one([
      () => beats(ok, [[500, { head: 12, hy: 14, lean: 3, lookY: 1, crouch: 12 }, 'happy'], ...[1, -1, 1, -1, 1, -1].map((k) => [130, { hip: 12 * k, head: 12, hy: 12, sq: .02 }]), [600, { head: -8, hy: -6 }, 'proud']]),
      () => beats(ok, [[250, { crouch: 45 }, 'smile'], [330, { jump: .2, sq: -.05 }, 'star'], [330, { crouch: 30 }], [330, { jump: .2, sq: -.05 }], [600, { head: 14, hy: 10 }, 'happy']])])(); },
    feet: (ok) => { say(one(SAY.feet)); feel('note'); return beats(ok, [[500, { hy: 22, head: 5, lookY: 1.5, lean: 3 }, 'smile'], ...[0, 1, 0, 1, 0, 1].flatMap((k) => [[150, { [k ? 'legL' : 'legR']: 105, hip: k ? 12 : -12, lift: 14, head: k ? 7 : -7 }, 'happy']]), [450, { crouch: 50 }], [600, { jump: .34, sq: -.06, legL: 70, legR: 70 }, 'star'], [350, { crouch: 35 }, 'happy']]); },
    hand: (ok) => { say(one(SAY.hand)); feel('heart'); return beats(ok, [[260, { arm: 34, lean: -6, head: -8 }, 'happy'], ...[1, -1, 1, -1, 1].map((k) => [150, { arm: 26 + 14 * k, lean: -5, head: -7, sq: k * .015 }]), [500, { arm: 0, head: 8 }, 'proud']]); },
    dance: async (ok) => { say(one(SAY.dance)); feel('note', 0); for (let r = 0; r < 2 && ok(); r++) { puff('note', 3); await beats(ok, [...[1, -1, 1, -1].map((k) => [290, { hip: 22 * k, lean: -7 * k, head: 11 * k, arm: 22 + 16 * k, [k > 0 ? 'legL' : 'legR']: 45, sq: .02 }, k > 0 ? 'happy' : 'proud']), [240, { crouch: 60, sq: .03 }, 'smile'], [760, { turn: 0, spin: 1, jump: .3, sq: -.05, arm: 30 }, 'star'], [260, { crouch: 40, turn: 0 }, 'happy']]); } if (ok()) await beats(ok, [[900, { lean: 9, head: -13, legR: 55, arm: 34, hip: -10 }, 'star']]); },
  };
  // ---------- 每套造型自己的反應 ----------
  const maid = /^maid/.test(suit), tray = () => (suit === 'maid2' ? hold('tea', 456, 500, 118) : hold('tea', 588, 262, 118));
  const curtsy = [[420, { crouch: 34, head: 9, hy: 8, legR: 26, stepR: -14 }, 'blink'], [620, { crouch: 60, head: 15, hy: 14, legR: 34, stepR: -18, sq: .02 }, 'blink'], [420, { crouch: 6 }, 'smile']];
  Object.assign(R, {
    tea: async (ok) => { rig.pose('w'); tray(); feel('note', 0); await beats(ok, [1, -1, 1, -1].map((k) => [300, { hip: 6 * k, head: 4 * k, hand: 3 * k, lift: k > 0 ? 6 : 0 }, k > 0 ? 'focus' : 'smile'])); if (!ok()) return; say(one(SAY.tea)); feel('heart'); await beats(ok, [[1500, { head: 10, lean: 4, hy: 6 }, 'happy'], [700, { head: -5 }, 'wink']]); if (!ok()) return; hold(null); puff('heart', 4); rig.pose('a'); await beats(ok, curtsy); },
    dust: async (ok) => { rig.pose('w'); hold('duster', suit === 'maid2' ? 300 : 596, suit === 'maid2' ? 570 : 236, 170); say(one(SAY.dust)); for (let i = 0; i < 7 && ok(); i++) { if (prop) prop.a = i % 2 ? -26 : 18; rig.face(i % 3 === 2 ? 'smile' : 'focus'); rig.aim({ hand: i % 2 ? -20 : 10, head: i % 2 ? 7 : -3, hy: -8, lean: i % 2 ? 4 : 0 }); if (i % 2) puff('star', 1, .8); await later(230); } if (!ok()) return; hold(null); rig.pose('a'); feel('star'); await beats(ok, [[800, { head: 9, hip: 9 }, 'proud']]); },
    tail: async (ok) => { say(one(SAY.tail)); feel('bang', 1200); await beats(ok, [[260, { crouch: 24, jump: .1 }, 'surprise'], ...[1, -1, 1, -1, 1, -1].map((k) => [170, { head: 19 * k, hx: 7 * k, lean: 4 * k }, k > 0 ? 'ouch' : 'happy'])]); if (!ok()) return; feel('star'); await beats(ok, [[240, { crouch: 40 }, 'smile'], [1000, { turn: 0, spin: 2, arm: 26 }, 'happy'], [420, { head: 13 }, 'dizzy'], [700, { head: -6, hip: 9 }, 'proud']]); },
    bobhair: (ok) => { say(one(SAY.bobhair)); feel('note'); return beats(ok, [...[1, -1, 1, -1].map((k) => [130, { head: 15 * k, sq: .01 }, 'blink']), [700, { head: 13, hy: -10, lean: 5, arm: 24 }, 'proud'], [600, { head: -6 }, 'wink']]); },
    wink: (ok) => { say(one(SAY.wink)); feel('star'); return beats(ok, [[260, { head: -7 }, 'smile'], [900, { head: 11, lean: 5, hy: -4, arm: 20 }, 'wink'], [500, { head: 3 }, 'happy']]); },
    debut: async (ok) => { say(one(SAY[maid ? 'maidnew' : `${suit}new`] || SAY.new)); feel('star'); puff('star', 6); await beats(ok, [[240, { crouch: 45 }, 'smile'], [1000, { turn: 0, spin: 1, jump: .24, arm: 28 }, 'happy'], [260, { crouch: 28 }, 'star']]); if (!ok()) return; if (maid) return beats(ok, [...curtsy, [700, { head: 7 }, 'happy']]); await beats(ok, [[1100, { head: 8, hy: 6, lean: -3 }, 'shy'], [800, { head: -7, hip: 10 }, 'wink']]); },
  });
  const own2 = [(ok) => R.wink(ok), ...(maid ? [(ok) => R.tea(ok), (ok) => R.dust(ok)] : suit === 'twin' ? [(ok) => beats(ok, [1, -1, 1, -1, 1].map((k) => [260, { head: 15 * k, hip: -7 * k, hx: 5 * k }, k > 0 ? 'happy' : 'smile']))] : suit === 'bob' ? [(ok) => R.bobhair(ok)] : [])];
  const sulk = () => perform('sulk', async (ok) => { say(one(SAY.sulk)); feel('anger', 0); await beats(ok, [[350, { crouch: 20 }, 'angry'], [150, { legL: 80 }], [150, {}], [150, { legR: 80 }], [250, {}], [700, { turn: 180 }], [1500, { head: 5 }], [600, { turn: 130, head: -6 }], [900, { turn: 180, head: 0, sq: .02 }], [1200, { crouch: 20, sq: .03 }]]); if (!ok()) return; say(one(SAY.calm)); feel('dots'); await beats(ok, [[900, { turn: 40, head: 5, hy: 8 }, 'bored'], [900, { turn: 0, head: -7 }, 'smile']]); });
  function touch(p) {
    pet.classList.add('open'); lastTouch = Date.now(); if (mode === 'sleep') return wakeUp(); if (mode === 'five' && p === 'hand') return act(async (ok) => { rig.pose('w'); puff('star', 7); say(one(SAY.five)); feel('star'); await beats(ok, [[200, { hand: -24, sq: -.03 }, 'star'], [600, { jump: .3, hand: 10, legL: 50, legR: 50 }, 'happy'], [600, { hand: -10, head: 8 }]]); });
    if (!p || mode === 'sulk' || mode === 'play') return; if (mode === 'sneak' || mode === 'comic') return caught();
    if (mode === 'peek') return act(async (ok) => { lonely = 0; say(one(SAY.found)); feel('bang', 1500); puff('star', 5); jump(.4); await beats(ok, [[420, { sq: -.06, arm: 34 }, 'surprise'], [260, { crouch: 45 }, 'happy'], [900, { turn: 0, spin: 1, jump: .2 }], [500, { head: 9 }, 'proud']]); });
    if (lonely) { lonely = 0; return act(async (ok) => { say(one(SAY.again)); feel('heart'); puff('heart', 6); await beats(ok, [[200, { crouch: 45 }, 'star'], [420, { jump: .32, sq: -.05, arm: 34 }, 'happy'], [200, { crouch: 35 }], [420, { jump: .2, sq: -.04 }], [700, { head: 11, hip: 8 }, 'proud']]); }); }
    taps = [...taps.filter((t) => Date.now() - t < 3200), Date.now()]; if (taps.length >= 7) { taps = []; return sulk(); } return act((ok) => R[p === 'head' ? 'pat' : p === 'hair' && suit === 'twin' ? 'tail' : p === 'hair' && suit === 'bob' ? 'bobhair' : p === 'hand' && maid && Math.random() < .5 ? 'tea' : p](ok));
  }
  const snack = () => { const mad = mode === 'sulk'; return act(async (ok) => {
    const c = h('span.fx', { svg: icon('cookie', H * .15) }); room.append(c); const put = (px, py, s = 1, o = 1) => { c.style.left = `${px - H * .075}px`; c.style.bottom = `${py - H * .075}px`; c.style.scale = s; c.style.opacity = o; }; let cy = H * 1.75; const cX = cx(); put(cX, cy);
    rig.face('star'); feel('cookie', 1500); rig.aim({ hy: -14, lookY: -2, crouch: 45 }); for (let i = 0; i < 26 && ok(); i++) { cy -= H * .008; put(cX + Math.sin(i / 3) * 6, cy); if (i % 9 === 4) jump(.05); await later(22); } if (!ok()) { c.remove(); return; }
    rig.aim({ sq: -.06, hy: -12 }); jump(.42); for (let i = 0; i < 60 && ok(); i++) { cy -= H * .012; put(cX, cy); if (y + H * .84 >= cy) break; await later(16); } rig.face('eat'); puff('star', 3, .75);
    for (let i = 0; i < 9 && ok(); i++) { rig.face(i % 2 ? 'eat' : 'happy'); rig.aim({ sq: i % 2 ? .02 : 0, head: i % 2 ? 4 : -4 }); put(cx(), y + H * .8, 1 - i / 9, 1 - i / 10); await later(135); } c.remove(); if (!ok()) return;
    say(one(mad ? SAY.forgive : SAY.snack)); feel('heart'); puff('heart', 6); await beats(ok, [[250, { crouch: 40 }, 'happy'], [900, { turn: 0, spin: 1, jump: .22 }], [900, { head: 12, hip: 10 }, 'proud']]);
  }); };
  const highFive = () => perform('five', async (ok) => { rig.pose('w'); say(own ? '擊掌！按一下我的手。' : '擊掌！按我舉起來的手。', { ms: 5000 }); feel('bang', 0); for (let i = 0; i < 18 && ok(); i++) { rig.face(i % 6 === 5 ? 'blink' : 'star'); rig.aim({ hand: i % 2 ? -20 : 4, sq: i % 2 ? -.02 : .01, head: i % 2 ? 7 : -3, lean: i % 2 ? 3 : -2 }); await later(280); } if (!ok()) return; say(one(SAY.miss)); feel('sweat'); await beats(ok, [[1300, { hand: 10, head: -9, hy: 10 }, 'sad']]); });

  // ---------- 道具：會跟著身體動。座標和 rig.js 的原圖相同 ----------
  function hold(k, ux, uy, size, behind, onClick) { prop?.el.remove(); prop = null; if (!k) return; const el = h('span.pet-prop' + (behind ? '.behind' : ''), { svg: icon(k, 24), onClick }); if (onClick) el.classList.add('hit'); pet.append(el); prop = { el, ux, uy, size }; follow(); }
  function follow() {
    if (!prop) return; const u = H / 1060, p = rig.p, s = prop.size * u, k = Math.PI / 180, top = prop.uy < 300, px = prop.ux + p.lean * k * clamp(655 - prop.uy, 0, 455) + (top ? p.head * k * (292 - prop.uy) + p.hx : 0), py = 1110 - (1110 - (prop.uy + p.crouch + (top ? p.hy : 0))) * (1 - p.sq) - p.lift;
    prop.el.style.width = prop.el.style.height = `${s}px`; prop.el.style.transform = `translate(${(px - 205) * u - s / 2}px,${(py - 55) * u - s / 2}px) rotate(${p.lean + (top ? p.head : 0) + (prop.a || 0)}deg)`;
  }

  // ---------- 被稱讚：拿抱枕遮臉，轉過去偷笑 ----------
  async function bashful(ok) {
    say(one(SAY.shy)); feel('bang', 1000); await beats(ok, [[420, { crouch: 12, hy: -8, sq: -.03 }, 'surprise'], [700, { crouch: 18, head: 6, hy: 6 }, 'shy']]); if (!ok()) return; feel('heart', 0); hold('cushion', 434, 205, 250);
    await beats(ok, [1, -1, 1, -1, 1].map((k) => [170, { head: 5 * k, hip: 10 * k, crouch: 26 }, 'blink'])); if (!ok()) return; prop.uy = 268; await beats(ok, [[1000, { crouch: 20, head: 7 }, 'shy']]); if (!ok()) return; prop.uy = 205; await beats(ok, [[450, { crouch: 34, head: -5 }, 'blink']]);
    if (!ok()) return; hold(null); say(one(SAY.shy2)); feel('note', 0); await beats(ok, [[620, { turn: 180 }], ...[1, 0, 1, 0, 1, 0].map((k) => [130, { sq: k * .035, crouch: k * 14, head: k ? 5 : -5 }])]); if (!ok()) return; say(one(SAY.shy3)); feel('star'); puff('heart', 4); await beats(ok, [[600, { turn: 0 }, 'happy'], [420, { jump: .2, arm: 30, sq: -.04 }, 'star'], [700, { head: 9, hip: 9 }, 'proud']]);
  }

  // ---------- 偷吃餅乾、偷看漫畫，被點到就露餡 ----------
  const sneak = () => perform('sneak', async (ok) => {
    const from = Date.now(); await beats(ok, [[600, { turn: 40, lookX: -2, head: 4 }, 'focus'], [600, { turn: -40, lookX: 2, head: -4 }, 'focus'], [450, { turn: 90, lean: -3 }]]); if (!ok()) return; hold('cookie', 338, 246, 120, false, caught);
    for (let i = 0; ok() && Date.now() - from < 14000; i++) { await beats(ok, [[150, { turn: 90, head: -5, hy: 5, lean: -3 }], [150, { turn: 90, head: 2, lean: -3 }]]); if (!ok()) return; if (i % 3 === 0) { prop.size = Math.max(62, prop.size * .92); crumbs(); } if (i % 9 === 1) say(one(SAY.crunch), { ms: 1500 }); if (i % 13 === 12) { hold(null); await beats(ok, [[700, { turn: 0, head: 5, lookX: 2 }, 'eat'], [400, { turn: 90 }]]); if (!ok()) return; hold('cookie', 338, 246, 90, false, caught); } }
    if (!ok()) return; hold(null); feel('heart'); await beats(ok, [[500, { turn: 0 }, 'eat'], [260, { sq: .02 }, 'eat'], [260, {}, 'happy'], [900, { head: 8, hy: -6 }, 'proud']]);
  });
  function crumbs() { if (calm()) return; const u = H / 1060; for (let i = 0; i < 3; i++) { const e = h('span.fx.crumb'); pet.append(e); e.style.left = `${(prop.ux - 205 + rnd(-20, 20)) * u}px`; e.style.top = `${(prop.uy - 40) * u}px`; e.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${rnd(-26, 14)}px,${H * rnd(.3, .6)}px)`, opacity: 0 }], { duration: rnd(500, 900), easing: 'ease-in' }).finished.then(() => e.remove(), () => e.remove()); } }
  const comic = () => perform('comic', async (ok) => {
    const from = Date.now(); hold('comic', 434, 450, 270, false, caught); feel('note', 1800);
    for (let i = 0; ok() && Date.now() - from < 16000; i++) { await beats(ok, [[1100, { hy: 14, head: 7, lookY: 2 }, 'smile'], [900, { hy: 14, head: -5, lookY: 2 }, 'focus']]); if (!ok()) return; if (i % 2) { prop.a = -9; await later(220); if (!ok()) return; prop.a = 0; } else { say(one(SAY.reading), { ms: 1700 }); await beats(ok, [1, 0, 1, 0, 1, 0].map((k) => [120, { hy: 12, sq: k * .03, crouch: k * 12, head: k * 6 }, 'happy'])); } }
    if (!ok()) return; hold(null); say(one(SAY.back)); await beats(ok, [[500, { sq: -.06, hy: -14, arm: 26 }, 'blink'], [600, { head: 6 }, 'smile']]);
  });
  function caught() {
    const book = mode === 'comic', it = book ? 'comic' : 'cookie'; lastTouch = Date.now(); return act(async (ok) => {
      hold(it, book ? 434 : 340, book ? 450 : 250, book ? 270 : 110); say(one(book ? SAY.caught2 : SAY.caught)); feel('bang', 900); jump(.26); await beats(ok, [[330, { sq: -.06, turn: 0, arm: 32 }, 'surprise']]); if (!ok()) return;
      hold(it, 605, 600, book ? 230 : 140, true); feel('sweat', 0); await beats(ok, [[200, { crouch: 26, head: -6 }, 'ouch'], [700, { head: -12, lookX: -2.4, lean: -3 }, 'eat'], [500, { head: 10, lookX: 2.4, lean: 3 }, 'worry'], [600, { head: -10, lookX: -2.4 }, 'smile']]); if (!ok()) return;
      if (book) { say('……好啦，是漫畫。'); feel('tangle', 1800); await beats(ok, [[1100, { hy: 16, head: 8, crouch: 16 }, 'worry']]); if (!ok()) return; hold(null); say(one(SAY.back)); feel('bulb'); await beats(ok, [[400, { jump: .2, arm: 30 }, 'star'], [700, { head: 8 }, 'proud']]); return; }
      hold('cookie', 262, 575, 120); say(one(SAY.share)); feel('heart'); await beats(ok, [[1500, { arm: 20, head: 9, hy: 6 }, 'smile']]); if (!ok()) return; hold(null); puff('cookie', 3, .5); puff('heart', 4); await beats(ok, [[900, { head: -7, hip: 10 }, 'happy']]);
    });
  }

  // ---------- 很久沒理她：探頭、敲螢幕、和小狗演戲。只是找點事做，不會一直吵 ----------
  const peek = () => perform('peek', async (ok) => {
    lonely = 1; const at = x; sinkTo = H * 1.12; await later(700); for (const [i, k] of [.25, .8, .5].entries()) {
      if (!ok()) return; x = clamp(wide() * k - W() / 2, 0, wide() - W()); place(); rig.aim({ head: i === 1 ? -9 : 9 }); rig.face(i === 2 ? 'smile' : 'surprise'); sinkTo = H * (i === 2 ? .66 : .74); if (i !== 1) say(SAY.peek[i], { ms: 1700 }); await later(700);
      for (const d of [-2.4, 2.4, 0]) { if (!ok()) return; rig.to.lookX = d; await later(420); } if (!ok()) return; rig.face('blink'); await later(160); if (!ok()) return; rig.face('smile'); await later(400); if (!ok()) return; sinkTo = H * 1.12; await later(520);
    }
    if (!ok()) return; x = at; place(); sinkTo = 0; jump(.12); await beats(ok, [[700, { head: 6 }, 'happy']]);
  });
  const knock = () => perform('knock', async (ok) => {
    lonely = 1; if (pref.walk) await goTo((wide() - W()) / 2, ok); if (!ok()) return; zoomTo = pip ? 1.08 : 1.3; rig.pose('w'); await beats(ok, [[700, { lean: 4, head: 8 }, 'smile']]); if (!ok()) return; say(one(SAY.knock));
    for (let r = 0; r < 2; r++) { for (let i = 0; i < 3; i++) { if (!ok()) return; rig.aim({ hand: -16, sq: .012, lean: 5, head: 6 }); rig.kick('hy', 90); ring(); await later(150); if (!ok()) return; rig.aim({ hand: 12, lean: 4, head: 6 }); await later(190); } await beats(ok, [[800, { head: r ? -9 : 14, lookX: r ? -2 : 2, lean: 5 }, r ? 'star' : 'smile']]); } if (!ok()) return;
    say(one(SAY.knock2)); feel('heart'); zoomTo = 1; await beats(ok, [1, -1, 1, -1].map((k) => [190, { hand: k > 0 ? -24 : 8, head: 5 * k }, 'happy']));
  });
  function ring() { if (calm()) return; const u = H / 1060, e = h('span.fx', { svg: icon('ring', 40) }); pet.append(e); e.style.left = `${(585 - 205) * u - 20}px`; e.style.top = `${(318 - 55) * u - 20}px`; e.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.7)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).finished.then(() => e.remove(), () => e.remove()); }
  const skit = () => act(async (ok) => {
    lonely = 1; const dog = async (t) => { say(`小白球：「${t}」`, { ms: 2600 }); feel('dog', 0); await beats(ok, [1, -1, 1, -1, 1, -1].map((k) => [200, { hip: 11 * k, head: 10, hy: 10, lookX: 2, sq: k > 0 ? .02 : 0 }, 'talk'])); }, me = async (t, f) => { say(t, { ms: 2600 }); feel(null); await beats(ok, [[1500, { head: -8, hy: 6, lookX: 2 }, f]]); };
    for (const s of one([[['主人在忙嗎？'], ['在忙，我們小聲一點。', 'smile'], ['那可以吃餅乾嗎？'], ['……這個可以。', 'proud']], [['我今天也有工作。'], ['你的工作是什麼？', 'surprise'], ['睡覺和被抱。'], ['好，算你有認真上班。', 'happy']], [['骨頭！骨頭！'], ['接好喔，一、二……', 'focus']]])) { if (!ok()) return; await (s[1] ? me(...s) : dog(s[0])); }
    if (!ok()) return; const u = H / 1060, b = h('span.fx', { svg: icon('bone', 34) }); pet.append(b); b.style.left = `${(515 - 205) * u - 17}px`; b.style.top = `${(430 - 55) * u - 17}px`; if (!calm()) b.animate([{ transform: 'translate(0,0)', easing: 'ease-out' }, { transform: `translate(0,${-H * .5}px) rotate(300deg)`, easing: 'ease-in' }, { transform: 'translate(0,0) rotate(700deg)' }], { duration: 1000 }); rig.aim({ hy: -14, lookY: -2 }); rig.face('star'); await later(1000); b.remove(); if (!ok()) return; feel('heart'); puff('heart', 5, .55); await beats(ok, [[420, { jump: .2, sq: -.04 }, 'happy'], [900, { head: 12, hy: 12, lookX: 2 }, 'happy']]);
  });
  const SHOW = { ...(!plush ? {} : { skit: () => skit() }), shy: () => act(bashful), sneak: () => sneak(), comic: () => comic(), peek: () => peek(), knock: () => knock(), dream: () => nap() };
  /** 給設定頁：馬上看某個動作 */
  function show(k) { if (!rig || !SHOW[k]) return; set({ on: true }); lastTouch = Date.now(); if (ball) putAway(); pet.classList.remove('open'); SHOW[k](); }

  // ---------- 睡覺與做夢 ----------
  const nap = () => perform('sleep', async (ok) => {
    api('/api/dreams', undefined, false, { idle: true }).then((d) => { if (Array.isArray(d)) dreams = d; }).catch(() => {});
    say(one(SAY.sleep)); feel('zzz'); await beats(ok, [[900, { sq: -.06, hy: -16, arm: 26, lean: 4 }, 'surprise'], [700, { crouch: 20, head: 14, hy: 10 }, 'blink'], [450, { crouch: 95, head: 18, hy: 20, lean: 6 }, 'blink']]); if (!ok()) return; canvas.hidden = true; bed.hidden = false; const bw = Math.min(H * 1.12, wide() * .96), gap = (bw - W()) / 2; x = clamp(x, gap, Math.max(gap, wide() - W() - gap)); place(); hush(); pet.classList.add('asleep'); const face = (f) => bed.querySelector('image').setAttribute('href', `/mika/lie-${f}.webp?v=${ver}`); face('calm'); if (!calm()) bed.animate([{ transform: 'translateX(-50%) scale(.7,.5)', opacity: 0 }, { transform: 'translateX(-50%) scale(1.04,1.06)', opacity: 1, offset: .6 }, { transform: 'translateX(-50%)' }], { duration: 420, easing: 'ease-out' });
    const mine = dreams.flatMap((k) => TOPIC_DREAMS[k] || []); let nth = Math.floor(Math.random() * 9);
    for (let i = 0; ok(); i++) {
      await later(i ? rnd(2200, 4200) : 2400); if (!ok()) return; const topic = mine.length && (i % 3 < 2 || dreams[0] === 'calm') ? mine[nth++ % mine.length] : null; dream.dataset.topic = topic ? '1' : '';
      if (topic) { dream.replaceChildren(...topic.slice(0, 3).map((k) => h('span', { svg: icon(k, 26) }))); dream.hidden = false; face(one(['happy', 'talk', 'calm'])); if (topic[3]) say(topic[3], { ms: 3200 }); await later(rnd(4600, 6200)); if (!ok()) return; dream.hidden = true; face('calm'); continue; }
      const d = one(DREAMS), bad = d.includes('sweat'); dream.replaceChildren(...d.map((k) => h('span', { svg: icon(k, 26) }))); dream.hidden = false; face(bad ? 'worry' : one(['calm', 'happy', 'talk'])); if (Math.random() < .3) say(bad ? '鬧鐘……不要追我……' : one(SAY.half), { ms: 2600 }); await later(rnd(4200, 6000)); if (!ok()) return; dream.hidden = true; face('calm'); }
  });
  /** 第一下只是翻身嘟囔，再按一次才真的醒 */
  function wakeUp() {
    lastTouch = Date.now(); pet.classList.add('open'); if (Date.now() - wokeAt > 4000) { wokeAt = Date.now(); say(one(SAY.half)); bed.querySelector('image').setAttribute('href', `/mika/lie-worry.webp?v=${ver}`); if (!calm()) bed.animate([0, 2.5, -2.5, 1.5, 0].map((r) => ({ transform: `translateX(-50%) rotate(${r}deg)` })), { duration: 480 }); return; }
    wokeAt = 0; act(async (ok) => { say(one(SAY.wake)); feel('bang', 1400); jump(.3); await beats(ok, [[380, { sq: -.05 }, 'surprise'], [500, { crouch: 45, head: -8 }, 'bored'], [900, { sq: -.08, hy: -20, arm: 30, lean: -5 }, 'blink'], [260, { head: 14 }, 'ouch'], [260, { head: -14 }], [600, { head: 5 }, 'smile']]); });
  }

  // ---------- 丟接球：球有重力，抓起來就能丟 ----------
  function play() { const from = cx() < wide() / 2 ? .75 : .25; begin('play'); ball = { x: wide() * from, y: H * 1.5, vx: 0, vy: 0, a: 0, held: false, n: 0, t: Date.now(), at: 0, said: 0 }; toy.hidden = false; rig.face('star'); say(one(SAY.ball)); feel('ball'); jump(.2); paintMenu(); pet.classList.remove('open'); pet.contains(document.activeElement) && document.activeElement.blur(); }
  function putAway() { ball = null; toy.hidden = true; paintMenu(); }
  const toss = (hgt, to) => { ball.vy = Math.sqrt(2 * G() * H * hgt); const air = 2 * ball.vy / G(); ball.vx = clamp((to - ball.x) / air, -H * 3, H * 3); ball.at = Date.now(); };
  const aimFor = () => (mouse && mouse.y > H * .5 && Date.now() - mouse.t < 2500 && Math.random() < .75 ? mouse.x : clamp(ball.x + rnd(-1.3, 1.3) * H, H * .4, wide() - H * .4));
  function endRally() { if (ball.n >= 3) { const best = ball.n > pref.best; if (best) { pref.best = ball.n; keep(); } say(best ? `連續 ${ball.n} 下，新紀錄！` : `連續 ${ball.n} 下！最高紀錄 ${pref.best} 下。`); feel(best ? 'star' : 'sweat'); if (best) puff('star', 8); } ball.n = 0; }
  function ballTick(dt) {
    const b = ball, r = H * .1, n = Date.now(); if (!b.held) { b.vy -= G() * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * .8; } if (b.x > wide() - r) { b.x = wide() - r; b.vx = -Math.abs(b.vx) * .8; } const top = room.clientHeight - r; if (b.y > top) { b.y = top; b.vy = -Math.abs(b.vy) * .5; } if (b.y < r) { b.y = r; if (b.vy < -H * .5) { endRally(); b.vy *= -.68; } else b.vy = 0; b.vx *= .985; } b.a += b.vx * dt / r * 57; }
    toy.style.transform = `translate(${b.x - r}px,${-(b.y - r)}px) rotate(${b.a}deg)`; if (mode !== 'play') return; const dx = b.x - cx(), dy = b.y - (y + H * .9), side = Math.sign(dx) || 1; rig.to.lookX = clamp(dx / H * 3, -2.4, 2.4); rig.to.lookY = clamp(-dy / H * 2, -2.4, 2);
    if (b.held) { b.n = 0; rig.face('star'); rig.aim({ lean: clamp(dx / H * 8, -12, 12), head: clamp(dx / H * 11, -15, 15), hy: -8, crouch: 18 + Math.sin(n / 90) * 14, arm: 18 }, true); rig.turn(Math.abs(dx) > H * .7 ? -38 * side : 0); if (y === 0 && Math.random() < dt * 1.6) jump(Math.abs(dx) < H * .5 && dy > 0 ? .32 : .1); if (n - b.t > 4500 && n - b.said > 6000) { b.said = n; say(one(SAY.hold)); } return; }
    // 頂球、踢球、被打到
    if (Math.abs(dx) < H * .2 && dy > -H * .1 && dy < H * .16 && b.vy < 0 && n - b.at > 180) { if (Math.abs(b.vx) > H * 2.6) { b.vx *= -.45; b.vy = H * 1.2; b.at = n; rig.face('ouch'); rig.kick('head', side * -260); rig.kick('roll', side * -120); say(one(SAY.hit)); feel('tangle'); puff('star', 4); b.dazed = n + 700; return; } b.y = y + H * .9 + r; b.n++; toss(rnd(.55, .95), aimFor()); rig.kick('sq', .9); rig.kick('hy', 260); rig.face('happy'); if (b.n % 5 === 0) { puff('star', 6); feel('star'); say(`${b.n} 下！`, { ms: 1100 }); } return; }
    if (n < (b.dazed || 0)) return; if (b.y < H * .2 && Math.abs(dx) < H * .24 && Math.abs(b.vy) < H * 1.6 && n - b.at > 420) { toss(rnd(1.2, 1.7), aimFor()); rig.aim({ [side > 0 ? 'legR' : 'legL']: 120, [side > 0 ? 'stepR' : 'stepL']: 62 * side, lean: -12 * side, head: 8 * side, arm: 25 }); rig.kick('lean', -90 * side); rig.face('focus'); b.kick = n + 260; return; }
    if (n < (b.kick || 0)) return; const head = H * .95; let tx = b.x; if (b.vy > 0 || b.y > head) { const d = b.vy * b.vy + 2 * G() * Math.max(0, b.y - head), t = (b.vy + Math.sqrt(Math.max(0, d))) / G(); tx = b.x + b.vx * t; if (tx < r) tx = 2 * r - tx; if (tx > wide() - r) tx = 2 * (wide() - r) - tx; } const go = tx - cx(), dir = Math.sign(go);
    if (Math.abs(go) > H * .05) { const far = Math.abs(go) > H * .45, s = Math.min(Math.abs(go), H * (far ? 2.5 : 1.3) * dt); x += dir * s; rig.turn(far ? -45 * dir : 0); gait(dir, s, far); place(); if (rig.mood === 'happy' || rig.mood === 'focus') rig.face('surprise'); } else { rig.turn(0); rig.aim({ crouch: 22, hy: -10, head: clamp(dx / H * 20, -12, 12) }, false); rig.to.lookY = -2; if (n - b.at > 500 && rig.mood !== 'star') rig.face('star'); }
    if (n - b.t > 45000) { putAway(); act(async (ok) => { say(one(SAY.tired)); feel('sweat'); await beats(ok, [[500, { crouch: 45, head: 6, hy: 12 }, 'ouch'], [500, { crouch: 25 }, 'bored'], [500, { crouch: 45, hy: 12 }], [800, { sq: -.03 }, 'happy']]); }); }
  }
  let grab = null; toy.addEventListener('pointerdown', (e) => { if (!ball) return; e.preventDefault(); toy.setPointerCapture(e.pointerId); ball.held = true; ball.t = Date.now(); grab = [[e.timeStamp, e.clientX, e.clientY]]; });
  toy.addEventListener('pointermove', (e) => { if (!grab || !ball) return; if (!e.buttons) return letGo(e); const q = room.getBoundingClientRect(); ball.x = clamp(e.clientX - q.left, 0, wide()); ball.y = clamp(q.bottom - e.clientY, 0, room.clientHeight); grab.push([e.timeStamp, e.clientX, e.clientY]); grab = grab.filter((g) => e.timeStamp - g[0] < 110); });
  const letGo = (e) => { if (!grab || !ball) { grab = null; return; } const a = grab[0], dt = Math.max(16, e.timeStamp - a[0]) / 1000, m = H * 7; ball.held = false; ball.vx = clamp((e.clientX - a[1]) / dt, -m, m); ball.vy = clamp(-(e.clientY - a[2]) / dt, -m, m); ball.t = ball.at = Date.now(); grab = null; lastTouch = Date.now(); hush(); }; toy.addEventListener('pointerup', letGo); toy.addEventListener('pointercancel', letGo); toy.addEventListener('lostpointercapture', letGo);
  toy.addEventListener('click', (e) => { if (e.detail === 0 && ball) { ball.t = Date.now(); toss(1.4, cx()); } }); // 鍵盤

  // ---------- 自己找事做 ----------
  const stroll = () => perform('walk', async (ok) => { if (Math.random() < .3) feel('note'); await goTo(Math.random() * (wide() - W()), ok, Math.random() < .25 ? 2.2 : 1); if (ok()) { pref.at = x / Math.max(1, wide() - W()); keep(); } });
  const IDLE = [
    (ok) => { feel('question'); return beats(ok, [[900, { head: 17, hx: 6 }, 'smile'], [900, { head: -17, hx: -6 }, 'surprise'], [500, {}, 'smile']]); }, (ok) => beats(ok, [[1000, { turn: 42, lookX: -2, head: 5, lean: 4 }, 'smile'], [1000, { turn: -42, lookX: 2, head: -5, lean: -4 }], [400, { turn: 0 }]]),
    (ok) => beats(ok, [[900, { sq: -.07, hy: -20, arm: 32, lean: -6 }, 'blink'], [500, { crouch: 25, head: 8 }, 'happy']]), (ok) => { feel('note'); return beats(ok, [1, -1, 1, -1, 1, -1].map((k) => [380, { hip: 13 * k, head: 10 * k, lean: -4 * k }, k > 0 ? 'proud' : 'happy'])); },
    (ok) => { feel('heart'); return beats(ok, [[1300, { hy: 16, head: 14, sq: .02, crouch: 10 }, 'blink'], [600, { head: 8, hy: 6 }, 'happy']]); }, (ok) => beats(ok, [[240, { crouch: 45 }, 'smile'], [950, { turn: 0, spin: 1, jump: .16, arm: 24 }, 'happy']]), (ok) => beats(ok, [[600, { hy: 20, lookY: 2 }, 'smile'], [220, { legL: 80 }, 'proud'], [220, {}], [220, { legR: 80 }], [400, {}]]),
    (ok) => { feel('dots'); return beats(ok, [[1200, { hy: -6, head: 8, lookY: -2 }, 'focus'], [500, { head: -4 }, 'surprise']]); },
  ];

  IDLE.push(...own2);

  // ---------- 每一格 ----------
  const LINE = { ask: 'smile', happy: 'happy', star: 'star', proud: 'proud', sad: 'sad', worry: 'worry', surprise: 'surprise', focus: 'focus', smile: 'smile' };
  let line = 'smile', spoke = false, soft = false, quiet = 0, lastChat = 0;
  function tick(t) {
    if (stopped) return; raf = win().requestAnimationFrame(tick); const dt = clamp((t - prev) / 1000, .001, .05), n = Date.now(), still = calm(); prev = t;
    if (!drag && (y > 0 || vy > 0)) { vy -= G() * dt; y += vy * dt; if (y <= 0) { const hit = -vy; y = 0; vy = 0; rig.kick('sq', clamp(hit / H * .55, .3, 2.2)); rig.kick('crouch', clamp(hit / H * 150, 60, 700)); if (mode === 'fall') landed(hit); } place(); }
    if (run) { if (!run.ok()) { run.done(); run = null; } else { const d = run.to - x, fast = run.speed > 1.6, s = H * .62 * run.speed * dt, dir = Math.sign(d); rig.turn(-45 * dir); if (Math.abs(d) <= s) { x = run.to; const f = run.done; run = null; rig.aim(); rig.turn(0); f(); } else { x += dir * s; gait(dir, s, fast); } place(); } }
    if (sink !== sinkTo || zoom !== zoomTo) { const k = still ? 1 : 1 - Math.exp(-dt * 9); sink = Math.abs(sinkTo - sink) < .4 ? sinkTo : sink + (sinkTo - sink) * k; zoom = Math.abs(zoomTo - zoom) < .003 ? zoomTo : zoom + (zoomTo - zoom) * k; place(); }
    if (ball) ballTick(dt); if (!bubble.hidden && n > hideAt && !bubble.matches(':hover,:focus-within')) hush(); if (!emo.hidden && n > emoAt) feel(null);
    if (mode === 'stand') {
      if (mouse && n - mouse.t < 1800 && !still) { rig.to.lookX = clamp((mouse.x - cx()) / H * 2.2, -2.2, 2.2); rig.to.lookY = clamp((y + H * .88 - mouse.y) / H * 2, -2, 2); rig.to.head = clamp((mouse.x - cx()) / H * 3.5, -7, 7); } else { rig.to.lookX = rig.to.lookY = rig.to.head = 0; }
      if (n - stream < 420) { rig.face(Math.floor(n / 130) % 2 ? 'talk' : LINE[line] || 'smile'); spoke = true; } else if (spoke) { spoke = false; rig.face(stream ? LINE[line] || 'smile' : 'smile'); } if (n > nextBlink) { if (rig.mood === 'smile') { rig.face('blink'); later(120).then(() => rig.mood === 'blink' && mode === 'stand' && rig.face('smile')); } nextBlink = n + rnd(2200, 6000); }
      if (n > nextIdle) { nextIdle = n + rnd(6000, 13000); if (!busy && bubble.hidden && !pet.matches(':hover,:focus-within') && n - stream > 3000) { if (n < quiet) act(one([IDLE[1], IDLE[7]])); else if (n - lastChat < 150e3) act(one(IDLE)); else if (n - lastTouch > 5 * 60e3) nap(); else if (n - lastTouch > 110e3 && n > showAt) { showAt = n + 45e3; one(pref.walk && !still ? (!plush ? [peek, knock] : [peek, knock, skit]) : !plush ? [comic] : [skit])(); } else if (Math.random() < .13 && n > showAt) { showAt = n + 60e3; one([sneak, comic])(); } else if (pref.walk && !still && Math.random() < .5) stroll(); else act(one(IDLE)); } }
    }
    if (mode !== 'sleep' || !canvas.hidden) { rig.update(dt, { x, still }).draw(still); follow(); }
  }
  function landed(hit) { const dizzy = shook > 9 || hit > H * 4.6; shook = 0; act(async (ok) => { if (dizzy) { say(one(SAY.hard)); feel('tangle', 3200); await beats(ok, [[500, { crouch: 60 }, 'dizzy'], ...[1, -1, 1, -1].map((k) => [430, { roll: 7 * k, head: 14 * k, hip: -10 * k }]), [500, { head: 12 }, 'ouch'], [300, { head: -12 }], [500, {}, 'smile']]); } else { say(one(SAY.drop)); feel('star'); await beats(ok, [[260, { crouch: 50 }, 'blink'], [800, { sq: -.04, arm: 32, hy: -10 }, 'star']]); } }); }

  // ---------- 滑鼠與觸控 ----------
  const partAt = (e) => { const r = canvas.getBoundingClientRect(); return rig.part((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  body.addEventListener('pointerdown', (e) => { if (e.button) return; lastTouch = Date.now(); drag = { sx: e.clientX, sy: e.clientY, x, y, moved: false, part: mode === 'sleep' ? null : partAt(e), vx: 0, px: e.clientX, dir: 0 }; body.setPointerCapture(e.pointerId); });
  body.addEventListener('pointermove', (e) => {
    if (!drag) { const p = mode === 'sleep' ? null : partAt(e); body.style.cursor = p ? 'pointer' : 'grab'; if (p === 'head' && e.pointerType === 'mouse' && ['stand', 'rub', 'walk'].includes(mode)) { const d = rubX === null ? 0 : e.clientX - rubX; rubX = e.clientX; rub += Math.abs(d); if (rub > 60) stroke(d); } else { rub = 0; rubX = null; } return; }
    if (!e.buttons) { drop(); return; } // 放開的訊號漏掉時補救
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy; if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; if (ball) putAway(); begin('drag'); shook = 0; rig.hang(1); rig.face('surprise'); pet.classList.add('held'); say(one(SAY.drag)); feel('bang', 1200); }
    const d = e.clientX - drag.px; drag.px = e.clientX; drag.vx = drag.vx * .75 + d * .25; if (Math.abs(d) > 5 && Math.sign(d) !== drag.dir) { drag.dir = Math.sign(d); shook++; if (shook > 6) { rig.face('dizzy'); feel('tangle', 0); } } const s = Math.sin(Date.now() / 90) * 34; rig.aim({ roll: clamp(-drag.vx * 2.6, -34, 34), legL: 30 + s, legR: 30 - s, stepL: drag.vx * 2, stepR: drag.vx * 2, arm: 34, sq: -.04 }); x = drag.x + dx; y = clamp(drag.y - dy, 0, Math.max(0, room.clientHeight - H)); place();
  });
  const drop = () => { if (!drag) return null; const d = drag; drag = null; pet.classList.remove('held'); if (!d.moved) return d; pref.at = x / Math.max(1, wide() - W()); keep(); rig.hang(0); rig.aim({ sq: -.05, arm: 34 }); vy = 0; mode = pet.dataset.mode = 'fall'; if (y <= 0) landed(0); return null; };
  body.addEventListener('pointerup', () => { const d = drop(); if (d) touch(d.part); }); body.addEventListener('pointercancel', drop); body.addEventListener('lostpointercapture', () => drag?.moved && drop()); body.addEventListener('pointerleave', () => { rub = 0; rubX = null; });
  body.addEventListener('click', (e) => { if (e.detail === 0) touch('head'); }); // 鍵盤 Enter
  /** 滑鼠在頭上來回摸：頭會跟著手的方向倒 */
  function stroke(d) { lastTouch = Date.now(); rubAt = Date.now(); if (mode !== 'rub') perform('rub', async (ok) => { say(one(SAY.pat)); feel('heart', 0); rig.face('happy'); while (ok() && Date.now() - rubAt < 700) { puff('heart', 1); await later(420); } if (ok()) { feel('heart'); await beats(ok, [[700, { hy: -14, head: 9 }, 'proud']]); } }); rig.aim({ head: clamp(d * 1.6, -18, 18), hx: clamp(d * .8, -12, 12), crouch: 14, sq: .02 }, true); }
  const seen = (e) => { const r = room.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: r.bottom - e.clientY, t: Date.now() }; };
  const outside = (e) => { lastTouch = Date.now(); if (!pet.contains(e.target)) pet.classList.remove('open'); }; document.addEventListener('pointermove', seen, { passive: true }); document.addEventListener('pointerdown', outside);

  // ---------- 和聊天連動 ----------
  const free = () => !drag && mode !== 'fall';
  /** 工作中：先專心想，超過 12 秒開始苦惱，邊走邊想 */
  function working(first) { return perform('think', async (ok) => {
    const from = Date.now(), home = x; let told = false; if (first === 'shy') { const s = shy = {}; await bashful(ok); if (!ok() || s.over) return; shy = null; } else if (first === 'comfort') { say(one(SAY.comfort)); feel('heart'); await beats(ok, [[1500, { hy: 8, head: 9, lean: -4 }, 'sad']]); } else if (first === 'care') await beats(ok, [[1500, { hy: 8, head: 6 }, 'sad']]); else if (first === 'praise') { say(one(SAY.praise)); feel('heart'); puff('heart', 4); await beats(ok, [[300, { crouch: 35 }, 'happy'], [900, { jump: .2, head: 12, hip: 10 }, 'proud']]); } else if (first === 'scold') { feel('tear'); await beats(ok, [[1300, { hy: 16, head: 8, crouch: 14 }, 'sad']]); } else if (first === 'hello' || first === 'play') { feel(first === 'play' ? 'note' : 'heart'); await beats(ok, [[700, { jump: .15, head: 9, arm: 30 }, 'happy']]); }
    if (!ok()) return; if (first !== 'care') hush(); feel('dots', 0); for (let i = 0; ok(); i++) {
      const s = Date.now() - from, hard = s > 12000 && first !== 'care'; if (hard && !told) { told = true; say(one(SAY.long)); } if (hard) feel(i % 3 === 0 ? 'tangle' : i % 3 === 1 ? 'sweat' : 'dots', 0);
      const f = hard ? one(['worry', 'worry', 'bored', 'ouch']) : one(['focus', 'focus', 'smile']); rig.face(f); if (i % 3 === 2 && !calm()) { await goTo(home + (i % 2 ? 1 : -1) * H * rnd(.3, .8), ok); if (ok()) rig.face(f); } else await beats(ok, one([[[900, { turn: 40, head: 9, lookY: -2 }], [900, { turn: 40, head: -5, lookY: -2 }]], [[800, { turn: -40, head: 12, hy: -5 }], [170, { turn: -40, legR: 60 }], [170, { turn: -40 }], [170, { turn: -40, legR: 60 }], [500, { turn: -40 }]], [[700, { hy: 14, head: 14 }], [700, { hy: 10, head: -12 }]]]));
    }
  }); }
  function respond(tone) {
    if (tone === 'care') return act(async (ok) => { feel('heart', 6000); await beats(ok, [[2600, { hy: 8, head: 8, lean: -3 }, 'sad'], [1600, { head: 4 }, 'smile']]); });
    return act((ok) => ({
      worry: () => { feel('bang', 5000); return beats(ok, [[350, { crouch: 18, hy: -6 }, 'surprise'], [1500, { lean: -5, head: -7 }, 'worry'], [1400, { head: 6 }, 'focus']]); }, sad: () => { feel('sweat', 3500); return beats(ok, [[1200, { hy: 18, head: 11, crouch: 16 }, 'sad'], [250, { head: -8 }], [250, { head: 8 }], [800, { hy: 10 }, 'worry']]); },
      proud: () => { feel('bulb', 3200); puff('star', 4); return beats(ok, [[250, { crouch: 45 }, 'happy'], [500, { jump: .26, sq: -.04, arm: 30 }, 'star'], [1500, { hy: -12, head: 9, hip: 10, lean: -4 }, 'proud']]); }, star: () => { feel('star', 3500); puff('star', 9); return beats(ok, [[250, { crouch: 55 }, 'star'], [950, { turn: 0, spin: 1, jump: .42, arm: 32 }], [260, { crouch: 45 }], [600, { jump: .3, legL: 60, legR: 60 }, 'happy'], [700, { head: 10 }, 'star']]); },
      ask: () => { feel('question', 4000); return beats(ok, [[1700, { head: 18, hx: 8, lean: 4 }, 'smile'], [900, { head: 12 }, 'surprise']]); }, happy: () => { feel('heart'); return beats(ok, [[230, { crouch: 35 }, 'happy'], [450, { jump: .17, head: 8 }], [900, { head: -8, hip: 8 }, 'proud']]); },
    })[tone]());
  }
  /** 邊說邊換表情，身體也跟著小小動一下 */
  function speak(text) {
    line = lineTone(text); if (mode !== 'stand' || calm()) return; const k = Math.random() < .5 ? 1 : -1;
    ({ ask: () => rig.kick('head', 150 * k), happy: () => { rig.kick('hy', -170); rig.kick('hip', 60 * k); }, star: () => { rig.kick('sq', .5); rig.kick('hy', -260); }, proud: () => { rig.kick('hy', -200); rig.kick('head', 90 * k); }, sad: () => { rig.kick('hy', 170); rig.kick('head', 60 * k); }, worry: () => { rig.kick('hy', 110); rig.kick('lean', -60); }, surprise: () => rig.kick('sq', .6), focus: () => rig.kick('head', 110 * k) })[line]?.();
  }
  function onChat(e) {
    if (!free()) return; if (shy && ['step', 'stream', 'done'].includes(e.type)) { if (e.type === 'done') shy.over = true; return; } // 先不好意思完
    if (e.type === 'line') return speak(e.text); if (e.type === 'user') { lastTouch = lastChat = Date.now(); lonely = 0; line = 'smile'; const felt = heard(e.text); soft = ['comfort', 'care'].includes(felt); if (soft) quiet = Date.now() + 10 * 60e3; else if (['praise', 'play'].includes(felt)) quiet = 0; working(kudos(e.text) ? 'shy' : heard(e.text)); } else if (e.type === 'step') { if (mode === 'think') { feel(jobOf(e.title), 0); rig.kick('hy', -160); } } else if (e.type === 'stream') { stream = Date.now(); if (mode === 'think') { stand(); feel(null); } } else if (e.type === 'done' || e.type === 'fail') { stream = 0; lastChat = Date.now(); respond(soft && e.type === 'done' ? 'care' : toneOf(e.text, e.type === 'fail')); line = 'smile'; } else if (e.type === 'ask') hello('我需要你點頭一下！', { ms: 60000 }); else if (e.type === 'stop' && mode === 'think') stand(); }
  /** 和右邊聊天是同一段對話；開著小視窗時，答案也放進泡泡 */
  async function ask(text) {
    if (!text.trim()) return; if (busy || chat.busy) return say('我還在忙上一題，等我一下。'); busy = true; const r = await chat.say(text).catch((e) => ({ fail: e.message })); busy = false; if (stopped || !pip || !r) return;
    const plain = (r.fail || r.text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').trim() || '好了，回到對話看看。';
    say(plain.length > 420 ? plain.slice(0, 420) + '…' : plain, { ms: 60000, actions: [['知道了', () => {}], ...(plain.length <= 420 ? [] : [['看全文', () => window.focus()]])] });
  }
  const heardChat = (e) => onChat(e.detail); addEventListener('mika', heardChat);
  const hello = (text, opts) => act(async (ok) => { rig.pose('w'); feel('heart'); say(text, opts); await beats(ok, [[260, { crouch: 30, hand: 10 }, 'happy'], ...[1, -1, 1, -1, 1, -1].map((k) => [210, { hand: k > 0 ? -26 : 8, head: 6 * k, hip: 6 * k, ...(k > 0 ? { jump: .07 } : {}) }, 'happy']), [500, { head: 8 }, 'smile']]); });
  const news = (n) => { if (free() && !busy && mode !== 'play') hello(n > 1 ? `收件匣有 ${n} 則新的！` : '收件匣有新東西！', { actions: [['去看看', () => { window.focus(); go('inbox'); }], ['等等再說', () => {}]] }); };

  /** 提醒時間到：不管在做什麼都會停下來說 */
  const remind = (r) => { if (drag || busy) return; lastTouch = Date.now(); hello(r.private ? '有一則私密提醒，去收件匣看一下。' : `時間到囉：${r.body}`, { ms: 90000, actions: [['知道了', () => { api('/api/inbox').catch(() => {}); }], ...(r.private ? [] : [['10 分鐘後再說', async () => { await api('/api/reminders', { say: `10分鐘後 ${r.body.split('\n')[0]}` }); say('好，等一下再叫你。'); }]])] }); };

  // ---------- 按鍵、小視窗 ----------
  const canFloat = 'documentPictureInPicture' in window;
  function paintMenu() {
    const b = (label, fn) => btn(label, () => { lastTouch = Date.now(); return fn(); }, 'small'), box = h('input', { placeholder: '說點什麼', 'aria-label': `跟${sec()}說話` });
    menu.replaceChildren(b('摸摸頭', () => act((ok) => R.pat(ok))), b('餵餅乾', snack), ball ? b('收球', () => { putAway(); stand(); }) : b('丟球', play), b('擊掌', highFive), b('跳舞', () => act((ok) => R.dance(ok))), ...(maid ? [b('端茶', () => act((ok) => R.tea(ok)))] : suit === 'twin' ? [b('甩馬尾', () => act((ok) => R.tail(ok)))] : suit === 'bob' ? [b('撥頭髮', () => act((ok) => R.bobhair(ok)))] : []), b('睡覺', nap), ...(pip ? [] : [b('聊天', () => { document.querySelector('#chat textarea')?.focus(); }), canFloat ? b('放到桌面', float) : null, b('收起來', () => { set({ on: false }); toast('收起來了。按聊天框的頭像就會回來。'); })].filter(Boolean)));
    if (pip) menu.append(h('form', { onSubmit: (e) => { e.preventDefault(); const t = box.value; box.value = ''; ask(t); } }, box, h('button.btn.primary.small', { type: 'submit' }, '問')));
  }
  async function float() {
    if (pip) return pip.focus(); if (!canFloat) throw new Error('這個瀏覽器不支援，請用 Chrome 或 Edge 開啟 Mika_Chatbot'); set({ on: true });
    const w = await window.documentPictureInPicture.requestWindow({ width: 340, height: 540 }); window.cancelAnimationFrame(raf); if (ball) putAway(); pip = w; w.document.title = sec().trim(); w.document.documentElement.lang = 'zh-Hant-TW'; w.document.head.append(h('link', { rel: 'stylesheet', href: new URL('/style.css', location.href).href })); w.document.body.className = 'pet-window'; w.document.body.append(room, menu); room.append(bubble); w.document.addEventListener('pointermove', seen, { passive: true }); paintMenu(); w.addEventListener('resize', fitRoom);
    w.addEventListener('pagehide', () => { pip = null; if (stopped) return; if (ball) putAway(); pet.append(menu, bubble); stage.append(room); pet.classList.remove('open'); paintMenu(); fitRoom(); stand(); set({}); raf = requestAnimationFrame(tick); }, { once: true });
    setTimeout(() => { if (!pip) return; fitRoom(); x = (wide() - W()) / 2; place(); raf = w.requestAnimationFrame(tick); hello('我可以待在你看得到的地方了！'); }, 150);
  }
  function fitRoom() { resize(); x = pref.at * Math.max(0, wide() - W()); place(); }
  function set(p) { Object.assign(pref, p); keep(); room.hidden = !pref.on && !pip; document.body.classList.toggle('has-pet', pref.on && !pip); fitRoom(); }
  const onResize = () => !pip && fitRoom(); addEventListener('resize', onResize);
  canvas.style.cssText = `left:${(VIEW.x - 205) / 460 * 100}%;top:${(VIEW.y - 55) / VIEW.tall * 100}%;width:${VIEW.w / 460 * 100}%;height:${VIEW.h / VIEW.tall * 100}%`;
  stage.append(room); set({});
  createRig(canvas, look).then((r) => {
    if (stopped) return; rig = r; paintMenu(); stand(); raf = win().requestAnimationFrame(tick); if (fresh && pref.on) { try { sessionStorage.setItem(KEY, '1'); } catch { /* 沒關係 */ } setTimeout(() => mode === 'stand' && act((ok) => R.debut(ok)), 260); return; } const hr = new Date().getHours(); let greeted; try { greeted = sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, '1'); } catch { /* 沒關係 */ }
    if (!greeted && pref.on) setTimeout(() => { if (mode === 'stand') hello(one(hr < 5 || hr >= 23 ? SAY.late : hr >= 18 ? SAY.night : hr < 11 ? SAY.morning : SAY.day)); }, 900);
  }).catch((e) => { console.warn('桌面寵物沒有啟動：', e.message); room.remove(); document.body.classList.remove('has-pet'); stopped = true; });
  return { pref, own, plush, look, set, show, fit: () => !stopped && !pip && fitRoom(), float, canFloat, news: (n) => rig && !stopped && news(n), remind: (r) => rig && !stopped && remind(r), close() { stopped = true; tk++; win().cancelAnimationFrame(raf); removeEventListener('mika', heardChat); removeEventListener('resize', onResize); document.removeEventListener('pointermove', seen); document.removeEventListener('pointerdown', outside); pip?.close(); room.remove(); }, };
}

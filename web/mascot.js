// 角色的頭像和半身圖。換成自己的角色時，伺服器會用同樣的檔名送出新的圖；ver 用來避開瀏覽器的舊圖
const BUST = ['idle', 'happy', 'sleep', 'think']; let ver = 0;
export const setVer = (n) => { ver = n; };
export const mascot = (mood = 'idle', bust) => (bust ? `<span class="bust"><img src="/mika/bust-${BUST.includes(mood) ? mood : 'idle'}.webp?v=${ver}" alt=""></span>` : `<img src="/mika/head-${mood}.webp?v=${ver}" alt="">`);

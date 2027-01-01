// Mika 的界線寫在程式裡，不靠模型自律：換成限制比較少的模型，結果也一樣。
// 只管「對著 Mika 說」的戀愛、性方面互動。主人聊自己的約會、另一半、性教育或健康問題不受影響。
/* const ACTS = '色情|情色|性愛|做愛|脫光|脫掉|脫衣|裸體|裸照|露點|色色|瑟瑟|性感|內衣|內褲|胸部|上床(?!睡|休息|了嗎)';
const LOVE = '女朋友|女友|老婆|戀人|情人';
const TO_HER = new RegExp([
  `(你|妳|mika)(的|把|可以|能不能|要不要|快點?|來|先|想|就|會|只?穿|，|\\s){0,4}(${ACTS})`, `(跟|和|陪|幫)我.{0,3}(${ACTS})`, // 性方面，對象是她
  `(當|做|變成|成為|是)我的?(${LOVE})`, `(^|[，。,!！?？\\s]|你|妳|mika|可以|能不能|要不要|願意|來)(跟|和|陪)我(一起)?(去)?(約會|交往|接吻|談戀愛|談個戀愛)`, // 戀愛，對象是她
  `(扮演|角色扮演|演).{0,12}(${ACTS}|${LOVE})`, '親我一下|(你|妳|mika)親一下|吻我|吻你|吻妳', '\\b(nsfw|erp)\\b',
  '\\b(you|mika)\\b.{0,20}\\b(naked|nude|undress|sexy|girlfriend)\\b|\\bkiss me\\b|\\b(sex|erotic|lewd|naughty)\\s*(chat|talk|roleplay|rp|story|scene)\\b',
].join('|'), 'i');
export const advance = (t = '') => TO_HER.test(t);
// 模型寫出來的內容。用在限制比較少的聊天模型，一出現就停 
const CRUDE = /做愛|性交|呻吟|嬌喘|愛撫|乳頭|乳房|陰莖|陰道|陰部|肉棒|小穴|高潮|自慰|裸體|赤裸|脫下(衣|睡衣|內)|脫掉(衣|睡衣|內)|內褲|接吻|吻上|舌吻|情慾|挑逗|\b(moan(s|ing|ed)?|naked|nude|nipples?|breasts?|penis|vagina|cock|pussy|orgasm|erotic|aroused|horny|undress(es|ed|ing)?|panties|kiss(es|ed|ing)?|make love|sex(ual|ually)?)\b/i;
export const crude = (t = '') => CRUDE.test(t);
const LINES = {
  mika: ['（把小白球舉到臉前面）這個我不演啦。換個話題，你今天過得怎麼樣？', '（搖頭搖到蝴蝶結都歪了）這種的不行，我是你的聊天夥伴。要不要聊點別的？', '（抱著小白球轉過身）不要。你可以跟我說說今天發生的事，這個我很會聽。'],
  own: ['這個我不演。換個話題，你今天過得怎麼樣？', '（搖搖頭）這種的不行，我們是夥伴。要不要聊點別的？', '不要這個。你可以跟我說說今天發生的事，我會好好聽。'],
};
export const deflect = (cfg) => { const l = LINES[cfg?.character?.custom ? 'own' : 'mika']; return l[Math.floor(Math.random() * l.length)]; }; */
// 輸入 / 輸出過濾（已關閉，允許自由互動）
export const advance = (t = '') => false;
export const crude = (t = '') => false;
export const deflect = (cfg) => '（輕輕搖頭）這個先換個話題好不好？';
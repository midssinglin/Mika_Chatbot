// 讓一張立繪動起來：把圖切成網格，用骨架參數彎曲頭、身體、手腳和頭髮（WebGL2）。座標沿用原圖：腳底 y=1110，身體中線 x=434
import { bodyOf, CELLS as FACES, cellX, cellY } from './art.js';
/** 內建造型的蝴蝶結在哪裡 */
const BOWS = { base: { a: [[357, 136], [507, 136]], t: [[350, 136], [491, 136]] }, maid: { a: [[355, 154], [510, 154]] }, maid2: { a: [[354, 162], [512, 162]] }, twin: { a: [[351, 121], [520, 121]], t: [[352, 103], [520, 114]] }, bob: { a: [[356, 135], [506, 135]] } };
const NEAR = { shy: 'worry', wink: 'happy', ouch: 'worry', cry: 'sad', dizzy: 'worry', proud: 'happy', eat: 'happy', star: 'happy', sad: 'worry', focus: 'smile', bored: 'worry', worry: 'sad', angry: 'sad', surprise: 'star', talk: 'happy' };
export const VIEW = { x: -166, y: -150, w: 1200, h: 1290, tall: 1060 };
const VS = `#version 300 es
in vec2 a; uniform vec4 leg; uniform vec4 body; uniform vec4 head; uniform vec4 hair; uniform vec4 all; uniform vec4 move; uniform vec4 look; uniform float top; out vec2 uv; out vec2 raw; out float tear;
float ss(float a,float b,float v){ v=clamp((v-a)/(b-a),0.,1.); return v*v*(3.-2.*v); }
vec2 rot(vec2 p,vec2 c,float d){ float r=radians(d),k=cos(r),s=sin(r); p-=c; return c+vec2(k*p.x-s*p.y,s*p.x+k*p.y); }
void main(){ vec2 p=a; float side=1.-ss(433.,442.,a.x), t=ss(655.,1000.,a.y), kn=sin(3.14159*ss(690.,1060.,a.y));
  float up=mix(leg.y,leg.x,side); p.y-=up*t; p.x+=mix(1.,-1.,side)*abs(up)*.22*kn; p.x+=mix(leg.w,leg.z,side)*t;
  tear=side*(1.-side)*4.*(abs(leg.x-leg.y)+abs(leg.z-leg.w))*t;
  p.y+=body.z*(1.-ss(700.,1030.,a.y)); p.x+=mix(1.,-1.,side)*body.z*.3*kn;
  float w=ss(465.,540.,a.y)*(1.-ss(-14.,6.,a.x-mix(334.,300.,ss(535.,585.,a.y))))*(1.-ss(668.,700.,a.y)); p=rot(p,vec2(322.,488.),look.z*w);
  w=(1.-ss(330.,374.,a.y))*ss(543.,563.,a.x)*ss(248.,276.,a.y); p=rot(p,vec2(572.,374.),look.w*w);
  float dx=abs(a.x-434.); w=ss(200.,540.,a.y)*ss(84.,175.,dx)*(1.-ss(562.,604.,a.y)); p.x+=hair.x*w+hair.y*w*w; p.y-=abs(hair.x)*.18*w+hair.z*w*w;
  w=1.-ss(248.,430.,a.y); float f=exp(-(pow((a.x-434.)/62.,2.)+pow((a.y-205.)/64.,2.))); p.x+=look.x*(f*9.+w*3.); p.y+=look.y*(f*7.+w*2.);
  p=rot(p,vec2(434.,292.),head.x*w); p+=head.yz*w;
  p.x+=body.y*exp(-pow((a.y-640.)/170.,2.)); p=rot(p,vec2(434.,655.),body.x*(1.-ss(330.,680.,a.y))); p.y-=body.w*(1.-ss(400.,660.,a.y));
  p=rot(p,vec2(434.,mix(720.,95.,move.w)),all.z);
  p.y=1110.-(1110.-p.y)*(1.-all.x); p.x=434.+(p.x-434.)*(1.+all.x*.75)*all.y; p.y-=all.w; p+=move.xy;
  gl_Position=vec4((p.x-(${VIEW.x}.))/${VIEW.w}.*2.-1.,1.-(p.y+${-VIEW.y}.)/${VIEW.h}.*2.,0.,1.); uv=(a-vec2(205.,top))/vec2(460.,1115.-top); raw=a; }`;
const FS = `#version 300 es
precision highp float; in vec2 uv; in vec2 raw; in float tear; uniform sampler2D base,faces; uniform vec4 cell; out vec4 c;
void main(){ if(tear>14.||uv.y<0.) discard; c=texture(base,uv); if(cell.x>=0.){ vec2 q=(raw-vec2(cell.z,cell.w))/vec2(165.,130.); if(q.x>.02&&q.x<.98&&q.y>.02&&q.y<.98){ vec2 e=smoothstep(vec2(.02),vec2(.09),q)*(1.-smoothstep(vec2(.91),vec2(.98),q)); c=mix(c,texture(faces,(cell.xy+q)/vec2(8.,4.)),e.x*e.y); } } }`;
// 參數：[回彈力, 阻尼]。數字越大越快到位
const SPRING = { legL: [260, 22], legR: [260, 22], stepL: [240, 24], stepR: [240, 24], lean: [120, 13], hip: [120, 13], crouch: [260, 20], head: [110, 12], hx: [120, 14], hy: [120, 14], lookX: [70, 15], lookY: [70, 15], arm: [130, 11], hand: [220, 16], sq: [320, 15], roll: [110, 12], lift: [200, 20] };

/** art：這套造型怎麼畫（見 core/character.js 的 artOf）。有側面、背面圖就真的轉身；沒有就像紙片一樣翻面 */
export async function createRig(canvas, art) {
  const { base, faces, views, atlas, limbs, stride, top: edge } = await bodyOf(art), has = (v) => views.includes(v) || (v === 'a' && !!base['a-smile']), real = has('t') && has('s') && has('b');
  const p = Object.fromEntries(Object.keys(SPRING).map((k) => [k, 0])), v = { ...p }, to = { ...p }; let gl, prog, U, tex, count, angle = 0, angleTo = 0, face = 'smile', pose = 'a', hx = 0, hv = 0, hang = 0, time = Math.random() * 100, lastX = null, wind = 0;
  function setup() {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true }); if (!gl) throw new Error('這個瀏覽器不支援動畫');
    const sh = (k, src) => { const x = gl.createShader(k); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog)); gl.useProgram(prog);
    U = Object.fromEntries(['leg', 'body', 'head', 'hair', 'all', 'move', 'look', 'base', 'faces', 'cell', 'top'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    const nx = 92, ny = 96, pts = [], idx = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push(205 + 460 * i / nx, 15 + 1100 * j / ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; idx.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); const at = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0); count = idx.length;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); const T = (img, mip) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); return x; };
    tex = Object.fromEntries(Object.entries(base).map(([k, i]) => [k, T(i, true)])); tex.f = T(faces || Object.values(base)[0]); gl.uniform1i(U.base, 0); gl.uniform1i(U.faces, 1); gl.uniform1f(U.top, edge); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex.f); gl.activeTexture(gl.TEXTURE0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  }
  setup(); canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', setup);
  const LESS = { shy: 'worry', wink: 'happy', ouch: 'worry', cry: 'sad', dizzy: 'worry', proud: 'happy', eat: 'happy', star: 'happy', sad: 'worry', worry: 'sad', angry: 'worry', surprise: 'happy' }, fullFace = () => { for (let f = face, i = 0; i < 3; i++, f = LESS[f]) if (tex[`a-${f}`]) return `a-${f}`; return 'a-smile'; };
  const which = () => {
    const d = ((angle % 360) + 360) % 360, f = d > 180 ? 360 - d : d, want = f < 24 ? (pose === 'w' && has('w') ? 'w' : 'a') : f < 66 ? (has('t') ? 't' : 'a') : f < 122 ? (has('s') ? 's' : f < 90 || !has('b') ? 'a' : 'b') : has('b') ? 'b' : 'a';
    if (real) return { k: want, flip: d > 180 ? -1 : 1, thin: 1 - .16 * Math.abs(Math.sin(f * Math.PI / 60)) * (Math.abs(angleTo - angle) > 12 ? 1 : 0) };
    const c = Math.abs(Math.cos(angle * Math.PI / 180)), go = Math.min(1, Math.abs(angleTo - angle) / 40); return { k: want, flip: want === 's' ? (d > 180 ? -1 : 1) : want === 'a' && !has('b') && f > 90 ? -1 : 1, thin: Math.max(c, .78 + (.3 - .78) * go) }; };
  const faceOf = (k) => { for (let f = face, i = 0; i < 4; i++, f = NEAR[f] || 'smile') { const n = FACES.indexOf(`${k}-${f}`); if (n >= 0) return n; } return FACES.indexOf(`${k}-smile`); };
  return {
    p, to, get angle() { return angle; }, get facing() { return which(); }, busyTurning: () => Math.abs(angleTo - angle) > 6,
    /** 設定目標姿勢；沒寫到的回到 0 */
    aim(o = {}, only) { for (const k in to) if (k in o) to[k] = o[k]; else if (!only) to[k] = 0; }, kick(k, n) { v[k] += n; }, face(f) { face = f; }, get mood() { return face; }, pose(k) { pose = k; }, hang(n) { hang = n; },
    /** 轉向：0 正面、45 斜左、90 左、180 背面、-45 斜右、-90 右；spin 加轉幾圈 */
    turn(deg, spin = 0) { const now = angle; let d = ((deg - now) % 360 + 540) % 360 - 180; if (spin) d = ((deg - now) % 360 + 360) % 360 + 360 * (spin - 1) + (((deg - now) % 360 + 360) % 360 < 1 ? 360 : 0); angleTo = now + d; }, snap() { angle = angleTo; },
    reset() { this.aim(); face = 'smile'; pose = 'a'; hang = 0; this.turn(0); },
    update(dt, { x = 0, still = false } = {}) {
      dt = Math.min(.05, dt); time += dt; const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; if (lastX === null) lastX = x; wind = wind * .86 + (x - lastX) * .14; lastX = x;
      for (let i = 0; i < n; i++) { for (const k in SPRING) { const [s, d] = SPRING[k]; v[k] += ((to[k] - p[k]) * s - v[k] * d) * h; p[k] += v[k] * h; } const pull = -(v.head * .22 + v.hx * .5 + v.lean * .5 + v.roll * .35) - wind * 7 - (angleTo - angle) * .12; hv += ((pull - hx) * 70 - hv * 7.5) * h; hx += hv * h; }
      const da = angleTo - angle, top = 620 * dt; angle += Math.abs(da) < .4 ? da : Math.sign(da) * Math.min(Math.abs(da), top, Math.max(70 * dt, Math.abs(da) * 9 * dt)); if (still) { for (const k in to) { p[k] = to[k]; v[k] = 0; } hx = 0; angle = angleTo; }
      return this;
    },
    draw(still) {
      const dpr = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr); if (!W || gl.isContextLost()) return; if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT);
      const q = which(), g = q.flip, b = still ? 0 : Math.sin(time * 1.9), c = still ? 0 : Math.sin(time * .83 + 1), clamp = (n, m) => Math.max(-m, Math.min(m, n)), hh = clamp(hx, 95) * g;
      gl.bindTexture(gl.TEXTURE_2D, tex[atlas || q.k !== 'a' ? q.k : fullFace()]); const z = limbs ? stride : 0, legs = (g > 0 ? [p.legL, p.legR, p.stepL, p.stepR] : [p.legR, p.legL, -p.stepR, -p.stepL]).map((n) => n * z), front = 'awt'.includes(q.k), h1 = limbs ? 1 : .35;
      gl.uniform4f(U.leg, ...legs); gl.uniform4f(U.body, (p.lean + c * .5) * g, p.hip * g, p.crouch, b * 2.2); gl.uniform4f(U.head, (p.head * (limbs ? 1 : .55) + c * .9) * g, p.hx * g, p.hy, 0); gl.uniform4f(U.hair, (hh + c * 5) * h1, (hh * .5 + b * 4) * h1, Math.max(0, -v.lift * .03), 0);
      gl.uniform4f(U.all, p.sq, g * q.thin, p.roll * g, p.lift); gl.uniform4f(U.move, 0, 0, 0, hang); gl.uniform4f(U.look, p.lookX * g, p.lookY, limbs && front ? p.arm : 0, limbs && q.k === 'w' ? p.hand : 0);
      const i = atlas && front ? faceOf(q.k) : -1; gl.uniform4f(U.cell, i < 0 ? -1 : i % 8, i < 0 ? 0 : Math.floor(i / 8), cellX(q.k), cellY(art)); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    },
    /** 把畫面位置換成原圖座標，再判斷碰到哪裡。只有這些地方會有反應 */
    part(px, py) {
      const q = which(), ux = 434 + ((VIEW.x + px * VIEW.w) - 434) * q.flip, uy = VIEW.y + py * VIEW.h + p.lift; if (art.kind !== 'mika') { const dx = Math.abs(ux - 434), up = pose === 'w' && has('w') && ux > 540 && uy > 255 && uy < 395; if (up) return 'hand'; if (uy > 45 && uy < 262 && dx < 112) return 'head'; if (uy > 1020 && uy < 1125 && dx < 105 && limbs) return 'feet'; if (uy > 560 && uy < 672 && dx > 118 && dx < 200) return 'hand'; if (uy > 130 && uy < 540 && dx > 112 && dx < 218 && ['twin', 'pony', 'long', 'wavy', 'braid'].includes(art.doll?.hair)) return 'hair'; return null; } const near = (x, y, r) => Math.hypot(ux - x, uy - y) < r;
      const set = art.set || 'base', bows = BOWS[set]; if (q.k !== 's' && q.k !== 'b' && ((q.k === 't' && bows.t) || bows.a).some(([bx, by]) => near(bx, by, set === 'twin' ? 32 : 25))) return 'bow';
      if (set === 'twin' && uy > 100 && uy < 540 && Math.abs(ux - 434) > 96 && Math.abs(ux - 434) < 225 && !(q.k === 'w' && ux > 545 && uy > 262)) return 'hair'; if (set === 'bob' && uy > 190 && uy < 278 && Math.abs(ux - 434) > 62 && Math.abs(ux - 434) < 112) return 'hair'; if (uy > 50 && uy < 170 && Math.abs(ux - 434) < 100) return 'head'; if (uy > 1030 && uy < 1125 && Math.abs(ux - 434) < 105) return 'feet';
      if (q.k === 'w' && ux > 545 && uy > 262 && uy < 385) return 'hand'; if (set === 'base' && 'at'.includes(q.k) && uy > 408 && uy < 592 && ux > (q.k === 't' ? 410 : 442) && ux < (q.k === 't' ? 548 : 582)) return 'dog'; if (uy > 578 && uy < 665 && ((ux > 212 && ux < 306) || (set !== 'base' && set !== 'maid2' && q.k === 'a' && ux > 562 && ux < 656))) return 'hand'; if (uy > 380 && uy < 570 && (ux < 292 || ux > 588) && ux > 225 && ux < 645) return 'hair'; return null;
    },
  };
}

import * as THREE from 'three';
import { bakeCubes, placeModel, instanceSize, parseTint, GD_TO_THREE, D2R } from './gd.js';
import { buildProps, buildDrawerFrames } from './props.js';

const $ = s => document.querySelector(s);
const status = $('#status'), loadtext = $('#loadtext');

// ---------------- 元プロジェクトから取れなかった設定(必要ならここを調整) ----------------
// 面テクスチャを「タイル状に繰り返す」立方体。scene-data.json には繰り返し設定が含まれていないため推定。
const REPEAT_OBJECTS = new Set(['大理石', '壁2', 'Floor', '屋根', '黒壁白壁', '台座']);
// 面の画像の向き。多くの立方体は 'Z'(縦面で画像の上が上)。壁2のみ 'Y'。
const ORIENT_Y = new Set(['壁2']);
// 半透明で描くもの
const GLASS = new Set(['ガラス', '窓', '自動ドア']);
// 当たり判定を持つ立方体
const SOLID = new Set(['黒壁白壁', '壁2', '外壁', '外壁正面', '大理石', 'トイレ', 'ガラス', '家具']);
// 描画しない(プレイヤーの目印)
const HIDDEN = new Set(['Camera']);
const EYE_HEIGHT = 2.2;       // 床上面からの目の高さ(m)
const PLAYER_RADIUS = 0.45;
const WALK_SPEED = 4.2;

// ---------------- three.js 基本 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer:coarse)').matches ? 1.25 : 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9cdee);
scene.fog = new THREE.Fog(0xa9cdee, 80, 260);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 300);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xfff3e0, 0x8a8070, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-25, 45, 20); scene.add(sun);

// GDevelop座標のまま入れて、world行列で three(y-up, m)へ変換する
const world = new THREE.Group();
world.matrixAutoUpdate = false;
world.matrix.copy(GD_TO_THREE);
scene.add(world);

// ---------------- データ ----------------
const data = await fetch('./scene-data.json').then(r => r.json());
const enc = p => encodeURI(p);

// テクスチャ(縮小画像を textures.json に内蔵。元画像サイズはタイル計算用に保持)
const TEX = await fetch('./textures.json').then(r => r.json());
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
async function loadTex(path) {
  if (texCache.has(path)) return texCache.get(path);
  const e = TEX[path];
  const p = e ? texLoader.loadAsync(e.src).then(t => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; return t;
  }).catch(() => null) : Promise.resolve(null);
  texCache.set(path, p); return p;
}

// ---------------- 実物写真に合わせた手描きテクスチャ ----------------
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// 商品棚の引き出し前面: 段ボール色の枠 + 窓 + ラベル (0=青 1=オレンジ 2=空)
function drawerTexture(variant) {
  const [c, g] = mkCanvas(256, 128);
  g.fillStyle = '#d9a95c'; g.fillRect(0, 0, 256, 128);
  for (let k = 0; k < 500; k++) { g.fillStyle = rnd() < .5 ? 'rgba(255,230,170,.18)' : 'rgba(90,50,10,.15)'; g.fillRect(rnd() * 256, rnd() * 128, 2, 2); }
  g.fillStyle = 'rgba(255,235,180,.55)'; g.fillRect(0, 0, 256, 4); g.fillRect(0, 0, 4, 128);
  g.fillStyle = 'rgba(80,45,10,.45)'; g.fillRect(0, 124, 256, 4); g.fillRect(252, 0, 4, 128);
  if (variant === 3) {                                                     // 最下段: 無地の扉(わずかな目地)
    g.strokeStyle = 'rgba(90,55,15,.35)'; g.lineWidth = 3; g.strokeRect(10, 10, 236, 108);
    g.fillStyle = 'rgba(255,235,185,.10)'; g.fillRect(13, 13, 230, 102);
    return toTex(c);
  }
  const x0 = 24, y0 = 18, w = 208, h = 92;
  g.fillStyle = '#4a2f12'; g.fillRect(x0, y0, w, h);                       // 窓の奥(影)
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0, y0, w, 7); g.fillRect(x0, y0, 7, h);
  if (variant < 2) {
    const col = variant === 0 ? '#1f55c4' : '#f08418';
    g.fillStyle = col; g.fillRect(x0 + 10, y0 + 9, w - 20, h - 22);        // ラベル
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x0 + 40, y0 + 46, 26, 31, 0, 0, 7); g.fill();   // 白い丸(商品写真)
    for (let k = 0; k < 4; k++) { g.fillStyle = ['#d33', '#333', '#e9a', '#e92'][k]; g.beginPath(); g.arc(x0 + 30 + (k % 2) * 20, y0 + 36 + ((k / 2) | 0) * 22, 6, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(x0 + 80, y0 + 20, 100, 9); g.fillRect(x0 + 80, y0 + 38, 70, 6); g.fillRect(x0 + 80, y0 + 52, 90, 5); g.fillRect(x0 + 80, y0 + 66, 60, 5);
  } else {
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, '#8d6b42'); gr.addColorStop(1, '#3b2a18');
    g.fillStyle = gr; g.fillRect(x0 + 8, y0 + 8, w - 16, h - 16);
  }
  g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.moveTo(x0, y0 + h); g.lineTo(x0 + 70, y0); g.lineTo(x0 + 110, y0); g.lineTo(x0 + 40, y0 + h); g.fill();   // ガラスの反射
  return toTex(c);
}
// 天井: 炭色の壁紙(細い筋目)。実物写真に合わせる。端でつながるよう上下左右にずらして描く
function ceilingTexture() {
  const [c, g] = mkCanvas(256, 256);
  g.fillStyle = '#423c37'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 420; k++) {
    const x = rnd() * 256, y = rnd() * 256, len = 18 + rnd() * 50, ang = -1.05 + (rnd() - .5) * .35;
    g.strokeStyle = rnd() < .6 ? 'rgba(210,190,170,' + (.03 + rnd() * .05) + ')' : 'rgba(10,8,6,' + (.08 + rnd() * .08) + ')'; g.lineWidth = 1;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len); g.stroke(); }
  }
  return toTex(c);
}

// 年表の壁(青→緑→黄→橙のグラデーション帯 + 丸い年号 + 縦書き風の文章列 + 下に写真列)
function timelineTexture() {
  const [c, g] = mkCanvas(1024, 256);
  g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, 1024, 256);
  const gr = g.createLinearGradient(0, 0, 1024, 0);
  gr.addColorStop(0, '#2a6fb0'); gr.addColorStop(.28, '#3aa66a'); gr.addColorStop(.55, '#a7c93a'); gr.addColorStop(.8, '#f2c230'); gr.addColorStop(1, '#ef8a28');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 92);
  const fade = g.createLinearGradient(0, 0, 0, 120); fade.addColorStop(0, 'rgba(247,246,241,0)'); fade.addColorStop(.75, 'rgba(247,246,241,0)'); fade.addColorStop(1, 'rgba(247,246,241,1)');
  g.fillStyle = fade; g.fillRect(0, 0, 1024, 120);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 34); g.lineTo(1024, 34); g.stroke();
  for (let x = 18; x < 1024; x += 22) { g.fillStyle = (x / 22) % 5 < 1 ? '#fff' : 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x, 34, (x / 22) % 5 < 1 ? 9 : 4, 0, 7); g.fill(); }
  for (let x = 14; x < 1010; x += 11) { g.fillStyle = 'rgba(60,60,60,' + (.25 + rnd() * .3) + ')'; g.fillRect(x, 62 + rnd() * 6, 2.5, 80 + rnd() * 24); }
  for (let x = 20, k = 0; x < 990; x += 46 + rnd() * 20, k++) { g.fillStyle = ['#5b7a9b', '#8aa17b', '#b79f6a', '#7d6a58', '#9bb0c4'][k % 5]; g.fillRect(x, 190, 38, 36); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 4, 194, 30, 10); }
  return toTex(c);
}
// ポスター(0=青緑「規模は三流 中身は一流」 / 1=橙「つなぐをつくる」): 縦書きの白い帯 + 人物の上半身
function posterTexture(v) {
  const [c, g] = mkCanvas(128, 300);
  g.fillStyle = v === 0 ? '#1d95b8' : '#f0a22e'; g.fillRect(0, 0, 128, 300);
  g.fillStyle = 'rgba(255,255,255,.92)'; for (let k = 0; k < 4; k++) g.fillRect(22 + k * 22, 22, 9, 90 - k * 8);
  for (let y = 120; y < 190; y += 8) { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(16, y, 96, 3); }
  g.fillStyle = v === 0 ? '#23252b' : '#f1d9c2'; g.beginPath(); g.arc(64, 218, 24, 0, 7); g.fill();                       // 頭
  g.fillStyle = v === 0 ? '#16171b' : '#fafafa'; g.beginPath(); g.moveTo(14, 300); g.lineTo(20, 252); g.quadraticCurveTo(64, 236, 108, 252); g.lineTo(114, 300); g.fill();   // 肩
  return toTex(c);
}
function tvTexture() {
  const [c, g] = mkCanvas(256, 144);
  const gr = g.createLinearGradient(0, 0, 256, 144); gr.addColorStop(0, '#15161a'); gr.addColorStop(1, '#050506');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 144);
  g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(150, 0); g.lineTo(210, 0); g.lineTo(90, 144); g.lineTo(30, 144); g.fill();
  return toTex(c);
}
// 打ち放しコンクリート天井(型枠の目地入り)
function concreteTexture() {
  const [c, g] = mkCanvas(256, 256);
  g.fillStyle = '#767269'; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 900; k++) { g.fillStyle = rnd() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 2 + rnd() * 6); }
  g.strokeStyle = 'rgba(30,28,24,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254);
  return toTex(c);
}

// 赤い花の絵(水色の背景に赤い点描の球)
function paintingTexture() {
  const [c, g] = mkCanvas(256, 128);
  g.fillStyle = '#a9d3e8'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#d9e9f0'; g.fillRect(0, 100, 256, 28);
  for (let k = 0; k < 900; k++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 78; const x = 128 + Math.cos(a) * r * 1.05, y = 56 + Math.sin(a) * r * .62; g.fillStyle = rnd() < .8 ? 'rgba(232,40,20,.9)' : 'rgba(255,120,40,.9)'; g.beginPath(); g.arc(x, y, 2 + rnd() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(90,90,100,.8)'; g.lineWidth = 1.5; for (let k = 0; k < 14; k++) { g.beginPath(); g.moveTo(128 + (k - 7) * 5, 92); g.lineTo(128 + (k - 7) * 2, 126); g.stroke(); }
  return toTex(c);
}
function solidTexture(hex) { const [c, g] = mkCanvas(8, 8); g.fillStyle = hex; g.fillRect(0, 0, 8, 8); return toTex(c); }
// 2階以上の床: 灰色の市松カーペット(1枚=50cm角、2x2で100cm)
function carpetTexture() {
  const [c, g] = mkCanvas(256, 256);
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const light = (tx + ty) % 2 === 0;
    g.fillStyle = light ? '#c9cbd0' : '#8f929a'; g.fillRect(tx * 128, ty * 128, 128, 128);
    g.save(); g.beginPath(); g.rect(tx * 128, ty * 128, 128, 128); g.clip();      // 織り目は自分のマスの中だけに描く
    g.strokeStyle = light ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.18)'; g.lineWidth = 1;     // 織り目
    for (let k = -128; k < 128; k += 4) { g.beginPath(); if (tx === ty) { g.moveTo(tx * 128 + k, ty * 128); g.lineTo(tx * 128 + k + 128, ty * 128 + 128); } else { g.moveTo(tx * 128 + k + 128, ty * 128); g.lineTo(tx * 128 + k, ty * 128 + 128); } g.stroke(); }
    g.restore();
  }
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254); g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  return toTex(c);
}
const doorData = data.instances.filter(i => i.kind === 'cube' && i.name === '自動ドア');
const interiorDoorData = data.instances.filter(i => i.kind === 'cube' && i.name === 'ドア');
const cubes = data.instances.filter(i => i.kind === 'cube' && !HIDDEN.has(i.name) && !['自動ドア', 'ドア'].includes(i.name));
for (const i of cubes) {
  // 2階南側の引き出し棚は正面が室内側を向いていたため、180度反転して通路側へ向ける
  if (i.name === '商品棚' && i.y >= 700 && i.y <= 900 && i.angle === 180) i.angle = 0;
}
// 実物の写真に合わせた補正 (不要なら該当行を消すと元データどおりに戻る)
const hash01 = i => Math.abs(Math.sin(i.x * 12.9898 + i.y * 78.233 + i.z * 37.719) * 43758.5453) % 1;
// 実物: 最下段=無地の扉 / 下の2〜3段=空の窓が多い / 上の段=ラベル(通路の片側は青、反対側はオレンジ)
function drawerVariant(i) {
  const L = Math.round((i.z - 60) / 30), h = hash01(i), label = i.angle === 180 ? 1 : 0;
  if (L <= 0) return 3;
  if (L === 1) return h < .8 ? 2 : label;
  if (L === 2) return h < .5 ? 2 : label;
  return h < .12 ? 2 : label;
}
for (const i of cubes) {
  if (i.name === '商品棚') i.faces = { ...i.faces, bottom: 'proc:drawer' + drawerVariant(i), top: i.faces.front };   // 前面=窓付き、背面(top)は無地の段ボール色             // 引き出しの前面(通路側)に窓とラベル
  else if (i.name === '屋根' && i.z >= 450) {                                                         // 天井(下側): 内装仕上リストの階別色
    i.visible = { ...i.visible, back: true };
    const tex = i.x < -3000 ? 'proc:concrete' : i.z < 750 ? 'proc:ceiling' : i.z < 1250 ? 'proc:ceilGreen' : 'proc:ceilBlue';   // 2F黒 / 3F緑 / 4F濃青
    i.faces = { ...i.faces, back: tex };
  }
  else if (i.name === '黒壁白壁') {                                                                     // 引き出し室(貯蔵室)の壁は炭色のアクセント
    const inWing = i.x >= -3700 && i.x + i.w <= -840 && i.y >= 740 && i.y + i.h <= 2800;
    if (inWing) i.tint = '66;62;60';
    else if (i.y >= 640 && i.y < 760 && i.h <= 120 && i.w > 300 && i.x < -600) i.faces = { ...i.faces, bottom: 'proc:charcoal' };   // 仕切り壁の南面
  }
  else if (i.name === '車庫') i.faces = { ...i.faces, bottom: 'garage:' + (i.x < -3000 ? 0 : i.x < -2000 ? 1 : 2) };   // 立体駐車場のゲート(実物写真)
  else if (i.name === 'Floor') i.faces = { ...i.faces, front: 'proc:carpet' };                          // 灰色の市松カーペット
  else if (i.name === '大理石' && i.d <= 30 && i.rx % 180 === 0) i.faces = { ...i.faces, front: '' };      // 階段の踏面は白(大理石は蹴上げ側)
}
cubes.push(...buildProps().filter(i => i.name !== '台座'));
cubes.push(...buildDrawerFrames(cubes.filter(i => i.name === '商品棚' && i.z > 60)));      // 引き出しの飛び出した枠                                                              // 2階の家具・装飾(props.js)
const texPaths = [...new Set([
  ...cubes.flatMap(i => Object.entries(i.faces).filter(([f, p]) => p && i.visible[f]).map(([, p]) => p)),
  ...interiorDoorData.flatMap(i => Object.values(i.faces || {}).filter(Boolean))
])];
let n = 0;
const texs = new Map();
await Promise.all(texPaths.map(async p => { texs.set(p, await loadTex(p)); loadtext.textContent = `画像を読み込み中… ${++n}/${texPaths.length}`; }));
for (const v of [0, 1, 2, 3]) texs.set('proc:drawer' + v, drawerTexture(v));
texs.set('proc:carpet', carpetTexture());
texs.set('proc:ceiling', ceilingTexture());
texs.set('proc:concrete', concreteTexture());
texs.set('proc:ceilGreen', solidTexture('#9fc233'));
texs.set('proc:ceilBlue', solidTexture('#1e3a78'));
texs.set('proc:charcoal', solidTexture('#46423f'));
texs.set('proc:timeline', timelineTexture());
texs.set('proc:poster0', posterTexture(0));
texs.set('proc:poster1', posterTexture(1));
texs.set('proc:tv', tvTexture());
texs.set('proc:painting', paintingTexture());
const TILE = { 'proc:carpet': { w: 160, h: 160 }, 'proc:ceiling': { w: 200, h: 200 }, 'proc:concrete': { w: 200, h: 200 }, 'proc:ceilGreen': { w: 200, h: 200 }, 'proc:ceilBlue': { w: 200, h: 200 },
  'assets/image/IMG_9807.jpeg': { w: 110, h: 113 } };   // カーペットタイル(1枚=80)・大理石(400mm角相当)の実寸
const texInfo = p => TILE[p] ? TILE[p] : TEX[p] && texs.get(p) ? { w: TEX[p].w, h: TEX[p].h } : null;

// ---------------- 立方体(マテリアルごとに1メッシュへ焼き込み) ----------------
loadtext.textContent = '建物を組み立て中…';
const matCache = new Map();
function getMaterial(b) {
  const { path, i } = b.meta;
  const key = b.key;
  if (matCache.has(key)) return matCache.get(key);
  const glass = GLASS.has(i.name);
  const opts = { color: parseTint(i.tint).multiply(i.name === 'wood' ? new THREE.Color(1.9, 1.2, 1.0) : new THREE.Color(1, 1, 1)), map: path ? texs.get(path) || null : null, side: THREE.FrontSide };
  if (glass) { opts.transparent = true; opts.depthWrite = false; if (!path) opts.opacity = .32; }
  else if (/\.png$/i.test(path)) opts.alphaTest = .05;
  const m = i.materialType === 'Basic' ? new THREE.MeshBasicMaterial(opts)
    : new THREE.MeshStandardMaterial({ ...opts, roughness: .9, metalness: 0 });
  matCache.set(key, m); return m;
}
const batches = bakeCubes(cubes, {
  texInfo,
  orientationOf: name => ORIENT_Y.has(name) ? 'Y' : 'Z',
  repeatOf: name => REPEAT_OBJECTS.has(name),
  matKey: (i, face) => [i.faces[face] || '-', i.materialType, i.tint, GLASS.has(i.name) ? 'g' : '', REPEAT_OBJECTS.has(i.name) ? 'r' : ''].join('|'),
});
for (const b of batches.values()) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx.length > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  const mesh = new THREE.Mesh(g, getMaterial(b));
  mesh.frustumCulled = false;       // 焼き込みメッシュは範囲が広いので常時描画
  if (GLASS.has(b.meta.i.name)) mesh.renderOrder = 2;
  world.add(mesh);
}


// ---------------- 1階 螺旋階段の円形台座 ----------------
// props.js 側の四角形を重ねた台座は除外し、円形の大理石台と水盤に置き換える。
{
  const marble = new THREE.MeshStandardMaterial({ color: 0x88888f, roughness: .72 });
  const water = new THREE.MeshStandardMaterial({ color: 0x2e96eb, roughness: .22, metalness: .12 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(392, 392, 22, 64), marble);
  base.rotation.x = Math.PI / 2;
  base.position.set(225, -479, 1500);
  world.add(base);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(167, 167, 24, 64), water);
  basin.rotation.x = Math.PI / 2;
  basin.position.set(225, -467, 1500);
  world.add(basin);
}


// ---------------- ダウンライト(天井の丸い照明) ----------------
{
  const pos = [];
  for (const i of cubes) if (i.name === '屋根' && i.z >= 450 && i.z <= 520 && i.x > -3000) {
    const nx = Math.max(1, Math.floor(i.w / 260)), ny = Math.max(1, Math.floor(i.h / 260));
    for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) pos.push([(i.x + (a + .5) * i.w / nx) / 100, i.z / 100 - .02, (i.y + (b + .5) * i.h / ny) / 100]);
  }
  const geo = new THREE.CircleGeometry(.14, 16); geo.rotateX(Math.PI / 2);          // 下向き
  const lamps = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff1cc }), pos.length);
  const m = new THREE.Matrix4(); pos.forEach((p, k) => lamps.setMatrixAt(k, m.makeTranslation(p[0], p[1], p[2])));
  lamps.frustumCulled = false; scene.add(lamps);
}


// ---------------- ロビーのシャンデリア(白い球の房) ----------------
{
  const pos = []; let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 30; k++) { const a = r() * 6.283, rad = 20 + r() * 80, h = r() * 130; pos.push([(250 + Math.cos(a) * rad) / 100, (790 + h * (.4 + .6 * Math.sin(a * .5 + 1))) / 100, (1750 + Math.sin(a) * rad) / 100]); }
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.15, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }), pos.length);
  const m = new THREE.Matrix4(); pos.forEach((p, k) => bulbs.setMatrixAt(k, m.makeTranslation(p[0], p[1], p[2])));
  bulbs.frustumCulled = false; scene.add(bulbs);
}

// ---------------- 当たり判定(壁のOBB, GD座標) ----------------
const solids = cubes.filter(i => SOLID.has(i.name)).map(i => ({
  cx: i.x + i.w / 2, cy: i.y + i.h / 2, hw: i.w / 2, hh: i.h / 2, a: i.angle * D2R, z0: i.z, z1: i.z + i.d,
  rotated: i.rx % 360 !== 0 || i.ry % 360 !== 0,
}));

// ---------------- 3Dモデル (元GLBを軽量化して頂点カラーに焼き込んだもの) ----------------
const b64 = str => { const bin = atob(str), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u.buffer; };
const lin = new Float32Array(256); for (let k = 0; k < 256; k++) { const c = k / 255; lin[k] = c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }
const MODELS = await fetch('./models.json').then(r => r.json());
const modelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: 0, side: THREE.DoubleSide });
const KEEP_MODELS = new Set(['棚', '棚黒', '扉2']);          // ガンダム・車・機械などのGLBは一旦削除
const modelInsts = data.instances.filter(i => i.kind === 'model' && i.model && MODELS[i.model] && KEEP_MODELS.has(i.name));
const models = new Map();
for (const [url, m] of Object.entries(MODELS)) {
  const q = new Uint16Array(b64(m.pos)), pos = new Float32Array(q.length);
  for (let k = 0; k < q.length; k++) pos[k] = m.min[k % 3] + q[k] / 65535 * m.span[k % 3];
  const c8 = new Uint8Array(b64(m.col)), col = new Float32Array(c8.length);
  for (let k = 0; k < c8.length; k++) col[k] = lin[c8[k]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(m.idx32 ? new Uint32Array(b64(m.idx)) : new Uint16Array(b64(m.idx)), 1));
  g.computeVertexNormals();
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...m.bmin), new THREE.Vector3(...m.bmax));   // 元モデルの寸法のまま正規化する
  g.boundingSphere = new THREE.Sphere(g.boundingBox.getCenter(new THREE.Vector3()), g.boundingBox.getSize(new THREE.Vector3()).length() / 2);
  models.set(url, new THREE.Mesh(g, modelMat));
}
const modelObjs = [];
for (const i of modelInsts) {
  const m = models.get(i.model); if (!m) continue;
  const o = placeModel(m, i, data.objects[i.name], instanceSize(i));
  world.add(o); modelObjs.push({ o, x: i.x / 100, z: i.y / 100, r: Math.max(...instanceSize(i)) / 100 });
}
const MODEL_VIEW_DIST = 60;   // m。これより遠いGLBは描画しない(iPad負荷対策)

// ---------------- プレイヤー ----------------
const start = data.camera;                     // GD座標 (x,y,z,angle)
// スタート位置の床上面(Floorの上面)を探す
const floors = cubes.filter(i => i.name === 'Floor' && start.x >= i.x && start.x <= i.x + i.w && start.y >= i.y && start.y <= i.y + i.h);
const floorTop = floors.length ? Math.max(...floors.map(f => f.z + f.d)) : start.z;
let feetY = floorTop / 100, vy = 0;           // 足元の高さ(m)と落下速度
camera.position.set(start.x / 100, feetY + EYE_HEIGHT, start.y / 100);
// GDの前方向は (cos a, sin a) → three(x, z)。three のカメラは yaw=0 で -z を向く
let yaw = -(start.angle * D2R + Math.PI / 2), pitch = 0;
camera.rotation.set(pitch, yaw, 0);
let clip = true;
const setClip = v => { clip = v; $('#clipBtn').textContent = '壁: ' + (v ? 'ON' : 'OFF'); };
$('#clipBtn').onclick = () => setClip(!clip);

// ---------------- 床の当たり判定: 上面が水平な立方体の上に立つ(段差・階段・落下) ----------------
const NOT_FLOOR = new Set(['商品棚', 'Camera', 'ガラス', '窓', '屋根', '家具', '装飾', '引出枠']);
const floorBoxes = cubes.filter(i => !NOT_FLOOR.has(i.name) && i.rx % 180 === 0 && i.ry % 180 === 0 && i.w > 5 && i.h > 5).map(i => ({
  cx: i.x + i.w / 2, cy: i.y + i.h / 2, hw: i.w / 2, hh: i.h / 2, a: i.angle * D2R, top: (i.z + i.d) / 100,
}));
const STEP_UP = 0.6, GRAVITY = 24, FALL_LIMIT = -60;
function groundHeight(x, z) {                      // x,z: three座標(m)。足元+STEP_UP以下で最も高い上面
  const gx = x * 100, gy = z * 100; let best = null;
  for (const f of floorBoxes) {
    if (f.top > feetY + STEP_UP || (best !== null && f.top <= best)) continue;
    const c = Math.cos(-f.a), sn = Math.sin(-f.a), dx = gx - f.cx, dy = gy - f.cy;
    if (Math.abs(dx * c - dy * sn) <= f.hw && Math.abs(dx * sn + dy * c) <= f.hh) best = f.top;
  }
  return best;
}
function updateVertical(dt) {
  const g = groundHeight(camera.position.x, camera.position.z);
  if (!clip) { camera.position.y = feetY + EYE_HEIGHT; return; }      // 壁OFF中は高さ固定(自由に歩ける)
  if (g !== null && feetY <= g + 0.02 && vy <= 0) { feetY += Math.min(g - feetY, 12 * dt + 0.05) ; if (g - feetY < 0.001) feetY = g; vy = 0; }
  else { vy -= GRAVITY * dt; feetY += vy * dt; if (g !== null && feetY <= g) { feetY = g; vy = 0; } }
  if (feetY < FALL_LIMIT) { feetY = floorTop / 100; vy = 0; camera.position.x = start.x / 100; camera.position.z = start.y / 100; }
  camera.position.y = feetY + EYE_HEIGHT;
}

function collide() {
  if (!clip) return;
  const px = camera.position.x * 100, py = camera.position.z * 100;
  const r = PLAYER_RADIUS * 100, zlo = feetY * 100 + 62, zhi = (feetY + EYE_HEIGHT) * 100;
  let x = px, y = py;
  for (let pass = 0; pass < 2; pass++) for (const s of solids) {
    if (s.z1 < zlo || s.z0 > zhi) continue;
    const c = Math.cos(-s.a), sn = Math.sin(-s.a);
    const dx = x - s.cx, dy = y - s.cy;
    const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
    const qx = Math.max(-s.hw, Math.min(s.hw, lx)), qy = Math.max(-s.hh, Math.min(s.hh, ly));
    let ox = lx - qx, oy = ly - qy, d = Math.hypot(ox, oy);
    if (d >= r) continue;
    if (d < 1e-6) {          // 箱の中に入った場合は最も近い辺へ押し出す
      const ex = s.hw - Math.abs(lx), ey = s.hh - Math.abs(ly);
      if (ex < ey) { ox = Math.sign(lx || 1); oy = 0; d = -ex; } else { ox = 0; oy = Math.sign(ly || 1); d = -ey; }
    } else { ox /= d; oy /= d; }
    const push = r - d, nx = lx + ox * push, ny = ly + oy * push;
    const c2 = Math.cos(s.a), s2 = Math.sin(s.a);
    x = s.cx + nx * c2 - ny * s2; y = s.cy + nx * s2 + ny * c2;
  }
  camera.position.x = x / 100; camera.position.z = y / 100;
}

// ---------------- 入力 ----------------
loadtext.parentElement.style.display = 'none';
status.textContent = '';
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyC') setClip(!clip); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
let locked = false;
renderer.domElement.addEventListener('click', () => { if (matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock?.(); });
document.addEventListener('pointerlockchange', () => locked = document.pointerLockElement === renderer.domElement);
document.addEventListener('mousemove', e => { if (locked) { yaw -= e.movementX * .0022; pitch -= e.movementY * .0022; pitch = Math.max(-1.45, Math.min(1.45, pitch)); camera.rotation.set(pitch, yaw, 0); } });
// ---- タッチ操作: 画面左40%=移動(押した場所にスティックが出る) / 右60%=見回し ----
const joy = $('#joystick'), stick = $('#stick');
const isTouch = matchMedia('(pointer:coarse)').matches;
let joyId = null, jx = 0, jy = 0, jox = 0, joy0 = 0, lookId = null, lastX = 0, lastY = 0;
const JOY_MAX = 50, LOOK_SENS = 0.0065;
function setJoy(e) {
  let dx = e.clientX - jox, dy = e.clientY - joy0; const len = Math.hypot(dx, dy);
  if (len > JOY_MAX) { dx = dx / len * JOY_MAX; dy = dy / len * JOY_MAX; }
  jx = dx / JOY_MAX; jy = dy / JOY_MAX;
  stick.style.transform = `translate(${dx}px,${dy}px)`;
}
function endTouch(e) {
  if (e.pointerId === joyId) { joyId = null; jx = jy = 0; stick.style.transform = ''; joy.style.opacity = '.45'; }
  if (e.pointerId === lookId) lookId = null;
}
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  if (e.clientX < innerWidth * .4 && joyId === null) {
    joyId = e.pointerId; jox = e.clientX; joy0 = e.clientY;
    joy.style.display = 'block'; joy.style.opacity = '.9';
    joy.style.left = (jox - 58) + 'px'; joy.style.top = (joy0 - 58) + 'px'; joy.style.bottom = 'auto';
    cv.setPointerCapture(e.pointerId); setJoy(e);
  } else if (e.clientX >= innerWidth * .4 && lookId === null) {
    lookId = e.pointerId; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId);
  }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === joyId) setJoy(e);
  else if (e.pointerId === lookId) {
    yaw -= (e.clientX - lastX) * LOOK_SENS; pitch -= (e.clientY - lastY) * LOOK_SENS;
    pitch = Math.max(-1.45, Math.min(1.45, pitch)); camera.rotation.set(pitch, yaw, 0);
    lastX = e.clientX; lastY = e.clientY;
  }
});
cv.addEventListener('pointerup', endTouch); cv.addEventListener('pointercancel', endTouch);
cv.addEventListener('lostpointercapture', endTouch);
// iPad Safariのピンチ拡大・スクロール・長押しメニューが操作を奪うのを防ぐ
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());


// ---------------- タップ操作: 引き出し / 自動ドア / エレベーター ----------------
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const interactiveDrawers = data.instances.filter(i => i.name === '商品棚' && i.z >= 60 && i.z <= 300);
const openDrawers = new Map();
let activeDoor = false;
let doorSlide = 0;
const doorPanels = [];
// 自動ドアは個別メッシュ化して、開閉時に左右へスライドできるようにする
for (const i of doorData) {
  const geo = new THREE.BoxGeometry(i.w, i.d, i.h);
  const mat = new THREE.MeshStandardMaterial({ color: 0xcce7ef, transparent: true, opacity: .16, roughness: .08, metalness: .05, side: THREE.DoubleSide });
  const panel = new THREE.Mesh(geo, mat);
  panel.position.set(i.x + i.w/2, i.z + i.d/2, i.y + i.h/2);
  panel.userData.baseX = panel.position.x;
  panel.userData.side = doorPanels.length === 0 ? -1 : 1;
  
world.add(panel); doorPanels.push(panel);
}
const interiorDoors = [];
for (const i of interiorDoorData) {
  const path = i.faces?.front;
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, map: path ? texs.get(path) || null : null, side: THREE.DoubleSide, roughness: .85 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(i.w, i.h, i.d), material);
  mesh.position.set(i.x + i.w/2, i.z + i.d/2, i.y + i.h/2);
  mesh.rotation.z = i.angle * D2R;
  mesh.userData.baseX = mesh.position.x; mesh.userData.open = false; mesh.userData.slide = 0;
  world.add(mesh); interiorDoors.push(mesh);
}

// 既存の自動ドア箱は上で個別表示したので、通常の一括メッシュから除外
// エレベーターの乗り場位置(1F/2F/3F/4F)。ボタン付近でタップすると次階へ移動。
const elevatorButton = { x: -230, y: 25, z: 200, w: 30, h: 2, d: 120 };
let elevatorFloor = 0;
function nearestDrawer() {
  const p = camera.position;
  let best = null, bestD = Infinity;
  for (const d of interactiveDrawers) {
    const cx = (d.x + d.w/2)/100, cy = (d.y + d.h/2)/100, cz = (d.z + d.d/2)/100;
    const dist = Math.hypot(p.x-cx, p.z-cy, p.y-cz);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return bestD < 2.8 ? best : null;
}
function makeDrawerOverlay(d) {
  const key = d;
  const cx = d.x + d.w/2, cy = d.y + d.h/2, cz = d.z + d.d/2;
  const a = d.angle * D2R;
  const nx = Math.sin(a), ny = Math.cos(a); // GDの前方向
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(d.w, d.h, d.d),
    new THREE.MeshStandardMaterial({ color: 0xd9a95c, roughness: .86 })
  );
  // local axes -> world: x, height, depth
  mesh.position.set(cx, cz, cy);
  mesh.rotation.z = a;
  mesh.userData.drawer = d; mesh.userData.nx = nx; mesh.userData.ny = ny;
  world.add(mesh);
  return mesh;
}
function toggleNearestDrawer() {
  const d = nearestDrawer(); if (!d) return false;
  const existing = openDrawers.get(d);
  if (existing) {
    existing.userData.target = 0;
    existing.userData.closing = true;
  } else {
    const mesh = makeDrawerOverlay(d);
    mesh.userData.target = 48; mesh.userData.offset = 0;
    openDrawers.set(d, mesh);
  }
  return true;
}
function nearElevatorButton() {
  const x = elevatorButton.x/100, z = elevatorButton.y/100;
  return Math.hypot(camera.position.x-x, camera.position.z-z) < 3.2;
}
function useElevator() {
  if (!nearElevatorButton()) return false;
  elevatorFloor = (elevatorFloor + 1) % 4;
  const heights = [0, 5, 10, 15];
  feetY = heights[elevatorFloor];
  camera.position.y = feetY + EYE_HEIGHT; vy = 0;
  status.textContent = `エレベーター ${elevatorFloor+1}F`;
  return true;
}
function toggleEntranceDoor() {
  // 入口ドアの近くで操作した場合のみ開閉
  const near = Math.hypot(camera.position.x - 13.0, camera.position.z - 17.0) < 3.2;
  if (!near) return false;
  activeDoor = !activeDoor;
  return true;
}
function interactAtPointer(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.set(((e.clientX-rect.left)/rect.width)*2-1, -((e.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  // クリック位置を向いている時に近くの引き出しを操作
  if (hits.length && toggleNearestDrawer()) return true;
  if (hits.length) {
    const doorHit = interiorDoors.find(d => hits.some(h => h.object === d));
    if (doorHit) { doorHit.userData.open = !doorHit.userData.open; return true; }
  }
  if (useElevator()) return true;
  if (toggleEntranceDoor()) return true;
  return false;
}
renderer.domElement.addEventListener('pointerup', e => {
  if (e.pointerType === 'touch' || e.pointerType === 'mouse') {
    // 視点ドラッグ中は誤操作しない
    if (e.pointerType === 'touch' && lookId !== null) return;
    interactAtPointer(e);
  }
});

const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
let frames = 0, fpsT = 0;
function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta(), dt = Math.min(rawDt, .1);
  frames++; fpsT += rawDt; if (fpsT > .6) { status.textContent = Math.round(frames / fpsT) + ' FPS'; frames = 0; fpsT = 0; }
  if ((frames & 7) === 0) for (const m of modelObjs) m.o.visible = Math.hypot(m.x - camera.position.x, m.z - camera.position.z) - m.r / 2 < MODEL_VIEW_DIST;
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
  f += -jy; s += jx;
  const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  camera.position.addScaledVector(fwd, f * WALK_SPEED * dt).addScaledVector(right, s * WALK_SPEED * dt);
  collide();
  updateVertical(dt);
  for (const [d, mesh] of [...openDrawers.entries()]) {
    const target = mesh.userData.target || 0;
    mesh.userData.offset += (target - mesh.userData.offset) * Math.min(1, dt * 9);
    const nx = mesh.userData.nx, ny = mesh.userData.ny;
    const cx = d.x + d.w/2, cy = d.y + d.h/2, cz = d.z + d.d/2;
    mesh.position.set(cx + nx * mesh.userData.offset, cz, cy + ny * mesh.userData.offset);
    if (mesh.userData.closing && mesh.userData.offset < 1.5) { world.remove(mesh); openDrawers.delete(d); }
  }
  doorSlide += ((activeDoor ? 145 : 0) - doorSlide) * Math.min(1, dt * 5);
  doorPanels.forEach(p => { p.position.x = p.userData.baseX + p.userData.side * doorSlide; });
  for (const d of interiorDoors) {
    const target = d.userData.open ? 120 : 0;
    d.userData.slide += (target - d.userData.slide) * Math.min(1, dt * 5);
    d.position.x = d.userData.baseX + d.userData.slide;
  }
  renderer.render(scene, camera);
}
animate();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
$('#helpBtn').onclick = () => $('#help').style.display = 'block'; $('#closeHelp').onclick = () => $('#help').style.display = 'none';
window.__daio = { camera, world, scene, data };   // デバッグ用

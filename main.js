import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeCubes, placeModel, instanceSize, parseTint, GD_TO_THREE, D2R, instanceAABB } from './gd.js';
import { createDrawers, createDoors, createElevator, drawerRuns } from './interact.js';
import { buildProps } from './props.js';

const $ = s => document.querySelector(s);
const status = $('#status'), loadtext = $('#loadtext');
const BUILD_VERSION = 'Ver.42';
// 読み込み失敗時に無限ローディングにならないよう、通信に上限時間を設ける。
async function fetchJSON(path, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { const r = await fetch(path + (path.includes('?') ? '&' : '?') + 'v=42', { cache: 'no-store', signal: controller.signal }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return await r.json(); }
  finally { clearTimeout(timer); }
}
function showLoadError(err) { console.error(err); const e = $('#loaderror'); if (e) { e.style.display = 'block'; e.textContent = '読み込みに失敗しました。通信状態を確認して再読み込みしてください。 (' + (err?.message || '不明なエラー') + ')'; } if (loadtext) loadtext.textContent = '読み込みエラー'; }

// ---------------- 元プロジェクトから取れなかった設定(必要ならここを調整) ----------------
// 面テクスチャを「タイル状に繰り返す」立方体。scene-data.json には繰り返し設定が含まれていないため推定。
const REPEAT_OBJECTS = new Set(['大理石', '壁2', 'Floor', '屋根', '黒壁白壁', '台座', '床']);
// 面の画像の向き。多くの立方体は 'Z'(縦面で画像の上が上)。壁2のみ 'Y'。
const ORIENT_Y = new Set(['壁2']);
// 半透明で描くもの
const GLASS = new Set(['ガラス', '窓']);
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
const data = await fetchJSON('./scene-data.json');
const enc = p => encodeURI(p);

// テクスチャ(縮小画像を textures.json に内蔵。元画像サイズはタイル計算用に保持)
const TEX = await fetchJSON('./textures.json');
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
async function loadTex(path) {
  if (texCache.has(path)) return texCache.get(path);
  const e = TEX[path];
  const p = e ? Promise.race([
    texLoader.loadAsync(e.src),
    new Promise((_, reject) => setTimeout(() => reject(new Error('画像読み込みタイムアウト: ' + path)), 12000))
  ]).then(t => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; return t;
  }).catch(err => { console.warn('テクスチャをスキップします', path, err); return null; }) : Promise.resolve(null);
  texCache.set(path, p); return p;
}

// ---------------- 実物写真に合わせた手描きテクスチャ ----------------
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// 道路用アスファルト：暗いグレーに細かな骨材を散らす
function asphaltTexture() {
  const [c,g]=mkCanvas(512,512); g.fillStyle='#34383b'; g.fillRect(0,0,512,512);
  for(let k=0;k<18000;k++){ const v=70+Math.floor(rnd()*70); g.fillStyle='rgba('+v+','+v+','+v+', '+(0.12+rnd()*.25)+')'; const s=.5+rnd()*2; g.fillRect(rnd()*512,rnd()*512,s,s); }
  for(let k=0;k<90;k++){ g.strokeStyle='rgba(15,17,18,.18)'; g.lineWidth=.5+rnd()*1.5; g.beginPath(); const x=rnd()*512,y=rnd()*512; g.moveTo(x,y); g.lineTo(x+(rnd()-.5)*28,y+(rnd()-.5)*28); g.stroke(); }
  return toTex(c);
}
// 昇降式駐車台用アルミ縞板：シルバーの細かなリブ
function aluminumTexture() {
  const [c,g]=mkCanvas(256,256); const gr=g.createLinearGradient(0,0,0,256); gr.addColorStop(0,'#c9ced1'); gr.addColorStop(.5,'#8f999f'); gr.addColorStop(1,'#d9dddf'); g.fillStyle=gr; g.fillRect(0,0,256,256);
  for(let y=0;y<256;y+=16){ g.fillStyle='rgba(255,255,255,.34)'; g.fillRect(0,y,256,3); g.fillStyle='rgba(35,43,48,.28)'; g.fillRect(0,y+4,256,3); }
  for(let x=8;x<256;x+=32){ g.strokeStyle='rgba(255,255,255,.18)'; g.lineWidth=1; g.beginPath(); g.moveTo(x,0); g.lineTo(x,256); g.stroke(); }
  return toTex(c);
}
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

// 3階の床: ウォルナット色の板張り(1枚=幅30cm)
function walnutTexture() {
  const [c, g] = mkCanvas(256, 256);
  for (let k = 0; k < 8; k++) {
    const base = [96, 66, 44].map(v => v + (rnd() - .5) * 16);
    g.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`; g.fillRect(0, k * 32, 256, 32);
    for (let j = 0; j < 26; j++) { g.strokeStyle = rnd() < .5 ? 'rgba(30,18,10,.18)' : 'rgba(190,140,100,.12)'; g.lineWidth = 1; const y = k * 32 + rnd() * 32; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (rnd() - .5) * 4); g.stroke(); }
    g.fillStyle = 'rgba(15,10,6,.45)'; g.fillRect(0, k * 32, 256, 1.5);
    const cut = rnd() * 256; g.fillRect(cut, k * 32, 1.5, 32);
  }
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
const cubes = data.instances.filter(i => i.kind === 'cube' && !HIDDEN.has(i.name));
// 道路と重なっていた1Fのクリーム色Floorを分割し、道路の下に残らないようにする。
// 対象は実データのFloor (-3500,700,0,2625,1925,50)。道路部分だけを切り欠く。
for (let n=cubes.length-1;n>=0;n--) {
  const f=cubes[n];
  if (f.name==='Floor' && f.x===-3500 && f.y===700 && f.w===2625 && f.h===1925) {
    cubes.splice(n,1);
    const add=(x,y,w,h)=>{ if(w>1&&h>1) cubes.push({...f,x,y,w,h}); };
    // L字道路の縦辺はx=-4400〜-3050、横辺はy=1000〜2900。
    // 床の北側帯のうち縦辺に重なる左450GD分も除き、道路下にクリーム床が残らないようにする。
    add(f.x+450,f.y,f.w-450,300);          // 道路にかからない北側の残り床
  }
}
// 昇降式駐車台は固定メッシュに焼き込まず、操作で上下する独立3D部品として生成する。
const garageLiftInsts = cubes.filter(i => i.name === '車庫');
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
  if (i.name === '商品棚') { /* 動く引き出しとして別途作成 */ }   // 前面=窓付き、背面(top)は無地の段ボール色             // 引き出しの前面(通路側)に窓とラベル
  else if (i.name === '屋根' && i.z >= 450) {                                                         // 天井(下側): 内装仕上リストの階別色
    i.visible = { ...i.visible, back: true };
    const tex = i.x < -3000 ? 'proc:concrete' : i.z < 750 ? 'proc:ceiling' : i.z < 1250 ? 'proc:ceilGreen' : 'proc:ceilBlue';   // 2F黒 / 3F緑 / 4F濃青
    i.faces = { ...i.faces, back: tex };
    if (i.z <= 520) i.faces.front = 'proc:walnut';                                                    // 3階の床(上面)
  }
  else if (i.name === '黒壁白壁') {                                                                     // 引き出し室(貯蔵室)の壁は炭色のアクセント
    const inWing = i.x >= -3700 && i.x + i.w <= -840 && i.y >= 740 && i.y + i.h <= 2800;
    if (inWing) i.tint = '66;62;60';
    else if (i.y >= 640 && i.y < 760 && i.h <= 120 && i.w > 300 && i.x < -600) i.faces = { ...i.faces, [Math.cos(i.angle * D2R) >= 0 ? 'bottom' : 'top']: 'proc:charcoal' };   // 仕切り壁の南面
  }
  else if (i.name === '車庫') i.faces = { ...i.faces, top: 'proc:aluminum', bottom: 'proc:aluminum' };   // 昇降式駐車台：アルミシルバー床
  else if (i.name === 'Floor') i.faces = { ...i.faces, front: 'proc:carpet' };                          // 灰色の市松カーペット
  else if (i.name === '大理石' && i.d <= 30 && i.rx % 180 === 0) { i.faces = { ...i.faces, top: i.faces.front }; i.visible = { ...i.visible, top: true }; }   // 階段: 上面・蹴上げ(前後)を大理石に、側面は白
}
cubes.push(...buildProps());
// 1階のエレベーター前の壁は扉の位置までつながっていて乗り場が塞がっているため、扉の幅(x -502〜-275)だけ開口をあける
{
  const k = cubes.findIndex(i => i.name === '黒壁白壁' && i.z < -400 && Math.abs(i.x + 805) < 2 && Math.abs(i.y + 75) < 2 && i.w > 800);
  if (k >= 0) { const w = cubes[k]; cubes.splice(k, 1, { ...w, w: -502 - w.x }, { ...w, x: -275, w: w.x + w.w + 275 }, { ...w, x: -502, w: 227, z: -75, d: 75 }); }
}
// 動くもの: 引き出し / ドア / エレベーターは焼き込まず個別に作る
const drawerInsts = cubes.filter(i => i.name === '商品棚');
for (const i of drawerInsts) { i.angle = (i.angle + 180) % 360; i.variant = drawerVariant(i); }   // 元データは正面が内側 → 180°回して通路側へ
const doorInsts = cubes.filter(i => i.name === '自動ドア' || i.name === 'ドア');
const elevDoorInsts = cubes.filter(i => i.name === '扉' && i.x > -700 && i.x < -200 && i.z < 1000);
// 4F・5Fの乗り場扉は、既存3F扉の寸法・向き・テクスチャを引き継いで追加する。
// 既存シーンにある扉は1F〜3F分のみのため、上階の停止位置にも同じ開口を用意する。
const elevDoorTemplate = elevDoorInsts.find(i => i.z > 300);
if (elevDoorTemplate) {
  for (const dz of [500, 1000]) elevDoorInsts.push({ ...elevDoorTemplate, z: elevDoorTemplate.z + dz });
}
const elevFloorInsts = cubes.filter(i => i.name === 'エレベーター床');
const dynInsts = new Set([...drawerInsts, ...doorInsts, ...elevDoorInsts, ...elevFloorInsts, ...garageLiftInsts]);
const garageShutterInsts = cubes.filter(i => i.name === '扉' && i.x < -1500 && i.z < 0);
const bakeList = cubes.filter(i => !dynInsts.has(i) && !garageShutterInsts.includes(i));
const texPaths = [...new Set([...bakeList, ...doorInsts, ...elevDoorInsts].flatMap(i => Object.entries(i.faces).filter(([f, p]) => p && i.visible[f]).map(([, p]) => p)).concat(['assets/image/IMG_3736 (1).png']))];
let n = 0;
const texs = new Map();
await Promise.all(texPaths.map(async p => { texs.set(p, await loadTex(p)); loadtext.textContent = `画像を読み込み中… ${++n}/${texPaths.length}`; }));
for (const v of [0, 1, 2, 3]) texs.set('proc:drawer' + v, drawerTexture(v));
texs.set('proc:carpet', carpetTexture());
texs.set('proc:ceiling', ceilingTexture());
texs.set('proc:walnut', walnutTexture());
texs.set('proc:concrete', concreteTexture());
texs.set('proc:asphalt', asphaltTexture());
texs.set('proc:aluminum', aluminumTexture());
texs.set('proc:ceilGreen', solidTexture('#9fc233'));
texs.set('proc:ceilBlue', solidTexture('#1e3a78'));
texs.set('proc:charcoal', solidTexture('#46423f'));
texs.set('proc:timeline', timelineTexture());
texs.set('proc:poster0', posterTexture(0));
texs.set('proc:poster1', posterTexture(1));
texs.set('proc:tv', tvTexture());
texs.set('proc:painting', paintingTexture());
const TILE = { 'proc:walnut': { w: 240, h: 240 }, 'proc:carpet': { w: 160, h: 160 }, 'proc:ceiling': { w: 200, h: 200 }, 'proc:concrete': { w: 200, h: 200 }, 'proc:ceilGreen': { w: 200, h: 200 }, 'proc:ceilBlue': { w: 200, h: 200 },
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
  const white = (i.tint || '255;255;255') === '255;255;255';
  const prio = path ? 2 : white ? 0 : 1;                          // 同じ位置の重なり面: 貼り付き > 色付き > 白
  if (prio) { opts.polygonOffset = true; opts.polygonOffsetFactor = -prio; opts.polygonOffsetUnits = -prio; }
  if (glass) { opts.transparent = true; opts.depthWrite = false; if (!path) opts.opacity = .32; }
  else if (/\.png$/i.test(path)) opts.alphaTest = .05;
  const m = i.materialType === 'Basic' ? new THREE.MeshBasicMaterial(opts)
    : new THREE.MeshStandardMaterial({ ...opts, roughness: .9, metalness: 0 });
  matCache.set(key, m); return m;
}
const bakeOpts = {
  texInfo,
  orientationOf: name => ORIENT_Y.has(name) ? 'Y' : 'Z',
  repeatOf: name => REPEAT_OBJECTS.has(name),
  matKey: (i, face) => [i.faces[face] || '-', i.materialType, i.tint, GLASS.has(i.name) ? 'g' : '', REPEAT_OBJECTS.has(i.name) ? 'r' : ''].join('|'),
};
function geoFromBatch(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx.length > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  return g;
}
/** 1個のインスタンスを、中心が原点のグループとして作る(ドアなど動かすもの用) */
function bakeInstanceGroup(inst) {
  const c = { ...inst, x: -inst.w / 2, y: -inst.h / 2, z: -inst.d / 2 };
  const grp = new THREE.Group();
  for (const b of bakeCubes([c], bakeOpts).values()) { const mesh = new THREE.Mesh(geoFromBatch(b), getMaterial(b)); mesh.frustumCulled = false; grp.add(mesh); }
  return grp;
}
const batches = bakeCubes(bakeList, bakeOpts);
for (const b of batches.values()) {
  const mesh = new THREE.Mesh(geoFromBatch(b), getMaterial(b));
  mesh.frustumCulled = false;       // 焼き込みメッシュは範囲が広いので常時描画
  if (GLASS.has(b.meta.i.name)) mesh.renderOrder = 2;
  world.add(mesh);
}


// ---------------- 2F引き出し室の床を補完 ----------------
// 商品棚が並ぶ南西区画で床スラブが欠落し、B1駐車場が見えてしまうため、
// 既存2F床高さ(FLOOR=60GD)に合わせて室内範囲だけ床を追加する。
{
  const c=document.createElement('canvas'); c.width=512; c.height=512;
  const q=c.getContext('2d'); q.fillStyle='#aeb0b2'; q.fillRect(0,0,512,512);
  q.strokeStyle='#d0d1d2'; q.lineWidth=3;
  for(let v=0;v<=512;v+=256){q.beginPath();q.moveTo(v,0);q.lineTo(v,512);q.stroke();q.beginPath();q.moveTo(0,v);q.lineTo(512,v);q.stroke();}
  const carpet=new THREE.CanvasTexture(c); carpet.colorSpace=THREE.SRGBColorSpace;
  carpet.wrapS=carpet.wrapT=THREE.RepeatWrapping; carpet.repeat.set(4.2,2.3);
  const floorMat=new THREE.MeshStandardMaterial({map:carpet,color:0xd0d1d2,roughness:.96,metalness:0,side:THREE.DoubleSide});
  // 商品棚列の外周に合わせた床。台形建物の外周を越えない室内区画に限定。
  const floor=new THREE.Mesh(new THREE.BoxGeometry(2100,1150,12),floorMat);
  floor.position.set(-2250,1500,54); floor.name='2F_drawer_room_floor';
  floor.userData.fixedFloor=true; world.add(floor);
}



// ---------------- Bang & Olufsen風ステレオ（GD座標・1F階高の約1/3） ----------------
{
  // worldはGD座標を100分の1に変換するため、寸法・位置ともGD単位で指定する。
  const rig = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({color:0x101113,metalness:.48,roughness:.28});
  const black2 = new THREE.MeshStandardMaterial({color:0x292c2f,metalness:.62,roughness:.24});
  const silver = new THREE.MeshStandardMaterial({color:0xb8bec2,metalness:.86,roughness:.2});
  const cone = new THREE.MeshStandardMaterial({color:0x050607,metalness:.35,roughness:.4});
  const H=167, base=8; // 1F階高約500GDの1/3
  const box=(w,d,h,mat,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,d,h),mat);m.position.set(x,y,z);rig.add(m);return m;};
  const disc=(r,mat,x,y,z,depth=4)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,depth,32),mat);m.rotation.x=Math.PI/2;m.position.set(x,y,z);rig.add(m);return m;};
  // 中央の縦型メインスピーカー
  box(48,34,H,black,0,0,base+H/2); box(50,3,H-5,silver,0,-18,base+H/2);
  for(let k=0;k<6;k++){const r=k<2?11:9,z=base+H-22-k*25;disc(r,silver,0,-20,z,4);disc(r*.76,cone,0,-23,z,4);}
  // 左右の細身フロアスピーカー（銀色支柱と円形ドライバー）
  for(const x of [-72,72]){
    box(22,25,H,black,x,0,base+H/2);
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(3.5,4.5,48,20),silver);stem.position.set(x,0,base-24);rig.add(stem);
    const foot=new THREE.Mesh(new THREE.CylinderGeometry(17,17,3,24),black2);foot.position.set(x,0,base-48);rig.add(foot);
    for(let k=0;k<3;k++){const z=base+H-35-k*46;disc(5.5,silver,x,-14,z,3);disc(4,cone,x,-17,z,3);}
  }
  // 旧ソファ位置（x=-170付近）の左寄り。新しいソファは右端(x=245)に配置。
  rig.position.set(-1080,1980,-490);
  world.add(rig);
}

// ---------------- 1F道路・駐車設備の3D再現 ----------------
{
  // 道路は1F昇降台の上面と同じ高さ(-200GD)。駐車場前からエントランス前へL字につなぐ。
  const roadMat=new THREE.MeshStandardMaterial({map:texs.get('proc:asphalt'),roughness:.98,metalness:0});
  const asphaltMat=new THREE.MeshBasicMaterial({color:0x34383b,map:texs.get('proc:asphalt'),side:THREE.DoubleSide,depthWrite:true,polygonOffset:true,polygonOffsetFactor:-4});
  const roadBaseMat=new THREE.MeshStandardMaterial({color:0x34383b,roughness:1,metalness:0});
  // 駐車場前の横方向道路（従来部分）
  const road=new THREE.Mesh(new THREE.BoxGeometry(3600,1900,8),roadBaseMat); road.position.set(-2600,1950,-204); world.add(road);
  const roadTop=new THREE.Mesh(new THREE.PlaneGeometry(3600,1900),asphaltMat);
  roadTop.position.set(-2600,1950,-198.2); world.add(roadTop);
  // エントランス前へ向かう縦方向道路。横道路の左端で重ね、継ぎ目のないL字にする。
  const entranceRoad=new THREE.Mesh(new THREE.BoxGeometry(1350,1650,8),roadBaseMat);
  entranceRoad.position.set(-3725,175,-204); world.add(entranceRoad);
  const entranceRoadTop=new THREE.Mesh(new THREE.PlaneGeometry(1350,1650),asphaltMat);
  entranceRoadTop.position.set(-3725,175,-198.2); world.add(entranceRoadTop);
  // 路面外周のみを控えめに縁取り（L字の接続部には縁を置かない）。
  const edgeMat=new THREE.MeshStandardMaterial({color:0x777b7e,roughness:.9});
  for(const x of [-800]){ const e=new THREE.Mesh(new THREE.BoxGeometry(18,1350,12),edgeMat); e.position.set(x,1675,-198); world.add(e); }
  const entranceEdge=new THREE.Mesh(new THREE.BoxGeometry(18,1650,12),edgeMat); entranceEdge.position.set(-4400,175,-198); world.add(entranceEdge);
  const entranceEnd=new THREE.Mesh(new THREE.BoxGeometry(1350,18,12),edgeMat); entranceEnd.position.set(-3725,-650,-198); world.add(entranceEnd);
  // IMG_6894 2.pngを参考に、下部が鋼板・上部が格子の昇降式ゲートをThree.jsで構成
  const gateMat=new THREE.MeshStandardMaterial({color:0x969995,metalness:.58,roughness:.62});
  const gateEdgeMat=new THREE.MeshStandardMaterial({color:0x777e7c,metalness:.68,roughness:.48});
  // 道路側の操作盤プレート用ステンレス材質（Ver.32で未定義参照になっていた railMat を定義）
  const railMat=new THREE.MeshStandardMaterial({color:0xb7bdc0,metalness:.72,roughness:.38});
  const grilleMat=new THREE.MeshStandardMaterial({color:0xb8bbb5,metalness:.62,roughness:.5});
  const darkMat=new THREE.MeshStandardMaterial({color:0x171a19,roughness:.95});
  const shutterSpecs=garageShutterInsts.map(i=>({x:i.x,y:i.y,z:-500,w:i.w,h:1525}));
  // 3台目の開口にも同じ仕様のゲートを追加（既存の2枚と同じ寸法）
  if(shutterSpecs.length===2) shutterSpecs.push({x:-1775,y:975,z:-500,w:700,h:1525});
  // 3台それぞれに独立した昇降ゲートと道路側操作ボタンを設置
  window.garageShutters = [];
  window.garageShutterButtons = [];
  for(let idx=0;idx<shutterSpecs.length;idx++){
    const s=shutterSpecs[idx], panel=new THREE.Group(), frontY=s.y-10;
    const slats=[];
    const depth=12, frame=22, lowerH=s.h*.28, grilleH=s.h-lowerH-frame;
    const centerX=s.x+s.w/2;
    // 下部の連続したグレー鋼板
    const lower=new THREE.Mesh(new THREE.BoxGeometry(s.w-18,depth,lowerH),gateMat);
    lower.position.set(centerX,frontY,s.z+lowerH/2); panel.add(lower); slats.push(lower);
    // 上部格子の黒い奥板。格子の隙間から暗い開口が見える。
    const backing=new THREE.Mesh(new THREE.BoxGeometry(s.w-2*frame,3,grilleH),darkMat);
    backing.position.set(centerX,frontY+7,s.z+lowerH+grilleH/2); panel.add(backing); slats.push(backing);
    // 外周フレーム
    for(const x of [s.x+frame/2,s.x+s.w-frame/2]){
      const v=new THREE.Mesh(new THREE.BoxGeometry(frame,depth,s.h),gateEdgeMat);
      v.position.set(x,frontY,s.z+s.h/2); panel.add(v); slats.push(v);
    }
    for(const z of [s.z+lowerH,s.z+s.h-frame/2]){
      const h=new THREE.Mesh(new THREE.BoxGeometry(s.w,depth,frame),gateEdgeMat);
      h.position.set(centerX,frontY,z); panel.add(h); slats.push(h);
    }
    // 参考写真のように細い縦桟を多数並べ、上部を金属格子にする
    const innerW=s.w-2*frame, innerH=grilleH-frame;
    const vCount=Math.max(12,Math.round(innerW/25));
    for(let n=0;n<=vCount;n++){
      const x=s.x+frame+n*innerW/vCount;
      const bar=new THREE.Mesh(new THREE.BoxGeometry(4.5,depth-2,innerH),grilleMat);
      bar.position.set(x,frontY-1,s.z+lowerH+frame+innerH/2); panel.add(bar); slats.push(bar);
    }
    const hCount=Math.max(5,Math.round(innerH/70));
    for(let n=0;n<=hCount;n++){
      const z=s.z+lowerH+frame+n*innerH/hCount;
      const bar=new THREE.Mesh(new THREE.BoxGeometry(innerW,depth-2,4.5),grilleMat);
      bar.position.set(centerX,frontY-1,z); panel.add(bar); slats.push(bar);
    }
    // 参考写真の左右にある「後進乗込専用」表示板
    for(const x of [s.x+frame+18,s.x+s.w-frame-18]){
      const c=document.createElement('canvas'); c.width=96; c.height=420;
      const q=c.getContext('2d'); q.fillStyle='#f0eee4'; q.fillRect(0,0,96,420);
      q.strokeStyle='#777'; q.lineWidth=5; q.strokeRect(3,3,90,414);
      q.fillStyle='#171717'; q.font='bold 54px sans-serif'; q.textAlign='center'; q.textBaseline='middle';
      [...'後進乗込専用'].forEach((ch,j)=>q.fillText(ch,48,42+j*67));
      const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(25,150),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
      sign.rotation.x=Math.PI/2; sign.position.set(x,frontY-9,s.z+lowerH+grilleH/2); panel.add(sign); slats.push(sign);
    }
    // 上端の箱形カバーと左右の固定ガイドレール
    for(const x of [s.x+7,s.x+s.w-7]){ const rail=new THREE.Mesh(new THREE.BoxGeometry(14,24,s.h+12),gateEdgeMat); rail.position.set(x,frontY,s.z+s.h/2); world.add(rail); }
    const hood=new THREE.Mesh(new THREE.BoxGeometry(s.w+20,38,30),gateEdgeMat); hood.position.set(centerX,frontY,s.z+s.h+8); world.add(hood);
    world.add(panel);
    const rec={panel,slats,baseY:0,amt:0,target:0,spec:s}; window.garageShutters.push(rec);
    // 各車庫の道路側に「開／閉」ボタンを配置。ボタンは実際にタップできる3Dメッシュ。
    const plate=new THREE.Mesh(new THREE.BoxGeometry(112,12,285),railMat);
    plate.position.set(s.x+s.w/2,s.y+80,-100); world.add(plate);
    for(let b=0;b<4;b++){
      const colors=[0x36a66a,0xb94b45,0x4c9bd6,0xd6a84c];
      const mat=new THREE.MeshStandardMaterial({color:colors[b],metalness:.35,roughness:.4,emissive:colors[b],emissiveIntensity:.10});
      const btn=new THREE.Mesh(new THREE.CylinderGeometry(13,13,6,24),mat); btn.rotation.x=Math.PI/2; btn.position.set(s.x+s.w/2,s.y+73,-75-b*55);
      btn.userData.garageShutterIndex=idx; btn.userData.garageShutterAction=['open','close','liftUp','liftDown'][b];
      world.add(btn); window.garageShutterButtons.push(btn);
      const c=document.createElement('canvas'); c.width=160; c.height=64; const q=c.getContext('2d');
      q.fillStyle='#20262b'; q.fillRect(0,0,160,64); q.fillStyle='#ffffff'; q.font='bold 30px sans-serif'; q.textAlign='center'; q.textBaseline='middle'; q.fillText(['開','閉','上昇','下降'][b],80,33);
      const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
      const tag=new THREE.Mesh(new THREE.PlaneGeometry(36,14),new THREE.MeshBasicMaterial({map:t,side:THREE.DoubleSide})); tag.rotation.x=Math.PI/2; tag.position.set(s.x+s.w/2+32,s.y+65,-75-b*55); world.add(tag);
    }
  }
}

// ---------------- 3台分の昇降式駐車台（アルミ縞板・上下操作） ----------------
window.garageLifts = [];
const liftTopZ = -200, liftBottomZ = -1000;
const liftTopMat = new THREE.MeshStandardMaterial({map:texs.get('proc:aluminum'),color:0xe2e7ea,metalness:.78,roughness:.30});
const liftSideMat = new THREE.MeshStandardMaterial({color:0xb3bcc1,metalness:.82,roughness:.30});
for (const i of garageLiftInsts) {
  const g = new THREE.Group();
  const platformThickness=16, platformDepth=500; // 3m厚の塊ではなく、車体を載せられる薄型デッキ(奥行5m)。
  const platform = new THREE.Mesh(new THREE.BoxGeometry(i.w,platformDepth,platformThickness),[liftSideMat,liftSideMat,liftSideMat,liftSideMat,liftTopMat,liftSideMat]);
  platform.position.set(i.x+i.w/2,i.y+i.h/2,liftTopZ-platformThickness/2); g.add(platform);
  // 側面の短い補強リブで昇降台の厚みを見せる
  for (const x of [i.x+24,i.x+i.w-24]) { const rib=new THREE.Mesh(new THREE.BoxGeometry(18,platformDepth-24,24),liftSideMat); rib.position.set(x,i.y+i.h/2,liftTopZ-12); g.add(rib); }
  world.add(g);
  window.garageLifts.push({group:g,platform,inst:i,amt:1,target:1,topZ:liftTopZ,bottomZ:liftBottomZ});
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
const solids = bakeList.filter(i => SOLID.has(i.name)).map(i => ({
  cx: i.x + i.w / 2, cy: i.y + i.h / 2, hw: i.w / 2, hh: i.h / 2, a: i.angle * D2R, z0: i.z, z1: i.z + i.d,
  rotated: i.rx % 360 !== 0 || i.ry % 360 !== 0,
}));

// ---------------- 3Dモデル (元GLBを軽量化して頂点カラーに焼き込んだもの) ----------------
const b64 = str => { const bin = atob(str), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return u.buffer; };
const lin = new Float32Array(256); for (let k = 0; k < 256; k++) { const c = k / 255; lin[k] = c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }
const MODELS = await fetchJSON('./models.json');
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
let driveCar = null, driving = false, driveSpeed = 0;
for (const i of modelInsts) {
  const m = models.get(i.model); if (!m) continue;
  const o = placeModel(m, i, data.objects[i.name], instanceSize(i));
  world.add(o); modelObjs.push({ o, x: i.x / 100, z: i.y / 100, r: Math.max(...instanceSize(i)) / 100 });
}
// パサートは元GLBを直接読み込む(軽量化済みmodels.jsonには未収録のため)。
// 寸法・位置・向きはCADとの最終縮尺調整まで元データを維持する。
const passatInst = data.instances.find(i => i.kind === 'model' && i.name === 'パサート' && i.model);
const PASSAT_SIZE = [480,180,150]; // GLB長軸Xを維持: 全長4.8m(X)・幅1.8m(Y)・全高1.5m(Z)
if (passatInst) {
  try {
    const gltf = await Promise.race([new GLTFLoader().loadAsync('./' + encodeURI(passatInst.model)), new Promise((_, reject) => setTimeout(() => reject(new Error('車両モデルの読み込みがタイムアウトしました')), 12000))]);
    // GLBの長軸(X)を90°回して駐車台の奥行き(Y)に合わせる。
    const car = placeModel(gltf.scene, passatInst, data.objects[passatInst.name], PASSAT_SIZE);
    car.name = 'passat-display';
    driveCar = car; car.userData.driveYaw = car.rotation.z;
    // パサート直下も駐車場前道路と同じ連続アスファルト面（x=-4400..-800 / y=1000..2350）。車体下面を路面上面に合わせる。
    car.position.z = -199.4 + PASSAT_SIZE[2] / 2;
    world.add(car);
    modelObjs.push({ o: car, x: passatInst.x / 100, z: passatInst.y / 100, r: Math.max(...PASSAT_SIZE) / 100 });
  } catch (err) {
    console.warn('パサートGLBの読み込みに失敗しました', err);
  }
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

// ---------------- 床の当たり判定: 上面が水平な立方体の上に立つ(段差・階段・落下)。B1駐車場床も含む ----------------
const NOT_FLOOR = new Set(['商品棚', 'Camera', 'ガラス', '窓', '屋根', '家具', '装飾', '引出枠']);
const floorBoxes = bakeList.filter(i => (i.rx % 180 === 0 && i.ry % 180 === 0 && i.w > 5 && i.h > 5) && (!NOT_FLOOR.has(i.name) || (i.name === '屋根' && ((i.z >= 450 && i.z <= 1520) || i.z === -510 || i.z === -1000)))).map(i => ({
  cx: i.x + i.w / 2, cy: i.y + i.h / 2, hw: i.w / 2, hh: i.h / 2, a: i.angle * D2R, top: (i.z + i.d) / 100,
}));
// 昇降台の上面も歩行判定に登録し、上下操作に合わせて高さを更新する。
for (const lift of (window.garageLifts||[])) { lift.floorRef={cx:lift.inst.x+lift.inst.w/2,cy:lift.inst.y+lift.inst.h/2,hw:lift.inst.w/2,hh:250,a:0,top:lift.topZ/100}; floorBoxes.push(lift.floorRef); lift.currentZ=lift.topZ; }
// 追加した2F引き出し室床の歩行面
floorBoxes.push({cx:-2250,cy:1500,hw:1050,hh:575,a:0,top:0.60});
const STEP_UP = 0.6, GRAVITY = 24, FALL_LIMIT = -60;

// ---------------- 動くもの: 引き出し / ドア / エレベーター / 円形の台座 ----------------
// 引き出し: 1個ずつ。近くでタップすると前に飛び出す(もう一度で閉まる)
const brownTex = texs.get('assets/image/IMG_3736 (1).png');
// 引き出しの列: 当たり判定(壁と同じ扱い)と、列の上の天板
{
  const topMat = new THREE.MeshStandardMaterial({ map: texs.get('assets/image/IMG_3736 (1).png'), roughness: .9, metalness: 0 });
  for (const r of drawerRuns(drawerInsts, instanceAABB)) {
    solids.push({ cx: (r.minx + r.maxx) / 2, cy: (r.miny + r.maxy) / 2, hw: (r.maxx - r.minx) / 2, hh: (r.maxy - r.miny) / 2, a: 0, z0: r.z0, z1: r.z1, open: false });
    const lid = new THREE.Mesh(new THREE.BoxGeometry(r.maxx - r.minx + 2, r.maxy - r.miny + 2, 5), topMat);
    lid.position.set((r.minx + r.maxx) / 2, (r.miny + r.maxy) / 2, r.z1 + 2.5); world.add(lid);
  }
}
const drawerSys = createDrawers(world, drawerInsts, {
  side: new THREE.MeshStandardMaterial({ map: brownTex, roughness: .9, metalness: 0 }),
  front: [0, 1, 2, 3].map(v => new THREE.MeshStandardMaterial({ map: texs.get('proc:drawer' + v), roughness: .9, metalness: 0 })),
  frame: new THREE.MeshStandardMaterial({ color: 0xc68e44, roughness: .9, metalness: 0 }),
});
// ドア
const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe9f2, transparent: true, opacity: .2, roughness: .05, metalness: 0, depthWrite: false });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xbfc4ca, roughness: .35, metalness: 0 });
function glassDoorGroup(ab) {                                   // 透明ガラス + 銀色の枠
  const sx = ab.maxx - ab.minx, sy = ab.maxy - ab.miny, sz = ab.z1 - ab.z0, grp = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), glassMat); glass.renderOrder = 2; grp.add(glass);
  const bar = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), chromeMat); m.position.set(x, y, z); grp.add(m); };
  if (sy >= sx) { for (const k of [-1, 1]) bar(sx + 2, 7, sz, 0, k * (sy / 2 - 3.5), 0); for (const k of [-1, 1]) bar(sx + 2, sy, 8, 0, 0, k * (sz / 2 - 4)); }
  else { for (const k of [-1, 1]) bar(7, sy + 2, sz, k * (sx / 2 - 3.5), 0, 0); for (const k of [-1, 1]) bar(sx, sy + 2, 8, 0, 0, k * (sz / 2 - 4)); }
  return grp;
}

/** 両開き扉の1枚絵を、左右の扉に半分ずつ貼る: ±y を向く面の u を、扉全体の幅で計算し直す */
function remapHalfUV(grp, cx, X0, W) {
  grp.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.getAttribute('position'), nor = o.geometry.getAttribute('normal'), uv = o.geometry.getAttribute('uv');
    for (let k = 0; k < pos.count; k++) {
      if (Math.abs(nor.getY(k)) < .9) continue;
      const t = (cx + pos.getX(k) - X0) / W;
      uv.setX(k, nor.getY(k) > 0 ? t : 1 - t);              // 南向き(+y)は x と同じ向き、北向き(-y)は反転
    }
    uv.needsUpdate = true;
  });
}
const doorRecs = [], doorsByFloor = [];
for (const i of doorInsts) { i._ab = instanceAABB(i); i._axis = (i._ab.maxx - i._ab.minx) >= (i._ab.maxy - i._ab.miny) ? 'x' : 'y'; }
for (const i of doorInsts) {
  const ab = i._ab, ax = i._axis, c = ax === 'x' ? ab.cx : ab.cy;
  const mate = doorInsts.find(o => o !== i && o.name === i.name && Math.abs(o._ab.cx - ab.cx) < 400 && Math.abs(o._ab.cy - ab.cy) < 400 && Math.abs(o._ab.cz - ab.cz) < 100);
  const minSide = mate ? c < (ax === 'x' ? mate._ab.cx : mate._ab.cy) : true;                    // 両開きは外側の端に蝶番
  if (i.name === '自動ドア') {                                                                     // 自動ドア: 透明ガラスの引き戸
    const grp = glassDoorGroup(ab); grp.position.set(ab.cx, ab.cy, ab.cz);
    doorRecs.push({ group: grp, kind: 'auto', axis: ax, dir: minSide ? -1 : 1, len: ax === 'x' ? ab.maxx - ab.minx : ab.maxy - ab.miny, aabb: ab });
    continue;
  }
  // ドア: 手前に開く開き戸。蝶番の位置を原点とするピボットに載せ、z軸まわりに回す
  const hx = ax === 'x' ? (minSide ? ab.minx : ab.maxx) : ab.cx, hy = ax === 'y' ? (minSide ? ab.miny : ab.maxy) : ab.cy;
  const u = ax === 'x' ? { x: minSide ? 1 : -1, y: 0 } : { x: 0, y: minSide ? 1 : -1 };
  const body = bakeInstanceGroup(i); body.position.set(ab.cx - hx, ab.cy - hy, 0);
  const pivot = new THREE.Group(); pivot.add(body); pivot.position.set(hx, hy, ab.cz);
  doorRecs.push({ group: pivot, kind: 'swing', axis: ax, dir: 1, len: 0, aabb: ab, center: { x: ab.cx, y: ab.cy }, nrm: { x: -u.y, y: u.x } });
}
for (const i of elevDoorInsts) {                                // エレベーターの乗り場の扉(左右に割れて開く)
  // 各扉の中心高さから最も近い停止階を選ぶ。4F・5Fも同じ処理で対応。
  const landingTops = [-490, 60, 510, 1010, 1510];
  const k = landingTops.reduce((best, top, idx) => Math.abs(i.z - (top + 180)) < Math.abs(i.z - (landingTops[best] + 180)) ? idx : best, 0), hw = i.w / 2;
  doorsByFloor[k] = { aabb: instanceAABB(i) };
  [[i.x, -1], [i.x + hw, 1]].forEach(([x, dir]) => {
    const half = { ...i, x, w: hw }, hab = instanceAABB(half), grp = bakeInstanceGroup(half);
    grp.position.set(hab.cx, hab.cy, hab.cz);
    remapHalfUV(grp, hab.cx, i.x, i.w);
    doorRecs.push({ group: grp, kind: 'elev', axis: 'x', dir, len: hw, aabb: hab, elevIdx: k });
  });
}
const elev = createElevator(world, { x0: -612, x1: -135, y0: -436, y1: -61, doorX0: -502, doorX1: -275, startIdx: 1,
  floors: [{ name: '1F', top: -490 }, { name: '2F', top: 60 }, { name: '3F', top: 510 }, { name: '4F', top: 1010 }, { name: '5F', top: 1510 }] }, solids, floorBoxes, doorsByFloor);
// 各階の乗り場呼び出し盤：IMG_6919を参考にThree.jsの立体部品で再現。
// 上部に黒い階数表示窓、下部にステンレス面と丸型の上下ボタンを配置する。
const elevatorCallPanels = [], elevatorCallButtons = [];
const callPanelMat = new THREE.MeshStandardMaterial({ color: 0xaaa69d, metalness: .72, roughness: .32 });
const callPanelEdgeMat = new THREE.MeshStandardMaterial({ color: 0x514b45, metalness: .55, roughness: .42 });
const callDisplayMat = new THREE.MeshStandardMaterial({ color: 0x171717, metalness: .12, roughness: .42 });
const callIdleMat = new THREE.MeshStandardMaterial({ color: 0x8c8982, metalness: .48, roughness: .34, emissive: 0x15120f, emissiveIntensity: .12 });
const callLitMat = new THREE.MeshStandardMaterial({ color: 0xf1d9c5, metalness: .3, roughness: .28, emissive: 0xe9c9ae, emissiveIntensity: .9 });
function makeCallDisplay() {
  const c=document.createElement('canvas'); c.width=256; c.height=384; const q=c.getContext('2d');
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  return {canvas:c,ctx:q,texture:t};
}
function paintCallDisplay(digit, display) {
  const q=display.ctx; q.fillStyle='#171717'; q.fillRect(0,0,256,384);
  q.fillStyle='#ff5a16'; q.strokeStyle='#ff5a16'; q.lineWidth=17; q.lineCap='round'; q.lineJoin='round';
  // 写真と同じオレンジ色の下向き案内矢印
  q.beginPath(); q.moveTo(128,32); q.lineTo(128,132); q.moveTo(76,88); q.lineTo(128,139); q.lineTo(180,88); q.stroke();
  q.font='bold 148px Arial'; q.textAlign='center'; q.textBaseline='middle'; q.fillText(String(digit),128,278);
  display.texture.needsUpdate=true;
}
function makeDirectionTexture(direction) {
  const c=document.createElement('canvas'); c.width=128; c.height=128; const q=c.getContext('2d');
  q.clearRect(0,0,128,128); q.strokeStyle='#f4eee5'; q.lineWidth=12; q.lineCap='round'; q.lineJoin='round';
  q.beginPath();
  if(direction==='up'){q.moveTo(64,94);q.lineTo(64,32);q.moveTo(34,61);q.lineTo(64,31);q.lineTo(94,61);}
  else {q.moveTo(64,30);q.lineTo(64,94);q.moveTo(34,65);q.lineTo(64,95);q.lineTo(94,65);}
  q.stroke(); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}
const callDirTextures={up:makeDirectionTexture('up'),down:makeDirectionTexture('down')};
const callFloorLabels = ['1','2','3','4','5'];
for (let k=0;k<5;k++) {
  const panel=new THREE.Group(), z=[-490,60,510,1010,1510][k]+150;
  // 縦長の金属プレートと細い濃色の外周
  const edge=new THREE.Mesh(new THREE.BoxGeometry(68,12,304),callPanelEdgeMat); edge.position.set(-232,-48,z); panel.add(edge);
  const plate=new THREE.Mesh(new THREE.BoxGeometry(64,10,300),callPanelMat); plate.position.set(-232,-57,z); panel.add(plate);
  // 上部の黒い表示窓
  const screenFrame=new THREE.Mesh(new THREE.BoxGeometry(58,3,104),callPanelEdgeMat); screenFrame.position.set(-232,-63,z+91); panel.add(screenFrame);
  const disp=makeCallDisplay(); paintCallDisplay(callFloorLabels[elev.cab.floorIdx]||'1',disp);
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(52,98),new THREE.MeshBasicMaterial({map:disp.texture,side:THREE.DoubleSide}));
  screen.rotation.x=-Math.PI/2; screen.position.set(-232,-66,z+91); panel.add(screen);
  const btns=[];
  for (const [dir,dz] of [['up',-62],['down',-119]]) {
    if ((k===0 && dir==='down') || (k===4 && dir==='up')) continue;
    // 金属の丸い縁＋押しボタン本体
    const ring=new THREE.Mesh(new THREE.CylinderGeometry(18,18,4,40),callPanelEdgeMat); ring.position.set(-232,-67,z+dz); panel.add(ring);
    const b=new THREE.Mesh(new THREE.CylinderGeometry(15,15,5,40),callIdleMat); b.position.set(-232,-72,z+dz);
    b.userData={elevatorLandingButton:true,floorIndex:k,direction:dir}; panel.add(b); btns.push(b); elevatorCallButtons.push(b);
    const glyph=new THREE.Mesh(new THREE.PlaneGeometry(19,19),new THREE.MeshBasicMaterial({map:callDirTextures[dir],transparent:true,side:THREE.DoubleSide}));
    glyph.rotation.x=-Math.PI/2; glyph.position.set(-232,-75,z+dz); panel.add(glyph);
  }
  world.add(panel); elevatorCallPanels.push({group:panel,display:disp,screen,floor:k,buttons:btns,litUntil:0});
}
function refreshElevatorLandingDisplays(now=performance.now()) {
  for (const p of elevatorCallPanels) {
    const label=callFloorLabels[elev.cab.floorIdx] || '?';
    paintCallDisplay(label,p.display);
    for (const b of p.buttons) b.material = now < p.litUntil ? callLitMat : callIdleMat;
  }
}
const doorSys = createDoors(world, doorRecs, solids);
const elevPick = [...elev.pickables, ...doorRecs.filter(d => d.kind === 'elev').map(d => d.group)];
// 1F：正面自動ドアから入って左側（階段側）へ移動した円形台座と水盤
{
  const R = 270, cx = 225, cy = 1650, z0 = -490, H = 20; // 台座をさらに20%拡大（直径5.4m）。位置は維持
  const g = new THREE.CylinderGeometry(R, R, H, 96); g.rotateX(Math.PI / 2);
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv');
  for (let k = 0; k < pos.count; k++) if (nor.getZ(k) > .9) uv.setXY(k, (pos.getX(k) + cx) / 110, (pos.getY(k) + cy) / 113);   // 上面は大理石をタイル状に
  const sideM = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: .9, metalness: 0 });
  const podium = new THREE.Mesh(g, [sideM, new THREE.MeshStandardMaterial({ map: texs.get('assets/image/IMG_9807.jpeg'), color: 0xb0b0b8, roughness: .8, metalness: 0 }), sideM]);
  podium.position.set(cx, cy, z0 + H / 2); world.add(podium);
  const pg = new THREE.CylinderGeometry(112.5, 112.5, 1.5, 64); pg.rotateX(Math.PI / 2);
  // 直径2.25mの水盤を台座の中央・上面に表示
  const pool = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ color: 0x3d97e6 })); pool.position.set(cx, cy, z0 + H + 0.75); world.add(pool);
  floorBoxes.push({ cx, cy, r: R, top: (z0 + H + 1.5) / 100 });
}
// タップ/クリックで操作
const raycaster = new THREE.Raycaster(); raycaster.far = 5;
function interactAt(nx, ny) {
  raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
  const dh = raycaster.intersectObjects(drawerSys.pickables, false)[0], eh = raycaster.intersectObjects(elevPick, true)[0];
  const ch = raycaster.intersectObjects(elevatorCallButtons, false)[0];
  const sh = raycaster.intersectObjects(window.garageShutterButtons || [], false)[0];
  if (sh && (!eh || sh.distance < eh.distance) && (!ch || sh.distance < ch.distance) && (!dh || sh.distance < dh.distance)) {
    const idx=sh.object.userData.garageShutterIndex, action=sh.object.userData.garageShutterAction;
    if(action==='open' || action==='close') {
      const rec=window.garageShutters[idx]; if(rec) rec.target=action==='open'?1:0;
      status.textContent=`駐車場${idx+1}番シャッターを${action==='open'?'開':'閉'}きます`;
    } else {
      const shutter=window.garageShutters?.[idx];
      const lift=window.garageLifts?.find(l=>Math.abs(l.inst.x-(shutter?.spec.x??999999))<5);
      if(lift && action==='liftUp' && driveCar) {
        const cx=lift.inst.x+lift.inst.w/2, cy=lift.inst.y+lift.inst.h/2;
        const onUpper=Math.abs(driveCar.position.x*100-cx)<lift.inst.w/2-35 && Math.abs(driveCar.position.y*100-cy)<250-35 && Math.abs((driveCar.position.z-PASSAT_SIZE[2]/2)*100-lift.topZ)<90;
        if(onUpper) {
          window.garageCrush={car:driveCar,until:performance.now()+1800,baseScale:driveCar.scale.clone()};
          status.textContent='警告：上段に車が残っています！危険上昇を実行します';
        } else status.textContent=`駐車場${idx+1}番：上段に車がないことを確認しました`;
      }
      if(lift) lift.target=action==='liftUp'?1:0;
      if(!status.textContent.startsWith('警告')) status.textContent=`駐車場${idx+1}番の昇降台を${action==='liftUp'?'1Fへ上昇':'B1へ下降'}します`;
    }
    return true;
  }
  if (ch && (!eh || ch.distance < eh.distance) && (!dh || ch.distance < dh.distance)) { const p=elevatorCallPanels[ch.object.userData.floorIndex]; if(p) p.litUntil=performance.now()+900; elev.callFloor(ch.object.userData.floorIndex); refreshElevatorLandingDisplays(); return true; }
  if (eh && (!dh || eh.distance < dh.distance)) { const floor = elev.floorForHit(eh); if (floor !== null) elev.goTo(floor); else elev.callHere(); return true; }
  return dh ? drawerSys.toggleHit(dh) : false;
}
let ridingLock = false;

function groundHeight(x, z) {                      // x,z: three座標(m)。足元+STEP_UP以下で最も高い上面
  const gx = x * 100, gy = z * 100; let best = null;
  for (const f of floorBoxes) {
    if (f.top > feetY + STEP_UP || (best !== null && f.top <= best)) continue;
    if (f.r) { if (Math.hypot(gx - f.cx, gy - f.cy) <= f.r) best = f.top; continue; }     // 円形の台座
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
    if (s.open || s.z1 < zlo || s.z0 > zhi) continue;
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


// ---------------- オリジナルのジャズ風BGM（WebAudio合成・外部音源不要） ----------------
let jazzCtx=null, jazzTimer=null, jazzStep=0, jazzPanner=null;
function updateJazzSpatialAudio(){
  if(!jazzCtx||!jazzPanner)return;
  const l=jazzCtx.listener;
  const set=(param,value)=>{if(param&&typeof param.setTargetAtTime==='function')param.setTargetAtTime(value,jazzCtx.currentTime,.08);};
  set(l.positionX,camera.position.x); set(l.positionY,camera.position.y); set(l.positionZ,camera.position.z);
  if(!l.positionX&&l.setPosition)l.setPosition(camera.position.x,camera.position.y,camera.position.z);
}
function toggleJazz(){
  const btn=document.getElementById('jazzToggle');
  if(jazzTimer){ clearInterval(jazzTimer); jazzTimer=null; jazzCtx?.close(); jazzCtx=null; jazzPanner=null; if(btn)btn.textContent='♪ ジャズ再生'; return; }
  const AC=window.AudioContext||window.webkitAudioContext; if(!AC){status.textContent='この端末では音声再生に対応していません';return;}
  jazzCtx=new AC(); const ctx=jazzCtx;
  jazzPanner=ctx.createPanner(); jazzPanner.panningModel='HRTF'; jazzPanner.distanceModel='inverse'; jazzPanner.refDistance=1.5; jazzPanner.maxDistance=24; jazzPanner.rolloffFactor=1.45;
  const sx=-10.8, sy=-4.9, sz=19.8;
  if(jazzPanner.positionX){jazzPanner.positionX.value=sx;jazzPanner.positionY.value=sy;jazzPanner.positionZ.value=sz;}else jazzPanner.setPosition(sx,sy,sz);
  jazzPanner.connect(ctx.destination); updateJazzSpatialAudio();
  const chords=[[261.63,329.63,392,493.88],[220,261.63,329.63,392],[174.61,220,261.63,329.63],[196,246.94,293.66,349.23]];
  const bass=[130.81,110,87.31,98];
  const play=(freq,dur,when,gain,type='triangle')=>{
    const o=ctx.createOscillator(),g=ctx.createGain(); o.type=type;o.frequency.value=freq;
    g.gain.setValueAtTime(.0001,when);g.gain.exponentialRampToValueAtTime(gain,when+.025);g.gain.exponentialRampToValueAtTime(.0001,when+dur);
    o.connect(g);g.connect(jazzPanner);o.start(when);o.stop(when+dur+.04);
  };
  const step=()=>{
    const t=ctx.currentTime, bar=Math.floor(jazzStep/4)%4, beat=jazzStep%4;
    if(beat===0) chords[bar].forEach((f,i)=>play(f*2,1.25,t,.012,'sine'));
    play(bass[bar]*(beat===2?1.5:1),.32,t,.045,'triangle');
    if(beat===1||beat===3) play(beat===1?880:660,.055,t,.006,'sine');
    const melody=[523.25,587.33,659.25,783.99,698.46,659.25,587.33,523.25];
    if(jazzStep%2===1) play(melody[(jazzStep/2|0)%melody.length],.22,t,.018,'sine');
    jazzStep++;
  };
  step(); jazzTimer=setInterval(step,650); if(btn)btn.textContent='■ ジャズ停止';
}
if(!document.getElementById('jazzToggle')){
 const jb=document.createElement('button');jb.id='jazzToggle';jb.textContent='♪ ジャズ再生';
 jb.style.cssText='position:fixed;right:14px;top:14px;z-index:12;padding:10px 14px;border-radius:12px;border:1px solid #ffffff66;background:#17212ddd;color:white;font-weight:700;font-size:14px';
 jb.onclick=toggleJazz;document.body.appendChild(jb);
}

// ---------------- 入力 ----------------
loadtext.parentElement.style.display = 'none';
status.textContent = '';
const keys = {};
function toggleDriving() {
  if (!driveCar) return;
  const d = Math.hypot(camera.position.x - driveCar.position.x/100, camera.position.z - driveCar.position.y/100);
  if (!driving && d > 3.5) { status.textContent = 'パサートに近づいて乗車してください'; return; }
  driving = !driving; driveSpeed = 0;
  if (driving) { driveCar.userData.driveYaw = driveCar.rotation.z; status.textContent = '運転中：画面の矢印ボタンまたはWASD/矢印キーで操作'; }
  else { camera.position.set(driveCar.position.x/100 + 2.5, driveCar.position.z/100 + EYE_HEIGHT, driveCar.position.y/100 + 2.5); feetY = driveCar.position.z/100; status.textContent = '降車しました'; }
}
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyC') setClip(!clip); if (e.code === 'KeyE') { if (driveCar && (driving || Math.hypot(camera.position.x-driveCar.position.x/100,camera.position.z-driveCar.position.y/100)<3.5)) toggleDriving(); else interactAt(0, 0); } if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
let locked = false;
renderer.domElement.addEventListener('click', () => { if (!matchMedia('(pointer:fine)').matches) return; if (document.pointerLockElement === renderer.domElement) interactAt(0, 0); else renderer.domElement.requestPointerLock?.(); });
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
// iPad用の乗車/降車ボタン
const driveBtn = document.createElement('button'); driveBtn.textContent = '乗車'; driveBtn.style.cssText = 'position:fixed;right:18px;bottom:24px;z-index:30;padding:12px 18px;border:1px solid #fff;border-radius:12px;background:#173b59ee;color:#fff;font-size:16px;font-weight:700;display:none;touch-action:none;'; document.body.appendChild(driveBtn);
driveBtn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); toggleDriving(); });
// iPadでも確実に運転できるよう、乗車中だけアクセル・ブレーキ・左右ハンドルを表示
const driveControls = document.createElement('div');
driveControls.style.cssText = 'position:fixed;right:16px;bottom:18px;z-index:29;display:none;grid-template-columns:repeat(3,54px);grid-template-rows:repeat(2,54px);gap:7px;touch-action:none;';
const driveKeys = [['ArrowLeft','◀',0,1],['ArrowUp','▲',1,0],['ArrowRight','▶',2,1],['ArrowDown','▼',1,1]];
for (const [code,label,col,row] of driveKeys) {
  const b=document.createElement('button'); b.type='button'; b.textContent=label; b.style.cssText=`grid-column:${col+1};grid-row:${row+1};border:1px solid #fff;border-radius:13px;background:#173b59dd;color:#fff;font-size:24px;font-weight:700;touch-action:none;`;
  const down=e=>{e.preventDefault();e.stopPropagation();keys[code]=true;};
  const up=e=>{e.preventDefault();e.stopPropagation();keys[code]=false;};
  b.addEventListener('pointerdown',down); b.addEventListener('pointerup',up); b.addEventListener('pointercancel',up); b.addEventListener('lostpointercapture',up); b.addEventListener('pointerleave',up);
  driveControls.appendChild(b);
}
document.body.appendChild(driveControls);
const taps = new Map();
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  taps.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: false });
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
  const tp = taps.get(e.pointerId); if (tp && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 12) tp.moved = true;
  if (e.pointerId === joyId) setJoy(e);
  else if (e.pointerId === lookId) {
    yaw -= (e.clientX - lastX) * LOOK_SENS; pitch -= (e.clientY - lastY) * LOOK_SENS;
    pitch = Math.max(-1.45, Math.min(1.45, pitch)); camera.rotation.set(pitch, yaw, 0);
    lastX = e.clientX; lastY = e.clientY;
  }
});
cv.addEventListener('pointerup', e => { const tp = taps.get(e.pointerId); taps.delete(e.pointerId); if (tp && !tp.moved && performance.now() - tp.t < 450) interactAt(tp.x / innerWidth * 2 - 1, -(tp.y / innerHeight) * 2 + 1); endTouch(e); });
cv.addEventListener('pointercancel', e => { taps.delete(e.pointerId); endTouch(e); });
cv.addEventListener('lostpointercapture', endTouch);
// iPad Safariのピンチ拡大・スクロール・長押しメニューが操作を奪うのを防ぐ
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());

const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
let frames = 0, fpsT = 0;
function animate() {
  requestAnimationFrame(animate);
  updateJazzSpatialAudio();
  const rawDt = clock.getDelta(), dt = Math.min(rawDt, .1);
  frames++; fpsT += rawDt; if (fpsT > .6) { status.textContent = Math.round(frames / fpsT) + ' FPS'; frames = 0; fpsT = 0; }
  if ((frames & 7) === 0) for (const m of modelObjs) m.o.visible = Math.hypot(m.x - camera.position.x, m.z - camera.position.z) - m.r / 2 < MODEL_VIEW_DIST;
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
  f += -jy; s += jx;
  if (driving && driveCar) {
    const steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) - jx;
    const throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - jy;
    driveSpeed = THREE.MathUtils.clamp(driveSpeed + throttle * 5 * dt, -4, 9);
    if (!throttle) driveSpeed *= Math.pow(.90, dt * 10);
    driveCar.userData.driveYaw += steer * (0.65 + Math.abs(driveSpeed) * .08) * dt * Math.sign(driveSpeed || 1);
    driveCar.rotation.z = driveCar.userData.driveYaw; // GD座標ではZ軸が鉛直
    const moveYaw = driveCar.userData.driveYaw - Math.PI / 2; // 車体の長軸・前方と移動方向を一致
    driveCar.position.x += -Math.sin(moveYaw) * driveSpeed * dt * 100;
    driveCar.position.y += -Math.cos(moveYaw) * driveSpeed * dt * 100;
    const carX=driveCar.position.x/100, carY=driveCar.position.z/100, carZ=driveCar.position.y/100;
    const back = 6, h = 2.4, yawCar=driveCar.userData.driveYaw;
    const followYaw = yawCar - Math.PI / 2; // 車体のGLB前方軸(X)と運転ベクトルの基準差を補正
    const target = new THREE.Vector3(carX + Math.sin(followYaw) * back, carY + h, carZ + Math.cos(followYaw) * back);
    camera.position.lerp(target, Math.min(1, dt * 4)); camera.lookAt(carX, carY + 1.1, carZ);
    driveBtn.textContent = '降車'; driveBtn.style.display = 'block'; driveBtn.style.bottom = '145px'; driveControls.style.display = 'grid';
  } else {
    if (driveCar) { const near = Math.hypot(camera.position.x-driveCar.position.x/100,camera.position.z-driveCar.position.y/100)<3.5; driveBtn.style.display = near ? 'block' : 'none'; driveBtn.textContent = '乗車'; driveBtn.style.bottom = '24px'; driveControls.style.display = 'none'; }
    if (ridingLock) { f = 0; s = 0; }
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    camera.position.addScaledVector(fwd, f * WALK_SPEED * dt).addScaledVector(right, s * WALK_SPEED * dt);
    collide(); updateVertical(dt);
  }
  const P = { gx: camera.position.x * 100, gy: camera.position.z * 100, feetZ: feetY * 100 };
  doorSys.update(dt, P, elev);
  for(const r of (window.garageShutters||[])){
    r.amt=THREE.MathUtils.damp(r.amt,r.target,2.2,dt);
    // パネル全体を上方へ巻き上げ、開状態では開口上部に収納
    r.panel.position.z=r.amt* (r.spec.h-80);
  }
  for(const lift of (window.garageLifts||[])){
    lift.amt=THREE.MathUtils.damp(lift.amt,lift.target,1.0,dt);
    const z=lift.bottomZ+(lift.topZ-lift.bottomZ)*lift.amt, dz=z-lift.currentZ;
    // 車体が昇降台上にある場合は、台と同じ量だけ車体も上下させる。
    if(driveCar){
      const halfX=lift.inst.w/2-35, halfY=250-35, carHalf=PASSAT_SIZE[2]/2;
      const onDeck=Math.abs(driveCar.position.x-(lift.inst.x+lift.inst.w/2))<halfX && Math.abs(driveCar.position.y-(lift.inst.y+lift.inst.h/2))<halfY && Math.abs((driveCar.position.z-carHalf)-lift.currentZ)<55;
      if(onDeck && Math.abs(dz)>.001) driveCar.position.z+=dz;
    }
    lift.group.position.z=z-lift.topZ; lift.currentZ=z;
    if(lift.floorRef) lift.floorRef.top=z/100;
  }
  if(window.garageCrush){
    const c=window.garageCrush, remain=c.until-performance.now();
    if(remain>0){
      const progress=1-remain/1800, squash=Math.sin(Math.PI*THREE.MathUtils.clamp(progress,0,1));
      c.car.scale.z=c.baseScale.z*(1-.68*squash);
    }else{ c.car.scale.copy(c.baseScale); window.garageCrush=null; }
  }
  const es = elev.update(dt, P);
  refreshElevatorLandingDisplays();
  drawerSys.update(dt);
  ridingLock = es.riding;
  if (es.riding) { feetY = es.cabZ / 100; vy = 0; camera.position.y = feetY + EYE_HEIGHT; }
  updateJazzSpatialAudio();
  renderer.render(scene, camera);
}
animate();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
$('#helpBtn').onclick = () => $('#help').style.display = 'block'; $('#closeHelp').onclick = () => $('#help').style.display = 'none';
window.__daio = {                                   // デバッグ用
  camera, world, scene, data, keys, elev, doorSys, drawerSys, solids, floorBoxes, interactAt,
  tp: (gx, gy, fz, ang = 0) => { camera.position.set(gx / 100, fz / 100 + EYE_HEIGHT, gy / 100); feetY = fz / 100; vy = 0; yaw = ang; pitch = 0; camera.rotation.set(0, yaw, 0); },
  get feetY() { return feetY; }, setClip,
};

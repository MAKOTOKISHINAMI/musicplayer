// 大王製作所 社内探索 - Ver.42 (Three.js ES modules - Pure Three.js 再現版)
import * as THREE from 'three';
import {
  D2R,
  GD_TO_THREE,
  plainUV,
  parseTint,
  instanceRotation,
  bakeCubes,
  instanceAABB,
} from './gd.js';
import { createDrawers, createDoors, createElevator, drawerRuns } from './interact.js';
import { buildProps, SOLID_PROP } from './props.js';

const GROUND_1F = -490;
const FLOOR_2F = 60;
const ROAD_Z = -499;
const LIFT_LOW_Z = -989;
const LIFT_HIGH_Z = -495;
const SHUTTER_H = 500;
const EYE_H = 162; // GD単位 (1.62m)
const PLAYER_R = 26;
const WALK_SPEED = 360;
const STEP_UP = 85;
const GRAVITY = 1500;
const VER = '42';

const loadEl = document.getElementById('loading');
const loadText = document.getElementById('loadtext');
const loadErr = document.getElementById('loaderror');
const statusEl = document.getElementById('status');
const clipBtn = document.getElementById('clipBtn');
const helpBtn = document.getElementById('helpBtn');
const helpPanel = document.getElementById('help');
const closeHelp = document.getElementById('closeHelp');
const joystickEl = document.getElementById('joystick');
const stickEl = document.getElementById('stick');
const hudEl = document.getElementById('hud');

function setLoadStatus(msg) {
  if (loadText) loadText.textContent = msg;
}
function showFatal(err) {
  console.error(err);
  if (loadErr) {
    loadErr.style.display = 'block';
    loadErr.textContent = '起動エラー: ' + String(err?.message || err || '詳細不明').slice(0, 260);
  }
  if (loadText) loadText.textContent = '起動に失敗しました';
}
function hideLoading() {
  if (loadEl) loadEl.style.display = 'none';
}

/* ------------------------------------------------------------------ HUD ボタン補足 */
let bgmBtn = document.getElementById('bgm');
if (!bgmBtn && hudEl) {
  bgmBtn = document.createElement('button');
  bgmBtn.id = 'bgm';
  bgmBtn.textContent = '♪ ジャズ再生';
  bgmBtn.style.pointerEvents = 'auto';
  hudEl.insertBefore(bgmBtn, clipBtn || helpBtn || null);
}

/* ------------------------------------------------------------------ レンダラ / シーン / カメラ */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.inset = '0';
renderer.domElement.style.zIndex = '0';
const hostEl = document.getElementById('app') || document.body;
hostEl.insertBefore(renderer.domElement, hostEl.firstChild);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb8d4);
scene.fog = new THREE.FogExp2(0x9fb8d4, 0.0028);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 320);
camera.rotation.order = 'YXZ';

/* ------------------------------------------------------------------ ライト */
scene.add(new THREE.HemisphereLight(0xf2f7ff, 0x706556, 1.35));
const sun = new THREE.DirectionalLight(0xfff4df, 1.9);
sun.position.set(18, 45, 22);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xc8dcf8, 0.8);
fill.position.set(-22, 16, -18);
scene.add(fill);

/* ------------------------------------------------------------------ ワールド (GD -> Three) */
const world = new THREE.Group();
world.matrixAutoUpdate = false;
world.matrix.copy(GD_TO_THREE);
scene.add(world);

/* ------------------------------------------------------------------ ユーティリティ */
async function fetchJson(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const sep = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${sep}v=${VER}`, { signal: ctrl.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function makeCanvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function createProceduralTexture(kind) {
  switch (kind) {
    case 'proc:walnut':
      return makeCanvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#7e5232';
        g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 8) {
          g.strokeStyle = y % 32 === 0 ? 'rgba(42,20,8,.34)' : 'rgba(210,160,110,.16)';
          g.lineWidth = y % 32 === 0 ? 2 : 1;
          g.beginPath();
          g.moveTo(0, y);
          for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin((x + y) * 0.03) * 2.5);
          g.stroke();
        }
        g.strokeStyle = 'rgba(30,14,6,.3)';
        for (let y = 0; y < h; y += 64) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(w, y);
          g.stroke();
        }
      });
    case 'proc:carpet':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // 実物写真の市松模様タイルカーペット (ライトグレー & スレートグレー、縦横交互の織り目)
        const half = w / 2;
        let seed = 4242;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            const x0 = tx * half;
            const y0 = ty * half;
            const light = (tx + ty) % 2 === 0;
            g.fillStyle = light ? '#a5a9ad' : '#70757a';
            g.fillRect(x0, y0, half, half);
            // 交互方向の細い織り目(ループパイルのリブ)
            for (let k = 0; k < half; k += 3) {
              const alpha = (0.04 + rnd() * 0.06).toFixed(3);
              g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(28,32,36,${alpha})`;
              if (light) g.fillRect(x0, y0 + k, half, 1);
              else g.fillRect(x0 + k, y0, 1, half);
            }
            // 微細なパイル粒子
            for (let i = 0; i < 1800; i++) {
              const base = light ? 150 : 98;
              const v = base + ((rnd() * 28) | 0);
              g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.32)`;
              g.fillRect(x0 + rnd() * half, y0 + rnd() * half, 2, 2);
            }
            // タイル間の控えめな目地ライン
            g.strokeStyle = 'rgba(54,58,64,0.22)';
            g.lineWidth = 2;
            g.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);
          }
        }
      });
    case 'proc:marble':
      return makeCanvasTex(256, 256, (g, w, h) => {
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            g.fillStyle = (tx + ty) % 2 === 0 ? '#e6e8ec' : '#2e3136';
            g.fillRect(tx * 128, ty * 128, 128, 128);
          }
        }
        g.strokeStyle = 'rgba(180,185,190,.28)';
        for (let i = 0; i < 16; i++) {
          g.beginPath();
          const sx = Math.random() * w;
          const sy = Math.random() * h;
          g.moveTo(sx, sy);
          g.quadraticCurveTo(Math.random() * w, Math.random() * h, Math.random() * w, Math.random() * h);
          g.stroke();
        }
      });
    case 'proc:asphalt':
      return makeCanvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#2d3136';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 14000; i++) {
          const v = 32 + ((Math.random() * 44) | 0);
          g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
          g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        g.fillStyle = 'rgba(245,245,240,.85)';
        g.fillRect(0, 14, w, 10);
        g.fillRect(0, h - 24, w, 10);
        g.fillStyle = 'rgba(235,190,60,.85)';
        for (let x = 20; x < w; x += 96) g.fillRect(x, h / 2 - 5, 52, 10);
      });
    case 'proc:timeline':
      return makeCanvasTex(1024, 256, (g, w, h) => {
        g.fillStyle = '#2c2f34';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#f28c28';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(40, h * 0.56);
        g.lineTo(w - 40, h * 0.56);
        g.stroke();
        g.fillStyle = '#f4f6f8';
        g.font = 'bold 28px sans-serif';
        g.fillText('大王製作所 HISTORY', 40, 56);
        const years = ['1960', '1975', '1990', '2005', '2015', '2025'];
        years.forEach((yr, idx) => {
          const x = 80 + idx * 172;
          g.fillStyle = '#f28c28';
          g.beginPath();
          g.arc(x, h * 0.56, 9, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#ffffff';
          g.font = 'bold 22px sans-serif';
          g.fillText(yr, x - 26, h * 0.42);
          g.fillStyle = '#c8d0d8';
          g.font = '14px sans-serif';
          g.fillText('Milestone', x - 30, h * 0.75);
        });
      }, false);
    case 'proc:poster0':
      return makeCanvasTex(256, 512, (g, w, h) => {
        g.fillStyle = '#184b86';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#fff8';
        g.lineWidth = 6;
        g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = 'bold 34px sans-serif';
        g.fillText('規模は三流', w / 2, h * 0.42);
        g.fillStyle = '#ffd166';
        g.fillText('中身は一流', w / 2, h * 0.56);
      }, false);
    case 'proc:poster1':
      return makeCanvasTex(256, 512, (g, w, h) => {
        g.fillStyle = '#d96926';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#fff8';
        g.lineWidth = 6;
        g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.font = 'bold 36px sans-serif';
        g.fillText('つなぐを', w / 2, h * 0.43);
        g.fillText('つくる', w / 2, h * 0.56);
      }, false);
    case 'proc:tv':
      return makeCanvasTex(512, 256, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0f2027');
        grad.addColorStop(0.5, '#203a43');
        grad.addColorStop(1, '#2c5364');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#f28c28';
        g.fillRect(42, 42, 18, h - 84);
        g.fillStyle = '#ffffff';
        g.font = 'bold 42px sans-serif';
        g.fillText('大王製作所', 82, 120);
        g.fillStyle = '#d0dce6';
        g.font = '22px sans-serif';
        g.fillText('DAIO MANUFACTURING', 84, 162);
      }, false);
    case 'proc:painting':
      return makeCanvasTex(512, 256, (g, w, h) => {
        g.fillStyle = '#24181a';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#caa86a';
        g.lineWidth = 10;
        g.strokeRect(5, 5, w - 10, h - 10);
        const cx = w / 2, cy = h / 2;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          g.fillStyle = i % 2 === 0 ? '#c82b32' : '#e44b48';
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * 44, cy + Math.sin(a) * 38, 42, 28, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#f2c14e';
        g.beginPath();
        g.arc(cx, cy, 20, 0, Math.PI * 2);
        g.fill();
      }, false);
    case 'proc:checker':
      return makeCanvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#aeb6be';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#d8dee4';
        g.lineWidth = 3;
        for (let y = 0; y < h; y += 32) {
          for (let x = 0; x < w; x += 32) {
            g.beginPath();
            g.moveTo(x + 8, y + 16);
            g.lineTo(x + 24, y + 16);
            g.stroke();
            g.beginPath();
            g.moveTo(x + 16, y + 8);
            g.lineTo(x + 16, y + 24);
            g.stroke();
          }
        }
      });
    default:
      return null;
  }
}

function loadImageTexture(src, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (tex) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(tex);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      t.needsUpdate = true;
      finish(t);
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

/* ------------------------------------------------------------------ Pure Three.js 3Dオブジェクト生成 */
function createPassatThree() {
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, metalness: 0.68, roughness: 0.28, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.35, roughness: 0.65, side: THREE.DoubleSide });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9dfe6, metalness: 0.9, roughness: 0.2, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2c3d, metalness: 0.2, roughness: 0.12, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.92, side: THREE.DoubleSide });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc, side: THREE.DoubleSide });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xd92626, side: THREE.DoubleSide });

  // ローカル座標(GD): +X=前進(フロント), Y=車幅(±90), +Z=上(0..150)
  // 下部シャーシ / スカート
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(468, 174, 20), trimMat);
  skirt.position.set(0, 0, 32);
  car.add(skirt);

  // メインボディ (全長476 x 全幅180)
  const lower = new THREE.Mesh(new THREE.BoxGeometry(476, 180, 48), bodyMat);
  lower.position.set(0, 0, 62);
  car.add(lower);

  // ボンネット & トランクの緩やかな丸み
  const hood = new THREE.Mesh(new THREE.BoxGeometry(132, 172, 12), bodyMat);
  hood.position.set(168, 0, 88);
  hood.rotation.y = 0.08;
  car.add(hood);
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(88, 172, 12), bodyMat);
  trunk.position.set(-192, 0, 90);
  trunk.rotation.y = -0.05;
  car.add(trunk);

  // キャビン / ルーフ (全高150)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(226, 152, 52), bodyMat);
  cabin.position.set(-18, 0, 114);
  car.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(196, 142, 10), bodyMat);
  roof.position.set(-18, 0, 142);
  car.add(roof);

  // フロントガラス / リアガラス / サイドウィンドウ
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(6, 140, 56), glassMat);
  frontGlass.position.set(100, 0, 115);
  frontGlass.rotation.y = -0.58;
  car.add(frontGlass);
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(6, 140, 56), glassMat);
  rearGlass.position.set(-136, 0, 115);
  rearGlass.rotation.y = 0.62;
  car.add(rearGlass);
  for (const sy of [-76.5, 76.5]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(188, 3, 38), glassMat);
    sideWin.position.set(-18, sy, 118);
    car.add(sideWin);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 42), trimMat);
    pillar.position.set(-18, sy, 118);
    car.add(pillar);
    // ドアミラー
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(18, 16, 12), bodyMat);
    mirror.position.set(78, sy > 0 ? 96 : -96, 94);
    car.add(mirror);
  }

  // フロントグリル & ヘッドライト & エンブレム (+X側)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(8, 102, 22), trimMat);
  grille.position.set(238, 0, 68);
  car.add(grille);
  for (const gz of [74, 68, 62]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(9, 98, 2.2), chromeMat);
    bar.position.set(239, 0, gz);
    car.add(bar);
  }
  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 3, 18), chromeMat);
  emblem.rotation.z = Math.PI / 2;
  emblem.position.set(240, 0, 68);
  car.add(emblem);
  for (const hy of [-66, 66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(6, 36, 16), headMat);
    hl.position.set(239, hy, 70);
    car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(6, 40, 14), tailMat);
    tl.position.set(-239, hy, 74);
    car.add(tl);
  }
  // 前後バンパーモール
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(14, 182, 16), trimMat);
  fBumper.position.set(236, 0, 38);
  car.add(fBumper);
  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(14, 182, 16), trimMat);
  rBumper.position.set(-236, 0, 40);
  car.add(rBumper);

  // タイヤ & アルミホイール (底面 z=0)
  const wheelGroups = [];
  for (const [wx, wy] of [[146, 86], [146, -86], [-142, 86], [-142, -86]]) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, 34);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(34, 34, 24, 22), tireMat);
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 26, 14), rimMat);
    wg.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(36, 27, 5), rimMat);
    wg.add(spoke);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(5, 27, 36), rimMat);
    wg.add(spoke2);
    car.add(wg);
    wheelGroups.push(wg);
  }
  car.userData.wheels = wheelGroups;
  return car;
}

function createShelfThree(inst) {
  // 棚 (手すり / 展示棚): scene-data では rx=90 のため w=横幅, h=高さ, d=奥行
  const g = new THREE.Group();
  const w = Math.max(40, inst.w || 200);
  const h = Math.max(40, inst.h || 150);
  const d = Math.max(12, inst.d || 15);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb6bec6, metalness: 0.78, roughness: 0.32, side: THREE.DoubleSide });
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.55, metalness: 0.12, side: THREE.DoubleSide });

  const postT = Math.min(8, Math.max(4, d * 0.4));
  const xs = w > 420 ? [-w / 2 + postT / 2, -w / 6, w / 6, w / 2 - postT / 2] : [-w / 2 + postT / 2, w / 2 - postT / 2];
  const ys = d > 40 ? [-d / 2 + postT / 2, d / 2 - postT / 2] : [0];
  for (const px of xs) {
    for (const py of ys) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(postT, postT, h), frameMat);
      post.position.set(px, py, 0);
      g.add(post);
    }
  }
  const levels = h >= 220 ? 4 : 3;
  for (let i = 0; i < levels; i++) {
    const pz = -h / 2 + 8 + (i / Math.max(1, levels - 1)) * (h - 14);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w, d, 5), shelfMat);
    plank.position.set(0, 0, pz);
    g.add(plank);
  }
  g.position.set(inst.x, inst.y, inst.z);
  g.rotation.z = (inst.angle || 0) * D2R;
  return g;
}

function createBlackRackThree(inst) {
  // 棚黒 (大型黒ラック): rx=0, w=幅, h=奥行, d=高さ
  const g = new THREE.Group();
  const w = Math.max(30, inst.w || 75);
  const h = Math.max(40, inst.h || 275);
  const d = Math.max(80, inst.d || 400);
  const mat = new THREE.MeshStandardMaterial({ color: 0x22262b, metalness: 0.55, roughness: 0.48, side: THREE.DoubleSide });
  const postT = 8;
  for (const px of [-w / 2 + postT / 2, w / 2 - postT / 2]) {
    for (const py of [-h / 2 + postT / 2, h / 2 - postT / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(postT, postT, d), mat);
      post.position.set(px, py, 0);
      g.add(post);
    }
  }
  const levels = 5;
  for (let i = 0; i < levels; i++) {
    const pz = -d / 2 + 10 + (i / (levels - 1)) * (d - 16);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(w, h, 6), mat);
    plank.position.set(0, 0, pz);
    g.add(plank);
  }
  g.position.set(inst.x, inst.y, inst.z + d / 2);
  g.rotation.z = (inst.angle || 0) * D2R;
  return g;
}

let _door2WoodTex = null;
function getDoor2WoodTex() {
  if (_door2WoodTex) return _door2WoodTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // ダークウォールナット (写真のような赤みのある濃い茶色)
  ctx.fillStyle = '#55362c';
  ctx.fillRect(0, 0, 512, 512);
  // BoxGeometry(d, w, h) の ±X 面では u が Z(高さ方向)になるため、X方向に木目を走らせる
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let y = 0; y < 512; y += 2) {
    const band = Math.sin(y * 0.09) * 0.5 + Math.sin(y * 0.27) * 0.3 + (rnd() - 0.5) * 0.4;
    if (band > 0.25) {
      ctx.fillStyle = `rgba(118, 76, 62, ${(0.08 + rnd() * 0.14).toFixed(3)})`;
    } else if (band < -0.25) {
      ctx.fillStyle = `rgba(52, 31, 24, ${(0.12 + rnd() * 0.18).toFixed(3)})`;
    } else {
      ctx.fillStyle = `rgba(88, 56, 45, ${(0.06 + rnd() * 0.08).toFixed(3)})`;
    }
    ctx.fillRect(0, y, 512, 2 + (rnd() > 0.7 ? 1 : 0));
  }
  // 繊細な縦導管の筋
  for (let i = 0; i < 420; i++) {
    const y = rnd() * 512;
    const x = rnd() * 512;
    const len = 40 + rnd() * 180;
    const dark = rnd() > 0.38;
    ctx.fillStyle = dark ? 'rgba(38, 22, 17, 0.22)' : 'rgba(130, 86, 70, 0.16)';
    ctx.fillRect(x, y, len, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  _door2WoodTex = tex;
  return tex;
}

function createDoor2FrameThree(doorX, y0, y1, z0, z1, frameD, jambW, headerH, sillH) {
  // 写真の濃い茶色い外枠（左右縦枠・上枠）と下部のシルバー見切りレール
  const fg = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x432a22, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide });
  const sillMat = new THREE.MeshStandardMaterial({ color: 0xb4bac0, roughness: 0.32, metalness: 0.72, side: THREE.DoubleSide });
  const totalH = z1 - z0;
  const totalW = y1 - y0;
  const midZ = (z0 + z1) / 2;
  const midY = (y0 + y1) / 2;

  // 左右縦枠
  const jambGeo = new THREE.BoxGeometry(frameD, jambW, totalH);
  const leftJamb = new THREE.Mesh(jambGeo, frameMat);
  leftJamb.position.set(doorX, y0 + jambW / 2, midZ);
  fg.add(leftJamb);
  const rightJamb = new THREE.Mesh(jambGeo, frameMat);
  rightJamb.position.set(doorX, y1 - jambW / 2, midZ);
  fg.add(rightJamb);

  // 上枠
  const head = new THREE.Mesh(new THREE.BoxGeometry(frameD, totalW, headerH), frameMat);
  head.position.set(doorX, midY, z1 - headerH / 2);
  fg.add(head);

  // 下枠 (シルバーのアルミレール)
  const sill = new THREE.Mesh(new THREE.BoxGeometry(frameD - 2, totalW - jambW * 2, sillH), sillMat);
  sill.position.set(doorX, midY, z0 + sillH / 2);
  fg.add(sill);

  return fg;
}

function createDoor2LeafThree(leafW, leafH, leafD, centerZ, dirY) {
  // 扉2 片扉: ヒンジ軸をローカル x=0, y=0 に厳密に一致させたフラット縦木目パネル + 中央シルバー縦ライン
  const g = new THREE.Group();
  const gap = 0.8; // 合わせ目側の細い影目地
  const w = Math.max(20, leafW - gap);
  const h = leafH;
  const d = leafD;
  const cy = dirY * (w / 2);

  const woodMat = new THREE.MeshStandardMaterial({
    map: getDoor2WoodTex(),
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const seamEdgeMat = new THREE.MeshStandardMaterial({ color: 0x2a1914, roughness: 0.8, side: THREE.DoubleSide });
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xdce1e6, roughness: 0.24, metalness: 0.58, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xaab1b8, roughness: 0.34, metalness: 0.72, side: THREE.DoubleSide });

  // フラットな縦木目パネル本体 (両側をわずかに分けて中央のアルミ縦帯を際立たせる)
  const stripW = 3.4;
  const subW = (w - stripW) / 2;

  const outerPanel = new THREE.Mesh(new THREE.BoxGeometry(d, subW, h), woodMat);
  outerPanel.position.set(0, dirY * (subW / 2), centerZ);
  g.add(outerPanel);

  const innerPanel = new THREE.Mesh(new THREE.BoxGeometry(d, subW, h), woodMat);
  innerPanel.position.set(0, dirY * (subW + stripW + subW / 2), centerZ);
  g.add(innerPanel);

  // 各扉の中央を上下に貫く明るいシルバー/アルミ縦スリット (両面で視認できるようわずかに出す)
  const strip = new THREE.Mesh(new THREE.BoxGeometry(d + 1.4, stripW, h), stripMat);
  strip.position.set(0, cy, centerZ);
  g.add(strip);

  // 合わせ目エッジの細いダーク仕上げ（中央の縦ラインをシャープに見せる）
  const edge = new THREE.Mesh(new THREE.BoxGeometry(d - 0.4, 0.3, h), seamEdgeMat);
  edge.position.set(0, dirY * (w + 0.16), centerZ);
  g.add(edge);

  // 下端の極細アルミ縁材
  const botTrim = new THREE.Mesh(new THREE.BoxGeometry(d + 0.6, w, 1.4), trimMat);
  botTrim.position.set(0, cy, centerZ - h / 2 + 0.7);
  g.add(botTrim);

  return g;
}

function build2FCorridorDetails(world, solids) {
  // (エレベーターの深い黒ブロンズ枠・ポケット引き分け扉・呼び出し盤は1F〜5F一括で init 内に生成)

  // 1. 壁面「← MUSEUM」サイン (エレベーター左上の白壁 y=25、南向き +Y)
  const signTex = makeCanvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#1b1d20';
    // 太めの左矢印
    g.beginPath();
    g.moveTo(22, h / 2);
    g.lineTo(68, h / 2 - 26);
    g.lineTo(68, h / 2 - 9);
    g.lineTo(122, h / 2 - 9);
    g.lineTo(122, h / 2 + 9);
    g.lineTo(68, h / 2 + 9);
    g.lineTo(68, h / 2 + 26);
    g.closePath();
    g.fill();
    g.font = 'bold 68px "Helvetica Neue", Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText('MUSEUM', 142, h / 2 + 3);
  }, false);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(148, 36),
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  // local +X -> +X(東西), local +Y -> +Z(上下) で鏡像なく正方向表示
  signMesh.rotation.x = Math.PI / 2;
  signMesh.position.set(-625, 26.2, 362);
  world.add(signMesh);

  // 2. 壁面「GALLERY →」サイン (ショールーム入口手前の白壁東角 y=25、南向き +Y、IMG_1564再現)
  const galleryTex = makeCanvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#1b1d20';
    g.strokeStyle = '#1b1d20';
    g.font = 'bold 58px "Helvetica Neue", Arial, sans-serif';
    g.textBaseline = 'alphabetic';
    // 字間を広げて上品な見出しに
    const letters = 'GALLERY'.split('');
    let tx = 28;
    const baseY = 74;
    for (const ch of letters) {
      g.fillText(ch, tx, baseY);
      tx += g.measureText(ch).width + 10;
    }
    // 文字下を貫いて右へ伸びる細い一本線の矢印
    const lineY = baseY + 6;
    const lineEnd = 478;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(26, lineY);
    g.lineTo(lineEnd, lineY);
    g.stroke();
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(lineEnd - 22, lineY - 15);
    g.lineTo(lineEnd, lineY);
    g.lineTo(lineEnd - 22, lineY + 15);
    g.stroke();
  }, false);
  const gallerySignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 24),
    new THREE.MeshBasicMaterial({ map: galleryTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  gallerySignMesh.rotation.x = Math.PI / 2;
  gallerySignMesh.position.set(2, 26.2, 354);
  world.add(gallerySignMesh);

  // 3. 2F 濃チャコール天井のダウンライト & 火災報知器・センサー (z=499)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc, side: THREE.DoubleSide });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const sensorMat = new THREE.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
  const sensorCoreMat = new THREE.MeshStandardMaterial({ color: 0x8f949a, roughness: 0.7, side: THREE.DoubleSide });

  const downlights = [
    [-460, 120], [-360, 120],
    [-460, 340],
    [-190, 210],
    [-20, 130], [-20, 340],
  ];
  const dlRingGeo = new THREE.CylinderGeometry(11, 11, 2, 20);
  const dlBulbGeo = new THREE.CylinderGeometry(7.8, 7.8, 2.6, 20);
  for (const [lx, ly] of downlights) {
    const ring = new THREE.Mesh(dlRingGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(lx, ly, 499);
    world.add(ring);
    const bulb = new THREE.Mesh(dlBulbGeo, bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, ly, 498.6);
    world.add(bulb);
  }
  const detectors = [
    [-420, 230],
    [-270, 260],
    [-110, 240],
  ];
  const detBaseGeo = new THREE.CylinderGeometry(12, 13.5, 5, 20);
  const detCapGeo = new THREE.CylinderGeometry(8.5, 9.5, 7, 16);
  for (const [dx, dy] of detectors) {
    const base = new THREE.Mesh(detBaseGeo, sensorMat);
    base.rotation.x = Math.PI / 2;
    base.position.set(dx, dy, 497.5);
    world.add(base);
    const cap = new THREE.Mesh(detCapGeo, sensorCoreMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(dx, dy, 495.5);
    world.add(cap);
  }
  // 廊下を柔らかく照らす電球色のポイントライト
  for (const [px, py, inten] of [[-410, 230, 4.5], [-90, 230, 3.8]]) {
    const pl = new THREE.PointLight(0xfff0d4, inten, 14, 1.6);
    pl.position.set(px, py, 455);
    world.add(pl);
  }

  // 4. 観葉植物 (多幹ドラセナ + 白の丸鉢) — ソファの東隣 (63, 63, 60)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(63, 63, 60);
  const potMat = new THREE.MeshStandardMaterial({ color: 0xe6e5e0, roughness: 0.45, metalness: 0.04, side: THREE.DoubleSide });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.96, side: THREE.DoubleSide });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x7b654c, roughness: 0.88, side: THREE.DoubleSide });
  const leafGreenMat = new THREE.MeshStandardMaterial({ color: 0x3d6e35, roughness: 0.62, side: THREE.DoubleSide });
  const leafVariegatedMat = new THREE.MeshStandardMaterial({ color: 0x7c9c56, roughness: 0.58, side: THREE.DoubleSide });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(24, 17, 46, 20), potMat);
  pot.rotation.x = Math.PI / 2;
  pot.position.z = 23;
  plantGroup.add(pot);
  const potRim = new THREE.Mesh(new THREE.CylinderGeometry(25.5, 24.5, 5, 20), potMat);
  potRim.rotation.x = Math.PI / 2;
  potRim.position.z = 44.5;
  plantGroup.add(potRim);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(22.5, 22.5, 2, 18), soilMat);
  soil.rotation.x = Math.PI / 2;
  soil.position.z = 42.5;
  plantGroup.add(soil);

  // 複数の幹と放射状に広がる細長い葉のクラスター
  const stems = [
    { x: -5, y: -4, h: 145, tx: -10, ty: -6 },
    { x: 6, y: -3, h: 122, tx: 10, ty: -4 },
    { x: 1, y: 6, h: 162, tx: 4, ty: 10 },
    { x: -8, y: 5, h: 98, tx: -14, ty: 8 },
    { x: 8, y: 7, h: 132, tx: 14, ty: 10 },
  ];
  const leafGeo = new THREE.BoxGeometry(5, 42, 0.8);
  leafGeo.translate(0, 21, 0);
  for (let si = 0; si < stems.length; si++) {
    const st = stems[si];
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, st.h, 8), stemMat);
    stem.rotation.x = Math.PI / 2 + (st.ty - st.y) * 0.008;
    stem.rotation.z = -(st.tx - st.x) * 0.008;
    stem.position.set((st.x + st.tx) / 2, (st.y + st.ty) / 2, 42 + st.h / 2);
    plantGroup.add(stem);
    // 各幹の先端に細長い剣状の葉を14枚ずつ放射配置 (写真のように立ち上がり気味)
    const topZ = 42 + st.h;
    for (let li = 0; li < 14; li++) {
      const ang = (li / 14) * Math.PI * 2 + si * 0.7;
      const pitch = 0.05 + (li % 3) * 0.38;
      const leafHolder = new THREE.Group();
      leafHolder.position.set(st.tx, st.ty, topZ - (li % 3) * 8);
      leafHolder.rotation.z = ang;
      const leaf = new THREE.Mesh(leafGeo, li % 3 === 0 ? leafVariegatedMat : leafGreenMat);
      leaf.rotation.x = pitch;
      leaf.scale.set(0.85 + (li % 2) * 0.2, 0.75 + ((li + si) % 3) * 0.2, 1);
      leafHolder.add(leaf);
      plantGroup.add(leafHolder);
    }
  }
  world.add(plantGroup);
  solids.push({ cx: 63, cy: 63, hw: 24, hh: 24, a: 0, z0: 60, z1: 240, open: false });

  // 5. 赤い消火器 (植物のすぐ横・壁際 x=104, y=46, z=60)
  const extGroup = new THREE.Group();
  extGroup.position.set(104, 46, 60);
  const extRed = new THREE.MeshStandardMaterial({ color: 0xc2201d, roughness: 0.3, metalness: 0.35, side: THREE.DoubleSide });
  const extBlack = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
  const extWhite = new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.65, side: THREE.DoubleSide });

  const extBase = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 4, 16), extBlack);
  extBase.rotation.x = Math.PI / 2;
  extBase.position.z = 2;
  extGroup.add(extBase);
  const extBody = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.2, 46, 18), extRed);
  extBody.rotation.x = Math.PI / 2;
  extBody.position.z = 27;
  extGroup.add(extBody);
  const extLabel = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.4, 22, 18, 1, true, -0.75, 1.5), extWhite);
  extLabel.rotation.x = Math.PI / 2;
  extLabel.position.z = 27;
  extGroup.add(extLabel);
  const extDome = new THREE.Mesh(new THREE.SphereGeometry(9.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), extRed);
  extDome.rotation.x = Math.PI / 2;
  extDome.position.z = 50;
  extGroup.add(extDome);
  const extCollar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 7, 12), extBlack);
  extCollar.rotation.x = Math.PI / 2;
  extCollar.position.z = 60.5;
  extGroup.add(extCollar);
  const extLever = new THREE.Mesh(new THREE.BoxGeometry(10, 2.6, 2.4), extBlack);
  extLever.position.set(4, 0, 64.5);
  extLever.rotation.y = -0.25;
  extGroup.add(extLever);
  const extHose = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 34, 8), extBlack);
  extHose.position.set(9.8, 3, 41);
  extHose.rotation.x = Math.PI / 2;
  extGroup.add(extHose);
  world.add(extGroup);
}

function build2FGalleryDetails(world, solids) {
  // 1. 左側の壁(北壁 y=-450)のみマットな黒(濃チャコール)。正面の壁(東壁 x=2175)と右側の壁(南壁)は白のまま残す
  const blackWallMat = new THREE.MeshStandardMaterial({
    color: 0x242629,
    roughness: 0.93,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const wallT = 1.8;
  // 左側の壁 (北壁 y=-450、扉2東側 x=76..2175、高さ z=60..500)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2175 - 76, wallT, 440), blackWallMat);
  leftWall.position.set((76 + 2175) / 2, -449.1, 280);
  world.add(leftWall);

  // 2. 左奥の縦長ガラス両開き扉 (正面の白壁 x=2175 の左寄り y=-325..-175, 高さ z=60..400)
  const dy0 = -325, dy1 = -175, dz0 = 60, dz1 = 400;
  const dw = dy1 - dy0; // 150 (縦長 150×340)
  const dh = dz1 - dz0; // 340
  const dmidY = (dy0 + dy1) / 2;
  const dmidZ = (dz0 + dz1) / 2;
  const doorX = 2172.0;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.48, metalness: 0.35, side: THREE.DoubleSide });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide });
  const glassGlowMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff, transparent: true, opacity: 0.92, side: THREE.DoubleSide });

  // 外枠 (左右縦枠・上枠・下枠)
  const fw = 6, fd = 6;
  for (const sy of [dy0 + fw / 2, dy1 - fw / 2]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(fd, fw, dh), frameMat);
    jamb.position.set(doorX, sy, dmidZ);
    world.add(jamb);
  }
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(fd, dw, fw + 1), frameMat);
  topBar.position.set(doorX, dmidY, dz1 - (fw + 1) / 2);
  world.add(topBar);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(fd, dw, 4), frameMat);
  botBar.position.set(doorX, dmidY, dz0 + 2);
  world.add(botBar);

  // 明るい逆光の縦長ガラス面 (2枚分)
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(dw - fw * 2, dh - fw - 5), glassGlowMat);
  glassPane.rotation.set(0, Math.PI / 2, Math.PI / 2);
  glassPane.position.set(doorX + 0.6, dmidY, dmidZ - 1);
  world.add(glassPane);

  // 中央の縦框 (両開きドアの合わせ目)
  const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(fd - 0.8, 4.5, dh - fw - 4), frameMat);
  centerMullion.position.set(doorX, dmidY, dmidZ - 1);
  world.add(centerMullion);

  // 両開きガラス扉の細い縦ハンドル
  for (const sy of [dmidY - 8, dmidY + 8]) {
    const hbar = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 46), handleMat);
    hbar.position.set(doorX - 3.6, sy, dz0 + 135);
    world.add(hbar);
  }

  // 3. 吹き抜け周りのフェンス当たり判定 (2F 床開口 x=600..1825, y=-50..250 から落下しないよう4辺をブロック)
  solids.push(
    { cx: 1225, cy: -75, hw: 615, hh: 15, a: 0, z0: 60, z1: 240, open: false },   // 北辺
    { cx: 1225, cy: 250, hw: 615, hh: 15, a: 0, z0: 60, z1: 240, open: false },   // 南辺
    { cx: 625, cy: 87.5, hw: 15, hh: 175, a: 0, z0: 60, z1: 240, open: false },   // 西辺
    { cx: 1825, cy: 87.5, hw: 15, hh: 175, a: 0, z0: 60, z1: 240, open: false }   // 東辺
  );

  // 4. クリスタルシャンデリア (吹き抜けの正確な中心 x=1212.5, y=100、天井 z=500 から吊り下げ)
  const chGroup = new THREE.Group();
  chGroup.position.set(1212.5, 100, 500);
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce2e8,
    metalness: 0.9,
    roughness: 0.16,
    side: THREE.DoubleSide,
  });
  const crystalMat = new THREE.MeshBasicMaterial({
    color: 0xf6fbff,
    transparent: true,
    opacity: 0.88,
  });
  const crystalWarmMat = new THREE.MeshBasicMaterial({
    color: 0xfff5dc,
    transparent: true,
    opacity: 0.94,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0xd8e2ec,
    transparent: true,
    opacity: 0.36,
  });

  // 天井の円形クローム台座 (キャノピー)
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(68, 66, 11, 32), chromeMat);
  canopy.rotation.x = Math.PI / 2;
  canopy.position.z = -5.5;
  chGroup.add(canopy);
  const canopyGlow = new THREE.Mesh(new THREE.CylinderGeometry(58, 58, 2, 28), crystalWarmMat);
  canopyGlow.rotation.x = Math.PI / 2;
  canopyGlow.position.z = -11.5;
  chGroup.add(canopyGlow);

  // 台座内の電球クラスター
  const innerBulbGeo = new THREE.SphereGeometry(7.5, 10, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(innerBulbGeo, crystalWarmMat);
    b.position.set(Math.cos(a) * 32, Math.sin(a) * 32, -18);
    chGroup.add(b);
  }
  const centerBulb = new THREE.Mesh(new THREE.SphereGeometry(9.5, 10, 8), crystalWarmMat);
  centerBulb.position.set(0, 0, -22);
  chGroup.add(centerBulb);

  // 外周の縦カーテン状クリスタルストランド (36本)
  const beadGeo = new THREE.SphereGeometry(2.3, 6, 5);
  const strandCount = 36;
  for (let i = 0; i < strandCount; i++) {
    const a = (i / strandCount) * Math.PI * 2;
    const r = 59;
    const len = 108 + Math.sin(i * 1.9) * 14 + (i % 2) * 12;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, len, 4), wireMat);
    wire.rotation.x = Math.PI / 2;
    wire.position.set(sx, sy, -11 - len / 2);
    chGroup.add(wire);
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      const bead = new THREE.Mesh(beadGeo, k % 2 === 0 ? crystalWarmMat : crystalMat);
      bead.position.set(sx, sy, -11 - (k / steps) * len);
      bead.scale.setScalar(k === steps ? 1.3 : 0.9);
      chGroup.add(bead);
    }
  }

  // 内側の球体フォルムを作るクリスタルリング (写真の特徴的な丸い光のかたまり)
  const orbRings = [
    { r: 42, z: -48, n: 18 },
    { r: 46, z: -74, n: 22 },
    { r: 40, z: -102, n: 18 },
    { r: 24, z: -124, n: 12 },
  ];
  const orbBeadGeo = new THREE.SphereGeometry(2.9, 6, 5);
  for (const ring of orbRings) {
    for (let i = 0; i < ring.n; i++) {
      const a = (i / ring.n) * Math.PI * 2 + ring.z * 0.05;
      const bead = new THREE.Mesh(orbBeadGeo, i % 3 === 0 ? crystalWarmMat : crystalMat);
      bead.position.set(Math.cos(a) * ring.r, Math.sin(a) * ring.r, ring.z);
      chGroup.add(bead);
    }
  }

  // シャンデリアの温かい広がりライト
  const chLight = new THREE.PointLight(0xfff5e0, 10, 18, 1.5);
  chLight.position.set(0, 0, -90);
  chGroup.add(chLight);
  world.add(chGroup);

  // 3. ショールーム天井のダウンライト (左列・中央・右列)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc, side: THREE.DoubleSide });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const dlRingGeo = new THREE.CylinderGeometry(11, 11, 2, 20);
  const dlBulbGeo = new THREE.CylinderGeometry(7.8, 7.8, 2.6, 20);
  const showroomLights = [
    // 左側 (黒壁沿い)
    [340, -340], [740, -340], [1140, -340], [1540, -340], [1920, -340],
    // 中央通路沿い (シャンデリアと重ならない位置)
    [440, 100], [820, 100], [1600, 100],
    // 右側 (白壁沿い)
    [420, 430], [920, 430], [1420, 430], [1920, 430],
  ];
  for (const [lx, ly] of showroomLights) {
    const ring = new THREE.Mesh(dlRingGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(lx, ly, 499);
    world.add(ring);
    const bulb = new THREE.Mesh(dlBulbGeo, bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, ly, 498.6);
    world.add(bulb);
  }
  for (const [px, py, inten] of [[680, 120, 5.0], [1680, 320, 4.5]]) {
    const pl = new THREE.PointLight(0xfff0d4, inten, 16, 1.5);
    pl.position.set(px, py, 455);
    world.add(pl);
  }

  // 4. 奥右側の濃チャコール天井下がり枠＋埋込エアコンカセット (写真の右上再現)
  const acBox = new THREE.Group();
  acBox.position.set(1985, 420, 488);
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(240, 210, 24), blackWallMat);
  acBox.add(soffit);
  const acMat = new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.55, side: THREE.DoubleSide });
  const acLouverMat = new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.65, side: THREE.DoubleSide });
  const acPanel = new THREE.Mesh(new THREE.BoxGeometry(156, 156, 3), acMat);
  acPanel.position.z = -12.5;
  acBox.add(acPanel);
  const acCenter = new THREE.Mesh(new THREE.BoxGeometry(88, 88, 4), acLouverMat);
  acCenter.position.z = -12.9;
  acBox.add(acCenter);
  const acCore = new THREE.Mesh(new THREE.BoxGeometry(68, 68, 4.6), acMat);
  acCore.position.z = -13.1;
  acBox.add(acCore);
  world.add(acBox);
}

function create2FVerticalSignage(world) {
  // 2Fラウンジ ソファ上の縦型サイネージ (props.js: x=-112.5..-37.5, y=25..29, z=195..330)
  // 専用フォルダ (/signage) 内の画像をランダムで自動切り替え表示する。
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 920;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const drawFallback = () => {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#10212b');
    grad.addColorStop(1, '#223e4d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f28c28';
    ctx.fillRect(54, 340, 14, 180);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('大王製作所', 88, 420);
    ctx.fillStyle = '#cfdce6';
    ctx.font = '24px sans-serif';
    ctx.fillText('DAIO MANUFACTURING', 88, 470);
    tex.needsUpdate = true;
  };
  drawFallback();

  const drawPhoto = (img) => {
    const cw = canvas.width;
    const ch = canvas.height;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;

    // 背景: 画面全体にカバー表示して少し暗くし、縦横比が異なる写真でも綺麗に馴染ませる
    ctx.fillStyle = '#0f1419';
    ctx.fillRect(0, 0, cw, ch);
    const coverScale = Math.max(cw / iw, ch / ih);
    const bw = iw * coverScale;
    const bh = ih * coverScale;
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.drawImage(img, (cw - bw) / 2, (ch - bh) / 2, bw, bh);
    ctx.restore();

    // 前景: 元の縦横比を保って中央に鮮明表示
    const footerH = 128;
    const padX = 20;
    const availW = cw - padX * 2;
    const availH = ch - footerH - 36;
    const fitScale = Math.min(availW / iw, availH / ih);
    const fw = iw * fitScale;
    const fh = ih * fitScale;
    const fx = (cw - fw) / 2;
    const fy = 20 + (availH - fh) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.drawImage(img, fx, fy, fw, fh);
    ctx.restore();

    // 下部ブランドバー
    ctx.fillStyle = 'rgba(14, 19, 25, 0.9)';
    ctx.fillRect(0, ch - footerH, cw, footerH);
    ctx.fillStyle = '#f28c28';
    ctx.fillRect(28, ch - footerH + 28, 8, 68);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText('大王製作所', 52, ch - footerH + 60);
    ctx.fillStyle = '#c4d0db';
    ctx.font = '18px sans-serif';
    ctx.fillText('DAIO MANUFACTURING  •  GALLERY', 52, ch - footerH + 90);
    tex.needsUpdate = true;
  };

  // 専用フォルダ /signage から画像一覧を取得（server.js 経由、静的配信時は signage/images.json にフォールバック）
  const normalizeUrl = (item) => {
    if (!item || typeof item !== 'string') return null;
    if (item.startsWith('/') || /^https?:\/\//.test(item)) return item;
    return `signage/${encodeURIComponent(item)}`;
  };

  const fetchSignageList = async () => {
    try {
      const res = await fetch('/api/signage-images', { cache: 'no-store' });
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (Array.isArray(data.images)) {
            return data.images.map(normalizeUrl).filter(Boolean);
          }
        }
      }
    } catch {}
    try {
      const res = await fetch('signage/images.json', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.images)) {
          return data.images.map(normalizeUrl).filter(Boolean);
        }
      }
    } catch {}
    return [];
  };

  const loadedImgs = [];
  let currentIdx = -1;
  let timer = 0;

  const showRandom = () => {
    if (!loadedImgs.length) return;
    let next = Math.floor(Math.random() * loadedImgs.length);
    if (loadedImgs.length > 1 && next === currentIdx) {
      next = (next + 1) % loadedImgs.length;
    }
    currentIdx = next;
    drawPhoto(loadedImgs[currentIdx]);
    timer = 0;
  };

  fetchSignageList().then((urls) => {
    for (const src of urls) {
      const img = new Image();
      img.onload = () => {
        loadedImgs.push(img);
        if (loadedImgs.length === 1) showRandom();
      };
      img.onerror = () => {};
      img.src = src;
    }
  });

  // 黒ベゼル + 縦型液晶画面 (x=-75, y=29.4, z=262.5、南向き +Y)
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(75, 1.2, 135),
    new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide })
  );
  bezel.position.set(-75, 29.0, 262.5);
  world.add(bezel);

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 126),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  screenMesh.rotation.x = Math.PI / 2;
  screenMesh.position.set(-75, 29.8, 262.5);
  world.add(screenMesh);

  return {
    pickables: [screenMesh, bezel],
    nextRandom: showRandom,
    update(dt) {
      if (!loadedImgs.length) return;
      timer += dt;
      if (timer >= 5.0) showRandom();
    },
  };
}

/* ------------------------------------------------------------------ メイン初期化 */
async function init() {
  setLoadStatus('建物データを読み込んでいます…');
  const [sceneData, texturesData] = await Promise.all([
    fetchJson('scene-data.json'),
    fetchJson('textures.json').catch(() => ({})),
  ]);

  setLoadStatus('テクスチャを準備しています…');
  const texMap = new Map();
  const procMap = new Map();

  // textures.json に内蔵された画像を読み込み
  const texEntries = Object.entries(texturesData || {});
  await Promise.all(
    texEntries.map(async ([key, val]) => {
      if (val && val.src) {
        const tex = await loadImageTexture(val.src, 5000);
        if (tex) texMap.set(key, { tex, w: val.w || 256, h: val.h || 256 });
      }
    })
  );

  function getTex(path) {
    if (!path) return null;
    if (path.startsWith('proc:')) {
      if (!procMap.has(path)) {
        const t = createProceduralTexture(path);
        if (t) procMap.set(path, t);
      }
      return procMap.get(path) || null;
    }
    const embedded = texMap.get(path);
    if (embedded) return embedded.tex;
    return null;
  }

  function texInfo(path) {
    if (!path) return null;
    if (path === 'proc:carpet') return { w: 150, h: 150 }; // 市松1枚 = 75×75 GD (約50cm実寸スケール)
    if (path.startsWith('proc:')) return { w: 256, h: 256 };
    const e = texMap.get(path);
    return e ? { w: e.w, h: e.h } : null;
  }

  const matCache = new Map();
  function getMat(inst, face) {
    const path = (inst.faces && inst.faces[face]) || '';
    const isGlass = inst.name === 'ガラス' || inst.name === '自動ドア' || inst.name === '窓';
    const isFloor = inst.name === 'Floor' || inst.name === '屋根' || inst.name === 'ロビー';
    const isWall = inst.name === '黒壁白壁';
    const floorTag = inst.name === '屋根' ? `|z${Math.floor(inst.z / 500)}` : '';
    const key = `${inst.name}|${path}|${inst.tint}|${inst.materialType}|${isGlass ? 1 : 0}${floorTag}`;
    if (matCache.has(key)) return matCache.get(key);

    const color = parseTint(inst.tint);
    let map = getTex(path);

    if (!map && inst.name === 'Floor') map = getTex('proc:carpet');
    if (!map && inst.name === 'ロビー') map = getTex('proc:marble');
    if (!map && isFloor && inst.name === '屋根') {
      if (inst.z >= 500) color.setHex(inst.z >= 1500 ? 0x2f435a : inst.z >= 1000 ? 0x3b5848 : 0x2e3034);
      else color.setHex(0x8a8f94);
    }
    if (!map && isWall) {
      color.setHex(inst.z < -200 ? 0x9fa4aa : 0xdcded8);
    }
    if (inst.name === 'エレベーター床') color.setHex(0x55565c);

    const opts = {
      color,
      side: THREE.DoubleSide,
    };
    if (map) opts.map = map;
    if (isGlass) {
      opts.transparent = true;
      opts.opacity = inst.name === '窓' ? 0.55 : 0.34;
      opts.depthWrite = false;
    }

    const isDarkCeil = inst.name === '屋根' && inst.z >= 500 && inst.z < 1000;
    const mat =
      inst.materialType === 'Basic' && !isFloor && !isWall
        ? new THREE.MeshBasicMaterial(opts)
        : new THREE.MeshStandardMaterial({
            ...opts,
            roughness: isGlass ? 0.15 : isDarkCeil ? 0.94 : 0.82,
            metalness: isGlass ? 0.1 : 0.04,
          });
    matCache.set(key, mat);
    return mat;
  }

  /* ------------------------------------------------------------------ シーンインスタンス分類 */
  const solids = [];
  const floorBoxes = [];
  const staticCubes = [];
  const drawerInsts = [];
  const swingDoorInsts = [];
  const autoDoorInsts = [];
  const elevDoorInsts = [];
  const shutterInsts = [];
  const modelInsts = [];
  const props = buildProps();

  for (const raw of sceneData.instances || []) {
    const inst = { ...raw, faces: { ...(raw.faces || {}) }, visible: { ...(raw.visible || {}) } };
    const n = inst.name;
    if (n === 'Camera' || n === 'gallery') continue;

    // PATCH.json: 大王ロゴの rx 補正
    if (n === '大王ロゴ' && inst.kind === 'cube') {
      inst.rx = -90;
    }
    // 2F床(Floor)に市松タイルカーペットの繰り返しUVを有効化
    if (n === 'Floor' && !inst.faces.front) {
      inst.faces.front = 'proc:carpet';
    }
    // main.js.patch: 3F〜5Fの屋根上面にウォールナット木目
    if (n === '屋根' && inst.z >= 500) {
      inst.faces.front = 'proc:walnut';
    }

    // 1F エレベーター前の壁を開口 (x: -510..-270) して通り抜けられるようにする
    if (
      n === '黒壁白壁' &&
      inst.z <= -480 &&
      inst.z + inst.d >= -100 &&
      inst.x < -510 &&
      inst.x + inst.w > -270 &&
      inst.y <= -55 &&
      inst.y + inst.h >= -55
    ) {
      const leftW = -510 - inst.x;
      const rightX = -270;
      const rightW = inst.x + inst.w - rightX;
      if (leftW > 2) staticCubes.push({ ...inst, w: leftW });
      if (rightW > 2) staticCubes.push({ ...inst, x: rightX, w: rightW });
      continue;
    }

    if (n === '商品棚') {
      inst.variant = 0;
      drawerInsts.push(inst);
      continue;
    }
    if (n === '車庫') {
      shutterInsts.push(inst);
      continue;
    }
    // 2Fショールーム奥の不要な横長の窓を除外 (縦長のガラス扉を build2FGalleryDetails で描画)
    if (n === '窓' && inst.x > 2000 && inst.z >= 100 && inst.z < 400) {
      continue;
    }
    if (n === '自動ドア') {
      autoDoorInsts.push(inst);
      continue;
    }
    if (n === 'ドア' || n === '扉2') {
      swingDoorInsts.push(inst);
      continue;
    }
    if (n === '扉') {
      // エレベーター乗場扉は x 座標が -550..-200 付近。車庫床プレート(y>500)は昇降台と重複するため除外
      if (inst.x > -600 && inst.x < -200) {
        elevDoorInsts.push(inst);
      } else if (inst.y <= 500) {
        staticCubes.push(inst);
      }
      continue;
    }
    if (inst.kind === 'model') {
      modelInsts.push(inst);
      continue;
    }
    if (inst.kind === 'cube') {
      staticCubes.push(inst);
    }
  }

  for (const p of props) staticCubes.push(p);

  // 2F引き出し室 商品棚下の床スラブ補完 (Ver.42)
  staticCubes.push({
    kind: 'cube',
    name: 'Floor',
    x: -3650,
    y: 650,
    z: 10,
    w: 2800,
    h: 2050,
    d: 50,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:carpet', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // L字アスファルト道路 (1F道路面)
  const roadMat = new THREE.MeshStandardMaterial({
    map: getTex('proc:asphalt'),
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const roadGroup = new THREE.Group();
  const roadH = new THREE.Mesh(new THREE.BoxGeometry(6200, 900, 6), roadMat);
  roadH.position.set(-1450, 3150, ROAD_Z + 1);
  roadGroup.add(roadH);
  const roadV = new THREE.Mesh(new THREE.BoxGeometry(900, 2600, 6), roadMat);
  roadV.position.set(1780, 2280, ROAD_Z + 1.6);
  roadGroup.add(roadV);
  world.add(roadGroup);
  floorBoxes.push({ cx: -1450, cy: 3150, hw: 3100, hh: 450, a: 0, top: (ROAD_Z + 4) / 100 });
  floorBoxes.push({ cx: 1780, cy: 2280, hw: 450, hh: 1300, a: 0, top: (ROAD_Z + 4) / 100 });

  /* ------------------------------------------------------------------ 静的キューブをバッチ描画 */
  setLoadStatus('建物メッシュを生成しています…');
  const batches = bakeCubes(staticCubes, {
    texInfo,
    orientationOf: (name) => (name === 'ガラス' || name === '窓' ? 'Z' : 'Y'),
    repeatOf: (name, face) =>
      (name === 'Floor' || name === '屋根' || name === 'ロビー' || name === '大理石') && face === 'front',
    matKey: (inst, face) => {
      const floorTag = inst.name === '屋根' ? `|z${Math.floor(inst.z / 500)}` : '';
      return `${inst.name}|${inst.faces[face] || ''}|${inst.tint || ''}|${inst.materialType || ''}${floorTag}`;
    },
  });

  for (const b of batches.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setIndex(b.idx);
    const mesh = new THREE.Mesh(geo, getMat(b.meta.i, b.meta.face));
    world.add(mesh);
  }

  /* ------------------------------------------------------------------ 当たり判定 / 床面 */
  for (const inst of staticCubes) {
    const ab = instanceAABB(inst);
    const hw = (ab.maxx - ab.minx) / 2;
    const hh = (ab.maxy - ab.miny) / 2;
    if (
      inst.name === 'Floor' ||
      inst.name === '屋根' ||
      inst.name === 'ロビー' ||
      inst.name === '赤床' ||
      inst.name === '大理石' ||
      inst.name === 'エレベーター床'
    ) {
      floorBoxes.push({ cx: ab.cx, cy: ab.cy, hw, hh, a: 0, top: ab.z1 / 100 });
    }
    if (
      inst.name === '黒壁白壁' ||
      inst.name === '外壁' ||
      inst.name === '外壁正面' ||
      inst.name === '壁2' ||
      inst.name === 'ガラス' ||
      inst.name === SOLID_PROP
    ) {
      if (ab.z1 - ab.z0 > 20) {
        solids.push({ cx: ab.cx, cy: ab.cy, hw, hh, a: 0, z0: ab.z0, z1: ab.z1, open: false });
      }
    }
  }

  /* ------------------------------------------------------------------ 引き出し (interact.js) */
  const drawerSideMat = new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.78, side: THREE.DoubleSide });
  const drawerFrameMat = new THREE.MeshStandardMaterial({ color: 0xc68e44, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
  const drawerTex = getTex('assets/image/IMG_3736 (1).png');
  const drawerFrontMats = [0, 1, 2, 3].map(
    (v) =>
      new THREE.MeshStandardMaterial({
        map: drawerTex || null,
        color: v === 3 ? 0xe0e2e5 : 0xffffff,
        roughness: 0.65,
        side: THREE.DoubleSide,
      })
  );
  const drawers = createDrawers(world, drawerInsts, {
    side: drawerSideMat,
    frame: drawerFrameMat,
    front: drawerFrontMats,
  });
  for (const r of drawerRuns(drawerInsts, instanceAABB)) {
    solids.push({
      cx: (r.minx + r.maxx) / 2,
      cy: (r.miny + r.maxy) / 2,
      hw: (r.maxx - r.minx) / 2,
      hh: (r.maxy - r.miny) / 2,
      a: 0,
      z0: r.z0,
      z1: r.z1,
      open: false,
    });
  }

  /* ------------------------------------------------------------------ エレベーター (1F〜5F) */
  const elevFloors = [
    { name: '1F', top: GROUND_1F },
    { name: '2F', top: FLOOR_2F },
    { name: '3F', top: 510 },
    { name: '4F', top: 1010 },
    { name: '5F', top: 1510 },
  ];
  const elevator = createElevator(
    world,
    {
      x0: -612,
      x1: -135,
      y0: -436,
      y1: -61,
      doorX0: -502,
      doorX1: -275,
      floors: elevFloors,
      startIdx: 1,
    },
    solids,
    floorBoxes,
    {}
  );

  // 各階の乗り場ポータル枠 (IMG_0349再現: 奥行きのある濃黒ブロンズ枠) & 呼び出しスイッチ (白壁 y=25 の扉右側)
  const hallCallPickables = [];
  const hallCallBtnMats = [];
  const hallLedCanvas = document.createElement('canvas');
  hallLedCanvas.width = 96;
  hallLedCanvas.height = 128;
  const hallLedCtx = hallLedCanvas.getContext('2d');
  const hallLedTex = new THREE.CanvasTexture(hallLedCanvas);
  hallLedTex.colorSpace = THREE.SRGBColorSpace;
  let lastLedText = '';
  const updateHallLed = (txt) => {
    if (txt === lastLedText) return;
    lastLedText = txt;
    hallLedCtx.fillStyle = '#101215';
    hallLedCtx.fillRect(0, 0, 96, 128);
    hallLedCtx.fillStyle = '#ff6a42';
    hallLedCtx.font = 'bold 78px "Courier New", monospace';
    hallLedCtx.textAlign = 'center';
    hallLedCtx.textBaseline = 'middle';
    hallLedCtx.fillText(txt, 48, 68);
    hallLedTex.needsUpdate = true;
  };
  updateHallLed('2');

  const portalFrameMat = new THREE.MeshStandardMaterial({
    color: 0x201a16,
    roughness: 0.32,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const hallSteelMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8ce,
    metalness: 0.85,
    roughness: 0.24,
    side: THREE.DoubleSide,
  });
  const hallBezelMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.4,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });

  const evInnerL = -502, evInnerR = -275; // かご開口(-502..-275)と厳密一致
  const evOuterL = -516, evOuterR = -261;
  const evJambW = 14;
  const evDepthY0 = -52, evDepthY1 = 29; // 壁厚(-52..+25)を貫き、廊下壁面より少し前(+29)まで
  const evDepth = evDepthY1 - evDepthY0;
  const evMidY = (evDepthY0 + evDepthY1) / 2;
  const evDoorY = -46; // 扉は写真のように枠の奥側に配置
  const evPortalH = 340;
  const evDoorH = 328;

  elevFloors.forEach((fl, idx) => {
    const z0 = fl.top;
    const z1 = z0 + evPortalH;
    const midZ = (z0 + z1) / 2;

    // 深い黒ブロンズ枠 (左縦枠・右縦枠・上枠 — 開閉時もそのまま固定表示)
    const jGeo = new THREE.BoxGeometry(evJambW, evDepth, evPortalH);
    const jL = new THREE.Mesh(jGeo, portalFrameMat);
    jL.position.set(evOuterL + evJambW / 2, evMidY, midZ);
    world.add(jL);
    const jR = new THREE.Mesh(jGeo, portalFrameMat);
    jR.position.set(evOuterR - evJambW / 2, evMidY, midZ);
    world.add(jR);
    const topLintel = new THREE.Mesh(new THREE.BoxGeometry(evOuterR - evOuterL, evDepth, 12), portalFrameMat);
    topLintel.position.set((evOuterL + evOuterR) / 2, evMidY, z1 - 6);
    world.add(topLintel);
    // 廊下側の細い外縁トリム
    const trimGeo = new THREE.BoxGeometry(6, 4, evPortalH + 4);
    const tL = new THREE.Mesh(trimGeo, portalFrameMat);
    tL.position.set(evOuterL + 1, 27, midZ);
    world.add(tL);
    const tR = new THREE.Mesh(trimGeo, portalFrameMat);
    tR.position.set(evOuterR - 1, 27, midZ);
    world.add(tR);

    // 呼び出しスイッチ盤 (廊下白壁 y=25 の扉右横 x=-232、IMG_0349再現)
    const grp = new THREE.Group();
    const callX = -232;
    const callBaseY = 27.2;
    const callMidZ = fl.top + 162;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(24, 4.8, 108), hallSteelMat);
    plate.position.set(callX, callBaseY, callMidZ);
    plate.userData.callFloor = idx;
    grp.add(plate);

    // 上部の黒ガラスインジケータ + リアルタイム階数LED
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(21, 5.4, 34), hallBezelMat);
    bezel.position.set(callX, callBaseY + 0.3, callMidZ + 29);
    bezel.userData.callFloor = idx;
    grp.add(bezel);
    const ledMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 23),
      new THREE.MeshBasicMaterial({ map: hallLedTex, side: THREE.DoubleSide })
    );
    ledMesh.rotation.x = Math.PI / 2;
    ledMesh.position.set(callX, callBaseY + 3.2, callMidZ + 29);
    ledMesh.userData.callFloor = idx;
    grp.add(ledMesh);

    // 下部の丸型呼び出しボタン 2個 (▲ 上 / ▼ 下)
    const btnMat = new THREE.MeshStandardMaterial({
      color: 0xd0d5da,
      emissive: 0x000000,
      metalness: 0.72,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    hallCallBtnMats[idx] = btnMat;
    const btnPick = [];
    for (const bzOff of [-14, -30]) {
      const bRing = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 2.2, 20), hallBezelMat);
      bRing.position.set(callX, callBaseY + 2.6, callMidZ + bzOff);
      bRing.userData.callFloor = idx;
      grp.add(bRing);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 2.8, 20), btnMat);
      b.position.set(callX, callBaseY + 3.0, callMidZ + bzOff);
      b.userData.callFloor = idx;
      grp.add(b);
      btnPick.push(bRing, b);
    }
    world.add(grp);
    hallCallPickables.push(plate, bezel, ledMesh, ...btnPick);
  });

  /* ------------------------------------------------------------------ ドア (自動ガラス戸 / 開き戸 / EV扉) */
  const doorDefs = [];
  const makeCubeMesh = (inst, mat) => {
    const g = new THREE.BoxGeometry(inst.w, inst.h, inst.d);
    const uv = g.getAttribute('uv');
    for (let m = 0; m < 6; m++) for (let k = 0; k < 4; k++) { const [u, v] = plainUV(m, k, 'Y'); uv.setXY(m * 4 + k, u, v); }
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(inst.x + inst.w / 2, inst.y + inst.h / 2, inst.z + inst.d / 2);
    mesh.rotation.copy(instanceRotation(inst));
    return mesh;
  };

  autoDoorInsts.forEach((inst, idx) => {
    const grp = new THREE.Group();
    const mesh = makeCubeMesh(
      inst,
      new THREE.MeshStandardMaterial({ color: 0xbce0f0, transparent: true, opacity: 0.35, roughness: 0.12, side: THREE.DoubleSide })
    );
    grp.add(mesh);
    doorDefs.push({
      group: grp,
      kind: 'auto',
      axis: 'y',
      dir: idx % 2 === 0 ? -1 : 1,
      len: inst.h * 0.9,
      aabb: instanceAABB(inst),
    });
  });

  swingDoorInsts.forEach((inst) => {
    if (inst.name === '扉2') {
      // 扉2: 開口部 y=-300..-100 (幅200) の両開き・両面開き木製扉 (ダークウォールナット＋縦アルミスリット)
      // 2Fは壁開口の中心 x=63 (z=60..430)、1Fは壁面手前の x=inst.x (z=-490..-80) に配置
      const is2F = inst.z > 0;
      const doorX = is2F ? 63 : inst.x;
      const y0 = -300;
      const y1 = -100;
      const z0 = is2F ? 60 : -490;
      const z1 = is2F ? 430 : -80;
      const jambW = 4;
      const headerH = 5;
      const sillH = 2;
      const doorThick = Math.max(10, inst.d || 12);
      const frameD = is2F ? 28 : doorThick + 4;

      // 固定外枠 (濃茶の左右縦枠・上枠 + アルミ下枠)
      world.add(createDoor2FrameThree(doorX, y0, y1, z0, z1, frameD, jambW, headerH, sillH));

      const innerY0 = y0 + jambW;
      const innerY1 = y1 - jambW;
      const leafW = (innerY1 - innerY0) / 2; // 96
      const leafZ0 = z0 + sillH;
      const leafZ1 = z1 - headerH;
      const leafH = leafZ1 - leafZ0;
      const centerZ = (leafZ0 + leafZ1) / 2;

      const fullAabb = {
        minx: doorX - doorThick / 2,
        maxx: doorX + doorThick / 2,
        miny: y0,
        maxy: y1,
        z0,
        z1,
        cx: doorX,
        cy: (y0 + y1) / 2,
      };
      const center = { x: doorX, y: (y0 + y1) / 2 };
      const nrm = { x: 1, y: 0 };

      // 左扉 (枠内端 y=-296 を軸に +Y 方向へ伸びる)
      const grpL = new THREE.Group();
      grpL.position.set(doorX, innerY0, 0);
      grpL.add(createDoor2LeafThree(leafW, leafH, doorThick, centerZ, 1));
      doorDefs.push({
        group: grpL,
        kind: 'swing',
        swingDir: 1,
        center,
        nrm,
        aabb: fullAabb,
      });

      // 右扉 (枠内端 y=-104 を軸に -Y 方向へ伸びる)
      const grpR = new THREE.Group();
      grpR.position.set(doorX, innerY1, 0);
      grpR.add(createDoor2LeafThree(leafW, leafH, doorThick, centerZ, -1));
      doorDefs.push({
        group: grpR,
        kind: 'swing',
        swingDir: -1,
        center,
        nrm,
        aabb: fullAabb,
      });
      return;
    }

    // 通常の片開きドア: 扉の厚み中心線上の端にヒンジ軸を配置
    const ab = instanceAABB(inst);
    const alongY = (ab.maxy - ab.miny) > (ab.maxx - ab.minx);
    const hx = alongY ? ab.cx : ab.minx;
    const hy = alongY ? ab.miny : ab.cy;
    const grp = new THREE.Group();
    grp.position.set(hx, hy, 0);
    const mesh = makeCubeMesh(
      inst,
      new THREE.MeshStandardMaterial({
        map: getTex('assets/image/IMG_3748.png'),
        color: 0xffffff,
        roughness: 0.72,
        side: THREE.DoubleSide,
      })
    );
    mesh.position.x -= hx;
    mesh.position.y -= hy;
    grp.add(mesh);
    doorDefs.push({
      group: grp,
      kind: 'swing',
      center: { x: ab.cx, y: ab.cy },
      nrm: alongY ? { x: 1, y: 0 } : { x: 0, y: 1 },
      aabb: ab,
    });
  });

  // 各階のエレベーター乗場扉 (IMG_0349再現: 枠の奥 y=-46 に配置した濃黒ブロンズ両開き・壁ポケット収納扉)
  const elevDoorMat = new THREE.MeshStandardMaterial({
    color: 0x2c241f,
    roughness: 0.38,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  const elevSeamMat = new THREE.MeshStandardMaterial({ color: 0x110e0c, roughness: 0.9, side: THREE.DoubleSide });
  const elevLeafW = (evInnerR - evInnerL) / 2; // 113.5
  elevFloors.forEach((fl, elevIdx) => {
    const z0 = fl.top;
    const z1 = z0 + evDoorH;
    const midZ = (z0 + z1) / 2;
    const sharedAabb = {
      minx: evInnerL,
      maxx: evInnerR,
      miny: evDoorY - 5,
      maxy: evDoorY + 5,
      z0,
      z1,
    };

    // 左扉 (西端 evInnerL を軸にポケットへ収納)
    const grpL = new THREE.Group();
    grpL.position.set(evInnerL, evDoorY, 0);
    const meshL = new THREE.Mesh(new THREE.BoxGeometry(elevLeafW - 0.5, 6, evDoorH), elevDoorMat);
    meshL.position.set((elevLeafW - 0.5) / 2, 0, midZ);
    grpL.add(meshL);
    const seamL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, evDoorH), elevSeamMat);
    seamL.position.set(elevLeafW - 0.25, 0, midZ);
    grpL.add(seamL);
    doorDefs.push({
      group: grpL,
      kind: 'elev',
      aabb: sharedAabb,
      elevIdx,
    });

    // 右扉 (東端 evInnerR を軸にポケットへ収納)
    const grpR = new THREE.Group();
    grpR.position.set(evInnerR, evDoorY, 0);
    const meshR = new THREE.Mesh(new THREE.BoxGeometry(elevLeafW - 0.5, 6, evDoorH), elevDoorMat);
    meshR.position.set(-(elevLeafW - 0.5) / 2, 0, midZ);
    grpR.add(meshR);
    const seamR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, evDoorH), elevSeamMat);
    seamR.position.set(-(elevLeafW - 0.25), 0, midZ);
    grpR.add(seamR);
    doorDefs.push({
      group: grpR,
      kind: 'elev',
      aabb: sharedAabb,
      elevIdx,
    });
  });

  const doors = createDoors(world, doorDefs, solids);
  build2FCorridorDetails(world, solids);
  build2FGalleryDetails(world, solids);
  const verticalSignage = create2FVerticalSignage(world);

  /* ------------------------------------------------------------------ 駐車場シャッター & 昇降台 (Ver.42) */
  const garageControls = [];
  const liftPickables = [];
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x8f979f, metalness: 0.65, roughness: 0.38 });
  const deckMat = new THREE.MeshStandardMaterial({ map: getTex('proc:checker'), metalness: 0.6, roughness: 0.42 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c4, metalness: 0.85, roughness: 0.28 });

  const curbMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.5, roughness: 0.55, side: THREE.DoubleSide });
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x454a50, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide });

  shutterInsts.forEach((sh, idx) => {
    const cx = sh.x + sh.w / 2;
    const cy = sh.y + sh.h / 2;
    const baseZ = sh.z;
    const shutterGroup = new THREE.Group();
    const slats = 16;
    const shH = SHUTTER_H / slats;
    for (let s = 0; s < slats; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(sh.w, 16, shH - 2), shutterMat);
      slat.position.set(cx, cy, baseZ + s * shH + shH / 2);
      shutterGroup.add(slat);
    }
    world.add(shutterGroup);

    // 各シャッターの奥行に合わせて昇降台の長さ・位置を算出 (扉プレートと同じ車庫ピット範囲)
    // Bay 0/1 (sh.y=2675): y=975..2675 (len=1700), Bay 2 (sh.y=2420): y=1025..2420 (len=1395)
    const bayBackY = sh.y < 2500 ? 1025 : 975;
    const bayFrontY = sh.y;
    const deckW = sh.w - 20;
    const deckLen = Math.max(500, bayFrontY - bayBackY);
    const deckY = (bayBackY + bayFrontY) / 2;

    const deckGroup = new THREE.Group();
    deckGroup.position.set(cx, deckY, LIFT_HIGH_Z);
    const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(deckW, deckLen, 14), deckMat);
    deckPlate.position.set(0, 0, -7);
    deckGroup.add(deckPlate);
    // 左右のガイド縁石 (薄型)
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(12, deckLen, 22), curbMat);
      rail.position.set(side * (deckW / 2 - 6), 0, -2);
      deckGroup.add(rail);
    }
    world.add(deckGroup);
    const deckFloor = { cx, cy: deckY, hw: deckW / 2, hh: deckLen / 2, a: 0, top: LIFT_HIGH_Z / 100 };
    floorBoxes.push(deckFloor);

    // シャッター外側から道路端(y=2700)までを繋ぐアプローチ床 (特に奥まっているBay 2用)
    const roadEdgeY = 2700;
    const apronStartY = sh.y + sh.h - 20;
    const apronEndY = Math.max(roadEdgeY + 20, sh.y + sh.h + 40);
    const apronLen = apronEndY - apronStartY;
    const apronY = (apronStartY + apronEndY) / 2;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(sh.w + 40, apronLen, 6), apronMat);
    apron.position.set(cx, apronY, ROAD_Z + 1);
    world.add(apron);
    floorBoxes.push({ cx, cy: apronY, hw: (sh.w + 40) / 2, hh: apronLen / 2, a: 0, top: (ROAD_Z + 4) / 100 });

    // 道路側操作盤 (縦向き: シャッター開閉 + 昇降台上下)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(36, 12, 110), railMat);
    panel.position.set(sh.x + sh.w + 26, sh.y + sh.h + 18, baseZ + 125);
    world.add(panel);

    const makeBtn = (dz, color, action) => {
      const b = new THREE.Mesh(
        new THREE.CylinderGeometry(8.5, 8.5, 6, 16),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.3 })
      );
      b.position.set(sh.x + sh.w + 26, sh.y + sh.h + 26, baseZ + dz);
      b.userData.garageIdx = idx;
      b.userData.garageAction = action;
      world.add(b);
      liftPickables.push(b);
      return b;
    };
    makeBtn(160, 0x2ecc71, 'shutterOpen');
    makeBtn(138, 0xe74c3c, 'shutterClose');
    makeBtn(112, 0x3498db, 'liftUp');
    makeBtn(90, 0xf39c12, 'liftDown');

    garageControls.push({
      cx,
      cy: deckY,
      hw: deckW / 2,
      hh: deckLen / 2,
      shutterGroup,
      shutterAmt: 0,
      shutterTarget: 0,
      deck: deckGroup,
      deckFloor,
      liftZ: LIFT_HIGH_Z,
      liftTarget: LIFT_HIGH_Z,
    });
  });

  /* ------------------------------------------------------------------ 1F B&O風ステレオ (3Dジャズ音源) */
  const stereoPos = new THREE.Vector3(-42, 48, GROUND_1F);
  const stereoGroup = new THREE.Group();
  const boMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.72, roughness: 0.28 });
  const boGlow = new THREE.MeshBasicMaterial({ color: 0xe6edf5 });
  const towerH = 167;
  for (const dx of [-55, 0, 55]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(dx === 0 ? 44 : 18, 18, dx === 0 ? 110 : towerH), boMat);
    col.position.set(stereoPos.x + dx, stereoPos.y, stereoPos.z + (dx === 0 ? 55 : towerH / 2));
    stereoGroup.add(col);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(dx === 0 ? 36 : 10, 2, 12), boGlow);
    bar.position.set(stereoPos.x + dx, stereoPos.y + 10, stereoPos.z + 90);
    stereoGroup.add(bar);
  }
  world.add(stereoGroup);

  /* ------------------------------------------------------------------ 3Dオブジェクト (GLB不使用・Three.js再現) */
  // ガンダム / ロボ / プリンタ / 各種機械(lef200, mo220, ls100, フォトベンチ80/100, コンポジット, アクスタ)は削除
  setLoadStatus('什器・車両を生成しています…');
  let passatObj = null;
  let passatState = { x: -2225, y: 1900, z: LIFT_HIGH_Z, yaw: Math.PI / 2, speed: 0 };

  for (const inst of modelInsts) {
    if (inst.name === '棚') {
      world.add(createShelfThree(inst));
      continue;
    }
    if (inst.name === '棚黒') {
      world.add(createBlackRackThree(inst));
      continue;
    }
    if (inst.name === 'パサート') {
      passatObj = createPassatThree();
      const bay1 = garageControls[1];
      passatState.x = bay1 ? bay1.cx : inst.x;
      passatState.y = inst.y; // scene-data.json の元位置 (y=1900, 昇降台上の中央付近)
      passatState.z = LIFT_HIGH_Z;
      passatState.yaw = inst.angle * D2R;
      passatObj.position.set(passatState.x, passatState.y, passatState.z);
      passatObj.rotation.z = passatState.yaw;
      world.add(passatObj);
      continue;
    }
    // その他のGLB（ガンダム・プリンタ・機械類）は配置しない
  }

  // GD_TO_THREE は反射行列(det=-1)のため、world 内の全マテリアルを DoubleSide にして裏返りを防止
  world.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && m.side !== THREE.DoubleSide) {
        m.side = THREE.DoubleSide;
        m.needsUpdate = true;
      }
    }
  });

  /* ------------------------------------------------------------------ プレイヤー / 操作状態 */
  const P = {
    gx: sceneData.camera?.x ?? 264,
    gy: sceneData.camera?.y ?? 243,
    feetZ: FLOOR_2F,
    yaw: (-(sceneData.camera?.angle ?? 9) * Math.PI) / 180,
    pitch: 0,
    vz: 0,
    grounded: true,
    clip: true,
    driving: false,
  };

  /* ------------------------------------------------------------------ パサート運転ボタン (DOM) */
  const driveBtn = document.createElement('button');
  driveBtn.textContent = 'パサート乗車';
  driveBtn.style.cssText =
    'position:fixed;z-index:8;right:16px;bottom:146px;display:none;pointer-events:auto;font:600 15px system-ui;color:#fff;background:rgba(217,105,38,.92);border:1px solid #fff6;border-radius:12px;padding:12px 16px;';
  document.body.appendChild(driveBtn);

  const drivePad = document.createElement('div');
  drivePad.style.cssText =
    'position:fixed;z-index:8;right:16px;bottom:20px;display:none;grid-template-columns:repeat(3,52px);gap:6px;';
  const touchDrive = { f: false, b: false, l: false, r: false };
  const padBtn = (label, key) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText =
      'pointer-events:auto;height:52px;font-size:20px;background:rgba(16,24,32,.86);color:#fff;border:1px solid #fff5;border-radius:12px;padding:0;';
    b.onpointerdown = (e) => { e.stopPropagation(); touchDrive[key] = true; };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => { touchDrive[key] = false; };
    return b;
  };
  const sp1 = document.createElement('div'), sp2 = document.createElement('div');
  drivePad.append(sp1, padBtn('▲', 'f'), sp2, padBtn('◀', 'l'), padBtn('▼', 'b'), padBtn('▶', 'r'));
  document.body.appendChild(drivePad);

  function toggleDrive() {
    if (!passatObj) return;
    P.driving = !P.driving;
    if (!P.driving) {
      P.gx = passatState.x + 160;
      P.gy = passatState.y;
      P.feetZ = passatState.z;
    }
    driveBtn.textContent = P.driving ? '降車' : 'パサート乗車';
    drivePad.style.display = P.driving ? 'grid' : 'none';
    joy.x = 0;
    joy.y = 0;
    if (stickEl) stickEl.style.transform = '';
    if (joystickEl) {
      joystickEl.style.display = P.driving ? 'block' : '';
      joystickEl.style.opacity = P.driving ? '0.78' : '';
      joystickEl.style.pointerEvents = 'auto';
    }
  }
  driveBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleDrive(); });

  /* ------------------------------------------------------------------ 3D ジャズ BGM */
  let bgmCtx = null, bgmGain = null, bgmPanner = null, bgmPlaying = false, bgmTimer = 0;
  function updateBgmSpatial() {
    if (!bgmCtx || !bgmPanner || !bgmGain) return;
    const dx = P.gx - stereoPos.x, dy = P.gy - stereoPos.y, dz = P.feetZ - stereoPos.z;
    const dist = Math.hypot(dx, dy, dz) / 100;
    const atten = Math.max(0.06, Math.min(1, 1 / (1 + dist * 0.08)));
    bgmGain.gain.setTargetAtTime(atten * 0.25, bgmCtx.currentTime, 0.08);
    if (bgmPanner.pan) {
      const rightX = Math.cos(P.yaw), rightY = Math.sin(P.yaw);
      const pan = Math.max(-1, Math.min(1, ((-dx * rightX - dy * rightY) / 100) * 0.12));
      bgmPanner.pan.setTargetAtTime(pan, bgmCtx.currentTime, 0.08);
    }
  }
  function toggleBgm() {
    if (bgmPlaying) {
      bgmPlaying = false;
      clearInterval(bgmTimer);
      if (bgmCtx) { bgmCtx.close().catch(() => {}); bgmCtx = null; bgmGain = null; bgmPanner = null; }
      if (bgmBtn) bgmBtn.textContent = '♪ ジャズ再生';
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    bgmCtx = new AC();
    if (bgmCtx.state === 'suspended') bgmCtx.resume().catch(() => {});
    bgmGain = bgmCtx.createGain();
    bgmGain.gain.value = 0.2;
    bgmPanner = bgmCtx.createStereoPanner ? bgmCtx.createStereoPanner() : null;
    if (bgmPanner) {
      bgmGain.connect(bgmPanner);
      bgmPanner.connect(bgmCtx.destination);
    } else {
      bgmGain.connect(bgmCtx.destination);
    }
    bgmPlaying = true;
    if (bgmBtn) bgmBtn.textContent = '■ ジャズ停止';
    const chords = [
      [130.81, 164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23, 440.0],
      [130.81, 164.81, 196.0, 246.94, 293.66],
    ];
    let step = 0;
    const playBeat = () => {
      if (!bgmCtx || !bgmPlaying) return;
      const now = bgmCtx.currentTime;
      const chord = chords[Math.floor(step / 4) % chords.length];
      const bass = bgmCtx.createOscillator(), bg = bgmCtx.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(chord[step % 4] / 2, now);
      bg.gain.setValueAtTime(0.28, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      bass.connect(bg);
      bg.connect(bgmGain);
      bass.start(now);
      bass.stop(now + 0.5);
      if (step % 2 === 0) {
        chord.forEach((f, idx) => {
          const osc = bgmCtx.createOscillator(), g = bgmCtx.createGain();
          osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(f * 2, now);
          g.gain.setValueAtTime(0.06, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
          osc.connect(g);
          g.connect(bgmGain);
          osc.start(now);
          osc.stop(now + 0.9);
        });
      }
      step++;
    };
    playBeat();
    bgmTimer = setInterval(playBeat, 520);
  }
  if (bgmBtn) bgmBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleBgm(); });

  /* ------------------------------------------------------------------ 入力処理 (PC + iPad) */
  const keys = new Set();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function interactAt(nx, ny) {
    pointer.set(nx, ny);
    raycaster.setFromCamera(pointer, camera);

    const elevHits = raycaster.intersectObjects(elevator.pickables, true);
    for (const h of elevHits) {
      const dAct = elevator.doorActionForHit && elevator.doorActionForHit(h);
      if (dAct === 'open') { elevator.openDoor(); return; }
      if (dAct === 'close') { elevator.closeDoor(); return; }
      const fl = elevator.floorForHit(h);
      if (fl !== null) { elevator.goTo(fl); return; }
    }
    const callHits = raycaster.intersectObjects(hallCallPickables, false);
    if (callHits.length) {
      elevator.callFloor(callHits[0].object.userData.callFloor);
      return;
    }
    const garageHits = raycaster.intersectObjects(liftPickables, false);
    if (garageHits.length) {
      const ud = garageHits[0].object.userData;
      const g = garageControls[ud.garageIdx];
      if (g) {
        if (ud.garageAction === 'shutterOpen') g.shutterTarget = 1;
        else if (ud.garageAction === 'shutterClose') g.shutterTarget = 0;
        else if (ud.garageAction === 'liftUp') g.liftTarget = LIFT_HIGH_Z;
        else if (ud.garageAction === 'liftDown') g.liftTarget = LIFT_LOW_Z;
      }
      return;
    }
    const drHits = raycaster.intersectObjects(drawers.pickables, false);
    if (drHits.length && drHits[0].distance < 8) {
      drawers.toggleHit(drHits[0]);
      return;
    }
    const signHits = raycaster.intersectObjects(verticalSignage.pickables, false);
    if (signHits.length) {
      verticalSignage.nextRandom();
    }
  }

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyC') {
      P.clip = !P.clip;
      if (clipBtn) clipBtn.textContent = `壁: ${P.clip ? 'ON' : 'OFF'}`;
    } else if (e.code === 'KeyE') {
      if (P.driving) toggleDrive();
      else if (passatObj && Math.hypot(P.gx - passatState.x, P.gy - passatState.y) < 340 && Math.abs(P.feetZ - passatState.z) < 200) toggleDrive();
      else interactAt(0, 0);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  if (clipBtn) {
    clipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      P.clip = !P.clip;
      clipBtn.textContent = `壁: ${P.clip ? 'ON' : 'OFF'}`;
    });
  }
  if (helpBtn && helpPanel) {
    helpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      helpPanel.style.display = helpPanel.style.display === 'block' ? 'none' : 'block';
    });
  }
  if (closeHelp && helpPanel) {
    closeHelp.addEventListener('click', (e) => { e.stopPropagation(); helpPanel.style.display = 'none'; });
  }

  // マウス視点変更 + クリック操作 (iframe内で pointerLock が拒否されてもエラーを出さない)
  let lastX = 0, lastY = 0, draggingLook = false, dragDist = 0;
  function safePointerLock() {
    try {
      const p = renderer.domElement.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // iframe等で pointerLock 非対応時はドラッグ視点で継続
    }
  }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button === 0 && document.pointerLockElement !== renderer.domElement) {
      draggingLook = true;
      dragDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener('pointerup', () => { draggingLook = false; });
  renderer.domElement.addEventListener('click', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      interactAt(0, 0);
      return;
    }
    if (dragDist > 6) return;
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -(e.clientY / window.innerHeight) * 2 + 1;
    interactAt(nx, ny);
    safePointerLock();
  });

  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      P.yaw -= e.movementX * 0.0024;
      P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - e.movementY * 0.0024));
    } else if (draggingLook) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      dragDist += Math.hypot(dx, dy);
      P.yaw -= dx * 0.004;
      P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - dy * 0.004));
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });

  // ジョイスティック操作 (PCのマウス/タッチ両対応 & 歩行/運転共通)
  const joy = { id: null, sx: 0, sy: 0, x: 0, y: 0 };
  let lookId = null, lookLX = 0, lookLY = 0;
  function updateStickFromClient(cx, cy) {
    const dx = Math.max(-44, Math.min(44, cx - joy.sx));
    const dy = Math.max(-44, Math.min(44, cy - joy.sy));
    joy.x = dx / 44;
    joy.y = dy / 44;
    if (stickEl) stickEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  function resetStick() {
    joy.id = null;
    joy.x = 0;
    joy.y = 0;
    if (stickEl) stickEl.style.transform = '';
  }
  if (joystickEl) {
    joystickEl.style.pointerEvents = 'auto';
    joystickEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const rect = joystickEl.getBoundingClientRect();
      joy.id = `ptr:${e.pointerId}`;
      joy.sx = rect.left + rect.width / 2;
      joy.sy = rect.top + rect.height / 2;
      joystickEl.setPointerCapture?.(e.pointerId);
      updateStickFromClient(e.clientX, e.clientY);
    });
    joystickEl.addEventListener('pointermove', (e) => {
      if (joy.id !== `ptr:${e.pointerId}`) return;
      e.stopPropagation();
      updateStickFromClient(e.clientX, e.clientY);
    });
    const endPtr = (e) => {
      if (joy.id === `ptr:${e.pointerId}`) {
        e.stopPropagation();
        resetStick();
      }
    };
    joystickEl.addEventListener('pointerup', endPtr);
    joystickEl.addEventListener('pointercancel', endPtr);
  }
  window.addEventListener('touchstart', (e) => {
    if (e.target && e.target.closest?.('#joystick')) return;
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.42 && joy.id === null) {
        joy.id = t.identifier;
        joy.sx = t.clientX;
        joy.sy = t.clientY;
      } else if (lookId === null) {
        lookId = t.identifier;
        lookLX = t.clientX;
        lookLY = t.clientY;
      }
    }
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        updateStickFromClient(t.clientX, t.clientY);
      } else if (t.identifier === lookId) {
        P.yaw -= (t.clientX - lookLX) * 0.0052;
        P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - (t.clientY - lookLY) * 0.0052));
        lookLX = t.clientX;
        lookLY = t.clientY;
      }
    }
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        resetStick();
      } else if (t.identifier === lookId) {
        lookId = null;
      }
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ------------------------------------------------------------------ 衝突判定 / 歩行面 */
  function blocked(x, y, z0, z1) {
    if (!P.clip) return false;
    for (const s of solids) {
      if (s.open) continue;
      if (z1 <= s.z0 || z0 >= s.z1) continue;
      const dx = Math.abs(x - s.cx);
      const dy = Math.abs(y - s.cy);
      if (dx < s.hw + PLAYER_R && dy < s.hh + PLAYER_R) return true;
    }
    return false;
  }

  function floorHeightAt(x, y, curFeetZ) {
    let best = -1e9;
    for (const f of floorBoxes) {
      const fz = f.top * 100;
      if (Math.abs(x - f.cx) <= f.hw + 8 && Math.abs(y - f.cy) <= f.hh + 8) {
        if (fz <= curFeetZ + STEP_UP && fz > best) best = fz;
      }
    }
    return best > -1e8 ? best : curFeetZ;
  }

  /* ------------------------------------------------------------------ ループ */
  let prevTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    // 動く要素の更新
    drawers.update(dt);
    verticalSignage.update(dt);
    const elevState = elevator.update(dt, P);
    doors.update(dt, P, elevator);
    // 乗り場LED表示 & 呼び出しボタン発光更新
    const curCab = elevator.cab;
    const ledFloorNum = curCab.moving ? curCab.target + 1 : curCab.floorIdx + 1;
    updateHallLed(String(ledFloorNum));
    hallCallBtnMats.forEach((m, idx) => {
      const called = (curCab.pending === idx) || (curCab.moving && curCab.target === idx);
      m.emissive.setHex(called ? 0xff8c1a : 0x000000);
      m.emissiveIntensity = called ? 1.2 : 0;
    });

    // 駐車場シャッター・昇降台
    for (const g of garageControls) {
      g.shutterAmt += (g.shutterTarget - g.shutterAmt) * Math.min(1, dt * 2.5);
      g.shutterGroup.position.z = g.shutterAmt * SHUTTER_H;
      const dz = g.liftTarget - g.liftZ;
      if (Math.abs(dz) > 0.5) {
        const step = Math.sign(dz) * Math.min(Math.abs(dz), 180 * dt);
        const carOnDeck =
          passatObj &&
          Math.abs(passatState.x - g.cx) < g.hw &&
          Math.abs(passatState.y - g.cy) < g.hh &&
          Math.abs(passatState.z - g.liftZ) < 60;
        g.liftZ += step;
        if (carOnDeck) passatState.z = g.liftZ;
      }
      g.deck.position.z = g.liftZ;
      g.deckFloor.top = g.liftZ / 100;
    }

    // パサート運転 / プレイヤー移動 (キーボード + 矢印ボタン + ジョイスティック対応)
    if (P.driving && passatObj) {
      const dead = (v) => (Math.abs(v) < 0.08 ? 0 : v);
      const fwd = Math.max(-1, Math.min(1,
        (keys.has('KeyW') || keys.has('ArrowUp') || touchDrive.f ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') || touchDrive.b ? 1 : 0) -
        dead(joy.y)
      ));
      const steer = Math.max(-1, Math.min(1,
        (keys.has('KeyA') || keys.has('ArrowLeft') || touchDrive.l ? 1 : 0) -
        (keys.has('KeyD') || keys.has('ArrowRight') || touchDrive.r ? 1 : 0) -
        dead(joy.x)
      ));
      passatState.speed += (fwd * 520 - passatState.speed) * Math.min(1, dt * 4);
      if (Math.abs(passatState.speed) > 10) {
        passatState.yaw += steer * Math.sign(passatState.speed) * 1.45 * dt;
      } else if (Math.abs(steer) > 0.1 && Math.abs(fwd) > 0.1) {
        passatState.yaw += steer * Math.sign(fwd) * 1.1 * dt;
      }
      passatState.x += Math.cos(passatState.yaw) * passatState.speed * dt;
      passatState.y += Math.sin(passatState.yaw) * passatState.speed * dt;
      passatState.z = floorHeightAt(passatState.x, passatState.y, passatState.z);
      passatObj.position.set(passatState.x, passatState.y, passatState.z);
      passatObj.rotation.z = passatState.yaw;
      if (passatObj.userData.wheels) {
        const spin = (passatState.speed * dt) / 34;
        for (const wg of passatObj.userData.wheels) wg.rotation.y += spin;
      }

      const camDist = 680;
      const cx = (passatState.x - Math.cos(passatState.yaw) * camDist) / 100;
      const cz = (passatState.y - Math.sin(passatState.yaw) * camDist) / 100;
      const cy = (passatState.z + 280) / 100;
      camera.position.set(cx, cy, cz);
      camera.lookAt(passatState.x / 100, (passatState.z + 90) / 100, passatState.y / 100);
    } else {
      let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
               (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joy.x;
      let mz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
               (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - joy.y;
      const mlen = Math.hypot(mx, mz);
      if (mlen > 1) { mx /= mlen; mz /= mlen; }

      const fx = -Math.sin(P.yaw), fy = -Math.cos(P.yaw);
      const rx = Math.cos(P.yaw), ry = -Math.sin(P.yaw);
      const dx = (fx * mz + rx * mx) * WALK_SPEED * dt;
      const dy = (fy * mz + ry * mx) * WALK_SPEED * dt;

      if (!blocked(P.gx + dx, P.gy, P.feetZ + 12, P.feetZ + EYE_H)) P.gx += dx;
      if (!blocked(P.gx, P.gy + dy, P.feetZ + 12, P.feetZ + EYE_H)) P.gy += dy;

      if (elevState.inside) {
        P.feetZ = elevState.cabZ;
        P.vz = 0;
      } else {
        const ground = floorHeightAt(P.gx, P.gy, P.feetZ);
        if (P.feetZ > ground + 2) {
          P.vz -= GRAVITY * dt;
          P.feetZ += P.vz * dt;
          if (P.feetZ <= ground) { P.feetZ = ground; P.vz = 0; }
        } else {
          P.feetZ += (ground - P.feetZ) * Math.min(1, dt * 16);
          P.vz = 0;
        }
      }

      camera.position.set(P.gx / 100, (P.feetZ + EYE_H) / 100, P.gy / 100);
      camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    }

    // パサート乗車ボタン表示
    if (passatObj && !P.driving) {
      const near = Math.hypot(P.gx - passatState.x, P.gy - passatState.y) < 380 && Math.abs(P.feetZ - passatState.z) < 220;
      driveBtn.style.display = near ? 'block' : 'none';
    }

    // HUD 階表示
    if (statusEl) {
      const fl = P.feetZ >= 1350 ? '5F' : P.feetZ >= 850 ? '4F' : P.feetZ >= 400 ? '3F' : P.feetZ >= -150 ? '2F' : P.feetZ >= -750 ? '1F' : 'B1';
      statusEl.textContent = P.driving ? `${fl} / パサート運転中` : `${fl} / EV:${elevFloors[elevator.cab.floorIdx].name}`;
    }

    updateBgmSpatial();
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  hideLoading();
  requestAnimationFrame(tick);
}

init().catch(showFatal);

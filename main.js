// 大王製作所 社内探索ゲーム — Three.js ポート (ES modules)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { loadScene, instanceBox, instanceAABB, plainUV } from './gd.js';
import { createDrawers, createDoors, createElevator, drawerRuns } from './interact.js';
import { buildProps } from './props.js';

const GROUND_1F = -490; // 1F床面の基準Z座標（GD単位: -4.9m）
const FLOOR_2F = 60;    // 2F床面の基準Z座標（GD単位: +0.6m）

/* ------------------------------------------------------------------ レンダラ / シーン / カメラ */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb8d4);
scene.fog = new THREE.FogExp2(0x9fb8d4, 0.0055);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.08, 300);
camera.rotation.order = 'YXZ';

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.enablePan = false;
controls.enableZoom = false;
controls.minDistance = 0.01;
controls.maxDistance = 0.01;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI - 0.12;
controls.rotateSpeed = -0.35;

/* ------------------------------------------------------------------ ライト */
scene.add(new THREE.HemisphereLight(0xeef6ff, 0x7a6a58, 1.35));
const sun = new THREE.DirectionalLight(0xfff3dd, 2.1);
sun.position.set(18, 45, 22);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xc8dcf8, 0.75);
fill.position.set(-22, 16, -18);
scene.add(fill);

/* ------------------------------------------------------------------ ステージ音楽 */
let bgmCtx = null, bgmPlaying = false, bgmTimer = 0;
function toggleBgm() {
  const btn = document.getElementById('bgm');
  if (bgmPlaying) {
    bgmPlaying = false;
    clearInterval(bgmTimer);
    if (bgmCtx) { bgmCtx.close(); bgmCtx = null; }
    btn.textContent = '♪ ジャズ再生';
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  bgmCtx = new AC();
  bgmPlaying = true;
  btn.textContent = '■ ジャズ停止';
  const chords = [
    [130.81, 164.81, 196.00, 246.94, 293.66],
    [146.83, 174.61, 220.00, 261.63, 329.63],
    [196.00, 246.94, 293.66, 349.23, 440.00],
    [130.81, 164.81, 196.00, 246.94, 293.66],
  ];
  let step = 0;
  const playBeat = () => {
    if (!bgmCtx || !bgmPlaying) return;
    const now = bgmCtx.currentTime;
    const chord = chords[Math.floor(step / 4) % chords.length];
    const bass = bgmCtx.createOscillator(), bg = bgmCtx.createGain();
    bass.type = 'triangle';
    bass.frequency.setValueAtTime(chord[step % 4] / 2, now);
    bg.gain.setValueAtTime(0.06, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    bass.connect(bg); bg.connect(bgmCtx.destination);
    bass.start(now); bass.stop(now + 0.5);
    if (step % 2 === 0) {
      chord.forEach((f, idx) => {
        const osc = bgmCtx.createOscillator(), g = bgmCtx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f * 2, now);
        g.gain.setValueAtTime(0.014, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.9);
        osc.connect(g); g.connect(bgmCtx.destination);
        osc.start(now); osc.stop(now + 0.92);
      });
    }
    step++;
  };
  playBeat();
  bgmTimer = setInterval(playBeat, 520);
}
document.getElementById('bgm').addEventListener('click', toggleBgm);

/* ------------------------------------------------------------------ テクスチャキャッシュ */
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
function getTex(path) {
  if (!path) return null;
  if (texCache.has(path)) return texCache.get(path);
  const t = texLoader.load(encodeURI(path));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(path, t);
  return t;
}

function makeLogoTex(mirror = false) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#f8f9fa';
  g.fillRect(0, 0, 1024, 512);
  g.save();
  if (mirror) { g.translate(1024, 0); g.scale(-1, 1); }
  g.fillStyle = '#0f2744';
  g.fillRect(108, 128, 118, 256);
  g.fillStyle = '#d93829';
  g.fillRect(242, 128, 42, 256);
  g.fillStyle = '#0f2744';
  g.font = 'bold 124px "Hiragino Sans", "Yu Gothic", sans-serif';
  g.textBaseline = 'middle';
  g.fillText('大王製作所', 320, 260);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeAsphaltTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2d3136';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const v = 30 + Math.floor(Math.random() * 44);
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // 道路端の白線と中央の黄色破線（I字道路用）
  g.fillStyle = 'rgba(245, 245, 240, 0.85)';
  g.fillRect(0, 14, 512, 10);
  g.fillRect(0, 488, 512, 10);
  g.fillStyle = 'rgba(235, 190, 60, 0.85)';
  for (let x = 20; x < 512; x += 96) g.fillRect(x, 251, 52, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const matCache = new Map();
function getMat(texPath, tint, type, transparent = false, doubleSide = false) {
  const key = `${texPath}|${tint}|${type}|${transparent}|${doubleSide}`;
  if (matCache.has(key)) return matCache.get(key);
  const color = new THREE.Color(tint || 0xffffff);
  const map = texPath === 'proc:logo' ? makeLogoTex(false)
    : texPath === 'proc:logo_mirror' ? makeLogoTex(true)
    : texPath === 'proc:asphalt' ? makeAsphaltTex()
    : getTex(texPath);
  const opts = { color, map, transparent, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide };
  if (transparent) { opts.opacity = 0.45; opts.depthWrite = false; }
  const mat = type === 'Basic'
    ? new THREE.MeshBasicMaterial(opts)
    : new THREE.MeshStandardMaterial({ ...opts, roughness: 0.78, metalness: 0.05 });
  matCache.set(key, mat);
  return mat;
}

/* ------------------------------------------------------------------ 座標変換: GD(x=東,y=南,z=上,100=1m) → Three(X=東,Y=上,Z=南) */
const world = new THREE.Group();
world.matrixAutoUpdate = false;
world.matrix.set(
  0.01, 0,    0,    0,
  0,    0,    0.01, 0,
  0,    0.01, 0,    0,
  0,    0,    0,    1
);
scene.add(world);

/* ------------------------------------------------------------------ プレイヤー状態 */
const EYE_H = 1.62;
const P = {
  x: 2.64, z: 2.43, feetY: 0.6,
  yaw: 0, pitch: 0,
  vy: 0, grounded: true,
  driving: false,
  get gx() { return this.x * 100; },
  get gy() { return this.z * 100; },
  get feetZ() { return this.feetY * 100; },
};

/* ------------------------------------------------------------------ 当たり判定データ */
const solids = [];
const floorBoxes = [];
const hideableWalls = [];
let hideWalls = false;

function addCube(inst, opts = {}) {
  const b = instanceBox(inst);
  const ab = instanceAABB(inst);
  const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
  const uv = geo.getAttribute('uv');
  for (let m = 0; m < 6; m++) {
    for (let k = 0; k < 4; k++) {
      const [u, v] = plainUV(m, k, inst.name === 'ガラス' ? 'Z' : 'Y');
      uv.setXY(m * 4 + k, u, v);
    }
  }
  const isGlass = inst.name === 'ガラス';
  const isWood = inst.name === 'wood';
  const defaultTex = isWood ? 'assets/image/IMG_3740 (1).jpg' : '';
  const mats = [];
  for (let m = 0; m < 6; m++) {
    const faceNames = ['right', 'left', 'front', 'back', 'top', 'bottom'];
    const fn = faceNames[m];
    const tex = (inst.faces && inst.faces[fn]) || defaultTex;
    mats.push(getMat(tex, b.tint, inst.materialType, isGlass, isGlass || !!opts.doubleSide));
  }
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set(b.cx, b.cy, b.cz);
  mesh.rotation.set(b.rx, b.ry, b.rz, 'ZYX');
  world.add(mesh);

  if (opts.hideable) hideableWalls.push(mesh);
  if (opts.solid) {
    solids.push({ cx: ab.cx, cy: ab.cy, hw: (ab.maxx - ab.minx) / 2, hh: (ab.maxy - ab.miny) / 2, a: 0, z0: ab.z0, z1: ab.z1, open: false });
  }
  if (opts.floor) {
    floorBoxes.push({ cx: ab.cx, cy: ab.cy, hw: (ab.maxx - ab.minx) / 2, hh: (ab.maxy - ab.miny) / 2, a: 0, top: ab.z1 / 100 });
  }
  return mesh;
}

/* ------------------------------------------------------------------ 3Dモデル読込 */
const gltfLoader = new GLTFLoader();
function loadGLB(url) {
  return new Promise((resolve, reject) => gltfLoader.load(encodeURI(url), g => resolve(g.scene), undefined, reject));
}

function fitModelToBox(root, targetW, targetH, targetD) {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.x < 1e-4 || size.y < 1e-4 || size.z < 1e-4) return;
  const sx = targetW / size.x, sy = targetH / size.y, sz = targetD / size.z;
  const s = Math.min(sx, sy, sz);
  root.scale.multiplyScalar(s);
}

/* ------------------------------------------------------------------ シーン構築 */
const sceneData = await loadScene('./scene-data.json');
P.x = sceneData.camera.x / 100;
P.z = sceneData.camera.y / 100;
P.feetY = FLOOR_2F / 100;
P.yaw = -sceneData.camera.angle * Math.PI / 180;

const drawerList = [];
const doorList = [];
const modelInstances = [];

for (const inst of sceneData.instances) {
  const n = inst.name;
  if (n === 'Camera') continue;


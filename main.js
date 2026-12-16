import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeCubes, placeModel, instanceSize, parseTint, GD_TO_THREE, D2R } from './gd.js';

const $ = s => document.querySelector(s);
const status = $('#status'), loadtext = $('#loadtext');

// ---------------- 元プロジェクトから取れなかった設定(必要ならここを調整) ----------------
// 面テクスチャを「タイル状に繰り返す」立方体。scene-data.json には繰り返し設定が含まれていないため推定。
const REPEAT_OBJECTS = new Set(['大理石', '壁2']);
// 面の画像の向き。多くの立方体は 'Z'(縦面で画像の上が上)。壁2のみ 'Y'。
const ORIENT_Y = new Set(['壁2']);
// 半透明で描くもの
const GLASS = new Set(['ガラス', '窓']);
// 当たり判定を持つ立方体
const SOLID = new Set(['黒壁白壁', '壁2', '外壁', '外壁正面', '大理石', 'トイレ', 'ガラス']);
// 描画しない(プレイヤーの目印)
const HIDDEN = new Set(['Camera']);
const EYE_HEIGHT = 2.2;       // 床上面からの目の高さ(m)
const PLAYER_RADIUS = 0.45;
const WALK_SPEED = 4.2;

// ---------------- three.js 基本 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9eabb5);
scene.fog = new THREE.Fog(0x9eabb5, 60, 220);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 300);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(-25, 45, 20); scene.add(sun);

// GDevelop座標のまま入れて、world行列で three(y-up, m)へ変換する
const world = new THREE.Group();
world.matrixAutoUpdate = false;
world.matrix.copy(GD_TO_THREE);
scene.add(world);

// ---------------- データ ----------------
const data = await fetch('./scene-data.json').then(r => r.json());
const enc = p => encodeURI(p);

// テクスチャ読み込み
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
async function loadTex(path) {
  if (texCache.has(path)) return texCache.get(path);
  const p = texLoader.loadAsync('./' + enc(path)).then(t => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; return t;
  }).catch(e => { console.warn('texture failed', path, e); return null; });
  texCache.set(path, p); return p;
}
const cubes = data.instances.filter(i => i.kind === 'cube' && !HIDDEN.has(i.name));
const texPaths = [...new Set(cubes.flatMap(i => Object.entries(i.faces).filter(([f, p]) => p && i.visible[f]).map(([, p]) => p)))];
let n = 0;
const texs = new Map();
await Promise.all(texPaths.map(async p => { texs.set(p, await loadTex(p)); loadtext.textContent = `画像を読み込み中… ${++n}/${texPaths.length}`; }));
const texInfo = p => { const t = texs.get(p); return t && t.image ? { w: t.image.width, h: t.image.height } : null; };

// ---------------- 立方体(マテリアルごとに1メッシュへ焼き込み) ----------------
loadtext.textContent = '建物を組み立て中…';
const matCache = new Map();
function getMaterial(b) {
  const { path, i } = b.meta;
  const key = b.key;
  if (matCache.has(key)) return matCache.get(key);
  const glass = GLASS.has(i.name);
  const opts = { color: parseTint(i.tint), map: path ? texs.get(path) || null : null, side: THREE.FrontSide };
  if (glass) { opts.transparent = true; opts.depthWrite = false; }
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

// ---------------- 当たり判定(壁のOBB, GD座標) ----------------
const solids = cubes.filter(i => SOLID.has(i.name)).map(i => ({
  cx: i.x + i.w / 2, cy: i.y + i.h / 2, hw: i.w / 2, hh: i.h / 2, a: i.angle * D2R, z0: i.z, z1: i.z + i.d,
  rotated: i.rx % 360 !== 0 || i.ry % 360 !== 0,
}));

// ---------------- GLBモデル ----------------
const gltf = new GLTFLoader();
const modelInsts = data.instances.filter(i => i.kind === 'model' && i.model);
const uniqueModels = [...new Set(modelInsts.map(i => i.model))];
const models = new Map(); let mdone = 0;
await Promise.all(uniqueModels.map(url => new Promise(res => gltf.load('./' + enc(url), g => {
  g.scene.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.metalness !== undefined) m.metalness = 0; if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, .6); }); } });
  models.set(url, g.scene); loadtext.textContent = `3Dモデルを読み込み中… ${++mdone}/${uniqueModels.length}`; res();
}, undefined, e => { console.warn('model failed', url, e); mdone++; res(); }))));
for (const i of modelInsts) {
  const m = models.get(i.model); if (!m) continue;
  world.add(placeModel(m, i, data.objects[i.name], instanceSize(i)));
}

// ---------------- プレイヤー ----------------
const start = data.camera;                     // GD座標 (x,y,z,angle)
// スタート位置の床上面(Floorの上面)を探す
const floors = cubes.filter(i => i.name === 'Floor' && start.x >= i.x && start.x <= i.x + i.w && start.y >= i.y && start.y <= i.y + i.h);
const floorTop = floors.length ? Math.max(...floors.map(f => f.z + f.d)) : start.z;
const eyeY = floorTop / 100 + EYE_HEIGHT;
camera.position.set(start.x / 100, eyeY, start.y / 100);
// GDの前方向は (cos a, sin a) → three(x, z)。three のカメラは yaw=0 で -z を向く
let yaw = -(start.angle * D2R + Math.PI / 2), pitch = 0;
camera.rotation.set(pitch, yaw, 0);
let clip = true;
const setClip = v => { clip = v; $('#clipBtn').textContent = '壁: ' + (v ? 'ON' : 'OFF'); };
$('#clipBtn').onclick = () => setClip(!clip);

function collide() {
  if (!clip) return;
  const px = camera.position.x * 100, py = camera.position.z * 100, pz = camera.position.y * 100;
  const r = PLAYER_RADIUS * 100, zlo = pz - EYE_HEIGHT * 100 + 25, zhi = pz;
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
status.textContent = `${data.instances.length.toLocaleString()}個の配置を読み込みました`;
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyC') setClip(!clip); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => keys[e.code] = false);
let locked = false;
renderer.domElement.addEventListener('click', () => { if (matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock?.(); });
document.addEventListener('pointerlockchange', () => locked = document.pointerLockElement === renderer.domElement);
document.addEventListener('mousemove', e => { if (locked) { yaw -= e.movementX * .0022; pitch -= e.movementY * .0022; pitch = Math.max(-1.45, Math.min(1.45, pitch)); camera.rotation.set(pitch, yaw, 0); } });
const joy = $('#joystick'), stick = $('#stick');
let joyId = null, jx = 0, jy = 0, lookId = null, lastX = 0, lastY = 0;
function moveJoy(e) { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const len = Math.hypot(dx, dy), max = 35; if (len > max) { dx = dx / len * max; dy = dy / len * max; } jx = dx / max; jy = dy / max; stick.style.transform = `translate(${dx}px,${dy}px)`; }
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(joyId); moveJoy(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) moveJoy(e); });
const endJoy = e => { if (e.pointerId === joyId) { joyId = null; jx = jy = 0; stick.style.transform = ''; } };
joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
renderer.domElement.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.clientX > innerWidth * .38) { lookId = e.pointerId; lastX = e.clientX; lastY = e.clientY; renderer.domElement.setPointerCapture(lookId); } });
renderer.domElement.addEventListener('pointermove', e => { if (e.pointerId === lookId) { yaw -= (e.clientX - lastX) * .006; pitch -= (e.clientY - lastY) * .006; pitch = Math.max(-1.45, Math.min(1.45, pitch)); camera.rotation.set(pitch, yaw, 0); lastX = e.clientX; lastY = e.clientY; } });
const endLook = e => { if (e.pointerId === lookId) lookId = null; };
renderer.domElement.addEventListener('pointerup', endLook); renderer.domElement.addEventListener('pointercancel', endLook);

const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .04);
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1; if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1; if (keys.KeyA || keys.ArrowLeft) s -= 1;
  f += -jy; s += jx;
  const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  camera.position.addScaledVector(fwd, f * WALK_SPEED * dt).addScaledVector(right, s * WALK_SPEED * dt);
  collide();
  camera.position.y = eyeY;
  renderer.render(scene, camera);
}
animate();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
$('#helpBtn').onclick = () => $('#help').style.display = 'block'; $('#closeHelp').onclick = () => $('#help').style.display = 'none';
window.__daio = { camera, world, scene, data };   // デバッグ用

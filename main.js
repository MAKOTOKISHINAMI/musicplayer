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
} from './gd.js?v=45';
import { createDrawers, createDoors, createElevator, drawerRuns } from './interact.js?v=49';
import { buildProps, SOLID_PROP } from './props.js?v=45';
import { buildFloor5 } from './floor5.js?v=28';

// 3D壁面固定サイネージ用 CSS3D マネージャー (Three.js CSS3DRenderer 準拠・移動/視点回転しても壁に完全固定)
function createCSS3DManager() {
  const WORLD_SCALE = 100; // 1m = 100px (= GD単位) で Safari サブピクセル劣化・拡大バグを回避
  const eps = (v) => (Math.abs(v) < 1e-10 ? 0 : Number(v.toFixed(6)));
  const items = new Set();
  let container = null;
  let cameraEl = null;
  let lastFovStr = '';
  let lastCamStr = '';
  let lastActiveCount = 0;
  let lastCamera = null;
  const tmpV = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpToCam = new THREE.Vector3();

  const ensureDom = () => {
    if (container || typeof document === 'undefined') return;
    container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset:0;z-index:22;overflow:hidden;pointer-events:none;display:none;perspective-origin:50% 50%;-webkit-perspective-origin:50% 50%;';
    cameraEl = document.createElement('div');
    cameraEl.style.cssText = 'position:absolute;inset:0;transform-style:preserve-3d;-webkit-transform-style:preserve-3d;transform-origin:50% 50%;-webkit-transform-origin:50% 50%;pointer-events:none;';
    container.appendChild(cameraEl);
    document.body.appendChild(container);
  };

  const buildPlaneSpec = (opts) => {
    const { centerGD, normalGD, upGD, widthGD, heightGD, domW, domH, maxDist = 20, depthOffset = 1.4 } = opts;
    const normalW = new THREE.Vector3(normalGD.x, normalGD.z, normalGD.y).normalize();
    const upW0 = upGD ? new THREE.Vector3(upGD.x, upGD.z, upGD.y).normalize() : new THREE.Vector3(0, 1, 0);
    const rightW = new THREE.Vector3().crossVectors(upW0, normalW).normalize();
    const upW = new THREE.Vector3().crossVectors(normalW, rightW).normalize();
    const cx = centerGD.x + normalW.x * depthOffset;
    const cy = centerGD.z + normalW.y * depthOffset;
    const cz = centerGD.y + normalW.z * depthOffset;
    const centerW = new THREE.Vector3(cx / WORLD_SCALE, cy / WORLD_SCALE, cz / WORLD_SCALE);
    const hw = (widthGD / 2) / WORLD_SCALE;
    const hh = (heightGD / 2) / WORLD_SCALE;
    const cornersW = [
      centerW.clone().addScaledVector(rightW, -hw).addScaledVector(upW, hh),
      centerW.clone().addScaledVector(rightW, hw).addScaledVector(upW, hh),
      centerW.clone().addScaledVector(rightW, hw).addScaledVector(upW, -hh),
      centerW.clone().addScaledVector(rightW, -hw).addScaledVector(upW, -hh),
    ];
    const sx = widthGD / domW;
    const sy = -heightGD / domH; // CSS +Y(下) -> Three -upW(下)
    const objCss =
      `matrix3d(${eps(rightW.x * sx)},${eps(rightW.y * sx)},${eps(rightW.z * sx)},0,` +
      `${eps(upW.x * sy)},${eps(upW.y * sy)},${eps(upW.z * sy)},0,` +
      `${eps(normalW.x)},${eps(normalW.y)},${eps(normalW.z)},0,` +
      `${eps(cx)},${eps(cy)},${eps(cz)},1) translate(-50%,-50%)`;
    return { centerW, normalW, cornersW, domW, domH, maxDist, objCss };
  };

  const attach = (el, opts) => {
    ensureDom();
    if (!cameraEl) return null;
    const spec = buildPlaneSpec(opts);
    el.style.position = 'absolute';
    el.style.left = '50%';
    el.style.top = '50%';
    el.style.width = `${spec.domW}px`;
    el.style.height = `${spec.domH}px`;
    el.style.transformOrigin = '0 0';
    el.style.webkitTransformOrigin = '0 0';
    el.style.backfaceVisibility = 'hidden';
    el.style.webkitBackfaceVisibility = 'hidden';
    el.style.transform = spec.objCss;
    el.style.display = 'none';
    el.style.visibility = 'hidden';
    el.style.pointerEvents = 'none';
    cameraEl.appendChild(el);
    const rec = { el, spec, active: false, visible: false };
    items.add(rec);
    return {
      setPose(newOpts) {
        rec.spec = buildPlaneSpec(newOpts);
        el.style.width = `${rec.spec.domW}px`;
        el.style.height = `${rec.spec.domH}px`;
        el.style.transform = rec.spec.objCss;
      },
      show(displayMode = 'block') {
        rec.active = true;
        rec.visible = false;
        el.style.display = displayMode;
        if (lastCamera) render(lastCamera);
      },
      hide() {
        rec.active = false;
        rec.visible = false;
        el.style.display = 'none';
        el.style.visibility = 'hidden';
        el.style.pointerEvents = 'none';
      },
      isActive() { return rec.active; },
    };
  };

  const render = (camera) => {
    lastCamera = camera;
    if (!container || !cameraEl || !camera) return;
    let activeCount = 0;
    for (const rec of items) if (rec.active) activeCount++;
    if (activeCount === 0) {
      if (lastActiveCount !== 0) {
        container.style.display = 'none';
        lastActiveCount = 0;
      }
      return;
    }
    if (lastActiveCount === 0) {
      container.style.display = 'block';
    }
    lastActiveCount = activeCount;

    const vh = window.innerHeight || 1;
    const fovPx = 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * vh;
    const fovStr = `${fovPx.toFixed(2)}px`;
    if (fovStr !== lastFovStr) {
      container.style.perspective = fovStr;
      container.style.webkitPerspective = fovStr;
      lastFovStr = fovStr;
    }

    camera.updateMatrixWorld();
    const e = camera.matrixWorldInverse.elements;
    const camStr =
      `translate3d(0,0,${fovStr}) matrix3d(` +
      `${eps(e[0])},${eps(-e[1])},${eps(e[2])},0,` +
      `${eps(e[4])},${eps(-e[5])},${eps(e[6])},0,` +
      `${eps(e[8])},${eps(-e[9])},${eps(e[10])},0,` +
      `${eps(e[12] * WORLD_SCALE)},${eps(-e[13] * WORLD_SCALE)},${eps(e[14] * WORLD_SCALE)},1)`;
    if (camStr !== lastCamStr) {
      cameraEl.style.transform = camStr;
      lastCamStr = camStr;
    }

    for (const rec of items) {
      if (!rec.active) continue;
      const { centerW, normalW, cornersW, maxDist } = rec.spec;
      let vis = false;
      const dist = camera.position.distanceTo(centerW);
      if (dist <= maxDist) {
        tmpToCam.subVectors(camera.position, centerW);
        if (tmpToCam.dot(normalW) > 0.06) {
          let allInFront = true;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (let i = 0; i < 4; i++) {
            tmpC.copy(cornersW[i]).applyMatrix4(camera.matrixWorldInverse);
            if (tmpC.z >= -0.15) { allInFront = false; break; }
            tmpV.copy(cornersW[i]).project(camera);
            if (tmpV.x < minX) minX = tmpV.x;
            if (tmpV.x > maxX) maxX = tmpV.x;
            if (tmpV.y < minY) minY = tmpV.y;
            if (tmpV.y > maxY) maxY = tmpV.y;
          }
          if (allInFront && maxX > -1.35 && minX < 1.35 && maxY > -1.35 && minY < 1.35) {
            vis = true;
          }
        }
      }
      if (vis !== rec.visible) {
        rec.visible = vis;
        rec.el.style.visibility = vis ? 'visible' : 'hidden';
        rec.el.style.pointerEvents = vis ? 'auto' : 'none';
      }
    }
  };

  return { attach, render };
}

const signageCSS3D = createCSS3DManager();

function attachSignageOverlayGuards(el) {
  el.setAttribute('data-signage-overlay', '1');
  const stopOnly = (ev) => ev.stopPropagation();
  el.addEventListener('pointerdown', stopOnly);
  el.addEventListener('touchstart', stopOnly, { passive: true });
  el.addEventListener('click', stopOnly);
}
function makeInlineSignageCloseBtn(onClose) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '✕ 終了';
  btn.setAttribute('aria-label', '終了');
  btn.style.cssText = 'position:absolute;top:8px;right:8px;z-index:20;cursor:pointer;border:1px solid rgba(255,255,255,0.5);border-radius:999px;padding:7px 14px;font:700 14px/1 system-ui,-apple-system,sans-serif;color:#fff;background:rgba(15,23,42,0.88);box-shadow:0 2px 10px rgba(0,0,0,0.45);pointer-events:auto;touch-action:manipulation;';
  const stopOnly = (ev) => ev.stopPropagation();
  btn.addEventListener('pointerdown', stopOnly);
  btn.addEventListener('touchstart', stopOnly, { passive: true });
  btn.addEventListener('click', (ev) => { ev.stopPropagation(); onClose(); });
  return btn;
}

const GROUND_1F = -490;
const FLOOR_2F = 60;
const ROAD_Z = -499;
const LIFT_HIGH_Z = -495;
const LIFT_TIER_GAP = 420;
const LIFT_MID_Z = LIFT_HIGH_Z;
const LIFT_TOP_Z = LIFT_HIGH_Z + LIFT_TIER_GAP; // -75: 下段格納車を路面高さ(-495)へ上げる
const LIFT_LOW_Z = LIFT_HIGH_Z - LIFT_TIER_GAP; // -915: 上段を地下ピットへ下げる
const GARAGE_CEIL_Z = -70;                      // 2倍車高(軽バン378)が余裕で収まる天井下端
const GARAGE_CAR_SCALE = 2;
const SHUTTER_H = 500;
const EYE_H = 252; // GD単位 (1.6x建物スケールに合わせた実寸目線高さ: 引き出し6〜7段目の中身まで視認可能)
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
// ジャズBGMはデフォルト自動再生のため専用ボタンは非表示

/* ------------------------------------------------------------------ レンダラ / シーン / カメラ */
const isIOSLike =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const renderer = new THREE.WebGLRenderer({ antialias: !isIOSLike, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isIOSLike ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Three.js r160 では初回描画時の getProgramInfoLog(program).trim() が WebGL 文脈喪失や iOS/Safari 環境で null を返しクラッシュするため無効化
renderer.debug.checkShaderErrors = false;
let glContextLost = false;
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  glContextLost = true;
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  glContextLost = false;
});
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.inset = '0';
renderer.domElement.style.zIndex = '0';
const hostEl = document.getElementById('app') || document.body;
hostEl.insertBefore(renderer.domElement, hostEl.firstChild);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc2997e);
scene.fog = new THREE.FogExp2(0xd9b396, 0.0021);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.16, 220);
camera.rotation.order = 'YXZ';

/* ------------------------------------------------------------------ GTA6風 フォトリアル大気・雲スカイドーム + PBR環境マップ + ソフトシャドウ */
const ATMOSPHERE_PRESETS = [
  {
    id: 'gta6',
    label: '🌇',
    exposure: 1.08,
    bgColor: 0xc2997e,
    fogColor: 0xd8b193,
    fogDensity: 0.0019,
    sunDir: new THREE.Vector3(0.58, 0.34, 0.74).normalize(),
    sunColor: 0xffc682,
    sunIntensity: 2.55,
    hemiSky: 0x90bff8,
    hemiGround: 0x7c553b,
    hemiIntensity: 1.18,
    fillColor: 0x82aef0,
    fillIntensity: 0.68,
    skyZenith: new THREE.Color(0x194b8c),
    skyMid: new THREE.Color(0x699ed4),
    skyHorizon: new THREE.Color(0xffab70),
    skyGround: new THREE.Color(0x4b3f39),
    cloudLight: new THREE.Color(0xffdfb5),
    cloudShadow: new THREE.Color(0x657192),
    sunDiscColor: new THREE.Color(0xffedc2),
    starAmt: 0.0,
    envTop: '#194b8c',
    envMid: '#76a9d8',
    envHoriz: '#ffad72',
    envBot: '#3a332f',
    envSun: '#ffedc4',
    moteColor: 0xffdca4,
    moteOpacity: 0.36,
    headlightBeamOpacity: 0.08,
  },
  {
    id: 'day',
    label: '☀️',
    exposure: 1.12,
    bgColor: 0x7eb2e8,
    fogColor: 0xbad6f0,
    fogDensity: 0.0012,
    sunDir: new THREE.Vector3(0.32, 0.85, 0.41).normalize(),
    sunColor: 0xfffaf0,
    sunIntensity: 2.45,
    hemiSky: 0xe6f3ff,
    hemiGround: 0x736c62,
    hemiIntensity: 1.48,
    fillColor: 0xc2defc,
    fillIntensity: 0.82,
    skyZenith: new THREE.Color(0x165ec2),
    skyMid: new THREE.Color(0x62b2f2),
    skyHorizon: new THREE.Color(0xe2f1fc),
    skyGround: new THREE.Color(0x62605c),
    cloudLight: new THREE.Color(0xffffff),
    cloudShadow: new THREE.Color(0x98b2cf),
    sunDiscColor: new THREE.Color(0xfffdf0),
    starAmt: 0.0,
    envTop: '#1c64c4',
    envMid: '#72bbf4',
    envHoriz: '#e2f1fc',
    envBot: '#52524e',
    envSun: '#fffef2',
    moteColor: 0xffffff,
    moteOpacity: 0.16,
    headlightBeamOpacity: 0.0,
  },
  {
    id: 'night',
    label: '🌃',
    exposure: 0.82,
    bgColor: 0x060b16,
    fogColor: 0x0c1629,
    fogDensity: 0.0032,
    sunDir: new THREE.Vector3(-0.48, 0.50, 0.72).normalize(),
    sunColor: 0x6ea0eb,
    sunIntensity: 0.65,
    hemiSky: 0x264070,
    hemiGround: 0x161722,
    hemiIntensity: 0.58,
    fillColor: 0xff9254,
    fillIntensity: 0.34,
    skyZenith: new THREE.Color(0x03060f),
    skyMid: new THREE.Color(0x0a1630),
    skyHorizon: new THREE.Color(0x2d2040),
    skyGround: new THREE.Color(0x0a0c12),
    cloudLight: new THREE.Color(0x465278),
    cloudShadow: new THREE.Color(0x0d1222),
    sunDiscColor: new THREE.Color(0xcce2ff),
    starAmt: 1.0,
    envTop: '#050a18',
    envMid: '#102040',
    envHoriz: '#3c2a4d',
    envBot: '#0f1218',
    envSun: '#c4dcff',
    moteColor: 0x9ac6ff,
    moteOpacity: 0.24,
    headlightBeamOpacity: 0.26,
  },
];

let curAtmoIdx = 0;
const carHeadlightBeams = [];
const nightLighting = {
  pointLights: [],   // { light, baseIntensity, nightMult, duskMult }
  glowSprites: [],   // { sprite, baseOpacity, nightMult, duskMult, twinklePhase }
  rgbSign: null,     // 外壁大王ロゴ看板の裏側LED
  rgbCove: null,     // 1F西壁下10cm段差の間接RGB照明
};
const RGB_LED_PALETTE = [
  new THREE.Color(0x2868ff), // ロイヤルブルー
  new THREE.Color(0x00e0ff), // シアン
  new THREE.Color(0x16e89a), // エメラルド
  new THREE.Color(0xffb428), // ウォームゴールド
  new THREE.Color(0xff4278), // コーラルピンク
  new THREE.Color(0x9a42ff), // バイオレット
];
const _tmpRgbCol = new THREE.Color();
function sampleRgbLedColor(tSec, phaseOffset = 0, out = _tmpRgbCol) {
  const n = RGB_LED_PALETTE.length;
  const pos = (((tSec * 0.24 + phaseOffset) % n) + n) % n;
  const i0 = Math.floor(pos);
  const i1 = (i0 + 1) % n;
  const f = pos - i0;
  const s = f * f * (3 - 2 * f);
  return out.copy(RGB_LED_PALETTE[i0]).lerp(RGB_LED_PALETTE[i1], s);
}
let _sharedGlowTex = null;
function getSharedGlowSpriteTex() {
  if (_sharedGlowTex) return _sharedGlowTex;
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  rg.addColorStop(0.18, 'rgba(255,248,225,0.78)');
  rg.addColorStop(0.45, 'rgba(255,232,185,0.28)');
  rg.addColorStop(0.75, 'rgba(255,215,150,0.07)');
  rg.addColorStop(1.0, 'rgba(255,205,130,0.0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  _sharedGlowTex = new THREE.CanvasTexture(cv);
  _sharedGlowTex.colorSpace = THREE.SRGBColorSpace;
  return _sharedGlowTex;
}
function addGlowHaloSprite(parent, x, y, z, scaleGD, colorHex = 0xffe9be, baseOpacity = 0.32, nightMult = 2.6, duskMult = 1.45) {
  const mat = new THREE.SpriteMaterial({
    map: getSharedGlowSpriteTex(),
    color: colorHex,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sp = new THREE.Sprite(mat);
  sp.position.set(x, y, z);
  sp.scale.set(scaleGD, scaleGD, 1);
  sp.renderOrder = 4;
  parent.add(sp);
  nightLighting.glowSprites.push({
    sprite: sp,
    baseOpacity,
    nightMult,
    duskMult,
    twinklePhase: Math.random() * Math.PI * 2,
  });
  return sp;
}

/* ------------------------------------------------------------------ ライト (ソフトシャドウ対応) */
const hemiLight = new THREE.HemisphereLight(0x90bff8, 0x7c553b, 1.18);
scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xffc682, 2.55);
sun.position.set(28, 22, 36);
sun.castShadow = true;
const SHADOW_RES = isIOSLike ? 1536 : 2048;
sun.shadow.mapSize.set(SHADOW_RES, SHADOW_RES);
sun.shadow.camera.near = 4;
sun.shadow.camera.far = 145;
sun.shadow.camera.left = -44;
sun.shadow.camera.right = 44;
sun.shadow.camera.top = 38;
sun.shadow.camera.bottom = -38;
sun.shadow.bias = -0.00045;
sun.shadow.normalBias = 0.032;
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight(0x82aef0, 0.68);
fill.position.set(-24, 16, -20);
scene.add(fill);

// プロシージャル大気スカイドーム (Rayleigh/Mie 散乱 + ボリューム雲 + 太陽グロー + 星空)
const skyUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: ATMOSPHERE_PRESETS[0].sunDir.clone() },
  uZenith: { value: ATMOSPHERE_PRESETS[0].skyZenith.clone() },
  uMid: { value: ATMOSPHERE_PRESETS[0].skyMid.clone() },
  uHorizon: { value: ATMOSPHERE_PRESETS[0].skyHorizon.clone() },
  uGround: { value: ATMOSPHERE_PRESETS[0].skyGround.clone() },
  uCloudLight: { value: ATMOSPHERE_PRESETS[0].cloudLight.clone() },
  uCloudShadow: { value: ATMOSPHERE_PRESETS[0].cloudShadow.clone() },
  uSunColor: { value: ATMOSPHERE_PRESETS[0].sunDiscColor.clone() },
  uStarAmt: { value: 0.0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(185, 32, 20),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uCloudLight;
      uniform vec3 uCloudShadow;
      uniform vec3 uSunColor;
      uniform float uStarAmt;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise2(p);
          p = m * p * 2.05 + vec2(7.1, 3.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.18, 0.88, h);
          col = mix(uHorizon, uMid, t1);
          col = mix(col, uZenith, t2);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, -0.32, h));
        }

        // 太陽方向 Mie 散乱 & 太陽ディスク
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float mie = pow(sunDot, 5.0) * 0.34 + pow(sunDot, 36.0) * 0.42;
        float disc = smoothstep(0.9985, 0.9996, sunDot);
        col += uSunColor * (mie + disc * 2.4) * smoothstep(-0.08, 0.08, h);

        // 夜景の星空
        if (uStarAmt > 0.01 && h > 0.05) {
          vec2 sg = floor(d.xz / (h + 0.15) * 95.0);
          float st = step(0.994, hash21(sg)) * smoothstep(0.06, 0.35, h);
          col += vec3(0.85, 0.92, 1.0) * st * uStarAmt * 0.95;
        }

        // ボリューム風プロシージャル雲 (上空に流れる積雲レイヤー)
        if (h > 0.025) {
          vec2 uv = d.xz / (h + 0.14);
          vec2 drift = vec2(uTime * 0.012, uTime * 0.005);
          float c1 = fbm(uv * 1.15 + drift);
          float c2 = fbm(uv * 2.35 - drift * 0.7 + vec2(4.2, 1.9));
          float density = smoothstep(0.46, 0.78, c1 * 0.72 + c2 * 0.34);
          density *= smoothstep(0.025, 0.16, h) * (1.0 - smoothstep(0.75, 0.98, h) * 0.35);
          float rim = pow(sunDot, 4.0) * 0.55 + 0.45;
          vec3 cloudCol = mix(uCloudShadow, uCloudLight, clamp(c2 * 0.7 + rim * 0.45, 0.0, 1.0));
          col = mix(col, cloudCol, density * 0.82);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
skyDome.frustumCulled = false;
skyDome.renderOrder = -10;
scene.add(skyDome);

// PMREM 環境マップ生成 (金属・ガラス・車体・大理石・床のリアル反射用)
const pmremGen = new THREE.PMREMGenerator(renderer);
pmremGen.compileEquirectangularShader();
let curEnvRT = null;
function buildEnvTextureForPreset(p) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, cv.height);
  gr.addColorStop(0.0, p.envTop);
  gr.addColorStop(0.34, p.envMid);
  gr.addColorStop(0.49, p.envHoriz);
  gr.addColorStop(0.54, p.envBot);
  gr.addColorStop(1.0, p.envBot);
  g.fillStyle = gr;
  g.fillRect(0, 0, cv.width, cv.height);
  // 太陽ホットスポット (車体・ガラス・金属にシャープなハイライト反射を生成)
  const sx = cv.width * 0.28;
  const sy = cv.height * (p.id === 'day' ? 0.22 : 0.36);
  const sg = g.createRadialGradient(sx, sy, 2, sx, sy, 78);
  sg.addColorStop(0.0, p.envSun);
  sg.addColorStop(0.18, p.envSun);
  sg.addColorStop(0.45, 'rgba(255,235,200,0.35)');
  sg.addColorStop(1.0, 'rgba(255,235,200,0)');
  g.fillStyle = sg;
  g.fillRect(0, 0, cv.width, cv.height);
  // 室内ソフト照明反射バンド (オフィス・ショールーム天井の柔らかな映り込み)
  g.fillStyle = p.id === 'night' ? 'rgba(255,220,175,0.22)' : 'rgba(255,250,240,0.20)';
  g.fillRect(0, cv.height * 0.14, cv.width, 10);
  g.fillRect(0, cv.height * 0.28, cv.width, 6);
  const eqTex = new THREE.CanvasTexture(cv);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;
  const rt = pmremGen.fromEquirectangular(eqTex);
  eqTex.dispose();
  return rt;
}

// 空気中の微細な光の粒子 (GTA6風の陽光ダストモート)
const moteCount = isIOSLike ? 110 : 180;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(moteCount * 3);
for (let i = 0; i < moteCount; i++) {
  motePos[i * 3] = (Math.random() - 0.5) * 78;
  motePos[i * 3 + 1] = -3 + Math.random() * 26;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 68;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const moteSpriteCv = document.createElement('canvas');
moteSpriteCv.width = 32;
moteSpriteCv.height = 32;
{
  const mg = moteSpriteCv.getContext('2d');
  const mgr = mg.createRadialGradient(16, 16, 0, 16, 16, 16);
  mgr.addColorStop(0, 'rgba(255,255,255,1)');
  mgr.addColorStop(0.45, 'rgba(255,248,230,0.45)');
  mgr.addColorStop(1, 'rgba(255,248,230,0)');
  mg.fillStyle = mgr;
  mg.fillRect(0, 0, 32, 32);
}
const moteMat = new THREE.PointsMaterial({
  size: 0.14,
  map: new THREE.CanvasTexture(moteSpriteCv),
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  color: 0xffdca4,
});
const dustMotes = new THREE.Points(moteGeo, moteMat);
dustMotes.frustumCulled = false;
scene.add(dustMotes);

function applyAtmospherePreset(idx) {
  curAtmoIdx = ((idx % ATMOSPHERE_PRESETS.length) + ATMOSPHERE_PRESETS.length) % ATMOSPHERE_PRESETS.length;
  const p = ATMOSPHERE_PRESETS[curAtmoIdx];
  renderer.toneMappingExposure = p.exposure;
  scene.background.setHex(p.bgColor);
  scene.fog.color.setHex(p.fogColor);
  scene.fog.density = p.fogDensity;
  hemiLight.color.setHex(p.hemiSky);
  hemiLight.groundColor.setHex(p.hemiGround);
  hemiLight.intensity = p.hemiIntensity;
  sun.color.setHex(p.sunColor);
  sun.intensity = p.sunIntensity;
  fill.color.setHex(p.fillColor);
  fill.intensity = p.fillIntensity;
  skyUniforms.uSunDir.value.copy(p.sunDir);
  skyUniforms.uZenith.value.copy(p.skyZenith);
  skyUniforms.uMid.value.copy(p.skyMid);
  skyUniforms.uHorizon.value.copy(p.skyHorizon);
  skyUniforms.uGround.value.copy(p.skyGround);
  skyUniforms.uCloudLight.value.copy(p.cloudLight);
  skyUniforms.uCloudShadow.value.copy(p.cloudShadow);
  skyUniforms.uSunColor.value.copy(p.sunDiscColor);
  skyUniforms.uStarAmt.value = p.starAmt;
  moteMat.color.setHex(p.moteColor);
  moteMat.opacity = p.moteOpacity;
  for (const bm of carHeadlightBeams) {
    bm.visible = p.headlightBeamOpacity > 0.01;
    if (bm.material) bm.material.opacity = p.headlightBeamOpacity;
  }
  const isNight = p.id === 'night';
  const isDusk = p.id === 'gta6';
  for (const rec of nightLighting.pointLights) {
    const mult = isNight ? rec.nightMult : isDusk ? rec.duskMult : 1.0;
    rec.light.intensity = rec.baseIntensity * mult;
  }
  for (const rec of nightLighting.glowSprites) {
    const mult = isNight ? rec.nightMult : isDusk ? rec.duskMult : 1.0;
    rec.sprite.material.opacity = Math.min(1.0, rec.baseOpacity * mult);
  }
  const nextRT = buildEnvTextureForPreset(p);
  if (curEnvRT) curEnvRT.dispose();
  curEnvRT = nextRT;
  scene.environment = curEnvRT.texture;
}
applyAtmospherePreset(0);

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
    case 'proc:redcarpet':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_0336 / IMG_0337: 1Fガラス室の赤系市松タイルカーペット（明赤・深赤の交互織り目）
        const half = w / 2;
        let seed = 8821;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            const x0 = tx * half;
            const y0 = ty * half;
            const light = (tx + ty) % 2 === 0;
            g.fillStyle = light ? '#b83c34' : '#9b2d27';
            g.fillRect(x0, y0, half, half);
            for (let k = 0; k < half; k += 3) {
              const alpha = (0.04 + rnd() * 0.06).toFixed(3);
              g.fillStyle = rnd() > 0.5 ? `rgba(255,195,180,${alpha})` : `rgba(60,12,10,${alpha})`;
              if (light) g.fillRect(x0, y0 + k, half, 1);
              else g.fillRect(x0 + k, y0, 1, half);
            }
            for (let i = 0; i < 1600; i++) {
              const r = (light ? 172 : 142) + ((rnd() * 26) | 0);
              const gv = (light ? 48 : 34) + ((rnd() * 18) | 0);
              const bv = (light ? 42 : 30) + ((rnd() * 16) | 0);
              g.fillStyle = `rgba(${r},${gv},${bv},0.34)`;
              g.fillRect(x0 + rnd() * half, y0 + rnd() * half, 2, 2);
            }
            g.strokeStyle = 'rgba(72,18,16,0.28)';
            g.lineWidth = 2;
            g.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);
          }
        }
      });
    case 'proc:stair_bluegray':
    case 'proc:stair_terracotta':
    case 'proc:stair_lime':
    case 'proc:stair_blue': {
      const palette = {
        'proc:stair_bluegray':   { base: '#939da7', a: '#aeb8c2', b: '#78828d', c: '#cbd2d8', seed: 1201 },
        'proc:stair_terracotta': { base: '#c67554', a: '#dc8e6e', b: '#a65a3e', c: '#e8ac90', seed: 2307 },
        'proc:stair_lime':       { base: '#9fc079', a: '#b8d493', b: '#82a35d', c: '#d0e5b4', seed: 3413 },
        'proc:stair_blue':       { base: '#79b8e0', a: '#95cae9', b: '#5c9ec9', c: '#bce0f4', seed: 4519 },
      }[kind];
      return makeCanvasTex(512, 512, (g, w, h) => {
        let seed = palette.seed;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = palette.base;
        g.fillRect(0, 0, w, h);
        // 塩ビシート特有の柔らかな雲模様・斑点 (IMG_6959 / 48_dd367872 再現)
        for (let i = 0; i < 650; i++) {
          g.globalAlpha = 0.16 + rnd() * 0.24;
          g.fillStyle = rnd() < 0.45 ? palette.a : (rnd() < 0.8 ? palette.b : palette.c);
          const rx = rnd() * w;
          const ry = rnd() * h;
          const rw = 4 + rnd() * 14;
          const rh = 3 + rnd() * 10;
          g.fillRect(rx, ry, rw, rh);
        }
        for (let i = 0; i < 3800; i++) {
          g.globalAlpha = 0.18 + rnd() * 0.3;
          g.fillStyle = rnd() < 0.35 ? palette.c : (rnd() < 0.7 ? palette.a : palette.b);
          const s = 1.5 + rnd() * 3.5;
          g.fillRect(rnd() * w, rnd() * h, s, s);
        }
        g.globalAlpha = 1;
      });
    }
    case 'proc:stair_plaster':
      return makeCanvasTex(512, 512, (g, w, h) => {
        let seed = 5623;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#e8e7e1';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 5500; i++) {
          const v = 212 + ((rnd() * 32) | 0);
          g.fillStyle = `rgba(${v},${v - 1},${v - 4},0.34)`;
          const s = 1.5 + rnd() * 3.2;
          g.fillRect(rnd() * w, rnd() * h, s, s);
        }
        g.globalAlpha = 1;
      });
    case 'proc:marble':
    case 'proc:blackmarble':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1485 / IMG_1486 / IMG_1489 再現: 漆黒〜濃炭の大理石に白い鉱脈が鮮明に走る模様
        let seed = 9807;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#111419';
        g.fillRect(0, 0, w, h);
        // ほのかな石肌の濃淡雲
        for (let i = 0; i < 42; i++) {
          const cx = rnd() * w;
          const cy = rnd() * h;
          const rr = 42 + rnd() * 110;
          const grd = g.createRadialGradient(cx, cy, 4, cx, cy, rr);
          const tone = 24 + ((rnd() * 34) | 0);
          grd.addColorStop(0, `rgba(${tone},${tone + 3},${tone + 8},0.28)`);
          grd.addColorStop(1, 'rgba(17,20,25,0)');
          g.fillStyle = grd;
          g.beginPath();
          g.arc(cx, cy, rr, 0, Math.PI * 2);
          g.fill();
        }
        // シームレスに繰り返す太め＆細めの白い脈
        const drawVein = (sx, sy, ang, steps, len, width, alpha) => {
          g.strokeStyle = `rgba(236,240,246,${alpha})`;
          g.lineWidth = width;
          g.lineCap = 'round';
          g.beginPath();
          let x = sx, y = sy, a = ang;
          g.moveTo(x, y);
          for (let s = 0; s < steps; s++) {
            a += (rnd() - 0.5) * 0.65;
            x += Math.cos(a) * len;
            y += Math.sin(a) * len;
            g.lineTo(x, y);
            // 時折枝分かれ
            if (width > 1.5 && rnd() > 0.76) {
              g.stroke();
              drawVein(x, y, a + (rnd() > 0.5 ? 0.55 : -0.55), 8 + ((rnd() * 10) | 0), len * 0.78, width * 0.45, alpha * 0.65);
              g.beginPath();
              g.moveTo(x, y);
              g.strokeStyle = `rgba(236,240,246,${alpha})`;
              g.lineWidth = width;
            }
          }
          g.stroke();
        };
        for (let ox of [-w, 0, w]) {
          for (let oy of [-h, 0, h]) {
            const localSeed = 31337;
            seed = localSeed;
            for (let i = 0; i < 12; i++) {
              const sx = rnd() * w + ox;
              const sy = rnd() * h + oy;
              const ang = -0.75 + (rnd() - 0.5) * 0.9;
              drawVein(sx, sy, ang, 18 + ((rnd() * 14) | 0), 14 + rnd() * 8, 2.1 + rnd() * 3.2, (0.34 + rnd() * 0.42).toFixed(2));
            }
            for (let i = 0; i < 20; i++) {
              const sx = rnd() * w + ox;
              const sy = rnd() * h + oy;
              const ang = -0.45 + (rnd() - 0.5) * 1.4;
              drawVein(sx, sy, ang, 12 + ((rnd() * 10) | 0), 10 + rnd() * 7, 0.7 + rnd() * 1.1, (0.2 + rnd() * 0.34).toFixed(2));
            }
          }
        }
        // 微細な結晶スパークル
        for (let i = 0; i < 1600; i++) {
          const v = 185 + ((rnd() * 65) | 0);
          g.fillStyle = `rgba(${v},${v + 2},${v + 5},${(0.04 + rnd() * 0.1).toFixed(3)})`;
          g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
        }
      });
    case 'proc:extbrick':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // HEIF___a275b81f / IMG_1487 再現: 明るくクリーンなペールライトグレーALCブロック（ランニングボンド）
        let seed = 5521;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#9aa1a8';
        g.fillRect(0, 0, w, h);
        const rows = 4;
        const cols = 2;
        const bh = h / rows;
        const bw = w / cols;
        const gap = 4;
        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (bw / 2);
          for (let c = -1; c <= cols; c++) {
            const x0 = c * bw + offset + gap / 2;
            const y0 = r * bh + gap / 2;
            const tw = bw - gap;
            const th = bh - gap;
            const base = 198 + ((rnd() * 14) | 0);
            g.fillStyle = `rgb(${base},${base + 2},${base + 5})`;
            g.fillRect(x0, y0, tw, th);
            // コンクリート特有の淡い色ムラ
            for (let i = 0; i < 6; i++) {
              const cx = x0 + rnd() * tw;
              const cy = y0 + rnd() * th;
              const rr = 18 + rnd() * 44;
              const grd = g.createRadialGradient(cx, cy, 2, cx, cy, rr);
              const t = 186 + ((rnd() * 28) | 0);
              grd.addColorStop(0, `rgba(${t},${t + 2},${t + 5},0.14)`);
              grd.addColorStop(1, 'rgba(202,205,209,0)');
              g.fillStyle = grd;
              g.fillRect(x0, y0, tw, th);
            }
            for (let i = 0; i < 160; i++) {
              const v = 178 + ((rnd() * 48) | 0);
              g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.09)`;
              g.fillRect(x0 + rnd() * tw, y0 + rnd() * th, 2, 2);
            }
            // 目地の立体感（上・左ハイライト / 下・右シャドウ）
            g.fillStyle = 'rgba(255,255,255,0.28)';
            g.fillRect(x0, y0, tw, 2);
            g.fillRect(x0, y0, 2, th);
            g.fillStyle = 'rgba(110,116,124,0.20)';
            g.fillRect(x0, y0 + th - 2, tw, 2);
            g.fillRect(x0 + tw - 2, y0, 2, th);
          }
        }
      });
    case 'proc:extdark':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1111 再現: 5Fのダークスレート調でゴツゴツしたラフスタッコ／割肌風外壁
        let seed = 7103;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#47515e';
        g.fillRect(0, 0, w, h);
        // 大きな凹凸の陰影ムラ（暗くなりすぎないようスレートブルーグレー基調）
        for (let i = 0; i < 48; i++) {
          const cx = rnd() * w;
          const cy = rnd() * h;
          const rr = 22 + rnd() * 72;
          const grd = g.createRadialGradient(cx, cy, 3, cx, cy, rr);
          const v = 50 + ((rnd() * 48) | 0);
          grd.addColorStop(0, `rgba(${v},${v + 8},${v + 16},0.34)`);
          grd.addColorStop(1, 'rgba(71,81,94,0)');
          g.fillStyle = grd;
          g.fillRect(0, 0, w, h);
        }
        // 粗い粒・ゴツゴツ感（明暗コントラストを強めて質感をはっきり出す）
        for (let i = 0; i < 11000; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const sz = 1.6 + rnd() * 4.5;
          const dark = rnd() > 0.44;
          const v = dark ? (22 + ((rnd() * 28) | 0)) : (88 + ((rnd() * 48) | 0));
          g.fillStyle = `rgba(${v},${v + 7},${v + 15},${dark ? 0.42 : 0.30})`;
          g.fillRect(x, y, sz, sz * (0.7 + rnd() * 0.6));
        }
      });
    case 'proc:deckwood':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1543 再現: ベランダ・屋上テラス用ブラウン系ウッドデッキ（アドヴァン トレイル ブラウン）
        let seed = 8821;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#3d2a1c';
        g.fillRect(0, 0, w, h);
        const planks = 8;
        const ph = h / planks;
        for (let p = 0; p < planks; p++) {
          const y0 = p * ph + 2;
          const baseR = 112 + ((rnd() * 26) | 0);
          const baseG = 78 + ((rnd() * 20) | 0);
          const baseB = 50 + ((rnd() * 14) | 0);
          g.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
          g.fillRect(0, y0, w, ph - 4);
          for (let s = 0; s < 14; s++) {
            const sy = y0 + rnd() * (ph - 4);
            g.fillStyle = rnd() > 0.5 ? 'rgba(255,220,185,0.09)' : 'rgba(35,20,10,0.16)';
            g.fillRect(0, sy, w, 1 + rnd() * 1.8);
          }
          // 継ぎ目
          const jx = ((p * 173 + 90) % w);
          g.fillStyle = 'rgba(30,20,12,0.55)';
          g.fillRect(jx, y0, 3, ph - 4);
        }
      });
    case 'proc:entrancetile':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1487 再現: 屋外エントランスの落ち着いたミディアムダークグレー正方形石タイル
        let seed = 6619;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#53585e';
        g.fillRect(0, 0, w, h);
        const half = w / 2;
        const gap = 4;
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            const x0 = tx * half + gap / 2;
            const y0 = ty * half + gap / 2;
            const sz = half - gap;
            const base = 104 + ((rnd() * 14) | 0);
            g.fillStyle = `rgb(${base},${base + 4},${base + 8})`;
            g.fillRect(x0, y0, sz, sz);
            for (let i = 0; i < 10; i++) {
              const cx = x0 + rnd() * sz;
              const cy = y0 + rnd() * sz;
              const rr = 30 + rnd() * 70;
              const grd = g.createRadialGradient(cx, cy, 4, cx, cy, rr);
              const t = 90 + ((rnd() * 38) | 0);
              grd.addColorStop(0, `rgba(${t},${t + 3},${t + 7},0.18)`);
              grd.addColorStop(1, 'rgba(108,112,118,0)');
              g.fillStyle = grd;
              g.fillRect(x0, y0, sz, sz);
            }
            for (let i = 0; i < 360; i++) {
              const v = 86 + ((rnd() * 52) | 0);
              g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.11)`;
              g.fillRect(x0 + rnd() * sz, y0 + rnd() * sz, 2, 2);
            }
          }
        }
      });
    case 'proc:marblefloor':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1486 / IMG_1485 再現: 1Fロビー用の白い線が入った艶のある黒大理石タイル床
        let seed = 7711;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        const half = w / 2;
        for (let ty = 0; ty < 2; ty++) {
          for (let tx = 0; tx < 2; tx++) {
            const x0 = tx * half, y0 = ty * half;
            g.save();
            g.beginPath();
            g.rect(x0, y0, half, half);
            g.clip();
            const base = 13 + ((rnd() * 8) | 0);
            g.fillStyle = `rgb(${base},${base + 2},${base + 5})`;
            g.fillRect(x0, y0, half, half);
            // 控えめな石材の陰影
            for (let i = 0; i < 10; i++) {
              const cx = x0 + rnd() * half;
              const cy = y0 + rnd() * half;
              const rr = 40 + rnd() * 90;
              const grd = g.createRadialGradient(cx, cy, 4, cx, cy, rr);
              const t = 28 + ((rnd() * 26) | 0);
              grd.addColorStop(0, `rgba(${t},${t + 2},${t + 6},0.22)`);
              grd.addColorStop(1, 'rgba(13,15,19,0)');
              g.fillStyle = grd;
              g.beginPath();
              g.arc(cx, cy, rr, 0, Math.PI * 2);
              g.fill();
            }
            // くっきりした白い大理石の脈（タイルごとにランダム角度）
            const veinCount = 5 + ((rnd() * 3) | 0);
            for (let v = 0; v < veinCount; v++) {
              let x = x0 + (rnd() - 0.15) * half;
              let y = y0 + (rnd() - 0.15) * half;
              let a = (rnd() > 0.5 ? -0.62 : 0.62) + (rnd() - 0.5) * 0.55;
              const lw = v < 2 ? 1.8 + rnd() * 1.4 : 0.65 + rnd() * 0.85;
              const al = v < 2 ? 0.58 + rnd() * 0.25 : 0.22 + rnd() * 0.28;
              g.strokeStyle = `rgba(232,236,242,${al.toFixed(2)})`;
              g.lineWidth = lw;
              g.beginPath();
              g.moveTo(x, y);
              for (let s = 0; s < 16; s++) {
                a += (rnd() - 0.5) * 0.5;
                x += Math.cos(a) * 18;
                y += Math.sin(a) * 18;
                g.lineTo(x, y);
              }
              g.stroke();
            }
            g.restore();
            // 白灰色の細いタイル目地
            g.strokeStyle = 'rgba(175,180,188,0.42)';
            g.lineWidth = 2.2;
            g.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);
          }
        }
      });
    case 'proc:carpet4f':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // 4F床 (添付2枚目・1枚目再現): シームレス45°斜め織りカーペットタイル (ティール・ブルー・ネイビー・チャコール・グレージュ)
        const palette = {
          T: [47, 111, 134],  // ティールブルー
          B: [22, 108, 160],  // オーシャンブルー
          N: [56, 68, 92],    // ディープネイビー
          G: [204, 198, 188], // ウォームグレージュ
          C: [76, 86, 96],    // クールチャコール
        };
        // 4×4 完全周期グリッド (u=(x+y)/128, v=(x-y)/128 が 512px で完全一致し継ぎ目ゼロ)
        const grid = [
          ['T', 'G', 'N', 'B'],
          ['C', 'T', 'B', 'G'],
          ['N', 'C', 'G', 'T'],
          ['G', 'B', 'T', 'C'],
        ];
        const img = g.createImageData(w, h);
        const data = img.data;
        const step = w / 4; // 128px
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const u = (x + y) / step;
            const v = (x - y) / step;
            const iu = ((Math.floor(u) % 4) + 4) % 4;
            const iv = ((Math.floor(v) % 4) + 4) % 4;
            const fu = u - Math.floor(u);
            const fv = v - Math.floor(v);
            const base = palette[grid[iu][iv]];
            // タイルごとに縦横交互の繊細なリニア織り目 (添付2枚目)
            const alongU = (iu + iv) % 2 === 0;
            const ribCoord = alongU ? fv * 44 : fu * 44;
            const crossCoord = alongU ? fu * 18 : fv * 18;
            const rib = Math.sin(ribCoord * Math.PI * 2) * 8 + Math.sin(ribCoord * Math.PI * 4.7 + iu * 1.7) * 5;
            const weave = Math.sin(crossCoord * Math.PI * 2 + (iu * 3 + iv) * 0.9) * 3.5;
            // 糸の細かなメランジ点模様
            const hash = (((x * 73856093) ^ (y * 19349663) ^ ((iu * 7 + iv) * 83492791)) & 255) / 255 - 0.5;
            const speck = hash * 18;
            // 極細タイル境界
            const edge = (fu < 0.014 || fu > 0.986 || fv < 0.014 || fv > 0.986) ? -14 : 0;
            const delta = rib + weave + speck + edge;
            const idx = (y * w + x) * 4;
            data[idx]     = Math.max(0, Math.min(255, Math.round(base[0] + delta)));
            data[idx + 1] = Math.max(0, Math.min(255, Math.round(base[1] + delta)));
            data[idx + 2] = Math.max(0, Math.min(255, Math.round(base[2] + delta)));
            data[idx + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
      });
    case 'proc:woodwall':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // IMG_1485 / IMG_1486 / IMG_1489 再現: 深みのある赤茶色の縦線木目パネル壁
        let seed = 3740;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        g.fillStyle = '#532f25';
        g.fillRect(0, 0, w, h);
        // 緩やかな縦の濃淡バンド（単板貼りらしい陰影）
        for (let x = 0; x < w; x += 2) {
          const wave = Math.sin(x * 0.045) * 8 + Math.sin(x * 0.13 + 1.2) * 5;
          const n = (rnd() - 0.5) * 16;
          const r = Math.max(40, Math.min(132, Math.round(86 + wave + n)));
          const gr = Math.max(20, Math.min(78, Math.round(48 + wave * 0.55 + n * 0.52)));
          const b = Math.max(15, Math.min(62, Math.round(37 + wave * 0.42 + n * 0.42)));
          g.fillStyle = `rgb(${r},${gr},${b})`;
          g.fillRect(x, 0, 2, h);
        }
        // 繊細な縦線木目（道管・筋）
        for (let i = 0; i < 420; i++) {
          const x = rnd() * w;
          const dark = rnd() > 0.34;
          const al = (0.08 + rnd() * 0.22).toFixed(3);
          g.strokeStyle = dark ? `rgba(28,12,8,${al})` : `rgba(155,98,74,${al})`;
          g.lineWidth = rnd() > 0.8 ? 1.8 : 0.9;
          g.beginPath();
          g.moveTo(x, 0);
          const amp = 0.8 + rnd() * 2.2;
          const freq = 0.015 + rnd() * 0.025;
          const phase = rnd() * Math.PI * 2;
          for (let y = 0; y <= h; y += 32) {
            g.lineTo(x + Math.sin(y * freq + phase) * amp, y);
          }
          g.stroke();
        }
        // 縦のパネル目地（実物と同じ落ち着いた縦割り感）
        g.strokeStyle = 'rgba(26,11,7,0.42)';
        g.lineWidth = 2;
        for (const px of [0, 256]) {
          g.beginPath();
          g.moveTo(px + 1, 0);
          g.lineTo(px + 1, h);
          g.stroke();
        }
        g.strokeStyle = 'rgba(130,82,62,0.12)';
        g.lineWidth = 1;
        for (const px of [3, 259]) {
          g.beginPath();
          g.moveTo(px, 0);
          g.lineTo(px, h);
          g.stroke();
        }
      });
    case 'proc:asphalt':
      return makeCanvasTex(512, 512, (g, w, h) => {
        // 一車線・生活道路向けの落ち着いたアスファルト (中央黄破線なし — IMG_4540 / IMG_4539)
        g.fillStyle = '#33363b';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 16000; i++) {
          const v = 38 + ((Math.random() * 46) | 0);
          g.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
          g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        // ごく控えめな経年ムラ
        for (let i = 0; i < 24; i++) {
          const v = 42 + ((Math.random() * 20) | 0);
          g.fillStyle = `rgba(${v},${v + 1},${v + 2},0.16)`;
          g.fillRect(Math.random() * w, Math.random() * h, 36 + Math.random() * 96, 18 + Math.random() * 64);
        }
      });
    case 'proc:timeline':
      return makeCanvasTex(2048, 512, (g, w, h) => {
        // IMG_1476 / IMG_1472 再現: 濃紺青緑〜緑〜黄金黄色のグラデーション年表壁画
        const topGrad = g.createLinearGradient(0, 0, w, 0);
        topGrad.addColorStop(0.0, '#1f4f63');
        topGrad.addColorStop(0.28, '#2d7a64');
        topGrad.addColorStop(0.55, '#86a938');
        topGrad.addColorStop(0.82, '#d8a61c');
        topGrad.addColorStop(1.0, '#e07b16');
        g.fillStyle = topGrad;
        g.fillRect(0, 0, w, h);

        // 下部・中央の明るい白グラデーション（写真のようなスポット光感）
        const fade = g.createLinearGradient(0, h * 0.14, 0, h * 0.88);
        fade.addColorStop(0.0, 'rgba(255,255,255,0.06)');
        fade.addColorStop(0.32, 'rgba(255,255,250,0.68)');
        fade.addColorStop(0.68, 'rgba(255,255,255,0.92)');
        fade.addColorStop(1.0, 'rgba(246,244,238,0.98)');
        g.fillStyle = fade;
        g.fillRect(0, h * 0.14, w, h * 0.86);

        // 背景のうっすらした社屋透かしシルエット（左・右）
        g.fillStyle = 'rgba(130, 128, 122, 0.16)';
        g.fillRect(92, h * 0.25, 160, h * 0.65);
        g.fillRect(w - 230, h * 0.3, 180, h * 0.6);

        // 左端の縦書きタイトル「大王製作所のあゆみ」
        g.fillStyle = '#24292e';
        g.font = 'bold 30px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
        g.textAlign = 'center';
        const title = '大王製作所のあゆみ';
        for (let i = 0; i < title.length; i++) {
          g.fillText(title[i], 58, 168 + i * 33);
        }

        // 上部の水平年表ライン＋白い丸ノード＋年号
        const lineY = 74;
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(100, lineY);
        g.lineTo(w - 50, lineY);
        g.stroke();

        const years = [
          '1950','1958','1966','1970','1978','1984','1989','1993',
          '1997','1999','2002','2006','2009','2012','2015','2018','2020'
        ];
        const span = w - 180;
        years.forEach((yr, idx) => {
          const x = 115 + (idx / (years.length - 1)) * span;
          const r = idx % 3 === 0 ? 15 : 10;
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.arc(x, lineY, r, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(40,60,40,0.28)';
          g.lineWidth = 2;
          g.stroke();

          g.fillStyle = '#2c3430';
          g.font = 'bold 11px sans-serif';
          g.textAlign = 'center';
          g.fillText(yr, x, lineY + 4);

          // 細い縦書きの年表テキスト表現
          g.strokeStyle = 'rgba(55, 62, 58, 0.34)';
          g.lineWidth = 2;
          const cols = 2 + (idx % 2);
          for (let c = 0; c < cols; c++) {
            const lx = x - 8 + c * 9;
            const len = 55 + ((idx * 37 + c * 29) % 130);
            g.setLineDash([4, 3]);
            g.beginPath();
            g.moveTo(lx, lineY + 26);
            g.lineTo(lx, lineY + 26 + len);
            g.stroke();
          }
          g.setLineDash([]);
        });

        // 下部に並ぶ歴史写真サムネイル列
        const thumbColors = [
          '#8f8576', '#a3998b', '#567896', '#728290', '#6a5f53', '#495a6c',
          '#c2924e', '#445566', '#6b7d65', '#3e4247', '#9c8668', '#5e7688',
          '#7b6f63', '#a68c6a', '#4f687a', '#6e7278', '#8a6c50', '#5a6e7c',
        ];
        const tw = 88, th = 68, ty = h - th - 14;
        for (let i = 0; i < thumbColors.length; i++) {
          const tx = 135 + i * 102;
          if (tx + tw > w - 24) break;
          g.fillStyle = '#ffffff';
          g.fillRect(tx - 4, ty - 4, tw + 8, th + 8);
          g.fillStyle = thumbColors[i];
          g.fillRect(tx, ty, tw, th);
          // 簡易的な建物／人物シルエット
          g.fillStyle = 'rgba(255,255,255,0.28)';
          g.fillRect(tx + 6, ty + 6, tw - 12, th * 0.42);
          g.fillStyle = 'rgba(20,24,28,0.32)';
          g.fillRect(tx + 12, ty + th * 0.52, tw * 0.48, th * 0.4);
        }
      }, false);
    case 'proc:poster0':
      return makeCanvasTex(256, 512, (g, w, h) => {
        // IMG_1472 青いポスター「規模は三流 中身は一流」
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#1264a3');
        grad.addColorStop(0.55, '#2b86c5');
        grad.addColorStop(1, '#dcebf7');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.92)';
        g.font = 'bold 34px "Hiragino Kaku Gothic ProN", sans-serif';
        g.textAlign = 'left';
        const col1 = '規模は三流';
        for (let i = 0; i < col1.length; i++) g.fillText(col1[i], 34, 72 + i * 44);
        g.fillStyle = '#eef8ff';
        const col2 = '中身は一流';
        for (let i = 0; i < col2.length; i++) g.fillText(col2[i], 88, 92 + i * 44);
        // 人物シルエット (下部)
        g.fillStyle = '#1f2833';
        g.beginPath();
        g.arc(w * 0.62, h * 0.68, 34, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.ellipse(w * 0.62, h * 0.96, 74, 110, 0, Math.PI, Math.PI * 2);
        g.fill();
      }, false);
    case 'proc:poster1':
      return makeCanvasTex(256, 512, (g, w, h) => {
        // IMG_1472 オレンジポスター「つなぐをつくる」
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#e3821c');
        grad.addColorStop(0.58, '#f5b23e');
        grad.addColorStop(1, '#fff3dc');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.94)';
        g.font = 'bold 38px "Hiragino Kaku Gothic ProN", sans-serif';
        g.textAlign = 'center';
        const txt = 'つなぐをつくる';
        for (let i = 0; i < txt.length; i++) g.fillText(txt[i], w - 58, 66 + i * 44);
        // 人物シルエット (白いシャツ・下部)
        g.fillStyle = '#2d2622';
        g.beginPath();
        g.arc(w * 0.42, h * 0.67, 36, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#f8f8f6';
        g.beginPath();
        g.ellipse(w * 0.42, h * 0.96, 78, 112, 0, Math.PI, Math.PI * 2);
        g.fill();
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

/* ------------------------------------------------------------------ リアル車両共通ビルダー (曲面ベベル造形・アルミホイール・キャリパー・内装・LED灯火) */
function makeCarPaintMat(color, metalness = 0.62, roughness = 0.16) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.85,
    side: THREE.DoubleSide,
  });
}
function makeCarGlassMat(tint = 0x0d1b28, opacity = 0.70) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    metalness: 0.16,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity,
    envMapIntensity: 2.25,
    side: THREE.DoubleSide,
  });
}
// 2D側面プロファイル(u=前後X, v=高さZ)を車幅Y方向へベベル押し出し (+Xフロント / ±Y幅 / +Z上)
function extrudeCarProfile(pts, widthY, bevel = 7, bevelSegs = 4) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.length === 4) sh.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else if (p.length === 6) sh.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
    else sh.lineTo(p[0], p[1]);
  }
  sh.closePath();
  const depth = Math.max(4, widthY - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevelSegs,
    curveSegments: 14,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}
// マルチスポーク・アルミホイール + 丸みタイヤ + ブレーキディスク＆キャリパー (Y軸回転)
function buildDetailedWheel(radius, tireWidth, opts = {}) {
  const {
    spokeCount = 5,
    twinSpoke = true,
    rimColor = 0xd6dce2,
    caliperColor = 0xc92a2a,
    isLeftSide = false,
  } = opts;
  const wg = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.88, metalness: 0.05 });
  const sideWallMat = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.78, metalness: 0.08 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x262a30, roughness: 0.45, metalness: 0.65 });
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.90, roughness: 0.16, envMapIntensity: 1.7 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x9aa2aa, metalness: 0.85, roughness: 0.28 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: caliperColor, metalness: 0.45, roughness: 0.30 });

  const treadR = radius;
  const rimR = radius * 0.64;
  // トレッド部 (丸みのあるショルダー付きタイヤ)
  const tread = new THREE.Mesh(new THREE.CylinderGeometry(treadR, treadR, tireWidth * 0.74, 24), tireMat);
  wg.add(tread);
  const sideSign = isLeftSide ? 1 : -1;
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.TorusGeometry(treadR - tireWidth * 0.14, tireWidth * 0.14, 8, 24), sideWallMat);
    shoulder.rotation.x = Math.PI / 2;
    shoulder.position.y = s * (tireWidth * 0.36);
    wg.add(shoulder);
  }
  // リム外周リング & インナーバレル
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, tireWidth * 0.78, 20), barrelMat);
  wg.add(barrel);
  const outerLip = new THREE.Mesh(new THREE.TorusGeometry(rimR, radius * 0.055, 8, 24), rimMat);
  outerLip.rotation.x = Math.PI / 2;
  outerLip.position.y = sideSign * (tireWidth * 0.40);
  wg.add(outerLip);
  // ブレーキローター & キャリパー (ホイール奥に覗く立体感)
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 2.8, 18), discMat);
  rotor.position.y = sideSign * (tireWidth * 0.08);
  wg.add(rotor);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(rimR * 0.36, 5.5, rimR * 0.56), caliperMat);
  cal.position.set(-rimR * 0.52, sideSign * (tireWidth * 0.14), rimR * 0.12);
  wg.add(cal);
  // アルミスポーク (5ツインスポーク or マルチスポーク)
  const spokeY = sideSign * (tireWidth * 0.36);
  const spokeLen = rimR * 0.86;
  const spokeW = Math.max(2.2, radius * (twinSpoke ? 0.08 : 0.11));
  for (let i = 0; i < spokeCount; i++) {
    const baseAng = (i / spokeCount) * Math.PI * 2;
    const offsets = twinSpoke ? [-0.14, 0.14] : [0];
    for (const off of offsets) {
      const ang = baseAng + off;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, 3.2, spokeW), rimMat);
      sp.position.set(Math.cos(ang) * (spokeLen * 0.50), spokeY, Math.sin(ang) * (spokeLen * 0.50));
      sp.rotation.y = -ang;
      wg.add(sp);
    }
  }
  // センターハブ & センターキャップ
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.25, rimR * 0.28, 4.4, 14), rimMat);
  hub.position.y = sideSign * (tireWidth * 0.37);
  wg.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.13, rimR * 0.13, 4.8, 12), tireMat);
  cap.position.y = sideSign * (tireWidth * 0.38);
  wg.add(cap);
  return wg;
}
// 透過ガラス越しに見えるリアルな車内インテリア (ダッシュボード・ハンドル・前後シート)
function buildCarInterior(cabinX, widthY, floorZ, isRightHandDrive = true) {
  const grp = new THREE.Group();
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.78, metalness: 0.06 });
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.65, metalness: 0.12 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.5, metalness: 0.25 });
  // ダッシュボード
  const dash = new THREE.Mesh(new THREE.BoxGeometry(36, widthY * 0.84, 24), dashMat);
  dash.position.set(cabinX + 58, 0, floorZ + 22);
  grp.add(dash);
  // ステアリングホイール (右ハンドル: -Y側 / +X進行時の右側)
  const steerY = isRightHandDrive ? -widthY * 0.23 : widthY * 0.23;
  const sw = new THREE.Mesh(new THREE.TorusGeometry(11, 1.8, 8, 18), wheelMat);
  sw.rotation.y = Math.PI / 2 - 0.32;
  sw.position.set(cabinX + 36, steerY, floorZ + 33);
  grp.add(sw);
  // 前席左右バケットシート + ヘッドレスト
  for (const sy of [-widthY * 0.23, widthY * 0.23]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(34, 30, 10), seatMat);
    base.position.set(cabinX + 4, sy, floorZ + 12);
    const back = new THREE.Mesh(new THREE.BoxGeometry(10, 28, 34), seatMat);
    back.position.set(cabinX - 14, sy, floorZ + 31);
    back.rotation.y = -0.18;
    const head = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 12), seatMat);
    head.position.set(cabinX - 18, sy, floorZ + 52);
    grp.add(base, back, head);
  }
  // 後部座席ベンチ
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(32, widthY * 0.78, 10), seatMat);
  rearBench.position.set(cabinX - 58, 0, floorZ + 14);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(12, widthY * 0.78, 30), seatMat);
  rearBack.position.set(cabinX - 74, 0, floorZ + 32);
  rearBack.rotation.y = -0.16;
  grp.add(rearBench, rearBack);
  return grp;
}
// 夜景・夕暮れ時に点灯するヘッドライト光線コーン (+X前方へ照射)
function addHeadlightBeams(car, frontX, halfSpanY, z) {
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    transparent: true,
    opacity: ATMOSPHERE_PRESETS[curAtmoIdx]?.headlightBeamOpacity ?? 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (const sy of [-halfSpanY, halfSpanY]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(46, 230, 14, 1, true), beamMat);
    cone.rotation.z = Math.PI / 2;
    cone.position.set(frontX + 115, sy, z - 12);
    cone.visible = beamMat.opacity > 0.01;
    car.add(cone);
    carHeadlightBeams.push(cone);
  }
}
// 日本ナンバープレート生成 (+Xフロント / -Xリア両対応)
function makeJapanesePlateMesh(bgHex, fgHex, topTxt, hira, numTxt, px, pz, facingFront = true) {
  const pc = document.createElement('canvas');
  pc.width = 256;
  pc.height = 128;
  const pctx = pc.getContext('2d');
  pctx.fillStyle = bgHex;
  pctx.fillRect(0, 0, 256, 128);
  pctx.strokeStyle = fgHex;
  pctx.lineWidth = 6;
  pctx.strokeRect(5, 5, 246, 118);
  pctx.fillStyle = fgHex;
  pctx.font = 'bold 30px sans-serif';
  pctx.textAlign = 'center';
  pctx.fillText(topTxt, 128, 42);
  pctx.font = 'bold 62px sans-serif';
  pctx.fillText(numTxt, 142, 104);
  pctx.font = 'bold 34px sans-serif';
  pctx.fillText(hira, 34, 98);
  const pTex = new THREE.CanvasTexture(pc);
  pTex.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 17),
    new THREE.MeshBasicMaterial({ map: pTex, side: THREE.DoubleSide })
  );
  plate.rotation.set(Math.PI / 2, facingFront ? -Math.PI / 2 : Math.PI / 2, 0);
  plate.position.set(px, 0, pz);
  return plate;
}

/* ------------------------------------------------------------------ Pure Three.js 3Dオブジェクト生成 */
function createPassatThree() {
  const car = new THREE.Group();
  const bodyMat = makeCarPaintMat(0xb8c0c8, 0.66, 0.14);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x16191e, metalness: 0.32, roughness: 0.56, side: THREE.DoubleSide });
  const wheelWellMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe8edf2, metalness: 0.94, roughness: 0.12, envMapIntensity: 1.9, side: THREE.DoubleSide });
  const glassMat = makeCarGlassMat(0x0d1b28, 0.68);
  const headHousingMat = new THREE.MeshStandardMaterial({ color: 0x141820, metalness: 0.72, roughness: 0.18 });
  const headLedMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xe8f4ff });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xe01f1f });
  const tailClearMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fa });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xffa61a });

  // 1. 曲面ベベル付きロアボディ (全長476 x 全幅182: 滑らかなフロントノーズ・リアトランク造形)
  const lowerGeo = extrudeCarProfile([
    [-234, 30], [-238, 46], [-235, 76], [-226, 86],
    [-144, 88], [108, 86],
    [194, 82, 232, 70],
    [240, 56], [238, 34], [224, 24],
    [-222, 24],
  ], 182, 8, 4);
  car.add(new THREE.Mesh(lowerGeo, bodyMat));

  // アンダーフロア・サイドスカート・リアディフューザー
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(446, 174, 14), trimMat);
  skirt.position.set(0, 0, 26);
  car.add(skirt);
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(20, 174, 9), trimMat);
  frontLip.position.set(232, 0, 25);
  car.add(frontLip);
  const rearDiff = new THREE.Mesh(new THREE.BoxGeometry(16, 166, 14), trimMat);
  rearDiff.position.set(-234, 0, 28);
  car.add(rearDiff);
  // クロームツインマフラー
  for (const ey of [-56, 56]) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 16, 14), chromeMat);
    tip.rotation.z = Math.PI / 2;
    tip.position.set(-241, ey, 26);
    car.add(tip);
  }

  // 2. 流麗なグリーンハウス (キャビン・A/B/Cピラー・曲面ルーフ + 透明ガラス)
  const greenhouseGeo = extrudeCarProfile([
    [-154, 84], [-108, 128, -76, 142],
    [18, 147, 56, 138],
    [116, 85],
  ], 148, 7, 4);
  car.add(new THREE.Mesh(greenhouseGeo, glassMat));
  // 金属ルーフパネル (フロント〜リアガラス上部を綺麗に覆う流線型ルーフ)
  const roofCapGeo = extrudeCarProfile([
    [-92, 136], [-60, 145, 22, 146], [56, 140], [50, 133], [-84, 131],
  ], 138, 4, 3);
  car.add(new THREE.Mesh(roofCapGeo, bodyMat));
  // シャークフィンアンテナ
  const fin = new THREE.Mesh(new THREE.ConeGeometry(4.2, 16, 4), bodyMat);
  fin.rotation.z = -0.35;
  fin.scale.set(1.8, 0.45, 1.0);
  fin.position.set(-76, 0, 147);
  car.add(fin);

  // サイドウィンドウクロームモール・A/B/Cピラー・ドアライン・ドアハンドル・ウインカー付ドアミラー
  for (const sy of [-1, 1]) {
    const wy = sy * 74.2;
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(11, 4.5, 44), trimMat);
    bPillar.position.set(-14, wy, 114);
    car.add(bPillar);
    const chromeBelt = new THREE.Mesh(new THREE.BoxGeometry(212, 2.2, 2.6), chromeMat);
    chromeBelt.position.set(-18, sy * 88.5, 86);
    car.add(chromeBelt);
    // サイドキャラクタープレスライン
    const crease = new THREE.Mesh(new THREE.BoxGeometry(370, 2.4, 3.2), chromeMat);
    crease.position.set(2, sy * 91.2, 34);
    car.add(crease);
    // 前後ドアハンドル
    for (const hx of [28, -68]) {
      const hdl = new THREE.Mesh(new THREE.BoxGeometry(18, 4.5, 4.2), chromeMat);
      hdl.position.set(hx, sy * 91.6, 74);
      car.add(hdl);
    }
    // エアロドアミラー + LEDターンシグナル
    const mirArm = new THREE.Mesh(new THREE.BoxGeometry(9, 10, 4.5), trimMat);
    mirArm.position.set(74, sy * 86, 90);
    const mirCap = new THREE.Mesh(new THREE.BoxGeometry(18, 17, 11), bodyMat);
    mirCap.position.set(72, sy * 97, 94);
    const mirSig = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 2.2), amberMat);
    mirSig.position.set(81.2, sy * 97, 93);
    car.add(mirArm, mirCap, mirSig);
  }

  // 3. ガラス越しに見える車内インテリア
  car.add(buildCarInterior(-12, 134, 62, true));

  // 4. フロントグリル (VW風クローム3段ルーバー＋中央エンブレム＋下部インテーク)
  const grilleBg = new THREE.Mesh(new THREE.BoxGeometry(7, 106, 20), trimMat);
  grilleBg.position.set(237.5, 0, 64);
  car.add(grilleBg);
  for (const gz of [71, 65, 59]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(8.5, 102, 2.1), chromeMat);
    bar.position.set(238.5, 0, gz);
    car.add(bar);
  }
  const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(8, 128, 14), trimMat);
  lowerIntake.position.set(236.5, 0, 38);
  car.add(lowerIntake);
  const embRing = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 3.2, 20), chromeMat);
  embRing.rotation.z = Math.PI / 2;
  embRing.position.set(240.5, 0, 65);
  const embIn = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 3.6, 18), trimMat);
  embIn.rotation.z = Math.PI / 2;
  embIn.position.set(240.8, 0, 65);
  car.add(embRing, embIn);

  // 5. デュアルプロジェクターLEDヘッドライト + DRL + 立体LEDテールランプ
  for (const hy of [-68, 68]) {
    const s = Math.sign(hy);
    // ヘッドライト黒ハウジング＋2眼LED＋デイライトバー
    const hlBox = new THREE.Mesh(new THREE.BoxGeometry(10, 38, 16), headHousingMat);
    hlBox.position.set(235.5, hy, 65);
    hlBox.rotation.z = -s * 0.14;
    const drl = new THREE.Mesh(new THREE.BoxGeometry(4, 34, 2.8), drlMat);
    drl.position.set(240.5, hy, 59);
    drl.rotation.z = -s * 0.14;
    for (const pxOff of [-8, 8]) {
      const proj = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 3, 14), headLedMat);
      proj.rotation.z = Math.PI / 2;
      proj.position.set(240.4, hy + pxOff, 66);
      car.add(proj);
    }
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 4, 14), drlMat);
    fog.rotation.z = Math.PI / 2;
    fog.position.set(240.5, s * 64, 38);
    car.add(hlBox, drl, fog);

    // ラップアラウンドLEDテールランプ
    const tlBox = new THREE.Mesh(new THREE.BoxGeometry(9, 44, 15), headHousingMat);
    tlBox.position.set(-235, hy, 70);
    const tlRed = new THREE.Mesh(new THREE.BoxGeometry(4, 40, 9), tailMat);
    tlRed.position.set(-239, hy, 72);
    const tlRev = new THREE.Mesh(new THREE.BoxGeometry(4, 22, 3.2), tailClearMat);
    tlRev.position.set(-239.2, hy - s * 7, 65.5);
    car.add(tlBox, tlRed, tlRev);
  }
  addHeadlightBeams(car, 240, 66, 62);

  // 前後ナンバープレート (足立 301 ら 88-47)
  car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 301', 'ら', '88-47', 242.5, 42, true));
  car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 301', 'ら', '88-47', -240.5, 54, false));

  // 6. ホイールハウス(黒アーチ窪み) + 5ツインスポークアルミホイール＆赤キャリパー
  const wheelGroups = [];
  for (const [wx, wy] of [[146, 86], [146, -86], [-142, 86], [-142, -86]]) {
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(39, 39, 26, 20), wheelWellMat);
    arch.position.set(wx, wy * 0.86, 36);
    car.add(arch);
    const wg = buildDetailedWheel(34, 24, { spokeCount: 5, twinSpoke: true, rimColor: 0xdce2e8, caliperColor: 0xc92a2a, isLeftSide: wy > 0 });
    wg.position.set(wx, wy, 34);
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

// 添付写真 (IMG_3748_3346573b.jpeg) 準拠の片開きスチール扉 + 黒外枠/白内枠/ステンレス敷居を Three.js で再現
function createSwingDoorThree(ab, floorZ, topZ, alongY, opts = {}) {
  const leafSpan = alongY ? ab.maxy - ab.miny : ab.maxx - ab.minx;
  const leafThick = Math.max(5.5, Math.min(9, alongY ? ab.maxx - ab.minx : ab.maxy - ab.miny));
  const fullH = Math.max(180, topZ - floorZ);
  const sillH = 2.4;
  const outerW = 5.0;
  const innerW = 3.2;
  const topOuterH = 5.0;
  const topInnerH = 3.0;
  const frameD = Math.max(leafThick + 5, 11);

  const leafW = Math.max(60, leafSpan - 1.2);
  const leafH = Math.max(160, fullH - sillH - 1.0);
  const leafZ0 = floorZ + sillH - 0.2;
  const leafZ1 = leafZ0 + leafH;
  const leafMidZ = (leafZ0 + leafZ1) / 2;

  const darkFrameMat = new THREE.MeshStandardMaterial({
    color: 0x25282c,
    roughness: 0.42,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe2ded5,
    roughness: 0.56,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const sillMat = new THREE.MeshStandardMaterial({
    color: 0xbac0c6,
    roughness: 0.25,
    metalness: 0.85,
    side: THREE.DoubleSide,
  });
  const leafMat = new THREE.MeshPhysicalMaterial({
    color: 0xddd8ce,
    roughness: 0.36,
    metalness: 0.08,
    clearcoat: 0.32,
    clearcoatRoughness: 0.34,
    side: THREE.DoubleSide,
  });
  const closerMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0a6,
    roughness: 0.34,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });
  const hardwareMat = new THREE.MeshStandardMaterial({
    color: 0xb8bec4,
    roughness: 0.26,
    metalness: 0.82,
    side: THREE.DoubleSide,
  });
  const smartLockMat = new THREE.MeshStandardMaterial({
    color: 0xf1f3f5,
    roughness: 0.32,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0xe8eaed,
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  // --- 固定枠 (床 floorZ にぴったり接地・隙間なし) ---
  const frameGroup = new THREE.Group();
  frameGroup.position.set(ab.cx, ab.cy, 0);
  if (!alongY) frameGroup.rotation.z = -Math.PI / 2;
  // ローカル座標: X=厚み方向(法線), Y=扉幅方向(-leafSpan/2..+leafSpan/2), Z=高さ(floorZ..topZ)
  const addF = (geo, mat, lx, ly, lz) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(lx, ly, lz);
    frameGroup.add(m);
    return m;
  };
  const midZ = (floorZ + topZ) / 2;
  const halfS = leafSpan / 2;

  // 外側の濃いチャコール枠 (左右縦枠・上枠)
  addF(new THREE.BoxGeometry(frameD, outerW, fullH), darkFrameMat, 0, -halfS - outerW / 2, midZ);
  addF(new THREE.BoxGeometry(frameD, outerW, fullH), darkFrameMat, 0, halfS + outerW / 2, midZ);
  addF(new THREE.BoxGeometry(frameD, leafSpan + outerW * 2, topOuterH), darkFrameMat, 0, 0, topZ + topOuterH / 2 - 1);

  // 内側のオフホワイト枠 (段付きモール)
  addF(new THREE.BoxGeometry(frameD - 2, innerW, fullH - topInnerH), whiteTrimMat, 0, -halfS + innerW / 2 - 0.5, floorZ + (fullH - topInnerH) / 2);
  addF(new THREE.BoxGeometry(frameD - 2, innerW, fullH - topInnerH), whiteTrimMat, 0, halfS - innerW / 2 + 0.5, floorZ + (fullH - topInnerH) / 2);
  addF(new THREE.BoxGeometry(frameD - 2, leafSpan, topInnerH), whiteTrimMat, 0, 0, topZ - topInnerH / 2);

  // 下部のステンレス敷居プレート (床に密着させて隙間ゼロ)
  addF(new THREE.BoxGeometry(frameD + 1.5, leafSpan + 2, sillH), sillMat, 0, 0, floorZ + sillH / 2);

  // --- 可動扉本体 (ヒンジ軸 = ローカル原点 0,0) ---
  const leafGroup = new THREE.Group();
  const hx = alongY ? ab.cx : ab.minx;
  const hy = alongY ? ab.miny : ab.cy;
  leafGroup.position.set(hx, hy, 0);

  // 扉ローカル座標: u=厚み方向, v=ヒンジからの幅(0..+leafW), z=高さ
  const inner = new THREE.Group();
  if (!alongY) inner.rotation.z = -Math.PI / 2;
  leafGroup.add(inner);

  const addL = (geo, mat, lx, ly, lz) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(lx, ly, lz);
    inner.add(m);
    return m;
  };

  // メイン扉パネル (ウォームアイボリーの半艶スチール)
  addL(new THREE.BoxGeometry(leafThick, leafW, leafH), leafMat, 0, leafW / 2, leafMidZ);
  // 扉下部のステンレス踢板エッジ (隙間を視覚的にも完全に閉じる)
  addL(new THREE.BoxGeometry(leafThick + 0.2, leafW, 2.2), sillMat, 0, leafW / 2, leafZ0 + 1.1);

  // 金物を付ける面 (エレベーター西壁の扉は部屋側 -1 のみ、通常は両面)
  // ドアクローザー(バネ)は表側 (closerSide) の片面のみに付ける
  const hwSides = opts.roomSideOnly ? [opts.roomSideOnly] : [-1, 1];
  const closerSide = opts.closerSide != null ? opts.closerSide : (opts.roomSideOnly || 1);
  for (const s of hwSides) {
    const fX = s * (leafThick / 2);

    // 1) 上部ヒンジ側のシルバードアクローザー (表側のみ・裏側は不要)
    if (s === closerSide) {
      const clY = Math.min(leafW * 0.24, 34);
      const clZ = leafZ1 - 19;
      addL(new THREE.BoxGeometry(6.5, 34, 11), closerMat, fX + s * 3.25, clY, clZ);
      // クローザーアーム (本体 → 上枠方向への2段リンク)
      const arm1 = addL(new THREE.BoxGeometry(1.4, 24, 2.0), closerMat, fX + s * 6.0, clY + 6, clZ + 8.5);
      arm1.rotation.x = 0.26;
      const arm2 = addL(new THREE.BoxGeometry(1.4, 18, 1.8), closerMat, fX + s * 4.5, clY - 2, clZ + 12.2);
      arm2.rotation.x = -0.18;
      // ピボット丸ピン
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3.2, 12), hardwareMat);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(fX + s * 5.2, clY - 1, clZ + 7.2);
      inner.add(pin);
    }

    // 2) 上部ラッチ側のドアキャッチ金具 + 小さな白ゴム戸当たり (写真左上)
    const catchY = leafW - 18;
    addL(new THREE.BoxGeometry(3.2, 12, 4.5), closerMat, fX + s * 1.6, catchY, leafZ1 - 13);
    addL(new THREE.BoxGeometry(2.6, 5.2, 7.0), rubberMat, fX + s * 1.3, leafW - 8.5, leafZ1 - 24);

    // 3) レバーハンドル + 菱形台座 (写真左中段)
    const handleY = leafW - 14;
    const handleZ = floorZ + Math.min(118, leafH * 0.42);
    const rose = new THREE.Mesh(new THREE.BoxGeometry(1.8, 11, 11), hardwareMat);
    rose.rotation.x = Math.PI / 4;
    rose.position.set(fX + s * 0.9, handleY, handleZ);
    inner.add(rose);
    // ハンドル軸
    addL(new THREE.BoxGeometry(6.0, 4.0, 3.6), hardwareMat, fX + s * 3.0, handleY, handleZ);
    // レバー握りバー (内側向き)
    addL(new THREE.BoxGeometry(2.4, 18, 3.2), hardwareMat, fX + s * 6.0, handleY - 7.5, handleZ);

    // 4) スマートロック白いサムターンユニット (レバー直上・写真左中段)
    const lockZ = handleZ + 22;
    addL(new THREE.BoxGeometry(7.0, 9.8, 17), smartLockMat, fX + s * 3.5, handleY + 0.5, lockZ);
    // 上部の丸みカバー & サムターン溝
    addL(new THREE.BoxGeometry(5.6, 8.2, 4.5), closerMat, fX + s * 4.2, handleY + 0.5, lockZ - 5.2);
  }

  return { frameGroup, leafGroup };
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
    new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  );
  // local +X -> +X(東西), local +Y -> +Z(上下) で鏡像なく正方向表示
  signMesh.rotation.x = Math.PI / 2;
  signMesh.position.set(-625, 27.0, 362);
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
    new THREE.MeshBasicMaterial({ map: galleryTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  );
  gallerySignMesh.rotation.x = Math.PI / 2;
  gallerySignMesh.position.set(2, 27.0, 354);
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
    ring.position.set(lx, ly, 498.4);
    world.add(ring);
    const bulb = new THREE.Mesh(dlBulbGeo, bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, ly, 497.5);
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
  // 廊下を柔らかく照らす電球色のポイントライト（シェーダー負荷軽減のため1灯に統合）
  const corrLight = new THREE.PointLight(0xfff0d4, 5.5, 14, 1.5);
  corrLight.position.set(-250, 230, 455);
  world.add(corrLight);

  // 4. 観葉植物 (多幹ドラセナ + 白の丸鉢) — 2Fソファ対面の南側白壁前 (185, 612, 60) へ移設
  const plantGroup = new THREE.Group();
  plantGroup.position.set(185, 612, 60);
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
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const wallT = 1.8;
  // 左側の壁 (北壁 y=-450、扉2東側 x=76..2175、高さ z=60.5..498.5)
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2175 - 76, wallT, 438), blackWallMat);
  leftWall.position.set((76 + 2175) / 2, -447.8, 279.5);
  world.add(leftWall);

  // 2. 東壁北寄り (y=-315..-105, z=90..410) は 1F〜4F 共通のリアル貫通窓へ刷新したため、旧ダミー両開きガラス扉は撤去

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

  // シャンデリアの温かい広がりライト & 多層発光ブルームグロー (夜に特に煌めく)
  const chLight = new THREE.PointLight(0xfff1d2, 10, 22, 1.45);
  chLight.position.set(0, 0, -90);
  chGroup.add(chLight);
  addGlowHaloSprite(chGroup, 0, 0, -78, 250, 0xffe6b3, 0.36, 2.4, 1.45);
  addGlowHaloSprite(chGroup, 0, 0, -34, 170, 0xfff8e6, 0.42, 2.1, 1.35);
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
  const galleryFillLight = new THREE.PointLight(0xfff0d4, 6.5, 20, 1.5);
  galleryFillLight.position.set(1180, 220, 455);
  world.add(galleryFillLight);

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

  // 5. ショールーム壁面の透明ガラス6段展示棚 (写真 31_6664f8b3.jpeg 再現: 間隔30cm・壁付けレール＋スリム受け金具)
  const shelfZ0 = 102; // 1段目: 床(60)から +42cm
  const shelfStep = 40; // 段間 40cm
  const shelfCount = 6; // 6段
  const shelfDepth = 34; // 壁面からの出幅
  const glassThick = 1.6; // 強化ガラス板厚

  const glassShelfMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcf0ed,
    transparent: true,
    opacity: 0.24,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glassFrontEdgeMat = new THREE.MeshPhysicalMaterial({
    color: 0x528882,
    transparent: true,
    opacity: 0.68,
    roughness: 0.08,
    metalness: 0.14,
    clearcoat: 1.0,
  });
  const wallRailMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8ce,
    metalness: 0.85,
    roughness: 0.26,
    side: THREE.DoubleSide,
  });

  const addGlassShelfRun = (x0, y0, len, yaw, wallOffsetDir) => {
    // yaw=0: 壁が -Y 側で +Y 方向(北壁), yaw=Math.PI: 壁が +Y 側で -Y 方向(南壁), yaw=-Math.PI/2: 壁が +X 側で -X 方向(東壁)
    const run = new THREE.Group();
    run.position.set(x0, y0, 0);
    run.rotation.z = yaw;

    // 縦のスリムな壁付け支柱レール (長い北壁で8本・南壁7本・東壁4本になるよう間隔を広げる)
    const railCount = Math.max(2, Math.round(len / 270) + 1);
    const railZ0 = 84;
    const railZ1 = shelfZ0 + (shelfCount - 1) * shelfStep + 14;
    const railH = railZ1 - railZ0;
    const railGeo = new THREE.BoxGeometry(2.4, 1.8, railH);
    const bracketGeo = new THREE.BoxGeometry(1.7, shelfDepth - 4.5, 2.8);
    const tipGeo = new THREE.BoxGeometry(1.7, 2.2, 1.6);

    for (let r = 0; r < railCount; r++) {
      const rx = -len / 2 + (r / Math.max(1, railCount - 1)) * (len - 8) + 4;
      const rail = new THREE.Mesh(railGeo, wallRailMat);
      rail.position.set(rx, 0.9, railZ0 + railH / 2);
      run.add(rail);

      for (let t = 0; t < shelfCount; t++) {
        const tz = shelfZ0 + t * shelfStep;
        const br = new THREE.Mesh(bracketGeo, wallRailMat);
        br.position.set(rx, 1.8 + (shelfDepth - 4.5) / 2, tz - glassThick / 2 - 1.5);
        run.add(br);
        const tip = new THREE.Mesh(tipGeo, wallRailMat);
        tip.position.set(rx, shelfDepth - 3.6, tz - glassThick / 2 - 0.8);
        run.add(tip);
      }
    }

    // 透明強化ガラス棚板 6段 (前面エッジにガラス特有のグリーン系光沢ライン)
    const plankGeo = new THREE.BoxGeometry(len, shelfDepth, glassThick);
    const edgeGeo = new THREE.BoxGeometry(len, 0.55, glassThick + 0.08);
    for (let t = 0; t < shelfCount; t++) {
      const tz = shelfZ0 + t * shelfStep;
      const plank = new THREE.Mesh(plankGeo, glassShelfMat);
      plank.position.set(0, shelfDepth / 2, tz);
      run.add(plank);

      const frontEdge = new THREE.Mesh(edgeGeo, glassFrontEdgeMat);
      frontEdge.position.set(0, shelfDepth - 0.15, tz);
      run.add(frontEdge);
    }

    world.add(run);

    // 壁面ガラス棚の当たり判定 (実寸出幅34cmに合わせて自然に近づける)
    const hw = Math.abs(Math.cos(yaw)) * (len / 2) + Math.abs(Math.sin(yaw)) * (shelfDepth / 2);
    const hh = Math.abs(Math.sin(yaw)) * (len / 2) + Math.abs(Math.cos(yaw)) * (shelfDepth / 2);
    solids.push({
      cx: x0 + wallOffsetDir.x * (shelfDepth / 2),
      cy: y0 + wallOffsetDir.y * (shelfDepth / 2),
      hw,
      hh,
      a: 0,
      z0: 60,
      z1: railZ1,
      open: false,
    });
  };

  // 北側黒壁 (x=225..2168, y=-446.8 から +Y へ 34cm)
  addGlassShelfRun((225 + 2168) / 2, -446.8, 2168 - 225, 0, { x: 0, y: 1 });
  // 南側白壁 (x=550..2168, y=649.5 から -Y へ 34cm)
  addGlassShelfRun((550 + 2168) / 2, 649.5, 2168 - 550, Math.PI, { x: 0, y: -1 });
  // 東側白壁 (新設の東窓 y=-315..-105 の南側 y=-85..605, x=2174.5 から -X へ 34cm)
  addGlassShelfRun(2174.5, (-85 + 605) / 2, 605 - (-85), Math.PI / 2, { x: -1, y: 0 });
}

function build2FMuseumDetails(world, solids) {
  // IMG_1476 & IMG_1472 再現: 2Fミュージアム／年表ルーム (x=-2875..-850, y=-450..200, z=60..500)
  const F = 60;
  const charWallMat = new THREE.MeshStandardMaterial({ color: 0x2c2927, roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.42, metalness: 0.65, side: THREE.DoubleSide });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.16, metalness: 0.92, side: THREE.DoubleSide });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf0efec, roughness: 0.55, metalness: 0.04, side: THREE.DoubleSide });
  const oakMat = new THREE.MeshStandardMaterial({ color: 0xc29863, roughness: 0.58, metalness: 0.05, side: THREE.DoubleSide });
  const darkTopMat = new THREE.MeshStandardMaterial({ color: 0x282624, roughness: 0.35, metalness: 0.18, side: THREE.DoubleSide });

  // 縦木目ウォールナット (丸型手洗いカウンター)
  const walnutTex = makeCanvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5c3c27';
    g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) {
      const n = Math.sin(x * 0.13) * 0.5 + Math.cos(x * 0.31) * 0.3;
      g.fillStyle = n > 0.1 ? 'rgba(130,86,52,0.28)' : 'rgba(42,24,14,0.24)';
      g.fillRect(x, 0, 2, h);
    }
    // 縦リブ陰影
    for (let x = 0; x < w; x += 24) {
      g.fillStyle = 'rgba(20,12,8,0.16)';
      g.fillRect(x, 0, 2, h);
    }
  });
  walnutTex.wrapS = walnutTex.wrapT = THREE.RepeatWrapping;
  const walnutMat = new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.62, metalness: 0.06, side: THREE.DoubleSide });

  // ダイヤキルティング黒革 (デザイナーズチェア)
  const quiltTex = makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#26272a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(12,13,15,0.8)';
    g.lineWidth = 3;
    const step = 42;
    for (let i = -h; i < w + h; i += step) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.06)';
    g.lineWidth = 1.5;
    for (let i = -h; i < w + h; i += step) {
      g.beginPath(); g.moveTo(i + 2, 0); g.lineTo(i + h + 2, h); g.stroke();
    }
  });
  quiltTex.wrapS = quiltTex.wrapT = THREE.RepeatWrapping;
  const chairMat = new THREE.MeshStandardMaterial({ map: quiltTex, roughness: 0.56, metalness: 0.08, side: THREE.DoubleSide });

  // 1. 北壁マットチャコール下地 + コーナー袖壁 + 「大王製作所のあゆみ」年表壁画 (床・天井・相互干渉回避)
  const northBacking = new THREE.Mesh(new THREE.BoxGeometry(1570, 6, 437.5), charWallMat);
  northBacking.position.set(-1637.5, -445, F + 219.5);
  world.add(northBacking);
  const westReturn = new THREE.Mesh(new THREE.BoxGeometry(6, 266, 437.5), charWallMat);
  westReturn.position.set(-2420, -308, F + 219.5);
  world.add(westReturn);

  // 年表壁画 (y=-438.5、南向き +Y)
  const tlTex = createProceduralTexture('proc:timeline');
  const tlMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1320, 260),
    new THREE.MeshBasicMaterial({ map: tlTex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  );
  tlMesh.rotation.x = Math.PI / 2;
  tlMesh.position.set(-1670, -438.5, 274);
  world.add(tlMesh);

  // 左上コーナーの黒いエアコン・ダクトボックス (IMG_1472左奥)
  const cornerDuct = new THREE.Mesh(new THREE.BoxGeometry(190, 96, 56), darkTopMat);
  cornerDuct.position.set(-2320, -392, 470);
  world.add(cornerDuct);

  // 2. 丸型ウォールナット手洗いカウンター + グースネック蛇口 + 花瓶ブーケ (IMG_1476 / IMG_1472)
  const sinkX = -2300, sinkY = -345;
  const sinkGroup = new THREE.Group();
  sinkGroup.position.set(sinkX, sinkY, F);

  const sinkToe = new THREE.Mesh(new THREE.CylinderGeometry(58, 58, 8, 28), darkTopMat);
  sinkToe.rotation.x = Math.PI / 2;
  sinkToe.position.z = 4.4;
  sinkGroup.add(sinkToe);
  const sinkBody = new THREE.Mesh(new THREE.CylinderGeometry(64, 62, 103, 32), walnutMat);
  sinkBody.rotation.x = Math.PI / 2;
  sinkBody.position.z = 60.2;
  sinkGroup.add(sinkBody);
  const sinkTop = new THREE.Mesh(new THREE.CylinderGeometry(69, 69, 7, 32), darkTopMat);
  sinkTop.rotation.x = Math.PI / 2;
  sinkTop.position.z = 115.6;
  sinkGroup.add(sinkTop);

  // シンクボウル & ステンレス縁
  const basinRim = new THREE.Mesh(new THREE.TorusGeometry(23, 2.2, 12, 28), chromeMat);
  basinRim.position.set(16, 4, 120.4);
  sinkGroup.add(basinRim);
  const basinInner = new THREE.Mesh(new THREE.CylinderGeometry(22, 19, 3, 24), new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }));
  basinInner.rotation.x = Math.PI / 2;
  basinInner.position.set(16, 4, 118.4);
  sinkGroup.add(basinInner);

  // グースネック蛇口
  const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 26, 14), chromeMat);
  faucetStem.rotation.x = Math.PI / 2;
  faucetStem.position.set(4, -18, 132);
  sinkGroup.add(faucetStem);
  const faucetArc = new THREE.Mesh(new THREE.TorusGeometry(13, 1.9, 10, 24, Math.PI), chromeMat);
  faucetArc.rotation.x = Math.PI / 2;
  faucetArc.rotation.y = -0.35;
  faucetArc.position.set(14, -10, 144);
  sinkGroup.add(faucetArc);
  const faucetTip = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.0, 4, 12), chromeMat);
  faucetTip.rotation.x = Math.PI / 2;
  faucetTip.position.set(24, -4, 142);
  sinkGroup.add(faucetTip);
  const faucetLever = new THREE.Mesh(new THREE.BoxGeometry(11, 2.2, 2.2), chromeMat);
  faucetLever.position.set(-4, -16, 126);
  sinkGroup.add(faucetLever);

  // 黒い花瓶と鮮やかなブーケ (黄・オレンジ・ピンク・緑の葉)
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(11, 14, 24, 18), darkTopMat);
  vase.rotation.x = Math.PI / 2;
  vase.position.set(-28, -4, 131);
  sinkGroup.add(vase);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6e33, roughness: 0.72, side: THREE.DoubleSide });
  const flowerColors = [0xf6cf3b, 0xf27d32, 0xf28fa6, 0xfff08a, 0xe85a4f];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const rr = 6 + (i % 3) * 7;
    const lx = -28 + Math.cos(ang) * rr;
    const ly = -4 + Math.sin(ang) * rr;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(10, 22, 1.4), leafMat);
    leaf.position.set(lx, ly, 146 + (i % 3) * 5);
    leaf.rotation.set(0.45 * Math.sin(ang), 0.45 * Math.cos(ang), ang);
    sinkGroup.add(leaf);
  }
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + 0.3;
    const rr = i === 0 ? 0 : 11 + (i % 2) * 5;
    const petalMat = new THREE.MeshStandardMaterial({ color: flowerColors[i % flowerColors.length], roughness: 0.6, side: THREE.DoubleSide });
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(5.8 + (i % 2) * 1.4, 10, 8), petalMat);
    bloom.position.set(-28 + Math.cos(ang) * rr, -4 + Math.sin(ang) * rr, 156 + (i % 3) * 7);
    sinkGroup.add(bloom);
  }
  world.add(sinkGroup);
  solids.push({ cx: sinkX, cy: sinkY, hw: 69, hh: 69, a: 0, z0: F, z1: F + 150, open: false });

  // 手洗い背面の壁スイッチ／ソーププレート
  const switchPlate = new THREE.Mesh(new THREE.BoxGeometry(2, 14, 18), whiteMat);
  switchPlate.position.set(-2415, -315, 210);
  world.add(switchPlate);

  // (2F 共同トイレの開閉扉・男女共用ピクトグラム・ハンドルは buildToiletsAllFloors で生成)

  // 非常口誘導灯 (緑発光、西壁上 x=-2872, y=-26, z=440、東向き +X)
  const exitTex = makeCanvasTex(160, 96, (g, w, h) => {
    g.fillStyle = '#0c8e4d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 6;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(72, 28, 9, 0, Math.PI * 2); g.fill();
    g.fillRect(62, 38, 22, 26);
    g.beginPath(); g.moveTo(84, 54); g.lineTo(108, 70); g.lineTo(98, 76); g.lineTo(76, 62); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(22, 48); g.lineTo(44, 30); g.lineTo(44, 42); g.lineTo(54, 42); g.lineTo(54, 54); g.lineTo(44, 54); g.lineTo(44, 66); g.closePath(); g.fill();
  }, false);
  const exitBox = new THREE.Mesh(new THREE.BoxGeometry(8, 42, 28), new THREE.MeshBasicMaterial({ color: 0xeaf4ee, side: THREE.DoubleSide }));
  exitBox.position.set(-2870, -26, 438);
  world.add(exitBox);
  const exitFace = new THREE.Mesh(new THREE.PlaneGeometry(38, 24), new THREE.MeshBasicMaterial({ map: exitTex, side: THREE.DoubleSide }));
  exitFace.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
  exitFace.position.set(-2865.5, -26, 438);
  world.add(exitFace);

  // 4. 中央のガラステーブル + オーク幕板 + 黒ワイヤ脚 + 卓上小物 + キルティング椅子6脚 (IMG_1476)
  const tx = -1780, ty = -170;
  const tblW = 290, tblD = 140, tblZ = F + 104;
  const tableGroup = new THREE.Group();
  tableGroup.position.set(tx, ty, F);

  // 強化ガラス天板
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xd0e6e4,
    transparent: true,
    opacity: 0.42,
    roughness: 0.06,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  const glassTop = new THREE.Mesh(new THREE.BoxGeometry(tblW, tblD, 3.6), glassMat);
  glassTop.position.set(0, 0, tblZ - F);
  tableGroup.add(glassTop);

  // 天板の薄いグリーンガラス縁
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x7aa6a2, roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide });
  for (const ey of [-tblD / 2, tblD / 2]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(tblW, 1.4, 3.8), edgeMat);
    edge.position.set(0, ey, tblZ - F);
    tableGroup.add(edge);
  }
  for (const ex of [-tblW / 2, tblW / 2]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.4, tblD, 3.8), edgeMat);
    edge.position.set(ex, 0, tblZ - F);
    tableGroup.add(edge);
  }

  // 天板下のナチュラルオーク幕板フレーム
  const apronZ = tblZ - F - 10;
  for (const ey of [-42, 42]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(tblW - 76, 5, 11), oakMat);
    bar.position.set(0, ey, apronZ);
    tableGroup.add(bar);
  }
  for (const ex of [-(tblW / 2 - 38), tblW / 2 - 38]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 89, 11), oakMat);
    bar.position.set(ex, 0, apronZ);
    tableGroup.add(bar);
  }

  // 4隅の黒スチール・エッフェル交差ワイヤ脚
  const addStrut = (parent, p1, p2, r = 1.4, mat = darkMetalMat) => {
    const a = new THREE.Vector3(...p1);
    const b = new THREE.Vector3(...p2);
    const dir = b.clone().sub(a);
    const len = dir.length();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    cyl.position.copy(a).add(b).multiplyScalar(0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(cyl);
  };
  for (const sxSign of [-1, 1]) {
    for (const sySign of [-1, 1]) {
      const fx = sxSign * (tblW / 2 - 22);
      const fy = sySign * (tblD / 2 - 16);
      const ix = sxSign * (tblW / 2 - 54);
      const iy = sySign * 38;
      addStrut(tableGroup, [fx, fy, 0], [ix, iy, apronZ + 6], 1.7, darkMetalMat);
      addStrut(tableGroup, [fx, fy, 0], [ix + sxSign * 14, -iy * 0.25 + sySign * 18, apronZ + 6], 1.2, darkMetalMat);
      addStrut(tableGroup, [fx - sxSign * 26, fy * 0.72, 0], [fx, fy, apronZ + 6], 1.2, darkMetalMat);
      addStrut(tableGroup, [fx, fy - sySign * 20, 12], [fx, fy, apronZ], 1.1, darkMetalMat);
    }
  }

  // 卓上小物 (IMG_1476右端: カタログスタンド・卓上カレンダー・ミニ観葉植物・ティッシュ箱)
  const standGroup = new THREE.Group();
  standGroup.position.set(82, -16, tblZ - F + 2);
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(58, 46, 3), chromeMat);
  standGroup.add(standBase);
  const brochureColors = [0xf2f0eb, 0x3b4046, 0xe8a440, 0x4b7499, 0xd8d2c6];
  for (let i = 0; i < 5; i++) {
    const bm = new THREE.MeshStandardMaterial({ color: brochureColors[i], roughness: 0.65, side: THREE.DoubleSide });
    const card = new THREE.Mesh(new THREE.BoxGeometry(36, 2.2, 42 - i * 2), bm);
    card.position.set(-4 + (i % 2) * 8, -14 + i * 7.5, 21);
    card.rotation.x = -0.22;
    standGroup.add(card);
  }
  tableGroup.add(standGroup);

  // オレンジ卓上カレンダー
  const calTex = makeCanvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e87a24'; g.fillRect(0, 0, w, 30);
    g.fillStyle = '#444';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) g.fillRect(10 + c * 18, 42 + r * 18, 12, 10);
  }, false);
  const calMesh = new THREE.Mesh(new THREE.BoxGeometry(22, 12, 20), new THREE.MeshBasicMaterial({ map: calTex, side: THREE.DoubleSide }));
  calMesh.position.set(66, 26, tblZ - F + 11);
  calMesh.rotation.z = -0.2;
  tableGroup.add(calMesh);

  // 小さな丸いグリーンポット
  const miniPot = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 7, 13, 14), darkTopMat);
  miniPot.rotation.x = Math.PI / 2;
  miniPot.position.set(96, 30, tblZ - F + 8.5);
  tableGroup.add(miniPot);
  const miniPlant = new THREE.Mesh(new THREE.SphereGeometry(8.5, 10, 8), leafMat);
  miniPlant.position.set(96, 30, tblZ - F + 17);
  tableGroup.add(miniPlant);

  // ミントグリーン＆白のティッシュ箱
  const tissueBox = new THREE.Mesh(new THREE.BoxGeometry(36, 18, 11), new THREE.MeshStandardMaterial({ color: 0xdcece7, roughness: 0.7, side: THREE.DoubleSide }));
  tissueBox.position.set(114, 16, tblZ - F + 7.5);
  tissueBox.rotation.z = 0.25;
  tableGroup.add(tissueBox);
  const tissueSheet = new THREE.Mesh(new THREE.BoxGeometry(10, 1.4, 8), whiteMat);
  tissueSheet.position.set(114, 16, tblZ - F + 16);
  tissueSheet.rotation.z = 0.25;
  tableGroup.add(tissueSheet);

  world.add(tableGroup);

  // 黒ダイヤキルティングのデザイナーズチェア6脚 (IMG_1476: 北2 / 南2 / 西1 / 東1)
  const makeChair = (cx, cy, yaw) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, F);
    cg.rotation.z = yaw;
    // 座面シェル (丸みのあるバケット形)
    const seat = new THREE.Mesh(new THREE.BoxGeometry(58, 56, 7), chairMat);
    seat.position.set(0, 0, 56);
    cg.add(seat);
    const seatFront = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 56, 12), chairMat);
    seatFront.rotation.z = Math.PI / 2;
    seatFront.position.set(0, 27, 55.5);
    cg.add(seatFront);
    // 包み込むカーブ背もたれ (-Y側が後ろ)
    const backCenter = new THREE.Mesh(new THREE.BoxGeometry(56, 7, 56), chairMat);
    backCenter.position.set(0, -26, 84);
    backCenter.rotation.x = 0.16;
    cg.add(backCenter);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(7, 26, 42), chairMat);
      wing.position.set(side * 27, -14, 78);
      wing.rotation.z = -side * 0.26;
      wing.rotation.x = 0.12;
      cg.add(wing);
    }
    // ハの字に広がる4本の天然オーク脚 + 黒ワイヤークロスブレース
    const legTop = [[-16, -15, 53], [16, -15, 53], [-16, 15, 53], [16, 15, 53]];
    const legBot = [[-25, -24, 0], [25, -24, 0], [-25, 24, 0], [25, 24, 0]];
    for (let i = 0; i < 4; i++) addStrut(cg, legBot[i], legTop[i], 2.5, oakMat);
    addStrut(cg, [-21, -20, 24], [21, 20, 24], 0.9, darkMetalMat);
    addStrut(cg, [21, -20, 24], [-21, 20, 24], 0.9, darkMetalMat);
    addStrut(cg, [-21, -20, 24], [-21, 20, 24], 0.85, darkMetalMat);
    addStrut(cg, [21, -20, 24], [21, 20, 24], 0.85, darkMetalMat);
    world.add(cg);
  };
  makeChair(tx - 64, ty - 84, 0);               // 北西 (南向き)
  makeChair(tx + 64, ty - 84, 0);               // 北東 (南向き)
  makeChair(tx - 64, ty + 84, Math.PI);         // 南西 (北向き)
  makeChair(tx + 64, ty + 84, Math.PI);         // 南東 (北向き)
  makeChair(tx - 158, ty, -Math.PI / 2);        // 西端 (東向き)
  makeChair(tx + 158, ty, Math.PI / 2);         // 東端 (西向き)
  solids.push({ cx: tx, cy: ty, hw: 185, hh: 112, a: 0, z0: F, z1: F + 150, open: false });

  // 5. 年表下の白い展示台 2台 (中央サンプル台 + 右側オープンデスク、IMG_1476 / IMG_1472)
  // 中央サンプル台
  const disp1 = new THREE.Group();
  disp1.position.set(-1780, -395, F);
  const d1W = 240, d1D = 68, d1H = 104;
  for (const sx of [-d1W / 2 + 4, d1W / 2 - 4]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(6, d1D - 2, d1H - 5), whiteMat);
    leg.position.set(sx, 0, (d1H - 5) / 2);
    disp1.add(leg);
  }
  const d1Top = new THREE.Mesh(new THREE.BoxGeometry(d1W, d1D, 5), whiteMat);
  d1Top.position.set(0, 0, d1H - 2.5);
  disp1.add(d1Top);
  const d1Glass = new THREE.Mesh(new THREE.BoxGeometry(d1W - 12, d1D - 10, 2.5), glassMat);
  d1Glass.position.set(0, 0, d1H + 14);
  disp1.add(d1Glass);
  // 黄色・オレンジのサンプルシート
  for (let i = 0; i < 6; i++) {
    const sm = new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xf2c249 : 0xe88b2e, roughness: 0.65, side: THREE.DoubleSide });
    const sh = new THREE.Mesh(new THREE.BoxGeometry(32, 42, 1.8), sm);
    sh.position.set(-85 + i * 34, 4, d1H + 4.5);
    sh.rotation.x = 0.16;
    disp1.add(sh);
  }
  world.add(disp1);
  solids.push({ cx: -1780, cy: -395, hw: 122, hh: 36, a: 0, z0: F, z1: F + 125, open: false });

  // 右奥の白いオープンデスク
  const disp2 = new THREE.Group();
  disp2.position.set(-1240, -392, F);
  const d2W = 240, d2D = 76, d2H = 122;
  for (const sx of [-d2W / 2 + 8, d2W / 2 - 8]) {
    const sideP = new THREE.Mesh(new THREE.BoxGeometry(12, d2D - 2, d2H - 7), whiteMat);
    sideP.position.set(sx, 0, (d2H - 7) / 2);
    disp2.add(sideP);
  }
  const d2Top = new THREE.Mesh(new THREE.BoxGeometry(d2W, d2D, 7), whiteMat);
  d2Top.position.set(0, 0, d2H - 3.5);
  disp2.add(d2Top);
  const d2Back = new THREE.Mesh(new THREE.BoxGeometry(d2W - 28, 4, d2H - 14), darkTopMat);
  d2Back.position.set(0, -d2D / 2 + 6, (d2H - 14) / 2 + 1);
  disp2.add(d2Back);
  // 天板上の白いカタログ棚・パンフレット列 + パーツカタログ(左) & 社員旅行アルバム(右)をさりげなく平置き
  const albumPickables = [];
  const catalogPickables = [];
  const hutch = new THREE.Mesh(new THREE.BoxGeometry(106, 22, 42), whiteMat);
  hutch.position.set(60, -20, d2H + 21.5);
  disp2.add(hutch);
  for (const bx of [54, 86]) {
    const bMat = new THREE.MeshStandardMaterial({ color: bx > 70 ? 0x565a60 : 0xdca452, roughness: 0.65, side: THREE.DoubleSide });
    const sh = new THREE.Mesh(new THREE.BoxGeometry(24, 34, 2.5), bMat);
    sh.position.set(bx, 12, d2H + 6.5);
    disp2.add(sh);
  }

  // 1) 左隣: 大王製作所 パーツカタログ "つなぐ" Ver.4 (A4縦・平置き・タップでWebカタログ案内)
  {
    const catW = 36, catH = 50.6, catT = 2.8;
    const catGrp = new THREE.Group();
    catGrp.position.set(-64, 8, d2H);
    catGrp.rotation.z = 0.04; // さりげなく置かれた自然な角度

    const catWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f6, roughness: 0.42, metalness: 0.02 });
    const catEdgeTex = makeCanvasTex(64, 32, (g, w, h) => {
      g.fillStyle = '#f2f1ec';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(110,115,120,0.22)';
      for (let y = 2; y < h; y += 3) g.fillRect(0, y, w, 1);
    }, false);
    const catEdgeMat = new THREE.MeshStandardMaterial({ map: catEdgeTex, roughness: 0.78, side: THREE.DoubleSide });

    const catBody = new THREE.Mesh(new THREE.BoxGeometry(catW, catH, catT), [
      catEdgeMat, catWhiteMat, catEdgeMat, catEdgeMat, catWhiteMat, catWhiteMat,
    ]);
    catBody.position.set(0, 0, catT / 2);

    // フォールバック表紙 (白地＋オレンジ大王マーク＋大王製作所＋Parts Catalogue Series "つなぐ" Ver.4)
    const catFallbackTex = makeCanvasTex(360, 506, (g, w, h) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      // 放射状のカラーパーツ装飾
      const cols = ['#2490c8', '#228b4c', '#d84226', '#ebb820', '#9640a8', '#e55890', '#606870', '#a4adb4'];
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        g.save();
        g.translate(w * 0.5, h * 0.30);
        g.rotate(ang);
        g.strokeStyle = cols[i % cols.length];
        g.lineWidth = i % 3 === 0 ? 4.5 : 2.5;
        g.beginPath();
        g.moveTo(64, 0);
        g.lineTo(155, 0);
        g.stroke();
        g.restore();
      }
      // 中央オレンジロゴマーク
      g.fillStyle = '#e8611a';
      g.beginPath();
      g.arc(w * 0.5, h * 0.29, 22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      for (const [ox, oy, r] of [[-7, -5, 4.5], [7, -4, 4], [0, 7, 5]]) {
        g.beginPath(); g.arc(w * 0.5 + ox, h * 0.29 + oy, r, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#282c30';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '600 11px "Hiragino Sans", "Yu Gothic", sans-serif';
      g.fillText('つなぐをつくる', w * 0.5, h * 0.215);
      g.font = 'bold 18px "Hiragino Sans", "Yu Gothic", sans-serif';
      g.fillText('大王製作所', w * 0.5, h * 0.365);
      g.font = '600 8px sans-serif';
      g.fillText('DAIO MANUFACTURING', w * 0.5, h * 0.39);
      g.fillStyle = '#adb2b8';
      g.font = 'bold 15px sans-serif';
      g.fillText('Parts Catalogue Series', w * 0.5, h * 0.87);
      g.font = '400 19px "Hiragino Sans", "Yu Gothic", sans-serif';
      g.fillText('“つなぐ” Ver.4', w * 0.5, h * 0.925);
    }, false);
    const catCoverMat = new THREE.MeshStandardMaterial({
      map: catFallbackTex,
      roughness: 0.32,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    new THREE.TextureLoader().load('./public/assets/catalog/parts_04_cover.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      catCoverMat.map = tex;
      catCoverMat.needsUpdate = true;
    });
    // 平置き上面: rotation.x = Math.PI で南(+Y)から北(-Y)向きに見下ろした時に正立・鏡像なし
    const catCoverPlane = new THREE.Mesh(new THREE.PlaneGeometry(catW - 0.4, catH - 0.4), catCoverMat);
    catCoverPlane.rotation.x = Math.PI;
    catCoverPlane.position.set(0, 0, catT + 0.18);

    const catHit = new THREE.Mesh(
      new THREE.BoxGeometry(catW + 10, catH + 10, catT + 14),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    catHit.position.set(0, 0, catT / 2 + 4);
    catHit.userData.partsCatalog = true;
    catalogPickables.push(catHit, catCoverPlane, catBody);

    catGrp.add(catBody, catCoverPlane, catHit);
    disp2.add(catGrp);
  }

  // 2) 右隣: 社員旅行アルバム (スタンドなし・平置き・「社員旅行」のみのさりげない布張り表紙)
  {
    const bkW = 44, bkH = 34, bkT = 4.6;
    const albumGrp = new THREE.Group();
    albumGrp.position.set(-10, 12, d2H);
    albumGrp.rotation.z = -0.05; // さりげなく平置きされた自然な角度

    const clothMat = new THREE.MeshStandardMaterial({ color: 0xe2dbcd, roughness: 0.86, metalness: 0.02 });
    const spineMat = new THREE.MeshStandardMaterial({ color: 0x5c5347, roughness: 0.82, metalness: 0.04 });
    const pageEdgeTex = makeCanvasTex(128, 48, (g, w, h) => {
      g.fillStyle = '#f5efe2';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(130,114,90,0.22)';
      for (let y = 2; y < h; y += 3) g.fillRect(0, y, w, 1);
    }, false);
    const pageBlockMat = new THREE.MeshStandardMaterial({ map: pageEdgeTex, roughness: 0.88, side: THREE.DoubleSide });

    const backCover = new THREE.Mesh(new THREE.BoxGeometry(bkW, bkH, 0.9), clothMat);
    backCover.position.set(0, 0, 0.45);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(bkW - 3.2, bkH - 2.0, bkT - 1.8), pageBlockMat);
    pages.position.set(0.8, 0, bkT / 2);
    const frontCover = new THREE.Mesh(new THREE.BoxGeometry(bkW, bkH, 0.9), clothMat);
    frontCover.position.set(0, 0, bkT - 0.45);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(5.2, bkH + 0.1, bkT + 0.1), spineMat);
    spine.position.set(-bkW / 2 + 2.6, 0, bkT / 2);

    // 表紙デザイン: さりげないリネン布地に「社員旅行」の文字のみ
    const coverTex = makeCanvasTex(512, 384, (g, w, h) => {
      g.fillStyle = '#e5dfd2';
      g.fillRect(0, 0, w, h);
      // 控えめなリネン織り目
      g.fillStyle = 'rgba(90,78,62,0.035)';
      for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
      for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
      // 左端の背表紙クロス帯
      g.fillStyle = '#5c5347';
      g.fillRect(0, 0, 58, h);
      // シンプルな「社員旅行」タイトルのみ
      g.fillStyle = '#474037';
      g.font = '600 44px "Hiragino Mincho ProN", "Yu Mincho", "Hiragino Sans", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('社員旅行', w * 0.55, h * 0.48);
    }, false);
    const coverFace = new THREE.Mesh(
      new THREE.PlaneGeometry(bkW - 0.4, bkH - 0.4),
      new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.84, metalness: 0.02, side: THREE.DoubleSide })
    );
    coverFace.rotation.x = Math.PI;
    coverFace.position.set(0, 0, bkT + 0.16);

    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bkW + 10, bkH + 10, bkT + 14),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitMesh.position.set(0, 0, bkT / 2 + 4);
    hitMesh.userData.tripAlbum = true;
    albumPickables.push(hitMesh, coverFace, frontCover);

    albumGrp.add(backCover, pages, frontCover, spine, coverFace, hitMesh);
    disp2.add(albumGrp);
  }
  world.add(disp2);
  solids.push({ cx: -1240, cy: -392, hw: 122, hh: 40, a: 0, z0: F, z1: F + 155, open: false });

  // 6. 東壁ポスター3枚 (青・白・オレンジ) + 白い展示テーブル + 下の黒バッグ (IMG_1472右)
  const p0Tex = createProceduralTexture('proc:poster0');
  const p1Tex = createProceduralTexture('proc:poster1');
  const posterDefs = [
    { y: -335, w: 126, h: 290, tex: p0Tex, color: null },
    { y: -210, w: 100, h: 290, tex: null, color: 0xf4f4f2 },
    { y: -85,  w: 126, h: 290, tex: p1Tex, color: null },
  ];
  for (const pd of posterDefs) {
    const pm = pd.tex
      ? new THREE.MeshBasicMaterial({ map: pd.tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
      : new THREE.MeshBasicMaterial({ color: pd.color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const pMesh = new THREE.Mesh(new THREE.PlaneGeometry(pd.w, pd.h), pm);
    // 東壁 x=-850 の西面(-X向き)で鏡像なく正方向表示
    pMesh.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    pMesh.position.set(-853.8, pd.y, 260);
    world.add(pMesh);
  }

  // 東壁下の白い展示デスク
  const eastDesk = new THREE.Group();
  eastDesk.position.set(-884, -260, F);
  const edW = 58, edD = 180, edH = 92;
  const edTop = new THREE.Mesh(new THREE.BoxGeometry(edW, edD, 7), whiteMat);
  edTop.position.set(0, 0, edH - 3.5);
  eastDesk.add(edTop);
  for (const sy of [-edD / 2 + 5, edD / 2 - 5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(edW - 2, 8, edH - 7), whiteMat);
    leg.position.set(0, sy, (edH - 7) / 2);
    eastDesk.add(leg);
  }
  const edShelf = new THREE.Mesh(new THREE.BoxGeometry(edW - 12, edD - 20, 4), whiteMat);
  edShelf.position.set(0, 0, 22);
  eastDesk.add(edShelf);
  // 置かれた資料 & 机下の黒いバッグ
  const doc1 = new THREE.Mesh(new THREE.BoxGeometry(32, 58, 4), new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.7, side: THREE.DoubleSide }));
  doc1.position.set(-4, -36, edH + 2.5);
  eastDesk.add(doc1);
  const doc2 = new THREE.Mesh(new THREE.BoxGeometry(30, 48, 7), darkTopMat);
  doc2.position.set(-4, 34, edH + 4.0);
  eastDesk.add(doc2);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(26, 46, 36), new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.78, side: THREE.DoubleSide }));
  bag.position.set(-6, -24, 42.5);
  eastDesk.add(bag);
  world.add(eastDesk);
  solids.push({ cx: -884, cy: -260, hw: 32, hh: 92, a: 0, z0: F, z1: F + 110, open: false });

  // 東壁南端の白柱にある細い左矢印サイン (IMG_1472右端)
  const arrowTex = makeCanvasTex(160, 48, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#1b1d20';
    g.fillRect(42, h / 2 - 4, 96, 8);
    g.beginPath();
    g.moveTo(18, h / 2); g.lineTo(48, 10); g.lineTo(48, h - 10); g.closePath();
    g.fill();
  }, false);
  const arrowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 16),
    new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  );
  arrowMesh.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  arrowMesh.position.set(-853.8, 42, 340);
  world.add(arrowMesh);

  // 7. 黒いダクトレール＋スポットライト、ダウンライト、煙感知器、天井エアコン、天井白ボックス (IMG_1476 / IMG_1472)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4, side: THREE.DoubleSide });
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xe6e4df, roughness: 0.45, metalness: 0.25, side: THREE.DoubleSide });

  // 北側年表壁用の黒ダクトレール & スポットライト7灯
  const railNorth = new THREE.Mesh(new THREE.BoxGeometry(1320, 6, 5), darkMetalMat);
  railNorth.position.set(-1680, -315, 488);
  world.add(railNorth);
  for (let i = 0; i < 7; i++) {
    const sx = -2260 + i * 195;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 16, 8), darkMetalMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(sx, -315, 478);
    world.add(stem);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 5.2, 18, 12), darkMetalMat);
    head.rotation.x = Math.PI * 0.26; // 北の年表壁(-Y)へ斜め照射
    head.position.set(sx, -320, 466);
    world.add(head);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 1.5, 12), bulbMat);
    lens.rotation.x = Math.PI * 0.26;
    lens.position.set(sx, -326, 460);
    world.add(lens);
  }

  // 東側ポスター壁用の下がり天井ビーム & 黒スポット3灯 (天井z=500との共面回避)
  const eastSoffit = new THREE.Mesh(new THREE.BoxGeometry(210, 386, 13), charWallMat);
  eastSoffit.position.set(-960, -245, 492);
  world.add(eastSoffit);
  const railEast = new THREE.Mesh(new THREE.BoxGeometry(6, 330, 5), darkMetalMat);
  railEast.position.set(-985, -245, 482.5);
  world.add(railEast);
  const eastSpotDir = new THREE.Vector3(-0.55, 0, 0.84).normalize();
  const eastSpotQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eastSpotDir);
  for (const sy of [-350, -240, -130]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(6, 5, 17, 12), darkMetalMat);
    head.quaternion.copy(eastSpotQuat);
    head.position.set(-978, sy, 469);
    world.add(head);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 1.5, 12), bulbMat);
    lens.quaternion.copy(eastSpotQuat);
    lens.position.set(-978 - eastSpotDir.x * 8.6, sy, 469 - eastSpotDir.z * 8.6);
    world.add(lens);
  }

  // 北東天井カセットエアコン (IMG_1476右端 / IMG_1472右奥)
  const mAc = new THREE.Mesh(new THREE.BoxGeometry(150, 150, 6), whiteMat);
  mAc.position.set(-1160, -250, 495.5);
  world.add(mAc);
  const mAcIn = new THREE.Mesh(new THREE.BoxGeometry(108, 108, 6), new THREE.MeshStandardMaterial({ color: 0xd0cec9, roughness: 0.5, side: THREE.DoubleSide }));
  mAcIn.position.set(-1160, -250, 494.0);
  world.add(mAcIn);

  // 手前天井の白い吊り下げボックス + 4隅ステー (IMG_1472中央手前)
  const ceilBox = new THREE.Mesh(new THREE.BoxGeometry(88, 128, 10), whiteMat);
  ceilBox.position.set(-1780, 130, 485);
  world.add(ceilBox);
  for (const [bx, by] of [[-46, -60], [46, -60], [-46, 60], [46, 60]]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 13, 8), whiteMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(-1780 + bx, 130 + by, 492);
    world.add(rod);
  }

  // 天井中央の丸い火災報知器 (IMG_1472)
  const mDet = new THREE.Mesh(new THREE.CylinderGeometry(14, 15, 6, 20), whiteMat);
  mDet.rotation.x = Math.PI / 2;
  mDet.position.set(-1780, 10, 495.5);
  world.add(mDet);

  // 埋め込みダウンライト 8灯 (天井z=500との共面回避)
  const mDlRing = new THREE.CylinderGeometry(11, 11, 2, 18);
  const mDlBulb = new THREE.CylinderGeometry(7.8, 7.8, 2.6, 18);
  const mDownlights = [
    [-2380, -80], [-2120, -10], [-1860, -10], [-1520, -10],
    [-2120, -170], [-1520, -170], [-1260, -10], [-1080, -110],
  ];
  for (const [lx, ly] of mDownlights) {
    const r = new THREE.Mesh(mDlRing, ringMat);
    r.rotation.x = Math.PI / 2;
    r.position.set(lx, ly, 498.2);
    world.add(r);
    const b = new THREE.Mesh(mDlBulb, bulbMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(lx, ly, 497.2);
    world.add(b);
  }

  // 年表壁・テーブル・ポスター壁を照らす暖かいスポット照明（メートル単位の距離に修正し1灯に統合）
  const lMuseum = new THREE.PointLight(0xffe6b8, 4.5, 14, 1.4);
  lMuseum.position.set(-1520, -280, 415);
  world.add(lMuseum);

  return { albumPickables, catalogPickables };
}

function build2FDrawerRoomDetails(world, solids) {
  // 2F引き出し室(IMG_1580 / IMG_1581 / IMG_1478再現):
  // 打ちっぱなしコンクリート壁・天井、入口脇の木製カウンター、デスク、PC、電子はかり＆ボウル、
  // デスクライト、卓上カレンダー、白フレーム＋黄緑メッシュの椅子、壁面掲示・操作盤
  const F = 50; // 15 Floor 上面

  const makeConcreteTex = (repX = 1, repY = 1) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#75726b';
    ctx.fillRect(0, 0, 512, 512);
    // 打ちっぱなし特有の細かなムラ・気泡・骨材感
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 1 + Math.random() * 8;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(55,53,48,0.08)' : i % 3 === 1 ? 'rgba(165,160,150,0.06)' : 'rgba(92,88,80,0.07)';
      ctx.fillRect(x, y, r, r * (0.4 + Math.random() * 0.8));
    }
    // 縦の型枠目地 (パネル継ぎ目)
    ctx.strokeStyle = 'rgba(42,40,36,0.42)';
    ctx.lineWidth = 3;
    for (const sx of [0, 256]) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, 512);
      ctx.stroke();
    }
    // 横の型枠継ぎ目
    ctx.strokeStyle = 'rgba(42,40,36,0.28)';
    ctx.lineWidth = 2;
    for (const sy of [0, 256]) {
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(512, sy);
      ctx.stroke();
    }
    // Pコン跡 (丸いセパレーター穴)
    for (const px of [44, 212, 300, 468]) {
      for (const py of [58, 198, 314, 454]) {
        ctx.fillStyle = 'rgba(38,36,33,0.68)';
        ctx.beginPath();
        ctx.arc(px, py, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(185,180,170,0.26)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    return t;
  };

  const concreteWallMat = new THREE.MeshStandardMaterial({
    map: makeConcreteTex(2.2, 1.5),
    roughness: 0.90,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const concreteWideMat = new THREE.MeshStandardMaterial({
    map: makeConcreteTex(4.8, 1.5),
    roughness: 0.90,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const concreteEastMat = new THREE.MeshStandardMaterial({
    map: makeConcreteTex(3.6, 1.5),
    roughness: 0.90,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const concreteCeilMat = new THREE.MeshStandardMaterial({
    map: makeConcreteTex(7.5, 5.2),
    color: 0xbcbab2,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const concreteJambMat = new THREE.MeshStandardMaterial({
    map: makeConcreteTex(0.6, 1.5),
    color: 0xc2c0b8,
    roughness: 0.90,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });

  // 1. 引き出し室内のコンクリート壁・天井 (廊下側のクリーム壁 y=650 は変更しない)
  // デスク背面 (19 黒壁白壁の室内側 y=750)
  const northEastWall = new THREE.Mesh(new THREE.PlaneGeometry(651, 450), concreteWallMat);
  northEastWall.rotation.x = Math.PI / 2;
  northEastWall.position.set(-1525 + 651 / 2, 751.2, 275);
  world.add(northEastWall);

  // 東壁 (18 黒壁白壁の室内側 x=-874)
  const eastWall = new THREE.Mesh(new THREE.PlaneGeometry(1100, 450), concreteEastMat);
  eastWall.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  eastWall.position.set(-875.2, 750 + 550, 275);
  world.add(eastWall);

  // 東壁奥(左のグレー壁の奥)のクリーム色の壁 (黒壁白壁 x:-874..-724, y:2400..2676) をマット黒に変更
  const eastBackBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1e2024,
    roughness: 0.93,
    metalness: 0.03,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const eastBackBlackWest = new THREE.Mesh(new THREE.PlaneGeometry(156, 450), eastBackBlackMat);
  eastBackBlackWest.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  eastBackBlackWest.position.set(-875.8, 2398.5 + 78, 275);
  world.add(eastBackBlackWest);

  const eastBackBlackNorth = new THREE.Mesh(new THREE.PlaneGeometry(155, 450), eastBackBlackMat);
  eastBackBlackNorth.rotation.x = Math.PI / 2;
  eastBackBlackNorth.position.set(-875.8 + 77.5, 2398.5, 275);
  world.add(eastBackBlackNorth);

  // 東壁(18 黒壁白壁)の南端の白い小口面 (y=1850) もマット黒に
  const eastGapEdgeBlack = new THREE.Mesh(new THREE.PlaneGeometry(155, 450), eastBackBlackMat);
  eastGapEdgeBlack.rotation.x = Math.PI / 2;
  eastGapEdgeBlack.position.set(-875.8 + 77.5, 1850.8, 275);
  world.add(eastGapEdgeBlack);

  // 引き出し室奥の白い壁(南壁 y=2550 黒壁白壁)と茶色い壁2(西壁 x=-3445)の室内側をマット黒に (IMG_1591 / 612321930 実物準拠)
  // ※南側の壁2(y=2540..2560)は北向きback面が非表示のため奥の白い黒壁白壁が見えている。引き出し背板(y=2548.5)の後ろ y=2549.0 に配置して干渉も回避
  const southWallBlack = new THREE.Mesh(new THREE.PlaneGeometry(2565, 450), eastBackBlackMat);
  southWallBlack.rotation.x = Math.PI / 2;
  southWallBlack.position.set(-3445.0 + 1282.5, 2549.0, 275);
  world.add(southWallBlack);

  const westWallBlack = new THREE.Mesh(new THREE.PlaneGeometry(1795, 450), eastBackBlackMat);
  westWallBlack.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  westWallBlack.position.set(-3443.8, 755.5 + 897.5, 275);
  world.add(westWallBlack);

  // 北西壁 (33 壁2 の室内側 y=755)
  const northWestWall = new THREE.Mesh(new THREE.PlaneGeometry(1500, 450), concreteWideMat);
  northWestWall.rotation.x = Math.PI / 2;
  northWestWall.position.set(-3500 + 750, 756.2, 275);
  world.add(northWestWall);

  // 入口開口部の内側額縁 (コンクリート打ちっぱなし見込み)
  const jambL = new THREE.Mesh(new THREE.PlaneGeometry(102, 450), concreteJambMat);
  jambL.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  jambL.position.set(-1526.2, 700.5, 275);
  world.add(jambL);

  const jambR = new THREE.Mesh(new THREE.PlaneGeometry(102, 450), concreteJambMat);
  jambR.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  jambR.position.set(-1998.8, 700.5, 275);
  world.add(jambR);

  const doorHeader = new THREE.Mesh(new THREE.PlaneGeometry(475, 102), concreteJambMat);
  doorHeader.position.set(-1762.5, 700.5, 498.8);
  world.add(doorHeader);

  // コンクリート打ちっぱなし天井 (トラックレール照明より上の z=499.2)
  const roomCeil = new THREE.Mesh(new THREE.PlaneGeometry(2626, 1800), concreteCeilMat);
  roomCeil.position.set(-3500 + 1313, 750 + 900, 499.2);
  world.add(roomCeil);

  // 2. 壁面の掲示表・操作盤・インターホン (IMG_1580 左上)
  const posterCanvas = document.createElement('canvas');
  posterCanvas.width = 256;
  posterCanvas.height = 320;
  const pctx = posterCanvas.getContext('2d');
  pctx.fillStyle = '#f2efe6';
  pctx.fillRect(0, 0, 256, 320);
  pctx.strokeStyle = '#6d6960';
  pctx.lineWidth = 4;
  pctx.strokeRect(4, 4, 248, 312);
  pctx.fillStyle = '#333';
  pctx.fillRect(18, 18, 110, 14);
  pctx.fillStyle = '#f0cf35';
  pctx.fillRect(18, 46, 104, 44);
  pctx.fillStyle = '#df6822';
  pctx.fillRect(134, 46, 104, 44);
  pctx.fillStyle = '#2d68a8';
  pctx.fillRect(18, 100, 104, 34);
  pctx.fillStyle = '#b93628';
  pctx.fillRect(134, 100, 104, 34);
  for (let i = 0; i < 6; i++) {
    pctx.fillStyle = i % 2 === 0 ? '#a82e24' : '#4a4a4c';
    pctx.fillRect(24, 156 + i * 24, 26, 14);
    pctx.fillStyle = '#6c6c6e';
    pctx.fillRect(62, 159 + i * 24, 162, 7);
  }
  const posterTex = new THREE.CanvasTexture(posterCanvas);
  posterTex.colorSpace = THREE.SRGBColorSpace;
  const wallPoster = new THREE.Mesh(
    new THREE.PlaneGeometry(58, 70),
    new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.72, side: THREE.DoubleSide })
  );
  wallPoster.rotation.x = Math.PI / 2;
  wallPoster.position.set(-1445, 752.4, 376);
  world.add(wallPoster);

  const whitePanelMat = new THREE.MeshStandardMaterial({ color: 0xeae8e1, roughness: 0.45, metalness: 0.05 });
  // サーモスタット / コントローラー (デスク1.5倍化に合わせて上方へ移動)
  const ctrlBox = new THREE.Mesh(new THREE.BoxGeometry(34, 4, 34), whitePanelMat);
  ctrlBox.position.set(-1445, 753.2, 309);
  world.add(ctrlBox);
  const ctrlScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 14),
    new THREE.MeshStandardMaterial({ color: 0x3b4844, roughness: 0.35 })
  );
  ctrlScreen.rotation.x = Math.PI / 2;
  ctrlScreen.position.set(-1445, 755.5, 311);
  world.add(ctrlScreen);

  // 下段の白いスイッチ/インターホン盤 (上方へ移動)
  const interBox = new THREE.Mesh(new THREE.BoxGeometry(36, 3.6, 30), whitePanelMat);
  interBox.position.set(-1445, 753.0, 269);
  world.add(interBox);
  const interGrid = new THREE.Mesh(
    new THREE.BoxGeometry(24, 1.0, 18),
    new THREE.MeshStandardMaterial({ color: 0xd5d2cb, roughness: 0.5 })
  );
  interGrid.position.set(-1445, 755.0, 269);
  world.add(interGrid);

  // 共通マテリアル
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.58, metalness: 0.06 });
  const counterWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b472f, roughness: 0.62, metalness: 0.05 });
  const whiteFrameMat = new THREE.MeshStandardMaterial({ color: 0xeeece6, roughness: 0.42, metalness: 0.04 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.25, metalness: 0.85 });
  const blackPlasticMat = new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.42, metalness: 0.18 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xbac0c6, roughness: 0.30, metalness: 0.72 });

  // 3. 入口東脇の木製カウンター (x=-1525..-1430, y=754..874, z=50..165)
  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(92, 116, 110), counterWoodMat);
  counterBody.position.set(-1478, 813, F + 55);
  world.add(counterBody);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(96, 122, 6), darkWoodMat);
  counterTop.position.set(-1477, 814, F + 113);
  world.add(counterTop);
  // カウンター上の白い資料・パンフレット束
  const sheetStack = new THREE.Mesh(
    new THREE.BoxGeometry(62, 54, 4),
    new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.75 })
  );
  sheetStack.position.set(-1476, 804, F + 118);
  sheetStack.rotation.z = 0.06;
  world.add(sheetStack);
  solids.push({ cx: -1477, cy: 814, hw: 48, hh: 61, a: 0, z0: F, z1: F + 120, open: false });

  // 4. PC＆計量デスク (1.5倍サイズ・右側の東壁 x=-876 まで広げて配置)
  const deskScale = 1.5;
  const deskOriginX = -1428;
  const deskOriginY = 754;
  const deskGroup = new THREE.Group();
  deskGroup.position.set(deskOriginX, deskOriginY, F);
  deskGroup.scale.set(deskScale, deskScale, deskScale);
  world.add(deskGroup);

  const deskW = 368; // 1.5倍で 552 → x:-1428..-876 (東壁 -875.2 にぴったり収容)
  const deskCX = deskW / 2; // 184
  const deskD = 92;  // 1.5倍で 138 → y:754..892
  const deskCY = deskD / 2; // 46
  const deskTopZ = 76; // 1.5倍で 114 → z:50..164

  // 天板 (ダークブラウン木目)
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(deskW, deskD, 5), darkWoodMat);
  deskTop.position.set(deskCX, deskCY, deskTopZ - 2.5);
  deskGroup.add(deskTop);
  // 白い幕板 / 前枠
  const deskApron = new THREE.Mesh(new THREE.BoxGeometry(deskW - 4, 8, 11), whiteFrameMat);
  deskApron.position.set(deskCX, deskCY + deskD / 2 - 6, deskTopZ - 10.5);
  deskGroup.add(deskApron);
  // 背面パネル
  const deskBack = new THREE.Mesh(new THREE.BoxGeometry(deskW - 6, 4, 68), whiteFrameMat);
  deskBack.position.set(deskCX, 2, 34);
  deskGroup.add(deskBack);

  // 左右3段袖引き出し (白い側板フレーム + こげ茶前面 + シルバーアーチ取っ手)
  const makePedestal = (px) => {
    const pw = 88, pd = 82, ph = 69;
    const body = new THREE.Mesh(new THREE.BoxGeometry(pw, pd, ph), whiteFrameMat);
    body.position.set(px, deskCY - 2, ph / 2);
    deskGroup.add(body);
    for (let i = 0; i < 3; i++) {
      const dz = 12 + i * 22.5;
      const front = new THREE.Mesh(new THREE.BoxGeometry(pw - 6, 3.2, 20), darkWoodMat);
      front.position.set(px, deskCY + pd / 2 - 0.5, dz);
      deskGroup.add(front);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 22, 10), chromeMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(px, deskCY + pd / 2 + 3.0, dz + 2);
      deskGroup.add(handle);
      for (const hx of [-8.5, 8.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.2, 1.8), chromeMat);
        post.position.set(px + hx, deskCY + pd / 2 + 1.5, dz + 2);
        deskGroup.add(post);
      }
    }
  };
  makePedestal(48);
  makePedestal(deskW - 48);
  solids.push({
    cx: deskOriginX + (deskW * deskScale) / 2,
    cy: deskOriginY + (deskD * deskScale) / 2,
    hw: (deskW * deskScale) / 2,
    hh: (deskD * deskScale) / 2,
    a: 0,
    z0: F,
    z1: F + deskTopZ * deskScale + 4,
    open: false,
  });

  // 5. 電子カウンティングはかり & クリーム色ボウル (デスク左側、IMG_1580 / IMG_1581)
  const scaleX = 68;
  const scaleBase = new THREE.Mesh(new THREE.BoxGeometry(118, 70, 22), blackPlasticMat);
  scaleBase.position.set(scaleX, 42, deskTopZ + 11);
  deskGroup.add(scaleBase);
  // 傾斜コンソール画面 (シアン液晶 + テンキー)
  const scCanvas = document.createElement('canvas');
  scCanvas.width = 256;
  scCanvas.height = 128;
  const sctx = scCanvas.getContext('2d');
  sctx.fillStyle = '#191b1f';
  sctx.fillRect(0, 0, 256, 128);
  // 液晶パネル
  const lgrad = sctx.createLinearGradient(0, 12, 0, 96);
  lgrad.addColorStop(0, '#55d8ce');
  lgrad.addColorStop(1, '#268984');
  sctx.fillStyle = lgrad;
  sctx.fillRect(14, 14, 118, 78);
  sctx.fillStyle = '#0c2c2b';
  sctx.font = 'bold 28px monospace';
  sctx.fillText('0.00', 46, 58);
  sctx.fillStyle = '#e7cf3c';
  sctx.fillRect(18, 72, 24, 12);
  // テンキー
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      sctx.fillStyle = (r === 3 && c === 3) ? '#e88b26' : '#dddad2';
      sctx.beginPath();
      sctx.arc(158 + c * 22, 26 + r * 20, 6.8, 0, Math.PI * 2);
      sctx.fill();
    }
  }
  for (let c = 0; c < 11; c++) {
    sctx.fillStyle = '#8b9098';
    sctx.fillRect(16 + c * 20, 102, 14, 14);
  }
  const scaleTex = new THREE.CanvasTexture(scCanvas);
  scaleTex.colorSpace = THREE.SRGBColorSpace;
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(74, 34, 6), blackPlasticMat);
  consoleBox.rotation.x = -0.78;
  consoleBox.position.set(scaleX - 18, 80, deskTopZ + 18);
  deskGroup.add(consoleBox);
  const consoleFace = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 30),
    new THREE.MeshBasicMaterial({ map: scaleTex })
  );
  consoleFace.rotation.x = Math.PI / 2 - 0.78;
  consoleFace.position.set(scaleX - 18, 82.2, deskTopZ + 20.2);
  deskGroup.add(consoleFace);

  // ステンレストレイ
  const platter = new THREE.Mesh(new THREE.BoxGeometry(78, 60, 2.5), silverMat);
  platter.position.set(scaleX + 8, 42, deskTopZ + 23.2);
  deskGroup.add(platter);

  // クリーム色の計量ボウル (LatheGeometry)
  const bowlPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(14, 0),
    new THREE.Vector2(17, 5),
    new THREE.Vector2(24, 14),
    new THREE.Vector2(26, 20),
    new THREE.Vector2(24.5, 20),
    new THREE.Vector2(22.4, 14),
    new THREE.Vector2(15.6, 5),
    new THREE.Vector2(12.5, 1.5),
    new THREE.Vector2(0, 1.5),
  ];
  const bowl = new THREE.Mesh(
    new THREE.LatheGeometry(bowlPts, 28),
    new THREE.MeshStandardMaterial({ color: 0xeae2c2, roughness: 0.36, metalness: 0.04, side: THREE.DoubleSide })
  );
  bowl.rotation.x = Math.PI / 2;
  bowl.position.set(scaleX + 12, 42, deskTopZ + 24.4);
  deskGroup.add(bowl);

  // 透明計量カップ
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 9.2, 20, 20, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.42, roughness: 0.14, side: THREE.DoubleSide })
  );
  cup.rotation.x = Math.PI / 2;
  cup.position.set(scaleX - 24, 28, deskTopZ + 34.4);
  deskGroup.add(cup);

  // 6. コードレス子機・白いモニター台・PCモニター・キーボード・マウス
  const phoneX = 140;
  const phoneBase = new THREE.Mesh(new THREE.BoxGeometry(16, 16, 8), blackPlasticMat);
  phoneBase.position.set(phoneX, 30, deskTopZ + 4);
  deskGroup.add(phoneBase);
  const handset = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 28), blackPlasticMat);
  handset.position.set(phoneX, 30, deskTopZ + 18);
  deskGroup.add(handset);

  // 白いモニター台 (コの字シェルフ)
  const riserX = 212;
  const riserY = 28;
  const riserTop = new THREE.Mesh(new THREE.BoxGeometry(114, 38, 2.8), whiteFrameMat);
  riserTop.position.set(riserX, riserY, deskTopZ + 18);
  deskGroup.add(riserTop);
  for (const lx of [-55.5, 55.5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 38, 18), whiteFrameMat);
    leg.position.set(riserX + lx, riserY, deskTopZ + 9);
    deskGroup.add(leg);
  }

  // PCモニター (黒ベゼル + 楕円スタンド)
  const monBase = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 2.2, 24), blackPlasticMat);
  monBase.rotation.x = Math.PI / 2;
  monBase.scale.set(1.2, 1, 0.75);
  monBase.position.set(riserX, riserY, deskTopZ + 20.5);
  deskGroup.add(monBase);
  const monNeck = new THREE.Mesh(new THREE.BoxGeometry(9, 4, 16), blackPlasticMat);
  monNeck.position.set(riserX, riserY - 4, deskTopZ + 28);
  deskGroup.add(monNeck);
  const monBezel = new THREE.Mesh(new THREE.BoxGeometry(96, 4.2, 56), blackPlasticMat);
  monBezel.position.set(riserX, riserY - 1, deskTopZ + 56);
  deskGroup.add(monBezel);
  const monScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 50),
    new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.16, metalness: 0.35 })
  );
  monScreen.rotation.x = Math.PI / 2;
  monScreen.position.set(riserX, riserY + 1.3, deskTopZ + 56);
  deskGroup.add(monScreen);

  // キーボード
  const kbCanvas = document.createElement('canvas');
  kbCanvas.width = 256;
  kbCanvas.height = 96;
  const kctx = kbCanvas.getContext('2d');
  kctx.fillStyle = '#181a1d';
  kctx.fillRect(0, 0, 256, 96);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 15; c++) {
      kctx.fillStyle = '#2b2f35';
      kctx.fillRect(8 + c * 16, 10 + r * 15, 13, 12);
    }
  }
  const kbTex = new THREE.CanvasTexture(kbCanvas);
  kbTex.colorSpace = THREE.SRGBColorSpace;
  const keyboard = new THREE.Mesh(
    new THREE.BoxGeometry(72, 24, 2.2),
    [blackPlasticMat, blackPlasticMat, blackPlasticMat, blackPlasticMat, new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.5 }), blackPlasticMat]
  );
  keyboard.position.set(riserX - 4, 68, deskTopZ + 1.1);
  deskGroup.add(keyboard);

  // マウス
  const mouse = new THREE.Mesh(new THREE.SphereGeometry(5.6, 14, 10), blackPlasticMat);
  mouse.scale.set(0.85, 1.35, 0.52);
  mouse.position.set(riserX + 56, 70, deskTopZ + 1.6);
  deskGroup.add(mouse);

  // 白い電源タップ
  const powerStrip = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 5.5), whiteFrameMat);
  powerStrip.position.set(288, 26, deskTopZ + 2.8);
  deskGroup.add(powerStrip);

  // 7. 黒いアーム式デスクライト (右奥)
  const lampX = 326, lampY = 18;
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 4, 18), blackPlasticMat);
  lampBase.rotation.x = Math.PI / 2;
  lampBase.position.set(lampX, lampY, deskTopZ + 2);
  deskGroup.add(lampBase);
  const lampArm1 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 42, 10), silverMat);
  lampArm1.position.set(lampX - 4, lampY + 3, deskTopZ + 23);
  lampArm1.rotation.set(Math.PI / 2 - 0.12, 0, -0.22);
  deskGroup.add(lampArm1);
  const lampArm2 = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 36, 10), blackPlasticMat);
  lampArm2.position.set(lampX - 10, lampY + 12, deskTopZ + 52);
  lampArm2.rotation.set(Math.PI / 2 + 0.35, 0, 0.32);
  deskGroup.add(lampArm2);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 11, 18, 16), blackPlasticMat);
  lampShade.position.set(lampX - 14, lampY + 20, deskTopZ + 66);
  lampShade.rotation.set(0.7, 0, -0.35);
  deskGroup.add(lampShade);

  // 8. 卓上カレンダー (右端)
  const calCanvas = document.createElement('canvas');
  calCanvas.width = 160;
  calCanvas.height = 128;
  const cctx = calCanvas.getContext('2d');
  cctx.fillStyle = '#faf8f2';
  cctx.fillRect(0, 0, 160, 128);
  cctx.fillStyle = '#d05044';
  cctx.fillRect(10, 10, 32, 14);
  cctx.fillStyle = '#687480';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 7; c++) {
      cctx.fillStyle = c === 0 ? '#cc5448' : c === 6 ? '#3f76a8' : '#555';
      cctx.fillRect(14 + c * 20, 36 + r * 16, 12, 8);
    }
  }
  const calTex = new THREE.CanvasTexture(calCanvas);
  calTex.colorSpace = THREE.SRGBColorSpace;
  const calFront = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 28),
    new THREE.MeshStandardMaterial({ map: calTex, roughness: 0.72, side: THREE.DoubleSide })
  );
  calFront.position.set(328, 62, deskTopZ + 12);
  calFront.rotation.set(Math.PI / 2 - 0.25, 0, -0.38);
  deskGroup.add(calFront);
  const calBack = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 28),
    new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: 0.78, side: THREE.DoubleSide })
  );
  calBack.position.set(324, 54, deskTopZ + 12);
  calBack.rotation.set(Math.PI / 2 + 0.25, 0, -0.38);
  deskGroup.add(calBack);

  // 9. 白フレーム＋黄緑メッシュのオフィスチェア (1.5倍サイズ・右側のPC正面へシフト)
  const chairGroup = new THREE.Group();
  const limeMeshMat = new THREE.MeshStandardMaterial({ color: 0xaab446, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
  // 5本脚キャスター
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(5, 36, 4.5), whiteFrameMat);
    leg.position.set(Math.sin(a) * 18, Math.cos(a) * 18, 9);
    leg.rotation.z = -a;
    chairGroup.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 3.2, 12), blackPlasticMat);
    wheel.position.set(Math.sin(a) * 34, Math.cos(a) * 34, 4.2);
    wheel.rotation.z = a;
    chairGroup.add(wheel);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, 36, 14), chromeMat);
  stem.rotation.x = Math.PI / 2;
  stem.position.set(0, 0, 27);
  chairGroup.add(stem);
  // 座面 (黄緑クッション + 白シェル)
  const seatShell = new THREE.Mesh(new THREE.BoxGeometry(54, 52, 5.5), whiteFrameMat);
  seatShell.position.set(0, 0, 46);
  chairGroup.add(seatShell);
  const seatPad = new THREE.Mesh(new THREE.BoxGeometry(49, 47, 5), limeMeshMat);
  seatPad.position.set(0, -1, 50.5);
  chairGroup.add(seatPad);
  // 白い背面シェル枠 + 黄緑メッシュ背もたれ (+Y側=椅子後ろ)
  const backFrameL = new THREE.Mesh(new THREE.BoxGeometry(6, 7, 58), whiteFrameMat);
  backFrameL.position.set(-25, 24, 78);
  backFrameL.rotation.x = -0.14;
  chairGroup.add(backFrameL);
  const backFrameR = new THREE.Mesh(new THREE.BoxGeometry(6, 7, 58), whiteFrameMat);
  backFrameR.position.set(25, 24, 78);
  backFrameR.rotation.x = -0.14;
  chairGroup.add(backFrameR);
  const backTopBar = new THREE.Mesh(new THREE.BoxGeometry(56, 7, 7), whiteFrameMat);
  backTopBar.position.set(0, 28, 105);
  chairGroup.add(backTopBar);
  const backMesh = new THREE.Mesh(new THREE.BoxGeometry(45, 3.2, 50), limeMeshMat);
  backMesh.position.set(0, 24.2, 78);
  backMesh.rotation.x = -0.14;
  chairGroup.add(backMesh);
  // 椅子のアーム
  for (const ax of [-26, 26]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(4.5, 28, 4.5), whiteFrameMat);
    arm.position.set(ax, 10, 66);
    chairGroup.add(arm);
    const armPost = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 20), whiteFrameMat);
    armPost.position.set(ax, 20, 56);
    chairGroup.add(armPost);
  }
  chairGroup.scale.set(deskScale, deskScale, deskScale);
  chairGroup.position.set(-1115, 954, F);
  chairGroup.rotation.z = 0.28; // 自然に少し斜め向き
  world.add(chairGroup);

  // デスク手元を照らす暖かい補助光（Three.jsワールド単位=メートル指定）
  const deskLight = new THREE.PointLight(0xffe9c2, 2.2, 6.5, 1.5);
  deskLight.position.set(-1140, 840, 290);
  world.add(deskLight);

  // 10. 2F 吹き抜け木目壁 (x=-712, y=1721, z=322, +X向き) 鏡面クローム切り文字「LIBRARY」ロゴサイン
  {
    const logoW = 148, logoH = 38;
    const logoY = 1721, logoZ = 322;
    const makeLibraryTex = (mode) => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      const letters = ['L', 'I', 'B', 'R', 'A', 'R', 'Y'];
      const xs = [112, 240, 372, 504, 642, 774, 902];
      const baseY = 186;
      ctx.font = '500 132px "Times New Roman", Georgia, "Yu Mincho", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      if (mode === 'shadow') {
        ctx.fillStyle = 'rgba(18, 10, 6, 0.52)';
        ctx.filter = 'blur(4px)';
        for (let i = 0; i < letters.length; i++) ctx.fillText(letters[i], xs[i], baseY);
        ctx.fillRect(62, baseY - 2, 892, 12);
      } else if (mode === 'depth') {
        ctx.fillStyle = '#3c4046';
        for (let i = 0; i < letters.length; i++) ctx.fillText(letters[i], xs[i], baseY);
        ctx.fillRect(62, baseY - 3, 892, 11);
      } else {
        // 鏡面クロームのリアルな縦反射グラデーション (上:明るめシルバー / 中央:ダーク水平線 / 下:暖色反射)
        const grad = ctx.createLinearGradient(0, baseY - 108, 0, baseY + 12);
        grad.addColorStop(0.0, '#ffffff');
        grad.addColorStop(0.22, '#dce2e8');
        grad.addColorStop(0.46, '#9098a2');
        grad.addColorStop(0.56, '#f6f8fa');
        grad.addColorStop(0.76, '#6a5b50');
        grad.addColorStop(0.92, '#ebeef2');
        grad.addColorStop(1.0, '#ffffff');
        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < letters.length; i++) {
          ctx.fillText(letters[i], xs[i], baseY);
          ctx.strokeText(letters[i], xs[i], baseY);
        }
        // 全文字を下端で繋ぐクローム横バー
        const barGrad = ctx.createLinearGradient(0, baseY - 3, 0, baseY + 9);
        barGrad.addColorStop(0, '#ffffff');
        barGrad.addColorStop(0.45, '#cfd6dc');
        barGrad.addColorStop(0.75, '#7c7670');
        barGrad.addColorStop(1, '#f4f6f8');
        ctx.fillStyle = barGrad;
        ctx.fillRect(62, baseY - 3, 892, 11);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    };

    const addLogoPlane = (xPos, yOff, zOff, mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(logoW, logoH), mat);
      // 西壁 x=-712 の東向き (+X): Lが左(+Y側)、Yが右(-Y側)で正立表示
      m.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
      m.position.set(xPos, logoY + yOff, logoZ + zOff);
      world.add(m);
      return m;
    };
    // 1) 木目壁に落ちる立体ドロップシャドウ
    addLogoPlane(-711.1, -1.0, -1.2, new THREE.MeshBasicMaterial({
      map: makeLibraryTex('shadow'),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    // 2) 切り文字の金属側面・厚みレイヤー
    addLogoPlane(-710.1, -0.3, -0.3, new THREE.MeshStandardMaterial({
      map: makeLibraryTex('depth'),
      transparent: true,
      alphaTest: 0.2,
      roughness: 0.35,
      metalness: 0.75,
      side: THREE.DoubleSide,
    }));
    // 3) 表面の鏡面クローム切り文字
    addLogoPlane(-708.9, 0, 0, new THREE.MeshStandardMaterial({
      map: makeLibraryTex('front'),
      transparent: true,
      alphaTest: 0.2,
      roughness: 0.16,
      metalness: 0.88,
      emissive: 0x2a2e34,
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    }));
    // 4) 実寸立体のクローム下端連結バー
    const libBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, logoW * (892 / 1024), 1.8), chromeMat);
    libBar.position.set(-710.0, logoY, logoZ - 8.8);
    world.add(libBar);
  }
}

/* ------------------------------------------------------------------ 螺旋階段 手すり・両端の白い段差・円形水盤台座 (IMG_0335 / IMG_0600 / 20.jpeg / 612321759 再現) */
function createMosaicTileTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  // 淡いグレー目地
  ctx.fillStyle = '#aeb6bf';
  ctx.fillRect(0, 0, size, size);
  const cols = 16, rows = 8;
  const tw = size / cols, th = size / rows;
  const gap = 3;
  // シード固定擬似乱数でガラスモザイクの繊細な濃淡を再現
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const v = rand();
      const base = Math.round(78 + v * 72);
      const bShift = Math.round(10 + rand() * 18);
      ctx.fillStyle = `rgb(${base}, ${Math.min(255, base + 6)}, ${Math.min(255, base + bShift)})`;
      ctx.fillRect(col * tw + gap, r * th + gap, tw - gap * 2, th - gap * 2);
      // ガラス質のハイライト光沢
      const g = ctx.createLinearGradient(col * tw, r * th, col * tw + tw, r * th + th);
      g.addColorStop(0, 'rgba(255,255,255,0.28)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.04)');
      g.addColorStop(1, 'rgba(15,28,42,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(col * tw + gap, r * th + gap, tw - gap * 2, th - gap * 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPoolWaterTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2;
  // 中央が明るく澄んだアクアブルーのグラデーション
  const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.52);
  bg.addColorStop(0, '#9cf0ff');
  bg.addColorStop(0.42, '#4cc4ff');
  bg.addColorStop(0.82, '#228ce0');
  bg.addColorStop(1, '#125c9e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  // 繊細な波紋・コースティクス
  ctx.strokeStyle = 'rgba(215, 248, 255, 0.24)';
  for (let i = 1; i <= 7; i++) {
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.arc(cx - 28, cy + 16, i * 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  let seed = 4242;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 42; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 24 + rand() * (size * 0.4);
    const rx = cx + Math.cos(a) * rad;
    const ry = cy + Math.sin(a) * rad;
    const rr = 14 + rand() * 34;
    const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, rr);
    rg.addColorStop(0, 'rgba(230,252,255,0.22)');
    rg.addColorStop(1, 'rgba(230,252,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSpiralStairDetails(world, sceneData, getTex, solids) {
  const stairGroup = new THREE.Group();
  const whiteStepMat = new THREE.MeshStandardMaterial({
    color: 0xf4f2ec,
    roughness: 0.52,
    metalness: 0.04,
  });
  const railDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    metalness: 0.72,
    roughness: 0.28,
  });
  const railCableMat = new THREE.MeshStandardMaterial({
    color: 0x262b32,
    metalness: 0.65,
    roughness: 0.34,
  });

  // scene-data.json の大理石段(w=350, d=25)を下段カーブ・上段ストレートに分類して重複除去
  // 南面ガラス壁を y=2558→2465 へ緩やか傾斜で奥寄せしたため、下段螺旋・円形水盤台座を北側(-Y)へ 170 ずらして外壁内へ完全収容
  const STAIR_SHIFT_Y = -170;
  const lowerMap = new Map();
  const upperMap = new Map();
  for (const i of sceneData.instances || []) {
    if (i.kind !== 'cube' || i.name !== '大理石') continue;
    if (Math.abs((i.w || 0) - 350) > 5 || Math.abs((i.d || 0) - 25) > 2) continue;
    if ((i.h || 0) < 130 || (i.h || 0) > 190) continue;
    const cx = i.x + i.w / 2;
    const rawCy = i.y + i.h / 2;
    if (i.z >= -480 && i.z <= -20 && cx > -300 && cx < 500 && rawCy > 1500 && rawCy < 2600) {
      lowerMap.set(i.z, { cx, cy: rawCy + STAIR_SHIFT_Y, z0: i.z, z1: i.z + i.d, w: i.w, h: i.h, d: i.d, a: (i.angle || 0) * D2R });
    } else if (i.z >= 25 && i.z <= 500 && cx > -760 && cx < -300 && rawCy > 700 && rawCy < 1850) {
      upperMap.set(i.z, { cx, cy: rawCy, z0: i.z, z1: i.z + i.d, w: i.w, h: i.h, d: i.d, a: (i.angle || 0) * D2R });
    }
  }
  const lowerSteps = [...lowerMap.values()].sort((a, b) => a.z0 - b.z0);
  const upperSteps = [...upperMap.values()].sort((a, b) => a.z0 - b.z0);
  if (!lowerSteps.length && !upperSteps.length) return;

  // --- 水の溜まった円形台座 (612321712 / 20.jpeg 再現: 手前に大きく張り出す黒大理石円形台座＋水盤は階段裏側にオフセット) ---
  {
    const pedGroup = new THREE.Group();
    const pedCx = 225;
    const pedCy = 1695 + STAIR_SHIFT_Y; // 下段螺旋の北寄せ(-140)に連動して配置
    const R_OUTER = 365;
    const waterOffY = 0; // 水盤は円形台座の中心に同心円配置
    const waterCx = pedCx;
    const waterCy = pedCy + waterOffY;
    const R_INNER = 195;
    const DRUM_H = 14.8; // GROUND_1F(-490) 〜 step0底面(-475.2) に干渉せずピタリ接続
    const baseZ = GROUND_1F;

    const mosaicTexOuter = createMosaicTileTexture();
    mosaicTexOuter.repeat.set(16, 1);
    const mosaicOuterMat = new THREE.MeshStandardMaterial({
      map: mosaicTexOuter,
      roughness: 0.24,
      metalness: 0.36,
    });
    const mosaicTexInner = createMosaicTileTexture();
    mosaicTexInner.repeat.set(9, 1);
    const mosaicInnerMat = new THREE.MeshStandardMaterial({
      map: mosaicTexInner,
      color: 0x7cbde6,
      emissive: 0x1668a8,
      emissiveIntensity: 0.3,
      roughness: 0.22,
      metalness: 0.28,
      side: THREE.BackSide,
    });

    // 純Three.jsプロシージャル白線入り黒大理石リム（画像アセット非依存）
    const baseMarbleTex = (getTex && getTex('proc:blackmarble')) || null;
    const marbleRimTex = baseMarbleTex ? baseMarbleTex.clone() : null;
    if (marbleRimTex) {
      marbleRimTex.wrapS = marbleRimTex.wrapT = THREE.RepeatWrapping;
      marbleRimTex.repeat.set(1 / 280, 1 / 280);
      marbleRimTex.needsUpdate = true;
    }
    const marbleRimMat = new THREE.MeshStandardMaterial({
      map: marbleRimTex,
      color: marbleRimTex ? 0xffffff : 0x14171c,
      roughness: 0.14,
      metalness: 0.16,
    });

    // 外周モザイクタイル胴 (Z-up のため CylinderGeometry を X 軸 90° 回転)
    const outerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(R_OUTER, R_OUTER, DRUM_H, 80, 1, true),
      mosaicOuterMat
    );
    outerDrum.rotation.x = Math.PI / 2;
    outerDrum.position.set(pedCx, pedCy, baseZ + DRUM_H / 2);
    pedGroup.add(outerDrum);

    // 内周水盤モザイク壁 (階段裏側へオフセット)
    const innerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(R_INNER, R_INNER, DRUM_H, 64, 1, true),
      mosaicInnerMat
    );
    innerDrum.rotation.x = Math.PI / 2;
    innerDrum.position.set(waterCx, waterCy, baseZ + DRUM_H / 2);
    pedGroup.add(innerDrum);

    // 大理石フラット天板リム (外円=手前へ大きく張り出し、水盤穴=階段裏側へオフセット)
    const rimShape = new THREE.Shape();
    rimShape.absarc(0, 0, R_OUTER, 0, Math.PI * 2, false);
    const rimHole = new THREE.Path();
    rimHole.absarc(0, waterOffY, R_INNER, 0, Math.PI * 2, true);
    rimShape.holes.push(rimHole);
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
      depth: 2.2,
      bevelEnabled: true,
      bevelThickness: 0.45,
      bevelSize: 0.45,
      bevelSegments: 2,
      curveSegments: 80,
    });
    const rimMesh = new THREE.Mesh(rimGeo, marbleRimMat);
    rimMesh.position.set(pedCx, pedCy, baseZ + DRUM_H - 2.7);
    pedGroup.add(rimMesh);

    // 1段目手前にせり出す丸みのある2段目モザイク＆黒大理石ステップ (612321712 の正面のR段)
    const collarH = 12.7;
    const collarShape = new THREE.Shape();
    collarShape.absellipse(0, 0, 188, 92, Math.PI, Math.PI * 2, false, 0);
    collarShape.closePath();
    const collarSideGeo = new THREE.ExtrudeGeometry(collarShape, {
      depth: collarH,
      bevelEnabled: false,
      curveSegments: 48,
    });
    const collarTex = createMosaicTileTexture();
    collarTex.repeat.set(1 / 120, 1 / 16);
    const collarMesh = new THREE.Mesh(collarSideGeo, new THREE.MeshStandardMaterial({
      map: collarTex,
      roughness: 0.26,
      metalness: 0.34,
    }));
    collarMesh.position.set(pedCx, 1502 + STAIR_SHIFT_Y, baseZ + DRUM_H);
    pedGroup.add(collarMesh);

    const collarCapTex = baseMarbleTex ? baseMarbleTex.clone() : null;
    if (collarCapTex) {
      collarCapTex.wrapS = collarCapTex.wrapT = THREE.RepeatWrapping;
      collarCapTex.repeat.set(1 / 260, 1 / 260);
      collarCapTex.needsUpdate = true;
    }
    const collarCap = new THREE.Mesh(
      new THREE.ShapeGeometry(collarShape, 48),
      new THREE.MeshStandardMaterial({
        map: collarCapTex,
        color: collarCapTex ? 0xffffff : 0x14171c,
        roughness: 0.14,
        metalness: 0.16,
      })
    );
    collarCap.position.set(pedCx, 1502 + STAIR_SHIFT_Y, baseZ + DRUM_H + collarH + 0.05);
    pedGroup.add(collarCap);

    // 水盤の底面 (淡いブルーのLEDで照らされた底タイル)
    const basinFloor = new THREE.Mesh(
      new THREE.CircleGeometry(R_INNER + 1, 64),
      new THREE.MeshStandardMaterial({
        color: 0x5abfff,
        emissive: 0x1c86de,
        emissiveIntensity: 0.58,
        roughness: 0.3,
        metalness: 0.1,
      })
    );
    basinFloor.position.set(waterCx, waterCy, baseZ + 2.0);
    pedGroup.add(basinFloor);

    // 水面 (艶のあるアクアブルーの浅い水・波紋テクスチャ)
    const waterTex = createPoolWaterTexture();
    const waterSurface = new THREE.Mesh(
      new THREE.CircleGeometry(R_INNER + 0.8, 64),
      new THREE.MeshStandardMaterial({
        map: waterTex,
        color: 0x9deeff,
        emissive: 0x289ef5,
        emissiveIntensity: 0.44,
        transparent: true,
        opacity: 0.78,
        roughness: 0.06,
        metalness: 0.18,
      })
    );
    waterSurface.position.set(waterCx, waterCy, baseZ + 10.6);
    pedGroup.add(waterSurface);

    // 小さなクローム噴水ノズル (階段裏側の水中)
    const nozzleMat = new THREE.MeshStandardMaterial({ color: 0xdce4ea, metalness: 0.9, roughness: 0.18 });
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.2, 13, 14), nozzleMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(waterCx - 75, waterCy + 35, baseZ + 8.5);
    pedGroup.add(nozzle);
    const nozzleCap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 2.2, 14), nozzleMat);
    nozzleCap.rotation.x = Math.PI / 2;
    nozzleCap.position.set(waterCx - 75, waterCy + 35, baseZ + 15.2);
    pedGroup.add(nozzleCap);

    // 階段裏側・白い段差下面を柔らかく照らすアクアブルーの水中照明（Three.jsワールド単位=メートル指定）
    const poolLight = new THREE.PointLight(0x52ccff, 2.2, 5.5, 1.6);
    poolLight.position.set(waterCx, waterCy + 20, baseZ + 28);
    pedGroup.add(poolLight);

    stairGroup.add(pedGroup);
  }

  const stepPoint = (s, side, outOffset, localYOffset) => {
    const ux = Math.cos(s.a), uy = Math.sin(s.a);
    const fx = -Math.sin(s.a), fy = Math.cos(s.a);
    const lx = side * (s.w / 2 + outOffset);
    return new THREE.Vector3(
      s.cx + ux * lx + fx * localYOffset,
      s.cy + uy * lx + fy * localYOffset,
      s.z1
    );
  };

  // --- 両端の白い段差ブロック (IMG_1503 / IMG_1489 / 20.jpeg の階段側面の白い段々) ---
  const BW = 26;
  const addWhiteSide = (s, side, width, idx, centerShift = 0) => {
    const ux = Math.cos(s.a), uy = Math.sin(s.a);
    const lx = side * (s.w / 2 + width / 2 - 1 + centerShift);
    const grp = new THREE.Mesh(new THREE.BoxGeometry(width, s.h, s.d), whiteStepMat);
    grp.position.set(
      s.cx + ux * lx,
      s.cy + uy * lx,
      s.z0 + s.d / 2 + (idx % 2) * 0.08
    );
    grp.rotation.z = s.a;
    stairGroup.add(grp);
  };

  lowerSteps.forEach((s, idx) => {
    addWhiteSide(s, -1, BW, idx);
    addWhiteSide(s, +1, BW, idx);
  });
  upperSteps.forEach((s, idx) => {
    addWhiteSide(s, +1, BW, idx);
    addWhiteSide(s, -1, 14, idx, -22);
  });

  // --- 曲線スチール手すり & 2本の中間ガードレール & 支柱 ---
  const RAIL_H = 112;
  const addRailTube = (pts, radius, mat, tubularSegs = 96) => {
    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegs, radius, 12, false), mat);
    stairGroup.add(tube);
    return curve;
  };
  const addEndCap = (pt, radius) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 12), railDarkMat);
    cap.position.copy(pt);
    stairGroup.add(cap);
  };
  const addPost = (basePt, height, radius = 1.45) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 10), railDarkMat);
    post.rotation.x = Math.PI / 2;
    post.position.set(basePt.x, basePt.y, basePt.z + height / 2);
    stairGroup.add(post);
  };

  const buildHandrailRun = (basePts, postEvery = 2, bowVec = null, startEntryOffset = null) => {
    if (basePts.length < 2) return;
    const topPts = basePts.map((p, idx) => {
      const t = idx / Math.max(1, basePts.length - 1);
      const bow = bowVec ? Math.sin(t * Math.PI) : 0;
      return new THREE.Vector3(
        p.x + (bowVec ? bowVec.x * bow : 0),
        p.y + (bowVec ? bowVec.y * bow : 0),
        p.z + RAIL_H
      );
    });
    const mid1Pts = basePts.map((p, idx) => {
      const t = idx / Math.max(1, basePts.length - 1);
      const bow = bowVec ? Math.sin(t * Math.PI) * 0.55 : 0;
      return new THREE.Vector3(
        p.x + (bowVec ? bowVec.x * bow : 0),
        p.y + (bowVec ? bowVec.y * bow : 0),
        p.z + RAIL_H * 0.36
      );
    });
    const mid2Pts = basePts.map((p, idx) => {
      const t = idx / Math.max(1, basePts.length - 1);
      const bow = bowVec ? Math.sin(t * Math.PI) * 0.85 : 0;
      return new THREE.Vector3(
        p.x + (bowVec ? bowVec.x * bow : 0),
        p.y + (bowVec ? bowVec.y * bow : 0),
        p.z + RAIL_H * 0.68
      );
    });
    // 20.jpeg / IMG_0335 のように最下部で手すりパイプが円形台座へ大きく弧を描いて降りる
    if (startEntryOffset) {
      topPts.unshift(new THREE.Vector3(
        basePts[0].x + startEntryOffset.x,
        basePts[0].y + startEntryOffset.y,
        GROUND_1F + 14.8
      ));
      mid1Pts.unshift(new THREE.Vector3(
        basePts[0].x + startEntryOffset.x * 0.72,
        basePts[0].y + startEntryOffset.y * 0.72,
        GROUND_1F + 14.8 + RAIL_H * 0.22
      ));
      mid2Pts.unshift(new THREE.Vector3(
        basePts[0].x + startEntryOffset.x * 0.84,
        basePts[0].y + startEntryOffset.y * 0.84,
        GROUND_1F + 14.8 + RAIL_H * 0.48
      ));
    }
    const segs = Math.max(48, topPts.length * 6);
    addRailTube(topPts, 4.6, railDarkMat, segs);
    addRailTube(mid1Pts, 1.45, railCableMat, segs);
    addRailTube(mid2Pts, 1.45, railCableMat, segs);
    addEndCap(topPts[0], 4.6);
    addEndCap(topPts[topPts.length - 1], 4.6);

    for (let i = 0; i < basePts.length; i++) {
      if (i === 0 || i === basePts.length - 1 || i % postEvery === 0) {
        addPost(basePts[i], RAIL_H - 1, i === 0 || i === basePts.length - 1 ? 2.0 : 1.45);
      }
    }

    // 手すり曲線に沿った連続当たり判定 (すり抜け・転落防止、幅350の階段中央・LIBRARY入り口は阻害しない)
    if (solids) {
      const colPts = basePts.map((p, idx) => {
        const t = idx / Math.max(1, basePts.length - 1);
        const bow = bowVec ? Math.sin(t * Math.PI) * 0.5 : 0;
        return new THREE.Vector3(
          p.x + (bowVec ? bowVec.x * bow : 0),
          p.y + (bowVec ? bowVec.y * bow : 0),
          p.z
        );
      });
      const colCurve = new THREE.CatmullRomCurve3(colPts, false, 'catmullrom', 0.45);
      const count = Math.max(12, Math.ceil(colCurve.getLength() / 20));
      for (let i = 0; i <= count; i++) {
        const p = colCurve.getPoint(i / count);
        solids.push({
          cx: p.x,
          cy: p.y,
          hw: 7,
          hh: 7,
          a: 0,
          z0: p.z - 25,
          z1: p.z + RAIL_H + 12,
          open: false,
        });
      }
    }
  };

  // Path 1: 内側(吹抜け側)の連続手すり — 下段左(-1) → 踊り場内側カーブ → 上段右(+1)
  const innerPts = [];
  lowerSteps.forEach((s, idx) => {
    if (idx === 0 || idx === lowerSteps.length - 1 || idx % 2 === 0) {
      innerPts.push(stepPoint(s, -1, 12, -s.h / 2 + 25));
    }
  });
  innerPts.push(new THREE.Vector3(-255, 2110, 0));
  innerPts.push(new THREE.Vector3(-335, 1985, 28));
  innerPts.push(new THREE.Vector3(-363, 1860, 46));
  upperSteps.forEach((s, idx) => {
    if (idx === 0 || idx === upperSteps.length - 1 || idx % 2 === 0) {
      innerPts.push(stepPoint(s, +1, 12, s.h / 2 - 25));
    }
  });
  buildHandrailRun(innerPts, 2, null, { x: -22, y: -32 });

  // Path 2: 外側の連続手すり — 下段右(+1) → 踊り場南西カーブ
  // LIBRARY(引き出し棚)入り口(x=-874..-711, y=1834..2317)を一切塞がないよう、入り口南側(y=2415)で終端させる
  const outerPts = [];
  lowerSteps.forEach((s, idx) => {
    if (idx === 0 || idx === lowerSteps.length - 1 || idx % 2 === 0) {
      const p = stepPoint(s, +1, 12, -s.h / 2 + 25);
      p.y = Math.min(p.y, 2430);
      outerPts.push(p);
    }
  });
  outerPts.push(new THREE.Vector3(-120, 2425, -2));
  outerPts.push(new THREE.Vector3(-340, 2425, 20));
  outerPts.push(new THREE.Vector3(-560, 2420, 42));
  outerPts.push(new THREE.Vector3(-698, 2405, 50));
  buildHandrailRun(outerPts, 2, null, { x: 22, y: -32 });

  world.add(stairGroup);
}

/* ------------------------------------------------------------------ 1F エレベーターホール周り (IMG_1541 再現) */
function build1FElevatorHallDetails(world, solids) {
  const F = GROUND_1F;
  const g = new THREE.Group();

  // 天井白パネル (1F床 -490 〜 2Fスラブ下端 z=10 の間に密着する艶消しオフホワイト天井 / 西端を x=-825 まで伸ばし廊下天井との隙間を封鎖)
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
  const ceilPanel = new THREE.Mesh(new THREE.PlaneGeometry(876, 640), ceilMat);
  ceilPanel.rotation.x = Math.PI;
  ceilPanel.position.set(-387, 345, 9.0);
  g.add(ceilPanel);
  // 西側廊下天井 (z=-1.5, x<=-820) とエレベーターホール天井 (z=9.0, x>=-825) の段差 (10.5 GD) を縦板で綺麗に閉じる
  const ceilStepRiser = new THREE.Mesh(new THREE.BoxGeometry(2.5, 640, 11.5), ceilMat);
  ceilStepRiser.position.set(-820, 345, 3.75);
  g.add(ceilStepRiser);

  // --- 天井埋め込みカセット型エアコン (IMG_1541 中央上) ---
  {
    const ac = new THREE.Group();
    const acWhite = new THREE.MeshStandardMaterial({ color: 0xeae8e2, roughness: 0.42, metalness: 0.06 });
    const acDark = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.85, metalness: 0.1 });
    const acFrame = new THREE.Mesh(new THREE.BoxGeometry(142, 142, 5.2), acWhite);
    ac.add(acFrame);
    // 内側ルーバー吸込口枠
    const intakeBase = new THREE.Mesh(new THREE.BoxGeometry(82, 82, 1.4), acDark);
    intakeBase.position.z = -2.4;
    ac.add(intakeBase);
    for (let i = -34; i <= 34; i += 6.2) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(78, 1.6, 1.8), acWhite);
      slat.position.set(0, i, -2.8);
      ac.add(slat);
    }
    // 4辺の吹出口フラップ
    for (const [fx, fy, fw, fd] of [[0, 56, 98, 11], [0, -56, 98, 11], [56, 0, 11, 98], [-56, 0, 11, 98]]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(fw, fd, 2.2), acDark);
      flap.position.set(fx, fy, -2.1);
      ac.add(flap);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(fw > fd ? fw - 4 : 4, fd > fw ? fd - 4 : 4, 1.8), acWhite);
      blade.position.set(fx, fy, -3.2);
      ac.add(blade);
    }
    // 小型センサーレンズ（左奥）
    const sensor = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.5, 6.2, 20), acWhite);
    sensor.rotation.x = Math.PI / 2;
    sensor.position.set(-108, -28, -2.2);
    ac.add(sensor);
    const sDot = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 2.2, 12), acDark);
    sDot.rotation.x = Math.PI / 2;
    sDot.position.set(-108, -28, -5.2);
    ac.add(sDot);

    ac.position.set(-265, 195, 6.2);
    g.add(ac);
  }

  // 天井ダウンライト & ホールを温かく照らす補助光
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.4, metalness: 0.1 });
  for (const [lx, ly] of [[-460, 130], [-95, 130]]) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 1.2, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(lx, ly, 8.4);
    g.add(rim);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 1.4, 20), lampMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, ly, 8.1);
    g.add(bulb);
  }
  const hallLight = new THREE.PointLight(0xfff1dc, 3.4, 9.0, 1.4);
  hallLight.position.set(-260, 190, -135);
  g.add(hallLight);

  // --- 左側: 白い縦溝セラミック花瓶 & 紫の胡蝶蘭アレンジメント (IMG_1541 左) ---
  {
    const plant = new THREE.Group();
    const vasePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(20, 0),
      new THREE.Vector2(22, 8),
      new THREE.Vector2(18, 22),
      new THREE.Vector2(24, 58),
      new THREE.Vector2(26, 98),
      new THREE.Vector2(21, 134),
      new THREE.Vector2(18, 146),
      new THREE.Vector2(16, 146),
    ];
    // 控えめな横リブ模様の白いセラミック花器テクスチャ
    const vaseTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ecebe6';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 14) {
        ctx.fillStyle = 'rgba(182,180,174,0.45)';
        ctx.fillRect(0, y, w, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(0, y + 4, w, 3);
      }
    });
    const vaseGeo = new THREE.LatheGeometry(vasePts, 32);
    vaseGeo.rotateX(Math.PI / 2);
    const vase = new THREE.Mesh(vaseGeo, new THREE.MeshStandardMaterial({
      map: vaseTex,
      roughness: 0.28,
      metalness: 0.06,
    }));
    plant.add(vase);

    // 放射状に広がる艶やかな濃い緑の葉
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f5e2c, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const tilt = 0.42 + (i % 3) * 0.22;
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(11, 56), leafMat);
      leaf.position.set(Math.cos(ang) * 14, Math.sin(ang) * 14, 158 + (i % 2) * 10);
      leaf.rotation.set(tilt, 0, ang - Math.PI / 2);
      plant.add(leaf);
    }

    // 垂れ下がる紫・マゼンタの胡蝶蘭の花房
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b6931, roughness: 0.6 });
    const petalMats = [
      new THREE.MeshStandardMaterial({ color: 0x8d2ea0, roughness: 0.48, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0xa648ba, roughness: 0.48, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x762087, roughness: 0.48, side: THREE.DoubleSide }),
    ];
    const centerMat = new THREE.MeshStandardMaterial({ color: 0xf7e7c6, roughness: 0.45 });
    const stemConfigs = [
      [[-4, 4, 148], [-10, 12, 198], [-2, 18, 240], [18, 22, 228]],
      [[5, -2, 148], [16, 4, 206], [28, 12, 232], [38, 18, 204]],
      [[-2, -4, 148], [-18, -2, 208], [-32, 8, 228], [-40, 14, 196]],
      [[0, 2, 148], [4, 10, 222], [10, 14, 258], [22, 18, 244]],
    ];
    stemConfigs.forEach((pts, sIdx) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      plant.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 1.15, 6, false), stemMat));
      for (let k = 2; k <= 7; k++) {
        const bp = curve.getPoint(k / 7.5);
        const blossom = new THREE.Group();
        blossom.position.copy(bp);
        blossom.position.x += (k % 2 ? 4 : -4);
        blossom.position.y += 3 + (k % 3);
        const pm = petalMats[(sIdx + k) % petalMats.length];
        for (let p = 0; p < 5; p++) {
          const pa = (p / 5) * Math.PI * 2;
          const pet = new THREE.Mesh(new THREE.CircleGeometry(5.6, 10), pm);
          pet.position.set(Math.cos(pa) * 4.2, 0.5, Math.sin(pa) * 4.2);
          pet.rotation.x = Math.PI / 2;
          blossom.add(pet);
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(2.1, 8, 8), centerMat);
        core.position.y = 1.2;
        blossom.add(core);
        plant.add(blossom);
      }
    });

    plant.position.set(-568, 78, F);
    g.add(plant);
    if (solids) {
      solids.push({ cx: -568, cy: 78, hw: 28, hh: 28, a: 0, z0: F, z1: F + 260, open: false });
    }
  }

  // --- 右側: 縦型ウェルカム・デジタルサイネージ (呼び出しスイッチ盤 x=-232 のすぐ右) ---
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  const signTex = new THREE.CanvasTexture(canvas);
  signTex.colorSpace = THREE.SRGBColorSpace;

  const drawHeader = () => {
    ctx.fillStyle = '#0e1318';
    ctx.fillRect(0, 0, canvas.width, 198);
    const rows = [
      'ようこそ  大王製作所へ',
      'ようこそ  WELCOME TO DAIO',
      'ようこそ  ショールーム 2F',
      'ようこそ  引き出し棚室 LIBRARY',
    ];
    rows.forEach((txt, i) => {
      const y = 8 + i * 44;
      ctx.fillStyle = '#ea6a1c';
      ctx.fillRect(10, y, 118, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillText('ようこそ', 22, y + 25);
      ctx.fillStyle = '#1b222a';
      ctx.fillRect(132, y, canvas.width - 142, 36);
      ctx.fillStyle = '#f5f7fa';
      ctx.font = 'bold 19px "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.fillText(txt.replace(/^ようこそ\s+/, ''), 144, y + 25);
    });
    const now = new Date();
    const stamp = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
    ctx.fillStyle = '#cfe4f8';
    ctx.font = '16px sans-serif';
    ctx.fillText(stamp + '  •  DAIO MANUFACTURING', 120, 190);
  };

  const drawFallback = () => {
    const grd = ctx.createLinearGradient(0, 198, 0, canvas.height);
    grd.addColorStop(0, '#10273d');
    grd.addColorStop(1, '#265c87');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 198, canvas.width, canvas.height - 198);
    drawHeader();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px "Hiragino Kaku Gothic ProN", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('大王製作所', canvas.width / 2, 540);
    ctx.fillStyle = '#b9d8f2';
    ctx.font = '24px sans-serif';
    ctx.fillText('INFORMATION SIGNAGE', canvas.width / 2, 590);
    ctx.textAlign = 'left';
    signTex.needsUpdate = true;
  };
  drawFallback();

  const drawSignPhoto = (img) => {
    const cw = canvas.width, ch = canvas.height;
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    ctx.fillStyle = '#0d131a';
    ctx.fillRect(0, 0, cw, ch);
    const bodyY = 198, bodyH = ch - bodyY;
    const scale = Math.max(cw / iw, bodyH / ih);
    const bw = iw * scale, bh = ih * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, bodyY, cw, bodyH);
    ctx.clip();
    ctx.drawImage(img, (cw - bw) / 2, bodyY + (bodyH - bh) / 2, bw, bh);
    ctx.restore();
    drawHeader();
    signTex.needsUpdate = true;
  };

  const loadedImgs = [];
  let curSignIdx = -1;
  let signTimer = 0;
  const showNextSign = () => {
    if (!loadedImgs.length) return;
    let next = Math.floor(Math.random() * loadedImgs.length);
    if (loadedImgs.length > 1 && next === curSignIdx) next = (next + 1) % loadedImgs.length;
    curSignIdx = next;
    drawSignPhoto(loadedImgs[curSignIdx]);
    signTimer = 0;
  };
  subscribeSignageImages((img) => {
    loadedImgs.push(img);
    if (loadedImgs.length === 1) showNextSign();
  });

  const signBezel = new THREE.Mesh(
    new THREE.BoxGeometry(96, 4.2, 180),
    new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.3, metalness: 0.45 })
  );
  signBezel.position.set(-126, 27.6, -195);
  g.add(signBezel);
  const signScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 171),
    new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
  );
  signScreen.rotation.x = Math.PI / 2;
  signScreen.position.set(-126, 30.0, -195);
  g.add(signScreen);

  // --- 右側: 黒ガラス天板ハイカウンターテーブル (IMG_1541 右下) ---
  {
    const cGrp = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.38, metalness: 0.65 });
    const glassTopMat = new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: 0.08, metalness: 0.35 });
    const cW = 216, cD = 54, cH = 150;
    const cX = -102, cY = 55;

    // 4本脚 + 上下フレーム
    for (const lx of [-cW / 2 + 4, cW / 2 - 4]) {
      for (const ly of [-cD / 2 + 4, cD / 2 - 4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.2, cH), frameMat);
        leg.position.set(lx, ly, cH / 2);
        cGrp.add(leg);
      }
      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(4.0, cD - 4, 3.6), frameMat);
      sideBar.position.set(lx, 0, cH - 3.5);
      cGrp.add(sideBar);
      const lowBar = new THREE.Mesh(new THREE.BoxGeometry(4.0, cD - 4, 3.0), frameMat);
      lowBar.position.set(lx, 0, 114);
      cGrp.add(lowBar);
    }
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(cW - 6, 3.5, 3.6), frameMat);
    backRail.position.set(0, -cD / 2 + 4, cH - 3.5);
    cGrp.add(backRail);
    // 下段収納棚板 + 書類・冊子の束
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(cW - 8, cD - 10, 2.4), frameMat);
    shelf.position.set(0, -1, 114);
    cGrp.add(shelf);
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.85 });
    for (const [px, pw, ph, pColor] of [[-58, 42, 11, 0xe8eaed], [-12, 34, 8, 0xd8dfe6], [36, 46, 10, 0xdedbd4]]) {
      const stack = new THREE.Mesh(new THREE.BoxGeometry(pw, 30, ph), pColor === 0xe8eaed ? paperMat : new THREE.MeshStandardMaterial({ color: pColor, roughness: 0.82 }));
      stack.position.set(px, 1, 115.5 + ph / 2);
      cGrp.add(stack);
    }
    // 艶のある黒ガラス天板
    const topGlass = new THREE.Mesh(new THREE.BoxGeometry(cW, cD, 2.8), glassTopMat);
    topGlass.position.set(0, 0, cH);
    cGrp.add(topGlass);

    // 卓上小物: 左のミニチュアツリー×2 & 小物ケース
    const whitePotMat = new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.35 });
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x3b6040, roughness: 0.78 });
    const caddy = new THREE.Mesh(new THREE.BoxGeometry(22, 14, 14), whitePotMat);
    caddy.position.set(-78, -8, cH + 8.4);
    cGrp.add(caddy);
    for (const tx of [-92, -62]) {
      const tree = new THREE.Mesh(new THREE.ConeGeometry(5.6, 20, 12), treeMat);
      tree.rotation.x = Math.PI / 2;
      tree.position.set(tx, 6, cH + 11.4);
      cGrp.add(tree);
    }

    // 卓上小物: 白鉢の観葉植物 (中央左)
    const pot = new THREE.Mesh(new THREE.BoxGeometry(22, 22, 20), whitePotMat);
    pot.position.set(-28, -2, cH + 11.4);
    cGrp.add(pot);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x397033, roughness: 0.65 });
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const r = i % 2 === 0 ? 7.5 : 4.2;
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(6.8 + (i % 3) * 1.4, 8, 8), bushMat);
      tuft.position.set(-28 + Math.cos(a) * r, -2 + Math.sin(a) * r, cH + 26 + (i % 3) * 4);
      cGrp.add(tuft);
    }

    // 卓上小物: ガラス花器と淡いピンクの花 (中央右)
    const vaseGlass = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xdce8ef, roughness: 0.1, metalness: 0.15, transparent: true, opacity: 0.55 })
    );
    vaseGlass.position.set(14, 0, cH + 10);
    cGrp.add(vaseGlass);
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf0c2cb, roughness: 0.5 });
    const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.5 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.SphereGeometry(4.2, 8, 8), i % 2 ? pinkMat : ivoryMat);
      fl.position.set(14 + Math.cos(a) * 8.5, Math.sin(a) * 8.5, cH + 24 + (i % 3) * 5);
      cGrp.add(fl);
    }

    // 卓上小物: 「Google 口コミ募集中」「B2Bショップ」スタンドカード
    const makeCardTex = (title, sub, accent) => makeCanvasTex(256, 320, (c2, w, h) => {
      c2.fillStyle = '#faf8f2';
      c2.fillRect(0, 0, w, h);
      c2.strokeStyle = '#d2cdc2';
      c2.lineWidth = 6;
      c2.strokeRect(4, 4, w - 8, h - 8);
      c2.fillStyle = accent;
      c2.font = 'bold 34px sans-serif';
      c2.textAlign = 'center';
      c2.fillText(title, w / 2, 74);
      c2.fillStyle = '#2d3136';
      c2.font = 'bold 26px sans-serif';
      c2.fillText(sub, w / 2, 118);
      // QR風ドット
      c2.fillStyle = '#222428';
      for (let r = 0; r < 7; r++) for (let col = 0; col < 7; col++) {
        if (((r * 3 + col * 5) % 2 === 0) || (r < 2 && col < 2) || (r < 2 && col > 4) || (r > 4 && col < 2)) {
          c2.fillRect(78 + col * 14, 152 + r * 14, 10, 10);
        }
      }
      c2.textAlign = 'left';
    }, false);
    const qr1 = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 36), new THREE.MeshStandardMaterial({ map: makeCardTex('Google', '口コミ募集中', '#d9483b'), roughness: 0.35 }));
    qr1.position.set(56, 6, cH + 19);
    qr1.rotation.x = -0.18;
    qr1.rotation.z = -0.12;
    cGrp.add(qr1);
    const qr2 = new THREE.Mesh(new THREE.BoxGeometry(36, 2.0, 44), new THREE.MeshStandardMaterial({ map: makeCardTex('DAIO', 'B2Bショップ', '#c97a28'), roughness: 0.38 }));
    qr2.position.set(34, -10, cH + 23);
    qr2.rotation.x = -0.12;
    cGrp.add(qr2);

    // 右端のパンフレットラック
    const rack = new THREE.Mesh(new THREE.BoxGeometry(28, 34, 48), frameMat);
    rack.position.set(88, -4, cH + 25);
    cGrp.add(rack);
    const bro = new THREE.Mesh(new THREE.BoxGeometry(22, 4, 38), new THREE.MeshStandardMaterial({ color: 0xe3d6c8, roughness: 0.72 }));
    bro.position.set(88, 10, cH + 28);
    bro.rotation.x = -0.18;
    cGrp.add(bro);

    cGrp.position.set(cX, cY, F);
    g.add(cGrp);
    if (solids) {
      solids.push({ cx: cX, cy: cY, hw: cW / 2 + 2, hh: cD / 2 + 2, a: 0, z0: F, z1: F + 175, open: false });
    }
  }

  // --- 右側: 曲木ウォールナット & クローム脚 カウンターバーチェア ×2 (IMG_1541 手前) ---
  const createWalnutBarStool = () => {
    const st = new THREE.Group();
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe4e9ee, metalness: 0.92, roughness: 0.14 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x6b3e22, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.68, metalness: 0.05 });

    // クローム製ラッパ型ベースプレート
    const bPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(30, 0),
      new THREE.Vector2(30, 2.2),
      new THREE.Vector2(20, 6.2),
      new THREE.Vector2(9, 12),
      new THREE.Vector2(4.6, 15),
    ];
    const baseGeo = new THREE.LatheGeometry(bPts, 36);
    baseGeo.rotateX(Math.PI / 2);
    st.add(new THREE.Mesh(baseGeo, chromeMat));

    // クローム伸縮支柱
    const col = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.4, 98, 20), chromeMat);
    col.rotation.x = Math.PI / 2;
    col.position.z = 62;
    st.add(col);

    // フットレストリング（カウンター側 -Y にせり出すクロームパイプ）
    const footBar = new THREE.Mesh(new THREE.TorusGeometry(18, 1.4, 10, 28, Math.PI * 1.15), chromeMat);
    footBar.position.set(0, -1, 48);
    footBar.rotation.z = Math.PI - Math.PI * 0.075;
    st.add(footBar);
    for (const sx of [-10, 10]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 19, 8), chromeMat);
      strut.position.set(sx * 0.55, -10, 48);
      strut.rotation.z = sx > 0 ? 0.35 : -0.35;
      st.add(strut);
    }

    // 黒レザークッション座面 + 昇降レバー
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(24, 22, 8.5, 28), cushionMat);
    seat.rotation.x = Math.PI / 2;
    seat.position.z = 114;
    st.add(seat);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 20, 8), chromeMat);
    lever.rotation.z = Math.PI / 2;
    lever.position.set(16, 4, 106);
    st.add(lever);

    // 曲線ウォールナット曲木バックレスト (背板は南向き +Y、カウンター側 -Y を向いて座る)
    const backGeo = new THREE.CylinderGeometry(26.5, 25.5, 34, 32, 1, true, -Math.PI * 0.62, Math.PI * 1.24);
    backGeo.rotateX(Math.PI / 2);
    backGeo.rotateZ(Math.PI);
    const backOuter = new THREE.Mesh(backGeo, walnutMat);
    backOuter.position.set(0, 1, 134);
    st.add(backOuter);
    const rimGeo = new THREE.TorusGeometry(26.2, 2.2, 10, 32, Math.PI * 1.24);
    rimGeo.rotateZ(-Math.PI * 0.12);
    const topRim = new THREE.Mesh(rimGeo, walnutMat);
    topRim.position.set(0, 1, 150);
    st.add(topRim);
    const botRim = new THREE.Mesh(rimGeo, walnutMat);
    botRim.position.set(0, 1, 118);
    st.add(botRim);

    return st;
  };

  for (const [sx, sy, rot] of [[-146, 106, 0.12], [-48, 108, -0.08]]) {
    const stool = createWalnutBarStool();
    stool.position.set(sx, sy, F);
    stool.rotation.z = rot;
    g.add(stool);
    if (solids) {
      solids.push({ cx: sx, cy: sy, hw: 24, hh: 24, a: 0, z0: F, z1: F + 155, open: false });
    }
  }

  world.add(g);

  return {
    pickables: [signScreen, signBezel],
    nextRandom: showNextSign,
    update(dt) {
      if (!loadedImgs.length) return;
      signTimer += dt;
      if (signTimer >= 5.5) showNextSign();
    },
  };
}

/* ------------------------------------------------------------------ 1F 廊下・ガラス室 (赤床) 再現 (IMG_0336 / IMG_0337) */
function build1FCorridorAndRedRoomDetails(world) {
  const F = GROUND_1F;
  const g = new THREE.Group();

  const whiteFrameMat = new THREE.MeshStandardMaterial({ color: 0xeae8e2, roughness: 0.44, metalness: 0.08, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.45, metalness: 0.1 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });

  const addBox = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  // --- 南側ガラス壁 (廊下右側 y=215, x=-2225..-1050): 白アルミ縦框・上下レール + 注意ステッカー ---
  {
    const gy = 215;
    const x0 = -2225, x1 = -1050;
    const H = 490;
    const midZ = F + H / 2;
    const railD = 12;
    addBox(x1 - x0, railD, 14, (x0 + x1) / 2, gy, F + 7, whiteFrameMat); // 下レール
    addBox(x1 - x0, railD, 14, (x0 + x1) / 2, gy, F + H - 7, whiteFrameMat); // 上レール
    const postCount = 6;
    const step = (x1 - x0) / postCount;
    for (let i = 0; i <= postCount; i++) {
      addBox(12, railD + 2, H, x0 + i * step, gy, midZ, whiteFrameMat);
    }
    // ガラス面の控えめな注意シール (IMG_0336 / IMG_0337)
    const labelTex = makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#e8e4dc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d95a38';
      ctx.fillRect(10, 10, w - 20, 28);
      ctx.fillStyle = '#7e848a';
      for (let r = 0; r < 3; r++) ctx.fillRect(16, 52 + r * 20, w - 48, 10);
    }, false);
    const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    for (const sx of [-1930, -1340]) {
      const lbl = new THREE.Mesh(new THREE.PlaneGeometry(52, 26), labelMat);
      lbl.rotation.x = Math.PI / 2;
      lbl.position.set(sx, gy + 6.4, F + 215);
      g.add(lbl);
    }
  }

  // --- 西側ガラス壁 (ガラス室西端 x=-2448, y=-450..190): 白アルミ縦框・上下レール ---
  {
    const gx = -2448;
    const y0 = -450, y1 = 190;
    const H = 490;
    const midZ = F + H / 2;
    const railD = 12;
    addBox(railD, y1 - y0, 14, gx, (y0 + y1) / 2, F + 7, whiteFrameMat);
    addBox(railD, y1 - y0, 14, gx, (y0 + y1) / 2, F + H - 7, whiteFrameMat);
    const postCount = 4;
    const step = (y1 - y0) / postCount;
    for (let i = 0; i <= postCount; i++) {
      addBox(railD + 2, 12, H, gx, y0 + i * step, midZ, whiteFrameMat);
    }
  }

  // --- 左側白壁の巾木 (y=649、駐車場扉 x=-2485..-2310 を避けて連続配置) ---
  addBox(1485, 3, 14, (-2310 + -825) / 2, 648.5, F + 7, whiteFrameMat);
  addBox(389, 3, 14, (-2874 + -2485) / 2, 648.5, F + 7, whiteFrameMat);
  // 右手前の白壁巾木 (x=-1050..-825, y=246)
  addBox(225, 3, 14, (-1050 + -825) / 2, 246.5, F + 7, whiteFrameMat);

  // --- 廊下奥突き当たりの白い扉の上の緑色非常口誘導灯 (IMG_0336 中央奥) ---
  {
    const exitTex = makeCanvasTex(160, 96, (ctx, w, h) => {
      ctx.fillStyle = '#0e9e56';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#0e9e56';
      ctx.fillRect(18, 16, w - 36, h - 32);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(82, 34, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(75, 43, 14, 18);
      ctx.fillRect(62, 46, 16, 7);
      ctx.fillRect(86, 56, 16, 7);
      ctx.fillRect(66, 61, 8, 16);
    }, false);
    const exitBody = addBox(6, 52, 26, -2870, 398, -156, new THREE.MeshStandardMaterial({ color: 0xe6e8e4, roughness: 0.4 }));
    exitBody.name = 'exitSign1F';
    const exitFace = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 22),
      new THREE.MeshBasicMaterial({ map: exitTex, side: THREE.DoubleSide })
    );
    exitFace.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    exitFace.position.set(-2866.6, 398, -156);
    g.add(exitFace);
  }

  // --- 天井白パネル & ダウンライト (2Fサイネージ2台前の吹き抜け y=425..650 は開けたままにする) ---
  const ceilDownMat = new THREE.MeshStandardMaterial({ color: 0xefede8, roughness: 0.9, metalness: 0.02, side: THREE.FrontSide });
  const addCeil = (w, h, cx, cy) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ceilDownMat);
    p.rotation.x = Math.PI;
    p.position.set(cx, cy, -1.5);
    g.add(p);
  };
  // 2F廊下床(y<=425)・2Fブリッジ(x=-2100..-1525)・2F東側床(x>=-950)の真下のみ天井を張る
  addCeil(2070, 205, -1855, 322.5);
  addCeil(575, 235, -1812.5, 542.5);
  addCeil(130, 235, -885, 542.5);
  // 赤床ガラス室(2F床の真下)
  addCeil(1625, 700, -1637, -110);

  const addDownlight = (lx, ly) => {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 20), trimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(lx, ly, -2.5);
    g.add(rim);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 1.6, 20), bulbMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(lx, ly, -3.0);
    g.add(bulb);
  };
  for (const lx of [-1150, -1650, -2150, -2620]) {
    addDownlight(lx, 345);
  }
  addDownlight(-1812, 520);
  for (const lx of [-1180, -1640, -2100]) {
    for (const ly of [-260, 0]) addDownlight(lx, ly);
  }

  world.add(g);
}

/* ------------------------------------------------------------------ 3F エレベーターホール & DAIO LABO入口 (37_a1ad55d7.jpeg 再現) */
function build3FElevatorHallDetails(world, getTex, solids, doorDefs) {
  const g = new THREE.Group();
  const hall3FPickables = [];
  const load3FAssetImg = (relPath, onLoad) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let triedPublic = false;
    img.onload = () => onLoad(img);
    img.onerror = () => {
      if (!triedPublic) {
        triedPublic = true;
        img.src = `./public/${relPath}`;
      }
    };
    img.src = `./${relPath}`;
  };
  const Z0 = 510;          // 3F 床基準高さ
  const FL_TOP = 516.5;    // 3F 既存スラブ(z=510..512、重なり補正で最大514.4)の上に完全に表示させるカーペット天面
  const Z_CEIL = 997;      // 3F 天井スラブ(z=1000..1010)下面
  const H = Z_CEIL - Z0;   // 487

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    g.add(m);
    return m;
  };
  const addSolidBox = (x0, x1, y0, y1, z0 = Z0, z1 = Z_CEIL) => {
    solids.push({
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      hw: Math.abs(x1 - x0) / 2,
      hh: Math.abs(y1 - y0) / 2,
      a: 0,
      z0,
      z1,
      open: false,
    });
  };
  const makeLocalTex = (w, h, drawFn, repeatX = 1, repeatY = 1) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    drawFn(cv.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (repeatX !== 1 || repeatY !== 1) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    tex.needsUpdate = true;
    return tex;
  };

  // --- 1. 斜め織りマルチカラー・カーペットタイル床 (IMG_0428_d7941c4d.jpeg 再現: シームレス半サイズちりばめ・細かな織り目) ---
  const carpetTex = makeLocalTex(512, 512, (ctx, w, h) => {
    const cGreige = '#cbc2bb';
    const cCharcoal = '#42484a';
    const cOlive = '#5d7b4a';
    const cForest = '#385848';
    // 4×8 の完全周期グリッド（タイル継ぎ目ゼロで45°回転してもシームレス）
    const pattern = [
      [cGreige, cOlive, cCharcoal, cForest],
      [cForest, cGreige, cOlive, cGreige],
      [cOlive, cCharcoal, cGreige, cOlive],
      [cCharcoal, cForest, cOlive, cCharcoal],
      [cGreige, cForest, cGreige, cOlive],
      [cOlive, cGreige, cCharcoal, cForest],
      [cForest, cOlive, cGreige, cCharcoal],
      [cCharcoal, cGreige, cForest, cGreige],
    ];
    const cols = 4, rows = 8;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const col = pattern[r][c];
        const x = c * cw, y = r * ch;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, cw, ch);
        // 織り目の超繊細な横・縦糸テクスチャ (IMG_0428)
        const dirH = (r + c) % 2 === 0;
        for (let i = 0; i < (dirH ? ch : cw); i += 3) {
          ctx.fillStyle = i % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
          if (dirH) ctx.fillRect(x, y + i, cw, 1.2);
          else ctx.fillRect(x + i, y, 1.2, ch);
        }
        // 微細な白糸・暗糸のランダムな点織り
        for (let k = 0; k < 55; k++) {
          const px = x + ((k * 37 + r * 17 + c * 23) % Math.floor(cw));
          const py = y + ((k * 29 + r * 13 + c * 41) % Math.floor(ch));
          ctx.fillStyle = k % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.09)';
          ctx.fillRect(px, py, 1.5, 2.5);
        }
        // 極細のタイル突き付け境界のみ (太い黒縁なし)
        ctx.strokeStyle = 'rgba(0,0,0,0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      }
    }
  }, 5.4, 3.9);
  carpetTex.center.set(0.5, 0.5);
  carpetTex.rotation = Math.PI / 4;
  carpetTex.needsUpdate = true;
  const carpetMat = new THREE.MeshStandardMaterial({
    map: carpetTex,
    roughness: 0.9,
    metalness: 0.01,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  // x=-980..54, y=25..780 (重なり補正後の3F床スラブより完全に上へ配置)
  addBox(1034, 755, 2.4, -463, 402.5, FL_TOP - 1.2, carpetMat);

  // --- 2. オリーブイエロー天井 + 4方向カセットエアコン + 点検口 ---
  const oliveCeilMat = new THREE.MeshStandardMaterial({ color: 0x9ca31c, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
  addBox(910, 747, 2.0, -399, 398.5, Z_CEIL - 1.0, oliveCeilMat);
  // 白い4方向カセットエアコン (37_a1ad55d7.jpeg 上中央)
  const acPanelTex = makeLocalTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3ef';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8cbc4';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    // 吸込グリル
    ctx.fillStyle = '#dcdfda';
    ctx.fillRect(58, 58, 140, 140);
    ctx.strokeStyle = '#9aa09a';
    ctx.lineWidth = 3;
    for (let y = 66; y < 194; y += 8) {
      ctx.beginPath(); ctx.moveTo(64, y); ctx.lineTo(192, y); ctx.stroke();
    }
    // 4辺吹出口スリット
    ctx.fillStyle = '#333638';
    ctx.fillRect(62, 24, 132, 16);
    ctx.fillRect(62, 216, 132, 16);
    ctx.fillRect(24, 62, 16, 132);
    ctx.fillRect(216, 62, 16, 132);
    // 四隅センサーパネル
    ctx.fillStyle = '#d0d3cd';
    for (const [cx, cy] of [[24, 24], [212, 24], [24, 212], [212, 212]]) ctx.fillRect(cx, cy, 20, 20);
  });
  const acWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f3ef, roughness: 0.45, metalness: 0.05 });
  const acFaceMat = new THREE.MeshStandardMaterial({ map: acPanelTex, roughness: 0.48, metalness: 0.06, side: THREE.DoubleSide });
  addBox(126, 126, 5, -245, 420, Z_CEIL - 4.5, acWhiteMat);
  const acFace = new THREE.Mesh(new THREE.PlaneGeometry(126, 126), acFaceMat);
  acFace.rotation.x = Math.PI;
  acFace.position.set(-245, 420, Z_CEIL - 7.2);
  g.add(acFace);
  // 天井点検口 (四角枠)
  const hatchMat = new THREE.MeshStandardMaterial({ color: 0xb0b58a, roughness: 0.72, side: THREE.DoubleSide });
  const hatchBorder = addBox(68, 68, 1.4, -225, 175, Z_CEIL - 2.3, hatchMat);
  const hatchInner = addBox(60, 60, 1.8, -225, 175, Z_CEIL - 2.4, oliveCeilMat);
  void hatchBorder; void hatchInner;

  // --- 3. 露出スチールH鋼ビーム (ドア上部壁から吹き抜け側柱へ水平に架渡) ---
  const steelBeamMat = new THREE.MeshStandardMaterial({ color: 0x90969c, roughness: 0.38, metalness: 0.68 });
  const beamX = -10, beamY0 = 135, beamY1 = 766, beamLen = beamY1 - beamY0, beamCy = (beamY0 + beamY1) / 2;
  addBox(30, beamLen, 5, beamX, beamCy, 956, steelBeamMat); // 上フランジ
  addBox(6, beamLen, 34, beamX, beamCy, 938, steelBeamMat); // 中央ウェブ
  addBox(30, beamLen, 5, beamX, beamCy, 920, steelBeamMat); // 下フランジ
  addBox(34, 6, 44, beamX, beamY0 + 3, 938, steelBeamMat); // 北側エンドプレート
  addBox(34, 6, 44, beamX, beamY1 - 3, 938, steelBeamMat); // 南側エンドプレート
  // 天井吊りブラケット
  for (const by of [280, 610]) {
    addBox(12, 14, 38, beamX, by, 978, steelBeamMat);
  }

  // --- 4. エレベーター右横の壁掛けサイネージ「DAIO LABO」 (y=25, x=-130) ---
  const signageTex = makeLocalTex(256, 460, (ctx, w, h) => {
    ctx.fillStyle = '#181412';
    ctx.fillRect(0, 0, w, h);
    // 上部オレンジ見出し帯
    const hdr = ctx.createLinearGradient(0, 0, w, 72);
    hdr.addColorStop(0, '#c86018');
    hdr.addColorStop(1, '#e88b2e');
    ctx.fillStyle = hdr;
    ctx.fillRect(0, 0, w, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DAIO LABO', w / 2, 39);
    // 4段の加工機紹介行
    const rows = [
      { bg: '#22384c', cap: 'UVプリンター' },
      { bg: '#4e5c24', cap: '3Dプリンター' },
      { bg: '#6e2824', cap: 'カッティング' },
      { bg: '#26445c', cap: '熱プレス機' },
    ];
    rows.forEach((r, i) => {
      const ry = 88 + i * 70;
      ctx.fillStyle = r.bg;
      ctx.fillRect(14, ry, 76, 56);
      ctx.strokeStyle = '#d4a05c';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, ry, 76, 56);
      // 機材ミニイラスト
      ctx.fillStyle = '#e8ecf0';
      ctx.fillRect(28, ry + 18, 48, 22);
      ctx.fillStyle = '#ff9838';
      ctx.fillRect(36, ry + 24, 16, 8);
      // 右テキスト
      ctx.fillStyle = '#ffd29a';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.cap, 102, ry + 16);
      ctx.fillStyle = '#dcd6cc';
      ctx.fillRect(102, ry + 28, 134, 4);
      ctx.fillRect(102, ry + 38, 118, 4);
      ctx.fillRect(102, ry + 48, 92, 4);
    });
    // 下部ブルー/ホワイト紹介写真枠
    ctx.fillStyle = '#b4d8f2';
    ctx.fillRect(14, 374, w - 28, 72);
    ctx.fillStyle = '#2d6896';
    ctx.fillRect(28, 392, 104, 42);
    ctx.fillStyle = '#f8e6d0';
    ctx.fillRect(144, 388, 86, 46);
  });
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.35, metalness: 0.45 });
  const screenMat = new THREE.MeshStandardMaterial({
    map: signageTex,
    emissive: 0xffffff,
    emissiveMap: signageTex,
    emissiveIntensity: 0.52,
    roughness: 0.25,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const monX = -96, monZ = 762, monW = 78, monH = 138;
  addBox(monW + 8, 6, monH + 8, monX, 28, monZ, bezelMat);
  const monFace = new THREE.Mesh(new THREE.PlaneGeometry(monW, monH), screenMat);
  monFace.rotation.x = Math.PI / 2;
  monFace.position.set(monX, 31.3, monZ);
  g.add(monFace);

  // --- 5. カラフルなパッチワーク2人掛けソファ (IMG_4007_6eb8127d.jpeg コーデュロイ・ボタン留め・ハの字肘掛け完全再現・1.5倍サイズ) ---
  const drawCorduroyBlock = (ctx, x, y, w, h, color, verticalRib = true) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // 柔らかなクッションの陰影
    const gr = ctx.createRadialGradient(x + w * 0.5, y + h * 0.45, Math.min(w, h) * 0.08, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.72);
    gr.addColorStop(0, 'rgba(255,255,255,0.09)');
    gr.addColorStop(1, 'rgba(0,0,0,0.13)');
    ctx.fillStyle = gr;
    ctx.fillRect(x, y, w, h);
    // コーデュロイの細い畝模様
    ctx.fillStyle = 'rgba(0,0,0,0.055)';
    if (verticalRib) {
      for (let rx = x; rx < x + w; rx += 3) ctx.fillRect(rx, y, 1, h);
    } else {
      for (let ry = y; ry < y + h; ry += 3) ctx.fillRect(x, ry, w, 1);
    }
    ctx.strokeStyle = 'rgba(30,22,16,0.22)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  };
  const makePatchMat = (tex) => new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.86,
    metalness: 0.02,
  });
  const C_OR = '#ee964c', C_CR = '#f2efe7', C_TP = '#a28260', C_RD = '#e63935', C_NV = '#2d3545', C_OL = '#9eae58';
  // 背もたれ (IMG_4007 上段8色 / 下段6色)
  const backTex = makeLocalTex(512, 256, (ctx, w, h) => {
    const topRow = [C_OR, C_CR, C_TP, C_RD, C_NV, C_OL, C_OR, C_NV];
    const botRow = [C_NV, C_OL, C_OR, C_TP, C_CR, C_RD];
    const cwTop = w / topRow.length;
    topRow.forEach((c, i) => drawCorduroyBlock(ctx, i * cwTop, 0, cwTop, h * 0.52, c, true));
    const cwBot = w / botRow.length;
    botRow.forEach((c, i) => drawCorduroyBlock(ctx, i * cwBot, h * 0.52, cwBot, h * 0.48, c, true));
  });
  // 座面クッション (IMG_4007 3段×6列)
  const seatTex = makeLocalTex(512, 320, (ctx, w, h) => {
    const rows = [
      [C_OR, C_NV, C_TP, C_RD, C_OL, C_CR],
      [C_RD, C_CR, C_OL, C_NV, C_OR, C_TP],
      [C_TP, C_NV, C_OR, C_CR, C_OL, C_RD],
    ];
    const cw = w / 6, ch = h / 3;
    rows.forEach((r, ri) => r.forEach((c, ci) => drawCorduroyBlock(ctx, ci * cw, ri * ch, cw, ch, c, true)));
  });
  // 前面スカート (IMG_4007 赤・オリーブ・トープ・紺・オレンジ・クリーム)
  const skirtTex = makeLocalTex(512, 96, (ctx, w, h) => {
    const row = [C_RD, C_OL, C_TP, C_NV, C_OR, C_CR];
    const cw = w / row.length;
    row.forEach((c, i) => drawCorduroyBlock(ctx, i * cw, 0, cw, h, c, true));
  });
  // 左右ハの字ストライプ肘掛け (IMG_4007 左: 橙・白・緑・赤 / 右: 緑・紺・白・緑)
  const makeArmTex = (colors) => makeLocalTex(128, 256, (ctx, w, h) => {
    const ch = h / colors.length;
    colors.forEach((c, i) => drawCorduroyBlock(ctx, 0, i * ch, w, ch, c, false));
  });
  const leftArmMat = makePatchMat(makeArmTex([C_RD, C_OL, C_CR, C_OR]));
  const rightArmMat = makePatchMat(makeArmTex([C_OL, C_NV, C_CR, C_OL]));
  const backMat = makePatchMat(backTex);
  const seatMat = makePatchMat(seatTex);
  const skirtMat = makePatchMat(skirtTex);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x221712, roughness: 0.55, metalness: 0.08 });
  const btnColors = [C_OL, C_RD, C_NV, C_CR, C_OR, C_TP];

  const sCx = -96, sCy = 95, sW = 192, sD = 84, sScale = 1.5;
  const sofa3Grp = new THREE.Group();
  sofa3Grp.position.set(sCx, sCy, FL_TOP);
  sofa3Grp.scale.set(sScale, sScale, sScale);
  const addSofa3Box = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    sofa3Grp.add(m);
  };
  // 脚4本 (八の字テーパー木脚)
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 2.0, 22, 10), legMat);
      leg.rotation.x = Math.PI / 2;
      leg.rotation.z = sx * -0.06;
      leg.position.set(sx * 76, sy * 27, 11);
      sofa3Grp.add(leg);
    }
  }
  // 前面・下部ベース (パッチワークスカート)
  addSofa3Box(sW - 22, sD - 6, 16, 0, 0, 27, skirtMat);
  // 座面クッション (ふっくら丸み＋ボタン留め 2×5個)
  addSofa3Box(sW - 28, sD - 18, 17, 0, 5, 43, seatMat);
  const seatInnerW = sW - 28, seatInnerD = sD - 18;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      const btn = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 8, 8),
        new THREE.MeshStandardMaterial({ color: btnColors[(r * 3 + c) % btnColors.length], roughness: 0.65 })
      );
      btn.scale.set(1, 1, 0.45);
      btn.position.set(
        -seatInnerW / 2 + ((c + 1) / 6) * seatInnerW,
        5 - seatInnerD / 2 + ((r + 1) / 3) * seatInnerD,
        51.8
      );
      sofa3Grp.add(btn);
    }
  }
  // 背もたれ (軽くリクライニング＋くるみボタン6個)
  const backW = sW - 24, backH = 58;
  const backCush = new THREE.Mesh(new THREE.BoxGeometry(backW, 20, backH), backMat);
  backCush.position.set(0, -26, 69);
  backCush.rotation.x = 0.14;
  sofa3Grp.add(backCush);
  for (let c = 0; c < 6; c++) {
    const btn = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 8, 8),
      new THREE.MeshStandardMaterial({ color: btnColors[c % btnColors.length], roughness: 0.65 })
    );
    btn.scale.set(1, 0.45, 1);
    btn.position.set(-backW / 2 + ((c + 0.8) / 6.6) * backW, -15.6, 68);
    sofa3Grp.add(btn);
  }
  // 左右ストライプ肘掛け (外へ軽く広がるハの字シルエット)
  for (const side of [-1, 1]) {
    const armMat = side === -1 ? leftArmMat : rightArmMat;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(17, sD - 2, 48), armMat);
    arm.position.set(side * (sW / 2 - 9), 1, 45);
    arm.rotation.y = side * 0.18;
    sofa3Grp.add(arm);
    const armCap = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, sD - 4, 12), armMat);
    armCap.position.set(side * (sW / 2 - 5), 1, 68);
    sofa3Grp.add(armCap);
  }
  // ソファ背後に立てかけた「DAIO LABO」ミニボード
  const cardTex = makeLocalTex(128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#e8dfd0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6c5a44';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DAIO LABO', w / 2, h / 2);
  });
  const cardMesh = new THREE.Mesh(
    new THREE.BoxGeometry(36, 3, 28),
    new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.72 })
  );
  cardMesh.position.set(56, -40, 96);
  cardMesh.rotation.x = 0.12;
  sofa3Grp.add(cardMesh);
  g.add(sofa3Grp);
  addSolidBox(sCx - (sW * sScale) / 2, sCx + (sW * sScale) / 2, sCy - (sD * sScale) / 2, sCy + (sD * sScale) / 2, Z0, FL_TOP + 100 * sScale);

  // --- 6. 東側壁 (x=50, y=25..650) + 白枠両開きガラス扉 (DAIO LABO 入口) ---
  const wallWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe6e7e2, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
  const doorFrameWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f2ed, roughness: 0.42, metalness: 0.06, side: THREE.DoubleSide });
  const glassPaneMat = new THREE.MeshStandardMaterial({
    color: 0xdff0f8,
    transparent: true,
    opacity: 0.24,
    roughness: 0.08,
    metalness: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.28, metalness: 0.76, side: THREE.DoubleSide });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.72 });
  const wx = 50, wallT = 16;
  const dy0 = 140, dy1 = 470, dzTop = 845;
  // 北袖壁・南袖壁・上部垂れ壁
  addBox(wallT, dy0 - 25, H, wx, (25 + dy0) / 2, Z0 + H / 2, wallWhiteMat);
  addSolidBox(wx - wallT / 2, wx + wallT / 2, 25, dy0, Z0, Z_CEIL);
  addBox(wallT, 650 - dy1, H, wx, (dy1 + 650) / 2, Z0 + H / 2, wallWhiteMat);
  addSolidBox(wx - wallT / 2, wx + wallT / 2, dy1, 650, Z0, Z_CEIL);
  addBox(wallT, dy1 - dy0, Z_CEIL - dzTop, wx, (dy0 + dy1) / 2, (dzTop + Z_CEIL) / 2, wallWhiteMat);
  // 巾木
  addBox(wallT + 3, dy0 - 25, 11, wx, (25 + dy0) / 2, FL_TOP + 5.5, baseboardMat);
  addBox(wallT + 3, 650 - dy1, 11, wx, (dy1 + 650) / 2, FL_TOP + 5.5, baseboardMat);

  // 吹き抜け南東コーナーの濃い木目柱 (x=46..104, y=648..756)
  const darkWoodBase = getTex('proc:woodwall');
  const darkWoodMat = new THREE.MeshStandardMaterial({ map: darkWoodBase, color: 0x7c482c, roughness: 0.68, metalness: 0.04, side: THREE.DoubleSide });
  addBox(60, 112, H, 76, 704, Z0 + H / 2, darkWoodMat);
  addSolidBox(46, 106, 648, 760, Z0, Z_CEIL);

  // 固定白アルミ外枠 + ステンレス下枠
  const jamb = 10, hdrH = 10, sillH = 3;
  addBox(22, jamb, dzTop - Z0, wx, dy0 + jamb / 2, (Z0 + dzTop) / 2, doorFrameWhiteMat);
  addBox(22, jamb, dzTop - Z0, wx, dy1 - jamb / 2, (Z0 + dzTop) / 2, doorFrameWhiteMat);
  addBox(22, dy1 - dy0, hdrH, wx, (dy0 + dy1) / 2, dzTop - hdrH / 2, doorFrameWhiteMat);
  addBox(24, dy1 - dy0, sillH, wx, (dy0 + dy1) / 2, FL_TOP + sillH / 2, silverMat);

  // 両開き白枠ガラスドア (doorDefs 経由で開閉可能)
  const innerY0 = dy0 + jamb, innerY1 = dy1 - jamb;
  const leafW = (innerY1 - innerY0) / 2 - 1;
  const leafZ0 = FL_TOP + sillH, leafZ1 = dzTop - hdrH;
  const leafH = leafZ1 - leafZ0;
  const leafCz = (leafZ0 + leafZ1) / 2;
  const makeGlassLeaf = (dirY) => {
    const lg = new THREE.Group();
    const stile = 15, rail = 17, th = 7;
    const my = dirY * (leafW / 2);
    // 左右縦框・上下横框・クリアガラス・レバーハンドル
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(th, stile, leafH), doorFrameWhiteMat);
    s1.position.set(0, dirY * (stile / 2), leafCz);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(th, stile, leafH), doorFrameWhiteMat);
    s2.position.set(0, dirY * (leafW - stile / 2), leafCz);
    const rT = new THREE.Mesh(new THREE.BoxGeometry(th, leafW - stile * 2, rail), doorFrameWhiteMat);
    rT.position.set(0, my, leafZ1 - rail / 2);
    const rB = new THREE.Mesh(new THREE.BoxGeometry(th, leafW - stile * 2, rail + 6), doorFrameWhiteMat);
    rB.position.set(0, my, leafZ0 + (rail + 6) / 2);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(2.5, leafW - stile * 2 + 2, leafH - rail * 2 - 4), glassPaneMat);
    pane.position.set(0, my, leafCz + 3);
    const hndY = dirY * (leafW - stile / 2);
    const hnd1 = new THREE.Mesh(new THREE.BoxGeometry(12, 4, 24), silverMat);
    hnd1.position.set(-6, hndY, Z0 + 165);
    const hnd2 = new THREE.Mesh(new THREE.BoxGeometry(12, 4, 24), silverMat);
    hnd2.position.set(6, hndY, Z0 + 165);
    lg.add(s1, s2, rT, rB, pane, hnd1, hnd2);
    return lg;
  };
  const doorAabb = {
    minx: wx - 8, maxx: wx + 8,
    miny: dy0, maxy: dy1,
    z0: Z0, z1: dzTop,
    cx: wx, cy: (dy0 + dy1) / 2,
  };
  const dCenter = { x: wx, y: (dy0 + dy1) / 2 };
  const dNrm = { x: 1, y: 0 };
  const grpL = new THREE.Group();
  grpL.position.set(wx, innerY0, 0);
  grpL.add(makeGlassLeaf(1));
  doorDefs.push({ group: grpL, kind: 'swing', swingDir: -1, center: dCenter, nrm: dNrm, aabb: doorAabb });
  const grpR = new THREE.Group();
  grpR.position.set(wx, innerY1, 0);
  grpR.add(makeGlassLeaf(-1));
  doorDefs.push({ group: grpR, kind: 'swing', swingDir: 1, center: dCenter, nrm: dNrm, aabb: doorAabb });

  // DAIO LABO 室内床: IMG_6925_c0b1d58d.jpeg 準拠の温かみのあるミディアムウォールナット狭幅木目フローリング (東西方向)
  const laboWoodTex = makeLocalTex(512, 512, (ctx, w, h) => {
    const tones = ['#8b7052', '#7a5f43', '#987d5e', '#6f553b', '#866b4e', '#a18666'];
    const rows = 12;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -((r * 113) % 210);
      let idx = r * 3;
      while (x < w) {
        const pw = 140 + ((idx * 53 + r * 29) % 130);
        const col = tones[(idx + r) % tones.length];
        ctx.fillStyle = col;
        ctx.fillRect(x, r * rh, pw, rh);
        // リアルな木目ストリーク
        for (let i = 0; i < 18; i++) {
          const gy = r * rh + ((i * 7 + idx * 3) % Math.floor(rh - 2));
          ctx.strokeStyle = i % 3 === 0 ? 'rgba(42,26,14,0.20)' : 'rgba(232,208,176,0.12)';
          ctx.lineWidth = 1 + (i % 2) * 0.6;
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.bezierCurveTo(x + pw * 0.33, gy + ((i % 2 ? 1 : -1) * 4), x + pw * 0.66, gy + ((i % 2 ? -1 : 1) * 3), x + pw, gy);
          ctx.stroke();
        }
        // 目地
        ctx.strokeStyle = 'rgba(40,26,14,0.34)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x, r * rh, pw, rh);
        x += pw;
        idx++;
      }
    }
  }, 6.0, 3.2);
  const laboWoodFloorMat = new THREE.MeshStandardMaterial({
    map: laboWoodTex,
    roughness: 0.68,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  // x=54..2214, y=-447..650 (両開き白ガラス扉の敷居 x=50 直後から東壁・南壁・北壁まで敷き詰め)
  addBox(2160, 1097, 2.4, 1134, 101.5, FL_TOP - 1.2, laboWoodFloorMat);

  // DAIO LABO 室内壁・天井: IMG_0359_c828aa31.jpeg / screenshot_1 準拠
  // 赤丸(北壁・天井): 明るく滑らかなマットライムオリーブグリーン / 青丸(東壁・南壁): クリーンな白壁 + 白巾木
  const laboWallTex = makeLocalTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b6c13c';
    ctx.fillRect(0, 0, w, h);
    // 塗装の微細な均一粒子のみ (ムラ・継ぎ目を抑える)
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,240,0.025)' : 'rgba(90,100,20,0.025)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, 4, 2);
  const laboWallMat = new THREE.MeshStandardMaterial({
    map: laboWallTex,
    emissive: 0x2d320d,
    emissiveIntensity: 0.14,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const laboCeilMat = new THREE.MeshStandardMaterial({
    map: laboWallTex,
    emissive: 0x3e4612,
    emissiveIntensity: 0.28,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const laboWhiteWallMat = new THREE.MeshStandardMaterial({
    color: 0xefefe9,
    emissive: 0x1a1a18,
    emissiveIntensity: 0.08,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const laboBaseMat = new THREE.MeshStandardMaterial({ color: 0xf0f1ec, roughness: 0.55, metalness: 0.04, side: THREE.DoubleSide });
  const lwH = Z_CEIL - FL_TOP;
  const lwCz = (FL_TOP + Z_CEIL) / 2;
  // 北壁 (緑, y=-448.5, x=58..2178) & 南壁 (白, y=648.5, x=58..2178)
  addBox(2120, 2.2, lwH, 1118, -448.5, lwCz, laboWallMat);
  addBox(2120, 3.0, 12, 1118, -447.2, FL_TOP + 6, laboBaseMat);
  addBox(2120, 2.2, lwH, 1118, 648.5, lwCz, laboWhiteWallMat);
  addBox(2120, 3.0, 12, 1118, 647.2, FL_TOP + 6, laboBaseMat);
  // 東壁 (白, x=2176.5, 東窓 y=-315..-105, z=590..910 は完全に開口維持)
  addBox(2.2, 135, lwH, 2176.5, -382.5, lwCz, laboWhiteWallMat);
  addBox(3.0, 135, 12, 2175.2, -382.5, FL_TOP + 6, laboBaseMat);
  addBox(2.2, 755, lwH, 2176.5, 272.5, lwCz, laboWhiteWallMat);
  addBox(3.0, 755, 12, 2175.2, 272.5, FL_TOP + 6, laboBaseMat);
  addBox(2.2, 210, 590 - FL_TOP, 2176.5, -210, (FL_TOP + 590) / 2, laboWhiteWallMat);
  addBox(3.0, 210, 12, 2175.2, -210, FL_TOP + 6, laboBaseMat);
  addBox(2.2, 210, Z_CEIL - 910, 2176.5, -210, (910 + Z_CEIL) / 2, laboWhiteWallMat);
  // 西側入口壁の内側面 (白, x=59.2, 扉開口 y=140..470 は維持)
  addBox(2.0, 590, lwH, 59.2, -155, lwCz, laboWhiteWallMat);
  addBox(2.0, 180, lwH, 59.2, 560, lwCz, laboWhiteWallMat);
  addBox(2.0, 330, Z_CEIL - dzTop, 59.2, 305, (dzTop + Z_CEIL) / 2, laboWhiteWallMat);
  addBox(2.8, 590, 12, 60.2, -155, FL_TOP + 6, laboBaseMat);
  addBox(2.8, 180, 12, 60.2, 560, FL_TOP + 6, laboBaseMat);

  // DAIO LABO 天井全体 (緑, x=58..2178, y=-450..650 — 既存木目スラブ下面・隙間を完全に覆う)
  addBox(2120, 1100, 2.4, 1118, 100, Z_CEIL - 3.5, laboCeilMat);
  // 作業機キャビネット (ガラス越しに見える白キャビネット)
  addBox(120, 180, 118, 280, 440, FL_TOP + 59, new THREE.MeshStandardMaterial({ color: 0xe6e8e4, roughness: 0.52 }));
  addSolidBox(220, 340, 350, 530, Z0, Z0 + 130);

  // --- 7. 右側吹き抜けアルミ水平手すり + 手前床〜天井通しの角柱 (y=758, x=-415..48 のみ — 西側 x=-715..-415 は通行用に開放) ---
  const ry = 758, rX0 = -415, rX1 = 48;
  const rTopZ = FL_TOP + 162; // 手すり高さ ~108cm 相当
  const rLen = rX1 - rX0;
  // 横レール3本 (上端笠木 + 中段2本)
  addBox(rLen, 8, 8, (rX0 + rX1) / 2, ry, rTopZ, silverMat);
  addBox(rLen, 5, 5, (rX0 + rX1) / 2, ry, FL_TOP + 106, silverMat);
  addBox(rLen, 5, 5, (rX0 + rX1) / 2, ry, FL_TOP + 52, silverMat);
  // 支柱 + 丸ベースプレート
  for (const px of [-240, -60, 44]) {
    addBox(7, 7, 162, px, ry, FL_TOP + 81, silverMat);
    const bp = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 3, 14), silverMat);
    bp.rotation.x = Math.PI / 2;
    bp.position.set(px, ry, FL_TOP + 1.5);
    g.add(bp);
  }
  // 手前角の床〜天井通しシルバー角柱 (37_a1ad55d7.jpeg 右手前の印象的な縦柱)
  addBox(14, 14, H, -415, ry, Z0 + H / 2, silverMat);
  const colBp = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 3.5, 16), silverMat);
  colBp.rotation.x = Math.PI / 2;
  colBp.position.set(-415, ry, FL_TOP + 1.8);
  g.add(colBp);
  // 吹き抜け転落防止の当たり判定 (手すり区間のみ)
  addSolidBox(rX0, rX1, ry - 12, ry + 14, Z0, Z0 + 210);

  // --- 8. 吹き抜け天井の放射状フラワーシャンデリア (612321712.436255_e09f37b0 中央上再現・黒ワイヤーなし・PointLightゼロ) ---
  const chGrp = new THREE.Group();
  chGrp.position.set(-280, 945, 996); // 天井下面から吊り下げ
  const chChromeMat = new THREE.MeshStandardMaterial({ color: 0xd6dce2, roughness: 0.22, metalness: 0.88 });
  const chPlateMat = new THREE.MeshStandardMaterial({ color: 0xf0f1ec, roughness: 0.45, metalness: 0.12 });
  const chBulbMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  const chRimMat = new THREE.MeshBasicMaterial({ color: 0xffe8b8, transparent: true, opacity: 0.45 });
  // 天井丸メダリオン・フランジ + 細い吊りロッド + 中央ハブ
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 4, 24), chPlateMat);
  canopy.rotation.x = Math.PI / 2;
  canopy.position.z = -2;
  const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(28, 1.8, 8, 28), chChromeMat);
  canopyRing.position.z = -4.2;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 165, 8), chChromeMat);
  rod.rotation.x = Math.PI / 2;
  rod.position.z = -84;
  const hub = new THREE.Mesh(new THREE.SphereGeometry(9.5, 14, 12), chChromeMat);
  hub.position.z = -165;
  chGrp.add(canopy, canopyRing, rod, hub);
  // 放射状3段アーム + 温かい白いガラスの丸花びら電球 (計24灯)
  const tiers = [
    { count: 12, radius: 92, dz: -10, bulbR: 9.2 },
    { count: 8, radius: 60, dz: 10, bulbR: 8.4 },
    { count: 4, radius: 30, dz: -24, bulbR: 7.8 },
  ];
  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + tier.radius * 0.02;
      const tipX = Math.cos(a) * tier.radius;
      const tipY = Math.sin(a) * tier.radius;
      const tipZ = -165 + tier.dz;
      const armLen = Math.hypot(tipX, tipY, tier.dz);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, armLen, 6), chChromeMat);
      arm.position.set(tipX * 0.5, tipY * 0.5, -165 + tier.dz * 0.5);
      const dir = new THREE.Vector3(tipX, tipY, tier.dz).normalize();
      arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(tier.bulbR, 12, 10), chBulbMat);
      bulb.scale.set(1.2, 1.2, 0.55); // 花びら/ディスク状のガラスシェード
      bulb.position.set(tipX, tipY, tipZ);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(tier.bulbR * 1.45, 10, 8), chRimMat);
      halo.scale.set(1.2, 1.2, 0.48);
      halo.position.set(tipX, tipY, tipZ);
      chGrp.add(arm, bulb, halo);
    }
  }
  // 吹き抜けフラワーシャンデリアの温かい発光グロー & 実光源 (夜にロビー吹き抜け全体を照らす)
  const flChLight = new THREE.PointLight(0xffebc2, 9.5, 22, 1.4);
  flChLight.position.set(0, 0, -172);
  chGrp.add(flChLight);
  addGlowHaloSprite(chGrp, 0, 0, -168, 290, 0xffe4ad, 0.34, 2.5, 1.45);
  addGlowHaloSprite(chGrp, 0, 0, -165, 165, 0xfff8e6, 0.44, 2.1, 1.35);
  g.add(chGrp);

  // --- 9. 3F 西側廊下 & 縦長ガラス張り会議室 (1Fガラス室と同等スケール x=-2400..-850, y=-450..320 / IMG_0356・0358準拠) ---
  const makeScaledCarpetMat = (w, h) => {
    const t = carpetTex.clone();
    t.repeat.set((w / 1034) * 5.4, (h / 755) * 3.9);
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI / 4;
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({
      map: t,
      roughness: 0.9,
      metalness: 0.01,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
  };
  // 非重複3分割でエレベーターホール床(x=-980..54, y=25..780)とシームレス接続
  addBox(1445, 1212, 2.4, -1702.5, 156, FL_TOP - 1.2, makeScaledCarpetMat(1445, 1212)); // x=-2425..-980, y=-450..762
  addBox(130, 475, 2.4, -915, -212.5, FL_TOP - 1.2, makeScaledCarpetMat(130, 475));      // x=-980..-850, y=-450..25
  addBox(449, 937, 2.4, -2649.5, 293.5, FL_TOP - 1.2, makeScaledCarpetMat(449, 937)); // x=-2874..-2425, y=-175..762
  // 3F エレベーター扉前ポケット (x=-480..-270, y=-60..25) の木目スラブ露出を3Fカーペット＋ステンレス敷居で完全カバー
  addBox(210, 68, 6.5, -375, -9, FL_TOP - 3.25, makeScaledCarpetMat(210, 68));        // y=-43..25: 廊下と同柄カーペット
  addBox(210, 17, 6.2, -375, -51.5, FL_TOP - 3.4, silverMat);                         // y=-60..-43: ステンレスエレベーター敷居
  addBox(210, 2.2, 6.6, -375, -43.0, FL_TOP - 3.2, silverMat);                        // カーペット・敷居の見切り目地バー
  addBox(94, 40, 12, -2827, 665, 506, laboWhiteWallMat); // 廊下拡張部西端の床スラブ下地補完

  // 会議室 & 廊下マテリアル
  const walnutFrameMat = new THREE.MeshStandardMaterial({ color: 0x3e2a20, roughness: 0.45, metalness: 0.08, side: THREE.DoubleSide });
  const meetingGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdaf0ea,
    transparent: true,
    opacity: 0.16,
    roughness: 0.06,
    metalness: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const meetingCeilWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f2ed,
    emissive: 0x1e1f1c,
    emissiveIntensity: 0.14,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const downlightMat = new THREE.MeshBasicMaterial({ color: 0xfff9e8 });
  const downlightTrimMat = new THREE.MeshStandardMaterial({ color: 0xd8dbd6, roughness: 0.4, metalness: 0.3 });

  // 縦長会議室領域 (1Fガラス室 -2448..-850 と同サイズ感): x=-2400..-850 (15.5m), y=-450..320 (7.7m)
  const mrX0 = -2400, mrX1 = -850, mrY0 = -450, mrY1 = 320;
  const mrW = mrX1 - mrX0, mrD = mrY1 - mrY0;
  const mrCx = (mrX0 + mrX1) / 2, mrCy = (mrY0 + mrY1) / 2;

  // 北壁 (緑, y=-448.5) + 白巾木 + 北東角の緑柱 + 火災報知器・コンセント (IMG_0358 左側)
  addBox(mrW - 14, 2.6, lwH, mrCx, mrY0 + 1.5, lwCz, laboWallMat);
  addBox(mrW - 14, 3.6, 12, mrCx, mrY0 + 2.8, FL_TOP + 6, laboBaseMat);
  addSolidBox(mrX0, mrX1, mrY0 - 6, mrY0 + 6, Z0, Z_CEIL);
  // 北東角の緑角柱 (東白壁の内側に配置してZファイティングを完全解消)
  addBox(38, 38, lwH, mrX1 - 26, mrY0 + 21, lwCz, laboWallMat);
  addBox(40, 40, 12, mrX1 - 26, mrY0 + 21, FL_TOP + 6, laboBaseMat);
  // 緑壁下部の白い丸センサー & コンセント
  const alarmDisc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 3, 18), laboBaseMat);
  alarmDisc.position.set(mrX1 - 88, mrY0 + 4.5, FL_TOP + 54);
  g.add(alarmDisc);
  const alarmDot = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 3.8, 12), new THREE.MeshStandardMaterial({ color: 0xbac0bc, roughness: 0.5 }));
  alarmDot.position.set(mrX1 - 88, mrY0 + 4.7, FL_TOP + 54);
  g.add(alarmDot);
  addBox(8, 3.2, 13, mrX1 - 64, mrY0 + 4.2, FL_TOP + 34, laboBaseMat);

  // 西壁 (白, x=-2398.5 — 3Fトイレ東壁側を仕上げ)
  addBox(4, mrD, lwH, mrX0 + 2, mrCy, lwCz, laboWhiteWallMat);
  addBox(5.2, mrD, 12, mrX0 + 3, mrCy, FL_TOP + 6, laboBaseMat);
  addSolidBox(mrX0 - 6, mrX0 + 6, mrY0, mrY1, Z0, Z_CEIL);

  // 東壁 (白, x=-853 — エレベーターホール北壁 x=-850 と面一で接続 & 室内側は2連壁掛けTV面)
  addBox(6, mrD, lwH, mrX1 - 3, mrCy, lwCz, laboWhiteWallMat);
  addBox(7.2, mrD, 12, mrX1 - 4, mrCy, FL_TOP + 6, laboBaseMat);
  addSolidBox(mrX1 - 6, mrX1 + 6, mrY0, mrY1, Z0, Z_CEIL);

  // 2連壁掛け大型サイネージモニター (東壁内側・西向き -X)
  // 1台目(左・北側): 公式ホームページ https://www.daiomfg.co.jp/
  // 2台目(右・南側): ネットショップ https://order.daiomfg.co.jp
  const make3FSignageTex = (cfg) => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 600;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const render = (bannerImg) => {
      const w = c.width, h = c.height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // ブラウザ風アドレスバー
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, w, 54);
      const dots = ['#ef4444', '#f59e0b', '#22c55e'];
      dots.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(24 + i * 20, 27, 6.5, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(96, 11, w - 124, 32, 16); ctx.fill();
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🔒  ${cfg.urlLabel}`, 116, 27);

      // 公式ヘッダーバー
      ctx.fillStyle = cfg.headerBg;
      ctx.fillRect(0, 54, w, 56);
      ctx.fillStyle = cfg.headerFg;
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(cfg.headerTitle, 28, 82);
      ctx.fillStyle = cfg.navFg;
      ctx.font = '600 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(cfg.headerNav, w - 26, 82);
      ctx.textAlign = 'left';

      // メインビジュアル (実サイトの公式バナーを中央に高精細描画)
      const areaY = 110, areaH = h - 110 - 58;
      ctx.fillStyle = cfg.areaBg;
      ctx.fillRect(0, areaY, w, areaH);
      if (bannerImg && bannerImg.naturalWidth > 0) {
        const iw = bannerImg.naturalWidth, ih = bannerImg.naturalHeight;
        const scale = Math.min((w - 28) / iw, (areaH - 16) / ih);
        const dw = iw * scale, dh = ih * scale;
        ctx.drawImage(bannerImg, (w - dw) / 2, areaY + (areaH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 44px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(cfg.fallbackTitle, w / 2, areaY + areaH * 0.42);
        ctx.fillStyle = '#475569';
        ctx.font = '600 24px system-ui, sans-serif';
        ctx.fillText(cfg.fallbackSub, w / 2, areaY + areaH * 0.62);
        ctx.textAlign = 'left';
      }

      // 下部アクションバー
      ctx.fillStyle = cfg.footerBg;
      ctx.fillRect(0, h - 58, w, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cfg.footerCta, w / 2, h - 29);
      ctx.textAlign = 'left';
      tex.needsUpdate = true;
    };
    render(null);
    load3FAssetImg(cfg.bannerPath, (img) => render(img));
    return tex;
  };

  const hpSignTex = make3FSignageTex({
    urlLabel: 'https://www.daiomfg.co.jp/',
    headerBg: '#ffffff',
    headerFg: '#d9483b',
    navFg: '#334155',
    headerTitle: '株式会社 大王製作所  OFFICIAL HP',
    headerNav: '製作事例   大王の特徴   商品・サービス   会社情報   お問い合わせ',
    areaBg: '#f8fafc',
    bannerPath: 'assets/signage_3f/hp_banner_02.jpg',
    fallbackTitle: '株式会社 大王製作所',
    fallbackSub: 'パーツ販売・オリジナルグッズ製作・体験ギフト',
    footerBg: '#d9483b',
    footerCta: 'タップ / クリックで公式ホームページ（www.daiomfg.co.jp）を開く ↗',
  });
  const shopSignTex = make3FSignageTex({
    urlLabel: 'https://order.daiomfg.co.jp',
    headerBg: '#1e5b73',
    headerFg: '#ffffff',
    navFg: '#dbeafe',
    headerTitle: '大王製作所 ネットショップ（B2B SHOP）',
    headerNav: '新商品   キーホルダー   ボールチェーン   スナップフック   ログイン',
    areaBg: '#f8fafc',
    bannerPath: 'assets/signage_3f/shop_banner_06.jpg',
    fallbackTitle: '大王製作所 B2B ネットショップ',
    fallbackSub: 'お得意様専用 会員制オンラインストア',
    footerBg: '#0f766e',
    footerCta: 'タップ / クリックでネットショップを開く',
  });

  const tvFrameMat = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.35, metalness: 0.25 });
  const makeSignMat = (tex) => new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.54,
    roughness: 0.18,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const hpSignMat = makeSignMat(hpSignTex);
  const shopSignMat = makeSignMat(shopSignTex);
  const tvCableMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.7 });
  const tvZ = FL_TOP + 232;
  const tvW = 231, tvH = 138; // 1.5倍サイズ (154x92 → 231x138)、東壁中心 mrCy(-65) に左右均等配置
  const tvGap = 10;
  for (const [tvY, scrMat, kind] of [
    [mrCy - (tvW + tvGap) / 2, hpSignMat, 'hp'],
    [mrCy + (tvW + tvGap) / 2, shopSignMat, 'shop'],
  ]) {
    addBox(5.5, tvW, tvH, mrX1 - 10, tvY, tvZ, tvFrameMat);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(tvW - 9, tvH - 9), scrMat);
    scr.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    scr.position.set(mrX1 - 13.0, tvY, tvZ);
    scr.userData.hall3FKind = kind;
    g.add(scr);
    hall3FPickables.push(scr);
    addBox(6, tvW, 2.8, mrX1 - 10.2, tvY, tvZ - tvH / 2 - 0.5, silverMat);
    for (const cy of [-62, 52]) {
      addBox(2.0, 2.0, 14, mrX1 - 7.5, tvY + cy, tvZ - tvH / 2 - 7, tvCableMat);
    }
  }
  // 2連TV下の中央ガラス棚 + シルバー縦マウント柱 + 小型カメラ/スピーカー (東壁中心 mrCy = -65)
  const shelfY = mrCy, shelfZ = FL_TOP + 124;
  const shelfGlassMat = new THREE.MeshStandardMaterial({ color: 0xcbe0de, transparent: true, opacity: 0.42, roughness: 0.12, metalness: 0.35, side: THREE.DoubleSide });
  addBox(26, 112, 2.2, mrX1 - 19, shelfY, shelfZ, shelfGlassMat);
  const mountPost = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 34, 16), silverMat);
  mountPost.rotation.x = Math.PI / 2;
  mountPost.position.set(mrX1 - 12, shelfY, shelfZ + 17);
  g.add(mountPost);
  const camPuck = new THREE.Mesh(new THREE.SphereGeometry(5.5, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.4, metalness: 0.3 }));
  camPuck.position.set(mrX1 - 20, shelfY, shelfZ + 6);
  g.add(camPuck);

  // 会議室の南側ガラス壁 (y=320, 縦長 x=-2400..-850: 濃茶扉入口 → 白ピアー → 3連FIXガラス窓 → 東端白壁)
  const mrDoorX0 = -2400, mrDoorX1 = -2242, mrDoorTop = FL_TOP + 340;
  const mrWinX0 = -2148, mrWinX1 = -1269, mrWinZ0 = FL_TOP + 24, mrWinZ1 = FL_TOP + 362;
  // 入口開口上枠 + 上部白壁 + 濃茶木目ドア枠
  addBox(mrDoorX1 - mrDoorX0, 14, Z_CEIL - mrDoorTop, (mrDoorX0 + mrDoorX1) / 2, mrY1, (mrDoorTop + Z_CEIL) / 2, laboWhiteWallMat);
  addBox(12, 20, mrDoorTop - Z0, mrDoorX0 + 6, mrY1, (Z0 + mrDoorTop) / 2, walnutFrameMat);
  addBox(12, 20, mrDoorTop - Z0, mrDoorX1 - 6, mrY1, (Z0 + mrDoorTop) / 2, walnutFrameMat);
  addBox(mrDoorX1 - mrDoorX0, 20, 10, (mrDoorX0 + mrDoorX1) / 2, mrY1, mrDoorTop - 5, walnutFrameMat);
  // 入口扉: ダークブラウン木目＋左縦長クリームすりガラススリット＋レバーハンドル＋上部小プレート (タップ/クリックで室内側 -Y へ開閉)
  {
    const dInnerX0 = mrDoorX0 + 12;
    const dInnerX1 = mrDoorX1 - 12;
    const dw = dInnerX1 - dInnerX0; // 134
    const dh = mrDoorTop - 10 - FL_TOP; // 330
    const dCz = FL_TOP + dh / 2;
    const dTh = 9;
    const doorWoodTex = makeLocalTex(256, 512, (ctx, w, h) => {
      ctx.fillStyle = '#38241d';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 4) {
        const v = Math.sin(x * 0.14) * 0.5 + Math.cos(x * 0.37) * 0.5;
        ctx.fillStyle = v > 0 ? 'rgba(84,54,42,0.18)' : 'rgba(22,12,8,0.20)';
        ctx.fillRect(x, 0, 3, h);
      }
      ctx.strokeStyle = 'rgba(20,11,8,0.65)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    });
    const mrDoorWoodMat = new THREE.MeshStandardMaterial({ map: doorWoodTex, roughness: 0.48, metalness: 0.06, side: THREE.DoubleSide });
    const mrDoorSlitMat = new THREE.MeshStandardMaterial({
      color: 0xf4ebd3,
      emissive: 0x6e644a,
      emissiveIntensity: 0.32,
      roughness: 0.28,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const mrDoorTrimMat = new THREE.MeshStandardMaterial({ color: 0x221510, roughness: 0.55 });
    const mrDoorGrp = new THREE.Group();
    // 右(東)蝶番 x=dInnerX1、扉板は -X 方向へ伸びる (左側にスリット・ハンドル)
    mrDoorGrp.position.set(dInnerX1, mrY1, 0);
    const leafBody = new THREE.Mesh(new THREE.BoxGeometry(dw - 1.5, dTh, dh - 1.5), mrDoorWoodMat);
    leafBody.position.set(-dw / 2, 0, dCz);
    mrDoorGrp.add(leafBody);
    // 左側縦長スリット (扉左端から約25%位置: x_local = -dw * 0.74)
    const slitX = -dw * 0.74;
    const slitW = 12, slitH = dh - 32;
    const slitBorder = new THREE.Mesh(new THREE.BoxGeometry(slitW + 4, dTh + 0.8, slitH + 4), mrDoorTrimMat);
    slitBorder.position.set(slitX, 0, dCz);
    const slitGlass = new THREE.Mesh(new THREE.BoxGeometry(slitW, dTh + 1.4, slitH), mrDoorSlitMat);
    slitGlass.position.set(slitX, 0, dCz);
    mrDoorGrp.add(slitBorder, slitGlass);
    // 上部中央の小さな2連アイコンプレート (廊下側 +Y 面)
    const badgeDarkMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.45, metalness: 0.2 });
    for (const bx of [-dw * 0.52, -dw * 0.43]) {
      const bPlate = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 16), silverMat);
      bPlate.position.set(bx, dTh / 2 + 0.7, FL_TOP + dh * 0.81);
      const bCore = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.6, 8), badgeDarkMat);
      bCore.position.set(bx, dTh / 2 + 0.8, FL_TOP + dh * 0.81);
      mrDoorGrp.add(bPlate, bCore);
    }
    // 左側クロームレバーハンドル + サムターン錠 (表裏両面)
    const hBaseX = -dw + 15;
    const hZ = FL_TOP + dh * 0.46;
    for (const sideY of [1, -1]) {
      const esc = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 2.2, 14), silverMat);
      esc.position.set(hBaseX, sideY * (dTh / 2 + 1.1), hZ);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 7, 10), silverMat);
      neck.position.set(hBaseX, sideY * (dTh / 2 + 4.5), hZ);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(26, 2.8, 3.2), silverMat);
      lever.position.set(hBaseX + 11, sideY * (dTh / 2 + 7.5), hZ + 2);
      const lockCyl = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.4, 12), silverMat);
      lockCyl.position.set(hBaseX, sideY * (dTh / 2 + 1.2), hZ + 14);
      mrDoorGrp.add(esc, neck, lever, lockCyl);
    }
    doorDefs.push({
      group: mrDoorGrp,
      kind: 'swing',
      swingDir: 1,
      fixedSwing: 1, // 常に北側(-Y) = 会議室内側へ開く
      center: { x: (dInnerX0 + dInnerX1) / 2, y: mrY1 },
      nrm: { x: 0, y: 1 },
      aabb: { minx: dInnerX0, maxx: dInnerX1, miny: mrY1 - 8, maxy: mrY1 + 8, z0: Z0, z1: mrDoorTop },
    });
  }
  // 白壁ピアー (x=-2242..-2148)
  addBox(mrWinX0 - mrDoorX1, 14, lwH, (mrDoorX1 + mrWinX0) / 2, mrY1, lwCz, laboWhiteWallMat);
  addBox(mrWinX0 - mrDoorX1, 16.5, 12, (mrDoorX1 + mrWinX0) / 2, mrY1, FL_TOP + 6, laboBaseMat);
  addSolidBox(mrDoorX1, mrWinX0, mrY1 - 8, mrY1 + 8, Z0, Z_CEIL);
  // 縦長大型3連FIXガラス窓 (x=-2148..-1269、一番右の4枚目は白壁へ変更)
  addBox(mrWinX1 - mrWinX0, 14, mrWinZ0 - Z0, (mrWinX0 + mrWinX1) / 2, mrY1, (Z0 + mrWinZ0) / 2, laboWhiteWallMat);
  addBox(mrWinX1 - mrWinX0, 16.5, 12, (mrWinX0 + mrWinX1) / 2, mrY1, FL_TOP + 6, laboBaseMat);
  addBox(mrWinX1 - mrWinX0, 14, Z_CEIL - mrWinZ1, (mrWinX0 + mrWinX1) / 2, mrY1, (mrWinZ1 + Z_CEIL) / 2, laboWhiteWallMat);
  // 濃茶木目外枠 + 中間縦框2本(3連分割) + 白インナー枠 + 透過ガラス板
  addBox(mrWinX1 - mrWinX0, 18, 8, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ0 + 4, walnutFrameMat);
  addBox(mrWinX1 - mrWinX0, 18, 8, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ1 - 4, walnutFrameMat);
  const mrBayCount = 3;
  const mrBayW = (mrWinX1 - mrWinX0) / mrBayCount;
  for (let i = 0; i <= mrBayCount; i++) {
    const px = mrWinX0 + i * mrBayW;
    addBox(i === 0 || i === mrBayCount ? 8 : 10, 18, mrWinZ1 - mrWinZ0, px + (i === 0 ? 4 : i === mrBayCount ? -4 : 0), mrY1, (mrWinZ0 + mrWinZ1) / 2, walnutFrameMat);
  }
  addBox(mrWinX1 - mrWinX0 - 16, 10, 4.5, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ0 + 10.2, doorFrameWhiteMat);
  addBox(mrWinX1 - mrWinX0 - 16, 10, 4.5, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ1 - 10.2, doorFrameWhiteMat);
  addBox(mrWinX1 - mrWinX0 - 22, 2.2, mrWinZ1 - mrWinZ0 - 24, (mrWinX0 + mrWinX1) / 2, mrY1, (mrWinZ0 + mrWinZ1) / 2, meetingGlassMat);
  addSolidBox(mrWinX0, mrWinX1, mrY1 - 8, mrY1 + 8, Z0, Z_CEIL);
  // 東端白コーナー壁 (x=-1269..-850: 旧4枚目ガラス窓区間を白壁化)
  addBox(mrX1 - mrWinX1, 14, lwH, (mrWinX1 + mrX1) / 2, mrY1, lwCz, laboWhiteWallMat);
  addBox(mrX1 - mrWinX1, 16.5, 12, (mrWinX1 + mrX1) / 2, mrY1, FL_TOP + 6, laboBaseMat);
  addSolidBox(mrWinX1, mrX1, mrY1 - 8, mrY1 + 8, Z0, Z_CEIL);

  // 会議室天井全体 (北側緑下がり天井 + 南側白天井 + 4方向AC×2 + 埋め込みダウンライト)
  addBox(mrW, 210, 40, mrCx, mrY0 + 105, Z_CEIL - 20, laboCeilMat);
  addBox(mrW, mrD - 210, 2.4, mrCx, mrY0 + 210 + (mrD - 210) / 2, Z_CEIL - 2.0, meetingCeilWhiteMat);
  for (const acX of [-1960, -1260]) {
    addBox(118, 118, 5, acX, mrY0 + 105, Z_CEIL - 42.5, acWhiteMat);
    const mrAcFace = new THREE.Mesh(new THREE.PlaneGeometry(118, 118), acFaceMat);
    mrAcFace.rotation.x = Math.PI;
    mrAcFace.position.set(acX, mrY0 + 105, Z_CEIL - 45.2);
    g.add(mrAcFace);
  }
  for (const dlx of [-2180, -1620, -1040]) {
    for (const [dly, dlz] of [[-330, Z_CEIL - 41.2], [-70, Z_CEIL - 3.6], [175, Z_CEIL - 3.6]]) {
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), downlightTrimMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.set(dlx, dly, dlz);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), downlightMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(dlx, dly, dlz - 0.3);
      g.add(trim, disc);
    }
  }

  // 会議室テーブル＆カラフルオフィスチェア (添付写真準拠: 淡木目カーブ連結テーブル＋白丸脚＋透明アクリル仕切り＋4色キャスターチェア10脚)
  {
    const mrTH = 146; // テーブル天板上面高さ (FL_TOP + 146, 3Fスケール準拠)
    const mrTopThick = 6.2;
    const ashWoodTex = makeLocalTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#e7dfd1';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        const wave = Math.sin(y * 0.065) * 0.5 + Math.cos(y * 0.19) * 0.5;
        ctx.fillStyle = wave > 0.15 ? 'rgba(202,188,166,0.28)' : 'rgba(255,250,242,0.24)';
        ctx.fillRect(0, y, w, 2.2);
      }
      for (let i = 0; i < 42; i++) {
        const gy = (i * 19 + 7) % h;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(176,158,132,0.26)' : 'rgba(255,252,245,0.22)';
        ctx.lineWidth = 1.2 + (i % 2) * 0.7;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.3, gy + ((i % 2 ? 1 : -1) * 9), w * 0.7, gy + ((i % 2 ? -1 : 1) * 7), w, gy);
        ctx.stroke();
      }
    }, 1, 1);
    ashWoodTex.wrapS = ashWoodTex.wrapT = THREE.RepeatWrapping;
    const ashTopMat = new THREE.MeshStandardMaterial({ map: ashWoodTex, roughness: 0.40, metalness: 0.04, side: THREE.DoubleSide });
    const ashEdgeMat = new THREE.MeshStandardMaterial({ color: 0xd9cebc, roughness: 0.48, metalness: 0.04 });
    const legWhiteMat = new THREE.MeshStandardMaterial({ color: 0xedeff2, roughness: 0.32, metalness: 0.24 });
    const wheelDarkMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.65, metalness: 0.1 });
    const acrylicDivMat = new THREE.MeshStandardMaterial({
      color: 0xeaf6f4,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const acrylicEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xdff2ef,
      transparent: true,
      opacity: 0.55,
      roughness: 0.1,
      metalness: 0.2,
    });

    const addBeanTable = (cx, cy, len, halfW, bend) => {
      const shape = new THREE.Shape();
      const segs = 48;
      for (let i = 0; i <= segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        const px = Math.cos(t) * (len / 2);
        const py = Math.sin(t) * halfW + bend * Math.cos(t * 2) * 0.52;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      const topGeo = new THREE.ExtrudeGeometry(shape, {
        depth: mrTopThick,
        bevelEnabled: true,
        bevelThickness: 0.8,
        bevelSize: 0.8,
        bevelSegments: 2,
      });
      const uv = topGeo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) / 280, uv.getY(i) / 200);
      }
      uv.needsUpdate = true;
      const topMesh = new THREE.Mesh(topGeo, [ashTopMat, ashEdgeMat]);
      topMesh.position.set(cx, cy, FL_TOP + mrTH - mrTopThick);
      g.add(topMesh);

      // 白スチール丸脚 4本 (カーブ形状の内側に収まるよう配置)
      const legH = mrTH - mrTopThick - 2;
      const legPts = [
        [-len * 0.36, bend * 0.22 + halfW * 0.45],
        [-len * 0.36, bend * 0.22 - halfW * 0.45],
        [len * 0.36, bend * 0.22 + halfW * 0.45],
        [len * 0.36, bend * 0.22 - halfW * 0.45],
      ];
      for (const [lx, ly] of legPts) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 4.6, legH, 14), legWhiteMat);
        leg.rotation.x = Math.PI / 2;
        leg.position.set(cx + lx, cy + ly, FL_TOP + 2 + legH / 2);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.8, 2.4, 14), wheelDarkMat);
        foot.rotation.x = Math.PI / 2;
        foot.position.set(cx + lx, cy + ly, FL_TOP + 1.2);
        g.add(leg, foot);
      }
    };

    // 3連カーブ連結テーブル (S字ウェーブ配置: x=-2060..-1120、入口扉スイング・東サイネージ前とも十分な通路確保)
    addBeanTable(-1905, mrCy, 314, 84, 44);
    addBeanTable(-1590, mrCy, 314, 84, -44);
    addBeanTable(-1275, mrCy, 314, 84, 44);

    // 机上にネット検索できるノートパソコンを配置 (アクリル板2枚は撤去)
    {
      const lapX = -1655, lapY = -18, lapZ = FL_TOP + mrTH + 0.8;
      const lw = 58, ld = 40, baseH = 2.4, lh = 37;
      const laptopGrp = new THREE.Group();
      laptopGrp.position.set(lapX, lapY, lapZ);
      laptopGrp.rotation.z = 0.42; // 南西 (入口・ユーザー立位置側) 向き

      const aluMat = new THREE.MeshStandardMaterial({ color: 0xd6dbe2, roughness: 0.28, metalness: 0.72 });
      const bezelMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.35, metalness: 0.25 });
      const kbTex = makeLocalTex(512, 320, (ctx, w, h) => {
        ctx.fillStyle = '#cfd5dd';
        ctx.fillRect(0, 0, w, h);
        // キーボード凹み
        ctx.fillStyle = '#bcc3cc';
        ctx.beginPath(); ctx.roundRect(26, 20, w - 52, 166, 8); ctx.fill();
        // キー配列 (5段)
        ctx.fillStyle = '#1f242c';
        const rows = [14, 14, 13, 12, 7];
        rows.forEach((cols, r) => {
          const ky = 28 + r * 31;
          const kw = (w - 72 - (cols - 1) * 5) / cols;
          for (let c = 0; c < cols; c++) {
            const kx = 36 + c * (kw + 5);
            ctx.beginPath(); ctx.roundRect(kx, ky, kw, 25, 4); ctx.fill();
          }
        });
        // トラックパッド
        ctx.fillStyle = '#c4cbd4';
        ctx.strokeStyle = '#9aa3b0';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(w / 2 - 74, 202, 148, 96, 8); ctx.fill(); ctx.stroke();
      });
      const kbMat = new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.42, metalness: 0.22 });

      const lapScreenTex = makeLocalTex(1024, 640, (ctx, w, h) => {
        // クリーンなWeb検索トップ画面
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        // ブラウザ上部タブバー
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, w, 52);
        ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(24 + i * 20, 26, 6.5, 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(96, 10, 280, 42, [10, 10, 0, 0]); ctx.fill();
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 17px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔍  Web検索 - ブラウザ', 116, 30);

        // アドレスバー
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 52, w, 46);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(24, 60, w - 48, 30, 15); ctx.fill();
        ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#64748b';
        ctx.font = '500 16px system-ui, sans-serif';
        ctx.fillText('https://www.google.com', 44, 75);

        // 中央ロゴ風タイトル
        ctx.textAlign = 'center';
        const letters = [['W', '#2563eb'], ['e', '#ef4444'], ['b', '#f59e0b'], [' 検', '#2563eb'], ['索', '#16a34a']];
        ctx.font = 'bold 72px system-ui, -apple-system, sans-serif';
        let lx = w / 2 - 145;
        for (const [ch, col] of letters) {
          ctx.fillStyle = col;
          ctx.textAlign = 'left';
          ctx.fillText(ch, lx, 226);
          lx += ctx.measureText(ch).width + 2;
        }

        // 検索バー
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(140, 286, w - 280, 74, 37); ctx.fill();
        ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#64748b';
        ctx.font = '500 24px system-ui, sans-serif';
        ctx.fillText('🔍  キーワードを入力してネット検索...', 176, 323);

        // ボタン2つ
        const drawBtn = (bx, label, bg, fg) => {
          ctx.fillStyle = bg;
          ctx.beginPath(); ctx.roundRect(bx, 396, 220, 52, 26); ctx.fill();
          ctx.fillStyle = fg;
          ctx.font = 'bold 20px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(label, bx + 110, 422);
        };
        drawBtn(w / 2 - 236, 'Google 検索', '#2563eb', '#ffffff');
        drawBtn(w / 2 + 16, '大王製作所 HP', '#f1f5f9', '#1e293b');

        // 下部ガイドバー
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, h - 62, w, 62);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('クリック / タップしてノートPCでネット検索する ↗', w / 2, h - 31);
        ctx.textAlign = 'left';
      });
      const lapScreenMat = new THREE.MeshStandardMaterial({
        map: lapScreenTex,
        emissive: 0xffffff,
        emissiveMap: lapScreenTex,
        emissiveIntensity: 0.62,
        roughness: 0.16,
        metalness: 0.06,
        side: THREE.DoubleSide,
      });

      // ノートPC本体ベース + キーボード上面
      const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(lw, ld, baseH), aluMat);
      baseMesh.position.set(0, 0, baseH / 2);
      baseMesh.userData.hall3FKind = 'laptop';
      const kbPlane = new THREE.Mesh(new THREE.PlaneGeometry(lw - 2, ld - 2), kbMat);
      kbPlane.position.set(0, 0, baseH + 0.15);
      kbPlane.userData.hall3FKind = 'laptop';
      // ヒンジバー
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, lw * 0.72, 10), bezelMat);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(0, -ld / 2 + 1.2, baseH + 0.4);
      laptopGrp.add(baseMesh, kbPlane, hinge);

      // ディスプレイ蓋 (約107°開き: 上端が -Y 側へ 17° 傾斜)
      const lidGrp = new THREE.Group();
      lidGrp.position.set(0, -ld / 2 + 1.2, baseH + 0.4);
      lidGrp.rotation.x = 0.30;
      const lidShell = new THREE.Mesh(new THREE.BoxGeometry(lw, 1.6, lh), aluMat);
      lidShell.position.set(0, -0.8, lh / 2);
      lidShell.userData.hall3FKind = 'laptop';
      const lidBezel = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.8, 0.5, lh - 0.8), bezelMat);
      lidBezel.position.set(0, 0.1, lh / 2);
      lidBezel.userData.hall3FKind = 'laptop';
      const lidScr = new THREE.Mesh(new THREE.PlaneGeometry(lw - 4.0, lh - 4.2), lapScreenMat);
      lidScr.rotation.x = Math.PI / 2;
      lidScr.position.set(0, 0.45, lh / 2 + 0.4);
      lidScr.userData.hall3FKind = 'laptop';
      lidScr.userData.isLaptopScreen = true;
      lidGrp.add(lidShell, lidBezel, lidScr);
      laptopGrp.add(lidGrp);

      g.add(laptopGrp);
      hall3FPickables.push(baseMesh, kbPlane, lidShell, lidBezel, lidScr);
    }

    // カラフル人間工学オフィスチェア (写真準拠: ライム / スカイブルー / マゼンタ / ディープティール + 白5本脚キャスター)
    // ローカル +X が正面、背もたれは -X 側
    const mrChairMats = {
      lime: new THREE.MeshStandardMaterial({ color: 0xb8cf1b, roughness: 0.72, metalness: 0.02 }),
      sky: new THREE.MeshStandardMaterial({ color: 0x0096db, roughness: 0.72, metalness: 0.02 }),
      pink: new THREE.MeshStandardMaterial({ color: 0xd82884, roughness: 0.72, metalness: 0.02 }),
      teal: new THREE.MeshStandardMaterial({ color: 0x00658f, roughness: 0.72, metalness: 0.02 }),
    };
    const addMeetingChair = (cx, cy, rotZ, colorKey) => {
      const cg = new THREE.Group();
      cg.position.set(cx, cy, FL_TOP);
      cg.rotation.z = rotZ;
      const fabricMat = mrChairMats[colorKey] || mrChairMats.lime;

      // 白5本脚キャスターベース
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.2, 10, 14), legWhiteMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, 0, 22);
      cg.add(hub);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + 0.3;
        const armGrp = new THREE.Group();
        armGrp.rotation.z = ang;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(36, 5.2, 4.6), legWhiteMat);
        arm.rotation.y = 0.14;
        arm.position.set(19, 0, 18.5);
        const casterStem = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 6, 8), legWhiteMat);
        casterStem.rotation.x = Math.PI / 2;
        casterStem.position.set(35, 0, 12.5);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 5.4, 12), wheelDarkMat);
        wheel.position.set(35, 0, 6.2);
        const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5.8, 10), legWhiteMat);
        wheelHub.position.set(35, 0, 6.2);
        armGrp.add(arm, casterStem, wheel, wheelHub);
        cg.add(armGrp);
      }

      // 昇降ガスシリンダー & 座面下メカ
      const post = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 66, 12), legWhiteMat);
      post.rotation.x = Math.PI / 2;
      post.position.set(0, 0, 54);
      const mech = new THREE.Mesh(new THREE.BoxGeometry(32, 26, 8), legWhiteMat);
      mech.position.set(-2, 0, 85);
      cg.add(post, mech);

      // 座面クッション (丸みのある前面エッジ付き)
      const seat = new THREE.Mesh(new THREE.BoxGeometry(64, 68, 10), fabricMat);
      seat.position.set(3, 0, 92);
      const frontLip = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.0, 68, 12), fabricMat);
      frontLip.position.set(35, 0, 92);
      cg.add(seat, frontLip);

      // カーブしたハイバック背もたれシェル (背面フレーム + 曲面クッション + 丸みのある上縁)
      const backGrp = new THREE.Group();
      backGrp.position.set(-28, 0, 94);
      backGrp.rotation.y = -0.15;
      const backBody = new THREE.Mesh(new THREE.BoxGeometry(9.5, 62, 74), fabricMat);
      backBody.position.set(0, 0, 39);
      const backTop = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 62, 12), fabricMat);
      backTop.position.set(0, 0, 76);
      // 左右の柔らかなサイド丸み
      for (const sy of [-31, 31]) {
        const sideEdge = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 74, 10), fabricMat);
        sideEdge.rotation.x = Math.PI / 2;
        sideEdge.position.set(0.6, sy, 39);
        backGrp.add(sideEdge);
      }
      backGrp.add(backBody, backTop);
      cg.add(backGrp);

      g.add(cg);
    };

    // 全10脚をテーブル中心向き(内向き)にバランス配置
    const mrChairSpecs = [
      // 西端 (+X向き)
      [-2102, mrCy + 22, -0.14, 'lime'],
      // 北側 4脚 (+Y向き: テーブルに向かって着座)
      [-1915, mrCy - 144, Math.PI / 2 - 0.12, 'sky'],
      [-1685, mrCy - 118, Math.PI / 2 + 0.15, 'pink'],
      [-1495, mrCy - 118, Math.PI / 2 - 0.15, 'lime'],
      [-1265, mrCy - 144, Math.PI / 2 + 0.12, 'sky'],
      // 南側 4脚 (-Y向き: テーブルに向かって着座)
      [-1915, mrCy + 144, -Math.PI / 2 + 0.12, 'teal'],
      [-1685, mrCy + 162, -Math.PI / 2 - 0.15, 'lime'],
      [-1495, mrCy + 162, -Math.PI / 2 + 0.15, 'sky'],
      [-1265, mrCy + 144, -Math.PI / 2 - 0.12, 'pink'],
      // 東端 (-X向き)
      [-1078, mrCy + 22, Math.PI + 0.14, 'teal'],
    ];
    for (const [cx, cy, rz, col] of mrChairSpecs) {
      addMeetingChair(cx, cy, rz, col);
    }

    // テーブル本体の当たり判定 (外周4辺を快適に回遊可能)
    addSolidBox(-2055, -1125, mrCy - 102, mrCy + 102, Z0, FL_TOP + mrTH + 12);
  }

  // 廊下南側の白壁: x=-2874..-717 を手すりライン y=758 で完全面一化 & 右端柱との隙間解消
  const swY = 758;
  const swDX0 = -1280, swDX1 = -950, swDZTop = 845; // 白枠両開きガラスドア (内開き / DAIO LABO と同寸 3.3m)
  // 東端白袖壁 (-950..-717) + 黒壁白壁柱(x=-835..-717, y=831)へ繋ぐ東端塞ぎ壁 (左の隙間完全解消)
  addBox(233, 14, lwH, -833.5, swY, lwCz, laboWhiteWallMat);
  addBox(233, 16.5, 12, -833.5, swY, FL_TOP + 6, laboBaseMat);
  addSolidBox(-950, -717, swY - 7, swY + 7, Z0, Z_CEIL);
  addBox(14, 80, lwH, -724, 798, lwCz, laboWhiteWallMat);
  addBox(16.5, 80, 12, -724, 798, FL_TOP + 6, laboBaseMat);
  addSolidBox(-731, -717, 758, 838, Z0, Z_CEIL);
  // ガラスドア上部垂れ壁 (-1280..-950)
  addBox(swDX1 - swDX0, 14, Z_CEIL - swDZTop, (swDX0 + swDX1) / 2, swY, (swDZTop + Z_CEIL) / 2, laboWhiteWallMat);
  // 西側連続白壁 (-2874..-1280 — 旧半開き白扉を撤去してフラット化)
  addBox(swDX0 - (-2874), 14, lwH, (-2874 + swDX0) / 2, swY, lwCz, laboWhiteWallMat);
  addBox(swDX0 - (-2874), 16.5, 12, (-2874 + swDX0) / 2, swY, FL_TOP + 6, laboBaseMat);
  addSolidBox(-2874, swDX0, swY - 7, swY + 7, Z0, Z_CEIL);
  // 西階段角 (x=-2875, y=650) から面一南壁 (y=758) へ繋ぐ西端塞ぎ壁
  addBox(12, 114, lwH, -2874, 704, lwCz, laboWhiteWallMat);
  addBox(14.5, 114, 12, -2874, 704, FL_TOP + 6, laboBaseMat);
  addSolidBox(-2882, -2868, 648, 764, Z0, Z_CEIL);

  // 赤枠位置: 白枠両開きガラスドア (両扉とも南室側 +Y へ内開き固定)
  const swJamb = 10, swHdrH = 10, swSillH = 3;
  addBox(swJamb, 22, swDZTop - Z0, swDX0 + swJamb / 2, swY, (Z0 + swDZTop) / 2, doorFrameWhiteMat);
  addBox(swJamb, 22, swDZTop - Z0, swDX1 - swJamb / 2, swY, (Z0 + swDZTop) / 2, doorFrameWhiteMat);
  addBox(swDX1 - swDX0, 22, swHdrH, (swDX0 + swDX1) / 2, swY, swDZTop - swHdrH / 2, doorFrameWhiteMat);
  addBox(swDX1 - swDX0, 24, swSillH, (swDX0 + swDX1) / 2, swY, FL_TOP + swSillH / 2, silverMat);
  const swInnerX0 = swDX0 + swJamb, swInnerX1 = swDX1 - swJamb;
  const swLeafW = (swInnerX1 - swInnerX0) / 2 - 1;
  const swLeafZ0 = FL_TOP + swSillH, swLeafZ1 = swDZTop - swHdrH;
  const swLeafH = swLeafZ1 - swLeafZ0;
  const swLeafCz = (swLeafZ0 + swLeafZ1) / 2;
  const makeCorridorGlassLeaf = (dirX) => {
    const lg = new THREE.Group();
    const stile = 15, rail = 17, th = 7;
    const mx = dirX * (swLeafW / 2);
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(stile, th, swLeafH), doorFrameWhiteMat);
    s1.position.set(dirX * (stile / 2), 0, swLeafCz);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(stile, th, swLeafH), doorFrameWhiteMat);
    s2.position.set(dirX * (swLeafW - stile / 2), 0, swLeafCz);
    const rT = new THREE.Mesh(new THREE.BoxGeometry(swLeafW - stile * 2, th, rail), doorFrameWhiteMat);
    rT.position.set(mx, 0, swLeafZ1 - rail / 2);
    const rB = new THREE.Mesh(new THREE.BoxGeometry(swLeafW - stile * 2, th, rail + 6), doorFrameWhiteMat);
    rB.position.set(mx, 0, swLeafZ0 + (rail + 6) / 2);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(swLeafW - stile * 2 + 2, 2.5, swLeafH - rail * 2 - 4), glassPaneMat);
    pane.position.set(mx, 0, swLeafCz + 3);
    const hndX = dirX * (swLeafW - stile / 2);
    const hnd1 = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 24), silverMat);
    hnd1.position.set(hndX, -6, Z0 + 165);
    const hnd2 = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 24), silverMat);
    hnd2.position.set(hndX, 6, Z0 + 165);
    lg.add(s1, s2, rT, rB, pane, hnd1, hnd2);
    return lg;
  };
  const swDoorAabb = {
    minx: swDX0, maxx: swDX1,
    miny: swY - 8, maxy: swY + 8,
    z0: Z0, z1: swDZTop,
    cx: (swDX0 + swDX1) / 2, cy: swY,
  };
  const swCenter = { x: (swDX0 + swDX1) / 2, y: swY };
  const swNrm = { x: 0, y: 1 };
  const swGrpW = new THREE.Group();
  swGrpW.position.set(swInnerX0, swY, 0);
  swGrpW.add(makeCorridorGlassLeaf(1));
  doorDefs.push({ group: swGrpW, kind: 'swing', swingDir: 1, fixedSwing: 1, center: swCenter, nrm: swNrm, aabb: swDoorAabb });
  const swGrpE = new THREE.Group();
  swGrpE.position.set(swInnerX1, swY, 0);
  swGrpE.add(makeCorridorGlassLeaf(-1));
  doorDefs.push({ group: swGrpE, kind: 'swing', swingDir: -1, fixedSwing: 1, center: swCenter, nrm: swNrm, aabb: swDoorAabb });

  // 廊下・西ロビー天井 (面一化した南壁 y=758 に合わせて全面ホワイト) + エレベーターホール入口の緑下がり天井ヘッダー
  addBox(874, 442, 2.4, -2437, 541, Z_CEIL - 2.0, meetingCeilWhiteMat);
  addBox(1150, 442, 2.4, -1425, 541, Z_CEIL - 2.0, meetingCeilWhiteMat);
  addBox(474, 495, 2.4, -2637, 72.5, Z_CEIL - 2.0, laboCeilMat);
  addBox(265, 444, 46, -887.5, 540, Z_CEIL - 23, laboCeilMat);

  // --- 10. 3F 西ロビー右側の収納部屋 & 洗面ミニキッチン (IMG_0357 / screenshot_3 再現) ---
  // 収納部屋ブロック: x=-2635..-2402, y=65..320 (会議室西壁 x=-2400 に密着、扉開口を開けて内部収納棚を配置)
  const stX0 = -2635, stX1 = -2402, stY0 = 65, stY1 = 320;
  const stW = stX1 - stX0, stD = stY1 - stY0;
  const stCx = (stX0 + stX1) / 2, stCy = (stY0 + stY1) / 2;
  const stDoorY0 = 84, stDoorY1 = 300, stDoorH = 385;
  const stDoorX = stX0 - 3;
  const stJambW = 5, stHeaderH = 6, stSillH = 2.5;
  const stZ0 = FL_TOP, stZ1 = FL_TOP + stDoorH;
  // 南面・北面・東奥面・西袖壁(扉開口 y:84..300 を確保)の白壁 + 白巾木
  addBox(stW, 10, lwH, stCx, stY1 - 5, lwCz, laboWhiteWallMat);
  addBox(stW + 2, 12.5, 12, stCx, stY1 - 5, FL_TOP + 6, laboBaseMat);
  addBox(stW, 10, lwH, stCx, stY0 + 5, lwCz, laboWhiteWallMat);
  addBox(stW + 2, 12.5, 12, stCx, stY0 + 5, FL_TOP + 6, laboBaseMat);
  addBox(6, stD - 20, lwH, stX1 - 3, stCy, lwCz, laboWhiteWallMat);
  addBox(8, stD - 20, 12, stX1 - 4, stCy, FL_TOP + 6, laboBaseMat);
  // 西面: 扉開口(y:84..300, z:FL_TOP..stZ1)を残して南北袖壁と上部垂れ壁のみ配置
  addBox(10, stDoorY0 - stY0, lwH, stX0 + 5, (stY0 + stDoorY0) / 2, lwCz, laboWhiteWallMat);
  addBox(12.5, stDoorY0 - stY0, 12, stX0 + 5, (stY0 + stDoorY0) / 2, FL_TOP + 6, laboBaseMat);
  addBox(10, stY1 - stDoorY1, lwH, stX0 + 5, (stDoorY1 + stY1) / 2, lwCz, laboWhiteWallMat);
  addBox(12.5, stY1 - stDoorY1, 12, stX0 + 5, (stDoorY1 + stY1) / 2, FL_TOP + 6, laboBaseMat);
  addBox(10, stDoorY1 - stDoorY0, Z_CEIL - stZ1, stX0 + 5, (stDoorY0 + stDoorY1) / 2, (stZ1 + Z_CEIL) / 2, laboWhiteWallMat);
  // 室内天井・ダウンライト & 外周壁のみの当たり判定 (中へ覗き込み可能)
  addBox(stW - 4, stD - 4, 2, stCx, stCy, Z_CEIL - 2, meetingCeilWhiteMat);
  {
    const stDlTrim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), downlightTrimMat);
    stDlTrim.rotation.x = Math.PI / 2;
    stDlTrim.position.set(-2545, stCy, Z_CEIL - 3.6);
    const stDlDisc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), downlightMat);
    stDlDisc.rotation.x = Math.PI / 2;
    stDlDisc.position.set(-2545, stCy, Z_CEIL - 3.9);
    g.add(stDlTrim, stDlDisc);
  }
  addSolidBox(stX0 - 2, stX1, stY1 - 10, stY1 + 2, Z0, Z_CEIL);
  addSolidBox(stX0 - 2, stX1, stY0 - 2, stY0 + 10, Z0, Z_CEIL);
  addSolidBox(stX0 - 4, stX0 + 10, stY0, stDoorY0, Z0, Z_CEIL);
  addSolidBox(stX0 - 4, stX0 + 10, stDoorY1, stY1, Z0, Z_CEIL);

  // 収納部屋内の大型5段スチール収納棚 + 段ボール箱・ファイル・収納ケース
  {
    const rackX0 = -2492, rackX1 = -2410, rackY0 = 86, rackY1 = 298;
    const rackW = rackX1 - rackX0, rackD = rackY1 - rackY0;
    const rackCx = (rackX0 + rackX1) / 2, rackCy = (rackY0 + rackY1) / 2;
    const rackH = 330;
    const rackPostMat = new THREE.MeshStandardMaterial({ color: 0xb6bcc2, roughness: 0.38, metalness: 0.62 });
    const rackBoardMat = new THREE.MeshStandardMaterial({ color: 0xdcc8a8, roughness: 0.72, metalness: 0.04 });
    const boxCraftMat = new THREE.MeshStandardMaterial({ color: 0xc29b68, roughness: 0.85 });
    const boxWhiteMat = new THREE.MeshStandardMaterial({ color: 0xefefe9, roughness: 0.65 });
    const binNavyMat = new THREE.MeshStandardMaterial({ color: 0x2d4662, roughness: 0.52 });
    const binderMats = [
      new THREE.MeshStandardMaterial({ color: 0x2e649c, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0x3b7a54, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0xb84c3e, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.55 }),
    ];
    for (const px of [rackX0 + 3, rackX1 - 3]) {
      for (const py of [rackY0 + 3, rackCy, rackY1 - 3]) {
        addBox(5, 5, rackH, px, py, FL_TOP + rackH / 2, rackPostMat);
      }
    }
    const tiers = [FL_TOP + 22, FL_TOP + 96, FL_TOP + 170, FL_TOP + 244, FL_TOP + 318];
    for (const tz of tiers) {
      addBox(rackW, rackD, 5, rackCx, rackCy, tz, rackBoardMat);
    }
    // 1段目 (最下段): 大型収納コンテナ・段ボール
    addBox(64, 58, 46, rackCx, 128, tiers[0] + 25.5, binNavyMat);
    addBox(64, 58, 46, rackCx, 194, tiers[0] + 25.5, binNavyMat);
    addBox(62, 54, 44, rackCx, 258, tiers[0] + 24.5, boxCraftMat);
    // 2段目: 書類アーカイブ箱 × 3
    for (const by of [122, 192, 260]) {
      addBox(58, 52, 42, rackCx, by, tiers[1] + 23.5, boxWhiteMat);
      addBox(2, 22, 10, rackCx - 29.5, by, tiers[1] + 28, new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.6 }));
    }
    // 3段目: カラーA4ファイルバインダー列 + 備品箱
    for (let i = 0; i < 10; i++) {
      addBox(46, 8.5, 48, rackCx - 4, 104 + i * 11, tiers[2] + 26.5, binderMats[i % binderMats.length]);
    }
    addBox(54, 62, 36, rackCx, 256, tiers[2] + 20.5, boxCraftMat);
    // 4段目: 段ボール箱・備品ボックス
    addBox(56, 60, 42, rackCx, 128, tiers[3] + 23.5, boxCraftMat);
    addBox(54, 52, 38, rackCx, 196, tiers[3] + 21.5, boxWhiteMat);
    addBox(56, 56, 40, rackCx, 258, tiers[3] + 22.5, boxCraftMat);
    // 5段目 (最上段): ストック用段ボール
    addBox(54, 64, 38, rackCx, 140, tiers[4] + 21.5, boxCraftMat);
    addBox(54, 64, 38, rackCx, 232, tiers[4] + 21.5, boxWhiteMat);
    addSolidBox(rackX0 - 4, stX1, rackY0 - 4, rackY1 + 4, Z0, Z0 + rackH + 20);
  }

  // 西面 (x=-2635) の収納扉: IMG_6908_051c6e59.jpeg / 扉2 と同一の濃茶縦木目4パネル両開き扉 (タップ/クリック開閉)
  g.add(createDoor2FrameThree(stDoorX, stDoorY0, stDoorY1, stZ0, stZ1, 12, stJambW, stHeaderH, stSillH));
  const stInnerY0 = stDoorY0 + stJambW;
  const stInnerY1 = stDoorY1 - stJambW;
  const stLeafW = (stInnerY1 - stInnerY0) / 2;
  const stLeafZ0 = stZ0 + stSillH;
  const stLeafZ1 = stZ1 - stHeaderH;
  const stLeafH = stLeafZ1 - stLeafZ0;
  const stCenterZ = (stLeafZ0 + stLeafZ1) / 2;
  const stDoorAabb = {
    minx: stDoorX - 8, maxx: stDoorX + 8,
    miny: stDoorY0, maxy: stDoorY1,
    z0: Z0, z1: stZ1,
    cx: stDoorX, cy: (stDoorY0 + stDoorY1) / 2,
  };
  const stDoorCenter = { x: stDoorX, y: (stDoorY0 + stDoorY1) / 2 };
  const stDoorNrm = { x: -1, y: 0 };
  const stLeafL = createDoor2LeafThree(stLeafW, stLeafH, 8, stCenterZ, 1);
  stLeafL.position.set(stDoorX - 1, stInnerY0, 0);
  const stLeafR = createDoor2LeafThree(stLeafW, stLeafH, 8, stCenterZ, -1);
  stLeafR.position.set(stDoorX - 1, stInnerY1, 0);
  doorDefs.push({ group: stLeafL, kind: 'swing', swingDir: 1, fixedSwing: 1, center: stDoorCenter, nrm: stDoorNrm, aabb: stDoorAabb });
  doorDefs.push({ group: stLeafR, kind: 'swing', swingDir: -1, fixedSwing: 1, center: stDoorCenter, nrm: stDoorNrm, aabb: stDoorAabb });

  // 右奥の洗面・ミニキッチンカウンター (x=-2462..-2402, y=-172..48, IMG_0357 右奥)
  const cabGlossMat = new THREE.MeshStandardMaterial({ color: 0x1e2526, roughness: 0.2, metalness: 0.38, side: THREE.DoubleSide });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f0, roughness: 0.28, metalness: 0.05 });
  const sinkSteelMat = new THREE.MeshStandardMaterial({ color: 0x9fa6ab, roughness: 0.26, metalness: 0.78 });
  const vkX0 = -2462, vkX1 = -2403, vkY0 = -172, vkY1 = 48;
  const vkW = vkX1 - vkX0, vkD = vkY1 - vkY0, vkCx = (vkX0 + vkX1) / 2, vkCy = (vkY0 + vkY1) / 2;
  // 巾木・黒鏡面下キャビネット・白い天板カウンター
  addBox(vkW - 6, vkD, 14, vkCx + 3, vkCy, FL_TOP + 7, new THREE.MeshStandardMaterial({ color: 0x121516, roughness: 0.7 }));
  addBox(vkW, vkD, 114, vkCx, vkCy, FL_TOP + 71, cabGlossMat);
  // キャビネット扉目地 & 細いシルバー取手
  for (const dy of [-98, -26, 44]) {
    addBox(1.4, 1.8, 110, vkX0 - 0.6, dy, FL_TOP + 71, new THREE.MeshStandardMaterial({ color: 0x0c0e0f, roughness: 0.9 }));
  }
  addBox(1.4, vkD - 4, 1.6, vkX0 - 0.6, vkCy, FL_TOP + 88, new THREE.MeshStandardMaterial({ color: 0x0c0e0f, roughness: 0.9 }));
  for (const hy of [-135, -62, 10]) {
    addBox(1.8, 28, 1.6, vkX0 - 1.4, hy, FL_TOP + 120, silverMat);
  }
  // 白カウンター天板 + ステンレスシンク + クローム水栓
  addBox(vkW + 4, vkD + 2, 7, vkCx - 1, vkCy, FL_TOP + 131.5, counterTopMat);
  addBox(34, 62, 1.8, vkCx + 2, -64, FL_TOP + 134.8, sinkSteelMat);
  addBox(28, 54, 1.4, vkCx + 2, -64, FL_TOP + 135.4, new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.45, metalness: 0.6 }));
  const fRiser = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.4, 34, 12), silverMat);
  fRiser.rotation.x = Math.PI / 2;
  fRiser.position.set(vkX1 - 12, -64, FL_TOP + 152);
  const fSpout = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 18, 10), silverMat);
  fSpout.rotation.z = Math.PI / 2;
  fSpout.position.set(vkX1 - 21, -64, FL_TOP + 167);
  g.add(fRiser, fSpout);
  addSolidBox(vkX0 - 2, vkX1 + 2, vkY0 - 2, vkY1 + 2, Z0, Z0 + 136);

  // ミニキッチン上の白い下がり天井 + 埋め込みダウンライト2灯 (IMG_0357 右上)
  addBox(86, 232, 44, -2445, -58, Z_CEIL - 22, meetingCeilWhiteMat);
  for (const dlY of [-122, -4]) {
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), downlightTrimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(-2445, dlY, Z_CEIL - 44.6);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), downlightMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(-2445, dlY, Z_CEIL - 44.9);
    g.add(trim, disc);
  }

  // 3F 会議室サイネージ & ノートPC: CSS3D で壁面TV・PCディスプレイへ完全固定 (移動してもついてこない / Safari別画面なし)
  const DAIO_HP_URL = 'https://www.daiomfg.co.jp/';
  const DAIO_SHOP_URL = 'https://order.daiomfg.co.jp';
  let hall3FInsert = null;

  const getHall3FPose = (obj, kind) => {
    if (kind === 'laptop') {
      // 実際の3DノートPC画面メッシュ(lidScr)のワールド行列から位置・傾き・サイズを完全一致取得
      const scrMesh = hall3FPickables.find((m) => m.userData && m.userData.isLaptopScreen);
      if (scrMesh) {
        world.updateMatrixWorld(true);
        const gp = scrMesh.geometry && scrMesh.geometry.parameters;
        const sw = (gp && gp.width) || 54;
        const sh = (gp && gp.height) || 32.8;
        const cW = scrMesh.localToWorld(new THREE.Vector3(0, 0, 0));
        const rW = scrMesh.localToWorld(new THREE.Vector3(sw / 2, 0, 0)).sub(cW);
        const uW = scrMesh.localToWorld(new THREE.Vector3(0, sh / 2, 0)).sub(cW);
        const nW = new THREE.Vector3().crossVectors(rW, uW).normalize();
        const widthGD = rW.length() * 200;
        const heightGD = uW.length() * 200;
        return {
          centerGD: new THREE.Vector3(cW.x * 100, cW.z * 100, cW.y * 100),
          normalGD: new THREE.Vector3(nW.x, nW.z, nW.y),
          upGD: new THREE.Vector3(uW.x, uW.z, uW.y).normalize(),
          widthGD,
          heightGD,
          domW: 640,
          domH: Math.round(640 * (heightGD / widthGD)),
          maxDist: 10,
          depthOffset: 0.35,
        };
      }
    }
    const pos = obj && obj.position ? obj.position : new THREE.Vector3(mrX1 - 13.0, mrCy, FL_TOP + 232);
    const gp = obj && obj.geometry && obj.geometry.parameters;
    const sw = (gp && gp.width) || 222;
    const sh = (gp && gp.height) || 129;
    return {
      centerGD: pos.clone(),
      normalGD: new THREE.Vector3(-1, 0, 0),
      widthGD: sw,
      heightGD: sh,
      domW: 680,
      domH: Math.round(680 * sh / sw),
      maxDist: 20,
      depthOffset: 1.4,
    };
  };

  const ensureHall3FInsert = () => {
    if (hall3FInsert || typeof document === 'undefined') return hall3FInsert;
    const frameBox = document.createElement('div');
    frameBox.style.cssText = 'background:#ffffff;border:2px solid #2563eb;overflow:hidden;box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;';
    attachSignageOverlayGuards(frameBox);

    const content = document.createElement('div');
    content.style.cssText = 'width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;';
    const handle = signageCSS3D.attach(frameBox, getHall3FPose(null, 'hp'));
    const state = {
      active: false,
      hide() {
        state.active = false;
        handle?.hide();
        content.innerHTML = '';
      },
      show(obj, kind) {
        handle?.setPose(getHall3FPose(obj, kind));
        content.innerHTML = '';
        let focusTarget = null;
        if (kind === 'hp') {
          frameBox.style.borderColor = '#d9483b';
          const frame = document.createElement('iframe');
          frame.src = DAIO_HP_URL;
          frame.title = '株式会社大王製作所 公式ホームページ';
          frame.style.cssText = 'width:100%;height:100%;border:none;display:block;background:#ffffff;';
          content.appendChild(frame);
        } else if (kind === 'shop') {
          // 3F 右側ネットショップ: order.daiomfg.co.jp の外部埋込制限(真っ白化)を回避し、
          // 実商品85点(daio_signage_data.json)の検索・詳細閲覧(daiomfg.co.jp内表示)・カート操作を壁面TV内で完結
          frameBox.style.borderColor = '#0f766e';
          const SHOP_CART_KEY = 'daio_shop_cart_v1';
          let shopProducts = [];
          let shopCart = [];
          try {
            const rawC = localStorage.getItem(SHOP_CART_KEY);
            if (rawC) {
              const parsed = JSON.parse(rawC);
              if (Array.isArray(parsed)) shopCart = parsed;
            }
          } catch {}
          const saveCart = () => {
            try { localStorage.setItem(SHOP_CART_KEY, JSON.stringify(shopCart)); } catch {}
          };
          let curCat = 'all';
          let curQuery = '';
          let detailItem = null;

          const topHdr = document.createElement('div');
          topHdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 94px 8px 12px;background:#1e5b73;color:#fff;flex-shrink:0;';
          const hdrTitle = document.createElement('div');
          hdrTitle.innerHTML = '<span style="font:800 16px/1 system-ui,sans-serif;">大王製作所 ネットショップ</span> <span style="font:600 11px/1 system-ui,sans-serif;background:rgba(255,255,255,.18);padding:3px 7px;border-radius:999px;">B2B SHOP</span>';
          const cartTabBtn = document.createElement('button');
          cartTabBtn.type = 'button';
          cartTabBtn.style.cssText = 'border:none;border-radius:999px;padding:6px 12px;background:#0f766e;color:#fff;font:700 12.5px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;';
          topHdr.append(hdrTitle, cartTabBtn);

          const filterBar = document.createElement('div');
          filterBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:7px 10px;background:#f1f5f9;border-bottom:1px solid #cbd5e1;flex-shrink:0;';
          const qIn = document.createElement('input');
          qIn.type = 'search';
          qIn.inputMode = 'search';
          qIn.placeholder = '商品名で検索（例：キーホルダー、鈴、金具…）';
          qIn.style.cssText = 'flex:1 1 180px;min-width:0;padding:6px 10px;border:1.5px solid #94a3b8;border-radius:999px;font:500 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;outline:none;';
          const catWrap = document.createElement('div');
          catWrap.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;';
          const catDefs = [
            ['all', 'すべて'],
            ['パーツ販売', 'パーツ'],
            ['オリジナルグッズ製作', 'グッズ'],
          ];
          const catBtns = new Map();
          const shopBody = document.createElement('div');
          shopBody.style.cssText = 'flex:1;min-height:0;overflow-y:auto;padding:10px;background:#f8fafc;box-sizing:border-box;';

          const updateCartBadge = () => {
            const totalQty = shopCart.reduce((acc, it) => acc + (it.qty || 1), 0);
            cartTabBtn.textContent = curCat === 'cart' ? '◀ 商品一覧' : `🛒 カート (${totalQty})`;
          };

          const renderShop = () => {
            updateCartBadge();
            for (const [k, b] of catBtns) {
              const on = curCat === k && !detailItem;
              b.style.background = on ? '#0f766e' : '#ffffff';
              b.style.color = on ? '#ffffff' : '#1e293b';
              b.style.borderColor = on ? '#0f766e' : '#cbd5e1';
            }
            shopBody.innerHTML = '';

            if (detailItem) {
              filterBar.style.display = 'none';
              shopBody.style.padding = '0';
              shopBody.style.display = 'flex';
              shopBody.style.flexDirection = 'column';
              const subBar = document.createElement('div');
              subBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:#e2e8f0;border-bottom:1px solid #cbd5e1;flex-shrink:0;';
              const backBtn = document.createElement('button');
              backBtn.type = 'button';
              backBtn.textContent = '◀ 商品一覧へ戻る';
              backBtn.style.cssText = 'border:none;border-radius:999px;padding:6px 12px;background:#1e5b73;color:#fff;font:700 12.5px/1 system-ui,sans-serif;cursor:pointer;';
              backBtn.addEventListener('click', (ev) => { ev.stopPropagation(); detailItem = null; renderShop(); });
              const dTitle = document.createElement('div');
              dTitle.textContent = detailItem.title || '';
              dTitle.style.cssText = 'flex:1;min-width:0;font:700 13px/1.2 system-ui,sans-serif;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
              const addHere = document.createElement('button');
              addHere.type = 'button';
              addHere.textContent = '＋ カートに入れる';
              addHere.style.cssText = 'border:none;border-radius:999px;padding:6px 12px;background:#0f766e;color:#fff;font:700 12.5px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;';
              addHere.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const found = shopCart.find((c) => c.id === detailItem.id);
                if (found) found.qty = (found.qty || 1) + 1;
                else shopCart.push({ id: detailItem.id, title: detailItem.title, category: detailItem.category, img: detailItem.img, qty: 1 });
                saveCart();
                updateCartBadge();
                addHere.textContent = '✓ 追加済';
                setTimeout(() => { addHere.textContent = '＋ カートに入れる'; }, 900);
              });
              subBar.append(backBtn, dTitle, addHere);
              const dFrame = document.createElement('iframe');
              dFrame.src = detailItem.url || `https://www.daiomfg.co.jp/products/detail/view/${detailItem.id}`;
              dFrame.title = detailItem.title || '商品詳細';
              dFrame.style.cssText = 'flex:1;width:100%;border:none;display:block;background:#ffffff;';
              shopBody.append(subBar, dFrame);
              return;
            }

            filterBar.style.display = 'flex';
            shopBody.style.padding = '10px';
            shopBody.style.display = 'block';

            if (curCat === 'cart') {
              if (!shopCart.length) {
                shopBody.innerHTML = '<div style="padding:36px 12px;text-align:center;color:#64748b;font:600 14px/1.6 system-ui,sans-serif;">カートに商品は入っていません。<br>商品一覧から「＋カート」で追加できます。</div>';
                return;
              }
              const list = document.createElement('div');
              list.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
              for (const ci of shopCart) {
                const row = document.createElement('div');
                row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;';
                const ttl = document.createElement('div');
                ttl.style.cssText = 'flex:1;min-width:0;';
                ttl.innerHTML = `<div style="font:700 13.5px/1.3 system-ui,sans-serif;color:#0f172a;">${ci.title}</div><div style="font:500 11px/1.2 system-ui,sans-serif;color:#64748b;">${ci.category || ''} / No.${ci.id}</div>`;
                const qtyCtrl = document.createElement('div');
                qtyCtrl.style.cssText = 'display:flex;align-items:center;gap:6px;flex-shrink:0;';
                const mkQ = (txt, delta) => {
                  const b = document.createElement('button');
                  b.type = 'button'; b.textContent = txt;
                  b.style.cssText = 'width:26px;height:26px;border:1px solid #cbd5e1;border-radius:6px;background:#f1f5f9;color:#0f172a;font:700 14px/1 system-ui,sans-serif;cursor:pointer;';
                  b.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    ci.qty = (ci.qty || 1) + delta;
                    if (ci.qty <= 0) shopCart = shopCart.filter((x) => x.id !== ci.id);
                    saveCart();
                    renderShop();
                  });
                  return b;
                };
                const qLbl = document.createElement('span');
                qLbl.textContent = `${ci.qty || 1}点`;
                qLbl.style.cssText = 'font:700 13px/1 system-ui,sans-serif;min-width:34px;text-align:center;';
                qtyCtrl.append(mkQ('−', -1), qLbl, mkQ('＋', 1));
                row.append(ttl, qtyCtrl);
                list.appendChild(row);
              }
              const clearBtn = document.createElement('button');
              clearBtn.type = 'button';
              clearBtn.textContent = 'カートを空にする';
              clearBtn.style.cssText = 'margin-top:8px;padding:9px 16px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#475569;font:700 13px/1 system-ui,sans-serif;cursor:pointer;';
              clearBtn.addEventListener('click', (ev) => { ev.stopPropagation(); shopCart = []; saveCart(); renderShop(); });
              shopBody.append(list, clearBtn);
              return;
            }

            if (!shopProducts.length) {
              shopBody.innerHTML = '<div style="padding:36px 12px;text-align:center;color:#64748b;font:600 14px/1.6 system-ui,sans-serif;">商品カタログを読み込み中…</div>';
              return;
            }
            const q = curQuery.trim().toLowerCase();
            const filtered = shopProducts.filter((p) => {
              if (curCat !== 'all' && p.category !== curCat) return false;
              if (!q) return true;
              return `${p.title || ''} ${p.category || ''} ${p.desc || ''} ${p.id || ''}`.toLowerCase().includes(q);
            });
            if (!filtered.length) {
              shopBody.innerHTML = '<div style="padding:30px 12px;text-align:center;color:#64748b;font:600 14px/1.6 system-ui,sans-serif;">該当する商品が見つかりませんでした。</div>';
              return;
            }
            const grid = document.createElement('div');
            grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;';
            for (const p of filtered.slice(0, 36)) {
              const card = document.createElement('div');
              card.style.cssText = 'background:#fff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;';
              const imgBox = document.createElement('div');
              imgBox.style.cssText = 'height:86px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;';
              const im = document.createElement('img');
              im.alt = p.title || '';
              im.loading = 'lazy';
              im.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
              if (p.img) {
                im.src = `/api/daio/img?path=${encodeURIComponent(p.img)}`;
                im.onerror = () => {
                  if (!im.dataset.fb) {
                    im.dataset.fb = '1';
                    im.src = `https://www.daiomfg.co.jp${p.img}`;
                  }
                };
              }
              imgBox.appendChild(im);
              imgBox.addEventListener('click', (ev) => { ev.stopPropagation(); detailItem = p; renderShop(); });

              const meta = document.createElement('div');
              meta.style.cssText = 'padding:6px 7px;display:flex;flex-direction:column;gap:4px;flex:1;';
              const cat = document.createElement('div');
              cat.textContent = p.category || '商品';
              cat.style.cssText = 'font:700 10px/1 system-ui,sans-serif;color:#0f766e;';
              const ttl = document.createElement('div');
              ttl.textContent = p.title || '';
              ttl.style.cssText = 'font:700 12px/1.3 system-ui,sans-serif;color:#0f172a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:31px;';
              const btnRow = document.createElement('div');
              btnRow.style.cssText = 'display:flex;gap:4px;margin-top:auto;';
              const detBtn = document.createElement('button');
              detBtn.type = 'button';
              detBtn.textContent = '詳細';
              detBtn.style.cssText = 'flex:1;padding:5px 4px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;color:#1e293b;font:700 11px/1 system-ui,sans-serif;cursor:pointer;';
              detBtn.addEventListener('click', (ev) => { ev.stopPropagation(); detailItem = p; renderShop(); });
              const addBtn = document.createElement('button');
              addBtn.type = 'button';
              addBtn.textContent = '＋カート';
              addBtn.style.cssText = 'flex:1;padding:5px 4px;border:none;border-radius:6px;background:#0f766e;color:#fff;font:700 11px/1 system-ui,sans-serif;cursor:pointer;';
              addBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const found = shopCart.find((c) => c.id === p.id);
                if (found) found.qty = (found.qty || 1) + 1;
                else shopCart.push({ id: p.id, title: p.title, category: p.category, img: p.img, qty: 1 });
                saveCart();
                updateCartBadge();
                addBtn.textContent = '✓追加';
                setTimeout(() => { addBtn.textContent = '＋カート'; }, 700);
              });
              btnRow.append(detBtn, addBtn);
              meta.append(cat, ttl, btnRow);
              card.append(imgBox, meta);
              grid.appendChild(card);
            }
            shopBody.appendChild(grid);
          };

          for (const [key, label] of catDefs) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.style.cssText = 'padding:6px 10px;border:1px solid #cbd5e1;border-radius:999px;font:700 12px/1 system-ui,sans-serif;cursor:pointer;';
            b.addEventListener('click', (ev) => {
              ev.stopPropagation();
              detailItem = null;
              curCat = key;
              renderShop();
            });
            catBtns.set(key, b);
            catWrap.appendChild(b);
          }
          qIn.addEventListener('input', () => {
            curQuery = qIn.value;
            if (curCat === 'cart') curCat = 'all';
            detailItem = null;
            renderShop();
          });
          cartTabBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            detailItem = null;
            curCat = curCat === 'cart' ? 'all' : 'cart';
            renderShop();
          });
          filterBar.append(qIn, catWrap);
          content.append(topHdr, filterBar, shopBody);
          renderShop();

          fetch('./public/assets/daio_signage_data.json', { cache: 'default' })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
              if (d && Array.isArray(d.products)) {
                shopProducts = d.products;
                renderShop();
              }
            })
            .catch(() => {});
        } else {
          // 3F 机上ノートPCディスプレイ内 ライブWeb検索ブラウザ (Safariを開かずPC画面内で完結表示)
          frameBox.style.borderColor = '#1e293b';
          const topForm = document.createElement('form');
          topForm.style.cssText = 'display:flex;align-items:center;gap:6px;padding:8px 94px 8px 10px;background:#0f172a;flex-shrink:0;';
          const input = document.createElement('input');
          input.type = 'search';
          input.inputMode = 'search';
          input.enterKeyHint = 'search';
          input.placeholder = '検索ワードを入力…';
          input.autocomplete = 'off';
          input.style.cssText = 'flex:1;min-width:0;padding:7px 12px;border:2px solid #475569;border-radius:999px;font:500 16px/1.2 system-ui,-apple-system,sans-serif;color:#0f172a;background:#fff;outline:none;pointer-events:auto;';
          input.addEventListener('focus', () => { input.style.borderColor = '#38bdf8'; });
          input.addEventListener('blur', () => { input.style.borderColor = '#475569'; });
          const searchBtn = document.createElement('button');
          searchBtn.type = 'submit';
          searchBtn.textContent = '検索';
          searchBtn.style.cssText = 'padding:8px 14px;border:none;border-radius:999px;background:#2563eb;color:#fff;font:700 14px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;pointer-events:auto;';
          const hpBtn = document.createElement('button');
          hpBtn.type = 'button';
          hpBtn.textContent = '大王HP';
          hpBtn.style.cssText = 'padding:8px 11px;border:none;border-radius:999px;background:#d9483b;color:#fff;font:700 13px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;pointer-events:auto;';
          topForm.append(input, searchBtn, hpBtn);

          const browserFrame = document.createElement('iframe');
          browserFrame.title = 'ノートパソコン検索画面';
          browserFrame.src = 'https://www.bing.com/search?q=' + encodeURIComponent('株式会社大王製作所');
          browserFrame.style.cssText = 'flex:1;width:100%;border:none;display:block;background:#ffffff;';
          browserFrame.setAttribute('referrerpolicy', 'no-referrer');

          topForm.addEventListener('submit', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const q = input.value.trim();
            if (!q) { input.focus(); return; }
            browserFrame.src = 'https://www.bing.com/search?q=' + encodeURIComponent(q);
            input.blur();
          });
          hpBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            browserFrame.src = DAIO_HP_URL;
          });

          content.append(topForm, browserFrame);
          focusTarget = input;
        }
        state.active = true;
        handle?.show('block');
        if (focusTarget) {
          try { focusTarget.focus(); } catch {}
        }
      },
    };
    const closeBtn = makeInlineSignageCloseBtn(() => state.hide());
    frameBox.append(content, closeBtn);
    hall3FInsert = state;
    return hall3FInsert;
  };

  const openHall3FModal = (obj) => {
    try { document.exitPointerLock?.(); } catch {}
    const kind = obj?.userData?.hall3FKind || 'hp';
    ensureHall3FInsert()?.show(obj, kind);
  };
  const closeHall3FModal = () => { if (hall3FInsert) hall3FInsert.hide(); };
  const isHall3FModalOpen = () => !!(hall3FInsert && hall3FInsert.active);

  world.add(g);
  return {
    pickables: hall3FPickables,
    onHit: openHall3FModal,
    closeModal: closeHall3FModal,
    isModalOpen: isHall3FModalOpen,
  };
}

/* ------------------------------------------------------------------ 4F エレベーターホール & 全面青天井・青パッチワークソファ (添付写真再現) */
function build4FElevatorHallDetails(world, getTex, solids, doorDefs) {
  const g = new THREE.Group();
  const cybozuPickables = [];
  const Z0 = 1010;
  const FL_TOP = 1011.2;
  const Z_CEIL = 1497.2;

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    g.add(m);
    return m;
  };
  const addSolidBox = (x0, x1, y0, y1, z0 = Z0, z1 = Z_CEIL) => {
    solids.push({
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      hw: Math.abs(x1 - x0) / 2,
      hh: Math.abs(y1 - y0) / 2,
      a: 0,
      z0,
      z1,
      open: false,
    });
  };
  const makeLocalTex = (w, h, drawFn) => {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    drawFn(cv.getContext('2d'), w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // --- 1. 4F 全域ブルー天井 (photo-2 / photo-3 準拠の少し濃いめブルー、吹抜/階段/トイレ/南東三角ベランダは除外) ---
  const blueCeilMat = new THREE.MeshStandardMaterial({
    color: 0x163554,
    emissive: 0x122c4a,
    emissiveIntensity: 0.56,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  // エレベーターホール (x:-850..54, y:25..780) & 東オフィス (x:50..2270, y:-476..650) & 西廊下・ガラス会議室 (x:-2875..-850, y:-476..760)
  addBox(904, 755, 2.0, -398, 402.5, Z_CEIL, blueCeilMat);
  addBox(2220, 1126, 2.0, 1160, 87, Z_CEIL, blueCeilMat);
  addBox(2025, 1236, 2.0, -1862.5, 142, Z_CEIL, blueCeilMat);
  // 4F 南側室内ポリゴン天井 (斜め壁 (-875,2740)->(200,1400) の内側のみ厳密カバーし三角ベランダへはみ出さない)
  {
    const sh = new THREE.Shape();
    sh.moveTo(-3570, 760);
    sh.lineTo(200, 760);
    sh.lineTo(200, 1400);
    sh.lineTo(-875, 2740);
    sh.lineTo(-3570, 2740);
    sh.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), blueCeilMat);
    m.position.z = Z_CEIL - 1.0;
    g.add(m);
  }
  // 4F エレベーターホール 埋め込み丸ダウンライト
  const dlTrimMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.38, metalness: 0.3 });
  const dlGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff9ea });
  for (const [dlx, dly] of [[-340, 220], [-110, 220], [-340, 540], [-110, 540]]) {
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), dlTrimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.set(dlx, dly, Z_CEIL - 1.5);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), dlGlowMat);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(dlx, dly, Z_CEIL - 1.8);
    g.add(trim, disc);
  }

  // --- 2. 4F エレベーター扉前ポケット (x:-480..-270, y:-60..25) の床カーペット＆ステンレス敷居 ---
  const c4Base = getTex('proc:carpet4f');
  const c4DoorTex = c4Base && typeof c4Base.clone === 'function' ? c4Base.clone() : c4Base;
  if (c4DoorTex) {
    c4DoorTex.wrapS = c4DoorTex.wrapT = THREE.RepeatWrapping;
    c4DoorTex.repeat.set(210 / 420, 68 / 420);
    c4DoorTex.needsUpdate = true;
  }
  const c4DoorMat = new THREE.MeshStandardMaterial({ map: c4DoorTex, roughness: 0.9, metalness: 0.01, side: THREE.DoubleSide });
  const sillMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, metalness: 0.8, roughness: 0.26, side: THREE.DoubleSide });
  addBox(210, 68, 11.2, -375, -9, Z0 - 4.4, c4DoorMat);
  addBox(210, 17, 10.8, -375, -51.5, Z0 - 4.6, sillMat);
  addBox(210, 2.2, 11.3, -375, -43.0, Z0 - 4.35, sillMat);

  // --- 3. 4F エレベーター右横 壁掛け縦サイネージ (添付1枚目再現: 黒ベゼル＋明るい海/空の6分割ギャラリー画面) ---
  const sign4Tex = makeLocalTex(256, 460, (ctx, w, h) => {
    ctx.fillStyle = '#0e1620';
    ctx.fillRect(0, 0, w, h);
    const tiles = [
      ['#5ec0e8', '#f2e0be'], ['#2e9bd6', '#d8f0ff'],
      ['#69b86c', '#e6f5d4'], ['#39a4de', '#f6e7c8'],
      ['#1e5f8c', '#c8e4f6'], ['#2878b5', '#eef6fc'],
    ];
    const pad = 12, gap = 8;
    const cw = (w - pad * 2 - gap) / 2;
    const ch = (h - pad * 2 - gap * 2) / 3;
    tiles.forEach(([c1, c2], idx) => {
      const col = idx % 2, row = Math.floor(idx / 2);
      const tx = pad + col * (cw + gap), ty = pad + row * (ch + gap);
      const gr = ctx.createLinearGradient(tx, ty, tx, ty + ch);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      ctx.fillStyle = gr;
      ctx.fillRect(tx, ty, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.beginPath();
      ctx.arc(tx + cw * 0.65, ty + ch * 0.35, 16, 0, Math.PI * 2);
      ctx.fill();
    });
  });
  const bezel4Mat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.35, metalness: 0.45 });
  const screen4Mat = new THREE.MeshStandardMaterial({
    map: sign4Tex,
    emissive: 0xffffff,
    emissiveMap: sign4Tex,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const monX = -96, monZ = Z0 + 252, monW = 78, monH = 138;
  addBox(monW + 8, 6, monH + 8, monX, 28, monZ, bezel4Mat);
  const monFace = new THREE.Mesh(new THREE.PlaneGeometry(monW, monH), screen4Mat);
  monFace.rotation.x = Math.PI / 2;
  monFace.position.set(monX, 31.3, monZ);
  g.add(monFace);

  // --- 4. 4F 青系パッチワーク2人掛けソファ (添付1枚目再現: ティール青×黒×クリーム×トープ×グレー×赤・1.5倍サイズ) ---
  const drawBlock = (ctx, x, y, w, h, color, verticalRib = true) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    const gr = ctx.createRadialGradient(x + w * 0.5, y + h * 0.45, Math.min(w, h) * 0.08, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.72);
    gr.addColorStop(0, 'rgba(255,255,255,0.09)');
    gr.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = gr;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    if (verticalRib) {
      for (let rx = x; rx < x + w; rx += 3) ctx.fillRect(rx, y, 1, h);
    } else {
      for (let ry = y; ry < y + h; ry += 3) ctx.fillRect(x, ry, w, 1);
    }
    ctx.strokeStyle = 'rgba(20,22,26,0.26)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  };
  const mkSofaMat = (tex) => new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.14,
    roughness: 0.86,
    metalness: 0.02,
  });
  const C_TL = '#0d949b'; // ターコイズ・ティール青
  const C_BK = '#1c1e22'; // チャコールブラック
  const C_CR = '#ebe8e0'; // クリーム白
  const C_TP = '#7d6b5c'; // トープブラウン
  const C_GY = '#9ba2a8'; // クールグレー
  const C_RD = '#b81d24'; // クリムゾンレッド
  const C_PK = '#cf245c'; // アクセントピンク

  const backTex = makeLocalTex(512, 256, (ctx, w, h) => {
    const topRow = [C_TL, C_BK, C_TP, C_CR, C_BK, C_TL, C_GY, C_BK];
    const botRow = [C_GY, C_TL, C_BK, C_CR, C_TP, C_TL];
    const cwTop = w / topRow.length;
    topRow.forEach((c, i) => drawBlock(ctx, i * cwTop, 0, cwTop, h * 0.56, c, true));
    const cwBot = w / botRow.length;
    botRow.forEach((c, i) => drawBlock(ctx, i * cwBot, h * 0.56, cwBot, h * 0.44, c, true));
  });
  const seatTex = makeLocalTex(512, 320, (ctx, w, h) => {
    const rows = [
      [C_TL, C_BK, C_PK, C_CR, C_TL, C_GY],
      [C_RD, C_CR, C_TL, C_BK, C_CR, C_TP],
      [C_TL, C_GY, C_CR, C_TL, C_RD, C_BK],
    ];
    const cw = w / 6, ch = h / 3;
    rows.forEach((r, ri) => r.forEach((c, ci) => drawBlock(ctx, ci * cw, ri * ch, cw, ch, c, true)));
  });
  const skirtTex = makeLocalTex(512, 96, (ctx, w, h) => {
    const row = [C_RD, C_TL, C_CR, C_BK, C_TP, C_TL];
    const cw = w / row.length;
    row.forEach((c, i) => drawBlock(ctx, i * cw, 0, cw, h, c, true));
  });
  const makeArmTex = (colors) => makeLocalTex(128, 256, (ctx, w, h) => {
    const ch = h / colors.length;
    colors.forEach((c, i) => drawBlock(ctx, 0, i * ch, w, ch, c, false));
  });
  const leftArmMat = mkSofaMat(makeArmTex([C_CR, C_GY, C_TP, C_RD]));
  const rightArmMat = mkSofaMat(makeArmTex([C_RD, C_BK, C_TL, C_CR]));
  const backMat = mkSofaMat(backTex);
  const seatMat = mkSofaMat(seatTex);
  const skirtMat = mkSofaMat(skirtTex);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.55, metalness: 0.08 });
  const btnColors = [C_TL, C_RD, C_CR, C_BK, C_TL, C_PK];

  const sCx = -96, sCy = 95, sW = 192, sD = 84, sScale = 1.5;
  const sofa4Grp = new THREE.Group();
  sofa4Grp.position.set(sCx, sCy, FL_TOP);
  sofa4Grp.scale.set(sScale, sScale, sScale);
  const addSofa4Box = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    sofa4Grp.add(m);
  };
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.2, 24, 10), legMat);
      leg.rotation.set(Math.PI / 2 + sy * 0.14, 0, -sx * 0.12);
      leg.position.set(sx * 76, sy * 27, 11);
      sofa4Grp.add(leg);
    }
  }
  addSofa4Box(sW - 22, sD - 6, 16, 0, 0, 27, skirtMat);
  addSofa4Box(sW - 28, sD - 18, 17, 0, 5, 43, seatMat);
  const backW = sW - 24;
  const backCush = new THREE.Mesh(new THREE.BoxGeometry(backW, 20, 62), backMat);
  backCush.rotation.x = -0.14;
  backCush.position.set(0, -26, 69);
  sofa4Grp.add(backCush);
  for (let c = 0; c < 6; c++) {
    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.3, 2.4, 12),
      new THREE.MeshStandardMaterial({ color: btnColors[c % btnColors.length], roughness: 0.65 })
    );
    btn.position.set(-backW / 2 + ((c + 0.8) / 6.6) * backW, -15.6, 68);
    sofa4Grp.add(btn);
  }
  for (const side of [-1, 1]) {
    const armMat = side < 0 ? leftArmMat : rightArmMat;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(16, sD - 6, 46), armMat);
    arm.rotation.y = side * 0.16;
    arm.position.set(side * (sW / 2 - 9), 1, 45);
    sofa4Grp.add(arm);
    const armCap = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, sD - 6, 12), armMat);
    armCap.position.set(side * (sW / 2 - 5), 1, 68);
    sofa4Grp.add(armCap);
  }
  g.add(sofa4Grp);
  addSolidBox(sCx - (sW * sScale) / 2, sCx + (sW * sScale) / 2, sCy - (sD * sScale) / 2, sCy + (sD * sScale) / 2, Z0, FL_TOP + 100 * sScale);

  // --- 5. 4F ガラス張り会議室 & 西側廊下 (他階と同じ x=-2400..-850, y=-450..320 / 添付2枚写真再現) ---
  {
    const lwH = Z_CEIL - Z0;
    const lwCz = (Z0 + Z_CEIL) / 2;
    const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xeeefe9, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
    const baseTrimMat = new THREE.MeshStandardMaterial({ color: 0xe3e5e0, roughness: 0.65, metalness: 0.04, side: THREE.DoubleSide });
    const navyAccentTex = makeLocalTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#133254';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        const s = Math.sin(y * 0.25) * 0.5 + 0.5;
        ctx.fillStyle = s > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.055)';
        ctx.fillRect(0, y, w, 1.5);
      }
    });
    navyAccentTex.wrapS = navyAccentTex.wrapT = THREE.RepeatWrapping;
    navyAccentTex.repeat.set(4, 3);
    const navyWallMat = new THREE.MeshStandardMaterial({
      map: navyAccentTex,
      emissive: 0x0e2846,
      emissiveIntensity: 0.36,
      roughness: 0.80,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const walnutFrameMat = new THREE.MeshStandardMaterial({ color: 0x3b241c, roughness: 0.46, metalness: 0.08, side: THREE.DoubleSide });
    const aluFrameMat = new THREE.MeshStandardMaterial({ color: 0xd5dadf, roughness: 0.34, metalness: 0.55, side: THREE.DoubleSide });
    const doorFrameWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f2, roughness: 0.42, metalness: 0.14, side: THREE.DoubleSide });
    const meetingGlassMat = new THREE.MeshStandardMaterial({
      color: 0xd8eef5,
      transparent: true,
      opacity: 0.15,
      roughness: 0.06,
      metalness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const acWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f3ef, roughness: 0.45, metalness: 0.05 });

    const mrX0 = -2400, mrX1 = -850, mrY0 = -450, mrY1 = 320;
    const mrW = mrX1 - mrX0, mrD = mrY1 - mrY0;
    const mrCx = (mrX0 + mrX1) / 2, mrCy = (mrY0 + mrY1) / 2;

    // 北壁 (濃いめブルーアクセント壁: 4Fガラス会議室 x=-2400..-850 & 4F東オフィス北壁 x=50..2178 / photo-1・photo-2 準拠)
    addBox(mrW - 14, 2.6, lwH, mrCx, mrY0 + 1.5, lwCz, navyWallMat);
    addBox(mrW - 14, 3.6, 12, mrCx, mrY0 + 2.8, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrX0, mrX1, mrY0 - 6, mrY0 + 6);
    // 4F 東オフィス北壁 (x=50..2178, 内面 y=-472.5) 濃いめブルー全面仕上げ
    addBox(2128, 3.0, lwH, (50 + 2178) / 2, -472.5, lwCz, navyWallMat);
    addBox(2128, 4.0, 12, (50 + 2178) / 2, -471.5, FL_TOP + 6, baseTrimMat);
    addBox(38, 38, lwH, mrX1 - 26, mrY0 + 21, lwCz, navyWallMat);
    addBox(40, 40, 12, mrX1 - 26, mrY0 + 21, FL_TOP + 6, baseTrimMat);

    // 西壁 (白, x=-2398.5) & 東壁 (白, x=-853)
    addBox(4, mrD, lwH, mrX0 + 2, mrCy, lwCz, whiteWallMat);
    addBox(5.2, mrD, 12, mrX0 + 3, mrCy, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrX0 - 6, mrX0 + 6, mrY0, mrY1);
    addBox(6, mrD, lwH, mrX1 - 3, mrCy, lwCz, whiteWallMat);
    addBox(7.2, mrD, 12, mrX1 - 4, mrCy, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrX1 - 6, mrX1 + 6, mrY0, mrY1);

    // 天井: 北側濃青下がり天井 + 埋め込み白エアコン + 中央丸シーリングライト + ダウンライト (photo-1再現)
    addBox(mrW, 190, 38, mrCx, mrY0 + 95, Z_CEIL - 19, blueCeilMat);
    for (const acX of [-1940, -1260]) {
      addBox(128, 76, 6, acX, mrY0 + 95, Z_CEIL - 41, acWhiteMat);
      addBox(108, 12, 7.2, acX, mrY0 + 120, Z_CEIL - 41.5, bezel4Mat);
    }
    const domeLight = new THREE.Mesh(new THREE.CylinderGeometry(36, 32, 12, 24), dlGlowMat);
    domeLight.rotation.x = Math.PI / 2;
    domeLight.position.set(mrCx, mrCy + 10, Z_CEIL - 7);
    g.add(domeLight);
    for (const dlx of [-2150, -1620, -1080]) {
      for (const [dly, dlz] of [[-355, Z_CEIL - 39.2], [185, Z_CEIL - 2.2]]) {
        const trim = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 1.4, 16), dlTrimMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.set(dlx, dly, dlz);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 1.8, 16), dlGlowMat);
        disc.rotation.x = Math.PI / 2;
        disc.position.set(dlx, dly, dlz - 0.3);
        g.add(trim, disc);
      }
    }

    // 東壁: 2連大型壁掛けモニター (サイボウズ Office ログインサイネージ: タップ/クリックでログインリンクを開く) + 中央ガラス棚 + AVラック
    const CYBOZU_LOGIN_URL = 'https://daiomfg.cybozu.com/login?redirect=https%3A%2F%2Fdaiomfg%2Ecybozu%2Ecom%2Fo%2Fag%2Ecgi%3F';
    const cybozuLeftTex = makeLocalTex(1024, 576, (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#eef5fc');
      bg.addColorStop(1, '#dce9f7');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      // サイボウズ上部ヘッダー
      ctx.fillStyle = '#005bac';
      ctx.fillRect(0, 0, w, 78);
      ctx.fillStyle = '#25a7e0';
      ctx.fillRect(0, 74, w, 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('Cybozu  大王製作所 社内ポータル', 34, 39);
      ctx.textAlign = 'right';
      ctx.font = '600 20px monospace';
      ctx.fillStyle = '#cfe7ff';
      ctx.fillText('daiomfg.cybozu.com', w - 30, 39);
      ctx.textAlign = 'left';
      // 中央ログインカード風UI
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(192, 114, 640, 396, 20); ctx.fill();
      ctx.strokeStyle = 'rgba(0,91,172,0.18)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#005bac';
      ctx.font = 'bold 32px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('サイボウズ ログイン', w / 2, 168);
      // 入力欄風ボックス
      ctx.fillStyle = '#f3f6fa';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(262, 210, 500, 56, 10); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(262, 282, 500, 56, 10); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748b';
      ctx.font = '500 22px system-ui, sans-serif';
      ctx.fillText('ログイン名', 284, 238);
      ctx.fillText('パスワード  ••••••••', 284, 310);
      // ログインボタン
      ctx.fillStyle = '#0073cc';
      ctx.beginPath(); ctx.roundRect(312, 366, 400, 66, 33); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('タップしてログイン画面へ ↗', w / 2, 399);
      ctx.fillStyle = '#475569';
      ctx.font = '600 19px system-ui, sans-serif';
      ctx.fillText('公式ログインページ（daiomfg.cybozu.com）を別タブで開きます', w / 2, 472);
      ctx.textAlign = 'left';
    });
    const cybozuRightTex = makeLocalTex(1024, 576, (ctx, w, h) => {
      ctx.fillStyle = '#f4f7fb';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#005bac';
      ctx.fillRect(0, 0, w, 78);
      ctx.fillStyle = '#25a7e0';
      ctx.fillRect(0, 74, w, 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('サイボウズ Office  スケジュール・掲示板', 34, 39);
      // スケジュールカード群
      const cards = [
        ['スケジュール', '#0284c7', ['10:00  営業部 週次ミーティング（4F会議室）', '13:30  OEM 新商品デザイン打合せ', '16:00  工場生産スケジュール確認']],
        ['社内掲示板・連絡', '#0f766e', ['・ショールーム展示サンプル更新のお知らせ', '・展示会出展準備のご案内', '・詳細はログインしてご確認ください']],
      ];
      cards.forEach(([hd, col, lines], idx) => {
        const y0 = 104 + idx * 196;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.roundRect(38, y0, w - 76, 174, 14); ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.roundRect(38, y0, 12, 174, 6); ctx.fill();
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.fillText(hd, 72, y0 + 34);
        ctx.fillStyle = '#334155';
        ctx.font = '500 22px system-ui, sans-serif';
        lines.forEach((ln, li) => ctx.fillText(ln, 72, y0 + 76 + li * 34));
      });
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(0, h - 52, w, 52);
      ctx.fillStyle = '#1e40af';
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('クリック / タップでサイボウズ（daiomfg.cybozu.com）へログイン ↗', w / 2, h - 26);
      ctx.textAlign = 'left';
    });
    const tvMat = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.14, metalness: 0.38, side: THREE.DoubleSide });
    const cybozuLeftMat = new THREE.MeshStandardMaterial({
      map: cybozuLeftTex,
      emissive: 0xffffff,
      emissiveMap: cybozuLeftTex,
      emissiveIntensity: 0.56,
      roughness: 0.2,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const cybozuRightMat = new THREE.MeshStandardMaterial({
      map: cybozuRightTex,
      emissive: 0xffffff,
      emissiveMap: cybozuRightTex,
      emissiveIntensity: 0.56,
      roughness: 0.2,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const tvZ = FL_TOP + 258, tvW = 222, tvH = 132, tvGap = 8;
    for (const [tvY, scrMat] of [
      [mrCy - (tvW + tvGap) / 2, cybozuLeftMat],
      [mrCy + (tvW + tvGap) / 2, cybozuRightMat],
    ]) {
      addBox(5.5, tvW, tvH, mrX1 - 10, tvY, tvZ, bezel4Mat);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(tvW - 10, tvH - 10), scrMat);
      scr.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      scr.position.set(mrX1 - 13.2, tvY, tvZ);
      scr.userData.cybozuUrl = CYBOZU_LOGIN_URL;
      g.add(scr);
      cybozuPickables.push(scr);
    }
    const shGlassMat = new THREE.MeshStandardMaterial({ color: 0xcbe4e8, transparent: true, opacity: 0.44, roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide });
    const clockMat = new THREE.MeshBasicMaterial({ color: 0x4db8ff });
    addBox(6, 22, 118, mrX1 - 10, mrCy, FL_TOP + 150, sillMat);
    addBox(24, 96, 2.2, mrX1 - 19, mrCy, FL_TOP + 178, shGlassMat);
    addBox(24, 96, 2.2, mrX1 - 19, mrCy, FL_TOP + 144, shGlassMat);
    const camBall = new THREE.Mesh(new THREE.SphereGeometry(6.5, 12, 10), bezel4Mat);
    camBall.position.set(mrX1 - 21, mrCy, FL_TOP + 186);
    g.add(camBall);
    addBox(12, 34, 14, mrX1 - 20, mrCy, FL_TOP + 152, bezel4Mat);
    addBox(12.6, 26, 8, mrX1 - 20.6, mrCy, FL_TOP + 152, clockMat);

    // 黒キャスターAVラック + 卓上モニター (東壁南寄り y=168, クリックでサイボウズログイン可)
    const rkX = mrX1 - 44, rkY = 168, rkW = 64, rkD = 92, rkH = 96;
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.48, metalness: 0.45 });
    const rackGearMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.4, metalness: 0.55 });
    addBox(rkW, rkD, rkH, rkX, rkY, FL_TOP + 12 + rkH / 2, rackMat);
    for (const gz of [FL_TOP + 34, FL_TOP + 58, FL_TOP + 82]) {
      addBox(rkW + 1.5, rkD - 14, 14, rkX, rkY, gz, rackGearMat);
    }
    for (const cx of [-22, 22]) {
      for (const cy of [-36, 36]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 5, 10), rackMat);
        wheel.position.set(rkX + cx, rkY + cy, FL_TOP + 6);
        g.add(wheel);
      }
    }
    // ラック上のデスクトップモニター (サイボウズ画面表示・クリック可能)
    addBox(6, 18, 28, rkX + 4, rkY, FL_TOP + 122, rackMat);
    addBox(22, 38, 3, rkX + 2, rkY, FL_TOP + 110, rackMat);
    addBox(5, 92, 54, rkX - 2, rkY, FL_TOP + 152, bezel4Mat);
    const rkScr = new THREE.Mesh(new THREE.PlaneGeometry(86, 48), cybozuLeftMat);
    rkScr.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    rkScr.position.set(rkX - 5.0, rkY, FL_TOP + 152);
    rkScr.userData.cybozuUrl = CYBOZU_LOGIN_URL;
    g.add(rkScr);
    cybozuPickables.push(rkScr);
    addSolidBox(rkX - rkW / 2 - 4, mrX1, rkY - rkD / 2 - 4, rkY + rkD / 2 + 4, Z0, FL_TOP + 185);
    void tvMat;

    // 南側ガラス仕切り壁 (y=320: 西白壁 → 右寄せした濃茶入口扉 → 左ガラス1枚目跡を白壁化 → 中央2連クリアガラス → 右ガラス4枚目跡を白壁化)
    const mrDoorX0 = -2280, mrDoorX1 = -2120, mrDoorTop = FL_TOP + 346;
    const mrWinX0 = -1850, mrWinX1 = -1255, mrWinZ0 = FL_TOP + 12, mrWinZ1 = FL_TOP + 380;
    // 西端白壁 (-2400..-2280: ドアを右へずらした左側の袖壁)
    addBox(mrDoorX0 - mrX0, 14, lwH, (mrX0 + mrDoorX0) / 2, mrY1, lwCz, whiteWallMat);
    addBox(mrDoorX0 - mrX0, 16.5, 12, (mrX0 + mrDoorX0) / 2, mrY1, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrX0, mrDoorX0, mrY1 - 8, mrY1 + 8);
    // 入口開口上壁 + 濃茶木目ドア枠 (-2280..-2120)
    addBox(mrDoorX1 - mrDoorX0, 14, Z_CEIL - mrDoorTop, (mrDoorX0 + mrDoorX1) / 2, mrY1, (mrDoorTop + Z_CEIL) / 2, whiteWallMat);
    addBox(12, 22, mrDoorTop - Z0, mrDoorX0 + 6, mrY1, (Z0 + mrDoorTop) / 2, walnutFrameMat);
    addBox(12, 22, mrDoorTop - Z0, mrDoorX1 - 6, mrY1, (Z0 + mrDoorTop) / 2, walnutFrameMat);
    addBox(mrDoorX1 - mrDoorX0, 22, 10, (mrDoorX0 + mrDoorX1) / 2, mrY1, mrDoorTop - 5, walnutFrameMat);

    // 4F 会議室入口ドア (濃茶木目＋左縦長すりガラススリット＋シルバーレバー、タップ/クリックで室内側 -Y へ開閉)
    if (Array.isArray(doorDefs)) {
      const dIn0 = mrDoorX0 + 12, dIn1 = mrDoorX1 - 12;
      const dw = dIn1 - dIn0, dh = mrDoorTop - 10 - FL_TOP, dCz = FL_TOP + dh / 2, dTh = 9;
      const dSlitMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd3, emissive: 0x6e644a, emissiveIntensity: 0.3, roughness: 0.28, side: THREE.DoubleSide });
      const mrDoorGrp = new THREE.Group();
      mrDoorGrp.position.set(dIn1, mrY1, 0);
      const leafBody = new THREE.Mesh(new THREE.BoxGeometry(dw - 1.5, dTh, dh - 1.5), walnutFrameMat);
      leafBody.position.set(-dw / 2, 0, dCz);
      const slitGlass = new THREE.Mesh(new THREE.BoxGeometry(11, dTh + 1.4, dh - 34), dSlitMat);
      slitGlass.position.set(-dw * 0.74, 0, dCz);
      mrDoorGrp.add(leafBody, slitGlass);
      const hX = -dw + 15, hZ = FL_TOP + dh * 0.46;
      for (const sY of [1, -1]) {
        const lever = new THREE.Mesh(new THREE.BoxGeometry(24, 2.8, 3.2), sillMat);
        lever.position.set(hX + 10, sY * (dTh / 2 + 6.5), hZ);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 6.5, 10), sillMat);
        neck.position.set(hX, sY * (dTh / 2 + 3.5), hZ);
        mrDoorGrp.add(lever, neck);
      }
      doorDefs.push({
        group: mrDoorGrp,
        kind: 'swing',
        swingDir: 1,
        fixedSwing: 1,
        center: { x: (dIn0 + dIn1) / 2, y: mrY1 },
        nrm: { x: 0, y: 1 },
        aabb: { minx: dIn0, maxx: dIn1, miny: mrY1 - 8, maxy: mrY1 + 8, z0: Z0, z1: mrDoorTop },
      });
    }
    // ドア右側の白壁 (-2120..-1850: 青×の左端ガラス1枚目を白壁で埋める)
    addBox(mrWinX0 - mrDoorX1, 14, lwH, (mrDoorX1 + mrWinX0) / 2, mrY1, lwCz, whiteWallMat);
    addBox(mrWinX0 - mrDoorX1, 16.5, 12, (mrDoorX1 + mrWinX0) / 2, mrY1, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrDoorX1, mrWinX0, mrY1 - 8, mrY1 + 8);
    // 中央2連クリアガラス仕切り壁 (-1850..-1255、シルバーアルミ枠)
    addBox(mrWinX1 - mrWinX0, 14, mrWinZ0 - Z0, (mrWinX0 + mrWinX1) / 2, mrY1, (Z0 + mrWinZ0) / 2, whiteWallMat);
    addBox(mrWinX1 - mrWinX0, 14, Z_CEIL - mrWinZ1, (mrWinX0 + mrWinX1) / 2, mrY1, (mrWinZ1 + Z_CEIL) / 2, whiteWallMat);
    addBox(mrWinX1 - mrWinX0, 18, 7.5, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ0 + 3.75, aluFrameMat);
    addBox(mrWinX1 - mrWinX0, 18, 7.5, (mrWinX0 + mrWinX1) / 2, mrY1, mrWinZ1 - 3.75, aluFrameMat);
    const bayN = 2, bayW = (mrWinX1 - mrWinX0) / bayN;
    for (let i = 0; i <= bayN; i++) {
      const px = mrWinX0 + i * bayW;
      addBox(i === 0 || i === bayN ? 8 : 6, 18, mrWinZ1 - mrWinZ0, px + (i === 0 ? 4 : i === bayN ? -4 : 0), mrY1, (mrWinZ0 + mrWinZ1) / 2, aluFrameMat);
    }
    addBox(mrWinX1 - mrWinX0 - 16, 2.2, mrWinZ1 - mrWinZ0 - 16, (mrWinX0 + mrWinX1) / 2, mrY1, (mrWinZ0 + mrWinZ1) / 2, meetingGlassMat);
    addSolidBox(mrWinX0, mrWinX1, mrY1 - 8, mrY1 + 8);
    // 東端白壁 (-1255..-850: 青×の右端ガラス4枚目を白壁で埋める)
    addBox(mrX1 - mrWinX1, 14, lwH, (mrWinX1 + mrX1) / 2, mrY1, lwCz, whiteWallMat);
    addBox(mrX1 - mrWinX1, 16.5, 12, (mrWinX1 + mrX1) / 2, mrY1, FL_TOP + 6, baseTrimMat);
    addSolidBox(mrWinX1, mrX1, mrY1 - 8, mrY1 + 8);

    // 会議室テーブル (淡木目2連結テーパー天板＋白脚) & カラフルキャスターチェア6脚 (マゼンタ2・水色2・ライム2 / photo-1再現)
    {
      const mrTH = 146, mrTopT = 6.2;
      const ashTex = makeLocalTex(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#e8dfd0';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 3) {
          const wv = Math.sin(y * 0.08) * 0.5 + Math.cos(y * 0.21) * 0.5;
          ctx.fillStyle = wv > 0.1 ? 'rgba(202,188,166,0.26)' : 'rgba(255,250,242,0.24)';
          ctx.fillRect(0, y, w, 2);
        }
      });
      const ashTopMat = new THREE.MeshStandardMaterial({ map: ashTex, roughness: 0.40, metalness: 0.04, side: THREE.DoubleSide });
      const ashEdgeMat = new THREE.MeshStandardMaterial({ color: 0xd8cdbb, roughness: 0.48 });
      const legWMat = new THREE.MeshStandardMaterial({ color: 0xedeff2, roughness: 0.32, metalness: 0.22 });
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.65 });

      // 6角テーパー連結会議テーブル (x=-1980..-1200, y=mrCy±118)
      const tSh = new THREE.Shape();
      tSh.moveTo(-390, -82);
      tSh.lineTo(0, -118);
      tSh.lineTo(390, -82);
      tSh.lineTo(390, 82);
      tSh.lineTo(0, 118);
      tSh.lineTo(-390, 82);
      tSh.closePath();
      const tGeo = new THREE.ExtrudeGeometry(tSh, { depth: mrTopT, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.7, bevelSegments: 2 });
      const tUv = tGeo.getAttribute('uv');
      for (let i = 0; i < tUv.count; i++) tUv.setXY(i, (tUv.getX(i) + 390) / 780, (tUv.getY(i) + 118) / 236);
      tUv.needsUpdate = true;
      const tCx = -1590, tCy = mrCy;
      const topM = new THREE.Mesh(tGeo, [ashTopMat, ashEdgeMat]);
      topM.position.set(tCx, tCy, FL_TOP + mrTH - mrTopT);
      g.add(topM);
      // 中央連結ライン & 卓上会議マイク
      addBox(2.5, 232, 0.8, tCx, tCy, FL_TOP + mrTH + 0.4, ashEdgeMat);
      const mic = new THREE.Mesh(new THREE.CylinderGeometry(8, 10, 4.5, 16), wheelMat);
      mic.rotation.x = Math.PI / 2;
      mic.position.set(tCx + 40, tCy, FL_TOP + mrTH + 2.5);
      g.add(mic);
      // 白スチール脚 6本 + キャスター
      const legH = mrTH - mrTopT - 4;
      for (const [lx, ly] of [[-355, -62], [-355, 62], [0, -96], [0, 96], [355, -62], [355, 62]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.8, legH, 12), legWMat);
        leg.rotation.x = Math.PI / 2;
        leg.position.set(tCx + lx, tCy + ly, FL_TOP + 4 + legH / 2);
        const ft = new THREE.Mesh(new THREE.CylinderGeometry(6.0, 6.0, 4, 12), wheelMat);
        ft.rotation.x = Math.PI / 2;
        ft.position.set(tCx + lx, tCy + ly, FL_TOP + 2);
        g.add(leg, ft);
      }
      addSolidBox(tCx - 395, tCx + 395, tCy - 120, tCy + 120, Z0, FL_TOP + mrTH + 10);

      // カラフルキャスターチェア6脚 (photo-1: マゼンタ2、スカイブルー2、ライムグリーン2)
      const chMats = {
        magenta: new THREE.MeshStandardMaterial({ color: 0xb61c74, roughness: 0.72 }),
        sky:     new THREE.MeshStandardMaterial({ color: 0x1aa4df, roughness: 0.72 }),
        lime:    new THREE.MeshStandardMaterial({ color: 0xa9cf18, roughness: 0.72 }),
      };
      const addChair4F = (cx, cy, rz, colKey) => {
        const cg = new THREE.Group();
        cg.position.set(cx, cy, FL_TOP);
        cg.rotation.z = rz;
        const fm = chMats[colKey];
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 72, 10), legWMat);
        stem.rotation.x = Math.PI / 2;
        stem.position.z = 42;
        cg.add(stem);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const arm = new THREE.Mesh(new THREE.BoxGeometry(36, 4.5, 4.2), legWMat);
          arm.position.set(Math.cos(a) * 18, Math.sin(a) * 18, 9);
          arm.rotation.z = a;
          const cas = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 4.2, 10), wheelMat);
          cas.position.set(Math.cos(a) * 34, Math.sin(a) * 34, 4.2);
          cg.add(arm, cas);
        }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(66, 62, 11), fm);
        seat.position.set(0, 0, 82);
        const back = new THREE.Mesh(new THREE.BoxGeometry(10, 60, 74), fm);
        back.position.set(-28, 0, 124);
        back.rotation.y = -0.10;
        cg.add(seat, back);
        g.add(cg);
      };
      // 西側マゼンタ2脚 (+X寄り向き)、北側スカイブルー2脚 (+Y向き)、南側ライムグリーン2脚 (-Y向き)
      addChair4F(tCx - 432, tCy - 44, -0.15, 'magenta');
      addChair4F(tCx - 432, tCy + 48, 0.18, 'magenta');
      addChair4F(tCx - 140, tCy - 146, Math.PI / 2 - 0.10, 'sky');
      addChair4F(tCx + 150, tCy - 146, Math.PI / 2 + 0.10, 'sky');
      addChair4F(tCx - 140, tCy + 146, -Math.PI / 2 + 0.12, 'lime');
      addChair4F(tCx + 150, tCy + 146, -Math.PI / 2 - 0.12, 'lime');
    }

    // 4F 廊下南側の連続白壁 (西壁 x=-3525..-2000 / 東壁 x=100..2300 と同じ y=650..750 厚み100で完全面一接続)
    // ・手前側 (x=-1480..-1140): ガラス2枚両開きドア
    // ・エレベーターホール南壁 (-1140..100): photo-2.jpg 準拠のフラット白壁 (厚み100)
    // ・東側 (x=165..345, y=650..750): ガラス1枚横スライドドア (南向き正面から左/東側へ約30cmシフト)
    const swY = 700, swT = 100;
    const swDZTop = Z0 + 362;
    const dblX0 = -1480, dblX1 = -1140;
    const sldX0 = 165, sldX1 = 345;
    const addSouthWallSeg = (x0, x1) => {
      if (x1 <= x0 + 1) return;
      addBox(x1 - x0, swT, lwH, (x0 + x1) / 2, swY, lwCz, whiteWallMat);
      addBox(x1 - x0, swT + 2.5, 12, (x0 + x1) / 2, swY, FL_TOP + 6, baseTrimMat);
      addSolidBox(x0, x1, swY - swT / 2, swY + swT / 2);
    };
    addSouthWallSeg(-2000, dblX0);
    addSouthWallSeg(dblX1, 100);
    // 両開きドア上の白垂れ壁
    addBox(dblX1 - dblX0, swT, Z_CEIL - swDZTop, (dblX0 + dblX1) / 2, swY, (swDZTop + Z_CEIL) / 2, whiteWallMat);

    // 4F 南東側天井補完 (スライドドア奥 y=650..1400, x=200..1460 — 4F三角ベランダ y=1400..2614 の北側室内のみ)
    addBox(1260, 750, 2.0, 830, 1025, Z_CEIL, blueCeilMat);

    const stainlessMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, metalness: 0.88, roughness: 0.2, side: THREE.DoubleSide });
    const glassDoorPaneMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2f2f8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 手前側: 濃茶見込み枠 (y=650..750 面一) + 厚みのあるステンレス上下レール + 強化ガラス2枚両開きドア + 縦長ステンレスハンドル
    addBox(6, swT + 6, swDZTop - Z0, dblX0 + 3, swY, (Z0 + swDZTop) / 2, walnutFrameMat);
    addBox(6, swT + 6, swDZTop - Z0, dblX1 - 3, swY, (Z0 + swDZTop) / 2, walnutFrameMat);
    addBox(dblX1 - dblX0, swT + 6, 6, (dblX0 + dblX1) / 2, swY, swDZTop - 3, walnutFrameMat);
    if (Array.isArray(doorDefs)) {
      const inX0 = dblX0 + 6, inX1 = dblX1 - 6;
      const leafW = (inX1 - inX0) / 2 - 1.2;
      const lZ0 = FL_TOP + 1, lZ1 = swDZTop - 6, lH = lZ1 - lZ0, lCz = (lZ0 + lZ1) / 2;
      const mkFramelessSouthLeaf = (dirX) => {
        const lg = new THREE.Group();
        const railH = 16, mx = dirX * (leafW / 2);
        const rT = new THREE.Mesh(new THREE.BoxGeometry(leafW, 12, railH), stainlessMat); rT.position.set(mx, 0, lZ1 - railH / 2);
        const rB = new THREE.Mesh(new THREE.BoxGeometry(leafW, 12, railH), stainlessMat); rB.position.set(mx, 0, lZ0 + railH / 2);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(leafW - 1, 5.5, lH - railH * 2 + 1), glassDoorPaneMat); pane.position.set(mx, 0, lCz);
        // 縦長ステンレスチューブハンドル (表裏両面)
        const hX = dirX * (leafW - 16);
        const hBarH = 165, hBarCz = FL_TOP + 178;
        for (const sY of [-1, 1]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, hBarH, 10), stainlessMat);
          bar.rotation.x = Math.PI / 2;
          bar.position.set(hX, sY * 11, hBarCz);
          for (const dz of [-hBarH / 2 + 12, hBarH / 2 - 12]) {
            const st = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 11, 8), stainlessMat);
            st.position.set(hX, sY * 5.5, hBarCz + dz);
            lg.add(st);
          }
          lg.add(bar);
        }
        lg.add(rT, rB, pane);
        return lg;
      };
      const aabb = { minx: dblX0, maxx: dblX1, miny: swY - swT / 2, maxy: swY + swT / 2, z0: Z0, z1: swDZTop, cx: (dblX0 + dblX1) / 2, cy: swY };
      const ctr = { x: (dblX0 + dblX1) / 2, y: swY }, nrm = { x: 0, y: 1 };
      const gW = new THREE.Group(); gW.position.set(inX0, swY, 0); gW.add(mkFramelessSouthLeaf(1));
      const gE = new THREE.Group(); gE.position.set(inX1, swY, 0); gE.add(mkFramelessSouthLeaf(-1));
      doorDefs.push({ group: gW, kind: 'swing', swingDir: 1, fixedSwing: 1, center: ctr, nrm, aabb });
      doorDefs.push({ group: gE, kind: 'swing', swingDir: -1, fixedSwing: 1, center: ctr, nrm, aabb });
    }

    // 東側 (x=165..345, y=650..750): 濃茶細枠 + 上部ステンレススライドレール + ガラス1枚横スライドドア (タップ/クリックで東側+Xへスライド開閉)
    const sldWallY = 656;
    // 開口見込み枠 (y=650..750 の白壁を綺麗に囲う)
    addBox(6, 106, swDZTop - Z0, sldX0 + 3, 700, (Z0 + swDZTop) / 2, walnutFrameMat);
    addBox(6, 106, swDZTop - Z0, sldX1 - 3, 700, (Z0 + swDZTop) / 2, walnutFrameMat);
    addBox(sldX1 - sldX0, 106, 6, (sldX0 + sldX1) / 2, 700, swDZTop - 3, walnutFrameMat);
    // 東(+X)側スライド延長ステンレスレール
    addBox((sldX1 - sldX0) * 2.05, 10, 14, sldX1, sldWallY - 11, swDZTop - 8, stainlessMat);
    if (Array.isArray(doorDefs)) {
      const sW = (sldX1 - sldX0) - 8;
      const lZ0 = FL_TOP + 1, lZ1 = swDZTop - 6, lH = lZ1 - lZ0, lCz = (lZ0 + lZ1) / 2;
      const railH = 16;
      const sldGrp = new THREE.Group();
      sldGrp.position.set((sldX0 + sldX1) / 2, sldWallY - 10.5, 0);
      const rT = new THREE.Mesh(new THREE.BoxGeometry(sW, 10, railH), stainlessMat); rT.position.set(0, 0, lZ1 - railH / 2);
      const rB = new THREE.Mesh(new THREE.BoxGeometry(sW, 10, railH), stainlessMat); rB.position.set(0, 0, lZ0 + railH / 2);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(sW - 2, 4.8, lH - railH * 2 + 1), glassDoorPaneMat); pane.position.set(0, 0, lCz);
      // 縦長ハンドル (西端寄り = 開口手前側)
      const hX = -sW / 2 + 18, hBarH = 152, hBarCz = FL_TOP + 174;
      for (const sY of [-1, 1]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, hBarH, 10), stainlessMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(hX, sY * 10, hBarCz);
        for (const dz of [-hBarH / 2 + 12, hBarH / 2 - 12]) {
          const st = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 10, 8), stainlessMat);
          st.position.set(hX, sY * 5, hBarCz + dz);
          sldGrp.add(st);
        }
        sldGrp.add(bar);
      }
      sldGrp.add(rT, rB, pane);
      doorDefs.push({
        group: sldGrp,
        kind: 'slide',
        axis: 'x',
        dir: 1,
        len: sW - 14,
        aabb: { minx: sldX0, maxx: sldX1, miny: 644, maxy: 754, z0: Z0, z1: swDZTop },
      });
    }

    // 東オフィス入口の白壁 + ガラス扉 (左側/北側=固定FIXガラス、右側/南側のみ手前/-Xエレベーターホール側へ開く片開き扉)
    const eX = 50, eDY0 = 95, eDY1 = 575, eDZTop = Z0 + 365;
    addBox(16, eDY0 - 25, lwH, eX, (25 + eDY0) / 2, lwCz, whiteWallMat);
    addBox(16, 650 - eDY1, lwH, eX, (eDY1 + 650) / 2, lwCz, whiteWallMat);
    addBox(16, eDY1 - eDY0, Z_CEIL - eDZTop, eX, (eDY0 + eDY1) / 2, (eDZTop + Z_CEIL) / 2, whiteWallMat);
    addSolidBox(eX - 8, eX + 8, 25, eDY0);
    addSolidBox(eX - 8, eX + 8, eDY1, 650);
    addBox(22, 6, eDZTop - Z0, eX, eDY0 + 3, (Z0 + eDZTop) / 2, walnutFrameMat);
    addBox(22, 6, eDZTop - Z0, eX, eDY1 - 3, (Z0 + eDZTop) / 2, walnutFrameMat);
    addBox(22, eDY1 - eDY0, 6, eX, (eDY0 + eDY1) / 2, eDZTop - 3, walnutFrameMat);
    {
      const inY0 = eDY0 + 6, inY1 = eDY1 - 6, midY = (inY0 + inY1) / 2;
      const leafW = (inY1 - inY0) / 2 - 1.2;
      const lZ0 = FL_TOP + 1, lZ1 = eDZTop - 6, lH = lZ1 - lZ0, lCz = (lZ0 + lZ1) / 2;
      const mkEastFramelessLeaf = (dirY, withHandle) => {
        const lg = new THREE.Group();
        const railH = 16, my = dirY * (leafW / 2);
        const rT = new THREE.Mesh(new THREE.BoxGeometry(11, leafW, railH), stainlessMat); rT.position.set(0, my, lZ1 - railH / 2);
        const rB = new THREE.Mesh(new THREE.BoxGeometry(11, leafW, railH), stainlessMat); rB.position.set(0, my, lZ0 + railH / 2);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(4.8, leafW - 1, lH - railH * 2 + 1), glassDoorPaneMat); pane.position.set(0, my, lCz);
        if (withHandle) {
          const hY = dirY * (leafW - 17);
          const hBarH = 176, hBarCz = FL_TOP + 180;
          for (const sX of [-1, 1]) {
            const bar = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, hBarH, 10), stainlessMat);
            bar.rotation.x = Math.PI / 2;
            bar.position.set(sX * 9, hY, hBarCz);
            for (const dz of [-hBarH / 2 + 14, hBarH / 2 - 14]) {
              const st = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 9, 8), stainlessMat);
              st.rotation.z = Math.PI / 2;
              st.position.set(sX * 4.5, hY, hBarCz + dz);
              lg.add(st);
            }
            lg.add(bar);
          }
        }
        lg.add(rT, rB, pane);
        return lg;
      };
      // 左側 (北側 y=inY0..midY): 固定FIXガラス (開かない・当たり判定固定)
      const gFixedN = new THREE.Group();
      gFixedN.position.set(eX, inY0, 0);
      gFixedN.add(mkEastFramelessLeaf(1, false));
      g.add(gFixedN);
      addSolidBox(eX - 6, eX + 6, eDY0, midY);
      // 右側 (南側 y=midY..inY1): 手前 (-X エレベーターホール側) にのみ開く片開きガラス扉
      if (Array.isArray(doorDefs)) {
        const rightAabb = { minx: eX - 10, maxx: eX + 10, miny: midY, maxy: eDY1, z0: Z0, z1: eDZTop, cx: eX, cy: (midY + eDY1) / 2 };
        const rightCtr = { x: eX, y: (midY + eDY1) / 2 }, nrm = { x: 1, y: 0 };
        const gS = new THREE.Group();
        gS.position.set(eX, inY1, 0);
        gS.add(mkEastFramelessLeaf(-1, true));
        doorDefs.push({ group: gS, kind: 'swing', swingDir: 1, fixedSwing: -1, center: rightCtr, nrm, aabb: rightAabb });
      }
    }

    // --- 6. 4F 東オフィス西側の造り付け収納棚 & 濃茶4枚折戸風両開きドア (x=-75..50, y=-450..-75 / photo-1.jpg 再現) ---
    {
      const clX0 = -74, clX1 = 50;            // エレベーター昇降路東壁(-75)〜東ガラス壁ライン(50)の奥行き124
      const clY0 = -475, clY1 = -75;          // 北壁(-475)〜エレベーター前壁(-75)
      const clDY0 = -418, clDY1 = -108;       // 扉開口幅 310 (両端に白袖壁32/33)
      const clDTop = Z0 + 382;                // 扉高さ 382 (上部は白垂れ壁)
      const clW = clX1 - clX0;
      const clMidX = (clX0 + clX1) / 2;
      const clDoorH = clDTop - FL_TOP;

      // 白い外枠 (左右袖壁・上部垂れ壁・内部背板/側板/天井)
      addBox(clW, clDY0 - clY0, lwH, clMidX, (clY0 + clDY0) / 2, lwCz, whiteWallMat);
      addBox(clW, clY1 - clDY1, lwH, clMidX, (clDY1 + clY1) / 2, lwCz, whiteWallMat);
      addBox(12, clDY1 - clDY0, Z_CEIL - clDTop, clX1 - 6, (clDY0 + clDY1) / 2, (clDTop + Z_CEIL) / 2, whiteWallMat);
      addBox(6, clDY1 - clDY0 + 4, lwH, clX0 + 3, (clDY0 + clDY1) / 2, lwCz, whiteWallMat);
      addBox(clW, clDY1 - clDY0 + 4, 6, clMidX, (clDY0 + clDY1) / 2, clDTop + 3, whiteWallMat);
      addSolidBox(clX0, clX1, clY0, clDY0);
      addSolidBox(clX0, clX1, clDY1, clY1);
      addSolidBox(clX0, clX0 + 20, clDY0, clDY1);

      // 他階 (3F/4F西収納・扉2) と完全同一の濃茶縦木目4パネル両開き収納扉 + 外枠
      const clJambW = 8, clHeaderH = 9, clSillH = 3.5;
      g.add(createDoor2FrameThree(clX1 - 3, clDY0, clDY1, FL_TOP, clDTop, 14, clJambW, clHeaderH, clSillH));

      // 内部の可動収納棚 5段 + ファイル・保管箱・カタログ・備品
      const shelfBoardMat = new THREE.MeshStandardMaterial({ color: 0xedeae2, roughness: 0.55, metalness: 0.04 });
      const shelfDepth = clW - 22;
      const shelfMidX = clX0 + 8 + shelfDepth / 2;
      const shelfSpanY = clDY1 - clDY0 - 12;
      const shelfMidY = (clDY0 + clDY1) / 2;
      const boxColors = [0xd6c2a5, 0x2563eb, 0x0f766e, 0xc2410c, 0x475569, 0x7c3aed, 0xb91c1c, 0xca8a04];
      const shelfZs = [FL_TOP + 64, FL_TOP + 128, FL_TOP + 192, FL_TOP + 256, FL_TOP + 320];
      shelfZs.forEach((sz, si) => {
        addBox(shelfDepth, shelfSpanY, 4.5, shelfMidX, shelfMidY, sz, shelfBoardMat);
        // 左右棚柱 (アルミ)
        if (si === 0) {
          for (const py of [clDY0 + 8, clDY1 - 8]) {
            for (const px of [clX0 + 20, clX1 - 24]) {
              addBox(2.5, 2.5, clDoorH - 16, px, py, FL_TOP + clDoorH / 2, stainlessMat);
            }
          }
        }
        // 各段にファイルバインダーやアーカイブボックスを整理配置
        let cy = clDY0 + 24;
        let idx = si * 7;
        while (cy < clDY1 - 36) {
          const isArchiveBox = (idx % 3 === 0);
          const itemW = isArchiveBox ? 42 : 16 + (idx % 3) * 4;
          const itemH = isArchiveBox ? 38 : 44 + (idx % 2) * 5;
          const itemD = isArchiveBox ? 64 : 52;
          if (cy + itemW > clDY1 - 18) break;
          const col = isArchiveBox ? (idx % 2 === 0 ? 0xd8c7ad : 0xf1f5f9) : boxColors[idx % boxColors.length];
          const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.04 });
          addBox(itemD, itemW - 2, itemH, shelfMidX + 4, cy + itemW / 2, sz + 2.25 + itemH / 2, mat);
          cy += itemW + (isArchiveBox ? 8 : 3);
          idx++;
        }
      });

      if (Array.isArray(doorDefs)) {
        const inY0 = clDY0 + clJambW, inY1 = clDY1 - clJambW;
        const leafW = (inY1 - inY0) / 2;
        const leafZ0 = FL_TOP + clSillH, leafZ1 = clDTop - clHeaderH;
        const leafH = leafZ1 - leafZ0;
        const leafCz = (leafZ0 + leafZ1) / 2;
        const clAabb = { minx: clX1 - 10, maxx: clX1 + 10, miny: clDY0, maxy: clDY1, z0: Z0, z1: clDTop, cx: clX1, cy: (clDY0 + clDY1) / 2 };
        const clCtr = { x: clX1, y: (clDY0 + clDY1) / 2 }, clNrm = { x: 1, y: 0 };
        const clN = createDoor2LeafThree(leafW, leafH, 8, leafCz, 1);
        clN.position.set(clX1 - 2, inY0, 0);
        const clS = createDoor2LeafThree(leafW, leafH, 8, leafCz, -1);
        clS.position.set(clX1 - 2, inY1, 0);
        // 両扉とも東側 (+X オフィス側) へ外開き
        doorDefs.push({ group: clN, kind: 'swing', swingDir: -1, fixedSwing: 1, center: clCtr, nrm: clNrm, aabb: clAabb });
        doorDefs.push({ group: clS, kind: 'swing', swingDir: 1, fixedSwing: 1, center: clCtr, nrm: clNrm, aabb: clAabb });
      }
    }

    // --- 7. 4F 南側執務エリア: 台形連結テーブル 3グループ + カラフルチェア + 白両開きスチール棚 5台 (2箇所・高さ150cm・中棚4段) ---
    {
      // 4F会議室と同仕様の淡木目天板・白スチール脚・3色キャスターチェア
      const srTH = 146, srTopT = 6.2;
      const srAshTex = makeLocalTex(512, 256, (ctx, w, h) => {
        ctx.fillStyle = '#e8dfd0';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 3) {
          const wv = Math.sin(y * 0.08) * 0.5 + Math.cos(y * 0.21) * 0.5;
          ctx.fillStyle = wv > 0.1 ? 'rgba(202,188,166,0.26)' : 'rgba(255,250,242,0.24)';
          ctx.fillRect(0, y, w, 2);
        }
      });
      const srAshTopMat = new THREE.MeshStandardMaterial({ map: srAshTex, roughness: 0.40, metalness: 0.04, side: THREE.DoubleSide });
      const srAshEdgeMat = new THREE.MeshStandardMaterial({ color: 0xd4c8b4, roughness: 0.48 });
      const srLegWMat = new THREE.MeshStandardMaterial({ color: 0xedeff2, roughness: 0.32, metalness: 0.22 });
      const srWheelMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.65 });
      const srChMats = {
        magenta: new THREE.MeshStandardMaterial({ color: 0xb61c74, roughness: 0.72 }),
        sky:     new THREE.MeshStandardMaterial({ color: 0x1aa4df, roughness: 0.72 }),
        lime:    new THREE.MeshStandardMaterial({ color: 0xa9cf18, roughness: 0.72 }),
      };

      // 60°等脚台形テーブル 1台 (内辺140・外辺280・奥行121.24 — 隣り合わせで60°ずつ隙間なく密着連結)
      const sTrap = 140;
      const rIn = (sTrap / 2) * Math.sqrt(3);   // 121.24
      const rOut = sTrap * Math.sqrt(3);        // 242.49
      const trapShape = new THREE.Shape();
      trapShape.moveTo(rIn, -sTrap / 2);
      trapShape.lineTo(rOut, -sTrap);
      trapShape.lineTo(rOut, sTrap);
      trapShape.lineTo(rIn, sTrap / 2);
      trapShape.closePath();
      const trapGeo = new THREE.ExtrudeGeometry(trapShape, {
        depth: srTopT,
        bevelEnabled: true,
        bevelThickness: 0.7,
        bevelSize: 0.7,
        bevelSegments: 2,
      });
      const tpUv = trapGeo.getAttribute('uv');
      for (let i = 0; i < tpUv.count; i++) tpUv.setXY(i, (tpUv.getX(i) - rIn) / 130, (tpUv.getY(i) + sTrap) / (sTrap * 2));
      tpUv.needsUpdate = true;

      const makeSrChair = (colKey) => {
        const cg = new THREE.Group();
        const fm = srChMats[colKey];
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 72, 10), srLegWMat);
        stem.rotation.x = Math.PI / 2;
        stem.position.z = 42;
        cg.add(stem);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const arm = new THREE.Mesh(new THREE.BoxGeometry(36, 4.5, 4.2), srLegWMat);
          arm.position.set(Math.cos(a) * 18, Math.sin(a) * 18, 9);
          arm.rotation.z = a;
          const cas = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 4.2, 10), srWheelMat);
          cas.position.set(Math.cos(a) * 34, Math.sin(a) * 34, 4.2);
          cg.add(arm, cas);
        }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(66, 62, 11), fm);
        seat.position.set(0, 0, 82);
        const back = new THREE.Mesh(new THREE.BoxGeometry(10, 60, 74), fm);
        back.position.set(-28, 0, 124);
        back.rotation.y = -0.10;
        cg.add(seat, back);
        return cg;
      };

      const legH = srTH - srTopT - 4;
      const addTrapezoidGroup = (gx, gy, baseRot, colorOrder, extraTables = 0) => {
        const grp = new THREE.Group();
        grp.position.set(gx, gy, FL_TOP);
        grp.rotation.z = baseRot;
        // extraTables === 5 の場合は外周6台 (既存3 + 追加3) + 内側中央2台 = 計8台で完全な正六角形にする
        const angles = extraTables >= 5
          ? [-Math.PI / 3, 0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, -(2 * Math.PI) / 3]
          : [-Math.PI / 3, 0, Math.PI / 3];
        const addTrapLegs = (parentGrp) => {
          for (const [lx, ly] of [[rIn + 18, -50], [rIn + 18, 50], [rOut - 18, -112], [rOut - 18, 112]]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 4.6, legH, 10), srLegWMat);
            leg.rotation.x = Math.PI / 2;
            leg.position.set(lx, ly, 4 + legH / 2);
            const ft = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.8, 4, 10), srWheelMat);
            ft.rotation.x = Math.PI / 2;
            ft.position.set(lx, ly, 2);
            parentGrp.add(leg, ft);
          }
        };
        angles.forEach((ang, ti) => {
          const tg = new THREE.Group();
          tg.rotation.z = ang;
          const topM = new THREE.Mesh(trapGeo, [srAshTopMat, srAshEdgeMat]);
          topM.position.z = srTH - srTopT;
          tg.add(topM);
          addTrapLegs(tg);
          // 各台形テーブルの長い辺にカラフルキャスターチェア1脚 (中央配置・テーブル中心向き)
          const chCol = colorOrder[ti % colorOrder.length];
          const ch = makeSrChair(chCol);
          ch.position.set(rOut + 42, 0, 0);
          ch.rotation.z = Math.PI;
          tg.add(ch);
          grp.add(tg);
        });
        // 内側中央1台目 (4台目): 逆向き台形テーブルを中央内側に密着配置し、下面 (ローカル x=0) を一直線の平らな面にする
        if (extraTables >= 1) {
          const fillTg = new THREE.Group();
          fillTg.position.set(rOut, 0, 0);
          fillTg.rotation.z = Math.PI;
          const fillTop = new THREE.Mesh(trapGeo, [srAshTopMat, srAshEdgeMat]);
          fillTop.position.z = srTH - srTopT;
          fillTg.add(fillTop);
          addTrapLegs(fillTg);
          // 下面が露出する 4台構成 (extraTables === 1) のみ、露出した長い辺に椅子1脚を配置
          if (extraTables === 1) {
            const fillCh = makeSrChair(colorOrder[1 % colorOrder.length]);
            fillCh.position.set(rOut + 42, 0, 0);
            fillCh.rotation.z = Math.PI;
            fillTg.add(fillCh);
          }
          grp.add(fillTg);
        }
        // 内側中央2台目 (5台目 / 8台目): 4台目の長辺 (ローカル x=0) に背中合わせで密着配置 (ローカル x:-rIn..0)
        if (extraTables >= 2) {
          const extTg = new THREE.Group();
          extTg.position.set(-rOut, 0, 0);
          const extTop = new THREE.Mesh(trapGeo, [srAshTopMat, srAshEdgeMat]);
          extTop.position.z = srTH - srTopT;
          extTg.add(extTop);
          addTrapLegs(extTg);
          grp.add(extTg);
        }

        g.add(grp);
        // 各台形ユニット単位の軽量当たり判定
        for (const ang of angles) {
          const a = baseRot + ang;
          const midR = (rIn + rOut) / 2;
          const cx = gx + Math.cos(a) * midR;
          const cy = gy + Math.sin(a) * midR;
          addSolidBox(cx - 90, cx + 90, cy - 90, cy + 90, Z0, FL_TOP + srTH + 10);
        }
        if (extraTables >= 1) {
          const fcx = gx + Math.cos(baseRot) * (rIn * 0.5);
          const fcy = gy + Math.sin(baseRot) * (rIn * 0.5);
          const fHalfX = Math.abs(Math.cos(baseRot)) * 58 + Math.abs(Math.sin(baseRot)) * 130;
          const fHalfY = Math.abs(Math.sin(baseRot)) * 58 + Math.abs(Math.cos(baseRot)) * 130;
          addSolidBox(fcx - fHalfX, fcx + fHalfX, fcy - fHalfY, fcy + fHalfY, Z0, FL_TOP + srTH + 10);
        }
        if (extraTables >= 2) {
          const ecx = gx + Math.cos(baseRot) * (-rIn * 0.5);
          const ecy = gy + Math.sin(baseRot) * (-rIn * 0.5);
          const eHalfX = Math.abs(Math.cos(baseRot)) * 58 + Math.abs(Math.sin(baseRot)) * 115;
          const eHalfY = Math.abs(Math.sin(baseRot)) * 58 + Math.abs(Math.cos(baseRot)) * 115;
          addSolidBox(ecx - eHalfX, ecx + eHalfX, ecy - eHalfY, ecy + eHalfY, Z0, FL_TOP + srTH + 10);
        }
      };

      // 4F 6グループ配置 (全テーブル長い辺に椅子1脚):
      // 1(東): 1台追加(計4台・下面平ら) & 北側スチール棚前面(y=840)から椅子後ろに約1m(180 GD → 椅子背1020 / 天板1095)空けて配置
      // 2(中央東・ベランダ側): 2台追加(計5台) & ベランダ窓ガラス面から約1m(177〜180 GD)空けて近づける
      // 3(西): 5台追加(外周3+中央2=計8台の完全正六角形・外周6辺に椅子各1脚)
      // 4(南中央 x:-1967, y:2220): 西側と同じ8台構成の机グループを追加配置
      // 5(東側オフィス部屋中心 x:1114, y:88 — 部屋範囲 x:50..2178, y:-475..650): 同じ8台構成一式を中央配置
      // 6(北側9連スチール棚前 x:-1960, y:1190): グループ2と同じ5台構成の机グループを追加配置
      addTrapezoidGroup(-520, 1095, Math.PI / 2, ['sky', 'magenta', 'lime'], 1);
      addTrapezoidGroup(-780, 1870, Math.PI / 2 - 0.32, ['magenta', 'lime', 'sky'], 2);
      addTrapezoidGroup(-2860, 1950, Math.PI / 2 + 0.16, ['lime', 'sky', 'magenta'], 5);
      addTrapezoidGroup(-1967, 2220, Math.PI / 2 + 0.16, ['sky', 'magenta', 'lime'], 5);
      addTrapezoidGroup(1114, 88, Math.PI / 2, ['lime', 'sky', 'magenta'], 5);
      addTrapezoidGroup(-1960, 1190, Math.PI / 2 - 0.32, ['magenta', 'lime', 'sky'], 2);

      // 添付図の黄色2箇所: 高さ150cm(285 GD)の白い両開きスチール収納棚 合計14台 (中棚4段・タップ/クリックで両開き)
      // 左側(西壁側): 左に1台分隙間(186 GD)を空けて計9台 (3台+6台追加: x=-3296..-1640)
      // 右側(ドア間): 右へ約30cm(+45)ずらして計5台 (2台+3台追加: x=-775..+145)
      const cabBodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.36, metalness: 0.18, side: THREE.DoubleSide });
      const cabInnerMat = new THREE.MeshStandardMaterial({ color: 0xe6eaef, roughness: 0.50, metalness: 0.10, side: THREE.DoubleSide });
      const cabPlinthMat = new THREE.MeshStandardMaterial({ color: 0x2c333b, roughness: 0.55, metalness: 0.25 });
      const cabHandleMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.28, metalness: 0.72 });
      const filePalette = [0x2563eb, 0x0f766e, 0xd97706, 0x475569, 0xb91c1c, 0x64748b, 0xd6c2a5];

      const cabW = 184;
      const addWhiteSteelCabinet = (x0, idxSeed) => {
        const cw = cabW, cd = 90, ch = 285, plinthH = 12, wallT = 3.5;
        const y0 = 750, y1 = y0 + cd;
        const cx = x0 + cw / 2, cy = (y0 + y1) / 2;
        const innerZ0 = FL_TOP + plinthH + wallT;
        const innerZ1 = FL_TOP + ch - wallT;
        const innerH = innerZ1 - innerZ0;

        // ベース台輪 + 天板・底板・背板・左右側板
        addBox(cw - 4, cd - 6, plinthH, cx, cy - 2, FL_TOP + plinthH / 2, cabPlinthMat);
        addBox(cw, cd, wallT, cx, cy, FL_TOP + plinthH + wallT / 2, cabBodyMat);
        addBox(cw, cd, wallT, cx, cy, FL_TOP + ch - wallT / 2, cabBodyMat);
        addBox(cw, wallT, ch - plinthH, cx, y0 + wallT / 2, FL_TOP + plinthH + (ch - plinthH) / 2, cabInnerMat);
        addBox(wallT, cd, ch - plinthH, x0 + wallT / 2, cy, FL_TOP + plinthH + (ch - plinthH) / 2, cabBodyMat);
        addBox(wallT, cd, ch - plinthH, x0 + cw - wallT / 2, cy, FL_TOP + plinthH + (ch - plinthH) / 2, cabBodyMat);

        // 中の棚 4段 (均等4段の白いスチール棚板 + バインダー・保管箱を整理収納)
        const stepZ = innerH / 5;
        for (let s = 1; s <= 4; s++) {
          const sz = innerZ0 + stepZ * s;
          addBox(cw - wallT * 2 - 1, cd - 12, 3.2, cx, y0 + 4 + (cd - 12) / 2, sz, cabBodyMat);
        }
        for (let tier = 0; tier < 5; tier++) {
          const baseZ = innerZ0 + stepZ * tier + 1.8;
          let bx = x0 + 12;
          let bi = idxSeed * 11 + tier * 5;
          while (bx < x0 + cw - 28) {
            const isBox = bi % 3 === 0;
            const bw = isBox ? 42 : 14 + (bi % 3) * 4;
            const bh = isBox ? 34 : 38 + (bi % 2) * 4;
            const bd = isBox ? 64 : 52;
            if (bx + bw > x0 + cw - 10) break;
            const fm = new THREE.MeshStandardMaterial({ color: filePalette[bi % filePalette.length], roughness: 0.72 });
            addBox(bw - 2, bd, bh, bx + bw / 2, y0 + 10 + bd / 2, baseZ + bh / 2, fm);
            bx += bw + (isBox ? 6 : 2.5);
            bi++;
          }
        }

        // 前面 (y = y1 = 840) の白い両開きスチール扉 (タップ/クリックで手前 +Y へ外開き)
        if (Array.isArray(doorDefs)) {
          const dInX0 = x0 + wallT, dInX1 = x0 + cw - wallT;
          const dLeafW = (dInX1 - dInX0) / 2 - 1.2;
          const dLeafH = ch - plinthH - wallT * 2 - 1.5;
          const dLeafCz = innerZ0 + dLeafH / 2;
          const mkCabDoor = (dirX) => {
            const dg = new THREE.Group();
            const mx = dirX * (dLeafW / 2);
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(dLeafW, 3.6, dLeafH), cabBodyMat);
            leaf.position.set(mx, 0, dLeafCz);
            // 縦型シルバー引手 (中央合わせ目寄り)
            const hx = dirX * (dLeafW - 12);
            const handle = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.2, 34), cabHandleMat);
            handle.position.set(hx, 2.2, dLeafCz + 4);
            dg.add(leaf, handle);
            if (dirX < 0) {
              // 右扉に小さなシリンダー鍵穴
              const lock = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 2.0, 10), cabPlinthMat);
              lock.position.set(hx, 2.4, dLeafCz + 28);
              dg.add(lock);
            }
            return dg;
          };
          const cabAabb = { minx: x0, maxx: x0 + cw, miny: y1 - 8, maxy: y1 + 10, z0: Z0, z1: FL_TOP + ch, cx, cy: y1 };
          const cabCtr = { x: cx, y: y1 }, cabNrm = { x: 0, y: 1 };
          const cabWGrp = new THREE.Group(); cabWGrp.position.set(dInX0, y1 - 1.8, 0); cabWGrp.add(mkCabDoor(1));
          const cabEGrp = new THREE.Group(); cabEGrp.position.set(dInX1, y1 - 1.8, 0); cabEGrp.add(mkCabDoor(-1));
          doorDefs.push({ group: cabWGrp, kind: 'swing', swingDir: 1, fixedSwing: 1, center: cabCtr, nrm: cabNrm, aabb: cabAabb });
          doorDefs.push({ group: cabEGrp, kind: 'swing', swingDir: -1, fixedSwing: 1, center: cabCtr, nrm: cabNrm, aabb: cabAabb });
        }

        // スチール棚本体の当たり判定 (扉の少し内側まで固定)
        addSolidBox(x0, x0 + cw, y0, y1 - 4, Z0, FL_TOP + ch);
      };

      // 左側(西壁側から1台分空けて計9台) + 右側(約30cm右へずらして計5台) = 計14台
      const cabXs = [];
      for (let i = 0; i < 9; i++) cabXs.push(-3296 + i * cabW);
      for (let i = 0; i < 5; i++) cabXs.push(-775 + i * cabW);
      cabXs.forEach((cx0, i) => addWhiteSteelCabinet(cx0, i + 1));
    }

    // --- 8. 4F 西ロビー右側の収納部屋 & 小さいミニキッチン (3Fと同一レイアウト再現) ---
    {
      const stX0 = -2635, stX1 = -2402, stY0 = 65, stY1 = 320;
      const stW = stX1 - stX0, stD = stY1 - stY0;
      const stCx = (stX0 + stX1) / 2, stCy = (stY0 + stY1) / 2;
      const stDoorY0 = 84, stDoorY1 = 300, stDoorH = 385;
      const stDoorX = stX0 - 3;
      const stJambW = 5, stHeaderH = 6, stSillH = 2.5;
      const stZ0 = FL_TOP, stZ1 = FL_TOP + stDoorH;

      // 収納部屋の外周白壁 + 白巾木 (西面 y:84..300 を扉開口)
      addBox(stW, 10, lwH, stCx, stY1 - 5, lwCz, whiteWallMat);
      addBox(stW + 2, 12.5, 12, stCx, stY1 - 5, FL_TOP + 6, baseTrimMat);
      addBox(stW, 10, lwH, stCx, stY0 + 5, lwCz, whiteWallMat);
      addBox(stW + 2, 12.5, 12, stCx, stY0 + 5, FL_TOP + 6, baseTrimMat);
      addBox(6, stD - 20, lwH, stX1 - 3, stCy, lwCz, whiteWallMat);
      addBox(8, stD - 20, 12, stX1 - 4, stCy, FL_TOP + 6, baseTrimMat);
      addBox(10, stDoorY0 - stY0, lwH, stX0 + 5, (stY0 + stDoorY0) / 2, lwCz, whiteWallMat);
      addBox(12.5, stDoorY0 - stY0, 12, stX0 + 5, (stY0 + stDoorY0) / 2, FL_TOP + 6, baseTrimMat);
      addBox(10, stY1 - stDoorY1, lwH, stX0 + 5, (stDoorY1 + stY1) / 2, lwCz, whiteWallMat);
      addBox(12.5, stY1 - stDoorY1, 12, stX0 + 5, (stDoorY1 + stY1) / 2, FL_TOP + 6, baseTrimMat);
      addBox(10, stDoorY1 - stDoorY0, Z_CEIL - stZ1, stX0 + 5, (stDoorY0 + stDoorY1) / 2, (stZ1 + Z_CEIL) / 2, whiteWallMat);
      addBox(stW - 4, stD - 4, 2, stCx, stCy, Z_CEIL - 2, whiteWallMat);
      {
        const stDlTrim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), dlTrimMat);
        stDlTrim.rotation.x = Math.PI / 2;
        stDlTrim.position.set(-2545, stCy, Z_CEIL - 3.6);
        const stDlDisc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), dlGlowMat);
        stDlDisc.rotation.x = Math.PI / 2;
        stDlDisc.position.set(-2545, stCy, Z_CEIL - 3.9);
        g.add(stDlTrim, stDlDisc);
      }
      addSolidBox(stX0 - 2, stX1, stY1 - 10, stY1 + 2, Z0, Z_CEIL);
      addSolidBox(stX0 - 2, stX1, stY0 - 2, stY0 + 10, Z0, Z_CEIL);
      addSolidBox(stX0 - 4, stX0 + 10, stY0, stDoorY0, Z0, Z_CEIL);
      addSolidBox(stX0 - 4, stX0 + 10, stDoorY1, stY1, Z0, Z_CEIL);

      // 収納部屋内の大型5段スチール収納棚 + 段ボール箱・ファイル・収納ケース
      {
        const rackX0 = -2492, rackX1 = -2410, rackY0 = 86, rackY1 = 298;
        const rackW = rackX1 - rackX0, rackD = rackY1 - rackY0;
        const rackCx = (rackX0 + rackX1) / 2, rackCy = (rackY0 + rackY1) / 2;
        const rackH = 330;
        const rackPostMat = new THREE.MeshStandardMaterial({ color: 0xb6bcc2, roughness: 0.38, metalness: 0.62 });
        const rackBoardMat = new THREE.MeshStandardMaterial({ color: 0xdcc8a8, roughness: 0.72, metalness: 0.04 });
        const boxCraftMat = new THREE.MeshStandardMaterial({ color: 0xc29b68, roughness: 0.85 });
        const boxWhiteMat = new THREE.MeshStandardMaterial({ color: 0xefefe9, roughness: 0.65 });
        const binNavyMat = new THREE.MeshStandardMaterial({ color: 0x2d4662, roughness: 0.52 });
        const binderMats = [
          new THREE.MeshStandardMaterial({ color: 0x2e649c, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0x3b7a54, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0xb84c3e, roughness: 0.55 }),
          new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.55 }),
        ];
        for (const px of [rackX0 + 3, rackX1 - 3]) {
          for (const py of [rackY0 + 3, rackCy, rackY1 - 3]) {
            addBox(5, 5, rackH, px, py, FL_TOP + rackH / 2, rackPostMat);
          }
        }
        const tiers = [FL_TOP + 22, FL_TOP + 96, FL_TOP + 170, FL_TOP + 244, FL_TOP + 318];
        for (const tz of tiers) addBox(rackW, rackD, 5, rackCx, rackCy, tz, rackBoardMat);
        addBox(64, 58, 46, rackCx, 128, tiers[0] + 25.5, binNavyMat);
        addBox(64, 58, 46, rackCx, 194, tiers[0] + 25.5, binNavyMat);
        addBox(62, 54, 44, rackCx, 258, tiers[0] + 24.5, boxCraftMat);
        for (const by of [122, 192, 260]) {
          addBox(58, 52, 42, rackCx, by, tiers[1] + 23.5, boxWhiteMat);
          addBox(2, 22, 10, rackCx - 29.5, by, tiers[1] + 28, new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.6 }));
        }
        for (let i = 0; i < 10; i++) {
          addBox(46, 8.5, 48, rackCx - 4, 104 + i * 11, tiers[2] + 26.5, binderMats[i % binderMats.length]);
        }
        addBox(54, 62, 36, rackCx, 256, tiers[2] + 20.5, boxCraftMat);
        addBox(56, 60, 42, rackCx, 128, tiers[3] + 23.5, boxCraftMat);
        addBox(54, 52, 38, rackCx, 196, tiers[3] + 21.5, boxWhiteMat);
        addBox(56, 56, 40, rackCx, 258, tiers[3] + 22.5, boxCraftMat);
        addBox(54, 64, 38, rackCx, 140, tiers[4] + 21.5, boxCraftMat);
        addBox(54, 64, 38, rackCx, 232, tiers[4] + 21.5, boxWhiteMat);
        addSolidBox(rackX0 - 4, stX1, rackY0 - 4, rackY1 + 4, Z0, Z0 + rackH + 20);
      }

      // 西面 (x=-2635) の収納扉: 3Fと同じ濃茶縦木目4パネル両開き扉 (タップ/クリック開閉)
      g.add(createDoor2FrameThree(stDoorX, stDoorY0, stDoorY1, stZ0, stZ1, 12, stJambW, stHeaderH, stSillH));
      if (Array.isArray(doorDefs)) {
        const stInnerY0 = stDoorY0 + stJambW;
        const stInnerY1 = stDoorY1 - stJambW;
        const stLeafW = (stInnerY1 - stInnerY0) / 2;
        const stLeafZ0 = stZ0 + stSillH;
        const stLeafZ1 = stZ1 - stHeaderH;
        const stLeafH = stLeafZ1 - stLeafZ0;
        const stCenterZ = (stLeafZ0 + stLeafZ1) / 2;
        const stDoorAabb = {
          minx: stDoorX - 8, maxx: stDoorX + 8,
          miny: stDoorY0, maxy: stDoorY1,
          z0: Z0, z1: stZ1,
          cx: stDoorX, cy: (stDoorY0 + stDoorY1) / 2,
        };
        const stDoorCenter = { x: stDoorX, y: (stDoorY0 + stDoorY1) / 2 };
        const stDoorNrm = { x: -1, y: 0 };
        const stLeafL = createDoor2LeafThree(stLeafW, stLeafH, 8, stCenterZ, 1);
        stLeafL.position.set(stDoorX - 1, stInnerY0, 0);
        const stLeafR = createDoor2LeafThree(stLeafW, stLeafH, 8, stCenterZ, -1);
        stLeafR.position.set(stDoorX - 1, stInnerY1, 0);
        doorDefs.push({ group: stLeafL, kind: 'swing', swingDir: 1, fixedSwing: 1, center: stDoorCenter, nrm: stDoorNrm, aabb: stDoorAabb });
        doorDefs.push({ group: stLeafR, kind: 'swing', swingDir: -1, fixedSwing: 1, center: stDoorCenter, nrm: stDoorNrm, aabb: stDoorAabb });
      }

      // 右奥の小さいミニキッチンカウンター (x=-2462..-2403, y=-172..48 / 3Fと同仕様)
      const cabGlossMat = new THREE.MeshStandardMaterial({ color: 0x1e2526, roughness: 0.2, metalness: 0.38, side: THREE.DoubleSide });
      const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f0, roughness: 0.28, metalness: 0.05 });
      const sinkSteelMat = new THREE.MeshStandardMaterial({ color: 0x9fa6ab, roughness: 0.26, metalness: 0.78 });
      const vkX0 = -2462, vkX1 = -2403, vkY0 = -172, vkY1 = 48;
      const vkW = vkX1 - vkX0, vkD = vkY1 - vkY0, vkCx = (vkX0 + vkX1) / 2, vkCy = (vkY0 + vkY1) / 2;
      addBox(vkW - 6, vkD, 14, vkCx + 3, vkCy, FL_TOP + 7, new THREE.MeshStandardMaterial({ color: 0x121516, roughness: 0.7 }));
      addBox(vkW, vkD, 114, vkCx, vkCy, FL_TOP + 71, cabGlossMat);
      for (const dy of [-98, -26, 44]) {
        addBox(1.4, 1.8, 110, vkX0 - 0.6, dy, FL_TOP + 71, new THREE.MeshStandardMaterial({ color: 0x0c0e0f, roughness: 0.9 }));
      }
      addBox(1.4, vkD - 4, 1.6, vkX0 - 0.6, vkCy, FL_TOP + 88, new THREE.MeshStandardMaterial({ color: 0x0c0e0f, roughness: 0.9 }));
      for (const hy of [-135, -62, 10]) {
        addBox(1.8, 28, 1.6, vkX0 - 1.4, hy, FL_TOP + 120, stainlessMat);
      }
      addBox(vkW + 4, vkD + 2, 7, vkCx - 1, vkCy, FL_TOP + 131.5, counterTopMat);
      addBox(34, 62, 1.8, vkCx + 2, -64, FL_TOP + 134.8, sinkSteelMat);
      addBox(28, 54, 1.4, vkCx + 2, -64, FL_TOP + 135.4, new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.45, metalness: 0.6 }));
      const fRiser = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.4, 34, 12), stainlessMat);
      fRiser.rotation.x = Math.PI / 2;
      fRiser.position.set(vkX1 - 12, -64, FL_TOP + 152);
      const fSpout = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 18, 10), stainlessMat);
      fSpout.rotation.z = Math.PI / 2;
      fSpout.position.set(vkX1 - 21, -64, FL_TOP + 167);
      g.add(fRiser, fSpout);
      addSolidBox(vkX0 - 2, vkX1 + 2, vkY0 - 2, vkY1 + 2, Z0, Z0 + 136);

      // ミニキッチン上の下がり天井 (4Fブルー) + 埋め込みダウンライト2灯
      addBox(86, 232, 44, -2445, -58, Z_CEIL - 22, blueCeilMat);
      for (const dlY of [-122, -4]) {
        const trim = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 1.4, 16), dlTrimMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.set(-2445, dlY, Z_CEIL - 44.6);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 1.8, 16), dlGlowMat);
        disc.rotation.x = Math.PI / 2;
        disc.position.set(-2445, dlY, Z_CEIL - 44.9);
        g.add(trim, disc);
      }
    }
  }

  // 4F サイボウズ風 社内ポータルサイネージ: Safariを一切開かず3D壁面TV内で完結操作 (スケジュール・掲示板・メッセージ / localStorage保存)
  let cybInsert = null;
  const CYB_STORE_KEY = 'daio_cybozu_board_v1';
  const defaultCybData = () => ({
    schedules: [
      { id: 1, time: '09:30', title: '朝礼・生産スケジュール共有', place: '3F大会議室' },
      { id: 2, time: '11:00', title: '新商品サンプル確認（ミニキャンバス等）', place: '2Fショールーム' },
      { id: 3, time: '14:00', title: 'OEM案件 お打ち合わせ', place: '4F会議室' },
      { id: 4, time: '16:30', title: '出荷・品質チェック確認', place: '4Fオフィス' },
    ],
    bulletins: [
      { id: 1, date: '本日', title: '2Fショールーム展示商品を更新しました', body: 'ミニキャンバス・PUミラー・リウォームカイロおよびパーツカタログを展示中です。' },
      { id: 2, date: '今週', title: '5Fラウンジ・トレーニングルームのご案内', body: '利用後はエアコン・照明および備品の整頓をお願いいたします。' },
    ],
    messages: [
      { id: 1, time: '09:15', author: '総務', text: 'おはようございます。本日の来客は14:00から4F会議室の予定です。' },
      { id: 2, time: '10:05', author: '営業', text: '新カタログのサンプル準備できました！' },
    ],
  });
  const loadCybData = () => {
    try {
      const raw = localStorage.getItem(CYB_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.schedules) && Array.isArray(parsed.bulletins) && Array.isArray(parsed.messages)) {
          return parsed;
        }
      }
    } catch {}
    return defaultCybData();
  };
  const saveCybData = (data) => {
    try { localStorage.setItem(CYB_STORE_KEY, JSON.stringify(data)); } catch {}
  };

  const getCybPose = (mesh) => {
    const pos = mesh && mesh.position ? mesh.position : new THREE.Vector3(-863.2, -65, FL_TOP + 258);
    const geomP = mesh && mesh.geometry && mesh.geometry.parameters;
    const sw = (geomP && geomP.width) || 212;
    const sh = (geomP && geomP.height) || 122;
    return {
      centerGD: pos.clone(),
      normalGD: new THREE.Vector3(-1, 0, 0),
      widthGD: sw,
      heightGD: sh,
      domW: 680,
      domH: Math.round(680 * sh / sw),
      maxDist: 20,
      depthOffset: 1.4,
    };
  };

  const ensureCybInsert = () => {
    if (cybInsert || typeof document === 'undefined') return cybInsert;
    const data = loadCybData();
    let curTab = 'schedule';

    const frameBox = document.createElement('div');
    frameBox.style.cssText = 'background:#f1f5f9;border:2px solid #005bac;overflow:hidden;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;box-sizing:border-box;';
    attachSignageOverlayGuards(frameBox);

    const nowD = new Date();
    const wDays = ['日', '月', '火', '水', '木', '金', '土'];
    const dateLabel = `${nowD.getMonth() + 1}月${nowD.getDate()}日(${wDays[nowD.getDay()]})`;

    const topBar = document.createElement('div');
    topBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:8px 94px 8px 12px;background:#005bac;color:#fff;flex-shrink:0;';
    topBar.innerHTML = `<div style="font-weight:800;font-size:16px;white-space:nowrap;">Cybozu Office <span style="font-weight:500;font-size:12px;opacity:.9;">｜ 大王製作所 社内ボード</span></div><div style="font-size:12px;font-weight:700;background:rgba(255,255,255,.18);padding:3px 9px;border-radius:999px;">${dateLabel}</div>`;

    const tabBar = document.createElement('div');
    tabBar.style.cssText = 'display:flex;gap:6px;padding:6px 10px;background:#e2e8f0;border-bottom:1px solid #cbd5e1;flex-shrink:0;';
    const tabs = [
      { id: 'schedule', label: '📅 スケジュール' },
      { id: 'bulletin', label: '📋 掲示板' },
      { id: 'message', label: '💬 メッセージ・メモ' },
    ];
    const tabBtns = new Map();
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;min-height:0;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;';

    const renderTab = () => {
      for (const [id, b] of tabBtns) {
        const active = id === curTab;
        b.style.background = active ? '#005bac' : '#ffffff';
        b.style.color = active ? '#ffffff' : '#1e293b';
        b.style.borderColor = active ? '#005bac' : '#cbd5e1';
      }
      body.innerHTML = '';

      if (curTab === 'schedule') {
        const form = document.createElement('form');
        form.style.cssText = 'display:flex;gap:6px;align-items:center;flex-shrink:0;';
        const timeIn = document.createElement('input');
        timeIn.type = 'text';
        timeIn.placeholder = '15:00';
        timeIn.value = '15:00';
        timeIn.style.cssText = 'width:82px;padding:7px 8px;border:1.5px solid #94a3b8;border-radius:8px;font:600 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;text-align:center;';
        const titleIn = document.createElement('input');
        titleIn.type = 'text';
        titleIn.placeholder = '予定を入力して追加…';
        titleIn.style.cssText = 'flex:1;min-width:0;padding:7px 10px;border:1.5px solid #94a3b8;border-radius:8px;font:500 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;';
        const addBtn = document.createElement('button');
        addBtn.type = 'submit';
        addBtn.textContent = '追加';
        addBtn.style.cssText = 'padding:8px 14px;border:none;border-radius:8px;background:#005bac;color:#fff;font:700 14px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;';
        form.append(timeIn, titleIn, addBtn);
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const t = titleIn.value.trim();
          if (!t) { titleIn.focus(); return; }
          data.schedules.push({ id: Date.now(), time: timeIn.value.trim() || '終日', title: t, place: '4F会議室' });
          data.schedules.sort((a, b) => String(a.time).localeCompare(String(b.time)));
          saveCybData(data);
          renderTab();
        });
        body.appendChild(form);

        for (const item of data.schedules) {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 10px;background:#fff;border:1px solid #cbd5e1;border-left:4px solid #0284c7;border-radius:8px;';
          const tm = document.createElement('div');
          tm.textContent = item.time;
          tm.style.cssText = 'font:800 14px/1 monospace;color:#005bac;min-width:52px;';
          const info = document.createElement('div');
          info.style.cssText = 'flex:1;min-width:0;';
          const tt = document.createElement('div');
          tt.textContent = item.title;
          tt.style.cssText = 'font:700 14px/1.3 system-ui,sans-serif;color:#0f172a;';
          const pl = document.createElement('div');
          pl.textContent = item.place || '';
          pl.style.cssText = 'font:500 11.5px/1.2 system-ui,sans-serif;color:#64748b;';
          info.append(tt, pl);
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = '×';
          del.style.cssText = 'border:none;background:#e2e8f0;color:#475569;border-radius:6px;width:26px;height:26px;font:700 15px/1 system-ui,sans-serif;cursor:pointer;flex-shrink:0;';
          del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            data.schedules = data.schedules.filter((s) => s.id !== item.id);
            saveCybData(data);
            renderTab();
          });
          row.append(tm, info, del);
          body.appendChild(row);
        }
      } else if (curTab === 'bulletin') {
        const form = document.createElement('form');
        form.style.cssText = 'display:flex;gap:6px;align-items:center;flex-shrink:0;';
        const titleIn = document.createElement('input');
        titleIn.type = 'text';
        titleIn.placeholder = '件名';
        titleIn.style.cssText = 'width:150px;padding:7px 9px;border:1.5px solid #94a3b8;border-radius:8px;font:600 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;';
        const bodyIn = document.createElement('input');
        bodyIn.type = 'text';
        bodyIn.placeholder = 'お知らせ内容を入力…';
        bodyIn.style.cssText = 'flex:1;min-width:0;padding:7px 10px;border:1.5px solid #94a3b8;border-radius:8px;font:500 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;';
        const postBtn = document.createElement('button');
        postBtn.type = 'submit';
        postBtn.textContent = '投稿';
        postBtn.style.cssText = 'padding:8px 14px;border:none;border-radius:8px;background:#0f766e;color:#fff;font:700 14px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;';
        form.append(titleIn, bodyIn, postBtn);
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const t = titleIn.value.trim();
          const b = bodyIn.value.trim();
          if (!t && !b) { titleIn.focus(); return; }
          data.bulletins.unshift({ id: Date.now(), date: dateLabel, title: t || '社内連絡', body: b });
          saveCybData(data);
          renderTab();
        });
        body.appendChild(form);

        for (const item of data.bulletins) {
          const card = document.createElement('div');
          card.style.cssText = 'padding:9px 11px;background:#fff;border:1px solid #cbd5e1;border-left:4px solid #0f766e;border-radius:8px;display:flex;flex-direction:column;gap:3px;';
          const top = document.createElement('div');
          top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;';
          const ttl = document.createElement('div');
          ttl.textContent = `📌 ${item.title}`;
          ttl.style.cssText = 'font:700 14px/1.3 system-ui,sans-serif;color:#0f172a;';
          const right = document.createElement('div');
          right.style.cssText = 'display:flex;align-items:center;gap:6px;flex-shrink:0;';
          const dtEl = document.createElement('span');
          dtEl.textContent = item.date;
          dtEl.style.cssText = 'font:600 11px/1 system-ui,sans-serif;color:#64748b;';
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = '×';
          del.style.cssText = 'border:none;background:#e2e8f0;color:#475569;border-radius:6px;width:24px;height:24px;font:700 14px/1 system-ui,sans-serif;cursor:pointer;';
          del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            data.bulletins = data.bulletins.filter((x) => x.id !== item.id);
            saveCybData(data);
            renderTab();
          });
          right.append(dtEl, del);
          top.append(ttl, right);
          const desc = document.createElement('div');
          desc.textContent = item.body || '';
          desc.style.cssText = 'font:400 12.5px/1.45 system-ui,sans-serif;color:#334155;';
          card.append(top, desc);
          body.appendChild(card);
        }
      } else {
        const form = document.createElement('form');
        form.style.cssText = 'display:flex;gap:6px;align-items:center;flex-shrink:0;';
        const authorIn = document.createElement('input');
        authorIn.type = 'text';
        authorIn.placeholder = '名前';
        authorIn.value = '自分';
        authorIn.style.cssText = 'width:84px;padding:7px 8px;border:1.5px solid #94a3b8;border-radius:8px;font:600 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;';
        const msgIn = document.createElement('input');
        msgIn.type = 'text';
        msgIn.placeholder = 'メッセージ・メモを入力…';
        msgIn.style.cssText = 'flex:1;min-width:0;padding:7px 10px;border:1.5px solid #94a3b8;border-radius:8px;font:500 16px/1.2 system-ui,sans-serif;background:#fff;color:#0f172a;';
        const sendBtn = document.createElement('button');
        sendBtn.type = 'submit';
        sendBtn.textContent = '送信';
        sendBtn.style.cssText = 'padding:8px 14px;border:none;border-radius:8px;background:#4f46e5;color:#fff;font:700 14px/1 system-ui,sans-serif;cursor:pointer;white-space:nowrap;';
        form.append(authorIn, msgIn, sendBtn);
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const txt = msgIn.value.trim();
          if (!txt) { msgIn.focus(); return; }
          const d = new Date();
          const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          data.messages.unshift({ id: Date.now(), time: hhmm, author: authorIn.value.trim() || '社内', text: txt });
          saveCybData(data);
          renderTab();
        });
        body.appendChild(form);

        for (const item of data.messages) {
          const row = document.createElement('div');
          row.style.cssText = 'padding:8px 10px;background:#fff;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:8px;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;';
          const left = document.createElement('div');
          left.style.cssText = 'flex:1;min-width:0;';
          const meta = document.createElement('div');
          meta.textContent = `${item.author}  ${item.time}`;
          meta.style.cssText = 'font:700 11.5px/1.2 system-ui,sans-serif;color:#4f46e5;margin-bottom:2px;';
          const tx = document.createElement('div');
          tx.textContent = item.text;
          tx.style.cssText = 'font:500 13.5px/1.4 system-ui,sans-serif;color:#0f172a;word-break:break-word;';
          left.append(meta, tx);
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = '×';
          del.style.cssText = 'border:none;background:#e2e8f0;color:#475569;border-radius:6px;width:24px;height:24px;font:700 14px/1 system-ui,sans-serif;cursor:pointer;flex-shrink:0;';
          del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            data.messages = data.messages.filter((m) => m.id !== item.id);
            saveCybData(data);
            renderTab();
          });
          row.append(left, del);
          body.appendChild(row);
        }
      }
    };

    for (const t of tabs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.label;
      b.style.cssText = 'flex:1;padding:7px 8px;border:1px solid #cbd5e1;border-radius:8px;font:700 13px/1 system-ui,sans-serif;cursor:pointer;pointer-events:auto;touch-action:manipulation;';
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        curTab = t.id;
        renderTab();
      });
      tabBtns.set(t.id, b);
      tabBar.appendChild(b);
    }

    const handle = signageCSS3D.attach(frameBox, getCybPose(null));
    const state = {
      active: false,
      start(hitMesh) {
        try { document.exitPointerLock?.(); } catch {}
        handle?.setPose(getCybPose(hitMesh));
        renderTab();
        state.active = true;
        handle?.show('flex');
      },
      stop() {
        state.active = false;
        handle?.hide();
      },
    };
    const closeBtn = makeInlineSignageCloseBtn(() => state.stop());
    frameBox.append(topBar, tabBar, body, closeBtn);
    cybInsert = state;
    return cybInsert;
  };
  const openCybozuModal = (hitMesh) => { ensureCybInsert()?.start(hitMesh); };
  const closeCybozuModal = () => { if (cybInsert) cybInsert.stop(); };
  const isCybozuModalOpen = () => !!(cybInsert && cybInsert.active);

  world.add(g);
  return {
    pickables: cybozuPickables,
    onHit: openCybozuModal,
    closeModal: closeCybozuModal,
    isModalOpen: isCybozuModalOpen,
  };
}

/* ------------------------------------------------------------------ 3F 南側大会議室 (IMG_2436 / 46_c69de8d6 再現) */
function build3FSouthConferenceRoom(world, solids) {
  const g = new THREE.Group();
  const X0 = -3478, X1 = -836;
  const Y0 = 766, Y1 = 2548;
  const W = X1 - X0, D = Y1 - Y0;
  const CX = (X0 + X1) / 2, CY = (Y0 + Y1) / 2;
  const FL = 511.4, CEIL = 998.5;
  const H = CEIL - FL, CZ = (FL + CEIL) / 2;

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    g.add(m);
    return m;
  };
  const addSolidBox = (ax, bx, ay, by, az, bz) => {
    solids.push({ cx: (ax + bx) / 2, cy: (ay + by) / 2, hw: (bx - ax) / 2, hh: (by - ay) / 2, a: 0, z0: az, z1: bz, open: false });
  };
  const makeTex = (w, h, draw, rx = 1, ry = 1) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (rx !== 1 || ry !== 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
    }
    return t;
  };

  // --- 1. マテリアル (ダークウォールナット床・ライムオリーブ天井・白壁・エメラルド吸音パネル) ---
  const floorTex = makeTex(512, 512, (ctx, w, h) => {
    const tones = ['#5c402c', '#694a34', '#503624', '#72523b', '#60432e', '#553a28'];
    const rows = 10, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 3) * 140 + (r * 57) % 90;
      for (let k = -1; k < 3; k++) {
        const px = k * 256 + (offset % 256);
        ctx.fillStyle = tones[(r * 3 + k + 6) % tones.length];
        ctx.fillRect(px, y, 256, rh);
        // 繊細な木目繊維
        for (let s = 0; s < 16; s++) {
          ctx.fillStyle = s % 2 === 0 ? 'rgba(28,16,8,0.08)' : 'rgba(210,175,135,0.05)';
          ctx.fillRect(px, y + (s / 16) * rh, 256, 1.8);
        }
        ctx.strokeStyle = 'rgba(25,14,8,0.34)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(px, y, 256, rh);
      }
    }
  }, 6.5, 4.5);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.54,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const ceilTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b4c23a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,240,0.04)' : 'rgba(60,65,12,0.04)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  }, 4, 3);
  const ceilMat = new THREE.MeshStandardMaterial({
    map: ceilTex,
    emissive: 0x3f470c,
    emissiveIntensity: 0.24,
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const wallWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f1ec, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.65, metalness: 0.04, side: THREE.DoubleSide });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xbac0c6, roughness: 0.30, metalness: 0.72, side: THREE.DoubleSide });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.52, metalness: 0.38 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xfdfef9, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe3e5e1, roughness: 0.48, metalness: 0.15 });

  // --- 2. ダーク木目フローリング & 白壁・白巾木 ---
  addBox(W, D, 2.4, CX, CY, FL - 1.2, floorMat);
  // 西面TV壁 (x=-3478)
  addBox(4, D, H, X0 + 2, CY, CZ, wallWhiteMat);
  addBox(5.5, D, 12, X0 + 3, CY, FL + 6, baseMat);
  // 南面窓壁 (y=2548) & SE角の隙間塞ぎ (黒壁白壁柱 x=-835, y=2522 と南白壁を隙間なく接続)
  addBox(W + 2, 4, H, CX + 1, Y1 - 2, CZ, wallWhiteMat);
  addBox(W + 2, 5.5, 12, CX + 1, Y1 - 3, FL + 6, baseMat);
  addBox(2.2, 28, H, X1 + 1.8, 2535, CZ, wallWhiteMat);
  addBox(3.6, 28, 12, X1 + 1.8, 2535, FL + 6, baseMat);
  // 北面廊下壁 (y=766、両開きガラスドア開口 x=-1280..-950, z=510..845 を避ける)
  const dX0 = -1280, dX1 = -950, dTop = 845;
  addBox(dX0 - X0, 3.2, H, (X0 + dX0) / 2, Y0 + 1.8, CZ, wallWhiteMat);
  addBox(dX0 - X0, 4.5, 12, (X0 + dX0) / 2, Y0 + 2.4, FL + 6, baseMat);
  addBox(X1 - dX1, 3.2, H, (dX1 + X1) / 2, Y0 + 1.8, CZ, wallWhiteMat);
  addBox(X1 - dX1, 4.5, 12, (dX1 + X1) / 2, Y0 + 2.4, FL + 6, baseMat);
  addBox(dX1 - dX0, 3.2, CEIL - dTop, (dX0 + dX1) / 2, Y0 + 1.8, (dTop + CEIL) / 2, wallWhiteMat);
  // 北東角の隙間塞ぎ: 東壁柱(x=-835..-717, y=831..)を北側(左方向)へ y=758 まで面一延長
  addBox(118, 74, H, (-835 + -717) / 2, (758 + 832) / 2, CZ, wallWhiteMat);
  addBox(4.5, 68, 12, X1 - 0.5, (Y0 + 832) / 2, FL + 6, baseMat);
  addSolidBox(-837, -717, 758, 833, FL, CEIL);

  // 北壁スイッチ・リモコン盤 (ドア西横 x=-1350, 46_c69de8d6 右端再現)
  addBox(22, 3, 24, -1355, Y0 + 4.5, FL + 150, new THREE.MeshStandardMaterial({ color: 0xf7f7f4, roughness: 0.45 }));
  addBox(14, 3.6, 12, -1355, Y0 + 5.0, FL + 153, new THREE.MeshStandardMaterial({ color: 0xd0d6d4, roughness: 0.4 }));
  addBox(13, 3, 24, -1322, Y0 + 4.5, FL + 150, new THREE.MeshStandardMaterial({ color: 0xf7f7f4, roughness: 0.45 }));
  addBox(10, 3, 18, -1322, Y0 + 4.5, FL + 48, new THREE.MeshStandardMaterial({ color: 0xf3f3ef, roughness: 0.5 }));

  // --- 3. 左右壁のエメラルドグリーン吸音ピラミッドフォームパネル (IMG_2436 / 46_c69de8d6) ---
  const foamTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#098a67';
    ctx.fillRect(0, 0, w, h);
    const cell = 16;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const cx0 = x + cell / 2, cy0 = y + cell / 2;
        // 4分割ダイヤモンド・ピラミッド陰影
        ctx.fillStyle = '#14c291';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + cell, y); ctx.lineTo(cx0, cy0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0aa67a';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx0, cy0); ctx.lineTo(x, y + cell); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#066d51';
        ctx.beginPath(); ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); ctx.lineTo(cx0, cy0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#087f5f';
        ctx.beginPath(); ctx.moveTo(x, y + cell); ctx.lineTo(cx0, cy0); ctx.lineTo(x + cell, y + cell); ctx.closePath(); ctx.fill();
      }
    }
  }, 10, 1.3);
  const foamMat = new THREE.MeshStandardMaterial({ map: foamTex, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide });
  const foamTexSouth = foamTex.clone();
  foamTexSouth.repeat.set(7.3, 1.3);
  foamTexSouth.needsUpdate = true;
  const foamMatSouth = new THREE.MeshStandardMaterial({ map: foamTexSouth, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide });
  // 南壁 (左) 吸音パネル (外壁窓 x=-3189 と x=-1461 の間に収めて両窓を塞がない)
  addBox(1380, 4.5, 200, -2325, Y1 - 5.5, FL + 235, foamMatSouth);
  // 北壁 (右) 吸音パネル (ドア x=-1280..-950・スイッチ -1355 を避ける)
  addBox(1900, 4.5, 200, -2380, Y0 + 5.5, FL + 235, foamMat);

  // --- 4. 南壁の縦長明かり窓 × 2箇所 (外壁3F窓 x=-3189 / x=-1461 と1:1整合) & 緑LEDデジタル時計 ---
  const winW = 196, winH = 260, winZ = 808;
  const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.55, metalness: 0.1 });
  const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, side: THREE.DoubleSide });
  for (const winX of [-3189, -1461]) {
    addBox(winW + 18, 12, 10, winX, Y1 - 6, winZ + winH / 2 + 5, winFrameMat);
    addBox(winW + 18, 12, 10, winX, Y1 - 6, winZ - winH / 2 - 5, winFrameMat);
    addBox(10, 12, winH, winX - winW / 2 - 4, Y1 - 6, winZ, winFrameMat);
    addBox(10, 12, winH, winX + winW / 2 + 4, Y1 - 6, winZ, winFrameMat);
    addBox(winW, 2.5, winH, winX, Y1 - 5.2, winZ, winGlowMat);
  }
  // 西窓台に載った緑LEDデジタル時計 (IMG_2436 左奥)
  const clkWinX = -3189;
  const clockTex = makeTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#0e1714'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6dffb5'; ctx.font = 'bold 34px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('10:30', w / 2, h / 2 + 2);
  });
  addBox(34, 12, 18, clkWinX - 42, Y1 - 12, winZ - winH / 2 + 9, new THREE.MeshStandardMaterial({ color: 0x161c1a, roughness: 0.4 }));
  const clkScr = new THREE.Mesh(new THREE.PlaneGeometry(30, 14), new THREE.MeshBasicMaterial({ map: clockTex, side: THREE.DoubleSide }));
  clkScr.rotation.x = Math.PI / 2;
  clkScr.position.set(clkWinX - 42, Y1 - 18.4, winZ - winH / 2 + 9);
  g.add(clkScr);

  // --- 5. 西壁の2連大型サイネージ (左TV: 製作事例 works/interview96 等全事例ランダム / 右TV: 商品 products/detail/view/1359 等ランダム) ---
  const tvFrameMat = new THREE.MeshStandardMaterial({ color: 0x131518, roughness: 0.32, metalness: 0.30 });
  const tvZ = FL + 312, tvW = 435, tvH = 249;
  const signagePickables = [];

  const createSignageCanvas = () => {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 576;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.58,
      roughness: 0.22,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    return { cv, ctx: cv.getContext('2d'), tex, mat };
  };

  const leftSig = createSignageCanvas();
  const rightSig = createSignageCanvas();

  // 左TV (南 y=1872: 製作事例) & 右TV (北 y=1428: 商品紹介) — 1.5倍サイズ (435x249)
  for (const [tvY, sig, kind] of [[1872, leftSig, 'works'], [1428, rightSig, 'products']]) {
    addBox(6, tvW, tvH, X0 + 10, tvY, tvZ, tvFrameMat);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(tvW - 12, tvH - 12), sig.mat);
    scr.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
    scr.position.set(X0 + 13.6, tvY, tvZ);
    scr.userData.confSignageKind = kind;
    g.add(scr);
    signagePickables.push(scr);
  }

  // テキスト折り返し描画ヘルパー
  const drawWrappedText = (ctx, text, x, y, maxW, lineH, maxLines) => {
    const chars = Array.from(String(text || ''));
    let line = '', curY = y, count = 0;
    for (let i = 0; i < chars.length; i++) {
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxW && line) {
        count++;
        if (count >= maxLines) {
          ctx.fillText(line.slice(0, Math.max(1, line.length - 1)) + '…', x, curY);
          return curY + lineH;
        }
        ctx.fillText(line, x, curY);
        line = chars[i];
        curY += lineH;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, curY);
      curY += lineH;
    }
    return curY;
  };

  // 画像ロード (Cloud Run 時は /api/daio/img 経由で CORS 制約なしに描画)
  const imgObjCache = new Map();
  const loadProxyImage = (relPath) =>
    new Promise((resolve) => {
      if (!relPath) return resolve(null);
      if (imgObjCache.has(relPath)) return resolve(imgObjCache.get(relPath));
      const im = new Image();
      im.onload = () => { imgObjCache.set(relPath, im); resolve(im); };
      im.onerror = () => { imgObjCache.set(relPath, null); resolve(null); };
      im.src = `/api/daio/img?path=${encodeURIComponent(relPath)}`;
    });

  const renderWorksCard = (item, photoImg) => {
    const { ctx, tex } = leftSig;
    const W = 1024, H = 576;
    // ダークネイビー〜スレートの上品な背景グラデーション
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0f2238');
    bg.addColorStop(1, '#183754');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 上部ヘッダーバー
    ctx.fillStyle = '#091524';
    ctx.fillRect(0, 0, W, 74);
    ctx.fillStyle = '#2da8d8';
    ctx.fillRect(0, 70, W, 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('大王製作所  製作事例', 32, 37);

    // INTERVIEW / EXAMPLE バッジ
    const isInterview = (item.badge || '').toUpperCase().includes('INTERVIEW');
    ctx.fillStyle = isInterview ? '#e67e22' : '#2e9e6f';
    ctx.beginPath(); ctx.roundRect(336, 18, 152, 38, 19); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.badge || 'WORKS', 412, 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9ec5e0';
    ctx.font = '600 20px monospace';
    const slug = (item.url || '').split('/').pop() || '';
    ctx.fillText(`daiomfg.co.jp/works/${slug}`, W - 28, 38);
    ctx.textAlign = 'left';

    // 左側写真カード (x=36..492, y=104..506)
    ctx.save();
    ctx.beginPath(); ctx.roundRect(36, 104, 456, 402, 16); ctx.clip();
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(36, 104, 456, 402);
    if (photoImg && photoImg.naturalWidth > 0) {
      const s = Math.max(456 / photoImg.naturalWidth, 402 / photoImg.naturalHeight);
      const dw = photoImg.naturalWidth * s, dh = photoImg.naturalHeight * s;
      ctx.drawImage(photoImg, 36 + (456 - dw) / 2, 104 + (402 - dh) / 2, dw, dh);
    } else {
      const g2 = ctx.createLinearGradient(36, 104, 492, 506);
      g2.addColorStop(0, '#1e4b73'); g2.addColorStop(1, '#2f78a8');
      ctx.fillStyle = g2; ctx.fillRect(36, 104, 456, 402);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DAIO OEM WORKS', 264, 286);
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(slug, 264, 336);
      ctx.textAlign = 'left';
    }
    ctx.restore();

    // 右側テキスト情報
    ctx.fillStyle = '#7cd4f5';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    let ty = drawWrappedText(ctx, item.client || 'お客様製作事例', 524, 122, 466, 36, 2);

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(524, ty + 6, 460, 2);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    drawWrappedText(ctx, item.title || '', 524, ty + 24, 466, 48, 5);

    // 下部フッター
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, H - 48, W, 48);
    ctx.fillStyle = '#b9d4e8';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('クリックで拡大・公式事例ページを開く / 全191事例をランダム表示中', 34, H - 24);
    tex.needsUpdate = true;
  };

  const renderProductCard = (item, photoImg) => {
    const { ctx, tex } = rightSig;
    const W = 1024, H = 576;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f7f9fb');
    bg.addColorStop(1, '#e7eef5');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 上部ヘッダーバー (大王ブルー)
    ctx.fillStyle = '#144c8a';
    ctx.fillRect(0, 0, W, 74);
    ctx.fillStyle = '#38a3e0';
    ctx.fillRect(0, 70, W, 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('大王製作所  商品ピックアップ', 32, 37);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#cce7ff';
    ctx.font = '600 20px monospace';
    ctx.fillText(`products/detail/view/${item.id}`, W - 28, 38);
    ctx.textAlign = 'left';

    // 左側商品写真カード (白背景で商品がくっきり映える)
    ctx.save();
    ctx.beginPath(); ctx.roundRect(36, 104, 420, 402, 16); ctx.clip();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(36, 104, 420, 402);
    if (photoImg && photoImg.naturalWidth > 0) {
      const pad = 18;
      const s = Math.min((420 - pad * 2) / photoImg.naturalWidth, (402 - pad * 2) / photoImg.naturalHeight);
      const dw = photoImg.naturalWidth * s, dh = photoImg.naturalHeight * s;
      ctx.drawImage(photoImg, 36 + (420 - dw) / 2, 104 + (402 - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#eef4fa';
      ctx.fillRect(36, 104, 420, 402);
      ctx.fillStyle = '#144c8a';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DAIO PRODUCT', 246, 284);
      ctx.font = '600 24px monospace';
      ctx.fillStyle = '#3b6fa6';
      ctx.fillText(`No. ${item.id}`, 246, 332);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(20,76,138,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(36, 104, 420, 402, 16); ctx.stroke();

    // 右側テキスト情報
    ctx.fillStyle = '#1b5fa8';
    ctx.beginPath(); ctx.roundRect(492, 112, Math.min(480, Math.max(180, (item.category || '').length * 22 + 44)), 38, 19); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.category || 'オリジナルグッズ製作', 514, 131);

    ctx.fillStyle = '#122030';
    ctx.font = 'bold 36px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    const nextY = drawWrappedText(ctx, item.title || '', 492, 172, 496, 48, 3);

    ctx.fillStyle = '#3c4c5c';
    ctx.font = '500 24px system-ui, -apple-system, sans-serif';
    drawWrappedText(ctx, item.desc || '', 492, nextY + 14, 496, 36, 5);

    // 下部フッター
    ctx.fillStyle = '#dde6ef';
    ctx.fillRect(0, H - 48, W, 48);
    ctx.fillStyle = '#1f446b';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('クリックで拡大・公式商品ページを開く / 商品IDをランダム切替表示中', 34, H - 24);
    tex.needsUpdate = true;
  };

  // 状態管理 & モーダル (クリック時に現在表示中の事例/商品を拡大・ランダム次表示・公式リンク遷移)
  const signageState = {
    worksList: [],
    staticProducts: [],
    currentWork: {
      url: 'https://www.daiomfg.co.jp/works/interview96.html',
      img: '/material/images/works/interview96_img_main.jpg',
      badge: 'INTERVIEW',
      client: '株式会社エネチタ様',
      title: '実用性とエネチーターの愛らしさを両立した、暮らしに溶け込む「カラーループキーホルダー」',
    },
    currentProduct: {
      id: 1359,
      url: 'https://www.daiomfg.co.jp/products/detail/view/1359',
      title: 'パズル定規・パズルキーホルダー',
      category: 'オリジナルグッズ製作',
      desc: 'スライドタイプのパズルが組み込まれたキーホルダーと定規。使う・遊ぶ・飾るを一体化した体験型グッズです。',
      img: '/upload/save_image/6606b.jpg',
    },
    hasServerApi: true,
  };

  const showWorkItem = async (item) => {
    if (!item) return;
    signageState.currentWork = item;
    renderWorksCard(item, null);
    if (signageState.hasServerApi && item.img) {
      const im = await loadProxyImage(item.img);
      if (signageState.currentWork === item && im) renderWorksCard(item, im);
    }
  };
  const showProductItem = async (item) => {
    if (!item) return;
    signageState.currentProduct = item;
    renderProductCard(item, null);
    if (signageState.hasServerApi && item.img) {
      const im = await loadProxyImage(item.img);
      if (signageState.currentProduct === item && im) renderProductCard(item, im);
    }
  };

  const pickRandomWork = async () => {
    const list = signageState.worksList;
    if (!list.length) return;
    let next = list[Math.floor(Math.random() * list.length)];
    if (list.length > 1 && next.url === signageState.currentWork?.url) {
      next = list[(list.indexOf(next) + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length];
    }
    await showWorkItem(next);
  };

  const pickRandomProduct = async () => {
    if (signageState.hasServerApi) {
      try {
        const r = await fetch('/api/daio/product/random', { cache: 'no-store' });
        if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
          const d = await r.json();
          if (d && d.product && d.product.title) {
            await showProductItem(d.product);
            return;
          }
        }
      } catch {}
    }
    const list = signageState.staticProducts;
    if (!list.length) return;
    let next = list[Math.floor(Math.random() * list.length)];
    if (list.length > 1 && next.id === signageState.currentProduct?.id) {
      next = list[(list.indexOf(next) + 1) % list.length];
    }
    await showProductItem(next);
  };

  // 初期表示 (左: interview96 / 右: view/1359) → その後9秒ごとにランダム自動切替
  showWorkItem(signageState.currentWork);
  showProductItem(signageState.currentProduct);
  (async () => {
    // 1) サーバーAPIから全製作事例を取得 (静的環境では daio_signage_data.json に自動フォールバック)
    let loadedWorks = false;
    try {
      const r = await fetch('/api/daio/works', { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('application/json')) {
        const d = await r.json();
        if (Array.isArray(d.works) && d.works.length) {
          signageState.worksList = d.works;
          loadedWorks = true;
        }
      } else {
        signageState.hasServerApi = false;
      }
    } catch {
      signageState.hasServerApi = false;
    }
    try {
      const rs = await fetch('./public/assets/daio_signage_data.json', { cache: 'default' });
      if (rs.ok) {
        const ds = await rs.json();
        if (!loadedWorks && Array.isArray(ds.works) && ds.works.length) signageState.worksList = ds.works;
        if (Array.isArray(ds.products) && ds.products.length) signageState.staticProducts = ds.products;
      }
    } catch {}
    const w96 = signageState.worksList.find((w) => (w.url || '').includes('interview96')) || signageState.worksList[0];
    if (w96) showWorkItem(w96);
    const p1359 = signageState.staticProducts.find((p) => p.id === 1359) || signageState.staticProducts[0];
    if (p1359) showProductItem(p1359);

    setInterval(() => { pickRandomWork(); }, 9000);
    setTimeout(() => { setInterval(() => { pickRandomProduct(); }, 9000); }, 4500);
  })();

  // タップ/クリック時: CSS3D で3D壁面TVに完全固定・公式ページをそのままサイネージ内表示 (移動してもついてこない)
  let confInsert = null;
  let activeKind = 'works';

  const getConfPose = (obj) => {
    const pos = obj && obj.position ? obj.position : new THREE.Vector3(X0 + 13.6, 1872, tvZ);
    const gp = obj && obj.geometry && obj.geometry.parameters;
    const sw = (gp && gp.width) || (tvW - 12);
    const sh = (gp && gp.height) || (tvH - 12);
    return {
      centerGD: pos.clone(),
      normalGD: new THREE.Vector3(1, 0, 0),
      widthGD: sw,
      heightGD: sh,
      domW: 720,
      domH: Math.round(720 * sh / sw),
      maxDist: 24,
      depthOffset: 1.4,
    };
  };

  const ensureConfInsert = () => {
    if (confInsert || typeof document === 'undefined') return confInsert;
    const frameBox = document.createElement('div');
    frameBox.style.cssText = 'background:#ffffff;border:2px solid #144c8a;overflow:hidden;box-sizing:border-box;';
    attachSignageOverlayGuards(frameBox);

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:100%;height:100%;border:none;display:block;background:#ffffff;';
    const syncContent = () => {
      if (activeKind === 'works') {
        const it = signageState.currentWork;
        frameBox.style.borderColor = '#d97706';
        iframe.src = it.url || 'https://www.daiomfg.co.jp/works/interview96.html';
      } else {
        const it = signageState.currentProduct;
        frameBox.style.borderColor = '#144c8a';
        iframe.src = it.url || 'https://www.daiomfg.co.jp/products/detail/view/1359';
      }
    };

    const handle = signageCSS3D.attach(frameBox, getConfPose(null));
    const state = {
      active: false,
      show(obj, kind) {
        activeKind = kind;
        handle?.setPose(getConfPose(obj));
        syncContent();
        state.active = true;
        handle?.show('block');
      },
      hide() {
        state.active = false;
        handle?.hide();
        iframe.src = 'about:blank';
      },
    };

    const randBtn = document.createElement('button');
    randBtn.type = 'button';
    randBtn.textContent = '🎲';
    randBtn.title = 'ランダム切替';
    randBtn.style.cssText = 'position:absolute;top:8px;right:88px;z-index:20;cursor:pointer;border:1px solid rgba(255,255,255,0.5);border-radius:999px;padding:7px 11px;font:700 14px/1 system-ui,sans-serif;color:#fff;background:rgba(37,99,235,0.88);box-shadow:0 2px 8px rgba(0,0,0,0.4);pointer-events:auto;touch-action:manipulation;';
    const stopOnly = (ev) => ev.stopPropagation();
    randBtn.addEventListener('pointerdown', stopOnly);
    randBtn.addEventListener('touchstart', stopOnly, { passive: true });
    randBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (activeKind === 'works') await pickRandomWork();
      else await pickRandomProduct();
      syncContent();
    });
    const closeBtn = makeInlineSignageCloseBtn(() => state.hide());
    frameBox.append(iframe, randBtn, closeBtn);
    confInsert = state;
    return confInsert;
  };
  const onConfSignHit = (obj) => {
    try { document.exitPointerLock?.(); } catch {}
    ensureConfInsert()?.show(obj, obj?.userData?.confSignageKind || 'works');
  };
  const closeConfModal = () => { if (confInsert) confInsert.hide(); };
  const isConfModalOpen = () => !!(confInsert && confInsert.active);
  // 中央シルバーマウント柱 + 2段クリアガラス棚 + カメラ/STB (大型TV下端に干渉しない高さへ調整)
  const shelfGlassMat = new THREE.MeshStandardMaterial({ color: 0xcbe2de, transparent: true, opacity: 0.44, roughness: 0.10, metalness: 0.35, side: THREE.DoubleSide });
  addBox(12, 28, 124, X0 + 12, 1650, FL + 124, silverMat);
  addBox(42, 118, 3, X0 + 26, 1650, FL + 108, shelfGlassMat);
  addBox(42, 118, 3, X0 + 26, 1650, FL + 150, shelfGlassMat);
  addBox(30, 82, 10, X0 + 25, 1650, FL + 157, darkMetalMat); // STB/BDプレーヤー
  const camBody = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 10), darkMetalMat);
  camBody.position.set(X0 + 22, 1650, FL + 171);
  g.add(camBody);

  // 左奥コーナーの白収納キャビネット + 機器類 (IMG_2436)
  addBox(66, 250, 126, X0 + 38, 2285, FL + 63, wallWhiteMat);
  addBox(69, 254, 4, X0 + 38, 2285, FL + 126, trimMat);
  addBox(32, 84, 5, X0 + 40, 2245, FL + 130.5, darkMetalMat);
  addBox(20, 40, 3, X0 + 42, 2345, FL + 129.5, darkMetalMat);
  addSolidBox(X0, X0 + 72, 2158, 2412, FL, FL + 130);

  // --- 6. ライムオリーブ天井 + 奥下がり天井 + ACトレイ + 4方向AC + 6連ラインLED照明 + 吊りマイク ---
  addBox(W, D, 2.4, CX, CY, CEIL, ceilMat);
  // 西端下がり天井ビーム
  addBox(88, D, 34, X0 + 44, CY, CEIL - 17, ceilMat);
  // 中央下がり緑ACトレイ + 4方向カセットエアコン
  addBox(460, 480, 40, -2950, 1650, CEIL - 20, ceilMat);
  const acFaceTex = makeTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3ef'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8ccc8'; ctx.lineWidth = 4; ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#40454a';
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate((i * Math.PI) / 2);
      ctx.fillRect(-66, -104, 132, 12);
      ctx.restore();
    }
    ctx.fillStyle = '#60666c';
    for (let r = 0; r < 14; r++) ctx.fillRect(68, 68 + r * 8.6, 120, 3.5);
  });
  addBox(172, 172, 6, -2950, 1650, CEIL - 43, new THREE.MeshStandardMaterial({ color: 0xf2f3ef, roughness: 0.45 }));
  const acFace = new THREE.Mesh(new THREE.PlaneGeometry(172, 172), new THREE.MeshStandardMaterial({ map: acFaceTex, roughness: 0.55, side: THREE.DoubleSide }));
  acFace.rotation.x = Math.PI;
  acFace.position.set(-2950, 1650, CEIL - 46.4);
  g.add(acFace);

  // 埋め込み長方形ラインLED照明 × 6灯 (2列 × 3本、PointLightゼロ)
  for (const lx of [-2950, -2180, -1480]) {
    for (const ly of [1190, 2110]) {
      addBox(360, 56, 2.6, lx, ly, CEIL - 1.8, trimMat);
      addBox(344, 42, 2.8, lx, ly, CEIL - 2.3, ledMat);
    }
  }
  // 細長い吊り下げ天井マイク × 2 (IMG_2436 / 46_c69de8d6)
  for (const [mx, my, ballCol] of [[-2840, 1985, 0x389b6d], [-2840, 1315, 0xf2f3ee]]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 215, 8), trimMat);
    cord.rotation.x = Math.PI / 2;
    cord.position.set(mx, my, CEIL - 107.5);
    const mic = new THREE.Mesh(new THREE.SphereGeometry(12, 12, 10), new THREE.MeshStandardMaterial({ color: ballCol, roughness: 0.65 }));
    mic.position.set(mx, my, CEIL - 220);
    g.add(cord, mic);
  }
  // 天井点検口 & 火災報知器
  addBox(120, 120, 1.8, -1520, 1040, CEIL - 1.4, trimMat);
  addBox(110, 110, 2.0, -1520, 1040, CEIL - 1.5, ceilMat);
  const det = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 6, 16), wallWhiteMat);
  det.rotation.x = Math.PI / 2;
  det.position.set(-1880, 1650, CEIL - 3.5);
  g.add(det);

  // --- 7. ロの字型 白会議テーブル & グレーリブ幕板 & 白×ライムグリーン椅子26脚 ---
  const tTopMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f1, roughness: 0.36, metalness: 0.04 });
  const tSeamMat = new THREE.MeshStandardMaterial({ color: 0xc2c5c0, roughness: 0.6 });
  const modestyTex = makeTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9aa0a4'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      ctx.fillStyle = '#7b8085'; ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = '#b4b9bd'; ctx.fillRect(0, y + 3, w, 2);
    }
  }, 4, 1);
  const modestyMat = new THREE.MeshStandardMaterial({ map: modestyTex, roughness: 0.58, metalness: 0.25, side: THREE.DoubleSide });
  const chairWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f1ec, roughness: 0.45, metalness: 0.05 });
  const chairGreenMat = new THREE.MeshStandardMaterial({ color: 0x72b626, roughness: 0.80, metalness: 0.02 });
  const slotTex = makeTex(128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#f0f1ec'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#bfc4be';
    for (let r = 0; r < 6; r++) ctx.fillRect(18, 16 + r * 11, w - 36, 4.5);
  });
  const chairBackMat = new THREE.MeshStandardMaterial({ map: slotTex, roughness: 0.48, metalness: 0.04, side: THREE.DoubleSide });

  const TH = 162; // 天板高さ (108 × 1.5)
  const TW = 168; // 天板奥行 (112 × 1.5)
  const TX0 = -2960, TX1 = -1420; // 長さ維持 (1540)
  const TY0 = 1130, TY1 = 2170;   // 長さ維持 (1040)
  const tThick = 7.5;
  const modH = 75;
  const modOffsetZ = 45;

  // テーブル4辺 (天板 + グレーリブ幕板 + 脚フレーム)
  const addTableLegPost = (px, py) => {
    addBox(6, 6, TH - 12, px, py, FL + 12 + (TH - 12) / 2, silverMat);
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 6, 10), darkMetalMat);
    caster.rotation.z = Math.PI / 2;
    caster.position.set(px, py, FL + 7);
    g.add(caster);
  };
  // 西辺 (TV側)
  addBox(TW, TY1 - TY0, tThick, TX0 + TW / 2, CY, FL + TH - tThick / 2, tTopMat);
  addBox(3, TY1 - TY0 - TW * 2, modH, TX0 + TW - 14, CY, FL + TH - modOffsetZ, modestyMat);
  for (const sy of [1360, 1650, 1940]) addBox(TW - 8, 2.2, tThick + 0.4, TX0 + TW / 2, sy, FL + TH - tThick / 2, tSeamMat);
  for (const ly of [1180, 1460, 1650, 1840, 2120]) addTableLegPost(TX0 + TW - 22, ly);
  // 東辺 (手前側)
  addBox(TW, TY1 - TY0, tThick, TX1 - TW / 2, CY, FL + TH - tThick / 2, tTopMat);
  addBox(3, TY1 - TY0 - TW * 2, modH, TX1 - TW + 14, CY, FL + TH - modOffsetZ, modestyMat);
  for (const sy of [1360, 1650, 1940]) addBox(TW - 8, 2.2, tThick + 0.4, TX1 - TW / 2, sy, FL + TH - tThick / 2, tSeamMat);
  for (const ly of [1180, 1460, 1650, 1840, 2120]) addTableLegPost(TX1 - TW + 22, ly);
  // 北辺 (右辺)
  addBox(TX1 - TX0 - TW * 2, TW, tThick, (TX0 + TX1) / 2, TY0 + TW / 2, FL + TH - tThick / 2, tTopMat);
  addBox(TX1 - TX0 - TW * 2, 3, modH, (TX0 + TX1) / 2, TY0 + TW - 14, FL + TH - modOffsetZ, modestyMat);
  for (const sx of [-2560, -2190, -1820]) addBox(2.2, TW - 8, tThick + 0.4, sx, TY0 + TW / 2, FL + TH - tThick / 2, tSeamMat);
  for (const lx of [-2780, -2450, -2190, -1930, -1600]) addTableLegPost(lx, TY0 + TW - 22);
  // 南辺 (左辺)
  addBox(TX1 - TX0 - TW * 2, TW, tThick, (TX0 + TX1) / 2, TY1 - TW / 2, FL + TH - tThick / 2, tTopMat);
  addBox(TX1 - TX0 - TW * 2, 3, modH, (TX0 + TX1) / 2, TY1 - TW + 14, FL + TH - modOffsetZ, modestyMat);
  for (const sx of [-2560, -2190, -1820]) addBox(2.2, TW - 8, tThick + 0.4, sx, TY1 - TW / 2, FL + TH - tThick / 2, tSeamMat);
  for (const lx of [-2780, -2450, -2190, -1930, -1600]) addTableLegPost(lx, TY1 - TW + 22);

  // テーブル4辺の当たり判定 (外周・中央とも移動可能)
  addSolidBox(TX0, TX0 + TW, TY0, TY1, FL, FL + TH);
  addSolidBox(TX1 - TW, TX1, TY0, TY1, FL, FL + TH);
  addSolidBox(TX0 + TW, TX1 - TW, TY0, TY0 + TW, FL, FL + TH);
  addSolidBox(TX0 + TW, TX1 - TW, TY1 - TW, TY1, FL, FL + TH);

  // 卓上小物 (パンフレット・リモコン・タブレット: IMG_2436)
  addBox(24, 34, 2.2, TX0 + 78, 1980, FL + TH + 1.2, darkMetalMat);
  addBox(8, 28, 2.5, TX0 + 105, 2045, FL + TH + 1.4, darkMetalMat);
  addBox(22, 14, 26, TX0 + 123, 1875, FL + TH + 13, wallWhiteMat);

  // 白シェル×ライムグリーン座面ミーティングチェア (1.5倍スケール, rotZ=0 は +X 東向き)
  const addChair = (cx, cy, rotZ) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, FL);
    cg.rotation.z = rotZ;
    cg.scale.setScalar(1.5);
    // 4本シルバー脚 + 黒キャスター
    for (const [lx, ly] of [[-24, -26], [24, -26], [-24, 26], [24, 26]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 62, 8), silverMat);
      leg.rotation.x = Math.PI / 2;
      leg.rotation.y = lx < 0 ? 0.14 : -0.14;
      leg.position.set(lx, ly, 33);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 4.5, 10), darkMetalMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(lx + (lx < 0 ? -4 : 4), ly, 5.5);
      cg.add(leg, wheel);
    }
    // 座面フレーム + ライムグリーン座面クッション
    const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(58, 60, 5), chairWhiteMat);
    seatFrame.position.set(2, 0, 62);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(54, 54, 7), chairGreenMat);
    cushion.position.set(3, 0, 66.5);
    // スリット入り白背もたれ
    const back = new THREE.Mesh(new THREE.BoxGeometry(6, 58, 52), chairBackMat);
    back.rotation.y = -0.14;
    back.position.set(-28, 0, 96);
    cg.add(seatFrame, cushion, back);
    g.add(cg);
  };
  // 西辺6脚 (+X向き) & 東辺6脚 (-X向き)
  for (let i = 0; i < 6; i++) {
    const cy = 1230 + i * 168;
    addChair(TX0 - 57, cy, 0);
    addChair(TX1 + 57, cy, Math.PI);
  }
  // 北辺7脚 (+Y向き) & 南辺7脚 (-Y向き)
  for (let i = 0; i < 7; i++) {
    const cx = -2754 + i * 188;
    addChair(cx, TY0 - 57, Math.PI / 2);
    addChair(cx, TY1 + 57, -Math.PI / 2);
  }

  world.add(g);
  return {
    pickables: signagePickables,
    onHit: onConfSignHit,
    closeModal: closeConfModal,
    isModalOpen: isConfModalOpen,
  };
}

/* ------------------------------------------------------------------ 1F〜5F 西側折り返し階段 (IMG_6959 / 48_dd367872 再現) */
function buildWestSwitchbackStairwell(world, getTex, floorBoxes, solids) {
  const g = new THREE.Group();
  const FLOORS = [GROUND_1F, FLOOR_2F, 510, 1010, 1510]; // 1F..5F

  // 吹き抜け内法 (2F〜5F 壁面基準)
  const XW = -3482;
  const XE = -2926;
  const DX0 = -3218;
  const DX1 = -3194;
  const DIV_CX = (DX0 + DX1) / 2; // -3206
  const YN = -450;
  const YWIND = -210; // 北側折り返しワインダー境界
  const YDOOR_N = 0;  // 2F〜5F 東側扉(y:27..220)踊り場北端
  const YLAND = 240;  // 東側扉踊り場南端 / 西階段登り口
  const YS = 650;     // 南壁内面
  const WEST_W = DX0 - XW; // 264
  const EAST_W = XE - DX1; // 268
  const SLAB_T = 16;

  // テクスチャはすべて純Three.jsプロシージャル（繰り返しスケールは実寸合わせ）
  const makeVinylMat = (kind, repX = 2.5, repY = 2.5) => {
    const base = getTex(kind);
    let map = base;
    if (base && typeof base.clone === 'function') {
      map = base.clone();
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repX, repY);
      map.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({
      map,
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
  };
  const plasterBase = getTex('proc:stair_plaster');
  const plasterTex = plasterBase && typeof plasterBase.clone === 'function' ? plasterBase.clone() : plasterBase;
  if (plasterTex) {
    plasterTex.wrapS = plasterTex.wrapT = THREE.RepeatWrapping;
    plasterTex.repeat.set(3, 3);
    plasterTex.needsUpdate = true;
  }

  const vinylMats = {
    bluegray:   makeVinylMat('proc:stair_bluegray', 2.4, 2.4),
    terracotta: makeVinylMat('proc:stair_terracotta', 2.0, 2.0),
    lime:       makeVinylMat('proc:stair_lime', 2.4, 2.4),
    blue:       makeVinylMat('proc:stair_blue', 2.0, 2.0),
  };
  const plasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex,
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xf6f6f2,
    roughness: 0.55,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const baseboardMat = new THREE.MeshStandardMaterial({
    color: 0xc2c3bb,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const nosingMat = new THREE.MeshStandardMaterial({
    color: 0x767267,
    roughness: 0.34,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4d8,
    roughness: 0.28,
    metalness: 0.78,
  });
  const fixtureBodyMat = new THREE.MeshStandardMaterial({
    color: 0xeeeeea,
    roughness: 0.45,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const fixtureGlowMat = new THREE.MeshBasicMaterial({ color: 0xfcfdff, side: THREE.DoubleSide });

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    g.add(m);
    return m;
  };
  const addFloorBox = (x0, x1, y0, y1, topZ) => {
    floorBoxes.push({
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      hw: (x1 - x0) / 2,
      hh: (y1 - y0) / 2,
      a: 0,
      top: topZ / 100,
    });
  };
  const addSolid = (x0, x1, y0, y1, z0, z1) => {
    solids.push({
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      hw: (x1 - x0) / 2,
      hh: (y1 - y0) / 2,
      a: 0,
      z0,
      z1,
      open: false,
    });
  };
  const addExtrudedPoly = (pts, z0, z1, mat) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const depth = Math.max(0.5, z1 - z0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    // World-space planar UVs so speckled vinyl never stretches
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - XW) / 260, (pos.getY(i) - YN) / 260);
    }
    uv.needsUpdate = true;
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z0;
    g.add(m);
    return m;
  };
  const addNosingSeg = (x0, y0, x1, y1, topZ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 5.2, 2.2), nosingMat);
    bar.position.set((x0 + x1) / 2, (y0 + y1) / 2, topZ + 0.8);
    bar.rotation.z = Math.atan2(dy, dx);
    g.add(bar);
  };
  const addHandrail = (x, y0, z0, y1, z1) => {
    const a = new THREE.Vector3(x, y0, z0);
    const b = new THREE.Vector3(x, y1, z1);
    const len = a.distanceTo(b);
    if (len < 5) return;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, len, 10), railMat);
    tube.position.copy(a).add(b).multiplyScalar(0.5);
    tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(tube);
    const wallX = x < -3200 ? XW : XE;
    for (const t of [0.12, 0.5, 0.88]) {
      const p = a.clone().lerp(b, t);
      const bx = (p.x + wallX) / 2;
      const bw = Math.abs(p.x - wallX);
      const br = new THREE.Mesh(new THREE.BoxGeometry(bw, 2.2, 2.4), railMat);
      br.position.set(bx, p.y, p.z - 2.2);
      g.add(br);
    }
  };
  // 48_dd367872.jpeg の壁面横長蛍光灯＋階数表示プレート（PointLightゼロ・発光Basicのみ）
  const addWallLightSign = (wallX, wallY, z, facing, leftLabel, rightLabel) => {
    const signTex = makeCanvasTex(512, 96, (ctx, w, h) => {
      ctx.fillStyle = '#f2f3f0';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#25282c';
      ctx.font = 'bold 46px "Hiragino Sans", "Yu Gothic", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      if (leftLabel) ctx.fillText(leftLabel, 14, h / 2 + 2);
      ctx.textAlign = 'right';
      if (rightLabel) ctx.fillText(rightLabel, w - 14, h / 2 + 2);
      // 中央蛍光管部分
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(110, 18, w - 220, h - 36);
      ctx.strokeStyle = '#d4d6d0';
      ctx.lineWidth = 3;
      ctx.strokeRect(110, 18, w - 220, h - 36);
    }, false);
    const faceMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide });
    const grp = new THREE.Group();
    const wBody = 175;
    const hBody = 32;
    const dBody = 10;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(wBody, dBody, hBody), fixtureBodyMat);
    grp.add(housing);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(wBody - 2, hBody - 2), faceMat);
    face.rotation.x = Math.PI / 2;
    face.position.y = dBody / 2 + 0.4;
    grp.add(face);
    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(wBody - 72, dBody + 1.8, 13), fixtureGlowMat);
    glowBar.position.y = 0.8;
    grp.add(glowBar);
    grp.position.set(wallX, wallY, z);
    if (facing === '+Y') grp.rotation.z = 0;
    else if (facing === '-Y') grp.rotation.z = Math.PI;
    else if (facing === '+X') grp.rotation.z = -Math.PI / 2;
    else if (facing === '-X') grp.rotation.z = Math.PI / 2;
    g.add(grp);
  };

  // --- 1F 全面床 (IMG_6959: 薄い青グレー塩ビシート、西扉 x=-3525 までカバー) ---
  addBox(XE - (-3532), YS - YN, 3.0, (XE + (-3532)) / 2, (YN + YS) / 2, FLOORS[0] - 0.1, vinylMats.bluegray);
  addFloorBox(-3532, XE, YN, YS, FLOORS[0]);
  // 1F 西壁と2F以降の西壁の微小オフセット(-3534→-3482)を北側のみ綺麗にライニング
  addBox(XW - (-3534), YDOOR_N + 340 - YN, 550, (XW + (-3534)) / 2, (YN + (YDOOR_N + 340)) / 2, FLOORS[0] + 275, plasterMat);
  addSolid(-3534, XW, YN, 340, FLOORS[0], FLOORS[1]);

  // --- 2F〜5F 各階ランディング (1F=グレー, 2F=オレンジ系, 3F=緑, 4F/5F=水色) ---
  const YS5 = 540; // 5F階段室南壁内面 (5Fトレーニングルーム北壁 y=560 の裏に綺麗に収める)
  const landingMatKeys = ['bluegray', 'terracotta', 'lime', 'blue', 'blue'];
  for (let f = 1; f < FLOORS.length; f++) {
    const zTop = FLOORS[f];
    const mat = vinylMats[landingMatKeys[f]];
    const ysFloor = f === 4 ? YS5 : YS;
    // 東扉踊り場 (2F〜5F 東ドア y:27..220 の直前)
    addBox(XE - DX1, YLAND - YDOOR_N, SLAB_T, (XE + DX1) / 2, (YDOOR_N + YLAND) / 2, zTop - SLAB_T / 2, mat);
    addFloorBox(DX1 - 2, XE + 4, YDOOR_N - 2, YLAND + 2, zTop);
    // 南側全面折り返し踊り場 (2F〜4Fは y:240..650、5Fはトレーニングルーム四角化に合わせて y:240..540)
    addBox(XE - XW, ysFloor - YLAND, SLAB_T, (XE + XW) / 2, (YLAND + ysFloor) / 2, zTop - SLAB_T / 2, mat);
    addFloorBox(XW - 2, XE + 4, YLAND - 2, ysFloor + 2, zTop);
    // 踊り場下面の白い天井面 (4F階段室の天井欠損防止のため y:240..650 まで全面カバー)
    addBox(XE - DX1, YLAND - YDOOR_N, 2.2, (XE + DX1) / 2, (YDOOR_N + YLAND) / 2, zTop - SLAB_T - 1.1, plasterMat);
    addBox(XE - XW, YS - YLAND, 2.2, (XE + XW) / 2, (YLAND + YS) / 2, zTop - SLAB_T - 1.1, plasterMat);
    // 南壁巾木
    addBox(XE - XW, 2.5, 13, (XE + XW) / 2, ysFloor - 1.2, zTop + 6.5, baseboardMat);
  }

  // --- 3F 東ドア外 (x:-2926..-2775, y:0..255, z:510) の床欠損ブリッジを補完 ---
  addBox(-2775 - (-2926), 255, 10, (-2926 + -2775) / 2, 127.5, 505, plasterMat);
  addFloorBox(-2926, -2775, 0, 255, 510);

  // --- 4F 東ドア上部の垂れ壁 (z:1318..1500) 補完 ---
  addBox(50, 175, 182, -2901, 123.5, 1409, plasterMat);

  // --- 5F 階段室外壁 & 天井 (z:1500..1980、南端 YS5=540 でトレーニングルーム北壁 y=560 と干渉ゼロ) ---
  const Z5_TOP = 1980;
  const H5 = Z5_TOP - 1500;
  const Z5_MID = 1500 + H5 / 2;
  const YS5_OUT = YS5 + 16; // 556 (トレーニングルーム北壁中心560の北側に密着)
  // 北壁・西壁・南壁
  addBox(XE - XW + 80, 40, H5, (XE + XW) / 2, YN - 20, Z5_MID, plasterMat);
  addSolid(XW - 40, XE + 40, YN - 40, YN, 1500, Z5_TOP);
  addBox(40, YS5_OUT - (YN - 40), H5, XW - 20, (YN - 40 + YS5_OUT) / 2, Z5_MID, plasterMat);
  addSolid(XW - 40, XW, YN - 40, YS5_OUT, 1500, Z5_TOP);
  addBox(XE - XW + 80, 16, H5, (XE + XW) / 2, YS5 + 8, Z5_MID, plasterMat);
  addSolid(XW - 40, XE + 40, YS5, YS5_OUT, 1500, Z5_TOP);
  // 東壁 (5F ドアを左/+Y側 y:330..493, z:1510..1818 へ移設し、右側スペースを拡大サイネージ用に確保)
  const d5Y0 = 330, d5Y1 = 493;
  addBox(50, d5Y0 - YN, H5, XE + 25, (YN + d5Y0) / 2, Z5_MID, plasterMat);
  addSolid(XE, XE + 50, YN, d5Y0, 1500, Z5_TOP);
  addBox(50, YS5_OUT - d5Y1, H5, XE + 25, (d5Y1 + YS5_OUT) / 2, Z5_MID, plasterMat);
  addSolid(XE, XE + 50, d5Y1, YS5_OUT, 1500, Z5_TOP);
  addBox(50, d5Y1 - d5Y0, Z5_TOP - 1818, XE + 25, (d5Y0 + d5Y1) / 2, (1818 + Z5_TOP) / 2, plasterMat);
  // 5F 移設ドア敷居床 (階段踊り場 x=-2926 〜 5F通路 x=-2876 を段差なく接続)
  addBox(52, d5Y1 - d5Y0, SLAB_T, XE + 25, (d5Y0 + d5Y1) / 2, FLOORS[4] - SLAB_T / 2, vinylMats.blue);
  addFloorBox(XE - 4, XE + 54, d5Y0 - 2, d5Y1 + 2, FLOORS[4]);
  // 天井スラブ
  addBox(XE - XW + 40, YS5_OUT - (YN - 20), 18, (XE + XW) / 2, (YN - 20 + YS5_OUT) / 2, Z5_TOP + 9, plasterMat);

  // --- 4つの折り返しフライト (1F→2F, 2F→3F, 3F→4F, 4F→5F) ---
  // 北側折り返しワインダー4段の正確な多角形 (中心 pivot = (DIV_CX, YWIND))
  const winderPolys = [
    // w0: 西階段出口 (-X, y=-210) → 北西隅斜め45°
    [[DX0, YWIND], [XW, YWIND], [XW, YN], [XW + 34, YN]],
    // w1: 北西隅 → 北壁中央 (x = DIV_CX)
    [[DIV_CX, YWIND], [XW + 34, YN], [DIV_CX, YN]],
    // w2: 北壁中央 → 北東隅
    [[DIV_CX, YWIND], [DIV_CX, YN], [XE - 34, YN]],
    // w3: 北東隅 → 東階段入口 (+X, y=-210)
    [[DX1, YWIND], [XE - 34, YN], [XE, YN], [XE, YWIND]],
  ];
  // 各ワインダー多角形の段鼻 (次の段と接するエッジ)
  const winderNosings = [
    [XW, YWIND, DX0, YWIND],
    [XW + 34, YN, DIV_CX, YWIND],
    [DIV_CX, YN, DIV_CX, YWIND],
    [XE - 34, YN, DIV_CX, YWIND],
  ];
  // 各ワインダー多角形の歩行判定用AABB (オーバーラップを最小限に抑え、全領域を網羅)
  const winderFloorRects = [
    [[XW, DX0, YWIND - 70, YWIND], [XW, XW + 175, YN, YWIND - 60]],
    [[XW + 95, DIV_CX, YN, YWIND - 105], [XW + 150, DIV_CX, YWIND - 115, YWIND]],
    [[DIV_CX, XE - 95, YN, YWIND - 105], [DIV_CX, XE - 150, YWIND - 115, YWIND]],
    [[DX1, XE, YWIND - 70, YWIND], [XE - 175, XE, YN, YWIND - 60]],
  ];

  const flightConfigs = [
    { nWest: 12, nWind: 4, nEast: 6, stepMat: vinylMats.bluegray,   labelDown: '▼1', labelUp: '2▲' },
    { nWest: 10, nWind: 4, nEast: 6, stepMat: vinylMats.terracotta, labelDown: '▼2', labelUp: '3▲' },
    { nWest: 10, nWind: 4, nEast: 6, stepMat: vinylMats.lime,       labelDown: '▼3', labelUp: '4▲' },
    { nWest: 10, nWind: 4, nEast: 6, stepMat: vinylMats.blue,       labelDown: '▼4', labelUp: '5▲' },
  ];

  for (let f = 0; f < flightConfigs.length; f++) {
    const cfg = flightConfigs[f];
    const zStart = FLOORS[f];
    const zEnd = FLOORS[f + 1];
    const totalSteps = cfg.nWest + cfg.nWind + cfg.nEast;
    const riser = (zEnd - zStart) / totalSteps;
    const stepMat = cfg.stepMat;

    // 1) 西階段 (登り方向: +Y=240 → -Y=-210)
    const westTread = (YLAND - YWIND) / cfg.nWest;
    for (let i = 0; i < cfg.nWest; i++) {
      const topZ = zStart + (i + 1) * riser;
      const botZ = topZ - riser - 20;
      const yHi = YLAND - i * westTread;
      const yLo = yHi - westTread;
      addBox(WEST_W, westTread + 0.6, topZ - botZ, (XW + DX0) / 2, (yHi + yLo) / 2, (topZ + botZ) / 2, stepMat);
      addNosingSeg(XW + 2, yHi - 1.5, DX0 - 2, yHi - 1.5, topZ);
      addFloorBox(XW - 2, DX0 + 2, yLo - 2, yHi + 2, topZ);
      // 蹴込・段裏の白いプラスター補強（下から見上げたときの見え方）
      if (i > 0) {
        addBox(WEST_W, westTread + 1, 8, (XW + DX0) / 2, (yHi + yLo) / 2, botZ + 4, plasterMat);
      }
    }
    // 西壁手すり (登りながら右手の反対=外壁側)
    addHandrail(XW + 14, YLAND - 8, zStart + riser + 132, YWIND + 8, zStart + cfg.nWest * riser + 132);
    // 1F 西階段の登り口手前に最初の段鼻アクセント (IMG_6959)
    if (f === 0) {
      addNosingSeg(XW + 2, YLAND + 2, DX0 - 2, YLAND + 2, FLOORS[0]);
    }

    // 2) 北側折り返しワインダー4段 (IMG_6959 / 48_dd367872 の斜め踏み板＋金属段鼻)
    for (let w = 0; w < 4; w++) {
      const topZ = zStart + (cfg.nWest + w + 1) * riser;
      const botZ = topZ - riser - 22;
      addExtrudedPoly(winderPolys[w], botZ, topZ, stepMat);
      const ns = winderNosings[w];
      addNosingSeg(ns[0], ns[1], ns[2], ns[3], topZ);
      for (const r of winderFloorRects[w]) {
        addFloorBox(r[0], r[1], r[2], r[3], topZ);
      }
    }
    // ワインダー北壁の横長蛍光灯＋階数表示プレート (48_dd367872.jpeg)
    const midZ = zStart + (cfg.nWest + 2) * riser;
    addWallLightSign(DIV_CX, YN + 5.5, midZ + 330, '+Y', cfg.labelDown, cfg.labelUp);

    // 3) 東階段 (登り方向: -Y=-210 → +Y=0、各階東ドア踊り場へ接続)
    const eastTread = (YDOOR_N - YWIND) / cfg.nEast;
    for (let i = 0; i < cfg.nEast; i++) {
      const topZ = zStart + (cfg.nWest + cfg.nWind + i + 1) * riser;
      const botZ = topZ - riser - 20;
      const yLo = YWIND + i * eastTread;
      const yHi = yLo + eastTread;
      addBox(EAST_W, eastTread + 0.6, topZ - botZ, (DX1 + XE) / 2, (yLo + yHi) / 2, (topZ + botZ) / 2, stepMat);
      addNosingSeg(DX1 + 2, yLo + 1.5, XE - 2, yLo + 1.5, topZ);
      addFloorBox(DX1 - 2, XE + 2, yLo - 2, yHi + 2, topZ);
      addBox(EAST_W, eastTread + 1, 8, (DX1 + XE) / 2, (yLo + yHi) / 2, botZ + 4, plasterMat);
    }
    // 東壁手すり
    addHandrail(XE - 14, YWIND + 8, zStart + (cfg.nWest + cfg.nWind + 1) * riser + 132, YDOOR_N - 8, zEnd + 132);

    // 4) 中央仕切り腰壁・階段状白い笠木 (48_dd367872.jpeg 再現: y=-210..+240)
    const divSegs = 3;
    const segLen = (YLAND - YWIND) / divSegs;
    const wallBot = zStart - 16;
    const parapetTop = zEnd + 150; // 胸の高さ (EYE_H=252 の約60%)
    for (let s = 0; s < divSegs; s++) {
      const sy0 = YWIND + s * segLen;
      const sy1 = sy0 + segLen;
      const tTop = zStart + (cfg.nWest * (1 - s / divSegs)) * riser + 165;
      const topH = Math.max(tTop, parapetTop);
      addBox(DX1 - DX0, segLen + 0.5, topH - wallBot, DIV_CX, (sy0 + sy1) / 2, (topH + wallBot) / 2, plasterMat);
      // 白い笠木 (スリムなトップキャップ)
      addBox(DX1 - DX0 + 6, segLen + 3, 7, DIV_CX, (sy0 + sy1) / 2, topH + 3.5, capMat);
    }
    // 中央仕切り壁の当たり判定 (折り返しUターンで壁抜け・転落防止)
    addSolid(DX0, DX1, YWIND, YLAND, zStart, Math.max(parapetTop + 15, zEnd + 220));
    // 南端の縦方向エンド柱
    const endTop = Math.max(zStart + 165, parapetTop);
    addBox(DX1 - DX0 + 4, 14, endTop - wallBot, DIV_CX, YLAND - 7, (endTop + wallBot) / 2, plasterMat);
    addBox(DX1 - DX0 + 8, 18, 7, DIV_CX, YLAND - 7, endTop + 3.5, capMat);
  }

  // --- 5F 西階段吹き抜けの転落防止腰壁 (5F上階へ登る階段がないため y=YLAND, x=XW..DX0 を閉鎖) ---
  {
    const z5 = FLOORS[4]; // 1510
    const wallBot5 = z5 - SLAB_T;
    const wallTop5 = z5 + 150; // 中央仕切り壁の笠木高さ (1660) と面一
    addBox(WEST_W, 14, wallTop5 - wallBot5, (XW + DX0) / 2, YLAND - 7, (wallTop5 + wallBot5) / 2, plasterMat);
    addBox(WEST_W + 4, 18, 7, (XW + DX0) / 2, YLAND - 7, wallTop5 + 3.5, capMat);
    addBox(WEST_W, 2.5, 13, (XW + DX0) / 2, YLAND + 1.2, z5 + 6.5, baseboardMat);
    addSolid(XW - 4, DX0 + 4, YLAND - 16, YLAND + 4, wallBot5, wallTop5 + 35);
  }

  // 1F 東踊り場下（北半分）にすっきりした白い収納仕切り壁を入れないよう開放しつつ、北壁巾木のみ追加
  addBox(XE - XW, 2.5, 13, (XE + XW) / 2, YN + 1.2, FLOORS[0] + 6.5, baseboardMat);

  // ===== 1F 東階段下 受付カウンター・掲示板コーナー (IMG_4524 準拠) =====
  {
    const mkTex = (w, h, draw) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      if (t.colorSpace !== undefined && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    const mkWallPlane = (w, h, mat, x, y, z, facing = '+Y') => {
      const grp = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.rotation.x = Math.PI / 2;
      grp.add(mesh);
      grp.position.set(x, y, z);
      if (facing === '+Y') grp.rotation.z = 0;
      else if (facing === '-X') grp.rotation.z = Math.PI / 2;
      else if (facing === '+X') grp.rotation.z = -Math.PI / 2;
      else if (facing === '-Y') grp.rotation.z = Math.PI;
      g.add(grp);
      return grp;
    };

    const AX0 = DX1;          // -3194 (中央仕切り壁東面)
    const AX1 = XE;           // -2926 (階段室東壁内面)
    const AW = AX1 - AX0;     // 268
    const ACX = (AX0 + AX1) / 2; // -3060
    const FZ = FLOORS[0];     // -490
    const Y_BACK = YLAND;     // 240 (中央仕切り壁南端の赤線ライン — 奥は物置小屋として全閉塞)
    const CT_TOP = FZ + 134;  // -356 (カウンター天板高さ ~84cm)
    const CT_D = 72;          // 奥行き (y=240..312、東側1Fドア y=316.5 を一切塞がない)
    const CT_CY = Y_BACK + CT_D / 2;
    const SOFFIT_Z = -140;    // カウンター上のダウンライト垂れ天井 (下面=-144、ドア上端=-182より上)

    // 0) 階段裏側を完全に隠すフルハイト白壁 (奥は物置小屋 / x:-3194..-2926, y:230..240, z:-490..44)
    addBox(AW + 2, 10, 536, ACX, Y_BACK - 5, (FZ + 46) / 2, plasterMat);
    addBox(AW, 2.5, 13, ACX, Y_BACK + 1.2, FZ + 6.5, baseboardMat);
    addSolid(AX0, AX1, Y_BACK - 12, Y_BACK, FZ, 44);

    // 0b) 受付カウンター左脇の手すり壁延長 (x:-3218..-3194, y:240..312 — 斜め笠木付き, IMG_4524)
    {
      const hwBackH = 285; // y=240 側高さ (z=-205)
      const hwFrontH = 175; // y=312 側高さ (z=-315, カウンター天板 -356 より +41)
      const hwShape = new THREE.Shape();
      hwShape.moveTo(0, 0);
      hwShape.lineTo(CT_D, 0);
      hwShape.lineTo(CT_D, hwFrontH);
      hwShape.lineTo(0, hwBackH);
      hwShape.closePath();
      const hwGeo = new THREE.ExtrudeGeometry(hwShape, { depth: DX1 - DX0, bevelEnabled: false });
      const hwPos = hwGeo.getAttribute('position');
      const hwUv = hwGeo.getAttribute('uv');
      for (let i = 0; i < hwPos.count; i++) {
        const sx = hwPos.getX(i);
        const sy = hwPos.getY(i);
        const sz = hwPos.getZ(i);
        hwPos.setXYZ(i, DX0 + sz, Y_BACK + sx, FZ + sy);
        hwUv.setXY(i, (sx + sz) / 240, sy / 240);
      }
      hwPos.needsUpdate = true;
      hwUv.needsUpdate = true;
      hwGeo.computeVertexNormals();
      g.add(new THREE.Mesh(hwGeo, plasterMat));

      // 斜めの白い笠木 (トップキャップ)
      const dy = CT_D;
      const dz = hwFrontH - hwBackH; // -110
      const slopeLen = Math.hypot(dy, dz);
      const slopeAng = Math.atan2(dz, dy);
      const capNx = -dz / slopeLen;
      const capNz = dy / slopeLen;
      const hwCap = new THREE.Mesh(new THREE.BoxGeometry(DX1 - DX0 + 6, slopeLen + 6, 7), capMat);
      hwCap.rotation.x = slopeAng;
      hwCap.position.set(
        DIV_CX,
        Y_BACK + CT_D / 2 + capNx * 3.5,
        FZ + (hwBackH + hwFrontH) / 2 + capNz * 3.5
      );
      g.add(hwCap);

      // 巾木 (西面・前面) + 当たり判定
      addBox(2.5, CT_D + 1.2, 13, DX0 - 1.2, Y_BACK + CT_D / 2, FZ + 6.5, baseboardMat);
      addBox(DX1 - DX0 + 4, 2.5, 13, DIV_CX, Y_BACK + CT_D + 1.2, FZ + 6.5, baseboardMat);
      addSolid(DX0, DX1, Y_BACK, Y_BACK + CT_D, FZ, FZ + hwBackH);
    }

    // 1) カウンター上の白い垂れ天井 + 埋め込みダウンライト + 壁面スポット照明の柔らかい光だまり (PointLight追加なし)
    addBox(AW, CT_D + 6, 8, ACX, Y_BACK + (CT_D + 6) / 2, SOFFIT_Z, plasterMat);
    addBox(AW, 6, 184, ACX, Y_BACK + CT_D + 3, (SOFFIT_Z + 44) / 2, plasterMat);
    const dlRing = new THREE.Mesh(new THREE.RingGeometry(8, 15, 22), railMat);
    dlRing.position.set(ACX + 2, Y_BACK + 38, SOFFIT_Z - 4.4);
    g.add(dlRing);
    const dlBulb = new THREE.Mesh(new THREE.CircleGeometry(8.2, 20), new THREE.MeshBasicMaterial({ color: 0xfff5de, side: THREE.DoubleSide }));
    dlBulb.position.set(ACX + 2, Y_BACK + 38, SOFFIT_Z - 4.6);
    g.add(dlBulb);
    // 左上センサー/点検丸キャップ
    const senRing = new THREE.Mesh(new THREE.RingGeometry(6, 10, 18), baseboardMat);
    senRing.position.set(AX0 + 48, Y_BACK + 36, SOFFIT_Z - 4.3);
    g.add(senRing);
    const senCore = new THREE.Mesh(new THREE.CircleGeometry(6, 16), new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.7, side: THREE.DoubleSide }));
    senCore.position.set(AX0 + 48, Y_BACK + 36, SOFFIT_Z - 4.2);
    g.add(senCore);
    // 暖色ダウンライトの柔らかい反射グロウ (北壁・東壁)
    const warmGlowTex = mkTex(256, 256, (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
      grad.addColorStop(0.0, 'rgba(255,248,225,0.62)');
      grad.addColorStop(0.35, 'rgba(255,238,198,0.28)');
      grad.addColorStop(0.7, 'rgba(255,228,175,0.08)');
      grad.addColorStop(1.0, 'rgba(255,220,160,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });
    const warmGlowMat = new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mkWallPlane(210, 150, warmGlowMat, ACX - 8, Y_BACK + 0.8, -214, '+Y');
    mkWallPlane(92, 140, new THREE.MeshBasicMaterial({ map: warmGlowTex, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), AX1 - 0.8, Y_BACK + 38, -222, '-X');

    // 2) ダークウォールナット受付カウンター本体
    const woodDarkTex = mkTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#47281a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        const y = Math.random() * h;
        ctx.fillStyle = `rgba(${50 + ((Math.random() * 40) | 0)},${26 + ((Math.random() * 20) | 0)},${16 + ((Math.random() * 14) | 0)},0.28)`;
        ctx.fillRect(0, y, w, 1 + Math.random() * 4);
      }
    });
    const counterTopMat = new THREE.MeshStandardMaterial({ map: woodDarkTex, roughness: 0.38, metalness: 0.08, side: THREE.DoubleSide });
    const counterBaseMat = new THREE.MeshStandardMaterial({ color: 0x1c120e, roughness: 0.82, metalness: 0.04, side: THREE.DoubleSide });
    addBox(AW - 2, CT_D - 8, 124, ACX, Y_BACK + (CT_D - 8) / 2, FZ + 62, counterBaseMat);
    addBox(AW, CT_D, 10, ACX, CT_CY, CT_TOP - 5, counterTopMat);
    addSolid(AX0, AX1, Y_BACK, Y_BACK + CT_D, FZ, CT_TOP);

    // 3) コルク掲示板 (写真2段 + 黄色メモ + 黒クリップボード「体温管理表（本社）」 + 銀クリップ管理表)
    const corkTex = mkTex(512, 420, (ctx, w, h) => {
      // コルク地
      ctx.fillStyle = '#8d6437';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        const v = 105 + ((Math.random() * 75) | 0);
        ctx.fillStyle = `rgba(${v},${(v * 0.72) | 0},${(v * 0.38) | 0},0.34)`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 3);
      }
      // 集合写真2段
      const drawPhoto = (px, py, pw, ph, bg, accent, pinColor, text) => {
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(px + 3, py + 4, pw, ph);
        ctx.fillStyle = '#f2f0ea';
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = bg;
        ctx.fillRect(px + 4, py + 4, pw - 8, ph - 10);
        // 人物シルエット
        for (let k = 0; k < 5; k++) {
          const sx = px + 14 + k * ((pw - 28) / 4.2);
          ctx.fillStyle = ['#e8c4a0', '#d8a684', '#eecbb0'][k % 3];
          ctx.beginPath(); ctx.arc(sx, py + ph * 0.48, 7, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = [accent, '#2d3540', '#8c3b3b', '#3b5878', '#5c4b3a'][k % 5];
          ctx.fillRect(sx - 8, py + ph * 0.56, 16, ph * 0.32);
        }
        if (text) {
          ctx.fillStyle = '#f6f2e8';
          ctx.fillRect(px + 10, py + 8, pw - 20, 20);
          ctx.fillStyle = '#1b1d20';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(text, px + pw / 2, py + 23);
        }
        ctx.fillStyle = pinColor;
        ctx.beginPath(); ctx.arc(px + pw / 2, py + 5, 4, 0, Math.PI * 2); ctx.fill();
      };
      drawPhoto(16, 18, 118, 74, '#3e423a', '#4f5d70', '#58c448', '');
      drawPhoto(146, 18, 118, 74, '#4e423a', '#704f5d', '#60c848', '');
      drawPhoto(276, 18, 110, 74, '#2c3448', '#8a623c', '#f0c430', '');
      drawPhoto(18, 102, 118, 74, '#6e6a62', '#3b5268', '#e66048', '');
      drawPhoto(148, 102, 118, 74, '#b8a088', '#8a3e38', '#4ec458', '');
      drawPhoto(278, 102, 112, 74, '#7a7268', '#2a3644', '#f0c430', '白木屋');
      // 黄色メモ付箋 (6/29(月)より〜)
      ctx.fillStyle = '#ebd784';
      ctx.fillRect(398, 18, 98, 90);
      ctx.fillStyle = '#383020';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('6/29(月)より', 447, 46);
      ctx.fillText('こちら記入を', 447, 68);
      ctx.fillText('お願いします', 447, 88);
      drawPhoto(398, 118, 98, 60, '#5a6258', '#3c485c', '#58c448', '');
      // 左下: 黒クリップボード「体温管理表（本社）」
      ctx.fillStyle = '#181a1c';
      ctx.fillRect(26, 206, 198, 200);
      ctx.fillStyle = '#8b9096';
      ctx.fillRect(88, 198, 74, 18);
      ctx.fillStyle = '#f2f1ed';
      ctx.fillRect(38, 222, 174, 168);
      ctx.fillStyle = '#1e2024';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('体温管理表（本社）', 125, 246);
      ctx.strokeStyle = '#9aa0a6';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath(); ctx.moveTo(48, 264 + i * 14); ctx.lineTo(202, 264 + i * 14); ctx.stroke();
      }
      ctx.fillStyle = '#d4aa30';
      ctx.fillRect(126, 376, 62, 12);
      // 右下: 銀クリップ表「管理一覧表」
      ctx.fillStyle = '#aeb3b8';
      ctx.fillRect(334, 198, 72, 14);
      ctx.fillStyle = '#f4f3ef';
      ctx.fillRect(256, 214, 232, 146);
      ctx.strokeStyle = '#5c6066';
      ctx.lineWidth = 1.2;
      for (let r = 0; r <= 9; r++) {
        ctx.beginPath(); ctx.moveTo(266, 228 + r * 13); ctx.lineTo(478, 228 + r * 13); ctx.stroke();
      }
      for (let c = 0; c <= 6; c++) {
        ctx.beginPath(); ctx.moveTo(266 + c * 35.3, 228); ctx.lineTo(266 + c * 35.3, 345); ctx.stroke();
      }
    });
    const cbW = 166;
    const cbH = 142;
    const cbX = AX0 + 96; // -3098
    const cbZ = CT_TOP + 76; // -280 (下端=-351 上端=-209)
    const corkFrameMat = new THREE.MeshStandardMaterial({ color: 0x9b6e35, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
    addBox(cbW + 10, 4, cbH + 10, cbX, Y_BACK + 2.5, cbZ, corkFrameMat);
    mkWallPlane(cbW, cbH, new THREE.MeshStandardMaterial({ map: corkTex, roughness: 0.88, side: THREE.DoubleSide }), cbX, Y_BACK + 4.9, cbZ, '+Y');

    // 4) 北壁右側: 新型コロナ対策ポスター + タイムカード/入退室リーダー (緑液晶)
    const posterTex = mkTex(128, 176, (ctx, w, h) => {
      ctx.fillStyle = '#f4f3ef'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c84b44'; ctx.fillRect(0, 0, w, 26);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('感染症対策について', w / 2, 17);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = ['#e6c4a8', '#bfd8eb', '#e8d8b0'][(r + c) % 3];
          ctx.beginPath(); ctx.arc(24 + c * 40, 62 + r * 54, 14, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#555'; ctx.fillRect(12 + c * 40, 80 + r * 54, 24, 6);
        }
      }
    });
    mkWallPlane(38, 52, new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.82, side: THREE.DoubleSide }), AX1 - 32, Y_BACK + 1.2, CT_TOP + 106, '+Y');
    const readerTex = mkTex(96, 128, (ctx, w, h) => {
      ctx.fillStyle = '#d9d3c3'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9c9688'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#6da865'; ctx.fillRect(22, 22, 52, 34);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#2e3438'; ctx.fillRect(16 + i * 17, 70, 12, 10);
      }
      ctx.fillStyle = '#555'; ctx.fillRect(24, 100, 48, 8);
    });
    addBox(30, 12, 46, AX1 - 34, Y_BACK + 6.5, CT_TOP + 54, new THREE.MeshStandardMaterial({ color: 0xd9d3c3, roughness: 0.45, side: THREE.DoubleSide }));
    mkWallPlane(28, 44, new THREE.MeshStandardMaterial({ map: readerTex, roughness: 0.42, side: THREE.DoubleSide }), AX1 - 34, Y_BACK + 12.8, CT_TOP + 54, '+Y');

    // 5) 東壁 (右壁 XE=-2926, facing '-X', ドア手前 y=242..312 に収容): 退社時案内プリント + 警備アラーム端末 + 照明スイッチプレート
    const noticeTex = mkTex(160, 220, (ctx, w, h) => {
      ctx.fillStyle = '#f1f1ed'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#222'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('最後の退社の方へ', w / 2, 24);
      ctx.fillStyle = '#6c7072';
      for (let i = 0; i < 11; i++) ctx.fillRect(16, 40 + i * 14, i % 3 === 0 ? 112 : 126, 4);
      ctx.fillStyle = '#60a856'; ctx.fillRect(88, 76, 18, 12);
    });
    mkWallPlane(28, 42, new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.85, side: THREE.DoubleSide }), AX1 - 1.0, Y_BACK + 24, CT_TOP + 76, '-X');
    const alarmTex = mkTex(140, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ecece6'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c4c4bc'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#183824'; ctx.fillRect(24, 24, 92, 30);
      ctx.fillStyle = '#8a8c88'; ctx.fillRect(24, 70, 92, 12);
      ctx.fillStyle = '#333'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('お客様番号 878985', w / 2, 108);
    });
    addBox(12, 34, 34, AX1 - 6.5, Y_BACK + 56, CT_TOP + 82, new THREE.MeshStandardMaterial({ color: 0xecece6, roughness: 0.42, side: THREE.DoubleSide }));
    mkWallPlane(32, 32, new THREE.MeshStandardMaterial({ map: alarmTex, roughness: 0.38, side: THREE.DoubleSide }), AX1 - 12.8, Y_BACK + 56, CT_TOP + 82, '-X');
    const switchTex = mkTex(84, 140, (ctx, w, h) => {
      ctx.fillStyle = '#e8e8e2'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b4b4ac'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, w - 12, h - 12);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = '#f6f6f2'; ctx.fillRect(20, 18 + i * 22, 44, 18);
        ctx.fillStyle = i < 3 ? '#e84840' : '#40b858'; ctx.fillRect(24, 25 + i * 22, 7, 4);
      }
    });
    addBox(5, 22, 36, AX1 - 3, Y_BACK + 56, CT_TOP + 34, new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: 0.45, side: THREE.DoubleSide }));
    mkWallPlane(20, 34, new THREE.MeshStandardMaterial({ map: switchTex, roughness: 0.4, side: THREE.DoubleSide }), AX1 - 5.9, Y_BACK + 56, CT_TOP + 34, '-X');

    // 6) カウンター天板上の小物 (左→右: 体温計スタンド / 卓上カレンダー / 光る受付IP電話 / 消毒ディスペンサー / バラ花瓶 / 白タオル / unicef募金箱)
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f0ec, roughness: 0.42, metalness: 0.06, side: THREE.DoubleSide });
    const phoneBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.45, metalness: 0.16, side: THREE.DoubleSide });

    // 左端: 卓上カレンダー (8月)
    const calTex = mkTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#f6f4ef'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c84b40'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('8', w / 2, 30);
      ctx.fillStyle = '#333';
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 7; c++) {
          ctx.fillStyle = c === 0 ? '#c84b40' : '#3a3a3a';
          ctx.fillRect(10 + c * 16, 44 + r * 14, 9, 6);
        }
      }
    });
    addBox(42, 14, 4, AX0 + 46, Y_BACK + 22, CT_TOP + 2, phoneBlackMat);
    const calFace = new THREE.Mesh(new THREE.BoxGeometry(40, 2, 38), new THREE.MeshStandardMaterial({ map: calTex, roughness: 0.72, side: THREE.DoubleSide }));
    calFace.rotation.x = 0.24;
    calFace.position.set(AX0 + 46, Y_BACK + 22, CT_TOP + 20);
    g.add(calFace);
    // 手前左端: 小型非接触体温計スタンド
    addBox(16, 12, 34, AX0 + 22, Y_BACK + 54, CT_TOP + 17, whiteMat);
    addBox(16, 13, 6, AX0 + 22, Y_BACK + 54, CT_TOP + 32, new THREE.MeshStandardMaterial({ color: 0x3b8ec8, roughness: 0.35, side: THREE.DoubleSide }));

    // 中央左: 受付IP電話 (青い液晶画面 + 受話器 + キーパッド)
    const phoneScreenTex = mkTex(128, 96, (ctx, w, h) => {
      ctx.fillStyle = '#2d68d8'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c8e4ff';
      for (let i = 0; i < 3; i++) ctx.fillRect(10 + i * 38, 50, 32, 28);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('総合案内', 26, 68); ctx.fillText('法人', 64, 68); ctx.fillText('一覧', 102, 68);
      ctx.fillStyle = '#18388a'; ctx.fillRect(8, 8, w - 16, 26);
    });
    const phoneX = AX0 + 102;
    const phoneY = Y_BACK + 36;
    addBox(50, 38, 14, phoneX, phoneY, CT_TOP + 7, phoneBlackMat);
    const phoneTilt = new THREE.Mesh(new THREE.BoxGeometry(44, 22, 32), phoneBlackMat);
    phoneTilt.rotation.x = 0.45;
    phoneTilt.position.set(phoneX + 3, phoneY - 5, CT_TOP + 21);
    g.add(phoneTilt);
    const phoneLcd = new THREE.Mesh(new THREE.PlaneGeometry(34, 22), new THREE.MeshBasicMaterial({ map: phoneScreenTex, side: THREE.DoubleSide }));
    phoneLcd.rotation.x = Math.PI / 2 + 0.45;
    phoneLcd.position.set(phoneX + 3, phoneY + 5.8, CT_TOP + 27.5);
    g.add(phoneLcd);
    const handset = new THREE.Mesh(new THREE.BoxGeometry(11, 40, 11), phoneBlackMat);
    handset.rotation.x = 0.25;
    handset.position.set(phoneX - 21, phoneY + 2, CT_TOP + 16);
    g.add(handset);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        addBox(5, 4, 2.5, phoneX - 4 + c * 9, phoneY + 10 + r * 5, CT_TOP + 15, whiteMat);
      }
    }

    // 中央右: 自動アルコール消毒液ディスペンサー + 受けタオル
    const dispX = AX0 + 156;
    const dispY = Y_BACK + 20;
    const dispTex = mkTex(96, 160, (ctx, w, h) => {
      ctx.fillStyle = '#ecece8'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2d4b7c'; ctx.fillRect(10, 12, w - 20, 18);
      ctx.fillStyle = '#1e2836'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('アルコール', w / 2, 102); ctx.fillText('消毒液', w / 2, 120);
      ctx.strokeStyle = '#607080'; ctx.lineWidth = 3;
      ctx.strokeRect(24, 52, 48, 36);
    });
    addBox(36, 28, 4, dispX, dispY + 6, CT_TOP + 2, whiteMat);
    addBox(28, 22, 54, dispX, dispY, CT_TOP + 27, whiteMat);
    mkWallPlane(26, 50, new THREE.MeshStandardMaterial({ map: dispTex, roughness: 0.4, side: THREE.DoubleSide }), dispX, dispY + 11.6, CT_TOP + 27, '+Y');
    addBox(30, 30, 14, dispX, dispY + 5, CT_TOP + 56, new THREE.MeshStandardMaterial({ color: 0xe6e6e0, roughness: 0.35, side: THREE.DoubleSide }));
    addBox(20, 16, 5, dispX, dispY + 8, CT_TOP + 64, phoneBlackMat);

    // 花瓶 + ピンク・白バラのミニブーケ (IMG_4524)
    const vaseX = AX0 + 196;
    const vaseY = Y_BACK + 26;
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(10, 13, 22, 14), new THREE.MeshStandardMaterial({ color: 0xc8d4d8, transparent: true, opacity: 0.55, roughness: 0.18, metalness: 0.25 }));
    vase.rotation.x = Math.PI / 2;
    vase.position.set(vaseX, vaseY, CT_TOP + 11);
    g.add(vase);
    const flowerColors = [0xe88ca0, 0xf2cfd4, 0xd85c78, 0xf4ece4, 0xe4748a, 0x3b6638];
    const flowerOffsets = [[0, 0, 30, 9], [-9, 4, 26, 8], [9, 3, 25, 8], [-4, -8, 28, 7.5], [7, -6, 29, 7.5], [0, 9, 23, 7], [-12, -3, 22, 6.5], [12, 2, 21, 6.5]];
    flowerOffsets.forEach(([ox, oy, oz, r], idx) => {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshStandardMaterial({ color: flowerColors[idx % flowerColors.length], roughness: 0.72 }));
      fl.position.set(vaseX + ox, vaseY + oy, CT_TOP + oz);
      g.add(fl);
    });

    // 手前右: たたんだ白いふわふわタオル
    addBox(60, 28, 7, AX0 + 196, Y_BACK + 54, CT_TOP + 3.5, new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.96, metalness: 0.01, side: THREE.DoubleSide }));

    // 右奥: 青と白の unicef 募金箱
    const uniX = AX1 - 22;
    const uniY = Y_BACK + 34;
    const uniSideTex = mkTex(96, 128, (ctx, w, h) => {
      ctx.fillStyle = '#edeae0'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2578b8';
      ctx.save();
      ctx.translate(w / 2 + 8, h / 2 + 12);
      ctx.rotate(-Math.PI / 2);
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('unicef', 0, 0);
      ctx.restore();
    });
    const uniFrontTex = mkTex(96, 128, (ctx, w, h) => {
      ctx.fillStyle = '#2c84c8'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c8e4f8'; ctx.fillRect(10, 12, w - 20, 32);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('unicef', w / 2, 92);
    });
    addBox(34, 38, 44, uniX, uniY, CT_TOP + 22, new THREE.MeshStandardMaterial({ map: uniSideTex, roughness: 0.42, side: THREE.DoubleSide }));
    mkWallPlane(32, 42, new THREE.MeshStandardMaterial({ map: uniFrontTex, roughness: 0.35, side: THREE.DoubleSide }), uniX, uniY + 19.6, CT_TOP + 22, '+Y');
    addBox(34, 38, 5, uniX, uniY, CT_TOP + 45, new THREE.MeshStandardMaterial({ color: 0x2c84c8, roughness: 0.35, side: THREE.DoubleSide }));
  }

  world.add(g);
}

/* ------------------------------------------------------------------ 1F〜5F トイレ (配置図面 IMG_1592 再現: 1F/2F/4F=共同、3F/5F=女子・男子) */
function buildToiletsAllFloors(world, floorBoxes, solids) {
  const g = new THREE.Group();
  const doorDefs = [];

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xecebe5, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide });
  const toiletDoorWoodTex = makeCanvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3f241f';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) {
      const v = Math.sin(x * 0.17) * 0.5 + Math.cos(x * 0.43) * 0.5;
      ctx.fillStyle = v > 0 ? 'rgba(92,58,48,0.16)' : 'rgba(22,11,9,0.20)';
      ctx.fillRect(x, 0, 2.2, h);
    }
    ctx.strokeStyle = 'rgba(26,14,11,0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  }, false);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x351e1a, roughness: 0.48, metalness: 0.06, side: THREE.DoubleSide });
  const doorLeafMat = new THREE.MeshStandardMaterial({ map: toiletDoorWoodTex, roughness: 0.46, metalness: 0.06, side: THREE.DoubleSide });
  const slitTrimMat = new THREE.MeshStandardMaterial({ color: 0x261512, roughness: 0.55, side: THREE.DoubleSide });
  const slitGlassMat = new THREE.MeshStandardMaterial({
    color: 0xf6f0dc,
    emissive: 0x9c9476,
    emissiveIntensity: 0.48,
    roughness: 0.24,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.24, metalness: 0.84, side: THREE.DoubleSide });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xf7f8f8, roughness: 0.18, metalness: 0.06, side: THREE.DoubleSide });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.28, metalness: 0.04, side: THREE.DoubleSide });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd2, roughness: 0.08, metalness: 0.92, side: THREE.DoubleSide });
  const lightPanelMat = new THREE.MeshBasicMaterial({ color: 0xfffdf6, side: THREE.DoubleSide });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.88, side: THREE.DoubleSide });
  const mahoganyMat = new THREE.MeshStandardMaterial({ color: 0x521d16, roughness: 0.28, metalness: 0.08, side: THREE.DoubleSide });
  const sensorSilverMat = new THREE.MeshStandardMaterial({ color: 0xb8bec4, roughness: 0.28, metalness: 0.68, side: THREE.DoubleSide });
  const bowlShadeMat = new THREE.MeshStandardMaterial({ color: 0xe2e5e8, roughness: 0.26, metalness: 0.04, side: THREE.DoubleSide });
  const mintFlutedTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    // 添付トイレ写真: 淡いミントグレーの縦リブ壁紙
    ctx.fillStyle = '#afc4c6';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 4) {
      const band = Math.sin(x * 0.14) * 0.5 + 0.5;
      ctx.fillStyle = band > 0.5 ? 'rgba(235,244,245,0.22)' : 'rgba(115,140,145,0.16)';
      ctx.fillRect(x, 0, 2, h);
    }
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y, w, 1);
    }
  }, true);
  mintFlutedTex.repeat.set(3, 4);
  const mintFlutedWallMat = new THREE.MeshStandardMaterial({ map: mintFlutedTex, roughness: 0.72, metalness: 0.03, side: THREE.DoubleSide });

  // 添付トイレ写真: 大判グレー大理石調フロアタイル
  const makeTileMat = (hexA, hexB, seed0) => {
    const tex = makeCanvasTex(512, 512, (ctx, w, h) => {
      const half = w / 2;
      let seed = seed0;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      for (let ty = 0; ty < 2; ty++) {
        for (let tx = 0; tx < 2; tx++) {
          const x0 = tx * half, y0 = ty * half;
          ctx.fillStyle = (tx + ty) % 2 === 0 ? hexA : hexB;
          ctx.fillRect(x0, y0, half, half);
          ctx.save();
          ctx.beginPath(); ctx.rect(x0, y0, half, half); ctx.clip();
          // 柔らかな石目クラウド
          for (let c = 0; c < 14; c++) {
            const cx = x0 + rnd() * half, cy = y0 + rnd() * half;
            const r = 34 + rnd() * 68;
            const gr = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
            const bright = rnd() > 0.45;
            gr.addColorStop(0, bright ? 'rgba(248,250,252,0.20)' : 'rgba(92,98,106,0.16)');
            gr.addColorStop(1, 'rgba(180,184,188,0)');
            ctx.fillStyle = gr;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
          }
          // 繊細な石目脈ライン
          for (let v = 0; v < 5; v++) {
            let vx = x0 + rnd() * half, vy = y0 + rnd() * half;
            let ang = rnd() * Math.PI * 2;
            ctx.strokeStyle = v % 2 === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(105,112,120,0.20)';
            ctx.lineWidth = 1.2 + rnd() * 1.4;
            ctx.beginPath(); ctx.moveTo(vx, vy);
            for (let s = 0; s < 10; s++) {
              ang += (rnd() - 0.5) * 0.7;
              vx += Math.cos(ang) * 22;
              vy += Math.sin(ang) * 22;
              ctx.lineTo(vx, vy);
            }
            ctx.stroke();
          }
          ctx.restore();
          ctx.strokeStyle = 'rgba(110,115,122,0.34)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);
        }
      }
    }, true);
    tex.repeat.set(2.5, 2.5);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.30,
      metalness: 0.06,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
  };
  const tileMats = {
    unisex: makeTileMat('#b8bcc0', '#a9aeb3', 701),
    women:  makeTileMat('#c0babd', '#b2abb0', 809),
    men:    makeTileMat('#b3b9be', '#a4abb2', 907),
  };

  // 添付写真準拠: 背景プレートなしのスタイリッシュなメタリック切り抜きピクトグラム
  // unisex = 男女ペア / men = 男性マーク1つのみ / women = 女性マーク1つのみ
  const makeSignTex = (kind) => makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const drawMan = (cx, scale = 1) => {
      ctx.save();
      ctx.translate(cx, h * 0.5);
      ctx.scale(scale, scale);
      const grad = ctx.createLinearGradient(-22, -88, 22, 92);
      grad.addColorStop(0, '#f4f6f8');
      grad.addColorStop(0.5, '#c8cfd6');
      grad.addColorStop(1, '#eef1f4');
      ctx.fillStyle = grad;
      ctx.strokeStyle = 'rgba(30,22,18,0.45)';
      ctx.lineWidth = 2.5;
      // 頭
      ctx.beginPath(); ctx.arc(0, -68, 12.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 肩〜胴体＋腕
      ctx.beginPath();
      ctx.roundRect(-24, -50, 48, 56, 11);
      ctx.fill(); ctx.stroke();
      // 腕の抜きスリット (写真のようにシャープに)
      ctx.clearRect(-15, -34, 4.5, 42);
      ctx.clearRect(10.5, -34, 4.5, 42);
      // 脚2本
      ctx.beginPath(); ctx.roundRect(-13, 4, 10.5, 76, 4.5); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(2.5, 4, 10.5, 76, 4.5); ctx.fill(); ctx.stroke();
      ctx.restore();
    };
    const drawWoman = (cx, scale = 1) => {
      ctx.save();
      ctx.translate(cx, h * 0.5);
      ctx.scale(scale, scale);
      const grad = ctx.createLinearGradient(-24, -88, 24, 92);
      grad.addColorStop(0, '#f6efe0');
      grad.addColorStop(0.45, '#d4c3a3');
      grad.addColorStop(1, '#f0e7d4');
      ctx.fillStyle = grad;
      ctx.strokeStyle = 'rgba(30,22,18,0.45)';
      ctx.lineWidth = 2.5;
      // 頭
      ctx.beginPath(); ctx.arc(0, -68, 12.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // 上半身＋フレアスカート
      ctx.beginPath();
      ctx.moveTo(-13, -50);
      ctx.quadraticCurveTo(0, -53, 13, -50);
      ctx.lineTo(28, 14);
      ctx.quadraticCurveTo(29, 20, 22, 20);
      ctx.lineTo(-22, 20);
      ctx.quadraticCurveTo(-29, 20, -28, 14);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 細身の腕シルエット
      ctx.beginPath(); ctx.roundRect(-24, -46, 7.5, 42, 4); ctx.fill();
      ctx.beginPath(); ctx.roundRect(16.5, -46, 7.5, 42, 4); ctx.fill();
      // 脚2本
      ctx.beginPath(); ctx.roundRect(-11, 20, 9.5, 60, 4); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(1.5, 20, 9.5, 60, 4); ctx.fill(); ctx.stroke();
      ctx.restore();
    };
    if (kind === 'men') {
      drawMan(w * 0.5, 1.04);
    } else if (kind === 'women') {
      drawWoman(w * 0.5, 1.04);
    } else {
      drawMan(w * 0.34, 0.96);
      drawWoman(w * 0.67, 0.96);
    }
  }, false);
  const signMats = {
    unisex: new THREE.MeshBasicMaterial({ map: makeSignTex('unisex'), transparent: true, side: THREE.DoubleSide }),
    women:  new THREE.MeshBasicMaterial({ map: makeSignTex('women'), transparent: true, side: THREE.DoubleSide }),
    men:    new THREE.MeshBasicMaterial({ map: makeSignTex('men'), transparent: true, side: THREE.DoubleSide }),
  };

  // 添付写真準拠のトイレ扉板生成 (右蝶番ローカル原点 x=0 から -dw 方向へ伸びる: 左側に縦スリット＋レバーハンドル＋錠、上部中央にメタリックマーク)
  const populateToiletDoorLeaf = (leafGroup, dw, dh, z0, cz, signKind) => {
    const dTh = 9.5;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(dw - 2, dTh, dh - 2), doorLeafMat);
    leaf.position.set(-dw / 2, 0, cz);
    leafGroup.add(leaf);

    // 左側の細い縦長すりガラス光スリット (写真通り: 左端から約22%位置、上下余白あり)
    const slitX = -dw * 0.78;
    const slitW = Math.max(5.5, dw * 0.055);
    const slitH = dh - 44;
    const slitBorder = new THREE.Mesh(new THREE.BoxGeometry(slitW + 2.6, dTh + 0.6, slitH + 2.6), slitTrimMat);
    slitBorder.position.set(slitX, 0, cz);
    const slitGlass = new THREE.Mesh(new THREE.BoxGeometry(slitW, dTh + 1.2, slitH), slitGlassMat);
    slitGlass.position.set(slitX, 0, cz);
    leafGroup.add(slitBorder, slitGlass);

    // 左側シルバーレバーハンドル + 丸座 + 上部表示錠 (表裏両面、レバーは右方向へ伸びる)
    const hBaseX = -dw + 13;
    const hZ = z0 + Math.min(138, dh * 0.45);
    for (const sideY of [1, -1]) {
      const esc = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 1.8, 14), chromeMat);
      esc.position.set(hBaseX, sideY * (dTh / 2 + 0.9), hZ);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 6.2, 10), chromeMat);
      neck.position.set(hBaseX, sideY * (dTh / 2 + 4.0), hZ);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(22, 2.4, 2.8), chromeMat);
      lever.position.set(hBaseX + 9.5, sideY * (dTh / 2 + 6.8), hZ + 2.0);
      const lockRing = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.0, 2.0, 12), chromeMat);
      lockRing.position.set(hBaseX, sideY * (dTh / 2 + 1.0), hZ + 12.5);
      leafGroup.add(esc, neck, lever, lockRing);
    }

    // 上部中央のメタリック切り抜きピクトグラム (廊下側 +Y 面)
    const signSize = Math.min(46, dw * 0.34);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(signSize, signSize), signMats[signKind] || signMats.unisex);
    sign.rotation.x = Math.PI / 2;
    sign.position.set(-dw * 0.46, dTh / 2 + 0.7, z0 + Math.min(228, dh * 0.75));
    leafGroup.add(sign);
  };

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    g.add(m);
    return m;
  };
  const addSolid = (x0, x1, y0, y1, z0, z1) => {
    solids.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0, z0, z1, open: false });
  };
  const addFloorBox = (x0, x1, y0, y1, topZ) => {
    floorBoxes.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0, top: topZ / 100 });
  };

  const addToiletUnit = (cx, yWallN, z0) => {
    // タンクレス洋式便器（添付トイレ写真左奥再現: スリム曲線フォルム）
    const base = new THREE.Mesh(new THREE.CylinderGeometry(23, 18, 56, 18), porcelainMat);
    base.rotation.x = Math.PI / 2;
    base.scale.set(0.92, 1, 1.38);
    base.position.set(cx, yWallN + 42, z0 + 28);
    g.add(base);
    const rearShroud = new THREE.Mesh(new THREE.BoxGeometry(40, 26, 62), porcelainMat);
    rearShroud.position.set(cx, yWallN + 15, z0 + 31);
    g.add(rearShroud);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(24, 22, 10, 18), porcelainMat);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(0.94, 1, 1.36);
    rim.position.set(cx, yWallN + 44, z0 + 58);
    g.add(rim);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 23.5, 4.5, 18), seatMat);
    lid.rotation.x = Math.PI / 2;
    lid.scale.set(0.93, 1, 1.32);
    lid.position.set(cx, yWallN + 42, z0 + 65);
    g.add(lid);
    // 紙巻き器
    addBox(18, 10, 14, cx + 44, yWallN + 42, z0 + 92, paperMat);
    addBox(20, 3, 2, cx + 44, yWallN + 37, z0 + 96, chromeMat);
    addSolid(cx - 28, cx + 28, yWallN, yWallN + 86, z0, z0 + 105);
  };

  const addUrinal = (wallX, cy, z0) => {
    // 添付トイレ写真中央再現: 縦長スタイリッシュ壁掛け小便器 + 上部シルバー自動洗浄センサー + 白目隠し仕切り壁
    // 背面ミントグレー縦リブアクセント壁
    addBox(2.5, 128, 360, wallX - 1.5, cy, z0 + 180, mintFlutedWallMat);
    // 陶器小便器本体 (縦長曲線シェル＋内部凹み＋下部受け皿)
    addBox(24, 38, 114, wallX - 12, cy, z0 + 100, porcelainMat);
    addBox(16, 26, 86, wallX - 18, cy, z0 + 104, bowlShadeMat);
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(19, 16, 26, 16), porcelainMat);
    lip.rotation.x = Math.PI / 2;
    lip.scale.set(1.0, 0.96, 1.0);
    lip.position.set(wallX - 18, cy, z0 + 54);
    g.add(lip);
    // 上部シルバー円筒形自動洗浄センサー + クローム給水管
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 16, 10), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(wallX - 12, cy, z0 + 164);
    const sensorBox = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 24, 14), sensorSilverMat);
    sensorBox.rotation.x = Math.PI / 2;
    sensorBox.position.set(wallX - 12, cy, z0 + 182);
    const sensorEye = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.5, 7), new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.2 }));
    sensorEye.position.set(wallX - 19.2, cy, z0 + 182);
    g.add(pipe, sensorBox, sensorEye);
    // 奥側(北)の白目隠しパーティション壁 (写真左側の白仕切り壁)
    addBox(46, 10, 210, wallX - 23, cy - 34, z0 + 105, wallMat);
    addSolid(wallX - 36, wallX, cy - 38, cy + 22, z0, z0 + 195);
  };

  const addWashBasin = (wallX, cy, z0, facingSign = -1) => {
    // 添付トイレ写真右側再現: 濃マホガニー化粧台キャビネット + 丸型陶器ベッセルボウル + 自動センサー水栓 + ミントグレー縦リブ壁 + 鏡
    const bx = wallX + facingSign * 26;
    // 背面ミントグレー縦リブアクセント壁
    addBox(2.5, 130, 360, wallX + facingSign * 1.5, cy, z0 + 180, mintFlutedWallMat);
    // 濃マホガニー木目キャビネット + 天板
    addBox(46, 74, 98, bx - facingSign * 2, cy, z0 + 49, mahoganyMat);
    addBox(52, 80, 6, bx, cy, z0 + 101, mahoganyMat);
    // 天板上に据え置く丸型ホワイトベッセルボウル + 排水金具
    const bowlOuter = new THREE.Mesh(new THREE.CylinderGeometry(19.5, 14.5, 15, 22), porcelainMat);
    bowlOuter.rotation.x = Math.PI / 2;
    bowlOuter.position.set(bx + facingSign * 2, cy, z0 + 111.5);
    const bowlInner = new THREE.Mesh(new THREE.CylinderGeometry(17.0, 12.0, 12, 20), bowlShadeMat);
    bowlInner.rotation.x = Math.PI / 2;
    bowlInner.position.set(bx + facingSign * 2, cy, z0 + 113.5);
    const drainCap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 1.4, 12), chromeMat);
    drainCap.rotation.x = Math.PI / 2;
    drainCap.position.set(bx + facingSign * 2, cy, z0 + 108.5);
    g.add(bowlOuter, bowlInner, drainCap);
    // クローム自動センサー水栓
    const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 20, 12), chromeMat);
    faucetStem.rotation.x = Math.PI / 2;
    faucetStem.position.set(wallX + facingSign * 10, cy, z0 + 114);
    const faucetHead = new THREE.Mesh(new THREE.BoxGeometry(16, 6.2, 4.5), chromeMat);
    faucetHead.position.set(wallX + facingSign * 17, cy, z0 + 124);
    g.add(faucetStem, faucetHead);
    // 上部ミラー (白アルミ枠＋鏡面)
    addBox(4.5, 76, 98, wallX + facingSign * 2.8, cy, z0 + 206, seatMat);
    addBox(2.0, 70, 92, wallX + facingSign * 5.2, cy, z0 + 206, mirrorMat);
    addSolid(Math.min(wallX, wallX + facingSign * 52), Math.max(wallX, wallX + facingSign * 52), cy - 40, cy + 40, z0, z0 + 128);
  };

  const addToiletDoor = (dx0, dx1, yWall, z0, z1, signKind) => {
    const dw = dx1 - dx0;
    const dh = z1 - z0;
    const cx = (dx0 + dx1) / 2;
    const cz = (z0 + z1) / 2;
    addBox(6, 28, dh, dx0 - 3, yWall, cz, frameMat);
    addBox(6, 28, dh, dx1 + 3, yWall, cz, frameMat);
    addBox(dw + 12, 28, 7, cx, yWall, z1 + 3.5, frameMat);
    // 可動扉 (右蝶番 dx1、内開き = -Y 北側へ rotation.z = +90°)
    const leafGroup = new THREE.Group();
    leafGroup.position.set(dx1, yWall, 0);
    populateToiletDoorLeaf(leafGroup, dw, dh, z0, cz, signKind);

    doorDefs.push({
      group: leafGroup,
      kind: 'swing',
      swingDir: 1,
      fixedSwing: 1, // 常に北側(-Y) = トイレ内側へ開く
      center: { x: cx, y: yWall },
      nrm: { x: 0, y: 1 },
      aabb: { minx: dx0, maxx: dx1, miny: yWall - 12, maxy: yWall + 12, z0, z1 },
    });
  };

  const addSouthWallWithDoors = (x0, x1, yIn, yOut, zBot, zTop, doorsSpec) => {
    const t = yOut - yIn;
    const cy = (yIn + yOut) / 2;
    const sorted = [...doorsSpec].sort((a, b) => a.dx0 - b.dx0);
    let curX = x0;
    for (const d of sorted) {
      if (d.dx0 > curX + 1) {
        addBox(d.dx0 - curX, t, zTop - zBot, (curX + d.dx0) / 2, cy, (zBot + zTop) / 2, wallMat);
        addSolid(curX, d.dx0, yIn, yOut, zBot, zTop);
      }
      if (zTop > d.z1 + 1) {
        addBox(d.dx1 - d.dx0, t, zTop - d.z1, (d.dx0 + d.dx1) / 2, cy, (d.z1 + zTop) / 2, wallMat);
      }
      curX = d.dx1;
    }
    if (x1 > curX + 1) {
      addBox(x1 - curX, t, zTop - zBot, (curX + x1) / 2, cy, (zBot + zTop) / 2, wallMat);
      addSolid(curX, x1, yIn, yOut, zBot, zTop);
    }
  };

  const addRoomCeiling = (x0, x1, y0, y1, zCeil) => {
    addBox(x1 - x0, y1 - y0, 10, (x0 + x1) / 2, (y0 + y1) / 2, zCeil + 5, wallMat);
    // 発光天井ライトパネル（PointLightゼロ）
    addBox(Math.min(72, (x1 - x0) * 0.42), 36, 3, (x0 + x1) / 2, (y0 + y1) / 2, zCeil - 1.5, lightPanelMat);
  };

  // 左右仕切り壁(X一定)上の扉ヘルパー: 東(+X 前室側)向きに女性マーク表示、内開き(-X 女子トイレ側へ+90°)
  const addWestDoor = (xWall, dy0, dy1, z0, z1, signKind) => {
    const dw = dy1 - dy0;
    const dh = z1 - z0;
    const cy = (dy0 + dy1) / 2;
    const cz = (z0 + z1) / 2;
    addBox(22, 6, dh, xWall, dy0 - 3, cz, frameMat);
    addBox(22, 6, dh, xWall, dy1 + 3, cz, frameMat);
    addBox(22, dw + 12, 7, xWall, cy, z1 + 3.5, frameMat);
    const leafGroup = new THREE.Group();
    leafGroup.position.set(xWall, dy0, 0);
    leafGroup.rotation.z = -Math.PI / 2;
    populateToiletDoorLeaf(leafGroup, dw, dh, z0, cz, signKind);
    doorDefs.push({
      group: leafGroup,
      kind: 'swing',
      baseRotZ: -Math.PI / 2,
      swingDir: 1,
      fixedSwing: 1, // 常に西側(-X) = 女子トイレ内側へ開く
      center: { x: xWall, y: cy },
      nrm: { x: 1, y: 0 },
      aabb: { minx: xWall - 12, maxx: xWall + 12, miny: dy0, maxy: dy1, z0, z1 },
    });
  };

  const addWestWallWithDoor = (xIn, xOut, y0, y1, zBot, zTop, dy0, dy1, dz1) => {
    const t = xOut - xIn;
    const cx = (xIn + xOut) / 2;
    if (dy0 > y0 + 1) {
      addBox(t, dy0 - y0, zTop - zBot, cx, (y0 + dy0) / 2, (zBot + zTop) / 2, wallMat);
      addSolid(xIn, xOut, y0, dy0, zBot, zTop);
    }
    if (zTop > dz1 + 1) {
      addBox(t, dy1 - dy0, zTop - dz1, cx, (dy0 + dy1) / 2, (dz1 + zTop) / 2, wallMat);
    }
    if (y1 > dy1 + 1) {
      addBox(t, y1 - dy1, zTop - zBot, cx, (dy1 + y1) / 2, (zBot + zTop) / 2, wallMat);
      addSolid(xIn, xOut, dy1, y1, zBot, zTop);
    }
  };

  // 全階共通レイアウト: 外扉(男女マーク) → 入って左手(-X)に女子トイレ(女マークのみ) / 奥正面(-Y)に男子トイレ(男マークのみ)
  const addSplitToiletSuite = ({
    xW, xInE, xOuterE, yN, yIn, yOut, z0, flZ, zTop,
    outerDoorX0, outerDoorX1, outerDoorZ1,
    xDivW, xDivE, yMidIn, yMidOut,
    buildOuterSouthWall = true,
    buildEastOuterWall = false,
    buildNorthOuterWall = false,
    yNorthOuter = yN,
    addSlabFloor = false,
    floorEndY = yOut,
  }) => {
    const innerDoorZ1 = Math.min(outerDoorZ1 - 6, zTop - 60);
    const tileThick = 2.6;
    const tileCz = flZ - tileThick / 2;

    if (addSlabFloor) {
      addBox(xOuterE - xW, floorEndY - yN, 10, (xW + xOuterE) / 2, (yN + floorEndY) / 2, z0 - 5, wallMat);
      addFloorBox(xW, xOuterE, yN, floorEndY, z0);
    }
    if (buildNorthOuterWall) {
      addBox(xOuterE - xW, yN - yNorthOuter, zTop - z0, (xW + xOuterE) / 2, (yNorthOuter + yN) / 2, (z0 + zTop) / 2, wallMat);
      addSolid(xW, xOuterE, yNorthOuter, yN, z0, zTop);
    }
    if (buildEastOuterWall) {
      addBox(xOuterE - xInE, yOut - yNorthOuter, zTop - z0, (xInE + xOuterE) / 2, (yNorthOuter + yOut) / 2, (z0 + zTop) / 2, wallMat);
      addSolid(xInE, xOuterE, yNorthOuter, yOut, z0, zTop);
    }

    // 外側南壁 & 入口外扉 (男女ペアマーク)
    if (buildOuterSouthWall) {
      addSouthWallWithDoors(xW, xOuterE, yIn, yOut, z0, zTop, [{ dx0: outerDoorX0, dx1: outerDoorX1, z1: outerDoorZ1 }]);
    }
    addToiletDoor(outerDoorX0, outerDoorX1, (yIn + yOut) / 2, flZ, outerDoorZ1, 'unisex');

    // 前室 (xDivE..xInE, yMidOut..yIn) — 全面大理石タイル床 & 天井
    addBox(xInE - xDivE, yIn - yMidOut, tileThick, (xDivE + xInE) / 2, (yMidOut + yIn) / 2, tileCz, tileMats.unisex);
    addRoomCeiling(xDivE, xInE, yMidOut, yIn, zTop);

    // 左手(-X)仕切り壁 + 女子トイレ扉 (女性マークのみ / 西向き内開き)
    const wDoorY0 = yMidOut + 8;
    const wDoorY1 = yIn - 8;
    addWestWallWithDoor(xDivW, xDivE, yN, yIn, z0, zTop, wDoorY0, wDoorY1, innerDoorZ1);
    addWestDoor((xDivW + xDivE) / 2, wDoorY0, wDoorY1, flZ, innerDoorZ1, 'women');

    // 女子トイレ室内 (xW..xDivW, yN..yIn)
    addBox(xDivW - xW, yIn - yN, tileThick, (xW + xDivW) / 2, (yN + yIn) / 2, tileCz, tileMats.women);
    addToiletUnit((xW + xDivW) / 2, yN, flZ);
    addWashBasin(xW, Math.min(yN + 132, wDoorY0 - 20), flZ, 1);
    addRoomCeiling(xW, xDivW, yN, yIn, zTop);

    // 奥正面(-Y)仕切り壁 + 男子トイレ扉 (男性マークのみ / 北向き内開き)
    const mDoorW = Math.min(108, (xInE - xDivE) - 54);
    const mDoorCx = (outerDoorX0 + outerDoorX1) / 2;
    const mDoorX0 = Math.max(xDivE + 10, Math.min(mDoorCx - mDoorW / 2, xInE - mDoorW - 18));
    const mDoorX1 = mDoorX0 + mDoorW;
    addSouthWallWithDoors(xDivE, xInE, yMidIn, yMidOut, z0, zTop, [{ dx0: mDoorX0, dx1: mDoorX1, z1: innerDoorZ1 }]);
    addToiletDoor(mDoorX0, mDoorX1, (yMidIn + yMidOut) / 2, flZ, innerDoorZ1, 'men');

    // 男子トイレ室内 (xDivE..xInE, yN..yMidIn)
    addBox(xInE - xDivE, yMidIn - yN, tileThick, (xDivE + xInE) / 2, (yN + yMidIn) / 2, tileCz, tileMats.men);
    addToiletUnit(xDivE + Math.min(62, (xInE - xDivE) * 0.34), yN, flZ);
    const menDepth = yMidIn - yN;
    if (menDepth >= 175) {
      addUrinal(xInE, yN + 56, flZ);
      addWashBasin(xInE, yMidIn - 48, flZ, -1);
    } else {
      addUrinal(xInE, (yN + yMidIn) / 2 - 4, flZ);
      // 奥行がコンパクトな階は前室東壁にマホガニー手洗い化粧台を配置してゆとり確保
      addWashBasin(xInE, (yMidOut + yIn) / 2, flZ, -1);
    }
    addRoomCeiling(xDivE, xInE, yN, yMidIn, zTop);
  };

  // --- 1F トイレ (x:-2824..-2473, y:-450..-175, z:-490) ---
  addSplitToiletSuite({
    xW: -2824, xInE: -2473, xOuterE: -2448,
    yN: -450, yIn: -200, yOut: -175,
    z0: GROUND_1F, flZ: GROUND_1F + 4.5, zTop: -5,
    outerDoorX0: -2618, outerDoorX1: -2508, outerDoorZ1: -182,
    xDivW: -2654, xDivE: -2640, yMidIn: -318, yMidOut: -306,
    buildOuterSouthWall: true,
  });

  // --- 2F トイレ (x:-2875..-2475, y:-475..-175, z:60 / 外壁は既存黒壁白壁の開口 -2635..-2515 を活用) ---
  addSplitToiletSuite({
    xW: -2875, xInE: -2475, xOuterE: -2475,
    yN: -475, yIn: -200, yOut: -175,
    z0: FLOOR_2F, flZ: FLOOR_2F + 4.8, zTop: 492,
    outerDoorX0: -2635, outerDoorX1: -2515, outerDoorZ1: 360,
    xDivW: -2674, xDivE: -2660, yMidIn: -324, yMidOut: -312,
    buildOuterSouthWall: false,
  });

  // --- 3F トイレ (x:-2875..-2475, y:-475..-175, z:510 / 床タイルを flZ=517.4 へ上げて茶床ちらつき完全解消) ---
  addSplitToiletSuite({
    xW: -2875, xInE: -2475, xOuterE: -2425,
    yN: -475, yIn: -200, yOut: -175,
    z0: 510, flZ: 517.4, zTop: 990,
    outerDoorX0: -2635, outerDoorX1: -2515, outerDoorZ1: 815,
    xDivW: -2674, xDivE: -2660, yMidIn: -324, yMidOut: -312,
    buildOuterSouthWall: true,
    buildEastOuterWall: true,
    addSlabFloor: true,
    floorEndY: 0,
  });

  // --- 4F トイレ (x:-2875..-2475, y:-475..-175, z:1010 / 右側のミニキッチン・収納棚に合わせて外扉を左へ70シフト) ---
  addSplitToiletSuite({
    xW: -2875, xInE: -2475, xOuterE: -2425,
    yN: -475, yIn: -200, yOut: -175,
    z0: 1010, flZ: 1015.2, zTop: 1490,
    outerDoorX0: -2705, outerDoorX1: -2585, outerDoorZ1: 1315,
    xDivW: -2724, xDivE: -2710, yMidIn: -324, yMidOut: -312,
    buildOuterSouthWall: true,
    buildEastOuterWall: true,
  });

  // --- 5F トイレ (x:-2875..-2350, y:-527..-175, z:1510) ---
  addSplitToiletSuite({
    xW: -2875, xInE: -2350, xOuterE: -2325,
    yN: -527, yIn: -200, yOut: -175,
    z0: 1510, flZ: 1515.2, zTop: 1975,
    outerDoorX0: -2555, outerDoorX1: -2435, outerDoorZ1: 1825,
    xDivW: -2602, xDivE: -2586, yMidIn: -340, yMidOut: -326,
    buildOuterSouthWall: true,
    buildEastOuterWall: true,
    buildNorthOuterWall: true,
    yNorthOuter: -552,
    addSlabFloor: true,
    floorEndY: -175,
  });

  world.add(g);
  return doorDefs;
}

const _signageState = { started: false, images: [], listeners: new Set() };

function subscribeSignageImages(onImage) {
  for (const img of _signageState.images) onImage(img);
  _signageState.listeners.add(onImage);
  if (_signageState.started) return () => _signageState.listeners.delete(onImage);
  _signageState.started = true;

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

  fetchSignageList().then(async (urls) => {
    await new Promise((r) => setTimeout(r, 1200));
    for (const src of urls) {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          _signageState.images.push(img);
          for (const fn of _signageState.listeners) fn(img);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = src;
      });
    }
  });

  return () => _signageState.listeners.delete(onImage);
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

  subscribeSignageImages((img) => {
    loadedImgs.push(img);
    if (loadedImgs.length === 1) showRandom();
  });

  // 黒ベゼル + 縦型液晶画面 (1.5倍ソファ中央 x=-92.5, y=29.4, z=292.5、南向き +Y)
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(75, 1.2, 135),
    new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide })
  );
  bezel.position.set(-92.5, 29.0, 292.5);
  world.add(bezel);

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 126),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  screenMesh.rotation.x = Math.PI / 2;
  screenMesh.position.set(-92.5, 29.8, 292.5);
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

function create2FBridgeSignages(world) {
  // 2F 引き出し室入口の左右壁面(北面 y=650)に設置する大型横型サイネージ2面 (IMG_1474再現)
  // 開口部: x=-2000..-1525 (幅475) / 天井: z=500 / 手すり上端: z=212.5
  const tvW = 320;
  const tvH = 180;
  const tvZ = 380;          // 下端290・上端470 (手すり上端から十分離し、天井下30cmに収める)
  const doorGap = 130;      // 開口端からしっかり離した左右余白
  const centersX = [
    -1525 + doorGap + tvW / 2, // 東側(入口に向かって左) = -1235
    -2000 - doorGap - tvW / 2, // 西側(入口に向かって右) = -2290
  ];

  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x111316,
    roughness: 0.36,
    metalness: 0.38,
    side: THREE.DoubleSide,
  });
  const mountMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.55,
    metalness: 0.5,
  });

  const screens = [];
  const pickables = [];
  const hitToScreen = new Map();

  centersX.forEach((cx, sIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const drawFallback = () => {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#0f2027');
      grad.addColorStop(0.5, '#1d3642');
      grad.addColorStop(1, '#2c5364');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#f28c28';
      ctx.fillRect(72, 175, 16, 190);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 74px sans-serif';
      ctx.fillText('大王製作所', 118, 265);
      ctx.fillStyle = '#d0dce6';
      ctx.font = '30px sans-serif';
      ctx.fillText('DAIO MANUFACTURING', 120, 325);
      tex.needsUpdate = true;
    };
    drawFallback();

    const drawPhoto = (img) => {
      const cw = canvas.width;
      const ch = canvas.height;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;

      // 背景: 全面カバー + 暗めトーンで縦長/正方形写真も横型画面に自然に馴染ませる
      ctx.fillStyle = '#0d1217';
      ctx.fillRect(0, 0, cw, ch);
      const coverScale = Math.max(cw / iw, ch / ih);
      const bw = iw * coverScale;
      const bh = ih * coverScale;
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.drawImage(img, (cw - bw) / 2, (ch - bh) / 2, bw, bh);
      ctx.restore();

      // 前景: 元比率維持で中央配置
      const footerH = 60;
      const padX = 28;
      const padY = 18;
      const availW = cw - padX * 2;
      const availH = ch - footerH - padY * 2;
      const fitScale = Math.min(availW / iw, availH / ih);
      const fw = iw * fitScale;
      const fh = ih * fitScale;
      const fx = (cw - fw) / 2;
      const fy = padY + (availH - fh) / 2;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.58)';
      ctx.shadowBlur = 22;
      ctx.drawImage(img, fx, fy, fw, fh);
      ctx.restore();

      // スリムな下部ブランドバー
      ctx.fillStyle = 'rgba(12, 17, 23, 0.88)';
      ctx.fillRect(0, ch - footerH, cw, footerH);
      ctx.fillStyle = '#f28c28';
      ctx.fillRect(28, ch - footerH + 14, 6, 32);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('大王製作所', 48, ch - footerH + 39);
      ctx.fillStyle = '#c4d0db';
      ctx.font = '18px sans-serif';
      ctx.fillText('DAIO MANUFACTURING  •  GALLERY', 228, ch - footerH + 38);
      tex.needsUpdate = true;
    };

    // 壁掛け金具 (壁面 y=650 に密着)
    const mount = new THREE.Mesh(
      new THREE.BoxGeometry(tvW * 0.56, 1.8, tvH * 0.45),
      mountMat
    );
    mount.position.set(cx, 649.2, tvZ);
    world.add(mount);

    // 黒ベゼル本体
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(tvW, 4.4, tvH),
      bezelMat
    );
    bezel.position.set(cx, 646.8, tvZ);
    world.add(bezel);

    // 液晶表示面 (北向き -Y / 左右反転なしの正位置表示)
    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(tvW - 10, tvH - 10),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    screenMesh.rotation.set(Math.PI / 2, Math.PI, 0);
    screenMesh.position.set(cx, 644.3, tvZ);
    world.add(screenMesh);

    const state = {
      idx: sIdx,
      currentIdx: -1,
      timer: sIdx === 0 ? 0 : 2.5, // 左右の切替タイミングをずらす
      drawPhoto,
      showRandom() {
        const imgs = _signageState.images;
        if (!imgs.length) return;
        const otherIdx = screens[1 - sIdx]?.currentIdx ?? -1;
        let candidates = imgs.map((_, i) => i).filter((i) => i !== state.currentIdx);
        if (candidates.length > 1 && otherIdx >= 0) {
          const withoutOther = candidates.filter((i) => i !== otherIdx);
          if (withoutOther.length) candidates = withoutOther;
        }
        const next = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : 0;
        state.currentIdx = next;
        state.drawPhoto(imgs[next]);
        state.timer = 0;
      },
    };
    screens.push(state);
    pickables.push(screenMesh, bezel);
    hitToScreen.set(screenMesh, state);
    hitToScreen.set(bezel, state);
  });

  subscribeSignageImages(() => {
    const count = _signageState.images.length;
    if (count === 1) {
      screens[0].showRandom();
    } else if (count === 2) {
      if (screens[0].currentIdx < 0) screens[0].showRandom();
      if (screens[1].currentIdx < 0) screens[1].showRandom();
    } else if (count > 2) {
      for (const s of screens) {
        if (s.currentIdx < 0) s.showRandom();
      }
    }
  });

  return {
    pickables,
    onHit(obj) {
      const s = hitToScreen.get(obj);
      if (s) s.showRandom();
    },
    update(dt) {
      if (!_signageState.images.length) return;
      for (const s of screens) {
        s.timer += dt;
        if (s.timer >= 5.0) s.showRandom();
      }
    },
  };
}

const PHOTO_CUBE_IMG = './public/assets/aistudio/IMG_1579_e0144593.jpeg';
const PHOTO_CUBE_FACE_IMG = './public/assets/photo_cube_face.png';
const PHOTO_CUBE_URL = 'https://www.daiomfg.co.jp/products/detail/view/805';
const MINI_CANVAS_IMG = './public/assets/products/mini_canvas.jpg';
const MINI_CANVAS_FACE_IMG = './public/assets/products/mini_canvas_face.jpg';
const MINI_CANVAS_URL = 'https://www.daiomfg.co.jp/products/detail/view/631';
const PU_MIRROR_IMG = './public/assets/products/pu_mirror.jpg';
const PU_MIRROR_FACE_IMG = './public/assets/products/pu_mirror_face.jpg';
const PU_MIRROR_URL = 'https://www.daiomfg.co.jp/products/detail/view/552';
const REWARM_KAIRO_IMG = './public/assets/products/rewarm_kairo.jpg';
const REWARM_KAIRO_LABEL_IMG = './public/assets/products/rewarm_kairo_label.jpg';
const REWARM_KAIRO_SAMPLES_IMG = './public/assets/products/rewarm_kairo_samples.jpg';
const REWARM_KAIRO_URL = 'https://www.daiomfg.co.jp/products/detail/view/77';
const CLASP_555L_IMG = './public/assets/aistudio/IMG_1584_aae97d4a.jpeg';
const CLASP_555L_URL = 'https://www.daiomfg.co.jp/products/detail/view/565';
const PARTS_CATALOG_IMG = './public/assets/catalog/parts_04_cover.jpg';
const PARTS_CATALOG_URL = 'https://www.daiomfg.co.jp/catalog/parts_04/?pNo=1';

function createProductZoomModal({ imageUrl, galleryImages, titleText, productUrl, ariaLabel, buttonText, aspectRatio }) {
  let modal = null;
  const ensureModal = () => {
    if (modal) return modal;
    const overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:55', 'display:none',
      'align-items:center', 'justify-content:center', 'padding:20px',
      'background:rgba(10,14,20,0.78)', 'backdrop-filter:blur(8px)',
      '-webkit-backdrop-filter:blur(8px)', 'pointer-events:auto',
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'position:relative', 'width:min(90vw,460px)', 'max-height:92vh', 'background:#ffffff',
      'border-radius:20px', 'padding:18px 18px 20px',
      'box-shadow:0 24px 64px rgba(0,0,0,0.45)', 'display:flex',
      'flex-direction:column', 'align-items:center', 'gap:12px',
      'box-sizing:border-box',
    ].join(';');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '閉じる');
    closeBtn.style.cssText = [
      'position:absolute', 'top:10px', 'right:12px', 'width:36px', 'height:36px',
      'border:none', 'border-radius:50%', 'background:rgba(20,28,38,0.08)',
      'color:#1f2933', 'font-size:24px', 'line-height:1', 'cursor:pointer',
      'display:flex', 'align-items:center', 'justify-content:center',
      'pointer-events:auto',
    ].join(';');

    const imgWrap = document.createElement('div');
    imgWrap.style.cssText = [
      'width:100%', `aspect-ratio:${aspectRatio || '4/3'}`, 'max-height:66vh', 'border-radius:14px', 'overflow:hidden',
      'background:#f4f4f2', 'display:flex', 'align-items:center',
      'justify-content:center', 'margin-top:8px',
    ].join(';');

    const img = document.createElement('img');
    img.src = (galleryImages && galleryImages[0]?.src) || imageUrl;
    img.alt = titleText;
    img.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;';
    imgWrap.appendChild(img);

    const stop = (ev) => ev.stopPropagation();

    let switcherWrap = null;
    if (Array.isArray(galleryImages) && galleryImages.length > 1) {
      switcherWrap = document.createElement('div');
      switcherWrap.style.cssText = 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;';
      const btns = [];
      const setActive = (idx) => {
        img.src = galleryImages[idx].src;
        btns.forEach((b, j) => {
          const active = j === idx;
          b.style.background = active ? '#1b5fa8' : '#eef1f5';
          b.style.color = active ? '#ffffff' : '#334155';
        });
      };
      galleryImages.forEach((g, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = g.label || `写真 ${idx + 1}`;
        b.style.cssText = [
          'border:none', 'border-radius:999px', 'padding:6px 14px',
          'font:600 12px/1 system-ui,-apple-system,sans-serif',
          'cursor:pointer', 'pointer-events:auto', 'transition:background 0.15s',
        ].join(';');
        b.addEventListener('pointerdown', stop);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); setActive(idx); });
        btns.push(b);
        switcherWrap.appendChild(b);
      });
      setActive(0);
    }

    const title = document.createElement('div');
    title.textContent = titleText;
    title.style.cssText = 'font:700 17px/1.3 system-ui,-apple-system,sans-serif;color:#1b1f24;margin-top:2px;';

    const link = document.createElement('a');
    link.href = productUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', ariaLabel || '商品ページを開く');
    link.style.cssText = [
      'display:inline-flex', 'align-items:center', 'justify-content:center',
      'gap:9px', 'padding:11px 22px', 'border-radius:999px',
      'background:#1b5fa8', 'color:#ffffff', 'text-decoration:none',
      'font:600 14px/1 system-ui,-apple-system,sans-serif',
      'box-shadow:0 6px 18px rgba(27,95,168,0.32)', 'cursor:pointer',
      'pointer-events:auto',
    ].join(';');
    const labelSpan = document.createElement('span');
    labelSpan.textContent = buttonText || '商品ページ';
    link.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>' +
      '<line x1="3" y1="6" x2="21" y2="6"></line>' +
      '<path d="M16 10a4 4 0 0 1-8 0"></path>' +
      '</svg>';
    link.appendChild(labelSpan);
    link.insertAdjacentHTML(
      'beforeend',
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>' +
      '<polyline points="15 3 21 3 21 9"></polyline>' +
      '<line x1="10" y1="14" x2="21" y2="3"></line>' +
      '</svg>'
    );

    card.addEventListener('pointerdown', stop);
    card.addEventListener('click', stop);
    link.addEventListener('pointerdown', stop);
    link.addEventListener('click', stop);

    const hide = () => { overlay.style.display = 'none'; };
    closeBtn.addEventListener('pointerdown', stop);
    closeBtn.addEventListener('click', (ev) => { ev.stopPropagation(); hide(); });
    overlay.addEventListener('pointerdown', (ev) => { if (ev.target === overlay) ev.stopPropagation(); });
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) { ev.stopPropagation(); hide(); } });

    card.appendChild(closeBtn);
    card.appendChild(imgWrap);
    if (switcherWrap) card.appendChild(switcherWrap);
    card.appendChild(title);
    card.appendChild(link);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    modal = { overlay, show: () => { overlay.style.display = 'flex'; }, hide };
    return modal;
  };
  return {
    openModal() {
      try { document.exitPointerLock?.(); } catch {}
      ensureModal().show();
    },
    closeModal() { if (modal) modal.hide(); },
    isModalOpen() { return !!(modal && modal.overlay.style.display === 'flex'); },
  };
}

const COMPANY_TRIP_ALBUM_PHOTOS = [
  './public/assets/album/trip_01.jpg',
  './public/assets/album/trip_02.jpg',
  './public/assets/album/trip_03.jpg',
  './public/assets/album/trip_04.jpg',
  './public/assets/album/trip_05.jpg',
  './public/assets/album/trip_06.jpg',
  './public/assets/album/trip_07.jpg',
  './public/assets/album/trip_08.jpg',
  './public/assets/album/trip_09.jpg',
];

function createPhotoAlbumModal({ photos, titleText }) {
  let modal = null;
  let curIdx = 0;

  const ensureModal = () => {
    if (modal) return modal;
    const overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:56', 'display:none',
      'align-items:center', 'justify-content:center', 'padding:16px',
      'background:rgba(10,14,22,0.84)', 'backdrop-filter:blur(8px)',
      '-webkit-backdrop-filter:blur(8px)', 'pointer-events:auto',
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'position:relative', 'width:min(94vw,840px)', 'max-height:92vh',
      'background:#1a2230', 'border:1px solid rgba(217,181,108,0.42)',
      'border-radius:20px', 'padding:16px 18px 16px',
      'box-shadow:0 26px 70px rgba(0,0,0,0.58)', 'display:flex',
      'flex-direction:column', 'gap:12px', 'box-sizing:border-box', 'color:#f5f2ea',
    ].join(';');

    // ヘッダー (タイトル + ページ番号 + 閉じる)
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;';
    const titleWrap = document.createElement('div');
    titleWrap.style.cssText = 'display:flex;align-items:baseline;gap:10px;min-width:0;';
    const title = document.createElement('div');
    title.textContent = titleText || '社員旅行アルバム';
    title.style.cssText = 'font:700 18px/1.3 system-ui,-apple-system,sans-serif;color:#f6e4ba;white-space:nowrap;';
    const counter = document.createElement('div');
    counter.style.cssText = 'font:600 13px/1 system-ui,-apple-system,sans-serif;color:#b8c4d4;';
    titleWrap.append(title, counter);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', '閉じる');
    closeBtn.style.cssText = [
      'width:36px', 'height:36px', 'flex:0 0 36px', 'border:none', 'border-radius:50%',
      'background:rgba(255,255,255,0.12)', 'color:#ffffff', 'font-size:24px',
      'line-height:1', 'cursor:pointer', 'display:flex', 'align-items:center',
      'justify-content:center', 'pointer-events:auto',
    ].join(';');
    header.append(titleWrap, closeBtn);

    // メイン写真エリア + 前へ/次へボタン
    const stage = document.createElement('div');
    stage.style.cssText = [
      'position:relative', 'width:100%', 'height:min(58vh,500px)', 'border-radius:14px',
      'overflow:hidden', 'background:#0e131b', 'display:flex',
      'align-items:center', 'justify-content:center', 'user-select:none',
    ].join(';');

    const img = document.createElement('img');
    img.alt = titleText || '社員旅行アルバム';
    img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;display:block;pointer-events:none;';
    stage.appendChild(img);

    const mkNavBtn = (label, side) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-label', side === 'left' ? '前の写真' : '次の写真');
      b.style.cssText = [
        'position:absolute', 'top:50%', 'transform:translateY(-50%)',
        side === 'left' ? 'left:10px' : 'right:10px',
        'width:44px', 'height:44px', 'border:1px solid rgba(255,255,255,0.28)',
        'border-radius:50%', 'background:rgba(16,22,32,0.72)', 'color:#ffffff',
        'font-size:20px', 'line-height:1', 'cursor:pointer', 'display:flex',
        'align-items:center', 'justify-content:center', 'pointer-events:auto',
      ].join(';');
      return b;
    };
    const prevBtn = mkNavBtn('◀', 'left');
    const nextBtn = mkNavBtn('▶', 'right');
    stage.append(prevBtn, nextBtn);

    // 下部サムネイル一覧 (9枚)
    const strip = document.createElement('div');
    strip.style.cssText = [
      'display:flex', 'gap:8px', 'overflow-x:auto', 'padding:4px 2px 2px',
      'justify-content:flex-start', 'align-items:center',
    ].join(';');
    const thumbBtns = [];

    const renderPage = (idx) => {
      if (!photos.length) return;
      curIdx = ((idx % photos.length) + photos.length) % photos.length;
      img.src = photos[curIdx];
      counter.textContent = `${curIdx + 1} / ${photos.length}`;
      thumbBtns.forEach((tb, i) => {
        const active = i === curIdx;
        tb.style.borderColor = active ? '#e2bc6b' : 'rgba(255,255,255,0.18)';
        tb.style.opacity = active ? '1' : '0.62';
        tb.style.transform = active ? 'scale(1.04)' : 'scale(1)';
        if (active && tb.scrollIntoView) tb.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });
    };

    const stop = (ev) => ev.stopPropagation();
    photos.forEach((src, i) => {
      const tb = document.createElement('button');
      tb.type = 'button';
      tb.setAttribute('aria-label', `${i + 1}枚目の写真`);
      tb.style.cssText = [
        'flex:0 0 auto', 'width:72px', 'height:52px', 'padding:0',
        'border:2px solid rgba(255,255,255,0.18)', 'border-radius:8px',
        'overflow:hidden', 'background:#0e131b', 'cursor:pointer',
        'transition:opacity .15s,transform .15s,border-color .15s',
        'pointer-events:auto',
      ].join(';');
      const ti = document.createElement('img');
      ti.src = src;
      ti.alt = `写真 ${i + 1}`;
      ti.loading = 'lazy';
      ti.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;';
      tb.appendChild(ti);
      tb.addEventListener('pointerdown', stop);
      tb.addEventListener('click', (ev) => { ev.stopPropagation(); renderPage(i); });
      strip.appendChild(tb);
      thumbBtns.push(tb);
    });

    // スワイプでページめくり (iPad / スマホ対応)
    let swipeX0 = null;
    stage.addEventListener('touchstart', (ev) => {
      ev.stopPropagation();
      if (ev.changedTouches && ev.changedTouches.length) swipeX0 = ev.changedTouches[0].clientX;
    }, { passive: true });
    stage.addEventListener('touchend', (ev) => {
      ev.stopPropagation();
      if (swipeX0 !== null && ev.changedTouches && ev.changedTouches.length) {
        const dx = ev.changedTouches[0].clientX - swipeX0;
        if (Math.abs(dx) > 40) renderPage(curIdx + (dx < 0 ? 1 : -1));
      }
      swipeX0 = null;
    }, { passive: true });

    const hide = () => { overlay.style.display = 'none'; };
    card.addEventListener('pointerdown', stop);
    card.addEventListener('click', stop);
    prevBtn.addEventListener('pointerdown', stop);
    prevBtn.addEventListener('click', (ev) => { ev.stopPropagation(); renderPage(curIdx - 1); });
    nextBtn.addEventListener('pointerdown', stop);
    nextBtn.addEventListener('click', (ev) => { ev.stopPropagation(); renderPage(curIdx + 1); });
    closeBtn.addEventListener('pointerdown', stop);
    closeBtn.addEventListener('click', (ev) => { ev.stopPropagation(); hide(); });
    overlay.addEventListener('pointerdown', (ev) => { if (ev.target === overlay) ev.stopPropagation(); });
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) { ev.stopPropagation(); hide(); } });

    card.append(header, stage, strip);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    modal = {
      overlay,
      show: (startIdx = 0) => {
        renderPage(startIdx);
        overlay.style.display = 'flex';
      },
      hide,
      step: (delta) => renderPage(curIdx + delta),
    };
    return modal;
  };

  return {
    openModal(startIdx = 0) {
      try { document.exitPointerLock?.(); } catch {}
      ensureModal().show(startIdx);
    },
    closeModal() { if (modal) modal.hide(); },
    stepPage(delta) { if (modal && modal.overlay.style.display === 'flex') modal.step(delta); },
    isModalOpen() { return !!(modal && modal.overlay.style.display === 'flex'); },
  };
}

function createShowroomPhotoCubes(world, modelInsts) {
  const pickables = [];

  // 各展示商品の拡大モーダル (タップで写真拡大 + 公式商品ページリンク、背景/×/Escで閉じる)
  const modals = {
    photoCube: createProductZoomModal({
      imageUrl: PHOTO_CUBE_IMG,
      titleText: 'アクリルフォトキューブ',
      productUrl: PHOTO_CUBE_URL,
      ariaLabel: 'アクリルフォトキューブの商品ページを開く',
    }),
    miniCanvas: createProductZoomModal({
      imageUrl: MINI_CANVAS_IMG,
      titleText: 'ミニキャンバス',
      productUrl: MINI_CANVAS_URL,
      ariaLabel: 'ミニキャンバスの商品ページを開く',
    }),
    puMirror: createProductZoomModal({
      imageUrl: PU_MIRROR_IMG,
      titleText: 'PU（合皮）コンパクトミラー',
      productUrl: PU_MIRROR_URL,
      ariaLabel: 'PUコンパクトミラーの商品ページを開く',
    }),
    rewarmKairo: createProductZoomModal({
      imageUrl: REWARM_KAIRO_IMG,
      galleryImages: [
        { src: REWARM_KAIRO_IMG, label: '展示品（ピンク）' },
        { src: REWARM_KAIRO_SAMPLES_IMG, label: 'カラー例' },
      ],
      titleText: 'リウォームカイロ（リサイクルカイロ）',
      productUrl: REWARM_KAIRO_URL,
      ariaLabel: 'リウォームカイロの商品ページを開く',
    }),
  };

  const openModal = (key = 'photoCube') => {
    const m = modals[key] || modals.photoCube;
    m.openModal();
  };
  const onHit = (obj) => {
    openModal(obj?.userData?.showroomProduct || 'photoCube');
  };
  const closeModal = () => {
    for (const m of Object.values(modals)) m.closeModal();
  };
  const isModalOpen = () => Object.values(modals).some((m) => m.isModalOpen());

  const texLoader = new THREE.TextureLoader();
  const loadSRGB = (url) => {
    const t = texLoader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  // ショールーム入口すぐ左の黒壁面・透明ガラス6段棚の4段目(目線の高さ中段)に配置
  // スケール基準: ミニ額縁(実寸高さ6cm) = 22.0 GD → 1cm = 3.667 GD → 実寸10cm = 36.7 GD (段間38.4GDに綺麗に収まるexact 10:6比率)
  const shelfTopZ = 102 + 3 * 40 + 0.8; // 222.8 (4段目ガラス上面)
  const GD_PER_CM = 22.0 / 6.0; // 3.6667 GD/cm
  const SIZE_6CM = 6 * GD_PER_CM;   // 22.0 GD
  const SIZE_10CM = 10 * GD_PER_CM; // 36.67 GD

  // =========================================================================
  // 1) アクリルフォトキューブ（ミニ額縁: 高さ6cm = 22.0 GD） x=272
  // =========================================================================
  {
    const photoTex = loadSRGB(PHOTO_CUBE_FACE_IMG);
    const acrylicEdgeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf4fc,
      transparent: true,
      opacity: 0.45,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.9,
    });
    const photoMat = new THREE.MeshStandardMaterial({
      map: photoTex,
      roughness: 0.18,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const cubeW = SIZE_6CM;
    const cubeH = SIZE_6CM;
    const cubeD = cubeW * (20 / 90);

    const grp = new THREE.Group();
    grp.position.set(272, -446.8 + 19, shelfTopZ + 0.05);

    const body = new THREE.Mesh(new THREE.BoxGeometry(cubeW, cubeD, cubeH), acrylicEdgeMat);
    body.position.z = cubeH / 2;
    grp.add(body);

    const imgFront = new THREE.Mesh(new THREE.PlaneGeometry(cubeW, cubeH), photoMat);
    imgFront.rotation.x = Math.PI / 2;
    imgFront.position.set(0, cubeD / 2 + 0.05, cubeH / 2);
    grp.add(imgFront);

    const imgBack = new THREE.Mesh(new THREE.PlaneGeometry(cubeW, cubeH), photoMat);
    imgBack.rotation.set(Math.PI / 2, Math.PI, 0);
    imgBack.position.set(0, -(cubeD / 2 + 0.05), cubeH / 2);
    grp.add(imgBack);

    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cubeW * 1.4, Math.max(cubeD * 2.4, 14), cubeH * 1.4),
      hitMat
    );
    hitMesh.position.z = cubeH / 2;
    hitMesh.userData.photoCube = true;
    hitMesh.userData.showroomProduct = 'photoCube';
    grp.add(hitMesh);
    pickables.push(hitMesh);

    world.add(grp);
  }

  // =========================================================================
  // 2) ミニキャンバス（イーゼル込み高さ10cm = 36.7 GD） x=330
  // =========================================================================
  {
    const canvasFaceTex = loadSRGB(MINI_CANVAS_FACE_IMG);
    const canvasSideMat = new THREE.MeshStandardMaterial({
      color: 0xebe8e1,
      roughness: 0.9,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    const canvasFaceMat = new THREE.MeshStandardMaterial({
      map: canvasFaceTex,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const pineWoodMat = new THREE.MeshStandardMaterial({
      color: 0xd8b982,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const pineWoodEndMat = new THREE.MeshStandardMaterial({
      color: 0xc29e63,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const grp = new THREE.Group();
    grp.position.set(330, -446.8 + 18.2, shelfTopZ + 0.05);
    grp.rotation.z = -0.10; // 見やすいわずかな展示角度

    // キャンバス本体: 松枠に張った縦長ミニキャンバス (W21.0 × H29.6 × 厚さ4.2 GD) を20°後傾
    const tilt = 20 * Math.PI / 180;
    const cW = 21.0;
    const cH = 29.6;
    const cD = 4.2;

    // 木製ミニイーゼル (3脚Aフレーム + 横受けバー)
    const easel = new THREE.Group();
    // 前脚2本 (下端 z=0, y=+6.2 から上端 z=31.0, y=-5.1 へ)
    const frontLegLen = 33.0;
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, frontLegLen), pineWoodMat);
      leg.position.set(side * 4.5, 0.7, frontLegLen * 0.47);
      leg.rotation.x = tilt;
      leg.rotation.y = side * 0.13; // 上に向かって窄まるA型
      easel.add(leg);
    }
    // キャンバスの乗る水平受け桟 (ledge)
    const ledgeZ = 7.4;
    const ledgeY = 4.5;
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(cW + 0.8, 3.6, 2.4), pineWoodMat);
    ledge.position.set(0, ledgeY, ledgeZ);
    ledge.rotation.x = tilt;
    easel.add(ledge);
    // 受け桟の小口木目アクセント
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.5, 2.3), pineWoodEndMat);
      cap.position.set(side * ((cW + 0.8) / 2 + 0.05), ledgeY, ledgeZ);
      cap.rotation.x = tilt;
      easel.add(cap);
    }
    // 上部の縦木つなぎブロック + 後脚 (下端 z=0, y=-11.5)
    const rearLeg = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.1, 31.0), pineWoodMat);
    rearLeg.position.set(0, -8.2, 14.8);
    rearLeg.rotation.x = -0.25;
    easel.add(rearLeg);
    grp.add(easel);

    // キャンバス本体グループ (受け桟の上に乗せて 20° 後傾 → 全高 ≈ 36.7 GD = 10cm)
    const canvasPivot = new THREE.Group();
    canvasPivot.position.set(0, ledgeY - 0.1, ledgeZ + 1.15);
    canvasPivot.rotation.x = tilt;

    const cBody = new THREE.Mesh(new THREE.BoxGeometry(cW, cD, cH), canvasSideMat);
    cBody.position.set(0, -cD / 2 + 1.6, cH / 2);
    canvasPivot.add(cBody);

    // 表面イラスト (GD_TO_THREEで上下正立・左右正位置)
    const cFront = new THREE.Mesh(new THREE.PlaneGeometry(cW - 0.15, cH - 0.15), canvasFaceMat);
    cFront.rotation.x = Math.PI / 2;
    cFront.position.set(0, 1.6 + 0.08, cH / 2);
    canvasPivot.add(cFront);

    grp.add(canvasPivot);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(cW + 10, 22, SIZE_10CM + 4), hitMat);
    hitMesh.position.set(0, 0, SIZE_10CM / 2);
    hitMesh.userData.showroomProduct = 'miniCanvas';
    grp.add(hitMesh);
    pickables.push(hitMesh);

    world.add(grp);
  }

  // =========================================================================
  // 3) PU（合皮）コンパクトミラー（長辺10cm = 36.7 GD） x=392
  // =========================================================================
  {
    const mirrorFaceTex = loadSRGB(PU_MIRROR_FACE_IMG);
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce2e8,
      metalness: 0.92,
      roughness: 0.11,
      side: THREE.DoubleSide,
    });
    const mirrorGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2f8,
      metalness: 0.95,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      side: THREE.DoubleSide,
    });
    const puWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf1f1f3,
      roughness: 0.62,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const puPrintMat = new THREE.MeshStandardMaterial({
      map: mirrorFaceTex,
      roughness: 0.56,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const mkRoundRect = (w, h, r) => {
      const s = new THREE.Shape();
      const hw = w / 2, hh = h / 2;
      s.moveTo(-hw + r, -hh);
      s.lineTo(hw - r, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + r);
      s.lineTo(hw, hh - r);
      s.quadraticCurveTo(hw, hh, hw - r, hh);
      s.lineTo(-hw + r, hh);
      s.quadraticCurveTo(-hw, hh, -hw, hh - r);
      s.lineTo(-hw, -hh + r);
      s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      return s;
    };

    const mL = SIZE_10CM;                 // 長辺 10cm = 36.67 GD (X方向)
    const mW = SIZE_10CM * (62 / 86);     // 短辺 62:86 モナカ角型 = 26.44 GD (Y方向)
    const mR = 3.2;                       // 角丸R
    const baseT = 2.0;
    const lidT = 1.9;

    const grp = new THREE.Group();
    grp.position.set(392, -446.8 + 17.6, shelfTopZ + 0.1);
    grp.rotation.z = -0.10; // photo-2 の自然な置き角度

    // 下側: クロームメッキ本体トレー + 鏡面
    const baseGeo = new THREE.ExtrudeGeometry(mkRoundRect(mL, mW, mR), {
      depth: baseT,
      bevelEnabled: true,
      bevelThickness: 0.35,
      bevelSize: 0.35,
      bevelSegments: 3,
      curveSegments: 10,
    });
    const baseTray = new THREE.Mesh(baseGeo, chromeMat);
    baseTray.position.z = 0.35;
    grp.add(baseTray);

    // 内側ミラー (少し内側に収まった光沢鏡)
    const mirrorGeo = new THREE.ShapeGeometry(mkRoundRect(mL - 4.4, mW - 4.4, 1.8), 8);
    const mirrorGlass = new THREE.Mesh(mirrorGeo, mirrorGlassMat);
    mirrorGlass.position.z = baseT + 0.72;
    grp.add(mirrorGlass);

    // 左端ヒンジ金具
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, mW * 0.62, 12), chromeMat);
    hinge.position.set(-mL / 2 - 0.15, 0, baseT + 0.75);
    grp.add(hinge);

    // 上側フタ: 左短辺ヒンジを中心に約19°開いて展示 (右側からクローム鏡が覗く photo-2 再現)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(-mL / 2, 0, baseT + 0.85);
    lidPivot.rotation.y = -0.33; // 右端(+X)を上(+Z)へ約19°持ち上げ

    // フタ裏クローム鏡面 + 白PUレザー外装
    const lidInner = new THREE.Mesh(
      new THREE.ExtrudeGeometry(mkRoundRect(mL - 0.6, mW - 0.6, mR - 0.2), {
        depth: 0.65,
        bevelEnabled: false,
        curveSegments: 8,
      }),
      chromeMat
    );
    lidInner.position.set(mL / 2, 0, 0);
    lidPivot.add(lidInner);

    const lidMirror = new THREE.Mesh(mirrorGeo, mirrorGlassMat);
    lidMirror.position.set(mL / 2, 0, -0.04);
    lidPivot.add(lidMirror);

    const lidPu = new THREE.Mesh(
      new THREE.ExtrudeGeometry(mkRoundRect(mL, mW, mR), {
        depth: lidT,
        bevelEnabled: true,
        bevelThickness: 0.4,
        bevelSize: 0.4,
        bevelSegments: 3,
        curveSegments: 10,
      }),
      puWhiteMat
    );
    lidPu.position.set(mL / 2, 0, 0.65);
    lidPivot.add(lidPu);

    // 上面PUレザーのフルカラー印刷 (photo-2と同じ向き: ヒンジ側(-X)がイラスト上部、右開き側(+X)がYU YOKOYAMAロゴ)
    const lidArt = new THREE.Mesh(new THREE.PlaneGeometry(mW - 2.2, mL - 2.4), puPrintMat);
    lidArt.rotation.set(Math.PI, 0, Math.PI / 2);
    lidArt.position.set(mL / 2, 0, 0.65 + lidT + 0.44);
    lidPivot.add(lidArt);

    grp.add(lidPivot);

    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(mL + 8, mW + 8, 22), hitMat);
    hitMesh.position.set(0, 0, 10);
    hitMesh.userData.showroomProduct = 'puMirror';
    grp.add(hitMesh);
    pickables.push(hitMesh);

    world.add(grp);
  }

  // =========================================================================
  // 4) リウォームカイロ（直径10cm = 36.7 GD） x=456
  // =========================================================================
  {
    const kairoLabelTex = loadSRGB(REWARM_KAIRO_LABEL_IMG);
    const kairoStandMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef6fc,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pvcRimMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd2e8,
      transparent: true,
      opacity: 0.44,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gelPinkMat = new THREE.MeshPhysicalMaterial({
      color: 0xff0d84,
      emissive: 0x5c002c,
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0.80,
      roughness: 0.09,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      side: THREE.DoubleSide,
    });
    const clickerMetalMat = new THREE.MeshStandardMaterial({
      color: 0xd0d6dc,
      metalness: 0.92,
      roughness: 0.22,
      side: THREE.DoubleSide,
    });
    const kairoLabelMat = new THREE.MeshStandardMaterial({
      map: kairoLabelTex,
      roughness: 0.42,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const kR = SIZE_10CM / 2; // 半径 18.33 GD (直径 36.67 GD = 10cm)
    const kTilt = 32 * Math.PI / 180; // 垂直から32°後傾 (水平から58°) → 棚奥行34GDと段高38.4GDに綺麗に収まり正面からよく見える

    const grp = new THREE.Group();
    grp.position.set(456, -446.8 + 18.0, shelfTopZ + 0.05);
    grp.rotation.z = 0.08;

    // 透明アクリル展示スタンド (底板 + 背面支え + 前ストッパー)
    const standBase = new THREE.Mesh(new THREE.BoxGeometry(16, 16, 0.9), kairoStandMat);
    standBase.position.set(0, -1.0, 0.45);
    grp.add(standBase);
    const standBack = new THREE.Mesh(new THREE.BoxGeometry(12, 1.0, 18), kairoStandMat);
    standBack.position.set(0, -4.5, 9.2);
    standBack.rotation.x = kTilt;
    grp.add(standBack);
    const standLip = new THREE.Mesh(new THREE.BoxGeometry(14, 1.1, 3.0), kairoStandMat);
    standLip.position.set(0, 6.2, 1.5);
    grp.add(standLip);

    // カイロ本体ピボット (スタンド上端から斜め立て掛け)
    const kPivot = new THREE.Group();
    kPivot.position.set(0, 5.2 - kR * Math.sin(kTilt), 1.3 + kR * Math.cos(kTilt));
    kPivot.rotation.x = kTilt;

    // 透明PVC溶着外縁フランジ (直径 36.67 GD)
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(kR, kR, 0.65, 48), pvcRimMat);
    kPivot.add(flange);

    // 溶着シームリング
    const seamRing = new THREE.Mesh(new THREE.TorusGeometry(kR * 0.935, 0.28, 10, 48), pvcRimMat);
    seamRing.rotation.x = Math.PI / 2;
    kPivot.add(seamRing);

    // ふっくらドーム状の半透明ネオンピンクゲル本体 (厚さ ~5.8 GD)
    const gelPillow = new THREE.Mesh(new THREE.SphereGeometry(kR * 0.93, 40, 22), gelPinkMat);
    gelPillow.scale.set(1, 0.175, 1);
    kPivot.add(gelPillow);

    // 内部のステンレス金属ボタン (左下にうっすら透けて見える photo-3 / photo-4 再現)
    const clicker = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.55, 24), clickerMetalMat);
    clicker.position.set(-5.6, 0.35, -5.8);
    kPivot.add(clicker);

    // 中央の薄ピンク背景イラストプリント (YU YOKOYAMA)
    const lblPlane = new THREE.Mesh(new THREE.PlaneGeometry(18.6, 15.4), kairoLabelMat);
    lblPlane.rotation.x = Math.PI / 2;
    lblPlane.position.set(0.4, kR * 0.93 * 0.175 + 0.14, 0.8);
    kPivot.add(lblPlane);

    grp.add(kPivot);

    const kHeight = 1.4 + SIZE_10CM * Math.cos(kTilt);
    const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(SIZE_10CM + 6, 24, kHeight + 6), hitMat);
    hitMesh.position.set(0, 0, kHeight / 2);
    hitMesh.userData.showroomProduct = 'rewarmKairo';
    grp.add(hitMesh);
    pickables.push(hitMesh);

    world.add(grp);
  }

  return { pickables, onHit, openModal, closeModal, isModalOpen };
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

  // 壁・床・螺旋階段はアセット画像に頼らず純Three.jsプロシージャルテクスチャで再現
  function resolveProcPath(inst, face) {
    if (inst.name === 'wood') return 'proc:woodwall';
    if (inst.name === 'ロビー') return 'proc:entrancetile';
    if (inst.name === '外壁') return 'proc:extbrick';
    if (inst.name === 'Floor') return 'proc:carpet';
    if (inst.name === '赤床') return 'proc:redcarpet';
    if (inst.name === '大理石') {
      const isMainFloor = inst.z <= -480 && (inst.d || 0) <= 15;
      return isMainFloor ? 'proc:marblefloor' : 'proc:blackmarble';
    }
    return (inst.faces && inst.faces[face]) || '';
  }

  function texInfo(path) {
    if (!path) return null;
    if (path === 'proc:carpet') return { w: 150, h: 150 }; // 市松1枚 = 75×75 GD (約50cm実寸スケール)
    if (path === 'proc:carpet4f') return { w: 420, h: 420 }; // 4F斜め織りタイル (4×4周期、1枚約148GD)
    if (path === 'proc:redcarpet') return { w: 150, h: 150 }; // 赤系市松タイル1枚 = 75×75 GD
    if (path === 'proc:extbrick') return { w: 260, h: 260 }; // 外壁ALCブロック (1個 = 130×65 GD)
    if (path === 'proc:entrancetile') return { w: 170, h: 170 }; // 屋外エントランス正方形タイル (1枚 = 85×85 GD)
    if (path === 'proc:marblefloor') return { w: 300, h: 300 }; // 2×2大判黒大理石タイル (1枚約150 GD)
    if (path === 'proc:blackmarble') return { w: 220, h: 220 }; // 階段踏面・蹴上に合う白脈黒大理石
    if (path === 'proc:woodwall') return { w: 260, h: 420 }; // 茶色の縦線木目パネル壁
    if (path.startsWith('proc:')) return { w: 256, h: 256 };
    const e = texMap.get(path);
    return e ? { w: e.w, h: e.h } : null;
  }

  const matCache = new Map();
  function getMat(inst, face) {
    const path = resolveProcPath(inst, face);
    const isGlass = inst.name === 'ガラス' || inst.name === '自動ドア' || inst.name === '窓';
    const isFloor = inst.name === 'Floor' || inst.name === '赤床' || inst.name === '屋根' || inst.name === 'ロビー' || inst.name === '大理石';
    const isWall = inst.name === '黒壁白壁' || inst.name === 'wood';
    const isMarble = path === 'proc:marblefloor' || path === 'proc:blackmarble';
    const isWood = inst.name === 'wood';
    const floorTag = inst.name === '屋根' ? `|z${Math.floor(inst.z / 500)}` : '';
    const is2FCeilBack = inst.name === '屋根' && inst.z >= 495 && inst.z < 550 && face === 'back';
    const is3FCeilBack = inst.name === '屋根' && inst.z >= 995 && inst.z < 1050 && face === 'back';
    const is4FCeilBack = inst.name === '屋根' && inst.z >= 1495 && inst.z < 1550 && face === 'back';
    const key = `${inst.name}|${path}|${inst.tint}|${inst.materialType}|${isGlass ? 1 : 0}${floorTag}${is2FCeilBack ? '|ceil2f' : is3FCeilBack ? '|ceil3f' : is4FCeilBack ? '|ceil4f' : ''}`;
    if (matCache.has(key)) return matCache.get(key);

    const color = parseTint(inst.tint);
    let map = (is2FCeilBack || is3FCeilBack || is4FCeilBack) ? null : getTex(path);

    if (!map && inst.name === 'Floor') map = getTex('proc:carpet');
    if (!map && inst.name === '赤床') map = getTex('proc:redcarpet');
    if (!map && inst.name === 'ロビー') map = getTex('proc:entrancetile');
    if (!map && inst.name === '外壁') map = getTex('proc:extbrick');
    if (!map && inst.name === 'wood') map = getTex('proc:woodwall');
    if (!map && inst.name === '大理石') {
      map = getTex(inst.z <= -480 && (inst.d || 0) <= 15 ? 'proc:marblefloor' : 'proc:blackmarble');
    }
    if (is2FCeilBack) {
      color.setHex(0x0b0c0e);
    } else if (is3FCeilBack) {
      color.setHex(0xebeae4);
    } else if (is4FCeilBack) {
      color.setHex(0x163554);
    } else if (!map && isFloor && inst.name === '屋根') {
      if (inst.z >= 500) color.setHex(inst.z >= 1500 ? 0x2f435a : inst.z >= 1000 ? 0x3b5848 : 0x2e3034);
      else color.setHex(0x8a8f94);
    }
    if (!map && inst.name === '黒壁白壁') {
      color.setHex(inst.z < -200 ? 0xeeece5 : 0xdcded8);
    }
    if (inst.name === 'エレベーター床') color.setHex(0x55565c);

    const opts = {
      color,
      side: THREE.DoubleSide,
    };
    if (map) opts.map = map;
    if (is4FCeilBack) {
      opts.emissive = new THREE.Color(0x122c4a);
      opts.emissiveIntensity = 0.56;
    }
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
            roughness: isGlass
              ? 0.15
              : isMarble
                ? (path === 'proc:marblefloor' ? 0.14 : 0.18)
                : isWood
                  ? 0.56
                  : is2FCeilBack
                    ? 0.96
                    : isDarkCeil
                      ? 0.94
                      : 0.82,
            metalness: isGlass ? 0.1 : isMarble ? 0.16 : isWood ? 0.05 : is2FCeilBack ? 0.02 : 0.04,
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

  // エレベーター昇降路 (かご: x:-612..-135, y:-436..-61) の開口・干渉回避境界
  const SHAFT_X0 = -616;
  const SHAFT_X1 = -132;
  const SHAFT_Y0 = -438;
  const SHAFT_Y1 = -56;
  const pushWithShaftCutout = (it) => {
    if (Math.abs((it.angle || 0) % 360) !== 0) {
      staticCubes.push(it);
      return;
    }
    const x0 = it.x, x1 = it.x + it.w, y0 = it.y, y1 = it.y + it.h;
    if (x1 <= SHAFT_X0 || x0 >= SHAFT_X1 || y1 <= SHAFT_Y0 || y0 >= SHAFT_Y1) {
      staticCubes.push(it);
      return;
    }
    const cx0 = Math.max(x0, SHAFT_X0), cx1 = Math.min(x1, SHAFT_X1);
    const cy0 = Math.max(y0, SHAFT_Y0), cy1 = Math.min(y1, SHAFT_Y1);
    // 最大4枚の非重複矩形に分割して昇降路を完全に開口する
    if (cy0 - y0 > 0.5) staticCubes.push({ ...it, x: x0, y: y0, w: x1 - x0, h: cy0 - y0 });
    if (y1 - cy1 > 0.5) staticCubes.push({ ...it, x: x0, y: cy1, w: x1 - x0, h: y1 - cy1 });
    if (cx0 - x0 > 0.5 && cy1 - cy0 > 0.5) staticCubes.push({ ...it, x: x0, y: cy0, w: cx0 - x0, h: cy1 - cy0 });
    if (x1 - cx1 > 0.5 && cy1 - cy0 > 0.5) staticCubes.push({ ...it, x: cx1, y: cy0, w: x1 - cx1, h: cy1 - cy0 });
  };

  for (const raw of sceneData.instances || []) {
    const inst = { ...raw, faces: { ...(raw.faces || {}) }, visible: { ...(raw.visible || {}) } };
    const n = inst.name;
    // 静的な「エレベーター床」と旧「トイレ」板、2FでZファイティングする旧「外壁正面」(idx:144)は置換済みのため除外
    if (n === 'Camera' || n === 'gallery' || n === 'エレベーター床' || n === 'トイレ' || n === '外壁正面') continue;
    // 2F ショールーム南壁ガラス6段棚の2段目付近に突き出ている不要な薄い水平板(屋根 z:242..247)を除外
    if (n === '屋根' && inst.z >= 238 && inst.z <= 252 && inst.d <= 10 && inst.x >= 550 && inst.x <= 620) continue;

    // エレベーター昇降路前面 (y1=-61) に食い込む黒壁白壁を廊下側 (y=-54) へ退避
    if (
      n === '黒壁白壁' &&
      Math.abs((inst.angle || 0) % 180) === 0 &&
      inst.x < SHAFT_X1 &&
      inst.x + inst.w > SHAFT_X0 &&
      inst.y >= -80 &&
      inst.y < -54 &&
      inst.y + inst.h > -54
    ) {
      inst.h = inst.y + inst.h - (-54);
      inst.y = -54;
    }
    // 2F〜5F 扉左横(内側から見て左=+X側)の壁端を乗り場枠(jR: -275..-261)との共面回避・昇降路前面退避のため移動
    if (
      n === '黒壁白壁' &&
      Math.abs((inst.angle || 0) % 180) === 0 &&
      inst.z >= 0 &&
      Math.abs(inst.x - (-275)) < 1 &&
      inst.y >= -80 &&
      inst.y <= -50
    ) {
      if (inst.y < -54 && inst.y + inst.h > -54) {
        inst.h = inst.y + inst.h - (-54);
        inst.y = -54;
      }
      inst.w = inst.x + inst.w - (-262);
      inst.x = -262;
    }
    // 2F〜5F 廊下から見て左端の白壁(-850..-527)の隙間を詰め、狭めたエレベーター枠(evOuterL=-489)に隙間なく接続
    if (
      n === '黒壁白壁' &&
      Math.abs((inst.angle || 0) % 180) === 0 &&
      inst.z >= 0 &&
      Math.abs(inst.x - (-850)) < 2 &&
      Math.abs(inst.x + inst.w - (-527)) < 2 &&
      inst.y >= -60 &&
      inst.y <= -50
    ) {
      inst.w = -488 - inst.x;
    }
    // 2F 扉上部の白壁(header: -475..-250, z:400..500)の左端を -488 まで延長し、下端も +43GD 引き上げて(z:443..500)開扉時に白い壁が見えないようにする
    if (
      n === '黒壁白壁' &&
      Math.abs((inst.angle || 0) % 180) === 0 &&
      inst.z >= 390 &&
      inst.z <= 410 &&
      Math.abs(inst.x - (-475)) < 2 &&
      inst.y >= -60 &&
      inst.y <= -50
    ) {
      inst.w = inst.x + inst.w - (-488);
      inst.x = -488;
      inst.z = 443;
      inst.d = 57;
    }
    // エレベーター昇降路西側 (x0=-612) に食い込む縦壁・ドアを x=-613 以西へ退避
    if (
      (n === '黒壁白壁' || n === 'ドア') &&
      Math.abs((inst.angle || 0) % 180) === 90
    ) {
      const ab = instanceAABB(inst);
      if (
        ab.maxx > -613 &&
        ab.minx < -610 &&
        ab.maxy > SHAFT_Y0 - 15 &&
        ab.miny < SHAFT_Y1
      ) {
        const newThick = Math.max(2, -613 - ab.minx);
        const newCx = ab.minx + newThick / 2;
        inst.h = newThick;
        inst.x = newCx - inst.w / 2;
      }
    }

    // 大王ロゴは bakeCubes だと上下反転＆背景黒塗りになるためスキップし、直後に透過Planeで正立配置
    if (n === '大王ロゴ' && inst.kind === 'cube') continue;
    // 1F 廊下南側(左側)の欠損壁(z=-500..-495で高さ5しかない箇所)を天井まで復旧
    if (
      n === '黒壁白壁' &&
      inst.z <= -480 &&
      (inst.d || 0) <= 15 &&
      inst.x <= -3600 &&
      inst.y >= 640 &&
      inst.y <= 660
    ) {
      inst.d = 500;
    }

    // 1F 廊下奥の白い扉(x=-2904..-2889, y=317..479, 上端 z=-182)の上部垂れ壁が z=-150 からで32px空いていた隙間を埋める
    if (
      n === '黒壁白壁' &&
      inst.z >= -160 &&
      inst.z <= -140 &&
      (inst.d || 0) >= 140 &&
      (inst.d || 0) <= 160
    ) {
      const ab = instanceAABB(inst);
      if (ab.minx <= -2910 && ab.maxx >= -2880 && ab.miny <= 325 && ab.maxy >= 470) {
        const topZ = inst.z + inst.d;
        inst.z = -182;
        inst.d = topZ - (-182);
      }
    }

    // 3F 階段室東ドア上部の垂れ壁 ([1631] z:810..950, x:-2930..-2880) を隣接壁([6] x:-2926..-2876)と完全面一・同色で天井 z=1000 まで延長
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.z - 810) < 5 &&
      (inst.d || 0) >= 130 &&
      (inst.d || 0) <= 150
    ) {
      const ab = instanceAABB(inst);
      if (ab.minx <= -2920 && ab.maxx >= -2890 && ab.miny <= 30 && ab.maxy >= 180) {
        inst.angle = 0;
        inst.x = -2926;
        inst.w = 50;
        inst.y = 29.5;
        inst.h = 155.5;
        inst.z = 810;
        inst.d = 190;
      }
    }

    // 2F床(Floor)に市松タイルカーペットの繰り返しUVを有効化
    if (n === 'Floor' && !inst.faces.front) {
      inst.faces.front = 'proc:carpet';
    }
    // main.js.patch: 3F/5F屋根上面にウォールナット木目、4F床(z=1000)は青系斜めカーペット、2F天井下面(z=500)は真っ黒、3F天井下面(z=1000)は白、4F天井下面(z=1500)は深い青を有効化
    if (n === '屋根' && inst.z >= 500) {
      inst.faces.front = (inst.z >= 995 && inst.z < 1050) ? 'proc:carpet4f' : 'proc:walnut';
      if (inst.z >= 495 && inst.z < 550) {
        inst.visible = { ...(inst.visible || {}), back: true };
        inst.faces.back = '';
      } else if (inst.z >= 995 && inst.z < 1050) {
        inst.visible = { ...(inst.visible || {}), back: true };
        inst.faces.back = '';
      } else if (inst.z >= 1495 && inst.z < 1550) {
        inst.visible = { ...(inst.visible || {}), back: true };
        inst.faces.back = '';
      }
    }

    // 1F エレベーター前の壁を開口 (x: -488..-262) して狭めた枠(-489..-261)に隙間なく接続 (高さ+45GD: -490+385=-105)
    // ※昇降路退避処理で inst.y が -75 → -54 に移動済みの可能性があるため -50 で判定する
    if (
      n === '黒壁白壁' &&
      inst.z <= -480 &&
      inst.z + inst.d >= -100 &&
      inst.x < -488 &&
      inst.x + inst.w > -262 &&
      inst.y <= -50 &&
      inst.y + inst.h >= -50
    ) {
      const leftW = -488 - inst.x;
      const rightX = -262;
      const rightW = inst.x + inst.w - rightX;
      if (leftW > 2) staticCubes.push({ ...inst, w: leftW });
      if (rightW > 2) staticCubes.push({ ...inst, x: rightX, w: rightW });
      staticCubes.push({ ...inst, x: -488, w: 226, z: -105, d: 105 });
      continue;
    }

    // 2F エレベーター上部たれ壁 (x:-475, w:225, z:400, d:100) を +45GD (z:445, d:55) に引き上げ
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.x - (-475)) < 5 &&
      inst.y >= -80 &&
      inst.y <= -45 &&
      Math.abs(inst.z - 400) < 5 &&
      inst.w >= 215 &&
      inst.d >= 95
    ) {
      staticCubes.push({ ...inst, z: 445, d: 55 });
      continue;
    }

    // 2F トイレ南壁 (x:-2875..-2475, y:-200..-175, z:0..500) に実扉用開口部 (x:-2635..-2515, z:60..360) を確保
    if (
      n === '黒壁白壁' &&
      Math.abs((inst.angle || 0) % 180) === 0 &&
      inst.z >= -5 &&
      inst.z <= 5 &&
      Math.abs(inst.x - (-2875)) < 2 &&
      Math.abs(inst.y - (-200)) < 2 &&
      inst.w >= 390
    ) {
      staticCubes.push({ ...inst, x: -2875, w: 240 });
      staticCubes.push({ ...inst, x: -2515, w: 40 });
      staticCubes.push({ ...inst, x: -2635, w: 120, z: 360, d: 140 });
      continue;
    }

    // 3F 西側廊下南壁の段差解消: 既存 黒壁白壁 (x:-3525..-2000, y:650..750, z:0..1500) の 3F 廊下区間 (x:-2875..-2000, z:500..1000) を撤去し y=758 の面一白壁へ揃える
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.x - (-3525)) < 2 &&
      Math.abs(inst.y - 650) < 2 &&
      Math.abs(inst.z - 0) < 2 &&
      inst.w >= 1520 &&
      inst.d >= 1490
    ) {
      staticCubes.push({ ...inst, z: 0, d: 500 });                         // 2F (変更なし)
      staticCubes.push({ ...inst, z: 1000, d: 500 });                      // 4F (変更なし)
      staticCubes.push({ ...inst, x: -3525, w: 650, z: 500, d: 500 });     // 3F 西階段側 (-3525..-2875) のみ維持
      continue;
    }

    // 4F 東側横スライドガラス扉 (x=165..345, y=650..750, z=1000..1372) の開口切り抜き (1F〜3Fは一切変更なし)
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.x - 100) < 2 &&
      Math.abs(inst.y - 650) < 2 &&
      Math.abs(inst.z - 0) < 2 &&
      inst.w >= 2190 &&
      inst.d >= 1490
    ) {
      staticCubes.push({ ...inst, z: 0, d: 1000 });                              // 2F〜3F (変更なし)
      staticCubes.push({ ...inst, x: 100, w: 65, z: 1000, d: 500 });             // 4F 扉西袖壁 (100..165)
      staticCubes.push({ ...inst, x: 345, w: 1955, z: 1000, d: 500 });           // 4F 扉東側壁 (345..2300)
      staticCubes.push({ ...inst, x: 165, w: 180, z: 1372, d: 128 });            // 4F 扉上垂れ壁 (z=1372..1500)
      continue;
    }
    // 4F 南側木目壁 (x=103..1320, y=750..800) を4Fのみ撤去 (1F〜3Fは維持)
    if (
      n === 'wood' &&
      Math.abs(inst.x - 103) < 2 &&
      Math.abs(inst.y - 750) < 2 &&
      Math.abs(inst.z - (-500)) < 2 &&
      inst.w >= 1210 &&
      inst.d >= 1990
    ) {
      staticCubes.push({ ...inst, z: -500, d: 1500 });                           // 1F〜3F (変更なし)
      continue;
    }
    // 4F 中央柱東面の木目壁 (x=-717..-709, y=821..1139, angle=90) を4Fのみ撤去 (2F〜3Fは維持)
    if (
      n === 'wood' &&
      Math.abs(inst.x - (-872)) < 5 &&
      Math.abs(inst.y - 976) < 5 &&
      Math.abs((inst.angle || 0) - 90) < 2 &&
      Math.abs(inst.z - 0) < 2 &&
      inst.d >= 1490
    ) {
      staticCubes.push({ ...inst, z: 0, d: 1000 });                              // 2F〜3F (変更なし)
      continue;
    }
    // 4F 中央柱の白壁 (x=-835..-717, y=831..1137) も4Fのみ撤去 (3Fは維持)
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.x - (-835)) < 5 &&
      Math.abs(inst.y - 831) < 5 &&
      Math.abs(inst.z - 500) < 5 &&
      inst.d >= 950
    ) {
      staticCubes.push({ ...inst, z: 500, d: 500 });                             // 3F のみ維持
      continue;
    }
    // 4F 南東側の木目壁 (x=1277..1349, y=716..1442, angle=90) を4Fのみ撤去し、背後の白壁 (x=1311..1461) を露出 (2F〜3Fは木目維持)
    if (
      n === 'wood' &&
      Math.abs(inst.x - 950) < 5 &&
      Math.abs(inst.y - 1043) < 5 &&
      Math.abs((inst.angle || 0) - 90) < 2 &&
      Math.abs(inst.z - 0) < 2 &&
      inst.d >= 1490
    ) {
      staticCubes.push({ ...inst, z: 0, d: 1000 });                              // 2F〜3F のみ木目維持
      continue;
    }

    // (4F南西の旧ベランダ開口処理は撤去: 正面南東側へ移設)
    // 4F南東の三角ベランダに飛び出す茶色いwood板 (x:1302..1320, y:2325..2611, z:0..1500) を3F天井でカット & 緩やか傾斜南壁内へ収める
    if (
      n === 'wood' &&
      Math.abs((inst.angle || 0) - 90) < 2 &&
      Math.abs(inst.x - 1168) < 10 &&
      Math.abs(inst.y - 2459) < 10 &&
      inst.z + inst.d > 1005
    ) {
      staticCubes.push({ ...inst, angle: 0, x: 1302, w: 18, y: 2325, h: 166, z: 0, d: 500 });   // 2F y:2325..2491
      staticCubes.push({ ...inst, angle: 0, x: 1302, w: 18, y: 2325, h: 197, z: 500, d: 500 }); // 3F y:2325..2522
      continue;
    }

    // 5F 巨大矩形床 (x:-3573..1425, y:676..2552, z:1500..1510) は4F三角ベランダ上に被るためスキップし、
    // 下のポリゴン床（赤線外形・斜めカット）で正確に作り直す (IMG_1543 準拠)
    if (
      n === '屋根' &&
      Math.abs(inst.x - (-3573)) < 15 &&
      Math.abs(inst.y - 676) < 15 &&
      inst.z >= 1495 &&
      inst.z <= 1515
    ) {
      continue;
    }

    // === 4F 床スラブ (z=1000) の重複を完全解消し Z-fighting ちらつきをゼロ化 (エレベーター昇降路は pushWithShaftCutout で開口維持) ===
    // 1) 東翼スラブ (x:-75..2198, y:-734..701, d:13) → 中央スラブ(x:-927..1324)と重複しない x:1324..2198, y:-548..701, d:10 へ統一
    if (n === '屋根' && Math.abs(inst.x - (-75)) < 10 && Math.abs(inst.y - (-734)) < 10 && Math.abs(inst.z - 1000) < 5) {
      pushWithShaftCutout({ ...inst, x: 1324, w: 874, y: -548, h: 1249, d: 10 });
      continue;
    }
    // 2) 中央スラブ (x:-927..1324, y:-673..814) → 北端 y=-548・南端 y=724 で南スラブと面一突合せ (昇降路は開口)
    if (n === '屋根' && Math.abs(inst.x - (-927)) < 10 && Math.abs(inst.y - (-673)) < 10 && Math.abs(inst.z - 1000) < 5) {
      pushWithShaftCutout({ ...inst, y: -548, h: 1272, d: 10 });
      continue;
    }
    // 3) 西スラブ (x:-2913..-860, y:-577..968) → 東端 x=-927・南端 y=724 で中央＆南スラブと面一突合せ
    if (n === '屋根' && Math.abs(inst.x - (-2913)) < 10 && Math.abs(inst.y - (-577)) < 10 && Math.abs(inst.z - 1000) < 5) {
      pushWithShaftCutout({ ...inst, w: 1986, h: 1301, d: 10 });
      continue;
    }
    // 4) 中央重複小スラブ (x:-489..458, y:-57..908) → 上記スラブで100%カバー済みのため除外してちらつき防止
    if (n === '屋根' && Math.abs(inst.x - (-489)) < 10 && Math.abs(inst.y - (-57)) < 10 && Math.abs(inst.z - 1000) < 5) {
      continue;
    }
    // 2) 1F東翼の黒大理石床 (x:1350..2450, y:-588..700, z:-500) の東・北飛び出しを x<=2300, y>=-550 で止める (IMG_1598 緑丸下)
    if (n === '大理石' && Math.abs(inst.x - 1350) < 10 && Math.abs(inst.y - (-588)) < 10 && inst.z <= -490) {
      staticCubes.push({ ...inst, y: -550, w: 950, h: 1250 });
      continue;
    }
    // 3) 北壁 (黒壁白壁 x:-3675..2325, y:-550..-450, z:-500..1000) の東飛び出し(クリーム色縦棒)を x=2300 で止める (IMG_1598 紫丸)
    if (n === '黒壁白壁' && Math.abs(inst.x - (-3675)) < 10 && Math.abs(inst.y - (-550)) < 10 && inst.w >= 5990) {
      staticCubes.push({ ...inst, w: 5975 });
      continue;
    }
    // 4) 1F東壁 (黒壁白壁 x:2226..2351, y:-600..675, z:-500..0, angle:90) を 2F〜4F と面一 (x:2226..2300) へ引っ込め、東窓 (y:-315..-105, z:-410..-90) を開口
    if (n === '黒壁白壁' && Math.abs(inst.x - 1651) < 10 && Math.abs(inst.y - (-25)) < 10 && Math.abs((inst.angle || 0) - 90) < 3 && inst.z < -400) {
      const base1E = { ...inst, angle: 0, x: 2226, w: 74 };
      staticCubes.push({ ...base1E, y: -552, h: 237, z: -500, d: 500 }); // 北側 -552..-315
      staticCubes.push({ ...base1E, y: -105, h: 780, z: -500, d: 500 }); // 南側 -105..675
      staticCubes.push({ ...base1E, y: -315, h: 210, z: -500, d: 90 });  // 窓下 -500..-410
      staticCubes.push({ ...base1E, y: -315, h: 210, z: -90, d: 90 });   // 窓上 -90..0
      continue;
    }
    // 5) 2F東壁 (黒壁白壁 x:2175..2300, y:-475..750, z:0..500, angle:90) に東窓 (y:-315..-105, z:90..410) を開口
    if (n === '黒壁白壁' && Math.abs(inst.x - 1625) < 10 && Math.abs(inst.y - 75) < 10 && Math.abs((inst.angle || 0) - 90) < 3 && Math.abs(inst.z) < 5) {
      const base2E = { ...inst, angle: 0, x: 2175, w: 125 };
      staticCubes.push({ ...base2E, y: -552, h: 237, z: 0, d: 500 });   // 北側 -552..-315
      staticCubes.push({ ...base2E, y: -105, h: 855, z: 0, d: 500 });   // 南側 -105..750
      staticCubes.push({ ...base2E, y: -315, h: 210, z: 0, d: 90 });    // 窓下 0..90
      staticCubes.push({ ...base2E, y: -315, h: 210, z: 410, d: 90 });  // 窓上 410..500
      continue;
    }
    // 6) 3F〜4F東壁 (黒壁白壁 x:2178..2278, y:-559..635, z:500..1500) に 3F/4F東窓 (y:-315..-105, z:590..910 / 1090..1410) を開口
    if (n === '黒壁白壁' && Math.abs(inst.x - 2178) < 10 && Math.abs(inst.y - (-559)) < 10 && Math.abs(inst.z - 500) < 5 && inst.d >= 950) {
      const base34E = { ...inst, x: 2178, w: 100 };
      staticCubes.push({ ...base34E, y: -552, h: 237, z: 500, d: 1000 }); // 北側 -552..-315
      staticCubes.push({ ...base34E, y: -105, h: 740, z: 500, d: 1000 }); // 南側 -105..635
      staticCubes.push({ ...base34E, y: -315, h: 210, z: 500, d: 90 });   // 3F窓下 500..590
      staticCubes.push({ ...base34E, y: -315, h: 210, z: 910, d: 180 });  // 3F上〜4F下 910..1090
      staticCubes.push({ ...base34E, y: -315, h: 210, z: 1410, d: 90 });  // 4F窓上 1410..1500
      continue;
    }

    // 3F 南側吹き抜けwood壁 (x:-748..1409, y:2529..2579, z:500..1000) は緩やか傾斜した南壁グループ(外側白・内側木目)へ統合するためスキップ
    if (
      n === 'wood' &&
      Math.abs(inst.angle || 0) < 2 &&
      Math.abs(inst.x - (-748)) < 10 &&
      Math.abs(inst.y - 2529) < 10 &&
      Math.abs(inst.z - 500) < 5 &&
      inst.w >= 2100 &&
      inst.d >= 490
    ) {
      continue;
    }

    // === 南面1F〜3F全体（辺ごと）を上部 y=2558 → 下部 y=2465 へ緩やかに内側傾斜 & 室内側白壁を木目へ統一 ===
    // 1) 左翼2F〜4F白壁 (x:-3700..-325, y:2550..2750, z:0..1500):
    //    2F〜3F (z:0..1000) は車庫・2F/3F外観として x:-3700..-875 (y:2550..2750) を維持し、
    //    4F (z:1000..1500) も3F外壁と完全面一の y=2750 (x:-3649..-875) に揃えて斜め壁角(-875,2750)と接続
    if (
      n === '黒壁白壁' &&
      Math.abs(inst.x - (-3700)) < 10 &&
      Math.abs(inst.y - 2550) < 10 &&
      inst.w >= 3300 &&
      inst.d >= 1450
    ) {
      staticCubes.push({ ...inst, x: -3700, w: 2825, z: 0, d: 1000 });                          // 2F〜3F 左翼 -3700..-875 (y:2550..2750)
      staticCubes.push({ ...inst, angle: 0, x: -3649, w: 2774, y: 2726, h: 24, z: 1000, d: 500 }); // 4F 南外壁 -3649..-875 (y:2726..2750, 3Fと面一)
      staticCubes.push({ ...inst, angle: 0, x: -3649, w: 76, y: 2550, h: 200, z: 1000, d: 500 });  // 4F 西端接続壁 (-3649..-3573, y:2550..2750)
      continue;
    }
    // 1b) 左翼2F床 (idx:15 x:-3500..-875, y:700..2625, z:0..50) の東端を白返し壁(x=-874.5)の内側 x=-876 で止める
    if (n === 'Floor' && Math.abs(inst.x - (-3500)) < 10 && Math.abs(inst.y - 700) < 10 && inst.w >= 2620) {
      staticCubes.push({ ...inst, w: 2624 });
      continue;
    }
    // 2) 2F水平白梁 (idx:85) はスキップし、2F水平木目帯 (idx:129) を傾斜南壁内 (y:2465..2491, z:0..50) へ収める
    if (n === '黒壁白壁' && Math.abs(inst.x - (-325)) < 10 && Math.abs(inst.y - 2550) < 10 && inst.w >= 1700 && inst.d <= 60) {
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-904)) < 10 && Math.abs(inst.y - 2525) < 10 && inst.w >= 2300 && inst.d >= 90) {
      staticCubes.push({ ...inst, x: -875, w: 2335, y: 2465, h: 26, z: 0, d: 50 }); // -875..1460, y:2465..2491, z:0..50
      continue;
    }
    // 3) 旧1F/2F南東白壁・木目板 (idx:87, 83, 127, 128) は傾斜南壁グループ(外側白・内側木目)へ統合
    if (n === '黒壁白壁' && Math.abs(inst.x - 1000) < 10 && Math.abs(inst.y - 2575) < 10 && inst.z < -400) {
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - 975) < 10 && Math.abs(inst.y - 2595) < 10) {
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - 950) < 10 && Math.abs(inst.y - 2550) < 10 && inst.h >= 40) {
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-825)) < 10 && Math.abs(inst.y - 2545) < 10 && inst.w >= 490) {
      continue;
    }
    // 4) 東南角 縦柱・エントランス脇壁・横梁・木目板を傾斜南壁内へ収め、1F〜3F室内側の白壁をすべて木目茶色(wood)へ統一
    if (n === '黒壁白壁' && Math.abs(inst.x - 1144) < 10 && Math.abs(inst.y - 2473) < 10 && Math.abs((inst.angle || 0) - 271) < 3) {
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1291, w: 171, y: 2321, h: 140, z: -500, d: 500 }); // 1F y:2321..2461
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - 1148) < 10 && Math.abs(inst.y - 2443) < 10 && Math.abs((inst.angle || 0) - 270) < 3) {
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1276, w: 186, y: 2315, h: 176, z: 0, d: 500 });   // 2F y:2315..2491
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1276, w: 186, y: 2315, h: 207, z: 500, d: 500 }); // 3F y:2315..2522
      continue;
    }
    // 1F・2F〜3F エントランス東側右脇の白壁(idx:89, 57)の室内側を木目茶色へ統一（外側は白外装パネル維持、4Fは白壁維持）
    if (n === '黒壁白壁' && Math.abs(inst.x - 1013) < 10 && Math.abs(inst.y - 963) < 10 && Math.abs((inst.angle || 0) - 270) < 3 && inst.z < -400) {
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1300.5, w: 150, y: 675.5, h: 725, z: -500, d: 500 });
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - 1023) < 10 && Math.abs(inst.y - 987) < 10 && Math.abs((inst.angle || 0) - 270) < 3 && inst.d >= 1450) {
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1311, w: 150, y: 699, h: 726, z: 0, d: 1000 });
      staticCubes.push({ ...inst, angle: 0, x: 1311, w: 150, y: 699, h: 726, z: 1000, d: 500 });
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - 363) < 10 && Math.abs(inst.y - 1513) < 10 && Math.abs((inst.angle || 0) - 270) < 3) {
      staticCubes.push({ ...inst, name: 'wood', angle: 0, x: 1225.5, w: 236.5, y: 650.5, h: 1840.5, z: 0, d: 50 }); // 2F東木目梁 y:650.5..2491
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - 302) < 10 && Math.abs(inst.y - 1631) < 10 && Math.abs((inst.angle || 0) - 90) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: 1214.5, w: 247.5, y: 718.5, h: 1803.5, z: 500, d: 50 }); // 3F東木目梁 y:718.5..2522
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - 1100) < 10 && Math.abs(inst.y - 2425) < 10 && Math.abs((inst.angle || 0) - 90) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: 1245.5, w: 10, y: 2279.5, h: 181.5, z: -500, d: 500 }); // 1F y:2279.5..2461
      staticCubes.push({ ...inst, angle: 0, x: 1245.5, w: 10, y: 2279.5, h: 211.5, z: 0, d: 500 });    // 2F y:2279.5..2491
      continue;
    }
    // 5) 左側仕切り柱 (黒壁白壁 x:-937/-1872/-835 / wood x:-859/-1120/-1085) の南端を各階の傾斜南壁内に収める
    if (n === '黒壁白壁' && Math.abs(inst.x - (-937)) < 10 && Math.abs(inst.y - 2463) < 10 && Math.abs((inst.angle || 0) - 270) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: -874, w: 150, y: 2400, h: 91, z: 0, d: 500 }); // 2F y:2400..2491
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - (-1872)) < 10 && Math.abs(inst.y - 1675) < 10 && Math.abs((inst.angle || 0) - 270) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: -872, w: 150, y: 675, h: 1786, z: -500, d: 550 }); // 1F車庫/ロビー間仕切り壁 y:675..2461
      continue;
    }
    if (n === '黒壁白壁' && Math.abs(inst.x - (-835)) < 10 && Math.abs(inst.y - 2095) < 10 && Math.abs(inst.z - 500) < 5 && inst.d >= 950) {
      staticCubes.push({ ...inst, h: 427, z: 500, d: 500 });  // 3Fのみ維持 (4Fの窓右横の不要柱は撤去)
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-837)) < 10 && Math.abs(inst.y - 2193) < 10 && Math.abs((inst.angle || 0) - 90) < 3 && Math.abs(inst.z - 500) < 5 && inst.d >= 950) {
      staticCubes.push({ ...inst, z: 500, d: 500 });          // 3Fのみ維持 (4Fの柱付属木目板も撤去)
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-859)) < 10 && Math.abs(inst.y - 2458) < 10 && Math.abs((inst.angle || 0) - 90) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: -718, w: 7, y: 2317, h: 144, z: -500, d: 500 }); // 1F y:2317..2461
      staticCubes.push({ ...inst, angle: 0, x: -718, w: 7, y: 2317, h: 174, z: 0, d: 500 });    // 2F y:2317..2491
      staticCubes.push({ ...inst, angle: 0, x: -718, w: 7, y: 2317, h: 205, z: 500, d: 500 });  // 3F y:2317..2522
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-1120)) < 10 && Math.abs(inst.y - 2170) < 10 && Math.abs((inst.angle || 0) - 90) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: -762.5, w: 49, y: 1812.5, h: 648.5, z: -500, d: 524.5 }); // 1F y:1812.5..2461 / z:-500..24.5 (踊り場大理石下面まで接続)
      continue;
    }
    if (n === 'wood' && Math.abs(inst.x - (-1085)) < 10 && Math.abs(inst.y - 2239) < 10 && Math.abs((inst.angle || 0) - 90) < 3) {
      staticCubes.push({ ...inst, angle: 0, x: -997.5, w: 175, y: 2151.5, h: 309.5, z: -500, d: 25 }); // 1F y:2151.5..2461
      continue;
    }
    // 6) 旧1F・2F 内側垂直ガラス (x:-325/320, y:2580) は緩やか傾斜した南壁の3段ガラス窓へ統合するためスキップ
    if (n === 'ガラス' && Math.abs(inst.y - 2580) < 10 && (Math.abs(inst.x - (-325)) < 10 || Math.abs(inst.x - 320) < 10)) {
      continue;
    }
    // 7) 1F→2F 螺旋階段（下段カーブ段 + 踊り場スラブ）を北へ -170 ずらし、2F踊り場(y=1850..2575)を y=2480 で止めて傾斜ガラスからの飛び出しを解消
    if (n === '大理石' && Math.abs((inst.d || 0) - 25) <= 2) {
      const cxM = inst.x + inst.w / 2;
      const cyM = inst.y + inst.h / 2;
      // 下段カーブ段 (w=350, h=130..190, z=-480..-20)
      if (Math.abs((inst.w || 0) - 350) <= 5 && inst.h >= 130 && inst.h <= 190 && inst.z >= -480 && inst.z <= -20 && cxM > -300 && cxM < 500 && cyM > 1500 && cyM < 2600) {
        staticCubes.push({ ...inst, y: inst.y - 170 });
        continue;
      }
      // 踊り場カーブスラブ (idx:176 z=-50 / idx:182 z=-25 / idx:163 z=0)
      if (inst.z >= -55 && inst.z <= 5 && inst.x >= -700 && inst.x <= -550 && inst.y >= 1850 && inst.y <= 2250 && (inst.w >= 700 || inst.h >= 700)) {
        staticCubes.push({ ...inst, y: inst.y - 170 });
        continue;
      }
      // 2Fストレート踊り場 (idx:115 x:-725, y:1850, z:25, w:350, h:725) → 南端を y=2480 に短縮
      if (Math.abs(inst.x - (-725)) < 10 && Math.abs(inst.y - 1850) < 10 && Math.abs(inst.z - 25) < 5 && inst.h >= 700) {
        staticCubes.push({ ...inst, h: 630 });
        continue;
      }
    }
    // 8) 1F 大理石床 (y:-675..2775) & 3F/4Fスラブ & 2F壁2 の飛び出しを各階の傾斜南壁内で止める
    if (n === '大理石' && Math.abs(inst.x - (-900)) < 10 && Math.abs(inst.y - (-675)) < 10 && inst.h >= 3400) {
      staticCubes.push({ ...inst, w: 2232, h: 3139 }); // -900..1332, y:-675..2464 (傾斜南壁 y=2465 内 & ロビータイル x=1333 と隣接)
      continue;
    }
    // エントランス石タイル床 (idx:136 ロビー: y=750..2850) が南側道路 (y>=2700) へ飛び出さないよう y=2700 で止める
    if (n === 'ロビー' && Math.abs(inst.x - 1333) < 10 && Math.abs(inst.y - 750) < 10 && inst.h >= 2000) {
      staticCubes.push({ ...inst, h: 1950 }); // y:750..2700
      continue;
    }
    if (n === '壁2' && Math.abs(inst.x - (-3675)) < 10 && Math.abs(inst.y - 2300) < 10 && inst.w >= 2820) {
      staticCubes.push({ ...inst, w: 2800, h: 448 }); // x:-3675..-875, y:2300..2748 (南外壁 y=2750 からの飛び出し解消)
      continue;
    }
    // 1F南西角の飛び出し壁 (idx:79 x:-3725..-3325, y:2575..2775) を y=2750 面一に揃える
    if (n === '黒壁白壁' && Math.abs(inst.x - (-3725)) < 10 && Math.abs(inst.y - 2575) < 10 && inst.h >= 195 && inst.z < -400) {
      staticCubes.push({ ...inst, h: 175 });
      continue;
    }
    // 東レンガ壁 (x=2302.4) から東へ飛び出す2F中間スラブ (idx:1642 x:587..2326) を x=2300 で止める
    if (n === '屋根' && Math.abs(inst.x - 587) < 10 && Math.abs(inst.y - 571) < 10 && inst.w >= 1730) {
      staticCubes.push({ ...inst, w: 1713 });
      continue;
    }
    if (n === '屋根' && Math.abs(inst.x - (-3642)) < 10 && Math.abs(inst.y - 676) < 10 && Math.abs(inst.z - 500) < 5) {
      staticCubes.push({ ...inst, w: 2767 }); // -3642..-875
      staticCubes.push({ ...inst, x: -875, w: 143, h: 1846 }); // -875..-732 は 3F y=2522 まで
      continue;
    }
    if (n === '屋根' && Math.abs(inst.x - (-3657)) < 10 && Math.abs(inst.y - 724) < 10 && Math.abs(inst.z - 1000) < 5) {
      staticCubes.push({ ...inst, h: 1830 }); // y=724..2554
      continue;
    }

    if (n === '商品棚') {
      // 写真(IMG_1477/1478/1481/1482/1580/1581/1582/612321930)に合わせ印刷札ラベルを割り当て
      const a = inst.angle || 0;
      const col = Math.abs(Math.round(inst.x / 60));
      const row = Math.round((inst.z - 60) / 30);
      const h = (col * 17 + row * 31 + Math.abs(Math.round(inst.y / 50)) * 7) % 10;
      const claspBluePool = [0, 4, 5, 11, 12, 13, 14, 15];
      const grayPool = [16, 17];
      const orangePool = [1, 6, 24];
      const pinkPool = [18, 19, 20];
      const yellowPool = [21, 22, 23];
      const blackPool = [7, 8, 9];
      const pick = (pool) => pool[(row + col * 2 + Math.abs(Math.round(inst.y / 60))) % pool.length];

      // 入口正面・目線の高さの指定引き出し = 555L (IMG_1582 赤丸 / 内部にIMG_1584商品袋入り)
      if (a === 0 && Math.abs(inst.x - (-1780)) < 10 && Math.abs(inst.y - 1250) < 10 && Math.abs(inst.z - 210) < 10) {
        inst.variant = 10;
        inst.productKey = '555L';
      } else if (inst.z <= 65) {
        inst.variant = 3; // 最下段は無地クラフト面板
      } else if (inst.z <= 95 && inst.y >= 1200 && inst.y <= 1400 && inst.x >= -2050 && inst.x <= -1400 && h < 7) {
        inst.variant = 3; // 中央手前の下2段目も一部無地パネル (IMG_1477)
      } else if (a === 270 && inst.y >= 940 && inst.y <= 1500) {
        // デスク右横の東壁棚 (IMG_1580 右端: 黒ラベル)
        inst.variant = h === 0 ? 2 : pick(blackPool);
      } else if (a === 0 && inst.y >= 1240 && inst.y <= 1265) {
        // 第1通路南側 = 入口正面の青・グレー金属ナスカン棚 (IMG_1582)
        if (inst.x >= -1960 && inst.x <= -1540) {
          // 555L周囲をIMG_1582の実物列構成(青＋グレー)で再現
          if (Math.abs(inst.x - (-1780)) < 10) {
            inst.variant = inst.z >= 240 ? 11 : 10; // 上段555M / 下段系555L表記
          } else if (Math.abs(inst.x - (-1835)) < 10 || Math.abs(inst.x - (-1895)) < 10) {
            inst.variant = 12; // 777 CF / 883 885
          } else if (Math.abs(inst.x - (-1660)) < 10) {
            inst.variant = 16; // グレー札 KR-20 KR-25
          } else if (Math.abs(inst.x - (-1600)) < 10) {
            inst.variant = 13; // BRHS-444
          } else if (Math.abs(inst.x - (-1545)) < 10) {
            inst.variant = 14; // DF-1 / DF-2
          } else {
            inst.variant = inst.z <= 150 ? 17 : 15; // アミナス / S-1/8mm
          }
        } else if (col % 4 === 2) {
          inst.variant = h === 0 ? 2 : pick(grayPool);
        } else {
          inst.variant = h === 0 ? 2 : pick(claspBluePool);
        }
      } else if (a === 180 && inst.y >= 1350 && inst.y <= 1480) {
        // 第2通路北側 (360°写真 612321930 左側: オレンジ札・ピンク札のスマホケース/リング系)
        inst.variant = h === 0 ? 2 : ((col + row) % 2 === 0 ? pick(orangePool) : pick(pinkPool));
      } else if (a === 0 && inst.y >= 1820 && inst.y <= 1940) {
        // 第2通路南側 (360°写真 612321930 右側: 黄色札のD環・二重リング・丸リング)
        inst.variant = h === 0 ? 2 : pick(yellowPool);
      } else if (a === 180 && inst.y >= 1920 && inst.y <= 2060) {
        // 第3通路北側: ピンク札・オレンジ札
        inst.variant = h === 0 ? 2 : ((col + row) % 3 === 0 ? pick(orangePool) : pick(pinkPool));
      } else if (a === 0 && inst.y >= 2430 && inst.y <= 2560) {
        // 第3通路南側: 黄色札・青札・グレー札
        inst.variant = h === 0 ? 2 : (col % 3 === 0 ? pick(yellowPool) : col % 3 === 1 ? pick(claspBluePool) : pick(grayPool));
      } else if (a === 180 && inst.y <= 880) {
        // 第1通路北側: 青・グレー札＋西側にオレンジ混在
        inst.variant = (inst.x <= -2650 && h < 6) ? pick(orangePool) : (h === 0 ? 2 : col % 4 === 0 ? pick(grayPool) : pick(claspBluePool));
      } else {
        inst.variant = h === 0 ? 2 : pick(claspBluePool);
      }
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
      // 5F 西側階段東ドアを左(+Y側 y:57..220 -> y:330..493)へ移設
      if (n === 'ドア' && inst.z >= 1490 && inst.x < -2850 && Math.abs(inst.y - 135) < 20) {
        inst.y += 273;
      }
      // 西側階段室(x < -2800, z >= 0)の2F〜4F重複ドアデータを1枚に整理
      if (n === 'ドア' && inst.z >= 0) {
        const abD = instanceAABB(inst);
        if (abD.minx < -2800) {
          const dup = swingDoorInsts.some((d) => {
            if (d.name !== 'ドア') return false;
            const o = instanceAABB(d);
            return o.minx < -2800 && Math.abs(o.z0 - abD.z0) < 30 && Math.abs(o.cy - abD.cy) < 40;
          });
          if (dup) continue;
        }
      }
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
      // 昇降路を貫通する 2F〜5F の床・天井スラブおよび 1F 大理石を開口して移動時の床貫通と床チラツキを防止
      if (
        (n === '屋根' && inst.z >= 0) ||
        (n === 'Floor' && inst.z >= 0) ||
        (n === '大理石' && inst.z <= -480 && inst.z + inst.d >= -500)
      ) {
        pushWithShaftCutout(inst);
      } else {
        staticCubes.push(inst);
      }
    }
  }

  for (const p of props) staticCubes.push(p);

  // 1F 廊下左壁(駐車場側 y=650..750) の開口部 x=-2485..-2310 に白い鋼製ドア＋周囲壁補完 (IMG_0336)
  const make1FWall = (x, y, z, w, h, d) => ({
    kind: 'cube',
    name: '黒壁白壁',
    x,
    y,
    z,
    w,
    h,
    d,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: '', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });
  // 駐車場扉の両脇・上枠壁（他は全て壁で連続接続）
  staticCubes.push(make1FWall(-2485, 650, -500, 10, 100, 500));
  staticCubes.push(make1FWall(-2315, 650, -500, 5, 100, 500));
  staticCubes.push(make1FWall(-2485, 650, -182, 175, 100, 182));
  swingDoorInsts.push({
    kind: 'cube',
    name: 'ドア',
    x: -2475,
    y: 692,
    z: -490,
    w: 160,
    h: 16,
    d: 308,
    rx: 0,
    ry: 0,
    angle: 0,
  });
  // 駐車場扉を抜けた直後 (y=675..975, x=-3331..-1319) の床スラブを全3ベイ奥へ延長（隙間・落下防止）
  staticCubes.push({
    kind: 'cube',
    name: '大理石',
    x: -3331,
    y: 675,
    z: -500,
    w: 2012,
    h: 300,
    d: 10,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:marblefloor', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });
  // 南面1Fガラス前エプロン (x:-875..1333, y:2465..2700) をエントランスと同じ正方形石タイル床で統一
  staticCubes.push({
    kind: 'cube',
    name: 'ロビー',
    x: -875,
    y: 2465,
    z: -500,
    w: 2208,
    h: 235,
    d: 10,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:entrancetile', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // 1F 右側ガラス壁の右奥 (x=-2429..-2225, y=190..240) に白い鋼製ドア＋周囲壁補完 (IMG_0336 / IMG_0337)
  staticCubes.push(make1FWall(-2429, 190, -500, 14, 50, 500));
  staticCubes.push(make1FWall(-2255, 190, -500, 30, 50, 500));
  staticCubes.push(make1FWall(-2429, 190, -182, 204, 50, 182));
  swingDoorInsts.push({
    kind: 'cube',
    name: 'ドア',
    x: -2415,
    y: 207,
    z: -490,
    w: 160,
    h: 16,
    d: 308,
    rx: 0,
    ry: 0,
    angle: 0,
  });

  // 1F 最西端の扉(x=-3560..-3521, y=360..523, z=-500..-182)上部の垂れ壁を補完
  staticCubes.push(make1FWall(-3584, 360, -182, 64, 163, 182));

  // 2F引き出し室 商品棚下の床スラブ補完 (Ver.42)
  staticCubes.push({
    kind: 'cube',
    name: 'Floor',
    x: -3650,
    y: 650,
    z: 10,
    w: 2774,
    h: 1975,
    d: 50,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:carpet', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // 2Fショールーム南東角 (x:1825..2175, y:575..650) の床の隙間を補完して落下を防止
  staticCubes.push({
    kind: 'cube',
    name: 'Floor',
    x: 1825,
    y: 575,
    z: 10,
    w: 350,
    h: 75,
    d: 50,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:carpet', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // 2F 螺旋階段・エレベーターホール南側のガラス壁手前 (x:-600..100, y:700..755) の床欠損を補完して落下を防止
  staticCubes.push({
    kind: 'cube',
    name: 'Floor',
    x: -600,
    y: 700,
    z: 10,
    w: 700,
    h: 55,
    d: 50,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:carpet', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // ※西側エリア (x:-3482..-2926, y:-450..650) は1F〜5Fの折り返し階段吹き抜けのため床パッチを置かない

  // 2F 引き出し室東側の壁開口部 (x:-876..-725, y:1850..2400) の床欠損を補完して落下を防止（大理石踊り場 z=25・x=-725 より外・下に飛び出さないよう収容）
  staticCubes.push({
    kind: 'cube',
    name: 'Floor',
    x: -876,
    y: 1850,
    z: 25,
    w: 151,
    h: 550,
    d: 35,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:carpet', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });

  // 2F天井(z=500..510)の欠損箇所を補完 (昇降路は pushWithShaftCutout で開口を維持)
  const make2FCeilingPatch = (x, y, w, h) => ({
    kind: 'cube',
    name: '屋根',
    x,
    y,
    z: 500,
    w,
    h,
    d: 10,
    rx: 0,
    ry: 0,
    angle: 0,
    faces: { front: 'proc:walnut', back: '', left: '', right: '', top: '', bottom: '' },
    visible: { front: true, back: true, left: true, right: true, top: true, bottom: true },
    tint: '255;255;255',
    materialType: 'StandardWithoutMetalness',
  });
  // 西側 (x:-2874..-2775, y:-545..680 — 階段室東壁・扉敷居へはみ出さないよう東側のみ補完)
  pushWithShaftCutout(make2FCeilingPatch(-2874, -545, 99, 1225));
  // 北中央 (x:-860..50, y:-480..25 — エレベーターホール上部の隙間)
  pushWithShaftCutout(make2FCeilingPatch(-860, -480, 910, 505));

  // L字一車線アスファルト道路 (南側: IMG_4540 赤丸 / 東側: IMG_4539 青丸 — 建物東U字溝 x=2346 の外側に配置)
  const asphaltBase = getTex('proc:asphalt');
  if (asphaltBase) {
    asphaltBase.wrapS = asphaltBase.wrapT = THREE.RepeatWrapping;
  }
  // GTA6風 リアルアスファルト用 凹凸(bump)＆微光沢ムラ(roughness)テクスチャ
  const asphaltBumpBase = makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 11000; i++) {
      const v = 70 + ((Math.random() * 115) | 0);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
  const asphaltRoughBase = makeCanvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#cfcfcf';
    g.fillRect(0, 0, w, h);
    // タイヤ走行跡＆微細な湿り気/摩耗パッチで太陽の斜め反射にリアルな強弱を付与
    for (let i = 0; i < 42; i++) {
      const v = 132 + ((Math.random() * 78) | 0);
      const rg = g.createRadialGradient(
        Math.random() * w, Math.random() * h, 4,
        Math.random() * w, Math.random() * h, 28 + Math.random() * 48
      );
      rg.addColorStop(0, `rgba(${v},${v},${v},0.48)`);
      rg.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
    }
  });
  const makeRoadMat = (rx, ry) => {
    const cloneRep = (tex) => {
      if (!tex) return tex;
      const c = typeof tex.clone === 'function' ? tex.clone() : tex;
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    return new THREE.MeshStandardMaterial({
      map: cloneRep(asphaltBase),
      bumpMap: cloneRep(asphaltBumpBase),
      bumpScale: 0.038,
      roughnessMap: cloneRep(asphaltRoughBase),
      roughness: 0.82,
      metalness: 0.06,
      envMapIntensity: 0.92,
      side: THREE.DoubleSide,
    });
  };
  const roadGroup = new THREE.Group();
  // 南側道路 (赤丸 / x:-4550..3246, y:2700..3620 — 車庫前から南東交差点まで一続き)
  const roadH = new THREE.Mesh(new THREE.BoxGeometry(7796, 920, 6), makeRoadMat(10, 1.4));
  roadH.position.set(-652, 3160, ROAD_Z + 1);
  roadGroup.add(roadH);
  // 東側道路 (青丸 / x:2346..3246, y:-1100..3620 — 東U字溝 x=2346 外側を南北に直通)
  const roadV = new THREE.Mesh(new THREE.BoxGeometry(900, 4720, 6), makeRoadMat(1.4, 7));
  roadV.position.set(2796, 1260, ROAD_Z + 1.4);
  roadGroup.add(roadV);
  world.add(roadGroup);
  floorBoxes.push({ cx: -652, cy: 3160, hw: 3898, hh: 460, a: 0, top: (ROAD_Z + 4) / 100 });
  floorBoxes.push({ cx: 2796, cy: 1260, hw: 450, hh: 2360, a: 0, top: (ROAD_Z + 4.4) / 100 });

  /* ------------------------------------------------------------------ 静的キューブの共面ちらつき(Z-fighting)防止 */
  const renderCubes = staticCubes.map((c) => ({ ...c }));
  const rBoxes = renderCubes.map((c) => instanceAABB(c));
  const adjustedWalls = new Set();
  const nudge = new Set(['屋根', 'Floor', '大理石', '黒壁白壁', 'wood', '壁2', '外壁', '外壁正面']);
  for (let i = 0; i < renderCubes.length; i++) {
    const ci = renderCubes[i];
    if (!nudge.has(ci.name)) continue;
    const A = rBoxes[i];
    for (let j = i + 1; j < renderCubes.length; j++) {
      const cj = renderCubes[j];
      if (!nudge.has(cj.name)) continue;
      const B = rBoxes[j];
      const ox = Math.min(A.maxx, B.maxx) - Math.max(A.minx, B.minx);
      const oy = Math.min(A.maxy, B.maxy) - Math.max(A.miny, B.miny);
      const oz = Math.min(A.maxz, B.maxz) - Math.max(A.minz, B.minz);
      if (ox <= 2 || oy <= 2 || oz <= -0.5) continue;
      const dz0 = Math.abs(A.z0 - B.z0);
      const dz1 = Math.abs(A.z1 - B.z1);
      if ((ci.name === '屋根' && cj.name === '屋根') && (dz0 <= 1.5 || dz1 <= 1.5)) {
        cj.z += 1.2;
        B.z0 += 1.2;
        B.z1 += 1.2;
      } else if ((ci.name === 'Floor' || ci.name === '大理石') && (cj.name === 'Floor' || cj.name === '大理石') && dz1 <= 1.5) {
        cj.z -= 1.0;
        B.z0 -= 1.0;
        B.z1 -= 1.0;
      } else if (!adjustedWalls.has(j) && (ci.name === '黒壁白壁' || ci.name === 'wood') && (cj.name === '黒壁白壁' || cj.name === 'wood')) {
        if (Math.abs(A.minx - B.minx) <= 1.0 || Math.abs(A.maxx - B.maxx) <= 1.0 || Math.abs(A.miny - B.miny) <= 1.0 || Math.abs(A.maxy - B.maxy) <= 1.0) {
          const step = ((j % 4) + 1) * 0.45;
          if (Math.abs((cj.angle || 0) % 180) === 0) {
            cj.y += step * 0.5;
            cj.h = Math.max(2, cj.h - step);
          } else {
            cj.x += step * 0.5;
            cj.w = Math.max(2, cj.w - step);
          }
          adjustedWalls.add(j);
          rBoxes[j] = instanceAABB(cj);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ 静的キューブをバッチ描画 */
  // 壁(wood)・外壁(外壁)・床(ロビー/Floor/赤床/大理石)・螺旋階段(大理石)を全面プロシージャルテクスチャに差し替え
  for (const c of renderCubes) {
    if (c.name === 'wood' || c.name === '外壁' || c.name === 'ロビー' || c.name === 'Floor' || c.name === '赤床' || c.name === '大理石') {
      const nf = { ...(c.faces || {}) };
      for (const f of ['front', 'back', 'left', 'right', 'top', 'bottom']) {
        const rp = resolveProcPath(c, f);
        if (rp) nf[f] = rp;
      }
      c.faces = nf;
    }
  }
  setLoadStatus('建物メッシュを生成しています…');
  const batches = bakeCubes(renderCubes, {
    texInfo,
    // wood を 'Z' にすることで ±X・±Y どの向きの壁面でも v 軸が常に上下方向（縦線木目）になる
    orientationOf: (name) => (name === 'ガラス' || name === '窓' || name === 'wood' ? 'Z' : 'Y'),
    repeatOf: (name, face) =>
      name === '大理石' ||
      name === 'wood' ||
      name === '外壁' ||
      ((name === 'Floor' || name === '赤床' || name === '屋根' || name === 'ロビー') && face === 'front'),
    matKey: (inst, face) => {
      const floorTag = inst.name === '屋根' ? `|z${Math.floor(inst.z / 500)}` : '';
      const ceilTag =
        inst.name === '屋根' && face === 'back'
          ? (inst.z >= 495 && inst.z < 550 ? '|ceil2f' : inst.z >= 995 && inst.z < 1050 ? '|ceil3f' : inst.z >= 1495 && inst.z < 1550 ? '|ceil4f' : '')
          : '';
      return `${inst.name}|${resolveProcPath(inst, face)}|${inst.tint || ''}|${inst.materialType || ''}${floorTag}${ceilTag}`;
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

  /* ------------------------------------------------------------------ 引き出し (interact.js・IMG_1477/1478/1481/1482再現) */
  const drawerTex = getTex('assets/image/IMG_3736 (1).png');
  const makeKraftTex = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#b48a4d';
    ctx.fillRect(0, 0, 256, 128);
    // 段ボールの細かな繊維・水平すじ
    for (let y = 0; y < 128; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(92,62,24,0.08)' : 'rgba(225,190,128,0.06)';
      ctx.fillRect(0, y, 256, 1.5);
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(70,46,16,0.12)' : 'rgba(235,204,146,0.10)';
      ctx.fillRect(Math.random() * 256, Math.random() * 128, 2 + Math.random() * 4, 1);
    }
    // 積み重ね境界の細い影
    ctx.strokeStyle = 'rgba(58,38,14,0.36)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 124);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const CARD_SPECS = [
    { kind: 'blue',   title: '組付紐 NPシリーズ 金メッキ', sub: '材質：レーヨン/真鍮  入数：100本' },    // 0
    { kind: 'orange', title: 'iPhoneケース X/XS用',        sub: '材質：ポリカーボネート' },             // 1 (612321930)
    { kind: 'empty' },                                                                               // 2
    { kind: 'blank' },                                                                               // 3
    { kind: 'blue',   title: '組付紐 NJシリーズ 金メッキ', sub: '材質：ナイロン/真鍮  入数：100本' },    // 4
    { kind: 'blue',   title: 'カラー組付紐 801型',         sub: '材質：ポリエステル  サイズ：75mm' },    // 5
    { kind: 'orange', title: 'スマホリング',               sub: '材質：亜鉛合金  カラー：シルバー' },    // 6 (612321930)
    { kind: 'black',  title: 'アクリルカラビナ',           sub: '材質：アクリル  サイズ：60mm' },        // 7 (IMG_1580)
    { kind: 'black',  title: 'ビーズ干支マスコット',       sub: '材質：ガラス/樹脂  サイズ：38mm' },     // 8 (IMG_1580)
    { kind: 'black',  title: 'PUふせんブラック',           sub: '材質：PUレザー  サイズ：75×75mm' },     // 9 (IMG_1580)
    { kind: 'blue',   title: '555L',                       sub: '回転カン付キーホルダー金具', icon: 'clasp', bigTitle: true }, // 10 (IMG_1582 赤丸!)
    { kind: 'blue',   title: '555M',                       sub: '回転カン付キーホルダー金具', icon: 'clasp', bigTitle: true }, // 11 (IMG_1582)
    { kind: 'blue',   title: '777 CF',                     sub: 'カラビナ型キーホルダー',     icon: 'clasp', bigTitle: true }, // 12 (IMG_1582)
    { kind: 'blue',   title: 'BRHS-444',                   sub: '材質：真鍮  メッキ：ニッケル', icon: 'clasp', bigTitle: true }, // 13 (IMG_1582)
    { kind: 'blue',   title: 'DF-1 / DF-2',                sub: '鉛フリー キーホルダー金具',   icon: 'clasp', bigTitle: true }, // 14 (IMG_1582)
    { kind: 'blue',   title: 'S-1 / 8mm',                  sub: 'ナスカン金具  真空色あり',    icon: 'clasp', bigTitle: true }, // 15 (IMG_1582)
    { kind: 'gray',   title: 'KR-20 / KR-25',              sub: 'キーリング  材質：鉄',        icon: 'ring',  bigTitle: true }, // 16 (IMG_1582)
    { kind: 'gray',   title: 'アミナス',                   sub: 'レバーナスカン  各種サイズ',  icon: 'clasp', bigTitle: true }, // 17 (IMG_1582)
    { kind: 'pink',   title: 'シリコンリング',             sub: '材質：シリコン  カラー各種',  icon: 'ring' },                  // 18 (612321930)
    { kind: 'pink',   title: 'ミニミニ財布フレーム',       sub: '材質：スチール/合金',         icon: 'case' },                  // 19 (612321930)
    { kind: 'pink',   title: 'iPhone11 ケース',            sub: 'クリア / ブラック',           icon: 'case' },                  // 20 (612321930)
    { kind: 'yellow', title: 'D環 1.8φ',                   sub: '材質：鉄  ニッケルメッキ',    icon: 'ring',  bigTitle: true }, // 21 (612321930)
    { kind: 'yellow', title: '二重リング 1N',              sub: '材質：鉄  線径1.0〜1.2mm',    icon: 'ring',  bigTitle: true }, // 22 (612321930)
    { kind: 'yellow', title: '丸リング 2NP',               sub: '材質：鉄  各種サイズ',        icon: 'ring',  bigTitle: true }, // 23 (612321930)
    { kind: 'orange', title: 'PC パスケース',              sub: '材質：ポリカーボネート',      icon: 'case' },                  // 24 (612321930)
  ];

  const makeDrawerCardTex = (variant) => {
    const spec = CARD_SPECS[variant] || CARD_SPECS[0];
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 320;
    const ctx = c.getContext('2d');

    // ベース: クラフト段ボール地
    ctx.fillStyle = '#b68c4e';
    ctx.fillRect(0, 0, 640, 320);
    for (let y = 0; y < 320; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(85,55,20,0.07)' : 'rgba(228,192,130,0.06)';
      ctx.fillRect(0, y, 640, 2);
    }

    if (spec.kind === 'blank') {
      ctx.strokeStyle = 'rgba(58,38,14,0.34)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 634, 314);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    // フレーム内開口(58..582, 58..262)をしっかり覆う印刷札領域
    const wx = 50, wy = 50, ww = 540, wh = 220;
    if (spec.kind === 'empty') {
      const grad = ctx.createLinearGradient(0, wy, 0, wy + wh);
      grad.addColorStop(0, '#1e150b');
      grad.addColorStop(0.55, '#3b2c1a');
      grad.addColorStop(1, '#584227');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(198,154,88,0.42)';
      ctx.fillRect(wx, wy + wh - 18, ww, 18);
    } else if (spec.kind === 'black') {
      ctx.fillStyle = '#1b1d20';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 195, wy);
      ctx.lineTo(wx + 165, wy + wh);
      ctx.lineTo(wx, wy + wh);
      ctx.closePath();
      ctx.fillStyle = '#eae8e1';
      ctx.fill();
      ctx.clip();
      if (variant === 7) {
        const cols = ['#e07828', '#306cb0', '#2b2d30', '#9648a0', '#488868'];
        for (let i = 0; i < 5; i++) {
          ctx.strokeStyle = cols[i];
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.ellipse(wx + 42 + i * 26, wy + 112 + (i % 2) * 18, 13, 24, 0.25, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (variant === 8) {
        const bcols = ['#d2443c', '#f2cf38', '#3a72b8', '#f0f0ea', '#4a985c'];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = bcols[i % bcols.length];
          ctx.fillRect(wx + 24 + (i % 3) * 44, wy + 52 + Math.floor(i / 3) * 68, 32, 42);
          ctx.strokeStyle = '#9e8e78';
          ctx.lineWidth = 2;
          ctx.strokeRect(wx + 24 + (i % 3) * 44, wy + 52 + Math.floor(i / 3) * 68, 32, 42);
        }
      } else {
        ctx.fillStyle = '#f2cf46';
        ctx.fillRect(wx + 48, wy + 68, 72, 72);
        ctx.fillStyle = '#2d3034';
        ctx.fillRect(wx + 58, wy + 78, 52, 52);
        ctx.fillStyle = '#d4b440';
        ctx.fillRect(wx + 66, wy + 86, 36, 36);
      }
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 31px sans-serif';
      ctx.fillText(spec.title, wx + 206, wy + 82);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      for (const ly of [118, 148, 178]) {
        ctx.beginPath(); ctx.moveTo(wx + 206, wy + ly); ctx.lineTo(wx + ww - 22, wy + ly); ctx.stroke();
      }
      ctx.fillStyle = '#cfd4da';
      ctx.font = '15px sans-serif';
      ctx.fillText('材質', wx + 206, wy + 112);
      ctx.fillText('サイズ', wx + 206, wy + 142);
      ctx.fillText('カラー', wx + 206, wy + 172);
      ctx.fillStyle = '#e5e9ee';
      ctx.font = '14px sans-serif';
      ctx.fillText(spec.sub, wx + 258, wy + 112);
    } else {
      // 青 / オレンジ / ピンク / 黄色 / グレー の印刷商品札
      const palette = {
        blue:   ['#1462ad', '#0d4780', '#ffffff', 'rgba(255,255,255,0.88)', 'rgba(255,255,255,0.50)'],
        orange: ['#df6e1e', '#bd4e14', '#ffffff', 'rgba(255,255,255,0.90)', 'rgba(255,255,255,0.50)'],
        pink:   ['#de6c74', '#be4a56', '#ffffff', 'rgba(255,255,255,0.92)', 'rgba(255,255,255,0.50)'],
        yellow: ['#efc228', '#d49d10', '#2b2414', 'rgba(43,36,20,0.82)',    'rgba(43,36,20,0.38)'],
        gray:   ['#8d9096', '#6b6f75', '#ffffff', 'rgba(255,255,255,0.90)', 'rgba(255,255,255,0.48)'],
      }[spec.kind] || ['#1462ad', '#0d4780', '#ffffff', 'rgba(255,255,255,0.88)', 'rgba(255,255,255,0.50)'];

      const bgGrad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      bgGrad.addColorStop(0, palette[0]);
      bgGrad.addColorStop(1, palette[1]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(wx, wy, ww, wh);

      // 左側の白い丸窓・実物商品ウィンドウ
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wy, 206, wh);
      ctx.fillStyle = '#f2f0ea';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(wx + 176, wy + wh / 2, 112, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.restore();

      if (spec.icon === 'clasp') {
        // 555L / ナスカン金具のシルエット描画 (IMG_1582)
        const drawClasp = (cx, cy, s) => {
          ctx.strokeStyle = '#6c727a';
          ctx.lineWidth = 7 * s;
          ctx.beginPath();
          ctx.ellipse(cx, cy - 18 * s, 26 * s, 32 * s, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#b6bdc4';
          ctx.beginPath();
          ctx.arc(cx, cy + 20 * s, 8 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 5 * s;
          ctx.beginPath();
          ctx.moveTo(cx, cy + 26 * s);
          ctx.lineTo(cx, cy + 48 * s);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy + 54 * s, 11 * s, 0, Math.PI * 2);
          ctx.stroke();
        };
        if (variant === 10 || variant === 11) {
          drawClasp(wx + 108, wy + 106, 1.12);
        } else {
          drawClasp(wx + 76, wy + 108, 0.85);
          drawClasp(wx + 144, wy + 108, 0.85);
        }
      } else if (spec.icon === 'ring') {
        // D環 / 二重リング / 丸リング / キーリング (IMG_1582 / 612321930)
        ctx.strokeStyle = '#757b82';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(wx + 108, wy + 110, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#b2b8be';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wx + 108, wy + 110, 38, 0, Math.PI * 2);
        ctx.stroke();
      } else if (spec.icon === 'case') {
        // スマホケース / パスケース系 (612321930 オレンジ・ピンク棚)
        ctx.fillStyle = '#2e3136';
        ctx.fillRect(wx + 56, wy + 52, 54, 112);
        ctx.fillStyle = '#f2efe9';
        ctx.fillRect(wx + 66, wy + 62, 12, 24);
        ctx.fillStyle = '#8b8f96';
        ctx.fillRect(wx + 124, wy + 52, 54, 112);
      } else if (spec.kind === 'orange') {
        const dots = ['#2c221e', '#f2e8dc', '#8d5b3e', '#d9a473', '#1c1c1e', '#e86f30'];
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = dots[i % dots.length];
          ctx.beginPath();
          ctx.arc(wx + 42 + (i % 3) * 52, wy + 72 + Math.floor(i / 3) * 76, 21, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        for (let i = 0; i < 9; i++) {
          const px = wx + 22 + i * 20;
          ctx.fillStyle = i % 3 === 0 ? '#a8afb8' : i % 3 === 1 ? '#c8a654' : '#808892';
          ctx.fillRect(px, wy + 52, 6, 116);
          ctx.fillStyle = '#d4b45c';
          ctx.beginPath();
          ctx.arc(px + 3, wy + 48, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 右側の印刷タイトル & スペック表
      ctx.fillStyle = palette[2];
      ctx.font = spec.bigTitle ? 'bold 58px sans-serif' : 'bold 26px sans-serif';
      ctx.fillText(spec.title, wx + 236, spec.bigTitle ? wy + 96 : wy + 78);
      ctx.fillStyle = palette[3];
      ctx.font = '15px sans-serif';
      ctx.fillText(spec.sub, wx + 236, spec.bigTitle ? wy + 132 : wy + 114);
      ctx.strokeStyle = palette[4];
      ctx.lineWidth = 2;
      for (const ly of [146, 174, 200]) {
        ctx.beginPath(); ctx.moveTo(wx + 236, wy + ly); ctx.lineTo(wx + ww - 22, wy + ly); ctx.stroke();
      }
      ctx.fillStyle = palette[3];
      ctx.font = '13px sans-serif';
      ctx.fillText('品番 / 仕様', wx + 236, wy + 168);
      ctx.fillText('サイズ / 入数', wx + 236, wy + 194);
    }

    // 窓上端の内側落ち影 (立体的な奥行き)
    const sh = ctx.createLinearGradient(0, wy, 0, wy + 34);
    sh.addColorStop(0, 'rgba(18,10,3,0.48)');
    sh.addColorStop(1, 'rgba(18,10,3,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(wx, wy, ww, 34);

    ctx.strokeStyle = 'rgba(58,38,14,0.38)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 634, 314);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };

  const kraftTex = makeKraftTex();
  const drawerSideMat = new THREE.MeshStandardMaterial({
    map: drawerTex || kraftTex,
    color: drawerTex ? 0xf5ebd8 : 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const drawerFrameMat = new THREE.MeshStandardMaterial({
    map: kraftTex,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const drawerFrontMats = CARD_SPECS.map(
    (_, v) =>
      new THREE.MeshStandardMaterial({
        map: makeDrawerCardTex(v),
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
  );

  // 555L 引き出し内の実物商品(IMG_1584 袋入り金具)拡大モーダル
  const clasp555LModal = createProductZoomModal({
    imageUrl: CLASP_555L_IMG,
    titleText: '555L キーホルダー金具（袋入り）',
    productUrl: CLASP_555L_URL,
    ariaLabel: '555L の商品ページを開く',
  });
  const claspBagTex = new THREE.TextureLoader().load(CLASP_555L_IMG);
  claspBagTex.colorSpace = THREE.SRGBColorSpace;
  claspBagTex.anisotropy = 4;

  const drawers = createDrawers(
    world,
    drawerInsts,
    {
      side: drawerSideMat,
      frame: drawerFrameMat,
      front: drawerFrontMats,
    },
    {
      onCreateDrawer(d) {
        if (d.productKey !== '555L') return null;
        const g = new THREE.Group();
        // 袋本体 (トレイ内 y=-28..48, 底z=-12 から z=+6 までふんわり盛る)
        const bagBody = new THREE.Mesh(
          new THREE.BoxGeometry(50, 74, 16),
          new THREE.MeshStandardMaterial({
            map: claspBagTex,
            roughness: 0.28,
            metalness: 0.15,
          })
        );
        bagBody.position.set(0, 10, -4);
        bagBody.userData.productKey = '555L';
        g.add(bagBody);

        // 上面のクリア写真面 (くっきり見えるように)
        const bagTop = new THREE.Mesh(
          new THREE.PlaneGeometry(50, 74),
          new THREE.MeshBasicMaterial({ map: claspBagTex, side: THREE.DoubleSide })
        );
        bagTop.position.set(0, 10, 4.3);
        bagTop.userData.productKey = '555L';
        g.add(bagTop);

        // 透明チャック袋のツヤ感・白いジッパー線
        const bagGloss = new THREE.Mesh(
          new THREE.PlaneGeometry(51, 75),
          new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.16,
            roughness: 0.08,
            clearcoat: 1.0,
            depthWrite: false,
          })
        );
        bagGloss.position.set(0, 10, 4.6);
        g.add(bagGloss);
        const zipLine = new THREE.Mesh(
          new THREE.BoxGeometry(50, 2.2, 1.2),
          new THREE.MeshStandardMaterial({ color: 0xeaf0f5, transparent: true, opacity: 0.72, roughness: 0.2 })
        );
        zipLine.position.set(0, 45.5, 4.6);
        g.add(zipLine);

        return { object: g, pickables: [bagBody, bagTop] };
      },
    }
  );
  const drawerTopMat = drawerFrameMat.clone();
  drawerTopMat.polygonOffset = true;
  drawerTopMat.polygonOffsetFactor = -1;
  drawerTopMat.polygonOffsetUnits = -1;
  const drawerTopRuns = drawerRuns(drawerInsts, instanceAABB);
  drawerTopRuns.forEach((r, idx) => {
    const rw = r.maxx - r.minx;
    const rh = r.maxy - r.miny;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, 4), drawerTopMat);
    topCap.position.set((r.minx + r.maxx) / 2, (r.miny + r.maxy) / 2, r.z1 + 2 + (idx % 2) * 0.06);
    world.add(topCap);
    solids.push({
      cx: (r.minx + r.maxx) / 2,
      cy: (r.miny + r.maxy) / 2,
      hw: rw / 2,
      hh: rh / 2,
      a: 0,
      z0: r.z0,
      z1: r.z1,
      open: false,
    });
  });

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
      doorX0: -475,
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
  const portalFrameMat4F = new THREE.MeshStandardMaterial({
    color: 0x064f82,
    emissive: 0x021a2d,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.34,
    side: THREE.DoubleSide,
  });
  const portalFrameMat5F = new THREE.MeshStandardMaterial({
    color: 0x5c1f1d,
    emissive: 0x180606,
    emissiveIntensity: 0.16,
    roughness: 0.32,
    metalness: 0.28,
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

  const evInnerL = -475, evInnerR = -275; // かご開口(-475..-275)と厳密一致
  const evOuterL = -489, evOuterR = -261;
  const evJambW = 14;
  const evDepthY0 = -52, evDepthY1 = 29; // 壁厚(-52..+25)を貫き、廊下壁面より少し前(+29)まで
  const evDepth = evDepthY1 - evDepthY0;
  const evMidY = (evDepthY0 + evDepthY1) / 2;
  const evDoorY = -46; // 扉は写真のように枠の奥側に配置
  const evPortalH = 385; // 高さ+30cm (+45GD) 延長
  const evDoorH = 373;

  elevFloors.forEach((fl, idx) => {
    const z0 = fl.top;
    const z1 = z0 + evPortalH;
    const midZ = (z0 + z1) / 2;
    const fMat = idx === 3 ? portalFrameMat4F : idx === 4 ? portalFrameMat5F : portalFrameMat;

    // 乗り場ポータル枠 (左縦枠・右縦枠・上枠 — 5Fは添付写真準拠の赤茶ブラウン、他階は濃黒ブロンズ)
    const jGeo = new THREE.BoxGeometry(evJambW, evDepth, evPortalH);
    const jL = new THREE.Mesh(jGeo, fMat);
    jL.position.set(evOuterL + evJambW / 2, evMidY, midZ);
    world.add(jL);
    const jR = new THREE.Mesh(jGeo, fMat);
    jR.position.set(evOuterR - evJambW / 2, evMidY, midZ);
    world.add(jR);
    const topLintel = new THREE.Mesh(new THREE.BoxGeometry(evOuterR - evOuterL, evDepth, 12), fMat);
    topLintel.position.set((evOuterL + evOuterR) / 2, evMidY, z1 - 6);
    world.add(topLintel);
    // 廊下側の細い外縁トリム
    const trimGeo = new THREE.BoxGeometry(6, 4, evPortalH + 4);
    const tL = new THREE.Mesh(trimGeo, fMat);
    tL.position.set(evOuterL + 1, 27, midZ);
    world.add(tL);
    const tR = new THREE.Mesh(trimGeo, fMat);
    tR.position.set(evOuterR - 1, 27, midZ);
    world.add(tR);

    // 3F (z:850..1000) / 4F (z:1350..1500) エレベーター枠上部の隙間を廊下白壁と同色・同厚 (y:-54..25) で埋める
    if (idx === 2 || idx === 3) {
      const ceilZ = idx === 2 ? 1000 : 1500;
      const hdrH = ceilZ - (z1 - 2);
      if (hdrH > 1) {
        const hdrMat = new THREE.MeshStandardMaterial({ color: 0xdcded8, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
        const hdrMesh = new THREE.Mesh(new THREE.BoxGeometry(evOuterR - evOuterL, 79, hdrH), hdrMat);
        hdrMesh.position.set((evOuterL + evOuterR) / 2, -14.5, z1 - 2 + hdrH / 2);
        world.add(hdrMesh);
      }
    }

    // 呼び出しスイッチ盤 (全階 1F〜5F 統一位置: x=-226, 高さ fl.top+235 でソファ・5F枠のどちらにも被らず完全統一)
    const grp = new THREE.Group();
    const callX = -226;
    const callBaseY = 27.2;
    const callMidZ = fl.top + 235;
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

      // 左扉 (枠内端 y=-296 を軸に +Y 方向へ伸びる: 手前開きのため swingDir=-1)
      const grpL = new THREE.Group();
      grpL.position.set(doorX, innerY0, 0);
      grpL.add(createDoor2LeafThree(leafW, leafH, doorThick, centerZ, 1));
      doorDefs.push({
        group: grpL,
        kind: 'swing',
        swingDir: -1,
        center,
        nrm,
        aabb: fullAabb,
      });

      // 右扉 (枠内端 y=-104 を軸に -Y 方向へ伸びる: 手前開きのため swingDir=1)
      const grpR = new THREE.Group();
      grpR.position.set(doorX, innerY1, 0);
      grpR.add(createDoor2LeafThree(leafW, leafH, doorThick, centerZ, -1));
      doorDefs.push({
        group: grpR,
        kind: 'swing',
        swingDir: 1,
        center,
        nrm,
        aabb: fullAabb,
      });
      return;
    }

    // 通常の片開きドア: 階床へぴったり接地(隙間ゼロ)させ、添付写真(IMG_3748_3346573b.jpeg)準拠のThree.jsドアで再現
    const ab = instanceAABB(inst);
    const alongY = (ab.maxy - ab.miny) > (ab.maxx - ab.minx);
    const floorZ =
      ab.z0 < -200 ? GROUND_1F :
      ab.z0 < 350 ? FLOOR_2F :
      ab.z0 < 850 ? 510 :
      ab.z0 < 1350 ? 1010 : 1510;
    const topZ = Math.max(ab.z1, floorZ + 300);
    const isElevWestDoor = ab.maxx <= -610 && ab.minx >= -630 && floorZ === FLOOR_2F;
    const is1FRedRoomDoor = floorZ === GROUND_1F && !alongY && ab.cy < 300;
    const isStairwellEastDoor = alongY && ab.minx < -2800 && ab.maxx > -3000;
    // バネ(ドアクローザー)は廊下側(表側)の片面のみ、開き方向は各扉の実物通りに固定
    const closerSide = isElevWestDoor ? -1 : (is1FRedRoomDoor ? -1 : 1);
    const fixedSwing = is1FRedRoomDoor ? -1 : (isStairwellEastDoor ? -1 : 1); // 階段扉(1F〜5F東側)は廊下側(+X=手前)へ、1F赤床室は-Y側(内側)、他は+90°
    const { frameGroup, leafGroup } = createSwingDoorThree(ab, floorZ, topZ, alongY, {
      roomSideOnly: isElevWestDoor ? -1 : 0,
      closerSide,
    });
    world.add(frameGroup);
    const fixedAabb = { ...ab, z0: floorZ, z1: topZ };
    doorDefs.push({
      group: leafGroup,
      kind: 'swing',
      swingDir: 1,
      fixedSwing: isElevWestDoor ? undefined : fixedSwing,
      center: { x: ab.cx, y: ab.cy },
      nrm: alongY ? { x: 1, y: 0 } : { x: 0, y: 1 },
      aabb: fixedAabb,
    });
  });

  // 各階のエレベーター乗場扉 (2F等はIMG_0349準拠の濃ダークブロンズ、3Fのみ深緑)
  const elevDoorMat = new THREE.MeshStandardMaterial({
    color: 0x2e2621,
    roughness: 0.42,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const elevSeamMat = new THREE.MeshStandardMaterial({ color: 0x100d0b, roughness: 0.9, side: THREE.DoubleSide });
  const elevDoorMat3F = new THREE.MeshStandardMaterial({
    color: 0x0f3d28,
    emissive: 0x04180e,
    emissiveIntensity: 0.22,
    roughness: 0.28,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const elevSeamMat3F = new THREE.MeshStandardMaterial({ color: 0x061910, roughness: 0.9, side: THREE.DoubleSide });
  const elevDoorMat4F = new THREE.MeshStandardMaterial({
    color: 0x075990,
    emissive: 0x021c30,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.34,
    side: THREE.DoubleSide,
  });
  const elevSeamMat4F = new THREE.MeshStandardMaterial({ color: 0x021d32, roughness: 0.9, side: THREE.DoubleSide });
  const elevDoorMat5F = new THREE.MeshStandardMaterial({
    color: 0x63221f,
    emissive: 0x1c0706,
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.30,
    side: THREE.DoubleSide,
  });
  const elevSeamMat5F = new THREE.MeshStandardMaterial({ color: 0x260b0a, roughness: 0.9, side: THREE.DoubleSide });
  const elevLeafW = (evInnerR - evInnerL) / 2; // 113.5
  elevFloors.forEach((fl, elevIdx) => {
    const is3F = elevIdx === 2;
    const is4F = elevIdx === 3;
    const is5F = elevIdx === 4;
    const dMat = is3F ? elevDoorMat3F : is4F ? elevDoorMat4F : is5F ? elevDoorMat5F : elevDoorMat;
    const sMat = is3F ? elevSeamMat3F : is4F ? elevSeamMat4F : is5F ? elevSeamMat5F : elevSeamMat;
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
    const meshL = new THREE.Mesh(new THREE.BoxGeometry(elevLeafW - 0.5, 6, evDoorH), dMat);
    meshL.position.set((elevLeafW - 0.5) / 2, 0, midZ);
    grpL.add(meshL);
    const seamL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, evDoorH), sMat);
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
    const meshR = new THREE.Mesh(new THREE.BoxGeometry(elevLeafW - 0.5, 6, evDoorH), dMat);
    meshR.position.set(-(elevLeafW - 0.5) / 2, 0, midZ);
    grpR.add(meshR);
    const seamR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.2, evDoorH), sMat);
    seamR.position.set(-(elevLeafW - 0.25), 0, midZ);
    grpR.add(seamR);
    doorDefs.push({
      group: grpR,
      kind: 'elev',
      aabb: sharedAabb,
      elevIdx,
    });
  });

  const toiletDoorDefs = buildToiletsAllFloors(world, floorBoxes, solids);
  doorDefs.push(...toiletDoorDefs);
  const elevHall3F = build3FElevatorHallDetails(world, getTex, solids, doorDefs);
  const southConf3F = build3FSouthConferenceRoom(world, solids);
  const elevHall4F = build4FElevatorHallDetails(world, getTex, solids, doorDefs);
  const doors = createDoors(world, doorDefs, solids);
  build2FCorridorDetails(world, solids);
  build2FGalleryDetails(world, solids);
  const museum2F = build2FMuseumDetails(world, solids);
  build2FDrawerRoomDetails(world, solids);
  buildSpiralStairDetails(world, sceneData, getTex, solids);
  const elevHall1F = build1FElevatorHallDetails(world, solids);
  build1FCorridorAndRedRoomDetails(world);
  buildWestSwitchbackStairwell(world, getTex, floorBoxes, solids);
  const verticalSignage = create2FVerticalSignage(world);
  const bridgeSignages = create2FBridgeSignages(world);
  const showroomPhotoCubes = createShowroomPhotoCubes(world, modelInsts);
  const tripAlbumModal = createPhotoAlbumModal({
    photos: COMPANY_TRIP_ALBUM_PHOTOS,
    titleText: '社員旅行',
  });
  const partsCatalogModal = createProductZoomModal({
    imageUrl: PARTS_CATALOG_IMG,
    titleText: 'パーツカタログ “つなぐ” Ver.4',
    productUrl: PARTS_CATALOG_URL,
    ariaLabel: 'Webカタログを開く',
    buttonText: 'Webカタログを開く',
    aspectRatio: '450/632',
  });

  // 南側外壁タイル面 (外壁 y=760) に大王ロゴを正立・背景透過で配置 + 夜間は裏側仕込みのカラー変化RGB LEDバックライト発光
  const daioLogoTex = getTex('assets/image/IMG_6897.png');
  if (daioLogoTex) {
    const logoTex = daioLogoTex.clone();
    logoTex.wrapS = logoTex.wrapT = THREE.ClampToEdgeWrapping;
    logoTex.flipY = true;
    logoTex.needsUpdate = true;
    const signCx = 1912.5, signCy = 768.2, signCz = 252.5;
    const logoMat = new THREE.MeshStandardMaterial({
      map: logoTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: logoTex,
      emissiveIntensity: 0.0,
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.40,
      metalness: 0.14,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const daioLogoMesh = new THREE.Mesh(new THREE.PlaneGeometry(275, 265), logoMat);
    daioLogoMesh.rotation.x = Math.PI / 2;
    daioLogoMesh.position.set(signCx, signCy, signCz);
    daioLogoMesh.renderOrder = 3;
    world.add(daioLogoMesh);

    // 看板裏の浮かせ金具(スタンドオフピン) — 裏側LEDの隙間をリアルに表現
    const pinMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.72, roughness: 0.35 });
    for (const [dx, dz] of [[-78, 72], [78, 72], [-78, -72], [78, -72]]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 7.6, 8), pinMat);
      pin.position.set(signCx + dx, 764.2, signCz + dz);
      world.add(pin);
    }

    // 看板裏側のRGB LEDバックライト(外壁へのワイドな間接反射ハロー + 裏面LED発光体 + 実光源)
    const signHaloTex = makeCanvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const rg = g.createRadialGradient(w * 0.5, h * 0.5, 22, w * 0.5, h * 0.5, w * 0.5);
      rg.addColorStop(0.0, 'rgba(255,255,255,0.95)');
      rg.addColorStop(0.38, 'rgba(255,255,255,0.68)');
      rg.addColorStop(0.68, 'rgba(255,255,255,0.22)');
      rg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
    }, false);
    const haloOuterMat = new THREE.MeshBasicMaterial({
      map: signHaloTex,
      color: 0x2868ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloOuter = new THREE.Mesh(new THREE.PlaneGeometry(520, 490), haloOuterMat);
    haloOuter.rotation.x = Math.PI / 2;
    haloOuter.position.set(signCx, 761.5, signCz);
    haloOuter.renderOrder = 2;
    world.add(haloOuter);

    const haloInnerMat = new THREE.MeshBasicMaterial({
      map: signHaloTex,
      color: 0x2868ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloInner = new THREE.Mesh(new THREE.PlaneGeometry(335, 320), haloInnerMat);
    haloInner.rotation.x = Math.PI / 2;
    haloInner.position.set(signCx, 764.6, signCz);
    haloInner.renderOrder = 2;
    world.add(haloInner);

    // 看板裏面に仕込んだLEDテープ発光ライン
    const ledBackMat = new THREE.MeshBasicMaterial({ color: 0x2868ff, transparent: true, opacity: 0.0, depthWrite: false });
    const ledBackRing = new THREE.Mesh(new THREE.TorusGeometry(96, 3.6, 8, 36), ledBackMat);
    ledBackRing.rotation.x = Math.PI / 2;
    ledBackRing.position.set(signCx, 766.2, signCz);
    world.add(ledBackRing);

    const signPointLight = new THREE.PointLight(0x2868ff, 0, 15, 1.45);
    signPointLight.position.set(signCx, 825, signCz);
    world.add(signPointLight);

    nightLighting.rgbSign = {
      logoMat,
      haloOuter,
      haloOuterMat,
      haloInner,
      haloInnerMat,
      ledBackRing,
      ledBackMat,
      pointLight: signPointLight,
    };
  }

  // エントランス・外装外観仕上げ (IMG_1487 / HEIF___a275b81f 再現)
  const entranceWallMat = new THREE.MeshStandardMaterial({
    color: 0xe5e7ea,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const extTrimWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xeceef0,
    roughness: 0.68,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const extCorniceDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2b3036,
    roughness: 0.56,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  const makeExtTexMat = (key, repU, repV, rough = 0.86) => {
    const base = getTex(key);
    let map = base;
    if (base && typeof base.clone === 'function') {
      map = base.clone();
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repU, repV);
      map.needsUpdate = true;
    }
    return new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0.03, side: THREE.DoubleSide });
  };
  const addExtClad = (w, h, d, cx, cy, cz, mat = entranceWallMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    world.add(m);
  };
  const addExtPlaneY = (w, hZ, cx, y, cz, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hZ), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(cx, y, cz);
    world.add(m);
  };
  const addExtPlaneX = (lenY, hZ, x, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(lenY, hZ), mat);
    m.rotation.order = 'ZYX';
    m.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    m.position.set(x, cy, cz);
    world.add(m);
  };
  // 外側からのみ表示する片面クールホワイト／枠マテリアル（吹き抜け内側から白壁が被らないようにする）
  const extOnlyWhiteMatX = new THREE.MeshStandardMaterial({ color: 0xe5e7ea, roughness: 0.88, metalness: 0.02, side: THREE.FrontSide });
  const extOnlyWhiteMatY = new THREE.MeshStandardMaterial({ color: 0xe5e7ea, roughness: 0.88, metalness: 0.02, side: THREE.BackSide });
  const extOnlyDarkFrameMatX = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.38, metalness: 0.42, side: THREE.FrontSide });
  const extOnlyDarkFrameMatY = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.38, metalness: 0.42, side: THREE.BackSide });
  // 正面エントランス右脇・2F窓まわりの滑らかなクールホワイト外壁（外向き片面のみ）
  addExtPlaneX(1401 - 676, 500, 1453.2, (676 + 1401) / 2, -250, extOnlyWhiteMatX);
  addExtPlaneX(1425 - 699, 1000, 1463.2, (699 + 1425) / 2, 500, extOnlyWhiteMatX);

  // 右翼ロゴ外壁 (y=760面): 1F〜4FまでペールグレーALCレンガを面一に連続 (IMG_1111 赤丸)
  addExtPlaneY(850, 1000, 1875, 760.4, 1000, makeExtTexMat('proc:extbrick', 850 / 260, 1000 / 260, 0.85));
  // ロゴ下部の黒い定礎プレート (HEIF___a275b81f / IMG_1487)
  addExtClad(62, 3.2, 46, 1530, 761.8, -320, extCorniceDarkMat);

  // 東側外壁 (x=2302.4に1F〜5Fを完全面一揃え): 1F〜4F全面ペールグレーALCレンガ + 北東端の白棒を撤去してレンガ統一 + 東窓4段リアル貫通開口 (IMG_1598)
  {
    const eastBrickSh = new THREE.Shape();
    eastBrickSh.moveTo(-560, -500);
    eastBrickSh.lineTo(760, -500);
    eastBrickSh.lineTo(760, 1500);
    eastBrickSh.lineTo(-560, 1500);
    eastBrickSh.closePath();
    for (const [hz0, hz1] of [[-410, -90], [90, 410], [590, 910], [1090, 1410]]) {
      const hole = new THREE.Path();
      hole.moveTo(-315, hz0);
      hole.lineTo(-315, hz1);
      hole.lineTo(-105, hz1);
      hole.lineTo(-105, hz0);
      hole.closePath();
      eastBrickSh.holes.push(hole);
    }
    const eastBrickGeo = new THREE.ShapeGeometry(eastBrickSh);
    const posE = eastBrickGeo.getAttribute('position');
    const uvE = eastBrickGeo.getAttribute('uv');
    for (let i = 0; i < posE.count; i++) {
      uvE.setXY(i, (posE.getX(i) + 560) / 260, (posE.getY(i) + 500) / 260);
    }
    uvE.needsUpdate = true;
    const eastBrickMat = makeExtTexMat('proc:extbrick', 1, 1, 0.85);
    const eastBrickMesh = new THREE.Mesh(eastBrickGeo, eastBrickMat);
    eastBrickMesh.rotation.order = 'ZYX';
    eastBrickMesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    eastBrickMesh.position.set(2302.4, 0, 0);
    world.add(eastBrickMesh);
  }
  // 南東ロゴ角の白トリム（5Fにはみ出さないよう z=1500 で止める。北東角のクリーム色縦棒は撤去してレンガで統一）
  addExtClad(20, 20, 2000, 2302, 756, 500, extTrimWhiteMat);

  // 5F オーバーハング部 (z=1500..1980): ゴツゴツしたスレートチャコール外壁 + 南へ張り出し + フラッシュ白笠木 + 透明窓 (IMG_1111)
  const roughBlackMatY = makeExtTexMat('proc:extdark', 1122 / 280, 480 / 280, 0.90);
  const roughBlackMatX = makeExtTexMat('proc:extdark', 1960 / 280, 480 / 280, 0.90);
  const roughBlackMatW = makeExtTexMat('proc:extdark', 644 / 280, 480 / 280, 0.90);
  const roughBlackMatS = makeExtTexMat('proc:extdark', 2760 / 280, 480 / 280, 0.90);
  const extSoffitMat = new THREE.MeshStandardMaterial({ color: 0x464a50, roughness: 0.90, metalness: 0.04, side: THREE.DoubleSide });
  const extWinGlassMat = new THREE.MeshStandardMaterial({ color: 0xbfe0f2, roughness: 0.08, metalness: 0.16, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const extWinDarkMat = new THREE.MeshStandardMaterial({ color: 0xc2e2f4, roughness: 0.08, metalness: 0.08, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  const extWinFrameMat = new THREE.MeshStandardMaterial({ color: 0xdce0e5, roughness: 0.30, metalness: 0.65, side: THREE.DoubleSide });
  const extDarkFrameMat = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.38, metalness: 0.42, side: THREE.DoubleSide });
  const extFinMat = makeExtTexMat('proc:extdark', 1, 2.2, 0.88);
  const deckMat4 = makeExtTexMat('proc:deckwood', 1350 / 260, 1350 / 260, 0.78);
  const deckMat5 = makeExtTexMat('proc:deckwood', 1900 / 280, 1850 / 280, 0.78);
  const extRailMat = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.25, metalness: 0.80, side: THREE.DoubleSide });

  const addOpenFrameY = (cx, y, cz, ww, hh, ft = 12, frameMat = extWinFrameMat) => {
    addExtClad(ww + ft * 2, 10, ft, cx, y + 1.5, cz + hh / 2 + ft / 2, frameMat);
    addExtClad(ww + ft * 2, 10, ft, cx, y + 1.5, cz - hh / 2 - ft / 2, frameMat);
    addExtClad(ft, 10, hh, cx - ww / 2 - ft / 2, y + 1.5, cz, frameMat);
    addExtClad(ft, 10, hh, cx + ww / 2 + ft / 2, y + 1.5, cz, frameMat);
  };
  const addOpenFrameX = (x, cy, cz, ww, hh, ft = 12, frameMat = extWinFrameMat) => {
    addExtClad(10, ww + ft * 2, ft, x + 1.5, cy, cz + hh / 2 + ft / 2, frameMat);
    addExtClad(10, ww + ft * 2, ft, x + 1.5, cy, cz - hh / 2 - ft / 2, frameMat);
    addExtClad(10, ft, hh, x + 1.5, cy - ww / 2 - ft / 2, cz, frameMat);
    addExtClad(10, ft, hh, x + 1.5, cy + ww / 2 + ft / 2, cz, frameMat);
  };
  const addFramedWinY = (cx, y, cz, ww, hh, glassMat = extWinGlassMat, frameMat = extWinFrameMat) => {
    addOpenFrameY(cx, y, cz, ww, hh, 10, frameMat);
    addExtClad(ww, 3, hh, cx, y + 2.5, cz, glassMat);
  };
  const addFramedWinX = (x, cy, cz, ww, hh, glassMat = extWinGlassMat, frameMat = extWinFrameMat) => {
    addOpenFrameX(x, cy, cz, ww, hh, 10, frameMat);
    addExtClad(3, ww, hh, x + 2.5, cy, cz, glassMat);
  };
  // 窓開口付きの白外壁パネル（外向き片面ShapeGeometry: 外観はIMG_1111の白壁、室内吹き抜け側からは非表示でガラス開放）
  const addCutoutWallX = (x, y0, y1, z0, z1, holes) => {
    const sh = new THREE.Shape();
    sh.moveTo(y0, z0);
    sh.lineTo(y1, z0);
    sh.lineTo(y1, z1);
    sh.lineTo(y0, z1);
    sh.closePath();
    for (const [hy0, hy1, hz0, hz1] of holes) {
      const p = new THREE.Path();
      p.moveTo(hy0, hz0);
      p.lineTo(hy0, hz1);
      p.lineTo(hy1, hz1);
      p.lineTo(hy1, hz0);
      p.closePath();
      sh.holes.push(p);
    }
    const geo = new THREE.ShapeGeometry(sh);
    const mesh = new THREE.Mesh(geo, extOnlyWhiteMatX);
    // Shape(x,y) -> world(y,z), normal(+Z) -> world(+X 外向き)
    mesh.rotation.order = 'ZYX';
    mesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    mesh.position.set(x, 0, 0);
    world.add(mesh);
  };
  const addCutoutWallY = (y, x0, x1, z0, z1, holes) => {
    const sh = new THREE.Shape();
    sh.moveTo(x0, z0);
    sh.lineTo(x1, z0);
    sh.lineTo(x1, z1);
    sh.lineTo(x0, z1);
    sh.closePath();
    for (const [hx0, hx1, hz0, hz1] of holes) {
      const p = new THREE.Path();
      p.moveTo(hx0, hz0);
      p.lineTo(hx0, hz1);
      p.lineTo(hx1, hz1);
      p.lineTo(hx1, hz0);
      p.closePath();
      sh.holes.push(p);
    }
    const geo = new THREE.ShapeGeometry(sh);
    const mesh = new THREE.Mesh(geo, extOnlyWhiteMatY);
    // Shape(x,y) -> world(x,z), normal(+Z) -> world(-Y), BackSide で +Y 外向きのみ表示
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(0, y, 0);
    world.add(mesh);
  };
  const addOutFrameX = (x, cy, cz, ww, hh, ft = 12, mat = extOnlyDarkFrameMatX, skipLeft = false) => {
    if (skipLeft) {
      addExtPlaneX(ww + ft, ft, x, cy - ft / 2, cz + hh / 2 + ft / 2, mat);
      addExtPlaneX(ww + ft, ft, x, cy - ft / 2, cz - hh / 2 - ft / 2, mat);
      addExtPlaneX(ft, hh, x, cy - ww / 2 - ft / 2, cz, mat);
    } else {
      addExtPlaneX(ww + ft * 2, ft, x, cy, cz + hh / 2 + ft / 2, mat);
      addExtPlaneX(ww + ft * 2, ft, x, cy, cz - hh / 2 - ft / 2, mat);
      addExtPlaneX(ft, hh, x, cy - ww / 2 - ft / 2, cz, mat);
      addExtPlaneX(ft, hh, x, cy + ww / 2 + ft / 2, cz, mat);
    }
  };
  const addOutFrameY = (cx, y, cz, ww, hh, ft = 12, mat = extOnlyDarkFrameMatY) => {
    addExtPlaneY(ww + ft * 2, ft, cx, y, cz + hh / 2 + ft / 2, mat);
    addExtPlaneY(ww + ft * 2, ft, cx, y, cz - hh / 2 - ft / 2, mat);
    addExtPlaneY(ft, hh, cx - ww / 2 - ft / 2, y, cz, mat);
    addExtPlaneY(ft, hh, cx + ww / 2 + ft / 2, y, cz, mat);
  };

  // 1F〜4F 東側ALCレンガ翼の縦並び貫通透明窓 4段 (右側 y=-210 へ移動、x=2302.4に統一、室内側にも同サイズ窓枠・窓台・クリアガラスを配置)
  for (const { cz, xIn } of [
    { cz: -250, xIn: 2226 },
    { cz: 250, xIn: 2175 },
    { cz: 750, xIn: 2178 },
    { cz: 1250, xIn: 2178 },
  ]) {
    const wy = -210, ww = 210, wh = 320;
    const xOut = 2302.4;
    const wallDepth = xOut - xIn;
    const xMid = (xIn + xOut) / 2;
    // 外側アルミサッシ枠 + 室内側アルミサッシ枠
    addOpenFrameX(xOut + 1.1, wy, cz, ww, wh, 10, extWinFrameMat);
    addOpenFrameX(xIn - 2.5, wy, cz, ww, wh, 10, extWinFrameMat);
    // 壁厚部の四方額縁（窓台・まぐさ・左右縦枠）
    addExtClad(wallDepth + 2, ww + 6, 6, xMid, wy, cz - wh / 2 - 2, entranceWallMat);
    addExtClad(wallDepth + 2, ww + 6, 6, xMid, wy, cz + wh / 2 + 2, entranceWallMat);
    addExtClad(wallDepth + 2, 6, wh + 4, xMid, wy - ww / 2 - 2, cz, entranceWallMat);
    addExtClad(wallDepth + 2, 6, wh + 4, xMid, wy + ww / 2 + 2, cz, entranceWallMat);
    // 室内・室外から透けるクリアガラス板 + 転落防止当たり判定
    addExtClad(4, ww, wh, xMid, wy, cz, extWinGlassMat);
    solids.push({ cx: xMid, cy: wy, hw: wallDepth / 2 + 4, hh: ww / 2 + 4, a: 0, z0: cz - wh / 2, z1: cz + wh / 2, open: false });
  }

  // 5F 外壁ポリゴン (IMG_1543 赤線準拠: 凸・凹みのない 直線→斜め→直線 ライン)
  // 頂点: (-1580,676) -> (2302.4,676) -> (2302.4,1400) -> (200,1400) -> (-1130,2552) -> (-1580,2552)
  // ※ 4F三角ベランダ (x:200..1460, y:1400..2750) の上には5F床・屋根を作らない
  const addPolyDeck = (pts, zTop, thick, mat) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 3700) / 1400, (pos.getY(i) - 650) / 1400);
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = zTop - thick;
    world.add(mesh);
  };
  const addRailSeg = (x0, y0, x1, y1, zFloor, h = 155) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 10) return;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    for (const rz of [zFloor + h, zFloor + h * 0.56, zFloor + h * 0.22]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 4.8, 4.8), extRailMat);
      bar.position.set(mx, my, rz);
      bar.rotation.z = ang;
      world.add(bar);
    }
    const posts = Math.max(2, Math.round(len / 280) + 1);
    for (let p = 0; p < posts; p++) {
      const t = p / Math.max(1, posts - 1);
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const post = new THREE.Mesh(new THREE.BoxGeometry(6, 6, h), extRailMat);
      post.position.set(px, py, zFloor + h / 2);
      world.add(post);
    }
    // ベランダ柵の落下防止当たり判定 (端の支柱と壁との微小な隙間もすり抜けないよう +12 余裕を確保)
    solids.push({ cx: mx, cy: my, hw: len / 2 + 12, hh: 10, a: ang, z0: zFloor, z1: zFloor + h + 60, open: false });
  };
  const addUmbrella = (ux, uy, uz, radius = 210, poleH = 310) => {
    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, poleH, 10), extCorniceDarkMat);
    umbPole.rotation.x = Math.PI / 2;
    umbPole.position.set(ux, uy, uz + poleH / 2);
    world.add(umbPole);
    const umbBase = new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 14, 16), extCorniceDarkMat);
    umbBase.rotation.x = Math.PI / 2;
    umbBase.position.set(ux, uy, uz + 7);
    world.add(umbBase);
    const umbCanopy = new THREE.Mesh(
      new THREE.ConeGeometry(radius, 82, 8),
      new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.86, metalness: 0.06, side: THREE.DoubleSide })
    );
    umbCanopy.rotation.x = Math.PI / 2;
    umbCanopy.position.set(ux, uy, uz + poleH + 24);
    world.add(umbCanopy);
  };

  // 1) 5F 東面 (x=2302.4, y=-560..1400, z=1500..1980) + リアル貫通透明窓3枚 (女更衣室y=1060 / 中央和室y=420 / 男更衣室y=-240) + フラッシュ白笠木
  {
    const east5WinYs = [1060, 420, -240];
    const winW = 240, winZ0 = 1595, winZ1 = 1895, winH = winZ1 - winZ0, winCz = (winZ0 + winZ1) / 2;
    const east5Sh = new THREE.Shape();
    east5Sh.moveTo(-560, 1500);
    east5Sh.lineTo(1400, 1500);
    east5Sh.lineTo(1400, 1980);
    east5Sh.lineTo(-560, 1980);
    east5Sh.closePath();
    for (const wy of east5WinYs) {
      const hole = new THREE.Path();
      hole.moveTo(wy - winW / 2, winZ0);
      hole.lineTo(wy - winW / 2, winZ1);
      hole.lineTo(wy + winW / 2, winZ1);
      hole.lineTo(wy + winW / 2, winZ0);
      hole.closePath();
      east5Sh.holes.push(hole);
    }
    const east5Geo = new THREE.ShapeGeometry(east5Sh);
    const pos5E = east5Geo.getAttribute('position');
    const uv5E = east5Geo.getAttribute('uv');
    for (let i = 0; i < pos5E.count; i++) {
      uv5E.setXY(i, (pos5E.getX(i) + 560) / 280, (pos5E.getY(i) - 1500) / 280);
    }
    uv5E.needsUpdate = true;
    const east5Mat = makeExtTexMat('proc:extdark', 1, 1, 0.90);
    const east5Mesh = new THREE.Mesh(east5Geo, east5Mat);
    east5Mesh.rotation.order = 'ZYX';
    east5Mesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    east5Mesh.position.set(2302.4, 0, 0);
    world.add(east5Mesh);

    const winDepth = 2302.4 - 2284;
    const winMidX = (2284 + 2302.4) / 2;
    const revealWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b2419, roughness: 0.45, metalness: 0.06, side: THREE.DoubleSide });
    for (const wy of east5WinYs) {
      addOpenFrameX(2302.4, wy, winCz, winW, winH, 10, extWinFrameMat);
      // 窓枠奥行きの四方見込み (室内側 x=2284 〜 室外側 x=2302.4)
      addExtClad(winDepth + 2, winW + 4, 5, winMidX, wy, winZ0 - 1.5, revealWoodMat);
      addExtClad(winDepth + 2, winW + 4, 5, winMidX, wy, winZ1 + 1.5, revealWoodMat);
      addExtClad(winDepth + 2, 5, winH + 4, winMidX, wy - winW / 2 - 1.5, winCz, revealWoodMat);
      addExtClad(winDepth + 2, 5, winH + 4, winMidX, wy + winW / 2 + 1.5, winCz, revealWoodMat);
      // 室内外から透けて外が見えるクリアガラス板
      addExtClad(3, winW, winH, winMidX, wy, winCz, extWinGlassMat);
    }
  }
  addExtClad(16, 1960, 18, 2294.4, 420, 1989, extTrimWhiteMat);

  // 2) 5F 南面フロント張り出し (y=1400, x=200..2302.4: 斜めフェンス角 x=200 まで拡張) + 軒裏 + 透明窓 + 西返し壁(x=200, y:1220..1400)
  const roughBlackMatFront = makeExtTexMat('proc:extdark', 2102.4 / 280, 480 / 280, 0.90);
  addExtPlaneY(2102.4, 480, (200 + 2302.4) / 2, 1400, 1740, roughBlackMatFront);
  addExtClad(2102.4, 16, 18, (200 + 2302.4) / 2, 1392, 1989, extTrimWhiteMat);
  addExtClad(2102.4, 640, 14, 1251.2, 1080, 1498, extSoffitMat);
  addFramedWinY(1680, 1400.5, 1745, 240, 300);
  // 太くした白壁カベ外角 (x=200) の西面外装 (y:1220..1400)
  addExtPlaneX(180, 480, 198, 1310, 1740, roughBlackMatX);
  addExtClad(16, 180, 18, 206, 1310, 1989, extTrimWhiteMat);

  // 3) 5F 屋根上面スラブ（左端トレーニングルーム四角化 y=550..1520 & 太くした白壁カベ角 x=200 に一致: 屋外テラス上・4F三角ベランダ上は開放）
  addPolyDeck(
    [[-3572, 550], [-2886, 550], [-2886, -556], [2302.4, -556], [2302.4, 1400], [200, 1400], [200, 1220], [-2220, 1220], [-2220, 1520], [-3572, 1520]],
    1986,
    14,
    extSoffitMat
  );

  // 4) 5F ポリゴン床 (4F三角ベランダ上には床を作らない) + 西側〜南側オープンテラス (3F/4F外壁 y=2750・角(-875,2750)と面一)
  addPolyDeck([[-875, 676], [1425, 676], [1425, 1400], [200, 1400], [-875, 2750]], 1510, 10, deckMat5);
  addPolyDeck([[-3573, 676], [-875, 676], [-875, 2750], [-3573, 2750]], 1511.5, 10, deckMat5);
  // 5F 歩行判定AABB（西側・南側・斜めテラス全域を細かい連続短冊で隙間ゼロにカバー）
  floorBoxes.push({ cx: (-3573 + -875) / 2, cy: (676 + 2750) / 2, hw: (-875 - -3573) / 2, hh: (2750 - 676) / 2, a: 0, top: 15.115 });
  floorBoxes.push({ cx: (-875 + 1425) / 2, cy: (676 + 1400) / 2, hw: (1425 - -875) / 2, hh: (1400 - 676) / 2, a: 0, top: 15.10 });
  for (let i = 0; i < 24; i++) {
    const t0 = i / 24;
    const t1 = (i + 1) / 24;
    const sx0 = -875 + (200 - -875) * t0;
    const sx1 = -875 + (200 - -875) * t1;
    const yMax = 2750 + (1400 - 2750) * t0 + 10; // 斜め手すり線まで余白込みで隙間なくカバー
    const yMin = 1390;
    floorBoxes.push({
      cx: (sx0 + sx1) / 2,
      cy: (yMin + yMax) / 2,
      hw: (sx1 - sx0) / 2 + 8,
      hh: (yMax - yMin) / 2,
      a: 0,
      top: 15.10,
    });
  }
  // 5F 屋外テラス外周フェンス (西 y:1520..2750・南 y=2750・斜め南東辺 (-875,2750)->(200,1400) の一本構成)
  addRailSeg(-3573, 1520, -3573, 2750, 1511.5);
  addRailSeg(-3573, 2750, -875, 2750, 1511.5);
  addRailSeg(-875, 2750, 200, 1400, 1511.5);
  // 5F 室内(中央ムラサキ部屋・男女更衣室・ラウンジバー・キッチン・トレーニングルーム) & 西側テラス詳細
  const floor5 = buildFloor5({
    world,
    solids,
    floorBoxes,
    extTrimWhiteMat,
    roughBlackMat: roughBlackMatX,
    extSoffitMat,
    css3d: signageCSS3D,
  });

  // ===== 1F〜3F 吹き抜け室内側の木目茶色統一 (proc:woodwall で既存wood壁と完全同色・同スケール) =====
  const woodWallBaseTex = getTex('proc:woodwall');
  const makeLobbyWoodTex = (repX = 1, repY = 1) => {
    if (!woodWallBaseTex || typeof woodWallBaseTex.clone !== 'function') return woodWallBaseTex;
    const t = woodWallBaseTex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.needsUpdate = true;
    return t;
  };
  const scaleShapeWoodUV = (geo) => {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / 260, pos.getY(i) / 420);
    }
    uv.needsUpdate = true;
    return geo;
  };
  const lobbyWoodTexShape = makeLobbyWoodTex(1, 1);
  const lobbyWoodFrontMat = new THREE.MeshStandardMaterial({ map: lobbyWoodTexShape, roughness: 0.72, metalness: 0.04, side: THREE.FrontSide });
  const lobbyWoodBackMat = new THREE.MeshStandardMaterial({ map: lobbyWoodTexShape, roughness: 0.72, metalness: 0.04, side: THREE.BackSide });
  const lobbyWoodCeilMat = new THREE.MeshStandardMaterial({ map: makeLobbyWoodTex(565 / 260, 1176.5 / 420), roughness: 0.72, metalness: 0.04, side: THREE.DoubleSide });
  // 3F吹き抜け天面の段差を消すフラットな木目天井面（南端 y=2618・東端 x=1460）
  const lobbyCeilMesh = new THREE.Mesh(new THREE.PlaneGeometry(565, 1240.5), lobbyWoodCeilMat);
  lobbyCeilMesh.position.set(1177.5, 1997.75, 998.5);
  world.add(lobbyCeilMesh);

  // ===== 外装正面: 南面全体(辺ごと)を上部 y=2620 → 下部 y=2465 へ傾斜 + 左側面返し壁を広角に開いて4F斜め壁下端と完全一致(三角隙間ゼロ) =====
  const SOUTH_Y_TOP = 2620;
  const SOUTH_Y_BOT = 2465; // 傾斜強化 (Δy = 155 / Δz = 1500, 約5.9°)
  const SOUTH_TILT_H = 1500;
  const SOUTH_TILT_ANG = Math.atan2(SOUTH_Y_TOP - SOUTH_Y_BOT, SOUTH_TILT_H);
  const SOUTH_TILT_COS = Math.cos(SOUTH_TILT_ANG);
  const toSouthLocalZ = (zWorld) => (zWorld - 1000) / SOUTH_TILT_COS;
  // 4F斜め壁((-875,2750)->(200,1400), 厚み22)の外側面が y=SOUTH_Y_TOP と交わるX座標、および左側面壁が完全平面になる下端X座標
  const CHEEK_X_FRONT = -875;
  const CHEEK_Y_FRONT = 2751.4;
  const CHEEK_X_TOP = -757.4; // y=2620 での4F斜め壁外側面位置
  const CHEEK_X_BOT = CHEEK_X_FRONT + ((CHEEK_X_TOP - CHEEK_X_FRONT) * (CHEEK_Y_FRONT - SOUTH_Y_BOT)) / (CHEEK_Y_FRONT - SOUTH_Y_TOP);

  // 1F〜3F 正面東外壁 (外側: 白 / 内側: 全面木目) — 左辺が z=1000(y=2620) → z=-500(y=2465) へ傾斜
  {
    const eastEntSh = new THREE.Shape();
    eastEntSh.moveTo(1401, -10);
    eastEntSh.lineTo(2325, -10);
    eastEntSh.lineTo(2325, -500);
    eastEntSh.lineTo(SOUTH_Y_BOT, -500);
    eastEntSh.lineTo(SOUTH_Y_TOP, 1000);
    eastEntSh.lineTo(1401, 1000);
    eastEntSh.closePath();
    for (const [hy0, hy1, hz0, hz1] of [[1425, 2325, 50, 500], [1406, 2306, 550, 995]]) {
      const p = new THREE.Path();
      p.moveTo(hy0, hz0);
      p.lineTo(hy0, hz1);
      p.lineTo(hy1, hz1);
      p.lineTo(hy1, hz0);
      p.closePath();
      eastEntSh.holes.push(p);
    }
    const eastEntMesh = new THREE.Mesh(new THREE.ShapeGeometry(eastEntSh), extOnlyWhiteMatX);
    eastEntMesh.rotation.order = 'ZYX';
    eastEntMesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    eastEntMesh.position.set(1464, 0, 0);
    world.add(eastEntMesh);
    // 室内側(-X)に隙間なく貼る木目内壁（外側の白壁に影響しない BackSide）
    const eastEntInMesh = new THREE.Mesh(scaleShapeWoodUV(new THREE.ShapeGeometry(eastEntSh)), lobbyWoodBackMat);
    eastEntInMesh.rotation.order = 'ZYX';
    eastEntInMesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    eastEntInMesh.position.set(1462.4, 0, 0);
    world.add(eastEntInMesh);
  }
  // 2F・3F 正面エントランス上の透明窓（左側縦黒枠ラインは skipLeft=true で撤去済み）
  addOutFrameX(1465.2, 1875, 275, 900, 450, 12, extOnlyDarkFrameMatX, true);
  addExtPlaneX(900, 450, 1462, 1875, 275, extWinDarkMat);
  addOutFrameX(1465.2, 1856, 772.5, 900, 445, 12, extOnlyDarkFrameMatX, true);
  addExtPlaneX(900, 445, 1462, 1856, 772.5, extWinDarkMat);

  // 吹き抜け西端(x=-710.5)の室内側木目シール（傾斜南壁の斜めエッジまで隙間なく木目で統一）
  {
    const westInSh = new THREE.Shape();
    westInSh.moveTo(2317, -500);
    westInSh.lineTo(SOUTH_Y_BOT - 1, -500);
    westInSh.lineTo(SOUTH_Y_TOP - 1, 1000);
    westInSh.lineTo(2317, 1000);
    westInSh.closePath();
    const westInMesh = new THREE.Mesh(scaleShapeWoodUV(new THREE.ShapeGeometry(westInSh)), lobbyWoodFrontMat);
    westInMesh.rotation.order = 'ZYX';
    westInMesh.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    westInMesh.position.set(-710.5, 0, 0);
    world.add(westInMesh);
  }

  // 1F吹き抜け西壁(x=-712, y=780..2463) 下部の段差(高さ約10cm×出っ張り約10cm) + 隠しRGB間接照明(夜間カラー変化発光)
  {
    const coveY0 = 780;
    const coveY1 = 2463;
    const coveLen = coveY1 - coveY0;
    const coveCy = (coveY0 + coveY1) / 2;
    const baseZ = GROUND_1F; // -490
    const stepH = 16;        // 約10cm段差
    const stepD = 16;        // 約10cm出っ張り (x:-711..-695)
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.42, metalness: 0.14 });
    const trimEdgeMat = new THREE.MeshStandardMaterial({ color: 0x565b63, roughness: 0.30, metalness: 0.55 });

    // 段差ベース底板 & 手前立ち上がりリップ (壁側 x=-711..-704 にLEDを隠す溝を形成)
    const coveBase = new THREE.Mesh(new THREE.BoxGeometry(stepD, coveLen, 6), stepMat);
    coveBase.position.set(-711 + stepD / 2, coveCy, baseZ + 3);
    const coveLip = new THREE.Mesh(new THREE.BoxGeometry(9, coveLen, stepH), stepMat);
    coveLip.position.set(-699.5, coveCy, baseZ + stepH / 2);
    const coveEdge = new THREE.Mesh(new THREE.BoxGeometry(1.8, coveLen, 1.8), trimEdgeMat);
    coveEdge.position.set(-695.2, coveCy, baseZ + stepH - 0.9);
    // 両端塞ぎキャップ
    const capN = new THREE.Mesh(new THREE.BoxGeometry(stepD, 4, stepH), stepMat);
    capN.position.set(-711 + stepD / 2, coveY0 + 2, baseZ + stepH / 2);
    const capS = new THREE.Mesh(new THREE.BoxGeometry(stepD, 4, stepH), stepMat);
    capS.position.set(-711 + stepD / 2, coveY1 - 2, baseZ + stepH / 2);
    world.add(coveBase, coveLip, coveEdge, capN, capS);

    // 溝の奥に隠したLEDテープ発光部
    const coveStripMat = new THREE.MeshBasicMaterial({ color: 0x00e0ff, transparent: true, opacity: 0.0 });
    const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(3.5, coveLen - 12, 3.0), coveStripMat);
    coveStrip.position.set(-708.2, coveCy, baseZ + 9.5);
    world.add(coveStrip);

    // 壁面を上方へ滑らかに照らし上げる間接光ウォッシュ (下端が明るく上へ減衰)
    const wallWashTex = makeCanvasTex(64, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, h, 0, 0);
      gr.addColorStop(0.0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.16, 'rgba(255,255,255,0.68)');
      gr.addColorStop(0.42, 'rgba(255,255,255,0.26)');
      gr.addColorStop(0.75, 'rgba(255,255,255,0.06)');
      gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }, false);
    const wallWashMat = new THREE.MeshBasicMaterial({
      map: wallWashTex,
      color: 0x00e0ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const wallWashH = 260;
    const wallWash = new THREE.Mesh(new THREE.PlaneGeometry(coveLen - 16, wallWashH), wallWashMat);
    wallWash.rotation.order = 'ZYX';
    wallWash.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    wallWash.position.set(-709.6, coveCy, baseZ + stepH - 2 + wallWashH / 2);
    wallWash.renderOrder = 2;
    world.add(wallWash);

    // 段差前の大理石床へ滲む間接光反射
    const floorSpillTex = makeCanvasTex(128, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0.0, 'rgba(255,255,255,0.72)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.25)');
      gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }, false);
    const floorSpillMat = new THREE.MeshBasicMaterial({
      map: floorSpillTex,
      color: 0x00e0ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const floorSpill = new THREE.Mesh(new THREE.PlaneGeometry(96, coveLen - 16), floorSpillMat);
    floorSpill.position.set(-695 + 48, coveCy, baseZ + 1.4);
    floorSpill.renderOrder = 2;
    world.add(floorSpill);

    // 壁＆大理石床を実際に照らすカラー連動PointLight × 2灯
    const coveLight1 = new THREE.PointLight(0x00e0ff, 0, 12, 1.5);
    coveLight1.position.set(-668, 1260, baseZ + 38);
    const coveLight2 = new THREE.PointLight(0x00e0ff, 0, 12, 1.5);
    coveLight2.position.set(-668, 2000, baseZ + 38);
    world.add(coveLight1, coveLight2);

    nightLighting.rgbCove = {
      strip: coveStrip,
      stripMat: coveStripMat,
      wallWash,
      wallWashMat,
      floorSpill,
      floorSpillMat,
      lights: [coveLight1, coveLight2],
    };
  }

  // 正面南の傾斜ファサード一式（白外壁・内側全面木目・3段サッシ枠・3段ガラス窓を辺ごと一体で傾斜）
  {
    const southGroup = new THREE.Group();
    southGroup.position.set(0, SOUTH_Y_TOP, 1000);
    southGroup.rotation.x = -SOUTH_TILT_ANG;
    world.add(southGroup);

    const lzBot = toSouthLocalZ(-500);
    const southEntSh = new THREE.Shape();
    // 左辺を広角の左側面返し壁 (CHEEK_X_BOT -> CHEEK_X_TOP) と隙間・はみ出しゼロで接続
    southEntSh.moveTo(CHEEK_X_BOT, lzBot);
    southEntSh.lineTo(1464, lzBot);
    southEntSh.lineTo(1464, 0);
    southEntSh.lineTo(CHEEK_X_TOP, 0);
    southEntSh.closePath();
    const southWinRanges = [[-490, -10], [50, 500], [550, 995]];
    for (const [wz0, wz1] of southWinRanges) {
      const lz0 = toSouthLocalZ(wz0);
      const lz1 = toSouthLocalZ(wz1);
      const p = new THREE.Path();
      p.moveTo(-325, lz0);
      p.lineTo(-325, lz1);
      p.lineTo(968, lz1);
      p.lineTo(968, lz0);
      p.closePath();
      southEntSh.holes.push(p);
    }
    // 外側(+Y_local): 白外壁 (BackSide)
    const southOutMesh = new THREE.Mesh(new THREE.ShapeGeometry(southEntSh), extOnlyWhiteMatY);
    southOutMesh.rotation.x = Math.PI / 2;
    southGroup.add(southOutMesh);
    // 内側(-Y_local): 木目茶色内壁 (FrontSide) — 西壁 x=-710.5 の外へ飛び出さず、吹き抜け内を隙間なくカバー
    const southInSh = new THREE.Shape();
    southInSh.moveTo(-712, lzBot);
    southInSh.lineTo(1464, lzBot);
    southInSh.lineTo(1464, 0);
    southInSh.lineTo(-712, 0);
    southInSh.closePath();
    for (const [wz0, wz1] of southWinRanges) {
      const lz0 = toSouthLocalZ(wz0);
      const lz1 = toSouthLocalZ(wz1);
      const p = new THREE.Path();
      p.moveTo(-325, lz0);
      p.lineTo(-325, lz1);
      p.lineTo(968, lz1);
      p.lineTo(968, lz0);
      p.closePath();
      southInSh.holes.push(p);
    }
    const southInMesh = new THREE.Mesh(scaleShapeWoodUV(new THREE.ShapeGeometry(southInSh)), lobbyWoodFrontMat);
    southInMesh.rotation.x = Math.PI / 2;
    southInMesh.position.y = -2.2;
    southGroup.add(southInMesh);

    // 3段の傾斜ガラス窓＋黒サッシ枠（内外両方から立体的に見える BoxGeometry 枠）
    const southFrameMat = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.38, metalness: 0.42 });
    const winCx = 321.5;
    const winW = 1293;
    const ft = 12;
    for (const [wz0, wz1] of southWinRanges) {
      const lz0 = toSouthLocalZ(wz0);
      const lz1 = toSouthLocalZ(wz1);
      const lcz = (lz0 + lz1) / 2;
      const lhh = lz1 - lz0;
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(winW + ft * 2, 10, ft), southFrameMat);
      barTop.position.set(winCx, -1, lz1 + ft / 2);
      const barBot = new THREE.Mesh(new THREE.BoxGeometry(winW + ft * 2, 10, ft), southFrameMat);
      barBot.position.set(winCx, -1, lz0 - ft / 2);
      const barL = new THREE.Mesh(new THREE.BoxGeometry(ft, 10, lhh), southFrameMat);
      barL.position.set(winCx - winW / 2 - ft / 2, -1, lcz);
      const barR = new THREE.Mesh(new THREE.BoxGeometry(ft, 10, lhh), southFrameMat);
      barR.position.set(winCx + winW / 2 + ft / 2, -1, lcz);
      southGroup.add(barTop, barBot, barL, barR);
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(winW, lhh), extWinDarkMat);
      glassPane.rotation.x = Math.PI / 2;
      glassPane.position.set(winCx, -1.2, lcz);
      southGroup.add(glassPane);
    }
    // 傾斜南壁の階別当たり判定（室内からガラスを突き抜けないよう保護）
    const dyThird = (SOUTH_Y_TOP - SOUTH_Y_BOT) / 3;
    solids.push({ cx: (CHEEK_X_BOT + 1464) / 2, cy: SOUTH_Y_BOT, hw: (1464 - CHEEK_X_BOT) / 2, hh: 12, a: 0, z0: -500, z1: 0, open: false });
    solids.push({ cx: (CHEEK_X_BOT + 1464) / 2, cy: SOUTH_Y_BOT + dyThird, hw: (1464 - CHEEK_X_BOT) / 2, hh: 12, a: 0, z0: 0, z1: 500, open: false });
    solids.push({ cx: (CHEEK_X_TOP + 1464) / 2, cy: SOUTH_Y_BOT + dyThird * 2, hw: (1464 - CHEEK_X_TOP) / 2, hh: 12, a: 0, z0: 500, z1: 1000, open: false });
  }

  // 左翼突出部 (-875, 2751.4) から斜め南壁へ角度を広げて接続する完全平面の白返し壁 (4F斜め壁外側面直下に密着・三角隙間を完全解消)
  {
    const cheekGeo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      CHEEK_X_FRONT, CHEEK_Y_FRONT, -500,
      CHEEK_X_BOT,   SOUTH_Y_BOT,   -500,
      CHEEK_X_TOP,   SOUTH_Y_TOP,   1000,
      CHEEK_X_FRONT, CHEEK_Y_FRONT, -500,
      CHEEK_X_TOP,   SOUTH_Y_TOP,   1000,
      CHEEK_X_FRONT, CHEEK_Y_FRONT, 1000,
    ]);
    cheekGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    cheekGeo.computeVertexNormals();
    const cheekMesh = new THREE.Mesh(cheekGeo, entranceWallMat);
    world.add(cheekMesh);
    // 屋外1Fのすり抜け防止OBB当たり判定
    const ckDx = CHEEK_X_BOT - CHEEK_X_FRONT;
    const ckDy = SOUTH_Y_BOT - CHEEK_Y_FRONT;
    solids.push({
      cx: (CHEEK_X_FRONT + CHEEK_X_BOT) / 2,
      cy: (CHEEK_Y_FRONT + SOUTH_Y_BOT) / 2,
      hw: Math.hypot(ckDx, ckDy) / 2,
      hh: 10,
      a: Math.atan2(ckDy, ckDx),
      z0: -500,
      z1: 1000,
      open: false,
    });
  }
  // 3F上端の濃チャコール笠木ライン（傾斜南壁上端 y=2617 / 4F斜め壁外側面 x=-757 で止めて室内貫通・隙間を防止）
  addExtClad(1469 - CHEEK_X_TOP, 24, 22, (CHEEK_X_TOP + 1469) / 2, SOUTH_Y_TOP - 3, 1004, extCorniceDarkMat);
  addExtClad(24, SOUTH_Y_TOP + 8 - 1396, 22, 1462, (1396 + SOUTH_Y_TOP + 8) / 2, 1004, extCorniceDarkMat);

  // ===== 青丸: 4F 南東「三角形のベランダ」（南端 y=2614、斜め壁外側面 x=-757 の手前で床・柵を綺麗に止める） =====
  const V4_SOUTH_Y = SOUTH_Y_TOP - 6; // 2614
  addPolyDeck([[200, 1400], [1460, 1400], [1460, V4_SOUTH_Y], [CHEEK_X_TOP - 1, V4_SOUTH_Y]], 1011.5, 10, deckMat4);
  // 4F 室内南拡張床 (y:2550..2740, x:-3573..-875) + 角の三角床 ((-875,2550)-(-718,2550)-(-875,2750))
  // 周囲の4F床([1645] 屋根: proc:carpet4f, 420GD周期)と完全に同じ柄・スケール・位相に合わせる
  {
    const c4Base = getTex('proc:carpet4f');
    const c4Tex = c4Base && typeof c4Base.clone === 'function' ? c4Base.clone() : c4Base;
    if (c4Tex) {
      c4Tex.wrapS = c4Tex.wrapT = THREE.RepeatWrapping;
      c4Tex.repeat.set(1, 1);
      c4Tex.needsUpdate = true;
    }
    const f4CarpetMat = new THREE.MeshStandardMaterial({
      map: c4Tex,
      roughness: 0.90,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    const f4UndersideMat = new THREE.MeshStandardMaterial({
      color: 0xebeae4,
      roughness: 0.90,
      metalness: 0.01,
      side: THREE.DoubleSide,
    });
    const add4FCarpetPoly = (pts, zTop, thick) => {
      const sh = new THREE.Shape();
      sh.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
      const pos = geo.getAttribute('position');
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) - (-3657)) / 420, -(pos.getY(i) - 724) / 420);
      }
      uv.needsUpdate = true;
      const m = new THREE.Mesh(geo, f4CarpetMat);
      m.position.z = zTop - thick;
      world.add(m);
      const under = new THREE.Mesh(new THREE.ShapeGeometry(sh), f4UndersideMat);
      under.position.z = zTop - thick - 0.4;
      world.add(under);
    };
    add4FCarpetPoly([[-3573, 2550], [-875, 2550], [-875, 2750], [-3573, 2750]], 1010, 10);
    add4FCarpetPoly([[-875, 2550], [-718, 2550], [-875, 2750]], 1010, 10);
  }
  floorBoxes.push({ cx: (-3573 + -875) / 2, cy: (2550 + 2740) / 2, hw: (-875 - -3573) / 2, hh: (2740 - 2550) / 2, a: 0, top: 10.10 });
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6;
    const t1 = (i + 1) / 6;
    const sx0 = -875 + (-718 - -875) * t0;
    const sx1 = -875 + (-718 - -875) * t1;
    const yMax = 2750 + (2550 - 2750) * t0 + 8;
    const yMin = 2545;
    floorBoxes.push({ cx: (sx0 + sx1) / 2, cy: (yMin + yMax) / 2, hw: (sx1 - sx0) / 2 + 6, hh: (yMax - yMin) / 2, a: 0, top: 10.10 });
  }
  // 歩行判定用AABB (ベランダ全域＋ドア敷居付近をカバー)
  floorBoxes.push({ cx: 1120, cy: 2270, hw: 340, hh: 345, a: 0, top: 10.115 });
  floorBoxes.push({ cx: 550, cy: 2410, hw: 440, hh: 205, a: 0, top: 10.115 });
  floorBoxes.push({ cx: -140, cy: 2470, hw: 510, hh: 145, a: 0, top: 10.115 });
  floorBoxes.push({ cx: 567.5, cy: 1975, hw: 360, hh: 360, a: 0, top: 10.115 });
  floorBoxes.push({ cx: 220, cy: 1920, hw: 520, hh: 520, a: 0, top: 10.115 });
  floorBoxes.push({ cx: -380, cy: 2260, hw: 440, hh: 355, a: 0, top: 10.115 });
  // 外周シルバー手すり (東側 y:1400..2614・南側 x:1460..-740 で縦棒エンド支柱を立て、壁面 x=-757 の手前にわずかな隙間を確保)
  addRailSeg(1460, 1400, 1460, V4_SOUTH_Y, 1011.5);
  addRailSeg(1460, V4_SOUTH_Y, -740, V4_SOUTH_Y, 1011.5);

  // 4F 斜め白壁（3F外壁と面一の角 (-875,2750) -> (200,1400)）+ タッチ/クリック開閉式2枚引き違いガラス扉
  const d0x = -875, d0y = 2750;
  const d1x = 200, d1y = 1400;
  const ddx = d1x - d0x;
  const ddy = d1y - d0y;
  const dlen = Math.hypot(ddx, ddy);
  const dAng = Math.atan2(ddy, ddx);
  const dux = ddx / dlen, duy = ddy / dlen;
  const dmx = (d0x + d1x) / 2;
  const dmy = (d0y + d1y) / 2;

  const bDoorW = 620;   // 引き違いガラス扉の開口幅
  const bDoorH = 380;   // 扉の高さ (z: 1010..1390)
  const bDoorCenterT = 0.5;
  const bDoorCx = d0x + ddx * bDoorCenterT;
  const bDoorCy = d0y + ddy * bDoorCenterT;
  const sideLenL = dlen * bDoorCenterT - bDoorW / 2;
  const sideLenR = dlen * (1 - bDoorCenterT) - bDoorW / 2;

  // 左右の白壁（開口部を除いて配置）+ 上部白垂れ壁 (z: 1390..1499)
  const addDiagSeg = (distAlong, segLen, z0, z1, thick = 22, mat = entranceWallMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(segLen, thick, z1 - z0), mat);
    m.position.set(d0x + dux * distAlong, d0y + duy * distAlong, (z0 + z1) / 2);
    m.rotation.z = dAng;
    world.add(m);
    return m;
  };
  addDiagSeg(sideLenL / 2, sideLenL, 1010, 1499);
  addDiagSeg(dlen - sideLenR / 2, sideLenR, 1010, 1499);
  addDiagSeg(dlen * bDoorCenterT, bDoorW, 1010 + bDoorH, 1499);

  // 左右白壁の回転OBB当たり判定
  solids.push({ cx: d0x + dux * (sideLenL / 2), cy: d0y + duy * (sideLenL / 2), hw: sideLenL / 2, hh: 12, a: dAng, z0: 1010, z1: 1500, open: false });
  solids.push({ cx: d0x + dux * (dlen - sideLenR / 2), cy: d0y + duy * (dlen - sideLenR / 2), hw: sideLenR / 2, hh: 12, a: dAng, z0: 1010, z1: 1500, open: false });

  // 4F 南東ベランダ北面の白壁 (y=1400, x:192..1472, z:1010..1499: 斜め白壁角(200,1400)〜東柱(1460,1400)を隙間なく塞ぐ)
  const f4SouthWall = new THREE.Mesh(new THREE.BoxGeometry(1280, 22, 489), entranceWallMat);
  f4SouthWall.position.set(832, 1400, (1010 + 1499) / 2);
  world.add(f4SouthWall);
  solids.push({ cx: 832, cy: 1400, hw: 640, hh: 12, a: 0, z0: 1010, z1: 1500, open: false });

  // 2枚引き違いガラス扉（青線: タッチ/クリック/Eキーで左右へスライド開閉しベランダに出られる）
  const balconyDoorGroup = new THREE.Group();
  balconyDoorGroup.position.set(bDoorCx, bDoorCy, 1010);
  balconyDoorGroup.rotation.z = dAng;
  world.add(balconyDoorGroup);

  const bFrameMat = new THREE.MeshStandardMaterial({ color: 0x383e46, roughness: 0.34, metalness: 0.58, side: THREE.DoubleSide });
  const bGlassMat = new THREE.MeshStandardMaterial({ color: 0xc8e5f5, roughness: 0.08, metalness: 0.14, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  const bHandleMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.25, metalness: 0.85, side: THREE.DoubleSide });
  // 外枠サッシ（上下レール・左右縦枠）
  const bFrameT = new THREE.Mesh(new THREE.BoxGeometry(bDoorW + 12, 26, 12), bFrameMat);
  bFrameT.position.set(0, 0, bDoorH - 6);
  const bFrameB = new THREE.Mesh(new THREE.BoxGeometry(bDoorW + 12, 28, 6), bFrameMat);
  bFrameB.position.set(0, 0, 3);
  const bFrameL = new THREE.Mesh(new THREE.BoxGeometry(12, 26, bDoorH), bFrameMat);
  bFrameL.position.set(-bDoorW / 2 - 6, 0, bDoorH / 2);
  const bFrameR = new THREE.Mesh(new THREE.BoxGeometry(12, 26, bDoorH), bFrameMat);
  bFrameR.position.set(bDoorW / 2 + 6, 0, bDoorH / 2);
  balconyDoorGroup.add(bFrameT, bFrameB, bFrameL, bFrameR);

  const balconyDoorPickables = [];
  const makeBalconyLeaf = (sign) => {
    const leafW = bDoorW / 2 + 6;
    const leafH = bDoorH - 14;
    const leaf = new THREE.Group();
    const yOff = sign < 0 ? -4 : 4;
    leaf.position.set(sign * (bDoorW / 4), yOff, leafH / 2 + 6);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 20, leafH - 20), bGlassMat);
    pane.rotation.x = Math.PI / 2;
    leaf.add(pane);
    const ft = 10;
    const bT = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, ft), bFrameMat); bT.position.z = leafH / 2 - ft / 2;
    const bB = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, ft), bFrameMat); bB.position.z = -leafH / 2 + ft / 2;
    const bL = new THREE.Mesh(new THREE.BoxGeometry(ft, 6, leafH), bFrameMat); bL.position.x = -leafW / 2 + ft / 2;
    const bR = new THREE.Mesh(new THREE.BoxGeometry(ft, 6, leafH), bFrameMat); bR.position.x = leafW / 2 - ft / 2;
    const hnd = new THREE.Mesh(new THREE.BoxGeometry(5, 10, 48), bHandleMat);
    hnd.position.set(sign < 0 ? leafW / 2 - 22 : -leafW / 2 + 22, 0, -10);
    leaf.add(bT, bB, bL, bR, hnd);
    for (const obj of [pane, bT, bB, bL, bR, hnd]) balconyDoorPickables.push(obj);
    balconyDoorGroup.add(leaf);
    return leaf;
  };
  const bLeafL = makeBalconyLeaf(-1);
  const bLeafR = makeBalconyLeaf(1);
  const bDoorSolid = { cx: bDoorCx, cy: bDoorCy, hw: bDoorW / 2, hh: 14, a: dAng, z0: 1010, z1: 1010 + bDoorH, open: false };
  solids.push(bDoorSolid);
  const balconyDoor = {
    open: false,
    amt: 0,
    pickables: balconyDoorPickables,
    toggle() { this.open = !this.open; },
    update(dt) {
      const target = this.open ? 1 : 0;
      const step = Math.min(1, dt * 4.5);
      this.amt += (target - this.amt) * step;
      if (Math.abs(target - this.amt) < 0.004) this.amt = target;
      const slide = this.amt * 270;
      bLeafL.position.x = -(bDoorW / 4) - slide;
      bLeafR.position.x = (bDoorW / 4) + slide;
      bDoorSolid.open = this.amt > 0.55;
    },
  };

  // 4F斜め白壁上端トリム（直上の5F斜めフェンス1本と一体接続・二重フェンス撤去）
  const diagCap = new THREE.Mesh(new THREE.BoxGeometry(dlen + 10, 28, 14), extTrimWhiteMat);
  diagCap.position.set(dmx, dmy, 1506);
  diagCap.rotation.z = dAng;
  world.add(diagCap);
  const fence5Mat = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.22, metalness: 0.72, side: THREE.DoubleSide });
  const addFence5F = (x0, y0, x1, y1, zFloor, h = 168) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 10) return;
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    for (const frac of [1.0, 0.74, 0.48, 0.24]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 5.6, 5.6), fence5Mat);
      bar.position.set(mx, my, zFloor + h * frac);
      bar.rotation.z = ang;
      world.add(bar);
    }
    const posts = Math.max(2, Math.round(len / 260) + 1);
    for (let p = 0; p < posts; p++) {
      const t = p / Math.max(1, posts - 1);
      const post = new THREE.Mesh(new THREE.BoxGeometry(7, 7, h), fence5Mat);
      post.position.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, zFloor + h / 2);
      world.add(post);
    }
  };
  // 4F 三角ベランダ上のダークチャコール パティオパラソル（張り出し軒下）
  addUmbrella(1010, 2260, 1011.5, 195, 290);

  // ===== 南正面 左翼（車庫上 y=2750 面一, x=-3650..-875: IMG_6894 準拠 2Fダーク外壁＋間接照明ニッチ＋ALCまぐさ＋3F〜4Fサッシ整合） =====
  const makeGarageCanvasTex = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // 1F〜3F 両脇のALCレンガ柱 (z=-500..1000 連続、添付写真の左右石張りピラスター)
  addExtPlaneY(375, 1500, -3512.5, 2752.4, 250, makeExtTexMat('proc:extbrick', 375 / 260, 1500 / 260, 0.85));
  addExtPlaneY(450, 1500, -1100, 2752.4, 250, makeExtTexMat('proc:extbrick', 450 / 260, 1500 / 260, 0.85));
  // 1F車庫開口上部のALC水平コンクリートまぐさ帯 (IMG_6894: 縦目地入りグレーパネル)
  const alcLintelTex = makeGarageCanvasTex(1024, 96, (ctx, w, h) => {
    ctx.fillStyle = '#c4c2be';
    ctx.fillRect(0, 0, w, h);
    const cols = 12;
    const cw = w / cols;
    for (let i = 0; i < cols; i++) {
      ctx.fillStyle = `rgba(${i % 2 === 0 ? 255 : 0},${i % 2 === 0 ? 255 : 0},${i % 2 === 0 ? 255 : 0},0.03)`;
      ctx.fillRect(i * cw, 0, cw, h);
      ctx.fillStyle = 'rgba(70,68,66,0.45)';
      ctx.fillRect(i * cw, 0, 3, h);
    }
    ctx.fillStyle = 'rgba(65,63,60,0.38)';
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 5, w, 5);
    for (let k = 0; k < 220; k++) {
      const gx = Math.random() * w;
      const gy = Math.random() * h;
      ctx.fillStyle = `rgba(90,88,85,${(Math.random() * 0.08).toFixed(3)})`;
      ctx.fillRect(gx, gy, 3 + Math.random() * 8, 2 + Math.random() * 4);
    }
  });
  addExtClad(2040, 68, 66, -2325, 2789, -33, new THREE.MeshStandardMaterial({ map: alcLintelTex, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide }));
  // 2F〜3F正面 同一ダークチャコール荒面スレート壁 (x=-3325..-1325, z=0..1000 連続、y=2754)
  const f23DarkPanelMat = makeExtTexMat('proc:extdark', 2000 / 280, 1000 / 280, 0.90);
  addExtClad(2000, 6, 1000, -2325, 2754, 500, f23DarkPanelMat);
  // 2F〜3F左右の白枠つき石貼り間接照明ニッチ × 2 (z=0..990 連続、特徴的なアンバー縦照明)
  const stoneNicheTex = makeGarageCanvasTex(160, 1024, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0.0, '#fff2d0');
    grad.addColorStop(0.16, '#e8a85a');
    grad.addColorStop(0.45, '#9d6b3b');
    grad.addColorStop(0.84, '#7d6952');
    grad.addColorStop(1.0, '#e8be78');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const s = Math.sin(x * 1.7 + y * 0.9) * Math.cos(y * 1.3 - x * 0.4);
        ctx.fillStyle = s > 0 ? 'rgba(255,244,210,0.16)' : 'rgba(55,34,16,0.22)';
        ctx.fillRect(x, y, 7, 6);
      }
    }
  });
  const warmGlowTex = makeGarageCanvasTex(160, 1024, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.88, 8, w / 2, h * 0.65, w * 1.35);
    g.addColorStop(0.0, 'rgba(255,242,196,0.92)');
    g.addColorStop(0.28, 'rgba(255,192,102,0.48)');
    g.addColorStop(0.70, 'rgba(255,152,58,0.14)');
    g.addColorStop(1.0, 'rgba(255,140,40,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const gTop = ctx.createRadialGradient(w / 2, h * 0.04, 4, w / 2, h * 0.08, w * 0.85);
    gTop.addColorStop(0.0, 'rgba(255,226,158,0.52)');
    gTop.addColorStop(1.0, 'rgba(255,180,90,0.0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, w, h);
  });
  const stoneNicheMat = new THREE.MeshStandardMaterial({
    map: stoneNicheTex,
    emissive: 0xffa644,
    emissiveMap: stoneNicheTex,
    emissiveIntensity: 0.62,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const warmGlowMat = new THREE.MeshBasicMaterial({
    map: warmGlowTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const nicheFixtureMat = new THREE.MeshStandardMaterial({ color: 0xb7bdc4, metalness: 0.65, roughness: 0.30, side: THREE.DoubleSide });
  for (const nx of [-2975, -1675]) {
    // 両脇の白フレーム柱 (2F〜3F 通し・角ばって前方へ張り出し y=2755..2823)
    addExtClad(28, 68, 996, nx - 64, 2789, 498, extTrimWhiteMat);
    addExtClad(28, 68, 996, nx + 64, 2789, 498, extTrimWhiteMat);
    // 縦長ストーンパネル＋アンバー光ウォッシュ (深い白枠ニッチの奥に配置)
    addExtClad(100, 6, 988, nx, 2758, 496, stoneNicheMat);
    const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(108, 984), warmGlowMat);
    glowPlane.rotation.x = Math.PI / 2;
    glowPlane.position.set(nx, 2762.8, 496);
    world.add(glowPlane);
    // 下部アップライト器具
    const lampBase = new THREE.Mesh(new THREE.BoxGeometry(26, 20, 14), nicheFixtureMat);
    lampBase.position.set(nx, 2768, 34);
    world.add(lampBase);
    const lampTube = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 24, 16), nicheFixtureMat);
    lampTube.position.set(nx, 2773, 46);
    world.add(lampTube);
    const lampLens = new THREE.Mesh(new THREE.CircleGeometry(9, 16), new THREE.MeshBasicMaterial({ color: 0xfff5cc, side: THREE.DoubleSide }));
    lampLens.position.set(nx, 2773, 58.5);
    world.add(lampLens);
  }
  // 3F上端の白フレーム横梁 (ニッチ縦枠と同じ y=2755..2823 で面一接続) & 3F/4F 境界白トリム帯
  addExtClad(2040, 68, 24, -2325, 2789, 994, extTrimWhiteMat);
  addExtClad(2832.5, 42, 22, -2291.25, 2775, 1008, extTrimWhiteMat);

  // 3F 窓 × 2箇所 (左右の細いダークスパン上部に配置、赤い非常用進入口マーク ▽ 付き)
  const f3WinTex = makeGarageCanvasTex(256, 320, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0.0, '#8ba3b5');
    grad.addColorStop(0.45, '#5f7688');
    grad.addColorStop(1.0, '#7c93a3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // 柔らかな空の斜め反射
    ctx.fillStyle = 'rgba(220,234,244,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.62, 0);
    ctx.lineTo(w * 0.18, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // 内側サッシ影
    ctx.strokeStyle = 'rgba(28,36,44,0.55)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    // 消防活動用 非常用進入口マーク (下中央 赤い逆三角形)
    ctx.fillStyle = '#c43e52';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 18, h - 46);
    ctx.lineTo(w / 2 + 18, h - 46);
    ctx.lineTo(w / 2, h - 16);
    ctx.closePath();
    ctx.fill();
  });
  f3WinTex.flipY = false; // BoxGeometry の +Y 面に合わせて非常用進入口マーク ▽ を下端中央・逆三角形で正立表示
  const f3WinGlassMat = new THREE.MeshStandardMaterial({
    map: f3WinTex,
    roughness: 0.14,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  for (const wx of [-3189, -1461]) {
    addOpenFrameY(wx, 2759, 808, 196, 260, 10, extCorniceDarkMat);
    addExtClad(196, 4, 260, wx, 2758, 808, f3WinGlassMat);
  }

  // 4F 外壁 (z=1000..1500: ダーク外壁ベース + 中間ブルーグレーパネル + 縦型ブラインド照明窓 × 3個)
  const f4DarkWallMat = makeExtTexMat('proc:extdark', 2825 / 280, 500 / 280, 0.90);
  addExtClad(2825, 6, 500, -2287.5, 2754, 1250, f4DarkWallMat);
  const f4SlatePanelMat = new THREE.MeshStandardMaterial({
    color: 0x768694,
    roughness: 0.56,
    metalness: 0.20,
    side: THREE.DoubleSide,
  });
  const f4HalfColGeo = new THREE.CylinderGeometry(105, 105, 488, 28, 1, false, Math.PI / 2, Math.PI);
  for (const sx of [-2675, -1975]) {
    // 赤丸部分: 4F 窓間の半丸縦柱 (+Y 南向きに張り出し)
    const halfCol = new THREE.Mesh(f4HalfColGeo, f4SlatePanelMat);
    halfCol.rotation.x = Math.PI / 2;
    halfCol.scale.set(1, 1, 0.82); // 約86 GD 張り出す半丸シルエット
    halfCol.position.set(sx, 2755, 1254);
    world.add(halfCol);
  }
  const f4BlindTex = makeGarageCanvasTex(256, 420, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#eef5ef');
    grad.addColorStop(0.55, '#d7e6de');
    grad.addColorStop(1.0, '#c8dbd2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // 縦型バーチカルブラインドのスリット表現
    const slats = 18;
    const sw = w / slats;
    for (let i = 0; i < slats; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(130,152,145,0.22)';
      ctx.fillRect(i * sw, 0, sw - 2, h);
      ctx.fillStyle = 'rgba(110,128,122,0.34)';
      ctx.fillRect((i + 1) * sw - 2, 0, 2, h);
    }
    ctx.strokeStyle = 'rgba(30,36,40,0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
  const f4BlindMat = new THREE.MeshStandardMaterial({
    map: f4BlindTex,
    emissive: 0xd9eee4,
    emissiveMap: f4BlindTex,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  for (const wx of [-3025, -2325, -1625]) {
    addOpenFrameY(wx, 2760, 1246, 224, 386, 10, extCorniceDarkMat);
    addExtClad(224, 4, 386, wx, 2758.5, 1246, f4BlindMat);
  }
  // 4F南壁上端の白笠木トリム (3F/4F外壁 y=2750, x:-3649..-875 に沿って斜め壁トリム diagCap と角(-875,2750)で接続)
  addExtClad(2790, 28, 14, (-3649 + -859) / 2, 2750, 1506, extTrimWhiteMat);

  // 玄関マット（自動ドア x=1325, y=1550..2150 のすぐ外側）
  const matBorderMesh = new THREE.Mesh(
    new THREE.BoxGeometry(212, 600, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.86, metalness: 0.05 })
  );
  matBorderMesh.position.set(1442, 1850, -488.9);
  world.add(matBorderMesh);
  const matPileMesh = new THREE.Mesh(
    new THREE.BoxGeometry(196, 582, 2.8),
    new THREE.MeshStandardMaterial({ color: 0x3b3d41, roughness: 0.96, metalness: 0.02 })
  );
  matPileMesh.position.set(1442, 1850, -488.4);
  world.add(matPileMesh);

  /* ------------------------------------------------------------------ 1F 3連機械式駐車場 (IMG_6894 / IMG_4533 / IMG_4532 再現) */
  const garageControls = [];
  const liftPickables = [];
  const garageBeaconMats = [];
  const vehicles = [];
  let activeVehicle = null;
  let nearbyVehicle = null;
  const gateFrameMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.58, roughness: 0.34, side: THREE.DoubleSide });
  const gateBarMat = new THREE.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 0.65, roughness: 0.28, side: THREE.DoubleSide });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6f757b, metalness: 0.62, roughness: 0.38, side: THREE.DoubleSide });
  const sensorYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4b626, roughness: 0.36, metalness: 0.14, side: THREE.DoubleSide });
  const garageDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f1114, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide });
  const deckMat = new THREE.MeshStandardMaterial({ map: getTex('proc:checker'), color: 0x70757b, metalness: 0.55, roughness: 0.45 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.5, roughness: 0.55, side: THREE.DoubleSide });
  const apronConcMat = new THREE.MeshStandardMaterial({ color: 0xc2c1bc, roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide });

  // 駐車場内部の囲い＋地下ピット縦穴 (天井を z=-70 まで上げ2倍車高を確保、北端を y=672 にして階段室/廊下壁 y=650..750 内へ完全収容)
  addExtClad(2020, 2078, 8, -2325, 1711, -66, garageDarkMat); // 天井スラブ (y=672..2750, 下端=-70)
  addExtClad(16, 2078, 1400, -3331, 1711, -700, garageDarkMat); // 西側壁＋ピット側壁 (y=672..2750)
  addExtClad(16, 2078, 1400, -1319, 1711, -700, garageDarkMat); // 東側壁＋ピット側壁 (y=672..2750)
  addExtClad(2016, 12, 908, -2325, 970, -952, new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.96, side: THREE.DoubleSide })); // 地下ピット奥壁 (床下のみ)
  addExtClad(2020, 12, 910, -2325, 2700, -954, garageDarkMat); // ピット手前壁 (エプロン下)
  addExtClad(2020, 1736, 12, -2325, 1835, -1396, new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.98, side: THREE.DoubleSide })); // 地下ピット底床 (y=967..2703)
  // 昇降台どうし・側壁との隙間を塞ぐ縁石ストリップ (床面 z=-495)
  for (const [sx, sw] of [[-3311, 40], [-2655, 44], [-1997, 44], [-1340, 42]]) {
    addExtClad(sw, 1728, 6, sx, 1836, -497, curbMat);
    floorBoxes.push({ cx: sx, cy: 1836, hw: sw / 2, hh: 864, a: 0, top: -4.94 });
  }
  // シャッター地下収納スロット溝 (ゲート直下)
  addExtClad(2010, 16, 6, -2325, 2718, ROAD_Z + 1.5, new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.95, side: THREE.DoubleSide }));
  // 天井埋め込みダウンライト (IMG_6894/IMG_4533 の控えめな点光リング)
  for (const lx of [-2984, -2326, -1668]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(6, 13, 18), new THREE.MeshBasicMaterial({ color: 0x55585c, side: THREE.DoubleSide }));
    ring.position.set(lx, 2600, -70.6);
    world.add(ring);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(6, 16), new THREE.MeshBasicMaterial({ color: 0xe6e0cf, side: THREE.DoubleSide }));
    bulb.position.set(lx, 2600, -70.8);
    world.add(bulb);
  }
  // 道路際の明るいコンクリートエプロン (IMG_6894) + U字溝直線化に伴い建物/エントランス石タイルとの隙間(x:-1305..2311, y:2699..2825)を白っぽいコンクリートで延長 + 西側裏口通路入口まで接続(x:-3960..-3345)
  addExtClad(2040, 102, 5, -2325, 2774, ROAD_Z + 2.4, apronConcMat);
  floorBoxes.push({ cx: -2325, cy: 2774, hw: 1020, hh: 51, a: 0, top: (ROAD_Z + 5) / 100 });
  addExtClad(3616, 126, 5, 503, 2762, ROAD_Z + 2.4, apronConcMat);
  floorBoxes.push({ cx: 503, cy: 2762, hw: 1808, hh: 63, a: 0, top: (ROAD_Z + 5) / 100 });
  addExtClad(615, 77, 5, -3652.5, 2786.5, ROAD_Z + 2.4, apronConcMat);
  floorBoxes.push({ cx: -3652.5, cy: 2786.5, hw: 307.5, hh: 38.5, a: 0, top: (ROAD_Z + 5) / 100 });
  // 建物外周 L字 U字溝 (南側: 道路 y=2700 と建物/エントランス石タイル間 → 東角を曲がり東側 x=2310 沿いへ / 車庫前はエプロン外周へ迂回)
  const gutterConcTex = makeGarageCanvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#babcb7';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 650; i++) {
      const v = 165 + ((Math.random() * 44) | 0);
      ctx.fillStyle = `rgba(${v},${v},${v - 3},0.35)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 3);
    }
    ctx.fillStyle = 'rgba(72,74,70,0.45)';
    ctx.fillRect(0, 0, 4, h);
    ctx.fillRect(w / 2, 0, 3, h);
  });
  gutterConcTex.wrapS = gutterConcTex.wrapT = THREE.RepeatWrapping;
  const gutterWaterTex = makeGarageCanvasTex(256, 64, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#1e282e');
    grad.addColorStop(0.25, '#35505e');
    grad.addColorStop(0.55, '#4b6b7a');
    grad.addColorStop(0.85, '#2b3e48');
    grad.addColorStop(1.0, '#182026');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 36; i++) {
      const rx = Math.random() * w;
      const ry = 8 + Math.random() * (h - 16);
      ctx.fillStyle = `rgba(185,220,235,${(0.14 + Math.random() * 0.22).toFixed(3)})`;
      ctx.fillRect(rx, ry, 18 + Math.random() * 42, 2 + Math.random() * 2);
    }
  });
  gutterWaterTex.wrapS = gutterWaterTex.wrapT = THREE.RepeatWrapping;
  const gutterGrateTex = makeGarageCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#8b9299';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1c242b';
    for (let x = 6; x < w - 6; x += 12) {
      ctx.fillRect(x, 6, 7, h - 12);
    }
    ctx.fillStyle = '#9aa2a9';
    ctx.fillRect(0, h / 2 - 2, w, 4);
  });
  gutterGrateTex.wrapS = gutterGrateTex.wrapT = THREE.RepeatWrapping;
  const gutterCurbMat = new THREE.MeshStandardMaterial({ map: gutterConcTex, roughness: 0.86, metalness: 0.04, side: THREE.DoubleSide });
  const gutterWaterMat = new THREE.MeshStandardMaterial({ map: gutterWaterTex, roughness: 0.14, metalness: 0.42, transparent: true, opacity: 0.94, side: THREE.DoubleSide });
  const gutterGrateMat = new THREE.MeshStandardMaterial({ map: gutterGrateTex, roughness: 0.55, metalness: 0.62, side: THREE.DoubleSide });

  const G_W = 36;       // U字溝外幅 (両縁石各6 + 内側水路幅24)
  const G_WALL = 6;
  const G_CH_W = G_W - G_WALL * 2;
  const G_TOP = ROAD_Z + 8.9;     // -490.1 (エントランス石タイル -490 と面一・道路 -495 より少し高い)
  const G_BOT = ROAD_Z - 3.0;     // -502
  const G_WATER_Z = ROAD_Z + 5.2; // -493.8 (道路 -495 より上で Z ファイティングなし)
  const G_GRATE_Z = ROAD_Z + 8.6; // -490.4
  const tileGeoUV = (geo, su, sv, swap = false) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (swap) uv.setXY(i, v * su, u * sv);
      else uv.setXY(i, u * su, v * sv);
    }
    uv.needsUpdate = true;
    return geo;
  };
  const addUGutterH = (x0, x1, yCenter, grates = []) => {
    const len = x1 - x0;
    const cx = (x0 + x1) / 2;
    const hWall = G_TOP - G_BOT;
    const czWall = (G_TOP + G_BOT) / 2;
    // 両側コンクリート縁石
    for (const side of [-1, 1]) {
      const wGeo = tileGeoUV(new THREE.BoxGeometry(len, G_WALL, hWall), Math.max(1, len / 180), 1);
      const wall = new THREE.Mesh(wGeo, gutterCurbMat);
      wall.position.set(cx, yCenter + side * (G_W / 2 - G_WALL / 2), czWall);
      world.add(wall);
    }
    // 凹んだ暗色水路底＋雨水面
    const waterGeo = tileGeoUV(new THREE.PlaneGeometry(len, G_CH_W), Math.max(1, len / 180), 1);
    const water = new THREE.Mesh(waterGeo, gutterWaterMat);
    water.position.set(cx, yCenter, G_WATER_Z);
    world.add(water);
    // 任意区間グレーチング (車庫前・入口前など)
    for (const [gx0, gx1] of grates) {
      const gl = gx1 - gx0;
      const gGeo = tileGeoUV(new THREE.BoxGeometry(gl, G_CH_W + 2, 1.4), Math.max(1, gl / 64), 1);
      const gMesh = new THREE.Mesh(gGeo, gutterGrateMat);
      gMesh.position.set((gx0 + gx1) / 2, yCenter, G_GRATE_Z);
      world.add(gMesh);
    }
    floorBoxes.push({ cx, cy: yCenter, hw: len / 2, hh: G_W / 2, a: 0, top: G_TOP / 100 });
  };
  const addUGutterV = (y0, y1, xCenter, grates = []) => {
    const len = y1 - y0;
    const cy = (y0 + y1) / 2;
    const hWall = G_TOP - G_BOT;
    const czWall = (G_TOP + G_BOT) / 2;
    for (const side of [-1, 1]) {
      const wGeo = tileGeoUV(new THREE.BoxGeometry(G_WALL, len, hWall), Math.max(1, len / 180), 1, true);
      const wall = new THREE.Mesh(wGeo, gutterCurbMat);
      wall.position.set(xCenter + side * (G_W / 2 - G_WALL / 2), cy, czWall);
      world.add(wall);
    }
    const waterGeo = tileGeoUV(new THREE.PlaneGeometry(G_CH_W, len), Math.max(1, len / 180), 1, true);
    const water = new THREE.Mesh(waterGeo, gutterWaterMat);
    water.position.set(xCenter, cy, G_WATER_Z);
    world.add(water);
    for (const [gy0, gy1] of grates) {
      const gl = gy1 - gy0;
      const gGeo = tileGeoUV(new THREE.BoxGeometry(G_CH_W + 2, gl, 1.4), Math.max(1, gl / 64), 1, true);
      const gMesh = new THREE.Mesh(gGeo, gutterGrateMat);
      gMesh.position.set(xCenter, (gy0 + gy1) / 2, G_GRATE_Z);
      world.add(gMesh);
    }
    floorBoxes.push({ cx: xCenter, cy, hw: G_W / 2, hh: len / 2, a: 0, top: G_TOP / 100 });
  };
  const addUGutterCorner = (cx, cy, withGrate = true) => {
    const cBox = new THREE.Mesh(new THREE.BoxGeometry(G_W, G_W, G_TOP - G_BOT), gutterCurbMat);
    cBox.position.set(cx, cy, (G_TOP + G_BOT) / 2 - 4);
    world.add(cBox);
    const cWater = new THREE.Mesh(new THREE.PlaneGeometry(G_CH_W + 2, G_CH_W + 2), gutterWaterMat);
    cWater.position.set(cx, cy, G_WATER_Z + 0.1);
    world.add(cWater);
    if (withGrate) {
      const cGrate = new THREE.Mesh(new THREE.BoxGeometry(G_CH_W + 2, G_CH_W + 2, 1.4), gutterGrateMat);
      cGrate.position.set(cx, cy, G_GRATE_Z);
      world.add(cGrate);
    }
    floorBoxes.push({ cx, cy, hw: G_W / 2, hh: G_W / 2, a: 0, top: G_TOP / 100 });
  };

  // 南辺: 西側裏口通路入口まで含め車庫前面ライン (y=2824..2860, center=2842) を南東角 (x=2310) まで一直線に連続配置
  addUGutterH(-4550, 2310, 2842, [
    [-3890, -3710], // 裏口通路入口グレーチング
    [-3325, -2680], // 1番機 (左)
    [-2640, -2010], // 2番機 (中)
    [-1980, -1330], // 3番機 (右)
    [-1120, -940],
    [-200, 120],
    [980, 1140],
    [1520, 1980],   // エントランス正面グレーチング
  ]);
  // 南東L字角の集水マス (x=2310..2346, y=2824..2860)
  addUGutterCorner(2328, 2842, true);
  // 東辺: 建物東側沿い L字縦ライン (x=2310..2346, y=-550..2824)
  addUGutterV(-550, 2824, 2328, [
    [1680, 2020], // 自動ドア前グレーチング
    [820, 980],
    [60, 220],
  ]);
  // 南側道路 (赤丸 IMG_4540) 白線・停止線・「止まれ」路面標示・標識柱・電柱
  const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0xe2e4e6, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
  addExtClad(6860, 14, 0.8, -1120, 2876, ROAD_Z + 4.8, whiteLineMat); // 北側白線 (x:-4550..2310)
  addExtClad(7796, 14, 0.8, -652, 3530, ROAD_Z + 4.8, whiteLineMat);  // 南側白線 (x:-4550..3246)
  addExtClad(18, 646, 0.8, 2292, 3203, ROAD_Z + 4.8, whiteLineMat);   // 停止線 (交差点手前)
  // 「止まれ」路面標示 (IMG_4540)
  const tomareTex = makeGarageCanvasTex(512, 220, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(232,234,236,0.92)';
    ctx.font = 'bold 148px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('止', w * 0.2, h / 2);
    ctx.fillText('ま', w * 0.5, h / 2);
    ctx.fillText('れ', w * 0.8, h / 2);
  });
  const tomareMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(460, 220),
    new THREE.MeshStandardMaterial({ map: tomareTex, transparent: true, roughness: 0.82, depthWrite: false, side: THREE.DoubleSide })
  );
  tomareMesh.position.set(1920, 3200, ROAD_Z + 5.1);
  world.add(tomareMesh);

  // 東側道路 (青丸 IMG_4539) テラコッタピンク路側帯・白線・電柱・隅プランター
  const pinkStripTex = makeGarageCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c98882';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1100; i++) {
      const dr = ((Math.random() * 28) | 0) - 14;
      ctx.fillStyle = `rgba(${201 + dr},${136 + dr},${130 + dr},0.32)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 6, 3 + Math.random() * 5);
    }
    ctx.fillStyle = 'rgba(135,88,84,0.38)';
    ctx.fillRect(w / 2 - 2, 0, 4, h); // コンクリート目地
  });
  pinkStripTex.wrapS = pinkStripTex.wrapT = THREE.RepeatWrapping;
  const pinkStripMat = new THREE.MeshStandardMaterial({ map: pinkStripTex, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide });
  // 西側 (建物東U字溝 x=2346 に密着するカラー舗装帯 x:2346..2536, y:-1100..2860)
  const westPinkGeo = tileGeoUV(new THREE.BoxGeometry(190, 3960, 1.0), 1, 14);
  const westPink = new THREE.Mesh(westPinkGeo, pinkStripMat);
  westPink.position.set(2441, 880, ROAD_Z + 4.9);
  world.add(westPink);
  addExtClad(14, 3960, 0.8, 2543, 880, ROAD_Z + 5.1, whiteLineMat);
  // 東側 (反対側のカラー舗装帯 x:3076..3246, y:-1100..3620)
  const eastPinkGeo = tileGeoUV(new THREE.BoxGeometry(170, 4720, 1.0), 1, 16);
  const eastPink = new THREE.Mesh(eastPinkGeo, pinkStripMat);
  eastPink.position.set(3161, 1260, ROAD_Z + 4.9);
  world.add(eastPink);
  addExtClad(14, 4720, 0.8, 3069, 1260, ROAD_Z + 5.1, whiteLineMat);

  // 南東角の電柱・標識ポール (IMG_4540 / IMG_4539) — 車でぶつけると根元付近で折れて倒れる構造
  const breakablePoles = [];
  const concPoleMat = new THREE.MeshStandardMaterial({ color: 0x7b7d79, roughness: 0.9, metalness: 0.04 });
  const concCrackMat = new THREE.MeshStandardMaterial({ color: 0x565854, roughness: 0.95, metalness: 0.05 });
  const poleBandMat = new THREE.MeshStandardMaterial({ color: 0xbec0bc, roughness: 0.78, metalness: 0.06 });
  const signPoleMat = new THREE.MeshStandardMaterial({ color: 0xe6e8e8, roughness: 0.42, metalness: 0.35 });
  const addUtilityPole = (px, py) => {
    const breakH = 108;
    const totalH = 1320;
    const topH = totalH - breakH;
    // 地面に残る切り株 (下部)
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(21.4, 22.4, breakH, 14), concPoleMat);
    stump.rotation.x = Math.PI / 2;
    stump.position.set(px, py, ROAD_Z + 4 + breakH / 2);
    world.add(stump);
    const stumpCrack = new THREE.Mesh(new THREE.DodecahedronGeometry(19, 0), concCrackMat);
    stumpCrack.scale.set(1, 1, 0.45);
    stumpCrack.position.set(px, py, ROAD_Z + 4 + breakH);
    stumpCrack.visible = false;
    world.add(stumpCrack);

    // 折れて倒れる上部ピボット (pivot.rotation.z = 倒れる方向角, tiltGrp.rotation.y = 0 -> PI/2)
    const pivot = new THREE.Group();
    pivot.position.set(px, py, ROAD_Z + 4 + breakH);
    const tiltGrp = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(16, 21.4, topH, 14), concPoleMat);
    upper.rotation.x = Math.PI / 2;
    upper.position.set(0, 0, topH / 2);
    tiltGrp.add(upper);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(21.4, 21.8, 120, 14), poleBandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0, 185 - breakH);
    tiltGrp.add(band);
    const upperCrack = new THREE.Mesh(new THREE.DodecahedronGeometry(18.5, 0), concCrackMat);
    upperCrack.scale.set(1, 1, 0.45);
    upperCrack.position.set(0, 0, 0);
    upperCrack.visible = false;
    tiltGrp.add(upperCrack);
    pivot.add(tiltGrp);
    world.add(pivot);

    const solid = { cx: px, cy: py, hw: 24, hh: 24, a: 0, z0: ROAD_Z, z1: 300, open: false };
    solids.push(solid);
    breakablePoles.push({
      name: '電柱',
      x: px,
      y: py,
      z: ROAD_Z + 4 + breakH,
      radius: 28,
      pivot,
      tiltGrp,
      stumpCrack,
      upperCrack,
      solid,
      broken: false,
      fallAngle: 0,
      fallVel: 0,
      maxFall: Math.PI / 2 - 0.04,
      bounced: false,
      debrisColor: 0x9ca3af,
    });
  };
  addUtilityPole(2458, 2420); // 青丸: 東側ピンク帯の電柱 (IMG_4539)
  // 赤丸: 南東角の止まれ標識ポール (IMG_4540) — こちらも車でぶつかると折れて倒れる
  {
    const spX = 2248, spY = 2890, spBreakH = 72, spTotalH = 420, spTopH = spTotalH - spBreakH;
    const sStump = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.8, spBreakH, 10), signPoleMat);
    sStump.rotation.x = Math.PI / 2;
    sStump.position.set(spX, spY, ROAD_Z + 4 + spBreakH / 2);
    world.add(sStump);
    const sPivot = new THREE.Group();
    sPivot.position.set(spX, spY, ROAD_Z + 4 + spBreakH);
    const sTilt = new THREE.Group();
    const sUpper = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, spTopH, 10), signPoleMat);
    sUpper.rotation.x = Math.PI / 2;
    sUpper.position.set(0, 0, spTopH / 2);
    sTilt.add(sUpper);
    const stopSignTex = makeGarageCanvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#c83430';
      ctx.beginPath(); ctx.moveTo(8, 16); ctx.lineTo(w - 8, 16); ctx.lineTo(w / 2, h - 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('止まれ', w / 2, 54);
    });
    const stopSignGrp = new THREE.Group();
    const stopSignFace = new THREE.Mesh(
      new THREE.PlaneGeometry(76, 70),
      new THREE.MeshStandardMaterial({ map: stopSignTex, transparent: true, roughness: 0.42, side: THREE.DoubleSide })
    );
    stopSignFace.rotation.x = Math.PI / 2;
    stopSignGrp.add(stopSignFace);
    stopSignGrp.rotation.z = Math.PI / 2;
    stopSignGrp.position.set(-6, 0, 392 - spBreakH);
    sTilt.add(stopSignGrp);
    sPivot.add(sTilt);
    world.add(sPivot);
    const sSolid = { cx: spX, cy: spY, hw: 12, hh: 12, a: 0, z0: ROAD_Z, z1: ROAD_Z + 420, open: false };
    solids.push(sSolid);
    breakablePoles.push({
      name: '標識ポール',
      x: spX,
      y: spY,
      z: ROAD_Z + 4 + spBreakH,
      radius: 16,
      pivot: sPivot,
      tiltGrp: sTilt,
      stumpCrack: null,
      upperCrack: null,
      solid: sSolid,
      broken: false,
      fallAngle: 0,
      fallVel: 0,
      maxFall: Math.PI / 2 - 0.03,
      bounced: false,
      debrisColor: 0xe5e7eb,
    });
  }
  // 東側ALC外壁沿いの長方形プランター・花壇 (写真赤丸位置: x=2302.4外壁脇〜側溝際 y=405, 540)
  const planterMat = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.78 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6036, roughness: 0.85 });
  for (const py of [540, 405]) {
    addExtClad(30, 86, 26, 2318, py, ROAD_Z + 22, planterMat);
    addExtClad(24, 74, 18, 2318, py, ROAD_Z + 40, leafMat);
  }

  // ===== 西側 裏口サービス通路 (IMG_4535 / IMG_4537 準拠 — 既存裏口ドア idx:1630 y=360..523 へ直結) =====
  {
    const alleyConcreteMat = new THREE.MeshStandardMaterial({
      map: makeGarageCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#aeb0ac';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1200; i++) {
          const v = 148 + ((Math.random() * 44) | 0);
          ctx.fillStyle = `rgba(${v},${v + 1},${v - 2},0.28)`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 4);
        }
        ctx.fillStyle = 'rgba(70,72,68,0.28)';
        ctx.fillRect(0, 0, w, 2);
      }),
      roughness: 0.88,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const darkSidingTex = makeGarageCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#383b40';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? '#42464c' : '#32353a';
        ctx.fillRect(0, y, w, 13);
        ctx.fillStyle = '#24262a';
        ctx.fillRect(0, y + 13, w, 3);
        for (let i = 0; i < 36; i++) {
          const v = 50 + ((Math.random() * 34) | 0);
          ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
          ctx.fillRect(Math.random() * w, y + Math.random() * 12, 4 + Math.random() * 18, 2 + Math.random() * 2);
        }
      }
    });
    darkSidingTex.wrapS = darkSidingTex.wrapT = THREE.RepeatWrapping;
    const darkSidingMat = new THREE.MeshStandardMaterial({ map: darkSidingTex, roughness: 0.82, metalness: 0.08, side: THREE.DoubleSide });

    const creamWallMat = new THREE.MeshStandardMaterial({
      map: makeGarageCanvasTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = '#cbc7bc';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          const v = 185 + ((Math.random() * 32) | 0);
          ctx.fillStyle = `rgba(${v},${v - 3},${v - 10},0.25)`;
          ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 4);
        }
      }),
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const neighborWallTex = makeGarageCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#9fa19b';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        const v = 128 + ((Math.random() * 58) | 0);
        ctx.fillStyle = `rgba(${v},${v},${v - 3},0.36)`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
      }
      ctx.fillStyle = 'rgba(72,74,70,0.32)';
      ctx.fillRect(0, 127, w, 2);
      ctx.fillRect(127, 0, 2, h);
    });
    neighborWallTex.wrapS = neighborWallTex.wrapT = THREE.RepeatWrapping;
    const neighborWallMat = new THREE.MeshStandardMaterial({ map: neighborWallTex, roughness: 0.92, metalness: 0.02, side: THREE.DoubleSide });

    const fenceSlatTex = makeGarageCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#33363b';
      ctx.fillRect(0, 0, w, h);
      for (let y = 4; y < h; y += 18) {
        ctx.fillStyle = '#45484d';
        ctx.fillRect(0, y, w, 12);
        ctx.fillStyle = '#25272b';
        ctx.fillRect(0, y + 12, w, 6);
      }
    });
    fenceSlatTex.wrapS = fenceSlatTex.wrapT = THREE.RepeatWrapping;
    const fenceSlatMat = new THREE.MeshStandardMaterial({ map: fenceSlatTex, roughness: 0.48, metalness: 0.45, side: THREE.DoubleSide });
    const fencePostMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.46, metalness: 0.52, side: THREE.DoubleSide });
    const fenceCapMat = new THREE.MeshStandardMaterial({ color: 0xc2beb3, roughness: 0.36, metalness: 0.55, side: THREE.DoubleSide });
    const pipeCreamMat = new THREE.MeshStandardMaterial({ color: 0xe6e0cf, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
    const pipeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f2, roughness: 0.38, metalness: 0.08, side: THREE.DoubleSide });
    const clampMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.32, metalness: 0.78, side: THREE.DoubleSide });
    const winFrameMat = new THREE.MeshStandardMaterial({ color: 0x2a2522, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide });
    const winGlassMat = new THREE.MeshStandardMaterial({ color: 0x5c666d, roughness: 0.25, metalness: 0.22, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const doorTrimMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.5, metalness: 0.2, side: THREE.DoubleSide });
    const doormatMat = new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide });
    const dustBoxMat = new THREE.MeshStandardMaterial({ color: 0x8f928c, roughness: 0.55, metalness: 0.42, side: THREE.DoubleSide });
    const stainlessMat = new THREE.MeshStandardMaterial({ color: 0xaab0b4, roughness: 0.28, metalness: 0.78, side: THREE.DoubleSide });
    const acBodyMat = new THREE.MeshStandardMaterial({ color: 0xd4d2c9, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide });
    const bluePanelTex = makeGarageCanvasTex(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#89b7de';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = x % 24 === 0 ? 'rgba(225,242,255,0.45)' : 'rgba(62,102,145,0.35)';
        ctx.fillRect(x, 0, 6, h);
      }
    });
    const bluePanelMat = new THREE.MeshStandardMaterial({ map: bluePanelTex, roughness: 0.45, metalness: 0.08, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
    const meterLidMat = new THREE.MeshStandardMaterial({
      map: makeGarageCanvasTex(128, 192, (ctx, w, h) => {
        ctx.fillStyle = '#1b1d20';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#3b8ec8';
        ctx.fillRect(8, 8, w - 16, h - 16);
        ctx.strokeStyle = '#216799';
        ctx.lineWidth = 4;
        ctx.strokeRect(18, 18, w - 36, h - 36);
        ctx.fillStyle = '#1f5e8c';
        ctx.font = 'bold 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('量水', w / 2, h * 0.42);
        ctx.fillText('器', w / 2, h * 0.62);
      }),
      roughness: 0.68,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const drainLidMat = new THREE.MeshStandardMaterial({
      map: makeGarageCanvasTex(128, 128, (ctx, w, h) => {
        ctx.fillStyle = '#8b8d8a';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#535658';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(64, 64, 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#474a4d';
        ctx.beginPath();
        ctx.arc(64, 64, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#707375';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('汚水', 64, 64);
      }),
      roughness: 0.72,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });

    // 通路コンクリート床 (x=-3885..-3642, y=-550..2750, top=-494) + 裏口敷居ブリッジ (idx:1630 y=354..530, x=-3646..-3520)
    addExtClad(243, 3300, 6, -3763.5, 1100, ROAD_Z + 2.0, alleyConcreteMat);
    floorBoxes.push({ cx: -3763.5, cy: 1100, hw: 121.5, hh: 1650, a: 0, top: (ROAD_Z + 5) / 100 });
    addExtClad(126, 176, 8, -3583, 442, ROAD_Z + 4.8, alleyConcreteMat);
    floorBoxes.push({ cx: -3583, cy: 442, hw: 63, hh: 88, a: 0, top: (ROAD_Z + 8.8) / 100 });

    // 量水器 (青い蓋) & 丸い汚水マス蓋 (IMG_4535)
    const meterLid = new THREE.Mesh(new THREE.BoxGeometry(74, 118, 1.8), meterLidMat);
    meterLid.position.set(-3792, 2555, ROAD_Z + 5.6);
    world.add(meterLid);
    const drainLid = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 1.6, 20), drainLidMat);
    drainLid.rotation.x = Math.PI / 2;
    drainLid.position.set(-3768, 1775, ROAD_Z + 5.4);
    world.add(drainLid);

    // 左側 (西端 x=-3885): 低コンクリート基礎ブロック + ダーク横ルーバーアルミフェンス (IMG_4535 / IMG_4537)
    addExtClad(20, 3298, 34, -3888, 1099, -478, alleyConcreteMat);
    const fencePanelGeo = tileGeoUV(new THREE.BoxGeometry(8, 3076, 158), 1, 9, true);
    const fencePanel = new THREE.Mesh(fencePanelGeo, fenceSlatMat);
    fencePanel.position.set(-3888, 1208, -382);
    world.add(fencePanel);
    const fenceTopCap = new THREE.Mesh(new THREE.BoxGeometry(11, 3080, 6), fenceCapMat);
    fenceTopCap.position.set(-3888, 1208, -301);
    world.add(fenceTopCap);
    for (let fy = 2740; fy >= -330; fy -= 307) {
      const fPost = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 166), fencePostMat);
      fPost.position.set(-3888, fy, -379);
      world.add(fPost);
      const pCap = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 5), fenceCapMat);
      pCap.position.set(-3888, fy, -296);
      world.add(pCap);
    }
    solids.push({ cx: -3888, cy: 1099, hw: 12, hh: 1649, a: 0, z0: -500, z1: -290, open: false });

    // 左奥 (西側隣家外壁: x=-3958, 窓2枚 + 縦配管 + 電気ボックス, IMG_4535 / IMG_4537)
    const nbWallGeo = tileGeoUV(new THREE.BoxGeometry(20, 3320, 1120), 6, 3, true);
    const nbWall = new THREE.Mesh(nbWallGeo, neighborWallMat);
    nbWall.position.set(-3968, 1100, 65);
    world.add(nbWall);
    solids.push({ cx: -3968, cy: 1100, hw: 12, hh: 1660, a: 0, z0: -500, z1: 625, open: false });
    for (const [wy0, wy1, wz0, wz1] of [[2120, 2480, -345, -195], [1020, 1340, -355, -215]]) {
      const wLen = wy1 - wy0;
      const wH = wz1 - wz0;
      const wcy = (wy0 + wy1) / 2;
      const wcz = (wz0 + wz1) / 2;
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(12, wLen + 14, wH + 14), winFrameMat);
      wFrame.position.set(-3954, wcy, wcz);
      world.add(wFrame);
      const wPane = new THREE.Mesh(new THREE.BoxGeometry(6, wLen, wH), winGlassMat);
      wPane.position.set(-3950, wcy, wcz);
      world.add(wPane);
      const wMullion = new THREE.Mesh(new THREE.BoxGeometry(10, 6, wH), winFrameMat);
      wMullion.position.set(-3949, wcy, wcz);
      world.add(wMullion);
    }
    const nbElecBox = new THREE.Mesh(new THREE.BoxGeometry(24, 58, 72), dustBoxMat);
    nbElecBox.position.set(-3946, 2530, -145);
    world.add(nbElecBox);
    for (const py of [1770, 690]) {
      const nbPipe = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 980, 12), pipeWhiteMat);
      nbPipe.rotation.x = Math.PI / 2;
      nbPipe.position.set(-3946, py, -6);
      world.add(nbPipe);
      for (const cz of [-360, -180, 20]) {
        const nbClamp = new THREE.Mesh(new THREE.BoxGeometry(18, 22, 5), clampMat);
        nbClamp.position.set(-3951, py, cz);
        world.add(nbClamp);
      }
    }

    // 右側 (建物西面外壁: 入口側はダーク横石調サイディング / 奥側はクリーム壁, IMG_4535 / IMG_4537)
    // 角柱(idx:79)北側折り返し面 (y=2572, x=-3725..-3646) + 入口側外壁 (x=-3648, y=1920..2576)
    const darkFrontGeo = tileGeoUV(new THREE.BoxGeometry(10, 656, 510), 2.5, 2.2, true);
    const darkFront = new THREE.Mesh(darkFrontGeo, darkSidingMat);
    darkFront.position.set(-3649, 2248, -245);
    world.add(darkFront);
    const darkJogGeo = tileGeoUV(new THREE.BoxGeometry(82, 8, 510), 0.6, 2.2);
    const darkJog = new THREE.Mesh(darkJogGeo, darkSidingMat);
    darkJog.position.set(-3686, 2573, -245);
    world.add(darkJog);
    // 奥側クリーム壁 (裏口南 y=526..1920, 裏口上 y=356..526, 裏口北 y=-550..356)
    addExtClad(8, 1394, 510, -3648, 1223, -245, creamWallMat);
    addExtClad(10, 170, 243, -3648, 441, -60.5, creamWallMat);
    addExtClad(10, 906, 560, -3644, -97, -215, creamWallMat);
    // 裏口開口部 (idx:1630 y=360..523, x=-3560..-3521) への奥行き枠・額縁・黒玄関マット
    addExtClad(96, 8, 316, -3604, 356, -336, doorTrimMat);
    addExtClad(96, 8, 316, -3604, 527, -336, doorTrimMat);
    addExtClad(96, 178, 10, -3604, 441.5, -178, doorTrimMat);
    addExtClad(10, 10, 326, -3651, 356, -334, doorTrimMat);
    addExtClad(10, 10, 326, -3651, 527, -334, doorTrimMat);
    addExtClad(10, 182, 12, -3651, 441.5, -176, doorTrimMat);
    const backMat = new THREE.Mesh(new THREE.BoxGeometry(92, 172, 2.2), doormatMat);
    backMat.position.set(-3694, 442, ROAD_Z + 6.0);
    world.add(backMat);
    // 入口側軒天ダーク天井オーバーハング (奥の裏口前は空が見える, IMG_4535 / IMG_4537)
    addExtClad(168, 1600, 14, -3728, 1776, -8, garageDarkMat);

    // 建物側 縦樋・配管 5本 + 銀金具クランプ (IMG_4535 / IMG_4537)
    const addAlleyPipe = (px, py, r, mat, zBot = -494, zTop = 60) => {
      const ph = zTop - zBot;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, ph, 14), mat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, py, (zBot + zTop) / 2);
      world.add(pipe);
      for (const cz of [-430, -290, -140, 0]) {
        if (cz < zBot + 20 || cz > zTop - 20) continue;
        const cl = new THREE.Mesh(new THREE.BoxGeometry(r * 2 + 12, r * 2 + 5, 5), clampMat);
        cl.position.set(px + 6, py, cz);
        world.add(cl);
      }
    };
    addAlleyPipe(-3734, 2594, 8.5, pipeWhiteMat, -494, 20);  // 角柱脇 白縦樋
    addAlleyPipe(-3662, 2175, 11, pipeCreamMat, -494, 40);   // クリーム太管1
    addAlleyPipe(-3660, 2065, 9.5, pipeCreamMat, -494, 40);  // クリーム管2
    addAlleyPipe(-3660, 1965, 8.5, pipeCreamMat, -494, 40);  // クリーム管3
    addAlleyPipe(-3658, 336, 9, pipeCreamMat, -494, 40);     // 裏口脇 縦管

    // 入口右脇の小さな金属検針/点検プレート (IMG_4535)
    addExtClad(4, 62, 92, -3655, 2460, -345, stainlessMat);

    // 防犯カメラ (裏口北上, IMG_4537)
    const camBase = new THREE.Mesh(new THREE.BoxGeometry(10, 24, 28), pipeWhiteMat);
    camBase.position.set(-3652, 282, -108);
    world.add(camBase);
    const camBody = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 28, 12), pipeWhiteMat);
    camBody.rotation.x = -0.32;
    camBody.rotation.z = 0.25;
    camBody.position.set(-3662, 294, -112);
    world.add(camBody);
    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 4, 12), garageDarkMat);
    camLens.rotation.x = -0.32;
    camLens.rotation.z = 0.25;
    camLens.position.set(-3665, 307, -116);
    world.add(camLens);

    // 傘立て (裏口南脇, IMG_4535)
    const umbRingTop = new THREE.Mesh(new THREE.TorusGeometry(18, 1.4, 8, 18), fencePostMat);
    umbRingTop.position.set(-3676, 610, -412);
    world.add(umbRingTop);
    const umbBase = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 4, 18), fencePostMat);
    umbBase.rotation.x = Math.PI / 2;
    umbBase.position.set(-3676, 610, -492);
    world.add(umbBase);
    for (const [ox, oy] of [[17, 0], [-17, 0], [0, 17], [0, -17]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 82, 6), fencePostMat);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(-3676 + ox, 610 + oy, -452);
      world.add(leg);
    }

    // ダストボックス (傾斜フタ付きスチール製ゴミ箱, 裏口北側, IMG_4537)
    const dBox = new THREE.Mesh(new THREE.BoxGeometry(74, 126, 118), dustBoxMat);
    dBox.position.set(-3684, 200, -435);
    world.add(dBox);
    const dLid = new THREE.Mesh(new THREE.BoxGeometry(78, 130, 8), dustBoxMat);
    dLid.rotation.y = -0.22;
    dLid.position.set(-3684, 200, -372);
    world.add(dLid);
    solids.push({ cx: -3684, cy: 200, hw: 38, hh: 65, a: 0, z0: -500, z1: -360, open: false });

    // フェンス際の小型黒バッテリー/機器ボックス (IMG_4537)
    const miniBox = new THREE.Mesh(new THREE.BoxGeometry(34, 52, 66), fencePostMat);
    miniBox.position.set(-3858, 202, -461);
    world.add(miniBox);

    // 奥のステンレス製収納キャビネット + 室外機 (IMG_4537)
    const locker = new THREE.Mesh(new THREE.BoxGeometry(64, 148, 224), stainlessMat);
    locker.position.set(-3678, 12, -382);
    world.add(locker);
    solids.push({ cx: -3678, cy: 12, hw: 33, hh: 75, a: 0, z0: -500, z1: -260, open: false });
    const acUnit = new THREE.Mesh(new THREE.BoxGeometry(62, 112, 138), acBodyMat);
    acUnit.position.set(-3679, -150, -425);
    world.add(acUnit);
    const acFan = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 3, 20), garageDarkMat);
    acFan.rotation.z = Math.PI / 2;
    acFan.position.set(-3711, -150, -418);
    world.add(acFan);

    // 最奥の水色波板目隠しパネル + 背景フェンス (IMG_4537)
    const endPanel = new THREE.Mesh(new THREE.BoxGeometry(244, 8, 270), bluePanelMat);
    endPanel.position.set(-3758, -324, -359);
    world.add(endPanel);
    addExtClad(248, 8, 10, -3758, -324, -222, fenceCapMat);
    solids.push({ cx: -3758, cy: -324, hw: 125, hh: 10, a: 0, z0: -500, z1: -200, open: false });
    // パネル奥の遠景手すり/外壁ヒント (青空抜け防止)
    const bgRearWall = new THREE.Mesh(new THREE.BoxGeometry(340, 20, 420), neighborWallMat);
    bgRearWall.position.set(-3785, -520, -140);
    world.add(bgRearWall);
  }

  // ゲート標識テクスチャ（「後進乗込専用」「注意・確認」「警告」4枚掲示・操作盤）
  const verticalSignTex = makeGarageCanvasTex(64, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f7f8f5';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8ccce';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = '#1b1d20';
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = ['後', '進', '乗', '込', '専', '用'];
    chars.forEach((ch, idx) => ctx.fillText(ch, w / 2, 34 + idx * 50));
  });
  const topWarnTex = makeGarageCanvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f6d82d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e1c18';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲ 注意・確認', w / 2, 22);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('安全ゲートが完全に下がるまで', w / 2, 40);
    ctx.fillText('入出庫しないで下さい!!', w / 2, 55);
  });
  const yellowBoardTex = makeGarageCanvasTex(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f6d635';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1e1c18';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#1e1c18';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⚠ 警告', 20, 56);
    ctx.fillRect(14, 70, w - 28, 4);
    ctx.fillStyle = '#f8f6ee';
    ctx.fillRect(160, 86, 78, 128);
    ctx.fillStyle = '#1e1c18';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('全長 5050', 166, 108);
    ctx.fillText('全幅 1950', 166, 130);
    ctx.fillText('全高 2100', 166, 152);
    ctx.fillText('重 2300kg', 166, 174);
    for (let i = 0; i < 6; i++) ctx.fillRect(22, 92 + i * 22, 124 - (i % 3) * 18, 7);
    ctx.fillStyle = '#d43a24';
    ctx.fillRect(24, 240, 208, 22);
    ctx.fillStyle = '#1e1c18';
    ctx.fillRect(24, 274, 180, 10);
  });
  const whiteBoardTex = (title) => makeGarageCanvasTex(220, 280, (ctx, w, h) => {
    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8b9094';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#1e1c18';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 34);
    ctx.fillStyle = '#383b40';
    for (let y = 56; y < h - 22; y += 16) {
      ctx.fillRect(18, y, y % 48 === 0 ? 150 : 182, 6);
    }
  });
  const keypadTex = makeGarageCanvasTex(128, 220, (ctx, w, h) => {
    ctx.fillStyle = '#d7dad8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6c7278';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#f2f3f0';
    ctx.fillRect(14, 18, 100, 62);
    ctx.fillStyle = '#e0e3e6';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = '#f4f5f6';
        ctx.fillRect(18 + c * 32, 94 + r * 20, 26, 15);
        ctx.strokeStyle = '#666';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(18 + c * 32, 94 + r * 20, 26, 15);
      }
    }
    // 非常停止赤ボタン
    ctx.fillStyle = '#d42c24';
    ctx.beginPath();
    ctx.arc(88, 192, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a4248';
    ctx.beginPath();
    ctx.arc(38, 192, 11, 0, Math.PI * 2);
    ctx.fill();
  });
  const picStripTex = makeGarageCanvasTex(64, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e7e8e4';
    ctx.fillRect(0, 0, w, h);
    const colors = ['#d63a2f', '#e8a229', '#3a72c4', '#d63a2f'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = colors[i];
      ctx.fillRect(6, 10 + i * 60, w - 12, 16);
      ctx.fillStyle = '#36393d';
      ctx.fillRect(14, 34 + i * 60, w - 28, 22);
    }
  });
  const makePlaneMat = (tex, rough = 0.62) => new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: 0.08, side: THREE.DoubleSide });
  const vSignMat = makePlaneMat(verticalSignTex, 0.55);
  const topWarnMat = makePlaneMat(topWarnTex, 0.55);
  const yellowBoardMat = makePlaneMat(yellowBoardTex, 0.58);
  const whiteBoard1Mat = makePlaneMat(whiteBoardTex('⚠ 警告'), 0.62);
  const whiteBoard2Mat = makePlaneMat(whiteBoardTex('装置の使用'), 0.62);
  const whiteBoard3Mat = makePlaneMat(whiteBoardTex('停電時の対応'), 0.62);
  const picStripMat = makePlaneMat(picStripTex, 0.58);

  // 4本の銀グレー縦ガイド支柱＋黄色の安全センサー (x=-3314, -2655, -1997, -1338)
  const GATE_Y = 2718;
  const GATE_BASE_Z = -492;
  const GATE_H = 130;
  for (const px of [-3314, -2655, -1997, -1338]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(22, 26, 200), postMat);
    post.position.set(px, GATE_Y + 4, GATE_BASE_Z + 100);
    world.add(post);
    solids.push({
      cx: px,
      cy: GATE_Y + 4,
      hw: 12,
      hh: 14,
      z0: GATE_BASE_Z - 10,
      z1: GATE_BASE_Z + 205,
      a: 0,
      open: false,
    });
    // 上・中・下の黄色センサーボックス
    for (const sz of [172, 100, 30]) {
      const sBox = new THREE.Mesh(new THREE.BoxGeometry(16, 18, 22), sensorYellowMat);
      sBox.position.set(px + (px === -3314 ? 8 : px === -1338 ? -8 : 0), GATE_Y + 14, GATE_BASE_Z + sz);
      world.add(sBox);
    }
  }
  // ナンバープレート生成ヘルパー (+X フロント面用・正向き)
  const makeCarPlateMesh = (bgHex, fgHex, topTxt, hira, numTxt, px, pz) => {
    const pc = document.createElement('canvas');
    pc.width = 256;
    pc.height = 128;
    const pctx = pc.getContext('2d');
    pctx.fillStyle = bgHex;
    pctx.fillRect(0, 0, 256, 128);
    pctx.strokeStyle = fgHex;
    pctx.lineWidth = 6;
    pctx.strokeRect(5, 5, 246, 118);
    pctx.fillStyle = fgHex;
    pctx.font = 'bold 30px sans-serif';
    pctx.textAlign = 'center';
    pctx.fillText(topTxt, 128, 42);
    pctx.font = 'bold 62px sans-serif';
    pctx.fillText(numTxt, 142, 104);
    pctx.font = 'bold 34px sans-serif';
    pctx.fillText(hira, 34, 98);
    const pTex = new THREE.CanvasTexture(pc);
    pTex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 17),
      new THREE.MeshBasicMaterial({ map: pTex, side: THREE.DoubleSide })
    );
    plate.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
    plate.position.set(px, 0, pz);
    return plate;
  };
  // 白いアルト (Suzuki Alto — ベベル曲面ボディ＋透過ガラス＋車内＋8スポークアルミ＋LED灯火 / +Xフロント)
  const createAltoThree = () => {
    const car = new THREE.Group();
    const bMat = makeCarPaintMat(0xf4f6f4, 0.36, 0.16);
    const gMat = makeCarGlassMat(0x101e2b, 0.70);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide });
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
    const hMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xe02222 });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xe2e8ee, metalness: 0.92, roughness: 0.14, envMapIntensity: 1.8 });

    // 曲面ベベル ロアボディ (全長348 x 全幅150)
    const lowerGeo = extrudeCarProfile([
      [-172, 26], [-174, 82], [-164, 86], [84, 86],
      [148, 82, 171, 70], [174, 52], [172, 28], [160, 22], [-162, 22],
    ], 150, 7, 4);
    car.add(new THREE.Mesh(lowerGeo, bMat));
    // ハッチバックグリーンハウス & ベベルルーフ
    const cabinGeo = extrudeCarProfile([
      [-164, 84], [-156, 146], [-146, 153], [46, 152], [58, 144], [90, 84],
    ], 136, 6, 3);
    car.add(new THREE.Mesh(cabinGeo, gMat));
    const roofGeo = extrudeCarProfile([
      [-154, 144], [-144, 154], [46, 154], [56, 144], [46, 139], [-146, 139],
    ], 132, 4, 3);
    car.add(new THREE.Mesh(roofGeo, bMat));
    // リアハッチ縦ピラー & サイドB/Cピラー・ドアハンドル・ドアミラー
    for (const sy of [-1, 1]) {
      const bPil = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 54), tMat);
      bPil.position.set(-28, sy * 68.5, 118);
      const cPil = new THREE.Mesh(new THREE.BoxGeometry(20, 4.5, 56), bMat);
      cPil.position.set(-152, sy * 68.5, 118);
      for (const hx of [14, -68]) {
        const hdl = new THREE.Mesh(new THREE.BoxGeometry(15, 4, 3.8), tMat);
        hdl.position.set(hx, sy * 75.5, 72);
        car.add(hdl);
      }
      const mirArm = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 4), tMat);
      mirArm.position.set(60, sy * 72, 92);
      const mirCap = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 12), bMat);
      mirCap.position.set(58, sy * 81, 95);
      car.add(bPil, cPil, mirArm, mirCap);
    }
    car.add(buildCarInterior(-26, 118, 56, true));
    // フロントグリル・丸み角目プロジェクターヘッドライト・縦テール・バンパー
    const grille = new THREE.Mesh(new THREE.BoxGeometry(7, 76, 16), tMat);
    grille.position.set(172.5, 0, 62);
    const lowerGrille = new THREE.Mesh(new THREE.BoxGeometry(8, 108, 12), tMat);
    lowerGrille.position.set(172, 0, 36);
    const emb = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 3, 16), cMat);
    emb.rotation.z = Math.PI / 2;
    emb.position.set(175, 0, 62);
    car.add(grille, lowerGrille, emb);
    for (const sy of [-52, 52]) {
      const hlBox = new THREE.Mesh(new THREE.BoxGeometry(8, 32, 18), tMat);
      hlBox.position.set(171, sy, 62);
      const hlLens = new THREE.Mesh(new THREE.BoxGeometry(4, 28, 14), hMat);
      hlLens.position.set(174.2, sy, 62);
      const tlBox = new THREE.Mesh(new THREE.BoxGeometry(7, 20, 42), tMat);
      tlBox.position.set(-171.5, sy * 1.12, 82);
      const tlRed = new THREE.Mesh(new THREE.BoxGeometry(4, 16, 36), tailMat);
      tlRed.position.set(-174, sy * 1.12, 82);
      car.add(hlBox, hlLens, tlBox, tlRed);
    }
    addHeadlightBeams(car, 174, 52, 60);
    car.add(makeJapanesePlateMesh('#f4d43b', '#1c1c18', '足立 580', 'あ', '12-34', 176, 38, true));
    car.add(makeJapanesePlateMesh('#f4d43b', '#1c1c18', '足立 580', 'あ', '12-34', -176, 46, false));
    // ホイールハウス & 8スポークアルミホイール
    const wheelGroups = [];
    for (const [wx, wy] of [[112, 72], [112, -72], [-112, 72], [-112, -72]]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(31, 31, 20, 18), wellMat);
      arch.position.set(wx, wy * 0.86, 28);
      car.add(arch);
      const wg = buildDetailedWheel(26, 18, { spokeCount: 8, twinSpoke: false, rimColor: 0xd8dee4, caliperColor: 0x7a8490, isLeftSide: wy > 0 });
      wg.position.set(wx, wy, 26);
      car.add(wg);
      wheelGroups.push(wg);
    }
    car.scale.set(GARAGE_CAR_SCALE, GARAGE_CAR_SCALE, GARAGE_CAR_SCALE);
    car.userData.origScale = GARAGE_CAR_SCALE;
    car.userData.fullH = 156 * GARAGE_CAR_SCALE;
    car.userData.crushFactor = 1;
    car.userData.wheels = wheelGroups;
    return car;
  };

  // シルバーのプリウス (Toyota Prius — 流線型トライアングルモノフォルム・5ツインスポークアルミ・LEDブーメラン灯火 / +Xフロント)
  const createPriusThree = () => {
    const car = new THREE.Group();
    const bMat = makeCarPaintMat(0xc4cbd2, 0.72, 0.14);
    const gMat = makeCarGlassMat(0x0c1a27, 0.68);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.56, metalness: 0.30, side: THREE.DoubleSide });
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
    const hMat = new THREE.MeshBasicMaterial({ color: 0xfefdf2 });
    const drlMat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xe32222 });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, metalness: 0.94, roughness: 0.12, envMapIntensity: 1.9 });

    // 流線型ウェッジ・ロアボディ (全長448 x 全幅176)
    const lowerGeo = extrudeCarProfile([
      [-222, 30], [-225, 68], [-214, 92], [-170, 96],
      [96, 86], [176, 78, 220, 62],
      [226, 46], [222, 28], [208, 22], [-210, 22],
    ], 176, 8, 4);
    car.add(new THREE.Mesh(lowerGeo, bMat));
    // トライアングル・モノフォルム・グリーンハウス (強い前傾フロント〜流麗ファストバック)
    const cabinGeo = extrudeCarProfile([
      [-212, 92], [-110, 128, -22, 145],
      [22, 142, 108, 84],
    ], 144, 7, 4);
    car.add(new THREE.Mesh(cabinGeo, gMat));
    // 三角ピーク曲面ルーフパネル + リアスポイラー + シャークフィン
    const roofGeo = extrudeCarProfile([
      [-120, 124], [-42, 145, 16, 141], [12, 134], [-112, 118],
    ], 134, 4, 3);
    car.add(new THREE.Mesh(roofGeo, bMat));
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(24, 152, 5.5), tMat);
    spoiler.position.set(-214, 0, 94);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(4, 15, 4), bMat);
    fin.rotation.z = -0.35;
    fin.scale.set(1.8, 0.45, 1.0);
    fin.position.set(-72, 0, 141);
    car.add(spoiler, fin);
    // サイドBピラー・ドアハンドル・エアロミラー
    for (const sy of [-1, 1]) {
      const bPil = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 46), tMat);
      bPil.position.set(-14, sy * 72.5, 112);
      for (const hx of [24, -62]) {
        const hdl = new THREE.Mesh(new THREE.BoxGeometry(17, 4.2, 3.8), bMat);
        hdl.position.set(hx, sy * 88.5, 74);
        car.add(hdl);
      }
      const mirArm = new THREE.Mesh(new THREE.BoxGeometry(8, 9, 4), tMat);
      mirArm.position.set(70, sy * 82, 88);
      const mirCap = new THREE.Mesh(new THREE.BoxGeometry(16, 16, 10), bMat);
      mirCap.position.set(68, sy * 92, 92);
      car.add(bPil, mirArm, mirCap);
    }
    car.add(buildCarInterior(-14, 130, 58, true));
    // フロントグリル・トヨタハイブリッド風ブルーエンブレム・切れ長LEDヘッドライト・縦テール
    const grille = new THREE.Mesh(new THREE.BoxGeometry(8, 112, 16), tMat);
    grille.position.set(222.5, 0, 44);
    const emb = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 3, 18), cMat);
    emb.rotation.z = Math.PI / 2;
    emb.position.set(225.5, 0, 65);
    const embBlue = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 3.4, 16), new THREE.MeshBasicMaterial({ color: 0x2a7de1 }));
    embBlue.rotation.z = Math.PI / 2;
    embBlue.position.set(225.8, 0, 65);
    car.add(grille, emb, embBlue);
    for (const sy of [-64, 64]) {
      const s = Math.sign(sy);
      const hlBox = new THREE.Mesh(new THREE.BoxGeometry(28, 30, 12), tMat);
      hlBox.position.set(212, sy, 66);
      hlBox.rotation.y = 0.24;
      hlBox.rotation.z = -s * 0.22;
      const hlLed = new THREE.Mesh(new THREE.BoxGeometry(14, 24, 6), hMat);
      hlLed.position.set(219, sy, 65);
      hlLed.rotation.z = -s * 0.22;
      const drl = new THREE.Mesh(new THREE.BoxGeometry(18, 28, 2.5), drlMat);
      drl.position.set(217, sy, 61);
      drl.rotation.z = -s * 0.22;
      const tlBox = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 40), tMat);
      tlBox.position.set(-222, s * 68, 72);
      const tlRed = new THREE.Mesh(new THREE.BoxGeometry(4, 12, 34), tailMat);
      tlRed.position.set(-225, s * 68, 72);
      car.add(hlBox, hlLed, drl, tlBox, tlRed);
    }
    addHeadlightBeams(car, 224, 64, 62);
    car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 300', 'さ', '50-01', 226.5, 42, true));
    car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 300', 'さ', '50-01', -226, 52, false));
    // ホイールハウス & 5ツインスポークアルミ + ブルーキャリパー
    const wheelGroups = [];
    for (const [wx, wy] of [[136, 83], [136, -83], [-134, 83], [-134, -83]]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(37, 37, 24, 20), wellMat);
      arch.position.set(wx, wy * 0.86, 34);
      car.add(arch);
      const wg = buildDetailedWheel(32, 22, { spokeCount: 5, twinSpoke: true, rimColor: 0xd6dce4, caliperColor: 0x2563eb, isLeftSide: wy > 0 });
      wg.position.set(wx, wy, 32);
      car.add(wg);
      wheelGroups.push(wg);
    }
    car.scale.set(GARAGE_CAR_SCALE, GARAGE_CAR_SCALE, GARAGE_CAR_SCALE);
    car.userData.origScale = GARAGE_CAR_SCALE;
    car.userData.fullH = 147 * GARAGE_CAR_SCALE;
    car.userData.crushFactor = 1;
    car.userData.wheels = wheelGroups;
    return car;
  };

  // リアル軽バン (キャブオーバー商用バン・曲面フロント・スライドドアレール・透過キャブ・LEDライト / +Xフロント)
  const createParkedVan = (bodyColor, plateColor, hasLogo) => {
    const car = new THREE.Group();
    const bMat = makeCarPaintMat(bodyColor, 0.42, 0.22);
    const gMat = makeCarGlassMat(0x0f1c28, 0.72);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 0.76, metalness: 0.18, side: THREE.DoubleSide });
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
    const hMat = new THREE.MeshBasicMaterial({ color: 0xfff8e4 });
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xffa018 });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xd92424 });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xe0e6ec, metalness: 0.90, roughness: 0.16, envMapIntensity: 1.7 });

    // ベベル付きワンボックスキャブボディ (全長364 x 全幅164 x 全高186)
    const bodyGeo = extrudeCarProfile([
      [-180, 26], [-182, 176], [-172, 186],
      [126, 186], [142, 178], [166, 108],
      [180, 96], [182, 32], [172, 24], [-170, 24],
    ], 164, 7, 3);
    car.add(new THREE.Mesh(bodyGeo, bMat));
    // フロント＆サイド＆リアウィンドウ
    const fGlass = new THREE.Mesh(new THREE.BoxGeometry(5, 140, 72), gMat);
    fGlass.position.set(154, 0, 142);
    fGlass.rotation.y = -0.34;
    const rGlass = new THREE.Mesh(new THREE.BoxGeometry(5, 138, 66), gMat);
    rGlass.position.set(-182.5, 0, 138);
    car.add(fGlass, rGlass);
    for (const sy of [-1, 1]) {
      // フロントドア窓 + スライドドア窓 + 荷室窓
      const wFront = new THREE.Mesh(new THREE.BoxGeometry(74, 3.5, 56), gMat);
      wFront.position.set(102, sy * 82.2, 138);
      const wMid = new THREE.Mesh(new THREE.BoxGeometry(102, 3.5, 54), gMat);
      wMid.position.set(4, sy * 82.2, 138);
      const wRear = new THREE.Mesh(new THREE.BoxGeometry(102, 3.5, 54), gMat);
      wRear.position.set(-112, sy * 82.2, 138);
      // スライドドアレール & ドアハンドル & 縦型商用ミラー
      const rail = new THREE.Mesh(new THREE.BoxGeometry(148, 2.5, 3.2), tMat);
      rail.position.set(-88, sy * 82.8, 94);
      for (const hx of [76, 46]) {
        const hdl = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 4), tMat);
        hdl.position.set(hx, sy * 83.2, 92);
        car.add(hdl);
      }
      const mirArm = new THREE.Mesh(new THREE.BoxGeometry(10, 12, 4), tMat);
      mirArm.position.set(140, sy * 84, 124);
      const mirHead = new THREE.Mesh(new THREE.BoxGeometry(10, 13, 26), tMat);
      mirHead.position.set(144, sy * 92, 128);
      car.add(wFront, wMid, wRear, rail, mirArm, mirHead);
    }
    car.add(buildCarInterior(92, 134, 62, true));
    // 前後商用樹脂バンパー・グリル・ヘッドライト・ウインカー・テールランプ
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(14, 168, 24), tMat);
    fBumper.position.set(179, 0, 36);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(12, 168, 22), tMat);
    rBumper.position.set(-180, 0, 36);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(7, 94, 18), tMat);
    grille.position.set(181, 0, 68);
    const emb = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 3, 14), cMat);
    emb.rotation.z = Math.PI / 2;
    emb.position.set(183.5, 0, 86);
    car.add(fBumper, rBumper, grille, emb);
    for (const sy of [-60, 60]) {
      const hlBox = new THREE.Mesh(new THREE.BoxGeometry(7, 34, 22), tMat);
      hlBox.position.set(180.5, sy, 76);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(4, 28, 14), hMat);
      hl.position.set(183, sy, 78);
      const turn = new THREE.Mesh(new THREE.BoxGeometry(4, 28, 4.5), amberMat);
      turn.position.set(183, sy, 68.5);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(5, 22, 14), tailMat);
      tl.position.set(-183, sy, 40);
      car.add(hlBox, hl, turn, tl);
    }
    addHeadlightBeams(car, 184, 60, 74);
    const isYellowPlate = plateColor === 0xf2d144;
    car.add(makeJapanesePlateMesh(isYellowPlate ? '#f4d43b' : '#f2f3ee', isYellowPlate ? '#1c1c18' : '#1b5038', '足立 480', 'わ', hasLogo ? '41-20' : '73-05', 186.5, 40, true));
    car.add(makeJapanesePlateMesh(isYellowPlate ? '#f4d43b' : '#f2f3ee', isYellowPlate ? '#1c1c18' : '#1b5038', '足立 480', 'わ', hasLogo ? '41-20' : '73-05', -186.5, 58, false));
    if (hasLogo) {
      for (const sy of [-1, 1]) {
        const logo = new THREE.Mesh(new THREE.PlaneGeometry(54, 15), new THREE.MeshBasicMaterial({ color: 0xb44432, side: THREE.DoubleSide }));
        logo.rotation.x = Math.PI / 2;
        logo.position.set(14, sy * 83.4, 72);
        car.add(logo);
      }
    }
    const wheelGroups = [];
    for (const [wx, wy] of [[116, 78], [116, -78], [-112, 78], [-112, -78]]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(33, 33, 22, 18), wellMat);
      arch.position.set(wx, wy * 0.86, 30);
      car.add(arch);
      const wg = buildDetailedWheel(28, 20, { spokeCount: 6, twinSpoke: false, rimColor: 0xbec5cc, caliperColor: 0x666d75, isLeftSide: wy > 0 });
      wg.position.set(wx, wy, 28);
      car.add(wg);
      wheelGroups.push(wg);
    }
    car.scale.set(GARAGE_CAR_SCALE, GARAGE_CAR_SCALE, GARAGE_CAR_SCALE);
    car.userData.origScale = GARAGE_CAR_SCALE;
    car.userData.fullH = 189 * GARAGE_CAR_SCALE;
    car.userData.crushFactor = 1;
    car.userData.wheels = wheelGroups;
    return car;
  };

  // 赤いスポーツセダン (曲面ベベル造形・ガンメタ5ツインスポーク＋赤キャリパー・LED2眼＋ツインマフラー / +Xフロント)
  const createStaticSedan = (bodyColor, plateColor) => {
    const car = new THREE.Group();
    const bMat = makeCarPaintMat(bodyColor, 0.68, 0.13);
    const gMat = makeCarGlassMat(0x0c1824, 0.68);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.52, metalness: 0.35, side: THREE.DoubleSide });
    const wellMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 });
    const hMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
    const drlMat = new THREE.MeshBasicMaterial({ color: 0xe6f4ff });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2424 });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xe4eaf0, metalness: 0.94, roughness: 0.12, envMapIntensity: 1.9 });

    const lowerGeo = extrudeCarProfile([
      [-220, 28], [-224, 48], [-220, 78], [-208, 86],
      [-136, 88], [98, 86],
      [182, 80, 218, 66], [225, 50], [222, 30], [208, 22], [-208, 22],
    ], 178, 8, 4);
    car.add(new THREE.Mesh(lowerGeo, bMat));
    const cabinGeo = extrudeCarProfile([
      [-146, 84], [-100, 128, -68, 138],
      [16, 142, 52, 134], [108, 84],
    ], 144, 7, 4);
    car.add(new THREE.Mesh(cabinGeo, gMat));
    const roofGeo = extrudeCarProfile([
      [-86, 132], [-56, 141, 20, 141], [50, 135], [44, 129], [-78, 128],
    ], 134, 4, 3);
    car.add(new THREE.Mesh(roofGeo, bMat));
    // トランクリップスポイラー & ツインマフラー
    const lip = new THREE.Mesh(new THREE.BoxGeometry(14, 152, 5), tMat);
    lip.position.set(-216, 0, 88);
    car.add(lip);
    for (const ey of [-54, 54]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 16, 14), cMat);
      tip.rotation.z = Math.PI / 2;
      tip.position.set(-226, ey, 25);
      car.add(tip);
    }
    for (const sy of [-1, 1]) {
      const bPil = new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 42), tMat);
      bPil.position.set(-14, sy * 72.5, 110);
      for (const hx of [24, -64]) {
        const hdl = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 3.8), bMat);
        hdl.position.set(hx, sy * 89.5, 73);
        car.add(hdl);
      }
      const mirArm = new THREE.Mesh(new THREE.BoxGeometry(8, 9, 4), tMat);
      mirArm.position.set(68, sy * 83, 88);
      const mirCap = new THREE.Mesh(new THREE.BoxGeometry(17, 16, 10), bMat);
      mirCap.position.set(66, sy * 93, 92);
      car.add(bPil, mirArm, mirCap);
    }
    car.add(buildCarInterior(-12, 130, 58, true));
    const grille = new THREE.Mesh(new THREE.BoxGeometry(8, 102, 22), tMat);
    grille.position.set(222.5, 0, 56);
    const grilleTrim = new THREE.Mesh(new THREE.BoxGeometry(9, 106, 2.4), cMat);
    grilleTrim.position.set(223.2, 0, 67);
    const emb = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 3, 16), cMat);
    emb.rotation.z = Math.PI / 2;
    emb.position.set(225.5, 0, 60);
    car.add(grille, grilleTrim, emb);
    for (const sy of [-64, 64]) {
      const s = Math.sign(sy);
      const hlBox = new THREE.Mesh(new THREE.BoxGeometry(10, 36, 14), tMat);
      hlBox.position.set(219.5, sy, 64);
      hlBox.rotation.z = -s * 0.16;
      const hl = new THREE.Mesh(new THREE.BoxGeometry(4, 30, 6), hMat);
      hl.position.set(224.2, sy, 65);
      hl.rotation.z = -s * 0.16;
      const drl = new THREE.Mesh(new THREE.BoxGeometry(4, 32, 2.5), drlMat);
      drl.position.set(224.4, sy, 59);
      drl.rotation.z = -s * 0.16;
      const tlBox = new THREE.Mesh(new THREE.BoxGeometry(8, 42, 14), tMat);
      tlBox.position.set(-220, sy, 68);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(4, 38, 8), tailMat);
      tl.position.set(-224, sy, 69);
      car.add(hlBox, hl, drl, tlBox, tl);
    }
    addHeadlightBeams(car, 224, 64, 60);
    void plateColor;
    car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 300', 'な', '25-80', 226.5, 38, true));
    car.add(makeJapanesePlateMesh('#f2f3ee', '#1b5038', '足立 300', 'な', '25-80', -225.5, 52, false));
    const wheelGroups = [];
    for (const [wx, wy] of [[138, 84], [138, -84], [-136, 84], [-136, -84]]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 24, 20), wellMat);
      arch.position.set(wx, wy * 0.86, 33);
      car.add(arch);
      const wg = buildDetailedWheel(31, 22, { spokeCount: 5, twinSpoke: true, rimColor: 0x8e96a0, caliperColor: 0xe02424, isLeftSide: wy > 0 });
      wg.position.set(wx, wy, 31);
      car.add(wg);
      wheelGroups.push(wg);
    }
    car.scale.set(GARAGE_CAR_SCALE, GARAGE_CAR_SCALE, GARAGE_CAR_SCALE);
    car.userData.origScale = GARAGE_CAR_SCALE;
    car.userData.fullH = 143 * GARAGE_CAR_SCALE;
    car.userData.crushFactor = 1;
    car.userData.wheels = wheelGroups;
    return car;
  };
  const registerVehicle = (name, mesh, x, y, z, yaw = Math.PI / 2) => {
    mesh.position.set(x, y, z);
    mesh.rotation.z = yaw;
    world.add(mesh);
    const v = { name, mesh, x, y, z, yaw, speed: 0 };
    vehicles.push(v);
    return v;
  };



  // 3連ゲート配置 (idx:0=右 / idx:1=中央 / idx:2=左 — 開口 x:-3325..-1325 を3等分)
  const baySpecs = [
    { cx: -1668, w: 634, isRight: true },
    { cx: -2326, w: 634, isRight: false },
    { cx: -2984, w: 634, isRight: false },
  ];
  baySpecs.forEach((spec, idx) => {
    const cx = spec.cx;
    const gw = spec.w;
    const shutterGroup = new THREE.Group();
    // ゲート本体（下部キックプレート・左右縦框・上部レール・縦横メッシュ格子）
    const kick = new THREE.Mesh(new THREE.BoxGeometry(gw, 10, 28), gateFrameMat);
    kick.position.set(cx, GATE_Y, GATE_BASE_Z + 14);
    shutterGroup.add(kick);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(gw, 12, 12), gateFrameMat);
    topBar.position.set(cx, GATE_Y, GATE_BASE_Z + GATE_H - 6);
    shutterGroup.add(topBar);
    const stileW = 50;
    for (const side of [-1, 1]) {
      const stile = new THREE.Mesh(new THREE.BoxGeometry(stileW, 10, GATE_H), gateFrameMat);
      stile.position.set(cx + side * (gw / 2 - stileW / 2), GATE_Y, GATE_BASE_Z + GATE_H / 2);
      shutterGroup.add(stile);
      // 「後進乗込専用」縦標識
      const vSign = new THREE.Mesh(new THREE.PlaneGeometry(24, 92), vSignMat);
      vSign.rotation.x = Math.PI / 2;
      vSign.position.set(cx + side * (gw / 2 - stileW / 2), GATE_Y + 5.6, GATE_BASE_Z + GATE_H * 0.56);
      shutterGroup.add(vSign);
    }
    // 上部黄色「注意・確認」シール
    const topWarn = new THREE.Mesh(new THREE.PlaneGeometry(72, 11), topWarnMat);
    topWarn.rotation.x = Math.PI / 2;
    topWarn.position.set(cx, GATE_Y + 6.5, GATE_BASE_Z + GATE_H - 6);
    shutterGroup.add(topWarn);
    // 透過メッシュ格子（車がくっきり透けて見える銀の細格子）
    const meshW = gw - stileW * 2;
    const meshH = GATE_H - 40;
    const vCount = 26;
    for (let i = 0; i <= vCount; i++) {
      const bx = cx - meshW / 2 + (meshW * i) / vCount;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.2, meshH), gateBarMat);
      bar.position.set(bx, GATE_Y, GATE_BASE_Z + 28 + meshH / 2);
      shutterGroup.add(bar);
    }
    for (let j = 1; j <= 3; j++) {
      const bz = GATE_BASE_Z + 28 + (meshH * j) / 4;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(meshW, 2.2, 1.7), gateBarMat);
      bar.position.set(cx, GATE_Y, bz);
      shutterGroup.add(bar);
    }
    // 右ベイ（IMG_4532 / IMG_6894）の4枚の警告・取扱説明ボード＋左小ピクト帯
    if (spec.isRight) {
      const addSign = (dx, dz, sw, sh, mat) => {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat);
        s.rotation.x = Math.PI / 2;
        s.position.set(cx + dx, GATE_Y + 3.2, GATE_BASE_Z + dz);
        shutterGroup.add(s);
      };
      addSign(-meshW / 2 + 15, 74, 20, 78, picStripMat);
      addSign(-158, 72, 118, 92, yellowBoardMat);
      addSign(-32, 74, 92, 84, whiteBoard1Mat);
      addSign(76, 74, 92, 84, whiteBoard2Mat);
      addSign(168, 76, 68, 70, whiteBoard3Mat);
    }
    world.add(shutterGroup);

    // 昇降台デッキ (2段式: 上段 z=0 / 下段 z=-LIFT_TIER_GAP)
    const bayBackY = 975;
    const bayFrontY = GATE_Y - 22;
    const deckW = gw - 20;
    const deckLen = bayFrontY - bayBackY;
    const deckY = (bayBackY + bayFrontY) / 2;
    const deckGroup = new THREE.Group();
    deckGroup.position.set(cx, deckY, LIFT_MID_Z);
    // 上段デッキ
    const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(deckW, deckLen, 14), deckMat);
    deckPlate.position.set(0, 0, -7);
    deckGroup.add(deckPlate);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(10, deckLen, 20), curbMat);
      rail.position.set(side * (deckW / 2 - 5), 0, -2);
      deckGroup.add(rail);
    }
    // 下段デッキ (地下格納)
    const lowerPlate = new THREE.Mesh(new THREE.BoxGeometry(deckW, deckLen, 14), deckMat);
    lowerPlate.position.set(0, 0, -LIFT_TIER_GAP - 7);
    deckGroup.add(lowerPlate);
    for (const side of [-1, 1]) {
      const lRail = new THREE.Mesh(new THREE.BoxGeometry(10, deckLen, 20), curbMat);
      lRail.position.set(side * (deckW / 2 - 5), 0, -LIFT_TIER_GAP - 2);
      deckGroup.add(lRail);
      // 上下段を結ぶ側面吊り支柱
      for (const pyOff of [-deckLen * 0.42, deckLen * 0.42]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(12, 18, LIFT_TIER_GAP), curbMat);
        strut.position.set(side * (deckW / 2 - 6), pyOff, -LIFT_TIER_GAP / 2);
        deckGroup.add(strut);
      }
    }
    // 上段・下段とも world 直下に配置し、全6台を昇降連動＋個別運転可能にする
    if (idx === 0) {
      registerVehicle('シルバーのプリウス', createPriusThree(), cx, 2240, LIFT_MID_Z, Math.PI / 2);
      registerVehicle('濃灰軽バン', createParkedVan(0x3b3f45, 0xe8e9e4, true), cx, 2310, LIFT_MID_Z - LIFT_TIER_GAP, Math.PI / 2);
    } else if (idx === 1) {
      registerVehicle('赤いセダン', createStaticSedan(0x8f2424, 0xf2f3ee), cx, 2220, LIFT_MID_Z - LIFT_TIER_GAP, Math.PI / 2);
    } else {
      registerVehicle('白いアルト', createAltoThree(), cx, 2320, LIFT_MID_Z, Math.PI / 2);
      registerVehicle('白い軽バン', createParkedVan(0xf0f1ec, 0xf2d144, false), cx, 2310, LIFT_MID_Z - LIFT_TIER_GAP, Math.PI / 2);
    }

    world.add(deckGroup);
    const deckFloor = { cx, cy: deckY, hw: deckW / 2, hh: deckLen / 2, a: 0, top: LIFT_MID_Z / 100 };
    const lowerFloor = { cx, cy: deckY, hw: deckW / 2, hh: deckLen / 2, a: 0, top: (LIFT_MID_Z - LIFT_TIER_GAP) / 100 };
    floorBoxes.push(deckFloor, lowerFloor);

    // 昇降シャッターの動的当たり判定 (閉じている間・昇降途中は歩行・車両ともに衝突、地下格納時に自動解除)
    const shutterSolid = {
      cx,
      cy: GATE_Y,
      hw: gw / 2,
      hh: 10,
      z0: GATE_BASE_Z - 20,
      z1: GATE_BASE_Z + GATE_H,
      a: 0,
      open: false,
    };
    solids.push(shutterSolid);

    garageControls.push({
      cx,
      cy: deckY,
      hw: deckW / 2,
      hh: deckLen / 2,
      shutterGroup,
      shutterSolid,
      gateBaseZ: GATE_BASE_Z,
      gateVisualH: GATE_H,
      shutterAmt: 0,
      shutterTarget: 0,
      gateH: GATE_H + 14,
      deck: deckGroup,
      deckFloor,
      lowerFloor,
      shutterBtnMat: null,
      liftZ: LIFT_MID_Z,
      liftTarget: LIFT_MID_Z,
    });
  });

  // 3箇所それぞれの昇降機スイッチ操作盤タワー (右ベイ=-1338 / 中央ベイ=-1997 / 左ベイ=-2655)
  const makeSwitchPanelTex = (unitLabel) => makeGarageCanvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dde0e2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#5c6268';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    // ヘッダー
    ctx.fillStyle = '#262b30';
    ctx.fillRect(14, 14, w - 28, 56);
    ctx.fillStyle = '#f8f9f6';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unitLabel, w / 2, 42);
    // 3段ボタン区画 (上から シャッター開閉 / 上昇 / 下降)
    const rows = [
      { y: 86, h: 128, bg: '#eef6f0', border: '#2f9e5b', label: 'シャッター', sub: '開 / 閉' },
      { y: 226, h: 128, bg: '#edf4fb', border: '#2c7ec8', label: '昇降機', sub: '上 昇 ▲' },
      { y: 366, h: 128, bg: '#fdf3e7', border: '#d98218', label: '昇降機', sub: '下 降 ▼' },
    ];
    for (const r of rows) {
      ctx.fillStyle = r.bg;
      ctx.fillRect(16, r.y, w - 32, r.h);
      ctx.strokeStyle = r.border;
      ctx.lineWidth = 4;
      ctx.strokeRect(16, r.y, w - 32, r.h);
      ctx.fillStyle = '#1f2326';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(r.label, 28, r.y + 30);
      ctx.fillStyle = r.border;
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(r.sub, 28, r.y + 92);
    }
  });
  const towerSpecs = [
    { gIdx: 0, px: -1338, label: '3番機 (右)' },
    { gIdx: 1, px: -1997, label: '2番機 (中)' },
    { gIdx: 2, px: -2655, label: '1番機 (左)' },
  ];
  for (const ts of towerSpecs) {
    const px = ts.px;
    const py = GATE_Y + 26;
    const baseZ = GATE_BASE_Z;
    const boxMain = new THREE.Mesh(
      new THREE.BoxGeometry(50, 22, 120),
      new THREE.MeshStandardMaterial({ color: 0xc9cdcf, roughness: 0.45, metalness: 0.35 })
    );
    boxMain.position.set(px, py, baseZ + 148);
    world.add(boxMain);
    const panelFace = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 114),
      makePlaneMat(makeSwitchPanelTex(ts.label), 0.46)
    );
    panelFace.rotation.x = Math.PI / 2;
    panelFace.position.set(px, py + 11.4, baseZ + 148);
    world.add(panelFace);
    const keyBox = new THREE.Mesh(new THREE.BoxGeometry(36, 20, 28), postMat);
    keyBox.position.set(px, py, baseZ + 74);
    world.add(keyBox);
    const warnTop = new THREE.Mesh(new THREE.BoxGeometry(36, 20, 22), sensorYellowMat);
    warnTop.position.set(px, py, baseZ + 219);
    world.add(warnTop);
    const beaconBase = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 14, 10, 16),
      new THREE.MeshStandardMaterial({ color: 0xd8dad6, roughness: 0.45 })
    );
    beaconBase.rotation.x = Math.PI / 2;
    beaconBase.position.set(px, py, baseZ + 236);
    world.add(beaconBase);
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xffaa22,
      emissive: 0xff8c00,
      emissiveIntensity: 1.0,
      transparent: true,
      opacity: 0.88,
      roughness: 0.20,
    });
    garageBeaconMats.push(bMat);
    const beaconDome = new THREE.Mesh(new THREE.CylinderGeometry(9, 10, 22, 16), bMat);
    beaconDome.rotation.x = Math.PI / 2;
    beaconDome.position.set(px, py, baseZ + 252);
    world.add(beaconDome);

    // 上から: ①シャッター開閉 (下に潜る) ②昇降機 上がる ③昇降機 下がる
    const makeTowerBtn = (dz, color, action) => {
      const bezel = new THREE.Mesh(
        new THREE.CylinderGeometry(10.5, 11, 3, 20),
        new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5, metalness: 0.4 })
      );
      bezel.position.set(px + 13, py + 11.8, baseZ + dz);
      world.add(bezel);
      const btnMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.28,
        roughness: 0.28,
      });
      const b = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 5.5, 20), btnMat);
      b.position.set(px + 13, py + 13.8, baseZ + dz);
      b.userData.garageIdx = ts.gIdx;
      b.userData.garageAction = action;
      world.add(b);
      liftPickables.push(b);
      return btnMat;
    };
    const shutterMat = makeTowerBtn(172, 0x2ecc71, 'shutterToggle');
    makeTowerBtn(141, 0x3498db, 'liftUp');
    makeTowerBtn(110, 0xf39c12, 'liftDown');
    if (garageControls[ts.gIdx]) garageControls[ts.gIdx].shutterBtnMat = shutterMat;
  }

  /* ------------------------------------------------------------------ 1F Bang & Olufsen ステレオ (BeoSound 9000 + BeoLab 8000 / 3Dジャズ音源) */
  const stereoPos = new THREE.Vector3(-615, 2378, GROUND_1F);
  const stereoGroup = new THREE.Group();
  stereoGroup.position.copy(stereoPos);
  stereoGroup.rotation.z = (-3 * Math.PI) / 4; // SW角(西壁x=-710.5 / 傾斜南壁y=2465)の内側に収め、NE方向(自動ドア・ロビー中央)に正対
  stereoGroup.scale.set(1.5, 1.5, 1.5); // 150%サイズ

  // ブラッシュド・アルマイト銀テクスチャ
  const boAluTex = makeCanvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#cfd4da');
    gr.addColorStop(0.45, '#e8ecf0');
    gr.addColorStop(0.55, '#d9dee4');
    gr.addColorStop(1, '#bcc2c9');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(40,46,54,0.06)';
      g.fillRect(Math.random() * w, 0, 1, h);
    }
  });
  const boGrilleTex = makeCanvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#181a1d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1.5, h);
  });
  boGrilleTex.wrapS = boGrilleTex.wrapT = THREE.RepeatWrapping;
  boGrilleTex.repeat.set(2, 6);

  const boDisplayTex = makeCanvasTex(256, 96, (g, w, h) => {
    g.fillStyle = '#0c0e11';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d4dae0';
    g.font = '600 13px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('BANG & OLUFSEN', w / 2, 22);
    // ドットマトリクス風グリーン表示
    g.fillStyle = '#4be38a';
    g.font = 'bold 26px "Courier New", monospace';
    g.fillText('CD 2  01:42', w / 2, 56);
    // ミニマル操作アイコン
    g.strokeStyle = 'rgba(218,224,232,0.55)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(46, 78); g.lineTo(w - 46, 78);
    g.stroke();
    g.fillStyle = '#b9c2cc';
    g.font = '500 10px system-ui, sans-serif';
    g.fillText('◀◀   PLAY   ▶▶   RADIO   LIST', w / 2, 90);
  });

  const boAluMat = new THREE.MeshStandardMaterial({
    map: boAluTex,
    color: 0xe6eaee,
    metalness: 0.9,
    roughness: 0.24,
  });
  const boDarkAluMat = new THREE.MeshStandardMaterial({
    color: 0x1d2025,
    metalness: 0.68,
    roughness: 0.34,
  });
  const boCastBaseMat = new THREE.MeshStandardMaterial({
    color: 0x15171a,
    metalness: 0.35,
    roughness: 0.62,
  });
  const boGrilleMat = new THREE.MeshStandardMaterial({
    map: boGrilleTex,
    color: 0x202226,
    roughness: 0.88,
    metalness: 0.08,
  });
  const boGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e12,
    metalness: 0.25,
    roughness: 0.08,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });
  const boDisplayMat = new THREE.MeshBasicMaterial({ map: boDisplayTex, side: THREE.DoubleSide });
  const boLedMat = new THREE.MeshBasicMaterial({ color: 0x45e887 });
  const boCdColors = [0xdde6f2, 0xc8d9ea, 0xe8d9c8, 0xd4e2d8, 0xd9d2e8, 0xe6e6ea];

  // --- 中央: BeoSound 9000 (縦型6連奏CDチェンジャー・フロアスタンド仕様) ---
  const bsGroup = new THREE.Group();
  // 重厚な円形キャストベースプレート
  const bsBase = new THREE.Mesh(new THREE.CylinderGeometry(20, 21.5, 2.8, 40), boCastBaseMat);
  bsBase.rotation.x = Math.PI / 2;
  bsBase.position.set(0, -1, 1.4);
  bsGroup.add(bsBase);
  const bsBaseRing = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 19.2, 0.8, 40), boAluMat);
  bsBaseRing.rotation.x = Math.PI / 2;
  bsBaseRing.position.set(0, -1, 3.0);
  bsGroup.add(bsBaseRing);
  // スタンド支柱 (アルミツインポール + 背面ブラック配線チャンネル)
  for (const px of [-5.2, 5.2]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 56, 20), boAluMat);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(px, -3.5, 31);
    bsGroup.add(pole);
  }
  const cableCh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 54), boDarkAluMat);
  cableCh.position.set(0, -5.0, 30);
  bsGroup.add(cableCh);

  // 本体シャーシ (縦長ブラックバック + 左右アルミサイドフレーム + 上下キャップ)
  const bsBodyZ0 = 52;
  const bsBodyH = 114;
  const bsBodyCZ = bsBodyZ0 + bsBodyH / 2;
  const bsBack = new THREE.Mesh(new THREE.BoxGeometry(31, 6.2, bsBodyH), boDarkAluMat);
  bsBack.position.set(0, -3.2, bsBodyCZ);
  bsGroup.add(bsBack);
  for (const sx of [-16.0, 16.0]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 8.8, bsBodyH + 1.2), boAluMat);
    rail.position.set(sx, -1.6, bsBodyCZ);
    bsGroup.add(rail);
  }
  for (const sz of [bsBodyZ0 - 0.8, bsBodyZ0 + bsBodyH + 0.8]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(34, 9.2, 2.0), boAluMat);
    cap.position.set(0, -1.6, sz);
    bsGroup.add(cap);
  }
  // 内側のアルミCDバックプレート (6枚が並ぶ縦型トレイ面)
  const bsTray = new THREE.Mesh(new THREE.BoxGeometry(27.5, 0.8, 92), boAluMat);
  bsTray.position.set(0, 0.2, bsBodyZ0 + 62);
  bsGroup.add(bsTray);
  // 6連奏 CDディスク (縦並び・センターハブ付き)
  const cdGeo = new THREE.CylinderGeometry(6.8, 6.8, 0.45, 32);
  const hubGeo = new THREE.CylinderGeometry(2.0, 2.0, 0.9, 20);
  const holeGeo = new THREE.CylinderGeometry(0.9, 0.9, 1.05, 16);
  for (let i = 0; i < 6; i++) {
    const cdZ = bsBodyZ0 + 23 + i * 15.2;
    const cdX = -1.8;
    const cdMat = new THREE.MeshStandardMaterial({
      color: boCdColors[i],
      metalness: 0.92,
      roughness: 0.14,
    });
    const cd = new THREE.Mesh(cdGeo, cdMat);
    cd.position.set(cdX, 1.4, cdZ);
    bsGroup.add(cd);
    const hub = new THREE.Mesh(hubGeo, boDarkAluMat);
    hub.position.set(cdX, 1.5, cdZ);
    bsGroup.add(hub);
    const hole = new THREE.Mesh(holeGeo, boAluMat);
    hole.position.set(cdX, 1.52, cdZ);
    bsGroup.add(hole);
    // 左縁の小さなトラックインジケーターバー
    const tick = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.8), i === 4 ? boLedMat : boDarkAluMat);
    tick.position.set(10.8, 1.2, cdZ);
    bsGroup.add(tick);
  }
  // 象徴的な横移動 CDクランプキャリッジ (5枚目/CD2相当の位置に装着)
  const clampZ = bsBodyZ0 + 23 + 4 * 15.2;
  const clampBar = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.8, 3.6), boDarkAluMat);
  clampBar.position.set(0, 2.1, clampZ);
  bsGroup.add(clampBar);
  const clampDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 1.4, 24), boAluMat);
  clampDisc.position.set(-1.8, 2.5, clampZ);
  bsGroup.add(clampDisc);
  const clampLed = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 0.6), boLedMat);
  clampLed.position.set(11.4, 3.05, clampZ);
  bsGroup.add(clampLed);

  // 下部コントロールパネル & グリーンLEDディスプレイ
  const ctrlPanel = new THREE.Mesh(new THREE.BoxGeometry(30.4, 1.2, 13.5), boDarkAluMat);
  ctrlPanel.position.set(0, 1.2, bsBodyZ0 + 7.2);
  bsGroup.add(ctrlPanel);
  const dispPlane = new THREE.Mesh(new THREE.PlaneGeometry(27.5, 10.2), boDisplayMat);
  dispPlane.rotation.set(Math.PI / 2, 0, 0);
  dispPlane.position.set(0, 1.95, bsBodyZ0 + 7.2);
  bsGroup.add(dispPlane);

  // スモークガラス前面扉
  const bsGlass = new THREE.Mesh(new THREE.BoxGeometry(30.6, 0.7, bsBodyH - 2), boGlassMat);
  bsGlass.position.set(0, 3.3, bsBodyCZ);
  bsGroup.add(bsGlass);
  stereoGroup.add(bsGroup);

  // --- 左右: BeoLab 8000 ("ペンシル型" アクティブフロアタワー・スピーカー ×2) ---
  const createBeoLab8000 = () => {
    const sp = new THREE.Group();
    // 円形キャストアイアン台座
    const base = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 15.8, 3.2, 36), boCastBaseMat);
    base.rotation.x = Math.PI / 2;
    base.position.set(0, 0, 1.6);
    sp.add(base);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.8, 3.0, 28), boDarkAluMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0, 4.4);
    sp.add(collar);
    // 細長く優雅にテーパーするブラッシュドアルミ胴体 (LatheGeometry でZ軸上向き)
    const pts = [
      new THREE.Vector2(4.2, 0),
      new THREE.Vector2(5.1, 18),
      new THREE.Vector2(6.4, 52),
      new THREE.Vector2(7.6, 96),
      new THREE.Vector2(8.5, 134),
      new THREE.Vector2(8.8, 158),
      new THREE.Vector2(8.2, 162),
    ];
    const bodyGeo = new THREE.LatheGeometry(pts, 32);
    bodyGeo.rotateX(Math.PI / 2);
    const body = new THREE.Mesh(bodyGeo, boAluMat);
    body.scale.set(1.06, 0.88, 1.0);
    body.position.set(0, -0.5, 5.2);
    sp.add(body);
    // 前面の黒ファブリック・アコースティックグリル (縦長の曲面パネル)
    const gPts = [
      new THREE.Vector2(3.6, 0),
      new THREE.Vector2(4.6, 22),
      new THREE.Vector2(5.9, 64),
      new THREE.Vector2(7.1, 114),
      new THREE.Vector2(7.4, 142),
    ];
    const grilleGeo = new THREE.LatheGeometry(gPts, 24, Math.PI - Math.PI * 0.42, Math.PI * 0.84);
    grilleGeo.rotateX(Math.PI / 2);
    const grille = new THREE.Mesh(grilleGeo, boGrilleMat);
    grille.scale.set(0.95, 1.0, 1.0);
    grille.position.set(0, 1.4, 21);
    sp.add(grille);
    // 象徴的な斜めカットのトップキャップ
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(8.9, 8.7, 3.0, 32), boDarkAluMat);
    topCap.rotation.x = Math.PI / 2 - 0.16;
    topCap.scale.set(1.06, 1.0, 0.9);
    topCap.position.set(0, -0.4, 166.5);
    sp.add(topCap);
    // 小さな緑色アクティブLEDドット
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), boLedMat);
    led.position.set(0, 7.6, 158.5);
    sp.add(led);
    // 背面アルミヒートシンク縦リブ
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 128), boDarkAluMat);
    fin.position.set(0, -7.8, 76);
    sp.add(fin);
    return sp;
  };

  const spLeft = createBeoLab8000();
  spLeft.position.set(-46, 2, 0);
  spLeft.rotation.z = 0.22; // 中央へわずかにトーイン
  stereoGroup.add(spLeft);
  const spRight = createBeoLab8000();
  spRight.position.set(46, 2, 0);
  spRight.rotation.z = -0.22;
  stereoGroup.add(spRight);

  world.add(stereoGroup);
  solids.push({ cx: stereoPos.x, cy: stereoPos.y, hw: 78, hh: 78, a: 0, z0: GROUND_1F, z1: GROUND_1F + 260, open: false });

  /* ------------------------------------------------------------------ 3Dオブジェクト (GLB不使用・Three.js再現) */
  // ガンダム / ロボ / プリンタ / 各種機械(lef200, mo220, ls100, フォトベンチ80/100, コンポジット, アクスタ)は削除
  setLoadStatus('什器・車両を生成しています…');
  let passatObj = null;
  let passatState = { x: -2225, y: 1900, z: LIFT_HIGH_Z, yaw: Math.PI / 2, speed: 0 };

  for (const inst of modelInsts) {
    if (inst.name === '棚') {
      // ショールーム壁面の4段旧棚(46..55)は build2FGalleryDetails の透明ガラス6段棚へ置換済み
      if (inst.x >= 350 && inst.x <= 2200 && inst.y >= -450 && inst.y <= 650 && (inst.h || 0) >= 220) {
        continue;
      }
      // 3F吹き抜け仮手すり(x=-168, y=750, z=600)は build3FElevatorHallDetails のアルミ水平手すりへ置換
      if (Math.abs(inst.x - (-168)) < 15 && Math.abs(inst.y - 750) < 15 && Math.abs(inst.z - 600) < 15) {
        continue;
      }
      world.add(createShelfThree(inst));
      const w = Math.max(40, inst.w || 200);
      const h = Math.max(40, inst.h || 150);
      const d = Math.max(12, inst.d || 15);
      const a = (inst.angle || 0) * D2R;
      const hw = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * d) / 2;
      const hh = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * d) / 2;
      solids.push({
        cx: inst.x,
        cy: inst.y,
        hw,
        hh,
        a: 0,
        z0: inst.z - h / 2,
        z1: inst.z + h / 2,
        open: false,
      });
      continue;
    }
    if (inst.name === '棚黒') {
      world.add(createBlackRackThree(inst));
      const w = Math.max(30, inst.w || 75);
      const h = Math.max(40, inst.h || 275);
      const d = Math.max(80, inst.d || 400);
      const a = (inst.angle || 0) * D2R;
      const hw = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2;
      const hh = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2;
      solids.push({
        cx: inst.x,
        cy: inst.y,
        hw,
        hh,
        a: 0,
        z0: inst.z,
        z1: inst.z + d,
        open: false,
      });
      continue;
    }
    if (inst.name === 'パサート') {
      passatObj = createPassatThree();
      passatObj.scale.set(GARAGE_CAR_SCALE, GARAGE_CAR_SCALE, GARAGE_CAR_SCALE);
      passatObj.userData.origScale = GARAGE_CAR_SCALE;
      passatObj.userData.fullH = 147 * GARAGE_CAR_SCALE;
      passatObj.userData.crushFactor = 1;
      const bay1 = garageControls[1];
      passatState = registerVehicle(
        'パサート',
        passatObj,
        bay1 ? bay1.cx : inst.x,
        2200,
        LIFT_MID_Z,
        inst.angle * D2R
      );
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
    crouched: false,
    eyeH: EYE_H,
  };

  /* ------------------------------------------------------------------ しゃがむ / 立つ ボタン (右下) */
  const crouchBtn = document.createElement('button');
  crouchBtn.textContent = 'しゃがむ';
  crouchBtn.setAttribute('aria-label', 'しゃがむ');
  crouchBtn.style.cssText =
    'position:fixed;z-index:8;right:16px;bottom:42px;pointer-events:auto;font:600 14px system-ui;color:#fff;background:rgba(16,24,32,.86);border:1px solid rgba(255,255,255,.35);border-radius:12px;padding:9px 16px;cursor:pointer;backdrop-filter:blur(6px);box-shadow:0 2px 8px rgba(0,0,0,.35);';
  function toggleCrouch() {
    P.crouched = !P.crouched;
    crouchBtn.textContent = P.crouched ? '立つ' : 'しゃがむ';
    crouchBtn.setAttribute('aria-label', crouchBtn.textContent);
    crouchBtn.style.background = P.crouched ? 'rgba(106,82,60,.94)' : 'rgba(16,24,32,.86)';
    crouchBtn.style.borderColor = P.crouched ? '#ff9d2a' : 'rgba(255,255,255,.35)';
  }
  crouchBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  crouchBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleCrouch(); });
  document.body.appendChild(crouchBtn);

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

  const findNearestVehicle = () => {
    let best = null, bestD = 560;
    for (const v of vehicles) {
      const d = Math.hypot(P.gx - v.x, P.gy - v.y);
      if (d < bestD && Math.abs(P.feetZ - v.z) < 280) {
        bestD = d;
        best = v;
      }
    }
    return best;
  };
  function toggleDrive(target) {
    if (P.driving) {
      const v = activeVehicle;
      P.driving = false;
      if (v) {
        v.speed = 0;
        // 降車時は1F/道路面より下に落ちない安全な位置(運転席/助手席/後/前/エプロン)を選ぶ
        const rx = -Math.sin(v.yaw), ry = Math.cos(v.yaw);
        const fx = Math.cos(v.yaw), fy = Math.sin(v.yaw);
        const minExitZ = ROAD_Z + 4;
        const baseZ = Math.max(minExitZ, v.z);
        const candidates = [
          [v.x - rx * 255, v.y - ry * 255],
          [v.x + rx * 255, v.y + ry * 255],
          [v.x - fx * 520, v.y - fy * 520],
          [v.x + fx * 520, v.y + fy * 520],
          [v.x, Math.max(2770, v.y)],
          [-2325, 2800],
        ];
        let placed = false;
        for (const [cx, cy] of candidates) {
          const fz = floorHeightAt(cx, cy, baseZ + 30);
          if (fz >= ROAD_Z - 25 && !blocked(cx, cy, fz + 12, fz + P.eyeH)) {
            P.gx = cx;
            P.gy = cy;
            P.feetZ = Math.max(minExitZ, fz);
            placed = true;
            break;
          }
        }
        if (!placed) {
          P.gx = -2325;
          P.gy = 2800;
          P.feetZ = minExitZ;
        }
        P.vz = 0;
      }
      activeVehicle = null;
    } else {
      const v = target || nearbyVehicle || findNearestVehicle();
      if (!v) return;
      activeVehicle = v;
      P.driving = true;
    }
    driveBtn.textContent = P.driving ? '降車' : (nearbyVehicle ? `${nearbyVehicle.name}乗車` : '乗車');
    drivePad.style.display = P.driving ? 'grid' : 'none';
    crouchBtn.style.display = P.driving ? 'none' : 'block';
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

  /* ------------------------------------------------------------------ 3D ジャズ BGM (デフォルト自動再生) */
  let bgmCtx = null, bgmGain = null, bgmPanner = null, bgmPlaying = false, bgmTimer = 0;
  function segIntersectsAABB(ax, ay, bx, by, aabb) {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const checks = [
      [-dx, ax - aabb.minx], [dx, aabb.maxx - ax],
      [-dy, ay - aabb.miny], [dy, aabb.maxy - ay],
    ];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-6) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
      }
    }
    return t0 <= t1;
  }
  function isJazzMutedAt(px, py, pz) {
    // 屋外は聞こえない (南外壁外・東側エントランス外・北/西外・屋上)
    if (py > 2565 || (px > 1360 && py > 700) || px > 2240 || px < -3680 || py < -570 || pz >= 1490) return true;
    // 3F以上は聞こえない (2F螺旋階段入口〜奥で自然減衰する範囲のみ)
    if (pz >= 450) return true;
    // 1F/2F トイレ・西側階段室 (扉で仕切られた密閉空間)
    if (px < -2425 && py < -175) return true;
    if (px < -2905) return true;
    // 閉まっている同階ドアが音源〜プレイヤー間にある場合は聞こえない
    if (doors && doors.doors) {
      const inElevCab = px >= -610 && px <= -270 && py <= -46 && py >= -470;
      for (const d of doors.doors) {
        if (!d.aabb) continue;
        const dMidZ = (d.aabb.z0 + d.aabb.z1) / 2;
        if (Math.abs(dMidZ - pz) > 280) continue;
        if ((d.amt || 0) >= 0.25) continue;
        if (d.kind === 'elev' && inElevCab) return true;
        if (segIntersectsAABB(stereoPos.x, stereoPos.y, px, py, d.aabb)) return true;
      }
    }
    // 1F 北側諸室・西側ガレージ (壁越し遮音: エントランス吹き抜けのみ鳴る)
    if (pz < -100) {
      if (py < 640) return true;
      if (px < -1320 && py > 650) return true;
    }
    // 2F 奥の北側部屋 (扉閉時は遮音)
    if (pz >= -100 && pz < 450 && py < -150) return true;
    return false;
  }
  function updateBgmSpatial() {
    if (!bgmCtx || !bgmPanner || !bgmGain) return;
    const dx = P.gx - stereoPos.x, dy = P.gy - stereoPos.y, dz = P.feetZ - stereoPos.z;
    // 垂直方向をやや強めに減衰させ、2F螺旋階段入口は聞こえ、奥へ入ると0まで自然に消える
    const dist = Math.hypot(dx, dy, dz * 1.45) / 100;
    const maxHearDist = 16.0;
    let atten = 0;
    if (!isJazzMutedAt(P.gx, P.gy, P.feetZ) && dist < maxHearDist) {
      const t = 1 - dist / maxHearDist;
      atten = t * t;
    }
    bgmGain.gain.setTargetAtTime(atten * 0.28, bgmCtx.currentTime, 0.12);
    if (bgmPanner.pan) {
      const rightX = Math.cos(P.yaw), rightY = Math.sin(P.yaw);
      const pan = Math.max(-1, Math.min(1, ((-dx * rightX - dy * rightY) / 100) * 0.12));
      bgmPanner.pan.setTargetAtTime(pan, bgmCtx.currentTime, 0.08);
    }
  }
  function startBgm() {
    if (bgmPlaying) {
      if (bgmCtx && bgmCtx.state === 'suspended') bgmCtx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    bgmCtx = new AC();
    if (bgmCtx.state === 'suspended') bgmCtx.resume().catch(() => {});
    bgmGain = bgmCtx.createGain();
    bgmGain.gain.value = 0;
    bgmPanner = bgmCtx.createStereoPanner ? bgmCtx.createStereoPanner() : null;
    if (bgmPanner) {
      bgmGain.connect(bgmPanner);
      bgmPanner.connect(bgmCtx.destination);
    } else {
      bgmGain.connect(bgmCtx.destination);
    }
    bgmPlaying = true;
    const chords = [
      [130.81, 164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23, 440.0],
      [130.81, 164.81, 196.0, 246.94, 293.66],
    ];
    let step = 0;
    const playBeat = () => {
      if (!bgmCtx || !bgmPlaying || bgmCtx.state !== 'running') return;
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
  // 起動時にデフォルト再生開始（ブラウザの自動再生制限で停止中の場合は初回操作時に即時再開）
  startBgm();
  const unlockBgm = () => {
    startBgm();
    if (bgmCtx && bgmCtx.state === 'suspended') {
      bgmCtx.resume().catch(() => {});
    }
    if (bgmCtx && bgmCtx.state === 'running') {
      window.removeEventListener('pointerdown', unlockBgm, true);
      window.removeEventListener('touchstart', unlockBgm, true);
      window.removeEventListener('keydown', unlockBgm, true);
      window.removeEventListener('click', unlockBgm, true);
    }
  };
  window.addEventListener('pointerdown', unlockBgm, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockBgm, { capture: true, passive: true });
  window.addEventListener('keydown', unlockBgm, { capture: true, passive: true });
  window.addEventListener('click', unlockBgm, { capture: true, passive: true });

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
        if (ud.garageAction === 'shutterToggle') g.shutterTarget = g.shutterTarget > 0.5 ? 0 : 1;
        else if (ud.garageAction === 'shutterOpen') g.shutterTarget = 1;
        else if (ud.garageAction === 'shutterClose') g.shutterTarget = 0;
        else if (ud.garageAction === 'liftUp') {
          if (g.liftTarget < LIFT_MID_Z - 10) g.liftTarget = LIFT_MID_Z;
          else g.liftTarget = LIFT_TOP_Z;
        } else if (ud.garageAction === 'liftDown') {
          if (g.liftTarget > LIFT_MID_Z + 10) g.liftTarget = LIFT_MID_Z;
          else g.liftTarget = LIFT_LOW_Z;
        }
      }
      return;
    }
    if (drawers.productPickables && drawers.productPickables.length) {
      const prodHits = raycaster.intersectObjects(drawers.productPickables, false);
      if (prodHits.length && prodHits[0].distance < 8) {
        const rec = prodHits[0].object.userData.drawerRec;
        if (rec && rec.amt > 0.35 && prodHits[0].object.userData.productKey === '555L') {
          clasp555LModal.openModal();
          return true;
        }
      }
    }
    const drHits = raycaster.intersectObjects(drawers.pickables, false);
    if (drHits.length && drHits[0].distance < 8) {
      drawers.toggleHit(drHits[0]);
      return;
    }
    const signHits = raycaster.intersectObjects(verticalSignage.pickables, false);
    if (signHits.length) {
      verticalSignage.nextRandom();
      return false;
    }
    const elevSignHits = raycaster.intersectObjects(elevHall1F.pickables, false);
    if (elevSignHits.length) {
      elevHall1F.nextRandom();
      return false;
    }
    const bridgeSignHits = raycaster.intersectObjects(bridgeSignages.pickables, false);
    if (bridgeSignHits.length) {
      bridgeSignages.onHit(bridgeSignHits[0].object);
      return false;
    }
    const closeAllInlineSignages = () => {
      southConf3F?.closeModal?.();
      elevHall3F?.closeModal?.();
      elevHall4F?.closeModal?.();
      floor5?.closeModal?.();
    };
    if (southConf3F && southConf3F.pickables && southConf3F.pickables.length) {
      const confHits = raycaster.intersectObjects(southConf3F.pickables, false);
      if (confHits.length && confHits[0].distance < 22) {
        closeAllInlineSignages();
        southConf3F.onHit(confHits[0].object);
        return true;
      }
    }
    if (elevHall3F && elevHall3F.pickables && elevHall3F.pickables.length) {
      const h3Hits = raycaster.intersectObjects(elevHall3F.pickables, false);
      if (h3Hits.length && h3Hits[0].distance < 22) {
        keys.clear();
        closeAllInlineSignages();
        elevHall3F.onHit(h3Hits[0].object);
        return true;
      }
    }
    if (elevHall4F && elevHall4F.pickables && elevHall4F.pickables.length) {
      const h4Hits = raycaster.intersectObjects(elevHall4F.pickables, false);
      if (h4Hits.length && h4Hits[0].distance < 22) {
        keys.clear();
        closeAllInlineSignages();
        elevHall4F.onHit(h4Hits[0].object);
        return true;
      }
    }
    const cubeHits = raycaster.intersectObjects(showroomPhotoCubes.pickables, false);
    if (cubeHits.length && cubeHits[0].distance < 12) {
      showroomPhotoCubes.onHit(cubeHits[0].object);
      return true;
    }
    if (museum2F && museum2F.albumPickables && museum2F.albumPickables.length) {
      const albumHits = raycaster.intersectObjects(museum2F.albumPickables, false);
      if (albumHits.length && albumHits[0].distance < 12) {
        tripAlbumModal.openModal(0);
        return true;
      }
    }
    if (museum2F && museum2F.catalogPickables && museum2F.catalogPickables.length) {
      const catHits = raycaster.intersectObjects(museum2F.catalogPickables, false);
      if (catHits.length && catHits[0].distance < 12) {
        partsCatalogModal.openModal();
        return true;
      }
    }
    const bDoorHits = raycaster.intersectObjects(balconyDoor.pickables, false);
    if (bDoorHits.length && bDoorHits[0].distance < 14) {
      balconyDoor.toggle();
      return true;
    }
    const f5Hits = raycaster.intersectObjects(floor5.pickables, false);
    if (f5Hits.length && f5Hits[0].distance < 14) {
      const hitObj = f5Hits[0].object;
      if (hitObj?.userData?.f5GameSignage && floor5?.isGameActive?.()) {
        return true;
      }
      if (hitObj?.userData?.f5GameSignage || hitObj?.userData?.f5YoutubeSignage || hitObj?.userData?.f5EvYoutubeSignage) {
        closeAllInlineSignages();
      }
      floor5.onHit(hitObj);
      return true;
    }
    const doorHits = raycaster.intersectObjects(doors.pickables, false);
    if (doorHits.length && doorHits[0].distance < 12) {
      doors.toggleHit(doorHits[0].object, P);
      return true;
    }
    return false;
  }

  window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || !!document.activeElement?.isContentEditable;
    if (e.code === 'Escape' && (showroomPhotoCubes.isModalOpen() || clasp555LModal.isModalOpen() || tripAlbumModal.isModalOpen() || partsCatalogModal.isModalOpen() || southConf3F?.isModalOpen() || elevHall3F?.isModalOpen() || elevHall4F?.isModalOpen() || floor5?.isModalOpen())) {
      showroomPhotoCubes.closeModal();
      clasp555LModal.closeModal();
      tripAlbumModal.closeModal();
      partsCatalogModal.closeModal();
      southConf3F?.closeModal();
      elevHall3F?.closeModal();
      elevHall4F?.closeModal();
      floor5?.closeModal();
      return;
    }
    if (isTyping || floor5?.isGameActive?.()) return;
    keys.add(e.code);
    if (tripAlbumModal.isModalOpen()) {
      if (e.code === 'ArrowLeft') { e.preventDefault(); tripAlbumModal.stepPage(-1); return; }
      if (e.code === 'ArrowRight') { e.preventDefault(); tripAlbumModal.stepPage(1); return; }
    }
    if (e.code === 'KeyC') {
      P.clip = !P.clip;
      if (clipBtn) clipBtn.textContent = `壁: ${P.clip ? 'ON' : 'OFF'}`;
    } else if (e.code === 'KeyE') {
      if (P.driving) toggleDrive();
      else {
        const nv = findNearestVehicle();
        if (nv) toggleDrive(nv);
        else interactAt(0, 0);
      }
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

  // プレビュー環境 (Cloud Run / localhost / ?debug=1) 専用: 現在位置・向き・視線先座標コピーボタン
  // ※ GitHub Pages 等の通常公開ページでは自動非表示 (?debug=1 を付ければ表示可能)
  {
    const host = (typeof location !== 'undefined' && location.hostname) || '';
    const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const showCoordBtn =
      (qs && (qs.get('debug') === '1' || qs.get('coord') === '1')) ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.cloud.run');
    const hudEl = document.getElementById('hud');
    if (showCoordBtn && hudEl) {
      const copyPosBtn = document.createElement('button');
      copyPosBtn.id = 'copyPosBtn';
      copyPosBtn.textContent = '📍座標コピー';
      copyPosBtn.title = '現在位置と視線先の座標をコピー (PC: Pキー)';
      copyPosBtn.style.cssText = 'pointer-events:auto;cursor:pointer;white-space:nowrap;';
      hudEl.insertBefore(copyPosBtn, clipBtn || helpBtn || null);

      const coordToast = document.createElement('div');
      coordToast.style.cssText =
        'position:fixed;z-index:25;left:50%;top:62px;transform:translateX(-50%);max-width:92vw;padding:8px 14px;' +
        'border-radius:10px;background:rgba(16,28,38,.94);border:1px solid rgba(110,220,160,.65);color:#e9fff2;' +
        'font:600 12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;pointer-events:none;display:none;text-align:center;' +
        'box-shadow:0 4px 16px rgba(0,0,0,.45);word-break:break-all;';
      document.body.appendChild(coordToast);

      const dirs8 = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
      const buildCoordText = () => {
        const refZ = P.driving && activeVehicle ? activeVehicle.z : P.feetZ;
        const fl = refZ >= 1350 ? '5F' : refZ >= 850 ? '4F' : refZ >= 400 ? '3F' : refZ >= -150 ? '2F' : refZ >= -750 ? '1F' : 'B1';
        const gx = Math.round(P.driving && activeVehicle ? activeVehicle.x : P.gx);
        const gy = Math.round(P.driving && activeVehicle ? activeVehicle.y : P.gy);
        const gz = Math.round(refZ);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        // Three.js (x, y, z) -> GD (x, z, y): 北は GD -Y (= Three -Z), 東は GD +X (= Three +X)
        const compassRad = Math.atan2(fwd.x, -fwd.z);
        const compassDeg = ((Math.round((compassRad * 180) / Math.PI) % 360) + 360) % 360;
        const dirLabel = dirs8[Math.round(compassDeg / 45) % 8];
        const yawDeg = Math.round((P.yaw * 180) / Math.PI);
        const pitchDeg = Math.round((P.pitch * 180) / Math.PI);

        let targetPart = '';
        try {
          pointer.set(0, 0);
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObject(world, true);
          const hit = hits.find((h) => h.distance > 0.2 && h.object && h.object.visible);
          if (hit) {
            const hx = Math.round(hit.point.x * 100);
            const hy = Math.round(hit.point.z * 100);
            const hz = Math.round(hit.point.y * 100);
            targetPart = ` | 視線先 GD(x:${hx}, y:${hy}, z:${hz}, 距離:${hit.distance.toFixed(1)}m)`;
          }
        } catch {
          // ignore raycast errors
        }
        const modePart = P.driving && activeVehicle ? ` [${activeVehicle.name}運転中]` : '';
        return `[位置] ${fl}${modePart} | 立位置 GD(x:${gx}, y:${gy}, z:${gz}) | 向き:${dirLabel}(${compassDeg}°, yaw:${yawDeg}°, pitch:${pitchDeg}°)${targetPart}`;
      };

      let toastTimer = null;
      const copyCurrentCoords = async () => {
        const text = buildCoordText();
        let copied = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            copied = true;
          }
        } catch {
          copied = false;
        }
        if (!copied) {
          try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, text.length);
            copied = document.execCommand('copy');
            document.body.removeChild(ta);
          } catch {
            copied = false;
          }
        }
        copyPosBtn.textContent = copied ? '✅コピー済' : '📍座標表示';
        copyPosBtn.style.borderColor = copied ? '#5ae09a' : '#ff9d2a';
        coordToast.textContent = copied ? `コピーしました: ${text}` : text;
        coordToast.style.display = 'block';
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          copyPosBtn.textContent = '📍座標コピー';
          copyPosBtn.style.borderColor = '';
          coordToast.style.display = 'none';
        }, 3200);
      };

      copyPosBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      copyPosBtn.addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });
      copyPosBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        copyCurrentCoords();
      });
      window.addEventListener('keydown', (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
        if (e.code === 'KeyP' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          copyCurrentCoords();
        }
      });
    }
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
    if ((e.pointerType === 'mouse' || e.pointerType === 'pen') && e.button === 0 && document.pointerLockElement !== renderer.domElement) {
      draggingLook = true;
      dragDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  const endMouseLook = () => { draggingLook = false; };
  window.addEventListener('pointerup', endMouseLook);
  window.addEventListener('pointercancel', endMouseLook);
  let lastTouchTapAt = 0;
  renderer.domElement.addEventListener('click', (e) => {
    if (performance.now() - lastTouchTapAt < 450) return;
    if (document.pointerLockElement === renderer.domElement) {
      interactAt(0, 0);
      return;
    }
    if (dragDist > 6) return;
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = -(e.clientY / window.innerHeight) * 2 + 1;
    const openedModal = interactAt(nx, ny);
    if (!openedModal) safePointerLock();
  });

  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      P.yaw -= e.movementX * 0.0024;
      P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - e.movementY * 0.0024));
    } else if (draggingLook) {
      if (e.buttons === 0) { draggingLook = false; return; }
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
  const joy = { id: null, sx: 0, sy: 0, x: 0, y: 0, moved: 0, isTouch: false };
  let lookId = null, lookLX = 0, lookLY = 0, lookMoved = 0;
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
    joy.moved = 0;
    joy.isTouch = false;
    if (stickEl) stickEl.style.transform = '';
  }
  function hasTouchId(touchList, id) {
    if (!touchList) return false;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === id) return true;
    }
    return false;
  }
  function reconcileTouches(touchList) {
    if (typeof joy.id === 'number' && !hasTouchId(touchList, joy.id)) resetStick();
    if (lookId !== null && !hasTouchId(touchList, lookId)) lookId = null;
  }
  if (joystickEl) {
    joystickEl.style.pointerEvents = 'auto';
    joystickEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const rect = joystickEl.getBoundingClientRect();
      joy.id = `ptr:${e.pointerId}`;
      joy.sx = rect.left + rect.width / 2;
      joy.sy = rect.top + rect.height / 2;
      joy.isTouch = false;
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
    joystickEl.addEventListener('lostpointercapture', endPtr);
  }
  window.addEventListener('touchstart', (e) => {
    // すでに消えているタッチIDが残留しないよう先に同期 (iPad Safari対策)
    reconcileTouches(e.touches);
    // サイネージ枠内・入力欄・UIボタン上のタッチはそのまま通す (枠外ドラッグの視点回転・移動はサイネージ再生中も常に許可!)
    if (e.target && e.target.closest?.('button, a, input, textarea, select, iframe, [data-signage-overlay], #hud, #help, #joystick')) return;
    if (showroomPhotoCubes.isModalOpen() || clasp555LModal.isModalOpen() || tripAlbumModal.isModalOpen() || partsCatalogModal.isModalOpen()) return;
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.42 && joy.id === null) {
        joy.id = t.identifier;
        joy.sx = t.clientX;
        joy.sy = t.clientY;
        joy.moved = 0;
        joy.isTouch = true;
      } else if (lookId === null) {
        lookId = t.identifier;
        lookLX = t.clientX;
        lookLY = t.clientY;
        lookMoved = 0;
      }
    }
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        joy.moved = Math.max(joy.moved, Math.hypot(t.clientX - joy.sx, t.clientY - joy.sy));
        updateStickFromClient(t.clientX, t.clientY);
      } else if (t.identifier === lookId) {
        const dx = t.clientX - lookLX;
        const dy = t.clientY - lookLY;
        lookMoved += Math.hypot(dx, dy);
        P.yaw -= dx * 0.0052;
        P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - dy * 0.0052));
        lookLX = t.clientX;
        lookLY = t.clientY;
      }
    }
  }, { passive: true });
  const endTouch = (e) => {
    const isCancel = e.type === 'touchcancel';
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        const tapOk = !isCancel && joy.isTouch && joy.moved < 10;
        resetStick();
        if (tapOk) {
          lastTouchTapAt = performance.now();
          const nx = (t.clientX / window.innerWidth) * 2 - 1;
          const ny = -(t.clientY / window.innerHeight) * 2 + 1;
          interactAt(nx, ny);
        }
      } else if (t.identifier === lookId) {
        const tapOk = !isCancel && lookMoved < 10;
        lookId = null;
        lookMoved = 0;
        if (tapOk) {
          lastTouchTapAt = performance.now();
          const nx = (t.clientX / window.innerWidth) * 2 - 1;
          const ny = -(t.clientY / window.innerHeight) * 2 + 1;
          interactAt(nx, ny);
        }
      }
    }
    reconcileTouches(e.touches);
  };
  window.addEventListener('touchend', endTouch, { passive: true });
  window.addEventListener('touchcancel', endTouch, { passive: true });
  const resetAllInputs = () => {
    draggingLook = false;
    lookId = null;
    resetStick();
  };
  window.addEventListener('blur', resetAllInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetAllInputs();
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ------------------------------------------------------------------ 車両修理・電柱復元ボタン & 衝突/凹み/電柱折れシステム */
  const CAR_HL = 375;
  const CAR_HW = 158;
  const crashParticles = [];
  const crashParticleGeo = new THREE.BoxGeometry(10, 10, 10);
  const dentMarkGeo = new THREE.BoxGeometry(22, 46, 20);
  const dentMarkMat = new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.92, metalness: 0.32 });
  let crashShake = 0;
  let crashAudioCtx = null;

  const playCrashSound = (intensity = 0.7, isPole = false) => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!crashAudioCtx) crashAudioCtx = new AC();
      if (crashAudioCtx.state === 'suspended') crashAudioCtx.resume().catch(() => {});
      const ctxA = crashAudioCtx;
      const t0 = ctxA.currentTime;
      const vol = Math.min(0.45, Math.max(0.08, intensity * 0.38));

      // 低音ドン (金属衝突)
      const osc = ctxA.createOscillator();
      const g1 = ctxA.createGain();
      osc.type = isPole ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(isPole ? 150 : 115, t0);
      osc.frequency.exponentialRampToValueAtTime(34, t0 + (isPole ? 0.34 : 0.24));
      g1.gain.setValueAtTime(vol, t0);
      g1.gain.exponentialRampToValueAtTime(0.001, t0 + (isPole ? 0.38 : 0.28));
      osc.connect(g1).connect(ctxA.destination);
      osc.start(t0);
      osc.stop(t0 + (isPole ? 0.4 : 0.3));

      // ガシャッ/バキッ (ノイズ衝撃音)
      const dur = isPole ? 0.32 : 0.18;
      const buf = ctxA.createBuffer(1, Math.floor(ctxA.sampleRate * dur), ctxA.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, isPole ? 1.4 : 2.1);
      }
      const noise = ctxA.createBufferSource();
      noise.buffer = buf;
      const flt = ctxA.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(isPole ? 950 : 620, t0);
      const g2 = ctxA.createGain();
      g2.gain.setValueAtTime(vol * 1.1, t0);
      g2.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      noise.connect(flt).connect(g2).connect(ctxA.destination);
      noise.start(t0);
    } catch {
      // ignore audio errors
    }
  };

  const spawnCrashParticles = (wx, wy, wz, colorHex, count = 14) => {
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.65, metalness: 0.25 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(crashParticleGeo, mat);
      const sc = 0.55 + Math.random() * 1.15;
      m.scale.set(sc, sc * 0.8, sc * 0.6);
      m.position.set(wx + (Math.random() - 0.5) * 32, wy + (Math.random() - 0.5) * 32, wz + Math.random() * 28);
      world.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 260;
      crashParticles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 140 + Math.random() * 280,
        rx: (Math.random() - 0.5) * 12,
        ry: (Math.random() - 0.5) * 12,
        life: 0.75 + Math.random() * 0.5,
      });
    }
  };

  const repairBtn = document.createElement('button');
  repairBtn.textContent = '🔧 修理・復元';
  repairBtn.style.cssText =
    'position:fixed;z-index:8;right:16px;bottom:202px;display:none;pointer-events:auto;font:600 13px system-ui;color:#fff;background:rgba(15,118,110,.92);border:1px solid #fff6;border-radius:12px;padding:9px 13px;cursor:pointer;';
  document.body.appendChild(repairBtn);

  const syncVehicleScale = (v) => {
    if (!v || !v.mesh) return;
    const origS = v.mesh.userData.origScale || GARAGE_CAR_SCALE;
    const cf = v.mesh.userData.crushFactor ?? 1;
    const dent = v.dentTotal || 0;
    const sx = origS * (1 - dent * 0.24);
    const sy = origS * (1 + dent * 0.08);
    const sz = origS * cf * (1 - dent * 0.05);
    v.mesh.scale.set(sx, sy, sz);
  };

  const applyCarDent = (v, impactSpeed, hitFrontSign = 1, hitSideSign = 0, hitWorldX = null, hitWorldY = null) => {
    if (!v || !v.mesh || impactSpeed < 50) return;
    const strength = Math.min(0.42, (impactSpeed - 35) / 680);
    v.dentTotal = Math.min(1, (v.dentTotal || 0) + strength);
    v.joltPitch = (v.joltPitch || 0) - hitFrontSign * Math.min(0.11, strength * 0.26);
    v.joltRoll = (v.joltRoll || 0) + (hitSideSign || (Math.random() > 0.5 ? 1 : -1)) * Math.min(0.09, strength * 0.22);
    syncVehicleScale(v);

    // 車体の衝撃箇所へ凹み・擦り傷メッシュを追加 (最大10箇所)
    if (!v.dentMarks) v.dentMarks = [];
    if (v.dentMarks.length < 10) {
      const dm = new THREE.Mesh(dentMarkGeo, dentMarkMat);
      const lx = hitFrontSign >= 0 ? 198 - (v.dentMarks.length % 3) * 14 : -198 + (v.dentMarks.length % 3) * 14;
      const ly = hitSideSign !== 0 ? hitSideSign * 78 : (Math.random() - 0.5) * 115;
      const lz = 44 + Math.random() * 34;
      dm.position.set(lx, ly, lz);
      dm.rotation.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5);
      dm.scale.set(0.6 + strength * 1.4, 0.7 + strength * 1.5, 0.7 + strength * 1.2);
      v.mesh.add(dm);
      v.dentMarks.push(dm);
    }

    const px = hitWorldX !== null ? hitWorldX : v.x + Math.cos(v.yaw) * hitFrontSign * (CAR_HL * 0.85);
    const py = hitWorldY !== null ? hitWorldY : v.y + Math.sin(v.yaw) * hitFrontSign * (CAR_HL * 0.85);
    spawnCrashParticles(px, py, v.z + 95, 0xfbbf24, 10);
    spawnCrashParticles(px, py, v.z + 85, 0x475569, 6);
    crashShake = Math.min(1, crashShake + Math.min(0.85, impactSpeed / 420));
    repairBtn.style.display = 'block';
  };

  const resetAllDamageAndPoles = () => {
    for (const v of vehicles) {
      v.dentTotal = 0;
      v.joltPitch = 0;
      v.joltRoll = 0;
      v.vx = 0;
      v.vy = 0;
      v.vyaw = 0;
      if (v.mesh) {
        v.mesh.userData.crushFactor = 1;
        v.mesh.rotation.x = 0;
        v.mesh.rotation.y = 0;
        if (v.dentMarks) {
          for (const dm of v.dentMarks) v.mesh.remove(dm);
          v.dentMarks.length = 0;
        }
        syncVehicleScale(v);
      }
    }
    for (const pole of breakablePoles) {
      pole.broken = false;
      pole.fallAngle = 0;
      pole.fallVel = 0;
      pole.bounced = false;
      pole.solid.open = false;
      pole.pivot.rotation.z = 0;
      pole.tiltGrp.rotation.y = 0;
      if (pole.stumpCrack) pole.stumpCrack.visible = false;
      if (pole.upperCrack) pole.upperCrack.visible = false;
    }
    repairBtn.style.display = 'none';
  };
  repairBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  repairBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    resetAllDamageAndPoles();
  });

  const carHitsSolidAt = (x, y, yaw, z) => {
    if (!P.clip) return false;
    const z0 = z + 28, z1 = z + 235;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const pts = [
      [CAR_HL, CAR_HW], [CAR_HL, -CAR_HW], [-CAR_HL, CAR_HW], [-CAR_HL, -CAR_HW],
      [CAR_HL, 0], [-CAR_HL, 0], [0, CAR_HW], [0, -CAR_HW],
    ];
    for (const [lx, ly] of pts) {
      const wx = x + lx * ca - ly * sa;
      const wy = y + lx * sa + ly * ca;
      for (const s of solids) {
        if (s.open) continue;
        if (z1 <= s.z0 || z0 >= s.z1) continue;
        const rx = wx - s.cx;
        const ry = wy - s.cy;
        if (s.a) {
          const sca = Math.cos(-s.a), ssa = Math.sin(-s.a);
          const slx = Math.abs(rx * sca - ry * ssa);
          const sly = Math.abs(rx * ssa + ry * sca);
          if (slx < s.hw + 8 && sly < s.hh + 8) return true;
        } else if (Math.abs(rx) < s.hw + 8 && Math.abs(ry) < s.hh + 8) {
          return true;
        }
      }
    }
    return false;
  };

  const checkBreakablePolesHit = (v, nx, ny, impactSpeed) => {
    if (impactSpeed < 45) return false;
    let brokeAny = false;
    const ca = Math.cos(v.yaw), sa = Math.sin(v.yaw);
    for (const pole of breakablePoles) {
      if (pole.broken) continue;
      if (Math.abs(v.z - ROAD_Z) > 160) continue;
      // 車のローカル座標系でポールの位置を判定 (前後長 CAR_HL + radius, 左右幅 CAR_HW + radius)
      const dx = pole.x - nx;
      const dy = pole.y - ny;
      const localX = dx * ca + dy * sa;
      const localY = -dx * sa + dy * ca;
      if (Math.abs(localX) < CAR_HL + pole.radius + 14 && Math.abs(localY) < CAR_HW + pole.radius + 14) {
        pole.broken = true;
        pole.solid.open = true;
        pole.fallAngle = 0.04;
        pole.fallVel = Math.max(2.1, Math.min(4.8, impactSpeed / 120));
        pole.bounced = false;
        // 車の進行・衝突方向へ電柱が折れて倒れる
        const moveX = (v.vx || Math.cos(v.yaw) * v.speed);
        const moveY = (v.vy || Math.sin(v.yaw) * v.speed);
        const fallDirX = Math.hypot(moveX, moveY) > 25 ? moveX : dx;
        const fallDirY = Math.hypot(moveX, moveY) > 25 ? moveY : dy;
        pole.pivot.rotation.z = Math.atan2(fallDirY, fallDirX);
        if (pole.stumpCrack) pole.stumpCrack.visible = true;
        if (pole.upperCrack) pole.upperCrack.visible = true;
        spawnCrashParticles(pole.x, pole.y, pole.z, pole.debrisColor, 20);
        spawnCrashParticles(pole.x, pole.y, pole.z + 20, 0xfef08a, 10);
        applyCarDent(v, Math.max(impactSpeed, 220), localX >= 0 ? 1 : -1, Math.sign(localY), pole.x, pole.y);
        playCrashSound(Math.min(1, impactSpeed / 320 + 0.35), true);
        brokeAny = true;
      }
    }
    return brokeAny;
  };

  /* ------------------------------------------------------------------ 衝突判定 / 歩行面 */
  function blocked(x, y, z0, z1) {
    if (!P.clip) return false;
    for (const s of solids) {
      if (s.open) continue;
      if (z1 <= s.z0 || z0 >= s.z1) continue;
      const rx = x - s.cx;
      const ry = y - s.cy;
      if (s.a) {
        const ca = Math.cos(-s.a);
        const sa = Math.sin(-s.a);
        const lx = Math.abs(rx * ca - ry * sa);
        const ly = Math.abs(rx * sa + ry * ca);
        if (lx < s.hw + PLAYER_R && ly < s.hh + PLAYER_R) return true;
      } else if (Math.abs(rx) < s.hw + PLAYER_R && Math.abs(ry) < s.hh + PLAYER_R) {
        return true;
      }
    }
    // 歩行中の車両当たり判定
    if (!P.driving) {
      for (const v of vehicles) {
        if (z1 <= v.z + 10 || z0 >= v.z + 260) continue;
        const rx = x - v.x;
        const ry = y - v.y;
        const ca = Math.cos(-v.yaw);
        const sa = Math.sin(-v.yaw);
        const lx = Math.abs(rx * ca - ry * sa);
        const ly = Math.abs(rx * sa + ry * ca);
        if (lx < CAR_HL + PLAYER_R - 25 && ly < CAR_HW + PLAYER_R - 8) return true;
      }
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
    elevHall1F.update(dt);
    verticalSignage.update(dt);
    bridgeSignages.update(dt);
    const elevState = elevator.update(dt, P);
    doors.update(dt, P, elevator);
    balconyDoor.update(dt);
    floor5.update(dt, camera);
    southConf3F?.update?.(dt, camera);
    elevHall3F?.update?.(dt, camera);
    elevHall4F?.update?.(dt, camera);
    // 乗り場LED表示 & 呼び出しボタン発光更新
    const curCab = elevator.cab;
    const ledFloorNum = curCab.moving ? curCab.target + 1 : curCab.floorIdx + 1;
    updateHallLed(String(ledFloorNum));
    hallCallBtnMats.forEach((m, idx) => {
      const called = (curCab.pending === idx) || (curCab.moving && curCab.target === idx);
      m.emissive.setHex(called ? 0xff8c1a : 0x000000);
      m.emissiveIntensity = called ? 1.2 : 0;
    });

    // 折れた電柱・標識ポールの倒壊アニメーション & 破片パーティクル更新
    for (const pole of breakablePoles) {
      if (!pole.broken) continue;
      if (pole.fallAngle < pole.maxFall || Math.abs(pole.fallVel) > 0.02) {
        pole.fallVel += 6.8 * dt;
        pole.fallAngle += pole.fallVel * dt;
        if (pole.fallAngle >= pole.maxFall) {
          pole.fallAngle = pole.maxFall;
          if (!pole.bounced) {
            pole.bounced = true;
            pole.fallVel = -pole.fallVel * 0.22;
            const tipDist = pole.name === '電柱' ? 900 : 280;
            const fx = pole.x + Math.cos(pole.pivot.rotation.z) * tipDist;
            const fy = pole.y + Math.sin(pole.pivot.rotation.z) * tipDist;
            spawnCrashParticles(fx, fy, ROAD_Z + 18, pole.debrisColor, 10);
            playCrashSound(0.45, false);
          } else {
            pole.fallVel = 0;
          }
        }
        pole.tiltGrp.rotation.y = pole.fallAngle;
      }
    }
    for (let i = crashParticles.length - 1; i >= 0; i--) {
      const pt = crashParticles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        world.remove(pt.mesh);
        crashParticles.splice(i, 1);
        continue;
      }
      pt.vz -= 980 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      if (pt.mesh.position.z < ROAD_Z + 8) {
        pt.mesh.position.z = ROAD_Z + 8;
        pt.vz = -pt.vz * 0.35;
        pt.vx *= 0.72;
        pt.vy *= 0.72;
      }
      pt.mesh.rotation.x += pt.rx * dt;
      pt.mesh.rotation.y += pt.ry * dt;
    }
    crashShake = Math.max(0, crashShake - dt * 3.4);

    // 駐車場ゲート(下に潜る)・2段昇降台・天井接触凹み判定・3基回転灯・U字溝雨水流れ
    if (gutterWaterTex) gutterWaterTex.offset.x -= dt * 0.14;
    const beaconPulse = 0.7 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.0052));
    for (const bm of garageBeaconMats) bm.emissiveIntensity = beaconPulse;
    const applyCarCrush = (car, carBaseZ) => {
      if (!car || !car.userData.fullH) return;
      const fullH = car.userData.fullH;
      const topZ = carBaseZ + fullH;
      if (topZ > GARAGE_CEIL_Z) {
        const allowed = Math.max(fullH * 0.30, GARAGE_CEIL_Z - carBaseZ);
        const f = allowed / fullH;
        car.userData.crushFactor = Math.min(car.userData.crushFactor ?? 1, f);
        repairBtn.style.display = 'block';
      }
      const vObj = vehicles.find((vv) => vv.mesh === car);
      if (vObj) syncVehicleScale(vObj);
      else {
        const origS = car.userData.origScale || GARAGE_CAR_SCALE;
        car.scale.set(origS, origS, origS * (car.userData.crushFactor ?? 1));
      }
    };
    for (const g of garageControls) {
      g.shutterAmt += (g.shutterTarget - g.shutterAmt) * Math.min(1, dt * 2.5);
      // シャッターは下に潜る (当たり判定も昇降に合わせてリアルタイム追従)
      g.shutterGroup.position.z = -g.shutterAmt * (g.gateH || SHUTTER_H);
      if (g.shutterSolid) {
        const curTopZ = g.gateBaseZ + g.gateVisualH - g.shutterAmt * (g.gateH || SHUTTER_H);
        g.shutterSolid.z1 = curTopZ;
        g.shutterSolid.z0 = curTopZ - g.gateVisualH - 20;
        g.shutterSolid.open = g.shutterAmt >= 0.84;
      }
      if (g.shutterBtnMat) {
        g.shutterBtnMat.emissiveIntensity = g.shutterTarget > 0.5 ? 0.95 : 0.25;
      }
      const dz = g.liftTarget - g.liftZ;
      if (Math.abs(dz) > 0.5) {
        const step = Math.sign(dz) * Math.min(Math.abs(dz), 180 * dt);
        const onUpper = vehicles.filter((v) =>
          Math.abs(v.x - g.cx) < g.hw && Math.abs(v.y - g.cy) < g.hh && Math.abs(v.z - g.liftZ) < 65
        );
        const onLower = vehicles.filter((v) =>
          Math.abs(v.x - g.cx) < g.hw && Math.abs(v.y - g.cy) < g.hh && Math.abs(v.z - (g.liftZ - LIFT_TIER_GAP)) < 65
        );
        g.liftZ += step;
        for (const v of onUpper) {
          v.z = g.liftZ;
          v.mesh.position.z = v.z;
          applyCarCrush(v.mesh, g.liftZ);
        }
        for (const v of onLower) {
          v.z = g.liftZ - LIFT_TIER_GAP;
          v.mesh.position.z = v.z;
        }
      }
      g.deck.position.z = g.liftZ;
      g.deckFloor.top = g.liftZ / 100;
      if (g.lowerFloor) g.lowerFloor.top = (g.liftZ - LIFT_TIER_GAP) / 100;
    }

    // 衝突で弾かれた駐車車両のスライド減衰 & 車体揺れ復元
    for (const v of vehicles) {
      if (v.joltPitch || v.joltRoll) {
        v.joltPitch = (v.joltPitch || 0) * Math.exp(-9 * dt);
        v.joltRoll = (v.joltRoll || 0) * Math.exp(-9 * dt);
        if (Math.abs(v.joltPitch) < 0.001) v.joltPitch = 0;
        if (Math.abs(v.joltRoll) < 0.001) v.joltRoll = 0;
        v.mesh.rotation.y = v.joltPitch;
        v.mesh.rotation.x = v.joltRoll;
      }
      if (v === activeVehicle && P.driving) continue;
      const pushSpd = Math.hypot(v.vx || 0, v.vy || 0);
      if (pushSpd > 4 || Math.abs(v.vyaw || 0) > 0.01) {
        const nx = v.x + (v.vx || 0) * dt;
        const ny = v.y + (v.vy || 0) * dt;
        checkBreakablePolesHit(v, nx, ny, pushSpd);
        if (!carHitsSolidAt(nx, ny, v.yaw, v.z)) {
          v.x = nx;
          v.y = ny;
        } else {
          if (pushSpd > 75) {
            applyCarDent(v, pushSpd * 0.8, 1, 0);
            playCrashSound(Math.min(0.6, pushSpd / 400), false);
          }
          v.vx = -(v.vx || 0) * 0.25;
          v.vy = -(v.vy || 0) * 0.25;
        }
        v.yaw += (v.vyaw || 0) * dt;
        const decay = Math.exp(-4.2 * dt);
        v.vx = (v.vx || 0) * decay;
        v.vy = (v.vy || 0) * decay;
        v.vyaw = (v.vyaw || 0) * decay;
        v.mesh.position.set(v.x, v.y, v.z);
        v.mesh.rotation.z = v.yaw;
      }
    }

    // 車両運転 / プレイヤー移動 (キーボード + 矢印ボタン + ジョイスティック対応)
    if (P.driving && activeVehicle) {
      const av = activeVehicle;
      const dead = (v) => (Math.abs(v) < 0.08 ? 0 : v);
      const fwd = Math.max(-1, Math.min(1,
        (keys.has('KeyW') || keys.has('ArrowUp') || touchDrive.f ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') || touchDrive.b ? 1 : 0) -
        dead(joy.y)
      ));
      // GD_TO_THREE: forward=(cos,0,sin), up=(0,1,0) → right=forward×up=(-sin,0,cos)=dF/dyaw
      // 右(+joy.x / D / ▶)で yaw 増加 = 右旋回、左(-joy.x / A / ◀)で yaw 減少 = 左旋回
      const steer = Math.max(-1, Math.min(1,
        (keys.has('KeyD') || keys.has('ArrowRight') || touchDrive.r ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') || touchDrive.l ? 1 : 0) +
        dead(joy.x)
      ));
      av.speed += (fwd * 560 - av.speed) * Math.min(1, dt * 4);
      const nextYaw = av.yaw + (Math.abs(av.speed) > 10
        ? steer * Math.sign(av.speed) * 1.45 * dt
        : (Math.abs(steer) > 0.1 && Math.abs(fwd) > 0.1 ? steer * Math.sign(fwd) * 1.1 * dt : 0));
      if (!carHitsSolidAt(av.x, av.y, nextYaw, av.z)) {
        av.yaw = nextYaw;
      }

      const moveDx = Math.cos(av.yaw) * av.speed * dt;
      const moveDy = Math.sin(av.yaw) * av.speed * dt;
      const tryX = av.x + moveDx;
      const tryY = av.y + moveDy;
      const curSpeedAbs = Math.abs(av.speed);

      // 1) 電柱・標識ポールへの衝突チェック (折れる判定を壁判定より先に実行!)
      if (checkBreakablePolesHit(av, tryX, tryY, curSpeedAbs)) {
        av.speed *= 0.48;
      }

      // 2) 建物・壁・柱との当たり判定 (X/Yスライド対応 + 強衝突で凹み & 反発)
      let hitWall = false;
      if (!carHitsSolidAt(tryX, tryY, av.yaw, av.z)) {
        av.x = tryX;
        av.y = tryY;
      } else {
        hitWall = true;
        if (!carHitsSolidAt(tryX, av.y, av.yaw, av.z)) av.x = tryX;
        else if (!carHitsSolidAt(av.x, tryY, av.yaw, av.z)) av.y = tryY;
        if (curSpeedAbs > 65) {
          applyCarDent(av, curSpeedAbs, av.speed >= 0 ? 1 : -1, Math.sign(steer));
          playCrashSound(Math.min(1, curSpeedAbs / 420), false);
          av.speed = -av.speed * 0.28;
        } else {
          av.speed = 0;
        }
      }

      // 3) 他の車との当たり判定 (お互いに凹んで相手車両が弾かれる)
      for (const ov of vehicles) {
        if (ov === av || Math.abs(av.z - ov.z) > 190) continue;
        const dx = av.x - ov.x;
        const dy = av.y - ov.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 370;
        if (dist < minDist && dist > 0.01) {
          const nx = dx / dist, ny = dy / dist;
          const overlap = minDist - dist;
          av.x += nx * overlap * 0.55;
          av.y += ny * overlap * 0.55;
          if (!carHitsSolidAt(ov.x - nx * overlap * 0.45, ov.y - ny * overlap * 0.45, ov.yaw, ov.z)) {
            ov.x -= nx * overlap * 0.45;
            ov.y -= ny * overlap * 0.45;
          }
          if (curSpeedAbs > 55 && !hitWall) {
            const mx = (av.x + ov.x) / 2, my = (av.y + ov.y) / 2;
            applyCarDent(av, curSpeedAbs * 0.9, av.speed >= 0 ? 1 : -1, 0, mx, my);
            applyCarDent(ov, curSpeedAbs * 0.85, -1, 0, mx, my);
            playCrashSound(Math.min(1, curSpeedAbs / 380), false);
            ov.vx = (ov.vx || 0) - nx * curSpeedAbs * 0.72;
            ov.vy = (ov.vy || 0) - ny * curSpeedAbs * 0.72;
            ov.vyaw = (ov.vyaw || 0) + (Math.random() - 0.5) * (curSpeedAbs / 240);
            av.speed = -av.speed * 0.25;
          } else {
            av.speed *= 0.2;
          }
        }
      }

      const carOnPit = garageControls.some((g) => Math.abs(av.x - g.cx) < g.hw && Math.abs(av.y - g.cy) < g.hh);
      let nextCarZ = floorHeightAt(av.x, av.y, av.z);
      if (!carOnPit && nextCarZ < ROAD_Z + 4) nextCarZ = ROAD_Z + 4;
      av.z = nextCarZ;
      av.mesh.position.set(av.x, av.y, av.z);
      av.mesh.rotation.z = av.yaw;
      if (av.mesh.userData.wheels) {
        const spin = (av.speed * dt) / 34;
        for (const wg of av.mesh.userData.wheels) wg.rotation.y += spin;
      }

      const camDist = 960;
      const shkX = crashShake > 0 ? (Math.random() - 0.5) * crashShake * 0.28 : 0;
      const shkY = crashShake > 0 ? (Math.random() - 0.5) * crashShake * 0.24 : 0;
      const cx = (av.x - Math.cos(av.yaw) * camDist) / 100 + shkX;
      const cz = (av.y - Math.sin(av.yaw) * camDist) / 100 + shkX * 0.6;
      const cy = (av.z + 390) / 100 + shkY;
      camera.position.set(cx, cy, cz);
      camera.lookAt(av.x / 100, (av.z + 140) / 100, av.y / 100);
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

      const targetEyeH = P.crouched ? EYE_H * 0.5 : EYE_H;
      P.eyeH += (targetEyeH - P.eyeH) * Math.min(1, dt * 10);
      if (Math.abs(targetEyeH - P.eyeH) < 0.2) P.eyeH = targetEyeH;

      if (!blocked(P.gx + dx, P.gy, P.feetZ + 12, P.feetZ + P.eyeH)) P.gx += dx;
      if (!blocked(P.gx, P.gy + dy, P.feetZ + 12, P.feetZ + P.eyeH)) P.gy += dy;

      if (elevState.inside) {
        P.feetZ = elevState.cabZ;
        P.vz = 0;
      } else {
        const onPitWalk = garageControls.some((g) => Math.abs(P.gx - g.cx) < g.hw && Math.abs(P.gy - g.cy) < g.hh);
        let ground = floorHeightAt(P.gx, P.gy, P.feetZ);
        if (!onPitWalk && ground < ROAD_Z + 4) ground = ROAD_Z + 4;
        if (P.feetZ > ground + 2) {
          P.vz -= GRAVITY * dt;
          P.feetZ += P.vz * dt;
          if (P.feetZ <= ground) { P.feetZ = ground; P.vz = 0; }
        } else {
          P.feetZ += (ground - P.feetZ) * Math.min(1, dt * 16);
          P.vz = 0;
        }
        if (!onPitWalk && P.feetZ < ROAD_Z + 4) { P.feetZ = ROAD_Z + 4; P.vz = 0; }
      }

      camera.position.set(P.gx / 100, (P.feetZ + P.eyeH) / 100, P.gy / 100);
      camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    }

    // 乗車ボタン表示 (最寄りの全車両に対応)
    if (!P.driving) {
      nearbyVehicle = findNearestVehicle();
      if (nearbyVehicle) {
        driveBtn.textContent = `${nearbyVehicle.name}乗車`;
        driveBtn.style.display = 'block';
      } else {
        driveBtn.style.display = 'none';
      }
    }

    // HUD 階表示
    if (statusEl) {
      const fl = P.feetZ >= 1350 ? '5F' : P.feetZ >= 850 ? '4F' : P.feetZ >= 400 ? '3F' : P.feetZ >= -150 ? '2F' : P.feetZ >= -750 ? '1F' : 'B1';
      statusEl.textContent = P.driving && activeVehicle ? `${fl} / ${activeVehicle.name}運転中` : `${fl} / EV:${elevFloors[elevator.cab.floorIdx].name}`;
    }

    // GTA6風 大気スカイドーム・流れる雲・動的ソフトシャドウ追従・陽光ダストモート更新
    skyDome.position.copy(camera.position);
    skyUniforms.uTime.value = now * 0.001;
    const activeAtmo = ATMOSPHERE_PRESETS[curAtmoIdx];
    const snapX = Math.round(camera.position.x * 0.5) * 2;
    const snapY = Math.round(camera.position.y * 0.5) * 2;
    const snapZ = Math.round(camera.position.z * 0.5) * 2;
    sun.target.position.set(snapX, snapY, snapZ);
    sun.position.set(
      snapX + activeAtmo.sunDir.x * 66,
      snapY + activeAtmo.sunDir.y * 66,
      snapZ + activeAtmo.sunDir.z * 66
    );
    dustMotes.position.set(
      camera.position.x * 0.65 + Math.sin(now * 0.00025) * 1.4,
      Math.sin(now * 0.0004) * 0.35,
      camera.position.z * 0.65 + Math.cos(now * 0.00021) * 1.4
    );

    // 夜間・夕暮れ連動: 看板裏RGB LED・1F西壁下10cm段差RGB間接照明・シャンデリア＆照明のきらめき更新
    const tSec = now * 0.001;
    const isNightNow = activeAtmo.id === 'night';
    const isDuskNow = activeAtmo.id === 'gta6';
    const ledStrength = isNightNow ? 1.0 : isDuskNow ? 0.28 : 0.0;
    if (nightLighting.rgbSign) {
      const rs = nightLighting.rgbSign;
      const on = ledStrength > 0.01;
      rs.haloOuter.visible = on;
      rs.haloInner.visible = on;
      rs.ledBackRing.visible = on;
      if (on) {
        const c = sampleRgbLedColor(tSec, 0);
        const pulse = 0.90 + 0.10 * Math.sin(tSec * 2.1);
        rs.haloOuterMat.color.copy(c);
        rs.haloOuterMat.opacity = 0.82 * ledStrength * pulse;
        rs.haloInnerMat.color.copy(c);
        rs.haloInnerMat.opacity = 0.95 * ledStrength * pulse;
        rs.ledBackMat.color.copy(c);
        rs.ledBackMat.opacity = 0.98 * ledStrength;
        rs.logoMat.emissive.copy(c).lerp(new THREE.Color(0xffffff), 0.72);
        rs.logoMat.emissiveIntensity = (isNightNow ? 0.65 : 0.18) * pulse;
        rs.pointLight.color.copy(c);
        rs.pointLight.intensity = (isNightNow ? 16.0 : 4.2) * pulse;
      } else {
        rs.logoMat.emissiveIntensity = 0.0;
        rs.pointLight.intensity = 0;
      }
    }
    if (nightLighting.rgbCove) {
      const rc = nightLighting.rgbCove;
      const on = ledStrength > 0.01;
      rc.strip.visible = on;
      rc.wallWash.visible = on;
      rc.floorSpill.visible = on;
      if (on) {
        const c = sampleRgbLedColor(tSec, 1.85);
        const pulse = 0.92 + 0.08 * Math.sin(tSec * 1.7 + 1.1);
        rc.stripMat.color.copy(c);
        rc.stripMat.opacity = 0.95 * ledStrength;
        rc.wallWashMat.color.copy(c);
        rc.wallWashMat.opacity = (isNightNow ? 0.88 : 0.28) * pulse;
        rc.floorSpillMat.color.copy(c);
        rc.floorSpillMat.opacity = (isNightNow ? 0.52 : 0.16) * pulse;
        for (const pl of rc.lights) {
          pl.color.copy(c);
          pl.intensity = (isNightNow ? 11.5 : 3.0) * pulse;
        }
      } else {
        for (const pl of rc.lights) pl.intensity = 0;
      }
    }
    if (isNightNow || isDuskNow) {
      for (const rec of nightLighting.glowSprites) {
        const mult = isNightNow ? rec.nightMult : rec.duskMult;
        const sh = 0.94 + 0.06 * Math.sin(tSec * 2.4 + rec.twinklePhase);
        rec.sprite.material.opacity = Math.min(1.0, rec.baseOpacity * mult * sh);
      }
    }

    updateBgmSpatial();
    signageCSS3D.render(camera);
    if (!glContextLost) renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------ GTA6風 全体PBRマテリアル＆ソフトシャドウ＆車両リアリティ一括強化 */
  (() => {
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy?.() || 4, isIOSLike ? 4 : 8);
    // 共有マイクロ質感バンプマップ (壁・木目・コンクリートに微細な実在凹凸を付与しつつ色味は完全保持)
    const microBumpTex = makeCanvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = 104 + ((Math.random() * 48) | 0);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      for (let i = 0; i < 28; i++) {
        const v = 114 + ((Math.random() * 28) | 0);
        g.fillStyle = `rgba(${v},${v},${v},0.18)`;
        g.fillRect(Math.random() * w, Math.random() * h, 18 + Math.random() * 44, 10 + Math.random() * 32);
      }
    });
    microBumpTex.repeat.set(3, 3);

    // 車両接地アンビエントオクルージョン影テクスチャ
    const carShadowTex = makeCanvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const rg = g.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w * 0.49);
      rg.addColorStop(0.0, 'rgba(0,0,0,0.68)');
      rg.addColorStop(0.55, 'rgba(0,0,0,0.44)');
      rg.addColorStop(0.82, 'rgba(0,0,0,0.16)');
      rg.addColorStop(1.0, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
    }, false);

    const upgradedMats = new Set();
    const roadMeshSet = new Set([roadH, roadV]);
    world.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const ud = obj.userData || {};
      const isSignage = !!(ud.f5GameSignage || ud.f5YoutubeSignage || ud.f5EvYoutubeSignage || ud.hall3FKind || ud.isLaptopScreen);
      let hasTransparent = false;
      let isEmissiveLight = false;
      for (const mat of mats) {
        if (!mat) continue;
        if (mat.transparent && (mat.opacity ?? 1) < 0.82) hasTransparent = true;
        if (mat.isMeshBasicMaterial || (mat.emissiveIntensity && mat.emissiveIntensity >= 0.45)) isEmissiveLight = true;
        if (upgradedMats.has(mat)) continue;
        upgradedMats.add(mat);

        if (mat.map && mat.map.isTexture) {
          mat.map.anisotropy = Math.max(mat.map.anisotropy || 1, maxAniso);
        }
        if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
          if (mat.transparent && (mat.opacity ?? 1) < 0.78) {
            // ガラス・ショーウィンドウ: 空や夕陽を鮮やかに反射する建築ガラス質感
            mat.envMapIntensity = Math.max(mat.envMapIntensity || 1, 1.75);
            if ((mat.roughness ?? 0.5) > 0.16) mat.roughness = 0.07;
            mat.metalness = Math.max(mat.metalness || 0, 0.14);
          } else if ((mat.metalness ?? 0) >= 0.42) {
            // 金属・アルミ・ステンレス・エレベーター扉・手すり: シャープな環境反射
            mat.envMapIntensity = Math.max(mat.envMapIntensity || 1, 1.48);
            mat.roughness = Math.max(0.10, Math.min(mat.roughness ?? 0.35, 0.42));
          } else if (!isSignage && (mat.emissiveIntensity ?? 0) < 0.35) {
            // 壁・床・木目・大理石・外壁・家具: 現在の色味と模様を保ったまま微細凹凸＆PBR反射を付与
            const r = mat.roughness ?? 0.7;
            mat.envMapIntensity = Math.max(mat.envMapIntensity || 1, r <= 0.38 ? 1.15 : 0.65);
            if (!mat.bumpMap && !mat.normalMap) {
              mat.bumpMap = microBumpTex;
              mat.bumpScale = r <= 0.35 ? 0.005 : 0.011;
            }
          }
          mat.needsUpdate = true;
        }
      }
      if (!isSignage && !isEmissiveLight) {
        if (roadMeshSet.has(obj)) {
          obj.receiveShadow = true;
          obj.castShadow = false;
        } else if (!hasTransparent) {
          obj.receiveShadow = true;
          obj.castShadow = true;
        } else {
          obj.receiveShadow = true;
          obj.castShadow = false;
        }
      }
    });

    // 全6台の車両: リアル造形＋クリアコート塗装・ヘッドライト光線コーン保護＋車体下の柔らかい接地AO影
    const beamSet = new Set(carHeadlightBeams);
    for (const v of vehicles) {
      if (!v.mesh) continue;
      v.mesh.traverse((sub) => {
        if (!sub.isMesh || !sub.material) return;
        if (beamSet.has(sub)) {
          sub.castShadow = false;
          sub.receiveShadow = false;
          return;
        }
        const m = sub.material;
        if (m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) {
          if (m.transparent && (m.opacity ?? 1) < 0.92) {
            m.roughness = 0.05;
            m.metalness = 0.28;
            m.envMapIntensity = 2.15;
          } else if ((m.roughness ?? 0.5) < 0.48) {
            m.roughness = Math.min(m.roughness ?? 0.25, 0.14);
            m.metalness = Math.max(m.metalness ?? 0.4, 0.55);
            m.envMapIntensity = 1.95;
          }
          m.needsUpdate = true;
        }
        sub.castShadow = !m.transparent && !m.isMeshBasicMaterial;
        sub.receiveShadow = !m.isMeshBasicMaterial;
      });
      const aoMat = new THREE.MeshBasicMaterial({
        map: carShadowTex,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const origS = v.mesh.userData.origScale || GARAGE_CAR_SCALE;
      const aoPlane = new THREE.Mesh(
        new THREE.PlaneGeometry((CAR_HL * 2.18) / origS, (CAR_HW * 2.35) / origS),
        aoMat
      );
      aoPlane.position.set(0, 0, 2.0 / origS);
      aoPlane.renderOrder = 2;
      v.mesh.add(aoPlane);
    }

    // 全フロアのPointLight(看板・間接照明以外)を夜間連動ブーストへ登録 + 全ダウンライト/ラインLED/照明器具へ発光グローを自動付与
    const rgbManagedLights = new Set([
      ...(nightLighting.rgbSign ? [nightLighting.rgbSign.pointLight] : []),
      ...(nightLighting.rgbCove ? nightLighting.rgbCove.lights : []),
    ]);
    const vehicleMeshSet = new Set();
    for (const v of vehicles) {
      if (v.mesh) v.mesh.traverse((o) => vehicleMeshSet.add(o));
    }
    const fixtureTargets = [];
    world.updateMatrixWorld(true);
    world.traverse((obj) => {
      if (obj.isPointLight && !rgbManagedLights.has(obj)) {
        nightLighting.pointLights.push({
          light: obj,
          baseIntensity: obj.intensity,
          nightMult: 1.95,
          duskMult: 1.30,
        });
        return;
      }
      if (!obj.isMesh || !obj.material || vehicleMeshSet.has(obj)) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat || !mat.isMeshBasicMaterial || mat.map || mat.transparent) return;
      const c = mat.color;
      if (!c) return;
      // 暖色〜白色の照明発光マテリアル (0xfff5dc / 0xfff8e6 / 0xfff9e8 等) を検出
      if (c.r > 0.92 && c.g > 0.85 && c.b > 0.68 && fixtureTargets.length < 110) {
        if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox;
        if (!bb) return;
        const sz = new THREE.Vector3();
        bb.getSize(sz);
        const maxDim = Math.max(sz.x, sz.y, sz.z);
        if (maxDim >= 5 && maxDim <= 240) {
          const ctr = new THREE.Vector3();
          bb.getCenter(ctr);
          obj.localToWorld(ctr);
          // world(GD座標)へ戻す
          const gx = ctr.x * 100;
          const gy = ctr.z * 100;
          const gz = ctr.y * 100;
          const haloSz = Math.max(46, Math.min(135, maxDim * 2.4));
          fixtureTargets.push({ gx, gy, gz: gz - 2, haloSz, hex: c.getHex() });
        }
      }
    });
    for (const ft of fixtureTargets) {
      addGlowHaloSprite(world, ft.gx, ft.gy, ft.gz, ft.haloSz, ft.hex, 0.20, 3.0, 1.5);
    }
    // 現在の時間帯プリセットを全照明へ初回同期
    applyAtmospherePreset(curAtmoIdx);

    // HUDに時間帯切替アイコンボタンを追加 (マークのみ: 🌇 / ☀️ / 🌃 — pointer-events:auto 明示)
    if (hudEl) {
      const atmoBtn = document.createElement('button');
      atmoBtn.type = 'button';
      atmoBtn.id = 'atmoBtn';
      atmoBtn.textContent = ATMOSPHERE_PRESETS[curAtmoIdx].label;
      atmoBtn.setAttribute('aria-label', '時間帯切替');
      atmoBtn.style.cssText = 'pointer-events:auto;cursor:pointer;touch-action:manipulation;font-size:17px;line-height:1;padding:7px 11px;min-width:40px;';
      atmoBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      atmoBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
      atmoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        applyAtmospherePreset(curAtmoIdx + 1);
        atmoBtn.textContent = ATMOSPHERE_PRESETS[curAtmoIdx].label;
      });
      hudEl.appendChild(atmoBtn);
    }
  })();

  hideLoading();
  requestAnimationFrame(tick);
}

init().catch(showFatal);

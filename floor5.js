// 5F 室内・ラウンジバー・中央ムラサキ部屋(和室)・男女更衣室・トレーニングルーム・西側テラス (IMG_1543 / 実物写真再現)
import * as THREE from 'three';

function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

// 17_01a7a6cc.jpeg: 中央部屋(和室)のムラサキ×ワインピンク格子織りカーペット
function makePurpleCarpetTex(rx = 5, ry = 5) {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const t = 128;
    const tiles = [
      { x: 0, y: 0, base: '#6f0f36', hi: '#8d204d', lo: '#550927', dir: 0 },
      { x: t, y: 0, base: '#831746', hi: '#a32c61', lo: '#640e34', dir: 1 },
      { x: 0, y: t, base: '#7b1440', hi: '#9b2758', lo: '#5d0c2f', dir: 1 },
      { x: t, y: t, base: '#630c30', hi: '#801b45', lo: '#490722', dir: 0 },
    ];
    for (const tile of tiles) {
      ctx.fillStyle = tile.base;
      ctx.fillRect(tile.x, tile.y, t, t);
      for (let i = 0; i < t; i += 4) {
        const shade = ((i * 17 + tile.x * 3) % 11) / 11;
        ctx.fillStyle = shade > 0.55 ? tile.hi : (shade < 0.3 ? tile.lo : tile.base);
        ctx.globalAlpha = 0.45;
        if (tile.dir === 0) ctx.fillRect(tile.x, tile.y + i, t, 2);
        else ctx.fillRect(tile.x + i, tile.y, 2, t);
      }
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = '#ff6b9d';
      ctx.lineWidth = 1;
      for (let i = 8; i < t; i += 16) {
        if (tile.dir === 0) {
          ctx.beginPath(); ctx.moveTo(tile.x, tile.y + i); ctx.lineTo(tile.x + t, tile.y + i); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(tile.x + i, tile.y); ctx.lineTo(tile.x + i, tile.y + t); ctx.stroke();
        }
      }
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#380419';
      ctx.strokeRect(tile.x + 0.5, tile.y + 0.5, t - 1, t - 1);
      ctx.globalAlpha = 1;
    }
  }, rx, ry);
}

// 17_01a7a6cc.jpeg: 中央部屋の市松模様天井
function makeCheckerCeilTex(rx = 6, ry = 6) {
  return makeCanvasTex(128, 128, (ctx) => {
    const s = 32;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#dcd7d2' : '#aba5a0';
        ctx.fillRect(x * s, y * s, s, s);
      }
    }
  }, rx, ry);
}

// ボロン織りタイル (コーラル / ストリーム / ベージュ斜め織り / グレー)
function makeWovenTileTex(c1, c2, c3, rx = 4, ry = 4, diagonal = false) {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = c1;
    ctx.fillRect(0, 0, w, h);
    if (diagonal) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(Math.PI / 4);
      for (let i = -w; i < w; i += 32) {
        ctx.fillStyle = ((i / 32) & 1) ? c2 : c3;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(i, -h, 18, h * 2);
      }
      ctx.restore();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#3f362c';
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1);
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = '#7c7062';
      ctx.strokeRect(0, 0, 128, 128);
      ctx.strokeRect(128, 128, 128, 128);
      ctx.globalAlpha = 1;
    } else {
      for (let y = 0; y < h; y += 128) {
        for (let x = 0; x < w; x += 128) {
          ctx.fillStyle = ((x + y) / 128) % 2 === 0 ? c1 : c2;
          ctx.fillRect(x, y, 128, 128);
          for (let i = 0; i < 128; i += 4) {
            ctx.fillStyle = c3;
            ctx.globalAlpha = 0.22;
            if (((x / 128) + (y / 128)) % 2 === 0) ctx.fillRect(x, y + i, 128, 1.5);
            else ctx.fillRect(x + i, y, 1.5, 128);
          }
          ctx.globalAlpha = 0.25;
          ctx.strokeStyle = '#000000';
          ctx.strokeRect(x + 0.5, y + 0.5, 127, 127);
          ctx.globalAlpha = 1;
        }
      }
    }
  }, rx, ry);
}

// 5F ラウンジ右側の床カーペット (添付写真再現: 45°斜めヘリンボーン織りシルバーグレージュカーペット)
function makeHerringboneCarpetTex(rx = 8, ry = 5) {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const step = w / 6; // 6周期で 512px 完全シームレス (3×1 ヘリンボーン)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + y) / step;
        const v = (x - y) / step;
        const iu = Math.floor(u);
        const iv = Math.floor(v);
        const fu = u - iu;
        const fv = v - iv;
        const d = (((iu - iv) % 6) + 6) % 6;
        const isU = d < 3;
        // プランク固有IDとプランク内ローカル座標 (0..3 長辺, 0..1 短辺)
        const pidU = isU ? iu - d : iu;
        const pidV = isU ? iv : iv - (5 - d);
        const along = isU ? (d + fu) : ((5 - d) + (1 - fv));
        const across = isU ? fv : fu;

        // プランク毎の微妙な光沢・明度差 (添付写真の光の当たり方を再現)
        const pHash = (((pidU * 374761393) ^ (pidV * 668265263)) & 255) / 255 - 0.5;
        const baseL = (isU ? 196 : 182) + pHash * 12;

        // 繊細な綾織り・ヘリンボーン織糸テクスチャ
        const twillPhase = along * 28 + Math.abs(across - 0.5) * 10;
        const twill = Math.sin(twillPhase * Math.PI * 2) * 7.5 + Math.sin(across * 34 * Math.PI * 2) * 4.5;
        const grain = ((((x * 73856093) ^ (y * 19349663)) & 255) / 255 - 0.5) * 13;

        // プランク外周のみ極細目地
        const onSeam =
          across < 0.035 || across > 0.965 ||
          along < 0.035 || along > 2.965;
        const seamDelta = onSeam ? -14 : 0;

        const lum = baseL + twill + grain + seamDelta;
        const idx = (y * w + x) * 4;
        // 温かみのあるシルバーグレージュ (#c5c2ba 系)
        data[idx]     = Math.max(0, Math.min(255, Math.round(lum + 2)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(lum)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(lum - 5)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, rx, ry);
}

// 5F トレーニングルーム床 (添付写真再現: 濃チャコール×霜降りグレーの90°直角ヘリンボーン・ジグザグカーペットタイル)
function makeDarkHerringboneCarpetTex(rx = 3.2, ry = 2.3) {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const cell = w / 12; // 12×12 セル (3×1 プランクで 6セル周期×2回 = 512px 完全シームレス)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = x / cell;
        const gy = y / cell;
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        const fx = gx - ix;
        const fy = gy - iy;
        const d = (((ix - iy) % 6) + 6) % 6;
        const isH = d < 3;
        const ax = isH ? ix - d : ix;
        const ay = isH ? iy : iy - (5 - d);
        const along = isH ? (d + fx) : ((5 - d) + fy);
        const across = isH ? fy : fx;

        // 添付写真準拠: ジグザグ帯ごとに濃チャコール (#20242a) / 濃スレート (#2f343c) / 霜降りライトグレー (#5d646f) が交互に並ぶ
        const band = (((ax + ay) % 6) + 6) % 6;
        const isLightBand = (band === 2 || band === 3);
        const isMidBand = (band === 4 || band === 5);
        const pHash = (((ax * 374761393) ^ (ay * 668265263)) & 255) / 255 - 0.5;

        // 長辺方向のリブ織糸ストライプ (添付写真のグレー帯の細かな縦横の筋を再現)
        const sIdx = Math.floor(across * 28);
        const sHash = ((((ax * 911) ^ (ay * 353) ^ (sIdx * 19349663)) >>> 0) % 256) / 255 - 0.5;
        const longStreak =
          Math.sin(across * 18 * Math.PI * 2 + pHash * 6) * (isLightBand ? 14 : 6) +
          sHash * (isLightBand ? 30 : 12);
        const crossWeave = Math.sin(along * 42 * Math.PI * 2) * (isLightBand ? 4.5 : 2.5);
        const grain = ((((x * 73856093) ^ (y * 19349663)) & 255) / 255 - 0.5) * 11;

        let baseL = isLightBand ? 94 : (isMidBand ? 48 : 34);
        baseL += (isH ? 3 : -3) + pHash * 8;
        // プランク端の極細目地
        const onSeam = across < 0.025 || across > 0.975 || along < 0.025 || along > 2.975;
        const lum = baseL + longStreak + crossWeave + grain + (onSeam ? -9 : 0);

        const idx = (y * w + x) * 4;
        data[idx]     = Math.max(12, Math.min(220, Math.round(lum - 2)));
        data[idx + 1] = Math.max(14, Math.min(224, Math.round(lum)));
        data[idx + 2] = Math.max(17, Math.min(232, Math.round(lum + 4)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, rx, ry);
}

// 10_f32e14ed / 14_b1c8c2a6: 温かみのあるアンバーピンク系大理石バーカウンター天板
function makeAmberMarbleTex(rx = 2, ry = 2) {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#c87c5a');
    grad.addColorStop(0.45, '#b86848');
    grad.addColorStop(0.8, '#d4906e');
    grad.addColorStop(1, '#a95c40');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      const y0 = (i * 37) % h;
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(w * 0.3, y0 + Math.sin(i) * 45, w * 0.7, y0 - Math.cos(i) * 40, w, (y0 + 60) % h);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,236,220,0.52)' : 'rgba(115,48,28,0.28)';
      ctx.lineWidth = i % 4 === 0 ? 3.2 : 1.3;
      ctx.stroke();
    }
  }, rx, ry);
}

// 55_7455a5e6: 5F 西側テラスの大判ブラウンウッドタイル
function makeTerraceTileTex(rx = 6, ry = 6) {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b7b6c';
    ctx.fillRect(0, 0, w, h);
    const cols = 2, rows = 4;
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = ((r * 3 + c * 5) % 4) * 5;
        ctx.fillStyle = `rgb(${132 + shade}, ${117 + shade}, ${103 + shade})`;
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = '#4a3d31';
        for (let k = 6; k < ch; k += 8) ctx.fillRect(c * cw + 3, r * ch + k, cw - 6, 1.5);
        ctx.globalAlpha = 1;
      }
    }
  }, rx, ry);
}

// 10_f32e14ed: 丸型アンティーク掛け時計
function makeClockTex() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, r = w * 0.45;
    ctx.fillStyle = '#3b2419';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ebe4d6';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9f8760';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.80, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#1b1613';
    ctx.font = 'bold 24px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const nums = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(nums[i], cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
    }
    // 針
    ctx.strokeStyle = '#14110f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - 28, cy - 36); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 42, cy - 18); ctx.stroke();
  });
}

// 17_01a7a6cc: パッチワーク柄 (赤・白・黒・グレー)
function makePatchworkTex(rx = 2, ry = 1) {
  return makeCanvasTex(256, 128, (ctx) => {
    const colors = ['#f2f1ed', '#c62828', '#1d1f22', '#9ea3a8', '#e8e6e1', '#b71c1c', '#2b2e33', '#cfd3d6'];
    const cw = 32, ch = 32;
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = colors[(x * 3 + y * 5) % colors.length];
        ctx.fillRect(x * cw, y * ch, cw, ch);
        ctx.strokeStyle = '#1e1e1e';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x * cw, y * ch, cw, ch);
      }
    }
  }, rx, ry);
}

// 2Fショールーム扉2と同じダークウォールナット縦木目テクスチャ (main.js getDoor2WoodTex 準拠)
function makeShowroomWoodTex() {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#55362c';
    ctx.fillRect(0, 0, w, h);
    let seed = 12345;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let x = 0; x < w; x += 2) {
      const band = Math.sin(x * 0.09) * 0.5 + Math.sin(x * 0.27) * 0.3 + (rnd() - 0.5) * 0.4;
      if (band > 0.25) ctx.fillStyle = `rgba(118, 76, 62, ${(0.08 + rnd() * 0.14).toFixed(3)})`;
      else if (band < -0.25) ctx.fillStyle = `rgba(52, 31, 24, ${(0.12 + rnd() * 0.18).toFixed(3)})`;
      else ctx.fillStyle = `rgba(88, 56, 45, ${(0.06 + rnd() * 0.08).toFixed(3)})`;
      ctx.fillRect(x, 0, 2 + (rnd() > 0.7 ? 1 : 0), h);
    }
    for (let i = 0; i < 420; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const len = 40 + rnd() * 180;
      ctx.fillStyle = rnd() > 0.38 ? 'rgba(38, 22, 17, 0.22)' : 'rgba(130, 86, 70, 0.16)';
      ctx.fillRect(x, y, 1, len);
    }
  }, 1, 1);
}

// 10_f32e14ed: エレベーター横の青い抽象画フレーム
function makeBlueArtTex() {
  return makeCanvasTex(256, 384, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0f6db8');
    grad.addColorStop(0.55, '#1fa2c8');
    grad.addColorStop(1, '#125a94');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 225, 110, 0.55)';
    ctx.beginPath(); ctx.arc(w * 0.65, h * 0.35, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(28, h * 0.55, w - 56, 22);
    ctx.fillRect(46, h * 0.64, w - 92, 14);
  });
}

// ドアプレート標識
function makeSignTex(text, bg, fg = '#ffffff') {
  return makeCanvasTex(256, 96, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = fg;
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
  });
}

// トレーニングルーム表札: マッチョな人の黒いシルエット (ダブルバイセップスポーズ)
function makeMachoSignTex() {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    // 清潔感のあるアルミ白プレート + 細い黒枠
    ctx.fillStyle = '#f2f3f5';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1b1d20';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#111317';
    // 頭
    ctx.beginPath();
    ctx.arc(128, 56, 21, 0, Math.PI * 2);
    ctx.fill();
    // 太い首 & 僧帽筋
    ctx.beginPath();
    ctx.moveTo(114, 72);
    ctx.lineTo(142, 72);
    ctx.lineTo(164, 92);
    ctx.lineTo(92, 92);
    ctx.closePath();
    ctx.fill();
    // 広い逆三角形の上半身 (大胸筋・広背筋・引き締まったウエスト)
    ctx.beginPath();
    ctx.moveTo(76, 92);
    ctx.quadraticCurveTo(128, 84, 180, 92);
    ctx.quadraticCurveTo(174, 132, 152, 166);
    ctx.lineTo(104, 166);
    ctx.quadraticCurveTo(82, 132, 76, 92);
    ctx.closePath();
    ctx.fill();
    // 腰 & 力強い両脚スタンス
    ctx.beginPath();
    ctx.moveTo(104, 164);
    ctx.lineTo(152, 164);
    ctx.lineTo(162, 232);
    ctx.lineTo(138, 232);
    ctx.lineTo(128, 188);
    ctx.lineTo(118, 232);
    ctx.lineTo(94, 232);
    ctx.closePath();
    ctx.fill();
    // 左右の太い上腕・力こぶ(バイセップス)・前腕・握り拳 (ダブルバイセップス)
    const drawArm = (dir) => {
      // 肩の三角筋丸み
      ctx.beginPath();
      ctx.arc(128 + dir * 56, 102, 17, 0, Math.PI * 2);
      ctx.fill();
      // 上腕＋盛り上がった力こぶ
      ctx.beginPath();
      ctx.moveTo(128 + dir * 54, 92);
      ctx.quadraticCurveTo(128 + dir * 78, 80, 128 + dir * 94, 98);
      ctx.lineTo(128 + dir * 94, 120);
      ctx.quadraticCurveTo(128 + dir * 74, 126, 128 + dir * 54, 118);
      ctx.closePath();
      ctx.fill();
      // 上向きに曲げた前腕
      ctx.beginPath();
      ctx.moveTo(128 + dir * 82, 114);
      ctx.lineTo(128 + dir * 102, 114);
      ctx.lineTo(128 + dir * 96, 62);
      ctx.lineTo(128 + dir * 78, 66);
      ctx.closePath();
      ctx.fill();
      // 握り拳
      ctx.beginPath();
      ctx.arc(128 + dir * 86, 58, 12, 0, Math.PI * 2);
      ctx.fill();
    };
    drawArm(-1);
    drawArm(1);
  });
}

export function buildFloor5(ctx) {
  const {
    world,
    solids,
    floorBoxes,
    extTrimWhiteMat,
    roughBlackMat,
    extSoffitMat,
  } = ctx;

  const Z0 = 1510;
  const Z_TOP = 1974;
  const H = Z_TOP - Z0;
  const pickables = [];
  const animDoors = [];

  const addBox = (w, h, d, cx, cy, cz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    world.add(m);
    return m;
  };
  const addSolid = (x0, x1, y0, y1, z0 = Z0, z1 = Z_TOP) => {
    const s = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0, z0, z1, open: false };
    solids.push(s);
    return s;
  };
  const addFloorBox = (x0, x1, y0, y1, topCm = Z0) => {
    floorBoxes.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, a: 0, top: topCm / 100 });
  };
  const addPolyFloor = (pts, zTop, thick, mat) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }), mat);
    m.position.z = zTop - thick;
    world.add(m);
    return m;
  };

  // --- 共通マテリアル ---
  const whiteWallMat = new THREE.MeshStandardMaterial({ color: 0xf1efeb, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
  const glossyWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f8fa, roughness: 0.16, metalness: 0.08, side: THREE.DoubleSide });
  const silverWallMat = new THREE.MeshStandardMaterial({ color: 0xbfc6ce, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b2419, roughness: 0.45, metalness: 0.06, side: THREE.DoubleSide });
  const burgundyCeilMat = new THREE.MeshStandardMaterial({ color: 0x6f3141, roughness: 0.85, metalness: 0.04, side: THREE.DoubleSide });
  const purpleCoveMat = new THREE.MeshStandardMaterial({ color: 0x5c2459, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide });
  const cloudWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f4f1, roughness: 0.55, metalness: 0.02, side: THREE.DoubleSide });
  const blueLedMat = new THREE.MeshBasicMaterial({ color: 0x2e6bff, side: THREE.DoubleSide });
  const downlightMat = new THREE.MeshBasicMaterial({ color: 0xfff5dc, side: THREE.DoubleSide });
  const redTrimMat = new THREE.MeshStandardMaterial({ color: 0x8d1b24, roughness: 0.36, metalness: 0.15, side: THREE.DoubleSide });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e0e6, roughness: 0.18, metalness: 0.88, side: THREE.DoubleSide });
  const blackMetalMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.38, metalness: 0.65, side: THREE.DoubleSide });
  const navySlatMat = new THREE.MeshStandardMaterial({ color: 0x102833, roughness: 0.32, metalness: 0.55 });
  const rattanMat = new THREE.MeshStandardMaterial({ color: 0x26211d, roughness: 0.82, metalness: 0.08 });
  const blackLeatherMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.36, metalness: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xd8effa, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  const greenShadeMat = new THREE.MeshStandardMaterial({ color: 0x7ab648, roughness: 0.35, metalness: 0.05, emissive: 0x3b6e1d, emissiveIntensity: 0.35, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const marbleBarMat = new THREE.MeshStandardMaterial({ map: makeAmberMarbleTex(2, 2), roughness: 0.18, metalness: 0.08, side: THREE.DoubleSide });
  const purpleCarpetMat = new THREE.MeshStandardMaterial({ map: makePurpleCarpetTex(4, 4), roughness: 0.92, metalness: 0.02 });
  const checkerCeilMat = new THREE.MeshStandardMaterial({ map: makeCheckerCeilTex(6, 5), roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide });
  const coralFloorMat = new THREE.MeshStandardMaterial({ map: makeWovenTileTex('#959498', '#838288', '#b8949d', 4, 5), roughness: 0.88, metalness: 0.02 });
  const streamFloorMat = new THREE.MeshStandardMaterial({ map: makeWovenTileTex('#7d8b96', '#6b7985', '#9daab4', 4, 5), roughness: 0.88, metalness: 0.02 });
  const loungeCarpetMat = new THREE.MeshStandardMaterial({ map: makeHerringboneCarpetTex(7.5, 4.4), roughness: 0.9, metalness: 0.02 });
  const terraceTileMat = new THREE.MeshStandardMaterial({ map: makeTerraceTileTex(7, 7), roughness: 0.84, metalness: 0.04 });
  const trainingFloorMat = new THREE.MeshStandardMaterial({ map: makeDarkHerringboneCarpetTex(3.2, 2.3), roughness: 0.88, metalness: 0.02 });
  const patchworkMat = new THREE.MeshStandardMaterial({ map: makePatchworkTex(2, 1), roughness: 0.82, metalness: 0.02 });
  const dayWindowMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ff, side: THREE.DoubleSide });

  const showroomWoodMat = new THREE.MeshStandardMaterial({
    map: makeShowroomWoodTex(),
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const doorStripMat = new THREE.MeshStandardMaterial({ color: 0xdce1e6, roughness: 0.24, metalness: 0.58, side: THREE.DoubleSide });
  const doorBotTrimMat = new THREE.MeshStandardMaterial({ color: 0xaab1b8, roughness: 0.34, metalness: 0.72, side: THREE.DoubleSide });

  // 2Fショールーム木目扉(扉2)と同じ意匠の片開き木目ドア (ダークウォールナット縦木目 + 中央シルバー縦ライン + 木目枠)
  const addShowroomWoodDoor = (hingeX, hingeY, width, height, zBase, axis, swingSign) => {
    const thick = 9;
    const stripW = 3.4;
    const subW = (width - stripW) / 2;
    // 外枠 (濃い茶色の木目枠)
    const jW = 8, fD = 18;
    if (axis === 'x') {
      addBox(jW, fD, height + jW, hingeX - jW / 2, hingeY, zBase + (height + jW) / 2, darkWoodMat);
      addBox(jW, fD, height + jW, hingeX + width + jW / 2, hingeY, zBase + (height + jW) / 2, darkWoodMat);
      addBox(width + jW * 2, fD, jW, hingeX + width / 2, hingeY, zBase + height + jW / 2, darkWoodMat);
    } else {
      addBox(fD, jW, height + jW, hingeX, hingeY - jW / 2, zBase + (height + jW) / 2, darkWoodMat);
      addBox(fD, jW, height + jW, hingeX, hingeY + width + jW / 2, zBase + (height + jW) / 2, darkWoodMat);
      addBox(fD, width + jW * 2, jW, hingeX, hingeY + width / 2, zBase + height + jW / 2, darkWoodMat);
    }

    const pivot = new THREE.Group();
    pivot.position.set(hingeX, hingeY, zBase);
    world.add(pivot);

    const p1 = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(subW, thick, height) : new THREE.BoxGeometry(thick, subW, height),
      showroomWoodMat
    );
    const p2 = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(subW, thick, height) : new THREE.BoxGeometry(thick, subW, height),
      showroomWoodMat
    );
    const strip = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(stripW, thick + 1.4, height) : new THREE.BoxGeometry(thick + 1.4, stripW, height),
      doorStripMat
    );
    const botTrim = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(width, thick + 0.6, 2) : new THREE.BoxGeometry(thick + 0.6, width, 2),
      doorBotTrimMat
    );
    const handle = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(20, 15, 5) : new THREE.BoxGeometry(15, 20, 5),
      chromeMat
    );
    if (axis === 'x') {
      p1.position.set(subW / 2, 0, height / 2);
      p2.position.set(subW + stripW + subW / 2, 0, height / 2);
      strip.position.set(width / 2, 0, height / 2);
      botTrim.position.set(width / 2, 0, 1);
      handle.position.set(width - 24, 0, height * 0.43);
    } else {
      p1.position.set(0, subW / 2, height / 2);
      p2.position.set(0, subW + stripW + subW / 2, height / 2);
      strip.position.set(0, width / 2, height / 2);
      botTrim.position.set(0, width / 2, 1);
      handle.position.set(0, width - 24, height * 0.43);
    }
    pivot.add(p1, p2, strip, botTrim, handle);

    const solid = axis === 'x'
      ? addSolid(hingeX, hingeX + width, hingeY - 8, hingeY + 8, zBase, zBase + height)
      : addSolid(hingeX - 8, hingeX + 8, hingeY, hingeY + width, zBase, zBase + height);
    const ctrl = {
      pivot,
      solid,
      open: false,
      amt: 0,
      swingSign,
      toggle() { this.open = !this.open; },
      update(dt) {
        const tgt = this.open ? 1 : 0;
        this.amt += (tgt - this.amt) * Math.min(1, dt * 6);
        this.pivot.rotation.z = this.amt * this.swingSign * (Math.PI / 2);
        this.solid.open = this.amt > 0.5;
      },
    };
    for (const o of [p1, p2, strip, handle]) {
      o.userData.f5Door = ctrl;
      pickables.push(o);
    }
    animDoors.push(ctrl);
    return ctrl;
  };

  // 開閉式ヒンジ扉ヘルパー（クリック・タップ・Eキー対応）
  const addHingedDoor = (hingeX, hingeY, width, height, zBase, axis, swingSign, mat, labelTex = null) => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, hingeY, zBase);
    world.add(pivot);
    const thick = 10;
    const mesh = new THREE.Mesh(
      axis === 'x' ? new THREE.BoxGeometry(width, thick, height) : new THREE.BoxGeometry(thick, width, height),
      mat
    );
    if (axis === 'x') mesh.position.set(width / 2, 0, height / 2);
    else mesh.position.set(0, width / 2, height / 2);
    pivot.add(mesh);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 24), chromeMat);
    if (axis === 'x') handle.position.set(width - 28, 0, height * 0.44);
    else handle.position.set(0, width - 28, height * 0.44);
    pivot.add(handle);
    if (labelTex) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(54, 20), new THREE.MeshBasicMaterial({ map: labelTex, side: THREE.DoubleSide }));
      if (axis === 'x') {
        sign.rotation.x = Math.PI / 2;
        sign.position.set(width / 2, -thick / 2 - 0.8, height * 0.72);
      } else {
        sign.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
        sign.position.set(-thick / 2 - 0.8, width / 2, height * 0.72);
      }
      pivot.add(sign);
    }
    const solid = axis === 'x'
      ? addSolid(hingeX, hingeX + width, hingeY - 8, hingeY + 8, zBase, zBase + height)
      : addSolid(hingeX - 8, hingeX + 8, hingeY, hingeY + width, zBase, zBase + height);
    const ctrl = {
      pivot,
      mesh,
      handle,
      solid,
      open: false,
      amt: 0,
      swingSign,
      toggle() { this.open = !this.open; },
      update(dt) {
        const tgt = this.open ? 1 : 0;
        this.amt += (tgt - this.amt) * Math.min(1, dt * 6);
        this.pivot.rotation.z = this.amt * this.swingSign * (Math.PI / 2);
        this.solid.open = this.amt > 0.5;
      },
    };
    pickables.push(mesh, handle);
    mesh.userData.f5Door = ctrl;
    handle.userData.f5Door = ctrl;
    animDoors.push(ctrl);
    return ctrl;
  };

  // ダウンライト丸パネル (PointLightゼロ)
  const addDownlight = (x, y, z, r = 14) => {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 16), downlightMat);
    disc.position.set(x, y, z);
    disc.rotation.x = Math.PI; // 下向き (-Z)
    world.add(disc);
  };

  // =========================================================================
  // 1) 北側スレート外壁封鎖 (y=-556, x=-2325..2302.4) & ラウンジ床・天井
  // =========================================================================
  addBox(4627.4, 16, 480, (-2325 + 2302.4) / 2, -556, 1740, roughBlackMat);
  addBox(4627.4, 20, 18, (-2325 + 2302.4) / 2, -548, 1989, extTrimWhiteMat);
  addSolid(-2325, 2302.4, -568, -544, 1500, 1980);

  // 東側オーバーハング床スラブ (x:820..2296, y:-556..1396) — 手前へ拡張した中央和室 & 男女シャワールーム・更衣室の歩行ベース
  addBox(1476, 1952, 12, (820 + 2296) / 2, 420, Z0 - 4, whiteWallMat);
  addFloorBox(820, 2292, -550, 1388, Z0);

  // メインラウンジ床 (ベージュ斜め織りボロンカーペット): エレベーター昇降路(x:-616..-132, y:-438..-56)をくり抜いて4F→5F移動時の床貫通を防止
  const EV_SHAFT_X0 = -616;
  const EV_SHAFT_X1 = -132;
  const EV_SHAFT_Y0 = -438;
  const EV_SHAFT_Y1 = -56;
  {
    const x0 = -2220, x1 = 820, y0 = -550, y1 = 1220;
    const totalW = x1 - x0;
    const totalH = y1 - y0;
    const rects = [
      [x0, x1, y0, EV_SHAFT_Y0],                   // 昇降路の北側
      [x0, x1, EV_SHAFT_Y1, y1],                   // 昇降路の南側（メインラウンジ）
      [x0, EV_SHAFT_X0, EV_SHAFT_Y0, EV_SHAFT_Y1], // 昇降路の西側
      [EV_SHAFT_X1, x1, EV_SHAFT_Y0, EV_SHAFT_Y1], // 昇降路の東側
    ];
    for (const [rx0, rx1, ry0, ry1] of rects) {
      const rw = rx1 - rx0;
      const rh = ry1 - ry0;
      if (rw <= 0.5 || rh <= 0.5) continue;
      const cx = (rx0 + rx1) / 2;
      const cy = (ry0 + ry1) / 2;
      const geo = new THREE.BoxGeometry(rw, rh, 2.2);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (cx + pos.getX(i) - x0) / totalW, (cy + pos.getY(i) - y0) / totalH);
      }
      uv.needsUpdate = true;
      const m = new THREE.Mesh(geo, loungeCarpetMat);
      m.position.set(cx, cy, Z0 + 1.1);
      world.add(m);
      addFloorBox(rx0, rx1, ry0, ry1, Z0);
    }
  }
  // 白壁カベ裏(女更衣室前通路〜収納スペース x:480..820, y:1220..1388)の床
  addBox(340, 168, 2.2, 650, 1304, Z0 + 1.1, loungeCarpetMat);
  // 階段・トイレ前ワイド通路 (y:-175..560, x:-2886..-2220) + トイレ東側キッチン前 (y:-550..-175, x:-2325..-2220)
  addBox(666, 735, 2.2, (-2886 + -2220) / 2, (-175 + 560) / 2, Z0 + 1.1, loungeCarpetMat);
  addBox(105, 375, 2.2, (-2325 + -2220) / 2, (-550 + -175) / 2, Z0 + 1.1, loungeCarpetMat);
  // 南テラス窓沿いダイニング帯のブラウンウッドタイル (x:-2220..200, y:840..1220: 手前まで太くした白壁カベ x=200 まで)
  addBox(2420, 380, 2.6, (-2220 + 200) / 2, 1030, Z0 + 1.9, terraceTileMat);
  // 歩行判定AABB補完 (北西ワイド通路・収納前通路 ※メインラウンジは上で昇降路を除いて登録済)
  addFloorBox(480, 820, 1220, 1388, Z0);
  addFloorBox(-2886, -2220, -175, 560, Z0);
  addFloorBox(-2325, -2220, -550, -175, Z0);

  // メインラウンジ 天井 (FE-1895 ディープレッド/プラムレッド): x=820 & y=1220 まで
  addBox(3040, 1770, 12, (-2220 + 820) / 2, (-550 + 1220) / 2, Z_TOP - 6, burgundyCeilMat);
  addBox(340, 168, 12, 650, 1304, Z_TOP - 6, burgundyCeilMat);
  addBox(666, 735, 12, (-2886 + -2220) / 2, (-175 + 560) / 2, Z_TOP - 6, burgundyCeilMat);
  addBox(105, 375, 12, (-2325 + -2220) / 2, (-550 + -175) / 2, Z_TOP - 6, burgundyCeilMat);

  // 14_b1c8c2a6 左上 & 10_f32e14ed 中央奥: 天井カセット型エアコン (エンジ色の下がり天井枠付き)
  for (const [acx, acy] of [[-2140, 390], [160, 340]]) {
    addBox(220, 220, 26, acx, acy, Z_TOP - 19, burgundyCeilMat);
    addBox(160, 160, 8, acx, acy, Z_TOP - 33, cloudWhiteMat);
    addBox(110, 110, 3, acx, acy, Z_TOP - 38, new THREE.MeshStandardMaterial({ color: 0xd7dce2, roughness: 0.6 }));
  }

  // 梁の段差 & キッチン上部のパープル下がり天井 (y=1220 窓際 x:-2220..200)
  addBox(2420, 96, 44, (-2220 + 200) / 2, 1172, Z_TOP - 24, burgundyCeilMat);
  addBox(1600, 96, 46, -1480, -492, Z_TOP - 24, purpleCoveMat);

  // 2枚重なりの白円弧クラウド天井 + ブルーLED間接光 (バーカウンター真上: 14_b1c8c2a6 再現)
  const makeCrescentCloud = (cx, cy, cz, rx, ry, startA, endA, mat) => {
    const sh = new THREE.Shape();
    sh.absellipse(0, 0, rx, ry, startA, endA, false, 0);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 18, bevelEnabled: false });
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, cy, cz);
    world.add(m);
    return m;
  };
  makeCrescentCloud(-1700, 40, Z_TOP - 68, 390, 260, 0.15, Math.PI * 1.15, cloudWhiteMat);
  makeCrescentCloud(-1830, 190, Z_TOP - 46, 360, 240, -Math.PI * 0.85, Math.PI * 0.25, cloudWhiteMat);
  // 青色LED間接光リング
  const ledRing = new THREE.Mesh(new THREE.RingGeometry(210, 360, 36), blueLedMat);
  ledRing.position.set(-1760, 115, Z_TOP - 26);
  ledRing.rotation.x = Math.PI;
  world.add(ledRing);
  // ラウンジ ダウンライト群
  for (const [lx, ly, lz] of [
    [-1900, 10, Z_TOP - 69], [-1660, 0, Z_TOP - 69], [-1480, 70, Z_TOP - 69],
    [-2020, 210, Z_TOP - 47], [-1770, 260, Z_TOP - 47], [-1590, 180, Z_TOP - 47],
    [-2620, 180, Z_TOP - 13], [-2420, 180, Z_TOP - 13], [-2100, 720, Z_TOP - 13],
    [-1920, -340, Z_TOP - 13], [-1560, -340, Z_TOP - 13], [-1220, -340, Z_TOP - 13],
    [-1080, 620, Z_TOP - 13], [-580, 620, Z_TOP - 13], [-80, 620, Z_TOP - 13], [420, 620, Z_TOP - 13],
    [680, -290, Z_TOP - 13], [640, 260, Z_TOP - 13], [640, 580, Z_TOP - 13], [650, 990, Z_TOP - 13],
  ]) {
    addDownlight(lx, ly, lz, 14);
  }

  // =========================================================================
  // 2) エントランス側オーバーハング3室: 女更衣室(シャワールーム) / 中央ムラサキ部屋(和室) / 男更衣室
  //    手前へ大きく拡張 (前面ライン x=820..2290) + 女子シャワールーム前の目隠し白壁「カベ」(x=480)
  // =========================================================================
  // 前面枠壁 (x=820): 中央 x=820, y=50..790 を大きく開口し、左右に濃い茶色の更衣室・シャワールームドア
  const frontW = 24;
  const eastFrontX = 820;
  const eastDepth = 2290 - eastFrontX; // 1470
  const eastMidX = (eastFrontX + 2290) / 2; // 1555
  const kabeX = 480;

  // 南側 (女子シャワー・更衣室 y:790..1388 / 扉は y:920..1080 へ配置して手前白壁カベ裏通路の左手に収める)
  addBox(frontW, 130, H, eastFrontX, 855, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX - 12, eastFrontX + 12, 790, 920);
  addBox(frontW, 308, H, eastFrontX, 1234, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX - 12, eastFrontX + 12, 1080, 1388);
  addBox(frontW, 160, Z_TOP - 1855, eastFrontX, 1000, (1855 + Z_TOP) / 2, whiteWallMat);
  addHingedDoor(eastFrontX, 920, 160, 345, Z0, 'y', -1, darkWoodMat);

  // 女子シャワールーム前の目隠し白い壁「カベ」(手前 x=200 まで太く拡張: x=200..480, y:790..1220 / 外角は斜めフェンス角 (200,1400) に一致)
  // 壁の向こう側 (x:480..820) に右(+Y)に入る通路があり、左手に女子シャワールーム、前方に木目の片面開き収納ドア
  const kabeFrontX = 200;
  addBox(kabeX - kabeFrontX + 12, 430, H, (kabeFrontX + kabeX + 12) / 2, 1005, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(kabeFrontX - 4, kabeX + 12, 790, 1220);
  // 外角の厚み部 (x:200..480, y:1220..1400) — 外観はダークスレートで斜めフェンス角 (200,1400) と面一接続
  addSolid(kabeFrontX - 4, kabeX + 12, 1220, 1400);
  // 前方の収納スペース (x:480..820, y:1220..1388): 前面壁(y=1220) + 木目の片面開きドア(x:570..730) + 内部棚
  addBox(90, 18, H, kabeX + 45, 1220, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(kabeX, kabeX + 90, 1210, 1230);
  addBox(90, 18, H, eastFrontX - 45, 1220, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX - 90, eastFrontX, 1210, 1230);
  addBox(160, 18, Z_TOP - 1855, (kabeX + eastFrontX) / 2, 1220, (1855 + Z_TOP) / 2, whiteWallMat);
  addShowroomWoodDoor(kabeX + 90, 1220, 160, 345, Z0, 'x', -1);
  // 収納スペース西壁 (x=480, y:1220..1388) & 南壁 (y=1384, x:480..820)
  addBox(24, 168, H, kabeX, 1304, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(kabeX - 12, kabeX + 12, 1220, 1388);
  addBox(340, 14, H, (kabeX + eastFrontX) / 2, 1384, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(kabeX, eastFrontX, 1376, 1396);
  // 収納スペース内部の3段ラック & ボックス
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc7, roughness: 0.65 });
  const boxCardMat = new THREE.MeshStandardMaterial({ color: 0xb99770, roughness: 0.86 });
  for (const sz of [Z0 + 85, Z0 + 165, Z0 + 245]) {
    addBox(270, 58, 6, (kabeX + eastFrontX) / 2, 1348, sz, shelfMat);
  }
  for (const px of [kabeX + 45, eastFrontX - 45]) {
    addBox(6, 56, 260, px, 1348, Z0 + 130, blackMetalMat);
  }
  addBox(64, 44, 44, kabeX + 100, 1346, Z0 + 110, boxCardMat);
  addBox(68, 44, 40, kabeX + 205, 1346, Z0 + 188, boxCardMat);
  addBox(56, 44, 38, kabeX + 150, 1346, Z0 + 267, boxCardMat);
  addSolid(kabeX + 30, eastFrontX - 30, 1318, 1380, Z0, Z0 + 275);

  // 北側 (男更衣室 y:-550..50): 前面ライン x=820 に手前配置、扉は室内(+X)側へ開く (表示なし)
  addBox(frontW, 200, H, eastFrontX, -50, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX - 12, eastFrontX + 12, -150, 50);
  addBox(frontW, 240, H, eastFrontX, -430, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX - 12, eastFrontX + 12, -550, -310);
  addBox(frontW, 160, Z_TOP - 1855, eastFrontX, -230, (1855 + Z_TOP) / 2, whiteWallMat);
  addHingedDoor(eastFrontX, -310, 160, 345, Z0, 'y', -1, darkWoodMat);

  // 中央部屋(和室) 上部幕板 (y:50..790, z:1885..1974)
  addBox(frontW, 740, Z_TOP - 1885, eastFrontX, 420, (1885 + Z_TOP) / 2, whiteWallMat);

  // 中央部屋(和室) x:820..2290, y:50..790 — 手前へ拡張したムラサキ市松ラウンジ
  const W_Z0 = Z0 + 14; // 段差 14cm (17_01a7a6cc)
  addBox(eastDepth, 740, 14, eastMidX, 420, Z0 + 7, purpleCarpetMat);
  addFloorBox(eastFrontX, 2290, 50, 790, W_Z0);
  // 段差エッジのアルミ見切り材
  addBox(12, 740, 16, eastFrontX + 4, 420, Z0 + 8, chromeMat);
  // 市松模様天井
  addBox(eastDepth, 740, 10, eastMidX, 420, Z_TOP - 5, checkerCeilMat);
  for (const [lx, ly] of [
    [1020, 230], [1020, 610], [1380, 230], [1380, 610],
    [1760, 230], [1760, 610], [2120, 230], [2120, 610],
  ]) {
    addDownlight(lx, ly, Z_TOP - 11, 13);
  }
  // サイドの仕切り壁 (光沢ホワイト引き戸パネル + 奥に各更衣室への濃い茶色ドア: x=1860..2010、東奥のシャワー室空間を確保)
  // 左壁 (y=790, 女更衣室との境界): x=820..1860 白光沢、x=1860..2010 扉開口、x=2010..2290 白壁
  addBox(1860 - eastFrontX, 18, H, (eastFrontX + 1860) / 2, 790, (Z0 + Z_TOP) / 2, glossyWhiteMat);
  addSolid(eastFrontX, 1860, 780, 800);
  addBox(280, 18, H, 2150, 790, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(2010, 2290, 780, 800);
  addBox(150, 18, Z_TOP - 1860, 1935, 790, (1860 + Z_TOP) / 2, whiteWallMat);
  addHingedDoor(1860, 790, 150, 336, W_Z0, 'x', 1, darkWoodMat);

  // 右壁 (y=50, 男更衣室との境界): x=820..1860 白光沢、x=1860..2010 扉開口、x=2010..2290 白壁
  addBox(1860 - eastFrontX, 18, H, (eastFrontX + 1860) / 2, 50, (Z0 + Z_TOP) / 2, glossyWhiteMat);
  addSolid(eastFrontX, 1860, 40, 60);
  addBox(280, 18, H, 2150, 50, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(2010, 2290, 40, 60);
  addBox(150, 18, Z_TOP - 1860, 1935, 50, (1860 + Z_TOP) / 2, whiteWallMat);
  addHingedDoor(1860, 50, 150, 336, W_Z0, 'x', -1, darkWoodMat);

  // 奥壁 (x=2290) 窓 (y:300..540, z:1595..1895) を開けて外側と貫通する透明窓に (ガラス本体は main.js 側で配置)
  addBox(16, 250, H, 2290, 175, (Z0 + Z_TOP) / 2, whiteWallMat);
  addBox(16, 250, H, 2290, 665, (Z0 + Z_TOP) / 2, whiteWallMat);
  addBox(16, 240, 85, 2290, 420, 1552.5, whiteWallMat);
  addBox(16, 240, Z_TOP - 1895, 2290, 420, (1895 + Z_TOP) / 2, whiteWallMat);
  // 窓の茶色木枠
  addBox(18, 252, 10, 2289, 420, 1895, darkWoodMat);
  addBox(18, 252, 10, 2289, 420, 1595, darkWoodMat);
  addBox(18, 10, 300, 2289, 300, 1745, darkWoodMat);
  addBox(18, 10, 300, 2289, 540, 1745, darkWoodMat);
  addSolid(2280, 2310, -550, 1388);

  // 光沢白引き戸パネルの縦ライン装飾
  for (const py of [56, 784]) {
    for (const px of [1060, 1300, 1540, 1780]) {
      addBox(3, 4, H - 10, px, py, (Z0 + Z_TOP) / 2, chromeMat);
    }
  }

  // 中央部屋 家具: パッチワークソファ (17_01a7a6cc・従来1.5倍の70%=1.05倍サイズ — 両端更衣室ドア x=1860..2010 より手前/-X側へ配置)
  const sofaX = 1660, sofaY = 420, sfS = 1.05;
  addBox(115 * sfS, 310 * sfS, 56 * sfS, sofaX, sofaY, W_Z0 + 38 * sfS, patchworkMat); // 座面
  addBox(34 * sfS, 310 * sfS, 118 * sfS, sofaX + 44 * sfS, sofaY, W_Z0 + 82 * sfS, patchworkMat); // 背もたれ
  addBox(115 * sfS, 24 * sfS, 86 * sfS, sofaX, sofaY - 146 * sfS, W_Z0 + 60 * sfS, patchworkMat); // 肘掛
  addBox(115 * sfS, 24 * sfS, 86 * sfS, sofaX, sofaY + 146 * sfS, W_Z0 + 60 * sfS, patchworkMat);
  for (const lx of [-42 * sfS, 42 * sfS]) {
    for (const ly of [-135 * sfS, 135 * sfS]) addBox(10 * sfS, 10 * sfS, 14 * sfS, sofaX + lx, sofaY + ly, W_Z0 + 7 * sfS, blackMetalMat);
  }
  addSolid(sofaX - 60 * sfS, sofaX + 64 * sfS, sofaY - 160 * sfS, sofaY + 160 * sfS, W_Z0, W_Z0 + 130 * sfS);

  // ガラステーブル (木製中棚 + 黒脚 — 両端ドアより手前)
  const tblX = 1345, tblY = 420;
  addBox(92, 184, 5, tblX, tblY, W_Z0 + 66, glassMat);
  addBox(76, 150, 5, tblX, tblY, W_Z0 + 30, darkWoodMat);
  for (const lx of [-40, 40]) {
    for (const ly of [-82, 82]) addBox(6, 6, 66, tblX + lx, tblY + ly, W_Z0 + 33, blackMetalMat);
  }
  addSolid(tblX - 48, tblX + 48, tblY - 94, tblY + 94, W_Z0, W_Z0 + 72);

  // パッチワークオットマン (足置き・1.5倍サイズ — 両端ドアより手前)
  const ottX = 1245;
  addBox(88 * sfS, 128 * sfS, 54 * sfS, ottX, 625, W_Z0 + 32 * sfS, patchworkMat);
  addSolid(ottX - 45 * sfS, ottX + 45 * sfS, 625 - 64 * sfS, 625 + 64 * sfS, W_Z0, W_Z0 + 62 * sfS);

  // 中央部屋 北東コーナー (x:2185..2282, y:60..260): 観葉植物 + 黒ギターソフトケース + サンバーストカッタウェイアコースティックギター (添付写真2枚目再現)
  {
    // 1) サンバースト・カッタウェイ・アコースティックギター (Ovation風マルチサウンドホール＋ストラップ＋カポ)
    // ローカル軸: +Z=上, +Y=表面(正面), -X=低音側(左肩ストラップ), +X=高音側(カッタウェイ)
    const guitarRoot = new THREE.Group();
    guitarRoot.position.set(2252, 214, W_Z0);
    guitarRoot.rotation.z = Math.PI * 0.44; // 表面が西(-X)・やや南(+Y)向き、カッタウェイが窓(+Y)側
    const guitarTilt = new THREE.Group();
    guitarTilt.rotation.x = 0.14; // 上部を東壁側(-Y_local)へ自然に立てかけ
    guitarRoot.add(guitarTilt);

    // ボディ外郭シェイプ (右上にカッタウェイ付きのエレアコシルエット, 幅62 × 高さ76)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(0, 0);
    bodyShape.bezierCurveTo(-18, 0, -32, 10, -31, 25);   // 左下バウト
    bodyShape.bezierCurveTo(-30, 36, -20, 41, -18, 47);  // 左くびれ
    bodyShape.bezierCurveTo(-17, 54, -24, 62, -21, 70);  // 左上バウト
    bodyShape.bezierCurveTo(-18, 76, -8, 76, -5, 74);    // ネック付け根左
    bodyShape.lineTo(6, 74);                             // ネック付け根右
    bodyShape.bezierCurveTo(9, 64, 15, 56, 22, 57);      // カッタウェイ内側
    bodyShape.bezierCurveTo(26, 58, 25, 51, 21, 46);     // カッタウェイ先端ホーン
    bodyShape.bezierCurveTo(19, 41, 30, 36, 31, 25);     // 右くびれ→右下バウト
    bodyShape.bezierCurveTo(32, 10, 18, 0, 0, 0);        // 底中央へ閉じる

    // サンバースト表面＋マルチサウンドホール装飾エポレットのテクスチャ
    const gTopCanvas = document.createElement('canvas');
    gTopCanvas.width = 512;
    gTopCanvas.height = 512;
    const gCtx = gTopCanvas.getContext('2d');
    const sbGrad = gCtx.createRadialGradient(256, 290, 26, 256, 265, 250);
    sbGrad.addColorStop(0.0, '#e8ab58');
    sbGrad.addColorStop(0.45, '#c97e34');
    sbGrad.addColorStop(0.76, '#6e3415');
    sbGrad.addColorStop(1.0, '#1e100a');
    gCtx.fillStyle = sbGrad;
    gCtx.fillRect(0, 0, 512, 512);
    // 繊細な縦スプルース木目
    for (let x = 0; x < 512; x += 3) {
      gCtx.fillStyle = x % 6 === 0 ? 'rgba(255,228,180,0.06)' : 'rgba(35,16,6,0.07)';
      gCtx.fillRect(x, 0, 1.5, 512);
    }
    // 左右アッパーバウトのオベーション風リーフエポレット＋丸サウンドホール群
    const drawEpaulette = (side) => {
      gCtx.save();
      gCtx.translate(256 + side * 112, 188);
      gCtx.rotate(side * -0.26);
      gCtx.fillStyle = '#4a2b18';
      gCtx.beginPath();
      gCtx.ellipse(0, 0, 34, 72, 0, 0, Math.PI * 2);
      gCtx.fill();
      gCtx.fillStyle = '#9a6b3e';
      gCtx.beginPath();
      gCtx.ellipse(side * 4, -8, 22, 50, 0, 0, Math.PI * 2);
      gCtx.fill();
      gCtx.fillStyle = '#140c08';
      const holes = [[0, -34, 15], [side * -10, -8, 12], [side * 8, 14, 10], [side * -6, 36, 7.5]];
      for (const [hx, hy, hr] of holes) {
        gCtx.beginPath(); gCtx.arc(hx, hy, hr, 0, Math.PI * 2); gCtx.fill();
      }
      gCtx.restore();
    };
    drawEpaulette(-1);
    drawEpaulette(1);
    const gTopTex = new THREE.CanvasTexture(gTopCanvas);
    gTopTex.colorSpace = THREE.SRGBColorSpace;
    gTopTex.needsUpdate = true;

    const gTopMat = new THREE.MeshStandardMaterial({ map: gTopTex, roughness: 0.24, metalness: 0.08, side: THREE.DoubleSide });
    const gSideMat = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.34, metalness: 0.1 });
    const rosewoodMat = new THREE.MeshStandardMaterial({ color: 0x261812, roughness: 0.45, metalness: 0.05 });
    const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.35 });
    const stringMat = new THREE.MeshStandardMaterial({ color: 0xdcc498, roughness: 0.22, metalness: 0.85 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide });

    // ExtrudeGeometry (XY平面 → Z厚14) を回転して X=幅, Z=高さ, Y=厚み に配置
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 13.5,
      bevelEnabled: true,
      bevelThickness: 1.0,
      bevelSize: 0.9,
      bevelSegments: 2,
    });
    const bUv = bodyGeo.getAttribute('uv');
    for (let i = 0; i < bUv.count; i++) {
      bUv.setXY(i, (bUv.getX(i) + 34) / 68, bUv.getY(i) / 78);
    }
    bUv.needsUpdate = true;
    const bodyMesh = new THREE.Mesh(bodyGeo, [gTopMat, gSideMat]);
    bodyMesh.rotation.x = Math.PI / 2;
    bodyMesh.position.set(0, 7.5, 0);
    guitarTilt.add(bodyMesh);

    // 背面ラウンドバックの丸み (Ovation風ブラックボウル)
    const bowlBack = new THREE.Mesh(new THREE.SphereGeometry(26, 16, 12), gSideMat);
    bowlBack.scale.set(1.06, 0.42, 1.32);
    bowlBack.position.set(0, -5.5, 34);
    guitarTilt.add(bowlBack);

    // ブリッジ + 白サドル + ブリッジピン
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(24, 2.6, 5.8), rosewoodMat);
    bridge.position.set(0, 8.8, 22);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(15, 3.2, 1.2), ivoryMat);
    saddle.position.set(0, 9.2, 22.8);
    guitarTilt.add(bridge, saddle);

    // ネック + ローズウッド指板 + フレット + ポジションマーク + ヘッドストック + ペグ6個 + カポ
    const neckBack = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.6, 76), darkWoodMat);
    neckBack.position.set(0, 4.6, 108);
    const fretboard = new THREE.Mesh(new THREE.BoxGeometry(9.8, 1.6, 86), rosewoodMat);
    fretboard.position.set(0, 8.2, 101);
    const nut = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.2, 1.4), ivoryMat);
    nut.position.set(0, 8.5, 144);
    guitarTilt.add(neckBack, fretboard, nut);
    for (let f = 0; f < 16; f++) {
      const fz = 64 + f * 4.9;
      const fret = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.6, 0.45), chromeMat);
      fret.position.set(0, 9.1, fz);
      guitarTilt.add(fret);
      if (f === 2 || f === 4 || f === 6 || f === 9 || f === 11) {
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.6, 8), ivoryMat);
        dot.position.set(0, 9.12, fz - 2.4);
        guitarTilt.add(dot);
      }
    }
    // 6本の弦
    for (let s = 0; s < 6; s++) {
      const sx = -3.4 + s * 1.36;
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 121, 6), stringMat);
      str.rotation.x = Math.PI / 2;
      str.position.set(sx, 9.6, 83.5);
      guitarTilt.add(str);
    }
    // ヘッドストック (少し後ろへ角度) + 3対3ペグ + 柄付きカポ
    const headGrp = new THREE.Group();
    headGrp.position.set(0, 6.2, 144);
    headGrp.rotation.x = 0.18;
    const headPlate = new THREE.Mesh(new THREE.BoxGeometry(12.5, 3.2, 22), rosewoodMat);
    headPlate.position.set(0, 0, 11);
    headGrp.add(headPlate);
    for (let p = 0; p < 3; p++) {
      for (const side of [-1, 1]) {
        const pegPost = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 3.4, 8), chromeMat);
        pegPost.position.set(side * 4.2, 2.2, 5 + p * 5.8);
        const pegBtn = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 2.8), chromeMat);
        pegBtn.position.set(side * 8.2, 0, 5 + p * 5.8);
        headGrp.add(pegPost, pegBtn);
      }
    }
    guitarTilt.add(headGrp);
    // カポ (写真上端に付いている赤茶柄カポ)
    const capoMat = new THREE.MeshStandardMaterial({ color: 0x8f3f3a, roughness: 0.45, metalness: 0.25 });
    const capoBar = new THREE.Mesh(new THREE.BoxGeometry(12.4, 3.2, 2.6), capoMat);
    capoBar.position.set(0, 9.8, 141.5);
    guitarTilt.add(capoBar);

    // 左肩に掛かる幅広ブラックストラップ
    const strapFront = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.6, 68), strapMat);
    strapFront.position.set(-19, 9.2, 34);
    strapFront.rotation.y = 0.08;
    const strapTop = new THREE.Mesh(new THREE.BoxGeometry(8.8, 16, 2.0), strapMat);
    strapTop.position.set(-15, 1.5, 69);
    guitarTilt.add(strapFront, strapTop);

    world.add(guitarRoot);

    // 2) 角に立てかけた黒ソフトギターケース (ギグバッグ: x=2260, y=94)
    const bagGrp = new THREE.Group();
    bagGrp.position.set(2260, 94, W_Z0);
    bagGrp.rotation.z = Math.PI * 0.26;
    const bagTilt = new THREE.Group();
    bagTilt.rotation.x = 0.09;
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.88, metalness: 0.04 });
    const bagLower = new THREE.Mesh(new THREE.CylinderGeometry(20, 23, 86, 16), bagMat);
    bagLower.rotation.x = Math.PI / 2;
    bagLower.scale.set(1.25, 0.56, 1.0);
    bagLower.position.set(0, 0, 44);
    const bagNeck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 14, 84, 14), bagMat);
    bagNeck.rotation.x = Math.PI / 2;
    bagNeck.scale.set(1.15, 0.65, 1.0);
    bagNeck.position.set(0, -1, 126);
    const bagPocket = new THREE.Mesh(new THREE.BoxGeometry(30, 5.5, 42), new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.85 }));
    bagPocket.position.set(0, 12.5, 36);
    bagTilt.add(bagLower, bagNeck, bagPocket);
    bagGrp.add(bagTilt);
    world.add(bagGrp);

    // 3) 北壁沿いの観葉植物 (ドラセナ・コンシンネ: 鉢＋受け皿＋細い2本幹＋細長い放射状の葉)
    const plantGrp = new THREE.Group();
    plantGrp.position.set(2204, 92, W_Z0);
    const potMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.65, metalness: 0.08 });
    const saucerMat = new THREE.MeshStandardMaterial({ color: 0x7b5642, roughness: 0.72 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.96 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xa49272, roughness: 0.84 });
    const leafGreenMat = new THREE.MeshStandardMaterial({ color: 0x3f6132, roughness: 0.62, side: THREE.DoubleSide });
    const leafVarMat = new THREE.MeshStandardMaterial({ color: 0x5c7742, roughness: 0.58, side: THREE.DoubleSide });

    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(18.5, 16, 3.6, 16), saucerMat);
    saucer.rotation.x = Math.PI / 2;
    saucer.position.set(0, 0, 1.8);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 12.2, 26, 16), potMat);
    pot.rotation.x = Math.PI / 2;
    pot.position.set(0, 0, 15.5);
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 14.5, 1.5, 14), soilMat);
    soil.rotation.x = Math.PI / 2;
    soil.position.set(0, 0, 27.5);
    plantGrp.add(saucer, pot, soil);

    const addLeafBurst = (bx, by, bz, count, lenMin, lenMax) => {
      for (let i = 0; i < count; i++) {
        const az = (i / count) * Math.PI * 2 + (bz * 0.13);
        const len = lenMin + ((i * 19) % 10) / 10 * (lenMax - lenMin);
        const pitch = 0.25 + ((i * 7) % 10) / 10 * 0.85;
        const lGrp = new THREE.Group();
        lGrp.position.set(bx, by, bz);
        lGrp.rotation.z = az;
        const blade = new THREE.Mesh(new THREE.PlaneGeometry(2.6, len), i % 3 === 0 ? leafVarMat : leafGreenMat);
        blade.rotation.x = Math.PI / 2 - pitch;
        blade.position.set(0, Math.cos(pitch) * (len / 2), Math.sin(pitch) * (len / 2));
        lGrp.add(blade);
        plantGrp.add(lGrp);
      }
    };
    // 細い幹2本 + 下段・上段の細長い葉の束
    const stem1 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 102, 8), stemMat);
    stem1.rotation.x = Math.PI / 2;
    stem1.rotation.z = 0.05;
    stem1.position.set(-4, -2, 76);
    const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.9, 86, 8), stemMat);
    stem2.rotation.x = Math.PI / 2;
    stem2.rotation.z = -0.06;
    stem2.position.set(4, 2, 68);
    plantGrp.add(stem1, stem2);
    addLeafBurst(0, 0, 30, 16, 28, 46);
    addLeafBurst(-5, -2, 124, 22, 34, 58);
    addLeafBurst(5, 2, 108, 18, 30, 50);

    world.add(plantGrp);
    addSolid(2182, 2284, 58, 252, W_Z0, W_Z0 + 170);
  }

  // 更衣室共通マテリアル＆ヘルパー (添付2枚目・3枚目再現: クリーム色ロッカー8連 / コーナー個室シャワー / 2ボウル洗面台＋グレー木目アクセント壁 / 東側貫通透明窓)
  const creamLockerMat = new THREE.MeshStandardMaterial({ color: 0xf0ebe0, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide });
  const lockerSeamMat = new THREE.MeshStandardMaterial({ color: 0xcbc4b8, roughness: 0.58 });
  const showerDoorWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f3, roughness: 0.35, metalness: 0.08, side: THREE.DoubleSide });
  const showerTileMat = new THREE.MeshStandardMaterial({ color: 0xeef1f3, roughness: 0.32, metalness: 0.04, side: THREE.DoubleSide });
  const vanityMarbleMat = new THREE.MeshStandardMaterial({ color: 0x3a332d, roughness: 0.20, metalness: 0.12, side: THREE.DoubleSide });
  const vanityDarkCabMat = new THREE.MeshStandardMaterial({ color: 0x333538, roughness: 0.42, metalness: 0.08, side: THREE.DoubleSide });
  const vanityWhiteCabMat = new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.22, metalness: 0.06, side: THREE.DoubleSide });
  const sinkPorcelainMat = new THREE.MeshStandardMaterial({ color: 0xf8f9f9, roughness: 0.16, metalness: 0.05, side: THREE.DoubleSide });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xc8d2d8, roughness: 0.08, metalness: 0.92, side: THREE.DoubleSide });

  // グレー縦木目アクセント壁 (写真2・3枚目の洗面背面パネル)
  const grayWoodWallTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b8c89';
    ctx.fillRect(0, 0, 256, 512);
    for (let x = 0; x < 256; x += 3) {
      const v = Math.sin(x * 0.18) * 0.5 + Math.cos(x * 0.47) * 0.5;
      ctx.fillStyle = v > 0 ? 'rgba(220,222,218,0.16)' : 'rgba(65,67,64,0.18)';
      ctx.fillRect(x, 0, 2.2, 512);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 1);
    return t;
  })();
  const grayWoodWallMat = new THREE.MeshStandardMaterial({ map: grayWoodWallTex, roughness: 0.68, metalness: 0.04, side: THREE.DoubleSide });

  // 東側貫通窓の室内側白壁＋濃茶木目窓枠 (x=2286、ガラス本体は main.js 側のクリアガラスで外側と直結)
  const addEastRoomWindowWall = (yMin, yMax, winCy) => {
    const winW = 240, winZ0 = 1595, winZ1 = 1895, winH = winZ1 - winZ0, winCz = (winZ0 + winZ1) / 2;
    const wy0 = winCy - winW / 2, wy1 = winCy + winW / 2;
    const wx = 2286;
    if (wy0 > yMin + 1) addBox(10, wy0 - yMin, H, wx, (yMin + wy0) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    if (yMax > wy1 + 1) addBox(10, yMax - wy1, H, wx, (wy1 + yMax) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addBox(10, winW, winZ0 - Z0, wx, winCy, (Z0 + winZ0) / 2, whiteWallMat);
    addBox(10, winW, Z_TOP - winZ1, wx, winCy, (winZ1 + Z_TOP) / 2, whiteWallMat);
    // 濃茶木目の室内窓枠 (写真2枚目再現)
    addBox(16, winW + 12, 8, wx - 1, winCy, winZ0 - 2, darkWoodMat);
    addBox(16, winW + 12, 8, wx - 1, winCy, winZ1 + 2, darkWoodMat);
    addBox(16, 8, winH + 8, wx - 1, wy0 - 2, winCz, darkWoodMat);
    addBox(16, 8, winH + 8, wx - 1, wy1 + 2, winCz, darkWoodMat);
  };

  // クリーム色ロッカー8連ヘルパー (facingSign: +1 = +Y南向き / -1 = -Y北向き)
  const addCreamLockers = (startX, wallY, facingSign, count = 8) => {
    const lw = 78, gap = 2, ld = 72, lh = 286;
    const cy = wallY + facingSign * (ld / 2 + 2);
    const faceY = wallY + facingSign * (ld + 2.6);
    for (let i = 0; i < count; i++) {
      const lx = startX + i * (lw + gap) + lw / 2;
      addBox(lw, ld, lh, lx, cy, Z0 + lh / 2, creamLockerMat);
      // 扉溝・通気ルーバー・シルバー取手
      addBox(lw - 6, 1.2, lh - 8, lx, faceY - facingSign * 0.4, Z0 + lh / 2, lockerSeamMat);
      addBox(lw - 10, 1.6, lh - 12, lx, faceY, Z0 + lh / 2, creamLockerMat);
      addBox(4.2, 3.2, 22, lx - lw * 0.30, faceY + facingSign * 1.4, Z0 + 154, chromeMat);
      for (const lz of [Z0 + 258, Z0 + 250, Z0 + 36, Z0 + 28]) {
        addBox(38, 1.6, 2.4, lx, faceY + facingSign * 0.6, lz, lockerSeamMat);
      }
    }
    const endX = startX + count * (lw + gap);
    const yMin = Math.min(wallY, wallY + facingSign * (ld + 4));
    const yMax = Math.max(wallY, wallY + facingSign * (ld + 4));
    addSolid(startX - 2, endX + 2, yMin, yMax, Z0, Z0 + lh + 6);
  };

  // コーナー個室シャワールーム (写真2枚目右奥再現: 白壁仕切り＋濃茶枠の白折れ戸＋内部シャワー設備)
  // doorY = 開口面のY座標、facingSign = 部屋中央方向 (+1 or -1)
  const addCornerShowerRoom = (x0, x1, doorY, backY) => {
    const sw = x1 - x0;
    const scx = (x0 + x1) / 2;
    const sd = Math.abs(backY - doorY);
    const scy = (doorY + backY) / 2;
    const dir = Math.sign(doorY - backY); // 部屋側向き (-1 or +1)
    const doorW = 112, doorH = 318;
    const dCx = x1 - 76; // 窓寄り(東寄り)にシャワー入口折れ戸を配置 (写真2枚目準拠)
    const dX0 = dCx - doorW / 2, dX1 = dCx + doorW / 2;

    // 内部タイル床・天井ライト・シャワーバー・シャワーヘッド・水栓
    addBox(sw - 12, sd - 12, 8, scx, scy, Z0 + 6, showerTileMat);
    addBox(sw - 20, sd - 20, 4, scx, scy, Z_TOP - 10, cloudWhiteMat);
    addDownlight(scx, scy, Z_TOP - 13, 12);
    addBox(5, 5, 145, scx - 24, backY + dir * 12, Z0 + 210, chromeMat);
    addBox(16, 22, 10, scx - 24, backY + dir * 24, Z0 + 282, chromeMat);
    addBox(28, 10, 14, scx - 24, backY + dir * 12, Z0 + 148, chromeMat);

    // 西側仕切り白壁 (x=x0)
    addBox(14, sd, H, x0 + 7, scy, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(x0, x0 + 16, Math.min(doorY, backY), Math.max(doorY, backY));
    // 正面壁 (y=doorY): 西袖壁・東袖壁・上部垂れ壁
    if (dX0 > x0 + 14) {
      addBox(dX0 - (x0 + 14), 14, H, (x0 + 14 + dX0) / 2, doorY, (Z0 + Z_TOP) / 2, whiteWallMat);
      addSolid(x0, dX0, doorY - 8, doorY + 8);
    }
    if (x1 > dX1 + 2) {
      addBox(x1 - dX1, 14, H, (dX1 + x1) / 2, doorY, (Z0 + Z_TOP) / 2, whiteWallMat);
      addSolid(dX1, x1, doorY - 8, doorY + 8);
    }
    addBox(doorW, 14, Z_TOP - (Z0 + doorH), dCx, doorY, (Z0 + doorH + Z_TOP) / 2, whiteWallMat);

    // 濃茶木目枠＋白い浴室折れ戸 (開閉可能)
    addBox(8, 18, doorH, dX0 - 4, doorY, Z0 + doorH / 2, darkWoodMat);
    addBox(8, 18, doorH, dX1 + 4, doorY, Z0 + doorH / 2, darkWoodMat);
    addBox(doorW + 16, 18, 8, dCx, doorY, Z0 + doorH + 4, darkWoodMat);
    addHingedDoor(dX0, doorY, doorW, doorH, Z0, 'x', -dir, showerDoorWhiteMat);
  };

  // 2ボウル洗面化粧台 + グレー縦木目アクセント壁 + ミラーキャビネット (写真2枚目・3枚目再現)
  const addVanityStation = (cx, wallY, facingSign, isWomen) => {
    const vw = 340, vd = 84, vh = 122;
    const cy = wallY + facingSign * (vd / 2 + 2);
    const cabMat = isWomen ? vanityWhiteCabMat : vanityDarkCabMat;

    // 背面グレー縦木目アクセント壁
    addBox(vw + 160, 4, H - 10, cx, wallY + facingSign * 2.5, (Z0 + Z_TOP) / 2, grayWoodWallMat);
    // キャビネット本体 + 4枚扉縦スリット + 濃い大理石調カウンター天板
    addBox(vw, vd - 4, vh - 8, cx, cy, Z0 + (vh - 8) / 2, cabMat);
    addBox(vw + 4, vd, 8, cx, cy, Z0 + vh - 4, vanityMarbleMat);
    for (const sx of [-vw * 0.25, 0, vw * 0.25]) {
      addBox(1.8, 1.5, vh - 16, cx + sx, wallY + facingSign * (vd + 0.5), Z0 + (vh - 8) / 2, lockerSeamMat);
    }
    // 埋め込み白楕円ボウル 2個 + クローム水栓
    for (const ox of [-86, 86]) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(34, 24, 6, 20), sinkPorcelainMat);
      bowl.rotation.x = Math.PI / 2;
      bowl.scale.set(1.12, 0.82, 1);
      bowl.position.set(cx + ox, cy + facingSign * 4, Z0 + vh - 1.5);
      world.add(bowl);
      addBox(5, 5, 22, cx + ox, wallY + facingSign * 14, Z0 + vh + 11, chromeMat);
      addBox(5, 22, 4, cx + ox, wallY + facingSign * 22, Z0 + vh + 21, chromeMat);
    }
    // 上部ミラーキャビネット (白ボックス＋鏡面)
    const mirW = 280, mirH = 152, mirZ = Z0 + vh + 118;
    addBox(mirW, 20, mirH, cx, wallY + facingSign * 12, mirZ, isWomen ? vanityWhiteCabMat : vanityDarkCabMat);
    addBox(mirW - 6, 2.5, mirH - 6, cx, wallY + facingSign * 22.8, mirZ, mirrorGlassMat);
    // 衝突判定
    const yMin = Math.min(wallY, wallY + facingSign * (vd + 4));
    const yMax = Math.max(wallY, wallY + facingSign * (vd + 4));
    addSolid(cx - vw / 2 - 2, cx + vw / 2 + 2, yMin, yMax, Z0, Z0 + vh + 10);
  };

  // --- 女更衣室・シャワールーム (x: 820..2290, y: 790..1388 / 写真3枚目再現: 正面=西入口、左壁=南壁にクリーム色ロッカー8連、手前左奥=南東角シャワー室、右壁=北壁に白2ボウル洗面台、東窓は外へ貫通) ---
  addBox(eastDepth, 598, 4, eastMidX, 1089, Z0 + 2, coralFloorMat);
  addBox(eastDepth, 598, 10, eastMidX, 1089, Z_TOP - 5, cloudWhiteMat);
  addBox(eastDepth - 10, 12, H, eastMidX, 1384, (Z0 + Z_TOP) / 2, whiteWallMat);
  addSolid(eastFrontX, 2290, 1378, 1400);
  for (const [lx, ly] of [[1120, 1090], [1620, 1090], [2020, 1040]]) addDownlight(lx, ly, Z_TOP - 11, 13);
  addEastRoomWindowWall(790, 1384, 1060);
  addCreamLockers(910, 1378, -1, 8);
  addCornerShowerRoom(2030, 2282, 1225, 1378);
  addVanityStation(1260, 799, 1, true);

  // --- 男更衣室・シャワールーム (x: 820..2290, y: -550..50 / 写真2枚目再現: 後ろ=西入口、左壁=北壁手前からクリーム色ロッカー8連、右奥=南東角シャワー室、右壁=南壁に濃茶2ボウル洗面台、東窓は外へ貫通) ---
  addBox(eastDepth, 600, 4, eastMidX, -250, Z0 + 2, streamFloorMat);
  addBox(eastDepth, 600, 10, eastMidX, -250, Z_TOP - 5, cloudWhiteMat);
  addBox(eastDepth - 10, 12, H, eastMidX, -544, (Z0 + Z_TOP) / 2, whiteWallMat);
  for (const [lx, ly] of [[1120, -250], [1620, -250], [2020, -260]]) addDownlight(lx, ly, Z_TOP - 11, 13);
  addEastRoomWindowWall(-544, 50, -240);
  addCreamLockers(910, -538, 1, 8);
  addCornerShowerRoom(2030, 2282, -105, 42);
  addVanityStation(1460, 41, -1, false);

  // =========================================================================
  // 3) ラウンジ象徴: 曲線大理石バーカウンター + 縦格子 + スツール6脚 (約2倍サイズ・椅子内向き修正)
  // =========================================================================
  const barCx = -1510, barCy = 55, barTopZ = Z0 + 184;
  const barOuterR = 445, barInnerR = 305;
  const barShape = new THREE.Shape();
  // 北側(-Y=キッチン側)を開放し、南〜東〜西を囲むU字曲線カウンター
  barShape.absarc(0, 0, barOuterR, -Math.PI * 0.22, Math.PI * 1.22, false);
  barShape.absarc(0, 0, barInnerR, Math.PI * 1.22, -Math.PI * 0.22, true);
  barShape.closePath();
  const barTop = new THREE.Mesh(
    new THREE.ExtrudeGeometry(barShape, { depth: 18, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 2 }),
    marbleBarMat
  );
  barTop.position.set(barCx, barCy, barTopZ - 18);
  world.add(barTop);
  // 縦ネイビー格子リブ
  const barSlatCount = 64;
  for (let i = 0; i < barSlatCount; i++) {
    const a = -Math.PI * 0.20 + (i / (barSlatCount - 1)) * (Math.PI * 1.40);
    const r = (barOuterR + barInnerR) / 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 168, 8), navySlatMat);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(barCx + Math.cos(a) * r, barCy + Math.sin(a) * r, Z0 + 84);
    world.add(pole);
  }
  // 内側円形テーブル
  const innerTbl = new THREE.Mesh(new THREE.CylinderGeometry(190, 190, 16, 32), marbleBarMat);
  innerTbl.rotation.x = Math.PI / 2;
  innerTbl.position.set(barCx, barCy - 25, barTopZ - 20);
  world.add(innerTbl);
  const innerPed = new THREE.Mesh(new THREE.CylinderGeometry(44, 58, 158, 16), navySlatMat);
  innerPed.rotation.x = Math.PI / 2;
  innerPed.position.set(barCx, barCy - 25, Z0 + 79);
  world.add(innerPed);
  // バーカウンター当たり判定 (キッチンとの北側通路を確保)
  solids.push({ cx: barCx, cy: barCy + 95, hw: 440, hh: 350, a: 0, z0: Z0, z1: barTopZ + 10, open: false });

  // バースツール 6脚 (南側・東側・西側の曲線外周に配置、カウンター向きに正立)
  const makeBarStool = (sx, sy, rotZ) => {
    const grp = new THREE.Group();
    grp.position.set(sx, sy, Z0);
    grp.rotation.z = rotZ;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(52, 58, 8, 20), chromeMat);
    base.rotation.x = Math.PI / 2; base.position.z = 4;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 128, 10), chromeMat);
    stem.rotation.x = Math.PI / 2; stem.position.z = 68;
    const foot = new THREE.Mesh(new THREE.TorusGeometry(32, 4, 8, 16), chromeMat);
    foot.position.z = 50;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(96, 88, 14), blackLeatherMat);
    seat.position.z = 132;
    const back = new THREE.Mesh(new THREE.BoxGeometry(92, 14, 70), blackLeatherMat);
    back.position.set(0, -39, 172);
    grp.add(base, stem, foot, seat, back);
    world.add(grp);
  };
  for (const ang of [-Math.PI * 0.04, Math.PI * 0.14, Math.PI * 0.34, Math.PI * 0.56, Math.PI * 0.76, Math.PI * 0.96]) {
    makeBarStool(barCx + Math.cos(ang) * 510, barCy + Math.sin(ang) * 510, ang + Math.PI / 2);
  }
  // カウンター上のミニ観葉植物 (14_b1c8c2a6)
  for (const [px, py, pz] of [[barCx - 280, barCy + 250, barTopZ], [barCx - 16, barCy - 25, barTopZ - 6]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(18, 15, 28, 12), darkWoodMat);
    pot.rotation.x = Math.PI / 2; pot.position.set(px, py, pz + 14);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(28, 10, 10), new THREE.MeshStandardMaterial({ color: 0x3b7a2a, roughness: 0.75 }));
    leaf.position.set(px, py, pz + 44);
    world.add(pot, leaf);
  }

  // =========================================================================
  // 4) キッチン・バックバー壁 (y=-540, x:-2150..-880) + 階段扉横TV + コーヒー棚 + EV赤枠
  // =========================================================================
  // 階段東ドア枠の濃い木目トリム (左/+Y側 y:330..493 へ移設)
  addBox(6, 10, 314, -2873, 325, Z0 + 157, darkWoodMat);
  addBox(6, 10, 314, -2873, 498, Z0 + 157, darkWoodMat);
  addBox(6, 182, 10, -2873, 411.5, Z0 + 312, darkWoodMat);

  // 階段扉右側の広い白壁 (x=-2876, y:-175..325) に 1.5倍サイズ壁掛け大型TV (初代制作ゲーム gd.games サイネージ) + Nintendo Switchガラス棚
  const tv5Y = 18, tv5Z = Z0 + 305;
  addBox(12, 252, 153, -2870, tv5Y, tv5Z, blackMetalMat);
  addBox(8, 236, 136, -2866, tv5Y, tv5Z, new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.14, metalness: 0.35 }));
  const GAME5F_URL = 'https://gd.games/games/909963aa-f4ad-418b-89a7-f2ba975eaac7';
  const GAME5F_EMBED_URL = 'https://gd.games/games/909963aa-f4ad-418b-89a7-f2ba975eaac7/x-player';
  const gameTvCv = document.createElement('canvas');
  gameTvCv.width = 1280;
  gameTvCv.height = 720;
  const gameTvCtx = gameTvCv.getContext('2d');
  const gameTvTex = new THREE.CanvasTexture(gameTvCv);
  gameTvTex.colorSpace = THREE.SRGBColorSpace;
  const gameTvCanvasMat = new THREE.MeshStandardMaterial({
    map: gameTvTex,
    emissive: 0xffffff,
    emissiveMap: gameTvTex,
    emissiveIntensity: 0.78,
    roughness: 0.16,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const tv5ScreenW = 231, tv5ScreenH = 132;
  const gameTvScreen = new THREE.Mesh(new THREE.PlaneGeometry(tv5ScreenW, tv5ScreenH), gameTvCanvasMat);
  gameTvScreen.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
  gameTvScreen.position.set(-2859.6, tv5Y, tv5Z);
  gameTvScreen.userData.f5GameSignage = true;
  world.add(gameTvScreen);
  pickables.push(gameTvScreen);

  // 実ゲーム「アルティメットキングダム (ULTIMATE KingdoM)」のタイトル・スタート待機画面を3Dサイネージへ描画
  const drawGameTvTitleStandby = (img = null) => {
    const q = gameTvCtx, cw = gameTvCv.width, ch = gameTvCv.height;
    q.fillStyle = '#05060a';
    q.fillRect(0, 0, cw, ch);
    if (img && img.naturalWidth > 0) {
      q.drawImage(img, 0, 0, cw, ch);
    } else {
      const bg = q.createLinearGradient(0, 0, 0, ch);
      bg.addColorStop(0, '#2c1824');
      bg.addColorStop(0.55, '#6b3e1f');
      bg.addColorStop(1, '#120d16');
      q.fillStyle = bg;
      q.fillRect(cw * 0.34, 0, cw * 0.32, ch);
      q.fillStyle = '#f8fafc';
      q.textAlign = 'center';
      q.font = 'bold 46px serif';
      q.fillText('ULTIMATE KingdoM', cw / 2, ch * 0.36);
      q.font = 'bold 26px "Hiragino Sans","Yu Gothic",sans-serif';
      q.fillText('アルティメットキングダム', cw / 2, ch * 0.43);
      q.fillStyle = '#fde68a';
      q.font = 'bold 30px serif';
      q.fillText('▶ Start', cw / 2, ch * 0.78);
    }
    gameTvTex.needsUpdate = true;
  };
  drawGameTvTitleStandby(null);
  if (typeof Image !== 'undefined') {
    const titleImg = new Image();
    titleImg.crossOrigin = 'anonymous';
    let triedPublicTitle = false;
    titleImg.onload = () => drawGameTvTitleStandby(titleImg);
    titleImg.onerror = () => {
      if (!triedPublicTitle) {
        triedPublicTitle = true;
        titleImg.src = 'public/assets/signage_5f/ultimate_kingdom_title.jpg';
      }
    };
    titleImg.src = 'assets/signage_5f/ultimate_kingdom_title.jpg';
  }

  // 4頂点スクリーン座標 -> CSS matrix3d 射影変換 (サイネージ上へ直接 iframe をインサート表示)
  const computeMatrix3d = (w, h, p0, p1, p2, p3) => {
    const src = [[0, 0], [w, 0], [0, h], [w, h]];
    const dst = [p0, p1, p2, p3];
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxR = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[maxR][i])) maxR = r;
      [A[i], A[maxR]] = [A[maxR], A[i]];
      [b[i], b[maxR]] = [b[maxR], b[i]];
      const piv = A[i][i];
      if (Math.abs(piv) < 1e-12) return null;
      for (let r = i + 1; r < n; r++) {
        const f = A[r][i] / piv;
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    const sol = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let c = i + 1; c < n; c++) s -= A[i][c] * sol[c];
      sol[i] = s / A[i][i];
    }
    const [a, b1, c, d, e, f, g1, h1] = sol;
    return `matrix3d(${a},${d},0,${g1},${b1},${e},0,${h1},0,0,1,0,${c},${f},0,1)`;
  };

  // 5F ゲームサイネージのインサート起動コントローラ (タップで 3D サイネージ画面上にそのままゲームを埋め込み起動)
  const gameTvCornersGD = [
    new THREE.Vector3(-2859.6, tv5Y + tv5ScreenW / 2, tv5Z + tv5ScreenH / 2), // Top-Left
    new THREE.Vector3(-2859.6, tv5Y - tv5ScreenW / 2, tv5Z + tv5ScreenH / 2), // Top-Right
    new THREE.Vector3(-2859.6, tv5Y + tv5ScreenW / 2, tv5Z - tv5ScreenH / 2), // Bottom-Left
    new THREE.Vector3(-2859.6, tv5Y - tv5ScreenW / 2, tv5Z - tv5ScreenH / 2), // Bottom-Right
  ];
  const gameTvTmpW = new THREE.Vector3();
  const gameTvTmpC = new THREE.Vector3();
  const GAME_VW = 960, GAME_VH = 540;
  let gameInsert = null;
  const ensureGameInsert = () => {
    if (gameInsert || typeof document === 'undefined') return gameInsert;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:22;pointer-events:none;display:none;overflow:hidden;';

    const frameBox = document.createElement('div');
    frameBox.style.cssText = `position:absolute;left:0;top:0;width:${GAME_VW}px;height:${GAME_VH}px;transform-origin:0 0;background:#05060a;pointer-events:auto;box-shadow:0 0 24px rgba(0,0,0,0.6);border:2px solid rgba(250,204,21,0.55);overflow:hidden;`;
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:100%;height:100%;border:none;display:block;background:#05060a;';
    iframe.setAttribute('allow', 'fullscreen; gamepad; autoplay; clipboard-read; clipboard-write');
    iframe.setAttribute('allowfullscreen', 'true');
    frameBox.appendChild(iframe);

    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:25;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(11,18,32,0.92);border:1px solid rgba(250,204,21,0.45);box-shadow:0 10px 30px rgba(0,0,0,0.55);pointer-events:auto;color:#f8fafc;font:700 13px system-ui,-apple-system,sans-serif;flex-wrap:wrap;justify-content:center;max-width:94vw;';
    const lbl = document.createElement('span');
    lbl.textContent = '🎮 アルティメットキングダム（サイネージ上で起動中）';
    lbl.style.color = '#fde68a';
    const mkBtn = (text, bg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = `cursor:pointer;border:none;border-radius:999px;padding:6px 12px;font:700 12px system-ui,sans-serif;color:#fff;background:${bg};`;
      return b;
    };
    const expandBtn = mkBtn('拡大表示', '#2563eb');
    const openTabBtn = mkBtn('別タブで開く ↗', '#0284c7');
    const closeBtn = mkBtn('終了 (Esc)', '#475569');
    bar.append(lbl, expandBtn, openTabBtn, closeBtn);
    host.append(frameBox, bar);
    document.body.appendChild(host);

    const state = {
      active: false,
      expanded: false,
      host,
      frameBox,
      iframe,
      applyExpandedStyle() {
        if (state.expanded) {
          host.style.background = 'rgba(6,10,20,0.82)';
          host.style.pointerEvents = 'auto';
          frameBox.style.left = '50%';
          frameBox.style.top = '48%';
          frameBox.style.width = 'min(960px,94vw)';
          frameBox.style.height = 'min(580px,78vh)';
          frameBox.style.transform = 'translate(-50%,-50%)';
          frameBox.style.borderRadius = '12px';
          frameBox.style.visibility = 'visible';
          expandBtn.textContent = 'サイネージ表示へ戻す';
        } else {
          host.style.background = 'transparent';
          host.style.pointerEvents = 'none';
          frameBox.style.left = '0';
          frameBox.style.top = '0';
          frameBox.style.width = `${GAME_VW}px`;
          frameBox.style.height = `${GAME_VH}px`;
          frameBox.style.borderRadius = '0';
          expandBtn.textContent = '拡大表示';
        }
      },
      start() {
        try { document.exitPointerLock?.(); } catch {}
        if (!state.active) {
          iframe.src = GAME5F_EMBED_URL;
          state.active = true;
        }
        state.expanded = false;
        state.applyExpandedStyle();
        host.style.display = 'block';
      },
      stop() {
        state.active = false;
        state.expanded = false;
        host.style.display = 'none';
        iframe.src = 'about:blank';
      },
      updateProjection(camera) {
        if (!state.active || state.expanded || !camera) return;
        world.updateMatrixWorld();
        const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
        // カメラが 5F TV の正面(+X側)かつ 14m 以内にいるか判定
        const camDist = Math.hypot(camera.position.x - (-28.596), camera.position.z - (tv5Y / 100), camera.position.y - (tv5Z / 100));
        if (camera.position.x <= -28.55 || camDist > 14) {
          frameBox.style.visibility = 'hidden';
          return;
        }
        const pts = [];
        for (let i = 0; i < 4; i++) {
          gameTvTmpW.copy(gameTvCornersGD[i]).applyMatrix4(world.matrixWorld);
          gameTvTmpC.copy(gameTvTmpW).applyMatrix4(camera.matrixWorldInverse);
          if (gameTvTmpC.z >= -0.05) {
            frameBox.style.visibility = 'hidden';
            return;
          }
          gameTvTmpW.project(camera);
          pts.push([(gameTvTmpW.x * 0.5 + 0.5) * vw, (-gameTvTmpW.y * 0.5 + 0.5) * vh]);
        }
        const m3d = computeMatrix3d(GAME_VW, GAME_VH, pts[0], pts[1], pts[2], pts[3]);
        if (!m3d) {
          frameBox.style.visibility = 'hidden';
          return;
        }
        frameBox.style.visibility = 'visible';
        frameBox.style.transform = m3d;
      },
    };
    expandBtn.onclick = () => { state.expanded = !state.expanded; state.applyExpandedStyle(); };
    openTabBtn.onclick = () => window.open(GAME5F_URL, '_blank', 'noopener');
    closeBtn.onclick = () => state.stop();
    host.addEventListener('click', (e) => { if (state.expanded && e.target === host) state.stop(); });
    gameInsert = state;
    return gameInsert;
  };
  const openGameModal = () => { ensureGameInsert()?.start(); };
  const closeGameModal = () => { if (gameInsert) gameInsert.stop(); };
  const isGameModalOpen = () => !!(gameInsert && gameInsert.active);
  // ガラス棚 & Switch本体(赤青ジョイコン) — 拡大TV直下へ中央合わせ
  addBox(24, 62, 3, -2862, tv5Y, Z0 + 206, glassMat);
  addBox(8, 22, 14, -2862, tv5Y, Z0 + 214, blackMetalMat);
  addBox(8, 5, 14, -2862, tv5Y - 13, Z0 + 214, new THREE.MeshStandardMaterial({ color: 0xe53935, roughness: 0.4 }));
  addBox(8, 5, 14, -2862, tv5Y + 13, Z0 + 214, new THREE.MeshStandardMaterial({ color: 0x1e88e5, roughness: 0.4 }));

  // トイレ東壁面 (x=-2325, y:-550..-175 の +X 側: x=-2288, y=-365) に木製カップボード & 赤いコーヒーメーカー (screenshot_1_88aea44d 青矢印)
  addBox(68, 160, 132, -2290, -365, Z0 + 66, darkWoodMat);
  addBox(72, 164, 6, -2290, -365, Z0 + 135, darkWoodMat);
  addBox(54, 156, 78, -2296, -365, Z0 + 245, darkWoodMat);
  addBox(4, 144, 62, -2268, -365, Z0 + 245, glassMat);
  // 縦黒スチール支柱
  for (const sy of [-439, -291]) {
    addBox(62, 5, 160, -2290, sy, Z0 + 205, blackMetalMat);
  }
  // 赤いエスプレッソマシン
  addBox(30, 26, 38, -2286, -345, Z0 + 157, new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.3, metalness: 0.25 }));
  addSolid(-2325, -2252, -448, -282, Z0, Z0 + 285);

  // キッチン背面光沢白壁 (y=-536, x:-2330..-612: トイレ東壁〜エレベーター横収納まで隙間なく接続)
  addBox(1718, 12, H, -1471, -536, (Z0 + Z_TOP) / 2, glossyWhiteMat);
  // 下部収納カウンター + シンク (奥行き1.5倍: 108→162, 天板112→168, レンジフード92→138)
  addBox(980, 162, 138, -1460, -449, Z0 + 69, darkWoodMat);
  addBox(984, 168, 10, -1460, -448, Z0 + 142, new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.22, metalness: 0.6 }));
  // ダブル蛇口
  for (const fx of [-1360, -1310]) {
    const faucet = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 46, 8), chromeMat);
    faucet.rotation.x = Math.PI / 2; faucet.position.set(fx, -480, Z0 + 168);
    world.add(faucet);
  }
  // ステンレス レンジフード
  addBox(135, 138, 230, -1780, -459, Z_TOP - 115, chromeMat);
  // ボトル吊り棚 (14_b1c8c2a6 右端)
  addBox(290, 44, 105, -1330, -504, Z0 + 275, darkWoodMat);
  const btlColors = [0xd32f2f, 0x2e7d32, 0xfbc02d, 0x1976d2, 0xff8f00, 0x6a1b9a, 0xc0ca33];
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 42, 10), new THREE.MeshStandardMaterial({ color: btlColors[i], roughness: 0.18, metalness: 0.15 }));
    b.rotation.x = Math.PI / 2;
    b.position.set(-1445 + i * 38, -502, Z0 + 298);
    world.add(b);
  }
  addSolid(-1960, -960, -540, -362, Z0, Z0 + 270);

  // =========================================================================
  // 4.5) エレベーター横 洗濯機・冷蔵庫収納クローゼット (10_f32e14ed 再現: 片方ずつ開く2枚引き違い木目スライドドア)
  //      + エレベーター奥へ伸びる白壁・左折通路・エレベーター右隣側収納スペース(2Fショールームと同じ木目扉)
  // =========================================================================
  {
    const clX0 = -785;          // 木目スライド扉の前面ライン (-X向き)
    const clX1 = -616;          // 背面壁 (エレベーター昇降路西壁 x=-612 に密着)
    const clYN = -536;          // 北側壁 (キッチン背面壁と接続)
    const clYS = 16;            // 南側「白かべ」中心 (厚み18 → 前面 y=+25 でエレベーター枠 y=+29・呼出盤 y=+27.2 と面一)
    const clFrontY = clYS + 9;  // +25 (廊下・ラウンジ側の壁表面)
    const doorY0 = -415;        // 左端 (-Y)
    const doorY1 = -85;         // 右端 (+Y)
    const doorW = doorY1 - doorY0; // 330
    const doorMidY = (doorY0 + doorY1) / 2; // -250
    const doorH = 362;          // エレベーター天井・赤枠天端までの高さ (z: 1510..1872)
    const doorTopZ = Z0 + doorH;

    const evWallEndX = 540;     // エレベーター奥へさらに伸ばした白壁終端 (screenshot_1_e195a685 赤線: 左折通路 x:540..820 を確保)
    // 1) 南側「白かべ」: 収納手前角 (x=-792) 〜 エレベーター枠左端 (x=-489) まで天井まで一面フラット白壁
    addBox(-489 - (-792), 18, H, (-792 + -489) / 2, clYS, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(-792, -489, clYS - 10, clFrontY, Z0, Z_TOP);
    // エレベーター枠上部の白垂れ壁 (z:1893..Z_TOP、奥行き y:-54..+25 で隙間を完全封鎖) & 東側白壁 (x:-261..+540)
    addBox(228, 79, Z_TOP - (Z0 + 383), -375, -14.5, (Z0 + 383 + Z_TOP) / 2, whiteWallMat);
    addBox(evWallEndX - (-261), 18, H, (-261 + evWallEndX) / 2, clYS, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(-261, evWallEndX, clYS - 10, clFrontY, Z0, Z_TOP);

    // 2) 洗濯機・冷蔵庫収納の背面・側面・上部垂れ壁・内部天井 (白壁で完全密閉)
    addBox(14, clFrontY - clYN, H, clX1, (clYN + clFrontY) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(clX1 - 8, clX1 + 8, clYN, clFrontY, Z0, Z_TOP);
    addBox(18, doorY0 - clYN, H, clX0, (clYN + doorY0) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(clX0 - 10, clX0 + 10, clYN, doorY0, Z0, Z_TOP);
    addBox(18, clFrontY - doorY1, H, clX0, (doorY1 + clFrontY) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(clX0 - 10, clX0 + 10, doorY1, clFrontY, Z0, Z_TOP);
    addBox(18, doorW, Z_TOP - doorTopZ, clX0, doorMidY, (doorTopZ + Z_TOP) / 2, whiteWallMat);
    addBox(clX1 - clX0, clFrontY - clYN, 8, (clX0 + clX1) / 2, (clYN + clFrontY) / 2, doorTopZ + 4, whiteWallMat);

    // 3) 2枚引き違いスライド式木目ドア (両方同時には開かず、左または右を片方ずつスライド開閉!)
    // 外枠 (濃い茶色枠 + 上下スライドレール)
    addBox(22, 10, doorH + 10, clX0, doorY0 - 5, Z0 + (doorH + 10) / 2, darkWoodMat);
    addBox(22, 10, doorH + 10, clX0, doorY1 + 5, Z0 + (doorH + 10) / 2, darkWoodMat);
    addBox(22, doorW + 20, 10, clX0, doorMidY, doorTopZ + 5, darkWoodMat);
    addBox(18, doorW, 3, clX0, doorMidY, Z0 + 1.5, doorBotTrimMat);
    addBox(18, doorW, 4, clX0, doorMidY, doorTopZ - 2, doorBotTrimMat);

    const leafW = doorW / 2 + 6; // 171 (中央で少し重なり閉時に隙間ゼロ)
    const leafH = doorH - 6;
    const baseYL = doorY0 + leafW / 2; // 左側(洗濯機側)閉位置
    const baseYR = doorY1 - leafW / 2; // 右側(冷蔵庫側)閉位置
    const slideDist = doorW - leafW;   // 159 (片側を完全にもう片側へスライド)

    const solidL = addSolid(clX0 - 12, clX0 + 12, doorY0, doorMidY, Z0, doorTopZ);
    const solidR = addSolid(clX0 - 12, clX0 + 12, doorMidY, doorY1, Z0, doorTopZ);

    const grpL = new THREE.Group();
    grpL.position.set(clX0 + 4.5, baseYL, Z0 + 3 + leafH / 2); // 奥レール
    const panelL = new THREE.Mesh(new THREE.BoxGeometry(7, leafW, leafH), showroomWoodMat);
    const pullL = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 42), chromeMat);
    pullL.position.set(-1.5, -leafW / 2 + 14, -leafH * 0.06);
    grpL.add(panelL, pullL);
    world.add(grpL);

    const grpR = new THREE.Group();
    grpR.position.set(clX0 - 4.5, baseYR, Z0 + 3 + leafH / 2); // 手前レール
    const panelR = new THREE.Mesh(new THREE.BoxGeometry(7, leafW, leafH), showroomWoodMat);
    const pullR = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 42), chromeMat);
    pullR.position.set(-1.5, leafW / 2 - 14, -leafH * 0.06);
    grpR.add(panelR, pullR);
    world.add(grpR);

    // 片方ずつ開くステート管理 ('closed' | 'leftOpen' | 'rightOpen')
    const slideState = { mode: 'closed', amtL: 0, amtR: 0 };
    const leftCtrl = {
      toggle() { slideState.mode = slideState.mode === 'leftOpen' ? 'closed' : 'leftOpen'; },
      update(dt) {
        const tgtL = slideState.mode === 'leftOpen' ? 1 : 0;
        const tgtR = slideState.mode === 'rightOpen' ? 1 : 0;
        slideState.amtL += (tgtL - slideState.amtL) * Math.min(1, dt * 6);
        slideState.amtR += (tgtR - slideState.amtR) * Math.min(1, dt * 6);
        grpL.position.y = baseYL + slideState.amtL * slideDist;
        grpR.position.y = baseYR - slideState.amtR * slideDist;
        solidL.open = slideState.amtL > 0.55;
        solidR.open = slideState.amtR > 0.55;
      },
    };
    const rightCtrl = {
      toggle() { slideState.mode = slideState.mode === 'rightOpen' ? 'closed' : 'rightOpen'; },
      update() {},
    };
    for (const o of [panelL, pullL]) { o.userData.f5Door = leftCtrl; pickables.push(o); }
    for (const o of [panelR, pullR]) { o.userData.f5Door = rightCtrl; pickables.push(o); }
    animDoors.push(leftCtrl);

    // 4) 左側: ドラム式洗濯機 (y:-395..-285, x:-754..-648, 高さ164 / 扉を閉めると完全隠蔽)
    const wmX = -701, wmY = -340, wmW = 108, wmD = 104, wmH = 164;
    const wmBodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.25, metalness: 0.1 });
    const wmDarkMat = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.18, metalness: 0.35 });
    addBox(wmD + 10, wmW + 10, 8, wmX, wmY, Z0 + 4, whiteWallMat);
    addBox(wmD, wmW, wmH, wmX, wmY, Z0 + 8 + wmH / 2, wmBodyMat);
    addBox(12, wmW - 6, 26, wmX - wmD / 2 - 1, wmY, Z0 + 8 + wmH - 16, wmDarkMat);
    addBox(6, 30, 18, wmX - wmD / 2 - 4, wmY - 32, Z0 + 8 + wmH - 16, whiteWallMat);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 6, 16), chromeMat);
    dial.rotation.z = Math.PI / 2;
    dial.position.set(wmX - wmD / 2 - 5, wmY + 2, Z0 + 8 + wmH - 16);
    world.add(dial);
    const drumRim = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 8, 24), chromeMat);
    drumRim.rotation.z = Math.PI / 2;
    drumRim.position.set(wmX - wmD / 2 - 2, wmY, Z0 + 8 + 78);
    const drumGlass = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 10, 24), wmDarkMat);
    drumGlass.rotation.z = Math.PI / 2;
    drumGlass.position.set(wmX - wmD / 2 - 3, wmY, Z0 + 8 + 78);
    world.add(drumRim, drumGlass);
    addSolid(wmX - wmD / 2, wmX + wmD / 2, wmY - wmW / 2, wmY + wmW / 2, Z0, Z0 + wmH + 10);

    // 5) 中央に約30cmの隙間 (y:-285..-225 = 60 GD単位 ≒ 35cm)

    // 6) 右壁側: 大型多ドア冷蔵庫 (y:-225..-95, 右の白壁 y=-70 に寄せて配置, 高さ294)
    const frX = -698, frY = -160, frW = 126, frD = 116, frH = 294;
    const frMat = new THREE.MeshStandardMaterial({ color: 0xe6eaef, roughness: 0.22, metalness: 0.42 });
    const frSeamMat = new THREE.MeshStandardMaterial({ color: 0x5c646e, roughness: 0.45, metalness: 0.4 });
    addBox(frD, frW, frH, frX, frY, Z0 + frH / 2, frMat);
    addBox(4, 2.5, 146, frX - frD / 2 - 1, frY, Z0 + frH - 73, frSeamMat);
    for (const sz of [Z0 + 148, Z0 + 98, Z0 + 54]) {
      addBox(4, frW - 2, 3, frX - frD / 2 - 1, frY, sz, frSeamMat);
    }
    addBox(5, 4, 44, frX - frD / 2 - 3, frY - 8, Z0 + frH - 96, chromeMat);
    addBox(5, 4, 44, frX - frD / 2 - 3, frY + 8, Z0 + frH - 96, chromeMat);
    addBox(3, 14, 26, frX - frD / 2 - 2, frY + 34, Z0 + frH - 64, wmDarkMat);
    addSolid(frX - frD / 2, frX + frD / 2, frY - frW / 2, frY + frW / 2, Z0, Z0 + frH);

    // 7) エレベーター右隣側(+X側)の収納スペース (x:-125..+540, y:-536..+25)
    //    伸ばした白壁(前面 y=+25)の奥(x=+540)を左(-Y)へ曲がる通路から、2Fショールームと同じ木目扉で開閉できる収納!
    //    ※エレベーターかご東壁 (x=-143..-135) と共面チラつきしないよう西仕切り壁を x=-125 (x:-133..-117) に退避
    const stW = evWallEndX - (-125);
    const stMidX = (-125 + evWallEndX) / 2;
    addBox(16, clFrontY - clYN, H, -125, (clYN + clFrontY) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(-133, -117, clYN, clFrontY, Z0, Z_TOP);
    addBox(stW, 14, H, stMidX, clYN, (Z0 + Z_TOP) / 2, whiteWallMat);
    // 東面壁 (x=+540): 通路に面する木目片開きドア (y:-370..-210, 幅160, 高345 / 室内側へ開く)
    addBox(18, 166, H, evWallEndX, (-536 + -370) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(evWallEndX - 10, evWallEndX + 10, -536, -370, Z0, Z_TOP);
    addBox(18, clFrontY - (-210), H, evWallEndX, (-210 + clFrontY) / 2, (Z0 + Z_TOP) / 2, whiteWallMat);
    addSolid(evWallEndX - 10, evWallEndX + 10, -210, clFrontY, Z0, Z_TOP);
    addBox(18, 160, Z_TOP - 1855, evWallEndX, -290, (1855 + Z_TOP) / 2, whiteWallMat);
    addShowroomWoodDoor(evWallEndX, -370, 160, 345, Z0, 'y', 1);
    // 収納スペース内部の天井・照明・棚・収納ボックス
    addBox(stW, clFrontY - clYN, 10, stMidX, (clYN + clFrontY) / 2, Z_TOP - 5, cloudWhiteMat);
    addDownlight(40, -290, Z_TOP - 11, 12);
    addDownlight(340, -290, Z_TOP - 11, 12);
    for (const sz of [Z0 + 85, Z0 + 165, Z0 + 245]) {
      addBox(68, 340, 6, -80, -295, sz, shelfMat);
      addBox(360, 64, 6, 210, -492, sz, shelfMat);
    }
    for (const py of [-455, -135]) {
      addBox(66, 6, 260, -80, py, Z0 + 130, blackMetalMat);
    }
    for (const px of [40, 380]) {
      addBox(6, 62, 260, px, -492, Z0 + 130, blackMetalMat);
    }
    addBox(48, 66, 42, -78, -380, Z0 + 109, boxCardMat);
    addBox(48, 72, 40, -78, -230, Z0 + 188, boxCardMat);
    addBox(48, 58, 38, -78, -310, Z0 + 267, boxCardMat);
    addBox(68, 46, 42, 140, -490, Z0 + 109, boxCardMat);
    addBox(64, 46, 38, 285, -490, Z0 + 188, boxCardMat);
    addSolid(-122, -40, -468, -122, Z0, Z0 + 275);
    addSolid(30, 395, -528, -456, Z0, Z0 + 275);
  }

  // エレベーター茶色ポータル枠 (5F y=+25 の白壁前面に面一配置、高さ+30cm拡張)
  addBox(16, 12, 393, -497, 26, Z0 + 196.5, redTrimMat);
  addBox(16, 12, 393, -253, 26, Z0 + 196.5, redTrimMat);
  addBox(260, 12, 24, -375, 26, Z0 + 397, redTrimMat);
  // アンティーク丸時計 & スイッチ盤 (10_f32e14ed: 木目スライド扉とEV枠の間の白壁前面 y=+25 / 茶色プレート撤去)
  const clockMesh = new THREE.Mesh(new THREE.CircleGeometry(44, 28), new THREE.MeshBasicMaterial({ map: makeClockTex(), side: THREE.DoubleSide }));
  clockMesh.rotation.set(-Math.PI / 2, 0, Math.PI);
  clockMesh.position.set(-635, 26.5, Z0 + 336);
  world.add(clockMesh);
  addBox(56, 3, 22, -625, 26.5, Z0 + 182, cloudWhiteMat);
  // エレベーター右側の伸びた白壁前面 (y=+25) のランダム YouTube サイネージ (4動画をランダム表示・サイネージ内再生)
  const EV5_YT_VIDEOS = [
    { id: 'hvuYNCmo7Xs', title: '会社案内「ショールーム編」', url: 'https://youtu.be/hvuYNCmo7Xs?feature=shared' },
    { id: 'HCPsEJuMFIY', title: '会社案内「屋上編」', url: 'https://youtu.be/HCPsEJuMFIY?feature=shared' },
    { id: 'eUmgp-WlUGE', title: '会社案内「DAIO LABO編」', url: 'https://youtu.be/eUmgp-WlUGE?feature=shared' },
    { id: 'VCCytDdAdHM', title: '会社案内「ラウンジ編」', url: 'https://youtu.be/VCCytDdAdHM?feature=shared' },
  ];
  const evYtX = -75, evYtY = 32.0, evYtZ = Z0 + 245, evYtW = 74, evYtH = 106;
  addBox(82, 6, 114, evYtX, 28, evYtZ, blackMetalMat);
  const evYtCv = document.createElement('canvas');
  evYtCv.width = 480;
  evYtCv.height = 680;
  const evYtCtx = evYtCv.getContext('2d');
  const evYtTex = new THREE.CanvasTexture(evYtCv);
  evYtTex.colorSpace = THREE.SRGBColorSpace;
  const evYtCanvasMat = new THREE.MeshBasicMaterial({ map: evYtTex, side: THREE.DoubleSide });
  const evYtScreen = new THREE.Mesh(new THREE.PlaneGeometry(evYtW, evYtH), evYtCanvasMat);
  evYtScreen.rotation.set(Math.PI / 2, 0, 0);
  evYtScreen.position.set(evYtX, evYtY, evYtZ);
  evYtScreen.userData.f5EvYoutubeSignage = true;
  world.add(evYtScreen);
  pickables.push(evYtScreen);

  const evYtThumbs = new Map();
  let evYtCurIdx = Math.floor(Math.random() * EV5_YT_VIDEOS.length);
  let evYtTimer = 0;
  const drawEvYtCard = (idx) => {
    const vid = EV5_YT_VIDEOS[idx];
    const q = evYtCtx, cw = evYtCv.width, ch = evYtCv.height;
    const bg = q.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#0f1320');
    bg.addColorStop(0.5, '#191d2e');
    bg.addColorStop(1, '#0b0e17');
    q.fillStyle = bg;
    q.fillRect(0, 0, cw, ch);

    // 上部ヘッダー
    q.fillStyle = '#e11d48';
    q.fillRect(0, 0, cw, 62);
    q.fillStyle = '#ffffff';
    q.font = 'bold 25px "Hiragino Sans","Yu Gothic",sans-serif';
    q.textAlign = 'center';
    q.fillText('▶ 大王製作所 YouTube', cw / 2, 41);

    // 中央サムネイル枠 (16:9 動画サムネイルを中央に鮮明表示)
    const tx = 18, ty = 128, tw = cw - 36, th = Math.round(tw * 9 / 16);
    q.fillStyle = '#05070c';
    q.fillRect(tx - 4, ty - 4, tw + 8, th + 8);
    const img = evYtThumbs.get(vid.id);
    if (img && img.naturalWidth > 0) {
      q.drawImage(img, tx, ty, tw, th);
    } else {
      q.fillStyle = '#1e293b';
      q.fillRect(tx, ty, tw, th);
    }
    // 再生ボタンバッジ
    const bw = 92, bh = 62, bx = (cw - bw) / 2, by = ty + (th - bh) / 2;
    q.fillStyle = 'rgba(255,0,0,0.92)';
    q.beginPath();
    q.roundRect ? q.roundRect(bx, by, bw, bh, 14) : q.rect(bx, by, bw, bh);
    q.fill();
    q.fillStyle = '#ffffff';
    q.beginPath();
    q.moveTo(cw / 2 - 12, by + 15);
    q.lineTo(cw / 2 - 12, by + bh - 15);
    q.lineTo(cw / 2 + 20, by + bh / 2);
    q.closePath();
    q.fill();

    // タイトル・ランダム切替インジケータ
    q.fillStyle = '#f8fafc';
    q.font = 'bold 23px "Hiragino Sans","Yu Gothic",sans-serif';
    q.fillText(vid.title, cw / 2, ty + th + 54);
    q.fillStyle = '#94a3b8';
    q.font = 'bold 18px "Hiragino Sans","Yu Gothic",sans-serif';
    q.fillText(`ランダム表示中  (${idx + 1} / ${EV5_YT_VIDEOS.length})`, cw / 2, ty + th + 92);
    for (let i = 0; i < EV5_YT_VIDEOS.length; i++) {
      q.fillStyle = i === idx ? '#f43f5e' : '#475569';
      q.beginPath();
      q.arc(cw / 2 + (i - 1.5) * 26, ty + th + 124, i === idx ? 7 : 5, 0, Math.PI * 2);
      q.fill();
    }
    q.fillStyle = 'rgba(34,197,94,0.94)';
    q.fillRect(48, ch - 108, cw - 96, 54);
    q.fillStyle = '#052e16';
    q.font = 'bold 22px "Hiragino Sans","Yu Gothic",sans-serif';
    q.fillText('▶ タップでサイネージ再生', cw / 2, ch - 73);

    q.fillStyle = '#64748b';
    q.font = '15px monospace';
    q.fillText(`youtu.be/${vid.id}`, cw / 2, ch - 22);
    evYtTex.needsUpdate = true;
  };
  const pickNextEvYtRandom = () => {
    if (EV5_YT_VIDEOS.length <= 1) return evYtCurIdx;
    let next = evYtCurIdx;
    while (next === evYtCurIdx) next = Math.floor(Math.random() * EV5_YT_VIDEOS.length);
    evYtCurIdx = next;
    drawEvYtCard(evYtCurIdx);
    return evYtCurIdx;
  };
  if (typeof Image !== 'undefined') {
    for (const v of EV5_YT_VIDEOS) {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      let triedPub = false;
      im.onload = () => {
        evYtThumbs.set(v.id, im);
        if (EV5_YT_VIDEOS[evYtCurIdx].id === v.id) drawEvYtCard(evYtCurIdx);
      };
      im.onerror = () => {
        if (!triedPub) {
          triedPub = true;
          im.src = `public/assets/signage_5f/yt_${v.id}.jpg`;
        }
      };
      im.src = `assets/signage_5f/yt_${v.id}.jpg`;
    }
  }
  drawEvYtCard(evYtCurIdx);

  // 5F EV横 YouTube サイネージ内 3D インサート再生コントローラ (北向き視線 -Y: 左=-X, 右=+X, 上=+Z, 下=-Z)
  const evYtCornersGD = [
    new THREE.Vector3(evYtX - evYtW / 2, evYtY, evYtZ + evYtH / 2), // Top-Left
    new THREE.Vector3(evYtX + evYtW / 2, evYtY, evYtZ + evYtH / 2), // Top-Right
    new THREE.Vector3(evYtX - evYtW / 2, evYtY, evYtZ - evYtH / 2), // Bottom-Left
    new THREE.Vector3(evYtX + evYtW / 2, evYtY, evYtZ - evYtH / 2), // Bottom-Right
  ];
  const EV_YT_VW = 480, EV_YT_VH = 680;
  let evYtInsert = null;
  const ensureEvYtInsert = () => {
    if (evYtInsert || typeof document === 'undefined') return evYtInsert;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:22;pointer-events:none;display:none;overflow:hidden;';
    const frameBox = document.createElement('div');
    frameBox.style.cssText = `position:absolute;left:0;top:0;width:${EV_YT_VW}px;height:${EV_YT_VH}px;transform-origin:0 0;background:#05070c;pointer-events:auto;box-shadow:0 0 20px rgba(0,0,0,0.6);border:2px solid rgba(244,63,94,0.65);overflow:hidden;display:flex;flex-direction:column;`;
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:100%;height:100%;border:none;display:block;background:#000;';
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frameBox.appendChild(iframe);

    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:25;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(11,18,32,0.92);border:1px solid rgba(244,63,94,0.5);box-shadow:0 10px 30px rgba(0,0,0,0.55);pointer-events:auto;color:#f8fafc;font:700 13px system-ui,-apple-system,sans-serif;flex-wrap:wrap;justify-content:center;max-width:94vw;';
    const lbl = document.createElement('span');
    lbl.style.color = '#fda4af';
    const mkBtn = (text, bg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = `cursor:pointer;border:none;border-radius:999px;padding:6px 12px;font:700 12px system-ui,sans-serif;color:#fff;background:${bg};`;
      return b;
    };
    const nextBtn = mkBtn('🎲 次の動画', '#7c3aed');
    const expandBtn = mkBtn('拡大表示', '#2563eb');
    const openTabBtn = mkBtn('YouTubeで開く ↗', '#dc2626');
    const closeBtn = mkBtn('終了 (Esc)', '#475569');
    bar.append(lbl, nextBtn, expandBtn, openTabBtn, closeBtn);
    host.append(frameBox, bar);
    document.body.appendChild(host);

    const state = {
      active: false,
      expanded: false,
      loadVideo(idx) {
        const vid = EV5_YT_VIDEOS[idx];
        lbl.textContent = `▶ ${vid.title}（サイネージ再生中）`;
        iframe.src = `https://www.youtube.com/embed/${vid.id}?autoplay=1&playsinline=1&rel=0`;
      },
      applyExpandedStyle() {
        if (state.expanded) {
          host.style.background = 'rgba(6,10,20,0.82)';
          host.style.pointerEvents = 'auto';
          frameBox.style.left = '50%';
          frameBox.style.top = '48%';
          frameBox.style.width = 'min(960px,94vw)';
          frameBox.style.height = 'min(560px,76vh)';
          frameBox.style.transform = 'translate(-50%,-50%)';
          frameBox.style.borderRadius = '12px';
          frameBox.style.visibility = 'visible';
          expandBtn.textContent = 'サイネージ表示へ戻す';
        } else {
          host.style.background = 'transparent';
          host.style.pointerEvents = 'none';
          frameBox.style.left = '0';
          frameBox.style.top = '0';
          frameBox.style.width = `${EV_YT_VW}px`;
          frameBox.style.height = `${EV_YT_VH}px`;
          frameBox.style.borderRadius = '0';
          expandBtn.textContent = '拡大表示';
        }
      },
      start() {
        try { document.exitPointerLock?.(); } catch {}
        state.active = true;
        state.expanded = false;
        state.loadVideo(evYtCurIdx);
        state.applyExpandedStyle();
        host.style.display = 'block';
      },
      stop() {
        state.active = false;
        state.expanded = false;
        host.style.display = 'none';
        iframe.src = 'about:blank';
      },
      updateProjection(camera) {
        if (!state.active || state.expanded || !camera) return;
        world.updateMatrixWorld();
        const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
        const camDist = Math.hypot(camera.position.x - (evYtX / 100), camera.position.z - (evYtY / 100), camera.position.y - (evYtZ / 100));
        if (camera.position.z <= evYtY / 100 + 0.05 || camDist > 12) {
          frameBox.style.visibility = 'hidden';
          return;
        }
        const pts = [];
        for (let i = 0; i < 4; i++) {
          gameTvTmpW.copy(evYtCornersGD[i]).applyMatrix4(world.matrixWorld);
          gameTvTmpC.copy(gameTvTmpW).applyMatrix4(camera.matrixWorldInverse);
          if (gameTvTmpC.z >= -0.05) { frameBox.style.visibility = 'hidden'; return; }
          gameTvTmpW.project(camera);
          pts.push([(gameTvTmpW.x * 0.5 + 0.5) * vw, (-gameTvTmpW.y * 0.5 + 0.5) * vh]);
        }
        const m3d = computeMatrix3d(EV_YT_VW, EV_YT_VH, pts[0], pts[1], pts[2], pts[3]);
        if (!m3d) { frameBox.style.visibility = 'hidden'; return; }
        frameBox.style.visibility = 'visible';
        frameBox.style.transform = m3d;
      },
    };
    nextBtn.onclick = () => state.loadVideo(pickNextEvYtRandom());
    expandBtn.onclick = () => { state.expanded = !state.expanded; state.applyExpandedStyle(); };
    openTabBtn.onclick = () => window.open(EV5_YT_VIDEOS[evYtCurIdx].url, '_blank', 'noopener');
    closeBtn.onclick = () => state.stop();
    host.addEventListener('click', (e) => { if (state.expanded && e.target === host) state.stop(); });
    evYtInsert = state;
    return evYtInsert;
  };
  const openEvYtModal = () => { ensureEvYtInsert()?.start(); };
  const closeEvYtModal = () => { if (evYtInsert) evYtInsert.stop(); };
  const isEvYtModalOpen = () => !!(evYtInsert && evYtInsert.active);

  // =========================================================================
  // 5) ダイニングテーブル (2倍サイズ・椅子内向き修正 / 青丸は2卓連結の長方形＋6脚)
  // =========================================================================
  const flowerPotMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.4 });
  const sunflowerMat = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.65 });
  const addDiningSet = (cx, cy, zBase, chairCount = 4, withFlower = false, opts = {}) => {
    const tblW = opts.w || 260;
    const tblD = opts.d || 260;
    const tblH = 142;
    addBox(tblW, tblD, 14, cx, cy, zBase + tblH, rattanMat);
    const legX = tblW / 2 - 22;
    const legY = tblD / 2 - 22;
    for (const lx of [-legX, legX]) {
      for (const ly of [-legY, legY]) addBox(16, 16, tblH, cx + lx, cy + ly, zBase + tblH / 2, rattanMat);
    }
    if (withFlower) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(13, 10, 22, 10), flowerPotMat);
      pot.rotation.x = Math.PI / 2; pot.position.set(cx, cy, zBase + tblH + 18);
      const flw = new THREE.Mesh(new THREE.SphereGeometry(19, 8, 8), sunflowerMat);
      flw.position.set(cx, cy, zBase + tblH + 36);
      world.add(pot, flw);
    }
    // 椅子ローカル座標: 背もたれは -Y (y=-41)、正面(座る向き)は +Y
    // 西側(東向き+X): rz=-PI/2, 東側(西向き-X): rz=+PI/2, 北側(南向き+Y): rz=0, 南側(北向き-Y): rz=PI
    let offsets;
    if (chairCount === 6) {
      const oxLong = tblW * 0.24;
      const oySide = tblD / 2 + 35;
      const oxEnd = tblW / 2 + 35;
      offsets = [
        [-oxLong, -oySide, 0], [oxLong, -oySide, 0],
        [-oxLong, oySide, Math.PI], [oxLong, oySide, Math.PI],
        [-oxEnd, 0, -Math.PI / 2], [oxEnd, 0, Math.PI / 2],
      ];
    } else if (chairCount === 4) {
      const oxSide = tblW / 2 + 35;
      const oyPair = tblD * 0.25;
      offsets = [
        [-oxSide, -oyPair, -Math.PI / 2], [-oxSide, oyPair, -Math.PI / 2],
        [oxSide, -oyPair, Math.PI / 2], [oxSide, oyPair, Math.PI / 2],
      ];
    } else {
      const oxSide = tblW / 2 + 35;
      offsets = [[-oxSide, 0, -Math.PI / 2], [oxSide, 0, Math.PI / 2]];
    }
    for (const [ox, oy, rz] of offsets) {
      const cg = new THREE.Group();
      cg.position.set(cx + ox, cy + oy, zBase);
      cg.rotation.z = rz;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(102, 94, 14), rattanMat); seat.position.z = 92;
      const back = new THREE.Mesh(new THREE.BoxGeometry(102, 14, 96), rattanMat); back.position.set(0, -40, 140);
      cg.add(seat, back);
      for (const lx of [-39, 39]) {
        for (const ly of [-35, 35]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 92), rattanMat);
          leg.position.set(lx, ly, 46);
          cg.add(leg);
        }
      }
      world.add(cg);
    }
    addSolid(cx - tblW / 2 - 15, cx + tblW / 2 + 15, cy - tblD / 2 - 15, cy + tblD / 2 + 15, zBase, zBase + tblH + 15);
  };
  // トレーニング室窓前 (青丸: 2卓連結の長方形520x260・長辺各2脚+短辺各1脚=計6脚) & 南テラス窓沿いの正方形2卓
  addDiningSet(-1750, 945, Z0, 6, true, { w: 520, d: 260 });
  addDiningSet(-900, 950, Z0, 4, true, { w: 260, d: 260 });
  addDiningSet(-160, 950, Z0, 4, true, { w: 260, d: 260 });

  // ダクトレール + 葉っぱ風グリーンシェードペンダント5灯 (南テラス窓沿いに一直線: 太くした白壁カベ x=200 の手前まで)
  addBox(1320, 12, 8, -540, 1010, Z_TOP - 22, blackMetalMat);
  for (const px of [-1140, -840, -540, -240, 60]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 140, 6), blackMetalMat);
    cord.rotation.x = Math.PI / 2; cord.position.set(px, 1010, Z_TOP - 95);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(42, 46, 8, 1, true), greenShadeMat);
    shade.rotation.x = Math.PI / 2; shade.position.set(px, 1010, Z_TOP - 170);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(10, 8, 8), downlightMat);
    bulb.position.set(px, 1010, Z_TOP - 170);
    world.add(cord, shade, bulb);
  }

  // =========================================================================
  // 6) トレーニングルーム (四角形フルレイアウト x:-3568..-2220, y:560..1520 & 内装黒壁)
  // =========================================================================
  const trX0 = -2886, trX1 = -2220, trY0 = 560, trY1 = 1520, trLoungeY = 1220;
  const trWestX = -3568;
  const trainingWallMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  // 全面四角の床・天井 (x:-3568..-2220, y:560..1520)
  addBox(trX1 - trWestX, trY1 - trY0, 6, (trWestX + trX1) / 2, (trY0 + trY1) / 2, Z0 + 4.5, trainingFloorMat);
  addFloorBox(trWestX + 8, trX1, trY0, trY1, Z0 + 1.5);
  addBox(trX1 - trWestX, trY1 - trY0, 10, (trWestX + trX1) / 2, (trY0 + trY1) / 2, Z_TOP - 5, cloudWhiteMat);
  addDownlight(-2550, 960, Z_TOP - 11, 14);
  addDownlight(-2550, 1340, Z_TOP - 11, 14);
  addDownlight(-3220, 780, Z_TOP - 11, 14);
  addDownlight(-3220, 1140, Z_TOP - 11, 14);
  // 左端西壁 (x=-3568, y:560..1520: 外側ダークスレート + 白笠木、内側黒壁)
  addBox(14, trY1 - trY0, H, trWestX + 8, (trY0 + trY1) / 2, (Z0 + Z_TOP) / 2, trainingWallMat);
  addBox(14, trY1 - trY0 + 12, 480, trWestX - 2, (trY0 + trY1) / 2, 1740, roughBlackMat);
  addBox(20, trY1 - trY0 + 16, 18, trWestX + 2, (trY0 + trY1) / 2, 1989, extTrimWhiteMat);
  addSolid(trWestX - 12, trWestX + 14, trY0, trY1);
  // 北壁 (y=560, x:-3568..-2220: 内側全面黒壁、廊下・階段側は白壁/外装、右側 x:-2460..-2300 に木目ドア＋マッチョ表札)
  {
    const dX0 = -2460, dX1 = -2300, dW = dX1 - dX0, dH = 345;
    const stairOuterWestX = -3522;
    // 内側 (+Y, トレーニングルーム側: 全面マット黒)
    addBox(dX0 - trWestX, 11, H, (trWestX + dX0) / 2, trY0 + 5.5, (Z0 + Z_TOP) / 2, trainingWallMat);
    addBox(trX1 - dX1, 11, H, (dX1 + trX1) / 2, trY0 + 5.5, (Z0 + Z_TOP) / 2, trainingWallMat);
    addBox(dW, 11, Z_TOP - (Z0 + dH), (dX0 + dX1) / 2, trY0 + 5.5, (Z0 + dH + Z_TOP) / 2, trainingWallMat);
    // 北側 (-Y, 廊下/階段室側は白壁、階段西壁より西の屋外露出部 x:-3568..-3522 はダークスレート外装+白笠木)
    addBox(stairOuterWestX - trWestX + 4, 14, 480, (trWestX + stairOuterWestX) / 2, trY0 - 6, 1740, roughBlackMat);
    addBox(stairOuterWestX - trWestX + 14, 18, 18, (trWestX + stairOuterWestX) / 2, trY0 - 4, 1989, extTrimWhiteMat);
    addBox(dX0 - stairOuterWestX, 11, H, (stairOuterWestX + dX0) / 2, trY0 - 5.5, (Z0 + Z_TOP) / 2, whiteWallMat);
    addBox(trX1 - dX1, 11, H, (dX1 + trX1) / 2, trY0 - 5.5, (Z0 + Z_TOP) / 2, whiteWallMat);
    addBox(dW, 11, Z_TOP - (Z0 + dH), (dX0 + dX1) / 2, trY0 - 5.5, (Z0 + dH + Z_TOP) / 2, whiteWallMat);
    addSolid(trWestX, dX0, trY0 - 12, trY0 + 12);
    addSolid(dX1, trX1, trY0 - 12, trY0 + 12);
    // 木目茶色のドア外枠 (左右縦枠・上枠)
    const jW = 8, fD = 24;
    addBox(jW, fD, dH + jW, dX0 - jW / 2, trY0, Z0 + (dH + jW) / 2, darkWoodMat);
    addBox(jW, fD, dH + jW, dX1 + jW / 2, trY0, Z0 + (dH + jW) / 2, darkWoodMat);
    addBox(dW + jW * 2, fD, jW, (dX0 + dX1) / 2, trY0, Z0 + dH + jW / 2, darkWoodMat);
    // 木目茶色の片開きドア + 中央上部(目の高さ)にマッチョ黒シルエット表札
    const pivot = new THREE.Group();
    pivot.position.set(dX0, trY0, Z0);
    world.add(pivot);
    const thick = 10;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(dW, thick, dH), showroomWoodMat);
    leaf.position.set(dW / 2, 0, dH / 2);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(20, 16, 5), chromeMat);
    handle.position.set(dW - 24, 0, dH * 0.43);
    const machoPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 54),
      new THREE.MeshBasicMaterial({ map: makeMachoSignTex(), side: THREE.DoubleSide })
    );
    machoPlate.rotation.x = Math.PI / 2; // 廊下側(-Y)向き正立
    machoPlate.position.set(dW / 2, -thick / 2 - 1.2, 250); // ドア中心・上部目の高さあたり
    pivot.add(leaf, handle, machoPlate);
    const trEntrySolid = addSolid(dX0, dX1, trY0 - 10, trY0 + 10, Z0, Z0 + dH);
    const trEntryCtrl = {
      open: false,
      amt: 0,
      toggle() { this.open = !this.open; },
      update(dt) {
        this.amt += ((this.open ? 1 : 0) - this.amt) * Math.min(1, dt * 6);
        pivot.rotation.z = this.amt * (Math.PI / 2); // 室内側(+Y)へ開く
        trEntrySolid.open = this.amt > 0.5;
      },
    };
    for (const o of [leaf, handle, machoPlate]) { o.userData.f5Door = trEntryCtrl; pickables.push(o); }
    animDoors.push(trEntryCtrl);
  }

  // 飛び出し部 東面返し壁 (x=-2220, y:1220..1520: 外側ダークスレート + 白笠木、内側黒壁)
  addBox(14, trY1 - trLoungeY + 12, 480, trX1 + 4, (trLoungeY + trY1) / 2, 1740, roughBlackMat);
  addBox(10, trY1 - trLoungeY, H, trX1 - 8, (trLoungeY + trY1) / 2, (Z0 + Z_TOP) / 2, trainingWallMat);
  addBox(20, trY1 - trLoungeY + 16, 18, trX1 + 2, (trLoungeY + trY1) / 2, 1989, extTrimWhiteMat);
  addSolid(trX1 - 12, trX1 + 12, trLoungeY, trY1);

  // 南壁 (テラス飛び出し面 y=1520, x:-3568..-2220): 外側ダークスレート・内側黒壁 + 中央引き違いベランダ窓
  {
    const tdX0 = -2960, tdX1 = -2360, tdW = tdX1 - tdX0, tdCx = (tdX0 + tdX1) / 2;
    const tdH = 375, tdTopZ = Z0 + tdH;
    // 左右ソリッド壁 (x:-3568..-2960 と x:-2360..-2220) + 上部垂れ壁 & 全長白笠木
    addBox(tdX0 - trWestX + 6, 18, 480, (trWestX + tdX0) / 2, trY1, 1740, roughBlackMat);
    addBox(tdX0 - trWestX, 8, H, (trWestX + tdX0) / 2, trY1 - 10, (Z0 + Z_TOP) / 2, trainingWallMat);
    addSolid(trWestX, tdX0, trY1 - 14, trY1 + 12);
    addBox(trX1 - tdX1 + 6, 18, 480, (tdX1 + trX1) / 2, trY1, 1740, roughBlackMat);
    addBox(trX1 - tdX1, 8, H, (tdX1 + trX1) / 2, trY1 - 10, (Z0 + Z_TOP) / 2, trainingWallMat);
    addSolid(tdX1, trX1, trY1 - 14, trY1 + 12);
    addBox(tdW, 18, 1980 - tdTopZ, tdCx, trY1, (tdTopZ + 1980) / 2, roughBlackMat);
    addBox(tdW, 8, Z_TOP - tdTopZ, tdCx, trY1 - 10, (tdTopZ + Z_TOP) / 2, trainingWallMat);
    addBox(trX1 - trWestX + 16, 20, 18, (trWestX + trX1) / 2, trY1 - 2, 1989, extTrimWhiteMat);
    // 白サッシ外枠・上下2本スライドレール (枠内で左右パネルがすれ違ってスライド開閉し、壁に突き抜けない!)
    addBox(tdW + 12, 26, 12, tdCx, trY1, tdTopZ - 6, extTrimWhiteMat);
    addBox(tdW + 12, 28, 6, tdCx, trY1, Z0 + 3, extTrimWhiteMat);
    addBox(tdW, 4, 3, tdCx, trY1 - 5, Z0 + 6.5, doorBotTrimMat);
    addBox(tdW, 4, 3, tdCx, trY1 + 5, Z0 + 6.5, doorBotTrimMat);
    addBox(12, 26, tdH, tdX0, trY1, Z0 + tdH / 2, extTrimWhiteMat);
    addBox(12, 26, tdH, tdX1, trY1, Z0 + tdH / 2, extTrimWhiteMat);

    const leafW = tdW / 2 + 8; // 308
    const leafH = tdH - 12;
    const baseXL = tdX0 + leafW / 2 + 2; // 左側閉位置 (内側レール)
    const baseXR = tdX1 - leafW / 2 - 2; // 右側閉位置 (外側レール)
    const slideDist = tdW - leafW - 4;   // 288 (枠内で反対側パネルと綺麗に重なる)

    const solidL = addSolid(tdX0, tdCx, trY1 - 14, trY1 + 14, Z0, tdTopZ);
    const solidR = addSolid(tdCx, tdX1, trY1 - 14, trY1 + 14, Z0, tdTopZ);

    const makeSlideLeaf = (cx, cy, handleSide) => {
      const lg = new THREE.Group();
      lg.position.set(cx, cy, Z0 + 6 + leafH / 2);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 22, leafH - 22), glassMat);
      pane.rotation.x = Math.PI / 2;
      const fT = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, 12), extTrimWhiteMat); fT.position.z = leafH / 2 - 6;
      const fB = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, 12), extTrimWhiteMat); fB.position.z = -leafH / 2 + 6;
      const fL = new THREE.Mesh(new THREE.BoxGeometry(12, 6, leafH), extTrimWhiteMat); fL.position.x = -leafW / 2 + 6;
      const fR = new THREE.Mesh(new THREE.BoxGeometry(12, 6, leafH), extTrimWhiteMat); fR.position.x = leafW / 2 - 6;
      const hnd = new THREE.Mesh(new THREE.BoxGeometry(6, 14, 48), chromeMat);
      hnd.position.x = handleSide * (leafW / 2 - 22);
      lg.add(pane, fT, fB, fL, fR, hnd);
      world.add(lg);
      return { grp: lg, parts: [pane, fT, fB, fL, fR, hnd] };
    };
    const leafL = makeSlideLeaf(baseXL, trY1 - 5, -1);
    const leafR = makeSlideLeaf(baseXR, trY1 + 5, 1);

    const trSlide = { mode: 'closed', amtL: 0, amtR: 0 };
    const trLeftCtrl = {
      toggle() { trSlide.mode = trSlide.mode === 'leftOpen' ? 'closed' : 'leftOpen'; },
      update(dt) {
        const tgtL = trSlide.mode === 'leftOpen' ? 1 : 0;
        const tgtR = trSlide.mode === 'rightOpen' ? 1 : 0;
        trSlide.amtL += (tgtL - trSlide.amtL) * Math.min(1, dt * 5.8);
        trSlide.amtR += (tgtR - trSlide.amtR) * Math.min(1, dt * 5.8);
        leafL.grp.position.x = baseXL + trSlide.amtL * slideDist;
        leafR.grp.position.x = baseXR - trSlide.amtR * slideDist;
        solidL.open = trSlide.amtL > 0.55;
        solidR.open = trSlide.amtR > 0.55;
      },
    };
    const trRightCtrl = {
      toggle() { trSlide.mode = trSlide.mode === 'rightOpen' ? 'closed' : 'rightOpen'; },
      update() {},
    };
    for (const o of leafL.parts) { o.userData.f5Door = trLeftCtrl; pickables.push(o); }
    for (const o of leafR.parts) { o.userData.f5Door = trRightCtrl; pickables.push(o); }
    animDoors.push(trLeftCtrl);
  }

  // ラウンジ面 (x=-2220, y:560..1220): ラウンジ側(+X)は白壁、トレーニングルーム側(-X)は黒壁 + 大判内窓 (y:600..940)
  addBox(12, 40, H, trX1 + 6, 580, (Z0 + Z_TOP) / 2, whiteWallMat);
  addBox(12, 40, H, trX1 - 6, 580, (Z0 + Z_TOP) / 2, trainingWallMat);
  addSolid(trX1 - 12, trX1 + 12, 560, 600);
  // 大判内窓 (y:600..940, z:1665..1875) + 濃い茶色木枠 + 窓下スリム木棚 & 黒ブラケット
  addBox(12, 340, 155, trX1 + 6, 770, Z0 + 77.5, whiteWallMat);
  addBox(12, 340, 155, trX1 - 6, 770, Z0 + 77.5, trainingWallMat);
  addBox(12, 340, Z_TOP - 1875, trX1 + 6, 770, (1875 + Z_TOP) / 2, whiteWallMat);
  addBox(12, 340, Z_TOP - 1875, trX1 - 6, 770, (1875 + Z_TOP) / 2, trainingWallMat);
  addBox(4, 340, 210, trX1, 770, Z0 + 260, glassMat);
  addBox(28, 352, 10, trX1, 770, 1875, darkWoodMat);
  addBox(28, 352, 10, trX1, 770, 1665, darkWoodMat);
  addBox(28, 10, 210, trX1, 600, 1770, darkWoodMat);
  addBox(28, 10, 210, trX1, 940, 1770, darkWoodMat);
  // 窓下の木製スリムカウンター棚 & 黒ブラケット (14_b1c8c2a6 左端)
  addBox(36, 260, 8, trX1 + 28, 770, Z0 + 112, darkWoodMat);
  for (const by of [665, 875]) {
    addBox(32, 6, 44, trX1 + 26, by, Z0 + 88, blackMetalMat);
  }
  addSolid(trX1 - 12, trX1 + 12, 600, 940);
  // 旧ドア側 (y:940..1220) はラウンジ側白壁・室内側黒壁で閉鎖
  addBox(12, 280, H, trX1 + 6, 1080, (Z0 + Z_TOP) / 2, whiteWallMat);
  addBox(12, 280, H, trX1 - 6, 1080, (Z0 + Z_TOP) / 2, trainingWallMat);
  addSolid(trX1 - 12, trX1 + 12, 940, 1220);

  // トレーニングルーム内マット・ダンベルラック・姿見ミラー (拡張した西壁・南飛び出し部までゆったり配置)
  addBox(220, 140, 4, -2550, 920, Z0 + 9, new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.9 }));
  addBox(220, 140, 4, -3150, 1040, Z0 + 9, new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.9 }));
  addBox(48, 220, 90, -3520, 860, Z0 + 45, blackMetalMat);
  // 5F トレーニングルーム西壁サイネージ (YouTube: https://youtu.be/VqhG-txgk4U / 高め配置 Z0+285・自発光・サイネージ内再生)
  const YT5F_ID = 'VqhG-txgk4U';
  const YT5F_WATCH_URL = 'https://youtu.be/VqhG-txgk4U?si=4zN3Z8bL-l6g3K91';
  const YT5F_EMBED_URL = `https://www.youtube.com/embed/${YT5F_ID}?autoplay=1&playsinline=1&rel=0`;
  const yt5X = -3541.5, yt5Y = 1140, yt5Z = Z0 + 285, yt5W = 252, yt5H = 146;
  addBox(10, 266, 162, -3548, yt5Y, yt5Z, blackMetalMat);
  const ytTvCv = document.createElement('canvas');
  ytTvCv.width = 960;
  ytTvCv.height = 540;
  const ytTvCtx = ytTvCv.getContext('2d');
  const ytTvTex = new THREE.CanvasTexture(ytTvCv);
  ytTvTex.colorSpace = THREE.SRGBColorSpace;
  const ytTvCanvasMat = new THREE.MeshBasicMaterial({ map: ytTvTex, side: THREE.DoubleSide });
  const ytTvScreen = new THREE.Mesh(new THREE.PlaneGeometry(yt5W, yt5H), ytTvCanvasMat);
  ytTvScreen.rotation.set(Math.PI / 2, -Math.PI / 2, 0);
  ytTvScreen.position.set(yt5X, yt5Y, yt5Z);
  ytTvScreen.userData.f5YoutubeSignage = true;
  world.add(ytTvScreen);
  pickables.push(ytTvScreen);

  const drawYtSignageCard = (thumbImg = null) => {
    const q = ytTvCtx, cw = ytTvCv.width, ch = ytTvCv.height;
    const bg = q.createLinearGradient(0, 0, cw, ch);
    bg.addColorStop(0, '#141824');
    bg.addColorStop(1, '#221a28');
    q.fillStyle = bg;
    q.fillRect(0, 0, cw, ch);
    if (thumbImg && thumbImg.naturalWidth > 0) {
      q.drawImage(thumbImg, 0, 0, cw, ch);
      q.fillStyle = 'rgba(0,0,0,0.18)';
      q.fillRect(0, 0, cw, ch);
    } else {
      q.strokeStyle = 'rgba(239,68,68,0.28)';
      q.lineWidth = 3;
      for (let i = 0; i < cw; i += 60) {
        q.beginPath(); q.moveTo(i, 0); q.lineTo(i, ch); q.stroke();
      }
    }
    // 中央 YouTube 再生ボタン
    q.fillStyle = 'rgba(255,0,0,0.94)';
    const bw = 156, bh = 104, bx = (cw - bw) / 2, by = (ch - bh) / 2 - 8;
    q.beginPath();
    q.roundRect ? q.roundRect(bx, by, bw, bh, 24) : q.rect(bx, by, bw, bh);
    q.fill();
    q.fillStyle = '#ffffff';
    q.beginPath();
    q.moveTo(cw / 2 - 20, by + 24);
    q.lineTo(cw / 2 - 20, by + bh - 24);
    q.lineTo(cw / 2 + 34, by + bh / 2);
    q.closePath();
    q.fill();

    // 上下オーバーレイバー
    q.fillStyle = 'rgba(15,23,42,0.82)';
    q.fillRect(0, 0, cw, 62);
    q.fillStyle = '#ff2b2b';
    q.fillRect(24, 17, 40, 28);
    q.fillStyle = '#ffffff';
    q.font = 'bold 26px "Hiragino Sans","Yu Gothic",sans-serif';
    q.textAlign = 'left';
    q.fillText('YouTube  大王製作所「新社屋案内」', 78, 41);

    q.fillStyle = 'rgba(15,23,42,0.86)';
    q.fillRect(0, ch - 64, cw, 64);
    q.fillStyle = '#f8fafc';
    q.font = 'bold 28px "Hiragino Sans","Yu Gothic",sans-serif';
    q.textAlign = 'center';
    q.fillText('▶ タップ / クリックでサイネージ内で再生', cw / 2, ch - 22);
    ytTvTex.needsUpdate = true;
  };
  drawYtSignageCard(null);
  if (typeof Image !== 'undefined') {
    const tImg = new Image();
    tImg.crossOrigin = 'anonymous';
    let triedPub = false;
    tImg.onload = () => drawYtSignageCard(tImg);
    tImg.onerror = () => {
      if (!triedPub) {
        triedPub = true;
        tImg.src = `public/assets/signage_5f/yt_${YT5F_ID}.jpg`;
      }
    };
    tImg.src = `assets/signage_5f/yt_${YT5F_ID}.jpg`;
  }

  // 5F トレーニングルーム YouTube サイネージ内 3D インサート再生コントローラ
  const ytTvCornersGD = [
    new THREE.Vector3(yt5X, yt5Y + yt5W / 2, yt5Z + yt5H / 2), // Top-Left
    new THREE.Vector3(yt5X, yt5Y - yt5W / 2, yt5Z + yt5H / 2), // Top-Right
    new THREE.Vector3(yt5X, yt5Y + yt5W / 2, yt5Z - yt5H / 2), // Bottom-Left
    new THREE.Vector3(yt5X, yt5Y - yt5W / 2, yt5Z - yt5H / 2), // Bottom-Right
  ];
  const YT_VW = 960, YT_VH = 540;
  let ytInsert = null;
  const ensureYtInsert = () => {
    if (ytInsert || typeof document === 'undefined') return ytInsert;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:22;pointer-events:none;display:none;overflow:hidden;';
    const frameBox = document.createElement('div');
    frameBox.style.cssText = `position:absolute;left:0;top:0;width:${YT_VW}px;height:${YT_VH}px;transform-origin:0 0;background:#000;pointer-events:auto;box-shadow:0 0 24px rgba(0,0,0,0.65);border:2px solid rgba(239,68,68,0.65);overflow:hidden;`;
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:100%;height:100%;border:none;display:block;background:#000;';
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frameBox.appendChild(iframe);

    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:25;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(11,18,32,0.92);border:1px solid rgba(239,68,68,0.5);box-shadow:0 10px 30px rgba(0,0,0,0.55);pointer-events:auto;color:#f8fafc;font:700 13px system-ui,-apple-system,sans-serif;flex-wrap:wrap;justify-content:center;max-width:94vw;';
    const lbl = document.createElement('span');
    lbl.textContent = '▶ 大王製作所「新社屋案内」（サイネージ内で再生中）';
    lbl.style.color = '#fca5a5';
    const mkBtn = (text, bg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = `cursor:pointer;border:none;border-radius:999px;padding:6px 12px;font:700 12px system-ui,sans-serif;color:#fff;background:${bg};`;
      return b;
    };
    const expandBtn = mkBtn('拡大表示', '#2563eb');
    const openTabBtn = mkBtn('YouTubeで開く ↗', '#dc2626');
    const closeBtn = mkBtn('終了 (Esc)', '#475569');
    bar.append(lbl, expandBtn, openTabBtn, closeBtn);
    host.append(frameBox, bar);
    document.body.appendChild(host);

    const state = {
      active: false,
      expanded: false,
      applyExpandedStyle() {
        if (state.expanded) {
          host.style.background = 'rgba(6,10,20,0.82)';
          host.style.pointerEvents = 'auto';
          frameBox.style.left = '50%';
          frameBox.style.top = '48%';
          frameBox.style.width = 'min(960px,94vw)';
          frameBox.style.height = 'min(560px,76vh)';
          frameBox.style.transform = 'translate(-50%,-50%)';
          frameBox.style.borderRadius = '12px';
          frameBox.style.visibility = 'visible';
          expandBtn.textContent = 'サイネージ表示へ戻す';
        } else {
          host.style.background = 'transparent';
          host.style.pointerEvents = 'none';
          frameBox.style.left = '0';
          frameBox.style.top = '0';
          frameBox.style.width = `${YT_VW}px`;
          frameBox.style.height = `${YT_VH}px`;
          frameBox.style.borderRadius = '0';
          expandBtn.textContent = '拡大表示';
        }
      },
      start() {
        try { document.exitPointerLock?.(); } catch {}
        if (!state.active) {
          iframe.src = YT5F_EMBED_URL;
          state.active = true;
        }
        state.expanded = false;
        state.applyExpandedStyle();
        host.style.display = 'block';
      },
      stop() {
        state.active = false;
        state.expanded = false;
        host.style.display = 'none';
        iframe.src = 'about:blank';
      },
      updateProjection(camera) {
        if (!state.active || state.expanded || !camera) return;
        world.updateMatrixWorld();
        const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
        const camDist = Math.hypot(camera.position.x - (yt5X / 100), camera.position.z - (yt5Y / 100), camera.position.y - (yt5Z / 100));
        if (camera.position.x <= yt5X / 100 + 0.05 || camDist > 14) {
          frameBox.style.visibility = 'hidden';
          return;
        }
        const pts = [];
        for (let i = 0; i < 4; i++) {
          gameTvTmpW.copy(ytTvCornersGD[i]).applyMatrix4(world.matrixWorld);
          gameTvTmpC.copy(gameTvTmpW).applyMatrix4(camera.matrixWorldInverse);
          if (gameTvTmpC.z >= -0.05) { frameBox.style.visibility = 'hidden'; return; }
          gameTvTmpW.project(camera);
          pts.push([(gameTvTmpW.x * 0.5 + 0.5) * vw, (-gameTvTmpW.y * 0.5 + 0.5) * vh]);
        }
        const m3d = computeMatrix3d(YT_VW, YT_VH, pts[0], pts[1], pts[2], pts[3]);
        if (!m3d) { frameBox.style.visibility = 'hidden'; return; }
        frameBox.style.visibility = 'visible';
        frameBox.style.transform = m3d;
      },
    };
    expandBtn.onclick = () => { state.expanded = !state.expanded; state.applyExpandedStyle(); };
    openTabBtn.onclick = () => window.open(YT5F_WATCH_URL, '_blank', 'noopener');
    closeBtn.onclick = () => state.stop();
    host.addEventListener('click', (e) => { if (state.expanded && e.target === host) state.stop(); });
    ytInsert = state;
    return ytInsert;
  };
  const openYtModal = () => { ensureYtInsert()?.start(); };
  const closeYtModal = () => { if (ytInsert) ytInsert.stop(); };
  const isYtModalOpen = () => !!(ytInsert && ytInsert.active);

  // =========================================================================
  // 7) 真っ直ぐ繋がる南テラス窓壁 (y=1220, x:-2220..200: トレーニングルーム〜太くした白壁カベ)
  //    + 2箇所の枠内引き違いガラス窓からベランダへ出入り可能 + 5F屋外テラス一式
  // =========================================================================
  {
    const wy = 1220;
    const winH = 385; // z: 1510..1895
    const winTopZ = Z0 + winH;
    // 全長 x:-2220..200 の上部垂れ壁 (内側白・外側ダークスレート) & 白笠木
    addBox(2420, 10, Z_TOP - winTopZ, (-2220 + 200) / 2, wy - 5, (winTopZ + Z_TOP) / 2, whiteWallMat);
    addBox(2420, 14, 1980 - winTopZ, (-2220 + 200) / 2, wy + 7, (winTopZ + 1980) / 2, roughBlackMat);
    addBox(2420, 20, 18, (-2220 + 200) / 2, wy + 2, 1989, extTrimWhiteMat);

    // 固定大判テラス窓ヘルパー (y=1220 沿い、白サッシ + クリアガラス + 縦方立)
    const addFixedTerraceWindow = (x0, x1, panes = 2) => {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      addBox(w, 24, 12, cx, wy, winTopZ - 6, extTrimWhiteMat);
      addBox(w, 24, 16, cx, wy, Z0 + 8, extTrimWhiteMat);
      addBox(w, 5, winH - 28, cx, wy, Z0 + 16 + (winH - 28) / 2, glassMat);
      for (let i = 0; i <= panes; i++) {
        const mx = x0 + (w * i) / panes;
        addBox(12, 24, winH, mx, wy, Z0 + winH / 2, extTrimWhiteMat);
      }
      addSolid(x0, x1, wy - 14, wy + 14, Z0, Z_TOP);
    };

    // 枠内2枚引き違いスライド式ガラスベランダ扉ヘルパー (左右どちらか片側を枠内スライドして出入り可能)
    const addSlidingTerraceDoor = (x0, x1) => {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      addBox(w + 12, 28, 12, cx, wy, winTopZ - 6, extTrimWhiteMat);
      addBox(w + 12, 30, 6, cx, wy, Z0 + 3, extTrimWhiteMat);
      addBox(w, 4, 3, cx, wy - 5, Z0 + 6.5, doorBotTrimMat);
      addBox(w, 4, 3, cx, wy + 5, Z0 + 6.5, doorBotTrimMat);
      addBox(12, 28, winH, x0, wy, Z0 + winH / 2, extTrimWhiteMat);
      addBox(12, 28, winH, x1, wy, Z0 + winH / 2, extTrimWhiteMat);

      const leafW = w / 2 + 8;
      const leafH = winH - 12;
      const baseXL = x0 + leafW / 2 + 2;
      const baseXR = x1 - leafW / 2 - 2;
      const slideDist = w - leafW - 4;
      const solidL = addSolid(x0, cx, wy - 14, wy + 14, Z0, winTopZ);
      const solidR = addSolid(cx, x1, wy - 14, wy + 14, Z0, winTopZ);

      const makeLeaf = (lx, ly, handleSide) => {
        const lg = new THREE.Group();
        lg.position.set(lx, ly, Z0 + 6 + leafH / 2);
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 20, leafH - 20), glassMat);
        pane.rotation.x = Math.PI / 2;
        const fT = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, 12), extTrimWhiteMat); fT.position.z = leafH / 2 - 6;
        const fB = new THREE.Mesh(new THREE.BoxGeometry(leafW, 6, 12), extTrimWhiteMat); fB.position.z = -leafH / 2 + 6;
        const fL = new THREE.Mesh(new THREE.BoxGeometry(12, 6, leafH), extTrimWhiteMat); fL.position.x = -leafW / 2 + 6;
        const fR = new THREE.Mesh(new THREE.BoxGeometry(12, 6, leafH), extTrimWhiteMat); fR.position.x = leafW / 2 - 6;
        const hnd = new THREE.Mesh(new THREE.BoxGeometry(6, 12, 44), chromeMat);
        hnd.position.x = handleSide * (leafW / 2 - 24);
        lg.add(pane, fT, fB, fL, fR, hnd);
        world.add(lg);
        return { grp: lg, parts: [pane, fT, fB, fL, fR, hnd] };
      };
      const leafL = makeLeaf(baseXL, wy - 5, -1);
      const leafR = makeLeaf(baseXR, wy + 5, 1);

      const st = { mode: 'closed', amtL: 0, amtR: 0 };
      const leftCtrl = {
        toggle() { st.mode = st.mode === 'leftOpen' ? 'closed' : 'leftOpen'; },
        update(dt) {
          const tgtL = st.mode === 'leftOpen' ? 1 : 0;
          const tgtR = st.mode === 'rightOpen' ? 1 : 0;
          st.amtL += (tgtL - st.amtL) * Math.min(1, dt * 5.8);
          st.amtR += (tgtR - st.amtR) * Math.min(1, dt * 5.8);
          leafL.grp.position.x = baseXL + st.amtL * slideDist;
          leafR.grp.position.x = baseXR - st.amtR * slideDist;
          solidL.open = st.amtL > 0.55;
          solidR.open = st.amtR > 0.55;
        },
      };
      const rightCtrl = {
        toggle() { st.mode = st.mode === 'rightOpen' ? 'closed' : 'rightOpen'; },
        update() {},
      };
      for (const o of leafL.parts) { o.userData.f5Door = leftCtrl; pickables.push(o); }
      for (const o of leafR.parts) { o.userData.f5Door = rightCtrl; pickables.push(o); }
      animDoors.push(leftCtrl);
    };

    // 右側(トレーニングルーム東隣 x:-2220..-1480)は黒塗り外壁で幅を絞り、中央に欄間付きの縦長細長い窓を配置 (screenshot_1_f5311b2d)
    {
      const bayX0 = -2220, bayX1 = -1480;
      const nX0 = -1960, nX1 = -1740, nW = nX1 - nX0, nCx = (nX0 + nX1) / 2;
      const sillZ = Z0 + 62;       // 下枠を上げた腰壁 (黒スレート外壁 / 内側白壁)
      const transomZ = Z0 + 295;   // 上部欄間仕切りバー
      // 左右ソリッド黒壁(外側) + 白壁(内側)
      addBox(nX0 - bayX0, 14, winH, (bayX0 + nX0) / 2, wy + 7, Z0 + winH / 2, roughBlackMat);
      addBox(nX0 - bayX0, 10, winH, (bayX0 + nX0) / 2, wy - 5, Z0 + winH / 2, whiteWallMat);
      addBox(bayX1 - nX1, 14, winH, (nX1 + bayX1) / 2, wy + 7, Z0 + winH / 2, roughBlackMat);
      addBox(bayX1 - nX1, 10, winH, (nX1 + bayX1) / 2, wy - 5, Z0 + winH / 2, whiteWallMat);
      // 窓下腰壁 (黒スレート外壁 / 内側白壁)
      addBox(nW, 14, sillZ - Z0, nCx, wy + 7, (Z0 + sillZ) / 2, roughBlackMat);
      addBox(nW, 10, sillZ - Z0, nCx, wy - 5, (Z0 + sillZ) / 2, whiteWallMat);
      // 細長い縦長白サッシ窓 + 上部欄間枠 + 透明ガラス
      const nwH = winTopZ - sillZ;
      addBox(nW + 12, 24, 12, nCx, wy, winTopZ - 6, extTrimWhiteMat);
      addBox(nW + 12, 24, 12, nCx, wy, sillZ + 6, extTrimWhiteMat);
      addBox(nW + 12, 24, 12, nCx, wy, transomZ, extTrimWhiteMat);
      addBox(12, 24, nwH, nX0, wy, sillZ + nwH / 2, extTrimWhiteMat);
      addBox(12, 24, nwH, nX1, wy, sillZ + nwH / 2, extTrimWhiteMat);
      addBox(nW - 12, 5, nwH - 12, nCx, wy, sillZ + nwH / 2, glassMat);
      addSolid(bayX0, bayX1, wy - 14, wy + 14, Z0, Z_TOP);
    }
    addSlidingTerraceDoor(-1480, -760);
    addFixedTerraceWindow(-760, -500, 1);
    addSlidingTerraceDoor(-500, 200);
  }

  // テラス床タイル重ね貼り (飛び出したトレーニングルーム y=1520 及び南窓ライン y=1220 の外側テラス全域: 3F/4F外壁 y=2750・角(-875,2750)と面一)
  addBox(2685, 1226, 4, (-3560 + -875) / 2, (1520 + 2746) / 2, Z0 + 3.5, terraceTileMat);
  addBox(1345, 300, 4, (-2220 + -875) / 2, (1220 + 1520) / 2, Z0 + 3.5, terraceTileMat);
  addPolyFloor(
    [[-875, 1220], [198, 1220], [198, 1396], [-875, 2746]],
    Z0 + 5.5,
    4,
    terraceTileMat
  );

  // 屋外パラペット壁 (白) & 落下防止当たり判定 (西辺 y:1520..2750・南辺 y=2750・斜め南東辺 (-875,2750)->(200,1400))
  addBox(24, 1230, 48, -3560, (1520 + 2750) / 2, Z0 + 25, extTrimWhiteMat);
  addBox(2701, 24, 48, (-3573 + -872) / 2, 2740, Z0 + 25, extTrimWhiteMat);
  addSolid(-3580, -3540, 1520, 2750, Z0, Z0 + 220);
  addSolid(-3573, -875, 2725, 2765, Z0, Z0 + 220);
  // 斜め南東テラス手すり辺 (-875,2750) -> (200,1400) の白パラペット & 回転当たり判定
  {
    const dx = 200 - (-875);
    const dy = 1400 - 2750;
    const dLen = Math.hypot(dx, dy);
    const dAng = Math.atan2(dy, dx);
    const dMx = (-875 + 200) / 2;
    const dMy = (2750 + 1400) / 2;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(dLen + 14, 24, 48), extTrimWhiteMat);
    curb.position.set(dMx, dMy, Z0 + 25);
    curb.rotation.z = dAng;
    world.add(curb);
    solids.push({ cx: dMx, cy: dMy, hw: dLen / 2, hh: 16, a: dAng, z0: Z0, z1: Z0 + 220, open: false });
  }

  // 屋外ブラックラタンダイニングセット + パラソル (IMG_3271 / 55_7455a5e6)
  addDiningSet(-2050, 1920, Z0 + 5, 4);
  const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 320, 12), blackMetalMat);
  umbPole.rotation.x = Math.PI / 2; umbPole.position.set(-2100, 2280, Z0 + 165);
  const umbBase = new THREE.Mesh(new THREE.CylinderGeometry(38, 42, 14, 16), blackMetalMat);
  umbBase.rotation.x = Math.PI / 2; umbBase.position.set(-2100, 2280, Z0 + 12);
  const umbCanopy = new THREE.Mesh(
    new THREE.ConeGeometry(235, 84, 8),
    new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.86, metalness: 0.06, side: THREE.DoubleSide })
  );
  umbCanopy.rotation.x = Math.PI / 2; umbCanopy.position.set(-2100, 2280, Z0 + 340);
  world.add(umbPole, umbBase, umbCanopy);

  // 木格子ラティスフェンス + プランター (建物南外壁 y=1234・縦長窓 x=-1740 と引き違い窓 x=-1480 の間に壁付け配置 — IMG_3271 / IMG_3272)
  {
    const trellisTex = makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = '#383532';
      ctx.lineWidth = 14;
      for (let i = -h; i < w + h; i += 44) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i + h, 0); ctx.lineTo(i, h); ctx.stroke();
      }
      ctx.strokeStyle = '#4c4742';
      ctx.lineWidth = 3;
      for (let i = -h; i < w + h; i += 44) {
        ctx.beginPath(); ctx.moveTo(i - 4, 0); ctx.lineTo(i + h - 4, h); ctx.stroke();
      }
    }, 1, 1);
    const trellisMat = new THREE.MeshStandardMaterial({
      map: trellisTex,
      alphaTest: 0.35,
      roughness: 0.85,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const trellisFrameMat = new THREE.MeshStandardMaterial({ color: 0x35322f, roughness: 0.82 });
    const tCx = -1610, tW = 240, tH = 225, tY = 1239, floorTop = Z0 + 5.5;
    addBox(tW - 14, 4, tH - 14, tCx, tY, floorTop + tH / 2, trellisMat);
    addBox(tW, 10, 8, tCx, tY, floorTop + tH - 4, trellisFrameMat);
    addBox(tW, 10, 8, tCx, tY, floorTop + 4, trellisFrameMat);
    addBox(8, 10, tH, tCx - tW / 2 + 4, tY, floorTop + tH / 2, trellisFrameMat);
    addBox(8, 10, tH, tCx + tW / 2 - 4, tY, floorTop + tH / 2, trellisFrameMat);
    addBox(236, 52, 40, tCx, 1270, floorTop + 20, blackMetalMat);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x3e6b3a, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(20 + (i % 2) * 5, 8, 8), bushMat);
      bush.position.set(-1705 + i * 38, 1270, floorTop + 50);
      world.add(bush);
    }
    addSolid(tCx - tW / 2, tCx + tW / 2, 1234, 1296, Z0, Z0 + tH + 10);
  }

  // 壁掛け給湯器 (リンナイ: 飛び出したトレーニングルーム東面返し外壁 x=-2206, y=1370 にすっきり設置)
  const heaterMat = new THREE.MeshStandardMaterial({ color: 0xeae3d4, roughness: 0.55, metalness: 0.1 });
  addBox(28, 72, 118, -2200, 1370, Z0 + 205, heaterMat);
  addBox(4, 24, 18, -2185, 1370, Z0 + 230, blackMetalMat);

  // 螺旋階段 (screenshot_1_f5311b2d 赤矢印: トレーニングルーム飛び出し分だけさらに南側・西寄りへ移動)
  const spX = -3260, spY = 1740;
  const spPole = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 560, 16), chromeMat);
  spPole.rotation.x = Math.PI / 2; spPole.position.set(spX, spY, Z0 + 280);
  world.add(spPole);
  const spBase = new THREE.Mesh(new THREE.CylinderGeometry(36, 40, 14, 16), extTrimWhiteMat);
  spBase.rotation.x = Math.PI / 2; spBase.position.set(spX, spY, Z0 + 8);
  world.add(spBase);
  const stepN = 14;
  for (let i = 0; i < stepN; i++) {
    const a = i * 0.42;
    const sz = Z0 + 36 + i * 32;
    const tread = new THREE.Mesh(new THREE.BoxGeometry(165, 42, 6), chromeMat);
    tread.position.set(spX + Math.cos(a) * 86, spY + Math.sin(a) * 86, sz);
    tread.rotation.z = a;
    const bal = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 96, 6), chromeMat);
    bal.rotation.x = Math.PI / 2;
    bal.position.set(spX + Math.cos(a) * 162, spY + Math.sin(a) * 162, sz + 48);
    world.add(tread, bal);
  }
  // 螺旋手すりヘリカルカーブ
  const railPts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = t * (stepN - 1) * 0.42;
    const sz = Z0 + 132 + t * (stepN - 1) * 32;
    railPts.push(new THREE.Vector3(spX + Math.cos(a) * 162, spY + Math.sin(a) * 162, sz));
  }
  const spRail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 40, 4.5, 8, false), chromeMat);
  world.add(spRail);
  // 屋上踊り場小デッキ (飛び出したトレーニングルーム屋根南端 y=1520 へ接続)
  addBox(220, 220, 12, spX, 1590, Z0 + 468, extTrimWhiteMat);
  addSolid(spX - 40, spX + 40, spY - 40, spY + 40, Z0, Z0 + 460);

  return {
    pickables,
    onHit(obj) {
      if (obj && obj.userData && obj.userData.f5GameSignage) {
        openGameModal();
        return;
      }
      if (obj && obj.userData && obj.userData.f5YoutubeSignage) {
        openYtModal();
        return;
      }
      if (obj && obj.userData && obj.userData.f5EvYoutubeSignage) {
        openEvYtModal();
        return;
      }
      const ctrl = obj && obj.userData && obj.userData.f5Door;
      if (ctrl) ctrl.toggle();
    },
    update(dt, camera) {
      for (const d of animDoors) d.update(dt);
      if (gameInsert && gameInsert.active) {
        gameInsert.updateProjection(camera);
      }
      if (ytInsert && ytInsert.active) {
        ytInsert.updateProjection(camera);
      }
      if (evYtInsert && evYtInsert.active) {
        evYtInsert.updateProjection(camera);
      }
      if (!isEvYtModalOpen()) {
        evYtTimer += dt;
        if (evYtTimer >= 9.0) {
          evYtTimer = 0;
          pickNextEvYtRandom();
        }
      }
    },
    isModalOpen: () => isGameModalOpen() || isYtModalOpen() || isEvYtModalOpen(),
    closeModal: () => { closeGameModal(); closeYtModal(); closeEvYtModal(); },
  };
}

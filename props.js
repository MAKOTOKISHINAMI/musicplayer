// 2階の家具・装飾(実物写真に合わせて箱で組んだもの)。座標はGDevelop座標(1=1cm換算の約1.6倍スケール)。
// 元データに無い要素なので位置は推定値です。ここの数字を直せば位置を動かせます。
const FLOOR = 60;                                  // 2階の床上面(z)
const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
// 面の向き(GD): bottom=+y(南向き) / top=-y(北向き) / right=+x(東向き) / left=-x(西向き) / front=+z(上)

export const SOLID_PROP = '家具';                   // 当たり判定あり
export const DECOR_PROP = '装飾';                   // 当たり判定なし

function box(name, x, y, z, w, h, d, o = {}) {
  const faces = {}, visible = {};
  for (const f of FACES) { faces[f] = (o.faces && o.faces[f]) || ''; visible[f] = !(o.hide && o.hide.includes(f)); }
  return { kind: 'cube', name, x, y, z, w, h, d, rx: o.rx || 0, ry: o.ry || 0, angle: o.angle || 0, faces, visible,
    tint: o.tint || '255;255;255', materialType: o.mat || 'StandardWithoutMetalness' };
}
const BLACK = '34;34;38', TAN = '214;172;112', WHITE = '244;244;242', WOOD = '92;60;40', GREEN = '70;130;56', CHROME = '176;180;186', CHAR = '62;58;56';

function chair(out, cx, cy, back) {                // back=-1: 背もたれが北側 / +1: 南側
  out.push(box(SOLID_PROP, cx - 25, cy - 25, 122, 50, 50, 10, { tint: BLACK }));                       // 座面
  out.push(box(SOLID_PROP, cx - 25, back < 0 ? cy - 33 : cy + 25, 132, 50, 8, 50, { tint: BLACK }));   // 背もたれ
  for (const [dx, dy] of [[-22, -22], [17, -22], [-22, 17], [17, 17]]) out.push(box(DECOR_PROP, cx + dx, cy + dy, FLOOR, 5, 5, 62, { tint: TAN })); // 木脚
}


// 観葉植物(鉢 + 幹 + 葉)
function plant(out, cx, cy, z0, pot) {
  out.push(box(SOLID_PROP, cx - 23, cy - 23, z0, 46, 46, 42, { tint: pot }));
  for (const [dx, dy, a] of [[-6, -6, 0], [4, 5, 60], [-3, 3, 120]]) out.push(box(DECOR_PROP, cx + dx - 2, cy + dy - 2, z0 + 42, 4, 4, 110, { tint: '110;82;52', angle: a }));
  for (const [dx, dy, dz, a, ry] of [[-32, -26, 150, 20, 30], [22, -20, 170, 80, -30], [-10, 26, 185, 140, 25], [30, 20, 145, 200, -25], [-34, 10, 135, 260, 20]])
    out.push(box(DECOR_PROP, cx + dx - 30, cy + dy - 30, z0 + dz, 60, 60, 4, { tint: GREEN, angle: a, ry }));
}

// 引き出し(商品棚)の前面に、実物のように飛び出した枠(上下左右)を付ける。前面=箱ローカルの +y 側
const FRAME = '引出枠';
const BARS = [[0, 57, 12.5, 60, 4, 5], [0, 57, -12.5, 60, 4, 5], [-27.5, 57, 0, 5, 4, 20], [27.5, 57, 0, 5, 4, 20]];
export function buildDrawerFrames(drawers) {
  const out = [], D = Math.PI / 180;
  for (const d of drawers) {
    const c = Math.cos(d.angle * D), s = Math.sin(d.angle * D);
    const cx = d.x + d.w / 2, cy = d.y + d.h / 2, cz = d.z + d.d / 2;
    // 枠は常に棚ローカルの前面(+Y)へ置く。角度で向きを二重反転させない。
    for (const [lx, ly, lz, w, h, dd] of BARS) {
      const wx = cx + lx * c - ly * s, wy = cy + lx * s + ly * c;
      out.push(box(FRAME, wx - w / 2, wy - h / 2, cz + lz - dd / 2, w, h, dd, { angle: d.angle, tint: '198;142;68', hide: ['back'] }));
    }
  }
  return out;
}

export function buildProps() {
  const o = [];
  // --- 年表の壁(北壁の手前): 炭色の下地 + 年表 + ポスター2枚 ---
  o.push(box(DECOR_PROP, -2440, -450, FLOOR, 1060, 8, 400, { tint: CHAR }));
  o.push(box(DECOR_PROP, -2400, -442, 120, 1000, 3, 270, { faces: { bottom: 'proc:timeline' }, tint: '255;255;255', mat: 'Basic' }));
  o.push(box(DECOR_PROP, -1360, -447, 110, 130, 3, 300, { faces: { bottom: 'proc:poster0' }, mat: 'Basic' }));    // 青「規模は三流 中身は一流」
  o.push(box(DECOR_PROP, -1220, -447, 110, 100, 3, 300, { tint: WHITE, mat: 'Basic' }));
  o.push(box(DECOR_PROP, -1110, -447, 110, 130, 3, 300, { faces: { bottom: 'proc:poster1' }, mat: 'Basic' }));    // オレンジ「つなぐをつくる」
  // --- 展示台(白い机): 年表の下の両端 ---
  o.push(box(SOLID_PROP, -2420, -440, FLOOR, 230, 75, 130, { tint: WHITE }));
  o.push(box(SOLID_PROP, -1380, -440, FLOOR, 420, 75, 130, { tint: WHITE }));
  // --- ガラスのテーブル + 椅子6脚(中央) ---
  const tx = -1850, ty = -180;
  o.push(box('ガラス', tx - 128, ty - 64, 175, 256, 128, 5, { tint: '190;225;235' }));
  for (const [dx, dy] of [[-118, -54], [108, -54], [-118, 44], [108, 44]]) o.push(box(DECOR_PROP, tx + dx, ty + dy, FLOOR, 10, 10, 115, { tint: BLACK }));
  for (const dx of [-80, 0, 80]) { chair(o, tx + dx, ty - 64 - 32, -1); chair(o, tx + dx, ty + 64 + 32, +1); }
  // --- 受付の木製カウンター(トイレの扉の前) ---
  o.push(box(SOLID_PROP, -2440, -120, FLOOR, 140, 70, 115, { tint: WOOD }));
  o.push(box(SOLID_PROP, -2440, -120, FLOOR, 140, 70, 115, { tint: WOOD, angle: 45 }));
  o.push(box(DECOR_PROP, -2445, -125, 175, 150, 80, 6, { tint: '70;70;74' }));
  // --- 黒いソファ: エレベーターの右横(南向きの壁 y=25 沿い) ---
  const sx = -170, sy = 35;                                                     // ソファ 190 x 85
  o.push(box(SOLID_PROP, sx, sy, FLOOR, 190, 85, 50, { tint: BLACK }));                        // 座面ベース
  o.push(box(SOLID_PROP, sx, sy, 110, 190, 22, 50, { tint: BLACK }));                          // 背もたれ(北=壁側)
  o.push(box(SOLID_PROP, sx, sy + 22, 110, 20, 63, 34, { tint: BLACK }));                      // 肘掛け(西)
  o.push(box(SOLID_PROP, sx + 170, sy + 22, 110, 20, 63, 34, { tint: BLACK }));                // 肘掛け(東)
  o.push(box(DECOR_PROP, sx + 2, sy + 84, 66, 186, 3, 4, { tint: CHROME }));                   // クロームの脚帯
  o.push(box(DECOR_PROP, -112, 26, 170, 75, 5, 135, { faces: { bottom: 'proc:tv' }, mat: 'Basic' }));    // エレベーター横のモニター(縦向き・ソファの上)
  // --- 観葉植物(ソファの東隣) ---
  o.push(box(SOLID_PROP, 40, 40, FLOOR, 46, 46, 46, { tint: WHITE }));
  for (const [dx, dy, a] of [[-8, -8, 0], [4, 6, 60], [-3, 3, 120]]) o.push(box(DECOR_PROP, 63 + dx, 63 + dy, 106, 4, 4, 130, { tint: '110;80;50', angle: a }));
  for (const [dx, dy, dz, a, ry] of [[-30, -25, 210, 20, 30], [20, -20, 230, 80, -30], [-10, 25, 245, 140, 25], [28, 20, 205, 200, -25], [-34, 10, 195, 260, 20]])
    o.push(box(DECOR_PROP, 63 + dx - 30, 63 + dy - 30, dz, 60, 60, 4, { tint: GREEN, angle: a, ry }));
  // --- 東壁(x=-850)にもポスター3枚 + 下に小さな台(参考: 年表の壁の写真) ---
  o.push(box(DECOR_PROP, -854, -400, 110, 3, 130, 300, { faces: { left: 'proc:poster0' }, mat: 'Basic' }));
  o.push(box(DECOR_PROP, -854, -260, 110, 3, 100, 300, { tint: WHITE, mat: 'Basic' }));
  o.push(box(DECOR_PROP, -854, -150, 110, 3, 130, 300, { faces: { left: 'proc:poster1' }, mat: 'Basic' }));
  o.push(box(SOLID_PROP, -900, -340, 145, 46, 160, 5, { tint: WHITE }));                       // 台の天板
  o.push(box(SOLID_PROP, -900, -340, FLOOR, 46, 5, 85, { tint: WHITE }));                      // 側板(北)
  o.push(box(SOLID_PROP, -900, -185, FLOOR, 46, 5, 85, { tint: WHITE }));                      // 側板(南)
  o.push(box(DECOR_PROP, -896, -330, 150, 30, 60, 4, { tint: '230;226;216' }));                // 置かれた資料
  o.push(box(DECOR_PROP, -896, -255, 150, 30, 50, 8, { tint: '40;40;44' }));
  // --- 引き出し室への通路: 仕切り壁の北面(y=650)の左右にモニター1枚ずつ ---
  o.push(box(DECOR_PROP, -2190, 645, 190, 150, 5, 90, { faces: { top: 'proc:tv' }, mat: 'Basic' }));
  o.push(box(DECOR_PROP, -1485, 645, 190, 150, 5, 90, { faces: { top: 'proc:tv' }, mat: 'Basic' }));

  // ================= 1階 玄関ホール(床上面 z=-490) =================
  const F1 = -490;
  // 赤い花の絵(西の木目壁 x=-714 の東面)と、その下の黒い3人掛けソファ(東向き)
  o.push(box(DECOR_PROP, -714, 2030, -300, 3, 170, 85, { faces: { right: 'proc:painting' }, mat: 'Basic' }));
  o.push(box(SOLID_PROP, -710, 2000, F1, 85, 190, 45, { tint: BLACK }));
  o.push(box(SOLID_PROP, -710, 2000, F1 + 45, 22, 190, 50, { tint: BLACK }));
  o.push(box(SOLID_PROP, -710, 2000, F1 + 45, 85, 20, 32, { tint: BLACK }));
  o.push(box(SOLID_PROP, -710, 2170, F1 + 45, 85, 20, 32, { tint: BLACK }));
  o.push(box(DECOR_PROP, -712, 1998, F1 + 8, 3, 194, 5, { tint: CHROME }));
  // 観葉植物 2鉢(入口の窓際): 籐かご+パキラ / 白鉢+木
  plant(o, 1200, 1470, F1, '176;142;92');
  plant(o, 1200, 2230, F1, WHITE);
  // 入口マット(屋内・屋外)
  o.push(box(DECOR_PROP, 1120, 1710, F1, 170, 280, 4, { tint: '104;104;108' }));
  o.push(box(DECOR_PROP, 1338, 1720, F1, 150, 260, 4, { tint: '62;62;66' }));
  // --- 受付の壁付け棚: 入口写真に合わせ、正面から見て左角へ移設 ---
  const shelfX = -650; // 旧位置 1020 から左側へ移動
  o.push(box(SOLID_PROP, shelfX, 2505, F1, 210, 45, 100, { tint: '84;50;38' }));
  o.push(box(DECOR_PROP, shelfX, 2490, F1 + 100, 210, 60, 5, { tint: '70;42;32' }));
  for (const [dx, tint, h] of [[10, '240;240;236', 24], [28, '220;70;60', 18], [46, '240;240;236', 22], [150, '235;228;210', 26], [170, '90;110;150', 20]]) o.push(box(DECOR_PROP, shelfX + dx, 2515, F1 + 105, 14, 8, h, { tint }));
  o.push(box(DECOR_PROP, shelfX + 80, 2505, F1 + 105, 26, 24, 9, { tint: '30;30;34' }));
  o.push(box(DECOR_PROP, shelfX + 20, 2520, F1 + 190, 90, 30, 14, { tint: '78;46;36' }));
  for (const dx of [22, 38, 52]) o.push(box(DECOR_PROP, shelfX + 20 + dx, 2528, F1 + 204, 9, 9, 12, { tint: '224;130;160' }));
  o.push(box(DECOR_PROP, shelfX - 20, 2532, F1 + 260, 20, 18, 20, { tint: '236;234;228' }));

  // 螺旋階段の足元: 階段の最下段の中心に合わせた黒い大理石円形台座。
  // 参照写真のように階段の踏面が台座へ自然につながり、内側は水面として見える構成。
  const cx = 225, cy = 1700, N = 96;
  const outerR = 238, innerR = 178;
  for (let k = 0; k < N; k++) {
    const a = k * 360 / N, rad = a * Math.PI / 180;
    const mid = (outerR + innerR) / 2;
    const x = cx + Math.cos(rad) * mid, y = cy + Math.sin(rad) * mid;
    o.push(box('台座', x - 9, y - 29, F1, 18, 58, 34,
      { angle: a + 90, faces: { front: 'assets/image/IMG_9807.jpeg' }, tint: '58;58;64' }));
  }
  // 円形水盤の内側を細かな水色面で全面充填。色の揺らぎと反射筋で水が溜まって見えるようにする。
  const waterStep = 12, waterR = innerR - 5;
  for (let x = -waterR; x <= waterR; x += waterStep) {
    for (let y = -waterR; y <= waterR; y += waterStep) {
      const r2 = x * x + y * y;
      if (r2 <= waterR * waterR) {
        const wave = Math.sin(x * 0.055 + y * 0.027) + Math.cos(y * 0.061 - x * 0.019);
        const tint = wave > 0.85 ? '65;157;184' : wave < -0.85 ? '18;83;112' : '28;119;151';
        o.push(box(DECOR_PROP, cx + x - waterStep / 2, cy + y - waterStep / 2, F1 + 28, waterStep, waterStep, 3,
          { tint, mat: 'Basic' }));
      }
    }
  }
  // 水面の細い反射。水盤の内側にだけ配置。
  for (const [x, y, w, a] of [[-72, -42, 74, -12], [18, 34, 92, 8], [48, -78, 48, -18], [-98, 70, 42, 14]]) {
    o.push(box(DECOR_PROP, cx + x, cy + y, F1 + 31, w, 2, 1,
      { angle: a, tint: '142;203;211', mat: 'Basic' }));
  }


  // --- 引き出し室(2階南西): トラックレール照明 ---
  for (const ry of [1060, 1595, 2190]) {
    o.push(box(DECOR_PROP, -3250, ry - 2, 478, 1950, 4, 4, { tint: '20;20;22' }));
    for (let x = -3200; x <= -1350; x += 150) {
      o.push(box(DECOR_PROP, x, ry - 6, 462, 12, 12, 16, { tint: '20;20;22' }));
      o.push(box(DECOR_PROP, x + 1, ry - 5, 460, 10, 10, 2, { tint: '255;244;210', mat: 'Basic' }));
    }
  }
  // --- 引き出し室の入口の木製カウンター ---
  o.push(box(SOLID_PROP, -2095, 765, 50, 95, 120, 115, { tint: WOOD }));
  return o;
}

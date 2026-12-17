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
  o.push(box(DECOR_PROP, -150, 26, 190, 130, 5, 75, { faces: { bottom: 'proc:tv' }, mat: 'Basic' }));   // エレベーター横のモニター(ソファの上)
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

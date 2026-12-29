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
  // --- 螺旋階段後方のラウンジ：黒革＋クロームフレームのソファ(実物写真再現)とサイネージ ---
  const sx = -170, sy = 25;
  o.push(box(SOLID_PROP, sx + 4, sy + 2, FLOOR + 12, 182, 81, 38, { tint: BLACK }));          // 座面クッション
  o.push(box(SOLID_PROP, sx + 4, sy + 2, FLOOR + 50, 182, 22, 48, { tint: BLACK }));          // 背もたれ
  o.push(box(SOLID_PROP, sx + 4, sy + 24, FLOOR + 50, 20, 59, 32, { tint: BLACK }));          // 左ひじ掛け
  o.push(box(SOLID_PROP, sx + 166, sy + 24, FLOOR + 50, 20, 59, 32, { tint: BLACK }));        // 右ひじ掛け
  // クローム水平フレーム (上下2段・前面＋左右側面) と四隅の縦脚
  for (const hz of [FLOOR + 10, FLOOR + 62]) {
    o.push(box(DECOR_PROP, sx + 2, sy + 83, hz, 186, 3, 3.5, { tint: CHROME }));              // 前面横バー
    o.push(box(DECOR_PROP, sx + 1, sy + 1, hz, 3, 84, 3.5, { tint: CHROME }));                // 左側面横バー
    o.push(box(DECOR_PROP, sx + 186, sy + 1, hz, 3, 84, 3.5, { tint: CHROME }));              // 右側面横バー
  }
  for (const [lx, ly] of [[sx + 1, sy + 1], [sx + 186, sy + 1], [sx + 1, sy + 82], [sx + 186, sy + 82]]) {
    o.push(box(DECOR_PROP, lx, ly, FLOOR, 3, 3, 66, { tint: CHROME }));                       // 四隅クローム脚
  }
  // ソファ上のサイネージ：150×270 の半分サイズ 75×135、壁面(y=25)沿いに中央配置
  o.push(box(DECOR_PROP, sx + (190 - 75) / 2, 25, 195, 75, 4, 135, { faces: { bottom: 'proc:tv' }, mat: 'Basic' }));
  // (ソファ東隣の観葉植物ドラセナと消火器は main.js の build2FCorridorDetails で高精細Three.js生成)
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
  // 赤い花の絵と黒い3人掛けソファを1Fロビーの反対側・右端へ移動。
  // 右側の木目壁(x≈1284)に絵を向け、ソファをその下に配置する。
  o.push(box(DECOR_PROP, 1278, 1725, -300, 3, 340, 170, { faces: { left: 'proc:painting' }, mat: 'Basic' }));
  o.push(box(SOLID_PROP, 1185, 1800, F1, 85, 190, 45, { tint: BLACK }));
  o.push(box(SOLID_PROP, 1185, 1800, F1 + 45, 22, 190, 50, { tint: BLACK }));
  o.push(box(SOLID_PROP, 1185, 1800, F1 + 45, 85, 20, 32, { tint: BLACK }));
  o.push(box(SOLID_PROP, 1185, 1970, F1 + 45, 85, 20, 32, { tint: BLACK }));
  o.push(box(DECOR_PROP, 1274, 1798, F1 + 8, 3, 194, 5, { tint: CHROME }));
  // 観葉植物 2鉢(入口の右手=南側): 籐かご+パキラ / 白鉢+木
  plant(o, 1200, 2230, F1, '176;142;92');
  plant(o, 1215, 2410, F1, WHITE);
  // 入口マット(屋内・屋外)
  o.push(box(DECOR_PROP, 1120, 1710, F1, 170, 280, 4, { tint: '104;104;108' }));
  o.push(box(DECOR_PROP, 1338, 1720, F1, 150, 260, 4, { tint: '62;62;66' }));
  // 受付の棚: 入口の左手、北壁(y=800)と東の木目壁(x=1284)の角をまたぐ斜め45°の棚(写真どおり、角が中心)
  const C0 = [1214, 870], U = Math.SQRT1_2, cbox = (name, t, dep, z, w, h, d, o) => {      // t=角を結ぶ線に沿った位置 / dep=室内側へのずれ
    const cx = C0[0] + U * t - U * dep, cy = C0[1] + U * t + U * dep;
    o_push(box(name, cx - w / 2, cy - h / 2, z, w, h, d, { ...o, angle: 45 }));
  };
  const o_push = v => o.push(v);
  cbox(SOLID_PROP, 0, 24, F1, 240, 48, 100, { tint: '84;50;38' });                          // 台(両端は壁の中に入る)
  cbox(DECOR_PROP, 0, 31, F1 + 100, 232, 62, 5, { tint: '70;42;32' });                      // 天板
  for (const [t, tint, h] of [[-85, '240;240;236', 24], [-68, '220;70;60', 18], [-51, '240;240;236', 22], [50, '235;228;210', 26], [67, '90;110;150', 20]]) cbox(DECOR_PROP, t, 30, F1 + 105, 8, 14, h, { tint });
  cbox(DECOR_PROP, -6, 28, F1 + 105, 26, 24, 9, { tint: '30;30;34' });                      // 電話
  cbox(DECOR_PROP, -8, 20, F1 + 190, 92, 34, 14, { tint: '78;46;36' });                     // 小さな花棚
  for (const t of [-30, -14, 2]) cbox(DECOR_PROP, t - 8, 22, F1 + 204, 9, 9, 12, { tint: '224;130;160' });
  o.push(box(DECOR_PROP, 1266, 827, F1 + 260, 18, 20, 20, { tint: '236;234;228' }));        // 壁の白いライト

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

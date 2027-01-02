// 動くもの: 引き出し(1個ずつ開閉) / ドア(近づくと自動で開く) / エレベーター
// 座標は GDevelop 座標(x=東, y=南, z=上, 単位はGDのpx。100=1m)。three の world グループ(反射行列つき)の中に入れる。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plainUV } from './gd.js?v=45';

const clamp01 = v => Math.max(0, Math.min(1, v));
const distXY = (P, a) => Math.hypot(Math.max(a.minx - P.gx, 0, P.gx - a.maxx), Math.max(a.miny - P.gy, 0, P.gy - a.maxy));

/* ------------------------------------------------------------------ 引き出し */
const BARS = [
  [0, 56.2, 12.25, 59.4, 2.6, 5.5],   // 上枠 (前面=+y側)
  [0, 56.2, -12.25, 59.4, 2.6, 5.5],  // 下枠
  [-27.0, 56.2, 0, 5.4, 2.6, 19.0],   // 左枠
  [27.0, 56.2, 0, 5.4, 2.6, 19.0],    // 右枠
];
const DRAWER_TRAVEL = 46, DRAWER_SPEED = 3.4;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _zAxis = new THREE.Vector3(0, 0, 1);


/** 引き出し本体: 前面パネル(窓付きの絵) + 底 + 左右の側板 + 背板。上は開いていて物を入れられる */
function trayGeometry() {
  const parts = [], isFront = [];
  const add = (w, h, d, x, y, z, front = false) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv');
    for (let m = 0; m < 6; m++) for (let k = 0; k < 4; k++) { const [u, v] = plainUV(m, k, 'Z'); uv.setXY(m * 4 + k, u, v); }
    if (front) {
      // 前面パネル(+Y外向き)の印刷札が正位置・左右反転なしで読めるよう実座標(x,z)からUVを設定
      const pos = g.getAttribute('position');
      for (let k = 0; k < 4; k++) {
        const idx = 2 * 4 + k;
        uv.setXY(idx, pos.getX(idx) > 0 ? 1 : 0, pos.getZ(idx) > 0 ? 1 : 0);
      }
    }
    g.translate(x, y, z); parts.push(g); isFront.push(front);
  };
  add(60, 5, 30, 0, 52.5, 0, true);                      // 前面パネル (y 50..55)
  add(54, 105, 3, 0, -2.5, -13.5);                       // 底 (z -15..-12)
  add(3, 105, 30, -28.5, -2.5, 0); add(3, 105, 30, 28.5, -2.5, 0);   // 側板
  add(54, 3, 30, 0, -53.5, 0);                           // 背板
  const merged = mergeGeometries(parts, false); merged.clearGroups();
  let off = 0;
  parts.forEach((g, i) => { const n = g.index.count; if (isFront[i]) for (let f = 0; f < 6; f++) merged.addGroup(off + f * 6, 6, f === 2 ? 1 : 0); else merged.addGroup(off, n, 0); off += n; });
  return merged;
}

export function createDrawers(world, drawers, mats, opts = {}) {
  const pickables = [], productPickables = [], active = new Set();
  const frameGeo = mergeGeometries(BARS.map(([lx, ly, lz, w, h, d]) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(lx, ly, lz); return g; }));
  const attachedByRec = new Map();
  function write(r) {
    // GDevelopの商品棚はローカル -Y 側が開口・ラベル面のため +180° 反転して全列を通路側へ正しく向ける
    const _a = r.a + Math.PI;
    const off = r.amt * DRAWER_TRAVEL;
    _p.set(r.cx - Math.sin(_a) * off, r.cy + Math.cos(_a) * off, r.cz);
    _q.setFromAxisAngle(_zAxis, _a); _m.compose(_p, _q, _s);
    r.mesh.setMatrixAt(r.id, _m); r.mesh.instanceMatrix.needsUpdate = true;
    if (r.fm) { r.fm.setMatrixAt(r.id, _m); r.fm.instanceMatrix.needsUpdate = true; }
    const att = attachedByRec.get(r);
    if (att) {
      att.matrix.copy(_m);
      att.matrixWorldNeedsUpdate = true;
    }
  }
  const variantCount = Array.isArray(mats.front) ? mats.front.length : 4;
  for (let v = 0; v < variantCount; v++) {
    const list = drawers.filter(d => d.variant === v); if (!list.length) continue;
    const g = trayGeometry();                                           // 局所: x=幅60 / y=奥行110(+y=前面) / z=高さ30。上が開いた箱
    const mesh = new THREE.InstancedMesh(g, [mats.side, mats.front[v]], list.length);
    const fm = v !== 3 ? new THREE.InstancedMesh(frameGeo, mats.frame, list.length) : null;
    const recs = list.map((d, id) => {
      const r = { mesh, fm, id, d, cx: d.x + d.w / 2, cy: d.y + d.h / 2, cz: d.z + d.d / 2, a: d.angle * Math.PI / 180, amt: 0, target: 0 };
      if (opts.onCreateDrawer) {
        const built = opts.onCreateDrawer(d, r);
        if (built && built.object) {
          built.object.matrixAutoUpdate = false;
          world.add(built.object);
          attachedByRec.set(r, built.object);
          if (built.pickables) {
            for (const pk of built.pickables) {
              pk.userData.drawerRec = r;
              productPickables.push(pk);
            }
          }
        }
      }
      write(r);
      return r;
    });
    for (const o of [mesh, fm]) if (o) { o.frustumCulled = false; o.userData.drawerRecs = recs; world.add(o); pickables.push(o); o.computeBoundingSphere(); }
  }
  return {
    pickables,
    productPickables,
    /** raycastのヒットから引き出しを開閉。開閉したら true */
    toggleHit(hit) {
      const recs = hit.object.userData.drawerRecs; if (!recs || hit.instanceId == null) return false;
      const r = recs[hit.instanceId]; r.target = r.target ? 0 : 1; active.add(r); return true;
    },
    update(dt) {
      for (const r of active) {
        r.amt += Math.sign(r.target - r.amt) * DRAWER_SPEED * dt;
        if ((r.target === 1 && r.amt >= 1) || (r.target === 0 && r.amt <= 0)) { r.amt = r.target; active.delete(r); }
        write(r);
      }
    },
  };
}

/* ------------------------------------------------------------------ ドア */
// doors: [{ group, kind:'auto'(スライド)|'swing'(開き戸: center,nrm が必要)|'elev', axis:'x'|'y', dir:±1, len, aabb:{minx,maxx,miny,maxy,z0,z1}, elevIdx }]
export function createDoors(world, doors, solids) {
  const pickables = [];
  for (const d of doors) {
    d.amt = 0; d.target = 0; d.base = d.group.position.clone();
    d.solid = { cx: (d.aabb.minx + d.aabb.maxx) / 2, cy: (d.aabb.miny + d.aabb.maxy) / 2, hw: (d.aabb.maxx - d.aabb.minx) / 2, hh: (d.aabb.maxy - d.aabb.miny) / 2, a: d.aabb.a || 0, z0: d.aabb.z0, z1: d.aabb.z1, open: false };
    solids.push(d.solid); world.add(d.group);
    if (d.kind !== 'auto' && d.kind !== 'elev') {
      d.group.traverse((o) => {
        if (o.isMesh) {
          o.userData.doorRef = d;
          pickables.push(o);
        }
      });
    }
  }
  return {
    doors,
    pickables,
    toggleHit(obj, P) {
      let cur = obj;
      while (cur && (!cur.userData || !cur.userData.doorRef)) cur = cur.parent;
      const hitDoor = cur && cur.userData && cur.userData.doorRef;
      if (!hitDoor || hitDoor.kind === 'auto' || hitDoor.kind === 'elev') return false;
      const nextTarget = (hitDoor.target ?? 0) > 0.5 ? 0 : 1;
      // 両開き扉(同じ aabb を共有)は左右同時に開閉
      const targets = doors.filter((x) => x === hitDoor || (hitDoor.aabb && x.aabb === hitDoor.aabb));
      for (const d of targets) {
        if (d.kind === 'swing' && nextTarget === 1 && (d.target ?? 0) === 0) {
          d.swing = d.fixedSwing != null
            ? d.fixedSwing
            : (Math.sign((P.gx - d.center.x) * d.nrm.x + (P.gy - d.center.y) * d.nrm.y) || 1);
        }
        d.target = nextTarget;
      }
      return true;
    },
    update(dt, P, elev) {
      for (const d of doors) {
        if (d.kind === 'elev') d.amt = elev ? elev.landingAmt(d.elevIdx) : 0;
        else if (d.kind === 'auto') {
          // エントランスガラス自動ドアのみ接近で自動開閉
          const dist = distXY(P, d.aabb), sameFloor = P.feetZ >= d.aabb.z0 - 120 && P.feetZ <= d.aabb.z1;
          let want = d.target ?? 0;
          if (sameFloor && dist < 230) want = 1; else if (!sameFloor || dist > 330) want = 0;
          d.target = want; d.amt = clamp01(d.amt + Math.sign(want - d.amt) * dt * 2.6);
        } else {
          // 通常の扉・両開き扉はすべてタップ／クリックで開閉
          const want = d.target ?? 0;
          d.amt = clamp01(d.amt + Math.sign(want - d.amt) * dt * (d.kind === 'swing' ? 2.1 : 2.6));
        }
        if (d.kind === 'swing') d.group.rotation.z = (d.baseRotZ || 0) + (d.swingDir || 1) * (d.fixedSwing != null ? d.fixedSwing : (d.swing || 1)) * d.amt * Math.PI / 2; // 蝶番まわりに90°まで回転(斜め壁/両開き/内開き固定対応)
        else if (d.kind === 'elev' || d.kind === 'elevPocket') {
          // 壁の左右ポケットへ完全に入り込んで見えなくなる引き分け扉 (group.position は外枠の端)
          const remain = Math.max(0.001, 1 - d.amt);
          d.group.scale.x = remain;
          d.group.visible = d.amt < 0.99;
        }
        else { d.group.position.copy(d.base); d.group.position[d.axis] += d.dir * d.len * d.amt; }          // スライド
        d.solid.open = d.amt > .55;
      }
    },
  };
}

/* ------------------------------------------------------------------ エレベーター */
const CAB_SPEED = 260;      // GD単位/秒
export function createElevator(world, cfg, solids, floorBoxes, doorsByFloor) {
  const { x0, x1, y0, y1, doorX0, doorX1, floors } = cfg, H = 375;
  const cab = { z: floors[cfg.startIdx].top, floorIdx: cfg.startIdx, target: cfg.startIdx, moving: false, pending: null, doorAmt: 0, doorRequested: false, inside: false };
  const g = new THREE.Group(); g.position.z = cab.z; world.add(g);
  const mk = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: 0 });
  const wallM = mk(0xcfd3d8), floorM = mk(0x55565c), lightM = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const box = (m, ax, bx, ay, by, az, bz) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, by - ay, bz - az), m); mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); g.add(mesh); return mesh; };
  // 内装仕上げ：左右=グレーフェルト、背面=中央鏡+左右木目、扉=ハニーブラウン横目木(IMG_1540再現)、枠=ステンレス
  const canvasTex = (draw, cw = 512, ch = 512, repeat = true) => {
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const q = c.getContext('2d'); draw(q, cw, ch);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const woodTex = canvasTex((q, cw, ch) => {
    // 写真 IMG_1540 に近い温かみのある明るいハニーブラウン横目木目
    q.fillStyle = '#b9824b'; q.fillRect(0, 0, cw, ch);
    for (let y = 0; y < ch; y += 6) {
      const wave = Math.sin(y * 0.08) * 0.5 + Math.cos(y * 0.21) * 0.3;
      q.strokeStyle = wave > 0.1 ? 'rgba(222,174,116,.24)' : 'rgba(110,68,30,.18)';
      q.lineWidth = 2;
      q.beginPath(); q.moveTo(0, y);
      for (let x = 0; x <= cw; x += 32) q.lineTo(x, y + Math.sin((x + y) * 0.018) * 2.5);
      q.stroke();
    }
  });
  const feltTex = canvasTex((q, cw, ch) => {
    q.fillStyle = '#8d9297'; q.fillRect(0, 0, cw, ch);
    for (let k = 0; k < 14000; k++) {
      const v = 115 + Math.random() * 68;
      q.fillStyle = `rgba(${v},${v + 2},${v + 4},.22)`;
      q.fillRect(Math.random() * cw, Math.random() * ch, 1.5, 2);
    }
  });
  const woodM = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .76, metalness: 0, side: THREE.DoubleSide });
  const feltM = new THREE.MeshStandardMaterial({ map: feltTex, roughness: .96, metalness: 0, side: THREE.DoubleSide });
  const steelM = new THREE.MeshStandardMaterial({ color: 0xc2c8cc, metalness: .82, roughness: .26, side: THREE.DoubleSide });
  const mirrorM = new THREE.MeshStandardMaterial({ color: 0xbac4ca, metalness: .92, roughness: .12, side: THREE.DoubleSide });

  // 床 (1F大理石/2F Floorとの重複回避: 扉手前 y1+4=-57 まで、わずかに +0.2 上)
  box(floorM, x0 + 0.5, x1 - 0.5, y0 + 0.5, y1 + 4, -12, 0.2);
  // 左右側面グレーフェルト張り (前後壁との角の共面重複なし)
  box(feltM, x0, x0 + 8, y0, y1, 0, H);
  box(feltM, x1 - 8, x1, y0, y1, 0, H);
  // 背面：左右木目パネルと中央鏡（y0側、側壁x0+8..x1-8の内側に収める）
  box(woodM, x0 + 8, x0 + 105, y0, y0 + 8, 0, H);
  box(woodM, x1 - 105, x1 - 8, y0, y0 + 8, 0, H);
  box(mirrorM, x0 + 105, x1 - 105, y0 + 1, y0 + 6, 35, H - 25);
  // 扉まわりの壁面・ステンレス枠・上枠 (相互に重ならない厳密な分割で左側のチラツキを根絶 / 高さ+30cm拡張)
  box(woodM, x0 + 8, doorX0 - 6, y1 - 8, y1, 0, H);
  box(woodM, doorX1 + 6, x1 - 8, y1 - 8, y1, 0, H);
  box(woodM, doorX0 - 6, doorX1 + 6, y1 - 8, y1, 345, H);
  box(steelM, doorX0 - 6, doorX0, y1 - 10, y1 + 1, 0, 345);
  box(steelM, doorX1, doorX1 + 6, y1 - 10, y1 + 1, 0, 345);
  box(steelM, doorX0, doorX1, y1 - 10, y1 + 1, 339, 345);
  // 天井 & 照明パネル (天井とわずかに離して共面回避)
  box(wallM, x0, x1, y0, y1, H, H + 8);
  box(lightM, x0 + 40, x1 - 40, y0 + 40, y1 - 40, H - 1.2, H - 0.2);

  // 内側扉 (左右両開き・外枠の端にピボットして壁ポケットへ完全収納 / 高さ+30cm拡張)
  const mid = (doorX0 + doorX1) / 2, halfW = (doorX1 - doorX0) / 2;
  const dlGroup = new THREE.Group();
  dlGroup.position.set(doorX0, y1 - 3.5, 0);
  const dlMesh = new THREE.Mesh(new THREE.BoxGeometry(halfW - 0.6, 4.4, 339), woodM);
  dlMesh.position.set((halfW - 0.6) / 2, 0, 169.5);
  dlGroup.add(dlMesh);
  g.add(dlGroup);

  const drGroup = new THREE.Group();
  drGroup.position.set(doorX1, y1 - 3.5, 0);
  const drMesh = new THREE.Mesh(new THREE.BoxGeometry(halfW - 0.6, 4.4, 339), woodM);
  drMesh.position.set(-(halfW - 0.6) / 2, 0, 169.5);
  drGroup.add(drMesh);
  g.add(drGroup);

  // かご内操作盤 (COP): 乗り込んで扉方向(+Y)に振り返った「右側」= 西側(x0..doorX0)にスリム配置 (IMG_1540再現)
  // ※GD_TO_THREE(x,z,y)の鏡像空間では +Y 向き時に -X が右側、+X が左側。
  // ※CylinderGeometry の軸はローカルY = GDのY軸(壁面に対して垂直＝手前向き)のため、回転させない！
  const panelM = new THREE.MeshStandardMaterial({ color: 0xbac0c5, metalness: .72, roughness: .3, side: THREE.DoubleSide });
  const panelDarkM = new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: .35, roughness: .42, side: THREE.DoubleSide });
  const panelX0 = x0 + 14, panelX1 = x0 + 56; // x = -598..-556 (幅42、実寸に近いスリム幅)
  const panelCX = (panelX0 + panelX1) / 2;
  const panelW = panelX1 - panelX0;
  const panelFaceY = y1 - 12.5;

  // フルハイトのスリムなステンレス筐体 (木目壁 y1-8 から 0.2 離して共面回避)
  const cabinPanel = box(panelM, panelX0, panelX1, panelFaceY, y1 - 8.2, 10, H - 10);
  cabinPanel.userData.elevatorPanel = true;
  // 中央のやや濃いヘアライン内板 (ボタン領域)
  box(panelDarkM, panelX0 + 5, panelX1 - 5, panelFaceY - 0.4, panelFaceY + 0.1, 66, 186);

  // 上部の黒プレート (用途・定員・SOS) + ステッカー類 (IMG_1540再現)
  const infoTex = canvasTex((q, cw, ch) => {
    q.fillStyle = '#0d0f12'; q.fillRect(0, 0, cw, ch);
    q.strokeStyle = 'rgba(255,255,255,.35)'; q.lineWidth = 2;
    q.beginPath(); q.moveTo(20, 46); q.lineTo(cw - 20, 46); q.stroke();
    q.fillStyle = '#f2f4f6'; q.font = 'bold 20px sans-serif'; q.textAlign = 'center';
    q.fillText('用途　乗用', cw / 2, 32);
    q.font = 'bold 19px sans-serif';
    q.fillText('定員 9名　積載 600kg', cw / 2, 74);
    // オレンジ色の SOS アイコン
    q.fillStyle = '#f05a28'; q.fillRect(46, 100, 60, 60);
    q.fillStyle = '#fff'; q.font = 'bold 20px sans-serif'; q.fillText('SOS', 76, 122);
    q.font = 'bold 22px sans-serif'; q.fillText('(', 76, 148);
    q.textAlign = 'left'; q.font = '13px sans-serif'; q.fillStyle = '#eef2f5';
    q.fillText('非常のとき', 118, 118);
    q.fillText('押しつづけてください', 118, 136);
    q.fillText('外部に連絡できます', 118, 154);
    // 下のアクセスナンバーステッカー
    q.fillStyle = '#474c52'; q.fillRect(42, 184, cw - 84, 52);
    q.fillStyle = '#f4f6f8'; q.textAlign = 'center'; q.font = 'bold 18px sans-serif';
    q.fillText('56-02820-001', cw / 2, 206);
    q.font = 'bold 16px sans-serif';
    q.fillText('☎ 03(3242)1194', cw / 2, 228);
    // 省エネステッカー
    q.fillStyle = '#9aa0a6'; q.fillRect(28, 248, cw - 56, 48);
    q.fillStyle = '#181a1d'; q.font = 'bold 13px sans-serif';
    q.fillText('<社員の皆さまへ>', cw / 2, 265);
    q.font = '12px sans-serif';
    q.fillText('ワンフロアの移動は階段をお勧めします', cw / 2, 284);
  }, 256, 310, false);
  const infoMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(panelW - 10, 39),
    new THREE.MeshBasicMaterial({ map: infoTex, side: THREE.DoubleSide })
  );
  // +Y 向き時に鏡像にならないよう rotation.set(Math.PI/2, Math.PI, 0)
  infoMesh.rotation.set(Math.PI / 2, Math.PI, 0);
  infoMesh.position.set(panelCX, panelFaceY - 0.6, 214);
  g.add(infoMesh);

  // 階数ボタン: 丸ボタンを正面向きで下から 1 → 2 → 3 → 4 → 5 に配置
  const btnRingM = floors.map(() => new THREE.MeshStandardMaterial({ color: 0xb8bec4, emissive: 0x000000, roughness: .35, metalness: .25, side: THREE.DoubleSide }));
  const btnFaceM = floors.map(() => new THREE.MeshStandardMaterial({ color: 0x5c6269, emissive: 0x1c2024, metalness: .22, roughness: .36, side: THREE.DoubleSide }));
  const btnLabelM = [];
  const btnBotZ = 108, btnTopZ = 166; // 間隔 14.5 (外径 10.4 の円同士がくっきり分離)
  for (let floorIndex = 0; floorIndex < floors.length; floorIndex++) {
    const z = btnBotZ + floorIndex * ((btnTopZ - btnBotZ) / Math.max(1, floors.length - 1));
    // 外側リング (軸=Y_gd で壁面に立てるため回転なし)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 1.2, 32), btnRingM[floorIndex]);
    ring.position.set(panelCX, panelFaceY - 1.0, z);
    ring.userData.floorIndex = floorIndex; ring.userData.elevatorButton = true;
    g.add(ring);
    // 内側の丸型ボタン面 (軸=Y_gd で壁面に立てるため回転なし)
    const b = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 1.8, 32), btnFaceM[floorIndex]);
    b.position.set(panelCX, panelFaceY - 1.3, z);
    b.userData.floorIndex = floorIndex; b.userData.elevatorButton = true;
    g.add(b);
    // 数字ラベル (下から 1, 2, 3, 4, 5 — 鏡像防止 rotation.set(Math.PI/2, Math.PI, 0))
    const numTex = canvasTex((q, cw, ch) => {
      q.clearRect(0, 0, cw, ch);
      q.fillStyle = '#ffffff';
      q.font = 'bold 80px Arial, sans-serif';
      q.textAlign = 'center'; q.textBaseline = 'middle';
      q.fillText(String(floorIndex + 1), cw / 2, ch / 2 + 3);
    }, 128, 128, false);
    const lMat = new THREE.MeshBasicMaterial({ map: numTex, color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    btnLabelM[floorIndex] = lMat;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2), lMat);
    label.rotation.set(Math.PI / 2, Math.PI, 0);
    label.position.set(panelCX, panelFaceY - 2.35, z);
    label.userData.floorIndex = floorIndex; label.userData.elevatorButton = true;
    g.add(label);
  }

  // 下部の開閉ボタン: viewer左(+X)に緑「ひらく ◄|►」、viewer右(-X)に濃灰「とじる ►|◄」
  const makeDoorBtnTex = (bg, symbol, caption) => canvasTex((q, cw, ch) => {
    q.fillStyle = bg; q.fillRect(0, 0, cw, ch);
    q.strokeStyle = '#ffffff'; q.lineWidth = 6; q.strokeRect(10, 10, cw - 20, ch - 44);
    q.fillStyle = '#ffffff'; q.font = 'bold 54px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle';
    q.fillText(symbol, cw / 2, (ch - 34) / 2);
    q.font = 'bold 26px sans-serif'; q.fillText(caption, cw / 2, ch - 20);
  }, 160, 150, false);

  const openBtn = new THREE.Mesh(
    new THREE.BoxGeometry(12, 1.8, 11),
    new THREE.MeshBasicMaterial({ map: makeDoorBtnTex('#1e8e4e', '◀|▶', 'ひらく') })
  );
  // ※viewer左 = +X、viewer右 = -X。箱前面にプレーンを貼って鏡像を防止
  openBtn.position.set(panelCX + 8, panelFaceY - 1.3, 82);
  openBtn.userData.doorAction = 'open';
  g.add(openBtn);
  const openLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 10.6),
    new THREE.MeshBasicMaterial({ map: makeDoorBtnTex('#1e8e4e', '◀|▶', 'ひらく'), side: THREE.DoubleSide })
  );
  openLabel.rotation.set(Math.PI / 2, Math.PI, 0);
  openLabel.position.set(panelCX + 8, panelFaceY - 2.35, 82);
  openLabel.userData.doorAction = 'open';
  g.add(openLabel);

  const closeBtn = new THREE.Mesh(
    new THREE.BoxGeometry(12, 1.8, 11),
    new THREE.MeshBasicMaterial({ map: makeDoorBtnTex('#2d3136', '▶|◀', 'とじる') })
  );
  closeBtn.position.set(panelCX - 8, panelFaceY - 1.3, 82);
  closeBtn.userData.doorAction = 'close';
  g.add(closeBtn);
  const closeLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 10.6),
    new THREE.MeshBasicMaterial({ map: makeDoorBtnTex('#2d3136', '▶|◀', 'とじる'), side: THREE.DoubleSide })
  );
  closeLabel.rotation.set(Math.PI / 2, Math.PI, 0);
  closeLabel.position.set(panelCX - 8, panelFaceY - 2.35, 82);
  closeLabel.userData.doorAction = 'close';
  g.add(closeLabel);

  const dyn = []; // 動く壁(当たり判定用: 床からの相対高さ)
  const wall = (ax, bx, ay, by, lz0, lz1, kind) => { const s = { cx: (ax + bx) / 2, cy: (ay + by) / 2, hw: (bx - ax) / 2, hh: (by - ay) / 2, a: 0, z0: 0, z1: 0, open: false, lz0, lz1, kind }; solids.push(s); dyn.push(s); return s; };
  wall(x0, x1, y0, y0 + 8, 0, H); wall(x0, x0 + 8, y0, y1, 0, H); wall(x1 - 8, x1, y0, y1, 0, H);
  wall(x0, doorX0, y1 - 8, y1, 0, H); wall(doorX1, x1, y1 - 8, y1, 0, H);
  const cabDoorSolid = wall(doorX0, doorX1, y1 - 8, y1, 0, 294, 'door');
  const floorEntry = { cx: (x0 + x1) / 2, cy: (y0 + y1 + 30) / 2, hw: (x1 - x0) / 2, hh: (y1 + 30 - y0) / 2, a: 0, top: cab.z / 100 }; floorBoxes.push(floorEntry);

  // --- 操作パネル(DOM補助UI: かご内のみ表示) ---
  let panel = null, callBtn = null, floorBtns = [];
  if (typeof document !== 'undefined') {
    // 画面右側にコンパクトな縦並び丸ボタン (下から 1 → 2 → 3 → 4 → 5)
    const panelCss = 'position:fixed;z-index:7;display:none;right:14px;bottom:88px;flex-direction:column-reverse;gap:6px;padding:8px 7px;background:rgba(40,44,50,.7);border:1px solid rgba(255,255,255,.26);border-radius:28px;backdrop-filter:blur(6px);';
    const roundBtnCss = 'pointer-events:auto;width:38px;height:38px;border-radius:50%;font:700 16px system-ui;color:#fff;background:rgba(92,98,105,.92);border:2px solid rgba(208,214,220,.85);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;box-shadow:0 2px 5px rgba(0,0,0,.35);';
    panel = document.createElement('div'); panel.style.cssText = panelCss;
    for (let k = 0; k < floors.length; k++) {
      const b = document.createElement('button');
      b.textContent = String(k + 1);
      b.setAttribute('aria-label', floors[k].name);
      b.style.cssText = roundBtnCss;
      b.onclick = e => { e.stopPropagation(); goTo(k); };
      b.onpointerdown = e => e.stopPropagation();
      panel.appendChild(b);
      floorBtns[k] = b;
    }
    callBtn = document.createElement('button'); callBtn.textContent = 'エレベーターを呼ぶ'; callBtn.style.cssText = 'position:fixed;z-index:7;display:none;left:50%;transform:translateX(-50%);bottom:26px;pointer-events:auto;font:600 18px system-ui;color:#fff;background:rgba(16,24,32,.86);border:1px solid rgba(255,255,255,.35);border-radius:14px;padding:12px 20px;';
    callBtn.onclick = e => { e.stopPropagation(); callHere(); }; callBtn.onpointerdown = e => e.stopPropagation();
    document.body.appendChild(panel); document.body.appendChild(callBtn);
  }
  let lastP = { gx: 0, gy: 0, feetZ: 0 };
  function nearestFloor(z) { let b = 0; floors.forEach((f, k) => { if (Math.abs(f.top - z) < Math.abs(floors[b].top - z)) b = k; }); return b; }
  function goTo(k) {
    if (!Number.isInteger(k) || k < 0 || k >= floors.length) return;
    if (k === cab.floorIdx && !cab.moving && cab.pending === null) { cab.doorRequested = true; return; }
    cab.doorRequested = false; cab.pending = k;
  }
  function openDoor() { if (!cab.moving && cab.pending === null) cab.doorRequested = true; }
  function closeDoor() { cab.doorRequested = false; }
  function callHere() { goTo(nearestFloor(lastP.feetZ)); }
  function callFloor(k) { goTo(k); }
  const landingOpen = k => !cab.moving && cab.pending === null && cab.floorIdx === k;

  return {
    cab, goTo, openDoor, closeDoor, callHere, callFloor,
    landingAmt: k => landingOpen(k) ? cab.doorAmt : 0,
    /** タップでエレベーターの扉・ボタンを押したとき */
    pickables: [g],
    floorForHit: hit => hit?.object?.userData?.elevatorButton ? hit.object.userData.floorIndex : null,
    doorActionForHit: hit => hit?.object?.userData?.doorAction || null,
    update(dt, P) {
      lastP = P;
      const inside = P.gx > x0 + 6 && P.gx < x1 - 6 && P.gy > y0 + 6 && P.gy < y1 - 2 && Math.abs(P.feetZ - cab.z) < 100;
      // 扉が閉まってから移動を開始
      if (cab.pending !== null && cab.doorAmt < .05) { cab.target = cab.pending; cab.pending = null; cab.moving = cab.target !== cab.floorIdx; }
      if (cab.moving) {
        const tz = floors[cab.target].top, dz = tz - cab.z;
        cab.z += Math.sign(dz) * Math.min(Math.abs(dz), CAB_SPEED * dt);
        if (Math.abs(tz - cab.z) < .01) { cab.z = tz; cab.moving = false; cab.floorIdx = cab.target; cab.doorRequested = true; }
      }
      // ドアは呼び出し/階数ボタン/開閉ボタン操作後だけ開閉する
      const wantOpen = cab.doorRequested && !cab.moving && cab.pending === null;
      cab.doorAmt = clamp01(cab.doorAmt + (wantOpen ? 1 : -1) * dt * 1.8);
      cab.inside = inside;
      g.position.z = cab.z; floorEntry.top = cab.z / 100;
      // かご内扉も壁ポケットへ完全収納
      const remain = Math.max(0.001, 1 - cab.doorAmt);
      dlGroup.scale.x = remain; dlGroup.visible = cab.doorAmt < 0.99;
      drGroup.scale.x = remain; drGroup.visible = cab.doorAmt < 0.99;
      for (const s of dyn) { s.z0 = cab.z + s.lz0; s.z1 = cab.z + s.lz1; }
      cabDoorSolid.open = cab.doorAmt > .55;
      // UI と発光ボタン更新
      if (panel) {
        panel.style.display = inside ? 'flex' : 'none';
        callBtn.style.display = 'none';
        floorBtns.forEach((b, k) => {
          const active = (k === cab.floorIdx && !cab.moving && cab.pending === null) || (cab.pending === k) || (cab.moving && cab.target === k);
          b.style.background = active ? '#6a523c' : 'rgba(92,98,105,.92)';
          b.style.borderColor = active ? '#ff9d2a' : 'rgba(208,214,220,.85)';
          b.style.boxShadow = active ? '0 0 12px rgba(255,157,42,.95), inset 0 0 8px rgba(255,180,70,.35)' : '0 2px 6px rgba(0,0,0,.35)';
          b.style.color = active ? '#ffd06b' : '#ffffff';
          b.disabled = cab.moving || cab.pending !== null;
        });
      }
      for (let floorIndex = 0; floorIndex < floors.length; floorIndex++) {
        const active = (floorIndex === cab.floorIdx && !cab.moving && cab.pending === null) || (cab.pending === floorIndex) || (cab.moving && cab.target === floorIndex);
        btnRingM[floorIndex].color.setHex(active ? 0xffa62b : 0xb8bec4);
        btnRingM[floorIndex].emissive.setHex(active ? 0xff8c1a : 0x000000);
        btnRingM[floorIndex].emissiveIntensity = active ? 1.8 : 0;
        btnFaceM[floorIndex].color.setHex(active ? 0x5c4734 : 0x5c6269);
        btnFaceM[floorIndex].emissive.setHex(active ? 0x45280a : 0x1c2024);
        btnLabelM[floorIndex].color.setHex(active ? 0xffd066 : 0xffffff);
      }
      return { inside, riding: inside && (cab.moving || cab.pending !== null), cabZ: cab.z };
    },
  };
}

/** 引き出しを列ごとに連結した外接箱(当たり判定・天板用)。aabbOf(i) は gd.js の instanceAABB */
export function drawerRuns(drawers, aabbOf) {
  const cols = new Map();
  for (const d of drawers) {
    const ab = aabbOf(d), alongX = (d.angle % 180) === 0;
    const key = (alongX ? 'x|' + Math.round(ab.cy) : 'y|' + Math.round(ab.cx));
    const c = cols.get(key) || cols.set(key, { alongX, ivs: [], z0: 1e9, z1: -1e9, cross: alongX ? [ab.miny, ab.maxy] : [ab.minx, ab.maxx] }).get(key);
    c.ivs.push(alongX ? [ab.minx, ab.maxx] : [ab.miny, ab.maxy]); c.z0 = Math.min(c.z0, ab.z0); c.z1 = Math.max(c.z1, ab.z1);
  }
  const runs = [];
  for (const c of cols.values()) {
    c.ivs.sort((a, b) => a[0] - b[0]);
    let cur = null;
    for (const iv of c.ivs) { if (cur && iv[0] <= cur[1] + 2) cur[1] = Math.max(cur[1], iv[1]); else { cur = [iv[0], iv[1]]; runs.push({ alongX: c.alongX, a0: cur[0], a1: cur[1], cross: c.cross, z0: c.z0, z1: c.z1, iv: cur }); } }
  }
  return runs.map(r => r.alongX ? { minx: r.iv[0], maxx: r.iv[1], miny: r.cross[0], maxy: r.cross[1], z0: r.z0, z1: r.z1 } : { minx: r.cross[0], maxx: r.cross[1], miny: r.iv[0], maxy: r.iv[1], z0: r.z0, z1: r.z1 });
}

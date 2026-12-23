// 動くもの: 引き出し(1個ずつ開閉) / ドア(近づくと自動で開く) / エレベーター
// 座標は GDevelop 座標(x=東, y=南, z=上, 単位はGDのpx。100=1m)。three の world グループ(反射行列つき)の中に入れる。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plainUV } from './gd.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const distXY = (P, a) => Math.hypot(Math.max(a.minx - P.gx, 0, P.gx - a.maxx), Math.max(a.miny - P.gy, 0, P.gy - a.maxy));

/* ------------------------------------------------------------------ 引き出し */
const BARS = [[0, 57, 12.5, 60, 4, 5], [0, 57, -12.5, 60, 4, 5], [-27.5, 57, 0, 5, 4, 20], [27.5, 57, 0, 5, 4, 20]];   // 飛び出した枠(前面=+y側)
const DRAWER_TRAVEL = 46, DRAWER_SPEED = 3.4;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _zAxis = new THREE.Vector3(0, 0, 1);

export function createDrawers(world, drawers, mats) {
  const pickables = [], active = new Set();
  const frameGeo = mergeGeometries(BARS.map(([lx, ly, lz, w, h, d]) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(lx, ly, lz); return g; }));
  function write(r) {
    const off = r.amt * DRAWER_TRAVEL;
    _p.set(r.cx - Math.sin(r.a) * off, r.cy + Math.cos(r.a) * off, r.cz);
    _q.setFromAxisAngle(_zAxis, r.a); _m.compose(_p, _q, _s);
    r.mesh.setMatrixAt(r.id, _m); r.mesh.instanceMatrix.needsUpdate = true;
    if (r.fm) { r.fm.setMatrixAt(r.id, _m); r.fm.instanceMatrix.needsUpdate = true; }
  }
  for (let v = 0; v < 4; v++) {
    const list = drawers.filter(d => d.variant === v); if (!list.length) continue;
    const g = new THREE.BoxGeometry(60, 110, 30);                       // 局所: x=幅60 / y=奥行110(+y=前面) / z=高さ30
    const uv = g.getAttribute('uv');
    for (let m = 0; m < 6; m++) for (let k = 0; k < 4; k++) { const [u, w] = plainUV(m, k, 'Z'); uv.setXY(m * 4 + k, u, w); }
    const mesh = new THREE.InstancedMesh(g, [mats.side, mats.side, mats.front[v], mats.side, mats.side, mats.side], list.length);
    const fm = v !== 3 ? new THREE.InstancedMesh(frameGeo, mats.frame, list.length) : null;
    const recs = list.map((d, id) => { const r = { mesh, fm, id, cx: d.x + d.w / 2, cy: d.y + d.h / 2, cz: d.z + d.d / 2, a: d.angle * Math.PI / 180, amt: 0, target: 0 }; write(r); return r; });
    for (const o of [mesh, fm]) if (o) { o.frustumCulled = false; o.userData.drawerRecs = recs; world.add(o); pickables.push(o); o.computeBoundingSphere(); }
  }
  return {
    pickables,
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
  for (const d of doors) {
    d.amt = 0; d.base = d.group.position.clone();
    d.solid = { cx: (d.aabb.minx + d.aabb.maxx) / 2, cy: (d.aabb.miny + d.aabb.maxy) / 2, hw: (d.aabb.maxx - d.aabb.minx) / 2, hh: (d.aabb.maxy - d.aabb.miny) / 2, a: 0, z0: d.aabb.z0, z1: d.aabb.z1, open: false };
    solids.push(d.solid); world.add(d.group);
  }
  return {
    doors,
    update(dt, P, elev) {
      for (const d of doors) {
        if (d.kind === 'elev') d.amt = elev ? elev.landingAmt(d.elevIdx) : 0;
        else {
          const dist = distXY(P, d.aabb), sameFloor = P.feetZ >= d.aabb.z0 - 120 && P.feetZ <= d.aabb.z1;
          let want = d.target ?? 0;
          if (sameFloor && dist < 230) want = 1; else if (!sameFloor || dist > 330) want = 0;
          // 開き戸: 開き始めた瞬間に、プレイヤーのいる側(手前)へ開く向きを決める
          if (d.kind === 'swing' && want === 1 && (d.target ?? 0) === 0) d.swing = Math.sign((P.gx - d.center.x) * d.nrm.x + (P.gy - d.center.y) * d.nrm.y) || 1;
          d.target = want; d.amt = clamp01(d.amt + Math.sign(want - d.amt) * dt * (d.kind === 'swing' ? 1.9 : 2.6));
        }
        if (d.kind === 'swing') d.group.rotation.z = (d.swing || 1) * d.amt * Math.PI / 2;               // 蝶番まわりに90°まで回転
        else { d.group.position.copy(d.base); d.group.position[d.axis] += d.dir * d.len * d.amt; }          // スライド
        d.solid.open = d.amt > .55;
      }
    },
  };
}

/* ------------------------------------------------------------------ エレベーター */
const CAB_SPEED = 260;      // GD単位/秒
export function createElevator(world, cfg, solids, floorBoxes, doorsByFloor) {
  const { x0, x1, y0, y1, doorX0, doorX1, floors } = cfg, H = 330;
  const cab = { z: floors[cfg.startIdx].top, floorIdx: cfg.startIdx, target: cfg.startIdx, moving: false, pending: null, doorAmt: 0, inside: false };
  const g = new THREE.Group(); g.position.z = cab.z; world.add(g);
  const mk = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: 0 });
  const wallM = mk(0xcfd3d8), floorM = mk(0x55565c), doorM = mk(0x6c7076), lightM = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const box = (m, ax, bx, ay, by, az, bz) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, by - ay, bz - az), m); mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); g.add(mesh); return mesh; };
  box(floorM, x0, x1, y0, y1 + 20, -12, 0);                                    // 床(手前は床板と重なるよう少し延長)
  box(wallM, x0, x1, y0, y0 + 8, 0, H); box(wallM, x0, x0 + 8, y0, y1, 0, H); box(wallM, x1 - 8, x1, y0, y1, 0, H);
  box(wallM, x0, doorX0, y1 - 8, y1, 0, H); box(wallM, doorX1, x1, y1 - 8, y1, 0, H); box(wallM, doorX0, doorX1, y1 - 8, y1, 250, H);
  box(wallM, x0, x1, y0, y1, H, H + 8); box(lightM, x0 + 40, x1 - 40, y0 + 40, y1 - 40, H - 1, H);       // 天井+照明
  const mid = (doorX0 + doorX1) / 2, halfW = (doorX1 - doorX0) / 2;
  const dl = box(doorM, doorX0, mid, y1 - 6, y1 - 1, 0, 250), dr = box(doorM, mid, doorX1, y1 - 6, y1 - 1, 0, 250);
  const dyn = [];                                                                // 動く壁(当たり判定用: 床からの相対高さ)
  const wall = (ax, bx, ay, by, lz0, lz1, kind) => { const s = { cx: (ax + bx) / 2, cy: (ay + by) / 2, hw: (bx - ax) / 2, hh: (by - ay) / 2, a: 0, z0: 0, z1: 0, open: false, lz0, lz1, kind }; solids.push(s); dyn.push(s); return s; };
  wall(x0, x1, y0, y0 + 8, 0, H); wall(x0, x0 + 8, y0, y1, 0, H); wall(x1 - 8, x1, y0, y1, 0, H);
  wall(x0, doorX0, y1 - 8, y1, 0, H); wall(doorX1, x1, y1 - 8, y1, 0, H);
  const cabDoorSolid = wall(doorX0, doorX1, y1 - 8, y1, 0, 250, 'door');
  const floorEntry = { cx: (x0 + x1) / 2, cy: (y0 + y1 + 20) / 2, hw: (x1 - x0) / 2, hh: (y1 + 20 - y0) / 2, a: 0, top: cab.z / 100 }; floorBoxes.push(floorEntry);

  // --- 操作パネル(DOM) ---
  let panel = null, callBtn = null, floorBtns = [];
  if (typeof document !== 'undefined') {
    const css = 'position:fixed;z-index:7;display:none;left:50%;transform:translateX(-50%);gap:10px;';
    const btnCss = 'pointer-events:auto;font:600 20px system-ui;color:#fff;background:rgba(16,24,32,.86);border:1px solid rgba(255,255,255,.35);border-radius:14px;padding:14px 22px;min-width:74px;';
    panel = document.createElement('div'); panel.style.cssText = css + 'bottom:26px;';
    for (let k = floors.length - 1; k >= 0; k--) { const b = document.createElement('button'); b.textContent = floors[k].name; b.style.cssText = btnCss; b.onclick = e => { e.stopPropagation(); goTo(k); }; b.onpointerdown = e => e.stopPropagation(); panel.appendChild(b); floorBtns[k] = b; }
    callBtn = document.createElement('button'); callBtn.textContent = 'エレベーターを呼ぶ'; callBtn.style.cssText = css + btnCss + 'bottom:26px;';
    callBtn.onclick = e => { e.stopPropagation(); callHere(); }; callBtn.onpointerdown = e => e.stopPropagation();
    document.body.appendChild(panel); document.body.appendChild(callBtn);
  }
  let lastP = { gx: 0, gy: 0, feetZ: 0 };
  function nearestFloor(z) { let b = 0; floors.forEach((f, k) => { if (Math.abs(f.top - z) < Math.abs(floors[b].top - z)) b = k; }); return b; }
  function goTo(k) { if (k === cab.floorIdx && !cab.moving) return; cab.pending = k; }
  function callHere() { goTo(nearestFloor(lastP.feetZ)); }
  const landingOpen = k => !cab.moving && cab.pending === null && cab.floorIdx === k;

  return {
    cab, goTo, callHere,
    landingAmt: k => landingOpen(k) ? cab.doorAmt : 0,
    /** タップでエレベーターの扉・ボタンを押したとき */
    pickables: [g],
    update(dt, P) {
      lastP = P;
      const inside = P.gx > x0 + 8 && P.gx < x1 - 8 && P.gy > y0 + 8 && P.gy < y1 - 30 && Math.abs(P.feetZ - cab.z) < 80;   // 扉の線より奥にいるとき=乗車中
      // 扉が閉まってから移動を開始
      if (cab.pending !== null && cab.doorAmt < .05) { cab.target = cab.pending; cab.pending = null; cab.moving = cab.target !== cab.floorIdx; }
      if (cab.moving) {
        const tz = floors[cab.target].top, dz = tz - cab.z;
        cab.z += Math.sign(dz) * Math.min(Math.abs(dz), CAB_SPEED * dt);
        if (Math.abs(tz - cab.z) < .01) { cab.z = tz; cab.moving = false; cab.floorIdx = cab.target; }
      }
      let wantOpen = false;
      if (!cab.moving && cab.pending === null) {
        const door = doorsByFloor[cab.floorIdx], fl = floors[cab.floorIdx];
        wantOpen = inside || (door && Math.abs(P.feetZ - fl.top) < 150 && distXY(P, door.aabb) < 380);
      }
      cab.doorAmt = clamp01(cab.doorAmt + (wantOpen ? 1 : -1) * dt * 1.8);
      cab.inside = inside;
      g.position.z = cab.z; floorEntry.top = cab.z / 100;
      dl.position.x = (doorX0 + mid) / 2 - halfW * .5 * cab.doorAmt; dr.position.x = (mid + doorX1) / 2 + halfW * .5 * cab.doorAmt;
      for (const s of dyn) { s.z0 = cab.z + s.lz0; s.z1 = cab.z + s.lz1; }
      cabDoorSolid.open = cab.doorAmt > .55;
      // UI
      if (panel) {
        const nearLanding = !inside && doorsByFloor.some((d, k) => d && Math.abs(P.feetZ - floors[k].top) < 150 && distXY(P, d.aabb) < 520);
        panel.style.display = inside ? 'flex' : 'none';
        callBtn.style.display = nearLanding && !landingOpen(nearestFloor(P.feetZ)) ? 'block' : 'none';
        floorBtns.forEach((b, k) => { b.style.background = k === cab.floorIdx && !cab.moving ? 'rgba(220,120,30,.92)' : 'rgba(16,24,32,.86)'; });
      }
      return { inside, riding: inside && (cab.moving || cab.pending !== null), cabZ: cab.z };
    },
  };
}

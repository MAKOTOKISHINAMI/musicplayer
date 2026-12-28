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


/** 引き出し本体: 前面パネル(窓付きの絵) + 底 + 左右の側板 + 背板。上は開いていて物を入れられる */
function trayGeometry() {
  const parts = [], isFront = [];
  const add = (w, h, d, x, y, z, front = false) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv');
    for (let m = 0; m < 6; m++) for (let k = 0; k < 4; k++) { const [u, v] = plainUV(m, k, 'Z'); uv.setXY(m * 4 + k, u, v); }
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
    const g = trayGeometry();                                           // 局所: x=幅60 / y=奥行110(+y=前面) / z=高さ30。上が開いた箱
    const mesh = new THREE.InstancedMesh(g, [mats.side, mats.front[v]], list.length);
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
  const cab = { z: floors[cfg.startIdx].top, floorIdx: cfg.startIdx, target: cfg.startIdx, moving: false, pending: null, doorAmt: 0, doorRequested: false, inside: false };
  const g = new THREE.Group(); g.position.z = cab.z; world.add(g);
  const mk = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: 0 });
  const wallM = mk(0xcfd3d8), floorM = mk(0x55565c), doorM = mk(0x8a5a32), lightM = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const box = (m, ax, bx, ay, by, az, bz) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, by - ay, bz - az), m); mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); g.add(mesh); return mesh; };
  // 内装仕上げ：左右=グレーフェルト、背面=中央鏡+左右木目、扉=横目木、枠=ステンレス
  const canvasTex=(draw)=>{ const c=document.createElement('canvas'); c.width=512;c.height=512;const q=c.getContext('2d');draw(q);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t; };
  const woodTex=canvasTex(q=>{q.fillStyle='#9a6536';q.fillRect(0,0,512,512);for(let y=0;y<512;y+=9){q.strokeStyle=y%27===0?'rgba(55,28,10,.25)':'rgba(245,190,120,.16)';q.lineWidth=1.5;q.beginPath();q.moveTo(0,y);for(let x=0;x<=512;x+=32)q.lineTo(x,y+Math.sin((x+y)*.025)*2);q.stroke();}});
  const feltTex=canvasTex(q=>{q.fillStyle='#777b7e';q.fillRect(0,0,512,512);for(let k=0;k<12000;k++){const v=100+Math.random()*80;q.fillStyle='rgba('+v+','+v+','+v+',.18)';q.fillRect(Math.random()*512,Math.random()*512,1,2);}});
  const woodM=new THREE.MeshStandardMaterial({map:woodTex,roughness:.82,metalness:0}), feltM=new THREE.MeshStandardMaterial({map:feltTex,roughness:1,metalness:0}), steelM=new THREE.MeshStandardMaterial({color:0xb9c0c4,metalness:.82,roughness:.28}), mirrorM=new THREE.MeshStandardMaterial({color:0xbac4ca,metalness:.92,roughness:.12});
  box(floorM, x0, x1, y0, y1 + 20, -12, 0);
  // 背面：左右木目パネルと中央鏡（y0側）
  box(woodM,x0,x0+105,y0,y0+8,0,H); box(woodM,x1-105,x1,y0,y0+8,0,H);
  box(mirrorM,x0+105,x1-105,y0-1,y0+3,35,H-25);
  // 左右側面はフェルト張り
  box(feltM,x0,x0+8,y0,y1,0,H); box(feltM,x1-8,x1,y0,y1,0,H);
  // 扉まわりの壁面も木目で統一
  box(woodM,x0,doorX0,y1-8,y1,0,H); box(woodM,doorX1,x1,y1-8,y1,0,H); box(woodM,doorX0,doorX1,y1-8,y1,250,H);
  box(steelM,doorX0-8,doorX0,y1-12,y1+2,0,260); box(steelM,doorX1,doorX1+8,y1-12,y1+2,0,260);
  box(wallM,x0,x1,y0,y1,H,H+8); box(lightM,x0+40,x1-40,y0+40,y1-40,H-1,H);
  const mid = (doorX0 + doorX1) / 2, halfW = (doorX1 - doorX0) / 2;
  const dl = box(woodM, doorX0, mid, y1 - 6, y1 - 1, 0, 250), dr = box(woodM, mid, doorX1, y1 - 6, y1 - 1, 0, 250);
  // 横木目は左右の可動扉自身のテクスチャだけで表現する。
  // 開扉時に開口部へ横線が残らないよう、固定の横桟は設けない。
  // かご内操作盤：扉の右隣に縦長のステンレスパネルを設置（左側面には大型ボタンを置かない）。
  const panelM = new THREE.MeshStandardMaterial({ color: 0xbfc6ca, metalness: .86, roughness: .26 });
  const btnM = floors.map(() => new THREE.MeshStandardMaterial({ color: 0x858e94, emissive: 0x171717, metalness: .72, roughness: .28 }));
  const panelX0 = doorX1 + 18, panelX1 = Math.min(x1 - 14, doorX1 + 104);
  const panelZ0 = 54, panelZ1 = 278;
  const cabinPanel = box(panelM, panelX0, panelX1, y1 - 15, y1 - 7, panelZ0, panelZ1);
  cabinPanel.userData.elevatorPanel = true;
  const cabinButtons = floors.map((_, k) => {
    // 上から5F→4F→3F→2F→1F。floorIndexは元の階配列に対応させる。
    const floorIndex = floors.length - 1 - k, fl = floors[floorIndex];
    const z = panelZ1 - 28 - k * ((panelZ1 - panelZ0 - 56) / Math.max(1, floors.length - 1));
    // 円形の階数ボタンは操作盤の正面（扉側）を向ける。
    const b = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 5, 32), btnM[k]);
    b.position.set((panelX0 + panelX1) / 2, y1 - 19, z);
    b.userData.floorIndex = floorIndex; b.userData.elevatorButton = true; g.add(b);
    const c=document.createElement('canvas'); c.width=128; c.height=64; const q=c.getContext('2d');
    q.clearRect(0,0,128,64); q.fillStyle='#263139'; q.font='bold 38px Arial'; q.textAlign='center'; q.textBaseline='middle'; q.fillText(fl.name,64,33);
    const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
    const label=new THREE.Mesh(new THREE.PlaneGeometry(18,9),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
    label.rotation.x=Math.PI/2; label.position.set((panelX0 + panelX1) / 2, y1 - 22, z); g.add(label);
    return b;
  });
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
  function goTo(k) { if (!Number.isInteger(k) || k < 0 || k >= floors.length) return; if (k === cab.floorIdx && !cab.moving && cab.pending === null) { cab.doorRequested = true; return; } cab.doorRequested = false; cab.pending = k; }
  function callHere() { goTo(nearestFloor(lastP.feetZ)); }
  function callFloor(k) { goTo(k); }
  const landingOpen = k => !cab.moving && cab.pending === null && cab.floorIdx === k;

  return {
    cab, goTo, callHere, callFloor,
    landingAmt: k => landingOpen(k) ? cab.doorAmt : 0,
    /** タップでエレベーターの扉・ボタンを押したとき */
    pickables: [g],
    floorForHit: hit => hit?.object?.userData?.elevatorButton ? hit.object.userData.floorIndex : null,
    update(dt, P) {
      lastP = P;
      const inside = P.gx > x0 + 8 && P.gx < x1 - 8 && P.gy > y0 + 8 && P.gy < y1 - 10 && Math.abs(P.feetZ - cab.z) < 100;   // 扉の線より奥にいるとき=乗車中
      // 扉が閉まってから移動を開始
      if (cab.pending !== null && cab.doorAmt < .05) { cab.target = cab.pending; cab.pending = null; cab.moving = cab.target !== cab.floorIdx; }
      if (cab.moving) {
        const tz = floors[cab.target].top, dz = tz - cab.z;
        cab.z += Math.sign(dz) * Math.min(Math.abs(dz), CAB_SPEED * dt);
        if (Math.abs(tz - cab.z) < .01) { cab.z = tz; cab.moving = false; cab.floorIdx = cab.target; cab.doorRequested = true; }
      }
      // ドアは近づいただけでは開かない。呼び出し/階数ボタン操作後だけ開閉する。
      const wantOpen = cab.doorRequested && !cab.moving && cab.pending === null;
      cab.doorAmt = clamp01(cab.doorAmt + (wantOpen ? 1 : -1) * dt * 1.8);
      cab.inside = inside;
      g.position.z = cab.z; floorEntry.top = cab.z / 100;
      dl.position.x = (doorX0 + mid) / 2 - halfW * .5 * cab.doorAmt; dr.position.x = (mid + doorX1) / 2 + halfW * .5 * cab.doorAmt;
      for (const s of dyn) { s.z0 = cab.z + s.lz0; s.z1 = cab.z + s.lz1; }
      cabDoorSolid.open = cab.doorAmt > .55;
      // UI
      if (panel) {
        panel.style.display = inside ? 'flex' : 'none';
        callBtn.style.display = 'none'; // 2Fの固定呼び出しスイッチを使用
        floorBtns.forEach((b, k) => { b.style.background = k === cab.floorIdx && !cab.moving ? 'rgba(220,120,30,.92)' : 'rgba(16,24,32,.86)'; b.disabled = cab.moving || cab.pending !== null; });
        btnM.forEach((m,k)=>{ const active=k===cab.floorIdx && !cab.moving; m.color.setHex(active?0xf1d9c5:0x777f88); m.emissive.setHex(active?0xe9c9ae:0x171717); m.emissiveIntensity=active?.65:.08; });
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

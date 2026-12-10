// TeknikDepo – deponun 3B görünümü (Three.js). Birim: santimetre.
// Raflar: ızgara gözler, raf üstü kutuları, raf dibi (zemin) kutuları. Aranan parçanın yeri turuncu yanar ve üstünde işaret belirir.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const PALETTES = {
  light: {
    bg: 0xf4f2ee, floor: 0xebe7df, gridMajor: 0xcfc9bd, gridMinor: 0xe0dbd1, sky: 0xffffff, ground: 0xd8d2c6,
    post: 0x5f6873, shelf: 0xaeb6bf, pad: 0xd9dde2,
    box: 0xc8a06c, boxTape: 0xb08957, cabinet: 0x8fa3b8, drawer: 0xe6edf4, item: 0x7d8b99,
    hit: 0xe8590c, floorZone: 0xd7e3ec, door: 0x9c7a55, window: 0xa9cbe3, table: 0xb9a58a, misc: 0xc9c4ba, wall: 0xa8a49c,
  },
  dark: {
    bg: 0x161719, floor: 0x1f2124, gridMajor: 0x3a3d42, gridMinor: 0x2a2c30, sky: 0xc9d2dc, ground: 0x2a2c30,
    post: 0x8a939e, shelf: 0x5d656e, pad: 0x3a3f45,
    box: 0xa47e4c, boxTape: 0x86663d, cabinet: 0x52667a, drawer: 0xaeb9c5, item: 0x8794a1,
    hit: 0xff6a1f, floorZone: 0x2b3944, door: 0x7a6044, window: 0x4c7795, table: 0x75664f, misc: 0x46443e, wall: 0x5a5d63,
  },
};
let theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
let C = PALETTES[theme];
const LEG = 30, TOP = 28; // raf dibi yüksekliği (zemin bölgesi), raf üstü kutu yüksekliği
const WALL_H = 250;
const ITEM_NAMES = { wall: 'Duvar', door: 'Kapı', window: 'Pencere', table: 'Masa', text: 'Yazı', floor: 'Alan' };

let st = null;
const mats = {};
const mat = (key, color, extra = {}) => mats[key] || (mats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...extra }));
const hitMat = new THREE.MeshStandardMaterial({ color: C.hit, emissive: C.hit, emissiveIntensity: 0.6, roughness: 0.5 });
function setTheme(t) {
  theme = t === 'light' ? 'light' : 'dark'; C = PALETTES[theme];
  for (const k of Object.keys(mats)) { mats[k].dispose(); delete mats[k]; }
  hitMat.color.set(C.hit); hitMat.emissive.set(C.hit);
  if (!st) return;
  st.scene.background = new THREE.Color(C.bg);
  st.hemi.color.set(C.sky); st.hemi.groundColor.set(C.ground); st.hemi.intensity = theme === 'dark' ? 1.0 : 1.4;
  if (st.data) { build(st.data); setHits(st.hits); }
}

function labelTexture(text, { size = 64, color = '#1c1b19', bg = null, weight = 600, pad = 14 } = {}) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const font = `${weight} ${size}px "Inter","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2, hgt = Math.ceil(size * 1.35) + pad;
  cv.width = w; cv.height = hgt;
  ctx.font = font;
  if (bg) { ctx.fillStyle = bg; const r = 10; ctx.beginPath(); ctx.roundRect(0, 0, w, hgt, r); ctx.fill(); }
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, pad, hgt / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, aspect: w / hgt };
}
function sprite(text, height, opts) {
  const { tex, aspect } = labelTexture(text, opts);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(height * aspect, height, 1); s.renderOrder = 10;
  return s;
}
function plateLabel(text, height) { // rafın ön yüzüne yapışık yazı
  const { tex, aspect } = labelTexture(text, { size: 48, color: '#1c1b19', bg: 'rgba(255,255,255,0.92)', weight: 700, pad: 8 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(height * aspect, height), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}
function box(w, hgt, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, w), Math.max(0.5, hgt), Math.max(0.5, d)), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function build(data) {
  const root = st.root;
  // eskileri temizle
  root.traverse((o) => {
    if (o.userData?.solid) o.material = o.userData.solid; // saydamlaştırılmışsa asıl malzemesine dön
    if (o.geometry) o.geometry.dispose();
    if (o.material && !Object.values(mats).includes(o.material) && o.material !== hitMat) { o.material.map?.dispose(); o.material.dispose(); }
  });
  root.clear();
  for (const g of st.ghostCache?.values() || []) g.dispose();
  st.ghostCache = new Map();
  st.places = new Map(); st.pickables = []; st.rackTop = new Map(); st.roomBounds = new Map(); st.fades = [];
  const rooms = data.rooms || [{ id: 0, name: '', racks: data.racks || [], items: data.items || [] }];
  const many = rooms.length > 1, PAD = 120, GAP = 320;
  const all = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  let offX = 0;
  // Her depo kendi grubunda çizilir; depolar soldan sağa, aralarında boşlukla dizilir
  for (const room of rooms) {
    const rg = new THREE.Group(); rg.userData = { isRoom: true, roomId: room.id }; root.add(rg);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    const extend = (x, z) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); };

    for (const rk of room.racks) {
      const W = rk.col_w.reduce((a, b) => a + b, 0), D = rk.depth, H = rk.row_h.reduce((a, b) => a + b, 0);
      const g = new THREE.Group();
      g.position.set(rk.x + W / 2, 0, rk.y + D / 2);
      g.rotation.y = -rk.rot * Math.PI / 180;
      g.userData = { kind: 'rack', id: rk.id, hw: W / 2, hd: D / 2, label: `${rk.name} rafı` };
      rg.add(g);
      const corners = [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]];
      for (const [x, z] of corners) { const p = g.localToWorld(new THREE.Vector3(x, 0, z)); extend(p.x, p.z); }

      // dikmeler
      const xs = [-W / 2]; let acc = -W / 2; for (const w of rk.col_w) { acc += w; xs.push(acc); }
      for (const x of xs) for (const z of [D / 2 - 1.5, -D / 2 + 1.5]) {
        const p = box(3, LEG + H + 2, 3, mat('post', C.post, { metalness: 0.4, roughness: 0.5 }));
        p.position.set(x, (LEG + H + 2) / 2, z); g.add(p);
      }
      // raf tablaları (en alt + her kat altı + en üst)
      const ys = [LEG]; let y = LEG; for (let r = rk.nrows - 1; r >= 0; r--) { y += rk.row_h[r]; ys.push(y); }
      for (const yy of ys) { const s = box(W + 2, 2, D, mat('shelf', C.shelf, { metalness: 0.3, roughness: 0.6 })); s.position.set(0, yy - 1, 0); g.add(s); }
      const rowBottom = (r) => { let b = LEG; for (let k = rk.nrows - 1; k > r; k--) b += rk.row_h[k]; return b; };
      const colLeft = (c) => xs[c];

      for (const cell of rk.cells) {
        let x0, w, y0, hgt;
        if (cell.zone === 'grid') { x0 = colLeft(cell.c); w = rk.col_w[cell.c]; y0 = rowBottom(cell.r); hgt = rk.row_h[cell.r] - 2; }
        else if (cell.zone === 'top') { x0 = -W / 2; w = W; y0 = LEG + H; hgt = TOP; }
        else if (cell.zone === 'row') { x0 = -W / 2; w = W; y0 = rowBottom(cell.r); hgt = rk.row_h[cell.r] - 2; }
        else { x0 = -W / 2; w = W; y0 = 0; hgt = LEG - 3; }
        buildCell(g, cell, x0, w, y0, hgt, D);
        // göz etiketi (ön yüzde, sol üst)
        if (cell.zone === 'grid' || cell.zone === 'row') {
          const lb = plateLabel(cell.code, Math.min(7, rk.row_h[cell.r] * 0.2));
          const bb = new THREE.Box3().setFromObject(lb); const lw = bb.max.x - bb.min.x;
          lb.position.set(x0 + 2 + lw / 2, y0 + hgt - Math.min(7, rk.row_h[cell.r] * 0.2) / 2 - 1, D / 2 + 1.2);
          g.add(lb);
        }
      }
      const name = sprite(`${rk.name}`, 26, { size: 96, color: '#ffffff', bg: '#1c1b19', weight: 700, pad: 22 });
      name.position.set(0, LEG + H + TOP + 30, 0); g.add(name);
      st.rackTop.set(rk.id, LEG + H + TOP);
    }

    for (const it of room.items) {
      const g = new THREE.Group();
      g.position.set(it.x + it.w / 2, 0, it.y + it.h / 2); g.rotation.y = -it.rot * Math.PI / 180;
      g.userData = { kind: 'item', id: it.id, hw: it.w / 2, hd: it.h / 2, itemKind: it.kind, label: it.label || ITEM_NAMES[it.kind] || 'Nesne' };
      rg.add(g);
      // duvar/kapı/pencere: kendi malzemesi olsun ki kamera dışarıdan bakınca saydamlaşabilsin
      const fadeMat = (key, color, op = 1) => { const m = mat(key, color).clone(); m.transparent = true; m.opacity = op; return m; };
      extend(it.x, it.y); extend(it.x + it.w, it.y + it.h);
      let m;
      if (it.kind === 'floor') {
        m = box(it.w, 1, it.h, mat('floorZone', C.floorZone)); m.position.y = 0.5; m.castShadow = false;
        for (let i = 0; i < Math.min(it.n, 6); i++) { const b = box(22, 18, 22, mat('box', C.box)); b.position.set(-it.w / 2 + 18 + (i % 3) * 28, 9, -it.h / 2 + 18 + Math.floor(i / 3) * 28); g.add(b); }
      } else if (it.kind === 'wall') { m = box(it.w, WALL_H, Math.max(6, it.h), fadeMat('wall', C.wall)); m.position.y = WALL_H / 2; }
      else if (it.kind === 'door') { m = box(it.w, 205, Math.max(4, it.h) + 2, fadeMat('door', C.door)); m.position.y = 102; }
      else if (it.kind === 'window') { m = box(it.w, 110, Math.max(4, it.h) + 2, fadeMat('window', C.window, 0.55)); m.position.y = 145; }
      if (m && (it.kind === 'wall' || it.kind === 'door' || it.kind === 'window')) {
        m.userData.fade = true; st.fades.push({ m, g, room: room.id, base: m.material.opacity, cur: m.material.opacity });
      }
      else if (it.kind === 'table') {
        m = box(it.w, 4, it.h, mat('table', C.table)); m.position.y = 74;
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = box(4, 72, 4, mat('post', C.post)); l.position.set(sx * (it.w / 2 - 4), 36, sz * (it.h / 2 - 4)); g.add(l); }
      } else if (it.kind === 'text') { m = null; }
      else { m = box(it.w, 50, it.h, mat('misc', C.misc)); m.position.y = 25; }
      if (m) {
        g.add(m);
        if (it.place) { m.userData = { place: it.place, code: it.label || 'Alan', n: it.n }; regPlace(it.place, m); }
      }
      if (it.label) { const s = sprite(it.label, it.kind === 'text' ? 16 : 11, { size: 56, color: '#3d3a35', bg: 'rgba(255,255,255,0.85)', weight: 600 }); s.position.set(0, it.kind === 'wall' ? WALL_H + 18 : it.kind === 'door' ? 220 : it.kind === 'window' ? 215 : it.kind === 'table' ? 95 : 30, 0); g.add(s); }
    }


    if (!isFinite(minX)) { minX = 0; minZ = 0; maxX = 600; maxZ = 400; }
    const b = { minX: minX - PAD, maxX: maxX + PAD, minZ: minZ - PAD, maxZ: maxZ + PAD };
    const dx = offX - b.minX; rg.position.x = dx;
    const fw = b.maxX - b.minX, fd = b.maxZ - b.minZ, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), mat('floor', C.floor, { roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0, cz); floor.receiveShadow = true; rg.add(floor);
    if (many) { floor.userData = { room: room.id, code: room.name }; st.pickables.push(floor); }
    const size = Math.ceil(Math.max(fw, fd) / 100) * 100;
    const grid = new THREE.GridHelper(size, size / 50, C.gridMajor, C.gridMinor);
    grid.position.set(cx, 0.15, cz); grid.material.transparent = true; grid.material.opacity = 0.6; rg.add(grid);
    if (many) { // depo adı, zeminin arka kenarında
      const lbl = sprite(room.name, 34, { size: 96, color: '#ffffff', bg: '#2b2d31', weight: 700, pad: 24 });
      lbl.position.set(cx, 320, b.minZ + 20); rg.add(lbl);
    }
    const wb = { minX: b.minX + dx, maxX: b.maxX + dx, minZ: b.minZ, maxZ: b.maxZ };
    st.roomBounds.set(room.id, wb);
    all.minX = Math.min(all.minX, wb.minX); all.maxX = Math.max(all.maxX, wb.maxX); all.minZ = Math.min(all.minZ, wb.minZ); all.maxZ = Math.max(all.maxZ, wb.maxZ);
    offX = wb.maxX + GAP;
  }
  st.bounds = all;
  // her duvarın dünya merkezi ve odanın merkezi (saydamlaştırma hesabı için)
  for (const f of st.fades) {
    f.c = new THREE.Vector3(); f.m.getWorldPosition(f.c);
    f.n = new THREE.Vector3(); f.g.getWorldDirection(f.n); f.n.y = 0; f.n.normalize();
    const b = st.roomBounds.get(f.room);
    f.rc = b ? new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2) : f.c.clone();
  }
  // seçili nesne yeniden çizildiyse seçim kutusunu yeni gruba bağla
  if (st.sel) { const g = findGroup(st.sel.kind, st.sel.id); if (g) showSel(g); else clearSel(); }

  // gölge kutusu tüm sahneyi kapsasın
  const fw = all.maxX - all.minX, fd = all.maxZ - all.minZ, cx = (all.minX + all.maxX) / 2, cz = (all.minZ + all.maxZ) / 2;
  const sun = st.sun, ext = Math.max(fw, fd) / 2 + 100;
  sun.position.set(cx + 400, 900, cz + 600); sun.target.position.set(cx, 0, cz);
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 4000 });
  sun.shadow.camera.updateProjectionMatrix();
}

function regPlace(id, mesh) {
  if (!st.places.has(id)) st.places.set(id, []);
  st.places.get(id).push(mesh);
  mesh.userData.base = mesh.material;
  st.pickables.push(mesh);
}

function buildCell(g, cell, x0, w, y0, hgt, D) {
  const inner = w - 4, cx = x0 + w / 2;
  const places = cell.places;
  if (cell.kind === 'open' || cell.kind === 'mixed') {
    const pl = places[0]; if (!pl) return;
    const pad = box(inner, 0.8, D - 6, mat('pad', C.pad)); pad.position.set(cx, y0 + 0.4, 0);
    pad.userData = { place: pl.id, cell: cell.id, code: pl.code, n: pl.n }; regPlace(pl.id, pad); g.add(pad);
    // karışık bölme boydan boya büyük kutularla dolu görünür ve aranınca hepsi turuncu yanar
    const mixed = cell.kind === 'mixed';
    const s = mixed ? Math.min(26, hgt * 0.7) : Math.min(14, hgt * 0.45), hk = mixed ? 0.9 : 0.7;
    const fits = Math.max(1, Math.floor((inner - 6) / (s + 3)));
    const n = mixed ? fits : Math.min(pl.n, Math.max(1, Math.floor(inner / 16)));
    for (let i = 0; i < n; i++) {
      const b = box(s, s * hk, s, mat('item', C.item)); b.position.set(x0 + 6 + s / 2 + i * (s + 3), y0 + s * hk / 2 + 0.8, D / 2 - 6 - s / 2);
      b.userData = { ...pad.userData }; g.add(b);
      if (mixed) regPlace(pl.id, b); else st.pickables.push(b);
    }
    return;
  }
  const rows = cell.layout.length || 1;
  const rowH = (hgt - 2) / rows;
  let i = 0;
  if (cell.kind === 'drawer') {
    const body = box(inner, hgt - 2, D * 0.85, mat('cabinet', C.cabinet, { roughness: 0.6 }));
    body.position.set(cx, y0 + (hgt - 2) / 2 + 1, D / 2 - D * 0.85 / 2 - 2); body.userData = { cell: cell.id, code: cell.code }; g.add(body); st.pickables.push(body);
    cell.layout.forEach((n, r) => {
      const dw = (inner - 2) / n;
      for (let c = 0; c < n; c++) {
        const pl = places[i++]; if (!pl) continue;
        const f = box(dw - 1.4, rowH - 1.4, 1.6, pl.n ? mat('drawerFull', 0xf7f9fb) : mat('drawer', C.drawer));
        f.position.set(x0 + 3 + dw * c + dw / 2, y0 + 1 + hgt - 2 - rowH * r - rowH / 2, D / 2 - 1.2);
        f.userData = { place: pl.id, cell: cell.id, code: pl.code, n: pl.n }; regPlace(pl.id, f); g.add(f);
      }
    });
    return;
  }
  // kutular
  cell.layout.forEach((n, r) => {
    const bw = inner / n;
    for (let c = 0; c < n; c++) {
      const pl = places[i++]; if (!pl) continue;
      const bh = rowH - 2, bd = D * 0.8;
      const b = box(bw - 2, bh, bd, mat('box', C.box));
      b.position.set(x0 + 2 + bw * c + bw / 2, y0 + 1 + hgt - 2 - rowH * r - rowH / 2, D / 2 - bd / 2 - 2);
      b.userData = { place: pl.id, cell: cell.id, code: pl.code, n: pl.n }; regPlace(pl.id, b); g.add(b);
      const tape = box(bw - 1.6, 1.2, 4, mat('tape', C.boxTape)); tape.position.set(b.position.x, b.position.y + bh / 2, b.position.z); tape.castShadow = false; g.add(tape);
    }
  });
}

// nesnenin ait olduğu raf/nesne grubu (kind etiketi olan ilk ata)
function ownerGroup(o) {
  while (o && o !== st.root) { if (o.userData?.kind) return o; o = o.parent; }
  return null;
}
function roomOf(o) {
  while (o && o !== st.root) { if (o.userData?.isRoom) return o.userData.roomId; o = o.parent; }
  return null;
}
function ghostOf(m, sprite) {
  let g = st.ghostCache.get(m.uuid);
  if (!g) { g = m.clone(); g.transparent = true; g.opacity = Math.min(m.opacity ?? 1, sprite ? 0.06 : 0.07); g.depthWrite = false; st.ghostCache.set(m.uuid, g); }
  return g;
}

// Aranan yerleri turuncu yak; eşleşme olmayan bütün raflar/nesneler saydamlaşsın ki arkadaki göz görünsün.
// fly: true ise kamera bulunan çekmeceye, rafın önünden bakacak şekilde gider.
function setHits(hits, opt = {}) {
  if (!st) return;
  st.hits = hits || new Set();
  for (const pin of st.pins) { st.root.remove(pin); pin.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } }); }
  st.pins = [];
  // önceki saydamlaştırmayı geri al
  st.root.traverse((o) => { if (o.userData?.solid) { o.material = o.userData.solid; o.castShadow = o.userData.solidShadow; delete o.userData.solid; } });
  for (const [id, meshes] of st.places) for (const m of meshes) m.material = st.hits.has(id) ? hitMat : m.userData.base;
  const hitGroups = new Set();
  for (const id of st.hits) for (const m of st.places.get(id) || []) { const g = ownerGroup(m); if (g) hitGroups.add(g); }
  if (hitGroups.size) {
    st.root.traverse((o) => {
      if (!(o.isMesh || o.isSprite) || o.userData.fade) return;
      const g = ownerGroup(o);
      if (!g || hitGroups.has(g)) return;
      o.userData.solid = o.material; o.userData.solidShadow = o.castShadow;
      o.material = ghostOf(o.material, o.isSprite); o.castShadow = false;
    });
  }
  // her eşleşen yerin üstünde işaret
  let k = 0;
  for (const id of st.hits) {
    const meshes = st.places.get(id); if (!meshes || k++ > 30) continue;
    const m = meshes[0];
    const p = new THREE.Vector3(); m.getWorldPosition(p);
    const pin = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(6, 16, 20), hitMat); cone.rotation.x = Math.PI; cone.position.y = 8;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 16), hitMat); ball.position.y = 20;
    const tag = sprite(m.userData.code, 12, { size: 52, color: '#ffffff', bg: '#e8590c', weight: 700 }); tag.position.y = 42;
    pin.add(cone, ball, tag);
    // rafın en üstünün biraz yukarısında
    pin.position.set(p.x, Math.max(p.y + 20, st.rackTopOf(m)), p.z);
    pin.userData.baseY = pin.position.y;
    st.root.add(pin); st.pins.push(pin);
  }
  if (opt.fly && st.hits.size) {
    const ids = [...st.hits].filter((id) => st.places.has(id));
    const id = ids.find((i) => roomOf(st.places.get(i)[0]) === st.focus) ?? ids[0];
    if (id != null) flyToPlace(id);
  }
}

// Kamerayı bir göze/çekmeceye, ait olduğu rafın önünden (hafif yukarıdan ve yandan) bakacak şekilde götür
function flyToPlace(id) {
  const meshes = st.places.get(id), m = meshes?.[0]; if (!m) return;
  const bb = new THREE.Box3(); for (const x of meshes) bb.expandByObject(x);
  const target = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
  const wide = Math.max(size.x, size.z); // boydan boya sıra ise daha uzaktan bak
  const g = ownerGroup(m);
  const front = new THREE.Vector3(0, 0, 1);
  if (g) { g.getWorldDirection(front); front.y = 0; front.normalize(); }
  const side = new THREE.Vector3(front.z, 0, -front.x);
  const dir = front.clone().add(new THREE.Vector3(0, 0.45, 0)).addScaledVector(side, 0.25).normalize();
  // dar (dikey telefon) ekranda biraz daha geniş bak ki raf sığsın
  const a = (st.host.clientWidth || 800) / (st.host.clientHeight || 500), k = Math.max(1, 0.85 / a);
  const dist = st.cam.isOrthographicCamera ? 900 : Math.max(270, wide * 2) * k;
  flyTo({ target, pos: target.clone().addScaledVector(dir, dist), frustum: Math.max(115, wide * 0.75) * k });
}

function viewFor(b) {
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const target = new THREE.Vector3(cx, 60, cz);
  const pos = target.clone().addScaledVector(new THREE.Vector3(1, 0.82, 1).normalize(), span * 1.6 + 300);
  return { target, pos, frustum: span * 0.36 + 60 };
}
function applyView(v) {
  st.controls.target.copy(v.target); st.cam.position.copy(v.pos);
  if (st.cam.isOrthographicCamera) { st.cam.zoom = 1; st.cam.updateProjectionMatrix(); }
  st.frustum = v.frustum;
  resize(); st.controls.update();
}
// Seçili depoya (yoksa tüm sahneye) bak; animate=true ise kamera kayarak gider
function fit(animate = false, bounds = null) {
  flyTo(viewFor(bounds || st.roomBounds?.get(st.focus) || st.bounds), animate);
}
function flyTo(v, animate = true) {
  if (!animate) { st.anim = null; applyView(v); return; }
  const z = st.cam.isOrthographicCamera ? st.cam.zoom : 1;
  if (st.cam.isOrthographicCamera) { st.frustum = (st.frustum || 600) / z; st.cam.zoom = 1; st.cam.updateProjectionMatrix(); }
  st.anim = { t0: performance.now(), dur: 750, from: { target: st.controls.target.clone(), pos: st.cam.position.clone(), frustum: st.frustum || v.frustum }, to: v };
}
function stepAnim() {
  const a = st.anim; if (!a) return;
  const k = Math.min(1, (performance.now() - a.t0) / a.dur), e = 1 - Math.pow(1 - k, 3);
  st.controls.target.lerpVectors(a.from.target, a.to.target, e);
  st.cam.position.lerpVectors(a.from.pos, a.to.pos, e);
  st.frustum = a.from.frustum + (a.to.frustum - a.from.frustum) * e;
  resize();
  if (k >= 1) st.anim = null;
}
function resize() {
  if (!st) return;
  const w = st.host.clientWidth || 800, hgt = st.host.clientHeight || 500;
  st.renderer.setSize(w, hgt, false);
  const a = w / hgt;
  if (st.cam.isOrthographicCamera) {
    const f = st.frustum || 600;
    Object.assign(st.cam, { left: -f * a, right: f * a, top: f, bottom: -f });
  } else st.cam.aspect = a;
  st.cam.updateProjectionMatrix();
}
function makeControls(cam) {
  st.controls?.dispose();
  const c = new OrbitControls(cam, st.renderer.domElement);
  c.enableDamping = true; c.dampingFactor = 0.08;
  c.maxPolarAngle = Math.PI / 2 - 0.04; c.minDistance = 80; c.maxDistance = 6000;
  c.zoomToCursor = true;
  c.addEventListener('start', () => { if (st) st.anim = null; }); // kullanıcı tutunca geçiş dursun
  st.controls = c;
}
function setCamera(kind) {
  if (!st) return;
  const old = st.cam, target = st.controls.target.clone();
  st.cam = kind === 'persp' ? st.persp : st.iso;
  st.cam.position.copy(old.position);
  makeControls(st.cam); st.controls.target.copy(target);
  resize(); st.controls.update();
}

function pickAt(ev) {
  const r = st.renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  st.ray.setFromCamera(ndc, st.cam);
  const hit = st.ray.intersectObjects(st.pickables, false)[0];
  return hit ? hit.object.userData : null;
}


// ---- seçim ve sürükleyerek taşıma (yalnız düzenleme modunda) ----
function findGroup(kind, id) {
  let found = null;
  st.root.traverse((o) => { if (!found && o.userData?.kind === kind && o.userData.id === id) found = o; });
  return found;
}
function showSel(g) {
  if (!st.selBox) { st.selBox = new THREE.BoxHelper(g, C.hit); st.selBox.material.depthTest = false; st.selBox.renderOrder = 20; st.scene.add(st.selBox); }
  st.selBox.setFromObject(g); st.selBox.visible = true; st.selGroup = g;
}
function clearSel() {
  st.sel = null; st.selGroup = null;
  if (st.selBox) st.selBox.visible = false;
}
function ndcOf(ev) {
  const r = st.renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
}
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(ev) {
  st.ray.setFromCamera(ndcOf(ev), st.cam);
  const p = new THREE.Vector3();
  return st.ray.ray.intersectPlane(GROUND, p) ? p : null;
}
// imlecin altındaki taşınabilir raf/nesne (saydamlaşmış duvarların arkasını görür)
function dragTarget(ev) {
  st.ray.setFromCamera(ndcOf(ev), st.cam);
  for (const h of st.ray.intersectObjects(st.root.children, true)) {
    const o = h.object;
    if (!o.isMesh || !o.visible) continue;
    if (o.userData.fade && o.material.opacity < 0.5) continue;
    const g = ownerGroup(o);
    if (g) return g;
  }
  return null;
}

// Kameraya göre odanın önünde kalan duvarları saydamlaştır (kamera duvarın dış tarafındaysa)
function updateFades() {
  const cp = st.cam.position, flat = Math.hypot(cp.x - st.controls.target.x, cp.z - st.controls.target.z) / (cp.distanceTo(st.controls.target) || 1);
  for (const f of st.fades) {
    let target = f.base;
    if (f.n && flat > 0.2) {
      const camSide = f.n.x * (cp.x - f.c.x) + f.n.z * (cp.z - f.c.z);
      const roomSide = f.n.x * (f.rc.x - f.c.x) + f.n.z * (f.rc.z - f.c.z);
      if (camSide * roomSide < 0) target = Math.min(f.base, 0.1);
    }
    if (st.hits?.size) target = Math.min(target, 0.14); // aranan yer gösterilirken ara duvarlar görüşü kapatmasın
    if (Math.abs(f.cur - target) < 0.005) continue;
    f.cur += (target - f.cur) * 0.18;
    f.m.material.opacity = f.cur;
    f.m.material.depthWrite = f.cur > 0.9;
    f.m.castShadow = f.cur > 0.5;
  }
}

function mount(host, data, opts = {}) {
  if (st && st.host === host) { st.opts = opts; if (!opts.editable) clearSel(); update(data); if (!host.contains(st.renderer.domElement)) host.append(st.renderer.domElement, st.tip); resize(); return; }
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(C.bg);
  const hemi = new THREE.HemisphereLight(C.sky, C.ground, theme === 'dark' ? 1.0 : 1.4); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  const root = new THREE.Group(); scene.add(root);
  const iso = new THREE.OrthographicCamera(-600, 600, 400, -400, -5000, 20000);
  const persp = new THREE.PerspectiveCamera(40, 1.5, 5, 20000);
  const tip = document.createElement('div'); tip.className = 'tip3d'; tip.hidden = true;
  host.append(renderer.domElement, tip);
  st = { host, renderer, scene, root, sun, hemi, data, focus: data.focus, anim: null, iso, persp, cam: iso, opts, tip, pins: [], hits: new Set(), ray: new THREE.Raycaster(), places: new Map(), pickables: [], rackTop: new Map() };
  st.rackTopOf = (m) => { // nesnenin ait olduğu rafın üstü (dünya y)
    let g = m; while (g.parent && g.parent !== st.root && !g.parent.userData.isRoom) g = g.parent;
    let max = 0; g.traverse((o) => { if (o.isMesh && o.geometry?.parameters?.height) { const p = new THREE.Vector3(); o.getWorldPosition(p); max = Math.max(max, p.y + o.geometry.parameters.height / 2); } });
    return max + 18;
  };
  makeControls(iso);
  if (store3d.get() === 'persp') { st.cam = persp; makeControls(persp); }
  build(data); setHits(data.hits); fit();
  // yazı tipi yüklenince etiketleri yeniden çiz
  document.fonts?.ready.then(() => { if (st?.data) { build(st.data); setHits(st.hits); } });
  new ResizeObserver(resize).observe(host);

  let down = null, drag = null;
  // Düzenleme modunda rafı/nesneyi tutup sürükle: önce yakala ki kamera dönmesin
  host.addEventListener('pointerdown', (e) => {
    if (e.target !== renderer.domElement || e.button !== 0 || !st.opts.editable) return;
    const g = dragTarget(e); if (!g) return;
    const p0 = groundAt(e); if (!p0) return;
    e.stopPropagation(); e.preventDefault(); down = null; st.anim = null;
    drag = { g, p0, start: g.position.clone(), sx: e.clientX, sy: e.clientY, moved: false };
    st.sel = { kind: g.userData.kind, id: g.userData.id }; showSel(g);
    st.opts.onSelect?.({ ...st.sel, label: g.userData.label });
    st.opts.onDrag?.(true);
    const mv = (ev) => {
      if (!drag.moved && Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 4) return;
      drag.moved = true; renderer.domElement.style.cursor = 'grabbing'; tip.hidden = true;
      const p = groundAt(ev); if (!p) return;
      const { hw, hd } = g.userData;
      const x = Math.round((drag.start.x + p.x - drag.p0.x - hw) / 10) * 10, y = Math.round((drag.start.z + p.z - drag.p0.z - hd) / 10) * 10;
      g.position.set(x + hw, 0, y + hd); g.userData.x = x; g.userData.y = y;
      showSel(g);
      for (const pin of st.pins) pin.visible = false;
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      const d = drag; drag = null; renderer.domElement.style.cursor = '';
      st.opts.onDrag?.(false);
      if (d.moved) { st.opts.onMove?.({ kind: d.g.userData.kind, id: d.g.userData.id, x: d.g.userData.x, y: d.g.userData.y }); return; }
      const u = pickAt(ev); // taşımadan bırakıldıysa normal tıklama
      if (u && (u.place || u.cell)) st.opts.onPick?.(u.place || null, u.cell || null);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }, true);
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.button !== 0) return;
    down = null;
    const u = pickAt(e);
    if (st.opts.editable && st.sel) { clearSel(); st.opts.onSelect?.(null); }
    if (u && (u.place || u.cell)) st.opts.onPick?.(u.place || null, u.cell || null);
    else if (u && u.room != null) st.opts.onRoom?.(u.room);
  });
  let pend = false;
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (pend || drag) return; pend = true;
    requestAnimationFrame(() => {
      pend = false;
      if (drag) return;
      const u = pickAt(e);
      const dg = st.opts.editable ? dragTarget(e) : null;
      renderer.domElement.style.cursor = dg ? 'grab' : u ? 'pointer' : '';
      const text = u?.code ? u.code + (u.place ? (u.n ? ` · ${u.n} parça` : ' · boş') : '') : dg ? dg.userData.label : '';
      if (text) {
        const r = host.getBoundingClientRect();
        tip.hidden = false; tip.textContent = text + (dg && st.opts.editable ? ' · sürükleyerek taşı' : '');
        tip.style.left = e.clientX - r.left + 14 + 'px'; tip.style.top = e.clientY - r.top + 14 + 'px';
      } else tip.hidden = true;
    });
  });
  renderer.domElement.addEventListener('pointerleave', () => (tip.hidden = true));

  const clock = new THREE.Clock();
  const loop = () => {
    requestAnimationFrame(loop);
    if (!st || !host.isConnected || host.offsetParent === null) return;
    const t = clock.getElapsedTime();
    hitMat.emissiveIntensity = 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4));
    for (const p of st.pins) p.position.y = p.userData.baseY + Math.sin(t * 3) * 4;
    stepAnim();
    st.controls.update();
    updateFades();
    renderer.render(scene, st.cam);
  };
  loop();
}
function update(data) {
  if (!st) return;
  st.data = data;
  build(data); setHits(data.hits);
  if (data.focus !== st.focus) { st.focus = data.focus; fit(true); }
}
const store3d = { get: () => { try { return JSON.parse(localStorage.getItem('cam3d')); } catch { return null; } }, set: (v) => localStorage.setItem('cam3d', JSON.stringify(v)) };

window.Room3D = {
  mount, update, setHits, setTheme,
  selected: () => st?.sel || null,
  clearSelection: () => st && clearSel(),
  setCamera: (k) => { store3d.set(k); setCamera(k); },
  reset: () => st && fit(true),
  showAll: () => st && fit(true, st.bounds),
  get mounted() { return !!st; },
};
window.dispatchEvent(new Event('room3d-ready'));

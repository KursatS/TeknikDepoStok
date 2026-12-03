// TeknikDepo - robot süpürge yedek parça depo yer gösterici
// Node 22+ (yerleşik node:sqlite). Kamera tanıma için isteğe bağlı: npm install
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 5056;
const HTTPS_PORT = PORT + 1;
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'depo.db');
// Roborock katalog paketi (roborock_data.json + images/)
const EXPORT_DIR = process.env.EXPORT_DIR || path.join(__dirname, 'export');
const CATALOG_FILE = path.join(EXPORT_DIR, 'roborock_data.json');
const CERT_DIR = path.join(__dirname, 'cert');

const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pn TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  models TEXT NOT NULL DEFAULT '',
  min_stock INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS room_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  x INTEGER NOT NULL DEFAULT 20,
  y INTEGER NOT NULL DEFAULT 20,
  w INTEGER NOT NULL DEFAULT 80,
  h INTEGER NOT NULL DEFAULT 40,
  rot INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS machines (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  sn TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

-- Raf düzeni: Sıra (duvar, örn. A) > Raf ünitesi (A-1, A-2…) > Kat (üstten 1, 2…) > Yerleşim (kasa / kova / koli / alan)
CREATE TABLE IF NOT EXISTS rack_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  rx INTEGER NOT NULL DEFAULT 20,
  ry INTEGER NOT NULL DEFAULT 20,
  rrot INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rack_units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  row_id INTEGER NOT NULL REFERENCES rack_rows(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 100
);
CREATE TABLE IF NOT EXISTS rack_levels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id INTEGER NOT NULL REFERENCES rack_units(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 40
);
CREATE TABLE IF NOT EXISTS rack_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level_id INTEGER NOT NULL REFERENCES rack_levels(id) ON DELETE CASCADE,
  sort INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 40,
  layout TEXT NOT NULL DEFAULT '[]'
);
-- Parça konabilen her yer: kasa çekmecesi, kova/koli/alan, sıranın "raf üstü", zemin alanı
CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  slot_id INTEGER REFERENCES rack_slots(id) ON DELETE CASCADE,
  r INTEGER NOT NULL DEFAULT 0,
  c INTEGER NOT NULL DEFAULT 0,
  row_id INTEGER REFERENCES rack_rows(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES room_items(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS location_parts (
  location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  PRIMARY KEY (location_id, part_id)
);
`);
const addCol = (table, col, def) => {
  if (db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  return true;
};
// Katalog alanları
addCol('parts', 'category', "TEXT NOT NULL DEFAULT ''");
addCol('parts', 'name_en', "TEXT NOT NULL DEFAULT ''");
addCol('parts', 'images', "TEXT NOT NULL DEFAULT '[]'");
addCol('parts', 'info', "TEXT NOT NULL DEFAULT '{}'");
addCol('parts', 'machine_codes', "TEXT NOT NULL DEFAULT ''");

// PN biçimi: rakam grupları, örn. 09.01.4980 -> [2,2,4]
const PN_FORMAT = [2, 2, 4];
const PN_RE = new RegExp('^' + PN_FORMAT.map((n) => `\\d{${n}}`).join('\\.') + '$');
const PN_EXAMPLE = PN_FORMAT.map((n) => '0'.repeat(n)).join('.');

const q = (sql) => db.prepare(sql);
const tx = (fn) => {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};
const rowLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, parseInt(n, 10) || lo));
const str = (v) => (v == null ? '' : String(v).trim());
const rot90 = (v) => (((Math.round(+v / 90) * 90) % 360) + 360) % 360;
const tableExists = (t) => !!q(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(t);

class HttpError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

const SLOT_KINDS = { cabinet: 'Kasa', bin: 'Kova', box: 'Koli', free: 'Alan' };
const SLOT_WIDTH = { cabinet: 60, bin: 22, box: 45, free: 30 };
const parseLayout = (v) => {
  let a = v;
  if (typeof v === 'string') { try { a = JSON.parse(v); } catch { a = v.split(/[,\s]+/); } }
  a = (Array.isArray(a) ? a : []).map((n) => parseInt(n, 10)).filter((n) => n >= 1).map((n) => Math.min(n, 30));
  return a.slice(0, 30);
};

// ---- Konum adı (hata mesajları için; arayüz aynısını kendisi hesaplar) ----
function unitCode(unitId) {
  const u = q(`SELECT * FROM rack_units WHERE id = ?`).get(unitId);
  const row = q(`SELECT * FROM rack_rows WHERE id = ?`).get(u.row_id);
  const n = q(`SELECT COUNT(*) n FROM rack_units WHERE row_id = ? AND (sort < ? OR (sort = ? AND id < ?))`).get(u.row_id, u.sort, u.sort, u.id).n;
  return u.label || `${row.name}-${n + 1}`;
}
function locationCode(locId) {
  const l = q(`SELECT * FROM locations WHERE id = ?`).get(locId);
  if (!l) return '?';
  if (l.kind === 'top') return `${q(`SELECT name FROM rack_rows WHERE id = ?`).get(l.row_id).name} raf üstü`;
  if (l.kind === 'floor') return q(`SELECT label FROM room_items WHERE id = ?`).get(l.item_id).label || 'Zemin alanı';
  const s = q(`SELECT * FROM rack_slots WHERE id = ?`).get(l.slot_id);
  const lv = q(`SELECT * FROM rack_levels WHERE id = ?`).get(s.level_id);
  const lvN = q(`SELECT COUNT(*) n FROM rack_levels WHERE unit_id = ? AND (sort < ? OR (sort = ? AND id < ?))`).get(lv.unit_id, lv.sort, lv.sort, lv.id).n + 1;
  const sameKind = q(`SELECT id FROM rack_slots WHERE level_id = ? AND kind = ? ORDER BY sort, id`).all(s.level_id, s.kind).findIndex((x) => x.id === s.id) + 1;
  const base = `${unitCode(lv.unit_id)} · ${lvN}. kat · ${s.label || SLOT_KINDS[s.kind] + ' ' + sameKind}`;
  return l.kind === 'drawer' ? `${base} · ${rowLetter(l.r)}${l.c + 1}` : base;
}
// Silinecek konumlarda parça varsa işlemi reddet (yanlışlıkla bilgi kaybı olmasın)
function guardEmpty(locIds, what) {
  if (!locIds.length) return;
  const full = q(`SELECT DISTINCT location_id FROM location_parts WHERE location_id IN (${locIds.map(() => '?').join(',')})`).all(...locIds);
  if (full.length) {
    const names = full.slice(0, 6).map((f) => locationCode(f.location_id));
    throw new HttpError(400, `${what} yapılamaz: içinde parça kayıtlı konumlar var (${names.join(', ')}${full.length > 6 ? '…' : ''}). Önce bu parçaları başka yere taşıyın veya konumdan çıkarın.`);
  }
}
const ids = (rows) => rows.map((r) => r.id);
const slotLocIds = (slotId) => ids(q(`SELECT id FROM locations WHERE slot_id = ?`).all(slotId));
const levelLocIds = (levelId) => ids(q(`SELECT l.id FROM locations l JOIN rack_slots s ON s.id = l.slot_id WHERE s.level_id = ?`).all(levelId));
const unitLocIds = (unitId) => ids(q(`SELECT l.id FROM locations l JOIN rack_slots s ON s.id = l.slot_id JOIN rack_levels v ON v.id = s.level_id WHERE v.unit_id = ?`).all(unitId));
const rowLocIds = (rowId) => [...ids(q(`SELECT id FROM locations WHERE row_id = ?`).all(rowId)),
  ...ids(q(`SELECT l.id FROM locations l JOIN rack_slots s ON s.id = l.slot_id JOIN rack_levels v ON v.id = s.level_id JOIN rack_units u ON u.id = v.unit_id WHERE u.row_id = ?`).all(rowId))];

// Yerleşimin konumlarını türüne/düzenine göre eşitle (kasa: her çekmece bir konum; diğerleri: tek konum)
function syncSlotLocations(slot) {
  const locs = q(`SELECT * FROM locations WHERE slot_id = ?`).all(slot.id);
  if (slot.kind === 'cabinet') {
    const layout = parseLayout(slot.layout);
    const extra = locs.filter((l) => l.kind !== 'drawer' || l.r >= layout.length || l.c >= layout[l.r]);
    guardEmpty(ids(extra), 'Kasa küçültme');
    for (const l of extra) q(`DELETE FROM locations WHERE id = ?`).run(l.id);
    const have = new Set(locs.filter((l) => l.kind === 'drawer').map((l) => l.r + ',' + l.c));
    const ins = q(`INSERT INTO locations (kind, slot_id, r, c) VALUES ('drawer', ?, ?, ?)`);
    layout.forEach((n, r) => { for (let c = 0; c < n; c++) if (!have.has(r + ',' + c)) ins.run(slot.id, r, c); });
  } else {
    const extra = locs.filter((l) => l.kind !== 'slot');
    guardEmpty(ids(extra), 'Tür değiştirme');
    for (const l of extra) q(`DELETE FROM locations WHERE id = ?`).run(l.id);
    if (!locs.some((l) => l.kind === 'slot')) q(`INSERT INTO locations (kind, slot_id) VALUES ('slot', ?)`).run(slot.id);
  }
}
const nextSort = (table, parentCol, parentId) => q(`SELECT COALESCE(MAX(sort), 0) + 1 n FROM ${table} WHERE ${parentCol} = ?`).get(parentId).n;
function addSlot(levelId, kind, width, layout, label = '') {
  if (!SLOT_KINDS[kind]) throw new HttpError(400, 'Geçersiz tür');
  const lay = kind === 'cabinet' ? parseLayout(layout).length ? parseLayout(layout) : [5, 5, 4, 3] : [];
  const id = Number(q(`INSERT INTO rack_slots (level_id, sort, kind, label, width, layout) VALUES (?,?,?,?,?,?)`)
    .run(levelId, nextSort('rack_slots', 'level_id', levelId), kind, str(label), clamp(width || SLOT_WIDTH[kind], 5, 1000), JSON.stringify(lay)).lastInsertRowid);
  syncSlotLocations(q(`SELECT * FROM rack_slots WHERE id = ?`).get(id));
  return id;
}
function addLevel(unitId, atTop = false) {
  let sort;
  if (atTop) { sort = q(`SELECT COALESCE(MIN(sort), 1) - 1 n FROM rack_levels WHERE unit_id = ?`).get(unitId).n; }
  else sort = nextSort('rack_levels', 'unit_id', unitId);
  return Number(q(`INSERT INTO rack_levels (unit_id, sort, height) VALUES (?,?,40)`).run(unitId, sort).lastInsertRowid);
}
function addUnit(rowId, levels = 4, width = 100) {
  const id = Number(q(`INSERT INTO rack_units (row_id, sort, width) VALUES (?,?,?)`).run(rowId, nextSort('rack_units', 'row_id', rowId), clamp(width, 30, 500)).lastInsertRowid);
  for (let i = 0; i < clamp(levels, 1, 20); i++) addLevel(id);
  return id;
}
function addRow(name, units = 1, levels = 4, pos = {}) {
  const sort = q(`SELECT COALESCE(MAX(sort), 0) + 1 n FROM rack_rows`).get().n;
  const id = Number(q(`INSERT INTO rack_rows (name, sort, rx, ry, rrot) VALUES (?,?,?,?,?)`)
    .run(name, sort, pos.rx ?? 40, pos.ry ?? 40 + (sort - 1) * 90, pos.rrot ?? 0).lastInsertRowid);
  q(`INSERT INTO locations (kind, row_id) VALUES ('top', ?)`).run(id);
  for (let i = 0; i < clamp(units, 1, 50); i++) addUnit(id, levels);
  return id;
}
// Aynı ebeveyn içinde sırayı bir öne/arkaya kaydır
function moveSort(table, parentCol, id, dir) {
  const me = q(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!me) throw new HttpError(404, 'Bulunamadı');
  const sibs = q(`SELECT id FROM ${table} WHERE ${parentCol} = ? ORDER BY sort, id`).all(me[parentCol]).map((r) => r.id);
  const i = sibs.indexOf(me.id), j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  const upd = q(`UPDATE ${table} SET sort = ? WHERE id = ?`);
  sibs.forEach((sid, k) => upd.run(k + 1, sid));
}

// ---- Eski "dolap" yapısından yeni raf yapısına tek seferlik taşıma ----
if (!q(`SELECT 1 FROM meta WHERE key = 'rack_migrated'`).get()) {
  tx(() => {
    if (tableExists('sections')) {
      const used = new Set(q(`SELECT name FROM rack_rows`).all().map((r) => r.name));
      let letter = 0;
      const hasDP = tableExists('drawer_parts');
      for (const s of q(`SELECT * FROM sections ORDER BY sort, id`).all()) {
        while (used.has(rowLetter(letter))) letter++;
        const name = rowLetter(letter); used.add(name);
        const rowId = addRow(name, 0 || 1, 1, { rx: s.rx ?? 40, ry: s.ry ?? 40, rrot: s.rrot ?? 0 });
        const unitId = q(`SELECT id FROM rack_units WHERE row_id = ?`).get(rowId).id;
        q(`UPDATE rack_units SET width = ? WHERE id = ?`).run(Math.max(100, s.cols * 14), unitId);
        const levelId = q(`SELECT id FROM rack_levels WHERE unit_id = ?`).get(unitId).id;
        q(`UPDATE rack_levels SET height = ? WHERE id = ?`).run(Math.max(40, s.rows * 12), levelId);
        const slotId = addSlot(levelId, 'cabinet', Math.max(60, s.cols * 13), Array(s.rows).fill(s.cols), s.name);
        if (hasDP) {
          const rows = q(`SELECT d.r, d.c, dp.part_id FROM drawer_parts dp JOIN drawers d ON d.id = dp.drawer_id WHERE d.section_id = ? AND dp.qty > 0`).all(s.id);
          const loc = q(`SELECT id FROM locations WHERE slot_id = ? AND r = ? AND c = ?`);
          const ins = q(`INSERT OR IGNORE INTO location_parts (location_id, part_id) VALUES (?, ?)`);
          for (const x of rows) { const l = loc.get(slotId, x.r, x.c); if (l) ins.run(l.id, x.part_id); }
        }
      }
    }
    // zemin alanı nesneleri için konum
    q(`INSERT OR REPLACE INTO meta (key, value) VALUES ('rack_migrated', datetime('now'))`).run();
  });
}

// ---- Çok kullanıcı: her değişiklikte sürüm artar, istemciler kısa aralıkla yoklar ----
let version = Date.now();
const bump = () => { version++; };

// ---- API ----
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/version', () => ({ v: version }));

route('GET', '/api/state', () => ({
  v: version,
  rows: q(`SELECT * FROM rack_rows ORDER BY sort, id`).all(),
  units: q(`SELECT * FROM rack_units ORDER BY row_id, sort, id`).all(),
  levels: q(`SELECT * FROM rack_levels ORDER BY unit_id, sort, id`).all(),
  slots: q(`SELECT * FROM rack_slots ORDER BY level_id, sort, id`).all().map((s) => ({ ...s, layout: parseLayout(s.layout) })),
  locations: q(`SELECT * FROM locations`).all(),
  locParts: q(`SELECT * FROM location_parts`).all(),
  parts: q(`SELECT id, pn, name, models, note, category, json_extract(images, '$[0]') AS img FROM parts ORDER BY pn`).all(),
  roomItems: q(`SELECT * FROM room_items ORDER BY id`).all(),
  pnFormat: PN_FORMAT,
  catalogAvailable: fs.existsSync(CATALOG_FILE),
  camera: cameraStatus(),
}));

// --- Sıra (duvar) ---
route('POST', '/api/rows', ({ body }) => tx(() => {
  const name = str(body.name).toUpperCase();
  if (!name) throw new HttpError(400, 'Sıra adı girin (örn. A)');
  if (q(`SELECT 1 FROM rack_rows WHERE name = ?`).get(name)) throw new HttpError(400, `${name} sırası zaten var`);
  return { id: addRow(name, body.units, body.levels) };
}));
route('PUT', '/api/rows/:id', ({ params, body }) => {
  const r = q(`SELECT * FROM rack_rows WHERE id = ?`).get(params.id);
  if (!r) throw new HttpError(404, 'Sıra yok');
  const name = body.name != null ? str(body.name).toUpperCase() || r.name : r.name;
  if (name !== r.name && q(`SELECT 1 FROM rack_rows WHERE name = ?`).get(name)) throw new HttpError(400, `${name} sırası zaten var`);
  q(`UPDATE rack_rows SET name = ?, rx = ?, ry = ?, rrot = ? WHERE id = ?`)
    .run(name, Math.round(+(body.rx ?? r.rx)) || 0, Math.round(+(body.ry ?? r.ry)) || 0, rot90(body.rrot ?? r.rrot), r.id);
  return { ok: true };
});
route('DELETE', '/api/rows/:id', ({ params }) => tx(() => {
  guardEmpty(rowLocIds(params.id), 'Sırayı silme');
  q(`DELETE FROM rack_rows WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Raf ünitesi ---
route('POST', '/api/units', ({ body }) => tx(() => ({ id: addUnit(Number(body.row_id), body.levels ?? 4, body.width ?? 100) })));
route('PUT', '/api/units/:id', ({ params, body }) => {
  const u = q(`SELECT * FROM rack_units WHERE id = ?`).get(params.id);
  if (!u) throw new HttpError(404, 'Raf yok');
  q(`UPDATE rack_units SET label = ?, width = ? WHERE id = ?`).run(body.label != null ? str(body.label) : u.label, clamp(body.width ?? u.width, 30, 500), u.id);
  return { ok: true };
});
route('DELETE', '/api/units/:id', ({ params }) => tx(() => {
  guardEmpty(unitLocIds(params.id), 'Rafı silme');
  q(`DELETE FROM rack_units WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Kat ---
route('POST', '/api/levels', ({ body }) => tx(() => ({ id: addLevel(Number(body.unit_id), !!body.top) })));
route('PUT', '/api/levels/:id', ({ params, body }) => {
  q(`UPDATE rack_levels SET height = ? WHERE id = ?`).run(clamp(body.height, 10, 300), params.id);
  return { ok: true };
});
route('DELETE', '/api/levels/:id', ({ params }) => tx(() => {
  guardEmpty(levelLocIds(params.id), 'Katı silme');
  q(`DELETE FROM rack_levels WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Yerleşim (kasa / kova / koli / alan) ---
route('POST', '/api/slots', ({ body }) => tx(() => ({ id: addSlot(Number(body.level_id), str(body.kind), body.width, body.layout, body.label) })));
route('PUT', '/api/slots/:id', ({ params, body }) => tx(() => {
  const s = q(`SELECT * FROM rack_slots WHERE id = ?`).get(params.id);
  if (!s) throw new HttpError(404, 'Yerleşim yok');
  const kind = body.kind && SLOT_KINDS[body.kind] ? body.kind : s.kind;
  let layout = body.layout != null ? parseLayout(body.layout) : parseLayout(s.layout);
  if (kind === 'cabinet' && !layout.length) layout = [5, 5, 4, 3];
  if (kind !== 'cabinet') layout = [];
  q(`UPDATE rack_slots SET kind = ?, label = ?, width = ?, layout = ? WHERE id = ?`)
    .run(kind, body.label != null ? str(body.label) : s.label, clamp(body.width ?? s.width, 5, 1000), JSON.stringify(layout), s.id);
  syncSlotLocations(q(`SELECT * FROM rack_slots WHERE id = ?`).get(s.id));
  return { ok: true };
}));
route('DELETE', '/api/slots/:id', ({ params }) => tx(() => {
  guardEmpty(slotLocIds(params.id), 'Silme');
  q(`DELETE FROM rack_slots WHERE id = ?`).run(params.id);
  return { ok: true };
}));
// Yerleşimi aynı kat içinde kaydır veya başka bir kata taşı (içindeki parçalarla birlikte)
route('POST', '/api/slots/:id/level', ({ params, body }) => {
  if (!q(`SELECT 1 FROM rack_levels WHERE id = ?`).get(body.level_id)) throw new HttpError(404, 'Kat yok');
  q(`UPDATE rack_slots SET level_id = ?, sort = ? WHERE id = ?`).run(body.level_id, nextSort('rack_slots', 'level_id', body.level_id), params.id);
  return { ok: true };
});

const MOVABLE = { units: ['rack_units', 'row_id'], levels: ['rack_levels', 'unit_id'], slots: ['rack_slots', 'level_id'], rows: ['rack_rows', 'sort'] };
route('POST', '/api/:kind/:id/move', ({ params, body }) => {
  const m = MOVABLE[params.kind];
  if (!m) throw new HttpError(404, 'Bulunamadı');
  if (params.kind === 'rows') {
    const all = q(`SELECT id FROM rack_rows ORDER BY sort, id`).all().map((r) => r.id);
    const i = all.indexOf(Number(params.id)), j = i + (body.dir < 0 ? -1 : 1);
    if (i >= 0 && j >= 0 && j < all.length) { [all[i], all[j]] = [all[j], all[i]]; all.forEach((id, k) => q(`UPDATE rack_rows SET sort = ? WHERE id = ?`).run(k + 1, id)); }
  } else moveSort(m[0], m[1], Number(params.id), body.dir);
  return { ok: true };
});

// --- Konumdaki parçalar (adet yok: sadece "bu PN burada") ---
route('POST', '/api/locations/:id/parts', ({ params, body }) => {
  if (!q(`SELECT 1 FROM locations WHERE id = ?`).get(params.id)) throw new HttpError(404, 'Konum yok');
  if (!q(`SELECT 1 FROM parts WHERE id = ?`).get(body.part_id)) throw new HttpError(404, 'Parça yok');
  q(`INSERT OR IGNORE INTO location_parts (location_id, part_id) VALUES (?, ?)`).run(params.id, body.part_id);
  return { ok: true };
});
route('DELETE', '/api/locations/:id/parts/:part', ({ params }) => {
  q(`DELETE FROM location_parts WHERE location_id = ? AND part_id = ?`).run(params.id, params.part);
  return { ok: true };
});

// --- Kuş bakışı oda nesneleri (kapı, masa, zemin alanı…) ---
route('POST', '/api/room-items', ({ body }) => tx(() => {
  const kind = str(body.kind) || 'box';
  const id = Number(q(`INSERT INTO room_items (kind, label, x, y, w, h, rot) VALUES (?,?,?,?,?,?,?)`)
    .run(kind, str(body.label), Math.round(+body.x) || 20, Math.round(+body.y) || 20, clamp(body.w || 80, 10, 3000), clamp(body.h || 40, 10, 3000), 0).lastInsertRowid);
  if (kind === 'floor') q(`INSERT INTO locations (kind, item_id) VALUES ('floor', ?)`).run(id);
  return { id };
}));
route('PUT', '/api/room-items/:id', ({ params, body }) => {
  q(`UPDATE room_items SET label = ?, x = ?, y = ?, w = ?, h = ?, rot = ? WHERE id = ?`)
    .run(str(body.label), Math.round(+body.x) || 0, Math.round(+body.y) || 0, clamp(body.w, 10, 3000), clamp(body.h, 10, 3000), rot90(body.rot), params.id);
  return { ok: true };
});
route('DELETE', '/api/room-items/:id', ({ params }) => tx(() => {
  guardEmpty(ids(q(`SELECT id FROM locations WHERE item_id = ?`).all(params.id)), 'Silme');
  q(`DELETE FROM room_items WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Parça kataloğu ---
route('GET', '/api/parts/:id/detail', ({ params }) => {
  const p = q(`SELECT * FROM parts WHERE id = ?`).get(params.id);
  if (!p) throw new HttpError(404, 'Parça bulunamadı');
  const codes = p.machine_codes ? p.machine_codes.split(',') : [];
  const getM = q(`SELECT * FROM machines WHERE code = ?`);
  return { ...p, images: JSON.parse(p.images || '[]'), info: JSON.parse(p.info || '{}'), machines: codes.map((c) => getM.get(c) || { code: c, name: '', sn: '' }) };
});

function partFields(b) {
  const pn = str(b.pn);
  if (!PN_RE.test(pn)) throw new HttpError(400, `PN ${PN_EXAMPLE} biçiminde olmalı (örn. 09.01.4980)`);
  return [pn, str(b.name), str(b.models), str(b.note)];
}
const uniqueGuard = (fn) => {
  try { return fn(); }
  catch (e) { if (/UNIQUE/.test(e.message)) throw new HttpError(400, 'Bu PN zaten kayıtlı'); throw e; }
};
route('POST', '/api/parts', ({ body }) => uniqueGuard(() => ({
  id: Number(q(`INSERT INTO parts (pn, name, models, note) VALUES (?,?,?,?)`).run(...partFields(body)).lastInsertRowid),
})));
route('PUT', '/api/parts/:id', ({ params, body }) => uniqueGuard(() => {
  q(`UPDATE parts SET pn = ?, name = ?, models = ?, note = ? WHERE id = ?`).run(...partFields(body), params.id);
  return { ok: true };
}));
route('DELETE', '/api/parts/:id', ({ params }) => {
  q(`DELETE FROM parts WHERE id = ?`).run(params.id);
  return { ok: true };
});
// CSV: PN varsa günceller, yoksa ekler
route('POST', '/api/parts/import', ({ body }) => tx(() => {
  let added = 0, updated = 0, skipped = 0;
  for (const r of body.rows || []) {
    const pn = str(r.pn);
    if (!PN_RE.test(pn)) { skipped++; continue; }
    const ex = q(`SELECT id FROM parts WHERE pn = ?`).get(pn);
    if (ex) { q(`UPDATE parts SET name = ?, models = ?, note = ? WHERE id = ?`).run(str(r.name), str(r.models), str(r.note), ex.id); updated++; }
    else { q(`INSERT INTO parts (pn, name, models, note) VALUES (?,?,?,?)`).run(pn, str(r.name), str(r.models), str(r.note)); added++; }
  }
  return { added, updated, skipped };
}));

// Katalog kodu 9.01.4980 -> depo PN biçimi 09.01.4980 (ilk grup sıfırla doldurulur)
const padPn = (code) => String(code).split('.').map((g, i) => g.padStart(PN_FORMAT[i] || g.length, '0')).join('.');
const shortMachine = (m) => (m.name || m.title || m.code).split('-')[0].trim();
route('POST', '/api/catalog/import', () => {
  if (!fs.existsSync(CATALOG_FILE)) throw new HttpError(404, 'export/roborock_data.json bulunamadı');
  const data = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
  const machines = new Map(data.machines.map((m) => [m.code, m]));
  return tx(() => {
    const insM = q(`INSERT INTO machines (code, name, title, sn) VALUES (?,?,?,?)
      ON CONFLICT(code) DO UPDATE SET name = excluded.name, title = excluded.title, sn = excluded.sn`);
    for (const m of data.machines) insM.run(m.code, str(m.name), str(m.title), str(m.sn));
    const find = q(`SELECT id, name FROM parts WHERE pn = ?`);
    const upd = q(`UPDATE parts SET name = ?, models = ?, category = ?, name_en = ?, images = ?, info = ?, machine_codes = ? WHERE id = ?`);
    const ins = q(`INSERT INTO parts (pn, name, models, note, category, name_en, images, info, machine_codes) VALUES (?,?,?,'',?,?,?,?,?)`);
    let added = 0, updated = 0, skipped = 0;
    for (const m of data.materials) {
      const pn = padPn(m.code);
      if (!PN_RE.test(pn)) { skipped++; continue; }
      const codes = m.compatible_machine_codes || [];
      const models = [...new Set(codes.map((c) => machines.get(c)).filter(Boolean).map(shortMachine))].join(', ');
      const info = {
        dimensions_mm: m.dimensions_mm, weight_kg: m.weight_kg, box_dimensions_mm: m.box_dimensions_mm, box_weight_kg: m.box_weight_kg,
        moq: m.moq, can_reissue: m.can_reissue, is_rma: m.is_rma, is_magnetic: m.is_magnetic, is_electrical: m.is_electrical,
        material_tr: m.material_tr, alternatives: m.alternatives || [], catalog_code: m.code,
      };
      const vals = [models, str(m.category), str(m.title_en), JSON.stringify(m.images || []), JSON.stringify(info), codes.join(',')];
      const ex = find.get(pn);
      if (ex) { upd.run(ex.name || str(m.title_tr), ...vals, ex.id); updated++; }
      else { ins.run(pn, str(m.title_tr), ...vals); added++; }
    }
    camera.partMap = null; // kamera indeksinin PN eşlemesi yenilensin
    return { added, updated, skipped, machines: data.machines.length };
  });
});

// Cihaz modelleri listesi (kamera ve filtreler için kısa adlar)
route('GET', '/api/models', () => {
  const names = new Map();
  for (const m of q(`SELECT name, title, code FROM machines`).all()) {
    const n = shortMachine(m).replace(/\s+(Black|White|Grey|Gray|Silver|黑色|白色|深灰)$/i, '').trim();
    if (n && !/[一-鿿]/.test(n)) names.set(n.toLowerCase(), n);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
});

// ---- Kamera ile görsel tanıma (isteğe bağlı; npm install + kamera-hazirla.bat gerekir) ----
const camera = require('./tools/camera');
function cameraStatus() { return camera.status(); }
route('GET', '/api/camera/status', () => camera.status());

// ---- HTTP ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png' };
const send = (res, code, data, headers = {}) => {
  const isBuf = Buffer.isBuffer(data) || typeof data === 'string';
  res.writeHead(code, { 'Content-Type': isBuf ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isBuf ? data : JSON.stringify(data));
};
const readBody = (req, limit = 8e6) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { reject(new HttpError(413, 'Çok büyük')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/backup' && req.method === 'GET') {
      const stamp = new Date().toISOString().slice(0, 10);
      return send(res, 200, fs.readFileSync(DB_FILE), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="depo-yedek-${stamp}.db"` });
    }
    // Kamera karesi: ham JPEG gövde -> en benzer katalog parçaları
    if (url.pathname === '/api/identify' && req.method === 'POST') {
      const buf = await readBody(req);
      const out = await camera.identify(buf, { model: url.searchParams.get('model') || '', category: url.searchParams.get('category') || '' }, db);
      return send(res, 200, out);
    }
    if (url.pathname.startsWith('/api/')) {
      const raw = (await readBody(req)).toString('utf8');
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        const body = raw ? JSON.parse(raw) : {};
        const out = r.fn({ params: { ...m.groups }, body, query: Object.fromEntries(url.searchParams) });
        if (req.method !== 'GET') bump();
        return send(res, 200, out);
      }
      return send(res, 404, { error: 'Bulunamadı' });
    }
    // katalog resimleri: /img/images/<kod>/<dosya>  -> export/images/...
    if (url.pathname.startsWith('/img/')) {
      const imgRoot = path.join(EXPORT_DIR, 'images');
      const file = path.join(EXPORT_DIR, path.normalize(decodeURIComponent(url.pathname.slice(5))));
      if (!file.startsWith(imgRoot + path.sep) || !fs.existsSync(file)) return send(res, 404, 'Bulunamadı');
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': ext === '.png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'max-age=604800' });
      return fs.createReadStream(file).pipe(res);
    }
    // statik dosyalar
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = path.join(PUBLIC, path.normalize(rel));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Bulunamadı');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (!res.headersSent) send(res, Number.isInteger(e.code) ? e.code : 500, { error: e.message });
  }
}

// Aynı ağdaki diğer bilgisayar/telefonların kullanacağı adresler
const lanIps = Object.values(require('node:os').networkInterfaces()).flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
http.createServer(handle).listen(PORT, '0.0.0.0', () => {
  console.log(`TeknikDepo hazır: http://localhost:${PORT}`);
  if (lanIps.length) console.log(`Diğer bilgisayarlardan: ${lanIps.map((ip) => `http://${ip}:${PORT}`).join('  veya  ')}`);
});

// Telefon/başka bilgisayarda kamera için HTTPS gerekir (tarayıcı kuralı). cert/ klasöründe sertifika varsa açılır.
const keyFile = path.join(CERT_DIR, 'key.pem'), certFile = path.join(CERT_DIR, 'cert.pem');
if (fs.existsSync(keyFile) && fs.existsSync(certFile)) {
  https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, handle)
    .listen(HTTPS_PORT, '0.0.0.0', () => console.log(`Kamera için (telefon/diğer PC): ${lanIps.map((ip) => `https://${ip}:${HTTPS_PORT}`).join('  veya  ') || `https://localhost:${HTTPS_PORT}`}`));
} else console.log('Not: telefonda kamera için önce "sertifika-olustur.bat" çalıştırın.');
camera.init(db).catch(() => {});

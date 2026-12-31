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

-- Raf düzeni (v3): Raf (harf, örn. A) bir ızgaradır. Hücreler sütun sütun numaralanır: A-1, A-2, A-3 (1. sütun yukarıdan aşağı), A-4…
-- Her rafın ayrıca "raf üstü" ve "raf dibi" (zemin) bölgesi vardır.
CREATE TABLE IF NOT EXISTS racks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  ncols INTEGER NOT NULL DEFAULT 3,
  nrows INTEGER NOT NULL DEFAULT 3,
  col_w TEXT NOT NULL DEFAULT '[]',
  row_h TEXT NOT NULL DEFAULT '[]',
  depth INTEGER NOT NULL DEFAULT 45,
  x INTEGER NOT NULL DEFAULT 40,
  y INTEGER NOT NULL DEFAULT 40,
  rot INTEGER NOT NULL DEFAULT 0
);
-- Hücre içeriği: open = açık raf (parçalar doğrudan rafta), box = kutu(lar), drawer = çekmeceler
-- layout: üstten alta her sıradaki kutu/çekmece sayısı, örn. [2] = yan yana 2 kutu, [4,4,4] = 3 sıra 4'er çekmece
CREATE TABLE IF NOT EXISTS cells (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rack_id INTEGER NOT NULL REFERENCES racks(id) ON DELETE CASCADE,
  zone TEXT NOT NULL DEFAULT 'grid',
  r INTEGER NOT NULL DEFAULT 0,
  c INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'open',
  layout TEXT NOT NULL DEFAULT '[]',
  label TEXT NOT NULL DEFAULT ''
);
-- Parça konabilen her yer: açık hücre, her kutu, her çekmece, odadaki zemin alanı
CREATE TABLE IF NOT EXISTS places (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cell_id INTEGER REFERENCES cells(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES room_items(id) ON DELETE CASCADE,
  r INTEGER NOT NULL DEFAULT 0,
  c INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS place_parts (
  place_id INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  PRIMARY KEY (place_id, part_id)
);
-- Teknisyenlerin kullandığı farklı PN'ler: bu PN aranınca ana parça (depodaki) bulunur
CREATE TABLE IF NOT EXISTS part_aliases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  part_id INTEGER NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (part_id, alias)
);
`);
const addCol = (table, col, def) => {
  if (db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  return true;
};
// Katalog alanları
addCol('parts', 'category', "TEXT NOT NULL DEFAULT ''");
// Göz numaralaması: 0 = önden bakınca soldan, 1 = sağdan başlar (örn. B1 rafın en sağ üstünde)
addCol('racks', 'rev', 'INTEGER NOT NULL DEFAULT 0');
// Karışık bölme: göz (veya boydan boya bir sıra) numaralı çekmece yerine tek alan; not aramada bulunur
addCol('cells', 'note', "TEXT NOT NULL DEFAULT ''");
// Çekmeceli gözde kasanın üstünde/yanında ayrıca duran koli sayısı (places.r = -1)
addCol('cells', 'boxes', 'INTEGER NOT NULL DEFAULT 0');
addCol('parts', 'name_en', "TEXT NOT NULL DEFAULT ''");
// "Burada yok": parça kayıtlı yerinde bulunamadıysa işaretlendiği tarih (kayıt silinmez)
addCol('place_parts', 'missing', "TEXT NOT NULL DEFAULT ''");
addCol('parts', 'images', "TEXT NOT NULL DEFAULT '[]'");
addCol('parts', 'info', "TEXT NOT NULL DEFAULT '{}'");
addCol('parts', 'machine_codes', "TEXT NOT NULL DEFAULT ''");

// ---- Depolar (odalar): sıralamadaki ilk depo ana depodur; aramada önce oradaki yer gösterilir ----
db.exec(`CREATE TABLE IF NOT EXISTS rooms (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0)`);
if (!db.prepare(`SELECT 1 FROM rooms`).get()) db.prepare(`INSERT INTO rooms (id, name, sort) VALUES (1, 'Teknik Servis Deposu', 1)`).run();
addCol('room_items', 'room_id', 'INTEGER NOT NULL DEFAULT 1');
// Yerdeki alanın notu (hangi cihazlar duruyor); aramada bulunur
addCol('room_items', 'note', "TEXT NOT NULL DEFAULT ''");
// Arama kaydı: hangi parça kaç kez arandı (yeri girilmemiş ama aranan parçalar listesi için)
db.exec(`CREATE TABLE IF NOT EXISTS search_log (part_id INTEGER PRIMARY KEY REFERENCES parts(id) ON DELETE CASCADE, n INTEGER NOT NULL DEFAULT 0, last TEXT NOT NULL DEFAULT '')`);
// Eski racks tablosunda harf tüm programda benzersizdi; artık her depoda A, B… olabilir. Tablo yeniden kurulur.
if (!/room_id/.test(db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'racks'`).get()?.sql || '')) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`CREATE TABLE racks_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER NOT NULL DEFAULT 1, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0,
      ncols INTEGER NOT NULL DEFAULT 3, nrows INTEGER NOT NULL DEFAULT 3, col_w TEXT NOT NULL DEFAULT '[]', row_h TEXT NOT NULL DEFAULT '[]',
      depth INTEGER NOT NULL DEFAULT 45, x INTEGER NOT NULL DEFAULT 40, y INTEGER NOT NULL DEFAULT 40, rot INTEGER NOT NULL DEFAULT 0)`);
    db.exec(`INSERT INTO racks_new (id, room_id, name, sort, ncols, nrows, col_w, row_h, depth, x, y, rot)
      SELECT id, 1, name, sort, ncols, nrows, col_w, row_h, depth, x, y, rot FROM racks`);
    db.exec('DROP TABLE racks');
    db.exec('ALTER TABLE racks_new RENAME TO racks');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  db.exec('PRAGMA foreign_keys = ON');
}

// PN biçimi: rakam grupları, örn. 9.01.4980 -> [1,2,4] (eski biçim 09.01.4980 de girişte kabul edilir)
const PN_FORMAT = [1, 2, 4];
const PN_RE = new RegExp('^' + PN_FORMAT.map((n) => `\\d{${n}}`).join('\\.') + '$');
const PN_EXAMPLE = PN_FORMAT.map((n) => '0'.repeat(n)).join('.');
// Eski biçimdeki PN'i (09.01.4980) yeni biçime çevirir: ilk gruptaki baştaki sıfır atılır
const toPn = (s) => String(s).trim().replace(/^0+(\d)\./, '$1.');

const q = (sql) => db.prepare(sql);
const tx = (fn) => {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};
const rowLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, parseInt(n, 10) || lo));
const str = (v) => (v == null ? '' : String(v).trim());
const rot90 = (v) => (((Math.round(+v || 0) % 360) + 360) % 360); // serbest açı (derece)
const tableExists = (t) => !!q(`SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?`).get(t);

class HttpError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

const CELL_KINDS = { open: 'Açık raf', box: 'Kutu', drawer: 'Çekmece', mixed: 'Karışık' };
const isSingle = (kind) => kind === 'open' || kind === 'mixed'; // tek yer sayılan göz türleri
const rowName = (r, n) => (n === 1 ? 'tek sıra' : r === 0 ? 'üst sıra' : r === n - 1 ? 'alt sıra' : n === 3 ? 'orta sıra' : `${r + 1}. sıra`);
const DEF_COL = 50, DEF_ROW = 35; // cm
const parseLayout = (v) => {
  let a = v;
  if (typeof v === 'string') { try { a = JSON.parse(v); } catch { a = v.split(/[,\s]+/); } }
  a = (Array.isArray(a) ? a : []).map((n) => parseInt(n, 10)).filter((n) => n >= 1).map((n) => Math.min(n, 30));
  return a.slice(0, 30);
};
// [50, 60] gibi ölçü listesini n elemana tamamla
const parseNums = (v, n, def, lo, hi) => {
  let a = v;
  if (typeof v === 'string') { try { a = JSON.parse(v || '[]'); } catch { a = []; } }
  if (!Array.isArray(a)) a = [];
  const out = [];
  for (let i = 0; i < n; i++) out.push(clamp(a[i] ?? a[a.length - 1] ?? def, lo, hi));
  return out;
};
const rackOut = (r) => ({ ...r, col_w: parseNums(r.col_w, r.ncols, DEF_COL, 10, 400), row_h: parseNums(r.row_h, r.nrows, DEF_ROW, 10, 250) });
const cellLayout = (kind, layout) => {
  const a = parseLayout(layout);
  if (isSingle(kind)) return [];
  if (a.length) return a;
  return kind === 'box' ? [1] : [4, 4, 4];
};
const cellPositions = (cell) => {
  if (isSingle(cell.kind)) return [[0, 0]];
  const out = [];
  if (cell.kind === 'drawer') for (let c = 0; c < (cell.boxes || 0); c++) out.push([-1, c]);
  parseLayout(cell.layout).forEach((n, r) => { for (let c = 0; c < n; c++) out.push([r, c]); });
  return out.length ? out : [[0, 0]];
};

// ---- Konum adı (hata mesajları için; arayüz aynısını kendisi hesaplar) ----
function cellCode(cell, rack) {
  if (cell.zone === 'top') return `${rack.name} raf üstü`;
  if (cell.zone === 'floor') return `${rack.name} raf dibi`;
  if (cell.zone === 'back') return `${rack.name} raf arkası ${rowName(cell.r, rack.nrows)}`;
  if (cell.zone === 'row') return `${rack.name} rafı ${rowName(cell.r, rack.nrows)}`;
  return cell.label || `${rack.name}-${(rack.rev ? rack.ncols - 1 - cell.c : cell.c) * rack.nrows + cell.r + 1}`;
}
function placeCode(placeId) {
  const p = q(`SELECT * FROM places WHERE id = ?`).get(placeId);
  if (!p) return '?';
  if (p.item_id) return q(`SELECT label FROM room_items WHERE id = ?`).get(p.item_id)?.label || 'Zemin alanı';
  const cell = q(`SELECT * FROM cells WHERE id = ?`).get(p.cell_id);
  const rack = q(`SELECT * FROM racks WHERE id = ?`).get(cell.rack_id);
  const room = q(`SELECT * FROM rooms WHERE id = ?`).get(rack.room_id);
  const main = q(`SELECT id FROM rooms ORDER BY sort, id LIMIT 1`).get();
  const base = (room && main && room.id !== main.id ? room.name + ' › ' : '') + cellCode(cell, rack);
  if (isSingle(cell.kind)) return base;
  if (p.r < 0) return `${base} · Kutu ${p.c + 1}`; // çekmeceli gözdeki ayrı koli
  if (cell.kind === 'drawer') return `${base} · Çekmece ${rowLetter(p.r)}${p.c + 1}`;
  const pos = cellPositions(cell);
  return pos.length === 1 ? `${base} · Kutu` : `${base} · Kutu ${pos.findIndex(([r, c]) => r === p.r && c === p.c) + 1}`;
}
// Silinecek yerlerde parça varsa işlemi reddet (yanlışlıkla bilgi kaybı olmasın)
function guardEmpty(placeIds, what) {
  if (!placeIds.length) return;
  const full = q(`SELECT DISTINCT place_id FROM place_parts WHERE place_id IN (${placeIds.map(() => '?').join(',')})`).all(...placeIds);
  if (full.length) {
    const names = full.slice(0, 6).map((f) => placeCode(f.place_id));
    throw new HttpError(400, `${what} yapılamaz: içinde parça kayıtlı yerler var (${names.join(', ')}${full.length > 6 ? '…' : ''}). Önce bu parçaları başka yere taşıyın veya çıkarın.`);
  }
}
const ids = (rows) => rows.map((r) => r.id);
const cellPlaceIds = (cellId) => ids(q(`SELECT id FROM places WHERE cell_id = ?`).all(cellId));

// Hücrenin yerlerini türüne/düzenine göre eşitle
function syncCellPlaces(cell) {
  const want = new Set(cellPositions(cell).map(([r, c]) => r + ',' + c));
  const have = q(`SELECT * FROM places WHERE cell_id = ?`).all(cell.id);
  const extra = have.filter((p) => !want.has(p.r + ',' + p.c));
  guardEmpty(ids(extra), 'Bu değişiklik');
  for (const p of extra) q(`DELETE FROM places WHERE id = ?`).run(p.id);
  const got = new Set(have.map((p) => p.r + ',' + p.c));
  const ins = q(`INSERT INTO places (cell_id, r, c) VALUES (?, ?, ?)`);
  for (const k of want) if (!got.has(k)) { const [r, c] = k.split(',').map(Number); ins.run(cell.id, r, c); }
}
function insertCell(rackId, zone, r, c, kind = 'open', layout = []) {
  const id = Number(q(`INSERT INTO cells (rack_id, zone, r, c, kind, layout) VALUES (?,?,?,?,?,?)`).run(rackId, zone, r, c, kind, JSON.stringify(layout)).lastInsertRowid);
  syncCellPlaces(q(`SELECT * FROM cells WHERE id = ?`).get(id));
  return id;
}
// Rafın boyutuna göre hücreleri ekle/çıkar (içinde parça olan hücre silinmez)
// Verilen yerlerdeki bütün parçaları tek bir yere toplar (karışık bölme yaparken bilgi kaybolmasın)
function gatherParts(fromPlaceIds, toPlaceId) {
  for (const id of fromPlaceIds) {
    if (id === toPlaceId) continue;
    q(`INSERT OR IGNORE INTO place_parts (place_id, part_id) SELECT ?, part_id FROM place_parts WHERE place_id = ?`).run(toPlaceId, id);
    q(`DELETE FROM place_parts WHERE place_id = ?`).run(id);
  }
}
const firstPlace = (cellId) => q(`SELECT id FROM places WHERE cell_id = ? AND r >= 0 ORDER BY r, c LIMIT 1`).get(cellId)?.id;
function ensureRackCells(rackId) {
  const rk = q(`SELECT * FROM racks WHERE id = ?`).get(rackId);
  const cells = q(`SELECT * FROM cells WHERE rack_id = ?`).all(rackId);
  const out = cells.filter((c) => (c.zone === 'grid' && (c.r >= rk.nrows || c.c >= rk.ncols)) || (c.zone === 'row' && c.r >= rk.nrows) || (c.zone === 'back' && (!rk.back || c.r >= rk.nrows)));
  guardEmpty(out.flatMap((c) => cellPlaceIds(c.id)), out.every((c) => c.zone === 'back') ? 'Raf arkasını kaldırma' : 'Rafı küçültme');
  for (const c of out) q(`DELETE FROM cells WHERE id = ?`).run(c.id);
  const have = new Set(cells.filter((c) => c.zone === 'grid').map((c) => c.r + ',' + c.c));
  for (let c = 0; c < rk.ncols; c++) for (let r = 0; r < rk.nrows; r++) if (!have.has(r + ',' + c)) insertCell(rackId, 'grid', r, c);
  for (const zone of ['top', 'floor']) if (!cells.some((c) => c.zone === zone)) insertCell(rackId, zone, 0, 0);
  // raf arkası: her kat ayrı yer
  if (rk.back) for (let r = 0; r < rk.nrows; r++) if (!cells.some((c) => c.zone === 'back' && c.r === r)) insertCell(rackId, 'back', r, 0);
}
const nextRackName = (roomId = 1) => {
  const used = new Set(q(`SELECT name FROM racks WHERE room_id = ?`).all(roomId).map((r) => r.name));
  let i = 0; while (used.has(rowLetter(i))) i++;
  return rowLetter(i);
};
function addRack(name, cols = 3, rows = 3, pos = {}, colW = [], rowH = [], roomId = 1) {
  const sort = q(`SELECT COALESCE(MAX(sort), 0) + 1 n FROM racks WHERE room_id = ?`).get(roomId).n;
  const nc = clamp(cols, 1, 60), nr = clamp(rows, 1, 20);
  const id = Number(q(`INSERT INTO racks (room_id, name, sort, ncols, nrows, col_w, row_h, depth, x, y, rot, rev, back) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(roomId, name, sort, nc, nr, JSON.stringify(parseNums(colW, nc, DEF_COL, 10, 400)), JSON.stringify(parseNums(rowH, nr, DEF_ROW, 10, 250)),
      clamp(pos.depth ?? 45, 15, 200), Math.round(+(pos.x ?? 60)) || 0, Math.round(+(pos.y ?? 60 + (sort - 1) * 140)) || 0, rot90(pos.rot ?? 0), pos.rev ? 1 : 0, pos.back ? 1 : 0).lastInsertRowid);
  ensureRackCells(id);
  return id;
}

// ---- Eski yapılardan (v1 dolap / v2 sıra-ünite-kat) yeni raf yapısına tek seferlik taşıma ----
if (!q(`SELECT 1 FROM meta WHERE key = 'v3_migrated'`).get()) {
  tx(() => {
    const used = new Set(q(`SELECT name FROM racks`).all().map((r) => r.name));
    const takeName = (want) => { let n = want && !used.has(want) ? want : null; if (!n) { let i = 0; while (used.has(rowLetter(i))) i++; n = rowLetter(i); } used.add(n); return n; };
    const putParts = (placeId, partIds) => { if (!placeId) return; const ins = q(`INSERT OR IGNORE INTO place_parts (place_id, part_id) VALUES (?, ?)`); for (const p of partIds) ins.run(placeId, p); };
    const placeAt = (cellId, r, c) => q(`SELECT id FROM places WHERE cell_id = ? AND r = ? AND c = ?`).get(cellId, r, c)?.id;
    const cellAt = (rackId, zone, r = 0, c = 0) => q(`SELECT * FROM cells WHERE rack_id = ? AND zone = ? AND r = ? AND c = ?`).get(rackId, zone, r, c);
    const setCell = (cell, kind, layout) => {
      q(`UPDATE cells SET kind = ?, layout = ? WHERE id = ?`).run(kind, JSON.stringify(layout), cell.id);
      syncCellPlaces({ ...cell, kind, layout: JSON.stringify(layout) });
    };
    for (const it of q(`SELECT id FROM room_items WHERE kind = 'floor'`).all())
      if (!q(`SELECT 1 FROM places WHERE item_id = ?`).get(it.id)) q(`INSERT INTO places (item_id) VALUES (?)`).run(it.id);

    if (tableExists('rack_rows') && tableExists('rack_units') && tableExists('location_parts')) {
      const locParts = (locId) => q(`SELECT part_id FROM location_parts WHERE location_id = ?`).all(locId).map((x) => x.part_id);
      for (const row of q(`SELECT * FROM rack_rows ORDER BY sort, id`).all()) {
        const units = q(`SELECT * FROM rack_units WHERE row_id = ? ORDER BY sort, id`).all(row.id);
        const levelsBy = units.map((u) => q(`SELECT * FROM rack_levels WHERE unit_id = ? ORDER BY sort, id`).all(u.id));
        const cols = Math.max(1, units.length), rows = Math.max(1, ...levelsBy.map((l) => l.length));
        const rowH = Array.from({ length: rows }, (_, r) => Math.max(DEF_ROW, ...levelsBy.map((l) => l[r]?.height || 0)));
        const rackId = addRack(takeName(row.name), cols, rows, { x: row.rx, y: row.ry, rot: row.rrot }, units.map((u) => u.width), rowH);
        const topLoc = q(`SELECT id FROM locations WHERE kind = 'top' AND row_id = ?`).get(row.id);
        if (topLoc) putParts(placeAt(cellAt(rackId, 'top').id, 0, 0), locParts(topLoc.id));
        units.forEach((u, c) => levelsBy[c].forEach((lv, r) => {
          const slots = q(`SELECT * FROM rack_slots WHERE level_id = ? ORDER BY sort, id`).all(lv.id);
          if (!slots.length) return;
          const cell = cellAt(rackId, 'grid', r, c);
          if (slots.length === 1 && slots[0].kind === 'cabinet') {
            setCell(cell, 'drawer', cellLayout('drawer', slots[0].layout));
            for (const l of q(`SELECT * FROM locations WHERE slot_id = ?`).all(slots[0].id)) putParts(placeAt(cell.id, l.r, l.c), locParts(l.id));
          } else {
            setCell(cell, 'box', [Math.min(slots.length, 30)]);
            slots.forEach((s, i) => { for (const l of q(`SELECT id FROM locations WHERE slot_id = ?`).all(s.id)) putParts(placeAt(cell.id, 0, Math.min(i, 29)), locParts(l.id)); });
          }
        }));
      }
      for (const l of q(`SELECT * FROM locations WHERE kind = 'floor'`).all()) putParts(q(`SELECT id FROM places WHERE item_id = ?`).get(l.item_id)?.id, locParts(l.id));
    } else if (tableExists('sections')) {
      const hasDP = tableExists('drawer_parts');
      for (const s of q(`SELECT * FROM sections ORDER BY sort, id`).all()) {
        const rackId = addRack(takeName(), 1, 1, { x: s.rx ?? 60, y: s.ry ?? 60, rot: s.rrot ?? 0 }, [Math.max(DEF_COL, s.cols * 12)], [Math.max(DEF_ROW, s.rows * 10)]);
        const cell = cellAt(rackId, 'grid', 0, 0);
        setCell(cell, 'drawer', Array(clamp(s.rows, 1, 30)).fill(clamp(s.cols, 1, 30)));
        if (hasDP) for (const x of q(`SELECT d.r, d.c, dp.part_id FROM drawer_parts dp JOIN drawers d ON d.id = dp.drawer_id WHERE d.section_id = ? AND dp.qty > 0`).all(s.id))
          putParts(placeAt(cell.id, x.r, x.c), [x.part_id]);
      }
    }
    q(`INSERT OR REPLACE INTO meta (key, value) VALUES ('v3_migrated', datetime('now'))`).run();
  });
}

// ---- Raf arkası: sırt sırta duran iki rafın arasındaki boşluk ----
// İlk kurulumda arkasında başka raf olan raflarda açılır; sonra raf ayarlarından açılıp kapatılır.
if (addCol('racks', 'back', 'INTEGER NOT NULL DEFAULT 0')) tx(() => {
  const all = q(`SELECT * FROM racks`).all().map((r) => {
    const w = parseNums(r.col_w, r.ncols, DEF_COL, 10, 400).reduce((a, b) => a + b, 0), a = r.rot * Math.PI / 180;
    return { ...r, w, cx: r.x + w / 2, cy: r.y + r.depth / 2, bx: Math.sin(a), by: -Math.cos(a) }; // bx, by: rafın arka yönü
  });
  for (const r of all) {
    const behind = all.some((o) => {
      if (o.id === r.id || o.room_id !== r.room_id || r.bx * o.bx + r.by * o.by > -0.9) return false;
      const dx = o.cx - r.cx, dy = o.cy - r.cy, gap = dx * r.bx + dy * r.by - (r.depth + o.depth) / 2;
      return gap > -5 && gap < 40 && Math.abs(dx * r.by - dy * r.bx) < (r.w + o.w) / 4;
    });
    if (!behind) continue;
    q(`UPDATE racks SET back = 1 WHERE id = ?`).run(r.id);
    ensureRackCells(r.id);
  }
});
function backupDb() {
  const file = path.join(path.dirname(DB_FILE), `depo-yedek-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.db`);
  fs.copyFileSync(DB_FILE, file, fs.constants.COPYFILE_EXCL);
  return file;
}
require('./tools/yerlesim-2026-12')({
  q, tx, addRack,
  backup: backupDb,
});

// ---- PN biçimi 09.01.4980 -> 9.01.4980 (tek seferlik; aynı PN yeni biçimde zaten varsa eski kayda dokunulmaz) ----
if (q(`SELECT 1 FROM parts WHERE pn GLOB '0[0-9].*' LIMIT 1`).get()) {
  const n = tx(() => {
    const r = q(`UPDATE parts SET pn = substr(pn, 2) WHERE pn GLOB '0[0-9].*' AND substr(pn, 2) NOT IN (SELECT pn FROM parts)`).run().changes;
    q(`UPDATE OR IGNORE part_aliases SET alias = substr(alias, 2) WHERE alias GLOB '0[0-9].[0-9]*'`).run();
    if (tableExists('movements')) q(`UPDATE movements SET pn = substr(pn, 2) WHERE pn GLOB '0[0-9].*'`).run();
    return r;
  });
  console.log(`${n} PN yeni biçime (0.00.0000) çevrildi.`);
}

// ---- Türkçe parça adları ----
// Katalogdaki Türkçe adlar makine çevirisiydi; İngilizce addan depo diliyle yeniden üretilir.
// Eski ad name_orig'de saklanır, elle yazılmış adlara dokunulmaz. Sözlük değişince açılışta yeniden uygulanır.
addCol('parts', 'name_orig', "TEXT NOT NULL DEFAULT ''");
addCol('parts', 'name_auto', "TEXT NOT NULL DEFAULT ''");
const ceviri = require('./tools/ceviri');
function applyNames() {
  const upd = q(`UPDATE parts SET name = ?, name_orig = ?, name_auto = ? WHERE id = ?`);
  let n = 0;
  for (const p of q(`SELECT id, name, name_en, name_orig, name_auto FROM parts WHERE name_en <> ''`).all()) {
    // katalog adları "Kod-Açıklama-Bölge" biçiminde; tiresi kaldırılmış ad elle yazılmıştır (bozuk eski çeviriler hariç)
    const byHand = p.name_auto ? p.name !== p.name_auto
      : p.name !== '' && p.name_en.includes('-') && !/[-–]/.test(p.name) && !ceviri.isBroken(p.name) && !/anakara/i.test(p.name);
    if (byHand) continue;
    const orig = p.name_auto ? p.name_orig : p.name;
    const name = ceviri.translate(p.name_en) || ceviri.fix(orig) || p.name_en;
    if (name === p.name && name === p.name_auto) continue;
    upd.run(name, orig, name, p.id);
    n++;
  }
  q(`INSERT OR REPLACE INTO meta (key, value) VALUES ('ad_surum', ?)`).run(ceviri.VERSION);
  return n;
}
if (q(`SELECT value FROM meta WHERE key = 'ad_surum'`).get()?.value !== ceviri.VERSION) {
  const n = tx(applyNames);
  if (n) console.log(`${n} parça adı güncellendi.`);
}

// ---- Alternatif PN grupları ----
// Katalogda her parçanın "alternatifleri" İngilizce parça adı olarak yazılı; adlar PN'lere eşlenip birbirine bağlı parçalar gruplanır.
// Elle eklenen alternatif PN katalogdaki başka bir parçaysa o da aynı gruba girer.
let groupsCache = null;
function altGroups() {
  if (groupsCache) return groupsCache;
  const parts = q(`SELECT id, pn, name_en, info FROM parts`).all();
  const byTitle = new Map(), byPn = new Map();
  for (const p of parts) {
    byPn.set(p.pn, p.id);
    const k = p.name_en.trim().toLowerCase();
    if (k) { if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(p.id); }
  }
  const parent = new Map();
  const find = (x) => { while (parent.has(x) && parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x)) ?? parent.get(x)); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) { parent.set(ra, rb); if (!parent.has(rb)) parent.set(rb, rb); } };
  for (const p of parts) {
    let alts = [];
    try { alts = JSON.parse(p.info || '{}').alternatives || []; } catch {}
    for (const a of alts) for (const other of byTitle.get(String(a).trim().toLowerCase()) || []) if (other !== p.id) union(p.id, other);
  }
  for (const a of q(`SELECT part_id, alias FROM part_aliases`).all()) {
    const other = byPn.get(a.alias);
    if (other && other !== a.part_id) union(a.part_id, other);
  }
  const groups = new Map();
  for (const id of parent.keys()) { const r = find(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); }
  groupsCache = [...groups.values()].filter((g) => g.length > 1);
  return groupsCache;
}

// ---- Çok kullanıcı: her değişiklikte sürüm artar, istemciler kısa aralıkla yoklar ----
let version = Date.now();
const bump = () => { version++; };

// ---- API ----
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/version', () => ({ v: version }));

// tools/ altındaki model listeleri; her istekte okunur, dosyayı değiştirince sayfayı yenilemek yeter
function listFile(name) {
  try { return fs.readFileSync(path.join(__dirname, 'tools', name), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')); }
  catch { return []; }
}

route('GET', '/api/state', () => ({
  v: version,
  hiddenModels: listFile('gizli-modeller.txt'), // serviste görülmeyenler: listelenmez, parçalar silinmez
  modelTwins: listFile('model-esleri.txt').map((l) => l.split('=').map((x) => x.trim())).filter((x) => x.length === 2 && x[0] && x[1]),
  popularModels: listFile('populer-modeller.txt'), // Türkiye'de çok satılanlar, sırasıyla
  rooms: q(`SELECT * FROM rooms ORDER BY sort, id`).all(),
  racks: q(`SELECT * FROM racks ORDER BY room_id, sort, id`).all().map(rackOut),
  cells: q(`SELECT * FROM cells ORDER BY rack_id, zone, c, r`).all().map((c) => ({ ...c, layout: parseLayout(c.layout) })),
  places: q(`SELECT * FROM places`).all(),
  placeParts: q(`SELECT * FROM place_parts`).all(),
  parts: q(`SELECT id, pn, name, name_en AS en, models, note, category, json_extract(images, '$[0]') AS img FROM parts ORDER BY pn`).all(),
  aliases: q(`SELECT * FROM part_aliases ORDER BY alias`).all(),
  groups: altGroups(),
  roomItems: q(`SELECT * FROM room_items ORDER BY id`).all(),
  pnFormat: PN_FORMAT,
  catalogAvailable: catalog.packages().length > 0,
  camera: cameraStatus(),
}));

// --- Raf ---
route('POST', '/api/racks', ({ body }) => tx(() => {
  const roomId = Number(body.room_id) || q(`SELECT id FROM rooms ORDER BY sort, id LIMIT 1`).get().id;
  if (!q(`SELECT 1 FROM rooms WHERE id = ?`).get(roomId)) throw new HttpError(404, 'Depo yok');
  const name = str(body.name).toUpperCase() || nextRackName(roomId);
  if (q(`SELECT 1 FROM racks WHERE room_id = ? AND name = ?`).get(roomId, name)) throw new HttpError(400, `Bu depoda ${name} rafı zaten var`);
  return { id: addRack(name, body.cols ?? 3, body.rows ?? 3, body, [], [], roomId) };
}));
route('PUT', '/api/racks/:id', ({ params, body }) => tx(() => {
  const r = q(`SELECT * FROM racks WHERE id = ?`).get(params.id);
  if (!r) throw new HttpError(404, 'Raf yok');
  const name = body.name != null ? str(body.name).toUpperCase() || r.name : r.name;
  if (name !== r.name && q(`SELECT 1 FROM racks WHERE room_id = ? AND name = ?`).get(r.room_id, name)) throw new HttpError(400, `Bu depoda ${name} rafı zaten var`);
  const nc = clamp(body.cols ?? r.ncols, 1, 60), nr = clamp(body.rows ?? r.nrows, 1, 20);
  q(`UPDATE racks SET name = ?, ncols = ?, nrows = ?, col_w = ?, row_h = ?, depth = ?, x = ?, y = ?, rot = ?, rev = ?, back = ? WHERE id = ?`).run(
    name, nc, nr,
    JSON.stringify(parseNums(body.col_w ?? r.col_w, nc, DEF_COL, 10, 400)), JSON.stringify(parseNums(body.row_h ?? r.row_h, nr, DEF_ROW, 10, 250)),
    clamp(body.depth ?? r.depth, 15, 200), Math.round(+(body.x ?? r.x)) || 0, Math.round(+(body.y ?? r.y)) || 0, rot90(body.rot ?? r.rot), body.rev != null ? (body.rev ? 1 : 0) : r.rev, body.back != null ? (body.back ? 1 : 0) : r.back, r.id);
  ensureRackCells(r.id);
  return { ok: true };
}));
route('DELETE', '/api/racks/:id', ({ params }) => tx(() => {
  guardEmpty(ids(q(`SELECT p.id FROM places p JOIN cells c ON c.id = p.cell_id WHERE c.rack_id = ?`).all(params.id)), 'Rafı silme');
  q(`DELETE FROM racks WHERE id = ?`).run(params.id);
  return { ok: true };
}));
// Raf kopyalama: aynı ölçü, açı ve göz düzeni (kutu/çekmece); parçalar ve özel göz adları kopyalanmaz.
// Yeni raf hedef depodaki ilk boş harfi alır (A, B varsa C; C silinirse sonraki kopya yine C olur).
route('POST', '/api/racks/:id/copy', ({ params, body }) => tx(() => {
  const src = q(`SELECT * FROM racks WHERE id = ?`).get(params.id);
  if (!src) throw new HttpError(404, 'Raf yok');
  const roomId = Number(body.room_id) || src.room_id;
  if (!q(`SELECT 1 FROM rooms WHERE id = ?`).get(roomId)) throw new HttpError(404, 'Depo yok');
  const r = rackOut(src), name = nextRackName(roomId);
  const id = addRack(name, src.ncols, src.nrows, { depth: src.depth, x: body.x ?? src.x + 40, y: body.y ?? src.y + 40, rot: body.rot ?? src.rot, rev: src.rev, back: src.back }, r.col_w, r.row_h, roomId);
  const upd = q(`UPDATE cells SET kind = ?, layout = ? WHERE rack_id = ? AND zone = ? AND r = ? AND c = ?`);
  for (const c of q(`SELECT * FROM cells WHERE rack_id = ?`).all(src.id)) {
    if (c.zone === 'row') insertCell(id, 'row', c.r, 0, 'mixed');
    else upd.run(c.kind, c.layout, id, c.zone, c.r, c.c);
  }
  for (const c of q(`SELECT * FROM cells WHERE rack_id = ?`).all(id)) syncCellPlaces(c);
  return { id, name };
}));
route('POST', '/api/racks/:id/move', ({ params, body }) => {
  const me = q(`SELECT room_id FROM racks WHERE id = ?`).get(params.id);
  const all = q(`SELECT id FROM racks WHERE room_id = ? ORDER BY sort, id`).all(me?.room_id ?? 0).map((r) => r.id);
  const i = all.indexOf(Number(params.id)), j = i + (body.dir < 0 ? -1 : 1);
  if (i >= 0 && j >= 0 && j < all.length) { [all[i], all[j]] = [all[j], all[i]]; all.forEach((id, k) => q(`UPDATE racks SET sort = ? WHERE id = ?`).run(k + 1, id)); }
  return { ok: true };
});

// --- Hücre içeriği (açık raf / kutu / çekmece) ---
route('PUT', '/api/cells/:id', ({ params, body }) => tx(() => {
  const c = q(`SELECT * FROM cells WHERE id = ?`).get(params.id);
  if (!c) throw new HttpError(404, 'Hücre yok');
  const kind = c.zone === 'row' ? 'mixed' : CELL_KINDS[body.kind] ? body.kind : c.kind;
  const layout = cellLayout(kind, body.layout != null ? body.layout : (kind === c.kind ? c.layout : []));
  const note = kind !== 'mixed' ? '' : body.note != null ? str(body.note).slice(0, 80) : c.note;
  // karışık bölmeye çevrilirken çekmecelerdeki parçalar tek alana toplanır
  if (kind === 'mixed' && c.kind !== 'mixed') gatherParts(cellPlaceIds(c.id), firstPlace(c.id));
  const boxes = kind !== 'drawer' ? 0 : body.boxes != null ? Math.max(0, Math.min(30, parseInt(body.boxes, 10) || 0)) : c.boxes;
  q(`UPDATE cells SET kind = ?, layout = ?, label = ?, note = ?, boxes = ? WHERE id = ?`).run(kind, JSON.stringify(layout), body.label != null ? str(body.label) : c.label, note, boxes, c.id);
  syncCellPlaces(q(`SELECT * FROM cells WHERE id = ?`).get(c.id));
  return { ok: true };
}));
// Bir sırayı boydan boya tek karışık bölme yap; o sıradaki gözlerin parçaları buraya toplanır, göz numaraları değişmez
route('POST', '/api/racks/:id/rows/:r/mixed', ({ params, body }) => tx(() => {
  const rk = q(`SELECT * FROM racks WHERE id = ?`).get(params.id);
  const r = Number(params.r);
  if (!rk || !Number.isInteger(r) || r < 0 || r >= rk.nrows) throw new HttpError(404, 'Sıra yok');
  const cellId = q(`SELECT id FROM cells WHERE rack_id = ? AND zone = 'row' AND r = ?`).get(rk.id, r)?.id ?? insertCell(rk.id, 'row', r, 0, 'mixed');
  q(`UPDATE cells SET note = ? WHERE id = ?`).run(str(body.note).slice(0, 80), cellId);
  const from = q(`SELECT p.id FROM places p JOIN cells c ON c.id = p.cell_id WHERE c.rack_id = ? AND c.zone = 'grid' AND c.r = ?`).all(rk.id, r).map((x) => x.id);
  gatherParts(from, firstPlace(cellId));
  return { id: cellId, place: firstPlace(cellId) };
}));
// Sırayı tekrar gözlere ayır: parçalar sıranın en küçük numaralı gözüne taşınır
route('DELETE', '/api/cells/:id/row', ({ params }) => tx(() => {
  const c = q(`SELECT * FROM cells WHERE id = ? AND zone = 'row'`).get(params.id);
  if (!c) throw new HttpError(404, 'Sıra yok');
  const rk = q(`SELECT * FROM racks WHERE id = ?`).get(c.rack_id);
  const first = q(`SELECT id FROM cells WHERE rack_id = ? AND zone = 'grid' AND r = ? AND c = ?`).get(rk.id, c.r, rk.rev ? rk.ncols - 1 : 0);
  gatherParts(cellPlaceIds(c.id), firstPlace(first.id));
  q(`DELETE FROM places WHERE cell_id = ?`).run(c.id);
  q(`DELETE FROM cells WHERE id = ?`).run(c.id);
  return { ok: true };
}));

// --- Yerdeki parçalar (adet yok: sadece "bu PN burada") ---
route('POST', '/api/places/:id/parts', ({ params, body }) => {
  if (!q(`SELECT 1 FROM places WHERE id = ?`).get(params.id)) throw new HttpError(404, 'Yer yok');
  if (!q(`SELECT 1 FROM parts WHERE id = ?`).get(body.part_id)) throw new HttpError(404, 'Parça yok');
  // göz, boydan boya karışık bir sıranın altında kaldıysa parça o sıraya yazılır (görünmez yerde kalmasın)
  const row = q(`SELECT rc.id FROM places p JOIN cells c ON c.id = p.cell_id JOIN cells rc ON rc.rack_id = c.rack_id AND rc.zone = 'row' AND rc.r = c.r WHERE p.id = ? AND c.zone = 'grid'`).get(params.id);
  const at = row ? firstPlace(row.id) : params.id;
  q(`INSERT OR IGNORE INTO place_parts (place_id, part_id) VALUES (?, ?)`).run(at, body.part_id);
  foundAt(at, body.part_id);
  return { ok: true };
});
// parça bir yere konduysa oradaki eski "burada yok" işareti geçersizdir
const foundAt = (placeId, partId) => q(`UPDATE place_parts SET missing = '' WHERE place_id = ? AND part_id = ?`).run(placeId, partId);
route('PUT', '/api/places/:id/parts/:part/missing', ({ params, body }) => {
  const r = q(`UPDATE place_parts SET missing = ? WHERE place_id = ? AND part_id = ?`).run(body.missing ? new Date().toISOString() : '', params.id, params.part);
  if (!r.changes) throw new HttpError(404, 'Bu parça artık bu yerde kayıtlı değil');
  return { ok: true };
});
// El terminaliyle okutma: { cell_id, kind: 'box' | 'drawer', pn, force } veya yerdeki alan için { place_id, pn }
const yerlestir = require('./tools/yerlestir')({ q, tx, HttpError, syncCellPlaces, placeCode, foundAt, backup: backupDb, bump });
route('POST', '/api/scan', ({ body }) => { const r = yerlestir.scan(body); if (r.created) groupsCache = null; return r; });
// Klasöre konan depo-doldur.json bir kez uygulanır (program açıkken de fark edilir)
const FILL_FILE = path.join(path.dirname(DB_FILE), 'depo-doldur.json');
const checkFill = () => { try { if (yerlestir.applyFile(FILL_FILE)) groupsCache = null; } catch (e) { console.error('depo-doldur.json uygulanamadı:', e.message); } };
checkFill();
setInterval(checkFill, 15000).unref();

// Parça taşıma: seçilen parçaları (boşsa hepsini) bir yerden başka bir yere
// İki yerin (çekmece, kutu, açık raf) içeriğini yer değiştir: raftaki sürükle-bırak
route('POST', '/api/places/:id/swap', ({ params, body }) => tx(() => {
  const a = Number(params.id), b = Number(body.with);
  if (!q(`SELECT 1 FROM places WHERE id = ?`).get(a) || !q(`SELECT 1 FROM places WHERE id = ?`).get(b)) throw new HttpError(404, 'Yer yok');
  if (a === b) throw new HttpError(400, 'Aynı yer');
  const pa = q(`SELECT part_id, missing FROM place_parts WHERE place_id = ?`).all(a), pb = q(`SELECT part_id, missing FROM place_parts WHERE place_id = ?`).all(b);
  q(`DELETE FROM place_parts WHERE place_id IN (?, ?)`).run(a, b);
  const ins = q(`INSERT OR IGNORE INTO place_parts (place_id, part_id, missing) VALUES (?, ?, ?)`);
  for (const x of pa) ins.run(b, x.part_id, x.missing);
  for (const x of pb) ins.run(a, x.part_id, x.missing);
  return { ok: true, moved: pa.length + pb.length };
}));
route('POST', '/api/places/:id/move', ({ params, body }) => tx(() => {
  const from = Number(params.id), to = Number(body.to);
  if (!q(`SELECT 1 FROM places WHERE id = ?`).get(from) || !q(`SELECT 1 FROM places WHERE id = ?`).get(to)) throw new HttpError(404, 'Yer yok');
  if (from === to) throw new HttpError(400, 'Hedef yer aynı');
  const here = ids(q(`SELECT part_id id FROM place_parts WHERE place_id = ?`).all(from));
  const want = Array.isArray(body.part_ids) && body.part_ids.length ? body.part_ids.map(Number).filter((x) => here.includes(x)) : here;
  const ins = q(`INSERT OR IGNORE INTO place_parts (place_id, part_id) VALUES (?, ?)`), del = q(`DELETE FROM place_parts WHERE place_id = ? AND part_id = ?`);
  for (const p of want) { ins.run(to, p); del.run(from, p); foundAt(to, p); }
  return { moved: want.length };
}));
route('GET', '/api/search-stats', () => q(`SELECT part_id, n, last FROM search_log ORDER BY n DESC, last DESC`).all());
route('DELETE', '/api/search-log/:part', ({ params }) => { q(`DELETE FROM search_log WHERE part_id = ?`).run(params.part); return { ok: true }; });
route('DELETE', '/api/places/:id/parts/:part', ({ params }) => {
  q(`DELETE FROM place_parts WHERE place_id = ? AND part_id = ?`).run(params.id, params.part);
  return { ok: true };
});

// --- Oda nesneleri (kapı, pencere, masa, zemin alanı…) ---
route('POST', '/api/room-items', ({ body }) => tx(() => {
  const kind = str(body.kind) || 'box';
  const id = Number(q(`INSERT INTO room_items (room_id, kind, label, note, x, y, w, h, rot) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(Number(body.room_id) || 1, kind, str(body.label), str(body.note).slice(0, 200), Math.round(+body.x) || 20, Math.round(+body.y) || 20, clamp(body.w || 80, 10, 3000), clamp(body.h || 40, 10, 3000), rot90(body.rot ?? 0)).lastInsertRowid);
  if (kind === 'floor') q(`INSERT INTO places (item_id) VALUES (?)`).run(id);
  return { id };
}));
route('PUT', '/api/room-items/:id', ({ params, body }) => {
  const it = q(`SELECT * FROM room_items WHERE id = ?`).get(params.id);
  if (!it) throw new HttpError(404, 'Bulunamadı');
  q(`UPDATE room_items SET label = ?, note = ?, x = ?, y = ?, w = ?, h = ?, rot = ? WHERE id = ?`)
    .run(body.label != null ? str(body.label) : it.label, body.note != null ? str(body.note).slice(0, 200) : it.note, Math.round(+(body.x ?? it.x)) || 0, Math.round(+(body.y ?? it.y)) || 0,
      clamp(body.w ?? it.w, 10, 3000), clamp(body.h ?? it.h, 10, 3000), rot90(body.rot ?? it.rot), it.id);
  return { ok: true };
});
route('DELETE', '/api/room-items/:id', ({ params }) => tx(() => {
  guardEmpty(ids(q(`SELECT id FROM places WHERE item_id = ?`).all(params.id)), 'Silme');
  q(`DELETE FROM room_items WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Depolar ---
route('POST', '/api/rooms', ({ body }) => {
  const name = str(body.name);
  if (!name) throw new HttpError(400, 'Depo adı girin');
  const sort = q(`SELECT COALESCE(MAX(sort), 0) + 1 n FROM rooms`).get().n;
  return { id: Number(q(`INSERT INTO rooms (name, sort) VALUES (?, ?)`).run(name, sort).lastInsertRowid) };
});
route('PUT', '/api/rooms/:id', ({ params, body }) => {
  const r = q(`SELECT * FROM rooms WHERE id = ?`).get(params.id);
  if (!r) throw new HttpError(404, 'Depo yok');
  q(`UPDATE rooms SET name = ? WHERE id = ?`).run(str(body.name) || r.name, r.id);
  return { ok: true };
});
route('POST', '/api/rooms/:id/move', ({ params, body }) => {
  const all = q(`SELECT id FROM rooms ORDER BY sort, id`).all().map((r) => r.id);
  const i = all.indexOf(Number(params.id)), j = body.first ? 0 : i + (body.dir < 0 ? -1 : 1);
  if (i < 0 || j < 0 || j >= all.length) return { ok: true };
  const [me] = all.splice(i, 1); all.splice(j, 0, me);
  all.forEach((id, k) => q(`UPDATE rooms SET sort = ? WHERE id = ?`).run(k + 1, id));
  return { ok: true };
});
route('DELETE', '/api/rooms/:id', ({ params }) => tx(() => {
  if (q(`SELECT COUNT(*) n FROM rooms`).get().n <= 1) throw new HttpError(400, 'Son depo silinemez');
  guardEmpty(ids(q(`SELECT p.id FROM places p JOIN cells c ON c.id = p.cell_id JOIN racks r ON r.id = c.rack_id WHERE r.room_id = ?`).all(params.id))
    .concat(ids(q(`SELECT p.id FROM places p JOIN room_items i ON i.id = p.item_id WHERE i.room_id = ?`).all(params.id))), 'Depoyu silme');
  q(`DELETE FROM racks WHERE room_id = ?`).run(params.id);
  q(`DELETE FROM room_items WHERE room_id = ?`).run(params.id);
  q(`DELETE FROM rooms WHERE id = ?`).run(params.id);
  return { ok: true };
}));

// --- Alternatif PN (teknisyenin getirdiği farklı PN -> depodaki ana parça) ---
const normAlias = (v) => {
  const s = str(v).toUpperCase().replace(/\s+/g, '');
  return /^\d{1,2}\.\d{1,2}\.\d{1,4}$/.test(s) ? padPn(s) : s;
};
route('POST', '/api/parts/:id/aliases', ({ params, body }) => {
  const p = q(`SELECT * FROM parts WHERE id = ?`).get(params.id);
  if (!p) throw new HttpError(404, 'Parça yok');
  const alias = normAlias(body.alias);
  if (!alias) throw new HttpError(400, 'Alternatif PN girin');
  if (alias === p.pn) throw new HttpError(400, 'Bu zaten parçanın kendi PN\'i');
  q(`INSERT OR IGNORE INTO part_aliases (part_id, alias, note) VALUES (?, ?, ?)`).run(p.id, alias, str(body.note));
  groupsCache = null;
  return { ok: true, alias };
});
route('DELETE', '/api/aliases/:id', ({ params }) => {
  q(`DELETE FROM part_aliases WHERE id = ?`).run(params.id);
  groupsCache = null;
  return { ok: true };
});

// --- Rafta olmayan PN için raftaki muhtemel karşılıklar ---
const benzer = require('./tools/benzer');
let similarCache = null;
function similarIndex() {
  if (similarCache?.v !== version) similarCache = { v: version, index: benzer.buildIndex(q(`SELECT id, name_en, machine_codes, images, info FROM parts`).all()) };
  return similarCache.index;
}
function sameImage(a, b) {
  if (module.exports.sameImage) return module.exports.sameImage(a, b); // bulutta resim dosyası yok, özetler karşılaştırılır
  const fa = catalog.resolveImage(a), fb = catalog.resolveImage(b);
  try { return !!fa && !!fb && fs.statSync(fa).size === fs.statSync(fb).size && fs.readFileSync(fa).equals(fs.readFileSync(fb)); } catch { return false; }
}
route('GET', '/api/parts/:id/similar', ({ params }) => {
  const id = Number(params.id);
  const group = new Set(altGroups().find((g) => g.includes(id)) || [id]); // zaten bağlı olanlar öneri değil, kesin sonuç
  const shelf = q(`SELECT DISTINCT part_id AS id FROM place_parts`).all().map((r) => r.id).filter((x) => !group.has(x));
  return benzer.similar(similarIndex(), id, shelf, { sameImage });
});

// --- Parça kataloğu ---
route('GET', '/api/parts/:id/detail', ({ params }) => {
  const p = q(`SELECT * FROM parts WHERE id = ?`).get(params.id);
  if (!p) throw new HttpError(404, 'Parça bulunamadı');
  const codes = p.machine_codes ? p.machine_codes.split(',') : [];
  const getM = q(`SELECT * FROM machines WHERE code = ?`);
  return { ...p, images: JSON.parse(p.images || '[]'), info: JSON.parse(p.info || '{}'), machines: codes.map((c) => getM.get(c) || { code: c, name: '', sn: '' }) };
});

function partFields(b) {
  const pn = toPn(str(b.pn));
  if (!PN_RE.test(pn)) throw new HttpError(400, `PN ${PN_EXAMPLE} biçiminde olmalı (örn. 9.01.4980)`);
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
  groupsCache = null;
  return { ok: true };
}));
route('DELETE', '/api/parts/:id', ({ params }) => {
  q(`DELETE FROM parts WHERE id = ?`).run(params.id);
  groupsCache = null;
  return { ok: true };
});
// CSV: PN varsa günceller, yoksa ekler
route('POST', '/api/parts/import', ({ body }) => tx(() => {
  let added = 0, updated = 0, skipped = 0;
  for (const r of body.rows || []) {
    const pn = toPn(str(r.pn));
    if (!PN_RE.test(pn)) { skipped++; continue; }
    const ex = q(`SELECT id FROM parts WHERE pn = ?`).get(pn);
    if (ex) { q(`UPDATE parts SET name = ?, models = ?, note = ? WHERE id = ?`).run(str(r.name), str(r.models), str(r.note), ex.id); updated++; }
    else { q(`INSERT INTO parts (pn, name, models, note) VALUES (?,?,?,?)`).run(pn, str(r.name), str(r.models), str(r.note)); added++; }
  }
  return { added, updated, skipped };
}));

// Katalog kodu -> depo PN biçimi (9.01.4980; gruplar PN_FORMAT'a göre sıfırla doldurulur, eski 09.01.4980 yazımı da çevrilir)
const padPn = (code) => toPn(String(code).split('.').map((g, i) => g.padStart(PN_FORMAT[i] || g.length, '0')).join('.'));
const catalog = require('./tools/catalog');
const etiket = require('./tools/etiket');
const shortMachine = (m) => (m.name || m.title || m.code).split('-')[0].trim();
route('GET', '/api/catalog/packages', () => catalog.packageInfo());
route('POST', '/api/catalog/import', () => {
  if (!catalog.packages().length) throw new HttpError(404, 'Katalog paketi bulunamadı (export/ veya katalog/<paket>/ içinde roborock_data.json olmalı)');
  const data = catalog.merged();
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
    applyNames();
    groupsCache = null;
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2' };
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
    // Arama kaydı: ekranları yenilemesin diye sürüm sayacını artırmaz
    if (url.pathname === '/api/search-log' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const id = Number(body.part_id);
      if (id && q(`SELECT 1 FROM parts WHERE id = ?`).get(id))
        q(`INSERT INTO search_log (part_id, n, last) VALUES (?, 1, ?) ON CONFLICT(part_id) DO UPDATE SET n = n + 1, last = excluded.last`).run(id, new Date().toISOString());
      return send(res, 200, { ok: true });
    }
    // Katalog paketi yükleme: dosya dosya ham gövde -> katalog/<paket>/<yol>
    if (url.pathname === '/api/catalog/upload' && req.method === 'POST') {
      const dest = catalog.uploadTarget(url.searchParams.get('pkg'), url.searchParams.get('path'));
      const buf = await readBody(req, 60e6);
      if (!dest) return send(res, 200, { skipped: true });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      return send(res, 200, { ok: true });
    }
    // Çekmece etiketi: sayım Excel'i (ham gövde) -> satırlar; seçilen satırlar -> PDF. Veritabanına dokunmaz.
    if (url.pathname === '/api/etiket/excel' && req.method === 'POST') return send(res, 200, etiket.readExcel(await readBody(req, 40e6)));
    if (url.pathname === '/api/etiket/pdf' && req.method === 'POST') {
      const { labels } = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      return send(res, 200, etiket.makePdf(labels), { 'Content-Type': 'application/pdf' });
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
    // katalog resimleri: /img/export/images/... , /img/katalog/<paket>/images/... (eski kayıtlar: /img/images/...)
    if (url.pathname.startsWith('/img/')) {
      const file = catalog.resolveImage(decodeURIComponent(url.pathname.slice(5)));
      if (!file || !fs.existsSync(file)) return send(res, 404, 'Bulunamadı');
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

// Bulut sürümü (bulut/depo.js) aynı kuralları kendi veritabanı kopyasıyla kullanır; o zaman sunucu açılmaz
module.exports = { db, tx, routes, HttpError, etiket, ceviri, applyNames, altGroups, setVersion: (v) => { version = v; groupsCache = null; } };
if (require.main !== module) return;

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

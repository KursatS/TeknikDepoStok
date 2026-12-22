// Aralık 2026 yerleşim değişikliği (tek seferlik, sunucu açılışında çalışır):
// ana depoda oda ve koridorlar genişletilir, J rafının yanına hafif çapraz K rafı ve yerdeki cihazlar için alanlar eklenir.
// Raflar ve duvarlar beklenen eski yerlerinde değilse (elle taşınmış veya başka bir veritabanı) hiçbir şeye dokunmaz.
const KEY = 'yerlesim_2026_12';

// harf: [eski x, y, açı] -> [yeni x, y]
const RACKS = {
  A: [[160, 20, 0], [200, 20]],
  B: [[160, 180, 180], [200, 235]],
  C: [[160, 230, 0], [200, 285]],
  D: [[160, 410, 180], [200, 505]],
  E: [[160, 460, 0], [200, 555]],
  F: [[160, 600, 180], [200, 770]],
  G: [[480, 610, 270], [566, 742]],
  H: [[630, 610, 90], [781, 742]],
  I: [[680, 610, 270], [831, 742]],
  J: [[670, 450, 90], [882, 570]],
};
// duvar/kapı/pencere: [tür, eski x, y, uzunluk] -> yeni [orta x, orta y, uzunluk]
const ITEMS = [
  ['wall', 110, 10, 540, [423, 17, 625]], // ön oda üst
  ['wall', 110, 650, 540, [423, 827, 625]], // ön oda alt
  ['window', 33, 93, 155, [110, 100, 155]],
  ['wall', 70, 210, 85, [112, 258, 160]], // pencere ile kapı arası
  ['door', 30, 330, 160, [110, 418, 160]],
  ['wall', -12, 528, 245, [110, 665, 338]], // kapının altı
  ['wall', 520, 140, 255, [736, 178, 320]], // iki oda arası, üst
  ['wall', 406, 651, 490, [736, 800, 590]], // iki oda arası, alt
  ['wall', 650, 10, 460, [1030, 17, 590]], // arka oda üst
  ['wall', 668, 443, 885, [1324, 555, 1090]], // arka oda sağ
  ['wall', 650, 890, 465, [1030, 1093, 600]], // arka oda alt
];
const FLOORS = [
  ['Yer 1 · cam önü sol', 750, 40, 85, 260],
  ['Yer 2 · cam önü orta', 855, 40, 105, 130],
  ['Yer 3 · G-H-I raflarının sonu', 780, 1005, 290, 70],
];

function plan(q) {
  const room = q(`SELECT id FROM rooms ORDER BY sort, id LIMIT 1`).get()?.id;
  const racks = q(`SELECT * FROM racks WHERE room_id = ?`).all(room), items = q(`SELECT * FROM room_items WHERE room_id = ?`).all(room);
  if (racks.length !== Object.keys(RACKS).length || items.length !== ITEMS.length) return null;
  const moves = [];
  for (const [name, [[x, y, rot], to]] of Object.entries(RACKS)) {
    const r = racks.find((k) => k.name === name && k.x === x && k.y === y && k.rot === rot);
    if (!r) return null;
    moves.push(['racks', r.id, { x: to[0], y: to[1] }]);
  }
  for (const [kind, x, y, w, [cx, cy, len]] of ITEMS) {
    const it = items.find((k) => k.kind === kind && k.x === x && k.y === y && k.w === w);
    if (!it) return null;
    moves.push(['room_items', it.id, { x: Math.round(cx - len / 2), y: Math.round(cy - it.h / 2), w: len }]);
  }
  return { room, moves };
}

module.exports = function yerlesim({ q, tx, addRack, backup }) {
  if (q(`SELECT 1 FROM meta WHERE key = ?`).get(KEY)) return;
  const p = plan(q);
  if (!p) return;
  const file = backup();
  tx(() => {
    for (const [table, id, set] of p.moves) q(`UPDATE ${table} SET ${Object.keys(set).map((k) => k + ' = ?').join(', ')} WHERE id = ?`).run(...Object.values(set), id);
    addRack('K', 3, 3, { x: 980, y: 78, rot: 15, depth: 45 }, [100, 100, 100], [60, 60, 60], p.room);
    for (const [label, x, y, w, h] of FLOORS) {
      const id = Number(q(`INSERT INTO room_items (room_id, kind, label, x, y, w, h, rot) VALUES (?, 'floor', ?, ?, ?, ?, ?, 0)`).run(p.room, label, x, y, w, h).lastInsertRowid);
      q(`INSERT INTO places (item_id) VALUES (?)`).run(id);
    }
    q(`INSERT INTO meta (key, value) VALUES (?, datetime('now'))`).run(KEY);
  });
  console.log(`Depo yerleşimi genişletildi, K rafı ve yerdeki alanlar eklendi. Önceki hali: ${file}`);
};

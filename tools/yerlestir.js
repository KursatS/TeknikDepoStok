// PN'i raftaki bir bölüme yerleştirme: el terminaliyle okutma ve hazır listeden (depo-doldur.json) doldurma.
// Her okutulan PN için bölümde boş kutu/çekmece bulunur, yoksa bir tane daha açılır.
const fs = require('node:fs');

const NO_NAME = '(Ad girilmemiş)';
const MAX_ROW = { box: 5, drawer: 4 }; // gözde bir sıraya en çok kaç kutu/çekmece açılır
const MAX_ZONE_ROW = 15;               // raf üstü, raf dibi, raf arkası
const DEF_DRAWERS = [4, 4, 4];

// Okunan metindeki PN: 9.01.4980, 09.01.4980, 9014980. Terminalin klavye dili noktayı başka işarete çevirebilir (9ç01ç4980).
function parsePn(text) {
  const s = String(text ?? '').trim();
  const m = /(?:^|\D)0?(\d)\D(\d{2})\D(\d{4})(?!\d)/.exec(s) || /^0?(\d)(\d{2})(\d{4})$/.exec(s);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null;
}

module.exports = function yerlestir({ q, tx, HttpError, syncCellPlaces, placeCode, foundAt, backup, bump }) {
  const getCell = (id) => q(`SELECT * FROM cells WHERE id = ?`).get(id);
  const layoutOf = (cell) => { try { return JSON.parse(cell.layout) || []; } catch { return []; } };
  // gözdeki yerler, içindeki parçalarla (kutu numarası sırasında)
  const slots = (cellId) => q(`SELECT p.id, p.r, p.c, (SELECT COUNT(*) FROM place_parts x WHERE x.place_id = p.id) n FROM places p WHERE p.cell_id = ? ORDER BY p.r, p.c`).all(cellId);
  const isBoxSlot = (cell, p) => cell.kind === 'box' || p.r < 0;
  const ofKind = (cell, kind) => slots(cell.id).filter((p) => (cell.kind === 'box' || cell.kind === 'drawer') && isBoxSlot(cell, p) === (kind === 'box'));
  const setCell = (cell, kind, layout, boxes = 0) => {
    q(`UPDATE cells SET kind = ?, layout = ?, boxes = ? WHERE id = ?`).run(kind, JSON.stringify(layout), boxes, cell.id);
    syncCellPlaces(getCell(cell.id));
  };

  // Gözün türünü değiştir; içindekiler kutu olarak kalır (açık raftaki her parça ayrı kutuya geçer)
  function convert(cell, kind) {
    const groups = [];
    for (const p of slots(cell.id)) {
      const rows = q(`SELECT part_id, missing FROM place_parts WHERE place_id = ?`).all(p.id);
      if (cell.kind === 'open') groups.push(...rows.map((x) => [x])); else if (rows.length) groups.push(rows);
      q(`DELETE FROM place_parts WHERE place_id = ?`).run(p.id);
    }
    const n = groups.length;
    if (kind === 'drawer') setCell(cell, 'drawer', DEF_DRAWERS, n);
    else {
      const per = cell.zone === 'grid' ? MAX_ROW.box : MAX_ZONE_ROW, layout = [];
      for (let left = Math.max(1, n); left > 0; left -= per) layout.push(Math.min(per, left));
      setCell(cell, 'box', layout);
    }
    const to = ofKind(getCell(cell.id), 'box');
    const ins = q(`INSERT INTO place_parts (place_id, part_id, missing) VALUES (?, ?, ?)`);
    groups.forEach((g, i) => g.forEach((x) => ins.run(to[i].id, x.part_id, x.missing)));
  }
  // Gözü istenen türü alabilecek hale getir
  function prepare(cell, kind) {
    if (cell.kind === kind || (kind === 'box' && cell.kind === 'drawer' && slots(cell.id).some((p) => p.n))) return cell;
    convert(cell, kind);
    return getCell(cell.id);
  }
  function grow(cell, kind) {
    if (kind === 'box' && cell.kind === 'drawer') setCell(cell, 'drawer', layoutOf(cell), cell.boxes + 1);
    else {
      const layout = layoutOf(cell), last = layout.length - 1;
      const per = cell.zone === 'grid' ? MAX_ROW[kind] : MAX_ZONE_ROW;
      if (last >= 0 && layout[last] < per) layout[last]++;
      else if (layout.length < 30) layout.push(1);
      else throw new HttpError(400, 'Bu bölümde daha fazla yer açılamıyor');
      setCell(cell, cell.kind, layout, cell.boxes);
    }
    return getCell(cell.id);
  }

  function findOrAddPart(pn, name) {
    const p = q(`SELECT id FROM parts WHERE pn = ?`).get(pn);
    if (p) return { id: p.id, created: false };
    return { id: Number(q(`INSERT INTO parts (pn, name) VALUES (?, ?)`).run(pn, name || NO_NAME).lastInsertRowid), created: true };
  }
  const put = (placeId, partId) => {
    q(`INSERT OR IGNORE INTO place_parts (place_id, part_id) VALUES (?, ?)`).run(placeId, partId);
    foundAt(placeId, partId);
  };
  const samePart = (placeIds, partId) => placeIds.find((id) => q(`SELECT 1 FROM place_parts WHERE place_id = ? AND part_id = ?`).get(id, partId));

  // Tek okutma. target: { cell_id } veya yerdeki alan için { place_id }
  const scan = (body) => tx(() => {
    const pn = parsePn(body.pn);
    if (!pn) throw new HttpError(400, `Okunan kod PN değil: ${String(body.pn ?? '').trim().slice(0, 40) || '(boş)'}`);
    let single = null, cell = null;
    if (body.place_id) {
      single = q(`SELECT id FROM places WHERE id = ? AND item_id IS NOT NULL`).get(body.place_id)?.id;
      if (!single) throw new HttpError(404, 'Yer yok');
    } else {
      cell = getCell(body.cell_id);
      if (!cell) throw new HttpError(404, 'Yer yok');
      // boydan boya karışık sıranın altında kalan göz: parça o sıraya yazılır
      if (cell.zone === 'grid') cell = q(`SELECT * FROM cells WHERE rack_id = ? AND zone = 'row' AND r = ?`).get(cell.rack_id, cell.r) || cell;
      if (cell.kind === 'mixed') single = slots(cell.id)[0].id;
    }
    const kind = body.kind === 'drawer' ? 'drawer' : 'box';
    if (!single && body.kind !== kind) throw new HttpError(400, 'Koli mi çekmece mi olduğunu seçin');
    if (!single && kind === 'drawer' && cell.zone !== 'grid') throw new HttpError(400, 'Çekmece yalnız raf gözünde olur');

    const part = findOrAddPart(pn);
    const others = (at) => q(`SELECT place_id FROM place_parts WHERE part_id = ? AND place_id <> ?`).all(part.id, at).map((x) => placeCode(x.place_id));
    const out = (placeId, extra) => ({ place: placeId, code: placeCode(placeId), part_id: part.id, pn, created: part.created, already: false, others: others(placeId), ...extra });
    if (single) {
      if (samePart([single], part.id)) return out(single, { already: true, single: true });
      put(single, part.id);
      return out(single, { single: true });
    }
    if (!body.force) {
      const here = samePart(ofKind(cell, kind).map((p) => p.id), part.id);
      if (here) return out(here, { already: true });
      // açık raftaki parça kutuya geçirilirken aynısı ikinci kez eklenmesin
      if (cell.kind === 'open' && kind === 'box' && samePart(slots(cell.id).map((p) => p.id), part.id)) {
        cell = prepare(cell, kind);
        return out(samePart(ofKind(cell, kind).map((p) => p.id), part.id), { already: true });
      }
    }
    cell = prepare(cell, kind);
    let free = ofKind(cell, kind).find((p) => !p.n);
    if (!free) { cell = grow(cell, kind); free = ofKind(cell, kind).find((p) => !p.n); }
    put(free.id, part.id);
    return out(free.id);
  });

  // "D10", "H UST", "G DIP" -> göz
  function cellByCode(room, code) {
    const m = /^(?:RAF\s+)?([A-Z]{1,2})[\s/-]*(\d+|ÜST|UST|DİP|DIP)$/.exec(String(code).trim().toUpperCase());
    const rk = m && q(`SELECT * FROM racks WHERE room_id = ? AND name = ?`).get(room, m[1]);
    if (!rk) return null;
    if (!/^\d/.test(m[2])) return q(`SELECT * FROM cells WHERE rack_id = ? AND zone = ?`).get(rk.id, /ST$/.test(m[2]) ? 'top' : 'floor');
    const no = Number(m[2]) - 1, col = Math.floor(no / rk.nrows);
    if (no < 0 || col >= rk.ncols) return null;
    return q(`SELECT * FROM cells WHERE rack_id = ? AND zone = 'grid' AND r = ? AND c = ?`).get(rk.id, no % rk.nrows, rk.rev ? rk.ncols - 1 - col : col);
  }

  // Liste: { satirlar: [{ pn, ad, konum }], bosalt: ['D10', …] }
  // bosalt'taki gözlerde listede olmayan kayıtlar silinir; diğer yerlere yalnız ekleme yapılır.
  // Listede çekmece numarası olmadığı için parçalar gözün en boş çekmecesine dağıtılır, çekmece sayısı değişmez.
  function fill(list) {
    const room = q(`SELECT id FROM rooms ORDER BY sort, id LIMIT 1`).get().id;
    const rep = { eklenen: 0, zaten: 0, silinen: [], yeni: [], konumYok: [], pnBozuk: [] };
    const want = new Map(); // göz -> PN kümesi
    const rows = [];
    for (const s of list.satirlar || []) {
      const pn = parsePn(s.pn), cell = cellByCode(room, s.konum);
      if (!pn) { rep.pnBozuk.push(s); continue; }
      if (!cell) { rep.konumYok.push(s); continue; }
      rows.push({ pn, ad: s.ad, cell: cell.id });
      if (!want.has(cell.id)) want.set(cell.id, new Set());
      want.get(cell.id).add(pn);
    }
    for (const code of list.bosalt || []) {
      const cell = cellByCode(room, code);
      if (!cell) { rep.konumYok.push({ konum: code }); continue; }
      for (const x of q(`SELECT pp.place_id, pp.part_id, pt.pn FROM place_parts pp JOIN places p ON p.id = pp.place_id JOIN parts pt ON pt.id = pp.part_id WHERE p.cell_id = ?`).all(cell.id)) {
        if (want.get(cell.id)?.has(x.pn)) continue;
        rep.silinen.push(`${placeCode(x.place_id)}  ${x.pn}`);
        q(`DELETE FROM place_parts WHERE place_id = ? AND part_id = ?`).run(x.place_id, x.part_id);
      }
    }
    for (const s of rows) {
      const part = findOrAddPart(s.pn, s.ad);
      if (part.created) rep.yeni.push(`${s.pn}  ${s.ad || NO_NAME}`);
      let cell = getCell(s.cell);
      if (samePart(slots(cell.id).map((p) => p.id), part.id)) { rep.zaten++; continue; }
      let to;
      if (cell.kind === 'mixed') to = slots(cell.id)[0];
      else if (cell.zone === 'grid' && cell.kind !== 'box') {
        cell = prepare(cell, 'drawer');
        to = ofKind(cell, 'drawer').reduce((a, b) => (b.n < a.n ? b : a));
      } else {
        cell = prepare(cell, 'box');
        to = ofKind(cell, 'box').find((p) => !p.n);
        if (!to) { cell = grow(cell, 'box'); to = ofKind(cell, 'box').find((p) => !p.n); }
      }
      put(to.id, part.id);
      rep.eklenen++;
    }
    return rep;
  }

  // depo-doldur.json klasöre konunca bir kez uygulanır (önce yedek), sonra adı değişir ve rapor yazılır
  function applyFile(file) {
    if (!fs.existsSync(file)) return null;
    let list;
    try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } // kopyalanması bitmemiş olabilir
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const saved = backup();
    // önce adı değişir: sonraki adımda hata olursa aynı liste iki kez uygulanmasın
    fs.renameSync(file, file.replace(/\.json$/, `-${stamp}.uygulandi`));
    const rep = tx(() => fill(list));
    bump();
    const text = [
      `Listeden yerleştirme: ${rep.eklenen} eklendi, ${rep.zaten} zaten yerindeydi, ${rep.silinen.length} eski kayıt silindi, ${rep.yeni.length} yeni parça açıldı`,
      `Önceki hali: ${saved}`,
      ...[['Yeni açılan parçalar', rep.yeni], ['Silinen eski kayıtlar', rep.silinen], ['Konumu bulunamayan satırlar', rep.konumYok], ['PN biçimi uygun olmayan satırlar', rep.pnBozuk]]
        .filter(([, a]) => a.length).flatMap(([t, a]) => ['', t + ':', ...a.map((x) => '  ' + (typeof x === 'string' ? x : JSON.stringify(x)))]),
    ].join('\r\n');
    fs.writeFileSync(file.replace(/\.json$/, `-${stamp}-rapor.txt`), '\ufeff' + text);
    console.log(text.split('\r\n').slice(0, 2).join('\n'));
    return rep;
  }

  return { scan, fill, applyFile };
};
module.exports.parsePn = parsePn;

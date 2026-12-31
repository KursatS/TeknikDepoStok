'use strict';
// ---------- yardımcılar ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
// Eski biçimde yazılan PN (09.01.4980) yeni biçime (9.01.4980) çevrilir; arama ve PN kutusu ikisini de kabul eder
const oldPn = (s) => String(s || '').replace(/(^|[^\d.])0(\d)(?=[.\s-]?\d\d[.\s-]?\d)/g, '$1$2');
const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/[^a-z0-9çğöşü]/g, '');
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || 'Hata', true); throw Object.assign(new Error(j.error), { shown: true }); }
  return j;
}
let toastTimer;
function toast(msg, err, action) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  // isteğe bağlı düğme, örn. { label: 'Geri al', fn }
  if (action) t.append(h('button', { type: 'button', class: 'toast-btn', onclick: () => { t.hidden = true; action.fn(); } }, action.label));
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), err ? 6000 : action ? 8000 : 2600);
}
const rowLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
const sum = (a) => a.reduce((s, x) => s + x, 0);

// Basit çizgi ikonlar (24x24)
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  rotate: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
  map: '<path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z"/><path d="M9 4v14M15 6v14"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  box: '<path d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path d="M3 8l9 4 9-4M12 12v9"/>',
  move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  paste: '<path d="M9 4h6v3H9z"/><path d="M15 5h3v15H6V5h3"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  scan: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M13.5 9v6M16 9v6"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
};
const icon = (n, cls = '') => h('span', { class: 'ic ' + cls, 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>` });
const btn = (label, onclick, cls = '', ic = null, title = '') => h('button', { class: 'btn ' + cls, onclick, title: title || null, type: 'button' }, ic ? icon(ic) : null, label);

// ---------- durum ----------
let S = { rooms: [], racks: [], cells: [], places: [], placeParts: [], parts: [], aliases: [], groups: [], roomItems: [], pnFormat: [1, 2, 4], v: 0 };
const VIEWS = ['depo', 'room', 'parts', 'device', 'labels'];
let view = store.get('view', 'depo'), query = '';
let editRackId = null, editPlan = false; // düzenleme yalnızca düğmesine basılan rafta / planda açılır
let found = null; // aramada seçilen: { part: id }, { place: id } (karışık bölme) veya { model, cat, text }
let roomId = store.get('room', null); // ekranda gösterilen depo (oda)
let idx = {};
let reopen = null; // açık paneli veri yenilenince yeniden çizen fonksiyon
const KIND_NAMES = { open: 'Açık raf', box: 'Kutu', drawer: 'Çekmece', mixed: 'Karışık' };
const isSingle = (kind) => kind === 'open' || kind === 'mixed';
// boydan boya karışık sıranın altında kalan gözler ekranda gösterilmez
const covered = (cell) => cell?.zone === 'grid' && idx.row.has(`${cell.rack_id}:${cell.r}`);

async function load() {
  S = await api('GET', '/api/state');
  const byId = (a) => new Map(a.map((x) => [x.id, x]));
  idx = {
    room: byId(S.rooms || []), rack: byId(S.racks), cell: byId(S.cells), place: byId(S.places), part: byId(S.parts), item: byId(S.roomItems),
    grid: new Map(), zone: new Map(), row: new Map(), back: new Map(), placesOf: new Map(), itemPlace: new Map(),
    partsAt: new Map(), locsOf: new Map(), groupOf: new Map(), aliasesOf: new Map(),
  };
  for (const c of S.cells) {
    if (c.zone === 'grid') idx.grid.set(`${c.rack_id}:${c.r}:${c.c}`, c);
    else if (c.zone === 'row') idx.row.set(`${c.rack_id}:${c.r}`, c);
    else if (c.zone === 'back') push(idx.back, c.rack_id, c);
    else idx.zone.set(`${c.rack_id}:${c.zone}`, c);
  }
  for (const arr of idx.back.values()) arr.sort((a, b) => a.r - b.r);
  for (const p of S.places) { if (p.item_id) idx.itemPlace.set(p.item_id, p); else push(idx.placesOf, p.cell_id, p); }
  for (const arr of idx.placesOf.values()) arr.sort((a, b) => a.r - b.r || a.c - b.c);
  for (const pp of S.placeParts) { push(idx.partsAt, pp.place_id, pp.part_id); push(idx.locsOf, pp.part_id, pp.place_id); }
  idx.missing = new Map(S.placeParts.filter((x) => x.missing).map((x) => [`${x.place_id}:${x.part_id}`, x.missing]));
  for (const g of S.groups) for (const id of g) idx.groupOf.set(id, g);
  for (const a of S.aliases) push(idx.aliasesOf, a.part_id, a);
  if (!idx.room.has(roomId)) roomId = S.rooms[0]?.id ?? null;
  const models = new Map();
  const hidden = new Set((S.hiddenModels || []).map(modelKey)); // serviste görülmeyen modeller
  const twins = new Map(); // "T7 Pro" parçası "S6 MaxV"ye de uyar; solda PN varsa yalnız o parçaya eklenir
  for (const [from, to] of S.modelTwins || []) push(twins, modelKey(oldPn(from)), to);
  for (const p of S.parts) {
    p._pn = norm(p.pn); p._nm = norm(p.name); p._md = norm(p.models);
    p._al = (idx.aliasesOf.get(p.id) || []).map((a) => norm(a.alias));
    p._hay = [p._pn, p._nm, norm(p.en), p._md, ...p._al].join(' '); // İngilizce adla da bulunur: "main brush"
    indexPart(p, (idx.aliasesOf.get(p.id) || []).map((a) => a.alias));
    p._rg = REGION.test(p.name) ? 0 : 1; // Turkey / Global sürümler önce
    p._fam = pnFamily(p.pn); // depoda en çok bulunan PN aileleri önce
    p._mk = new Set();
    const labels = String(p.models || '').split(',').map(modelLabel).filter(Boolean);
    for (const label of [...labels, ...[p.pn, ...labels].flatMap((x) => twins.get(modelKey(x)) || [])]) {
      const k = modelKey(label); if (!k || hidden.has(k)) continue; // "A30CE" = "A30 CE", "Q-Revo S" = "QRevo S"
      p._mk.add(k); if (!models.has(k)) models.set(k, { label, n: 0 });
    }
    for (const k of p._mk) models.get(k).n++;
  }
  idx.models = [...models].sort((a, b) => a[1].label.localeCompare(b[1].label, 'en', { numeric: true, sensitivity: 'base' }));
  idx.modelName = new Map(idx.models.map(([k, m]) => [k, m.label]));
  idx.popular = new Map((S.popularModels || []).map((name, i) => [modelKey(name), i]));
  idx.shelfCache = new Map();
  idx.terms = readTerms(S.searchTerms);
  render();
  renderAnswer();
  if (reopen && isOpen()) reopen();
  warm3d();
}

// "Saros 10(R&D) Black", "P20 Plus 上下水版 白色" -> "Saros 10", "P20 Plus"
const COLOR_WORDS = /\b(white|black|gr[ae]y|silver|gold|blue|pink|green|red|beige|brown|champagne|titanium|purple|yellow|orange)\b/gi;
function modelLabel(raw) {
  let t = String(raw || '').replace(/\(R&D\)/gi, ' ');
  const cjk = t.search(/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/);
  if (cjk >= 0) t = t.slice(0, cjk);
  t = t.replace(COLOR_WORDS, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 2 ? t : '';
}
const REGION = /(turkey|türkiye|turkiye|global|küresel|kuresel)\s*\)?\s*$/i;

// ---------- depolar ----------
const mainRoom = () => S.rooms[0]?.id ?? null;
function roomOfPlace(placeId) {
  const pl = idx.place.get(placeId);
  if (!pl) return null;
  if (pl.item_id) return idx.item.get(pl.item_id)?.room_id ?? null;
  return idx.rack.get(idx.cell.get(pl.cell_id)?.rack_id)?.room_id ?? null;
}
const inMain = (placeId) => roomOfPlace(placeId) === mainRoom();
const roomRacks = () => S.racks.filter((r) => r.room_id === roomId);
const roomItems = () => S.roomItems.filter((i) => i.room_id === roomId);

// ---------- adlandırma: A-4 · Çekmece B3 ----------
// Hücreler sütun sütun numaralanır: 1. sütun yukarıdan aşağı A-1, A-2, A-3; 2. sütun A-4…
// rev: numara önden bakınca sağdan başlar (örn. B1 rafın en sağ üstü, pencere tarafı)
const colNo = (rk, c) => (rk.rev ? rk.ncols - 1 - c : c);
const cellNo = (cell, rk) => colNo(rk, cell.c) * rk.nrows + cell.r + 1;
const rowName = (r, n) => (n === 1 ? 'tek sıra' : r === 0 ? 'üst sıra' : r === n - 1 ? 'alt sıra' : n === 3 ? 'orta sıra' : `${r + 1}. sıra`);
function cellCode(cell) {
  const rk = idx.rack.get(cell.rack_id);
  if (cell.zone === 'top') return `${rk.name} raf üstü`;
  if (cell.zone === 'floor') return `${rk.name} raf dibi`;
  if (cell.zone === 'back') return `${rk.name} raf arkası ${rowName(cell.r, rk.nrows)}`;
  if (cell.zone === 'row') return `${rk.name} rafı ${rowName(cell.r, rk.nrows)}`;
  return cell.label || `${rk.name}-${cellNo(cell, rk)}`;
}
// Gözün içi yukarıdan aşağı: çekmeceli gözde ayrıca duran koliler en üstte bir sıradır (places.r = -1)
const cellRows = (cell) => [...(cell.kind === 'drawer' && cell.boxes ? [{ kind: 'box', r: -1, n: cell.boxes }] : []), ...cell.layout.map((n, r) => ({ kind: cell.kind, r, n }))];
function placeSub(pl) {
  const cell = idx.cell.get(pl.cell_id);
  if (!cell || isSingle(cell.kind)) return '';
  if (pl.r < 0) return `Kutu ${pl.c + 1}`;
  if (cell.kind === 'drawer') return `Çekmece ${rowLetter(pl.r)}${pl.c + 1}`;
  const list = idx.placesOf.get(cell.id) || [];
  return list.length === 1 ? 'Kutu' : `Kutu ${list.indexOf(pl) + 1}`;
}
function locCode(placeId) {
  const pl = idx.place.get(placeId);
  if (!pl) return '?';
  let base;
  if (pl.item_id) base = idx.item.get(pl.item_id)?.label || 'Alan';
  else { const sub = placeSub(pl); base = cellCode(idx.cell.get(pl.cell_id)) + (sub ? ' · ' + sub : ''); }
  const rid = roomOfPlace(placeId);
  return rid != null && rid !== mainRoom() && S.rooms.length > 1 ? `${idx.room.get(rid)?.name} › ${base}` : base;
}
const partsAt = (placeId) => (idx.partsAt.get(placeId) || []).map((id) => idx.part.get(id)).filter(Boolean);
const groupOf = (partId) => idx.groupOf.get(partId) || [partId];
const placesOfPart = (partId) => idx.locsOf.get(partId) || [];
// Parçanın kendi yerleri + aynı gruptaki (alternatif) parçaların yerleri
// Ana depodaki yerler önce gelir; "burada yok" denilen yerler en sona kalır
function whereIs(partId) {
  const rank = (pl, id) => (missingSince(pl, id) ? 2 : 0) + (inMain(pl) ? 0 : 1);
  const own = placesOfPart(partId).slice().sort((a, b) => rank(a, partId) - rank(b, partId));
  const alt = [];
  for (const id of groupOf(partId)) if (id !== partId) for (const pl of placesOfPart(id)) alt.push({ part: idx.part.get(id), place: pl });
  alt.sort((a, b) => rank(a.place, a.part.id) - rank(b.place, b.part.id));
  return { id: partId, own, alt };
}
// listelerde yer kodu; parça orada bulunamadıysa bunu da söyler
const whereText = (placeId, partId) => locCode(placeId) + (missingSince(placeId, partId) ? ' (yok denildi)' : '');
const pnTail = (pn) => pn.split('.').pop();
// Depoda en çok bulunan PN aileleri, aramada bu sırayla gelir
const PN_FAMILIES = ['9.01.', '9.02.', '9.06.', '8.02.', '8.06.', '8.04.'];
const pnFamily = (pn) => { const i = PN_FAMILIES.findIndex((f) => pn.startsWith(f)); return i < 0 ? PN_FAMILIES.length : i; };

// ---------- arama (PN, ad, model, alternatif PN) ----------
function matchParts(qs) {
  qs = oldPn(qs);
  const n = norm(qs);
  if (!n) return [];
  const hasPlace = (p) => groupOf(p.id).some((id) => placesOfPart(id).length);
  // sıra: tam PN eşleşmesi > depoda yeri olan > PN ailesi (9.01, 9.02, 9.06, 8.02, 8.06, 8.04, diğerleri) > PN başı > Turkey/Global sürüm
  // cihaz + parça yazıldıysa ("q8 max anakart") yeri olanlar içinde adı tam uyan önce gelir, aile sırası ondan sonra
  const match = (p) => (p._pn === n || p._al.includes(n) ? 0 : p._pn.startsWith(n) ? 1 : p._al.some((a) => a.startsWith(n)) ? 2 : 3);
  const pm = parseModelQuery(qs); // model adı harf harf değil, bütün olarak aranır ("S" her şeye uymasın)
  const text = partMatcher(pm ? pm.rest.join(' ') : qs);
  const byName = (p) => (pm && !text.empty ? text.rank(p) : 0);
  const score = (p) => { const m = match(p); return (m ? 10000 : 0) + (hasPlace(p) ? 0 : 1000) + byName(p) * 100 + p._fam * 10 + m * 2 + p._rg; };
  return S.parts.filter((p) => (!pm || p._mk.has(pm.key)) && text.test(p))
    .map((p) => [score(p), p]).sort((a, b) => a[0] - b[0] || a[1].pn.localeCompare(b[1].pn)).map((x) => x[1]);
}
// Ekranda yanan yerler: yalnızca aramada seçilen parçanın (yoksa alternatifinin) yerleri
function hitLocs() {
  if (!found) return new Set();
  if (found.model) return new Set(modelList(found).flatMap((p) => placesOfPart(p.id)));
  if (found.place != null) return new Set(idx.place.has(found.place) ? [found.place] : []);
  const w = whereIs(found.part);
  return new Set(w.own.length ? w.own : w.alt.map((a) => a.place));
}
// Not ile bulunan yerler: karışık bölme veya yerdeki alan
function areaInfo(placeId) {
  const pl = idx.place.get(placeId); if (!pl) return null;
  const it = pl.item_id ? idx.item.get(pl.item_id) : null, cell = pl.cell_id ? idx.cell.get(pl.cell_id) : null;
  if (it) return { title: it.note || it.label || 'Alan', sub: 'Yerdeki alan' };
  return cell ? { title: cell.note || cellCode(cell), sub: 'Karışık bölme' } : null;
}
// Karışık bölmeler ve yerdeki alanlar notlarıyla aranır: "saros" -> "C rafı alt sıra · Saros çıkmaları"
function matchAreas(qs) {
  const toks = String(qs || '').split(/\s+/).map(norm).filter(Boolean);
  if (!toks.length) return [];
  const has = (text) => { const n = norm(text); return n && toks.every((t) => n.includes(t)); };
  return [
    ...S.cells.filter((c) => c.kind === 'mixed' && has(c.note)).map((c) => idx.placesOf.get(c.id)?.[0]?.id),
    ...S.roomItems.filter((i) => i.kind === 'floor' && has(i.label + ' ' + i.note)).map((i) => idx.itemPlace.get(i.id)?.id),
  ].filter((id) => id != null).map((place) => ({ place, ...areaInfo(place) }));
}
const areaRow = (a) => h('div', { class: 'res', onmousedown: (e) => { e.preventDefault(); gotoArea(a.place); } },
  h('div', { class: 'thumb area' }, icon('box')),
  h('div', { class: 'res-main' },
    h('div', { class: 'res-top' }, h('span', { class: 'pn' }, a.title), h('span', { class: 'res-name' }, a.sub.toLocaleLowerCase('tr'))),
    h('div', { class: 'res-where' }, icon('pin'), locCode(a.place))));
function resRow(p, q = '') {
  const aliasHit = q ? p._al.find((a) => a.includes(norm(q))) : null;
  return h('div', { class: 'res', onmousedown: (e) => { e.preventDefault(); gotoPart(p); } }, thumb(p, 40),
    h('div', { class: 'res-main' },
      h('div', { class: 'res-top' }, h('span', { class: 'pn' }, p.pn), h('span', { class: 'res-name' }, p.name)),
      aliasHit ? h('div', { class: 'res-alias' }, 'Teknisyen PN eşleşmesi: ' + (idx.aliasesOf.get(p.id) || []).find((a) => norm(a.alias) === aliasHit)?.alias) : null,
      whereLines(whereIs(p.id))));
}
let resItems = [], resSel = 0; // klavyeyle seçim: açık listedeki satırlar ve seçili olan
function markResult() {
  const els = $('#results').querySelectorAll('.res:not(.empty)');
  els.forEach((el, i) => el.classList.toggle('sel', i === resSel));
  els[resSel]?.scrollIntoView({ block: 'nearest' });
}
const modelRow = (m) => h('div', { class: 'res model', onmousedown: (e) => { e.preventDefault(); gotoModel(m.key, m.text); } },
  h('div', { class: 'thumb area' }, icon('layers')),
  h('div', { class: 'res-main' },
    h('div', { class: 'res-top' }, h('span', { class: 'pn' }, m.label + (m.text ? ` · "${m.text}"` : '')), h('span', { class: 'res-name' }, 'modelin parçaları')),
    h('div', { class: 'res-where' }, icon('pin'), m.n ? `Rafta ${m.n} parça, resimleriyle göster` : `Rafta yok · katalogda ${m.all} parça`)));
function renderResults() {
  const box = $('#results');
  resSel = 0; resItems = [];
  // kutu boşken (veya seçilmiş parçanın PN'i duruyorken): bu bilgisayardaki son aramalar
  const chosen = (found?.part != null && query === idx.part.get(found.part)?.pn) || (found?.model && query === idx.modelName.get(found.model));
  if (!query.trim() || chosen) {
    const rec = store.get('recent', []).map((id) => idx.part.get(id)).filter(Boolean);
    if (!rec.length || document.activeElement !== $('#search')) { box.hidden = true; return; }
    resItems = rec.map((p) => () => gotoPart(p));
    box.replaceChildren(h('div', { class: 'res-head' }, icon('clock'), 'Son aramalar', h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'linkbtn', onmousedown: (e) => { e.preventDefault(); store.set('recent', []); box.hidden = true; } }, 'Temizle')),
    ...rec.map((p) => resRow(p)));
  } else {
    const models = modelSuggestions(query), areas = matchAreas(query).slice(0, 4), list = matchParts(query).slice(0, 12);
    resItems = [...models.map((m) => () => gotoModel(m.key, m.text)), ...areas.map((a) => () => gotoArea(a.place)), ...list.map((p) => () => gotoPart(p))];
    box.replaceChildren(...(resItems.length ? [...models.map(modelRow), ...areas.map(areaRow), ...list.map((p) => resRow(p, query))] : [h('div', { class: 'res empty' }, 'Eşleşen parça yok')]));
  }
  box.hidden = false;
  markResult();
}
// Aranan parçayı hatırla: son aramalar (bu bilgisayar) + depo geneli arama sayacı (yeri girilmemiş parçalar listesi için)
function rememberSearch(p) {
  if (!p) return;
  store.set('recent', [p.id, ...store.get('recent', []).filter((id) => id !== p.id)].slice(0, 10));
  fetch('/api/search-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ part_id: p.id }) }).catch(() => {});
  searchStats = null;
}
// Sonuç satırı: önce ana depodaki yer, sonra diğer depolar (ikincil)
function whereLines(w) {
  const mainOwn = w.own.filter(inMain), otherOwn = w.own.filter((l) => !inMain(l));
  const altLine = (a, n) => h('div', { class: 'res-where alt' }, icon('link'), `Alternatif: ${a.part.pn} → ${whereText(a.place, a.part.id)}` + (n > 1 ? ` (+${n - 1})` : ''));
  const mine = (l) => whereText(l, w.id);
  const out = [];
  if (mainOwn.length) out.push(h('div', { class: 'res-where' }, icon('pin'), mainOwn.map(mine).join('  ·  ')));
  else { const a = w.alt.filter((x) => inMain(x.place)); if (a.length) out.push(altLine(a[0], a.length)); }
  if (otherOwn.length) out.push(h('div', { class: 'res-where other' }, icon('box'), (out.length ? 'Diğer depoda: ' : '') + otherOwn.map(mine).join('  ·  ')));
  if (!out.length && w.alt.length) out.push(altLine(w.alt[0], w.alt.length));
  if (!out.length) out.push(h('div', { class: 'res-where none' }, 'Depoda yeri girilmemiş'));
  return out;
}
// Arama sonucu hangi depolarda? (sekme rozetleri ve otomatik depo seçimi için)
function hitRooms() {
  const m = new Map();
  for (const id of hitLocs()) { const r = roomOfPlace(id); m.set(r, (m.get(r) || 0) + 1); }
  return m;
}
function gotoPart(p) {
  rememberSearch(p);
  $('#search').value = query = p.pn;
  showFound({ part: p.id });
}
function gotoModel(key, text = '') {
  if (!modelList({ model: key, text }).length) return openDevice({ model: key, text, shelf: false }); // rafta yoksa katalogdaki resimler
  $('#search').value = query = idx.modelName.get(key);
  showFound({ model: key, cat: '', text });
}
function gotoArea(placeId) {
  $('#search').value = query = areaInfo(placeId)?.title || '';
  showFound({ place: placeId });
}
// Seçilen şeyin cevap kartını aç, rafını ekrana getir
function showFound(f) {
  found = f;
  $('#results').hidden = true; $('#search').blur(); closeModal(); closeMenu();
  const before = [roomId, rackSel, document.body.classList.contains('has-answer')];
  renderAnswer();
  focusOn([...hitLocs()][0]);
  // aynı raf ekrandaysa rafı baştan çizme (yüzlerce resim yeniden yüklenip ekran takılıyordu); yalnız vurgular güncellenir
  const same = view === 'depo' && !mobile && before[0] === roomId && before[1] === rackSel && before[2] === document.body.classList.contains('has-answer') && document.querySelector('#view-depo .rack-scroll');
  if (view === 'parts' || view === 'device' || view === 'labels') switchView('depo'); else if (same) markRackTabs(); else render();
  refreshSearch(true);
}
// Verilen yerin deposunu ve rafını ekrana getir
function focusOn(placeId) {
  if (placeId == null) return;
  const rid = roomOfPlace(placeId);
  if (rid != null && rid !== roomId) { roomId = rid; store.set('room', rid); selRoom = null; }
  const cell = idx.cell.get(idx.place.get(placeId)?.cell_id);
  if (cell) { rackSel = cell.rack_id; store.set('rack', rackSel); }
}
function clearSearch() {
  found = null; query = ''; $('#search').value = ''; $('#results').hidden = true;
  const had = document.body.classList.contains('has-answer');
  renderAnswer();
  if (view === 'depo' && !mobile && had === document.body.classList.contains('has-answer') && document.querySelector('#view-depo .rack-scroll')) markRackTabs(); else render();
  refreshSearch(false);
}
function refreshSearch(scroll) {
  document.body.classList.toggle('searching', hitLocs().size > 0);
  updateRoomBadges();
  if (view === 'room') roomHighlight(scroll);
  else if (view === 'depo') applyHighlight(scroll);
}
// raf sekmelerinde aranan parçanın bulunduğu rafları işaretle (rafı yeniden çizmeden)
function markRackTabs() {
  const hitRacks = new Set([...hitLocs()].map((id) => idx.cell.get(idx.place.get(id)?.cell_id)?.rack_id));
  document.querySelectorAll('#view-depo .rtab').forEach((b) => b.classList.toggle('hit', hitRacks.has(Number(b.dataset.rack))));
}
function applyHighlight(scroll) {
  const hits = hitLocs();
  document.body.classList.toggle('searching', hits.size > 0);
  document.querySelectorAll('#view-depo .place').forEach((el) => el.classList.toggle('hit', hits.has(Number(el.dataset.place))));
  document.querySelectorAll('#view-depo .cell, #view-depo .zone').forEach((el) => el.classList.toggle('has-hit', !!el.querySelector('.place.hit')));
  if (scroll) document.querySelector('#view-depo .place.hit')?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
}

// ---------- cevap kartı: aranan parça nerede? ----------
function renderAnswer() {
  const box = $('#answer');
  const p = found?.part != null ? idx.part.get(found.part) : null;
  const area = found?.place != null ? areaInfo(found.place) : null;
  const model = found?.model && idx.modelName.has(found.model) ? found : null;
  const show = !mobile && (p || area || model);
  document.body.classList.toggle('has-answer', !!show);
  box.hidden = !show;
  if (!show) return;
  const close = btn('', clearSearch, 'icon ghost', 'x', 'Kapat (Esc)');
  if (model) {
    box.replaceChildren(
      h('div', { class: 'answer-h' }, h('div', { class: 'grow' }, h('div', { class: 'answer-name big' }, idx.modelName.get(model.model)), h('div', { class: 'answer-pn' }, `Rafta ${shelfForModel(model.model).length} parça · raflarda turuncu yanıyor`)), close),
      h('div', { class: 'mloc-actions top' }, btn('Bütün parçalar, büyük resimler', () => openDevice({ model: model.model, cat: '', text: model.text }), 'small primary', 'layers'), btn('3B’de göster', () => show3d(null), 'small', 'cube')),
      modelView(model, {
        onOpen: (part) => { const back = { ...model }; gotoPart(part); found.back = back; renderAnswer(); },
        onChange: () => { refreshSearch(false); if (view === 'depo') renderDepo(); else if (view === 'room') renderRoom(); },
      }));
    return;
  }
  const w = p ? whereIs(p.id) : { own: [found.place], alt: [] };
  const actions = (id) => h('div', { class: 'mloc-actions' },
    btn('3B’de göster', () => show3d(id), '', 'cube'),
    idx.place.get(id)?.item_id ? null : btn('Rafta göster', () => { focusOn(id); if (view !== 'depo') switchView('depo'); else render(); refreshSearch(true); }, '', 'pin'),
    btn('İçindekiler', () => showPlace(id), 'ghost'));
  const body = w.own.length ? w.own.slice(0, 4).map((id, i) => locCard(id, i ? 'Başka bir yerde daha:' : null, [actions(id), p ? checkRow(p, id) : null]))
    : w.alt.length ? oursBlock(p, w, { actions, canEdit: true })
    : [...suggestBlock(p, { onShow: gotoPart, canEdit: true, rerender: renderAnswer }), btn('Bu parçaya raf yeri ver', () => addPartTo(p, () => gotoPart(p)), 'small', 'plus')];
  const back = found.back;
  box.replaceChildren(...[
    back ? h('button', { type: 'button', class: 'linkbtn backlink', onclick: () => { if (back.device) { const y = back.y; openDevice(back); window.scrollTo(0, y || 0); return; } $('#search').value = query = idx.modelName.get(back.model); showFound(back); } }, `← ${idx.modelName.get(back.model)} parçaları`) : null,
    h('div', { class: 'answer-h' }, p ? thumb(p, 56) : null,
      h('div', { class: 'grow' }, h('div', { class: 'answer-name' }, p ? p.name : area.title), h('div', { class: 'answer-pn' }, p ? p.pn : area.sub)),
      close),
    p ? fitsLine(p) : null,
    ...body,
    p ? btn('Parça bilgisi', () => showPart(p.id), 'ghost small') : null,
  ].filter(Boolean));
}

// ---------- görünümler ----------
function switchView(v) {
  if (v !== view) { editRackId = null; editPlan = false; selRoom = null; }
  view = v; store.set('view', v);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  for (const n of VIEWS) $('#view-' + n).hidden = n !== v;
  render();
  if (v === 'depo') applyHighlight(true);
}
function render() { if (mobile) return renderMobile(); ({ depo: renderDepo, room: renderRoom, parts: renderParts, device: renderDevice, labels: renderLabels })[view](); }

// Depo sekmeleri (Raflar ve Oda görünümlerinin üstünde)
function roomBar() {
  if (S.rooms.length < 2) return h('div', { hidden: true });
  const hr = hitRooms();
  return h('div', { class: 'roombar', role: 'tablist', 'aria-label': 'Depolar' },
    S.rooms.map((r, i) => h('button', { type: 'button', role: 'tab', class: 'room-tab' + (r.id === roomId ? ' on' : ''), 'data-room': r.id, onclick: () => setRoom(r.id) },
      r.name,
      i === 0 && S.rooms.length > 1 ? h('span', { class: 'main-tag', title: 'Ana depo: aramalarda önce buradaki yer gösterilir' }, 'ana') : null,
      h('span', { class: 'rbadge', hidden: !hr.get(r.id), title: 'Bu depodaki eşleşme' }, String(hr.get(r.id) || '')))));
}
function updateRoomBadges() {
  const hr = hitRooms();
  document.querySelectorAll('.room-tab').forEach((b) => {
    const n = hr.get(Number(b.dataset.room)) || 0, el = b.querySelector('.rbadge');
    el.hidden = !n; el.textContent = n;
  });
}
function setRoom(id) {
  roomId = id; store.set('room', id); selRoom = null; editRackId = null;
  render();
  if (view === 'depo') applyHighlight(true);
}
function addRoomDialog() {
  const name = h('input', { placeholder: 'örn. Yan depo', maxlength: 40 });
  const go = async () => {
    if (!name.value.trim()) return toast('Depo adı girin', true);
    const r = await api('POST', '/api/rooms', { name: name.value });
    roomId = r.id; store.set('room', roomId); closeModal(); load();
  };
  name.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  openSheet(h('div', {}, sheetHead('Yeni depo', 'Depolar'),
    h('p', { class: 'lead' }, 'Her depo (oda) kendi raflarına ve oda planına sahiptir. Bir parça birden fazla depoda kayıtlıysa aramada önce ana depodaki yeri, altında diğer depolardaki yerleri gösterilir.'),
    field('Depo adı', name),
    h('div', { class: 'actions' }, btn('Oluştur', go, 'primary'), btn('Vazgeç', closeModal, 'ghost'))));
  name.focus();
}
function editRooms() {
  const mv = (r, body) => api('POST', `/api/rooms/${r.id}/move`, body).then(load);
  openSheet(h('div', {}, sheetHead('Depolar', 'Düzen'),
    h('p', { class: 'lead' }, 'Listede en üstteki depo ana depodur: bir parça hem ana depoda hem başka bir depoda varsa önce ana depodaki yeri gösterilir.'),
    h('ul', { class: 'plist rooms-list' }, S.rooms.map((r, i) => {
      const nr = S.racks.filter((x) => x.room_id === r.id).length;
      return h('li', {},
        h('div', { class: 'grow' },
          h('input', { value: r.name, maxlength: 40, 'aria-label': 'Depo adı', onchange: (e) => api('PUT', '/api/rooms/' + r.id, { name: e.target.value }).then(load) }),
          h('div', { class: 'sub' }, (i === 0 ? 'Ana depo · ' : '') + `${nr} raf`)),
        i ? btn('Ana depo yap', () => mv(r, { first: true }), 'ghost small') : null,
        btn('', () => mv(r, { dir: -1 }), 'icon ghost small', 'up', 'Yukarı'),
        btn('', () => mv(r, { dir: 1 }), 'icon ghost small', 'down', 'Aşağı'),
        S.rooms.length > 1 ? btn('', async () => {
          if (!confirm(`"${r.name}" deposu, rafları ve plan nesneleriyle birlikte silinsin mi?\n(İçinde parça kayıtlı yer varsa silinmez.)`)) return;
          await api('DELETE', '/api/rooms/' + r.id); load();
        }, 'icon danger small', 'trash', 'Depoyu sil') : null);
    })),
    h('div', { class: 'actions' }, btn('Depo ekle', addRoomDialog, 'primary', 'plus'))), editRooms);
}

// ---------- Raflar (önden görünüm): bir seferde bir raf, ekrana sığacak ölçekte ----------
let rackSel = store.get('rack', null);
let zoom = 2.2, vzoom = 2.2; // piksel / cm (yatay, dikey)
const px = (cm) => Math.round(cm * zoom), py = (cm) => Math.round(cm * vzoom);
let dragging = false;
const currentRack = () => roomRacks().find((r) => r.id === rackSel) || roomRacks()[0] || null;
function fitZoom(rk) {
  const main = $('main'), cs = getComputedStyle(main);
  const w = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 34 - (editRackId === rk.id ? 150 : 0); // 34: raf dikmeleri ve boşluk
  zoom = Math.min(5, Math.max(1.2, w / sum(rk.col_w)));
  vzoom = Math.min(Math.max(zoom, 2) * 1.8, Math.max(2, (window.innerHeight - 320 - (idx.back.has(rk.id) ? 64 : 0)) / sum(rk.row_h)));
}
function selectRack(id) { editRackId = null; rackSel = id; store.set('rack', id); renderDepo(); }
function renderDepo() {
  const root = $('#view-depo');
  const racks = roomRacks(), rk = currentRack();
  if (!rk) {
    root.replaceChildren(roomBar(), h('div', { class: 'empty' }, h('p', {}, h('b', {}, `${idx.room.get(roomId)?.name || 'Bu depo'}: henüz raf yok.`)), btn('Yeni raf', addRackDialog, 'primary', 'plus')));
    return;
  }
  const hitRacks = new Set([...hitLocs()].map((id) => idx.cell.get(idx.place.get(id)?.cell_id)?.rack_id));
  const tabs = h('nav', { class: 'racktabs', 'aria-label': 'Raflar' }, racks.map((r) => h('button', {
    type: 'button', class: 'rtab' + (r.id === rk.id ? ' on' : '') + (hitRacks.has(r.id) ? ' hit' : ''), 'data-rack': r.id,
    'aria-current': r.id === rk.id ? 'true' : null, title: `${r.name} rafı`, onclick: () => selectRack(r.id),
  }, r.name)));
  const keep = root.querySelector('.rack-scroll')?.scrollLeft || 0;
  fitZoom(rk);
  root.replaceChildren(h('div', { class: 'rackbar' }, tabs, roomBar()), renderRack(rk));
  root.querySelector('.rack-scroll').scrollLeft = keep;
  if (!mobile) root.querySelectorAll(DRAG_PLACES).forEach((el) => (el.draggable = true));
  applyHighlight(false);
}

// ---------- sürükle-bırak: iki çekmecenin (kutu, açık raf) içeriğini yer değiştir ----------
const DRAG_PLACES = '.place.drawer[data-place], .place.box[data-place], .place.open[data-place]';
let dragFrom = null;
function swapPlaces(a, b, undo) {
  return api('POST', `/api/places/${a}/swap`, { with: b }).then(load).then(() => {
    if (undo) return toast('Geri alındı');
    toast(`${locCode(a)} ↔ ${locCode(b)} yer değiştirdi`, false, { label: 'Geri al', fn: () => swapPlaces(a, b, true) });
  });
}
(() => {
  const root = $('#view-depo');
  const target = (e) => e.target.closest?.(DRAG_PLACES);
  root.addEventListener('dragstart', (e) => {
    const el = target(e);
    if (!el || picking) { e.preventDefault(); return; }
    dragFrom = Number(el.dataset.place);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFrom));
    el.classList.add('dragging');
  });
  root.addEventListener('dragover', (e) => {
    const el = target(e);
    if (dragFrom == null || !el || Number(el.dataset.place) === dragFrom) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    root.querySelectorAll('.place.drop').forEach((x) => x !== el && x.classList.remove('drop'));
    el.classList.add('drop');
  });
  root.addEventListener('dragleave', (e) => { const el = target(e); if (el && !el.contains(e.relatedTarget)) el.classList.remove('drop'); });
  root.addEventListener('dragend', () => { dragFrom = null; root.querySelectorAll('.place.dragging, .place.drop').forEach((x) => x.classList.remove('dragging', 'drop')); });
  root.addEventListener('drop', (e) => {
    const el = target(e), from = dragFrom;
    if (from == null || !el) return;
    e.preventDefault();
    const to = Number(el.dataset.place);
    if (to === from) return;
    if (!partsAt(from).length && !partsAt(to).length) return toast('İki çekmece de boş');
    swapPlaces(from, to);
  });
})();

function renderRack(rk) {
  const W = px(sum(rk.col_w));
  const editing = editRackId === rk.id;
  const reorder = (dir) => api('POST', `/api/racks/${rk.id}/move`, { dir }).then(load);
  const head = h('header', { class: 'rack-h', style: editing ? null : `max-width:${W + 16}px` },
    h('h2', {}, `${rk.name} rafı`),
    h('span', { class: 'grow' }),
    editing ? [
      btn('', () => reorder(-1), 'icon', 'left', 'Sırada sola al'),
      btn('', () => reorder(1), 'icon', 'right', 'Sırada sağa al'),
      btn('Yeni raf', addRackDialog, '', 'plus'),
      btn('Ayarlar', () => editRack(rk), '', 'gear'),
      btn('Bitti', () => { editRackId = null; renderDepo(); }, 'primary'),
    ] : btn('Düzenle', () => { editRackId = rk.id; renderDepo(); }, '', 'pen'));

  const top = idx.zone.get(`${rk.id}:top`), floor = idx.zone.get(`${rk.id}:floor`);
  const zoneEl = (cell, cls, label) => cell ? h('div', { class: `zone ${cls}`, 'data-cell': cell.id, style: cls === 'z-back' ? 'height:58px' : `width:${W}px;height:58px`, onclick: editing ? () => editCell(cell) : null },
    h('span', { class: 'zone-label' }, label), renderContent(cell, W, 40)) : null;

  const grid = h('div', { class: 'grid', style: `grid-template-columns:${rk.col_w.map((w) => px(w) + 'px').join(' ')};grid-template-rows:${rk.row_h.map((r) => py(r) + 'px').join(' ')}` });
  const cellEl = (cell, area, w, r) => h('div', { class: `cell k-${cell.kind}`, 'data-cell': cell.id, style: area, onclick: editing ? () => editCell(cell) : null },
    h('span', { class: 'cell-label' }, cellCode(cell)), renderContent(cell, w, py(rk.row_h[r]) - 20));
  for (let c = 0; c < rk.ncols; c++) for (let r = 0; r < rk.nrows; r++) {
    const cell = idx.grid.get(`${rk.id}:${r}:${c}`);
    if (cell && !covered(cell)) grid.append(cellEl(cell, `grid-column:${c + 1};grid-row:${r + 1}`, px(rk.col_w[c]), r));
  }
  for (let r = 0; r < rk.nrows; r++) {
    const cell = idx.row.get(`${rk.id}:${r}`);
    if (cell) grid.append(cellEl(cell, `grid-column:1 / -1;grid-row:${r + 1}`, W, r));
  }
  if (editing) attachGridEditing(grid, rk);
  return h('section', { class: 'rack' + (editing ? ' editing' : ''), 'data-rack': rk.id }, head,
    editing ? h('p', { class: 'edit-hint' }, 'Bir göze tıklayıp içeriğini seçin (çekmece, kutu, açık raf, karışık). Çizgileri veya sağ alt köşeyi sürükleyip ölçüyü ve göz sayısını değiştirin.') : null,
    h('div', { class: 'rack-scroll' }, h('div', { class: 'rack-body' },
      zoneEl(top, 'z-top', `${rk.name} raf üstü`),
      grid,
      zoneEl(floor, 'z-floor', `${rk.name} raf dibi · zemin`),
      idx.back.has(rk.id) ? h('div', { class: 'backrow', style: `width:${W}px` }, idx.back.get(rk.id).map((c) => zoneEl(c, 'z-back', cellCode(c)))) : null)));
}

// Göz içeriği: açık raf (parçalar doğrudan), kutular veya çekmeceler
function renderContent(cell, w, hgt) {
  const places = idx.placesOf.get(cell.id) || [];
  const wrap = h('div', { class: `content k-${cell.kind}` });
  if (cell.kind === 'mixed') {
    const pl = places[0];
    if (!pl) return wrap;
    const ps = partsAt(pl.id);
    wrap.append(h('div', { class: 'place mixed', 'data-place': pl.id, title: tip(pl.id, ps), onclick: placeClick(pl.id) },
      h('span', { class: 'mixnote' }, cell.note || 'Karışık'),
      ps.length && hgt > 34 ? h('span', { class: 'mixn' }, `${ps.length} parça`) : null));
    return wrap;
  }
  if (cell.kind === 'open') {
    const pl = places[0];
    if (!pl) return wrap;
    const ps = partsAt(pl.id);
    wrap.append(h('div', { class: 'place open' + (ps.length ? ' filled' : ''), 'data-place': pl.id, title: tip(pl.id, ps), onclick: placeClick(pl.id) },
      ps.length ? h('div', { class: 'thumbs' }, ps.slice(0, hgt > 60 ? 4 : 2).map((p) => thumb(p, Math.max(18, Math.min(34, hgt - 22)))), ps.length > (hgt > 60 ? 4 : 2) ? h('span', { class: 'more' }, `+${ps.length - (hgt > 60 ? 4 : 2)}`) : null) : null,
      ps.length ? h('span', { class: 'ptext' }, ps.length === 1 ? ps[0].pn : `${ps.length} parça`) : h('span', { class: 'empty-t' }, 'açık raf')));
    return wrap;
  }
  let i = 0;
  const rowH = Math.max(10, (hgt - 4) / Math.max(1, cellRows(cell).length));
  for (const { n, kind } of cellRows(cell)) {
    const cw = (w - 16) / Math.max(1, n); // bir çekmeceye düşen genişlik
    const row = h('div', { class: 'prow' + (cw < 40 ? ' tight' : '') });
    for (let c = 0; c < n; c++) {
      const pl = places[i++];
      if (!pl) continue;
      const ps = partsAt(pl.id);
      const coord = kind === 'drawer' ? `${rowLetter(pl.r)}${pl.c + 1}` : (places.length > 1 ? `${places.indexOf(pl) + 1}` : '');
      const label = ps.length ? pnTail(ps[0].pn) + (ps.length > 1 && cw >= 52 ? ` +${ps.length - 1}` : '') : coord;
      row.append(h('div', { class: `place ${kind}` + (ps.length ? ' filled' : ''), 'data-place': pl.id, title: tip(pl.id, ps), onclick: placeClick(pl.id) },
        rowH >= 14 && cw >= 22 ? h('span', { class: ps.length ? 'ptext' : 'coord' }, label) : null));
    }
    wrap.append(row);
  }
  return wrap;
}
const tip = (placeId, ps) => `${locCode(placeId)}\n` + (ps.map((p) => `${p.pn}  ${p.name}`).join('\n') || 'boş');
const placeClick = (id) => (e) => {
  if (picking) { e.stopPropagation(); finishPick(id); return; }
  if (editRackId != null && view === 'depo') return; e.stopPropagation(); showPlace(id);
};

// ---------- yer seçme: listeden ara veya rafta tıkla ----------
let picking = null; // { label, onPick }
function startPick(label, onPick) {
  closeModal(); stopPick(); if (found) clearSearch();
  picking = { label, onPick };
  document.body.classList.add('picking');
  document.body.append(h('div', { id: 'pickbar', class: 'pickbar' }, icon('pin'), h('span', {}, label), btn('Vazgeç', stopPick, 'small')));
  if (view !== 'depo') switchView('depo');
}
function stopPick() { picking = null; document.body.classList.remove('picking'); $('#pickbar')?.remove(); }
function finishPick(placeId) { const p = picking; stopPick(); p?.onPick(placeId); }
const zoneOrder = { top: 0, grid: 1, row: 1, floor: 2, back: 3 };
function placeList() {
  const roomRank = new Map(S.rooms.map((r, i) => [r.id, i])), rackRank = new Map(S.racks.map((r, i) => [r.id, i]));
  return S.places.filter((pl) => !covered(idx.cell.get(pl.cell_id))).map((pl) => {
    const cell = pl.cell_id ? idx.cell.get(pl.cell_id) : null, rk = cell ? idx.rack.get(cell.rack_id) : null;
    const key = [roomRank.get(roomOfPlace(pl.id)) ?? 99, rk ? rackRank.get(rk.id) : 999, cell ? zoneOrder[cell.zone] : 9, cell && rk ? cellNo(cell, rk) : 0, pl.r || 0, pl.c || 0];
    const ps = partsAt(pl.id);
    return { id: pl.id, key, code: locCode(pl.id), ps, note: cell?.note || '', hay: [norm(locCode(pl.id)), norm(cell?.note), ...ps.map((p) => p._pn)].join(' ') };
  }).sort((a, b) => { for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i]; return 0; });
}
function choosePlace({ title, sub, exclude = [], pickLabel, onPick, back }) {
  let text = '', onlyEmpty = false;
  const all = placeList().filter((x) => !exclude.includes(x.id));
  const list = h('div', {});
  const draw = () => {
    const toks = text.split(/\s+/).map(norm).filter(Boolean);
    const f = all.filter((x) => (!onlyEmpty || !x.ps.length) && toks.every((t) => x.hay.includes(t)));
    list.replaceChildren(...[f.length ? h('ul', { class: 'plist compact' }, f.slice(0, 120).map((x) => h('li', {},
      h('div', { class: 'grow' }, h('b', {}, x.code), x.note ? h('div', { class: 'sub' }, x.note) : null, h('div', { class: 'sub' }, x.ps.length ? x.ps.slice(0, 3).map((p) => p.pn).join(', ') + (x.ps.length > 3 ? ` +${x.ps.length - 3}` : '') : 'boş')),
      btn('Seç', () => { closeModal(); onPick(x.id); }, 'small')))) : h('div', { class: 'empty' }, 'Eşleşen yer yok.'),
    f.length > 120 ? h('div', { class: 'fhint' }, `İlk 120 gösteriliyor (${f.length}); yazarak daraltın.`) : null].filter(Boolean));
  };
  const search = h('input', { class: 'filter', placeholder: 'Yer ara: örn. A-4 B3, raf üstü, Yan depo…', oninput: (e) => { text = e.target.value; draw(); } });
  draw();
  openSheet(h('div', {}, sheetHead(title, sub, back ? btn('Geri', back, 'ghost small') : null),
    h('div', { class: 'row', style: 'margin-bottom:12px' },
      btn('Rafta tıklayarak seç', () => startPick(pickLabel || 'Hedef yere tıklayın', onPick), 'primary', 'pin'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { onlyEmpty = e.target.checked; draw(); } }), 'Sadece boş yerler')),
    search, list));
  search.focus();
}
// Parça(lar)ı bir yerden başka bir yere taşı
function moveParts(fromId, partIds) {
  const what = partIds.length === 1 ? idx.part.get(partIds[0])?.pn : `${partIds.length} parça`;
  choosePlace({
    title: `${what} nereye taşınsın?`, sub: 'Taşı · şu an: ' + locCode(fromId), exclude: [fromId],
    pickLabel: `${what} taşınıyor: yeni yerine tıklayın`, back: () => showPlace(fromId),
    onPick: async (to) => {
      if (to === fromId) return toast('Aynı yer seçildi', true);
      const from = locCode(fromId);
      await api('POST', `/api/places/${fromId}/move`, { to, part_ids: partIds });
      await load();
      toast(`${what} taşındı: ${from} → ${locCode(to)}`);
      gotoPlace(to);
    },
  });
}
// Parçaya yeni bir yer ver (yerini değiştirmeden ekler)
function addPartTo(p, after) {
  choosePlace({
    title: `${p.pn} için yer seçin`, sub: 'Yere ekle', exclude: placesOfPart(p.id), pickLabel: `${p.pn}: konacağı yere tıklayın`,
    onPick: async (to) => {
      await api('POST', `/api/places/${to}/parts`, { part_id: p.id });
      searchStats = null; await load();
      toast(`${p.pn} → ${locCode(to)}`);
      after ? after(to) : gotoPlace(to);
    },
  });
}

// Düzenleme: sağ alttan sürükle (sütun/kat sayısı), çizgileri sürükle (ölçü)
function attachGridEditing(grid, rk) {
  const colPx = (i) => px(rk.col_w[i] ?? rk.col_w[rk.col_w.length - 1]);
  const rowPx = (i) => py(rk.row_h[i] ?? rk.row_h[rk.row_h.length - 1]);
  const drag = (el, onMove, onUp) => el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); dragging = true;
    const ctx = { x0: e.clientX, y0: e.clientY, rect: grid.getBoundingClientRect() };
    onMove(e, ctx);
    const mv = (ev) => onMove(ev, ctx);
    const up = (ev) => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); dragging = false; onUp(ev, ctx); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
  });

  // boyut tutamacı
  const handle = h('div', { class: 'rs-handle', title: 'Sürükleyerek göz ekleyin / çıkarın' }, h('span', { html: '<svg viewBox="0 0 12 12"><path d="M11 3L3 11M11 7L7 11" stroke="currentColor" stroke-width="1.5"/></svg>' }));
  const ghost = h('div', { class: 'rs-ghost', hidden: true }, h('span', { class: 'rs-tag' }));
  let nc = rk.ncols, nr = rk.nrows;
  drag(handle, (ev, ctx) => {
    const x = ev.clientX - ctx.rect.left, y = ev.clientY - ctx.rect.top;
    let acc = 0, c = 0; while (c < 60 && acc + colPx(c) / 2 < x) acc += colPx(c++);
    let accY = 0, r = 0; while (r < 20 && accY + rowPx(r) / 2 < y) accY += rowPx(r++);
    nc = Math.max(1, c); nr = Math.max(1, r);
    let gw = 0; for (let i = 0; i < nc; i++) gw += colPx(i);
    let gh = 0; for (let i = 0; i < nr; i++) gh += rowPx(i);
    ghost.hidden = false; ghost.style.width = gw + 'px'; ghost.style.height = gh + 'px';
    ghost.classList.toggle('shrink', nc < rk.ncols || nr < rk.nrows);
    ghost.firstChild.textContent = `${nc} sütun × ${nr} kat  ·  ${rk.name}-1 … ${rk.name}-${nc * nr}`;
  }, async () => {
    ghost.hidden = true;
    if (nc === rk.ncols && nr === rk.nrows) return;
    try { await api('PUT', '/api/racks/' + rk.id, { cols: nc, rows: nr }); } finally { load(); }
  });
  grid.append(ghost, handle);

  // sütun ve kat çizgileri
  let x = 0;
  rk.col_w.forEach((w, i) => {
    x += px(w);
    const d = h('div', { class: 'divider v', style: `left:${x - 4}px`, title: 'Sütun genişliği' }, h('span', { class: 'dtag' }));
    let nw = w;
    drag(d, (ev, ctx) => {
      nw = Math.max(10, Math.round(w + (ev.clientX - ctx.x0) / zoom));
      const cols = rk.col_w.map((v, k) => px(k === i ? nw : v) + 'px').join(' ');
      grid.style.gridTemplateColumns = cols; d.firstChild.textContent = `${nw} cm`; d.classList.add('active');
    }, async () => { d.classList.remove('active'); if (nw !== w) { const col_w = rk.col_w.slice(); col_w[i] = nw; await api('PUT', '/api/racks/' + rk.id, { col_w }).finally(load); } });
    grid.append(d);
  });
  let y = 0;
  rk.row_h.forEach((hh, i) => {
    y += py(hh);
    const d = h('div', { class: 'divider h', style: `top:${y - 4}px`, title: 'Kat yüksekliği' }, h('span', { class: 'dtag' }));
    let nh = hh;
    drag(d, (ev, ctx) => {
      nh = Math.max(10, Math.round(hh + (ev.clientY - ctx.y0) / vzoom));
      grid.style.gridTemplateRows = rk.row_h.map((v, k) => py(k === i ? nh : v) + 'px').join(' '); d.firstChild.textContent = `${nh} cm`; d.classList.add('active');
    }, async () => { d.classList.remove('active'); if (nh !== hh) { const row_h = rk.row_h.slice(); row_h[i] = nh; await api('PUT', '/api/racks/' + rk.id, { row_h }).finally(load); } });
    grid.append(d);
  });
}

// ---------- Panel (sağdan açılan) ve iletişim kutusu ----------
function openModal(content, re = null, mode = 'dialog') {
  const m = $('#modal');
  m.className = 'modal ' + mode;
  $('#panel').replaceChildren(content);
  m.hidden = false; reopen = re;
}
const openSheet = (content, re) => openModal(content, re, 'sheet');
function closeModal() { $('#modal').hidden = true; reopen = null; scanClosed(); }
const isOpen = () => !$('#modal').hidden;
const field = (label, el, hint) => h('label', { class: 'field' }, h('span', { class: 'flabel' }, label), el, hint ? h('span', { class: 'fhint' }, hint) : null);
const sheetHead = (title, sub, ...actions) => h('div', { class: 'sheet-h' },
  h('div', { class: 'sheet-t' }, sub ? h('div', { class: 'eyebrow' }, sub) : null, h('h3', {}, title)),
  h('div', { class: 'sheet-a' }, actions, btn('', closeModal, 'icon ghost', 'x', 'Kapat')));

async function addRackDialog() {
  const used = new Set(roomRacks().map((r) => r.name));
  let i = 0; while (used.has(rowLetter(i))) i++;
  const name = h('input', { value: rowLetter(i), maxlength: 4, style: 'width:80px;text-transform:uppercase' });
  const cols = h('input', { type: 'number', min: 1, max: 60, value: 3, style: 'width:80px' });
  const rows = h('input', { type: 'number', min: 1, max: 20, value: 3, style: 'width:80px' });
  openSheet(h('div', {}, sheetHead('Yeni raf', idx.room.get(roomId)?.name || 'Düzen'),
    h('p', { class: 'lead' }, 'Her duvar veya ortadaki raf bloğu bir harf alır. Gözler sütun sütun numaralanır: 1. sütun yukarıdan aşağı A-1, A-2, A-3; sonra A-4… Boyutu sonradan sağ alt köşeden sürükleyerek değiştirebilirsiniz.'),
    h('div', { class: 'row' }, field('Harf', name), field('Sütun', cols), field('Kat', rows)),
    h('div', { class: 'actions' }, btn('Oluştur', async () => {
      const r = await api('POST', '/api/racks', { name: name.value, cols: cols.value, rows: rows.value, room_id: roomId });
      closeModal(); rackSel = r.id; store.set('rack', r.id);
      await load();
      if (view !== 'depo') switchView('depo');
      editRackId = r.id; renderDepo();
    }, 'primary'))));
  name.select();
}
function editRack(rk) {
  const name = h('input', { value: rk.name, maxlength: 4, style: 'width:80px;text-transform:uppercase' });
  const cols = h('input', { type: 'number', min: 1, max: 60, value: rk.ncols, style: 'width:80px' });
  const rows = h('input', { type: 'number', min: 1, max: 20, value: rk.nrows, style: 'width:80px' });
  const depth = h('input', { type: 'number', min: 15, max: 200, value: rk.depth, style: 'width:80px' });
  const rev = h('input', { type: 'checkbox' }); rev.checked = !!rk.rev;
  const back = h('input', { type: 'checkbox' }); back.checked = !!rk.back;
  const colw = h('input', { value: rk.col_w.join(', ') });
  const rowh = h('input', { value: rk.row_h.join(', ') });
  openSheet(h('div', {}, sheetHead(`${rk.name} rafı`, 'Raf ayarları'),
    h('div', { class: 'row' }, field('Harf', name), field('Sütun', cols), field('Kat', rows), field('Derinlik (cm)', depth)),
    h('label', { class: 'field check' }, rev, h('span', {}, 'Numaralama sağdan başlasın'), h('span', { class: 'fhint' }, 'Rafa önden bakınca 1 numaralı göz sağ üstteyse işaretleyin (arka arkaya duran raflarda genelde bir rafta soldan, diğerinde sağdan başlar).')),
    h('label', { class: 'field check' }, back, h('span', {}, 'Raf arkasında da parça var'), h('span', { class: 'fhint' }, 'Sırt sırta duran rafların arasındaki boşluk için her kata ayrı yer açar (örn. H raf arkası üst sıra).')),
    field('Sütun genişlikleri (cm, soldan sağa)', colw, 'Raf görünümünde sütun çizgilerini sürükleyerek de ayarlanır.'),
    field('Kat yükseklikleri (cm, yukarıdan aşağı)', rowh),
    h('div', { class: 'actions' },
      btn('Kaydet', async () => {
        await api('PUT', '/api/racks/' + rk.id, { name: name.value, cols: cols.value, rows: rows.value, depth: depth.value, rev: rev.checked ? 1 : 0, back: back.checked ? 1 : 0, col_w: colw.value.split(/[,\s]+/).filter(Boolean), row_h: rowh.value.split(/[,\s]+/).filter(Boolean) });
        closeModal(); load();
      }, 'primary'),
      h('span', { class: 'grow' }),
      btn('Rafı sil', async () => { if (confirm(`${rk.name} rafı silinsin mi?`)) { await api('DELETE', '/api/racks/' + rk.id); editRackId = null; closeModal(); load(); } }, 'danger', 'trash'))));
}

// Göz içeriği seçimi: açık raf / kutu / çekmece + düzen
const PRESETS = {
  box: [[1], [2], [3], [1, 1], [2, 2], [4]],
  drawer: [[2], [1, 1], [3, 3], [4, 4, 4], [5, 5, 5, 5], [6, 6, 4, 2], [8, 8, 8, 8, 8]],
};
function miniLayout(kind, layout) {
  const el = h('div', { class: `mini k-${kind}` });
  if (isSingle(kind)) el.append(h('div', { class: 'mini-open' }));
  else for (const n of layout) el.append(h('div', { class: 'mini-row' }, Array.from({ length: n }, () => h('i'))));
  return el;
}
function editCell(cell) {
  const rk = idx.rack.get(cell.rack_id);
  const isRow = cell.zone === 'row';
  const zoneName = isRow ? 'Karışık sıra' : cell.zone === 'grid' ? 'Göz' : cell.zone === 'top' ? 'Raf üstü' : cell.zone === 'back' ? 'Raf arkası' : 'Raf dibi';
  let kind = cell.kind, layout = cell.layout.length ? cell.layout.slice() : [], note = cell.note || '', wholeRow = false, boxes = cell.boxes || 0;
  const body = h('div', {});
  const draw = () => {
    if (!isSingle(kind) && !layout.length) layout = kind === 'box' ? [1] : [4, 4, 4];
    const custom = h('input', { value: layout.join(', '), placeholder: 'örn. 4, 4, 4', oninput: (e) => { layout = e.target.value.split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((x) => x > 0).map((x) => Math.min(30, x)); preview.replaceChildren(miniLayout(kind, layout)); } });
    const label = h('input', { value: cell.label, placeholder: cellCode({ ...cell, label: '' }) });
    const preview = h('div', { class: 'preview' }, miniLayout(kind, layout));
    const noteIn = h('input', { value: note, maxlength: 80, placeholder: 'örn. Saros 10 çıkma parçaları', oninput: (e) => { note = e.target.value; } });
    const rowChk = h('input', { type: 'checkbox', onchange: (e) => { wholeRow = e.target.checked; } }); rowChk.checked = wholeRow;
    const help = { open: 'Parçalar doğrudan rafın üzerinde durur; göz tek bir yer sayılır.', box: 'Gözde kutu(lar) var. Her kutu ayrı bir yer olur.', drawer: 'Gözde çekmeceli kasa var. Her çekmece ayrı bir yer olur (A1, A2… B1…).', mixed: 'Parçalar karışık durur; arama sadece burayı gösterir, gözle bakılır. Parçaları tek tek girmek zorunda değilsiniz, aşağıdaki not aramada bulunur.' };
    body.replaceChildren(h('div', {},
      sheetHead(cellCode(cell), zoneName + ' içeriği'),
      isRow ? null : h('div', { class: 'seg', role: 'tablist' }, Object.entries(KIND_NAMES).map(([k, t]) => h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => { if (k !== kind) { kind = k; layout = []; draw(); } } }, t))),
      h('p', { class: 'fhint' }, help[kind]),
      kind === 'mixed' ? [
        field('Not: burada ne var? (aramada bununla bulunur)', noteIn),
        cell.zone === 'grid' && rk.ncols > 1 ? h('label', { class: 'field check' }, rowChk, h('span', {}, `Bütün ${rowName(cell.r, rk.nrows)} boydan boya tek bölme olsun`), h('span', { class: 'fhint' }, 'Bu sıradaki gözlerin parçaları tek alana toplanır. Diğer gözlerin numaraları değişmez.')) : null,
      ] : kind === 'open' ? preview : [
        h('div', { class: 'presets' }, PRESETS[kind].map((p) => h('button', { type: 'button', class: 'preset' + (p.join() === layout.join() ? ' on' : ''), title: p.join(', '), onclick: () => { layout = p.slice(); draw(); } }, miniLayout(kind, p)))),
        field('Özel düzen: yukarıdan aşağı her sıradaki adet', custom, 'Örn. "2" = yan yana 2 orta boy, "1, 1" = üst üste 2, "6, 6, 4" = 3 sıra'),
        preview,
        kind === 'drawer' ? field('Çekmecelerin üstünde/yanında ayrıca duran koli sayısı', h('input', { type: 'number', min: 0, max: 30, value: boxes, oninput: (e) => { boxes = e.target.value; } })) : null,
      ],
      cell.zone === 'grid' && kind !== 'mixed' ? field('Özel ad (boş bırakılırsa otomatik numara)', label) : null,
      h('div', { class: 'actions' }, btn('Kaydet', async () => {
        if (wholeRow && kind === 'mixed') await api('POST', `/api/racks/${rk.id}/rows/${cell.r}/mixed`, { note });
        else await api('PUT', '/api/cells/' + cell.id, { kind, layout, note, boxes, label: cell.zone === 'grid' && kind !== 'mixed' ? label.value : undefined });
        closeModal(); load();
      }, 'primary'), btn('Vazgeç', closeModal, 'ghost'),
      isRow ? [h('span', { class: 'grow' }), btn('Sırayı gözlere ayır', async () => {
        if (!confirm('Bu sıra tekrar ayrı gözlere bölünsün mü?\nBuradaki parçalar sıranın ilk gözüne taşınır.')) return;
        await api('DELETE', `/api/cells/${cell.id}/row`); closeModal(); load();
      }, 'danger')] : null)));
  };
  draw();
  openSheet(body);
}

// ---------- Yer paneli: içindeki parçalar ----------
function showPlace(placeId) {
  const pl = idx.place.get(placeId);
  if (!pl) return closeModal();
  const ps = partsAt(placeId).sort((a, b) => a.pn.localeCompare(b.pn));
  const cell = pl.cell_id ? idx.cell.get(pl.cell_id) : null, item = pl.item_id ? idx.item.get(pl.item_id) : null;
  // yerdeki alan: adı ve orada duran cihazlar yazılır, aramada bulunur
  const label = h('input', { value: item?.label || '', maxlength: 60 }), note = h('textarea', { rows: 2, maxlength: 200, placeholder: 'örn. 3 adet S8 MaxV Ultra, 2 adet Q Revo istasyonu' }, item?.note || '');
  markSelected(placeId);
  openSheet(h('div', {},
    sheetHead(locCode(placeId), cell ? `${idx.rack.get(cell.rack_id).name} rafı · ${KIND_NAMES[cell.kind]}` : 'Alan'),
    cell?.note ? h('p', { class: 'lead' }, cell.note) : null,
    item ? h('div', {}, field('Alanın adı', label), field('Burada duran cihazlar / not (aramada bulunur)', note),
      h('div', { class: 'actions' }, btn('Notu kaydet', () => api('PUT', '/api/room-items/' + item.id, { label: label.value, note: note.value }).then(load).then(() => toast('Kaydedildi')), 'primary'))) : null,
    ps.length ? h('ul', { class: 'plist' }, ps.map((p) => h('li', {},
      thumb(p, 44),
      h('div', { class: 'grow' }, h('button', { class: 'linkbtn pn', onclick: () => showPart(p.id) }, p.pn), h('div', { class: 'sub' }, p.name)),
      btn('Taşı', () => moveParts(placeId, [p.id]), 'ghost small', 'move', 'Başka bir yere taşı'),
      btn('Çıkar', () => confirm(`${p.pn} buradan çıkarılsın mı?`) && api('DELETE', `/api/places/${placeId}/parts/${p.id}`).then(load), 'ghost small')))) : h('div', { class: 'empty' }, 'Burada henüz parça kayıtlı değil.'),
    h('div', { class: 'actions' }, btn('Parça ekle', () => openPicker(placeId), 'primary', 'plus'), btn('Okutarak ekle', () => openScan(cell ? { cell: cell.id } : { item: item.id }), '', 'scan'),
      ps.length > 1 ? btn('Hepsini taşı', () => moveParts(placeId, ps.map((p) => p.id)), 'ghost', 'move', 'Buradaki tüm parçaları başka bir yere taşı') : null)), () => showPlace(placeId));
}
function markSelected(placeId) {
  document.querySelectorAll('.place.selected').forEach((e) => e.classList.remove('selected'));
  document.querySelector(`.place[data-place="${placeId}"]`)?.classList.add('selected');
}

// Yere parça ekleme: katalogdan ara, tıkla, ekle (adet yok)
function openPicker(placeId) {
  let text = '';
  const list = h('div', {});
  const search = h('input', { class: 'filter', placeholder: 'PN, ad, model veya teknisyen PN’i…', oninput: (e) => { text = e.target.value; draw(); } });
  const draw = () => {
    const here = new Set(idx.partsAt.get(placeId) || []);
    const all = text.trim() ? matchParts(text) : [];
    const shown = all.slice(0, 50);
    list.replaceChildren(shown.length ? h('ul', { class: 'plist' }, shown.map((p) => {
      const other = placesOfPart(p.id).filter((x) => x !== placeId).map(locCode);
      return h('li', {}, thumb(p, 40),
        h('div', { class: 'grow' }, h('span', { class: 'pn' }, p.pn), h('div', { class: 'sub' }, p.name), other.length ? h('div', { class: 'sub where' }, icon('pin'), other.join(' · ')) : null),
        here.has(p.id) ? h('span', { class: 'ok' }, 'Eklendi')
          : btn('Ekle', async () => { await api('POST', `/api/places/${placeId}/parts`, { part_id: p.id }); toast(`${p.pn} → ${locCode(placeId)}`); await load(); draw(); }, 'small'));
    })) : h('div', { class: 'empty' }, text.trim() ? 'Eşleşen parça yok.' : 'Aramak için yazmaya başlayın.'),
    all.length > shown.length ? h('div', { class: 'fhint' }, `İlk ${shown.length} gösteriliyor (${all.length} eşleşme).`) : '');
  };
  draw();
  openSheet(h('div', {}, sheetHead('Parça ekle', locCode(placeId), btn('Geri', () => showPlace(placeId), 'ghost small')), search, list), draw);
  search.focus();
}

// ---------- Oda: 3B ve plan ----------
let roomMode = store.get('roomMode', '3d');
let selRoom = null;
let room3dHost = null;
// ---------- Plan: kopyala / yapıştır / çoğalt / sil / klavye ----------
let planClip = null; // { kind, id, label, n }
function planSel() {
  if (!selRoom) return null;
  return selRoom.kind === 'rack' ? S.racks.find((r) => r.id === selRoom.id) : S.roomItems.find((i) => i.id === selRoom.id);
}
const DECOR_NAMES = { wall: 'Duvar', door: 'Kapı', window: 'Pencere', table: 'Masa', text: 'Yazı', floor: 'Alan', box: 'Alan' };
const objName = (kind, o) => (kind === 'rack' ? `${o.name} rafı` : o.label || DECOR_NAMES[o.kind] || 'Nesne');
function planCopy() {
  const o = planSel(); if (!o) return toast('Önce plandan bir raf veya nesne seçin', true);
  planClip = { kind: selRoom.kind, id: o.id, label: objName(selRoom.kind, o), n: 0 };
  toast(`${planClip.label} kopyalandı · Ctrl+V ile yapıştırın`); renderRoom();
}
async function planPaste() {
  if (!planClip) return;
  const src = planClip.kind === 'rack' ? S.racks.find((r) => r.id === planClip.id) : S.roomItems.find((i) => i.id === planClip.id);
  if (!src) { planClip = null; renderRoom(); return toast('Kopyalanan nesne artık yok', true); }
  // aynı depoda: her yapıştırma biraz kayık konur; başka depoda: aynı yere
  const k = ++planClip.n, same = src.room_id === roomId;
  const x = same ? src.x + 40 * k : src.x, y = same ? src.y + 40 * k : src.y;
  if (planClip.kind === 'rack') {
    const r = await api('POST', `/api/racks/${src.id}/copy`, { room_id: roomId, x, y });
    selRoom = { kind: 'rack', id: r.id }; toast(`${r.name} rafı oluşturuldu (${src.name} rafının kopyası)`);
  } else {
    const r = await api('POST', '/api/room-items', { kind: src.kind, label: src.label, x, y, w: src.w, h: src.h, rot: src.rot, room_id: roomId });
    selRoom = { kind: 'item', id: r.id }; toast(`${objName('item', src)} yapıştırıldı`);
  }
  await load();
}
async function planDuplicate() {
  const o = planSel(); if (!o) return;
  const keep = planClip;
  planClip = { kind: selRoom.kind, id: o.id, label: objName(selRoom.kind, o), n: 0 };
  try { await planPaste(); } finally { planClip = keep || null; renderRoom(); }
}
async function planDelete() {
  const o = planSel(); if (!o) return;
  if (selRoom.kind === 'rack') {
    if (!confirm(`${o.name} rafı silinsin mi?\n(İçinde parça kayıtlı yer varsa silinmez.)`)) return;
    await api('DELETE', '/api/racks/' + o.id);
  } else await api('DELETE', '/api/room-items/' + o.id);
  if (planClip?.id === o.id && planClip.kind === selRoom.kind) planClip = null;
  selRoom = null; load();
}
let nudgeTimer = null;
function planKeys(e) {
  if (view !== 'room' || roomMode !== 'plan' || !editPlan || isOpen() || picking) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (wallDraw && e.key === 'Escape') { e.preventDefault(); if (wallDraw.last) wallDraw.last = null; else wallDraw = null; renderRoom(); return; }
  if (ctrl && key === 'c') { if (selRoom) { e.preventDefault(); planCopy(); } return; }
  if (ctrl && key === 'v') { if (planClip) { e.preventDefault(); planPaste(); } return; }
  if (ctrl && key === 'd') { if (selRoom) { e.preventDefault(); planDuplicate(); } return; }
  if (ctrl) return;
  const o = planSel(); if (!o) return;
  const url = (selRoom.kind === 'rack' ? '/api/racks/' : '/api/room-items/') + o.id;
  if (e.key === 'Delete') { e.preventDefault(); planDelete(); return; }
  if (e.key === 'Escape') { selRoom = null; renderRoom(); return; }
  if (key === 'r') { e.preventDefault(); api('PUT', url, { rot: norm360(o.rot + 90) }).then(load); return; }
  const d = e.shiftKey ? 1 : 10, mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
  if (!mv) return;
  e.preventDefault();
  o.x = clampX(o, o.x + mv[0]); o.y = clampY(o, o.y + mv[1]);
  renderRoom();
  clearTimeout(nudgeTimer); dragging = true;
  nudgeTimer = setTimeout(() => api('PUT', url, { x: o.x, y: o.y }).finally(() => { dragging = false; }), 350);
}
document.addEventListener('keydown', planKeys);
// 3B düzenleme kısayolları: R döndür, Esc seçimi bırak
document.addEventListener('keydown', (e) => {
  if (view !== 'room' || roomMode !== '3d' || !editPlan || isOpen() || picking || e.ctrlKey || e.metaKey) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  const sel = window.Room3D?.selected(); if (!sel) return;
  if (e.key === 'Escape') { window.Room3D.clearSelection(); return; }
  if (e.key.toLowerCase() !== 'r') return;
  const o = sel.kind === 'rack' ? idx.rack.get(sel.id) : idx.item.get(sel.id);
  if (!o) return;
  e.preventDefault();
  api('PUT', (sel.kind === 'rack' ? '/api/racks/' : '/api/room-items/') + o.id, { rot: norm360(o.rot + 90) }).then(load);
});

let flyNext = null; // "3B'de göster" ile gelindiyse kameranın gideceği yer
function show3d(placeId) {
  roomMode = '3d'; store.set('roomMode', '3d');
  focusOn(placeId ?? [...hitLocs()][0]); flyNext = placeId;
  if (view !== 'room') switchView('room'); else renderRoom();
}
function renderRoom() {
  const root = $('#view-room');
  const mode = (m) => { roomMode = m; store.set('roomMode', m); selRoom = null; renderRoom(); };
  const seg = h('div', { class: 'seg' },
    h('button', { type: 'button', class: roomMode === '3d' ? 'on' : '', onclick: () => mode('3d') }, icon('cube'), '3B'),
    h('button', { type: 'button', class: roomMode === 'plan' ? 'on' : '', onclick: () => mode('plan') }, icon('map'), 'Plan'));
  const editBtn = editPlan
    ? btn('Bitti', () => { editPlan = false; selRoom = null; wallDraw = null; window.Room3D?.clearSelection(); renderRoom(); }, 'primary')
    : btn('Düzenle', () => { editPlan = true; renderRoom(); }, '', 'pen', 'Rafları ve duvarları taşıyın');
  if (roomMode !== '3d') return renderPlan(root, seg, editBtn);
  if (!room3dHost) room3dHost = h('div', { class: 'room3d' });
  const cam = (label, fn, title) => btn(label, fn, 'small', null, title);
  root.replaceChildren(h('div', { class: 'stage' }, room3dHost,
    h('div', { class: 'float tl' }, seg, roomBar()),
    h('div', { class: 'float tr' }, editBtn),
    h('div', { class: 'float br' },
      cam('İzometrik', () => window.Room3D?.setCamera('iso')),
      cam('Perspektif', () => window.Room3D?.setCamera('persp')),
      cam('Ortala', () => window.Room3D?.reset()),
      S.rooms.length > 1 ? cam('Tüm depolar', () => window.Room3D?.showAll(), 'Bütün depoları birlikte göster') : null),
    h('div', { class: 'float bl hint3d' }, editPlan ? 'Rafı tutup sürükleyin · R: döndür · Esc: seçimi bırak' : 'Sürükle: döndür · Sağ tık: kaydır · Tekerlek: yakınlaştır')));
  const start = () => {
    window.Room3D.mount(room3dHost, scene3d(), {
      onPick: pick3d, onRoom: (id) => { if (id !== roomId) setRoom(id); },
      editable: editPlan,
      onDrag: (on) => { dragging = on; },
      onSelect: (o) => { if (o) toast(`${o.label} seçildi · sürükleyerek taşıyın, R ile 90° döndürün`); },
      onMove: async ({ kind, id, x, y }) => {
        await api('PUT', (kind === 'rack' ? '/api/racks/' : '/api/room-items/') + id, { x, y }).catch(() => {});
        load();
      },
    });
    if (flyNext != null) { const target = flyNext; flyNext = null; window.Room3D.setHits(new Set([target, ...hitLocs()]), { fly: true }); }
  };
  if (window.Room3D) start(); else window.addEventListener('room3d-ready', start, { once: true });
}
let sceneCache = null;
// 3B sahne için veri
// Tüm depolar birlikte çizilir (yan yana); kamera seçili depoya odaklanır
function scene3d() {
  const rackData = (rk) => ({
    ...rk,
    cells: S.cells.filter((c) => c.rack_id === rk.id && !covered(c)).map((c) => ({ ...c, code: cellCode(c), places: (idx.placesOf.get(c.id) || []).map((pl) => ({ ...pl, code: locCode(pl.id), n: (idx.partsAt.get(pl.id) || []).length })) })),
  });
  const itemData = (it) => ({ ...it, place: idx.itemPlace.get(it.id)?.id || null, n: (idx.partsAt.get(idx.itemPlace.get(it.id)?.id) || []).length });
  // veri değişmediyse aynı sahne kullanılır; arama her seferinde odayı baştan kurmasın
  const key = S.v + '|' + [...S.racks, ...S.roomItems].map((o) => `${o.x},${o.y},${o.rot}`).join(';');
  if (sceneCache?.key !== key) sceneCache = { key, rooms: S.rooms.map((r) => ({ id: r.id, name: r.name, racks: S.racks.filter((x) => x.room_id === r.id).map(rackData), items: S.roomItems.filter((i) => i.room_id === r.id).map(itemData) })) };
  return { ...sceneCache, focus: roomId, hits: hitLocs() };
}
// 3B odayı ekran boştayken arka planda hazırla; ilk açılış ve ilk aramada beklenmesin
let warmed = false;
function warm3d() {
  if (warmed || mobile || !window.WebGL2RenderingContext) return;
  warmed = true;
  const run = () => {
    if (window.Room3D.mounted) return;
    if (!room3dHost) room3dHost = h('div', { class: 'room3d' });
    window.Room3D.mount(room3dHost, scene3d(), {}); window.Room3D.warm();
  };
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(run, { timeout: 3000 }) : setTimeout(run, 600));
  if (window.Room3D) idle(); else window.addEventListener('room3d-ready', idle, { once: true });
}
function roomHighlight(scroll) {
  if (roomMode === '3d') window.Room3D?.setHits(hitLocs(), { fly: !!scroll });
  else renderRoom();
}
function pick3d(placeId, cellId) {
  if (picking) { if (placeId) finishPick(placeId); else toast('Çekmece, kutu veya rafa tıklayın', true); return; }
  if (placeId && idx.place.get(placeId)?.item_id) return showPlace(placeId);
  gotoPlace(placeId, cellId);
}
function gotoPlace(placeId, cellId) {
  if (placeId) focusOn(placeId);
  else {
    const rk = idx.rack.get(idx.cell.get(cellId)?.rack_id);
    if (rk) { roomId = rk.room_id; store.set('room', roomId); rackSel = rk.id; store.set('rack', rk.id); }
  }
  if (view !== 'depo') switchView('depo'); else render();
  const el = (placeId && document.querySelector(`.place[data-place="${placeId}"]`)) || document.querySelector(`#view-depo [data-cell="${cellId}"]`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  el?.classList.add('flash'); setTimeout(() => el?.classList.remove('flash'), 3200);
  if (placeId) showPlace(placeId);
}

// Plan (kuş bakışı 2B): yerleşim burada düzenlenir. 1 piksel = 1 cm.
const snap = (v, st = 10) => Math.round(v / st) * st;
const DECOR = { wall: ['Duvar', 300, 12], door: ['Kapı', 90, 12], window: ['Pencere', 120, 10], table: ['Masa', 140, 70], text: ['Yazı', 120, 26], floor: ['Yer', 100, 80] };
const HANDLES = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]];
const norm360 = (a) => (((Math.round(a) % 360) + 360) % 360);
const halfW = (o) => (o.w ?? sum(o.col_w)) / 2, halfH = (o) => (o.h ?? o.depth) / 2;
const clampX = (o, x) => Math.max(-halfW(o), x), clampY = (o, y) => Math.max(-halfH(o), y); // merkez tuvalin içinde kalsın
// Duvar çizme aracı: { T: kalınlık, last: son köşe {x,y} | null }
let wallDraw = null;
function renderPlan(root, seg, editBtn) {
  const hits = hitLocs();
  document.body.classList.toggle('searching', hits.size > 0);
  const racks = roomRacks(), items = roomItems();
  if (!editPlan) wallDraw = null;
  const room = h('div', { class: 'plan' + (editPlan ? ' editing' : '') + (wallDraw ? ' drawing' : '') });
  // tuval, nesneler sığacak kadar büyür
  let maxX = 1300, maxY = 800;
  const grow = (x, y, w, hh) => { const r = Math.hypot(w, hh) / 2; maxX = Math.max(maxX, x + w / 2 + r); maxY = Math.max(maxY, y + hh / 2 + r); };
  racks.forEach((rk) => grow(rk.x, rk.y, sum(rk.col_w), rk.depth));
  items.forEach((it) => grow(it.x, it.y, it.w, it.h));
  room.style.width = Math.ceil(maxX + 300) + 'px'; room.style.height = Math.ceil(maxY + 240) + 'px';
  room.addEventListener('click', (e) => { if (editPlan && e.target === room && selRoom) { selRoom = null; renderRoom(); } });

  const place = (el, x, y, w, hh, rot) => Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px', transform: `rotate(${rot}deg)` });
  // pointer sürükleme yardımcısı
  const track = (el, e, onMove, onUp) => {
    e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); dragging = true;
    const move = (ev) => onMove(ev);
    const up = async (ev) => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); dragging = false; await onUp(ev); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  };
  const drag = (el, obj, save) => el.addEventListener('pointerdown', (e) => {
    if (!editPlan || e.button !== 0) return;
    const p0 = { x: obj.x, y: obj.y }, sx = e.clientX, sy = e.clientY; let moved = false;
    track(el, e, (ev) => {
      moved = true;
      obj.x = clampX(obj, snap(p0.x + ev.clientX - sx)); obj.y = clampY(obj, snap(p0.y + ev.clientY - sy));
      el.style.left = obj.x + 'px'; el.style.top = obj.y + 'px';
    }, async () => { if (moved) { el.dataset.moved = '1'; setTimeout(() => delete el.dataset.moved, 0); await save({ x: obj.x, y: obj.y }); } });
  });
  // seçili nesneye: döndürme düğmesi (+ yazı etiketi)
  const rotKnob = (el, obj, wh, save) => {
    const tag = h('span', { class: 'ptag', hidden: true });
    const k = h('div', { class: 'prot', title: 'Sürükleyerek döndürün (5° adım, Shift: serbest)' });
    k.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      track(k, e, (ev) => {
        const a = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI + 90;
        obj.rot = norm360(ev.shiftKey ? a : Math.round(a / 5) * 5);
        el.style.transform = `rotate(${obj.rot}deg)`; tag.hidden = false; tag.textContent = obj.rot + '°';
      }, async () => { el.dataset.moved = '1'; setTimeout(() => delete el.dataset.moved, 0); await save({ rot: obj.rot }); load(); });
    });
    el.append(k, tag);
    return tag;
  };
  // seçili nesneye: kenar ve köşe tutamaçları (nesnenin kendi eksenlerinde, döndürülmüşken de doğru çalışır)
  const resizeHandles = (el, it, tag) => {
    for (const [name, ax, ay] of HANDLES) {
      const hd = h('div', { class: 'ph ph-' + name, title: 'Sürükleyerek boyutlandırın' });
      hd.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const o = { x: it.x, y: it.y, w: it.w, h: it.h }, sx = e.clientX, sy = e.clientY;
        const a = it.rot * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
        const cx0 = o.x + o.w / 2, cy0 = o.y + o.h / 2;
        track(hd, e, (ev) => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy;
          const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos; // ekran -> nesne ekseni
          const w = ax ? Math.max(10, snap(o.w + ax * lx, 5)) : o.w;
          const hh = ay ? Math.max(10, snap(o.h + ay * ly, 5)) : o.h;
          const ox = ax * (w - o.w) / 2, oy = ay * (hh - o.h) / 2; // karşı kenar sabit kalsın
          const cx = cx0 + ox * cos - oy * sin, cy = cy0 + ox * sin + oy * cos;
          Object.assign(it, { w, h: hh, x: Math.round(cx - w / 2), y: Math.round(cy - hh / 2) });
          place(el, it.x, it.y, it.w, it.h, it.rot);
          tag.hidden = false; tag.textContent = `${it.w} × ${it.h} cm`;
        }, async () => { el.dataset.moved = '1'; setTimeout(() => delete el.dataset.moved, 0); await api('PUT', '/api/room-items/' + it.id, { x: it.x, y: it.y, w: it.w, h: it.h }); load(); });
      });
      el.append(hd);
    }
  };

  for (const rk of racks) {
    const W = sum(rk.col_w);
    const isSel = selRoom?.kind === 'rack' && selRoom.id === rk.id;
    const el = h('div', { class: 'pr' + (isSel ? ' sel' : ''), title: `${rk.name} rafı` });
    const segs = rk.col_w.map((w, c) => {
      const colCells = Array.from({ length: rk.nrows }, (_, r) => idx.grid.get(`${rk.id}:${r}:${c}`)).filter(Boolean);
      const rows = Array.from({ length: rk.nrows }, (_, r) => idx.row.get(`${rk.id}:${r}`)).filter(Boolean);
      const hl = [...colCells, ...rows].flatMap((cl) => (idx.placesOf.get(cl.id) || []).map((p) => p.id)).filter((id) => hits.has(id));
      return h('div', { class: 'pseg' + (hl.length ? ' hit' : ''), style: `width:${w}px`,
        onclick: (e) => { if (el.dataset.moved) return; e.stopPropagation(); if (editPlan) { selRoom = { kind: 'rack', id: rk.id }; renderRoom(); } else gotoPlace(hl[0], colCells[0]?.id); } },
      h('span', {}, `${rk.name}-${colNo(rk, c) * rk.nrows + 1}…${(colNo(rk, c) + 1) * rk.nrows}`), hl.length ? h('span', { class: 'phit' }, locCode(hl[0]) + (hl.length > 1 ? ` +${hl.length - 1}` : '')) : null);
    });
    const zoneHit = [idx.zone.get(`${rk.id}:top`), idx.zone.get(`${rk.id}:floor`), ...(idx.back.get(rk.id) || [])].some((c) => (idx.placesOf.get(c?.id) || []).some((p) => hits.has(p.id)));
    el.append(h('span', { class: 'pname' + (zoneHit ? ' hit' : '') }, rk.name), h('div', { class: 'psegs' }, segs), h('div', { class: 'pfront' }));
    place(el, rk.x, rk.y, W, rk.depth, rk.rot);
    const saveRack = (body) => api('PUT', '/api/racks/' + rk.id, body);
    if (editPlan) {
      el.addEventListener('click', () => { if (el.dataset.moved) return; selRoom = { kind: 'rack', id: rk.id }; renderRoom(); });
      drag(el, rk, saveRack);
      if (isSel) rotKnob(el, rk, null, saveRack);
    }
    room.append(el);
  }
  for (const it of items) {
    const fpl = idx.itemPlace.get(it.id);
    const n = fpl ? partsAt(fpl.id).length : 0;
    const isSel = selRoom?.kind === 'item' && selRoom.id === it.id;
    const el = h('div', { class: 'pi ' + it.kind + (fpl && hits.has(fpl.id) ? ' hit' : '') + (isSel ? ' sel' : ''), title: it.label || '',
      onclick: (e) => { e.stopPropagation(); if (el.dataset.moved) return; if (editPlan) { selRoom = { kind: 'item', id: it.id }; renderRoom(); } else if (fpl) showPlace(fpl.id); } },
    h('span', {}, it.label), n ? h('span', { class: 'sub' }, `${n} parça`) : null);
    place(el, it.x, it.y, it.w, it.h, it.rot);
    const saveItem = (body) => api('PUT', '/api/room-items/' + it.id, body);
    if (editPlan) {
      drag(el, it, saveItem);
      if (isSel) { const tag = rotKnob(el, it, null, saveItem); resizeHandles(el, it, tag); }
    }
    room.append(el);
  }

  if (wallDraw) setupWallDraw(room, items);

  const bar = h('div', { class: 'toolbar' }, seg, roomBar(), editBtn);
  if (editPlan) {
    bar.append(btn(wallDraw ? 'Çizimi bitir' : 'Duvar çiz', () => {
      wallDraw = wallDraw ? null : { T: Math.min(60, Math.max(10, +store.get('wallT', 15) || 15)), last: null };
      selRoom = null; renderRoom();
    }, wallDraw ? 'primary small' : 'ghost small', 'pen', 'Duvarları noktadan noktaya çizin'));
    if (wallDraw) {
      bar.append(h('span', { class: 'hint' }, 'Kalınlık'),
        h('input', { type: 'number', min: 10, max: 60, step: 1, value: wallDraw.T, style: 'width:64px', onchange: (e) => { wallDraw.T = Math.min(60, Math.max(10, +e.target.value || 15)); store.set('wallT', wallDraw.T); } }),
        h('span', { class: 'unit' }, 'cm'),
        h('span', { class: 'hint' }, 'Tıkla: başlangıç · her tık: köşe · çift tık / sağ tık / Esc: zinciri bitir · Shift: serbest açı (yoksa 15° adım). Uçlar mevcut duvar uçlarına yapışır.'));
      root.replaceChildren(bar, h('div', { class: 'plan-wrap' }, room));
      return;
    }
    bar.append(...Object.entries(DECOR).map(([k, [lbl, w, hh]]) => btn(lbl, async () => {
      const r = await api('POST', '/api/room-items', { kind: k, label: k === 'wall' ? '' : lbl, x: 60, y: 60, w, h: hh, room_id: roomId });
      selRoom = { kind: 'item', id: r.id }; load();
    }, 'ghost small', 'plus')));
    const sel = selRoom && (selRoom.kind === 'rack' ? racks.find((r) => r.id === selRoom.id) : items.find((i) => i.id === selRoom.id));
    const angle = (obj, save) => h('input', { type: 'number', min: 0, max: 359, step: 1, value: obj.rot, style: 'width:68px', title: 'Açı (derece)', onchange: (e) => save({ rot: norm360(+e.target.value || 0) }).then(load) });
    if (sel) {
      const box = h('div', { class: 'selbar' });
      if (selRoom.kind === 'rack') {
        const save = (b) => api('PUT', '/api/racks/' + sel.id, b);
        box.append(h('b', {}, `${sel.name} rafı`), h('span', { class: 'hint' }, 'Açı'), angle(sel, save), h('span', { class: 'unit' }, '°'),
          btn('90°', () => save({ rot: sel.rot + 90 }).then(load), 'small', 'rotate', '90° döndür (R)'),
          btn('Kopyala', planCopy, 'small', 'copy', 'Kopyala (Ctrl+C)'), btn('Çoğalt', planDuplicate, 'small', 'layers', 'Kopyasını hemen ekle (Ctrl+D)'),
          btn('Sil', planDelete, 'danger small', 'trash', 'Sil (Delete)'));
      } else {
        const save = (b) => api('PUT', '/api/room-items/' + sel.id, b);
        const num = (k) => h('input', { type: 'number', min: 10, step: 5, value: sel[k], style: 'width:76px', onchange: (e) => save({ [k]: e.target.value }).then(load) });
        box.append(h('input', { value: sel.label, placeholder: 'Etiket', style: 'width:140px', onchange: (e) => save({ label: e.target.value }).then(load) }),
          h('span', { class: 'hint' }, 'Uzunluk'), num('w'), h('span', { class: 'hint' }, 'Kalınlık'), num('h'),
          h('span', { class: 'hint' }, 'Açı'), angle(sel, save), h('span', { class: 'unit' }, '°'),
          btn('90°', () => save({ rot: sel.rot + 90 }).then(load), 'small', 'rotate', '90° döndür (R)'),
          btn('Kopyala', planCopy, 'small', 'copy', 'Kopyala (Ctrl+C)'), btn('Çoğalt', planDuplicate, 'small', 'layers', 'Kopyasını hemen ekle (Ctrl+D)'),
          btn('Sil', planDelete, 'danger small', 'trash', 'Sil (Delete)'));
      }
      bar.append(box);
    } else bar.append(h('span', { class: 'hint' }, 'Nesneyi sürükleyerek taşıyın (1 kare = 20 cm). Seçince kenar/köşe tutamaçlarından boyutlandırın, üstteki yuvarlak düğmeden döndürün. Turuncu çizgi rafın ön yüzüdür.'));
    if (planClip) bar.append(btn(`Yapıştır: ${planClip.label}`, planPaste, 'ghost small', 'paste', 'Yapıştır (Ctrl+V). Başka depoya geçip de yapıştırabilirsiniz.'));
    bar.append(h('span', { class: 'hint keys' }, 'Kısayollar: Ctrl+C kopyala · Ctrl+V yapıştır · Ctrl+D çoğalt · R 90° · Ok tuşları 10 cm (Shift 1 cm) · Delete sil · Esc seçimi bırak'));
  } else bar.append(h('span', { class: 'hint' }, 'Rafa tıklayınca önden görünümü açılır.'));
  root.replaceChildren(bar, h('div', { class: 'plan-wrap' }, room));
}

// Plan üzerinde duvar çizimi: tıklanan noktalar arasına duvar parçası eklenir
function setupWallDraw(room, items) {
  const T = () => wallDraw.T;
  // mevcut duvarların uç noktaları (yapışma için)
  const ends = [];
  for (const it of items) {
    if (it.kind !== 'wall') continue;
    const a = it.rot * Math.PI / 180, half = Math.max(0, it.w - it.h) / 2, cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    ends.push({ x: cx - Math.cos(a) * half, y: cy - Math.sin(a) * half }, { x: cx + Math.cos(a) * half, y: cy + Math.sin(a) * half });
  }
  const near = (p) => ends.reduce((b, e) => { const d = Math.hypot(e.x - p.x, e.y - p.y); return d < 14 && (!b || d < b.d) ? { ...e, d } : b; }, null);
  const prev = h('div', { class: 'wall-prev', hidden: true });
  const len = h('span', { class: 'ptag wall-len', hidden: true });
  const dot = h('div', { class: 'wall-dot', hidden: true });
  room.append(prev, len, dot);
  const at = (ev) => { const r = room.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  // imleçten bir sonraki köşeyi hesapla
  const target = (ev) => {
    const p = at(ev), last = wallDraw.last, n = near(p);
    if (!last) return n ? { x: n.x, y: n.y, snap: true } : { x: snap(p.x), y: snap(p.y) };
    if (n && Math.hypot(n.x - last.x, n.y - last.y) > 5) return { x: n.x, y: n.y, snap: true };
    let a = Math.atan2(p.y - last.y, p.x - last.x);
    if (!ev.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    const L = Math.round(Math.hypot(p.x - last.x, p.y - last.y) / 5) * 5;
    return { x: Math.round(last.x + Math.cos(a) * L), y: Math.round(last.y + Math.sin(a) * L) };
  };
  const seg = (a, b) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y), w = L + T();
    return { L, w, x: Math.round((a.x + b.x) / 2 - w / 2), y: Math.round((a.y + b.y) / 2 - T() / 2), rot: norm360(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) };
  };
  room.addEventListener('pointermove', (ev) => {
    const p = target(ev);
    Object.assign(dot.style, { left: p.x + 'px', top: p.y + 'px' }); dot.hidden = false; dot.classList.toggle('snap', !!p.snap);
    const last = wallDraw?.last;
    if (!last) { prev.hidden = len.hidden = true; return; }
    const sg = seg(last, p);
    Object.assign(prev.style, { left: sg.x + 'px', top: sg.y + 'px', width: sg.w + 'px', height: T() + 'px', transform: `rotate(${sg.rot}deg)` });
    prev.hidden = false;
    len.hidden = false; len.textContent = (sg.L / 100).toFixed(2).replace('.', ',') + ' m';
    Object.assign(len.style, { left: (last.x + p.x) / 2 + 12 + 'px', top: (last.y + p.y) / 2 + 12 + 'px' });
  });
  room.addEventListener('pointerleave', () => { dot.hidden = true; });
  room.addEventListener('click', async (ev) => {
    if (!wallDraw || ev.button !== 0) return;
    const p = target(ev), last = wallDraw.last;
    if (!last) { wallDraw.last = { x: p.x, y: p.y }; return; }
    const sg = seg(last, p);
    if (sg.L < 10) return; // aynı noktaya ikinci tık (çift tık) – yok say
    wallDraw.last = { x: p.x, y: p.y };
    ends.push({ ...last }, { x: p.x, y: p.y });
    await api('POST', '/api/room-items', { kind: 'wall', label: '', x: sg.x, y: sg.y, w: sg.w, h: T(), rot: sg.rot, room_id: roomId });
    load();
  });
  const stop = (ev) => { ev.preventDefault(); if (wallDraw) wallDraw.last = null; prev.hidden = len.hidden = true; };
  room.addEventListener('dblclick', stop);
  room.addEventListener('contextmenu', stop);
}

// ---------- Parçalar (katalog) ----------
let searchStats = null, statsLoading = false;
let partFilter = '', partCat = '', partShow = 'placed', partModel = store.get('partModel', '');
const PART_LIMIT = 200;
function renderParts() {
  const root = $('#view-parts');
  if (!searchStats && !statsLoading) {
    statsLoading = true;
    api('GET', '/api/search-stats').then((r) => { searchStats = new Map(r.map((x) => [x.part_id, x])); }).catch(() => {}).finally(() => { statsLoading = false; if (view === 'parts' && searchStats) renderParts(); });
  }
  const placedAny = (p) => groupOf(p.id).some((x) => placesOfPart(x).length);
  const missing = searchStats ? S.parts.filter((p) => searchStats.has(p.id) && !placedAny(p)) : [];
  const missMode = partShow === 'missing';
  let list = partFilter.trim() ? matchParts(partFilter) : S.parts;
  if (partCat) list = list.filter((p) => p.category === partCat);
  if (partShow === 'placed') list = list.filter((p) => idx.locsOf.has(p.id));
  if (missMode) list = list.filter((p) => searchStats?.has(p.id) && !placedAny(p));
  if (partModel && idx.models.some(([k]) => k === partModel)) list = list.filter((p) => p._mk.has(partModel));
  // resmi olan parçalar önce; aranan PN'in tam eşleşmesi yine en üstte
  const nq = norm(oldPn(partFilter));
  const exact = (p) => (nq && (p._pn === nq || p._al.includes(nq)) ? 0 : 1);
  if (missMode) list = list.slice().sort((a, b) => searchStats.get(b.id).n - searchStats.get(a.id).n || searchStats.get(b.id).last.localeCompare(searchStats.get(a.id).last));
  else list = list.map((p, i) => [p, i]).sort((a, b) => exact(a[0]) - exact(b[0]) || (a[0].img ? 0 : 1) - (b[0].img ? 0 : 1) || a[1] - b[1]).map((x) => x[0]);
  const shown = list.slice(0, PART_LIMIT);
  const refocus = () => { const el = $('#view-parts .filter'); el.focus(); el.setSelectionRange(999, 999); };
  const filter = h('input', { class: 'filter', placeholder: 'PN, ad, model veya teknisyen PN’i…', value: partFilter, oninput: (e) => { partFilter = e.target.value; renderParts(); refocus(); } });
  const cats = [...new Set(S.parts.map((p) => p.category).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr'));
  const catSel = h('select', { onchange: (e) => { partCat = e.target.value; renderParts(); } }, h('option', { value: '' }, 'Tüm kategoriler'), cats.map((c) => h('option', { value: c, selected: c === partCat }, c)));
  const modelSel = h('select', { title: 'Uyumlu model', style: 'max-width:240px', onchange: (e) => { partModel = e.target.value; store.set('partModel', partModel); renderParts(); } },
    h('option', { value: '' }, 'Tüm modeller'), idx.models.map(([k, m]) => h('option', { value: k, selected: k === partModel }, `${m.label} (${m.n})`)));
  const showSel = h('select', { title: 'Gösterilecek parçalar', onchange: (e) => { partShow = e.target.value; searchStats = null; renderParts(); } },
    [['placed', 'Depoda yeri olanlar'], ['', 'Bütün katalog'], ['missing', `Aranan ama yeri girilmemiş${searchStats ? ` (${missing.length})` : ''}`]].map(([v, t]) => h('option', { value: v, selected: v === partShow }, t)));
  const file = h('input', { type: 'file', accept: '.csv,.txt', hidden: true, onchange: importCsv });
  root.replaceChildren(
    h('div', { class: 'toolbar' }, filter, showSel, modelSel, catSel, h('span', { class: 'grow' }),
      btn('Yeni parça', () => editPart(), 'ghost', 'plus'),
      btn('CSV içe aktar', () => file.click(), 'ghost'), file,
      btn('CSV dışa aktar', exportCsv, 'ghost', 'download'),
      btn('Katalog paketleri', catalogSheet, 'ghost', 'upload', 'Yeni model parça bilgilerini ve resimlerini programa ekleyin')),
    h('div', { class: 'count' }, `${list.length.toLocaleString('tr')} parça` + (list.length > shown.length ? ` · ilk ${shown.length} gösteriliyor, aramayla daraltın` : '')
      + (missMode ? ' · aramada seçilmiş ama depoda (ve alternatiflerinde) yeri olmayan parçalar, en çok arananlar üstte. "Yer ver" ile yerini girin.' : '')),
    missMode && !searchStats ? h('div', { class: 'empty' }, 'Yükleniyor…') :
    shown.length ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['', 'PN', 'Ad', 'Kategori', missMode ? 'Arandı' : 'Depodaki yeri', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, shown.map((p) => {
        const w = whereIs(p.id);
        return h('tr', {},
          h('td', { class: 'td-img' }, thumb(p, 36)),
          h('td', {}, h('button', { class: 'linkbtn pn', onclick: () => showPart(p.id) }, p.pn), groupOf(p.id).length > 1 ? h('span', { class: 'badge', title: 'Alternatif PN grubu' }, `${groupOf(p.id).length - 1} alt.`) : null),
          h('td', { class: 'td-name' }, p.name),
          h('td', { class: 'muted' }, p.category),
          missMode ? h('td', { class: 'muted', style: 'white-space:nowrap' }, `${searchStats.get(p.id).n} kez · ${new Date(searchStats.get(p.id).last).toLocaleDateString('tr')}`)
          : h('td', {}, w.own.map((l) => h('button', { class: 'chip', onclick: () => gotoPlace(l) }, locCode(l))),
            !w.own.length && w.alt.length ? h('button', { class: 'chip alt', title: `Alternatif ${w.alt[0].part.pn}`, onclick: () => gotoPlace(w.alt[0].place) }, icon('link'), locCode(w.alt[0].place)) : null),
          h('td', { class: 'td-act' }, missMode ? h('div', { class: 'row', style: 'flex-wrap:nowrap;gap:4px' },
            btn('Yer ver', () => addPartTo(p, () => { switchView('parts'); }), 'small', 'plus'),
            btn('', async () => { await api('DELETE', '/api/search-log/' + p.id); searchStats = null; renderParts(); }, 'icon ghost small', 'x', 'Listeden kaldır'))
            : btn('Bul', () => gotoPart(p), 'ghost small')));
      }))) : h('div', { class: 'empty' }, missMode ? 'Aranıp da yeri girilmemiş parça yok.' : 'Depoda yeri olan parçalar arasında yok.',
      partShow === 'placed' && partFilter.trim() && matchParts(partFilter).length ? h('div', { style: 'margin-top:10px' }, btn(`Bütün katalogda ${matchParts(partFilter).length} sonuç var — göster`, () => { partShow = ''; renderParts(); }, 'small')) : null));
}
async function importCatalog(ask = true) {
  if (ask && !confirm('Tüm katalog paketleri içe aktarılsın mı?\n\nMevcut parçalarınızın adları ve depodaki yerleri korunur; yeni parçalar eklenir; resim, kategori, alternatif ve uyumlu cihaz bilgileri güncellenir.')) return;
  toast('Katalog aktarılıyor, lütfen bekleyin…');
  const r = await api('POST', '/api/catalog/import');
  toast(`Katalog aktarıldı: ${r.added} yeni, ${r.updated} güncellendi, ${r.machines} cihaz` + (r.skipped ? `, ${r.skipped} atlandı` : ''));
  await load();
}

// Katalog paketleri: yeni model çıktığında parça bilgisi + resimler programdan eklenir
async function catalogSheet() {
  const pk = await api('GET', '/api/catalog/packages');
  const name = h('input', { placeholder: 'boş bırakılırsa klasör adı', maxlength: 60, style: 'flex:1' });
  const status = h('div', { class: 'fhint' });
  const bar = h('div', { class: 'progress', hidden: true }, h('i'));
  const dir = h('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: (e) => upload([...e.target.files]) });
  let busy = false;
  async function upload(files) {
    if (busy || !files.length) return;
    const pathOf = (f) => (f.webkitRelativePath || f.name).replace(/\\/g, '/');
    const dataF = files.filter((f) => /(^|\/)roborock_data\.json$/i.test(pathOf(f))).sort((a, b) => pathOf(a).length - pathOf(b).length)[0];
    if (!dataF) return toast('Seçilen klasörde roborock_data.json bulunamadı', true);
    try { const d = JSON.parse(await dataF.text()); if (!Array.isArray(d.materials)) throw 0; } catch { return toast('roborock_data.json okunamadı veya "materials" listesi yok', true); }
    const base = pathOf(dataF).slice(0, -'roborock_data.json'.length);
    const rel = (f) => (pathOf(f).startsWith(base) ? pathOf(f).slice(base.length) : null);
    let pkg = (name.value.trim() || base.replace(/\/$/, '').split('/').pop() || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
    if (!pkg || pkg.toLowerCase() === 'export') pkg = 'paket-' + new Date().toISOString().slice(0, 10);
    if (pk.some((p) => p.name === pkg) && !confirm(`"${pkg}" paketi zaten var. Üzerine yazılsın mı?`)) return;
    const imgs = files.filter((f) => { const r = rel(f); return r && (r === 'SCHEMA.md' || /^images\/.+\.(jpe?g|png|webp|gif)$/i.test(r)); });
    const total = imgs.length + 1;
    let done = 0, fail = 0;
    const send = async (f) => {
      try { const r = await fetch(`/api/catalog/upload?pkg=${encodeURIComponent(pkg)}&path=${encodeURIComponent(rel(f))}`, { method: 'POST', body: f }); if (!r.ok) fail++; } catch { fail++; }
      done++; status.textContent = `${done.toLocaleString('tr')} / ${total.toLocaleString('tr')} dosya yüklendi`; bar.firstChild.style.width = (done / total) * 100 + '%';
    };
    busy = true; bar.hidden = false; dragging = true; // yükleme sürerken ekran yenilenmesin
    try {
      const queue = imgs.slice();
      await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await send(queue.shift()); }));
      await send(dataF); // veri dosyası en son: yarım paket içe aktarılmasın
    } finally { busy = false; dragging = false; }
    if (fail) { toast(`${fail} dosya yüklenemedi; klasörü tekrar seçip deneyin`, true); return catalogSheet(); }
    toast(`"${pkg}" paketi yüklendi (${imgs.length.toLocaleString('tr')} resim)`);
    if (confirm(`"${pkg}" paketi yüklendi. Şimdi kataloğa aktarılsın mı?\n(Yerleriniz korunur.)`)) await importCatalog(false);
    catalogSheet();
  }
  const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('tr') : '');
  openSheet(h('div', {}, sheetHead('Katalog paketleri', 'Parçalar'),
    h('p', { class: 'lead' }, 'Yeni bir model çıktığında parça bilgileri ve resimleri bir "katalog paketi" olarak eklenir; bunun için kimseye ihtiyacınız yok.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Paketi hazırlayın: mevcut ', h('code', {}, 'export'), ' klasörüyle aynı biçimde, içinde ', h('code', {}, 'roborock_data.json'), ' ve ', h('code', {}, 'images/'), ' klasörü olan bir klasör.'),
      h('li', {}, '"Klasör seç ve yükle" ile o klasörü seçin. Dosyalar sunucuda ', h('code', {}, 'katalog/<paket adı>/'), ' altına kopyalanır.'),
      h('li', {}, '"Kataloğa aktar" deyin. Tüm paketler birleştirilir: yeni parçalar eklenir, var olanların resim, kategori, alternatif ve uyumlu cihaz bilgisi güncellenir. Depodaki yerler ve adlar değişmez.')),
    h('h4', {}, 'Yüklü paketler'),
    pk.length ? h('table', { class: 'pkgs' }, h('thead', {}, h('tr', {}, ['Paket', 'Parça', 'Cihaz', 'Tarih'].map((t) => h('th', {}, t)))),
      h('tbody', {}, pk.map((p) => h('tr', {}, h('td', {}, h('b', {}, p.name)), p.error ? h('td', { colspan: 3, class: 'muted' }, p.error)
        : [h('td', {}, (p.materials || 0).toLocaleString('tr')), h('td', {}, (p.machines || 0).toLocaleString('tr')), h('td', { class: 'muted' }, fmt(p.updated))]))))
      : h('div', { class: 'fhint', style: 'margin-bottom:16px' }, 'Henüz paket yok.'),
    field('Yeni paketin adı', h('div', { class: 'row' }, name, btn('Klasör seç ve yükle', () => dir.click(), 'primary', 'upload'), dir)),
    bar, status,
    h('div', { class: 'actions' }, btn('Kataloğa aktar', () => importCatalog(true), '', 'download'), )), catalogSheet);
}
// küçük: listede küçük kopya yeter (yalnız bulut sürümünde ayrı dosyadır)
const imgUrl = (rel, kucuk) => window.TD_BULUT?.resim(rel, kucuk) ?? '/img/' + rel.split('/').map(encodeURIComponent).join('/');
function thumb(p, size = 44) {
  return p && p.img ? h('img', { class: 'thumb', src: imgUrl(p.img, true), loading: 'lazy', decoding: 'async', alt: '', style: `width:${size}px;height:${size}px`, onerror: (e) => (e.target.style.visibility = 'hidden') })
    : h('div', { class: 'thumb none', style: `width:${size}px;height:${size}px` });
}

// PN parçalı giriş kutusu (örn. 9 . 01 . 4980)
function pnInput(initial) {
  const fmt = S.pnFormat || [1, 2, 4];
  const inputs = fmt.map((n) => h('input', { inputmode: 'numeric', maxlength: n, size: n, style: `width:${n * 13 + 14}px`, placeholder: '0'.repeat(n) }));
  const box = h('div', { class: 'pnbox' });
  inputs.forEach((inp, i) => { if (i) box.append(h('span', { class: 'dot' }, '.')); box.append(inp); });
  const digits = (s) => s.replace(/\D/g, '');
  const fill = (text, from = 0) => { let d = digits(from ? text : oldPn(text)); for (let i = from; i < inputs.length && d; i++) { inputs[i].value = d.slice(0, fmt[i]); d = d.slice(fmt[i]); } };
  inputs.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      inp.value = digits(inp.value);
      if (inp.value.length > fmt[i]) { const rest = inp.value.slice(fmt[i]); inp.value = inp.value.slice(0, fmt[i]); fill(rest, i + 1); }
      if (inp.value.length >= fmt[i]) inputs[i + 1]?.focus();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !inp.value && i) inputs[i - 1].focus();
      if ((e.key === '.' || e.key === ',') && i < inputs.length - 1) { e.preventDefault(); inputs[i + 1].focus(); }
    });
    inp.addEventListener('paste', (e) => { e.preventDefault(); inputs.forEach((x) => (x.value = '')); fill((e.clipboardData || window.clipboardData).getData('text'), 0); });
    inp.addEventListener('focus', () => inp.select());
  });
  if (initial) fill(initial, 0);
  return { el: box, value: () => inputs.map((x) => x.value).join('.'), complete: () => inputs.every((x, i) => x.value.length === fmt[i]) };
}
const pnHint = () => (S.pnFormat || [1, 2, 4]).map((n) => '0'.repeat(n)).join('.');

function editPart(p) {
  const f = {
    pn: pnInput(p?.pn || ''), name: h('input', { value: p?.name || '' }),
    models: h('input', { value: p?.models || '', placeholder: 'örn. S7, Q Revo' }),
    note: h('textarea', { rows: 2 }, p?.note || ''),
  };
  const save = async () => {
    if (!f.pn.complete()) return toast(`PN ${pnHint()} biçiminde eksiksiz girilmeli`, true);
    const body = { pn: f.pn.value(), name: f.name.value, models: f.models.value, note: f.note.value };
    await (p ? api('PUT', '/api/parts/' + p.id, body) : api('POST', '/api/parts', body));
    closeModal(); load();
  };
  openSheet(h('div', {}, sheetHead(p ? p.pn : 'Yeni parça', p ? 'Parçayı düzenle' : 'Katalog'),
    field(`PN (${pnHint()})`, f.pn.el), field('Parça adı', f.name), field('Uyumlu modeller', f.models), field('Not', f.note),
    h('div', { class: 'actions' }, btn('Kaydet', save, 'primary'),
      h('span', { class: 'grow' }),
      p ? btn('Sil', async () => { if (confirm(`${p.pn} katalogdan ve tüm yerlerden silinsin mi?`)) { await api('DELETE', '/api/parts/' + p.id); closeModal(); load(); } }, 'danger', 'trash') : null)));
}

// Parça detayı: resimler, yerler, alternatif PN'ler, uyumlu cihazlar
async function showPart(id) {
  const d = await api('GET', `/api/parts/${id}/detail`);
  const p = idx.part.get(id);
  const info = d.info || {};
  const big = h('img', { class: 'bigimg', src: d.images[0] ? imgUrl(d.images[0]) : '', alt: '', hidden: !d.images.length });
  const gallery = d.images.length > 1 ? h('div', { class: 'gallery' }, d.images.map((src) => h('img', { src: imgUrl(src, true), loading: 'lazy', onclick: () => (big.src = imgUrl(src)) }))) : null;
  const dim = (o) => (o && (o.length || o.width || o.height) ? `${o.length ?? '?'} × ${o.width ?? '?'} × ${o.height ?? '?'} mm` : null);
  const yes = (v) => (v === true ? 'Evet' : v === false ? 'Hayır' : null);
  const facts = [['Kategori', d.category], ['Ölçü', dim(info.dimensions_mm)], ['Ağırlık', info.weight_kg ? info.weight_kg + ' kg' : null],
    ['Malzeme', info.material_tr], ['Elektrikli', yes(info.is_electrical)], ['Mıknatıslı', yes(info.is_magnetic)], ['İngilizce ad', d.name_en], ['Not', d.note]]
    .filter(([, v]) => v != null && v !== '');
  const w = whereIs(id);
  const group = groupOf(id).filter((x) => x !== id).map((x) => idx.part.get(x)).filter(Boolean);
  const aliases = idx.aliasesOf.get(id) || [];
  const aliasIn = h('input', { placeholder: 'Teknisyenin getirdiği PN, örn. 9.01.1234', style: 'flex:1' });
  const addAlias = async () => {
    if (!aliasIn.value.trim()) return;
    const r = await api('POST', `/api/parts/${id}/aliases`, { alias: aliasIn.value });
    toast(`${r.alias} artık ${d.pn} ile eşleşiyor`); await load(); showPart(id);
  };
  aliasIn.addEventListener('keydown', (e) => e.key === 'Enter' && addAlias());
  let mFilter = '';
  const mBox = h('div', { class: 'machines' });
  const drawM = () => {
    const f = norm(mFilter);
    const ms = d.machines.filter((m) => !f || norm(m.name + m.sn + m.code).includes(f));
    mBox.replaceChildren(...ms.slice(0, 300).map((m) => h('span', { class: 'tag', title: m.title || '' }, m.name || m.code)), ms.length > 300 ? h('span', { class: 'fhint' }, `+${ms.length - 300} daha`) : '');
  };
  drawM();
  openModal(h('div', {},
    sheetHead(d.pn, d.category || 'Parça', btn('Depoda bul', () => gotoPart(p), 'primary small', 'pin'), btn('Düzenle', () => editPart(p), 'ghost small')),
    h('p', { class: 'lead' }, d.name),
    h('div', { class: 'partdetail' },
      h('div', { class: 'pd-img' }, big, gallery, d.images.length ? null : h('div', { class: 'empty' }, 'Resim yok')),
      h('div', {},
        h('div', { class: 'pd-sec' }, h('h4', {}, 'Depodaki yeri'),
          w.own.length ? h('ul', { class: 'plist compact' }, w.own.map((l) => h('li', {},
            h('button', { class: 'chip', onclick: () => gotoPlace(l) }, icon('pin'), locCode(l)), h('span', { class: 'grow' }),
            btn('Taşı', () => moveParts(l, [id]), 'ghost small', 'move'))))
            : h('div', { class: 'fhint' }, w.alt.length ? 'Bu PN depoda yok; aşağıdaki alternatifi kullanın.' : 'Girilmemiş'),
          h('div', { style: 'margin-top:6px' }, btn(w.own.length ? 'Başka yere de ekle' : 'Yer ver', () => addPartTo(p, () => showPart(id)), 'small', 'plus'))),
        h('table', { class: 'facts' }, h('tbody', {}, facts.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, String(v)))))))),
    h('div', { class: 'pd-sec' },
      h('h4', {}, 'Alternatif PN’ler', h('span', { class: 'fhint' }, ' — aranınca bu gruptaki parçanın yeri gösterilir')),
      group.length ? h('ul', { class: 'plist compact' }, group.map((g) => {
        const gl = placesOfPart(g.id);
        return h('li', {}, thumb(g, 32), h('div', { class: 'grow' }, h('button', { class: 'linkbtn pn', onclick: () => showPart(g.id) }, g.pn), h('div', { class: 'sub' }, g.name)),
          gl.length ? h('button', { class: 'chip', onclick: () => gotoPlace(gl[0]) }, icon('pin'), locCode(gl[0])) : h('span', { class: 'fhint' }, 'depoda yok'));
      })) : null,
      aliases.length ? h('div', { class: 'chips', style: 'margin:8px 0' }, aliases.map((a) => h('span', { class: 'tag alias' }, a.alias,
        h('button', { class: 'tag-x', title: 'Kaldır', onclick: async () => { await api('DELETE', '/api/aliases/' + a.id); await load(); showPart(id); } }, '×')))) : null,
      !group.length && !aliases.length ? h('div', { class: 'fhint' }, 'Katalogda alternatif yok.') : null,
      h('div', { class: 'row', style: 'margin-top:8px' }, aliasIn, btn('Ekle', addAlias, 'small', 'link'))),
    h('div', { class: 'pd-sec' }, h('h4', {}, `Uyumlu cihazlar (${d.machines.length})`),
      d.machines.length > 12 ? h('input', { class: 'filter', placeholder: 'Cihaz ara (örn. S8, Q Revo)…', oninput: (e) => { mFilter = e.target.value; drawM(); } }) : null,
      d.machines.length ? mBox : h('div', { class: 'fhint' }, d.models || 'Bilgi yok'))), null, 'sheet wide');
}

// CSV içe/dışa aktarma (PN; Ad; Modeller; Not)
function parseCsv(text) {
  const first = text.split(/\r?\n/)[0] || '';
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', qt = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (qt) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else qt = false; } else cur += c; }
    else if (c === '"') qt = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
async function importCsv(e) {
  const file = e.target.files[0]; if (!file) return;
  const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
  const head = rows.shift().map(norm);
  const col = (...names) => head.findIndex((x) => names.includes(x));
  const c = { pn: col('pn', 'partno', 'parcano'), name: col('ad', 'adi', 'name', 'parcaadi', 'isim'), models: col('model', 'modeller', 'models', 'uyumlumodeller'), note: col('not', 'note', 'aciklama') };
  if (c.pn < 0) return toast('CSV\'de "PN" başlıklı sütun bulunamadı', true);
  const get = (r, i) => (i >= 0 ? r[i] || '' : '');
  const out = await api('POST', '/api/parts/import', { rows: rows.map((r) => ({ pn: get(r, c.pn), name: get(r, c.name), models: get(r, c.models), note: get(r, c.note) })) });
  toast(`${out.added} eklendi, ${out.updated} güncellendi` + (out.skipped ? `, ${out.skipped} satır atlandı (PN biçimi hatalı)` : ''), !!out.skipped); load();
}
function exportCsv() {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const placed = S.parts.filter((p) => idx.locsOf.has(p.id));
  const lines = [['PN', 'Ad', 'Kategori', 'Yer', 'Not'].join(';')].concat(placed.map((p) => [p.pn, p.name, p.category, placesOfPart(p.id).map(locCode).join(' | '), p.note].map(esc).join(';')));
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'depo-yerleri.csv' }); a.click();
  toast(`Depoda yeri olan ${placed.length} parça dışa aktarıldı`);
}

// ---------- Sade (telefon) görünümü ----------
// Telefonda otomatik açılır: büyük arama kutusu, sonuç listesi; parçaya dokununca büyük yer kodu + raf çizimi.
// Düzenleme araçları gizli: ana ekrandaki TD logosuna 2 saniye basılı tutunca açılır / kapanır.
const urlUi = new URLSearchParams(location.search);
if (urlUi.has('sade')) store.set('ui', 'sade'); else if (urlUi.has('tam')) store.set('ui', 'tam');
let mobile = (store.get('ui', null) || (matchMedia('(max-width: 760px)').matches ? 'sade' : 'tam')) === 'sade';
let mq = '', mPart = null, mFlown = null, m3d = false; // mPart: parça id'si veya karışık bölme için { place }
let mEdit = store.get('mEdit', false);
function setUi(m) {
  mobile = m; store.set('ui', m ? 'sade' : 'tam');
  document.body.classList.toggle('mobile', mobile);
  $('#view-mobile').hidden = !mobile;
  if (!mobile) { mPart = null; for (const n of VIEWS) $('#view-' + n).hidden = n !== view; }
  window.scrollTo(0, 0);
  render();
  renderAnswer();
  if (!mobile) window.Room3D?.reset(); // telefon görünümünde çekmeceye yaklaşılmıştı; depoyu ortala
}

// Rafın önden küçük çizimi: bulunan göz turuncu. onPick verilirse gözlere dokunulabilir (yer seçme).
function miniRack(rk, cell, onPick) {
  const part = (cls, c, style, text) => h(onPick ? 'button' : 'div', { class: cls + (c && cell && c.id === cell.id ? ' hit' : ''), style, type: onPick ? 'button' : null, onclick: onPick && c ? () => onPick(c) : null }, text);
  const grid = h('div', { class: 'mrack-grid', style: `grid-template-columns:${rk.col_w.map((w) => w + 'fr').join(' ')};grid-template-rows:${rk.row_h.map((x) => x + 'fr').join(' ')}` });
  for (let r = 0; r < rk.nrows; r++) {
    const row = idx.row.get(`${rk.id}:${r}`);
    if (row) { grid.append(part('mrack-c mix', row, `grid-row:${r + 1};grid-column:1 / -1`, row.note || 'karışık')); continue; }
    for (let c = 0; c < rk.ncols; c++) {
      const cl = idx.grid.get(`${rk.id}:${r}:${c}`);
      grid.append(part('mrack-c' + (cl?.kind === 'mixed' ? ' mix' : ''), cl, `grid-row:${r + 1};grid-column:${c + 1}`, String(colNo(rk, c) * rk.nrows + r + 1)));
    }
  }
  return h('div', { class: 'mrack' + (onPick ? ' picker' : '') },
    part('mrack-zone', idx.zone.get(`${rk.id}:top`), null, onPick ? 'raf üstü' : 'üst'),
    grid,
    part('mrack-zone', idx.zone.get(`${rk.id}:floor`), null, onPick ? 'raf dibi' : 'dip'),
    idx.back.has(rk.id) ? h('div', { class: 'mrack-back' }, idx.back.get(rk.id).map((c) => part('mrack-zone', c, null, 'arka ' + rowName(c.r, rk.nrows).replace(' sıra', '')))) : null,
    h('div', { class: 'mcap' }, `${rk.name} rafı (önden)`));
}
// Gözün içi: çekmece/kutu dizilimi, bulunan çekmece turuncu
function miniCell(cell, pl, onPick) {
  if (isSingle(cell.kind)) return null;
  const places = idx.placesOf.get(cell.id) || [];
  const rows = cellRows(cell).map(({ n, r, kind }) => h('div', { class: 'mcell-row' }, Array.from({ length: n }, (_, c) => {
    const x = places.find((q) => q.r === r && q.c === c);
    return h(onPick ? 'button' : 'div', { class: 'mcell-c ' + kind + (pl && r === pl.r && c === pl.c ? ' hit' : '') + (onPick && x && partsAt(x.id).length ? ' full' : ''), type: onPick ? 'button' : null, onclick: onPick && x ? () => onPick(x) : null },
      kind === 'drawer' ? rowLetter(r) + (c + 1) : String(c + 1));
  })));
  return h('div', { class: 'mcell' + (onPick ? ' picker' : '') }, h('div', { class: 'mcell-box', style: `height:${Math.max(130, rows.length * (onPick ? 46 : 24))}px` }, rows), h('div', { class: 'mcap' }, `${cellCode(cell)} içi`));
}
// Yer kartı: büyük yer kodu + raf ve göz çizimi
function locCard(placeId, note, actions) {
  const pl = idx.place.get(placeId);
  const cell = pl?.cell_id ? idx.cell.get(pl.cell_id) : null, rk = cell ? idx.rack.get(cell.rack_id) : null;
  const room = S.rooms.length > 1 && !inMain(placeId) ? idx.room.get(roomOfPlace(placeId))?.name : null;
  return h('div', { class: 'mloc' },
    note ? h('div', { class: 'mloc-note' }, note) : null,
    h('div', { class: 'mloc-code' }, icon('pin'), locCode(placeId)),
    room ? h('div', { class: 'mloc-room' }, room) : null,
    cell?.kind === 'mixed' ? h('div', { class: 'mloc-mix' }, (cell.note ? cell.note + ' · ' : '') + 'karışık bölme, gözle bakın') : null,
    rk ? h('div', { class: 'mloc-maps' }, miniRack(rk, cell), miniCell(cell, pl)) : h('div', { class: 'mloc-mix' }, 'Yerdeki işaretli alanda'),
    actions || null);
}

// Telefonda yer seçme: raf → göz → çekmece
function mPickPlace(title, onPick) {
  const done = (id) => { closeModal(); onPick(id); };
  const stepRack = () => openSheet(h('div', {}, sheetHead(title, 'Hangi raf?'),
    S.rooms.map((room) => [S.rooms.length > 1 ? h('div', { class: 'mhead' }, room.name) : null,
      h('div', { class: 'mracks' }, S.racks.filter((r) => r.room_id === room.id).map((r) => h('button', { type: 'button', class: 'rtab', onclick: () => stepCell(r) }, r.name))),
      S.roomItems.filter((i) => i.room_id === room.id && idx.itemPlace.has(i.id)).map((i) => btn(i.label || 'Alan', () => done(idx.itemPlace.get(i.id).id), 'mbig', 'pin'))])));
  const stepCell = (rk) => openSheet(h('div', {}, sheetHead(`${rk.name} rafı`, 'Hangi göz?', btn('Geri', stepRack, 'ghost small')), miniRack(rk, null, (cell) => {
    const pls = idx.placesOf.get(cell.id) || [];
    if (pls.length === 1) return done(pls[0].id);
    openSheet(h('div', {}, sheetHead(cellCode(cell), 'Hangi çekmece?', btn('Geri', () => stepCell(rk), 'ghost small')), miniCell(cell, null, (x) => done(x.id))));
  })));
  stepRack();
}
const mMove = (p, from) => mPickPlace(`${p.pn} nereye?`, async (to) => {
  if (to === from) return toast('Aynı yer seçildi', true);
  await api('POST', `/api/places/${from}/move`, { to, part_ids: [p.id] });
  await load(); toast(`Taşındı: ${locCode(to)}`);
});
const mAdd = (p) => mPickPlace(`${p.pn} nereye?`, async (to) => {
  await api('POST', `/api/places/${to}/parts`, { part_id: p.id });
  await load(); toast(`${p.pn} → ${locCode(to)}`);
});

function mRow(p) {
  const w = whereIs(p.id);
  const first = w.own[0] ?? w.alt[0]?.place;
  const owner = w.own.length ? p.id : w.alt[0]?.part.id;
  return h('button', { type: 'button', class: 'mres', onclick: () => openMPart(p) }, thumb(p, 52),
    h('div', { class: 'mres-main' },
      h('div', { class: 'mres-title' }, p.name),
      h('div', { class: 'mres-pn' }, p.pn),
      first != null ? h('div', { class: 'mres-where' + (w.own.length ? '' : ' alt') }, icon(w.own.length ? 'pin' : 'link'), (w.own.length ? '' : 'Alternatif: ') + whereText(first, owner) + (w.own.length > 1 ? `  +${w.own.length - 1} yer` : ''))
        : h('div', { class: 'mres-where none' }, 'Rafta yok · dokunup benzerine bakın')));
}
const mAreaRow = (a) => h('button', { type: 'button', class: 'mres', onclick: () => openM({ place: a.place }) },
  h('div', { class: 'thumb area', style: 'width:52px;height:52px' }, icon('box')),
  h('div', { class: 'mres-main' }, h('div', { class: 'mres-title' }, a.title), h('div', { class: 'mres-pn' }, a.sub),
    h('div', { class: 'mres-where' }, icon('pin'), locCode(a.place))));
const mModelRow = (m) => h('button', { type: 'button', class: 'mres model', onclick: () => openMDevice(m) },
  h('div', { class: 'thumb area', style: 'width:52px;height:52px' }, icon('layers')),
  h('div', { class: 'mres-main' }, h('div', { class: 'mres-title' }, m.label + (m.text ? ` · "${m.text}"` : '')), h('div', { class: 'mres-pn' }, 'Modelin parçaları'),
    h('div', { class: 'mres-where' }, icon('pin'), m.n ? `Rafta ${m.n} parça, resimleriyle göster` : `Rafta yok · katalogda ${m.all} parça`)));
const openMDevice = (m) => openM({ model: m.key, cat: '', text: m.text || '', shelf: m.n === 0 ? false : store.get('mShelf', false) });
function mList() {
  const box = $('#mlist'); if (!box) return;
  if (!mq.trim()) {
    const rec = store.get('recent', []).map((id) => idx.part.get(id)).filter(Boolean);
    box.replaceChildren(...(rec.length ? [h('div', { class: 'mhead' }, icon('clock'), 'Son aramalar'), ...rec.map(mRow)]
      : [h('div', { class: 'mempty' }, 'Parça adı, PN veya model yazın. Örn: q8 max anakart, ana fırça, 4980')]));
    const gone = missingEntries().length;
    if (gone) box.append(h('button', { type: 'button', class: 'btn mbig', onclick: showMissing }, `Yerinde bulunamayanlar (${gone})`));
    return;
  }
  const models = modelSuggestions(mq), areas = matchAreas(mq), list = matchParts(mq);
  box.replaceChildren(...models.map(mModelRow), ...areas.map(mAreaRow), ...list.slice(0, 40).map(mRow));
  if (!models.length && !areas.length && !list.length) box.append(h('div', { class: 'mempty' }, 'Eşleşen parça yok'));
  if (list.length > 40) box.append(h('div', { class: 'mempty' }, `İlk 40 sonuç gösteriliyor (${list.length}). Aramayı daraltın.`));
}
function openM(target, replace = false) {
  mPart = target; mFlown = null; m3d = false;
  history[replace ? 'replaceState' : 'pushState']({ mpart: target }, '');
  document.activeElement?.blur();
  renderMobile(); window.scrollTo(0, 0);
}
function openMPart(p) { rememberSearch(p); openM(p.id); }
window.addEventListener('popstate', (e) => { if (!mobile) return; closePhotos(); mPart = e.state?.mpart ?? null; m3d = false; closeModal(); renderMobile(); if (mPart?.model) window.scrollTo(0, mPart.y || 0); });

function holdToToggleEdit(el) {
  let t = null;
  const stop = () => clearTimeout(t);
  el.addEventListener('pointerdown', () => { stop(); t = setTimeout(() => {
    mEdit = !mEdit; store.set('mEdit', mEdit);
    navigator.vibrate?.(60);
    toast(mEdit ? 'Düzenleme araçları açıldı' : 'Düzenleme araçları kapandı');
    renderMobile();
  }, 2000); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return el;
}

function renderMobile() {
  const root = $('#view-mobile');
  const p = typeof mPart === 'number' ? idx.part.get(mPart) : null;
  const areaPlace = mPart?.place != null && idx.place.has(mPart.place) ? mPart.place : null;
  const area = areaPlace != null ? areaInfo(areaPlace) : null;
  const model = mPart?.model && idx.modelName.has(mPart.model) ? mPart : null;
  const pickDevice = !!mPart?.pick;
  const open = p || area || model || pickDevice;
  const wide = window.innerWidth > 760;
  const top = h('div', { class: 'mtop' },
    open ? h('button', { type: 'button', class: 'btn ghost mback', onclick: () => history.back() }, icon('left'), 'Geri')
      : holdToToggleEdit(h('div', { class: 'brand hold' }, h('span', { class: 'logo' }, 'TD'), h('span', { class: 'brand-name' }, 'TeknikDepo'))),
    h('span', { class: 'grow' }),
    mEdit || wide ? btn('Tam görünüm', () => setUi(false), 'ghost small') : null);
  if (!open) {
    const inp = h('input', { id: 'msearch', type: 'search', value: mq, placeholder: 'Örn: q8 max anakart', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
    const clr = h('button', { type: 'button', class: 'mclear', 'aria-label': 'Temizle', hidden: !mq, onclick: () => { mq = ''; inp.value = ''; clr.hidden = true; mList(); inp.focus(); } }, icon('x'));
    inp.addEventListener('input', () => { mq = inp.value; clr.hidden = !mq; mList(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const m = matchParts(mq), models = modelSuggestions(mq);
      if (models.length === 1) openMDevice(models[0]); else if (m.length === 1) openMPart(m[0]); else inp.blur();
    });
    root.replaceChildren(top, h('div', { class: 'msearch' }, icon('search'), inp, clr),
      btn('Okutarak parça ekle', () => openScan(), 'mbig', 'scan'),
      btn('Cihaz seç, parçaların resimlerine bak', () => openM({ pick: true }), 'mbig', 'layers'),
      h('div', { id: 'mlist', class: 'mlist' }));
    mList();
    return;
  }
  if (pickDevice) {
    root.replaceChildren(top, h('div', { class: 'mpart' }, h('div', { class: 'mname big' }, 'Hangi cihaz?')), devicePicker((key) => openMDevice({ key })));
    return;
  }
  if (model) {
    const show = () => {
      root.replaceChildren(top,
        h('div', { class: 'mpart' }, h('div', {}, h('div', { class: 'mname big' }, idx.modelName.get(model.model)), h('div', { class: 'mpn' }, `Katalogda ${partsForModel(model.model).length} parça · rafta ${shelfForModel(model.model).length}`))),
        m3d ? h('div', { class: 'm3d' }, h('div', { class: 'mhint' }, 'Tek parmak: döndür · iki parmak: yakınlaştır / kaydır'), room3dHost || (room3dHost = h('div', { class: 'room3d' })))
          : !shelfForModel(model.model).length ? '' : btn('Hepsini 3B’de göster', () => { m3d = true; renderMobile(); }, 'mbig', 'cube'),
        mobileDevice(model, { onChange: () => m3d && window.Room3D?.setHits(new Set(modelList(model).flatMap((x) => placesOfPart(x.id)))) }));
      if (m3d) mount3d(new Set(modelList(model).flatMap((x) => placesOfPart(x.id))), false);
    };
    show();
    return;
  }
  const w = p ? whereIs(p.id) : { own: [areaPlace], alt: [] };
  const actions = (id) => (mEdit && p ? h('div', { class: 'mloc-actions' },
    btn('Yerini değiştir', () => mMove(p, id), 'primary', 'move'),
    btn('Buradan çıkar', () => confirm(`${p.pn} buradan çıkarılsın mı?`) && api('DELETE', `/api/places/${id}/parts/${p.id}`).then(load), '')) : null);
  const cards = w.own.length ? w.own.slice(0, 4).map((id, i) => locCard(id, i ? 'Başka bir yerde daha:' : null, [p ? checkRow(p, id) : null, actions(id)]))
    : w.alt.length ? oursBlock(p, w, { canEdit: mEdit })
    : suggestBlock(p, { onShow: openMPart, canEdit: mEdit, rerender: () => mobile && renderMobile() });
  const hits = new Set(w.own.length ? w.own : w.alt.map((a) => a.place));
  if (m3d && !room3dHost) room3dHost = h('div', { class: 'room3d' });
  const inside = area ? partsAt(areaPlace) : [];
  root.replaceChildren(top,
    h('div', { class: 'mpart' }, p ? thumb(p, 76) : null, h('div', {}, h('div', { class: 'mname' }, p ? p.name : area.title), h('div', { class: 'mpn' }, p ? p.pn : area.sub))),
    ...[p ? fitsLine(p) : null, ...cards].filter(Boolean));
  if (mEdit && p) root.append(btn(w.own.length ? 'Başka yere de ekle' : 'Yer ver', () => mAdd(p), 'mbig', 'plus'));
  if (inside.length) root.append(h('div', { class: 'mhead' }, `Buraya yazılmış parçalar (${inside.length})`), h('div', { class: 'mlist' }, inside.map(mRow)));
  if (!hits.size) return;
  if (!m3d) { root.append(btn('3B’de göster', () => { m3d = true; mFlown = null; renderMobile(); }, 'mbig', 'cube')); return; }
  root.append(h('div', { class: 'm3d' }, h('div', { class: 'mhint' }, 'Tek parmak: döndür · iki parmak: yakınlaştır / kaydır'), room3dHost));
  mount3d(hits, true);
}
// Telefonda 3B odayı verilen yerler yanacak şekilde kur; fly: bulunan çekmeceye yaklaş
function mount3d(hits, fly) {
  const focus = roomOfPlace([...hits][0]);
  const start = () => {
    const data = { ...scene3d(), focus: focus ?? roomId, hits };
    window.Room3D.mount(room3dHost, data, { onPick: (placeId) => { if (placeId) toast(`${locCode(placeId)} · ${partsAt(placeId).length} parça`); } });
    if (mFlown !== mPart) { mFlown = mPart; window.Room3D.setHits(hits, { fly }); room3dHost.scrollIntoView({ behavior: 'smooth', block: 'end' }); }
  };
  if (window.Room3D) start(); else window.addEventListener('room3d-ready', start, { once: true });
}

// ---------- tema ----------
function applyTheme(t) {
  t = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; store.set('theme', t);
  window.Room3D?.setTheme?.(t);
}
applyTheme(store.get('theme', 'dark'));

// ---------- menü ----------
function closeMenu() { $('#menu').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
function openMenu() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const item = (label, ic, fn) => h('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(); fn(); } }, icon(ic), label);
  $('#menu').replaceChildren(
    item('Parça listesi', 'layers', () => { if (found) clearSearch(); switchView('parts'); }),
    item('Okutarak parça ekle', 'scan', () => openScan()),
    item('Yerinde bulunamayanlar' + (missingEntries().length ? ` (${missingEntries().length})` : ''), 'search', showMissing),
    item('Çekmece etiketi oluştur', 'tag', () => { if (found) clearSearch(); switchView('labels'); }),
    item('Depoları yönet', 'gear', editRooms),
    item('Yedek indir', 'download', () => (window.TD_BULUT ? window.TD_BULUT.yedek() : h('a', { href: '/api/backup', download: '' }).click())),
    item(dark ? 'Açık tema' : 'Koyu tema', dark ? 'sun' : 'moon', () => applyTheme(dark ? 'light' : 'dark')),
    item('Telefon görünümü', 'phone', () => setUi(true)));
  $('#menu').hidden = false; $('#menuBtn').setAttribute('aria-expanded', 'true');
}

// ---------- olaylar ----------
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.view) switchView(b.dataset.view); });
$('#menuBtn').addEventListener('click', () => ($('#menu').hidden ? openMenu() : closeMenu()));
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.top-actions')) closeMenu(); });
$('#search').addEventListener('input', (e) => { query = e.target.value; if (!query.trim() && found) clearSearch(); renderResults(); });
$('#search').addEventListener('focus', (e) => { e.target.select(); renderResults(); });
$('#search').addEventListener('click', () => { if ($('#results').hidden) renderResults(); });
$('#search').addEventListener('blur', () => setTimeout(() => ($('#results').hidden = true), 150));
$('#search').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    resSel = Math.max(0, Math.min(resItems.length - 1, resSel + (e.key === 'ArrowDown' ? 1 : -1)));
    markResult();
  }
  if (e.key === 'Enter') { e.preventDefault(); if ($('#results').hidden) renderResults(); resItems[resSel]?.(); }
  if (e.key === 'Escape') { e.stopPropagation(); clearSearch(); e.target.blur(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') { e.preventDefault(); $('#search').focus(); }
  if (e.key !== 'Escape') return;
  if (!$('#menu').hidden) closeMenu();
  else if (isOpen()) closeModal();
  else if (picking) stopPick();
  else if (found && !editPlan) clearSearch();
});
$('#modal').addEventListener('mousedown', (e) => e.target.id === 'modal' && closeModal());
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (!mobile && view === 'depo' && !dragging && idx.rack) renderDepo(); }, 150);
});
// Sunucu hataları zaten ekranda gösterildi; konsolu kirletmesin
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.shown) e.preventDefault(); });

// Çok kullanıcı: başka biri bir şey değiştirirse birkaç saniye içinde ekran yenilenir
setInterval(async () => {
  if (document.hidden || dragging) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'search') return; // yazarken bölme (sade görünümde de)
  try {
    const r = await fetch('/api/version').then((x) => x.json());
    if (r.v !== S.v) load();
  } catch {}
}, 4000);

document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
for (const n of VIEWS) $('#view-' + n).hidden = n !== view;
document.body.classList.toggle('mobile', mobile); $('#view-mobile').hidden = !mobile;
load();

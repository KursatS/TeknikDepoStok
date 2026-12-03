'use strict';
// ---------- yardımcılar ----------
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/[^a-z0-9çğöşü]/g, '');
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || 'Hata', true); throw Object.assign(new Error(j.error), { shown: true }); }
  return j;
}
let toastTimer;
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), err ? 5000 : 2600);
}
const rowLetter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// ---------- durum ----------
let S = { rows: [], units: [], levels: [], slots: [], locations: [], locParts: [], parts: [], roomItems: [], pnFormat: [2, 2, 4], v: 0 };
let view = 'depo', editMode = false, query = '';
let idx = {};
let reopen = null; // açık pencereyi veri yenilenince yeniden çizen fonksiyon
const SLOT_KINDS = { cabinet: 'Kasa', bin: 'Kova', box: 'Koli', free: 'Alan' };
const group = (arr, key) => { const m = new Map(); for (const x of arr) { if (!m.has(x[key])) m.set(x[key], []); m.get(x[key]).push(x); } return m; };

async function load() {
  S = await api('GET', '/api/state');
  const byId = (a) => new Map(a.map((x) => [x.id, x]));
  idx = {
    row: byId(S.rows), unit: byId(S.units), level: byId(S.levels), slot: byId(S.slots), loc: byId(S.locations), part: byId(S.parts),
    unitsOf: group(S.units, 'row_id'), levelsOf: group(S.levels, 'unit_id'), slotsOf: group(S.slots, 'level_id'),
    drawerLoc: new Map(), slotLoc: new Map(), topLoc: new Map(), floorLoc: new Map(),
    partsAt: new Map(), locsOf: new Map(),
  };
  for (const p of S.parts) { p._pn = norm(p.pn); p._nm = norm(p.name); p._md = norm(p.models); }
  for (const l of S.locations) {
    if (l.kind === 'drawer') idx.drawerLoc.set(`${l.slot_id}:${l.r}:${l.c}`, l);
    else if (l.kind === 'slot') idx.slotLoc.set(l.slot_id, l);
    else if (l.kind === 'top') idx.topLoc.set(l.row_id, l);
    else if (l.kind === 'floor') idx.floorLoc.set(l.item_id, l);
  }
  for (const lp of S.locParts) {
    if (!idx.partsAt.has(lp.location_id)) idx.partsAt.set(lp.location_id, []);
    idx.partsAt.get(lp.location_id).push(lp.part_id);
    if (!idx.locsOf.has(lp.part_id)) idx.locsOf.set(lp.part_id, []);
    idx.locsOf.get(lp.part_id).push(lp.location_id);
  }
  render();
  if (reopen && !$('#modal').hidden) reopen();
}

// ---------- adlandırma: A-3 · 2. kat · Kasa 1 · B4 ----------
const unitsOf = (rowId) => idx.unitsOf.get(rowId) || [];
const levelsOf = (unitId) => idx.levelsOf.get(unitId) || [];
const slotsOf = (levelId) => idx.slotsOf.get(levelId) || [];
function unitCode(u) { const row = idx.row.get(u.row_id); return u.label || `${row.name}-${unitsOf(u.row_id).findIndex((x) => x.id === u.id) + 1}`; }
const levelNo = (lv) => levelsOf(lv.unit_id).indexOf(lv) + 1;
function slotName(s) { const same = slotsOf(s.level_id).filter((x) => x.kind === s.kind); return s.label || `${SLOT_KINDS[s.kind]} ${same.findIndex((x) => x.id === s.id) + 1}`; }
function locInfo(l) { // { code, row, unit, level, slot, item }
  if (l.kind === 'top') { const row = idx.row.get(l.row_id); return { code: `${row.name} raf üstü`, row }; }
  if (l.kind === 'floor') { const item = S.roomItems.find((i) => i.id === l.item_id); return { code: (item && item.label) || 'Zemin alanı', item }; }
  const slot = idx.slot.get(l.slot_id), level = idx.level.get(slot.level_id), unit = idx.unit.get(level.unit_id), row = idx.row.get(unit.row_id);
  let code = `${unitCode(unit)} · ${levelNo(level)}. kat · ${slotName(slot)}`;
  if (l.kind === 'drawer') code += ` · ${rowLetter(l.r)}${l.c + 1}`;
  return { code, row, unit, level, slot };
}
const locCode = (id) => { const l = idx.loc.get(id); return l ? locInfo(l).code : '?'; };
const partsAt = (locId) => (idx.partsAt.get(locId) || []).map((id) => idx.part.get(id)).filter(Boolean);

// ---------- arama ----------
function matchParts(qs) {
  // kelimelere ayır: "ana fırça s8" -> her kelime PN, ad veya modelde geçmeli
  const toks = String(qs || '').split(/\s+/).map(norm).filter(Boolean);
  if (!toks.length) return [];
  const n = norm(qs);
  const hay = (p) => p._pn + ' ' + p._nm + ' ' + p._md;
  return S.parts.filter((p) => { const s = hay(p); return toks.every((t) => s.includes(t)); })
    .sort((a, b) => (a._pn.startsWith(n) ? 0 : 1) - (b._pn.startsWith(n) ? 0 : 1) || (a._pn.includes(toks[0]) ? 0 : 1) - (b._pn.includes(toks[0]) ? 0 : 1)
      || ((idx.locsOf.has(a.id) ? 0 : 1) - (idx.locsOf.has(b.id) ? 0 : 1)));
}
function hitLocs() {
  const set = new Set();
  if (!query.trim()) return set;
  for (const p of matchParts(query)) for (const l of idx.locsOf.get(p.id) || []) set.add(l);
  return set;
}
function renderResults() {
  const box = $('#results');
  if (!query.trim()) { box.hidden = true; return; }
  const list = matchParts(query).slice(0, 14);
  box.replaceChildren(...(list.length ? list.map((p) => {
    const locs = (idx.locsOf.get(p.id) || []).map(locCode);
    return h('div', { class: 'item', onmousedown: (e) => { e.preventDefault(); gotoPart(p); } }, thumb(p, 40),
      h('div', {}, h('span', { class: 'pn' }, p.pn), ' ', p.name,
        h('div', { class: 'where' }, locs.length ? '📍 ' + locs.join('  |  ') : 'Depoda konumu girilmemiş')));
  }) : [h('div', { class: 'item' }, 'Eşleşen parça yok')]));
  box.hidden = false;
}
function gotoPart(p) {
  $('#search').value = p.pn; query = p.pn; $('#results').hidden = true;
  closeModal();
  if (view !== 'room') switchView('depo'); else refreshSearch(true);
  if (!(idx.locsOf.get(p.id) || []).length) toast(`${p.pn} için depoda konum girilmemiş`, true);
}
function refreshSearch(scroll) {
  document.body.classList.toggle('searching', !!query.trim());
  if (view === 'room') renderRoom();
  else if (view === 'depo') applyHighlight(scroll);
}
function applyHighlight(scroll) {
  const hits = hitLocs();
  document.body.classList.toggle('searching', !!query.trim());
  document.querySelectorAll('#view-depo .loc').forEach((el) => el.classList.toggle('hit', hits.has(Number(el.dataset.loc))));
  document.querySelectorAll('#view-depo .unitlabel').forEach((el) => el.classList.toggle('hitu', !!el.parentElement.querySelector('.loc.hit')));
  if (scroll) document.querySelector('#view-depo .loc.hit')?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
}

// ---------- görünümler ----------
function switchView(v) {
  view = v;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  for (const n of ['depo', 'room', 'parts']) $('#view-' + n).hidden = n !== v;
  render();
  if (v === 'depo') applyHighlight(true);
}
function render() {
  ({ depo: renderDepo, room: renderRoom, parts: renderParts })[view]();
}

// ---------- Raflar (önden görünüm) ----------
let zoom = store.get('zoom', 2.4); // piksel / cm
function renderDepo() {
  const root = $('#view-depo');
  const keepScroll = [...root.querySelectorAll('.rowscroll')].map((e) => e.scrollLeft);
  const z = h('input', { type: 'range', min: 1.2, max: 6, step: 0.1, value: zoom, oninput: (e) => { zoom = +e.target.value; store.set('zoom', zoom); renderDepo(); } });
  const toolbar = h('div', { class: 'toolbar' },
    editMode ? h('button', { class: 'btn', onclick: addRowDialog }, '+ Yeni sıra (duvar)') : null,
    h('span', { class: 'hint' }, 'Yakınlaştır'), z,
    h('span', { class: 'hint' }, editMode
      ? 'Düzenleme: raf/kat ekleyin, kata kasa-kova-koli-alan yerleştirin. Bir yerleşime tıklayınca ayarları açılır.'
      : 'Bir çekmeceye, kovaya veya koliye tıklayınca içindeki parçalar açılır. Yukarıdan PN aratınca yeri parlar.'));
  const rows = S.rows.map(renderRow);
  root.replaceChildren(toolbar, rows.length ? h('div', {}, rows)
    : h('div', { class: 'empty-note' }, 'Henüz raf yok. "Düzenleme modu"nu açıp "+ Yeni sıra" ile başlayın (örn. A).'));
  root.querySelectorAll('.rowscroll').forEach((e, i) => (e.scrollLeft = keepScroll[i] || 0));
  applyHighlight(false);
}
const px = (cm) => Math.round(cm * zoom);

function renderRow(row) {
  const units = unitsOf(row.id);
  const head = h('div', { class: 'rowhead' }, h('h2', {}, h('span', { class: 'letter' }, row.name), ' sırası'), h('span', { class: 'hint' }, `${units.length} raf`));
  if (editMode) head.append(
    h('button', { class: 'btn ghost small', onclick: () => renameRow(row) }, 'Adını değiştir'),
    h('button', { class: 'btn ghost small', title: 'Yukarı', onclick: () => api('POST', `/api/rows/${row.id}/move`, { dir: -1 }).then(load) }, '▲'),
    h('button', { class: 'btn ghost small', title: 'Aşağı', onclick: () => api('POST', `/api/rows/${row.id}/move`, { dir: 1 }).then(load) }, '▼'),
    h('button', { class: 'btn small', onclick: () => api('POST', '/api/units', { row_id: row.id, levels: 4 }).then(load) }, `+ Raf ekle (${row.name}-${units.length + 1})`),
    h('button', { class: 'btn danger small', onclick: () => confirm(`${row.name} sırası ve tüm rafları silinsin mi?`) && api('DELETE', '/api/rows/' + row.id).then(load) }, 'Sırayı sil'));
  const top = idx.topLoc.get(row.id);
  const topParts = top ? partsAt(top.id) : [];
  const topBand = top ? h('div', { class: 'topband loc' + (topParts.length ? ' has' : ''), 'data-loc': top.id, title: topParts.map((p) => p.pn + ' ' + p.name).join('\n'), onclick: () => showLocation(top.id) },
    `${row.name} raf üstü`, topParts.length ? h('span', { class: 'hint', style: 'color:inherit;font-weight:400' }, `· ${topParts.length} parça`) : null) : null;
  return h('div', { class: 'rackrow', 'data-row': row.id }, head,
    h('div', { class: 'rowscroll' }, h('div', { class: 'rowinner' }, topBand, h('div', { class: 'units' }, units.map(renderUnit)))));
}

function renderUnit(u) {
  const levels = levelsOf(u.id);
  const el = h('div', { class: 'unit', 'data-unit': u.id, style: `width:${px(u.width)}px` }, h('div', { class: 'unitlabel' }, unitCode(u)));
  if (editMode) el.append(h('div', { class: 'unitedit' },
    h('button', { class: 'btn ghost tiny', title: 'Sola taşı', onclick: () => api('POST', `/api/units/${u.id}/move`, { dir: -1 }).then(load) }, '◀'),
    h('button', { class: 'btn ghost tiny', title: 'Sağa taşı', onclick: () => api('POST', `/api/units/${u.id}/move`, { dir: 1 }).then(load) }, '▶'),
    h('button', { class: 'btn ghost tiny', title: 'Raf ayarları', onclick: () => editUnit(u) }, '⚙'),
    h('button', { class: 'btn ghost tiny', title: 'En üste kat ekle', onclick: () => api('POST', '/api/levels', { unit_id: u.id, top: true }).then(load) }, '+kat↑')));
  levels.forEach((lv) => el.append(renderLevel(lv)));
  if (editMode) el.append(h('div', { class: 'addlevel' }, h('button', { class: 'btn ghost tiny', onclick: () => api('POST', '/api/levels', { unit_id: u.id }).then(load) }, '+ alta kat ekle')));
  return el;
}

function renderLevel(lv) {
  const el = h('div', { class: 'level' + (editMode ? ' edit' : ''), style: `height:${px(lv.height) + (editMode ? 26 : 0)}px` }, h('span', { class: 'levelno' }, `${levelNo(lv)}`));
  for (const s of slotsOf(lv.id)) el.append(renderSlot(s, lv));
  if (editMode) {
    const add = (kind, t) => h('button', { class: 'btn ghost tiny', title: `${SLOT_KINDS[kind]} ekle`, onclick: (e) => { e.stopPropagation(); api('POST', '/api/slots', { level_id: lv.id, kind }).then(load); } }, t);
    el.append(h('div', { class: 'leveledit' }, add('cabinet', '+Kasa'), add('bin', '+Kova'), add('box', '+Koli'), add('free', '+Alan'),
      h('button', { class: 'btn ghost tiny', title: 'Kat ayarları', onclick: () => editLevel(lv) }, '⚙')));
  }
  return el;
}

function renderSlot(s, lv) {
  const w = px(s.width), hgt = Math.max(16, px(lv.height) - 10);
  const cls = 'slot' + (editMode ? ' editing' : '');
  const click = (locId) => (e) => { e.stopPropagation(); if (editMode) editSlot(s); else showLocation(locId); };
  if (s.kind === 'cabinet') {
    const cab = h('div', { class: cls + ' cab', style: `width:${w}px;height:${hgt}px`, onclick: editMode ? click() : null }, h('span', { class: 'cabname' }, slotName(s)));
    s.layout.forEach((n, r) => {
      const rowEl = h('div', { class: 'cabrow' });
      for (let c = 0; c < n; c++) {
        const loc = idx.drawerLoc.get(`${s.id}:${r}:${c}`);
        if (!loc) continue;
        const ps = partsAt(loc.id);
        rowEl.append(h('div', { class: 'dr loc' + (ps.length ? ' has' : ''), 'data-loc': loc.id, title: `${locInfo(loc).code}\n` + (ps.map((p) => `${p.pn}  ${p.name}`).join('\n') || 'boş'), onclick: click(loc.id) },
          h('span', { class: 'lb' }, `${rowLetter(r)}${c + 1}`), ps.length ? h('span', { class: 'pnt' }, ps[0].pn.slice(-7) + (ps.length > 1 ? ` +${ps.length - 1}` : '')) : null));
      }
      cab.append(rowEl);
    });
    return cab;
  }
  const loc = idx.slotLoc.get(s.id);
  const ps = loc ? partsAt(loc.id) : [];
  const shownH = s.kind === 'bin' ? Math.min(hgt, Math.max(28, px(22))) : s.kind === 'box' ? Math.min(hgt, Math.max(30, px(32))) : hgt;
  return h('div', { class: `${cls} loc ${s.kind}` + (ps.length ? ' has' : ''), 'data-loc': loc && loc.id, style: `width:${w}px;height:${shownH}px`,
    title: `${loc ? locInfo(loc).code : ''}\n` + (ps.map((p) => `${p.pn}  ${p.name}`).join('\n') || 'boş'), onclick: click(loc && loc.id) },
  h('span', { class: 'plate' }, ps.length ? ps[0].pn : slotName(s)), ps.length > 1 ? h('span', { class: 'count' }, ps.length) : null);
}

// --- düzenleme pencereleri ---
async function addRowDialog() {
  const used = new Set(S.rows.map((r) => r.name));
  let i = 0; while (used.has(rowLetter(i))) i++;
  const name = prompt('Sıra (duvar) harfi:', rowLetter(i));
  if (!name) return;
  const units = parseInt(prompt('Bu sırada kaç raf ünitesi var? (A-1, A-2… olarak numaralanır)', '4'), 10);
  if (!units) return;
  const levels = parseInt(prompt('Her rafta kaç kat var? (sonradan raf raf değiştirilebilir)', '5'), 10);
  if (!levels) return;
  await api('POST', '/api/rows', { name, units, levels });
  load();
}
async function renameRow(row) {
  const name = prompt('Yeni sıra harfi/adı:', row.name);
  if (name && name !== row.name) { await api('PUT', '/api/rows/' + row.id, { name }); load(); }
}
function openModal(content, re = null) { $('#panel').replaceChildren(content); $('#modal').hidden = false; reopen = re; }
function closeModal() { $('#modal').hidden = true; reopen = null; }
const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);

function editUnit(u) {
  const label = h('input', { value: u.label, placeholder: `Otomatik: ${unitCode({ ...u, label: '' })}` });
  const width = h('input', { type: 'number', min: 30, max: 500, value: u.width });
  openModal(h('div', {}, h('h3', {}, `${unitCode(u)} rafı`),
    field('Özel ad (boş bırakılırsa sıra numarası kullanılır)', label),
    field('Genişlik (cm)', width),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => { await api('PUT', '/api/units/' + u.id, { label: label.value, width: width.value }); closeModal(); load(); } }, 'Kaydet'),
      h('button', { class: 'btn danger', onclick: async () => { if (confirm(`${unitCode(u)} rafı silinsin mi?`)) { await api('DELETE', '/api/units/' + u.id); closeModal(); load(); } } }, 'Rafı sil'),
      h('button', { class: 'btn ghost', onclick: closeModal }, 'Vazgeç'))));
}
function editLevel(lv) {
  const u = idx.unit.get(lv.unit_id);
  const height = h('input', { type: 'number', min: 10, max: 300, value: lv.height });
  openModal(h('div', {}, h('h3', {}, `${unitCode(u)} · ${levelNo(lv)}. kat`),
    field('Kat yüksekliği (cm, görünüm için)', height),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => { await api('PUT', '/api/levels/' + lv.id, { height: height.value }); closeModal(); load(); } }, 'Kaydet'),
      h('button', { class: 'btn ghost', onclick: () => api('POST', `/api/levels/${lv.id}/move`, { dir: -1 }).then(() => { closeModal(); load(); }) }, 'Yukarı taşı'),
      h('button', { class: 'btn ghost', onclick: () => api('POST', `/api/levels/${lv.id}/move`, { dir: 1 }).then(() => { closeModal(); load(); }) }, 'Aşağı taşı'),
      h('button', { class: 'btn danger', onclick: async () => { if (confirm('Bu kat silinsin mi?')) { await api('DELETE', '/api/levels/' + lv.id); closeModal(); load(); } } }, 'Katı sil'),
      h('button', { class: 'btn ghost', onclick: closeModal }, 'Vazgeç'))));
}
function editSlot(s) {
  const lv = idx.level.get(s.level_id), u = idx.unit.get(lv.unit_id);
  const kind = h('select', {}, Object.entries(SLOT_KINDS).map(([k, t]) => h('option', { value: k, selected: k === s.kind }, t)));
  const label = h('input', { value: s.label, placeholder: `Otomatik: ${slotName({ ...s, label: '' })}` });
  const width = h('input', { type: 'number', min: 5, max: 1000, value: s.width });
  const layout = h('input', { value: s.layout.join(', '), placeholder: 'örn. 6, 6, 4, 2', style: 'width:220px' });
  const layoutField = field('Çekmece düzeni: üstten alta her sıradaki çekmece sayısı (örn. "6, 6, 4, 2")', layout);
  const sync = () => (layoutField.hidden = kind.value !== 'cabinet');
  kind.addEventListener('change', sync); sync();
  // başka kata taşıma: aynı sıradaki tüm katlar
  const row = idx.row.get(u.row_id);
  const target = h('select', {}, unitsOf(row.id).flatMap((uu) => levelsOf(uu.id).map((l2) => h('option', { value: l2.id, selected: l2.id === lv.id }, `${unitCode(uu)} · ${levelNo(l2)}. kat`))));
  openModal(h('div', {}, h('h3', {}, `${unitCode(u)} · ${levelNo(lv)}. kat · ${slotName(s)}`),
    h('div', { class: 'row' }, field('Tür', kind), field('Genişlik (cm)', width), field('Özel ad / etiket', label)),
    layoutField,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => {
        await api('PUT', '/api/slots/' + s.id, { kind: kind.value, label: label.value, width: width.value, layout: layout.value });
        if (Number(target.value) !== lv.id) await api('POST', `/api/slots/${s.id}/level`, { level_id: Number(target.value) });
        closeModal(); load();
      } }, 'Kaydet'),
      h('button', { class: 'btn ghost', onclick: () => api('POST', `/api/slots/${s.id}/move`, { dir: -1 }).then(load) }, '◀ Sola'),
      h('button', { class: 'btn ghost', onclick: () => api('POST', `/api/slots/${s.id}/move`, { dir: 1 }).then(load) }, 'Sağa ▶'),
      h('button', { class: 'btn ghost', onclick: () => { closeModal(); showLocationOfSlot(s); } }, 'İçindeki parçalar'),
      h('button', { class: 'btn danger', onclick: async () => { if (confirm(`${slotName(s)} silinsin mi?`)) { await api('DELETE', '/api/slots/' + s.id); closeModal(); load(); } } }, 'Sil')),
    h('div', { class: 'row' }, h('span', { class: 'hint' }, 'Başka kata taşı:'), target, h('span', { class: 'hint' }, '(Kaydet ile uygulanır, içindeki parçalar da taşınır)'))), () => {});
}
function showLocationOfSlot(s) {
  if (s.kind === 'cabinet') { toast('Kasada parça eklemek için düzenleme modunu kapatıp çekmeceye tıklayın'); return; }
  const loc = idx.slotLoc.get(s.id);
  if (loc) showLocation(loc.id);
}

// ---------- Konum penceresi: içindeki parçalar ----------
function showLocation(locId) {
  const l = idx.loc.get(locId);
  if (!l) return closeModal();
  const info = locInfo(l);
  const ps = partsAt(locId).sort((a, b) => a.pn.localeCompare(b.pn));
  const rows = ps.map((p) => h('tr', {},
    h('td', { style: 'width:52px' }, thumb(p)),
    h('td', {}, h('b', { class: 'link', onclick: () => showPart(p.id) }, p.pn), h('div', { class: 'hint' }, p.name)),
    h('td', { style: 'text-align:right' }, h('button', { class: 'btn ghost small', onclick: () => confirm(`${p.pn} bu konumdan çıkarılsın mı?`) && api('DELETE', `/api/locations/${locId}/parts/${p.id}`).then(load) }, 'Çıkar'))));
  openModal(h('div', {},
    h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, '📍 ' + info.code), h('span', { style: 'flex:1' }),
      h('button', { class: 'btn ghost small', onclick: closeModal }, 'Kapat')),
    ps.length ? h('table', {}, h('tbody', {}, rows)) : h('div', { class: 'empty-note' }, 'Bu konuma henüz parça girilmemiş.'),
    h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn', onclick: () => openPicker(locId) }, '+ Parça ekle'))), () => showLocation(locId));
}

// Konuma parça ekleme: katalogdan ara, tıkla, ekle (adet yok)
function openPicker(locId) {
  let filterText = '';
  const body = h('div', {});
  const draw = () => {
    const here = new Set(idx.partsAt.get(locId) || []);
    const all = filterText.trim() ? matchParts(filterText) : [];
    const list = all.slice(0, 60);
    const search = h('input', { class: 'filter', placeholder: 'PN, ad veya model yazın…', value: filterText, oninput: (e) => { filterText = e.target.value; draw(); const i = body.querySelector('.filter'); i.focus(); i.setSelectionRange(99, 99); } });
    body.replaceChildren(
      h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, `${locCode(locId)} – parça ekle`), h('span', { style: 'flex:1' }),
        h('button', { class: 'btn ghost small', onclick: () => showLocation(locId) }, '← Konuma dön')),
      h('div', { class: 'row' }, search),
      list.length ? h('table', {}, h('tbody', {}, list.map((p) => {
        const other = (idx.locsOf.get(p.id) || []).filter((x) => x !== locId).map(locCode);
        return h('tr', {},
          h('td', { style: 'width:52px' }, thumb(p)),
          h('td', {}, h('b', {}, p.pn), h('div', { class: 'hint' }, p.name), other.length ? h('div', { class: 'hint', style: 'font-size:12px' }, '📍 ' + other.join(' | ')) : null),
          h('td', { style: 'text-align:right' }, here.has(p.id) ? h('span', { class: 'hint' }, '✓ eklendi')
            : h('button', { class: 'btn small', onclick: async () => { await api('POST', `/api/locations/${locId}/parts`, { part_id: p.id }); toast(`${p.pn} → ${locCode(locId)}`); await load(); draw(); } }, 'Ekle')));
      }))) : h('div', { class: 'empty-note' }, filterText.trim() ? 'Eşleşen parça yok.' : 'Aramak için yazmaya başlayın.'),
      all.length > list.length ? h('div', { class: 'hint' }, `İlk ${list.length} gösteriliyor (${all.length} eşleşme). Aramayı daraltın.`) : '');
  };
  draw();
  openModal(body, draw);
  body.querySelector('.filter').focus();
}

// ---------- Kuş bakışı oda ----------
let selRoom = null; // {kind:'row'|'item', id}
let dragging = false;
const snap = (v) => Math.round(v / 10) * 10;
const ROW_DEPTH = 46;
const DECOR = { floor: ['Zemin alanı', 160, 100], door: ['Kapı', 90, 14], window: ['Pencere', 120, 10], table: ['Masa', 140, 70], box: ['Alan', 120, 70], text: ['Yazı', 120, 26] };
function renderRoom() {
  const root = $('#view-room');
  const hits = hitLocs();
  document.body.classList.toggle('searching', !!query.trim());
  const room = h('div', { class: 'room' + (editMode ? ' editing' : '') });
  const place = (el, x, y, w, hh, rot) => { Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px', transform: `rotate(${rot}deg)` }); };
  const drag = (el, getPos, setPos, save) => {
    el.addEventListener('pointerdown', (e) => {
      if (!editMode || e.button !== 0) return;
      e.preventDefault(); el.setPointerCapture(e.pointerId); dragging = true;
      const p0 = getPos(), sx = e.clientX, sy = e.clientY; let moved = false;
      const move = (ev) => { moved = true; setPos(Math.max(0, snap(p0.x + ev.clientX - sx)), Math.max(0, snap(p0.y + ev.clientY - sy))); };
      const up = async () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); dragging = false; if (moved) { el.dataset.moved = '1'; await save(); setTimeout(() => delete el.dataset.moved, 0); } };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    });
  };
  // unitin içindeki konumlar (arama eşleşmesi için)
  const unitLocs = (u) => levelsOf(u.id).flatMap((lv) => slotsOf(lv.id).flatMap((s) => S.locations.filter((l) => l.slot_id === s.id).map((l) => l.id)));
  for (const row of S.rows) {
    const units = unitsOf(row.id);
    const len = Math.max(60, units.reduce((t, u) => t + u.width, 0));
    const top = idx.topLoc.get(row.id);
    const topHit = top && hits.has(top.id);
    const el = h('div', { class: 'rbox' + (selRoom?.kind === 'row' && selRoom.id === row.id ? ' sel' : ''), title: `${row.name} sırası` });
    const strip = h('div', { class: 'rrow' }, units.map((u) => {
      const hl = unitLocs(u).filter((id) => hits.has(id));
      return h('div', { class: 'ru' + (hl.length ? ' hit' : ''), style: `width:${u.width}px`,
        onclick: (e) => { if (el.dataset.moved) return; e.stopPropagation(); if (editMode) { selRoom = { kind: 'row', id: row.id }; renderRoom(); } else gotoUnit(u.id); } },
      unitCode(u), hl.length ? h('span', { class: 'hits' }, hl.map((id) => locCode(id).replace(unitCode(u) + ' · ', '')).slice(0, 2).join(' | ') + (hl.length > 2 ? ' …' : '')) : null);
    }), h('div', { class: 'front' }));
    el.append(h('div', { class: 'rrowname', style: topHit ? 'background:var(--glow)' : '' , title: topHit ? `${row.name} raf üstü` : '' }, row.name), strip);
    place(el, row.rx, row.ry, len, ROW_DEPTH, row.rrot);
    if (editMode) el.addEventListener('click', () => { if (el.dataset.moved) return; selRoom = { kind: 'row', id: row.id }; renderRoom(); });
    drag(el, () => ({ x: row.rx, y: row.ry }), (x, y) => { row.rx = x; row.ry = y; place(el, x, y, len, ROW_DEPTH, row.rrot); },
      () => api('PUT', '/api/rows/' + row.id, { rx: row.rx, ry: row.ry, rrot: row.rrot }));
    room.append(el);
  }
  for (const it of S.roomItems) {
    const floc = idx.floorLoc.get(it.id);
    const fparts = floc ? partsAt(floc.id) : [];
    const el = h('div', { class: 'rbox deco ' + it.kind + (floc && hits.has(floc.id) ? ' hit' : '') + (selRoom?.kind === 'item' && selRoom.id === it.id ? ' sel' : ''),
      onclick: () => { if (el.dataset.moved) return; if (editMode) { selRoom = { kind: 'item', id: it.id }; renderRoom(); } else if (floc) showLocation(floc.id); } },
    h('div', {}, it.label, fparts.length ? h('div', { style: 'font-weight:400;font-size:11px' }, `${fparts.length} parça`) : null));
    place(el, it.x, it.y, it.w, it.h, it.rot);
    drag(el, () => ({ x: it.x, y: it.y }), (x, y) => { it.x = x; it.y = y; place(el, x, y, it.w, it.h, it.rot); }, () => api('PUT', '/api/room-items/' + it.id, it));
    room.append(el);
  }

  const bar = h('div', { class: 'roombar' });
  if (editMode) {
    bar.append(h('span', { class: 'hint' }, 'Sürükleyerek yerleştirin (1 kare = 20 cm). Sarı-kahverengi şerit rafların ÖN tarafıdır.'),
      ...Object.entries(DECOR).map(([k, [lbl, w, hh]]) => h('button', { class: 'btn ghost small', onclick: () => api('POST', '/api/room-items', { kind: k, label: lbl, x: 60, y: 60, w, h: hh }).then(load) }, '+ ' + lbl)));
    const sel = selRoom && (selRoom.kind === 'row' ? idx.row.get(selRoom.id) : S.roomItems.find((i) => i.id === selRoom.id));
    if (sel) {
      if (selRoom.kind === 'row') {
        bar.append(h('span', { class: 'hint' }, `| Seçili: ${sel.name} sırası`),
          h('button', { class: 'btn small', onclick: () => api('PUT', '/api/rows/' + sel.id, { rrot: sel.rrot + 90 }).then(load) }, '⟳ 90° döndür'));
      } else {
        const num = (k) => h('input', { type: 'number', min: 10, step: 10, value: sel[k], onchange: (e) => api('PUT', '/api/room-items/' + sel.id, { ...sel, [k]: e.target.value }).then(load) });
        bar.append(h('span', { class: 'hint' }, '| Seçili:'),
          h('input', { value: sel.label, placeholder: 'Etiket', onchange: (e) => api('PUT', '/api/room-items/' + sel.id, { ...sel, label: e.target.value }).then(load) }),
          'G', num('w'), 'D', num('h'),
          h('button', { class: 'btn small', onclick: () => api('PUT', '/api/room-items/' + sel.id, { ...sel, rot: sel.rot + 90 }).then(load) }, '⟳ 90°'),
          h('button', { class: 'btn danger small', onclick: () => api('DELETE', '/api/room-items/' + sel.id).then(() => { selRoom = null; load(); }) }, 'Sil'));
      }
    }
  } else bar.append(h('span', { class: 'hint' }, 'Rafa tıklayınca önden görünümüne gidilir. "Zemin alanı"na tıklayınca içindeki parçalar açılır. PN aratınca parçanın olduğu raf parlar ve üstünde konumu yazar.'));
  root.replaceChildren(bar, h('div', { class: 'room-wrap' }, room));
}
function gotoUnit(unitId) {
  switchView('depo');
  const el = document.querySelector(`.unit[data-unit="${unitId}"]`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  el?.classList.add('flash'); setTimeout(() => el?.classList.remove('flash'), 3500);
}

// ---------- Parçalar (katalog) ----------
let partFilter = '', partCat = '', partOnlyPlaced = false;
const PART_LIMIT = 200;
function renderParts() {
  const root = $('#view-parts');
  let list = partFilter.trim() ? matchParts(partFilter) : S.parts;
  if (partCat) list = list.filter((p) => p.category === partCat);
  if (partOnlyPlaced) list = list.filter((p) => idx.locsOf.has(p.id));
  const shown = list.slice(0, PART_LIMIT);
  const refocus = () => { const el = $('#view-parts .filter'); el.focus(); el.setSelectionRange(99, 99); };
  const filter = h('input', { class: 'filter', placeholder: 'PN, ad veya model (örn. S8) ara…', value: partFilter, oninput: (e) => { partFilter = e.target.value; renderParts(); refocus(); } });
  const cats = [...new Set(S.parts.map((p) => p.category).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr'));
  const catSel = h('select', { onchange: (e) => { partCat = e.target.value; renderParts(); } }, h('option', { value: '' }, 'Tüm kategoriler'), cats.map((c) => h('option', { value: c, selected: c === partCat }, c)));
  const onlyPlaced = h('label', { class: 'editswitch' }, h('input', { type: 'checkbox', checked: partOnlyPlaced, onchange: (e) => { partOnlyPlaced = e.target.checked; renderParts(); } }), 'Sadece depoda yeri olanlar');
  const file = h('input', { type: 'file', accept: '.csv,.txt', hidden: true, onchange: importCsv });
  root.replaceChildren(
    h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: () => editPart() }, '+ Yeni parça'), filter, catSel, onlyPlaced,
      h('button', { class: 'btn ghost', onclick: () => file.click() }, 'CSV içe aktar'), file,
      h('button', { class: 'btn ghost', onclick: exportCsv }, 'CSV dışa aktar'),
      S.catalogAvailable ? h('button', { class: 'btn ghost', title: 'export/roborock_data.json içindeki parçaları, resimleri ve uyumlu cihazları aktarır', onclick: importCatalog }, 'Roborock kataloğunu aktar') : null),
    h('div', { class: 'hint', style: 'margin:-6px 0 10px' }, `${list.length} parça` + (list.length > shown.length ? ` – ilk ${shown.length} gösteriliyor, aramayla daraltın` : '')),
    shown.length ? h('table', {}, h('thead', {}, h('tr', {}, ['', 'PN', 'Ad', 'Kategori', 'Depodaki yeri', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, shown.map((p) => h('tr', {},
        h('td', { style: 'width:52px' }, thumb(p)),
        h('td', {}, h('b', { class: 'link', onclick: () => showPart(p.id) }, p.pn)),
        h('td', {}, h('span', { class: 'link', onclick: () => showPart(p.id) }, p.name)),
        h('td', { class: 'hint' }, p.category),
        h('td', {}, (idx.locsOf.get(p.id) || []).map((l) => h('span', { class: 'pill', onclick: () => showLocation(l) }, locCode(l)))),
        h('td', { style: 'white-space:nowrap' }, h('button', { class: 'btn ghost small', onclick: () => editPart(p) }, 'Düzenle'),
          ' ', h('button', { class: 'btn ghost small', onclick: () => gotoPart(p) }, 'Bul')))))) : h('div', { class: 'empty-note' }, 'Parça yok.'));
}
async function importCatalog() {
  if (!confirm('Roborock kataloğu (export klasörü) içe aktarılsın mı?\n\nMevcut parçalarınızın adları ve konumları korunur; resim, kategori ve uyumlu cihaz bilgileri güncellenir.')) return;
  toast('Katalog aktarılıyor, lütfen bekleyin…');
  const r = await api('POST', '/api/catalog/import');
  toast(`Katalog aktarıldı: ${r.added} yeni, ${r.updated} güncellendi, ${r.machines} cihaz` + (r.skipped ? `, ${r.skipped} atlandı` : ''));
  load();
}
const imgUrl = (rel) => '/img/' + rel.split('/').map(encodeURIComponent).join('/');
function thumb(p, size = 44) {
  return p && p.img ? h('img', { class: 'thumb', src: imgUrl(p.img), loading: 'lazy', alt: '', style: `width:${size}px;height:${size}px`, onerror: (e) => (e.target.style.visibility = 'hidden') })
    : h('div', { class: 'thumb none', style: `width:${size}px;height:${size}px` });
}

// PN parçalı giriş kutusu (örn. 09 . 01 . 4980)
function pnInput(initial) {
  const fmt = S.pnFormat || [2, 2, 4];
  const inputs = fmt.map((n) => h('input', { inputmode: 'numeric', maxlength: n, size: n, style: `width:${n * 14 + 8}px`, placeholder: '0'.repeat(n) }));
  const box = h('div', { class: 'pnbox' });
  inputs.forEach((inp, i) => { if (i) box.append(h('span', { class: 'dot' }, '.')); box.append(inp); });
  const digits = (s) => s.replace(/\D/g, '');
  const fill = (text, from = 0) => { let d = digits(text); for (let i = from; i < inputs.length && d; i++) { inputs[i].value = d.slice(0, fmt[i]); d = d.slice(fmt[i]); } };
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
const pnHint = () => (S.pnFormat || [2, 2, 4]).map((n) => '0'.repeat(n)).join('.');

function editPart(p) {
  const f = {
    pn: pnInput(p?.pn || ''), name: h('input', { value: p?.name || '', style: 'width:100%' }),
    models: h('input', { value: p?.models || '', style: 'width:100%', placeholder: 'örn. S7, Q Revo' }),
    note: h('textarea', { rows: 2, style: 'width:100%' }, p?.note || ''),
  };
  const save = async () => {
    if (!f.pn.complete()) return toast(`PN ${pnHint()} biçiminde eksiksiz girilmeli`, true);
    const body = { pn: f.pn.value(), name: f.name.value, models: f.models.value, note: f.note.value };
    await (p ? api('PUT', '/api/parts/' + p.id, body) : api('POST', '/api/parts', body));
    closeModal(); load();
  };
  openModal(h('div', {}, h('h3', {}, p ? 'Parçayı düzenle' : 'Yeni parça'),
    field(`PN (${pnHint()})`, f.pn.el), field('Parça adı', f.name), field('Uyumlu modeller', f.models), field('Not', f.note),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: save }, 'Kaydet'),
      p ? h('button', { class: 'btn danger', onclick: async () => { if (confirm(`${p.pn} katalogdan ve tüm konumlardan silinsin mi?`)) { await api('DELETE', '/api/parts/' + p.id); closeModal(); load(); } } }, 'Sil') : null,
      h('button', { class: 'btn ghost', onclick: closeModal }, 'Vazgeç'))));
}

// Parça detayı: resimler, ölçüler, uyumlu cihazlar, depodaki yeri
async function showPart(id) {
  const d = await api('GET', `/api/parts/${id}/detail`);
  const p = idx.part.get(id);
  const info = d.info || {};
  const big = h('img', { class: 'bigimg', src: d.images[0] ? imgUrl(d.images[0]) : '', alt: '', hidden: !d.images.length });
  const gallery = h('div', { class: 'gallery' }, d.images.map((src) => h('img', { src: imgUrl(src), loading: 'lazy', onclick: () => (big.src = imgUrl(src)) })));
  const dim = (o) => (o && (o.length || o.width || o.height) ? `${o.length ?? '?'} × ${o.width ?? '?'} × ${o.height ?? '?'} mm` : null);
  const yes = (v) => (v === true ? 'Evet' : v === false ? 'Hayır' : null);
  const facts = [['Kategori', d.category], ['İngilizce ad', d.name_en], ['Ölçü', dim(info.dimensions_mm)], ['Ağırlık', info.weight_kg ? info.weight_kg + ' kg' : null],
    ['Malzeme', info.material_tr], ['Elektrikli', yes(info.is_electrical)], ['Mıknatıslı', yes(info.is_magnetic)], ['Not', d.note], ['Katalog kodu', info.catalog_code]]
    .filter(([, v]) => v != null && v !== '');
  let mFilter = '';
  const mBox = h('div', { class: 'machines' });
  const drawM = () => {
    const f = norm(mFilter);
    const ms = d.machines.filter((m) => !f || norm(m.name + m.sn + m.code).includes(f));
    mBox.replaceChildren(...ms.slice(0, 300).map((m) => h('div', { class: 'pill', style: 'cursor:default', title: m.title || '' }, m.name || m.code)), ms.length > 300 ? h('div', { class: 'hint' }, `+${ms.length - 300} daha`) : '');
  };
  drawM();
  const locs = (idx.locsOf.get(id) || []).map((l) => h('span', { class: 'pill', onclick: () => showLocation(l) }, locCode(l)));
  openModal(h('div', {},
    h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, d.pn), h('span', { style: 'flex:1' }),
      h('button', { class: 'btn ghost small', onclick: () => editPart(p) }, 'Düzenle'),
      h('button', { class: 'btn small', onclick: () => gotoPart(p) }, 'Depoda bul'),
      h('button', { class: 'btn ghost small', onclick: closeModal }, 'Kapat')),
    h('div', { style: 'font-size:16px;margin-bottom:10px' }, d.name),
    h('div', { class: 'partdetail' },
      h('div', {}, big, gallery, d.images.length ? null : h('div', { class: 'empty-note' }, 'Resim yok')),
      h('div', {},
        h('div', { class: 'row' }, h('b', {}, 'Depodaki yeri:'), locs.length ? locs : h('span', { class: 'hint' }, 'girilmemiş')),
        h('table', { class: 'facts' }, h('tbody', {}, facts.map(([k, v]) => h('tr', {}, h('td', { class: 'hint' }, k), h('td', {}, String(v)))))),
        info.alternatives?.length ? h('div', { class: 'hint', style: 'margin-top:8px' }, 'Alternatif: ' + info.alternatives.join(' · ')) : null)),
    h('h3', { style: 'margin-top:16px' }, `Uyumlu cihazlar (${d.machines.length})`),
    d.machines.length > 12 ? h('input', { class: 'filter', placeholder: 'Cihaz ara (örn. S8, Q Revo)…', style: 'margin-bottom:8px', oninput: (e) => { mFilter = e.target.value; drawM(); } }) : null,
    d.machines.length ? mBox : h('div', { class: 'hint' }, d.models || 'Bilgi yok')));
}

// CSV içe/dışa aktarma (PN; Ad; Modeller; Not; Konum)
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
  const lines = [['PN', 'Ad', 'Kategori', 'Konum', 'Not'].join(';')].concat(placed.map((p) => [p.pn, p.name, p.category, (idx.locsOf.get(p.id) || []).map(locCode).join(' | '), p.note].map(esc).join(';')));
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'depo-konumlari.csv' }); a.click();
  toast(`Depoda yeri olan ${placed.length} parça dışa aktarıldı`);
}

// ---------- olaylar ----------
$('#tabs').addEventListener('click', (e) => e.target.dataset.view && switchView(e.target.dataset.view));
$('#editMode').addEventListener('change', (e) => { editMode = e.target.checked; selRoom = null; render(); });
$('#search').addEventListener('input', (e) => { query = e.target.value; renderResults(); if (view === 'parts') switchView('depo'); else refreshSearch(false); });
$('#search').addEventListener('focus', renderResults);
$('#search').addEventListener('blur', () => setTimeout(() => ($('#results').hidden = true), 150));
$('#search').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { $('#results').hidden = true; refreshSearch(true); }
  if (e.key === 'Escape') { e.target.value = ''; query = ''; $('#results').hidden = true; refreshSearch(false); }
});
$('#modal').addEventListener('mousedown', (e) => e.target.id === 'modal' && closeModal());
document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('#modal').hidden && closeModal());

// Sunucu hataları zaten ekranda gösterildi; konsolu kirletmesin
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.shown) e.preventDefault(); });

// Çok kullanıcı: başka biri bir şey değiştirirse birkaç saniye içinde ekran yenilenir
setInterval(async () => {
  if (document.hidden || dragging) return;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'search') return; // yazarken bölme
  try {
    const r = await fetch('/api/version').then((x) => x.json());
    if (r.v !== S.v) load();
  } catch {}
}, 4000);

load();

'use strict';
// ---------- Okutarak parça ekleme: konumu ara, koli/çekmece seç, terminalle PN'leri peş peşe okut ----------
// El terminali PN'i klavye gibi yazar (sonunda Enter olabilir de olmayabilir de). Okunan her PN için seçilen bölümde yeni bir yer açılır.
let scanUi = null; // ekran açıkken: { target, kind, log, … }
const scanFold = (s) => norm(s).replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
const SCAN_FULL = /(^|\D)\d{1,2}\D\d{2}\D\d{4}$/; // tamamlanmış PN: Enter göndermeyen terminal için beklemeden kaydedilir
const SCAN_KINDS = { box: 'Koli', drawer: 'Çekmece' };

// Seçilebilecek konumlar: göz, raf üstü/dibi/arkası, karışık sıra, yerdeki alan
function scanPlaces() {
  const main = mainRoom(), roomRank = new Map(S.rooms.map((r, i) => [r.id, i])), rackRank = new Map(S.racks.map((r, i) => [r.id, i]));
  const cells = S.cells.filter((c) => !covered(c)).map((cell) => {
    const rk = idx.rack.get(cell.rack_id), room = rk.room_id !== main ? idx.room.get(rk.room_id)?.name + ' › ' : '';
    return { cell: cell.id, code: room + cellCode(cell), alone: cell.kind === 'mixed', boxOnly: cell.zone !== 'grid', key: [roomRank.get(rk.room_id), rackRank.get(rk.id), zoneOrder[cell.zone], cell.zone === 'grid' ? cellNo(cell, rk) : cell.r] };
  });
  const items = S.roomItems.filter((i) => idx.itemPlace.has(i.id)).map((i) => ({ item: i.id, code: (i.room_id !== main ? idx.room.get(i.room_id)?.name + ' › ' : '') + (i.label || 'Alan'), alone: true, key: [roomRank.get(i.room_id), 999, 0, i.id] }));
  return [...cells, ...items].map((x) => ({ ...x, hay: scanFold(x.code) }))
    .sort((a, b) => { for (let i = 0; i < 4; i++) if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i]; return 0; });
}
const scanSlots = (t) => (t.item ? [idx.itemPlace.get(t.item)].filter(Boolean) : idx.placesOf.get(t.cell) || []);
const scanCount = (t) => sum(scanSlots(t).map((pl) => partsAt(pl.id).length));
function scanSearch(all, text) {
  const toks = String(text).split(/\s+/).map(scanFold).filter(Boolean), full = toks.join('');
  const rank = (x) => (x.hay === full ? 0 : x.hay.startsWith(full) ? 1 : 2);
  return all.filter((x) => toks.every((t) => x.hay.includes(t))).map((x, i) => [rank(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

// Okutma sonucu sesle de duyulur: kaydedildi tek kısa, zaten var / hata kalın
let scanAudio = null;
function scanBeep(ok) {
  navigator.vibrate?.(ok ? 40 : [120, 60, 120]);
  try {
    scanAudio ||= new AudioContext();
    scanAudio.resume?.();
    const o = scanAudio.createOscillator(), g = scanAudio.createGain(), t = scanAudio.currentTime, d = ok ? 0.09 : 0.35;
    o.type = ok ? 'sine' : 'square'; o.frequency.value = ok ? 1500 : 220; g.gain.value = ok ? 0.15 : 0.1;
    o.connect(g).connect(scanAudio.destination); o.start(t); o.stop(t + d);
  } catch {}
}

function openScan(start) {
  const all = scanPlaces();
  const u = { target: null, kind: null, log: [], typing: false, queue: Promise.resolve(), waiting: 0, timer: null, reload: null, dirty: false };
  const key = (t) => (t.item ? 'i' + t.item : 'c' + t.cell);
  const body = h('div', { class: 'scan' });
  const whereBox = h('div', {}), kindBox = h('div', {}), scanBox = h('div', {}), logBox = h('div', {}), hereBox = h('div', {});

  // --- 1. konum ---
  const drawWhere = (choosing) => {
    if (u.target && !choosing) {
      whereBox.replaceChildren(h('div', { class: 'scan-where' }, icon('pin'), h('b', { class: 'grow' }, u.target.code), btn('Değiştir', () => drawWhere(true), 'small')));
      return;
    }
    let sel = 0, shown = [];
    const list = h('div', { class: 'scan-list', role: 'listbox' });
    const draw = () => {
      shown = scanSearch(all, input.value);
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.replaceChildren(...(shown.length ? shown.map((x, i) => h('button', { type: 'button', role: 'option', class: 'scan-opt' + (i === sel ? ' sel' : ''), onclick: () => pick(x) },
        h('b', { class: 'grow' }, x.code), h('span', { class: 'sub' }, scanCount(x) ? `${scanCount(x)} parça` : 'boş'))) : [h('div', { class: 'empty' }, 'Böyle bir yer yok.')]));
    };
    const input = h('input', { class: 'scan-search', placeholder: 'Konum ara: D10, E üst, Yer 1…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Konum ara',
      oninput: () => { sel = 0; draw(); },
      onkeydown: (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (shown[sel]) pick(shown[sel]); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault(); sel = Math.max(0, Math.min(shown.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); draw();
        list.children[sel]?.scrollIntoView({ block: 'nearest' });
      } });
    draw();
    whereBox.replaceChildren(h('div', { class: 'flabel' }, 'Konum'), input, list);
    kindBox.replaceChildren(); scanBox.replaceChildren(); hereBox.replaceChildren();
    input.focus();
  };
  const pick = (t) => {
    u.target = t;
    if (t.boxOnly) u.kind = 'box'; else if (u.wasBoxOnly) u.kind = null; // raf üstünden göze geçince yeniden sorulur
    u.wasBoxOnly = !!t.boxOnly;
    drawWhere(); drawKind(); drawScan(); drawHere();
  };

  // --- 2. koli / çekmece ---
  const drawKind = () => {
    if (u.target.alone || u.target.boxOnly) {
      kindBox.replaceChildren(h('p', { class: 'fhint' }, u.target.alone ? 'Burası tek bölüm; okutulan parçalar doğrudan buraya yazılır.' : 'Her okutulan parça için burada yeni bir koli açılır.'));
      return;
    }
    kindBox.replaceChildren(h('div', { class: 'flabel' }, 'Ürün nerede duruyor?'), h('div', { class: 'scan-kinds' }, Object.entries(SCAN_KINDS).map(([k, t]) =>
      h('button', { type: 'button', class: 'scan-kind' + (u.kind === k ? ' on' : ''), 'aria-pressed': String(u.kind === k), onclick: () => { u.kind = k; drawKind(); drawScan(); } }, icon(k === 'box' ? 'box' : 'layers'), t))));
  };

  // --- 3. okutma ---
  const drawScan = () => {
    if (!u.target.alone && !u.kind) { u.input = null; scanBox.replaceChildren(); return; }
    // ekran klavyesi okutmayı kapatmasın diye kutu klavyesiz açılır; "Elle yaz" klavyeyi getirir
    const input = u.input = h('input', { class: 'scan-in', inputmode: u.typing ? 'decimal' : 'none', placeholder: u.typing ? 'PN yazın: 9.01.4980' : 'Şimdi PN okutun', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'PN',
      oninput: () => {
        clearTimeout(u.timer);
        if (u.typing) return;
        const v = input.value.trim();
        if (SCAN_FULL.test(v) || /^\d{7,8}$/.test(v)) u.timer = setTimeout(send, 250);
      },
      onkeydown: (e) => { if (e.key === 'Enter' || (e.key === 'Tab' && input.value)) { e.preventDefault(); send(); } } });
    const send = () => {
      clearTimeout(u.timer);
      const text = input.value.trim(); input.value = '';
      if (text) submit(text);
    };
    scanBox.replaceChildren(h('div', { class: 'scan-row' }, input,
      u.typing ? btn('Ekle', () => { send(); input.focus(); }, 'primary') : null,
      btn(u.typing ? 'Terminal' : 'Elle yaz', () => { u.typing = !u.typing; drawScan(); }, 'ghost small')));
    input.focus();
  };
  const submit = (text, force) => {
    const t = u.target, kind = t.alone ? null : u.kind; // sırada beklerken konum değişirse okutulduğu yere yazılsın
    u.waiting++;
    u.queue = u.queue.then(async () => {
      let entry;
      try {
        const r = await fetch('/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(t.item ? { place_id: idx.itemPlace.get(t.item)?.id } : { cell_id: t.cell }), kind, pn: text, force: !!force }) });
        const j = await r.json().catch(() => ({}));
        entry = r.ok ? { ...j, target: t } : { error: j.error || 'Kaydedilemedi', text };
      } catch { entry = { error: 'Sunucuya ulaşılamadı, bu parça kaydedilmedi', text, retry: () => submit(text, force) }; }
      u.waiting--;
      if (entry.already) entry.force = () => submit(entry.pn, true);
      if (!entry.error) u.dirty = true;
      scanBeep(!entry.error && !entry.already);
      u.log.unshift(entry);
      drawLog();
      refreshSoon();
    });
  };
  const undo = async (e) => {
    await api('DELETE', `/api/places/${e.place}/parts/${e.part_id}`);
    if (e.created) await api('DELETE', '/api/parts/' + e.part_id); // bu okutmayla açılan parça kaydı da silinir
    e.undone = true; u.dirty = true;
    drawLog(); refreshSoon(); u.input?.focus();
  };
  const drawLog = () => {
    const row = (e, i) => {
      const p = idx.part.get(e.part_id), done = !e.error && !e.already && !e.undone;
      const drop = () => { u.log.splice(u.log.indexOf(e), 1); drawLog(); u.input?.focus(); };
      return h('div', { class: 'scan-item' + (i ? '' : ' last') + (e.error ? ' err' : e.already ? ' warn' : e.undone ? ' gone' : ' ok') },
        p ? thumb(p, i ? 40 : 60) : null,
        h('div', { class: 'grow' },
          h('div', { class: 'pn' }, e.pn || e.text),
          e.error ? h('div', {}, e.error) : h('div', { class: 'sub' }, p?.name || (e.created ? 'Katalogda yok, yeni parça olarak açıldı' : '')),
          e.error ? null : h('div', { class: 'scan-code' }, e.undone ? 'Geri alındı' : e.already ? `Zaten kayıtlı: ${e.code}` : e.code),
          p && e.created && !e.undone ? h('div', { class: 'sub' }, 'Katalogda yoktu, yeni parça olarak açıldı') : null,
          !i && done && e.others?.length ? h('div', { class: 'sub' }, 'Başka yerde de kayıtlı: ' + e.others.slice(0, 3).join(' · ') + (e.others.length > 3 ? ` +${e.others.length - 3}` : '')) : null),
        done ? btn('Geri al', () => undo(e), 'ghost small') : null,
        e.already && !e.single ? btn(`Bir ${u.kind === 'drawer' ? 'çekmece' : 'koli'} daha aç`, () => { drop(); e.force(); }, 'small') : null,
        e.retry ? btn('Yeniden dene', () => { drop(); e.retry(); }, 'small') : null);
    };
    const ok = u.log.filter((e) => !e.error && !e.already && !e.undone).length;
    logBox.replaceChildren(...(u.log.length ? [h('div', { class: 'mhead' }, `Bu oturumda eklenen: ${ok}`), ...u.log.slice(0, 60).map(row)] : []));
  };

  // --- seçilen yerde şu an kayıtlı olanlar ---
  const drawHere = () => {
    if (!u.target) return;
    const list = scanSlots(u.target).flatMap((pl) => partsAt(pl.id).map((p) => ({ pl, p })));
    const out = (x) => confirm(`${x.p.pn} buradan çıkarılsın mı?`) && api('DELETE', `/api/places/${x.pl.id}/parts/${x.p.id}`).then(load);
    const open = hereBox.querySelector('details')?.open;
    hereBox.replaceChildren(list.length ? h('details', { class: 'scan-here', open: !!open }, h('summary', {}, `${u.target.code}: kayıtlı ${list.length} parça`),
      h('ul', { class: 'plist' }, list.map((x) => h('li', {}, thumb(x.p, 40), h('div', { class: 'grow' }, h('div', { class: 'pn' }, x.p.pn), h('div', { class: 'sub' }, x.p.name), h('div', { class: 'sub' }, placeSub(x.pl))), btn('Çıkar', () => out(x), 'ghost small'))))) : '');
  };
  // peş peşe okuturken her seferinde bütün depo yeniden indirilmesin
  const refreshSoon = () => { clearTimeout(u.reload); u.reload = setTimeout(() => { if (scanUi === u && !u.waiting) { u.dirty = false; load(); } }, 1200); };

  body.append(h('div', { class: 'sheet-h' }, h('div', { class: 'sheet-t' }, h('h3', {}, 'Okutarak parça ekle')), h('div', { class: 'sheet-a' }, btn('Bitti', () => closeModal(), 'primary'))),
    whereBox, kindBox, scanBox, logBox, hereBox);
  openModal(body, () => { drawLog(); drawHere(); }, 'sheet');
  scanUi = u;
  const first = start && all.find((x) => key(x) === key(start));
  if (first) pick(first); else drawWhere(true);
}
function scanClosed() {
  const u = scanUi; if (!u) return;
  scanUi = null; clearTimeout(u.reload);
  if (u.dirty || u.waiting) u.queue.then(load);
}
// Kutu odağı kaybettiyse (ekrana dokunuldu) okutulan yine kutuya düşsün
document.addEventListener('keydown', (e) => {
  if (!scanUi?.input || e.ctrlKey || e.altKey || e.metaKey || !/^\d$/.test(e.key)) return;
  if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
  scanUi.input.focus();
}, true);

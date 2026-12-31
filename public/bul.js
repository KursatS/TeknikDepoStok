'use strict';
// "Parçayı bul" yardımcıları: modele göre arama ve rafta olmayan PN'in karşılığı.
// app.js'deki S, idx, h, btn gibi ortak şeyleri kullanır; yalnız çağrıldıklarında çalışır.

// ---------- modele göre ----------
// "Q-Revo S", "q revo s", "QRevo S" hepsi aynı anahtar: qrevos
const modelKey = (label) => norm(String(label).replace(/\+/g, 'plus'));
// Türkiye'de çok satılanlar listesindeki sırası; listede olmayan en sona
const popRank = (key) => idx.popular.get(key) ?? Infinity;

// Aramanın içinde bir model adı geçiyor mu? "qrevo s ana fırça" -> { key: 'qrevos', rest: ['ana','fırça'] }
function parseModelQuery(qs) {
  const raw = cleanQuery(qs).split(/[\s\-]+/).filter(modelKey), toks = raw.map(modelKey); // raw: ekranda yazıldığı gibi görünsün
  for (let len = toks.length; len > 0; len--) {
    for (let i = 0; i + len <= toks.length; i++) {
      const key = toks.slice(i, i + len).join('');
      if (key.length >= 2 && /[a-z]/.test(key) && idx.modelName.has(key)) return { key, before: raw.slice(0, i), after: raw.slice(i + len), rest: [...raw.slice(0, i), ...raw.slice(i + len)] };
    }
  }
  return null;
}

// Modele uyan, rafta bulunan parçalar (kendisi rafta yoksa raftaki alternatifi)
function shelfForModel(key) {
  if (idx.shelfCache.has(key)) return idx.shelfCache.get(key);
  const out = new Map();
  for (const p of S.parts) {
    if (!p._mk.has(key)) continue;
    if (placesOfPart(p.id).length) out.set(p.id, p);
    else for (const a of whereIs(p.id).alt) out.set(a.part.id, a.part);
  }
  const list = [...out.values()].sort((a, b) => (a.category || 'zz').localeCompare(b.category || 'zz', 'tr') || shortName(a).localeCompare(shortName(b), 'tr'));
  idx.shelfCache.set(key, list);
  return list;
}

// Seçili kategori ve yazılan metne göre süzülmüş liste. f: { model, cat, text }
function modelList(f) {
  const m = partMatcher(f.text);
  const list = shelfForModel(f.model).filter((p) => (!f.cat || (p.category || 'Diğer') === f.cat) && m.test(p));
  return m.empty ? list : list.map((p) => [m.rank(p), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); // "anakart": önce anakartın kendisi
}

// Arama listesinin başında gösterilecek model satırları
function modelSuggestions(qs) {
  const pm = parseModelQuery(qs);
  const full = cleanQuery(qs).split(/[\s\-]+/).map(modelKey).join('');
  const keys = [];
  if (pm) keys.push(pm.key);
  if (full.length >= 3 && /[a-z]/.test(full)) {
    const more = [...idx.modelName.keys()].filter((k) => k !== pm?.key && k.startsWith(full));
    keys.push(...more.sort((a, b) => (popRank(a) - popRank(b)) || shelfForModel(b).length - shelfForModel(a).length).slice(0, 4));
  }
  // "s7 max anakart": S7 Max diye bir model yoksa adı böyle başlayanlar da önerilsin (S7 MaxV · anakart)
  const near = new Map();
  if (pm?.after.length && !idx.modelName.has(full)) {
    const start = pm.key + modelKey(pm.after[0]), text = [...pm.before, ...pm.after.slice(1)].join(' ');
    for (const k of [...idx.modelName.keys()].filter((k) => k.startsWith(start) && !keys.includes(k)).sort((a, b) => popRank(a) - popRank(b) || 0).slice(0, 4)) near.set(k, text);
  }
  const text = pm ? pm.rest.join(' ') : '';
  const row = (key, t) => {
    const m = partMatcher(t);
    return { key, label: idx.modelName.get(key), text: t, n: modelList({ model: key, text: t }).length, all: partsForModel(key).filter(m.test).length };
  };
  return [...keys.map((key, i) => row(key, i === 0 && pm ? text : '')), ...[...near].map(([key, t]) => row(key, t))]
    .filter((m) => m.n || m.all);
}

// "Ana fırça kapağı · Pearl S · Global" -> "Ana fırça kapağı"
function shortName(p) {
  const n = String(p.name || '');
  if (n.includes(' · ')) return n.split(' · ')[0];
  const seg = n.split('-');
  return (seg.length >= 3 ? seg.slice(1, -1).join('-') : n).trim() || p.pn;
}

const photo = (p) => (p.img ? h('img', { class: 'mtile-img', src: imgUrl(p.img, true), loading: 'lazy', alt: '' }) : h('div', { class: 'mtile-img none' }, 'resim yok'));

// Modelin parçaları: kategori düğmeleri + resimli kutular. f yerinde güncellenir; onChange raflardaki ışıkları yeniler.
function modelView(f, { onOpen, onChange }) {
  const all = shelfForModel(f.model);
  const cats = new Map();
  for (const p of all) cats.set(p.category || 'Diğer', (cats.get(p.category || 'Diğer') || 0) + 1);
  const chips = h('div', { class: 'catchips' });
  const grid = h('div', { class: 'mtiles' });
  const draw = () => {
    const list = modelList(f);
    chips.replaceChildren(...[['', 'Tümü', all.length], ...[...cats].sort((a, b) => b[1] - a[1]).map(([c, n]) => [c, c, n])].map(([v, t, n]) =>
      h('button', { type: 'button', class: 'catchip' + ((f.cat || '') === v ? ' on' : ''), onclick: () => { f.cat = v; draw(); onChange?.(); } }, `${t} ${n}`)));
    grid.replaceChildren(...(list.length ? list.map((p) => {
      const pl = placesOfPart(p.id)[0];
      return h('button', { type: 'button', class: 'mtile', title: `${p.pn}\n${p.name}`, onclick: () => onOpen(p) },
        photo(p), h('span', { class: 'mtile-name' }, shortName(p)), h('span', { class: 'mtile-pn' }, p.pn), h('span', { class: 'mtile-loc' }, locCode(pl)));
    }) : [h('div', { class: 'mempty' }, 'Bu süzgeçte parça yok.')]));
  };
  const filter = h('input', { type: 'search', class: 'mfilter', value: f.text || '', placeholder: 'İçinde ara: fırça, sensör, kapak…', oninput: (e) => { f.text = e.target.value; draw(); onChange?.(); } });
  draw();
  return h('div', { class: 'modelview' }, filter, chips, grid);
}

// ---------- parça hangi modellere uyuyor ----------
const FITS_SHOWN = 8;
function fitsLine(p) {
  const abc = (a, b) => idx.modelName.get(a).localeCompare(idx.modelName.get(b), 'en', { numeric: true, sensitivity: 'base' });
  const keys = [...p._mk].sort((a, b) => (popRank(a) - popRank(b)) || abc(a, b));
  if (!keys.length) return null;
  const names = keys.map((k) => idx.modelName.get(k));
  // Çok satılan varsa açıkta yalnız onlar durur; adı bilinmeyen sürümler "+N model daha"nın arkasında
  const popular = keys.filter((k) => idx.popular.has(k)).length;
  const shown = Math.min(popular || FITS_SHOWN, FITS_SHOWN);
  const chip = (n) => h('span', { class: 'fit' }, n);
  const box = h('div', { class: 'fits' }, h('span', { class: 'fits-t' }, 'Uyduğu modeller'), names.slice(0, shown).map(chip));
  if (names.length > shown) {
    const more = h('button', { type: 'button', class: 'fit more', onclick: () => more.replaceWith(...names.slice(shown).map(chip)) }, `+${names.length - shown} model daha`);
    box.append(more);
  }
  return box;
}

// ---------- "burada yok" ----------
const missingSince = (placeId, partId) => idx.missing.get(`${placeId}:${partId}`) || '';
const missingEntries = () => S.placeParts.filter((x) => x.missing && idx.part.has(x.part_id)).sort((a, b) => b.missing.localeCompare(a.missing));
const dayText = (iso) => new Date(iso).toLocaleDateString('tr', { day: 'numeric', month: 'long' });

async function setMissing(placeId, partId, missing) {
  await api('PUT', `/api/places/${placeId}/parts/${partId}/missing`, { missing });
  await load();
  toast(missing ? 'İşaretlendi: burada yok' : 'İşaret kaldırıldı');
}

// Parça başka yerde bulundu: yeni yeri seçtir, kaydı oraya taşı
function foundElsewhere(part, from, after) {
  const was = found;
  const onPick = async (to) => {
    if (to === from) return setMissing(from, part.id, false);
    await api('POST', `/api/places/${from}/move`, { to, part_ids: [part.id] });
    await load();
    toast(`${part.pn} artık ${locCode(to)}`);
    if (after) after(); else if (!mobile && was) showFound(was);
  };
  const title = `${part.pn} nerede çıktı?`;
  if (mobile) mPickPlace(title, onPick);
  else choosePlace({ title, sub: 'Kayıtlı yeri: ' + locCode(from), exclude: [from], pickLabel: `${part.pn}: bulduğunuz yere tıklayın`, onPick });
}

// Yer kartının altındaki düğmeler
function checkRow(part, placeId) {
  const since = missingSince(placeId, part.id);
  const elsewhere = btn('Başka yerde buldum', () => foundElsewhere(part, placeId), 'small', 'move');
  if (!since) return h('div', { class: 'check-row' }, btn('Burada yok', () => setMissing(placeId, part.id, true), 'small', 'x'), elsewhere);
  return h('div', { class: 'gone' }, h('div', {}, h('b', {}, 'Burada yok'), ` diye işaretlendi (${dayText(since)})`),
    h('div', { class: 'check-row' }, elsewhere, btn('Buradaymış', () => setMissing(placeId, part.id, false), 'small')));
}

// İşaretlenenlerin toplu listesi (boş bir vakitte düzeltmek için)
function showMissing() {
  const list = missingEntries();
  openSheet(h('div', {}, sheetHead('Yerinde bulunamayanlar', list.length ? `${list.length} kayıt` : null),
    list.length ? h('ul', { class: 'plist' }, list.map((x) => {
      const part = idx.part.get(x.part_id);
      return h('li', { class: 'gone-li' }, thumb(part, 44),
        h('div', { class: 'grow' }, h('b', {}, part.pn), h('div', { class: 'sub' }, shortName(part)), h('div', { class: 'sub' }, `${locCode(x.place_id)} · ${dayText(x.missing)}`),
          h('div', { class: 'check-row' },
            btn('Başka yerde buldum', () => foundElsewhere(part, x.place_id, showMissing), 'small', 'move'),
            btn('Buradaymış', () => setMissing(x.place_id, part.id, false), 'small'),
            btn('Kaydı sil', async () => {
              if (!confirm(`${part.pn} için ${locCode(x.place_id)} kaydı silinsin mi?`)) return;
              await api('DELETE', `/api/places/${x.place_id}/parts/${part.id}`);
              await load();
            }, 'small danger'))));
    })) : h('div', { class: 'empty' }, '“Burada yok” denilen parça kalmadı.')), showMissing);
}

// ---------- rafta olmayan PN ----------
function copyText(text) {
  const done = () => toast(`${text} kopyalandı`);
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done);
  const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = text;
  document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); done();
}

// Teknisyenin PN'i rafta yok ama bağlı olduğu bir parça rafta: bizim PN'imizi büyük göster
function oursBlock(p, w, { actions, canEdit }) {
  const mine = new Map();
  for (const a of w.alt) { if (!mine.has(a.part.id)) mine.set(a.part.id, { part: a.part, places: [] }); mine.get(a.part.id).places.push(a.place); }
  return [h('div', { class: 'nostock' }, h('b', {}, p.pn), ' rafta yok. Bizdeki karşılığı:'),
    ...[...mine.values()].slice(0, 3).map(({ part, places }) => {
      const link = (idx.aliasesOf.get(part.id) || []).find((a) => a.alias === p.pn);
      return h('div', { class: 'ours' },
        h('div', { class: 'ours-h' }, thumb(part, 64),
          h('div', { class: 'grow' }, h('div', { class: 'ours-pn' }, part.pn), h('div', { class: 'ours-name' }, part.name)),
          btn('Kopyala', () => copyText(part.pn), 'small', 'copy')),
        places.slice(0, 3).map((pl, i) => locCard(pl, i ? 'Başka bir yerde daha:' : null, [actions?.(pl), checkRow(part, pl)])),
        link && canEdit ? h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await api('DELETE', '/api/aliases/' + link.id); await load(); toast('Eşleştirme kaldırıldı'); } }, 'Yanlış eşleştirmişim, kaldır') : null);
    })];
}

// Hiçbir bağlantı yok: raftaki benzer parçaları resimleriyle öner
const similarCache = new Map(); // parça id -> { v, list }
function suggestBlock(p, { onShow, canEdit, rerender }) {
  let c = similarCache.get(p.id);
  if (!c || c.v !== S.v) {
    c = { v: S.v, list: c?.list ?? null };
    similarCache.set(p.id, c);
    api('GET', `/api/parts/${p.id}/similar`).then((list) => { c.list = list; rerender(); }, () => { c.list = []; rerender(); });
  }
  const head = h('div', { class: 'nostock' }, h('b', {}, p.pn), ' rafta yok.');
  const target = p.img ? h('div', { class: 'wanted' }, h('img', { src: imgUrl(p.img), alt: '' }), h('span', {}, 'Teknisyenin istediği parça')) : null;
  if (!c.list) return [head, target, h('div', { class: 'mempty' }, 'Raftaki benzerleri aranıyor…')];
  const list = c.list.map((s) => ({ ...s, part: idx.part.get(s.id) })).filter((s) => s.part && placesOfPart(s.id).length);
  const same = async (other) => {
    if (!confirm(`${p.pn} ile ${other.pn} aynı parça olarak kaydedilsin mi?\nBundan sonra ${p.pn} aranınca bizdeki ${other.pn} çıkar.`)) return;
    await api('POST', `/api/parts/${other.id}/aliases`, { alias: p.pn, note: 'elle eşleştirildi' });
    await load(); toast('Kaydedildi, bir daha sormayacağım');
  };
  if (!list.length) return [head, target, h('div', { class: 'mempty' }, 'Rafta buna benzeyen bir parça bulamadım.')];
  return [head, target,
    h('div', { class: 'sug-title' }, 'Rafta buna benzeyenler. Resmi karşılaştırın:'),
    ...list.map((s) => h('div', { class: 'sug' + (s.strong ? ' strong' : '') },
      h('div', { class: 'sug-h' }, thumb(s.part, 76),
        h('div', { class: 'grow' }, h('div', { class: 'ours-pn' }, s.part.pn), h('div', { class: 'ours-name' }, s.part.name),
          h('div', { class: 'sug-loc' }, icon('pin'), locCode(placesOfPart(s.id)[0])))),
      h('div', { class: 'why' }, s.reasons.map((r) => h('span', { class: 'why-t ' + (r.ok === true ? 'yes' : r.ok === false ? 'no' : '') }, r.text))),
      h('div', { class: 'mloc-actions' },
        btn('Yerini göster', () => onShow(s.part), 'small', 'pin'),
        btn('Kopyala', () => copyText(s.part.pn), 'small', 'copy'),
        canEdit ? btn('Bu, aynı parça', () => same(s.part), 'small primary') : null)))];
}

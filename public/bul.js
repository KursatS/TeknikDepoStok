'use strict';
// "Parçayı bul" yardımcıları: modele göre arama ve rafta olmayan PN'in karşılığı.
// app.js'deki S, idx, h, btn gibi ortak şeyleri kullanır; yalnız çağrıldıklarında çalışır.

// ---------- modele göre ----------
// "Q-Revo S", "q revo s", "QRevo S" hepsi aynı anahtar: qrevos
const modelKey = (label) => norm(String(label).replace(/\+/g, 'plus'));

// Aramanın içinde bir model adı geçiyor mu? "qrevo s ana fırça" -> { key: 'qrevos', rest: ['ana','fırça'] }
function parseModelQuery(qs) {
  const toks = String(qs || '').split(/[\s\-]+/).map(modelKey).filter(Boolean);
  for (let len = toks.length; len > 0; len--) {
    for (let i = 0; i + len <= toks.length; i++) {
      const key = toks.slice(i, i + len).join('');
      if (key.length >= 2 && /[a-z]/.test(key) && idx.modelName.has(key)) return { key, rest: [...toks.slice(0, i), ...toks.slice(i + len)] };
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
  const toks = String(f.text || '').split(/\s+/).map(norm).filter(Boolean);
  return shelfForModel(f.model).filter((p) => (!f.cat || p.category === f.cat) && toks.every((t) => p._hay.includes(t)));
}

// Arama listesinin başında gösterilecek model satırları
function modelSuggestions(qs) {
  const pm = parseModelQuery(qs);
  const full = String(qs || '').split(/[\s\-]+/).map(modelKey).join('');
  const keys = [];
  if (pm) keys.push(pm.key);
  if (full.length >= 3 && /[a-z]/.test(full)) {
    const more = [...idx.modelName.keys()].filter((k) => k !== pm?.key && k.startsWith(full) && shelfForModel(k).length);
    keys.push(...more.sort((a, b) => shelfForModel(b).length - shelfForModel(a).length).slice(0, 4));
  }
  const text = pm && pm.rest.length ? pm.rest.join(' ') : '';
  return keys.map((key, i) => {
    const t = i === 0 && pm ? text : '';
    return { key, label: idx.modelName.get(key), text: t, n: modelList({ model: key, text: t }).length };
  }).filter((m) => m.n);
}

// "Ana fırça kapağı · Pearl S · Global" -> "Ana fırça kapağı"
function shortName(p) {
  const n = String(p.name || '');
  if (n.includes(' · ')) return n.split(' · ')[0];
  const seg = n.split('-');
  return (seg.length >= 3 ? seg.slice(1, -1).join('-') : n).trim() || p.pn;
}

const photo = (p) => (p.img ? h('img', { class: 'mtile-img', src: imgUrl(p.img), loading: 'lazy', alt: '' }) : h('div', { class: 'mtile-img none' }, 'resim yok'));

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
        locCard(places[0], null, actions?.(places[0])),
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

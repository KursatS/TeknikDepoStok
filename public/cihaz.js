'use strict';
// Cihaz görünümü: seçilen modelin bütün parçaları resimleriyle tek ekranda.
// Teknisyenin getirdiği parçayla fotoğrafları karşılaştırmak için. app.js ve bul.js'deki ortak şeyleri kullanır.

let device = store.get('device', null); // bilgisayarda açık olan: { model, cat, text, shelf }
let devicePick = false; // bilgisayarda cihaz seçme ekranı açık mı

// Modele uyan bütün parçalar: katalogdakiler + rafta duran alternatifleri
function partsForModel(key) {
  const cacheKey = 'all:' + key;
  if (!idx.shelfCache.has(cacheKey)) idx.shelfCache.set(cacheKey, [...new Set([...shelfForModel(key), ...S.parts.filter((p) => p._mk.has(key))])]);
  return idx.shelfCache.get(cacheKey);
}
// f: { model, cat, text, shelf }; raftakiler ve resmi olanlar önce
function deviceList(f) {
  const m = partMatcher(f.text);
  const order = (p) => (placesOfPart(p.id).length ? 0 : 4) + (p.img ? 0 : 2) + p._rg;
  return (f.shelf ? shelfForModel(f.model) : partsForModel(f.model))
    .filter((p) => (!f.cat || (p.category || 'Diğer') === f.cat) && m.test(p))
    .map((p) => [m.empty ? 0 : m.rank(p), order(p), shortName(p), p])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2], 'tr')).map((x) => x[3]);
}

// ---------- cihaz seçme ----------
function devicePicker(onPick) {
  const popular = idx.models.filter(([k]) => idx.popular.has(k)).sort((a, b) => popRank(a[0]) - popRank(b[0]));
  const box = h('div', {});
  const chip = ([k, m]) => h('button', { type: 'button', class: 'devchip', onclick: () => onPick(k) }, m.label);
  const draw = (text) => {
    const key = modelKey(cleanQuery(text));
    const hit = key ? idx.models.filter(([k]) => k.includes(key)).sort((a, b) => b[0].startsWith(key) - a[0].startsWith(key) || popRank(a[0]) - popRank(b[0]) || 0) : [];
    box.replaceChildren(...(key
      ? [hit.length ? h('div', { class: 'devchips' }, hit.map(chip)) : h('div', { class: 'mempty' }, 'Bu adla bir cihaz yok.')]
      : [popular.length ? h('h3', { class: 'devsec' }, 'Çok gelenler') : null, popular.length ? h('div', { class: 'devchips' }, popular.map(chip)) : null,
        h('h3', { class: 'devsec' }, 'Bütün cihazlar'), idx.models.length ? h('div', { class: 'devchips' }, idx.models.map(chip)) : h('div', { class: 'mempty' }, 'Katalogda cihaz bilgisi yok.')].filter(Boolean)));
  };
  const inp = h('input', { type: 'search', class: 'mfilter', placeholder: 'Cihaz ara: q8 max, saros 10…', autocomplete: 'off', oninput: (e) => draw(e.target.value),
    onkeydown: (e) => { if (e.key === 'Enter') box.querySelector('.devchip')?.click(); } });
  draw('');
  return h('div', { class: 'devpick' }, inp, box);
}

// ---------- resimli parça listesi ----------
// onOpen(part): "Yerini göster"; onChange: süzgeç değişince
function deviceParts(f, { onOpen, onChange }) {
  const chips = h('div', { class: 'catchips' }), body = h('div', {}), count = h('span', { class: 'count' });
  const tile = (p, list) => {
    const w = whereIs(p.id), own = w.own[0], alt = w.alt[0];
    return h('button', { type: 'button', class: 'mtile' + (own == null && !alt ? ' off' : ''), title: `${p.pn}\n${p.name}`, onclick: () => openPhotos(list, list.indexOf(p), onOpen) },
      photo(p), h('span', { class: 'mtile-name' }, shortName(p)), h('span', { class: 'mtile-pn' }, p.pn),
      h('span', { class: 'mtile-loc' }, own != null ? whereText(own, p.id) : alt ? `Alternatif: ${whereText(alt.place, alt.part.id)}` : 'Rafta yok'));
  };
  const draw = () => {
    const all = deviceList({ ...f, cat: '' });
    const cats = new Map();
    for (const p of all) push(cats, p.category || 'Diğer', p);
    const order = [...cats].sort((a, b) => b[1].length - a[1].length);
    if (f.cat && !cats.has(f.cat)) order.push([f.cat, []]);
    const list = f.cat ? cats.get(f.cat) || [] : order.flatMap((x) => x[1]);
    chips.replaceChildren(...[['', 'Tümü', all.length], ...order.map(([c, l]) => [c, c, l.length])].map(([v, t, n]) =>
      h('button', { type: 'button', class: 'catchip' + ((f.cat || '') === v ? ' on' : ''), onclick: () => { f.cat = v; draw(); onChange?.(); } }, `${t} ${n}`)));
    count.textContent = `${list.length} parça`;
    const grid = (l) => h('div', { class: 'devgrid' }, l.map((p) => tile(p, list)));
    // parça adı yazıldıysa en uygun olan en üstte dursun diye kategorilere bölünmez
    const flat = f.cat || (f.text || '').trim();
    body.replaceChildren(...(!list.length ? [h('div', { class: 'mempty' }, f.shelf ? 'Rafta böyle bir parça yok. “Bütün parçalar”a da bakın.' : 'Böyle bir parça yok.')]
      : flat ? [grid(f.cat ? list : all)] : order.flatMap(([c, l]) => [h('h3', { class: 'devsec' }, c, h('span', {}, String(l.length))), grid(l)])));
  };
  const scope = h('div', { class: 'seg devscope' }, [[false, 'Bütün parçalar'], [true, 'Rafta olanlar']].map(([v, t]) =>
    h('button', { type: 'button', class: !!f.shelf === v ? 'on' : '', onclick: (e) => {
      f.shelf = v; for (const b of scope.children) b.classList.toggle('on', b === e.currentTarget);
      draw(); onChange?.();
    } }, t)));
  const filter = h('input', { type: 'search', class: 'mfilter', value: f.text || '', placeholder: 'İçinde ara: anakart, fırça, sensör…', oninput: (e) => { f.text = e.target.value; draw(); onChange?.(); } });
  draw();
  return h('div', { class: 'devparts' }, h('div', { class: 'devbar' }, filter, scope, count), chips, body);
}

// ---------- bilgisayar ekranı ----------
function openDevice(f) {
  device = { cat: '', text: '', shelf: !!device?.shelf, ...f }; devicePick = false;
  store.set('device', device);
  found = null; query = ''; $('#search').value = ''; $('#results').hidden = true;
  document.body.classList.remove('searching');
  closeModal(); renderAnswer();
  switchView('device');
  window.scrollTo(0, 0);
}
function renderDevice() {
  const root = $('#view-device');
  if (!device || devicePick || !idx.modelName.has(device.model)) {
    root.replaceChildren(h('h2', { class: 'devname' }, 'Hangi cihaz?'), devicePicker((model) => openDevice({ model })));
    return;
  }
  const f = device;
  root.replaceChildren(
    h('div', { class: 'devhead' }, h('h2', { class: 'devname' }, idx.modelName.get(f.model)), btn('Başka cihaz seç', () => { devicePick = true; renderDevice(); $('#view-device .mfilter').focus(); }, '', 'search')),
    deviceParts(f, {
      onChange: () => store.set('device', f),
      onOpen: (p) => { const back = { ...f, device: true, y: window.scrollY }; gotoPart(p); found.back = back; renderAnswer(); },
    }));
}

// ---------- büyük resim: parçayı elindekiyle karşılaştırma ----------
let photosClose = null;
function closePhotos() { photosClose?.(); }
function openPhotos(list, at, onOpen) {
  closePhotos();
  const box = h('div', { class: 'photos', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Parça resmi', tabindex: '-1' });
  const back = document.activeElement;
  const go = (d) => { const to = at + d; if (to >= 0 && to < list.length) { at = to; draw(); } };
  const keys = (e) => {
    if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') leave(); else go(e.key === 'ArrowLeft' ? -1 : 1);
  };
  photosClose = () => { photosClose = null; box.remove(); document.removeEventListener('keydown', keys, true); if (back?.isConnected) back.focus({ preventScroll: true }); };
  // telefonda geri tuşu yalnız resmi kapatsın
  const leave = () => (mobile ? history.back() : closePhotos());
  const draw = () => {
    const p = list[at], w = whereIs(p.id);
    const big = p.img ? h('img', { class: 'photos-big', src: imgUrl(p.img), alt: shortName(p) }) : h('div', { class: 'photos-big none' }, 'Resim yok');
    const more = h('div', { class: 'photos-more' });
    box.replaceChildren(
      h('div', { class: 'photos-top' }, h('span', { class: 'grow' }, `${at + 1} / ${list.length}`), btn('', leave, 'icon ghost', 'x', 'Kapat (Esc)')),
      h('div', { class: 'photos-mid' }, big),
      more,
      h('div', { class: 'photos-info' },
        h('div', { class: 'photos-name' }, p.name), h('div', { class: 'photos-pn' }, p.pn),
        h('div', { class: 'photos-loc' }, w.own.length ? [icon('pin'), w.own.slice(0, 3).map((l) => whereText(l, p.id)).join('  ·  ')]
          : w.alt.length ? [icon('link'), `Alternatif ${w.alt[0].part.pn}: ${whereText(w.alt[0].place, w.alt[0].part.id)}`] : 'Rafta yok'),
        h('div', { class: 'photos-act' },
          btn('Önceki', () => go(-1), '', 'left'), btn('Sonraki', () => go(1), '', 'right'),
          btn('PN kopyala', () => copyText(p.pn), '', 'copy'),
          btn(w.own.length || w.alt.length ? 'Yerini göster' : 'Benzerine bak', () => { closePhotos(); onOpen(p); }, 'primary', 'pin'))));
    const [prev, next] = box.querySelectorAll('.photos-act .btn');
    prev.disabled = at === 0; next.disabled = at === list.length - 1;
    box.focus({ preventScroll: true });
    // parçanın katalogdaki diğer resimleri
    api('GET', `/api/parts/${p.id}/detail`).then((d) => {
      if (!more.isConnected || d.images.length < 2) return;
      more.replaceChildren(...d.images.map((src) => h('button', { type: 'button', onclick: () => { big.src = imgUrl(src); } }, h('img', { src: imgUrl(src, true), alt: '' }))));
    }).catch(() => {});
  };
  let x0 = null;
  box.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 && !e.target.closest('.photos-more') ? e.touches[0].clientX : null; }, { passive: true });
  box.addEventListener('touchend', (e) => {
    if (x0 == null || (window.visualViewport?.scale ?? 1) > 1.05) return; // yakınlaştırılmış resim kaydırılıyor
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 60) go(dx > 0 ? -1 : 1);
  });
  document.addEventListener('keydown', keys, true);
  document.body.append(box);
  if (mobile) history.pushState({ ...history.state, photos: true }, '');
  draw();
}

// ---------- telefon ekranı ----------
// Parçaya gidip geri gelince süzgeç ve kaydırma yeri kaybolmasın
const keepDevice = (f) => history.replaceState({ mpart: { ...f, y: window.scrollY } }, '');
function mobileDevice(f, extra) {
  const view = deviceParts(f, {
    onChange: () => { store.set('mShelf', !!f.shelf); keepDevice(f); extra?.onChange?.(); },
    onOpen: (p) => { rememberSearch(p); openM(p.id, true); }, // resmin geçmiş kaydının yerine; geri tuşu doğrudan listeye döner
  });
  view.addEventListener('click', (e) => { if (e.target.closest('.mtile')) keepDevice(f); }, true);
  return view;
}

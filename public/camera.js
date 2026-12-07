'use strict';
// Kamerayla canlı parça tanıma: kameradaki parçanın görüntüsü katalog fotoğraflarıyla karşılaştırılır.
// Barkod/yazı okunmaz; tamamen görsel benzerlik. Sonuçlar "en olası adaylar" listesidir.
(() => {
  let cam = null; // { stream, video, timer, paused, ema: Map }
  let modelList = null;
  const CROP = 0.7; // kılavuz kare, görüntü genişliğinin %70'i (style.css .guide ile aynı)

  function stop() {
    if (!cam) return;
    cam.stopped = true;
    clearTimeout(cam.timer);
    cam.stream?.getTracks().forEach((t) => t.stop());
    cam = null;
  }

  async function open() {
    stop();
    const st = await fetch('/api/camera/status').then((r) => r.json()).catch(() => ({}));
    const httpsUrl = `https://${location.hostname}:${(Number(location.port) || 80) + 1}`;
    const problems = [];
    if (!st.installed) problems.push('Kamera tanıma paketi kurulu değil. Sunucu bilgisayarında proje klasöründeki "kamera-hazirla.bat" dosyasını çalıştırın.');
    else if (!st.indexed) problems.push('Katalog fotoğraflarının görsel indeksi henüz oluşturulmamış. Sunucu bilgisayarında "kamera-hazirla.bat" dosyasını çalıştırın, bitince sunucuyu yeniden başlatın.');
    if (st.error) problems.push('Hata: ' + st.error);

    const results = h('div', { class: 'camres' }, h('div', { class: 'empty-note' }, 'Parçayı sarı karenin içine tutun…'));
    const status = h('span', { class: 'live' }, 'CANLI');
    const video = h('video', { autoplay: true, muted: true, playsinline: true });
    video.muted = true; video.playsInline = true;
    const view = h('div', { class: 'camview' }, video, h('div', { class: 'guide' }), status);

    // filtreler: cihaz modeli ve kategori (aday sayısını daraltır, doğruluğu artırır)
    const modelIn = h('input', { list: 'camModels', placeholder: 'Cihaz modeli (isteğe bağlı, örn. S8)', style: 'width:220px', value: store.get('camModel', '') });
    const dl = h('datalist', { id: 'camModels' });
    const cats = [...new Set(S.parts.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    const catSel = h('select', {}, h('option', { value: '' }, 'Tüm kategoriler'), cats.map((c) => h('option', { value: c, selected: c === store.get('camCat', '') }, c)));
    const resetEma = () => { if (cam) cam.ema.clear(); };
    modelIn.addEventListener('change', () => { store.set('camModel', modelIn.value); resetEma(); });
    catSel.addEventListener('change', () => { store.set('camCat', catSel.value); resetEma(); });
    if (!modelList) modelList = await fetch('/api/models').then((r) => r.json()).catch(() => []);
    dl.replaceChildren(...modelList.map((m) => h('option', { value: m })));

    const pauseBtn = h('button', { class: 'btn ghost small' }, '⏸ Dondur');
    const head = h('div', { class: 'row' }, h('h3', { style: 'margin:0' }, 'Kamerayla parça tanı'), h('span', { style: 'flex:1' }),
      modelIn, dl, catSel, pauseBtn, h('button', { class: 'btn ghost small', onclick: () => { stop(); closeModal(); } }, 'Kapat'));
    const note = h('div', { class: 'hint', style: 'margin:6px 0 10px' },
      'Parçayı sade bir zeminde, sarı karenin ortasına ve yakın tutun. Liste kesin sonuç değil, en çok benzeyen katalog parçalarıdır; resmine bakıp doğrulayın. Cihaz modelini seçmek doğruluğu çok artırır.');

    if (problems.length) {
      openModal(h('div', {}, head, problems.map((p) => h('div', { class: 'empty-note', style: 'color:var(--danger)' }, p))));
      return;
    }
    openModal(h('div', {}, head, note, h('div', { class: 'camwrap' }, view, results)));

    // Tarayıcılar kamerayı yalnızca https:// veya localhost üzerinde açar.
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      view.replaceChildren(h('div', { class: 'empty-note', style: 'color:#fff;padding:16px' },
        'Bu adresten kamera açılamıyor (tarayıcı güvenlik kuralı). Telefonda veya başka bilgisayarda şu adresi kullanın: ', h('b', {}, httpsUrl),
        h('div', { style: 'margin-top:8px' }, 'İlk açılışta "bağlantı gizli değil" uyarısı çıkarsa "Gelişmiş → Devam et" deyin (kendi sunucunuzun sertifikası).')));
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
    } catch (e) {
      view.replaceChildren(h('div', { class: 'empty-note', style: 'color:#fff;padding:16px' }, 'Kamera açılamadı: ' + (e.name === 'NotAllowedError' ? 'izin verilmedi. Adres çubuğundaki kamera simgesinden izin verin.' : e.message)));
      return;
    }
    video.srcObject = stream;
    cam = { stream, video, timer: 0, paused: false, ema: new Map(), stopped: false };
    const me = cam;
    pauseBtn.onclick = () => {
      me.paused = !me.paused;
      pauseBtn.textContent = me.paused ? '▶ Devam' : '⏸ Dondur';
      status.textContent = me.paused ? 'DONDURULDU' : 'CANLI';
      status.classList.toggle('paused', me.paused);
      me.paused ? video.pause() : video.play();
      if (!me.paused) tick();
    };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 336;
    const ctx = canvas.getContext('2d');

    async function tick() {
      if (me.stopped) return;
      // pencere kapandıysa veya içerik değiştiyse kamerayı bırak
      if ($('#modal').hidden || !document.body.contains(video)) return stop();
      if (me.paused) return;
      if (video.readyState < 2) { me.timer = setTimeout(tick, 200); return; }
      try {
        // ekranda görünen sarı karenin videodaki karşılığını kes
        const W = video.clientWidth, H = video.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
        const scale = Math.max(W / vw, H / vh);
        const side = Math.min((CROP * W) / scale, vw, vh);
        ctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, 336, 336);
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
        const qs = new URLSearchParams({ model: modelIn.value.trim(), category: catSel.value });
        const r = await fetch('/api/identify?' + qs, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
        const j = await r.json();
        if (me.stopped) return;
        if (!r.ok) { results.replaceChildren(h('div', { class: 'empty-note', style: 'color:var(--danger)' }, j.error || 'Hata')); me.timer = setTimeout(tick, 2000); return; }
        update(j.results || []);
      } catch (e) {
        if (me.stopped) return;
        results.replaceChildren(h('div', { class: 'empty-note', style: 'color:var(--danger)' }, 'Sunucuya ulaşılamadı: ' + e.message));
      }
      me.timer = setTimeout(tick, 150);
    }

    // titremeyi azaltmak için skorları kareler arasında yumuşat
    function update(list) {
      const seen = new Set();
      for (const x of list) {
        seen.add(x.pn);
        const cur = me.ema.get(x.pn);
        me.ema.set(x.pn, { ...x, s: cur ? cur.s * 0.6 + x.score * 0.4 : x.score * 0.7 });
      }
      for (const [pn, v] of me.ema) if (!seen.has(pn)) { v.s *= 0.75; if (v.s < 0.2) me.ema.delete(pn); }
      const top = [...me.ema.values()].sort((a, b) => b.s - a.s).slice(0, 6);
      if (!top.length) { results.replaceChildren(h('div', { class: 'empty-note' }, 'Eşleşme yok. Filtreleri kontrol edin.')); return; }
      results.replaceChildren(...top.map((x) => {
        const p = idx.part.get(x.part_id) || { id: x.part_id, pn: x.pn, name: x.name, img: x.img };
        const w = whereIs(x.part_id);
        const locs = w.own.length ? w.own : w.alt.map((a) => a.place);
        const pct = Math.max(3, Math.min(100, Math.round(((x.s - 0.5) / 0.45) * 100)));
        return h('div', { class: 'cr', title: 'Parça detayını aç', onclick: () => { stop(); showPart(x.part_id); } },
          h('img', { class: 'thumb', src: imgUrl(x.img), alt: '', style: 'width:64px;height:64px' }),
          h('div', { style: 'flex:1;min-width:0' },
            h('div', {}, h('b', { style: 'color:var(--glow)' }, x.pn), ' ', h('span', {}, p.name)),
            h('div', { class: 'hint', style: 'font-size:12px' }, x.category || ''),
            h('div', { style: 'margin-top:3px' }, locs.length
              ? locs.map((l) => h('span', { class: 'pill', onclick: (e) => { e.stopPropagation(); stop(); gotoPart(p); } }, (w.own.length ? '' : 'Alternatif · ') + locCode(l)))
              : h('span', { class: 'hint', style: 'font-size:12px' }, 'Depoda yeri girilmemiş')),
            h('div', { class: 'bar', title: `benzerlik ${x.s.toFixed(3)}` }, h('i', { style: `width:${pct}%` }))));
      }));
    }
    video.addEventListener('loadeddata', () => tick(), { once: true });
  }

  $('#camBtn').addEventListener('click', () => open().catch((e) => toast(e.message, true)));
  // pencere başka yoldan kapanırsa kamerayı kapat
  new MutationObserver(() => { if (cam && ($('#modal').hidden || !document.body.contains(cam.video))) stop(); })
    .observe($('#modal'), { attributes: true, childList: true, subtree: true });
})();

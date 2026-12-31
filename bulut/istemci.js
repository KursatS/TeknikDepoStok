// Bulut sürümünün tarayıcı tarafı (yalnız Netlify'daki sayfaya eklenir, ofisteki sürümde yoktur).
// app.js'in /api isteklerini karşılar: depo verisi Firestore'dan anlık gelir, değişiklikler giriş bilgisiyle sunucuya gider.
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, doc, onSnapshot, getDocFromCache, getDocFromServer, terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { gunzipSync, strFromU8 } from 'fflate';

const gercekFetch = window.fetch.bind(window);
const ac = (bytes) => JSON.parse(strFromU8(gunzipSync(bytes)));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return document.importNode(t.content.firstChild, true); };
const yaz = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const yanit = (veri, kod = 200) => new Response(JSON.stringify(veri), { status: kod, headers: { 'Content-Type': 'application/json' } });

let ayar, auth, fs, rol = '';
let yer = null;            // depo/yer belgesinin son hali: { v, veri, taban, listeN }
let liste = null;          // { taban, parcalar }
let bekleyen = [];         // yeni sürümü bekleyenler
let girildi;
const giris = new Promise((r) => { girildi = r; });

// ---------- giriş ekranı ----------
const kutu = el(`<div class="giris" hidden><form class="panel">
  <div class="brand"><span class="logo" aria-hidden="true">TD</span><span class="brand-name">TeknikDepo</span></div>
  <p class="giris-not" role="status"></p>
  <label class="giris-alan">E-posta<input type="email" name="eposta" autocomplete="username" required></label>
  <label class="giris-alan">Şifre<input type="password" name="sifre" autocomplete="current-password" required></label>
  <button class="btn primary" type="submit">Giriş yap</button>
  <button class="linkbtn" type="button" name="unuttum">Şifremi unuttum</button>
  <button class="btn ghost" type="button" name="cik" hidden>Başka hesapla gir</button>
</form></div>`);
const form = kutu.querySelector('form'), not = kutu.querySelector('.giris-not');
document.body.append(kutu);
function girisGoster(mesaj = '', hesapVar = false) {
  not.textContent = mesaj; kutu.hidden = false;
  for (const a of form.querySelectorAll('.giris-alan, [type=submit], [name=unuttum]')) a.hidden = hesapVar;
  form.elements.cik.hidden = !hesapVar;
}
const HATALAR = {
  'auth/invalid-credential': 'E-posta veya şifre yanlış', 'auth/wrong-password': 'E-posta veya şifre yanlış', 'auth/user-not-found': 'E-posta veya şifre yanlış',
  'auth/too-many-requests': 'Çok fazla deneme yapıldı, biraz sonra yeniden deneyin', 'auth/network-request-failed': 'İnternet bağlantısı yok', 'auth/user-disabled': 'Bu hesap kapatılmış', 'auth/invalid-email': 'E-posta adresi geçersiz',
};
const hata = (e) => HATALAR[e.code] || 'Giriş yapılamadı';
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = form.querySelector('[type=submit]'); b.disabled = true; not.textContent = '';
  try { await signInWithEmailAndPassword(auth, form.elements.eposta.value.trim(), form.elements.sifre.value); form.elements.sifre.value = ''; }
  catch (x) { not.textContent = hata(x); }
  b.disabled = false;
});
form.elements.unuttum.addEventListener('click', async () => {
  const m = form.elements.eposta.value.trim();
  if (!m) { not.textContent = 'Önce e-posta adresinizi yazın'; return; }
  try { await sendPasswordResetEmail(auth, m); not.textContent = 'Bu adres kayıtlıysa şifre yenileme bağlantısı gönderildi'; } catch (x) { not.textContent = hata(x); }
});
async function cikis() {
  yer = null;
  await signOut(auth).catch(() => {});
  await terminate(fs).then(() => clearIndexedDbPersistence(fs)).catch(() => {}); // cihazda depo verisi kalmasın
  location.reload();
}
form.elements.cik.addEventListener('click', cikis);

// ---------- Firebase ----------
async function basla() {
  try {
    ayar = await gercekFetch('/api/ayar').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    try { localStorage.setItem('bulut-ayar', JSON.stringify(ayar)); } catch {}
  } catch {
    try { ayar = JSON.parse(localStorage.getItem('bulut-ayar')); } catch {}
    if (!ayar) { girisGoster('Sunucuya ulaşılamadı. Sayfayı yenileyin.', true); form.elements.cik.hidden = true; return; }
  }
  const app = initializeApp({ apiKey: ayar.anahtar, projectId: ayar.proje, authDomain: `${ayar.proje}.firebaseapp.com` });
  auth = getAuth(app); auth.languageCode = 'tr';
  // depo verisi cihazda da saklanır: açılış hızlı olur, okuma sayısı düşer
  fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (ayar.demo) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(fs, '127.0.0.1', 8080); }

  let dinleme = null;
  onAuthStateChanged(auth, async (u) => {
    dinleme?.(); dinleme = null;
    if (!u) { if (yer) location.reload(); else girisGoster(); return; } // oturum kapandı: ekrandaki veri kalmasın
    let r = null;
    try { r = (await u.getIdTokenResult()).claims.rol; if (!r) r = (await u.getIdTokenResult(true)).claims.rol; } catch (e) { girisGoster(hata(e)); return; }
    if (!r) { girisGoster(`${u.email} hesabına henüz yetki verilmemiş.`, true); return; }
    rol = r; document.body.classList.toggle('salt-bakan', rol === 'bakan');
    kutu.hidden = true;
    dinleme = onSnapshot(doc(fs, 'depo/yer'), (s) => {
      if (!s.exists()) { if (!s.metadata.fromCache) girisGoster('Depo verisi henüz yüklenmemiş.', true); return; }
      const d = s.data();
      if (yer && d.v <= yer.v) return;
      yer = { v: d.v, veri: ac(d.data.toUint8Array()), taban: d.taban, listeN: d.listeN };
      girildi();
      bekleyen = bekleyen.filter((b) => (b.v <= yer.v ? (b.coz(), false) : true));
    }, (e) => { console.error(e); girisGoster('Depo verisi okunamadı. Çıkıp yeniden giriş yapın.', true); });
  });
}
const surumBekle = (v) => (yer && yer.v >= v ? Promise.resolve() : new Promise((coz) => { bekleyen.push({ v, coz }); setTimeout(coz, 6000); }));

async function listeAl(taban, n) {
  if (liste?.taban === taban) return liste.parcalar;
  const ds = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const ref = doc(fs, `katalog/${taban}-liste-${i}`);
    const d = await getDocFromCache(ref).catch(() => null) || await getDocFromServer(ref);
    if (!d.exists()) throw new Error('Katalog eksik');
    return d.data().data.toUint8Array();
  }));
  const hepsi = new Uint8Array(ds.reduce((a, d) => a + d.length, 0));
  let o = 0; for (const d of ds) { hepsi.set(d, o); o += d.length; }
  liste = { taban, parcalar: ac(hepsi) };
  return liste.parcalar;
}

async function durum() {
  await giris;
  const y = yer, d = y.veri;
  const taban = await listeAl(y.taban, y.listeN);
  const degisen = new Set([...d.silinen, ...d.parts.map((p) => p.id)]);
  const parts = degisen.size ? taban.filter((p) => !degisen.has(p.id))
    .concat(d.parts.map((p) => ({ id: p.id, pn: p.pn, name: p.name, en: p.name_en, models: p.models, note: p.note, category: p.category, img: p.img })))
    .sort((a, b) => (a.pn < b.pn ? -1 : a.pn > b.pn ? 1 : 0)) : taban;
  return { ...d.ekran, v: y.v, parts, places: d.places, placeParts: d.place_parts, aliases: d.part_aliases.slice().sort((a, b) => (a.alias < b.alias ? -1 : 1)), groups: d.gruplar, catalogAvailable: false };
}

async function istek(yol, secenek = {}) {
  await giris;
  const gonder = async (yeni) => {
    const headers = new Headers(secenek.headers);
    headers.set('Authorization', 'Bearer ' + await auth.currentUser.getIdToken(yeni));
    return gercekFetch(yol, { ...secenek, headers });
  };
  let r;
  try { r = await gonder(false); if (r.status === 401) r = await gonder(true); }
  catch (e) {
    if (/^auth\//.test(e.code || '') && e.code !== 'auth/network-request-failed') { cikis(); return yanit({ error: 'Oturum kapandı, yeniden giriş yapın' }, 401); }
    return yanit({ error: 'İnternet bağlantısı yok, işlem kaydedilmedi' }, 503);
  }
  const v = Number(r.headers.get('X-Surum'));
  if (v) await surumBekle(v); // ardından okunan veri bu değişikliği içersin
  return r;
}

window.fetch = (kaynak, secenek) => {
  const yol = typeof kaynak === 'string' ? kaynak : '';
  if (!yol.startsWith('/api/')) return gercekFetch(kaynak, secenek);
  if (yol === '/api/state') return durum().then((d) => yanit(d));
  if (yol === '/api/version') return giris.then(() => yanit({ v: yer.v }));
  return istek(yol, secenek);
};

// ---------- app.js'in kullandıkları ----------
const ROL_ADI = { bakan: 'Yalnız bakar', duzenleyen: 'Düzenler', yonetici: 'Yönetici' };
async function kullanicilar() {
  const cagir = async (method, uid, govde) => {
    const r = await fetch('/api/kullanicilar' + (uid ? '/' + uid : ''), { method, body: govde && JSON.stringify(govde) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'Hata', true); throw new Error(j.error); }
    return j;
  };
  const dene = (fn) => async (...a) => { try { await fn(...a); } catch {} };
  const sec = (deger, degisince) => { const s = el(`<select aria-label="Yetki">${Object.entries(ROL_ADI).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`); if (deger != null) s.value = deger; if (degisince) s.onchange = degisince; return s; };
  const ciz = dene(async () => {
    const hepsi = await cagir('GET');
    const govde = el('<div class="kullanicilar"><h2>Kullanıcılar</h2><div class="liste"></div><h3>Yeni kullanıcı</h3></div>');
    for (const u of hepsi) {
      const ben = u.uid === auth.currentUser.uid;
      const satir = el(`<div class="kullanici"><span>${yaz(u.eposta)}${ben ? ' (siz)' : ''}</span></div>`);
      if (ben) satir.append(ROL_ADI[u.rol] || '');
      else {
        const s = sec(u.rol, dene(async () => { await cagir('PUT', u.uid, { rol: s.value }); toast('Yetki değişti'); }));
        const sil = el('<button type="button" class="btn small ghost">Sil</button>');
        sil.onclick = dene(async () => { if (confirm(`${u.eposta} silinsin mi?`)) { await cagir('DELETE', u.uid); ciz(); } });
        satir.append(s, sil);
      }
      govde.querySelector('.liste').append(satir);
    }
    const f = el('<form class="kullanici-ekle"><input type="email" name="eposta" placeholder="E-posta" aria-label="E-posta" required autocomplete="off"><input type="text" name="sifre" placeholder="Şifre (en az 6 karakter)" aria-label="Şifre" minlength="6" required autocomplete="off"><button class="btn primary" type="submit">Ekle</button></form>');
    const yeniRol = sec('bakan'); f.lastChild.before(yeniRol);
    f.onsubmit = (e) => { e.preventDefault(); dene(async () => { await cagir('POST', '', { eposta: f.elements.eposta.value, sifre: f.elements.sifre.value, rol: yeniRol.value }); toast('Kullanıcı eklendi'); ciz(); })(); };
    govde.append(f);
    openModal(govde);
  });
  ciz();
}

window.TD_BULUT = {
  resim: (rel, kucuk) => `${ayar.resim}/${kucuk ? 'k' : 'b'}/${rel}.webp`,
  yedek: async () => {
    const r = await fetch('/api/backup');
    if (!r.ok) { toast((await r.json().catch(() => ({}))).error || 'Yedek alınamadı', true); return; }
    const url = URL.createObjectURL(new Blob([gunzipSync(new Uint8Array(await r.arrayBuffer()))]));
    const a = el('<a></a>'); a.href = url; a.download = `depo-yedek-${new Date().toISOString().slice(0, 10)}.db`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  menu: () => [...(rol === 'yonetici' ? [['Kullanıcılar', 'gear', kullanicilar]] : []), ['Çıkış yap', 'right', cikis]],
};
basla();

// Bulut sürümünün tarayıcı tarafı (yalnız Netlify'daki sayfaya eklenir, ofisteki sürümde yoktur).
// app.js'in /api isteklerini karşılar: depo verisi Firestore'dan anlık gelir, değişiklikler sunucuya gider.
// Giriş, sayfa açılmadan önce tarayıcının şifre penceresinde yapılır (netlify/giris.mjs).
import { initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, connectAuthEmulator, signInWithCustomToken } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, doc, onSnapshot, getDocFromCache, getDocFromServer } from 'firebase/firestore';
import { gunzipSync, strFromU8 } from 'fflate';

const gercekFetch = window.fetch.bind(window);
const ac = (bytes) => JSON.parse(strFromU8(gunzipSync(bytes)));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return document.importNode(t.content.firstChild, true); };
const yanit = (veri, kod = 200) => new Response(JSON.stringify(veri), { status: kod, headers: { 'Content-Type': 'application/json' } });

let ayar, fs;
let yer = null;            // depo/yer belgesinin son hali: { v, veri, taban, listeN }
let liste = null;          // { taban, parcalar }
let bekleyen = [];         // yeni sürümü bekleyenler
let girildi;
const giris = new Promise((r) => { girildi = r; });

// ---------- açılış ekranı ----------
const kutu = el('<div class="acilis"><p role="status">Depo açılıyor…</p></div>');
document.body.append(kutu);
const acilis = (mesaj) => { kutu.firstChild.textContent = mesaj; kutu.hidden = false; };

// ---------- Firebase ----------
async function basla() {
  try {
    ayar = await gercekFetch('/api/ayar').then((r) => { if (!r.ok) throw new Error('ayar ' + r.status); return r.json(); });
    const app = initializeApp({ apiKey: ayar.anahtar, projectId: ayar.proje });
    const auth = initializeAuth(app, { persistence: inMemoryPersistence }); // izin cihazda saklanmaz, her açılışta yenilenir
    // depo verisi cihazda da saklanır: açılış hızlı olur, okuma sayısı düşer
    fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    if (ayar.demo) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(fs, '127.0.0.1', 8080); }
    await signInWithCustomToken(auth, ayar.izin);
  } catch (e) { console.error(e); acilis('Sunucuya bağlanılamadı. İnternet bağlantısını denetleyip sayfayı yenileyin.'); return; }
  onSnapshot(doc(fs, 'depo/yer'), (s) => {
    if (!s.exists()) { if (!s.metadata.fromCache) acilis('Depo verisi henüz yüklenmemiş.'); return; }
    const d = s.data();
    if (yer && d.v <= yer.v) return;
    yer = { v: d.v, veri: ac(d.data.toUint8Array()), taban: d.taban, listeN: d.listeN };
    kutu.hidden = true;
    girildi();
    bekleyen = bekleyen.filter((b) => (b.v <= yer.v ? (b.coz(), false) : true));
  }, (e) => { console.error(e); acilis('Depo verisi okunamadı. Sayfayı yenileyin.'); });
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

async function istek(yol, secenek) {
  await giris;
  let r;
  try { r = await gercekFetch(yol, secenek); }
  catch { return yanit({ error: 'İnternet bağlantısı yok, işlem kaydedilmedi' }, 503); }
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
window.TD_BULUT = {
  resim: (rel, kucuk) => `${ayar.resim}/${kucuk ? 'k' : 'b'}/${rel}.webp`,
  yedek: async () => {
    const r = await fetch('/api/backup');
    if (!r.ok) { toast((await r.json().catch(() => ({}))).error || 'Yedek alınamadı', true); return; }
    const url = URL.createObjectURL(new Blob([gunzipSync(new Uint8Array(await r.arrayBuffer()))]));
    const a = el('<a></a>'); a.href = url; a.download = `depo-yedek-${new Date().toISOString().slice(0, 10)}.db`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};
basla();

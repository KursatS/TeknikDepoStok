// Katalog fotoğraflarının görsel indeksini oluşturur (bir kez çalıştırılır; kamera-hazirla.bat).
// Kullanım: node tools/build-index.js [--limit N] [--model Xenova/...]
// Yarıda kesilirse kaldığı yerden devam eder.
const fs = require('node:fs');
const path = require('node:path');
const cam = require('./camera');

const ROOT = path.join(__dirname, '..');
const catalog = require('./catalog');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const LIMIT = Number(arg('--limit', 0));
const MODEL = arg('--model', cam.MODEL_ID);
const padPn = (code) => String(code).split('.').map((g, i) => g.padStart([1, 2, 4][i] || g.length, '0')).join('.').replace(/^0+(\d)\./, '$1.');

(async () => {
  if (!catalog.packages().length) { console.error('Katalog paketi bulunamadı (export/ veya katalog/<paket>/).'); process.exit(1); }
  const data = catalog.merged(); // tüm paketler; resim yolları paket önekli (export/images/..., katalog/<paket>/images/...)
  let items = [];
  for (const m of data.materials) for (const img of m.images || []) items.push([padPn(m.code), img]);
  if (LIMIT) items = items.slice(0, LIMIT);
  fs.mkdirSync(cam.MODEL_DIR, { recursive: true });

  // önceki yarım çalışmadan devam
  const partJson = path.join(cam.MODEL_DIR, 'katalog-index.partial.json');
  const partBin = path.join(cam.MODEL_DIR, 'katalog-index.partial.f32');
  let done = [], vecs = [], dim = 0;
  // yeni katalog paketi eklendiyse: mevcut indeks korunur, yalnız yeni fotoğraflar taranır
  if (!fs.existsSync(partJson) && fs.existsSync(cam.INDEX_JSON) && fs.existsSync(cam.INDEX_BIN)) {
    fs.copyFileSync(cam.INDEX_JSON, partJson); fs.copyFileSync(cam.INDEX_BIN, partBin);
  }
  if (fs.existsSync(partJson) && fs.existsSync(partBin)) {
    const pj = JSON.parse(fs.readFileSync(partJson, 'utf8'));
    if (pj.model === MODEL) {
      done = pj.items; dim = pj.dim;
      const b = fs.readFileSync(partBin);
      vecs = [new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice()];
      console.log(`Kaldığı yerden devam: ${done.length} fotoğraf hazır.`);
    }
  }
  const doneSet = new Set(done.map((x) => x[1]));
  const todo = items.filter((x) => !doneSet.has(x[1]));

  console.log(`Model yükleniyor: ${MODEL} (ilk seferde indirilir)…`);
  const { T } = await cam.getExtractor(MODEL);
  const t0 = Date.now();
  let batch = [], fails = 0;
  const flush = () => {
    if (!batch.length) return;
    vecs.push(...batch.map((b) => b.v));
    done.push(...batch.map((b) => b.item));
    batch = [];
    const all = concat(vecs, dim); vecs = [all];
    fs.writeFileSync(partBin, Buffer.from(all.buffer, all.byteOffset, all.byteLength));
    fs.writeFileSync(partJson, JSON.stringify({ model: MODEL, dim, items: done }));
  };
  for (let i = 0; i < todo.length; i++) {
    const [pn, rel] = todo[i];
    try {
      const img = await T.RawImage.read(catalog.resolveImage(rel));
      const v = await cam.embed(img, MODEL);
      dim = v.length;
      batch.push({ v, item: [pn, rel] });
    } catch (e) { fails++; }
    if (batch.length >= 200) flush();
    if ((i + 1) % 100 === 0 || i === todo.length - 1) {
      const rate = (i + 1) / ((Date.now() - t0) / 1000);
      const left = Math.round((todo.length - i - 1) / rate / 60);
      process.stdout.write(`\r${done.length + batch.length}/${items.length} fotoğraf  (~${left} dk kaldı)   `);
    }
  }
  flush();
  const all = concat(vecs, dim);
  fs.writeFileSync(cam.INDEX_BIN, Buffer.from(all.buffer, all.byteOffset, all.byteLength));
  fs.writeFileSync(cam.INDEX_JSON, JSON.stringify({ model: MODEL, dim, created: new Date().toISOString(), items: done }));
  fs.rmSync(partJson, { force: true }); fs.rmSync(partBin, { force: true });
  console.log(`\nTamam: ${done.length} fotoğraf indekslendi` + (fails ? `, ${fails} okunamadı` : '') + '. Sunucuyu yeniden başlatın.');
})().catch((e) => { console.error('\nHata:', e.message); process.exit(1); });

function concat(arrs, dim) {
  const n = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}

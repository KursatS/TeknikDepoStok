// Kamera ile görsel parça tanıma.
// Katalogdaki tüm parça fotoğraflarının "görsel parmak izi" (embedding) bir kez hesaplanır (tools/build-index.js),
// kameradan gelen her kare aynı modelle işlenip en benzer katalog fotoğrafları bulunur.
// Tamamen yerel çalışır; model ilk kurulumda bir kez indirilir.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MODEL_DIR = path.join(ROOT, 'models');
const INDEX_JSON = path.join(MODEL_DIR, 'katalog-index.json');
const INDEX_BIN = path.join(MODEL_DIR, 'katalog-index.f32');
// Varsayılan model: CLIP ViT-B/32 (genel nesne benzerliği). Ortam değişkeniyle değiştirilebilir.
const MODEL_ID = process.env.KAMERA_MODEL || 'Xenova/clip-vit-base-patch32';

const state = { extractor: null, loading: null, index: null, error: '', partMap: null };

function installed() {
  try { require.resolve('@huggingface/transformers', { paths: [ROOT] }); return true; } catch { return false; }
}

async function getTransformers() {
  const T = await import('@huggingface/transformers');
  T.env.cacheDir = path.join(MODEL_DIR, 'cache');
  return T;
}

// Modeli bir kez yükle (aynı anda gelen istekler aynı yüklemeyi bekler)
async function getExtractor(modelId = MODEL_ID) {
  if (state.extractor) return state.extractor;
  if (!state.loading) {
    state.loading = (async () => {
      const T = await getTransformers();
      const ex = await T.pipeline('image-feature-extraction', modelId, { dtype: 'fp32' });
      state.extractor = { ex, T };
      return state.extractor;
    })().catch((e) => { state.loading = null; throw e; });
  }
  return state.loading;
}

// Görüntü -> birim uzunlukta vektör
async function embed(image, modelId) {
  const { ex } = await getExtractor(modelId);
  const out = await ex(image);
  const dims = out.dims;
  let v;
  if (dims.length === 3) v = out.data.slice(0, dims[2]); // [1, token, d] -> CLS
  else v = out.data.slice(0, dims[dims.length - 1]);
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const r = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) r[i] = v[i] / n;
  return r;
}

function loadIndex() {
  if (!fs.existsSync(INDEX_JSON) || !fs.existsSync(INDEX_BIN)) return null;
  const meta = JSON.parse(fs.readFileSync(INDEX_JSON, 'utf8'));
  const buf = fs.readFileSync(INDEX_BIN);
  const vec = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  if (vec.length !== meta.items.length * meta.dim) throw new Error('Kamera indeksi bozuk; kamera-hazirla.bat ile yeniden oluşturun');
  return { ...meta, vec };
}

function status() {
  return {
    installed: installed(),
    indexed: !!state.index,
    images: state.index ? state.index.items.length : 0,
    model: state.index ? state.index.model : MODEL_ID,
    ready: !!state.extractor,
    error: state.error,
  };
}

async function init() {
  if (!installed()) return;
  try {
    state.index = loadIndex();
    if (state.index) await getExtractor(state.index.model); // modeli önceden ısıt
  } catch (e) { state.error = e.message; }
}

// PN -> parça bilgisi (filtre ve sonuç gösterimi için)
function partMap(db) {
  if (state.partMap) return state.partMap;
  const m = new Map();
  for (const p of db.prepare(`SELECT id, pn, name, category, models, json_extract(images, '$[0]') AS img FROM parts`).all()) m.set(p.pn, p);
  // eski indeks dosyalarında PN 09.01.4980 biçimindedir
  for (const p of [...m.values()]) m.set('0' + p.pn, p);
  state.partMap = m;
  return m;
}

async function identify(jpeg, filters, db) {
  if (!installed()) throw Object.assign(new Error('Kamera tanıma kurulu değil: proje klasöründe "npm install" çalıştırın'), { code: 503 });
  if (!state.index) {
    state.index = loadIndex();
    if (!state.index) throw Object.assign(new Error('Katalog indeksi yok: kamera-hazirla.bat dosyasını çalıştırın'), { code: 503 });
  }
  const { T } = await getExtractor(state.index.model);
  const img = await T.RawImage.fromBlob(new Blob([jpeg]));
  const q = await embed(img, state.index.model);
  const { vec, dim, items } = state.index;
  const parts = partMap(db);
  const model = (filters.model || '').toLowerCase().trim();
  const category = filters.category || '';
  // her fotoğrafla benzerlik; parça başına en yüksek skor
  const best = new Map();
  for (let i = 0; i < items.length; i++) {
    const pn = items[i][0];
    const p = parts.get(pn);
    if (!p) continue;
    if (category && p.category !== category) continue;
    if (model && !p.models.toLowerCase().includes(model)) continue;
    let s = 0;
    const o = i * dim;
    for (let k = 0; k < dim; k++) s += q[k] * vec[o + k];
    const cur = best.get(pn);
    if (!cur || s > cur.score) best.set(pn, { score: s, img: items[i][1] });
  }
  const top = [...best.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 12);
  return {
    results: top.map(([pn, r]) => {
      const p = parts.get(pn);
      return { part_id: p.id, pn, name: p.name, category: p.category, img: r.img, score: Math.round(r.score * 1000) / 1000 };
    }),
  };
}

module.exports = { init, status, identify, embed, getExtractor, getTransformers, MODEL_ID, MODEL_DIR, INDEX_JSON, INDEX_BIN, get partMap() { return state.partMap; }, set partMap(v) { state.partMap = v; } };

// Katalog paketleri: export/ klasörü ve katalog/<paket-adı>/ klasörleri.
// Her paket aynı biçimdedir: roborock_data.json + images/ (bkz. export/SCHEMA.md).
// Yeni bir model çıktığında yeni paket katalog/ altına konur (programdan "Katalog paketi yükle" ile de olur);
// içe aktarırken tüm paketler birleştirilir, aynı PN sonraki pakette varsa bilgileri güncellenir.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const EXPORT_DIR = process.env.EXPORT_DIR || path.join(ROOT, 'export');
const KATALOG_DIR = path.join(ROOT, 'katalog');
const DATA = 'roborock_data.json';

function packages() {
  const out = [];
  if (fs.existsSync(path.join(EXPORT_DIR, DATA))) out.push({ name: 'export', dir: EXPORT_DIR, prefix: 'export' });
  if (fs.existsSync(KATALOG_DIR)) {
    const dirs = fs.readdirSync(KATALOG_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
    for (const d of dirs) if (fs.existsSync(path.join(KATALOG_DIR, d, DATA))) out.push({ name: d, dir: path.join(KATALOG_DIR, d), prefix: 'katalog/' + d });
  }
  return out;
}
const readData = (p) => JSON.parse(fs.readFileSync(path.join(p.dir, DATA), 'utf8'));

function packageInfo() {
  return packages().map((p) => {
    try {
      const d = readData(p);
      const st = fs.statSync(path.join(p.dir, DATA));
      return { name: p.name, materials: (d.materials || []).length, machines: (d.machines || []).length, generated: d.meta?.generated_at || '', updated: st.mtime.toISOString() };
    } catch (e) { return { name: p.name, error: 'Okunamadı: ' + e.message }; }
  });
}

const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const union = (a = [], b = []) => [...new Set([...(a || []), ...(b || [])])];

// Tüm paketleri tek katalogda birleştir
function merged() {
  const machines = new Map(), materials = new Map();
  for (const p of packages()) {
    const d = readData(p);
    for (const m of d.machines || []) machines.set(m.code, { ...machines.get(m.code), ...m });
    for (const m of d.materials || []) {
      if (!m || !m.code) continue;
      const imgs = (m.images || []).map((r) => p.prefix + '/' + String(r).replace(/\\/g, '/'));
      const prev = materials.get(m.code);
      if (!prev) { materials.set(m.code, { ...m, images: imgs }); continue; }
      const next = { ...prev };
      for (const [k, v] of Object.entries(m)) if (!empty(v)) next[k] = v;
      next.images = imgs.length ? imgs : prev.images;
      next.compatible_machine_codes = union(prev.compatible_machine_codes, m.compatible_machine_codes);
      next.alternatives = union(prev.alternatives, m.alternatives);
      materials.set(m.code, next);
    }
  }
  return { machines: [...machines.values()], materials: [...materials.values()] };
}

// /img/ sonrası yol -> diskteki dosya (yalnızca katalog klasörlerindeki resimler)
function resolveImage(rel) {
  rel = String(rel).replace(/\\/g, '/');
  let file;
  if (rel.startsWith('export/')) file = path.join(EXPORT_DIR, rel.slice(7));
  else if (rel.startsWith('katalog/')) file = path.join(KATALOG_DIR, rel.slice(8));
  else file = path.join(EXPORT_DIR, rel); // eski kayıtlar: images/...
  file = path.normalize(file);
  const inside = [EXPORT_DIR, KATALOG_DIR].some((r) => file.startsWith(path.normalize(r) + path.sep));
  if (!inside || !/\.(jpe?g|png|webp|gif)$/i.test(file)) return null;
  return file;
}

// Programdan yüklenen paket dosyasını katalog/<paket>/ altına yaz
const safePkg = (s) => String(s || '').trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '').slice(0, 60);
function uploadTarget(pkg, rel) {
  const name = safePkg(pkg);
  if (!name || name === 'export') return null;
  const r = path.normalize(String(rel || '').replace(/\\/g, '/')).replace(/^[/\\]+/, '');
  if (r.split(/[/\\]/).includes('..')) return null;
  const ok = r === DATA || /^images[/\\].+\.(jpe?g|png|webp|gif)$/i.test(r) || r === 'SCHEMA.md';
  if (!ok) return null;
  const dest = path.join(KATALOG_DIR, name, r);
  if (!dest.startsWith(path.join(KATALOG_DIR, name) + path.sep)) return null;
  return dest;
}

module.exports = { ROOT, EXPORT_DIR, KATALOG_DIR, packages, packageInfo, merged, resolveImage, uploadTarget, safePkg };

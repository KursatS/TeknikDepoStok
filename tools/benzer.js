'use strict';
// Rafta olmayan bir PN için raftaki muhtemel karşılıkları bulur.
// Katalogdaki İngilizce ad, uyduğu cihazlar, renk, ağırlık ve ölçüye bakar. Sonuç öneridir; son kararı kullanıcı verir.

// Aynı şeyin katalogda farklı yazılışları tek kelimeye indirilir
const SYNONYMS = [
  [/\bkey board\b/g, 'keyboard'],
  [/\b(pcba|pcb|plate)\b/g, 'board'],
  [/\b(dust (barrel|bucket))\b/g, 'dustbin'],
  [/\bshrapnel( structure)?\b/g, 'contact'],
  [/\brag\b/g, 'mop cloth'],
  [/\bdrag board\b/g, 'mop cloth mount'],
  [/\bbrush roller\b/g, 'rolling brush'],
  [/\blaser head\b/g, 'lds'],
  [/\bpile searching\b/g, 'pile finding'],
  [/\b(main control board|main board|mainboard|mother ?board|main pcb)\b/g, 'mainboard'],
  [/\b(dirty water|waste water|sewage|sewer|dirt water)\b/g, 'dirtywater'],
  [/\b(clean water|clear water|fresh water)\b/g, 'cleanwater'],
  [/\b(dust ?bin|dust box|dust container|dustbox)\b/g, 'dustbin'],
  [/\b(user manual|instruction manual|instructions?( book)?|manual)\b/g, 'manual'],
  [/\b(power cord|power line|power cable)\b/g, 'powercord'],
  [/\b(main brush|rolling brush|roller brush|mid brush)\b/g, 'mainbrush'],
  [/\b(side brush|edge brush)\b/g, 'sidebrush'],
  [/\b(gear ?box)\b/g, 'gearbox'],
  [/\b(housing|casing|shell)\b/g, 'shell'],
  [/\b(wire|wiring|harness|cable)\b/g, 'harness'],
  [/\b(lid)\b/g, 'cover'],
  [/\b(bucket)\b/g, 'tank'],
  [/\b(trim|decoration|decorative)\b/g, 'decor'],
  [/\b(laser ranging( module)?|laser distance( sensor)?)\b/g, 'lds'],
  [/\b(collision|crash|bumper|impact)\b/g, 'bumper'],
  [/\b(aftermarket|after[- ]sales?|service)\b/g, ' '],
];
const STOP = new Set(['assembly', 'assy', 'asm', 'as', 'component', 'components', 'spare', 'part', 'parts', 'kit', 'unit', 'group', 'for', 'the', 'of', 'with', 'and', 'a', 'an', 'version', 'new', 'null']);
const COLORS = { white: 'beyaz', black: 'siyah', grey: 'gri', gray: 'gri', silver: 'gümüş', gold: 'altın', blue: 'mavi', pink: 'pembe', green: 'yeşil', red: 'kırmızı', beige: 'bej', brown: 'kahve', purple: 'mor', yellow: 'sarı', orange: 'turuncu' };
const REGION = /^(global|mainland|fcc|ce|korea|taiwan|russia|japan|amazon( fcc| ce| uk)?|australia|turkey|nordic( region)?|israel|germany|u\.?k\.?|france|india|eu|us|china|overseas|null)$/i;

// Kod adının devamı sayılan kısa bölümler: "Tanos-S-lite-..." tek bir cihazdır
const CODE_TAIL = /^(s|c|e|v|x|sc|sv|se|lite|plus|pro|max|ultra)$/i;
const REGION_TR = { mainland: 'Çin', china: 'Çin', global: 'Global', turkey: 'Türkiye', overseas: 'Yurt dışı' };

function parse(nameEn) {
  let segs = String(nameEn || '').replace(/（/g, '(').replace(/）/g, ')').split('-').map((s) => s.trim()).filter(Boolean);
  let region = '';
  while (segs.length > 1 && REGION.test(segs[segs.length - 1])) region = segs.pop().toLowerCase();
  let code = '', family = '';
  if (segs.length > 1) { // ilk bölüm cihazın kod adı
    const head = [segs.shift()];
    while (segs.length > 1 && CODE_TAIL.test(segs[0])) head.push(segs.shift());
    code = head.join(' ');
    if (code.length > 24) { segs.unshift(code); code = ''; } // kod adı değil, açıklama
    family = code.toLowerCase().split(/[\s_]+/)[0];
  }
  let text = segs.join(' ').toLowerCase();
  const colors = new Set();
  text = text.replace(/\b(white|black|gr[ae]y|silver|gold|blue|pink|green|red|beige|brown|purple|yellow|orange)\b/g, (c) => { colors.add(COLORS[c]); return ' '; });
  for (const [re, to] of SYNONYMS) text = text.replace(re, to);
  const tokens = new Set(text.split(/[^a-z0-9]+/).map((t) => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t)).filter((t) => t.length > 1 && !STOP.has(t)));
  return { tokens, colors, code, family, region };
}

// rows: [{ id, name_en, machine_codes, images, info }]
function buildIndex(rows) {
  const df = new Map(), byId = new Map();
  for (const r of rows) {
    let info = {}, images = [];
    try { info = JSON.parse(r.info || '{}'); } catch {}
    try { images = JSON.parse(r.images || '[]'); } catch {}
    const { tokens, colors, code, family, region } = parse(r.name_en);
    for (const t of tokens) df.set(t, (df.get(t) || 0) + 1);
    const dims = info.dimensions_mm || {};
    byId.set(r.id, {
      id: r.id, tokens, colors, code, family, region,
      key: code.toLowerCase().replace(/[^a-z0-9]/g, ''),
      machines: new Set(String(r.machine_codes || '').split(',').filter(Boolean)),
      weight: info.weight_kg || 0,
      dims: dims.length && dims.width && dims.height ? `${dims.length}x${dims.width}x${dims.height}` : '',
      image: images[0] || '',
    });
  }
  const idf = (t) => Math.log(1 + rows.length / (df.get(t) || 1));
  return { byId, idf };
}

// sameImage(a, b): iki resim dosyası aynı mı (isteğe bağlı)
function similar(index, targetId, candidateIds, { limit = 6, sameImage } = {}) {
  const t = index.byId.get(targetId);
  if (!t || !t.tokens.size) return [];
  const out = [];
  for (const id of candidateIds) {
    const c = index.byId.get(id);
    if (!c || id === targetId) continue;
    let inter = 0, uni = 0;
    for (const w of new Set([...t.tokens, ...c.tokens])) {
      const v = index.idf(w);
      uni += v;
      if (t.tokens.has(w) && c.tokens.has(w)) inter += v;
    }
    const name = uni ? inter / uni : 0;
    if (name < (t.key && t.key === c.key ? 0.28 : 0.4)) continue;
    let shared = 0;
    for (const m of t.machines) if (c.machines.has(m)) shared++;
    const overlap = shared ? shared / Math.min(t.machines.size, c.machines.size) : 0;
    const sameCode = !!t.key && t.key === c.key;
    const sameFamily = !sameCode && !!t.family && t.family === c.family;
    const related = Math.max(overlap, sameCode ? 0.9 : sameFamily ? 0.45 : 0);
    const photo = !!(sameImage && t.image && c.image && sameImage(t.image, c.image));
    if (!related && name < 0.99 && !photo) continue;
    const colorKnown = t.colors.size && c.colors.size;
    const colorSame = colorKnown && [...t.colors].some((x) => c.colors.has(x));
    const weight = t.weight && t.weight === c.weight, dims = t.dims && t.dims === c.dims;
    const score = 0.55 * name + 0.35 * related + (colorKnown ? (colorSame ? 0.07 : -0.15) : 0) + (weight ? 0.06 : 0) + (dims ? 0.08 : 0) + (photo ? 0.25 : 0);
    const reasons = [];
    if (photo) reasons.push({ ok: true, text: 'aynı fotoğraf' });
    reasons.push(name > 0.98 ? { ok: true, text: 'aynı parça adı' } : { ok: name > 0.7, text: 'adı benziyor' });
    if (sameCode) reasons.push({ ok: true, text: `aynı cihaz (${c.code})` });
    else if (overlap > 0.7) reasons.push({ ok: true, text: 'aynı cihazlara uyuyor' });
    else if (shared) reasons.push({ ok: true, text: 'bazı cihazları ortak' });
    else if (sameFamily) reasons.push({ ok: true, text: `yakın model (${c.code})` });
    else reasons.push({ ok: false, text: `başka cihaz${c.code ? ` (${c.code})` : ''}` });
    if (t.region && c.region && t.region !== c.region) reasons.push({ ok: null, text: `sürüm: ${REGION_TR[c.region] || c.region.toUpperCase()} (aranan ${REGION_TR[t.region] || t.region.toUpperCase()})` });
    if (colorKnown && !colorSame) reasons.push({ ok: false, text: `rengi farklı: ${[...c.colors].join(', ')} (aranan ${[...t.colors].join(', ')})` });
    if (dims) reasons.push({ ok: true, text: 'aynı ölçü' });
    else if (weight) reasons.push({ ok: true, text: 'aynı ağırlık' });
    out.push({ id, score, strong: name > 0.9 && related > 0.5 && !(colorKnown && !colorSame), reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

module.exports = { parse, buildIndex, similar };

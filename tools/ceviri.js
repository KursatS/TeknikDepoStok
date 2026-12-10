'use strict';
// Katalogdaki İngilizce parça adından okunur Türkçe ad üretir:
//   "Pearl S-Main brush gearbox (white)-Global" -> "Ana fırça dişli kutusu (beyaz) · Pearl S · Global"
// Önce elle yapılmış karşılıklar (sozluk-adlar.txt), yoksa kelime sözlüğü (sozluk-kelimeler.txt).
// Güvenle çeviremediği ada dokunmaz (null döner).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { split, clean, REGIONS, COLORS } = require('./ad-ayir');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const lines = (text) => text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
  const i = l.indexOf(' = ');
  return i < 0 ? null : [l.slice(0, i).trim().toLowerCase(), l.slice(i + 3).trim()];
}).filter(Boolean);

const adlarText = read('sozluk-adlar.txt'), kelimeText = read('sozluk-kelimeler.txt');
const EXACT = new Map(lines(adlarText));
const WORDS = new Map();
let maxWords = 1;
const key = (s) => s.replace(/&/g, ' & ').replace(/[^a-z0-9&]+/g, ' ').trim();
for (const [en, tr] of lines(kelimeText)) {
  const k = key(en);
  maxWords = Math.max(maxWords, k.split(' ').length);
  if (tr === '-') WORDS.set(k, { type: 'drop' });
  else if (tr[0] === '~') WORDS.set(k, { type: 'adj', base: tr.slice(1) });
  else if (tr[0] === '+') WORDS.set(k, { type: 'note', base: tr.slice(1) });
  else { const [base, head] = tr.split('|').map((x) => x.trim()); WORDS.set(k, { type: 'noun', base, head: head || base }); }
}
// sözlükler veya kurallar değişince adlar yeniden üretilsin
const VERSION = crypto.createHash('sha1').update(adlarText + kelimeText + read('ceviri.js') + read('ad-ayir.js')).digest('hex').slice(0, 12);

const upperFirst = (s) => (s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s);
const MODEL = /^([a-z]\d{1,3}[a-z]?|t7s?|s\d+|p\d+|g\d+[a-z]?|q\d+)$/; // p10, g20, a30, s7
const MODEL_TAIL = /^(pro|ultra|plus|max|s|v|se)$/;
const LITERAL = /^(\d+([.,]\d+)?(mm|cm|ml|l|v|w|mah|ah|g|kg|pin|pcs|a)?|\d+[a-z]{0,3}|[bcdekltx])$/;

// Bir bölümü kelime sözlüğüyle çevirir. Bilinmeyen kelime varsa null.
function compose(segment, notes) {
  // "X of Y" ve "X for Y" Türkçede ters sırada söylenir: "cover of dust box" -> "dust box cover"
  const m = segment.match(/^(.+?) (?:of|for) (?:the )?(.+)$/);
  if (m) segment = `${m[2]} ${m[1]}`;
  const w = key(segment).split(' ').filter(Boolean);
  const out = [];
  let nounSeen = false, hasNoun = false;
  for (let i = 0; i < w.length;) {
    let hit = null, n = Math.min(maxWords, w.length - i);
    for (; n > 0; n--) { hit = WORDS.get(w.slice(i, i + n).join(' ')); if (hit) break; }
    if (!hit) {
      const t = w[i];
      if (t === 'and' || t === '&') { if (out.length && i + 1 < w.length) out.push('ve'); nounSeen = false; i++; continue; }
      if (t === 'of' || t === 'for') { i++; continue; }
      if (t === 'with' || t === 'including' || t === 'includes' || t === 'without' || t === 'no') {
        const rest = compose(w.slice(i + 1).join(' '), notes);
        if (rest === null) return null;
        if (rest) notes.push(`${rest.toLocaleLowerCase('tr')} ${t === 'without' || t === 'no' ? 'hariç' : 'dahil'}`);
        break;
      }
      if (MODEL.test(t)) {
        let label = t.toUpperCase();
        while (i + 1 < w.length && MODEL_TAIL.test(w[i + 1])) label += ' ' + upperFirst(w[++i]);
        notes.push(label); i++; continue;
      }
      if (LITERAL.test(t)) { out.push(t.toUpperCase()); i++; continue; }
      return null;
    }
    i += n;
    if (hit.type === 'drop') continue;
    if (hit.type === 'note') { notes.push(hit.base); continue; }
    if (hit.type === 'adj') { out.push(hit.base); continue; }
    out.push(nounSeen ? hit.head : hit.base);
    nounSeen = hasNoun = true;
  }
  // yalnız sıfat veya sayı kaldıysa anlamlı bir ad değildir
  if (out.length && !hasNoun && !notes.length) return null;
  return out.filter((x, i) => x !== out[i - 1]).join(' ').replace(/ grubu grubu/g, ' grubu').replace(/\bve\s*$/, '').trim();
}

function translateDesc(desc, notes) {
  if (EXACT.has(desc)) return EXACT.get(desc);
  const stem = desc.replace(/\s+(assembly|assy|component|components)$/, '');
  if (stem !== desc && EXACT.has(stem)) {
    const t = EXACT.get(stem);
    return /assembly|assy$/.test(desc) && !/grubu|\)$/.test(t) ? `${t} grubu` : t;
  }
  const done = [];
  for (const seg of desc.split(' - ')) {
    if (!seg.trim()) continue;
    const t = EXACT.get(seg.trim()) ?? compose(seg.trim(), notes);
    if (t === null) return null;
    if (t) done.push(t);
  }
  // "İstasyon, arka gövde" değil "İstasyon arka gövdesi" gibi okunsun
  return done.map((t, i) => (i ? t : upperFirst(t))).reduce((all, t) => {
    if (!all) return t;
    const station = /(^|, )(İstasyon|Toz istasyonu|istasyon|toz istasyonu)$/.test(all);
    return station ? `${all} ${t.toLocaleLowerCase('tr')}` : `${all}, ${t}`;
  }, '');
}

// 08.xx sarf parçaları: "Roborock ... Parts-Mop Cloth-gray-English-SXTB07RR--MOQ40-4pcs"
function consumable(nameEn) {
  const segs = clean(nameEn).split('-').map((s) => s.trim());
  if (!/^roborock .*(parts|accessor)/i.test(segs[0] || '') || segs.length < 3) return null;
  const notes = [];
  const parsed = split(`x-${segs[1]}-global`);
  const body = translateDesc(parsed.desc, notes);
  if (!body) return null;
  const colors = [...parsed.colors];
  const c = COLORS[(segs[2] || '').toLowerCase()];
  if (c && !colors.includes(c)) colors.push(c);
  const pcs = segs.join(' ').match(/(\d+)\s*pcs/i);
  const code = segs.find((s) => /^[A-Z]{3,}\d{2}[A-Z]{2,}$/.test(s));
  const region = REGIONS[(segs[3] || '').toLowerCase()];
  const extra = [...colors, ...parsed.extras.filter((e) => /^[\d.]+ ?[a-z]{0,3}$/.test(e)), ...notes, pcs && Number(pcs[1]) > 1 ? `${pcs[1]} adet` : null].filter(Boolean);
  return [upperFirst(body) + (extra.length ? ` (${extra.join(', ')})` : ''), code, region].filter(Boolean).join(' · ');
}

function translate(nameEn) {
  if (!nameEn || /[㐀-鿿]/.test(nameEn.replace(/-[^-]*[㐀-鿿][^-]*(?=-)/g, ''))) return null;
  if (/^roborock /i.test(nameEn)) return consumable(nameEn);
  const p = split(nameEn);
  if (!p.desc) return null;
  const notes = [];
  const body = translateDesc(p.desc, notes);
  if (!body) return null;
  // parantez içindeki ek bilgiler: çevrilebiliyorsa Türkçesi, değilse olduğu gibi
  for (const e of p.extras) {
    const sub = [];
    const t = /^[\d.]+ ?[a-z]{0,4}$/.test(e) ? e.toUpperCase() : compose(e, sub);
    notes.push(...(t === null ? [e] : [t.toLocaleLowerCase('tr') === t ? t : t, ...sub].filter(Boolean)));
  }
  const seen = new Set();
  const extra = [...p.colors, ...notes].filter((x) => {
    const k = x.toLocaleLowerCase('tr');
    if (seen.has(k) || body.toLocaleLowerCase('tr').includes(`(${k})`)) return false;
    seen.add(k); return true;
  });
  let name = upperFirst(body);
  if (extra.length) name = /\)$/.test(name) ? `${name.slice(0, -1)}, ${extra.join(', ')})` : `${name} (${extra.join(', ')})`;
  // motoru olmadan satılan parçaya "motor" denmez
  if (name.includes('motor hariç')) name = name.replace(/motoru/g, 'dişli kutusu');
  return [name, p.code, p.region].filter(Boolean).join(' · ');
}

// Çevrilemeyen adlarda eski çevirinin bariz yanlışlarını düzeltir
const FIXES = [
  [/Kanalizasyon(lu)?/g, 'Kirli Su'], [/kanalizasyon(lu)?/g, 'kirli su'],
  [/Anakara/g, 'Çin'], [/-Küresel$/, '-Global'],
  [/(Ana Fırça|Ana fırça|ana fırça) [Bb]ileşeni/g, '$1'],
  [/Kazığı/g, 'İstasyonu'], [/Kazık/g, 'İstasyon'], [/kazığı/g, 'istasyonu'], [/kazık/g, 'istasyon'],
  [/Yığını/g, 'İstasyonu'], [/yığını/g, 'istasyonu'], [/Yığın/g, 'İstasyon'], [/yığın/g, 'istasyon'],
  [/^Safir(?=[ -])/, 'Sapphire'], [/^Ametist(?=[ -])/, 'Amethyst'], [/^Mercan(?=[ -])/, 'Coral'], [/^Talk(?=[ -])/, 'Talc'],
];
// eski çeviri sırasında ad yerine kaydedilmiş sunucu hata metni
const isBroken = (name) => /^Error \d{3} \(/.test(name);
const fix = (name) => (isBroken(name) ? '' : FIXES.reduce((s, [re, to]) => s.replace(re, to), String(name || '')));

module.exports = { translate, fix, isBroken, VERSION };

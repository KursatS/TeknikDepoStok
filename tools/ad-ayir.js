'use strict';
// Katalogdaki İngilizce parça adını parçalarına ayırır:
// "Pearl S-Main brush gearbox (white)-Global" -> { code: 'Pearl S', desc: 'main brush gearbox', colors: ['beyaz'], extras: [], region: 'Global' }

const REGIONS = {
  global: 'Global', mainland: 'Çin', china: 'Çin', 'mainland china': 'Çin', turkey: 'Türkiye', fcc: 'FCC', ce: 'CE', eu: 'AB', us: 'ABD', usa: 'ABD',
  korea: 'Kore', 'south korea': 'Kore', taiwan: 'Tayvan', russia: 'Rusya', japan: 'Japonya', australia: 'Avustralya', israel: 'İsrail', germany: 'Almanya',
  uk: 'İngiltere', 'u.k': 'İngiltere', 'u.k.': 'İngiltere', france: 'Fransa', india: 'Hindistan', overseas: 'Yurt dışı', europe: 'Avrupa', brazil: 'Brezilya',
  canada: 'Kanada', nordic: 'İskandinav', 'nordic region': 'İskandinav', 'amazon fcc': 'Amazon FCC', 'amazon ce': 'Amazon CE', 'amazon uk': 'Amazon İngiltere',
  amazon: 'Amazon', 'southeast asia': 'Güneydoğu Asya', 'hong kong': 'Hong Kong', thailand: 'Tayland', vietnam: 'Vietnam', singapore: 'Singapur', malaysia: 'Malezya',
  'middle east': 'Orta Doğu', 'latin america': 'Latin Amerika', domestic: 'Çin', null: '',
};

const COLORS = {
  'moon mirror white': 'ay beyazı', 'pearl white': 'inci beyazı', 'ivory white': 'fildişi beyazı', 'milky white': 'süt beyazı', 'matte black': 'mat siyah', 'matte white': 'mat beyaz',
  'obsidian black': 'obsidyen siyahı', 'midnight black': 'gece siyahı', 'space gray': 'uzay grisi', 'space grey': 'uzay grisi', 'dark gray': 'koyu gri', 'dark grey': 'koyu gri',
  'light gray': 'açık gri', 'light grey': 'açık gri', 'rose gold': 'roz altın', 'champagne gold': 'şampanya', 'dark blue': 'koyu mavi', 'light blue': 'açık mavi', 'blue gray': 'mavi gri',
  white: 'beyaz', black: 'siyah', gray: 'gri', grey: 'gri', silver: 'gümüş', golden: 'altın', gold: 'altın', blue: 'mavi', pink: 'pembe', green: 'yeşil', red: 'kırmızı',
  beige: 'bej', brown: 'kahverengi', champagne: 'şampanya', titanium: 'titanyum', purple: 'mor', yellow: 'sarı', orange: 'turuncu', graphite: 'grafit', ivory: 'fildişi',
};
const COLOR_RE = new RegExp(`\\b(${Object.keys(COLORS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');

const CODE_TAIL = /^(s|c|e|v|x|sc|sv|se|lite|plus|pro|max|ultra)$/i;

const clean = (s) => s.replace(/[（【\[]/g, '(').replace(/[）】\]]/g, ')').replace(/[_]+/g, ' ').replace(/[，]/g, ',').replace(/\s+/g, ' ').trim();

function split(nameEn) {
  let segs = clean(String(nameEn || '')).split('-').map((s) => s.trim()).filter(Boolean);
  let region = null;
  while (segs.length > 1 && REGIONS[segs[segs.length - 1].toLowerCase()] !== undefined) {
    const r = REGIONS[segs.pop().toLowerCase()];
    if (region === null || !region) region = r;
  }
  let code = '';
  if (segs.length > 1) {
    const head = [segs.shift()];
    while (segs.length > 1 && CODE_TAIL.test(segs[0])) head.push(segs.shift());
    code = head.join('-').replace(/-/g, ' ');
    if (code.length > 24) { segs.unshift(code); code = ''; }
  }
  // "Tanos S-Tanos S Main Brush Gearbox" -> kod adı açıklamada tekrar etmesin
  let text = segs.join(' - ').toLowerCase();
  if (code) {
    const c = code.toLowerCase();
    if (text.startsWith(c + ' ')) text = text.slice(c.length + 1);
  }
  const colors = [], extras = [];
  // parantez içleri: renk ise renk, değilse ek bilgi
  text = text.replace(/\(([^()]*)\)/g, (_, inner) => {
    const t = inner.trim();
    if (!t) return ' ';
    const rest = t.replace(COLOR_RE, (c) => { colors.push(COLORS[c]); return ' '; }).replace(/\b(color|colour)\b/g, ' ').replace(/[\s,/&+]+/g, ' ').trim();
    if (rest) extras.push(rest);
    return ' ';
  });
  text = text.replace(/\bred (light|ring)\b/g, 'RED$1'); // "infrared" gibi renk olmayan kullanımlar korunur
  text = text.replace(COLOR_RE, (c) => { colors.push(COLORS[c]); return ' '; });
  const desc = text.replace(/red(light|ring)/gi, 'red $1').replace(/\b(color|colour)\b/g, ' ').replace(/\s+/g, ' ').replace(/(\s*-\s*)+/g, ' - ').replace(/^[\s\-,.;:/&+]+|[\s\-,.;:/&+(]+$/g, '').trim();
  return { code, desc, colors: [...new Set(colors)], extras, region: region || '' };
}

module.exports = { split, clean, REGIONS, COLORS };

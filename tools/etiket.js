// Çekmece etiketi: depo sayım Excel'ini okur, termal yazıcı için 4x4 inç PDF üretir (sayfada 2 etiket, her biri 4x2 inç).
// Dış paket kullanmaz: xlsx (zip + xml) okuma, yazı tipi gömme ve PDF yazma burada yapılır.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const fail = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };

// ---------- Excel okuma ----------
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) fail('Bu dosya okunamadı. Excel dosyası .xlsx biçiminde olmalı.');
  const files = new Map();
  let p = buf.readUInt32LE(e + 16);
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) fail('Excel dosyası bozuk görünüyor.');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), n = buf.readUInt16LE(p + 28);
    const at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + n);
    files.set(name, () => {
      const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
      const data = buf.subarray(start, start + size);
      return (method ? zlib.inflateRawSync(data, { maxOutputLength: 300e6 }) : data).toString('utf8');
    });
    p += 46 + n + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? m));
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag); return m ? unxml(m[1]) : null; };
// <t> metinleri birleşir; Uzak Doğu okunuş notları (rPh) alınmaz
const texts = (xml) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => unxml(m[1])).join('');
const colNo = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

// İlk sayfa -> [{ n: satır no, v: { sütun no: metin } }]
function readSheet(buf) {
  const zip = unzip(buf);
  const get = (name) => (zip.has(name) ? zip.get(name)() : null);
  const wb = get('xl/workbook.xml'), rels = get('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) fail('Bu dosya bir Excel (.xlsx) dosyası değil.');
  const rid = attr(/<(?:\w+:)?sheet\s[^>]*>/.exec(wb)?.[0] || '', 'r:id');
  const rel = [...rels.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === rid);
  const target = (rel && attr(rel, 'Target') || 'worksheets/sheet1.xml').replace(/^\//, '');
  const xml = get(target.startsWith('xl/') ? target : 'xl/' + target);
  if (!xml) fail('Excel dosyasında sayfa bulunamadı.');
  const shared = [...(get('xl/sharedStrings.xml') || '').matchAll(/<(?:\w+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => texts(m[1] || ''));
  const rows = [];
  let last = 0;
  for (const r of xml.matchAll(/<(?:\w+:)?row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const n = Number(attr(r[1] || '', 'r')) || last + 1, v = {};
    last = n;
    let col = 0;
    for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(c[1] || '', 'r'), type = attr(c[1] || '', 't');
      col = ref ? colNo(ref) : col + 1;
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2] || '')?.[1];
      const val = type === 'inlineStr' ? texts(c[2] || '') : raw == null ? '' : type === 's' ? shared[+raw] || '' : unxml(raw);
      if (val.trim()) v[col] = val.trim();
    }
    rows.push({ n, v });
  }
  return rows;
}

const normPn = (s) => String(s || '').trim().replace(/^0(\d\.\d{2}\.\d{4})$/, '$1'); // eski 09.01.4980 yazımı
const PN_RE = /^\d{1,2}\.\d{2}\.\d{4}$/;
const cleanName = (s) => String(s || '').normalize('NFC').replace(/（/g, '(').replace(/）/g, ')').replace(/\s+/g, ' ').trim();
const upper = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('tr');

// Raf: "A/4", "A/ÜST", "G SIRASI", "B-C/ARA" -> ilk harf (sayım aktarma aracıyla aynı kural); "ARKA DEPO" gibi konumlar kendi adıyla ayrı grup
const rackOf = (konum) => (/^[A-Z](?=$|\/|-| SIRASI)/.exec(konum.replace(/İ/g, 'I')) || [konum || 'Konumsuz'])[0];
const groupTitle = (rack) => (/^[A-Z]$/.test(rack) ? rack + ' rafı' : rack);

// Başlık satırı varsa sütunlar adından, yoksa sayım dosyasının bilinen düzeninden (B: PN, C: ad, D: konum) bulunur
const HEADS = {
  pn: /^(PN|P\/N|PARÇA (NO|NUMARASI|KODU)|PART (NO|NUMBER)|MALZEME (NO|KODU)|STOK KODU)$/,
  name: /^(AD|ADI|ISIM|ISMI|PARÇA (AD|ADI|ISMI)|ÜRÜN (AD|ADI)|MALZEME ADI|AÇIKLAMA|NAME)$/,
  konum: /^(KONUM|KONUMU|YER|YERI|RAF|RAF (NO|YERI|KONUMU)|LOKASYON|LOCATION)$/,
};
function findColumns(rows) {
  for (const r of rows.slice(0, 20)) {
    const got = {};
    for (const [c, t] of Object.entries(r.v)) for (const k in HEADS) if (!got[k] && HEADS[k].test(upper(t).replace(/İ/g, 'I'))) got[k] = +c;
    if (got.pn && got.konum) return { name: 3, ...got, head: r.n };
  }
  return { pn: 2, name: 3, konum: 4, head: 0 };
}

function readExcel(buf) {
  let sheet;
  try { sheet = readSheet(buf); } catch (e) { if (Number.isInteger(e.code)) throw e; fail('Excel dosyası okunamadı; dosya bozuk olabilir. Excel’de açıp yeniden .xlsx olarak kaydedin.'); }
  const col = findColumns(sheet);
  const rows = [], skipped = [], seen = new Set();
  let repeated = 0;
  for (const { n, v } of sheet) {
    if (n <= col.head || !v[col.pn]) continue;
    const pn = normPn(v[col.pn]), konum = upper(v[col.konum]), name = cleanName(v[col.name]);
    if (!PN_RE.test(pn)) { skipped.push({ n, pn: v[col.pn], name, konum }); continue; }
    if (seen.has(konum + '|' + pn)) { repeated++; continue; } // aynı yerde aynı PN bir kez sayılır
    seen.add(konum + '|' + pn);
    let error = '';
    try { layoutName(name); } catch (e) { error = e.message; }
    rows.push({ n, pn, name, konum, rack: rackOf(konum), error });
  }
  if (!rows.length) fail('Excel dosyasının ilk sayfasında PN bulunamadı. PN, ad ve konum sütunları B, C ve D olmalı ya da başlıkları "PN", "Ad", "Konum" olmalı.');
  const letter = (r) => (/^[A-Z]$/.test(r) ? 0 : r === 'Konumsuz' ? 2 : 1);
  const cell = (k) => Number(/^[A-Z]\/(\d+)$/.exec(k)?.[1] || 1e6);
  rows.sort((a, b) => letter(a.rack) - letter(b.rack) || a.rack.localeCompare(b.rack, 'tr') || cell(a.konum) - cell(b.konum) || a.konum.localeCompare(b.konum, 'tr') || a.n - b.n);
  return { rows, skipped, repeated };
}

// ---------- Yazı tipi (TrueType): ölçü ve yalnız kullanılan harfleri gömme ----------
class Font {
  constructor(file, name) {
    const b = this.b = fs.readFileSync(path.join(__dirname, 'fonts', file));
    this.name = name; this.t = {};
    for (let i = 0; i < b.readUInt16BE(4); i++) { const p = 12 + i * 16; this.t[b.toString('latin1', p, p + 4)] = [b.readUInt32BE(p + 8), b.readUInt32BE(p + 12)]; }
    const head = this.t.head[0], hhea = this.t.hhea[0];
    this.em = b.readUInt16BE(head + 18); this.longLoca = b.readInt16BE(head + 50);
    this.bbox = [36, 38, 40, 42].map((o) => this.mil(b.readInt16BE(head + o)));
    this.ascent = this.mil(b.readInt16BE(hhea + 4)); this.descent = this.mil(b.readInt16BE(hhea + 6));
    this.nHm = b.readUInt16BE(hhea + 34); this.nGlyphs = b.readUInt16BE(this.t.maxp[0] + 4);
    const cm = this.t.cmap[0];
    for (let i = 0; i < b.readUInt16BE(cm + 2); i++) {
      const sub = cm + b.readUInt32BE(cm + 4 + i * 8 + 4), fmt = b.readUInt16BE(sub), pid = b.readUInt16BE(cm + 4 + i * 8);
      if (pid !== 1 && (fmt === 12 || (fmt === 4 && !this.cmap))) this.cmap = [fmt, sub];
    }
    this.gids = new Map();
  }
  mil(v) { return Math.round((v * 1000) / this.em); }
  gid(ch) {
    if (this.gids.has(ch)) return this.gids.get(ch);
    const b = this.b, cp = ch.codePointAt(0), [fmt, s] = this.cmap;
    let g = 0;
    if (fmt === 12) {
      for (let i = 0, p = s + 16; i < b.readUInt32BE(s + 12); i++, p += 12)
        if (cp >= b.readUInt32BE(p) && cp <= b.readUInt32BE(p + 4)) { g = b.readUInt32BE(p + 8) + cp - b.readUInt32BE(p); break; }
    } else if (cp < 65536) {
      const n = b.readUInt16BE(s + 6);
      for (let i = 0; i < n; i += 2) {
        if (cp > b.readUInt16BE(s + 14 + i)) continue;
        const start = b.readUInt16BE(s + 16 + n + i);
        if (cp < start) break;
        const delta = b.readUInt16BE(s + 16 + 2 * n + i), rp = s + 16 + 3 * n + i, ro = b.readUInt16BE(rp);
        const v = ro ? b.readUInt16BE(rp + ro + 2 * (cp - start)) : cp;
        g = v ? (v + delta) & 0xffff : 0;
        break;
      }
    }
    this.gids.set(ch, g);
    return g;
  }
  width(g) { return (this.b.readUInt16BE(this.t.hmtx[0] + Math.min(g, this.nHm - 1) * 4) * 1000) / this.em; }
  glyph(g) {
    const l = this.t.loca[0], at = (i) => (this.longLoca ? this.b.readUInt32BE(l + i * 4) : this.b.readUInt16BE(l + i * 2) * 2);
    return this.b.subarray(this.t.glyf[0] + at(g), this.t.glyf[0] + at(g + 1));
  }
  // Glif numaraları değişmez; kullanılmayanların çizimi boş bırakılır
  subset(used) {
    const keep = new Set([0, ...used]);
    for (const g of keep) { // birleşik harfler (ş, ğ…) parçalarını da getirir
      const d = this.glyph(g);
      if (d.length < 10 || d.readInt16BE(0) >= 0) continue;
      for (let p = 10, flags = 32; flags & 32;) {
        flags = d.readUInt16BE(p); keep.add(d.readUInt16BE(p + 2));
        p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
      }
    }
    const loca = Buffer.alloc((this.nGlyphs + 1) * 4), parts = [];
    let off = 0;
    for (let g = 0; g < this.nGlyphs; g++) {
      loca.writeUInt32BE(off, g * 4);
      if (!keep.has(g)) continue;
      const d = this.glyph(g), pad = (4 - (d.length % 4)) % 4;
      parts.push(d, Buffer.alloc(pad)); off += d.length + pad;
    }
    loca.writeUInt32BE(off, this.nGlyphs * 4);
    const table = (n) => Buffer.from(this.b.subarray(this.t[n][0], this.t[n][0] + this.t[n][1]));
    const head = table('head'); head.writeUInt32BE(0, 8); head.writeInt16BE(1, 50);
    const out = { head, loca, glyf: Buffer.concat(parts) };
    for (const n of ['cvt ', 'fpgm', 'prep', 'hhea', 'hmtx', 'maxp']) if (this.t[n]) out[n] = table(n);
    const names = Object.keys(out).sort(), log = Math.floor(Math.log2(names.length));
    const dir = Buffer.alloc(12 + names.length * 16), body = [];
    dir.writeUInt32BE(0x10000, 0); dir.writeUInt16BE(names.length, 4); dir.writeUInt16BE(16 << log, 6); dir.writeUInt16BE(log, 8); dir.writeUInt16BE((names.length << 4) - (16 << log), 10);
    let pos = dir.length;
    const sum = (d) => { let s = 0; for (let i = 0; i < d.length; i += 4) s = (s + d.readUInt32BE(i)) >>> 0; return s; };
    names.forEach((n, i) => {
      const d = Buffer.concat([out[n], Buffer.alloc((4 - (out[n].length % 4)) % 4)]), p = 12 + i * 16;
      dir.write(n, p, 'latin1'); dir.writeUInt32BE(sum(d), p + 4); dir.writeUInt32BE(pos, p + 8); dir.writeUInt32BE(out[n].length, p + 12);
      body.push(d); pos += d.length;
    });
    return Buffer.concat([dir, ...body]);
  }
}
let fontCache;
const fonts = () => (fontCache ||= [new Font('LiberationSans-Bold.ttf', 'LiberationSans-Bold'), new Font('DroidSansFallbackFull.ttf', 'DroidSansFallback')]);

// Metin -> [{ f: yazı tipi sırası, g: glif, ch, w }]; ana yazı tipinde olmayan harf (前, 后) yedekten gelir
function shape(text) {
  return [...text].map((ch) => {
    const F = fonts(), f = F[0].gid(ch) ? 0 : 1, g = F[f].gid(ch);
    if (!g) fail(`Yazı tiplerinde olmayan karakter: "${ch}"`, 422);
    return { f, g, ch, w: F[f].width(g) };
  });
}
const widthOf = (gl, size) => (gl.reduce((s, x) => s + x.w, 0) * size) / 1000;

// ---------- Etiket yerleşimi (pt; etiketin sol alt köşesi 0,0) ----------
const W = 288, H = 144, MARGIN = 12;
const DOT = 72 / 203, MODULE = 4; // termal yazıcı 203 dpi; bir barkod modülü tam 4 nokta
const PN_SIZE = 36, PN_BASE = 108, NAME_TOP = 101, NAME_H = 36, BAR_Y = 18, BAR_H = 40;
const LEAD = 1.15, ASC = 0.905, DESC = 0.212;

// İsim 15 pt'den 9 pt'ye doğru küçülerek 36 pt yüksekliğe sığdırılır; hiçbir boyda metin kesilmez
function layoutName(name) {
  if (!name) return null;
  const words = shape(name).reduce((a, x, i, all) => { // kelime sonunda, tire ve / ardından, Çince karakter arasında bölünebilir
    const prev = all[i - 1];
    if (!prev || prev.ch === ' ' || (/[-/]/.test(prev.ch) && x.ch !== ' ' && !/[-/]/.test(x.ch)) || (prev.f && x.f)) a.push([]);
    a.at(-1).push(x);
    return a;
  }, []);
  const trim = (l) => { let n = l.length; while (n && l[n - 1].ch === ' ') n--; return l.slice(0, n); };
  for (let size = 15; size >= 9; size -= 0.5) {
    const lines = [[]];
    for (const w of words) {
      if (lines.at(-1).length && widthOf(trim([...lines.at(-1), ...w]), size) > W - 2 * MARGIN) lines.push([]);
      lines.at(-1).push(...w);
    }
    const out = lines.map(trim), height = (out.length - 1) * size * LEAD + size * (ASC + DESC);
    if (height <= NAME_H && out.every((l) => widthOf(l, size) <= W - 2 * MARGIN)) return { size, lines: out, height };
  }
  fail('İsim 9 punto ile de etikete sığmıyor', 422);
}

// Code 128 (B kümesi): çubuk ve boşluk genişlikleri, modül cinsinden
const C128 = ('212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232').match(/.{6}/g);
function code128(text) {
  const vals = [104, ...[...text].map((ch) => ch.charCodeAt(0) - 32)];
  if (vals.some((v, i) => i && (v < 0 || v > 94))) fail(`Barkoda uygun olmayan PN: ${text}`, 422);
  vals.push(vals.reduce((s, v, i) => s + v * (i || 1), 0) % 103);
  return [...vals.map((v) => C128[v]).join(''), ...'2331112'].map(Number);
}

const n2 = (v) => String(+v.toFixed(5));
function drawText(gl, x, y, size, used) {
  let s = '';
  for (let i = 0; i < gl.length;) {
    let j = i; while (j < gl.length && gl[j].f === gl[i].f) j++;
    const run = gl.slice(i, j), f = run[0].f;
    run.forEach((c) => used[f].set(c.g, c.ch));
    // yedek yazı tipinin kalını yok: ince bir dış çizgiyle kalınlaştırılır
    s += `BT /F${f} ${size} Tf ${f ? `2 Tr ${n2(size * 0.03)} w` : '0 Tr'} 1 0 0 1 ${n2(x)} ${n2(y)} Tm <${run.map((c) => c.g.toString(16).padStart(4, '0')).join('')}> Tj ET\n`;
    x += widthOf(run, size); i = j;
  }
  return s;
}
function drawLabel({ pn, name }, y0, date, used) {
  const center = (gl, y, size) => drawText(gl, (W - widthOf(gl, size)) / 2, y0 + y, size, used);
  let s = center(shape(pn), PN_BASE, PN_SIZE);
  const nm = layoutName(name);
  if (nm) nm.lines.forEach((l, i) => { s += center(l, NAME_TOP - (NAME_H - nm.height) / 2 - nm.size * ASC - i * nm.size * LEAD, nm.size); });
  else s += `0.75 w ${MARGIN * 2} ${y0 + NAME_TOP - NAME_H + 8} m ${W - MARGIN * 2} ${y0 + NAME_TOP - NAME_H + 8} l S\n`;
  const bars = code128(pn), dots = bars.reduce((a, b) => a + b, 0) * MODULE, page = Math.round(W / DOT);
  let x = Math.floor((page - dots) / 2); // nokta sayısı: başlangıç ızgaraya oturur
  if (x < 10 * MODULE) fail(`${pn}: barkod etikete sığmıyor`, 422);
  bars.forEach((b, i) => { if (i % 2 === 0) s += `${n2(x * DOT)} ${y0 + BAR_Y} ${n2(b * MODULE * DOT)} ${BAR_H} re\n`; x += b * MODULE; });
  s += 'f\n';
  const d = shape(date);
  return s + drawText(d, W - MARGIN - widthOf(d, 5), y0 + 8, 5, used);
}

// ---------- PDF ----------
const pdfText = (s) => '<FEFF' + Buffer.from(s, 'utf16le').swap16().toString('hex').toUpperCase() + '>';

// labels: [{ pn, name, rack }] (sıralı) -> PDF
function makePdf(labels, now = new Date()) {
  if (!Array.isArray(labels) || !labels.length) fail('Etiket seçilmedi');
  labels = labels.map((l) => ({ pn: normPn(l.pn), name: cleanName(l.name), rack: String(l.rack || 'Konumsuz') }));
  const errors = [];
  for (const l of labels) { try { if (!PN_RE.test(l.pn)) fail('PN biçimi uygun değil'); layoutName(l.name); } catch (e) { errors.push(`${l.pn}: ${e.message}`); } }
  if (errors.length) fail(`PDF oluşturulmadı. ${errors.slice(0, 5).join(' · ')}${errors.length > 5 ? ` · ve ${errors.length - 5} etiket daha` : ''}`, 422);

  const date = [now.getDate(), now.getMonth() + 1].map((v) => String(v).padStart(2, '0')).join('.') + '.' + now.getFullYear();
  const objs = [null], add = (body = null) => objs.push(body) - 1;
  const stream = (data, extra = '') => { const z = zlib.deflateSync(data); return Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode${extra} >>\nstream\n`), z, Buffer.from('\nendstream')]); };
  const catalog = add(), pages = add(), fontRefs = [], used = [new Map(), new Map()];
  const kids = [], marks = [];
  for (let i = 0; i < labels.length; i += 2) {
    let s = `q 0.5 w [4 3] 0 d 0 ${H} m ${W} ${H} l S Q\n`; // kesim çizgisi
    const page = objs.length + 1;
    labels.slice(i, i + 2).forEach((l, k) => {
      s += drawLabel(l, k ? 0 : H, date, used);
      if (!marks.some((m) => m.rack === l.rack)) marks.push({ rack: l.rack, page });
    });
    const content = add(stream(Buffer.from(s, 'latin1')));
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /Contents ${content} 0 R >>`));
  }
  used.forEach((u, i) => { fontRefs[i] = u.size ? add() : 0; }); // yedek yazı tipi yalnız gerekince gömülür
  fontRefs.forEach((ref, i) => {
    if (!ref) return;
    const F = fonts()[i], u = [...used[i]].sort((a, b) => a[0] - b[0]);
    const data = F.subset(u.map((x) => x[0])), base = `TDEPO${'AB'[i]}+${F.name}`;
    const file = add(stream(data, ` /Length1 ${data.length}`));
    const desc = add(`<< /Type /FontDescriptor /FontName /${base} /Flags 4 /FontBBox [${F.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${F.ascent} /Descent ${F.descent} /CapHeight 729 /StemV ${i ? 80 : 140} /FontFile2 ${file} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${base} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 1000 /W [${u.map(([g]) => `${g} [${n2(F.width(g))}]`).join(' ')}] >>`);
    const hex = (v) => v.toString(16).padStart(4, '0'), maps = [];
    for (let k = 0; k < u.length; k += 100) { const part = u.slice(k, k + 100); maps.push(`${part.length} beginbfchar\n${part.map(([g, ch]) => `<${hex(g)}> <${[...Array(ch.length)].map((_, j) => hex(ch.charCodeAt(j))).join('')}>`).join('\n')}\nendbfchar`); }
    const uni = add(stream(Buffer.from(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /T def /CMapType 2 def\n1 begincodespacerange <0000> <ffff> endcodespacerange\n${maps.join('\n')}\nendcmap end end`)));
    objs[ref] = `<< /Type /Font /Subtype /Type0 /BaseFont /${base} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R >>`;
  });
  const outline = add(), first = objs.length;
  marks.forEach((m, i) => add(`<< /Title ${pdfText(groupTitle(m.rack))} /Parent ${outline} 0 R /Dest [${m.page} 0 R /Fit]${i ? ` /Prev ${first + i - 1} 0 R` : ''}${i < marks.length - 1 ? ` /Next ${first + i + 1} 0 R` : ''} >>`));
  objs[outline] = `<< /Type /Outlines /First ${first} 0 R /Last ${first + marks.length - 1} 0 R /Count ${marks.length} >>`;
  const info = add(`<< /Title ${pdfText('Çekmece etiketleri')} /Producer (TeknikDepo) >>`);
  objs[pages] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /MediaBox [0 0 ${W} ${2 * H}] /Resources << /Font << ${fontRefs.map((r, i) => (r ? `/F${i} ${r} 0 R` : '')).join(' ')} >> >> >>`;
  objs[catalog] = `<< /Type /Catalog /Pages ${pages} 0 R /Outlines ${outline} 0 R /PageMode /UseOutlines /ViewerPreferences << /PrintScaling /None >> >>`;

  const out = [Buffer.from('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n', 'latin1')], at = [0];
  let pos = out[0].length;
  const put = (b) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); out.push(b); pos += b.length; };
  for (let i = 1; i < objs.length; i++) { at[i] = pos; put(`${i} 0 obj\n`); put(objs[i]); put('\nendobj\n'); }
  const xref = pos;
  put(`xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(out);
}

module.exports = { readExcel, makePdf, layoutName, code128 };

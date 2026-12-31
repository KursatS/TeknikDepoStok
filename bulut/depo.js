// Bulut sürümünün veri katmanı. Kurallar ofisteki sürümle aynıdır (server.js): her işlem, bellekteki SQLite
// kopyasında çalışır, sonuç Firestore'a yazılır.
//   depo/yer              raflar, yerler, yerlerdeki parçalar + katalogdan sonra değişen parçalar (her işlemde yeniden yazılır)
//   depo/arama            arama sayaçları
//   katalog/<taban>-liste-N   parça listesi (ekranlar okur)     } taban değişmedikçe aynı kalır,
//   katalog/<taban>-detay-N   parçaların bütün bilgisi, resimler } cihazda saklanır
// Böylece bir ekranın açılması 9 bin değil birkaç okuma harcar.
process.env.DB_FILE = ':memory:';
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TABLOLAR = ['rooms', 'racks', 'cells', 'places', 'room_items', 'part_aliases', 'place_parts'];
const PARCA_BOYU = 900e3; // Firestore belge sınırı 1 MiB
const EK_SINIRI = 300e3;  // değişen parçalar bunu geçerse yeni taban yazılır

const paket = (x) => zlib.gzipSync(JSON.stringify(x));
const ac = (b) => JSON.parse(zlib.gunzipSync(b).toString('utf8'));
const bol = (buf) => { const out = []; for (let i = 0; i < buf.length; i += PARCA_BOYU) out.push(buf.subarray(i, i + PARCA_BOYU)); return out; };

module.exports = function depo(fire) {
  const s = require('../server.js');
  const { db } = s;
  const q = (sql) => db.prepare(sql);
  const kolonlar = Object.fromEntries([...TABLOLAR, 'parts', 'machines', 'meta'].map((t) => [t, new Set(q(`PRAGMA table_info(${t})`).all().map((c) => c.name))]));
  const yerRef = fire.collection('depo').doc('yer'), aramaRef = fire.collection('depo').doc('arama');
  const katalog = fire.collection('katalog');

  // Hangi parçaların katalog tabanından farklılaştığı
  db.exec(`CREATE TEMP TABLE degisen (id INTEGER PRIMARY KEY);
    CREATE TEMP TRIGGER p_i AFTER INSERT ON main.parts BEGIN INSERT OR IGNORE INTO degisen VALUES (new.id); END;
    CREATE TEMP TRIGGER p_u AFTER UPDATE ON main.parts BEGIN INSERT OR IGNORE INTO degisen VALUES (new.id); END;
    CREATE TEMP TRIGGER p_d AFTER DELETE ON main.parts BEGIN INSERT OR IGNORE INTO degisen VALUES (old.id); END;`);

  let yuklu = null;                 // bellekteki sürüm; yarım kalan işlemden sonra null
  let taban = null;                 // { ad, parcalar: Map(id -> satır), resim }
  s.sameImage = (a, b) => { const x = taban?.resim[a]; return !!x && x === taban.resim[b]; };

  function ekle(tablo, rows) {
    if (!rows.length) return;
    const k = Object.keys(rows[0]).filter((c) => kolonlar[tablo].has(c));
    const ins = q(`INSERT OR REPLACE INTO ${tablo} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`);
    for (const r of rows) ins.run(...k.map((c) => r[c]));
  }
  // toplu yazma: yabancı anahtarlar kapalı (sıra önemsiz olsun, silme zincirlenmesin)
  function toplu(fn) {
    db.exec('PRAGMA foreign_keys = OFF');
    try { s.tx(fn); } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }

  const parcaliOku = async (ad, tur, n) => ac(Buffer.concat((await fire.getAll(...Array.from({ length: n }, (_, i) => katalog.doc(`${ad}-${tur}-${i}`)))).map((d) => {
    if (!d.exists) throw new Error('Katalog belgesi eksik: ' + d.id);
    return d.get('data');
  })));

  async function yukle(snap) {
    if (!snap.exists) throw new s.HttpError(503, 'Depo verisi henüz buluta yüklenmemiş');
    const v = snap.get('v'), ad = snap.get('taban');
    if (yuklu === v && taban?.ad === ad) return;
    yuklu = null;
    let yeni = null;
    if (taban?.ad !== ad) {
      const d = await parcaliOku(ad, 'detay', snap.get('detayN'));
      yeni = { ad, resim: d.resim, parcalar: new Map(d.parts.map((p) => [p.id, p])), d };
    }
    const y = ac(snap.get('data'));
    toplu(() => {
      if (yeni) {
        db.exec('DELETE FROM parts; DELETE FROM machines; DELETE FROM meta; DELETE FROM degisen');
        ekle('parts', yeni.d.parts); ekle('machines', yeni.d.machines); ekle('meta', yeni.d.meta);
      } else {
        for (const { id } of q('SELECT id FROM degisen').all()) {
          q('DELETE FROM parts WHERE id = ?').run(id);
          if (taban.parcalar.has(id)) ekle('parts', [taban.parcalar.get(id)]);
        }
      }
      db.exec('DELETE FROM degisen');
      for (const id of y.silinen) q('DELETE FROM parts WHERE id = ?').run(id);
      ekle('parts', y.parts);
      for (const t of TABLOLAR) { q(`DELETE FROM ${t}`).run(); ekle(t, y[t]); }
      // silinen kaydın numarası yeniden kullanılmasın
      q('DELETE FROM sqlite_sequence').run();
      for (const x of y.sira) q('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(x.name, x.seq);
    });
    if (yeni) { delete yeni.d; taban = yeni; }
    s.setVersion(v);
    yuklu = v;
  }

  const listeSatiri = (p, resim) => {
    let img = null;
    try { img = JSON.parse(p.images || '[]')[0] || null; } catch {}
    return { id: p.id, pn: p.pn, name: p.name, en: p.name_en, models: p.models, note: p.note, category: p.category, img: img && (resim[img] || null) };
  };

  function yerPaketi() {
    const d = {};
    for (const t of TABLOLAR) d[t] = q(`SELECT * FROM ${t}`).all();
    const deg = q('SELECT id FROM degisen').all().map((x) => x.id);
    const get = q('SELECT * FROM parts WHERE id = ?');
    d.parts = deg.map((id) => get.get(id)).filter(Boolean).map((p) => ({ ...p, img: listeSatiri(p, taban.resim).img }));
    const var_ = new Set(d.parts.map((p) => p.id));
    d.silinen = deg.filter((id) => !var_.has(id) && taban.parcalar.has(id));
    d.sira = q('SELECT name, seq FROM sqlite_sequence').all();
    d.gruplar = s.altGroups();
    // ekranların beklediği hazır biçim (ölçüler, göz düzenleri, model listeleri) server.js'ten gelir
    const { parts, placeParts, places, aliases, groups, v, ...gerisi } = s.routes.find((r) => r.method === 'GET' && r.re.test('/api/state')).fn({});
    d.ekran = gerisi;
    return d;
  }

  // Yeni katalog tabanı: bütün parçalar yeniden yazılır
  function tabanYaz(yaz, resim) {
    const parts = q('SELECT * FROM parts ORDER BY pn').all();
    const ad = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    const liste = bol(paket(parts.map((p) => listeSatiri(p, resim))));
    const detay = bol(paket({ parts, machines: q('SELECT * FROM machines').all(), meta: q('SELECT * FROM meta').all(), resim }));
    liste.forEach((b, i) => yaz(katalog.doc(`${ad}-liste-${i}`), { data: b }));
    detay.forEach((b, i) => yaz(katalog.doc(`${ad}-detay-${i}`), { data: b }));
    taban = { ad, resim, parcalar: new Map(parts.map((p) => [p.id, p])) };
    db.exec('DELETE FROM degisen');
    return { taban: ad, listeN: liste.length, detayN: detay.length };
  }

  // Bellekte tek veritabanı var: işlemler sırayla yürür
  let sira = Promise.resolve();
  const siraya = (fn) => { const p = sira.then(fn, fn); sira = p.catch(() => {}); return p; };

  const calistir = (method, yol, body, query = {}) => {
    for (const r of s.routes) {
      const m = r.method === method && r.re.exec(yol);
      if (m) return r.fn({ params: { ...m.groups }, body, query });
    }
    throw new s.HttpError(404, 'Bulunamadı');
  };

  const oku = (fn) => siraya(async () => { await yukle(await yerRef.get()); return fn(); });
  const cevir = (rel) => taban.resim[rel] || rel;

  return {
    s,
    // GET
    oku: (yol, query) => oku(() => {
      const out = calistir('GET', yol, {}, query);
      if (/^\/api\/parts\/\d+\/detail$/.test(yol)) out.images = out.images.map((x) => taban.resim[x]).filter(Boolean);
      return out;
    }),
    // POST / PUT / DELETE. resim: yeni katalog aktarılırken resimlerin özetleri (yalnız yükleme aracı verir)
    islem: (method, yol, body, resim) => siraya(async () => {
      let v, out;
      await fire.runTransaction(async (t) => {
        const snap = await t.get(yerRef);
        await yukle(snap);
        yuklu = null; // kayıt tamamlanana kadar bellektekine güvenme
        s.setVersion(snap.get('v')); // önceki denemeden kalan önbellek de silinsin
        out = calistir(method, yol, body);
        let d = yerPaketi(), buf = paket(d), ek = {};
        if (resim || buf.length > EK_SINIRI + 100e3 || paket(d.parts).length > EK_SINIRI) {
          ek = tabanYaz((ref, x) => t.set(ref, x), resim ? { ...taban.resim, ...resim } : taban.resim);
          d = yerPaketi(); buf = paket(d);
        }
        if (buf.length > 1e6) throw new s.HttpError(500, 'Yerleşim verisi çok büyüdü');
        v = snap.get('v') + 1;
        t.update(yerRef, { v, data: buf, zaman: new Date().toISOString(), ...ek });
      });
      yuklu = v;
      s.setVersion(v);
      return { out, v };
    }),
    // İlk yükleme: dosya = depo.db, resim = { katalogdaki yol: resim özeti }
    ilkYukleme: (dosya, resim) => siraya(async () => {
      const { DatabaseSync } = require('node:sqlite');
      const kaynak = new DatabaseSync(dosya, { readOnly: true });
      const hepsi = (t) => kaynak.prepare(`SELECT * FROM ${t}`).all();
      toplu(() => {
        for (const t of [...TABLOLAR, 'parts', 'machines', 'meta']) { q(`DELETE FROM ${t}`).run(); ekle(t, hepsi(t)); }
        q('DELETE FROM sqlite_sequence').run();
        for (const x of hepsi('sqlite_sequence')) if (kolonlar[x.name]) q('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(x.name, x.seq);
      });
      if (q(`SELECT value FROM meta WHERE key = 'ad_surum'`).get()?.value !== s.ceviri.VERSION) s.tx(s.applyNames);
      const eski = await yerRef.get();
      const v = (eski.exists ? eski.get('v') : 0) + 1;
      s.setVersion(v);
      const yazilar = [];
      const ek = tabanYaz((ref, x) => yazilar.push([ref, x]), resim);
      for (const [ref, x] of yazilar) await ref.set(x);
      await aramaRef.set({ parca: Object.fromEntries(hepsi('search_log').map((x) => [x.part_id, { n: x.n, last: x.last }])) });
      await yerRef.set({ v, data: paket(yerPaketi()), zaman: new Date().toISOString(), ...ek });
      kaynak.close();
      yuklu = v;
      const say = (t) => q(`SELECT COUNT(*) n FROM ${t}`).get().n;
      return { parca: say('parts'), raf: say('racks'), yerlesim: say('place_parts'), v };
    }),
    // Eski tabanların belgeleri (yeni taban yazıldıktan sonra)
    temizle: async () => {
      const ad = (await yerRef.get()).get('taban');
      const eski = (await katalog.listDocuments()).filter((d) => !d.id.startsWith(ad + '-'));
      for (const d of eski) await d.delete();
      return eski.length;
    },
    durum: async () => { const d = await yerRef.get(); return d.exists ? { v: d.get('v'), zaman: d.get('zaman') } : null; },
    resimler: () => oku(() => ({ ...taban.resim })),
    // Ofisteki programla açılabilen depo.db
    yedek: async () => {
      const arama = (await aramaRef.get()).get('parca') || {};
      return oku(() => {
        const dosya = path.join(os.tmpdir(), `depo-yedek-${crypto.randomUUID()}.db`);
        try {
          db.exec('DELETE FROM search_log');
          const ins = q('INSERT OR IGNORE INTO search_log (part_id, n, last) SELECT id, ?, ? FROM parts WHERE id = ?');
          for (const [id, x] of Object.entries(arama)) ins.run(x.n, x.last, Number(id));
          db.exec(`VACUUM INTO '${dosya.replace(/'/g, "''")}'`);
          return fs.readFileSync(dosya);
        } finally { fs.rmSync(dosya, { force: true }); }
      });
    },
    aramaYaz: (id, artir) => aramaRef.set({ parca: { [id]: { n: artir, last: new Date().toISOString() } } }, { merge: true }),
    aramaSil: (id, sil) => aramaRef.set({ parca: { [id]: sil } }, { merge: true }),
    aramaListe: async () => Object.entries((await aramaRef.get()).get('parca') || {}).map(([id, x]) => ({ part_id: Number(id), n: x.n, last: x.last }))
      .sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)),
    cevir,
  };
};
module.exports.ac = ac;

// Ofis bilgisayarındaki veriyi buluta yükler (bulut-yukle.bat çalıştırır). depo.db yalnız okunur.
//   node bulut/yukle.js             ilk yükleme: depo.db + resimler. Bulutta veri varsa durur.
//   node bulut/yukle.js --katalog   yalnız yeni katalog paketi (export/ ve katalog/) ve resimleri; buluttaki yerler korunur.
//   node bulut/yukle.js --resimsiz  resimleri yayınlamadan
//   node bulut/yukle.js --uzerine-yaz  buluttaki depoyu depo.db ile değiştirir (önce yedeğini alır)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const { spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
const DB = process.env.DEPO_DB || path.join(KOK, 'depo.db');
const ANAHTAR = path.join(KOK, 'firebase-anahtar.json');
const RESIM = path.join(__dirname, 'resim'), YAYIN = path.join(RESIM, 'yayin'), KAYIT = path.join(RESIM, 'kayit.json');
const var_ = (a) => process.argv.includes(a);
const demo = process.env.FIRESTORE_EMULATOR_HOST;

async function sor(soru) {
  if (process.env.YANIT != null) return process.env.YANIT;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const c = (await rl.question(soru)).trim(); rl.close(); return c;
}

// Her resimden iki kopya: b/ büyük, k/ listelerdeki küçük. Dosya adı resmin özetidir; aynı resim bir kez yüklenir.
async function resimleriHazirla(yollar) {
  const sharp = require('sharp'), catalog = require('../tools/catalog');
  for (const d of ['b', 'k']) fs.mkdirSync(path.join(YAYIN, d), { recursive: true });
  fs.writeFileSync(path.join(YAYIN, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  let kayit = {}; try { kayit = JSON.parse(fs.readFileSync(KAYIT, 'utf8')); } catch {}
  const harita = {}, sorunlu = [];
  let i = 0, n = 0;
  const isci = async () => {
    while (i < yollar.length) {
      const yol = yollar[i++], dosya = catalog.resolveImage(yol);
      if (++n % 500 === 0) console.log(`  ${n} / ${yollar.length} resim`);
      try {
        const st = fs.statSync(dosya), im = `${st.size}-${Math.round(st.mtimeMs)}`;
        let ad = kayit[yol]?.im === im ? kayit[yol].ad : null;
        const buf = ad ? null : fs.readFileSync(dosya);
        ad ??= crypto.createHash('sha256').update(buf).digest('hex').slice(0, 24);
        for (const [k, px, q] of [['b', 1200, 80], ['k', 240, 72]]) {
          const hedef = path.join(YAYIN, k, ad + '.webp');
          if (fs.existsSync(hedef)) continue;
          const gecici = `${hedef}.${n}.tmp`;
          await sharp(buf || dosya).rotate().resize(px, px, { fit: 'inside', withoutEnlargement: true }).webp({ quality: q }).toFile(gecici);
          fs.renameSync(gecici, hedef);
        }
        kayit[yol] = { im, ad }; harita[yol] = ad;
      } catch (e) { sorunlu.push(`${yol}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, isci));
  fs.writeFileSync(KAYIT, JSON.stringify(kayit));
  if (sorunlu.length) { fs.writeFileSync(path.join(RESIM, 'sorunlu.txt'), sorunlu.join('\n')); console.log(`  ${sorunlu.length} resim okunamadı, listesi: bulut/resim/sorunlu.txt`); }
  if (sorunlu.length > yollar.length / 20 && await sor('Resimlerin çoğu bulunamadı (export klasörü eksik olabilir). Yine de sürsün mü? EVET yazın: ') !== 'EVET') throw new Error('Durduruldu, hiçbir şey yüklenmedi.');
  return harita;
}

function yayinla(proje, neler) {
  console.log(`Firebase'e gönderiliyor (${neler})…`);
  const r = spawnSync(`npx --yes firebase-tools@16 deploy --only ${neler} --project ${proje}`, { cwd: KOK, stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error('Firebase yüklemesi tamamlanmadı. Yeniden çalıştırınca kaldığı yerden devam eder.');
}

async function main() {
  if (!demo && !fs.existsSync(ANAHTAR)) throw new Error('firebase-anahtar.json bu klasörde yok (README: Bulut sürümü).');
  const anahtar = demo ? { project_id: 'demo-teknikdepo' } : JSON.parse(fs.readFileSync(ANAHTAR, 'utf8'));
  const { initializeApp, cert } = require('firebase-admin/app');
  const app = initializeApp(demo ? { projectId: anahtar.project_id } : { credential: cert(anahtar) });
  const fire = require('firebase-admin/firestore').getFirestore(app), auth = require('firebase-admin/auth').getAuth(app);
  const depo = require('./depo')(fire);
  const durum = await depo.durum(), yayin = !demo && !var_('--resimsiz');

  if (var_('--katalog')) {
    if (!durum) throw new Error('Bulutta depo verisi yok, önce ilk yüklemeyi yapın.');
    const d = require('../tools/catalog').merged();
    console.log('Resimler hazırlanıyor…');
    const harita = await resimleriHazirla([...new Set(d.materials.flatMap((m) => m.images || []))]);
    if (yayin) yayinla(anahtar.project_id, 'hosting');
    const { out } = await depo.islem('POST', '/api/catalog/import', {}, harita);
    await depo.temizle();
    console.log(`Katalog güncellendi: ${out.added} yeni parça, ${out.updated} güncellenen.`);
    return;
  }

  if (durum && !var_('--uzerine-yaz')) throw new Error(`Bulutta zaten depo verisi var (son değişiklik ${durum.zaman}). Yeni katalog için --katalog kullanın.`);
  if (!fs.existsSync(DB)) throw new Error('depo.db bulunamadı: ' + DB);
  if (durum) {
    const yedek = path.join(KOK, `depo-yedek-bulut-${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.db`);
    fs.writeFileSync(yedek, await depo.yedek());
    console.log('Buluttaki verinin yedeği:', yedek);
    if (await sor('Buluttaki bütün yer kayıtları depo.db ile DEĞİŞTİRİLECEK. Onaylıyorsanız EVET yazın: ') !== 'EVET') { console.log('Vazgeçildi.'); return; }
  }

  const { DatabaseSync } = require('node:sqlite');
  const kaynak = new DatabaseSync(DB, { readOnly: true });
  const yollar = new Set(kaynak.prepare('SELECT images FROM parts').all().flatMap((p) => { try { return JSON.parse(p.images || '[]'); } catch { return []; } }));
  kaynak.close();
  console.log(`${yollar.size} resim hazırlanıyor (ilk seferde uzun sürer)…`);
  const harita = await resimleriHazirla([...yollar]);
  if (yayin) yayinla(anahtar.project_id, 'firestore:rules,hosting');
  const r = await depo.ilkYukleme(DB, harita);
  await depo.temizle();
  console.log(`Yüklendi: ${r.parca} parça, ${r.raf} raf, ${r.yerlesim} yer kaydı.`);

  const { users } = await auth.listUsers(1000);
  if (!users.some((u) => u.customClaims?.rol === 'yonetici')) {
    console.log('\nYönetici hesabı (diğer kullanıcıları uygulamanın menüsünden ekleyeceksiniz):');
    const email = process.env.YONETICI || await sor('E-posta: '), password = process.env.SIFRE || await sor('Şifre (en az 6 karakter): ');
    const u = await auth.getUserByEmail(email).then((x) => auth.updateUser(x.uid, { password }), () => auth.createUser({ email, password }));
    await auth.setCustomUserClaims(u.uid, { rol: 'yonetici' });
    console.log('Yönetici hesabı hazır.');
  }
}
main().then(() => process.exit(0), (e) => { console.error('\nHATA:', e.message); process.exit(1); });

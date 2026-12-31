// Bulut sürümünün sunucu tarafı: giriş denetimi, sonra işlem bulut/depo.js'e gider.
import { createRequire } from 'node:module';
import path from 'node:path';
import { createSign } from 'node:crypto';
import zlib from 'node:zlib';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { girisDenetle } from '../giris.mjs';

export const config = { path: '/api/*' };

// server.js kendi yanındaki dosyaları (tools/) okuduğu için pakete katılmaz, yanına kopyalanır (netlify.toml: included_files)
const kok = process.env.LAMBDA_TASK_ROOT || process.cwd();
const gerek = createRequire(path.join(kok, 'server.js'));

// Sayfanın Firestore'dan okuyabilmesi için Firebase'in kabul ettiği kısa süreli izin (1 saat).
// firebase-admin/auth kullanılmaz: içindeki bir paket Netlify'ın Node ayarında yüklenemiyor (ERR_REQUIRE_ESM).
function izinYaz(anahtar, demo) {
  const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000), kim = demo ? 'firebase-auth-emulator@example.com' : anahtar.client_email;
  const govde = b64({ alg: demo ? 'none' : 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: kim, sub: kim, aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat, exp: iat + 3600, uid: 'depo', claims: { depo: true } });
  return govde + '.' + (demo ? '' : createSign('RSA-SHA256').update(govde).sign(anahtar.private_key, 'base64url'));
}

let ortam;
function hazirla() {
  if (ortam) return ortam;
  const demo = process.env.FIRESTORE_EMULATOR_HOST; // yalnız denemede
  if (!demo && !process.env.FIREBASE_ANAHTAR) throw new Error('FIREBASE_ANAHTAR tanımlı değil');
  const anahtar = demo ? { project_id: 'demo-teknikdepo' } : JSON.parse(process.env.FIREBASE_ANAHTAR);
  const app = initializeApp(demo ? { projectId: anahtar.project_id } : { credential: cert(anahtar) });
  const d = gerek('./bulut/depo.js')(getFirestore(app));
  return (ortam = { d, izin: () => izinYaz(anahtar, demo), proje: anahtar.project_id, demo });
}

const json = (kod, veri, ek = {}) => new Response(JSON.stringify(veri), { status: kod, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...ek } });
const dur = (kod, mesaj) => Object.assign(new Error(mesaj), { code: kod });

export default async function handler(req) {
  const url = new URL(req.url), yol = decodeURI(url.pathname);
  try {
    // Girişi edge-functions/giris.mjs de denetler; işlev ondan bağımsız olarak da korunsun
    const ret = await girisDenetle(req, process.env.GIRIS_KULLANICI, process.env.GIRIS_SIFRE);
    if (ret) return ret;
    const { d, izin, proje, demo } = hazirla();
    if (yol === '/api/ayar') return json(200, { proje, anahtar: process.env.FIREBASE_WEB_ANAHTAR || 'demo', resim: process.env.RESIM_ADRESI || `https://${proje}.web.app`, izin: izin(), demo: !!demo });

    const yazma = req.method !== 'GET';
    // Tarayıcı şifreyi her isteğe kendisi ekler; başka bir sitenin bu yolla kayıt değiştirmesi engellenir
    const kaynak = req.headers.get('origin');
    if (yazma && kaynak && kaynak !== url.origin) throw dur(403, 'İstek başka bir siteden geldi');
    if (yol === '/api/search-log' && req.method === 'POST') {
      const { part_id } = await req.json();
      if (Number.isInteger(part_id) && part_id > 0) await d.aramaYaz(part_id, FieldValue.increment(1));
      return json(200, { ok: true });
    }
    if (yol === '/api/etiket/excel' && req.method === 'POST') return json(200, d.s.etiket.readExcel(Buffer.from(await req.arrayBuffer())));
    if (yol === '/api/etiket/pdf' && req.method === 'POST') return new Response(d.s.etiket.makePdf((await req.json()).labels), { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' } });

    if (!yazma) {
      if (yol === '/api/search-stats') return json(200, await d.aramaListe());
      if (yol === '/api/backup') return new Response(zlib.gzipSync(await d.yedek()), { headers: { 'Content-Type': 'application/gzip', 'Cache-Control': 'no-store' } });
      if (yol === '/api/state' || yol === '/api/version') throw dur(404, 'Bulunamadı'); // ekranlar Firestore'dan okur
      return json(200, await d.oku(yol, Object.fromEntries(url.searchParams)));
    }

    if (yol.startsWith('/api/catalog/')) throw dur(400, 'Katalog ofis bilgisayarından yüklenir: bulut-yukle.bat');
    const arama = /^\/api\/search-log\/(\d+)$/.exec(yol);
    if (arama) { await d.aramaSil(arama[1], FieldValue.delete()); return json(200, { ok: true }); }
    const ham = await req.text();
    const { out, v } = await d.islem(req.method, yol, ham ? JSON.parse(ham) : {});
    return json(200, out, { 'X-Surum': String(v) });
  } catch (e) {
    if (Number.isInteger(e.code) && e.code >= 400 && e.code < 600) return json(e.code, { error: e.message });
    console.error(e);
    return json(500, { error: 'Sunucuda beklenmeyen bir hata oldu' });
  }
}

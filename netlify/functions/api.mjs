// Bulut sürümünün sunucu tarafı: giriş ve yetki denetimi, sonra işlem bulut/depo.js'e gider.
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export const config = { path: '/api/*' };

// server.js kendi yanındaki dosyaları (tools/) okuduğu için pakete katılmaz, yanına kopyalanır (netlify.toml: included_files)
const kok = process.env.LAMBDA_TASK_ROOT || process.cwd();
const gerek = createRequire(path.join(kok, 'server.js'));

const ROLLER = ['bakan', 'duzenleyen', 'yonetici'];
let ortam;
function hazirla() {
  if (ortam) return ortam;
  const demo = process.env.FIRESTORE_EMULATOR_HOST; // yalnız denemede
  if (!demo && !process.env.FIREBASE_ANAHTAR) throw new Error('FIREBASE_ANAHTAR tanımlı değil');
  const anahtar = demo ? { project_id: 'demo-teknikdepo' } : JSON.parse(process.env.FIREBASE_ANAHTAR);
  const app = initializeApp(demo ? { projectId: anahtar.project_id } : { credential: cert(anahtar) });
  const d = gerek('./bulut/depo.js')(getFirestore(app));
  return (ortam = { d, auth: getAuth(app), proje: anahtar.project_id, demo });
}

const json = (kod, veri, ek = {}) => new Response(JSON.stringify(veri), { status: kod, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...ek } });
const dur = (kod, mesaj) => Object.assign(new Error(mesaj), { code: kod });
const KIMLIK = { 'auth/email-already-exists': 'Bu e-posta zaten kayıtlı', 'auth/invalid-email': 'E-posta adresi geçersiz', 'auth/invalid-password': 'Şifre en az 6 karakter olmalı', 'auth/user-not-found': 'Kullanıcı bulunamadı' };

async function kullanicilar(auth, ben, req, uid) {
  if (ben.rol !== 'yonetici') throw dur(403, 'Kullanıcıları yalnız yönetici değiştirebilir');
  if (req.method === 'GET') {
    const { users } = await auth.listUsers(1000);
    return users.map((u) => ({ uid: u.uid, eposta: u.email, rol: u.customClaims?.rol || '', son: u.metadata.lastSignInTime || '' }));
  }
  const b = req.method === 'DELETE' ? {} : await req.json();
  if (b.rol != null && !ROLLER.includes(b.rol)) throw dur(400, 'Yetki geçersiz');
  if (req.method === 'POST') {
    if (!b.rol) throw dur(400, 'Yetki seçin');
    const u = await auth.createUser({ email: String(b.eposta || '').trim(), password: String(b.sifre || '') });
    await auth.setCustomUserClaims(u.uid, { rol: b.rol });
    return { uid: u.uid };
  }
  if (!uid) throw dur(404, 'Bulunamadı');
  if (uid === ben.uid && !(req.method === 'PUT' && b.rol == null)) throw dur(400, 'Kendi hesabınızın yetkisini değiştiremez veya hesabı silemezsiniz');
  if (req.method === 'DELETE') await auth.deleteUser(uid);
  else {
    if (b.rol) await auth.setCustomUserClaims(uid, { rol: b.rol });
    if (b.sifre) await auth.updateUser(uid, { password: String(b.sifre) });
    await auth.revokeRefreshTokens(uid); // yeni yetkiyle yeniden giriş yapsın
  }
  return { ok: true };
}

export default async function handler(req) {
  const url = new URL(req.url), yol = decodeURI(url.pathname);
  try {
    const { d, auth, proje, demo } = hazirla();
    // Giriş ekranının gerek duyduğu, gizli olmayan bilgiler
    if (yol === '/api/ayar') return json(200, { proje, anahtar: process.env.FIREBASE_WEB_ANAHTAR || 'demo', resim: process.env.RESIM_ADRESI || `https://${proje}.web.app`, demo: !!demo });

    const jeton = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1];
    if (!jeton) throw dur(401, 'Giriş yapın');
    const yazma = req.method !== 'GET';
    const ben = await auth.verifyIdToken(jeton, yazma || yol.startsWith('/api/kullanicilar')).catch(() => { throw dur(401, 'Oturum süresi doldu, yeniden giriş yapın'); });
    if (!ROLLER.includes(ben.rol)) throw dur(403, 'Bu hesaba henüz yetki verilmemiş');

    const k = /^\/api\/kullanicilar(?:\/([^/]+))?$/.exec(yol);
    if (k) return json(200, await kullanicilar(auth, ben, req, k[1]));

    // Yalnız bakanların da yapabildikleri: arama sayacı ve etiket PDF'i (depoyu değiştirmez)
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

    if (ben.rol === 'bakan') throw dur(403, 'Bu hesap yalnız bakabilir, değişiklik yapamaz');
    if (yol.startsWith('/api/catalog/')) throw dur(400, 'Katalog ofis bilgisayarından yüklenir: bulut-yukle.bat');
    const arama = /^\/api\/search-log\/(\d+)$/.exec(yol);
    if (arama) { await d.aramaSil(arama[1], FieldValue.delete()); return json(200, { ok: true }); }
    const ham = await req.text();
    const { out, v } = await d.islem(req.method, yol, ham ? JSON.parse(ham) : {});
    return json(200, out, { 'X-Surum': String(v) });
  } catch (e) {
    if (KIMLIK[e.code]) return json(400, { error: KIMLIK[e.code] });
    if (Number.isInteger(e.code) && e.code >= 400 && e.code < 600) return json(e.code, { error: e.message });
    console.error(e);
    return json(500, { error: 'Sunucuda beklenmeyen bir hata oldu' });
  }
}

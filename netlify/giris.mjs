// Tarayıcının kendi kullanıcı adı / şifre penceresi (HTTP Basic). Bilgiler Netlify ortam değişkenlerindedir, kodda yazmaz:
// GIRIS_KULLANICI, GIRIS_SIFRE
const ozet = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function ayni(a, b) {
  const [x, y] = await Promise.all([ozet(a), ozet(b)]);
  let fark = 0;
  for (let i = 0; i < x.length; i++) fark |= x[i] ^ y[i];
  return fark === 0;
}
const metin = (kod, yazi, ek = {}) => new Response(yazi, { status: kod, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...ek } });

// Giriş doğruysa null, değilse gönderilecek yanıt
export async function girisDenetle(req, kullanici, sifre) {
  if (!kullanici || !sifre) return metin(503, 'Giriş bilgileri ayarlanmamış: Netlify ortam değişkenlerine GIRIS_KULLANICI ve GIRIS_SIFRE ekleyin.');
  const gelen = /^Basic\s+(.+)$/i.exec(req.headers.get('authorization') || '')?.[1];
  if (gelen) {
    let acik = '';
    try { acik = new TextDecoder().decode(Uint8Array.from(atob(gelen), (c) => c.charCodeAt(0))); } catch {}
    if (await ayni(acik, `${kullanici}:${sifre}`)) return null;
    await new Promise((r) => setTimeout(r, 1000)); // deneme yanılmayı yavaşlatır
  }
  return metin(401, 'Kullanıcı adı veya şifre yanlış', { 'WWW-Authenticate': 'Basic realm="TeknikDepo", charset="UTF-8"' });
}

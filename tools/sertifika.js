// Telefon ve diğer bilgisayarlarda kamera için HTTPS sertifikası oluşturur (cert/key.pem, cert/cert.pem).
// Kendi kendine imzalı sertifikadır; tarayıcı ilk açılışta bir kez uyarı verir ("Gelişmiş -> Devam et").
// Git for Windows ile gelen openssl kullanılır.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const CERT = path.join(ROOT, 'cert');
const candidates = [
  'openssl',
  'C:/Program Files/Git/usr/bin/openssl.exe',
  'C:/Program Files/Git/mingw64/bin/openssl.exe',
  'C:/Program Files (x86)/Git/usr/bin/openssl.exe',
];
const openssl = candidates.find((c) => { try { execFileSync(c, ['version'], { stdio: 'ignore' }); return true; } catch { return false; } });
if (!openssl) {
  console.error('openssl bulunamadı. Git for Windows kurun (https://git-scm.com) ve tekrar deneyin.');
  process.exit(1);
}
const ips = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4').map((a) => a.address);
const san = ['DNS:localhost', `DNS:${os.hostname()}`, ...new Set(['127.0.0.1', ...ips])].map((x) => (x.startsWith('DNS:') ? x : 'IP:' + x)).join(',');
fs.mkdirSync(CERT, { recursive: true });
execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '3650',
  '-keyout', path.join(CERT, 'key.pem'), '-out', path.join(CERT, 'cert.pem'),
  '-subj', '/CN=TeknikDepo', '-addext', 'subjectAltName=' + san], { stdio: 'inherit' });
console.log('\nSertifika oluşturuldu: cert/ klasörü');
console.log('Kapsadığı adresler: ' + san.replace(/(DNS|IP):/g, ''));
console.log('Sunucuyu yeniden başlatın. Telefonda: https://<bu-bilgisayarın-IP>:5057');

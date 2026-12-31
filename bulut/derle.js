// Netlify'da yayınlanacak sayfayı hazırlar: public/ + giriş ve Firestore bağlantısı -> bulut/yayin/
const fs = require('node:fs');
const path = require('node:path');
const kok = path.join(__dirname, '..'), hedef = path.join(__dirname, 'yayin');

fs.rmSync(hedef, { recursive: true, force: true });
fs.cpSync(path.join(kok, 'public'), hedef, { recursive: true });
fs.copyFileSync(path.join(__dirname, 'bulut.css'), path.join(hedef, 'bulut.css'));
require('esbuild').buildSync({ entryPoints: [path.join(__dirname, 'istemci.js')], outfile: path.join(hedef, 'bulut.js'), bundle: true, minify: true, format: 'iife', target: 'chrome80', legalComments: 'none' });

const sayfa = path.join(hedef, 'index.html');
let html = fs.readFileSync(sayfa, 'utf8');
const degistir = (a, b) => { if (html.split(a).length !== 2) throw new Error('index.html beklenen biçimde değil: ' + a); html = html.replace(a, b); };
degistir('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="bulut.css">\n<meta name="robots" content="noindex">');
const ilk = /<script src="[^"]+"><\/script>/.exec(html)[0];
degistir(ilk, '<script src="bulut.js"></script>\n' + ilk);
fs.writeFileSync(sayfa, html);
console.log('Hazır:', hedef);

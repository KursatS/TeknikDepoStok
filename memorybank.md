# TeknikDepo – Memory Bank

Projenin anahtar bilgileri. Son güncelleme: 31.12.2026, `main` dalındaki koda göre yazıldı.
Ayrıntılı kullanım `README.md` dosyasındadır. Bu depo herkese açıktır: **şifre, anahtar değeri ve depo verisi buraya yazılmaz.**

## 1. Özet

Robot süpürge (Roborock) teknik servisi için **depo yer gösterici**. Bir yedek parçanın hangi depoda, rafta, gözde ve çekmecede durduğunu gösterir. **Stok adedi tutmaz.**

- **Kullanan:** depo görevlisi. Teknisyen genelde PN ile değil cihaz + parça adıyla sorar ("q8 max anakart") veya adını bilmediği arızalı parçayı getirir.
- **Dil:** arayüz ve belgeler Türkçe.
- **İki sürüm, tek kod:** ofis sürümü (yerel ağ) ve bulut sürümü (internet). Depo kuralları ikisinde de `server.js` içindedir.

## 2. Özellikler

**Arama**
- PN, Türkçe/İngilizce ad, model, alternatif PN, bölme notu ile arama; cevapta büyük yer kodu (`D-2 · Çekmece A3`), raf çizimi ve 3B gösterim
- Cihaz + parça adıyla arama (`s7 lidar`); eş anlamlılar `tools/arama-esleri.txt`
- Cihaz ekranı: modelin bütün parçaları resimleriyle, raftakiler önce
- Rafta olmayan PN için karşılık veya benzer parça önerisi, "Bu, aynı parça" ile eşleştirme
- Uyduğu modeller, son aramalar, aranan ama yeri girilmemiş parçalar

**Yerleştirme**
- Parça ekleme, çıkarma, taşıma; çekmeceleri sürükleyip içeriklerini değiştirme
- Okutarak parça ekleme: klavye gibi yazan el terminaliyle peş peşe PN okutma
- "Burada yok" işareti ve "Yerinde bulunamayanlar" listesi
- Sayım Excel'inden aktarma (`tools/sayim-aktar.py`), hazır listeden bir kerelik doldurma (`depo-doldur.json`)

**Depo düzeni**
- Birden çok depo; raf, göz, kutu, çekmece, karışık bölme, raf üstü, raf dibi, raf arkası, yerdeki alanlar
- Oda planı (duvar, kapı, pencere, masa) ve 3B görünüm

**Diğer**
- Çekmece etiketi: Excel'den 4×4 inç termal yazıcı PDF'i, sayfada 2 etiket, Code 128 barkod
- Katalog paketi yükleme (ofis sürümünde), yedek indirme, açık/koyu tema
- Telefonda sade görünüm (`?sade` / `?tam`); düzenleme, TD logosuna 2 saniye basınca açılır
- Kamerayla parça tanıma **kaldırıldı**

## 3. Teknolojiler

| Katman | Kullanılan |
| --- | --- |
| Sunucu | Node.js 22+, `node:http`; web framework'ü yok |
| Veritabanı (ofis) | SQLite, Node'un yerleşik `node:sqlite` modülü |
| Veritabanı (bulut) | Cloud Firestore |
| Arayüz | Düz JavaScript, HTML, CSS; framework ve derleme adımı yok |
| 3B | Three.js r171 (`public/vendor/`) |
| Yazı tipi | Inter (arayüz), Liberation Sans ve Droid Sans Fallback (PDF) |
| Excel okuma, PDF üretme | Kendi kodumuz (`tools/etiket.js`), dış paket yok |
| Sayım aktarma | Python 3, yalnız standart kütüphane |
| Bulut paketleri | `firebase-admin` 14.7.0, `firebase` 13.5.1, `esbuild` 0.28.2, `fflate` 0.8.4, `sharp` 0.35.6 |

Ofis sürümü npm paketi kurmadan çalışır; paketler yalnız bulut sürümü içindir. Otomatik test ve CI yoktur.

## 4. Dosya yapısı

| Yol | Görevi |
| --- | --- |
| `server.js` | Ofis sunucusu, veritabanı şeması, API ve bütün depo kuralları. Sondaki `module.exports`'u bulut sürümü kullanır, kaldırmayın |
| `public/app.js` | Ana arayüz |
| `public/arama.js`, `bul.js`, `cihaz.js` | Cihaz + parça araması, model/benzer parça, Cihaz ekranı |
| `public/okut.js`, `etiket.js`, `room3d.js` | Okutma ekranı, etiket ekranı, 3B görünüm |
| `tools/yerlestir.js` | Okutma ve hazır liste mantığı |
| `tools/catalog.js`, `ceviri.js`, `ad-ayir.js`, `benzer.js` | Katalog paketleri, Türkçe adlar, ad ayrıştırma, benzer parça |
| `tools/*.txt` | Sözlükler, eş anlamlılar, gizli/popüler modeller, model eşleri |
| `bulut/depo.js` | Firestore veri katmanı |
| `bulut/istemci.js`, `derle.js`, `yukle.js` | Bulut tarayıcı kodu, sayfa derleme, ofisten buluta yükleme |
| `netlify/functions/api.mjs` | Bulut API'si |
| `netlify/giris.mjs`, `edge-functions/giris.mjs` | Şifre denetimi |
| `netlify.toml`, `firebase.json`, `firestore.rules` | Yayın ayarları ve veritabanı kuralları |

## 5. Veritabanı

### Ofis: SQLite, `depo.db`

Proje klasöründedir, repoya girmez. Şema `server.js` başındadır ve eksik sütunlar açılışta kendiliğinden eklenir.

| Tablo | İçerik | Önemli alanlar |
| --- | --- | --- |
| `parts` | Parça kataloğu | `pn` (tekil), `name`, `name_en`, `models`, `machine_codes`, `category`, `images`, `info`, `note` |
| `machines` | Cihazlar | `code`, `name`, `title`, `sn` |
| `rooms` | Depolar | `name`, `sort` (ilk sıradaki ana depo) |
| `racks` | Raflar | `room_id`, `name` (harf), `ncols`, `nrows`, `col_w`, `row_h`, `depth`, `x`, `y`, `rot`, `rev` |
| `cells` | Gözler ve raf bölgeleri | `rack_id`, `zone` (grid/top/floor/back/row), `r`, `c`, `kind` (open/box/drawer/mixed), `layout`, `label`, `note`, `boxes` |
| `places` | Parça konabilen her yer | `cell_id` veya `item_id`, `r`, `c` (`r = -1`: çekmeceli gözdeki ayrı koli) |
| `place_parts` | Hangi parça nerede | `place_id`, `part_id`, `missing` |
| `room_items` | Duvar, kapı, masa, yerdeki alan | `room_id`, `kind`, `label`, `note`, konum ve ölçü |
| `part_aliases` | Alternatif PN'ler | `part_id`, `alias`, `note` |
| `search_log` | Arama sayaçları | `part_id`, `n`, `last` |
| `meta` | Sürüm ve bir kerelik işlem kayıtları | `key`, `value` |

İlişki: `rooms → racks → cells → places → place_parts ← parts`

31.12.2026'daki buluta yükleme: 9.462 parça, 12 raf, 1.320 yer kaydı.

### Bulut: Cloud Firestore

Veri sıkıştırılmış birkaç belgede durur; parça başına belge açılmaz, böylece ücretsiz okuma sınırı aşılmaz.

| Belge | İçerik |
| --- | --- |
| `depo/yer` | Raflar, yerler, parça yerleri ve katalogdan sonra değişen parçalar; her kayıtta yeniden yazılır |
| `depo/arama` | Arama sayaçları |
| `katalog/<taban>-liste-N` | Parça listesi (ekranlar okur) |
| `katalog/<taban>-detay-N` | Parçaların bütün bilgisi ve resim eşlemesi (sunucu okur) |

- **Okuma:** tarayıcı doğrudan Firestore'dan okur, değişiklikler anlık gelir.
- **Yazma:** yalnız Netlify işlevi yazar. İşlem bellekteki SQLite kopyasında `server.js` kurallarıyla çalışır, sonuç Firestore'a kaydedilir.
- **Kurallar:** tarayıcı yazamaz; yalnız siteye giriş yapanlar gerekli belgeleri okuyabilir.

## 6. Yayın (deploy)

### Ofis sürümü

- `baslat.bat` → `http://localhost:5056`, ağdaki diğer cihazlar `http://SUNUCU-IP:5056`
- Şifre yoktur, yalnız şirket ağı içindir. `server.js` ve `tools/` değişikliklerinden sonra yeniden başlatın.
- İsteğe bağlı ortam değişkenleri: `PORT`, `DB_FILE`, `EXPORT_DIR`

### Bulut sürümü

| Parça | Hizmet |
| --- | --- |
| Sayfalar, API, şifre denetimi | Netlify (Functions + Edge Functions) |
| Veri | Firestore |
| Tarayıcının okuma izni | Firebase Authentication (kısa süreli özel izin) |
| Resimler (WebP, büyük ve küçük) | Firebase Hosting |

- **Adres:** https://carehouse-depo.netlify.app
- **Firebase projesi:** `carehouse-depo` (Spark, ücretsiz plan)
- **Durum (31.12.2026):** yayında ve şifre penceresi çalışıyor. Raflar, resimler ve kayıt yapma canlı sitede henüz denenmedi.
- **Otomatik yayın:** GitHub'da `main` değişince Netlify `node bulut/derle.js` çalıştırır ve `bulut/yayin/` klasörünü yayınlar.
- **Giriş:** tarayıcının kullanıcı adı / şifre penceresi, herkes için tek ortak bilgi. Giren herkes değişiklik yapabilir.
- **İlk veri yükleme:** ofiste `bulut-yukle.bat`. Yeni katalog veya sözlük için `bulut-yukle.bat --katalog`.

Netlify ortam değişkenleri (değerleri yalnız Netlify'dadır):

| Değişken | Ne |
| --- | --- |
| `FIREBASE_ANAHTAR` | Firebase hizmet hesabı anahtarının bütün içeriği (gizli) |
| `FIREBASE_WEB_ANAHTAR` | Firebase web API anahtarı |
| `GIRIS_KULLANICI`, `GIRIS_SIFRE` | Sitenin girişi |
| `RESIM_ADRESI` | İsteğe bağlı; boşsa `https://<proje>.web.app` |

## 7. Bilinmesi gerekenler

- **Ofis ve bulut birbirine eşitlenmez.** Buluta geçince kayıtlar yalnız bulutta yapılmalı.
- **Netlify sınırı:** ayda 300 kredi, `main`'e her birleştirme 15 kredi. Biterse site ay sonuna kadar kapanır; değişiklikleri toplu birleştirin.
- **Resimler** adresini bilen herkese açıktır; adresler tahmin edilemez.
- **PN biçimi** `0.00.0000` (örn. `9.01.4252`); eski `09.01.4252` yazımı aramada çalışır.
- **Göz numarası** sütun sütun, yukarıdan aşağı gider; `rev` açıksa sağdan başlar.
- **Yedek:** ⋯ → Yedek indir. Buluttan alınan `depo.db` ofis sürümünde de açılır.
- **Repoya girmeyenler:** `depo.db`, yedekler, `depo-doldur*`, `export/`, `katalog/`, `firebase-anahtar.json`, `firebase/`, `.env*`.
- **Repo:** https://github.com/KursatS/TeknikDepoStok (herkese açık), ana dal `main`.

# TeknikDepo

Robot süpürge teknik servisi için **depo yer gösterici**. Stok tutmaz; hangi parçanın deponun neresinde durduğunu gösterir. Yerel ağda çalışır (`http://localhost:5056`).

## Çalıştırma

1. [Node.js 22 veya üzerini](https://nodejs.org) kurun (bir kez).
2. **`baslat.bat`** dosyasına çift tıklayın. Tarayıcı kendiliğinden açılır.

Kapatmak için açılan siyah pencereyi kapatın. Siyah pencerede diğer bilgisayarların kullanacağı adres de yazar.

## Ekran

- **Arama:** üstteki kutuya PN, parça adı, model veya alternatif PN yazın; listeden seçin (ok tuşları + Enter). Sağda **cevap kartı** açılır: büyük yer kodu (örn. `D-2 · Çekmece A3`), rafın küçük çizimi, **3B'de göster** düğmesi.
- **Raflar:** bir seferde bir raf görünür; üstteki harflerden (A, B, C…) geçilir.
- **Oda:** deponun 3B görünümü veya kuş bakışı planı.
- **Cihaz:** seçilen modelin bütün parçaları resimleriyle tek ekranda.
- **⋯ menüsü:** parça listesi, depoları yönet, yedek indir, açık/koyu tema, telefon görünümü.
- **Düzenleme:** düğme düzenlenecek şeyin üstündedir. Bir rafın **Düzenle** düğmesi yalnız o rafı, Oda ekranındaki **Düzenle** yalnız oda yerleşimini açar; işiniz bitince **Bitti**.

## Tezgâhta: teknisyen geldiğinde

- **Cihaz ve parça adıyla sormak:** aramaya teknisyenin söylediği gibi yazın: `q8 max anakart`, `q8 max anakart var mı`, `s7 lidar`. Sıra, büyük harf ve Türkçe karakter fark etmez (`q8 max yan firca`). Teknisyenlerin farklı söylediği adlar (`lidar = lds`, `pil = batarya`) `tools/arama-esleri.txt` dosyasındadır; satır ekleyip sayfayı yenilemek yeterlidir.
- **Parçanın ne olduğu bilinmiyorsa:** **Cihaz** sekmesinden (telefonda **Cihaz seç, parçaların resimlerine bak**) modeli seçin. O modelin katalogdaki bütün parçaları resimleriyle çıkar; raftakiler önce gelir ve yeri yazar. **Rafta olanlar**, kategori düğmeleri veya **İçinde ara** ile daraltın. Resme dokununca büyür; ok tuşlarıyla (telefonda kaydırarak) sıradaki parçaya geçip getirilen parçayla karşılaştırın.
- **Cihazın modeliyle bakmak:** aramaya modeli yazın (`Q-Revo S`) ve model satırına tıklayın (Enter). O modelin raftaki bütün parçaları resimleriyle listelenir, çekmeceleri turuncu yanar. Üstteki kategori düğmeleriyle veya **İçinde ara** kutusuyla (fırça, sensör…) daraltın; teknisyenin elindeki parçayı resimden seçin.
- **Teknisyen yanlış PN girdiyse:** söylediği PN'i aramaya yazın.
  - Katalogda eşi biliniyorsa doğrudan *"rafta yok, bizdeki karşılığı şu"* çıkar; **Kopyala** ile doğru PN'i ERP'ye yapıştırın.
  - Bilinmiyorsa raftaki benzer parçalar resimleriyle ve neden benzediği (aynı ad, aynı cihaz, renk farkı…) yazılarak önerilir. Doğrusunu bulunca **Bu, aynı parça** deyin; bir daha sormaz. Yanlış eşleştirdiyseniz **kaldır** ile geri alınır. (Telefonda eşleştirme düğmesi yalnız düzenleme modunda görünür.)

Öneriler tahmindir: kaydetmeden önce resmi ve cihazı karşılaştırın.

- **Bu parça başka modele de uyar mı:** parçayı açınca adının altında **Uyduğu modeller** yazar (katalogdaki bilgiye göre, her PN için ayrı).
- **Parça yerinde çıkmadıysa:** yer kartının altındaki **Burada yok** ile işaretleyin (kayıt silinmez, sonraki aramalarda uyarı görünür). Parçayı başka yerde bulduysanız **Başka yerde buldum** deyip yeni yerini seçin; kayıt oraya taşınır. İşaretlenenlerin hepsi **⋯ → Yerinde bulunamayanlar** listesinde (telefonda arama ekranının altında) toplanır.

## Gizlenen modeller

Türkiye'de olmayan veya serviste onarılmayan modeller `tools/gizli-modeller.txt` dosyasında yazılıdır; bunlar model aramasında, parça listesindeki model süzgecinde ve **Uyduğu modeller** satırında görünmez. Parçalar silinmez, PN ve adla arama aynen çalışır. Bir modeli geri getirmek için satırını silip sayfayı yenilemek yeterlidir.

`tools/populer-modeller.txt` Türkiye'de çok satılan modellerin sıralı listesidir: **Uyduğu modeller** satırında önce bunlar görünür, diğerleri **+N model daha** düğmesinin arkasında kalır.

`tools/model-esleri.txt` katalogda yalnız Çin adıyla geçen cihazları bizdeki adına bağlar (`T7 Pro = S6 MaxV`); solda PN yazılırsa model yalnız o parçaya eklenir (`9.01.1104 = S7 MaxV`).

## PN biçimi

Parça numaraları `0.00.0000` biçimindedir (örn. `9.01.4252`), Roborock kataloğu ve sayım Excel'leriyle aynı. Eski `09.01.4252` yazımıyla aramak da çalışır; eski veritabanları açılışta bir kez yeni biçime çevrilir.

## Parça adları

Parça adları katalogdaki İngilizce addan şu biçimde üretilir: `Ana fırça dişli kutusu (siyah) · Pearl · Global` (parça · cihaz kod adı · bölge; "Çin" = Mainland). Çeviri sözlükleri `tools/sozluk-adlar.txt` (tam ad) ve `tools/sozluk-kelimeler.txt` (kelime) dosyalarındadır; bir karşılığı düzeltip programı yeniden başlatınca o addaki bütün parçalar güncellenir. Elle değiştirdiğiniz adlara dokunulmaz. Eski adlar veritabanında saklanır; İngilizce adla arama da çalışır.

## Depo düzeni

- **Depolar (odalar):** "Teknik Servis Deposu", "Yan depo", "Arka depo"… **⋯ → Depoları yönet** ile depo eklenir, adı değiştirilir, sıralanır veya silinir. Listede en üstteki depo **ana depodur**: bir parça hem ana depoda hem başka depoda varsa aramada önce ana depodaki yeri gösterilir.
- **Raf:** her depoda her raf bloğu bir harf alır (A, B, C…). Gözler sütun sütun numaralanır: 1. sütun yukarıdan aşağı A-1, A-2, A-3, sonra A-4… Raf, sağ alt köşedeki tutamaçtan sürüklenerek büyütülür veya küçültülür. Sütun ve kat çizgileri sürüklenerek ölçü ayarlanır.
- **Göz içeriği:** açık raf (parçalar doğrudan), kutu(lar), çekmeceli kasa (her sırada farklı çekmece sayısı olabilir, örn. `6, 6, 4, 2`) veya karışık.
- **Karışık bölme:** parçaların tek tek dizilmediği yerler (örn. çıkma parçalar). Rafta **Düzenle** → göze tıklayın → **Karışık** → not yazın ("Saros çıkma parçaları"). **Bütün sıra boydan boya tek bölme olsun** işaretlenirse o sıra tek alan olur ("C rafı alt sıra"); diğer gözlerin numaraları değişmez, oradaki parça kayıtları kaybolmaz. Arama kutusuna notu yazınca yeri bulunur; parçaları tek tek girmek gerekmez. Geri almak için sıraya tıklayıp **Sırayı gözlere ayır**.
- **Raf üstü** ("A raf üstü") ve **raf dibi** ("A raf dibi") ayrı konumlardır.
- **Raf arkası** ("H raf arkası üst sıra"): sırt sırta duran iki rafın arasındaki boşluk, her kat ayrı yerdir. Raf ayarlarından (**Düzenle → Ayarlar → Raf arkasında da parça var**) açılıp kapatılır.
- **Yerdeki alanlar** ("Yer 1"): yerde duran cihaz ve koliler için. Planda **Düzenle → Yer** ile eklenir. Alana tıklayınca adı ve orada duran cihazlar yazılır; not aramada bulunur, istenirse parça da bağlanır.
- Konum örneği: `A-4 · Çekmece B3`, başka depoda `Yan depo › B-2 · Kutu 1`

Normal modda bir göze, kutuya veya çekmeceye tıklayınca içindeki parçalar açılır; "Parça ekle" ile katalogdan parça bağlanır. İçinde parça olan bir yer silinemez (önce parçaları çıkarın).

**Okutarak parça ekleme (el terminali):** telefonda ana ekrandaki, bilgisayarda **⋯** menüsündeki **Okutarak parça ekle** düğmesi. Konumu yazarak arayın (`d10`, `e üst`, `yer 1`), **Koli** veya **Çekmece** seçin, sonra PN'leri peş peşe okutun.
- Her okutulan PN için o bölümde boş koli/çekmece kullanılır, boş yoksa bir tane daha açılır. Çekmeceli gözde koli okutulursa koliler çekmecelerin üstünde ayrı bir sıra olur.
- Aynı PN o bölümde zaten varsa yeni yer açılmaz, uyarı verir; ikinci kolisi varsa **Bir koli daha aç** deyin. Yanlış okutma **Geri al** ile silinir.
- Katalogda olmayan PN yeni parça olarak açılır (adı sonradan yazılır). PN'e benzemeyen barkod kaydedilmez.
- Terminal klavye gibi yazmalıdır (barkod uygulamasında "klavye çıkışı"); sonunda Enter göndermesi şart değildir. Terminalsiz girmek için **Elle yaz**.

**Hazır listeden doldurma:** proje klasörüne konan `depo-doldur.json` bir kez uygulanır (önce veritabanı yedeği alınır), sonra adı değişir ve yanına rapor yazılır. Biçim: `{ "satirlar": [{ "pn": "9.01.4980", "ad": "", "konum": "D10" }], "bosalt": ["D10"] }`. `bosalt` içindeki gözlerde listede olmayan kayıtlar silinir. Konum `H UST` (raf üstü) veya `H DIP` (raf dibi) da olabilir.

**Parça taşıma:** yer panelinde parçanın yanındaki **Taşı** (veya birden çok parça varsa **Hepsini taşı**) düğmesine basın; hedef yeri listeden arayın ya da **Rafta tıklayarak seç** deyip raftaki çekmeceye/kutuya tıklayın. Parça detayında da her yerin yanında **Taşı** vardır.

**Çekmeceleri sürükle-bırak:** rafta bir çekmeceyi (kutu, açık raf) tutup başka bir çekmecenin üstüne bırakınca ikisinin içeriği yer değiştirir. Yanlışlıkla olduysa çıkan bildirimdeki **Geri al** ile düzeltilir.

**Arama önerilerinin sırası:** tam PN eşleşmesi en üstte; sonra depoda yeri olan parçalar, sonra PN ailesine göre `9.01`, `9.02`, `9.06`, `8.02`, `8.06`, `8.04`, diğerleri (sıra `public/app.js` içindeki `PN_FAMILIES` listesindedir).

**Son aramalar:** boş arama kutusuna tıklayınca bu bilgisayarda son açılan 10 parça listelenir.

**Parça listesi** (⋯ menüsünde) depoda yeri olan parçalarla açılır; üstteki seçimden bütün katalog veya **aranan ama yeri girilmemiş** parçalar gösterilir. Bu sonuncusu en çok arananlar üstte olacak şekilde sıralanır; **Yer ver** ile hemen yer atanır. Sayaç tüm bilgisayarlarda ortaktır.

Adı "Global" veya "Türkiye" ile biten parçalar sonuçlarda önce gelir.

**Oda** görünümünde depo 3B (izometrik) veya plan olarak görülür. Planda (**Düzenle**'ye basınca) raflar, duvar, kapı, pencere, masa ve yazı yerleştirilir. Seçilen nesne kenar/köşe tutamaçlarından boyutlandırılır, üstteki yuvarlak düğmeden istenen açıya döndürülür (Shift ile serbest açı).

Plan kısayolları (Düzenle açık, bir raf veya nesne seçiliyken):
- **Ctrl+C / Ctrl+V:** kopyala, yapıştır. Raf kopyası aynı ölçü, açı ve çekmece/kutu düzeniyle, depodaki ilk boş harfle oluşur (A ve B varsa C; C silinirse sonraki kopya yine C olur). Parçalar kopyalanmaz. Başka depoya geçip yapıştırmak da olur.
- **Ctrl+D:** çoğalt (kopyala + yapıştır tek adımda)
- **R:** 90° döndür · **Ok tuşları:** 10 cm kaydır (Shift ile 1 cm) · **Delete:** sil · **Esc:** seçimi bırak

**Duvar çiz** (Planda, Düzenle açıkken): ilk tık duvarın başlangıcı, her yeni tık bir köşedir. Çift tık, sağ tık veya Esc zinciri bitirir; ikinci Esc çizimden çıkar. Duvar varsayılan olarak 15°'lik adımlarla döner (Shift ile serbest açı), uçlar mevcut duvar uçlarına yapışır, çizerken uzunluk metre olarak görünür. Kalınlık araç çubuğundan ayarlanır.

3B görünümde tüm depolar yan yana durur. Bir deponun zeminine veya üstteki depo sekmesine tıklayınca kamera o depoya yaklaşır; **Tüm depolar** düğmesi hepsini birlikte gösterir.
- Kameranın baktığı taraftaki duvarlar, kapılar ve pencereler otomatik saydamlaşır, raflar hep görünür kalır.
- Parça aranınca o parçanın olmadığı raflar saydamlaşır. Sonuca tıklayınca kamera çekmecenin olduğu rafın önüne gider ve çekmeceye bakar.
- Düzenle açıkken raf veya nesne 3B'de tutulup sürüklenerek taşınır (10 cm adım). **R** seçiliyi 90° döndürür, **Esc** seçimi bırakır. Boş yeri sürüklemek kamerayı döndürür.

**Göz numaralama yönü:** göz numaraları sütun sütun gider (1, 2, 3 üst üste, 4 yandaki sütunun üstü). Varsayılan olarak rafa önden bakınca sol üstten başlar; arka arkaya duran raflarda karşı rafın numarası pencere tarafından başlasın diye raf ayarlarından (rafta Düzenle → Ayarlar) **Numaralama sağdan başlasın** işaretlenir.

**Sayım dosyasını aktarma:** `python tools/sayim-aktar.py` (deneme, hiçbir şey değiştirmez) ve `--apply` (uygular). Sunucu çalışırken DEPO_SAYIM.xlsx'teki raf konumlarına göre parçaları gözlere koyar; katalogda olmayanları ekler, uygun olmayan satırları `DEPO_SAYIM_RAPOR.txt` dosyasına yazar. Seçenekler dosyanın başındaki açıklamada.

**Çekmece etiketi:** **⋯ → Çekmece etiketi oluştur** ile depo sayım Excel'ini (`.xlsx`) seçin; PDF olarak rafın tamamını, tek çekmeceyi (satırdaki **PDF**) veya işaretlediğiniz çekmeceleri indirin. Sayfa 4×4 inçtir, üstte ve altta birer etiket (4×2 inç) vardır: PN, isim, Code 128 barkod ve tarih. **Yazdırırken kağıt 4×4 inç, ölçek %100 olmalı.** PN, ad ve konum sütunları başlıklarından bulunur; başlık yoksa B, C, D sütunları okunur. Excel yalnız okunur, depodaki kayıtlar değişmez.

**Telefonda sade görünüm:** telefondan (dar ekrandan) açınca otomatik olarak sade arama ekranı gelir. PN veya parça adı yazınca sonuçlar hemen altta çıkar. Bir parçaya dokununca büyük yer kodu, rafın önden çizimi ve gözün içindeki çekmece dizilimi görünür (bulunan yer turuncu); **3B'de göster** odayı o çekmeceye bakarak açar. Telefonun geri tuşu listeye döner.

**Telefonda gizli düzenleme:** ana ekranda sol üstteki **TD** logosuna 2 saniye basılı tutun. Parça sayfasında **Yerini değiştir**, **Buradan çıkar** ve **Başka yere de ekle** düğmeleri, üstte de **Tam görünüm** çıkar. Yer seçmek üç dokunuştur: raf → göz → çekmece. Aynı şekilde tekrar basılı tutunca gizlenir.

Bilgisayarda **⋯ → Telefon görünümü** sade ekranı açar. Adrese `?sade` veya `?tam` eklemek de olur.

## Yeni model: parça bilgisi ve resimleri ekleme (katalog paketi)

Yeni bir model çıktığında parça bilgilerini ve resimlerini programa kendiniz ekleyebilirsiniz:

1. Paketi hazırlayın: mevcut `export/` klasörüyle aynı biçimde bir klasör. İçinde `roborock_data.json` (parçalar, uyumlu cihazlar, alternatifler) ve `images/` klasörü olmalı. Biçim `export/SCHEMA.md` dosyasında anlatılır.
2. **⋯ → Parça listesi → Katalog paketleri → Klasör seç ve yükle** ile o klasörü seçin. Dosyalar sunucuda `katalog/<paket adı>/` altına kopyalanır. (İsterseniz klasörü elle `katalog/` altına da koyabilirsiniz.)
3. **Kataloğa aktar** deyin. `export/` ve tüm `katalog/` paketleri birleştirilir: yeni parçalar eklenir, var olanların resim, kategori, alternatif ve uyumlu cihaz bilgisi güncellenir. Depodaki yerler ve adlar korunur.

## Birden fazla kişi / telefon

- Uygulama bir bilgisayarda (sunucu) çalışır, diğerleri tarayıcıdan bağlanır. Veriler ortaktır, bir kişinin değişikliği diğerlerinde birkaç saniye içinde görünür.
- Diğer bilgisayarlar ve telefonlar: `http://SUNUCU-IP:5056`
- Sunucu bilgisayarı açık ve uygulama çalışıyor olmalı. Windows güvenlik duvarının 5056 portuna izin vermesi gerekir.
- Uygulamada giriş şifresi yoktur; sadece şirket ağında kullanın.

## Veri

Tüm veriler `depo.db` dosyasında tutulur (repoya girmez). Yedek için **⋯ → Yedek indir** seçeneğini veya bu dosyayı kopyalamayı kullanın.

## Bulut sürümü (Netlify + Firebase)

Aynı uygulamanın internetten, girişle açılan hali. Ofisteki `baslat.bat` sürümü değişmez, ayrı çalışır; **iki sürümün verisi birbirine eşitlenmez**, buluta geçtikten sonra kayıtlar yalnız bulutta yapılmalıdır.

| Parça | Nerede |
| --- | --- |
| Ekranlar ve kayıt işlemleri | Netlify (`netlify/functions/api.mjs`, kurallar yine `server.js`'te) |
| Raf, yer ve parça verisi | Firestore (`bulut/depo.js`) |
| Giriş | Tarayıcının kullanıcı adı / şifre penceresi (`netlify/giris.mjs`) |
| Resimler | Firebase Hosting (adresini bilen herkes açabilir; adresler tahmin edilemez) |

**Giriş:** adres açılınca tarayıcı kullanıcı adı ve şifre sorar; herkes aynı bilgiyi kullanır ve giren herkes değişiklik yapabilir. Şifre kodda yazmaz, Netlify'daki `GIRIS_KULLANICI` ve `GIRIS_SIFRE` değişkenlerindedir. Değiştirince **Deploys → Trigger deploy** ile yeniden yayınlayın; açık kalan ekranlar kapatılana kadar okumaya devam eder.

### Kurulum (bir kez)

1. [Firebase konsolunda](https://console.firebase.google.com) proje açın (ücretsiz Spark planı yeter).
2. **Authentication → Get started** deyin (yöntem seçmeniz gerekmez; sayfanın veriyi okuma izni için kullanılır). **Firestore Database → Create database**: *production mode*, konum `nam5 (United States)` (Netlify sunucusuna yakın olduğu için kayıtlar hızlı olur). **Hosting → Get started**'a girip adımları geçin.
3. **Project settings → Service accounts → Generate new private key**. İnen dosyayı `firebase-anahtar.json` adıyla proje klasörüne (ya da içindeki `firebase` klasörüne) koyun. **Bu dosyayı kimseyle paylaşmayın, GitHub'a yüklemeyin.** Yükleme `PERMISSION_DENIED` verirse [IAM sayfasında](https://console.cloud.google.com/iam-admin/iam) `firebase-adminsdk` hesabına **Cloud Datastore User** rolünü ekleyin.
4. Ofis bilgisayarında programı `baslat.bat` ile bir kez açıp kapatın, sonra **`bulut-yukle.bat`** dosyasını çalıştırın. Firebase girişi için tarayıcı açar, resimleri küçültüp yükler ve `depo.db`'yi aktarır (dosyayı değiştirmez).
5. [Netlify](https://app.netlify.com)'da **Add new project → Import an existing project → GitHub** ile bu depoyu seçin. Ortam değişkenleri:
   - `FIREBASE_ANAHTAR`: `firebase-anahtar.json` dosyasının bütün içeriği (gizli olarak işaretleyin)
   - `FIREBASE_WEB_ANAHTAR`: [Google Cloud'da](https://console.cloud.google.com/apis/credentials) proje seçiliyken **Browser key (auto created by Firebase)** satırındaki **Show key**
   - `GIRIS_KULLANICI` ve `GIRIS_SIFRE`: sitenin kullanıcı adı ve şifresi. Site internete açık olduğu için uzun ve tahmin edilmesi zor bir şifre seçin.

### Sonradan

- **Yeni katalog paketi:** paketi ofiste `katalog/` altına koyup `bulut-yukle.bat --katalog` çalıştırın. Buluttaki yerler korunur.
- **Sözlük (`tools/sozluk-*.txt`) değişikliği** bulutta `bulut-yukle.bat --katalog` çalıştırılınca uygulanır.
- **Yedek:** **⋯ → Yedek indir** ofisteki sürümle de açılabilen bir `depo.db` verir.
- **Ücretsiz sınırlar:** Netlify'da `main`'e her birleştirme bir yayın sayılır (15 kredi, ayda 300 kredi). Kredi biterse site ay sonuna kadar kapanır.

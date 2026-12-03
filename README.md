# TeknikDepo

Robot süpürge teknik servisi için **depo yer gösterici**. Stok tutmaz; hangi parçanın deponun neresinde durduğunu gösterir. Yerel ağda çalışır (`http://localhost:5056`).

## Çalıştırma

1. [Node.js 22 veya üzerini](https://nodejs.org) kurun (bir kez).
2. **`baslat.bat`** dosyasına çift tıklayın. Tarayıcı kendiliğinden açılır.

Kapatmak için açılan siyah pencereyi kapatın. Siyah pencerede diğer bilgisayarların kullanacağı adres de yazar.

## Depo düzeni

- **Sıra (duvar):** her duvar bir harf alır: A, B, C… Ortadaki raflar da kendi harfini alır.
- **Raf:** sıradaki raf üniteleri soldan sağa A-1, A-2, A-3… diye numaralanır.
- **Kat:** her rafın katları yukarıdan aşağı 1, 2, 3…
- **Kata yerleşenler:** Kasa (çekmeceli kutu, her sırada farklı çekmece sayısı olabilir, örn. `6, 6, 4, 2`), Kova, Koli, Alan.
- **Raf üstü:** her sıranın tepesi "A raf üstü" diye tek bir konumdur.
- Konum örneği: `A-3 · 2. kat · Kasa 1 · B4`

"Düzenleme modu"nu açıp sıra, raf, kat ve kasaları ekleyin. Normal modda bir çekmeceye, kovaya veya koliye tıklayınca içindeki parçalar açılır, "+ Parça ekle" ile katalogdan parça bağlanır. İçinde parça olan bir yer silinemez (önce parçaları çıkarın).

Arama kutusuna PN, ad veya model yazınca parçanın olduğu yer parlar. Kuş bakışı oda görünümünde rafların odadaki yeri sürükleyerek ayarlanır.

## Kamerayla parça tanıma (isteğe bağlı)

Teknisyenin getirdiği bilinmeyen parçayı kameraya tutunca, görüntüyü katalog fotoğraflarıyla karşılaştırıp en çok benzeyen parçaları ve depodaki yerlerini canlı gösterir. Barkod veya yazı okumaz, tamamen görsel benzerlik kullanır. Sonuç kesin değildir, aday listesidir. Cihaz modelini seçmek doğruluğu artırır.

Kurulum (sunucu bilgisayarında, bir kez):

1. `export/` klasörü (Roborock kataloğu) proje klasöründe olmalı.
2. **`kamera-hazirla.bat`**: görüntü tanıma paketini kurar ve katalog fotoğraflarını tarar (internet gerekir, 30-90 dk sürebilir, kaldığı yerden devam eder).
3. **`sertifika-olustur.bat`**: telefonda ve diğer bilgisayarlarda kamera için gereken HTTPS sertifikasını oluşturur.
4. Sunucuyu yeniden başlatın.

## Birden fazla kişi / telefon

- Uygulama bir bilgisayarda (sunucu) çalışır, diğerleri tarayıcıdan bağlanır. Veriler ortaktır, bir kişinin değişikliği diğerlerinde birkaç saniye içinde görünür.
- Diğer bilgisayarlar: `http://SUNUCU-IP:5056`
- Telefonlar ve kamera kullanacak diğer bilgisayarlar: `https://SUNUCU-IP:5057` (ilk açılışta "bağlantı gizli değil" uyarısı çıkar: Gelişmiş → Devam et).
- Sunucu bilgisayarı açık ve uygulama çalışıyor olmalı. Windows güvenlik duvarının 5056 ve 5057 portlarına izin vermesi gerekir.
- Uygulamada giriş şifresi yoktur; sadece şirket ağında kullanın.

## Veri

Tüm veriler `depo.db` dosyasında tutulur (repoya girmez). Yedek için uygulamadaki **Yedek al** düğmesini veya bu dosyayı kopyalamayı kullanın.

# VaultClip store listing copy — Turkish (optional secondary locale)

Turkish is an optional secondary locale. The extension already ships `tr` strings
(`extension/_locales/tr/messages.json`), and the app UI is fully translated, so the
localized listing and screenshots under `assets/…/tr/` can be added in the same
submission or later. Do not submit Turkish listing copy without the matching screenshots.

Everything between `<!-- field:… -->` markers is validated by `tools/validate_store.py`.

## Başlıklar

Microsoft Store ürün adı (tek ad rezerve edilir):

| Seçenek | Başlık | Karakter |
|---|---|---|
| Önerilen | VaultClip — Düzenli Video İndirici | 34 |
| Alternatif 1 | VaultClip: Videoları Kaydet ve Düzenle | 38 |
| Alternatif 2 | VaultClip | 9 |

Chrome Web Store başlığı `extension/manifest.json` içindeki isimden gelir:

<!-- field:chrome_name -->
VaultClip — Düzenli Sosyal Video Kaydedici
<!-- /field -->

## Kısa açıklamalar

Chrome Web Store özeti (manifest `description` alanıyla aynı olmalı):

<!-- field:chrome_summary -->
X, TikTok ve Instagram videolarını tek tıkla bilgisayarındaki VaultClip'e kaydeder.
<!-- /field -->

Microsoft Store **Kısa açıklama** (sınır 1.000):

<!-- field:ms_short_description -->
VaultClip, X, Instagram ve TikTok'ta kaydetmeye hakkınız olan videoları bilgisayarınızda düzenli klasörlere kaydeder. Bir link yapıştırın ya da tarayıcıda Kaydet'e tıklayın; VaultClip videoyu indirir, platform, hesap ve aya göre klasörler ve aranabilir bir kütüphanede tutar. Windows 10/11.
<!-- /field -->

## Microsoft Store açıklaması

<!-- field:ms_description -->
VaultClip, sosyal videolardan kendi arşivinizi tutmanız için bir Windows masaüstü uygulamasıdır. X, Instagram ya da TikTok'taki bir gönderiyi tek tıkla kaydedin; VaultClip dosyayı bulmak istediğiniz yere koyar — platform, @hesap ve aya göre düzenler — indirilenler klasöründe bırakmaz.

Yalnızca sahibi olduğunuz ya da saklamaya izniniz olan videoları kaydedin. VaultClip medyayı barındırmaz, yüklemez ve paylaşmaz.

Tek tık ya da tek yapıştırma
• VaultClip tarayıcı eklentisinin X, Instagram ve TikTok videolarına eklediği Kaydet düğmesine tıklayın.
• Ya da bir linki kopyalayıp VaultClip'e yapıştırın. Birden çok link alt alta yapıştırılabilir.
• "Kopyalanan linkleri indir" seçeneğini açın; VaultClip tepside çalışırken kopyaladığınız linkleri alır.

Düzenli kalan dosyalar
Platform/@hesap/YYYY-AA, Koleksiyon/Platform/@hesap ya da YYYY-AA/Platform gibi bir klasör düzeni seçin. Dosya adları tarih, başlık ve video kimliğini içerir. VaultClip daha önce kaydettiklerinizi hatırlar; aynı video tekrar indirilmez, "Zaten kütüphanede" diye işaretlenir.

Gerçekten kullanılabilir bir kütüphane
Platform, koleksiyon, hesap ya da başlığa göre arayın ve filtreleyin. Videoyu yerleşik oynatıcıda oynatın, bir klip kırpın, dosyayı kopyalayın, klasörünü açın ya da artık istemediğiniz öğeleri silin.

Biçimler ve kalite
MP4, MP3 ya da GIF olarak kaydedin. En iyi kaliteyi seçin ya da 1080p / 720p ile sınırlayın. Her hesabı istediğiniz yere koymak için koleksiyonlar ve otomatik yönlendirme kuralları oluşturun. Yalnızca girişten sonra görünen Instagram gönderileri için Ayarlar'da bir cookies.txt dosyası seçin.

Tasarımı gereği gizli
İndirmeler bilgisayarınızda çalışır. VaultClip hesabı yoktur, reklam yoktur ve videolarınız hiçbir zaman yüklenmez. Tarayıcı eklentisi yalnızca bilgisayarınızdaki uygulamayla 127.0.0.1 üzerinden konuşur. Ayarlar, kütüphane ve kuyruk bilgileri yerel olarak saklanır.

İlk açılış ve gereksinimler
• Windows 10 veya 11, x64.
• İlk açılış ve indirmeler için internet bağlantısı. VaultClip ilk açılışta indirme motorunu (yt-dlp) yt-dlp projesinin GitHub sürümlerinden kurar ve yayıncının SHA-256 sağlamasını doğrular.
• Tarayıcı eklentisi uygulamayla birlikte gelir (Chrome, Edge, Brave, Arc); Ayarlar › Tarayıcı eklentisi klasörünü ve nasıl yükleneceğini gösterir.
• Arayüz İngilizce ve Türkçe. Eklenti tarayıcınızın dilini izler.
• Sistem tepsisinde sessizce çalışır; isterseniz Windows ile başlar.

VaultClip dosyaları yerel olarak kaydeder; girişleri ya da ödeme duvarlarını aşmaz. İçerik indirmek her platformun koşulları ve telif hakkı yasasıyla sınırlanabilir; VaultClip'i yalnızca saklamaya izniniz olan içerik için kullanın. VaultClip bağımsız bir üründür; X Corp., Instagram, Meta ya da TikTok ile bağlantılı değildir.
<!-- /field -->

## Microsoft Store özellikleri

Her satır bir özelliktir (sınır 200 karakter, en çok 20 özellik).

<!-- field:ms_feature -->
X, Instagram ve TikTok videolarında Chrome, Edge, Brave ya da Arc için tek tık Kaydet düğmesi.
<!-- /field -->

<!-- field:ms_feature -->
Bir ya da birkaç link yapıştırın; yapıştırır yapıştırmaz indirme başlar.
<!-- /field -->

<!-- field:ms_feature -->
Her dosyayı platform, @hesap ve aya göre düzenler — rastgele dosya adı yok.
<!-- /field -->

<!-- field:ms_feature -->
Kopya koruması, kütüphanede olan videoyu tekrar indirmek yerine işaretler.
<!-- /field -->

<!-- field:ms_feature -->
Aranabilir kütüphane: platform, koleksiyon, hesap ya da başlığa göre filtreleyin; yerleşik oynatıcıda oynatın.
<!-- /field -->

<!-- field:ms_feature -->
Hızlı kırpma: oynatıcıdan klip kaydedin; satırdan dosyayı kopyalayın ya da klasörünü açın.
<!-- /field -->

<!-- field:ms_feature -->
MP4, MP3 ya da GIF çıktısı; en iyi kalite ya da 1080p / 720p sınırı.
<!-- /field -->

<!-- field:ms_feature -->
Koleksiyonlar ve otomatik yönlendirme kuralları her hesabı istediğiniz yere klasörler.
<!-- /field -->

<!-- field:ms_feature -->
Yalnızca girişten sonra görünen Instagram gönderileri için cookies.txt dosyası kullanın.
<!-- /field -->

<!-- field:ms_feature -->
İngilizce ve Türkçe arayüz; tarayıcı eklentisi tarayıcınızın dilini izler.
<!-- /field -->

<!-- field:ms_feature -->
Sistem tepsisinde çalışmaya devam eder; isterseniz Windows ile başlar ve indirme bitince bildirim gösterir.
<!-- /field -->

<!-- field:ms_feature -->
İndirmeler bilgisayarınızda çalışır: hesap yok, reklam yok, medyanız yüklenmez.
<!-- /field -->

## Microsoft Store anahtar sözcükleri

En çok 7 terim, terim başına 40 karakter, toplam 21 benzersiz sözcük.

<!-- field:ms_keyword -->
video indirici
<!-- /field -->

<!-- field:ms_keyword -->
sosyal video kaydetme
<!-- /field -->

<!-- field:ms_keyword -->
video düzenleyici
<!-- /field -->

<!-- field:ms_keyword -->
tiktok
<!-- /field -->

<!-- field:ms_keyword -->
instagram
<!-- /field -->

<!-- field:ms_keyword -->
x twitter
<!-- /field -->

<!-- field:ms_keyword -->
çevrimdışı arşiv
<!-- /field -->

## Bu sürümdeki yenilikler

<!-- field:ms_whats_new -->
İlk Microsoft Store sürümü (VaultClip 1.2.3). X, Instagram ve TikTok videolarını yapıştırın ya da Kaydet'e tıklayın; dosyalar platform, hesap ve aya göre klasörlenir. Kütüphane arama, filtre, oynatma ve hızlı kırpma ekler. Düzeltildi: uzun koleksiyon adları, geriye sıçrayabilen indirme ilerlemesi ve pencere kapatıldıktan sonra açık kalan indirme motoru süreçleri.
<!-- /field -->

## Chrome Web Store ayrıntılı açıklama

<!-- field:chrome_description -->
VaultClip eklentisi X, Instagram ve TikTok'taki video gönderilerine bir Kaydet düğmesi ekler ve tek tıkla Windows bilgisayarınızdaki VaultClip masaüstü uygulamasına gönderir.

VaultClip tarayıcı için, VaultClip masaüstü uygulamasının yardımcı parçasıdır. Eklenti tek başına hiçbir şey indirmez: bu bilgisayarda çalışan masaüstü uygulamasına ulaşabilmesi gerekir (127.0.0.1). Önce masaüstü uygulamasını kurun, sonra eklentinin açılır penceresini açın.

Ne yapar
• X/Twitter'da video içeren gönderilere, Instagram Reels ve gönderilerine, TikTok videolarına Kaydet düğmesi ekler.
• Video inerken ilerlemeyi düğmede gösterir.
• Açılır pencere: koleksiyon ve biçim (MP4, MP3 ya da GIF) seçin ve bu sekmeyi kaydedin.
• Açılır pencere: son işleri izleyin — sırada, bilgi alınıyor, iniyor, kaydedildi, zaten kütüphanede ya da başarısız.
• Tarayıcınızın dilini izleyen İngilizce ve Türkçe.

Ne yapmaz
• Medyayı kendisi indirmez ve VaultClip masaüstü uygulaması açık değilken video kaydedemez. Uygulama kapalıyken açılır pencere bunu söyler.
• Analitik toplamaz, reklam göstermez; verileri bilgisayarınızdaki VaultClip uygulamasından başka hiçbir sunucuya göndermez.
• Uzak kod kullanmaz; her şey bu eklentinin dosyalarıyla çalışır.

İzinler ve neden gerekli
• storage: seçtiğiniz koleksiyonu ve biçimi, uygulamanın hangi yerel portta olduğunu hatırlar.
• activeTab: yalnızca açılır pencereyi açıp "Bu sekmeyi kaydet"e tıkladığınızda etkin sekmenin adresini okur.
• 127.0.0.1 erişimi: bilgisayarınızdaki VaultClip uygulamasıyla konuşur (yalnızca yerel). Eklenti bu izin olmadan çalışamaz.
• x.com, twitter.com, instagram.com ve tiktok.com erişimi: bu sitelerdeki video gönderilerine Kaydet düğmesini koyar ve tıkladığınızda gönderinin linkini okur.

Gizliliğiniz
Ayarlar tarayıcınızın yerel depolamasında kalır. Kaydetmeyi seçtiğiniz link yalnızca bu bilgisayardaki VaultClip uygulamasına gider; video orada indirilir. Hiçbir medya yüklenmez, hesap gerekmez ve veri satılmaz.

Yalnızca sahibi olduğunuz ya da saklamaya izniniz olan videoları kaydedin. VaultClip bağımsız bir üründür; X Corp., Instagram, Meta ya da TikTok ile bağlantılı değildir.
<!-- /field -->

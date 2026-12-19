# VaultClip v1.1 ekranları (2026-12-16)

Hepsi gerçek uygulamadan (Electron, CDP) alındı; 01-09, 12-13 ve 17-21 `npm run screens` ile, 14 ve 16 ayrı sondayla. İndirme kökü demo için `Videolar\VaultClip Demo`.

| Dosya | Ne gösteriyor |
|---|---|
| 01-ilk-acilis-motor-hazirlaniyor | Sıfır profil: motor kurulurken bant, boş kuyrukta 3 adım ve klasör örneği |
| 02-bos-kuyruk | Motor hazır, ilk link bekleniyor |
| 03-indiriliyor | TikTok linki yapıştırıldı, "Video bilgisi alınıyor…"; İndir düğmesi yeşil "Eklendi" |
| 04-indirildi | Biten satır: hesap + başlık, klasör yolu, Oynat, Klasörde göster |
| 05-hatali-link | Desteklenmeyen site: kutunun altında uyarı, iş açılmadı; düğme kırmızı "Eklenemedi" |
| 06-hata-satirlari | Videosuz X gönderisi ve açılamayan TikTok: anlaşılır neden, Tekrar dene, Kaldır, açık "Ayrıntı" |
| 07-kutuphane | Kütüphane kartı |
| 08-ayarlar, 09-ayarlar-eklenti | Ayarlar; eklenti kurulumu ve "Eklenti klasörünü aç" |
| 10-ikon-boyutlari | Seçilen ikon 16/32/48/128 px, koyu ve açık zeminde |
| 11-ikon-secenekleri | Değerlendirilen üç seçenek (A ok, B üçgen, C V + çizgi; C seçildi) |
| 12-cevrimdisi | İnternet yokken: çevrimdışı bandı ve "İnternete bağlanılamadı" satırı |
| 13-kutuphane-bos | Boş kütüphane |
| 14-motor-kurulamadi | İlk açılışta motor inemezse kırmızı bant + Tekrar dene |
| 15-exe-ikonlari | Paketlenmiş VaultClip.exe, Setup ve Portable exe'lerinin ikonu |
| 16-eklenti-penceresi | Tarayıcı eklentisinin açılır penceresi, gerçek uygulamaya bağlı |
| 17-basili-tut-sil | Kütüphanede silme düğmesi basılı tutulurken dolan kırmızı çubuk (gerçek fare basışı) |
| 18-basili-tut-ipucu | Erken bırakınca "Silmek için basılı tut" ipucu; kayıt silinmez |
| 19-iskelet | Küçük resim yüklenirken aynı 16:9 kutuda parıltılı iskelet (görsel istekleri CDP Fetch ile bekletildi) |
| 20-sekme-kaymasi | Mor sekme pill'i Kütüphane'den Ayarlar'a kayarken (gerçek geçiş, CDP Animation ile 1/10 hızda) |
| 21-indir-ekleniyor | İndir düğmesi "Ekleniyor" anı (dönen simge); ardından 03'teki yeşil "Eklendi" ya da 05'teki kırmızı "Eklenemedi" |

**Cila uygulandı** (STATE.md): koyu kaydırma çubuğu (06, 09), mor motor bandı (01), görünür belirsiz ilerleme çubuğu (03), yumuşak hata kırmızısı (05, 06, 12), boş kütüphane kartı dolgusu (13), ayarlarda yt-dlp sürümü (09), eklenti penceresinde ikon aralığı (16). Eklenti metinleri henüz İngilizce.

| 28-oynatici-920x640-once | Eski kayıt, yanıltıcı: transkriptsiz klip, pencere sığıyor (kırpılmış DEĞİL). Yerine 31 kullanılmalı |
| 29-oynatici-920x640-sonra | Düzeltmeden sonra, transkriptli klip (32 ile aynı kare) |
| 30-oynatici-1180x700-sonra | Düzeltmeden sonra, daha geniş pencere (transkriptli klip) |
| 31-oynatici-920x640-once-ayni-klip | VC-072 kırmızı: main kodu, 270x480 klip + 3 satır transkript, 920x640; alt kenar 661 px, pencerenin dışında (alt border ve altbilgi kesik) |
| 32-oynatici-920x640-sonra-ayni-klip | VC-072 yeşil: aynı klip, transkript ve boyut, düzeltilmiş dal; pencerenin tamamı görünür |
| 33/35 oynatici-ses 920x640 sonra/önce | Ses oynatıcı: iki kodda da sığıyor, değişiklik yok |
| 34/36 oynatici-gif 920x640 sonra/önce | GIF oynatıcı: iki kodda da sığıyor, değişiklik yok |

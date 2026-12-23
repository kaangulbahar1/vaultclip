# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok'ta beğendiğin videoları bilgisayarında düzenli, aranabilir bir arşivde tutan, arşivi telefondan da izleten uygulama. Şu an: 2.0.0 (baştan yapım, 2026-12-23); yayındaki son sürüm için GitHub'a bak: https://github.com/kaangulbahar1/vaultclip/releases

## 2.0: baştan yapım (2026-12-23, dal `v2/remaster`)
Yön: `docs/V2.md`. Kararlar ve nedenleri: `docs/DECISIONS.md` D-045..D-062. Kullanıcıya dönük liste: `CHANGELOG.md`.

- [x] **Arayüz sıfırdan:** ilk ekran arşiv. Klipler gerçek oranlarıyla satırlarda, üstüne gelince sessiz oynuyor, başka programa sürüklenebiliyor. Açık ve koyu tema, Türkçe ve İngilizce, yeni işaret ve renkler (D-045..D-047).
- [x] **Gez:** X, Instagram ve TikTok programın içinde; kaydet düğmesi sitenin kendi düğme sırasında (D-053). Tarayıcı eklentisi aynı düğmeyi Chrome ve Edge'e koyuyor.
- [x] **Takip:** TikTok hesabı ve YouTube kanalı; yeni video kendiliğinden iniyor (D-048).
- [x] **Telefon:** sayfa (her telefonun tarayıcısında), iPhone ve Android uygulamaları; hepsi doğrudan bilgisayara bağlanıyor, sunucu yok (D-050).
- [x] **Kırpma** zaman çizgisinde; silme çöp kutusuna (D-054); arama altyazıdaki cümleyi gösteriyor (D-055).
- [x] **Çıkarılanlar:** üst çubuktaki pano anahtarı (Ayarlar'da), yapıştırınca sorma, kural formu (yerine taşırken öneri), karttaki etiket ve yol satırları.
- [x] **Satış altyapısı** kurulu ve testli, kapalı (`SALES_OPEN=false`, D-051): her şey herkese açık.
- [x] **Site** iki dilde hazır, yayında değil (D-056). Mağaza metinleri ve görselleri `docs/store/`.
- [x] **Bağımsız inceleme:** üç ayrı inceleyici, 54 bulgu, hepsi ele alındı (D-058). Ardından bağımsız ilk kullanıcı denemesi ve düzeltmelerinin incelemesi (D-062).
- [ ] **Kaan gerekir:** kod imzalama (VC-001), Apple, Google, Microsoft ve Chrome mağaza hesapları (VC-015, VC-017, VC-074), alan adı ile yasal ad ve e-posta (VC-073), ödeme sağlayıcı (VC-075).

**Mikro etkileşimler** (hepsi transform/opacity, azaltılmış harekete ve klavyeye uyumlu): anahtar sıkışması (Ayarlar, Takip, Telefon), basılı tutarak onay (silme, bağlantı kesme), mıknatıslı ana düğme, kayan sekme hapı (kenar çubuğu, seçiciler, telefon), iskeletten içeriğe geçiş (arşiv, telefon), düğmeden ilerlemeye (ekle, kaydet, bağlan, gönder), açıldığı yerden büyüyen menü, genişleyen arama (telefon), hıza göre eğilme (telefonda videolar arası kaydırma), dolan kalp (favori).

## Test kanıtı (2.0.0)
- **Birim:** 258 vitest (2 atlanan) + 45 node, lint ve typecheck temiz.
- **Uçtan uca, internetsiz (gerçek uygulama, taklit motor):** 43 uygulama, 16 telefon sayfası, 11 site, 8 tarayıcı eklentisi = 78. Aynı dosyalar her PR'da GitHub'ın Windows makinesinde de koşuyor (D-061).
- **Gerçek siteler ve gerçek motor:** 13/13. X, TikTok, Instagram ve YouTube'dan indirme, takip, Gez'de üç sitedeki düğme, ikinci kopya, indirme sürerken kapanış.
- **Paketli Mac uygulaması:** 22 (test motoru gerektiren 9 test pakette atlanır).
- **iPhone simülatörü:** 6 akış ve bilgisayar tarafındaki denetimler geçti (`mobile/e2e/ios.mjs`).
- **Android emülatörü:** 9/9 (`mobile/e2e/android.mjs`): kodla bağlanma, oynatma, galeriye kaydetme, link gönderme, bilgisayar kapalıyken saklama, bağlantıyı kesme.
- **Windows, GitHub makinesinde:** kurulum dosyaları derlendi, paketli uygulama testi geçti. Sürüm kapısı (`windows.e2e.mjs` + `app.e2e.mjs`) 19 testten 17: başlangıç kaydı, motor artıkları, kapanışta süreç kalmaması, X, TikTok ve Instagram indirmesi, takip, X ve Instagram düğmesi. Kalan ikisi sunucu adresine özgü: YouTube giriş istedi, TikTok sayfanın üstüne kendi penceresini açtı; ikisi de ev bağlantısından geçiyor.
- **Bağımsız ilk kullanıcı denemesi:** `docs/qa/2026-12-23-v2.0.0.md`. P0 yok; iki P1, iki P2 ve beş P3 düzeltildi, düzeltmeler ayrıca incelendi (5 bulgu, hepsi giderildi).
- **Yalnız Windows makinesinde çıkan iki hata:** azaltılmış harekette menü odağı almıyordu; bildirim silme düğmesini örtüyordu. İkisi de giderildi ve testli.

**Test edilemeyen:** Windows masaüstünde elle kullanım (makine yok; yerine GitHub'ın Windows makinesi); kamerayla kare kod okutma ve gerçek Wi-Fi'da gerçek telefon (simülatör bilgisayara doğrudan ulaşıyor); macOS güvenlik duvarının izin penceresi; oturum açılmış X, Instagram ve TikTok akışları (hesap gerekir); satın alma (sağlayıcı yok).

## Sıradaki 3 adım
1. VC-073: siteyi yayına almak (Kaan: alan adı, yasal ad, e-posta), sonra `business/istemler/` sırası.
2. VC-001 / VC-017: imzalama; ardından Mac paketi yayına çıkar.
3. VC-074: telefon uygulamaları TestFlight ve Play iç testinde; gerçek kamera ve Wi-Fi denemesi orada yapılır.

## Geçmiş
1.0 – 1.2.3 (2026-12-15 – 2026-12-19): Windows'ta tek tık kurulum, kopya koruması, Portable, eklenti, iki dil, sertleştirme sprintleri. Ayrıntı: `CHANGELOG.md`, `docs/DECISIONS.md` D-001..D-044, `docs/qa/`, bu dosyanın git geçmişi.

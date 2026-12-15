# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok videolarını tek tıkla düzenli klasörlere indiren, Windows'ta tek tıkla kurulup çalışan v1.

## v1 çıkışı için
- [x] Windows paketi: tek tıkla kurulum (`VaultClip-Setup-1.0.0.exe`; sessiz kurulumla denendi, kısayollar oluşuyor) ve taşınabilir (`VaultClip-Portable-1.0.0.exe`) üretilir ve açılır; typecheck ve build temiz
- [x] İndirme motoru (yt-dlp) ilk açılışta kendiliğinden kurulur; arayüz "Kuruluyor..." gösterip kurulunca bandı kaldırır (e2e testi 1)
- [x] Herkese açık X, TikTok ve Instagram videosu arayüzden iner; sesli, Windows'ta açılan h264 MP4 olarak `Platform/@kullanıcı/YYYY-AA/` klasörüne düşer (e2e testleri 3-5)
- [x] Kopya koruması, anlaşılır Türkçe hata, kütüphane oynatıcısı, çerez dosyası, tek kopya (e2e testleri 6-10)
- [x] Tarayıcı eklentisi (Edge'de yüklü) uygulamaya bağlanır; X, TikTok ve Instagram sayfalarında Save butonu görünür, üstte kalır, gerçek fare tıklamasıyla videoyu indirir (eklenti e2e testleri 1-4)
- [x] Mac işleri v1.1.md'ye taşındı

**Test kanıtı (2026-12-15):** `npm test` 11/11; `npm run test:e2e` 15/15 hem geliştirme derlemesinde hem paketlenmiş `release/win-unpacked/VaultClip.exe` ile (eski yt-dlp ile ilk açılış gerileme testi dahil). Ayrıca Setup exe sessiz kurulup Kaan'ın mevcut profilinin kopyasıyla açıldı: eski kütüphane göründü, köprü 38421'e geçti, motor güncellendi, ilk TikTok doğru klasöre indi; sonra kaldırıldı.

**Test edilemeyen sınırlar:** giriş yapılmış X zaman tüneli ve yalnız girişle görülen Instagram gönderileri (hesap gerekir); Chrome'da otomatik test (Chrome 158 `--load-extension` ile eklentiyi yüklemedi, denendi; aynı Chromium motorlu Edge'de test edildi).

## Sıradaki 3 adım
1. Push'tan önce karar: `main`'e her push GitHub Actions'ta otomatik, herkese açık "latest" sürüm (Release) yayımlıyor.
2. v1.1: uygulama ikonu ve kod imzalama (SmartScreen uyarısı).
3. v1.1: Instagram çerezlerini eklentiden iletme (cookies.txt dışa aktarmadan girişli gönderiler).

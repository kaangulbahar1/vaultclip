# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok videolarını tek tıkla düzenli klasörlere indiren, Windows'ta tek tıkla kurulup çalışan v1.

## v1 çıkışı için
- [x] Windows paketi: tek tıkla kurulum (`VaultClip-Setup-1.0.0.exe`, sessiz kurulumla denendi; kısayollar oluşuyor) ve taşınabilir (`VaultClip-Portable-1.0.0.exe`) üretilir, açılır; typecheck ve build temiz
- [x] İndirme motoru (yt-dlp) ilk açılışta kendiliğinden kurulur; arayüz "Kuruluyor..." gösterip kurulunca bandı kaldırır
- [x] Herkese açık X ve TikTok videosu uygulamadan (arayüzden ve köprüden) iner, sesli, Windows'ta açılan h264 MP4 olarak `Platform/@kullanıcı/YYYY-AA/` klasörüne düşer (2026-12-15, kurulu sürüm ve portable ile)
- [ ] Instagram sesli iner — **Kaan gerekir**: girişsiz indirmede reel sessiz geliyor ya da "giriş gerekli" hatası çıkıyor; Kaan'ın Ayarlar'da bir cookies.txt seçip bir reel denemesi gerekiyor
- [ ] Tarayıcı eklentisi gerçek tarayıcıda uygulamaya bağlanır ve Save butonu indirir — **Kaan gerekir**: köprü test portunda çalışıyor; eklentiyi Chrome'a yükleyip bir videoda Save'e basmak gerekiyor
- [x] Mac işleri v1.1.md'ye taşındı

## Sıradaki 3 adım
1. Kaan: Setup exe'yi kur, Ayarlar'da cookies.txt seçip bir Instagram reel indir; eklentiyi yükleyip X'te bir videoda Save'e bas.
2. Push'tan önce karar: `main`'e her push GitHub Actions'ta otomatik, herkese açık "latest" sürüm (Release) yayımlıyor.
3. v1.1: uygulama ikonu, kod imzalama, Instagram çerezlerini eklentiden iletme.

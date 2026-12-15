# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok videolarını tek tıkla düzenli klasörlere indiren, Windows'ta tek tıkla kurulup çalışan v1.

## v1 çıkışı için
- [x] Uygulama Windows'ta temiz kurulur, derlenir (typecheck + build) ve açılır
- [x] İndirme motoru (yt-dlp) ilk açılışta kendiliğinden kurulur; kullanıcı ayara girmek zorunda kalmaz
- [x] Herkese açık birer X, Instagram ve TikTok videosu uygulamadan gerçekten iner ve doğru klasöre düşer (2026-12-15, paketlenmiş portable exe ile; Instagram girişsiz bazı gönderilerde giriş ister ya da sessiz iner, bkz. v1.1.md)
- [ ] Tarayıcı eklentisi gerçek tarayıcıda uygulamaya bağlanır ve Save butonu indirir — **Kaan gerekir** (köprü test portunda çalışıyor; eklentiyi Chrome'a yükleyip bir videoda Save'e basmak gerekiyor)
- [x] Windows paketi: tek tıkla kurulum (`VaultClip-Setup-1.0.0.exe`) ve taşınabilir (`VaultClip-Portable-1.0.0.exe`) yerelde üretilir ve açılır
- [x] Mac işleri v1.1.md'ye taşındı

## Sıradaki 3 adım
1. Kaan: eklentiyi Chrome'a yükleyip (README, bölüm 3) X'te bir videoda Save'e bassın; popup "bağlı" görünüyor mu, video iniyor mu.
2. Push'tan önce karar: `main`'e her push GitHub Actions'ta otomatik "latest" sürüm (Release) yayımlıyor.
3. v1.1: uygulama ikonu, kod imzalama, Instagram çerezlerini eklentiden iletme.

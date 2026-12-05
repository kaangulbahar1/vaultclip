# VaultClip — Organized Video Downloader (Mac & Windows)

X (Twitter), Instagram ve TikTok videolarını **tek tıkla** veya **link yapıştırınca otomatik** indiren, dosyaları rastgele atmak yerine **Platform / @Kullanıcı / Tarih / Koleksiyon** yapısına göre düzenli arşivleyen masaüstü uygulaması + tarayıcı eklentisi.

## Özellikler
- **X/Twitter, Instagram, TikTok** desteği (tek tıkla `yt-dlp` motor kurulumu dahil)
- **Link Yapıştırınca Otomatik İndirme** + opsiyonel **Pano Takibi (Clipboard Watch)**
- **Tarayıcı Eklentisi (Chrome / Edge / Brave / Arc)**:
  - X/Twitter'da video içeren tweetlerin aksiyon barına doğrudan **Save** butonu ekler.
  - Instagram Reels/post ve TikTok videolarının üzerine **Save** butonu ekler.
- **Organize Klasörleme** (Rastgele dosya adı yok):
  - `VaultClip/X-Twitter/@kullanici/2026-12/2026-12-05_baslik_id.mp4`
  - `Platform / @Creator`, `Collection / Platform / @Creator` veya `YYYY-MM / Platform` presetleri
  - **Duplicate Koruması**: Aynı videoyu ikinci kez indirmez.
- **Kütüphane Arayüzü**: Platform, koleksiyon, kullanıcı adı ve başlığa göre anlık filtreleme + tek tıkla klasörde gösterme.

## Kurulum & Çalıştırma

### 1. Masaüstü Uygulamasını Geliştirme Modunda Çalıştırma
Terminal 1 (Vite UI):
```bash
npm run dev
```
Terminal 2 (Electron):
```bash
VITE_DEV_SERVER_URL=http://localhost:5173 npm --prefix app run dev:electron
```

### 2. Mac ve Windows Kurulum Paketi Oluşturma
- **macOS (`.dmg` / `.zip`)**:
  ```bash
  npm run dist:mac
  ```
- **Windows (`.exe` NSIS / Portable)**:
  ```bash
  npm run dist:win
  ```
Çıktılar `app/release/` klasörüne oluşur.

### 3. Tarayıcı Eklentisini Yükleme (Chrome / Edge / Brave / Arc)
1. Tarayıcıda `chrome://extensions` sayfasını açın.
2. Sağ üstten **Geliştirici modu (Developer mode)** seçeneğini açın.
3. **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp bu projedeki `extension/` klasörünü seçin.
4. Masaüstü uygulaması açıkken X, Instagram veya TikTok'ta gezinirken videoların üzerindeki **Save** butonuna tıklamanız yeterli!

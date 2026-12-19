# VaultClip — Organized Video Downloader (Windows)

X (Twitter), Instagram ve TikTok videolarını **tek tıkla** veya **link yapıştırınca otomatik** indiren, dosyaları rastgele atmak yerine **Platform / @Kullanıcı / Tarih / Koleksiyon** yapısına göre düzenli arşivleyen masaüstü uygulaması + tarayıcı eklentisi.

Yalnızca size ait veya arşivleme izniniz olan videoları indirin. Windows paketi yayımlandı; macOS paketi henüz gerçek cihazda doğrulanmadı.

## Özellikler
- **X/Twitter, Instagram, TikTok** desteği (tek tıkla `yt-dlp` motor kurulumu dahil) — desteklenmeyen ya da video olmayan link yapıştırılınca kutunun altında nedenini söyleyen uyarı çıkar.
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

### Windows'ta kullanım (önerilen)
1. [Resmî v1.2.3 sürümünden](https://github.com/kaangulbahar1/vaultclip/releases/tag/v1.2.3) `VaultClip-Setup-1.2.3.exe` dosyasını indirin ve açın. Kurulum soru sormadan biter ve VaultClip açılır (yönetici izni gerekmez). Kurmadan kullanmak isterseniz `VaultClip-Portable-1.2.3.exe` doğrudan çalışır.
2. Windows SmartScreen yayıncıyı tanımayabilir: bu sürüm kod imzalı değildir. Dosyanın kaynağından emin değilseniz çalıştırmayın. İndirme bağlantısı veya antivirüs istisnası sunan üçüncü taraf siteleri kullanmayın.
3. İlk açılışta indirme motoru (yt-dlp) kendiliğinden kurulur; birkaç saniye sürer.
4. X, Instagram ya da TikTok video linkini kopyalayıp uygulamadaki kutuya yapıştırın. Videolar `Videolar\VaultClip\Platform\@kullanıcı\YYYY-AA\` altına iner.
5. İndirme bitince satırda **Oynat** ve **Klasörde göster** düğmeleri çıkar; dosyanın klasörü `VaultClip › Platform › @hesap › YYYY-AA` olarak yazar. Hata olursa satırda anlaşılır neden ve **Tekrar dene** düğmesi çıkar (ham motor çıktısı "Ayrıntı" altında).
6. Instagram'da yalnız giriş yapınca görülebilen gönderiler için Ayarlar'da bir `cookies.txt` (Netscape biçimi) seçin; herkese açık reel'ler girişsiz, sesli iner. Bu dosya oturum bilginizi içerebilir; destek taleplerine veya paylaşılan bir klasöre eklemeyin.
7. Pencereyi kapatınca VaultClip sağ alttaki sistem tepsisinde çalışmaya devam eder; tamamen kapatmak için tepsi ikonuna sağ tıklayıp **Çık** seçin.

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
> Not: v1 yalnız Windows için doğrulandı. Mac paketi henüz bir Mac'te doğrulanmadı (bkz. `docs/BACKLOG.md`, VC-016).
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
1. Uygulamada **Ayarlar › Tarayıcı eklentisi › Eklenti klasörünü aç** düğmesine tıklayın; eklenti klasörü açılır. Bu klasör uygulama verilerinde durur (`%APPDATA%\VaultClip\extension`), uygulama kapanınca silinmez (Portable dahil) ve güncellemelerde yenilenir. 1.2.0 ve öncesinden yüklediyseniz eklentiyi bir kez bu klasörden yeniden yükleyin.
2. Tarayıcıda Edge'de `edge://extensions`, Chrome'da `chrome://extensions` sayfasını açın.
3. Sağ üstten **Geliştirici modu (Developer mode)** seçeneğini açın.
4. **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp bu klasörü seçin (geliştirme için bu projedeki `extension/` klasörü).
5. Masaüstü uygulaması açıkken X, Instagram veya TikTok'ta gezinirken videoların üzerindeki **Kaydet** butonuna tıklamanız yeterli! Eklentinin metinleri tarayıcının dilini izler (Türkçe ya da İngilizce).

### 4. Testler
`app/` klasöründe:
- `npm test` — çevrimdışı birim testleri (klasörleme, link tanıma, hata mesajları, tepsi ikonu, köprü portları).
- `npm run test:e2e` — gerçek uygulama ve gerçek ağla uçtan uca testler: motorun kendiliğinden kurulması, arayüzden X/TikTok/Instagram indirme (klasör, h264 ve ses denetimi), kopya koruması, hata mesajı, kütüphane oynatıcısı, çerez dosyası, tek kopya; Edge'e yüklenen eklentiyle popup bağlantısı ve X/TikTok/Instagram sayfalarında Save butonu. Edge gerekir.
- Paketlenmiş uygulamayı test etmek için: `npm run dist:win` sonra `VAULTCLIP_EXE=release\win-unpacked\VaultClip.exe npm run test:e2e`.

Not: Bazı Windows makineleri 47821 portunu ayırır; uygulama bu durumda 38421 ya da 29421'e geçer, eklenti de bu portları sırayla dener.

# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok videolarını tek tıkla düzenli klasörlere indiren, Windows'ta tek tıkla kurulup çalışan uygulama. Şu an: v1.1.0 (ikon + ilk açılış deneyimi).

## v1 (2026-12-15, tamam)
- [x] Windows paketi (Setup + Portable), motorun (yt-dlp) kendiliğinden kurulumu, X/TikTok/Instagram indirme, kopya koruması, çerez dosyası, tek kopya, tarayıcı eklentisi (Save butonu). Ayrıntı: git geçmişi.

## v1.1 (2026-12-16)
- [x] **İkon:** üç seçenek çizildi (`docs/screens/11-ikon-secenekleri.png`), Fable ikinci görüşüyle C seçildi (V + çizgi; 32 px altı ayrı kalın çizim). Kaynak `app/build/icon.svg` + `icon-small.svg`; `npm run icons` exe/kurulum ikonunu (`build/icon.ico`, 16-256), tepsi (16 + 32), pencere ve eklenti ikonlarını üretir. Paketlenmiş exe'lerde görünüyor (`15-exe-ikonlari.png`).
- [x] **İlk açılış turu** (sıfır profille açıp X/TikTok/Instagram linki yapıştırarak çıkarılan sürtünmeler, hepsi düzeltildi):
  - "VaultClip loading..." İngilizce açılış → marka işareti; Mac'e özgü 84 px boşluk Windows'ta kalktı.
  - YouTube/Reddit vaat eden alt başlık ve yer tutucu, "Organize Kütüphane", "Cmd/Ctrl" → sade Türkçe, Windows'ta "Ctrl".
  - Motor bandı "Engine Required:" + gereksiz düğme → "hazırlanıyor" bandı; kurulum başarısızsa kırmızı bant + Tekrar dene.
  - Boş kuyruk tek satır → 3 adım + dosyanın düşeceği klasör örneği.
  - Ham durumlar (`fetching_info (5%)`, `failed (10%)`), "TİKTOK/TWİTTER/OTHER" etiketleri → Türkçe durum + doğru platform adı.
  - Hata metinlerinde ham yt-dlp çıktısı `[ERROR: ...]` → anlaşılır cümle; ham çıktı "Ayrıntı" altında. Yanlış sınıflar düzeldi: 404 artık "bağlantı hatası" değil "video bulunamadı"; çevrimdışı, giriş gerekli, gizli, hız sınırı ayrı.
  - Desteklenmeyen site / profil linki / link olmayan metin kuyruğa "OTHER" iş olarak düşüyordu → kutunun altında nedenini söyleyen uyarı, iş açılmaz; `x.com/...` gibi https'siz link kabul edilir.
  - Hatalı satırda Tekrar dene ve Kaldır yoktu → eklendi. Biten satırda dosyanın yeri yazmıyordu → `VaultClip › TikTok › @hesap › 2023-07` + Oynat + Klasörde göster. Kopya satırında "Yine de indir".
  - Çevrimdışı bandı; kütüphanede boş ve filtre-boş durumları; silme onay istemiyordu (dosyayı da siliyordu) → onay.
  - Ayarlar, tepsi menüsü, kırpma penceresi, bildirim, ipuçlarındaki İngilizce metinler Türkçe. Eklenti artık pakete giriyor: Ayarlar › "Eklenti klasörünü aç".
- [ ] **Kod imzalama** (SmartScreen uyarısı): ücretli, Kaan'ın kararı ve ödemesi gerekir (v1.1.md).

**Test kanıtı (2026-12-16):** `npm test` 12/12. `npm run test:e2e` geliştirme derlemesinde 19/20 (TikTok eklenti testi TikTok'un genel "Make Your Day" sayfası döndürmesiyle düştü; eklenti takımı yeniden koşunca 4/4). Paketlenmiş `release/win-unpacked/VaultClip.exe` ile 19/20 (uygulama 16/16 dahil yeni testler; düşen yine TikTok eklenti testi). Yeni e2e testleri 11-15: hatalı link satır içi uyarı, biten satırın yolu ve düğmeleri, hata satırı + Tekrar dene, silme onayı, internet yokken (yt-dlp'ye kapalı vekil sunucu) anlaşılır hata + çevrimdışı bandı. Ayrı sonda: gerçek `paste` olayıyla otomatik indirme ve hatalı yapıştırma (5/5), motor kurulamayınca kırmızı bant. Ekranlar `docs/screens/01-15` (gerçek uygulamadan, `npm run screens`).

**Açık: TikTok eklenti testi kararsız.** Düşüşlerin hepsinde TikTok video yerine genel "TikTok - Make Your Day" sayfası veriyor, buton 0x0 kalıyor. Yeni manifest'le (ikonlar + 1.1.0) 9 koşuda 4 düşüş, eski manifest'le 4 koşuda 0; manifest'te içerik betiğini etkileyen bir alan yok, TikTok'un aynı IP'ye gün boyu çok istek sonrası farklı sayfa vermesi de olası. Instagram ve X eklenti testleri her koşuda geçti. Sonraki adım: kota açılınca testi bu sayfayı tanıyıp yeniden yükleyecek hale getirmek ve iki manifesti aynı saatte 10'ar kez karşılaştırmak.

**Test edilemeyen sınırlar:** tepsi ikonunun görev çubuğundaki görüntüsü (bu oturumun masaüstü yok: ekran yakalama "handle is invalid"; tepsi ikonu birim testinde PNG boyutlarıyla doğrulandı); giriş gerektiren X/Instagram gönderileri (hesap gerekir); Chrome'da otomatik eklenti testi (Edge'de test edildi).

## Bekleyen cila (kod; DeepSeek kotası dolu olduğu için yapılamadı)
OpenCode Go haftalık kota %100 (21 Aralık'ta sıfırlanır), DeepSeek API yedeğinde bakiye yok ("Insufficient Balance"). Kural gereği kodu Claude yazmıyor; şartname hazır, kota açılınca tek koşu:
1. Koyu kaydırma çubuğu: `:root { color-scheme: dark }` + `::-webkit-scrollbar` (thumb `#2a3247`). Şu an açık gri Windows çubuğu görünüyor (`06-hata-satirlari.png`, `09-ayarlar-eklenti.png`).
2. "Motor hazırlanıyor" bandı uyarı (sarı) renginde; temel `.banner` mor bilgi rengi olmalı (`rgba(99,102,241,.1)` / `.35`).
3. Belirsiz ilerleme çubuğu karede neredeyse görünmüyor (`03-indiriliyor.png`): `@keyframes indeterminate` 0 → %65 → 0, 1.6 sn.
4. Hata kırmızısı koyu zeminde sert: `.input-error`, `.job-error` → `#fca5a5`.
5. Boş kütüphane kartında dolgu yok (`13-kutuphane-bos.png`): `.card.empty-steps { padding: 24px }`.
6. Ayarlar'da sürüm okunamayınca "yt-dlp v" yazıyor (`09-ayarlar-eklenti.png`): sürüm boşsa "kurulu".
7. Eklenti açılır penceresinde ikon ile "VaultClip" yazısı bitişik: `.title { display:flex; align-items:center; gap:8px }`.
8. Motor kurulamamışken indirilen iş genel "Video indirilemedi" diyor: `friendlyError`'a `download engine` → "İndirme motoru kurulamadı…" sınıfı.

## Sıradaki 3 adım
1. Kaan (para): DeepSeek API bakiyesi ya da 21 Aralık; sonra yukarıdaki 8 cila maddesi tek şartnameyle.
2. Kaan (para): kod imzalama sertifikası (SmartScreen).
3. v1.2: Instagram çerezlerini eklentiden iletme (cookies.txt dışa aktarmadan girişli gönderiler).

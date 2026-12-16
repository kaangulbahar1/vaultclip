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

- [x] **Cila** (8 madde, 2026-12-16): koyu kaydırma çubuğu, motor bandı mor bilgi renginde, belirsiz ilerleme çubuğu görünür (0 → %65 → 0), yumuşak hata kırmızısı (`#fca5a5`), boş kütüphane kartı dolgusu, sürüm okunamazsa "kurulu", eklenti penceresinde ikon-başlık aralığı, motor kurulamamışken "İndirme motoru kurulamadı…" hatası.
- [x] **Eklenti bağlantısı onarıldı** (origin/main'den gelen hata, v1.1 ile birleştirirken bulundu): köprü yalnız `Origin: chrome-extension://` başlıklı istekleri kabul ediyordu, ama gerçek MV3 servis çalışanı `Origin` göndermiyor (yalnız `Sec-Fetch-Site: none`; Edge'de ölçüldü). Eklenti her zaman "App Offline" diyordu; e2e harness'i başlığı kendisi eklediği için gizli kalmıştı. Artık: Origin varsa eklenti kökeni olmalı; yoksa `Sec-Fetch-Site: none` şart (web sayfaları bu başlığı koyamaz; img/form/fetch istekleri cross-site gelir). Birim testi: 8 durum.
- [x] **İlk açılışta eklenti "App Offline" demiyor:** motor kurulurken `/health` 4 sn'yi aşıyordu; köprü artık en geç 2 sn'de "motor hazır değil" diye yanıt veriyor, eklentinin bekleme süresi 10 sn, motor dosyası eşzamansız yazılıyor. Ölçüm: açılıştan hemen sonra açılan pencere "App Ready (No Engine)" gösteriyor.
- [x] TikTok eklenti testi: TikTok genel "Make Your Day" sayfası verirse (tıklamadan önce) sekmeyi kapatıp en çok 3 kez yeniden dener ve günlüğe yazar.

**Test kanıtı (2026-12-16, origin/main ile birleştirildikten sonra):** `npm test` = vitest 53/53 + birim 13/13. `npm run test:e2e` 20/20: uygulama 15/15 (motor kurulumu, X/TikTok/Instagram indirme, kopya koruması, anlaşılır hata, oynatıcı, çerez, tek kopya, hatalı link uyarısı, biten satırın yolu ve düğmeleri, Tekrar dene, silme onayı, internetsiz hata), eski motorla ilk açılış 1/1, gerçek Edge eklentisi 4/4 (popup bağlı, TikTok/Instagram/X Save butonu ile indirme). Ayrı sonda: ilk açılışta eklenti penceresi (yukarıda). Ekranlar `docs/screens/01-16` (gerçek uygulamadan, `npm run screens`).

**Test edilemeyen sınırlar:** tepsi ikonunun görev çubuğundaki görüntüsü (bu oturumun masaüstü yok: ekran yakalama "handle is invalid"; tepsi ikonu birim testinde PNG boyutlarıyla doğrulandı); giriş gerektiren X/Instagram gönderileri (hesap gerekir); Chrome'da otomatik eklenti testi (Edge'de test edildi).

**Bilinen:** eklentinin metinleri (Save, Connected, App Offline, açılır pencere) İngilizce; uygulama Türkçe. Sonraki iş: `chrome.i18n` ile tr/en.

## Sıradaki 3 adım
1. Kaan (para): kod imzalama sertifikası (SmartScreen uyarısı kalkar).
2. Eklenti metinlerini Türkçeleştirme (`chrome.i18n`, tarayıcı diline göre tr/en).
3. v1.2: Instagram çerezlerini eklentiden iletme (cookies.txt dışa aktarmadan girişli gönderiler).

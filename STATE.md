# VaultClip — Durum

**Hedef:** X, Instagram ve TikTok videolarını tek tıkla düzenli klasörlere indiren, Windows'ta tek tıkla kurulup çalışan uygulama. Şu an: v1.2.3 yayında (sprint 4, kullanıcıya dönük düzeltmeler); sıradaki iş VC-070.

## Kart kapsamı: VC-072 (2026-12-19, görev vc-072-20261219)
Yalnız VC-072 (oynatıcı penceresi 920x640'ta pencereden uzun). VC-070 (#15) ve VC-071 (#16) main'e birleşti (GitHub'da doğrulandı), yeniden yapılmadı. Açık depo-paketi PR #17 kapsam dışı. Dal: `fix/vc-072-player-fit` (origin/main e965d3e'den), taslak PR. Sürüm yok, dağıtım yok.

## Sprint 4 tamam: kullanıcıya dönük düzeltmeler, v1.2.3 (2026-12-19)
**Hedef:** QA 1.2.2'nin P2'leri (VC-065, VC-066), Portable açılış hızı (VC-059) ve küçük metin/ilerleme düzeltmeleri (VC-058, VC-067, VC-068); sonra RELEASE.md ile sürüm. Dal: `sprint-4/user-fixes`, tek PR (D-036). Yeni bulgular yalnız `docs/BACKLOG.md`'ye; kod imzalama, Instagram çerezleri ve Mac işi bu sprintte yok.

- [x] VC-065 (D-037, D-042, D-043): YouTube kanal, `@handle`, `/c/`, `/user/`, oynatma listesi ve ana sayfa linkleri, Reddit alt sayfa/kullanıcı linkleri gönderirken TR/EN nedenle reddediliyor ("Bu link bir videoya gitmiyor…"). Her platform tek-video kontrolünden geçiyor, indirmede `--no-playlist` var. Her yt-dlp süreci takip ediliyor; kapanışta `taskkill /T /F` ile ağaç halinde sonlanıyor (PyInstaller'ın iç süreci dahil). App e2e: güncelleme ve bilgi alma sırasında kapatınca 10 sn içinde sıfır yt-dlp (ölçülen 0,6-0,7 sn). Job Object garantisi → VC-069.
- [x] VC-066 (D-038): uzun koleksiyon adında kural satırı sarılıyor, seçim kutusu kısalıp üç nokta gösteriyor, Ekle kartın içinde kalıyor; çipler de kısalıyor. Smoke 8: 60 karakter (boşluklu ve boşluksuz) 1180/1008/920 px. Ekranlar: `docs/screens/24-27` (%100 ve %150).
- [x] VC-059 (D-039): Portable artık zip yükü taşıyor. Arka arkaya 5'er ölçüm: 1.2.2 medyan 17,9 sn → 1.2.3 medyan 8,4 sn (ilk ölçümde 1.2.2 14,2 sn). Dosya 124 → 176 MB. Daha aşağısı özel NSIS stub'ı ya da küçük paket (VC-034) ister; imza hızlandırmaz.
- [x] VC-058 + VC-068 + VC-067 (D-040): ilerleme bir işte geri gitmiyor (aşamalı izleyici); üretici indirirken de @ ile; hatalar kodla saklanıyor ve o anki dilde gösteriliyor (smoke 9, yeniden yüklemeden dil değişimi); `example.com` ve `https://example.com/x` aynı "desteklenmiyor" cevabını alıyor; yer tutucular TR `@hesap / YYYY-AA`, EN `@account / YYYY-MM`.
- [x] Sürüm v1.2.3 (D-041, D-044): PR #13 → yeşil CI → birleştirildi (41ab383; ağaç test edilen f854175 ile aynı) → `v1.2.3` etiketi → CI yayınladı: https://github.com/kaangulbahar1/vaultclip/releases/tag/v1.2.3 (Setup 135,7 MB, Portable 175,9 MB, eklenti zip; en son sürüm; notlar CHANGELOG'dan). Bağımsız inceleme Codex 3 tur; bağımsız QA Sonnet (P0 0 / P1 0 / P2 1 → VC-070 / P3 4). Üretim smoke: indirilen Portable'da 10/10; indirilen eklenti zip'i 1.2.3, iki dil dosyası var.
- [ ] Kod imzalama (VC-001) — **Kaan gerekir** (ödeme); macOS (VC-016) — **Mac gerekir**. Bu sprintte yok.

**Mikro etkileşim:** yeni desen eklenmedi. Değişen arayüz sarılan bir form satırı ve metin; desenlerin hiçbiri uymuyor (D-038). Mevcut desenler ve azaltılmış hareket desteği aynı.

**Test kanıtı (2026-12-19, sürüm 1.2.3):**
- lint ve typecheck temiz; `npm test` = vitest 186/186 + node 45/45.
- Geliştirme: smoke 9/9 (+1 yalnız-paket testi atlandı); tam e2e 31/31; VC-065 e2e 2/2 (inceleme düzeltmelerinden sonra).
- Paket (win-unpacked): smoke 10/10; tam e2e 32/32 (uygulama + Edge eklentisi).
- Portable exe: smoke 10/10; uygulama e2e 25/25 (kapanıştan 628/632 ms sonra yt-dlp yok).
- Yeni testler eski kodda düşüyor: smoke 8 (eski CSS), smoke 9 (eski arayüz), VC-065 e2e (stopAll kapalıyken iç yt-dlp yetim kalıyor).
- Her çalıştırmadan sonra %TEMP%'te VaultClip/_MEI klasörü yok, Run anahtarında VaultClip kaydı yok, artık süreç yok.
- Bağımsız QA (Sonnet, `docs/qa/2026-12-19-v1.2.3.md`): sprint 4'ün 7 maddesi doğrulandı; P0 0, P1 0, P2 1 (VC-070, Kütüphane kartı), P3 4.
- Üretim smoke (GitHub'dan indirilen VaultClip-Portable-1.2.3.exe): 10/10; sonra artık süreç, %TEMP% klasörü ve Run kaydı yok.

**Sıradaki 3 adım:** (1) VC-070 (Kütüphane kartında uzun koleksiyon adı) ve VC-071/072 (QA 1.2.3 P3'leri); (2) VC-055..057 (QA 1.2.1 P3'leri); (3) sprint 6 = hardening #3 (PROCESS.md, her 3. sprint), VC-069 ile.

## Sprint 3 tamam: hardening #2, v1.2.2 (2026-12-19)
**Hedef:** birleşmiş main'de (VC-053 + VC-008 + VC-054) PROCESS.md §3 sertleştirmesi, sonra RELEASE.md ile v1.2.2. Dal: `hardening/sprint-3`. Yeni bulgular yalnız `docs/BACKLOG.md`'ye.

- [x] Birleşmiş main regresyonu. İki temizlik ayrı klasörlerde çalışıyor (`<userData>/tmp` ve %TEMP%), aralarında çakışma yok. Bulunan VC-054 etkileşimi: Portable'da "bilgisayar açılışında başlat" %TEMP%'teki, kapanınca silinen kopyayı kaydediyordu; açılışta hiçbir şey başlamıyordu. Artık Portable exe'nin kendisi kaydediliyor (D-031). İnceleme 2. turda bulunan: seçenek kapalıyken her açılış giriş kaydını siliyordu, Setup ile Portable aynı adı paylaştığı için biri ötekininkini siliyordu; düzeltildi (D-034). Birim testleri %TEMP%'e ~900 klasör bırakıyordu; düzeltildi. CHANGELOG'daki yanlış "eski `_MEI`'ler de silinir" cümlesi düzeltildi.
- [x] Özellik budama (D-029): Ctrl+Shift+V genel kısayolu kaldırıldı (tepside çalışırken başka programların yapıştırmasını çalıyordu; yerine pano anahtarı). Portable açılışta başlat düzeltildi. Koleksiyon silme yok → VC-060.
- [x] Güvenlik turu (D-030): üretim bağımlılıklarında 0 uyarı, Electron 45.8.2; sır taraması (ağaç + 106 commit) temiz; köprü ve yt-dlp argümanları değişmemiş, doğru; medya çıkmıyor. Bulgu: pencere ayarlara ve kütüphaneye her şeyi yazabiliyordu (dosya yolu, indirme klasörü, çerez dosyası); artık ana süreç denetliyor, yeni yollar yalnız uygulamanın kendi iletişim kutusundan. Kalan: derleme aracı `tar` uyarısı (kullanıcıya gitmiyor) → VC-062.
- [x] Bağımsız inceleme: Codex 2 tur. 1. tur 2Y/2O/1D, 2. tur 2Y/3O/1D; hepsi düzeltildi. Biri reddedildi (test için uygulamaya ayrı giriş adı anahtarı), biri kısmen backlog'a (D-033, D-034).
- [x] Sürüm v1.2.2 (D-032): PR #11 → yeşil CI → birleştirildi (9354a0a; uygulama ve eklenti test edilen 457691d ile aynı) → `v1.2.2` etiketi → CI yayınladı: https://github.com/kaangulbahar1/vaultclip/releases/tag/v1.2.2 (Setup, Portable, eklenti zip; en son sürüm; notlar CHANGELOG'dan). Üretim smoke: indirilen Portable'da 8/8; indirilen eklenti zip'i 1.2.2, iki dil dosyası var.
- [ ] Kod imzalama (VC-001) — **Kaan gerekir** (ödeme); macOS (VC-016) — **Mac gerekir**. Bu sprintte yok.

**Mikro etkileşim:** yeni arayüz yok (yalnız metin ve iki kutuda `maxLength`); yeni desen eklenmedi.

**Test kanıtı (2026-12-19, baş 457691d, sürüm 1.2.2):**
- lint ve typecheck temiz; `npm test` = vitest 95/95 + node 45/45.
- Geliştirme: smoke 7/7 (+1 yalnız-paket testi atlandı); tam e2e 30/30 (uygulama 19, çerez paketi 1, eski motor 1, VC-053 2, Edge eklentisi 7).
- Paket (win-unpacked): smoke 8/8; tam e2e 30/30.
- Portable exe: smoke 8/8; uygulama e2e 23/23 (test 10 ikinci açılış devri, test 19 Run kaydı = Portable exe, VC-053 Portable'da ilk kez).
- Her çalıştırmadan sonra %TEMP%'te yeni VaultClip klasörü yok, Run anahtarında VaultClip kaydı yok, artık süreç yok.
- Bağımsız QA (Sonnet, `docs/qa/2026-12-19-v1.2.2.md`): P0 0, P1 0, P2 2 (eski; VC-065, VC-066), P3 7 (D-035).
- Bir kez: uygulama e2e test 11 ilk birleşmiş main çalıştırmasında düştü, sonraki 4 çalıştırmada geçti → VC-064.

**Sıradaki 3 adım:** (1) sprint 4: VC-065 (YouTube kanal linki + kapanışta yetim yt-dlp), VC-066 (uzun koleksiyon adı Ayarlar'ı taşırıyor); (2) VC-055..058 (QA 1.2.1 P3'leri); (3) VC-059 (Portable açılış hızı).

## Sprint 2: birleştirildi, main'de (2026-12-19)
**Hedef:** backlog'un en üstündeki, Kaan gerektirmeyen 3 iş (D-024): VC-053 (+VC-010), VC-054, VC-008. Her biri kendi dalında; VC-008, VC-053'ün üstüne kurulu (aynı fonksiyon); belgeler ayrı PR'da (D-025). Yayın yok: Hermes birleştirir, sürümü keser. Sprint 3 = sertleştirme #2.

- [x] **VC-053 + VC-010** (`fix/VC-053-ytdlp-temp`): yt-dlp artık `<userData>/tmp` ile çalışıyor, kullanıcının %TEMP%'ine hiç `_MEI*` düşmüyor. Öldürülen çalıştırmaların artıkları açılışta ve her çalıştırmadan sonra temizleniyor: yeniden adlandırma denemesi + en az yaş (D-026). `--version` 60 sn bekliyor, Ayarlar sürümü gösteriyor. Yolda bulunan: klasör adları onaltılık (`_MEI0000525c2`); yalnız rakam kabul eden desen çoğunu kaçırıyordu (kararsız bir e2e'den yakalandı).
- [x] **VC-054** (`fix/VC-054-portable-relaunch`): Portable her açılışta kendi klasörüne açılıyor. İkinci açılış çalışan pencereye devredip 0 koduyla çıkıyor (eskiden sonsuza dek asılı kalıyordu: çalışan uygulamanın klasörünü silip üzerine yazmaya çalışıyordu). Kapanınca kalan ~250 MB, sonraki Portable açılışında siliniyor (15 sn ve 3 dk sonra) (D-027). Kabul ölçütü "5 sn'de çıkar" yerine "kendiliğinden 0 koduyla çıkar" oldu: her açılış 250 MB açıyor, 1.2.1'de de 33-38 sn. Hızlı açılış ayrı iş: VC-059.
- [x] **VC-008** (`fix/VC-008-subtitle-retry`): altyazı dilleri `en,tr,en-orig`. Altyazı hatası bir kez altyazısız yeniden deneniyor, iş düşmüyor (D-028).
- [x] Bağımsız inceleme: Codex, her dal için 2-3 tur (fark metni istemle verildi; Codex'in Windows kum havuzu git çalıştıramıyor). Gerçek bulgular düzeltildi, reddedilenler gerekçesiyle D-026..D-028'de. VC-008 son tur: bulgu yok.
- [x] PR'ları birleştirmek: Hermes, #8 (VC-053+VC-010), #9 (VC-008), #7 (VC-054), #10 (belgeler) main'de (aa9a91f). Sürüm sprint 3 sonunda (v1.2.2).

**Mikro etkileşim:** bu sprintte arayüz değişmedi (yalnız Ayarlar'daki sürüm satırı artık doluyor); yeni desen eklenmedi.

**Test kanıtı (2026-12-19):**
- VC-008 dalı (VC-053 dahil): lint ve typecheck temiz; `npm test` = vitest 83/83 + node 38/38. Smoke 7/7 (+1 yalnız-paket testi atlandı). `npm run test:e2e` 28/28: uygulama 18 + eski motor 1 + VC-053 2 + Edge eklentisi 7.
- VC-053 dalı: lint ve typecheck temiz; vitest 71/71 + node 38/38; smoke 7/7. VC-053 e2e son düzeltmeden sonra art arda 3/3. Bu e2e eski kodda düşüyor (%TEMP%'te 2 yeni `_MEI`).
- VC-054 dalı: dev e2e 26/26 (test 10 dahil); smoke 7/7; vitest + node yeşil. Gerçek Portable exe ile uygulama e2e iki kez 19/19: test 10 artık atlanmıyor, ikinci açılış 28-35 sn'de 0 koduyla çıkıyor; test 15'in özel TEMP geçici çözümü kaldırıldı. Sonda (son baş 1647da5 ile yeniden yapılan exe): kapat, hemen aç; pencere 27 sn'de geldi, önceki açılışın artığı 3 dk taramasıyla silindi (207 sn), %TEMP% temiz. Ölçüm: 1.2.1 Portable 36-38 sn, yeni 33 sn (pencereye kadar).
- Bir kez açıklanamayan bir vitest hatası görüldü (3 Codex süreci paralel çalışırken); sonraki 17 çalıştırmada (9'u yük altında) tekrarlanmadı.

**Test edilemeyen:** ikinci Portable açılışında pencerenin öne gelmesi (ekran yok; `second-instance` → `showMainWindow` mevcut kod, dev yapıda test 10 ile aynı yol); macOS'ta temizlik (Mac yok, D-006).

## Sprint 0 brief tekrar geldi (2026-12-19)
Sprint 0 görevi (yalnız etiketten yayın, her PR'da CI, v1.1 işleri backlog'da, uygulama ikonu) yeniden gönderildi; hepsi zaten main'de. Hiçbir şey yeniden yapılmadı, karar D-023. İkon v1.2.1 Setup, Portable ve win-unpacked exe'lerinde gömülü (çıkarılıp bakıldı). Değişmeyen ağaçta testler tekrar koşuldu: lint + typecheck temiz, `npm test` = vitest 61/61 + node 38/38, `npm run test:e2e` = uygulama 18/18 + eski motor 1/1 + Edge eklentisi 7/7.

## Sprint 1 tamam: v1.2.1 (2026-12-18)
**Hedef:** STATE'teki 3 adım (VC-051, VC-004, VC-002), sonra RELEASE.md ile v1.2.1. Bunların dışında yeni iş açılmadı; yeni bulgular `docs/BACKLOG.md`'de (VC-053..058).
Dal: `sprint-1/vc-051-004-002`, PR #4 (tek PR, karar D-016).

- [x] VC-051: e2e çalıştırmaları %TEMP%'e iz bırakmıyor (başarısızlıkta da): her çalıştırmanın kendi kökü, ağaç halinde süreç sonlandırma, her pakette temizlik + büyüme denetimi (D-020).
- [x] VC-004: paketli sürümlerde eklenti `<userData>/extension`'da; Portable kapanınca klasör kalıyor (paketli Portable smoke testi 8, D-017).
- [x] VC-002: eklenti metinleri TR/EN, tarayıcı diline göre, İngilizce yedek (D-018). QA P1'i (ret nedeni uygulama dilindeydi) sürümden önce düzeltildi (D-022).
- [x] Testler: birim, geliştirme smoke, eklenti e2e art arda 3, Portable smoke + eklenti + uygulama e2e; bağımsız QA (`docs/qa/2026-12-18-v1.2.1.md`); Codex incelemesi (ilk tur 3Y/7O/4D, gerçek olanlar düzeltildi; QA düzeltmesine ikinci tur: 1 düşük, düzeltildi).
- [x] PR #4 → yeşil CI → birleştirildi (0e4f02b, ağaç test edilen baş e98c1ee ile aynı) → `v1.2.1` etiketi → CI yayınladı: https://github.com/kaangulbahar1/vaultclip/releases/tag/v1.2.1 (Setup, Portable, eklenti zip; en son sürüm). Üretim smoke: indirilen Portable'da 8/8 (VC-004 testi dahil); indirilen eklenti zip'i 1.2.1, iki dil dosyası var, Edge yüklüyor.
- [ ] Kod imzalama (VC-001) — **Kaan gerekir** (ödeme); bu sprintte yok.

**Kararlar:** D-016 (tek PR), D-017 (eklenti userData'da), D-018 (tarayıcı dili), D-019 (v1.2.1), D-020 (uygulama gerçek TEMP ile koşar; harness iz siler), D-021 (Portable'da test 10 atlanır, VC-054), D-022 (ret nedeni tarayıcı dilinde; QA P2/P3 backlog'a).
**Mikro etkileşim:** "düğmeden ilerlemeye" (açılır pencerede düğme dönen simge → yeşil/kırmızı; sayfadaki Kaydet düğmesinde ince ilerleme çubuğu ve "kaydedildi" sıçraması), yalnız transform/opacity, azaltılmış harekete uyuyor. Diğerleri bu işlerde yer almadı.

**Test kanıtı (2026-12-18):** lint ve typecheck temiz; `npm test` = vitest 61/61 + node 38/38. Geliştirme: smoke 7/7 (+1 yalnız-paket testi atlandı), eklenti e2e art arda 3 çalıştırma 7/7 (21/21; İngilizce ve Almanca tarayıcıda ret nedeni İngilizce). Paket (QA düzeltmeli yapı): Portable smoke 8/8 (VC-004 testi dahil), Portable eklenti e2e 7/7, Portable uygulama e2e 18/18 + 1 atlandı (test 10, VC-054; ilk denemede testler geçti ama temizlik denetimi kilitli Portable klasörü yüzünden düştü, bekleme 60 sn yapıldı, tekrar temiz), win-unpacked uygulama e2e 19/19. Her çalıştırmadan sonra %TEMP%'te yeni `vaultclip-e2e-*`/`_MEI*` yok. Bağımsız QA: P0 yok, 1 P1 (düzeltildi), 2 P2 (F2 düzeltildi, F3 → VC-053), 6 P3 (backlog).

## Süreç (2026-12-17, Sprint 0)
Proje artık Tier A sürecinde: `docs/PROCESS.md` (iş akışı), `docs/BACKLOG.md` (tek iş listesi; `v1.1.md` buraya taşındı), `docs/RELEASE.md` (sürüm listesi), `docs/DECISIONS.md` (kararlar ve gerekçeleri), `CHANGELOG.md`. Her PR'da CI: lint, typecheck, birim testleri, derleme, ağsız smoke e2e. Sürüm yalnız `vX.Y.Z` etiketinden yayınlanır (main'e push artık yayın yapmaz).
- Karar (D-003): ağlı e2e (gerçek X/TikTok/Instagram + Edge) CI'da değil, her sürümden önce yerelde koşar; barındırılan CI IP'leri bu sitelerce engelleniyor.
- Karar (D-006): macOS dmg bir Mac'te denenene kadar yayınlanmaz, yalnız CI çıktısı.
- Sprint 0 başında tam e2e 21/22: X Save testi X'in gönderiyi hiç çizmediği bir yüklemede düştü (sonda: 30+ sn `article` yok; tekrar açılışta geçti). Test artık bu durumda tıklamadan önce en çok 3 kez yeniden deniyor.

## Sprint 0 tamam: v1.2.0 (2026-12-18)
- **Çıktı:** PR #3 main'e birleşti, `v1.2.0` etiketi test edilen ağaçta (karar D-015: ayrı release dalı yok, tek PR). CI etiketten Setup + Portable + eklenti zip yayınlar.
- **Eklenti e2e kararsızlığı:** önceki oturumdaki "servis çalışanı 30 sn'de görünmüyor" (3'te 2) dolu diskten (C: dolu) kaynaklanıyordu; ~75 GB boşken 15/15 çalıştırmada göründü, harness değişmedi (D-014).
- **Bulunan gerçek hata (VC-052):** eklentinin Save düğmesi 60 sn sonra durumu sormayı bırakıyordu; 60 sn'den uzun indirmelerde dosya kaydedilse de düğme "10%"da donuyordu. Artık iş bitene kadar (en çok 10 dk) izliyor; kurallar `extension/poll.js`, birim testi `app/tests/extension-poll.test.mjs`.
- **Bağımsız inceleme** (Sonnet, iki tur): orta/yüksek bulgu yok; küçükler düzeltildi (köprü normalleştirilmiş linki kuyruğa alır, "Can't save" yalnız 400'de, açılır penceredeki mesaj temizlenir).
- **Harness:** tıklamadan önce hiç görünmeyen Save düğmesi (X video alanını çizmedi) 3 kereye kadar yeniden denenir; hata olursa uygulamadaki işin durumu (status/progress/error) yazılır. Bir kez X indirmesi 300 sn ilerlemedi, aynı link aynı argümanlarla 15 sn'de indi; sonraki 8 çalıştırmada tekrarlanmadı (D-014).
- **Süreç notu:** eski VC-SDLC-0 oturumu aynı klasörde yeniden başladı; iki ajanın derleme ve e2e'si çakıştı (aynı CDP portları). Eski oturum durduruldu; çakışma dönemindeki sonuçlar atıldı, temiz tekrarlar aşağıda.

**Test kanıtı (2026-12-18, baş 10e0bed + belgeler):** lint ve typecheck temiz; `npm test` = vitest 53/53 + node 28/28 (5 yeni). Geliştirme: smoke 7/7, eklenti e2e art arda 5/5 çalıştırma (25/25), düzeltme öncesi 5 çalıştırmalık seride 24/25 (tek hata = 60 sn hatası). Paket (`win-unpacked`): smoke 7/7, uygulama e2e 19/19 (18 + eski motor), eklenti e2e 5/5 (paketteki eklentiyle). Portable exe açılıyor: smoke 7/7. CI (PR #3) yeşil.

## Sertleştirme sprinti #1 (2026-12-17)
- **Güvenlik:** Electron 33 (desteği bitmiş, ~40 güvenlik uyarısı) → 45; electron-builder 26, vitest 5. Pencere sandbox'ta, üretim CSP'si, yeni pencere ve dış adrese gezinme engelli; dosya açma/gösterme/kopyalama yalnız indirme klasörü ve kütüphane dosyaları için. Köprü: yabancı `Host` reddi (DNS rebinding), `/download` dakikada 30, eklentiden gelen biçim/koleksiyon/etiket temizleniyor. Sır taraması (ağaç + tüm geçmiş) temiz. CI artık Electron'u da denetliyor (`app/scripts/audit-runtime.cjs`); kalan uyarılar yalnız derleme araçlarında.
- **Budama** (gerekçeler `docs/DECISIONS.md` D-007..D-009): Windows'ta işe yaramayan tarayıcı çerezi seçenekleri gizlendi (yalnız Firefox); eklentinin test edilmemiş YouTube/Reddit Save düğmeleri kaldırıldı (uygulamaya yapıştırılan linkler çalışıyor).
- **Optimizasyon** (paketlenmiş exe, taze profil, 3 açılış medyanı): soğuk açılış 4,46 sn → 0,81 sn; bellek 396 → 356 MB; `app.asar` 30,9 MB → 0,8 MB (renderer kütüphaneleri pakete girmiyor); Chromium dil dosyaları 41 MB → 2 dosya. Kurulum dosyası 102 → 136 MB (Electron 45'in kendisi büyük: exe 181 → 240 MB, `dxcompiler.dll` 25 MB); güvenlik için kabul edildi. ffmpeg (80 MB) en büyük kalem (backlog VC-034). Ölçüm aracı: `app/e2e/tools/measure.mjs`.
- **Hata:** eklentinin TikTok Save düğmesi, görünüm dışına yana kaymış önizleme videolarında ekran kenarında çıkıyordu (tam e2e'de yakalandı); artık gizleniyor ve ekrana sıkıştırılıyor.
- **Testler:** `tests/guards.test.mjs` (7), smoke e2e 7 (köprü Host reddi, CSP, sandbox, pencere/gezinme engeli eklendi), uygulama e2e'ye yeni test: "18. Pano takibi" (Electron 45 eşzamansız pano; uygulama paketi artık 18 test + eski motor testi). Ekran betiği Electron 45'te bekletilen görsel isteklerini serbest bırakıyor.
- **Bağımsız inceleme** (Codex kullanım sınırına takıldı; yedek olarak Sonnet inceleyici): dosya kopyalamada kıvrık tırnakla PowerShell enjeksiyonu (v1.0'dan kalma) ve ağ hatasında sessizce geçen denetim betiği düzeltildi; `..ad` ile başlayan klasör adları artık reddedilmiyor; kısayol hatası yakalanıyor.
- **Karar:** macOS işi yalnız elle tetiklenince ve başarısız olsa da sürümü durdurmadan koşar (barındırılan macOS koşucusu 15 dk'da atanmadı).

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
- [ ] **Kod imzalama** (SmartScreen uyarısı): ücretli, Kaan'ın kararı ve ödemesi gerekir (`docs/BACKLOG.md` VC-001).

- [x] **Cila** (8 madde, 2026-12-16): koyu kaydırma çubuğu, motor bandı mor bilgi renginde, belirsiz ilerleme çubuğu görünür (0 → %65 → 0), yumuşak hata kırmızısı (`#fca5a5`), boş kütüphane kartı dolgusu, sürüm okunamazsa "kurulu", eklenti penceresinde ikon-başlık aralığı, motor kurulamamışken "İndirme motoru kurulamadı…" hatası.
- [x] **Eklenti bağlantısı onarıldı** (origin/main'den gelen hata, v1.1 ile birleştirirken bulundu): köprü yalnız `Origin: chrome-extension://` başlıklı istekleri kabul ediyordu, ama gerçek MV3 servis çalışanı `Origin` göndermiyor (yalnız `Sec-Fetch-Site: none`; Edge'de ölçüldü). Eklenti her zaman "App Offline" diyordu; e2e harness'i başlığı kendisi eklediği için gizli kalmıştı. Artık: Origin varsa eklenti kökeni olmalı; yoksa `Sec-Fetch-Site: none` şart (web sayfaları bu başlığı koyamaz; img/form/fetch istekleri cross-site gelir). Birim testi: 8 durum.
- [x] **İlk açılışta eklenti "App Offline" demiyor:** motor kurulurken `/health` 4 sn'yi aşıyordu; köprü artık en geç 2 sn'de "motor hazır değil" diye yanıt veriyor, eklentinin bekleme süresi 10 sn, motor dosyası eşzamansız yazılıyor. Ölçüm: açılıştan hemen sonra açılan pencere "App Ready (No Engine)" gösteriyor.
- [x] **Mikro etkileşimler** (Kaan'ın genel kuralı, 2026-12-16; hepsi yalnız transform/opacity, `prefers-reduced-motion` destekli, klavye ve ekran okuyucuyla kullanılır):
  - Sekme pill kayması: tek mor pill aktif sekmenin altına kayar (İndir / Kütüphane / Ayarlar).
  - Düğmeden ilerlemeye: İndir → "Ekleniyor" (dönen simge) → yeşil "Eklendi" ya da kırmızı "Eklenemedi" → İndir; durum ekran okuyucuya da okunur.
  - Basılı tutarak onay: kütüphanede silme artık açılır onay penceresi yerine 0,9 sn basılı tutma (dolan kırmızı çubuk); kısa tıklama "Silmek için basılı tut" ipucu verir; Enter/Space ile de çalışır.
  - İskeletten geçiş: küçük resim yüklenirken aynı 16:9 kutuda parıltılı iskelet, sonra yumuşak geçiş (kayma yok).
  - Anahtar sıkışması: üst çubuktaki "Kopyalanan linkleri indir" artık küçük bir anahtar (`role="switch"`), topu kayarken esneyip yerine oturur.
  - Kullanılmayanlar (uygun düşmedi): manyetik düğme, menü kökenli açılış (yerel `select`ler), arama genişlemesi (arama ana işlev, hep açık), hız eğimi (sürüklenen öğe yok), sıvı kalp (beğeni yok).
- [x] TikTok eklenti testi: TikTok genel "Make Your Day" sayfası verirse (tıklamadan önce) sekmeyi kapatıp en çok 3 kez yeniden dener ve günlüğe yazar.

**Test kanıtı (2026-12-16, origin/main ile birleştirildikten sonra):** `npm test` = vitest 53/53 + birim 13/13. `npm run test:e2e` 22/22: uygulama 17/17 (motor kurulumu, X/TikTok/Instagram indirme, kopya koruması, anlaşılır hata, oynatıcı, çerez, tek kopya, hatalı link uyarısı, biten satırın yolu ve düğmeleri, Tekrar dene, fare ve klavyeyle basılı tutarak silme, internetsiz hata, İndir düğmesinin durumları, sekme göstergesi + pano anahtarı + azaltılmış hareket), eski motorla ilk açılış 1/1, gerçek Edge eklentisi 4/4 (popup bağlı, TikTok/Instagram/X Save butonu ile indirme). Ayrı sonda: ilk açılışta eklenti penceresi (yukarıda). Ekranlar `docs/screens/01-21` (mikro etkileşimler: 03, 05, 17-21) (gerçek uygulamadan, `npm run screens`).

**Test edilemeyen sınırlar:** tepsi ikonunun görev çubuğundaki görüntüsü (bu oturumun masaüstü yok: ekran yakalama "handle is invalid"; tepsi ikonu birim testinde PNG boyutlarıyla doğrulandı); giriş gerektiren X/Instagram gönderileri (hesap gerekir); Chrome'da otomatik eklenti testi (Edge'de test edildi).

**Bilinen:** eklentinin metinleri (Save, Connected, App Offline, açılır pencere) İngilizce; uygulama Türkçe. Sonraki iş: `chrome.i18n` ile tr/en.

## Sıradaki 3 adım
1. Sprint 4: VC-065 (YouTube kanal linki kabul ediliyor; kapanışta yt-dlp süreçleri kalıyor) ve VC-066 (uzun koleksiyon adı Ayarlar kartını taşırıyor), QA 1.2.2'nin P2'leri.
2. VC-055..058 (QA 1.2.1 P3'leri), VC-067/068 (QA 1.2.2 P3'leri).
3. VC-059 (Portable açılışı 33-38 sn), VC-013 (hız ve kalan süre).
Kaan (para): kod imzalama (VC-001) değişmedi.

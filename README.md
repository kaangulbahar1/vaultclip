<p align="center"><img src="site/public/icon.svg" width="72" alt=""></p>

# VaultClip

X, Instagram ve TikTok'ta kaydettiğin videoların kendi bilgisayarındaki arşivi. Videoyu izlediğin yerde bir düğmeyle kaydedersin; dosya bilgisayarında düzenli bir klasöre iner, altyazısında geçen sözle bile bulunur, telefonundan izlenir. Hesap yok, sunucu yok.

*VaultClip keeps the videos you want to keep: one click where you watch them, filed on your own computer, searchable down to the words in their captions, watchable from your phone. No account, no server. [English below.](#english)*

![Arşiv](docs/screens/archive-tr-light.png)

Yalnızca sana ait ya da kaydetme iznin olan videoları kaydet.

## Kurulum (Windows 10 ve 11)

1. [Son sürümden](https://github.com/kaangulbahar1/vaultclip/releases/latest) `VaultClip-Setup-2.0.0.exe` dosyasını indir ve aç. Soru sormadan kurulur, yönetici izni istemez. Kurmadan kullanmak için `VaultClip-Portable-2.0.0.exe`.
2. Dosyalar henüz imzalı olmadığı için Windows "bilinmeyen yayıncı" uyarısı gösterir: **Ek bilgi › Yine de çalıştır**. Dosyayı yalnız bu sayfadan indir.
3. İlk açılışta indirme motoru (yt-dlp) kendiliğinden kurulur.

Mac paketi hazırlanıyor; imzalanınca burada olacak.

## Ne yapar

- **Kaydet.** Linki üstteki kutuya yapıştır ya da **Gez** ekranında X, Instagram ve TikTok'u VaultClip'in içinde aç: sitenin kendi düğmelerinin yanında kaydet düğmesi durur. Kendi tarayıcında kalmak istersen Chrome ve Edge eklentisi aynı düğmeyi koyar.
- **Bul.** Arama başlıkta, hesapta ve videoyla gelen altyazıda arar, sözün geçtiği cümleyi gösterir.
- **Düzenle.** Dosyalar `VaultClip/X-Twitter/@hesap/2026-12/` gibi klasörlere iner; düzeni sen seçersin. Koleksiyonlar, favoriler, kopya koruması.
- **Kes.** Zaman çizgisinde iki tutamağı çek, gereken yeri yeni video olarak kaydet.
- **Takip et.** Bir TikTok hesabının ya da YouTube kanalının yeni videoları kendiliğinden gelir.
- **Telefon.** Kodu okut; arşivini aynı Wi-Fi'deki telefonundan izle, telefondan link gönder. Sen açana kadar kapalıdır.

## Eklentiyi yükleme

Ayarlar › Tarayıcı eklentisi › **Eklenti klasörünü aç**. Chrome'da `chrome://extensions`, Edge'de `edge://extensions` sayfasında **Geliştirici modu**nu aç, **Paketlenmemiş öğe yükle** ile o klasörü seç.

## Bilgisayarından ne çıkar

Videoların hiçbir yere yüklenmez. Uygulama yalnızca videonun durduğu siteyle, indirme motorunun ve yeni sürümün durduğu GitHub'la konuşur. İstatistik toplamaz.

## English

Download `VaultClip-Setup-2.0.0.exe` from the [latest release](https://github.com/kaangulbahar1/vaultclip/releases/latest) (Windows 10 and 11; a Mac version is on its way). The files are not signed yet, so Windows shows an "unknown publisher" warning: **More info › Run anyway**. The download engine installs itself on first start. Save only videos that are yours or that you have permission to keep.

---

## Geliştirme / Development

```bash
npm --prefix app ci
```
```bash
npm run dev
```
```bash
VITE_DEV_SERVER_URL=http://localhost:5173 npm --prefix app run dev:electron
```

| Klasör | İçinde |
|---|---|
| `app/` | Masaüstü uygulaması (Electron, React) ve telefona sunulan sayfa (`app/phone`) |
| `extension/` | Chrome ve Edge eklentisi |
| `mobile/` | iPhone ve Android uygulamaları ([README](mobile/README.md)) |
| `site/` | Web sitesi ([README](site/README.md)) |
| `docs/` | Yön (`V2.md`), kararlar, iş listesi, sürüm adımları, mağaza metinleri |

Testler (kökten):

```bash
npm test
```
```bash
npm run test:smoke
```

`npm --prefix app run test:extension`, `test:site` ve gerçek sitelerle çalışan `test:e2e` ayrıca durur. Paketlenmiş uygulama `VAULTCLIP_EXE` ile denenir. Paketler: `npm run dist:win`, `npm run dist:mac`.

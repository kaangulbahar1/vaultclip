# VaultClip 2.0 ekranları

Hepsi gerçek uygulamadan, uydurma bir arşivle alındı (`npm --prefix app run screens`). Klipler `app/tools/demo-clips.cjs` ile çizildi; hiçbir resimde başkasının videosu yok. Ad kalıbı: `<ekran>-<dil>-<tema>.png`.

| Dosya | Ne gösteriyor |
|---|---|
| `archive-*` | Açılış ekranı: klipler gerçek oranlarıyla satırlarda, aya göre gruplu |
| `search-*` | Altyazıda bulunan söz, geçtiği cümleyle |
| `clip-*` | Bir klibin sayfası: oynatıcı, dosya, koleksiyon, altyazı |
| `trim-*` | Zaman çizgisinde iki tutamaçla kırpma |
| `downloads-*` | İndirilenler |
| `browse-*` | Gez: X, Instagram ve TikTok uygulamanın içinde |
| `follow-*` | Takip: TikTok hesabı ya da YouTube kanalı |
| `phone-*` | Telefon bağlama: kare kod, adres, elle yazılan kod |
| `settings-*` | Ayarlar |
| `mobile-*` | Telefondaki sayfa: bağlanma, arşiv, tam ekran izleme, link gönderme |

1.x ekranları bu klasörün git geçmişinde (`git log -- docs/screens`), eski QA raporları (`docs/qa/`) onlara bakar.

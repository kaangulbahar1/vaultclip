import { esc, footer, head } from './page.mjs';

const TEXT = {
  privacy: {
    en: (o, m) => ['Privacy', 'Last changed 23 December 2026', [
      ['Who is behind VaultClip', `<p>VaultClip is made by ${o}. Questions about this page: ${m}.</p>`],
      ['The app', '<p>VaultClip has no account and no server of its own. Your videos, their titles and captions, your collections and your settings are files on your computer. We cannot see them, and the app sends us no usage data and no crash reports.</p>'],
      ['What the app connects to', '<ul><li><strong>The site a video comes from.</strong> When you save a link, your computer asks that site for the video. The site sees your address and the request, as it does when you open the page in a browser. If you follow an account, the app asks for its list of videos a few times a day while it runs.</li><li><strong>GitHub.</strong> The app fetches its download engine (yt-dlp) from GitHub and asks once a day if there is a newer VaultClip. GitHub sees your address.</li><li><strong>Your phone.</strong> If you turn the phone connection on, phones you have paired can open the archive over your own network. The connection between them is not encrypted, so keep it off on shared networks. You can remove a phone at any time.</li></ul>'],
      ['Signing in to a site', '<p>If you sign in to a site inside VaultClip, its cookies stay on your computer in the app’s own browser storage. They are used to open that site and to save posts you can see there. We never receive them. “Sign out” on the Browse page deletes them.</p>'],
      ['The browser extension', '<p>The extension runs on X, Instagram and TikTok to show the save button. When you press it, the link of that post goes to the VaultClip app on the same computer. The extension sends nothing anywhere else and does not record the pages you visit.</p>'],
      ['This website', '<p>This site sets no cookies and has no analytics. The company that hosts it keeps ordinary server records, which include your address, for a short time.</p>'],
      ['Your rights', '<p>We hold no personal data from the app. If you write to us, we keep the message to answer it and delete it when you ask.</p>']
    ]],
    tr: (o, m) => ['Gizlilik', 'Son değişiklik: 23 Aralık 2026', [
      ['VaultClip’i kim yapıyor', `<p>VaultClip’i ${o} yapıyor. Bu sayfayla ilgili sorular için: ${m}.</p>`],
      ['Uygulama', '<p>VaultClip’te hesap yok, bizim bir sunucumuz da yok. Videoların, başlıkları ve altyazıları, koleksiyonların ve ayarların bilgisayarındaki dosyalardır. Biz bunları göremeyiz. Uygulama bize kullanım verisi ya da hata raporu göndermez.</p>'],
      ['Uygulama nereye bağlanır', '<ul><li><strong>Videonun geldiği site.</strong> Bir link kaydettiğinde bilgisayarın videoyu o siteden ister. Site, sayfayı tarayıcıda açtığındaki gibi adresini ve isteği görür. Bir hesabı takip edersen uygulama açıkken günde birkaç kez o hesabın video listesine bakar.</li><li><strong>GitHub.</strong> Uygulama indirme motorunu (yt-dlp) GitHub’dan alır ve günde bir kez yeni VaultClip var mı diye sorar. GitHub adresini görür.</li><li><strong>Telefonun.</strong> Telefon bağlantısını açarsan, eşleştirdiğin telefonlar arşivi kendi ağın üzerinden açabilir. Aradaki bağlantı şifreli değildir, ortak ağlarda kapalı tut. Bir telefonu istediğin an çıkarabilirsin.</li></ul>'],
      ['Bir siteye giriş yapmak', '<p>VaultClip’in içinde bir siteye giriş yaparsan çerezleri bilgisayarında, uygulamanın kendi tarayıcı alanında kalır. O siteyi açmak ve orada görebildiğin gönderileri kaydetmek için kullanılır. Bize hiç gelmez. Gez sayfasındaki oturumu kapatma düğmesi bunları siler.</p>'],
      ['Tarayıcı eklentisi', '<p>Eklenti, kaydet düğmesini göstermek için X, Instagram ve TikTok’ta çalışır. Düğmeye bastığında gönderinin linki aynı bilgisayardaki VaultClip’e gider. Başka hiçbir yere bir şey göndermez, gezdiğin sayfaları kaydetmez.</p>'],
      ['Bu site', '<p>Bu sitede çerez ve ölçüm aracı yok. Siteyi barındıran şirket, adresini de içeren olağan sunucu kayıtlarını kısa bir süre tutar.</p>'],
      ['Hakların', '<p>Uygulamadan bize kişisel veri gelmez. Bize yazarsan mesajını cevaplamak için saklar, istediğinde sileriz. KVKK’nın 11. maddesindeki haklarını aynı adresten kullanabilirsin.</p>']
    ]]
  },
  terms: {
    en: (o, m) => ['Terms', 'Last changed 23 December 2026', [
      ['The agreement', `<p>These terms are between you and ${o}, who makes VaultClip. By installing the app you accept them. Contact: ${m}.</p>`],
      ['What you may save', '<p>Save only videos you made, or videos you have permission or a legal right to keep. A video being public does not mean it is free to use. You are responsible for what you save and what you do with it, and for following the rules of the sites you use.</p>'],
      ['What you may not do', '<ul><li>Republish, sell or claim someone else’s video as yours.</li><li>Use VaultClip to collect videos in order to harass or track a person.</li><li>Use it to get around copy protection or to reach accounts you are not allowed to see.</li></ul>'],
      ['The licence', '<p>You may install VaultClip on computers you use. You may not sell it or offer a changed copy as VaultClip. The open-source programs inside it, such as yt-dlp and FFmpeg, keep their own licences.</p>'],
      ['Paid features', '<p>Everything is free during early access. If paid features open later, the price, the refund terms and the seller will be shown before you buy. Nothing you have saved will be locked.</p>'],
      ['No warranty', '<p>Sites change without notice and a feature may stop working until we update it. VaultClip is provided as it is. Keep a backup of videos that matter. To the extent the law allows, we are not liable for lost data or indirect loss. Rights that consumer law gives you stay in place.</p>'],
      ['Other companies', '<p>VaultClip is not connected to, or approved by, X, Instagram, TikTok or any other site. Their names belong to them.</p>'],
      ['For rights holders', `<p>VaultClip does not host or show videos to the public. If you think something on this website uses your work, write to ${m}.</p>`]
    ]],
    tr: (o, m) => ['Koşullar', 'Son değişiklik: 23 Aralık 2026', [
      ['Sözleşme', `<p>Bu koşullar seninle VaultClip’i yapan ${o} arasındadır. Uygulamayı kurduğunda kabul etmiş olursun. İletişim: ${m}.</p>`],
      ['Ne kaydedebilirsin', '<p>Yalnız kendi çektiğin ya da saklama iznin veya yasal hakkın olan videoları kaydet. Bir videonun herkese açık olması serbestçe kullanılabileceği anlamına gelmez. Neyi kaydettiğinden, onunla ne yaptığından ve kullandığın sitelerin kurallarına uymaktan sen sorumlusun.</p>'],
      ['Ne yapamazsın', '<ul><li>Başkasının videosunu yeniden yayınlamak, satmak ya da kendininmiş gibi göstermek.</li><li>VaultClip’i birini rahatsız etmek ya da izlemek için video toplamakta kullanmak.</li><li>Kopya korumasını aşmak ya da görme iznin olmayan hesaplara ulaşmak için kullanmak.</li></ul>'],
      ['Lisans', '<p>VaultClip’i kullandığın bilgisayarlara kurabilirsin. Satamazsın, değiştirilmiş bir kopyayı VaultClip diye sunamazsın. İçindeki yt-dlp ve FFmpeg gibi açık kaynak programların kendi lisansları geçerlidir.</p>'],
      ['Ücretli özellikler', '<p>Erken erişim boyunca her şey ücretsiz. İleride ücretli özellik açılırsa fiyatı, iade koşulu ve satıcı satın almadan önce gösterilir. Kaydettiğin hiçbir şey kilitlenmez.</p>'],
      ['Garanti', '<p>Siteler haber vermeden değişir, bir özellik biz güncelleyene kadar çalışmayabilir. VaultClip olduğu gibi sunulur. Senin için önemli videoların yedeğini al. Yasanın izin verdiği ölçüde veri kaybından ve dolaylı zarardan sorumlu değiliz. Tüketici mevzuatının sana tanıdığı haklar saklıdır.</p>'],
      ['Başka şirketler', '<p>VaultClip’in X, Instagram, TikTok ya da başka bir siteyle bağlantısı veya onlardan onayı yoktur. Adları kendilerine aittir.</p>'],
      ['Hak sahipleri için', `<p>VaultClip video barındırmaz, herkese göstermez. Bu sitede eserinin kullanıldığını düşünüyorsan ${m} adresine yaz.</p>`]
    ]]
  }
};

export function legal(kind, { t, lang, config }) {
  const missing = !config.owner || !config.email;
  const owner = config.owner ? esc(config.owner) : `<mark>[${lang === 'tr' ? 'ad ya da şirket' : 'name or company'}]</mark>`;
  const mail = config.email ? `<a href="mailto:${esc(config.email)}">${esc(config.email)}</a>` : `<mark>[${lang === 'tr' ? 'e-posta' : 'e-mail'}]</mark>`;
  const [title, date, parts] = TEXT[kind][lang](owner, mail);
  const root = lang === 'tr' ? '/tr/' : '/';
  const other = lang === 'tr' ? `/${kind}/` : `/tr/${kind}/`;
  return `${head({ t, lang, config, path: `${root}${kind}/`, title: `${title}, VaultClip`, description: date, noindex: missing })}
<body class="legal">
<a class="skip" href="#main">${t.skip}</a>
<nav class="menu" aria-label="${t.menu}">
  <a class="brand" href="${root}" aria-label="VaultClip"><img src="/mark-on-dark.svg" alt="" width="37" height="32"><span>VaultClip</span></a>
  <a href="${root}#download">${t.nav.download}</a>
  <a href="${other}" lang="${lang === 'tr' ? 'en' : 'tr'}" hreflang="${lang === 'tr' ? 'en' : 'tr'}">${t.other}</a>
</nav>
<main id="main">
  <h1>${title}</h1>
  <p class="date">${date}</p>
  ${parts.map(([h, body]) => `<section><h2>${h}</h2>${body}</section>`).join('\n  ')}
</main>
${footer({ t, lang, config })}
</body>
</html>
`;
}

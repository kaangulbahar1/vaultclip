// Clips are drawn for VaultClip and the people are made up. [scene, width, height, site folder, month, day, id]
export const CLIPS = [
  ['dunes', 9, 16, 'TikTok', '2026-12-22', '7c1a'],
  ['coffee', 1, 1, 'Instagram', '2026-12-22', '9f02'],
  ['stairs', 9, 16, 'Instagram', '2026-12-21', '41be'],
  ['sea', 9, 16, 'Instagram', '2026-12-15', 'b7d3'],
  ['peaks', 16, 9, 'X-Twitter', '2026-12-20', '0e58'],
  ['pool', 9, 16, 'TikTok', '2026-12-19', 'c2a6'],
  ['night', 9, 16, 'X-Twitter', '2026-12-17', '5d90'],
  ['disc', 9, 16, 'TikTok', '2026-12-14', 'e31f'],
  ['field', 16, 9, 'Instagram', '2026-12-11', '86ac'],
  ['lamp', 9, 16, 'X-Twitter', '2026-12-08', '1b77'],
  ['leaf', 1, 1, 'Instagram', '2026-11-27', 'fa04'],
  ['snow', 9, 16, 'TikTok', '2026-11-23', '63d9'],
  ['aurora', 16, 9, 'X-Twitter', '2026-11-20', 'a85e'],
  ['ink', 9, 16, 'Instagram', '2026-11-16', '2c4b']
];

export const strings = {
  en: {
    title: 'VaultClip: keep the videos you want to keep',
    description: 'VaultClip saves short videos to your own computer with one click and finds them again by title, creator or a word from their captions. No account, nothing uploaded.',
    skip: 'Skip to the content',
    menu: 'Main',
    nav: { archive: 'Archive', files: 'Files', phone: 'Phone', price: 'Price', download: 'Download' },
    other: 'Türkçe',
    h1: 'Keep the videos you want to keep.',
    lead: 'VaultClip saves short videos to your own computer with one click. Later you find them by title, by creator or by a word from their captions.',
    cta: 'Download for Windows',
    pause: 'Pause the clip',
    play: 'Play the clip',
    search: {
      h: 'Search inside the video too',
      p: 'Try it. This is a small archive with 14 sample clips. Words come from the title, the creator and the captions that came with the video.',
      label: 'Search the sample archive',
      placeholder: 'A word, a name, a sentence',
      try: ['water', 'sun', '@farnorth'],
      all: '14 clips',
      found: (n) => (n === 1 ? '1 clip' : `${n} clips`),
      none: 'Nothing in this sample archive matches that.',
      clear: 'Clear',
      sample: 'These clips were drawn for VaultClip. The names are made up.'
    },
    save: {
      h: 'The save button sits with the others',
      p: 'On X, Instagram and TikTok it takes the size, colour and spacing of the site’s own buttons. Open the site inside VaultClip, or add the extension to Chrome or Edge.',
      hint: 'Press the last button.',
      name: 'Blue Water',
      when: '3 h',
      reply: 'Reply', repost: 'Repost', like: 'Like', action: 'Save to VaultClip',
      busy: 'Saving', done: 'Saved to Light', again: 'Already in your archive',
      post: 'Sample post'
    },
    files: {
      h: 'Ordinary files in folders you choose',
      p: 'Every video is an MP4 on your disk. If you stop using VaultClip, the folders stay as they are.',
      label: 'Folder layout',
      options: { a: 'Site, creator, month', b: 'Site, creator', c: 'Collection first', d: 'Month, site' }
    },
    trim: {
      h: 'Take only the part you need',
      p: 'Drag the ends. The original stays, the cut becomes a new clip in the archive.',
      from: 'Start', to: 'End',
      result: (a, b, d) => `${a} to ${b}, ${d} seconds`
    },
    follow: {
      h: 'New videos come in on their own',
      p: 'Follow a TikTok account and choose a collection for it. VaultClip looks for new videos a few times a day while it is running, and waits longer when a site asks it to slow down.',
      alt: 'The Following page: sample accounts, each with a collection, the time of the last check and a switch.'
    },
    phone: {
      h: 'Your phone opens the archive at home',
      p: 'Scan a code once. After that your phone plays the videos straight from your computer over your own Wi-Fi, and links you find on the phone go the other way.',
      items: ['Nothing to install, it opens in the phone’s browser', 'Copy a video over when you want to take it with you', 'Remove a phone at any time from the computer'],
      alt1: 'The archive on a phone, sample clips grouped by month.',
      alt2: 'A sample clip playing full screen on a phone.'
    },
    privacy: {
      h: 'What leaves your computer',
      rows: [
        ['Your videos', 'Nothing. There is no VaultClip server.'],
        ['What you save or search', 'Nothing. The app does not measure you.'],
        ['An account', 'There isn’t one.'],
        ['The link you save', 'Goes to the site it came from, as it does in a browser.'],
        ['Updates', 'The app asks GitHub for new versions of itself and its download engine.']
      ],
      more: 'Read the privacy page'
    },
    get: {
      h: 'Free while it is new',
      p: 'Everything is open during early access. Later, saving, the archive and the extension stay free. Following more than one account and opening the archive on a phone will be one payment, with no subscription.',
      win: 'Windows 10 and 11, 64-bit',
      warn: 'Windows may show a “Windows protected your PC” notice because the installer isn’t signed yet. Choose “More info”, then “Run anyway”.',
      macSoon: 'A Mac version is on its way.',
      mac: 'Download for Mac',
      rights: 'Save videos you made or have permission to keep. VaultClip does not open copy-protected videos or accounts you can’t see yourself.',
      releases: 'All versions'
    },
    foot: { privacy: 'Privacy', terms: 'Terms', problem: 'Report a problem', note: 'VaultClip is independent. It is not connected to X, Instagram or TikTok.' },
    clips: {
      dunes: ['@dunewalk', 'Six in the morning on the dunes', 'We left the tent at five. The sand is still cold at this hour.', 'Travel'],
      coffee: ['@slowpour', 'Pour the milk once and turn the cup', 'Keep the jug close and tip the cup towards you.', 'Recipes'],
      stairs: ['@plainwalls', 'Noon light on the stairs', 'At noon the shadow cuts the stairs in half.', 'Light'],
      sea: ['@byshore', 'The last minute of today', 'Wait one more minute, the colour comes after the sun.', 'Travel'],
      peaks: ['@ridgenotes', 'Crossing the Kaçkars in four days', 'On day three we ran out of water and followed the stream.', 'Travel'],
      pool: ['@bluewater', 'How I shot the light on a pool floor', 'I put the lamp above the water, not in it.', 'Light'],
      night: ['@nightshift', 'City lights at midnight', 'The last ferry leaves and the windows stay on.', 'Light'],
      disc: ['@recordroom', 'Side B, track three', 'This copy has a scratch. I like it more this way.', 'Inbox'],
      field: ['@fieldside', 'Poppy season', 'They only stay open for two weeks.', 'Travel'],
      lamp: ['@slowthings', 'Do nothing for ten minutes', '', 'Inbox'],
      leaf: ['@onmybalcony', 'When to feed the leaf', 'Put a finger in the soil. If it is dry, water it.', 'Plants'],
      snow: ['@farnorth', 'First snow, put the phone away', 'Listen, you can hear it land.', 'Travel'],
      aurora: ['@farnorth', 'One hour of sky', '', 'Light'],
      ink: ['@inkandwater', 'Two colours in a glass', 'Two drops are enough, then leave the water alone.', 'Light']
    }
  },
  tr: {
    title: 'VaultClip: beğendiğin videolar kaybolmasın',
    description: 'VaultClip kısa videoları tek tıkla kendi bilgisayarına kaydeder. Başlığından, hesabından ya da altyazısında geçen bir sözden bulursun. Hesap yok, hiçbir şey yüklenmez.',
    skip: 'İçeriğe geç',
    menu: 'Ana menü',
    nav: { archive: 'Arşiv', files: 'Dosyalar', phone: 'Telefon', price: 'Fiyat', download: 'İndir' },
    other: 'English',
    h1: 'Beğendiğin videolar kaybolmasın.',
    lead: 'VaultClip kısa videoları tek tıkla bilgisayarına kaydeder. Sonra başlığından, hesabından ya da altyazısında geçen bir sözden bulursun.',
    cta: 'Windows için indir',
    pause: 'Klibi durdur',
    play: 'Klibi oynat',
    search: {
      h: 'Altyazının içinde bile ara',
      p: 'Dene. Bu, 14 örnek klipten oluşan küçük bir arşiv. Başlığa, hesaba ve videoyla gelen altyazıya bakar.',
      label: 'Örnek arşivde ara',
      placeholder: 'Bir kelime, bir ad, bir cümle',
      try: ['suya', 'güneş', '@kuzeyde'],
      all: '14 klip',
      found: (n) => `${n} klip`,
      none: 'Bu örnek arşivde buna uyan bir şey yok.',
      clear: 'Temizle',
      sample: 'Klipler VaultClip için çizildi, adlar uydurma.'
    },
    save: {
      h: 'Kaydet düğmesi ötekilerin yanında',
      p: 'X, Instagram ve TikTok’ta sitenin kendi düğmelerinin boyunu, rengini ve aralığını alır. Siteyi VaultClip’in içinde aç ya da eklentiyi Chrome’a, Edge’e ekle.',
      hint: 'Son düğmeye bas.',
      name: 'Mavi Su',
      when: '3 sa',
      reply: 'Yanıtla', repost: 'Yeniden paylaş', like: 'Beğen', action: 'VaultClip’e kaydet',
      busy: 'Kaydediliyor', done: 'Işık koleksiyonuna kaydedildi', again: 'Zaten arşivinde',
      post: 'Örnek gönderi'
    },
    files: {
      h: 'Seçtiğin klasörlerde sıradan dosyalar',
      p: 'Her video diskinde bir MP4. VaultClip’i bıraksan da klasörlerin olduğu gibi kalır.',
      label: 'Klasör düzeni',
      options: { a: 'Site, hesap, ay', b: 'Site, hesap', c: 'Önce koleksiyon', d: 'Ay, site' }
    },
    trim: {
      h: 'Yalnız sana gereken kısmı al',
      p: 'Uçlarından çek. Aslı yerinde kalır, kestiğin parça arşive yeni bir klip olarak girer.',
      from: 'Başlangıç', to: 'Bitiş',
      result: (a, b, d) => `${a} ile ${b} arası, ${d} saniye`
    },
    follow: {
      h: 'Yeni videolar kendiliğinden gelir',
      p: 'Bir TikTok hesabını takip et, koleksiyonunu seç. VaultClip açıkken günde birkaç kez yeni video var mı diye bakar, site yavaşla derse daha uzun bekler.',
      alt: 'Takip sayfası: örnek hesaplar, her birinin koleksiyonu, son bakılan zaman ve açma kapama düğmesi.'
    },
    phone: {
      h: 'Evdeyken arşivin telefonunda',
      p: 'Bir kez kod okut. Sonrasında telefonun videoları doğrudan bilgisayarından, kendi Wi-Fi’n üzerinden oynatır. Telefonda bulduğun linkler de bilgisayara gider.',
      items: ['Kurulum yok, telefonun tarayıcısında açılır', 'Yanında götürmek istediğin videoyu telefona alırsın', 'Bir telefonu istediğin an bilgisayardan çıkarırsın'],
      alt1: 'Telefonda arşiv, aylara göre dizilmiş örnek klipler.',
      alt2: 'Telefonda tam ekran oynayan örnek bir klip.'
    },
    privacy: {
      h: 'Bilgisayarından ne çıkar',
      rows: [
        ['Videoların', 'Hiçbir şey. VaultClip’in sunucusu yok.'],
        ['Ne kaydettiğin, ne aradığın', 'Hiçbir şey. Uygulama seni ölçmez.'],
        ['Hesap', 'Yok.'],
        ['Kaydettiğin link', 'Tarayıcıda olduğu gibi, geldiği siteye gider.'],
        ['Güncellemeler', 'Uygulama, kendisinin ve indirme motorunun yeni sürümü var mı diye GitHub’a sorar.']
      ],
      more: 'Gizlilik sayfasını oku'
    },
    get: {
      h: 'Yeniyken ücretsiz',
      p: 'Erken erişim boyunca her şey açık. Sonra da kaydetmek, arşiv ve eklenti ücretsiz kalacak. Birden çok hesabı takip etmek ve arşivi telefonda açmak tek seferlik ödeme olacak, abonelik olmayacak.',
      win: 'Windows 10 ve 11, 64 bit',
      warn: 'Kurulum dosyası henüz imzalı olmadığı için Windows “Bilgisayarınızı korudu” diyebilir. “Ek bilgi”, sonra “Yine de çalıştır” de.',
      macSoon: 'Mac sürümü yolda.',
      mac: 'Mac için indir',
      rights: 'Kendi çektiğin ya da saklama izni aldığın videoları kaydet. VaultClip kopya korumalı videoları ve senin göremediğin hesapları açmaz.',
      releases: 'Bütün sürümler'
    },
    foot: { privacy: 'Gizlilik', terms: 'Koşullar', problem: 'Sorun bildir', note: 'VaultClip bağımsızdır. X, Instagram ya da TikTok ile bağlantısı yoktur.' },
    clips: {
      dunes: ['@colyuruyus', 'Sabah altıda kumulların üstünde', 'Çadırdan beşte çıktık. Bu saatte kum hâlâ soğuk.', 'Gezi'],
      coffee: ['@kahveci.mert', 'Sütü tek seferde dök, bardağı çevir', 'Sürahiyi yakın tut, bardağı kendine doğru eğ.', 'Tarifler'],
      stairs: ['@duvarlar', 'Öğle güneşi merdivende', 'Öğlen gölge merdiveni ikiye bölüyor.', 'Işık'],
      sea: ['@kiyida', 'Bugünün son dakikası', 'Bir dakika daha bekle, renk güneşten sonra geliyor.', 'Gezi'],
      peaks: ['@zirvenotlari', 'Dört günde Kaçkar geçişi', 'Üçüncü gün suyumuz bitti, dereyi takip ettik.', 'Gezi'],
      pool: ['@mavisu', 'Havuz dibindeki ışığı böyle çektim', 'Lambayı suya sokmadım, üstüne koydum.', 'Işık'],
      night: ['@geceisi', 'Şehrin ışıkları on ikide', 'Son vapur kalkıyor, pencereler açık kalıyor.', 'Işık'],
      disc: ['@plakodasi', 'Yan B, üçüncü parça', 'Bu plakta çizik var, böyle daha çok seviyorum.', 'Gelenler'],
      field: ['@tarladan', 'Gelincik zamanı', 'Yalnız iki hafta açık kalıyorlar.', 'Gezi'],
      lamp: ['@yavasseyler', 'On dakika hiçbir şey yapma', '', 'Gelenler'],
      leaf: ['@balkonda', 'Yaprağı ne zaman sulamalı', 'Parmağını toprağa sok. Kuruysa suya ihtiyacı var.', 'Bitkiler'],
      snow: ['@kuzeyde', 'İlk kar, telefonu cebine koy', 'Dinle, düştüğünü duyabiliyorsun.', 'Gezi'],
      aurora: ['@kuzeyde', 'Bir saatlik gökyüzü', '', 'Işık'],
      ink: ['@murekkep', 'Bardakta iki renk', 'İki damla yeter, sonra suya dokunma.', 'Işık']
    }
  }
};

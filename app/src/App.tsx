import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Info,
  Library,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Settings as SettingsIcon,
  Trash2,
  Video,
  X
} from 'lucide-react';
import type {
  AppSettings,
  CookiesBrowser,
  DownloadFormat,
  DownloadJob,
  EngineStatus,
  LibraryItem,
  OrganizationPreset,
  Platform,
  VideoQuality
} from '../shared/types';
import { cookieBrowsersFor } from '../shared/cookies';
import { canRetryJob, errorText, isJobErrorCode } from '../shared/errors';
import { checkLinks } from '../shared/links';

type Tab = 'download' | 'library' | 'settings';

// While downloading, the handle comes from yt-dlp without the @; the saved item has it (VC-058).
function atHandle(handle: string): string {
  return handle.startsWith('@') ? handle : `@${handle}`;
}

type InputError =
  | { kind: 'no_links' }
  | { kind: 'unsupported'; host: string }
  | { kind: 'not_video' };

const STRINGS = {
  tr: {
    subtitle: 'X · TikTok · Instagram videolarını düzenli klasörlere indirir',
    tabDownload: 'İndir',
    tabLibrary: 'Kütüphane',
    tabSettings: 'Ayarlar',
    downloadsFolder: 'İndirilenler klasörü',
    clipboardButton: 'Kopyalanan linkleri indir',
    clipboardTitle: 'Açıkken, kopyaladığın X, TikTok ve Instagram linkleri kendiliğinden iner.',
    pastePlaceholder: 'X, TikTok veya Instagram video linkini buraya yapıştır',
    pasteHint: 'Yapıştırınca indirme kendiliğinden başlar. Birden çok linki alt alta yapıştırabilirsin.',
    formatTitle: 'Biçim',
    collectionTitle: 'Koleksiyon',
    downloadBtn: 'İndir',
    submitBusy: 'Ekleniyor',
    submitDone: 'Eklendi',
    submitError: 'Eklenemedi',
    errorNoLink:
      'Bu bir link değil. Videoyu açıp Paylaş › Linki kopyala ile linkini al, buraya yapıştır.',
    errorUnsupported:
      'Bu link desteklenmiyor: {host}. VaultClip X, TikTok ve Instagram videolarını indirir.',
    errorNotVideo:
      'Bu link bir videoya gitmiyor. Profil, kanal, oynatma listesi ya da ana sayfa değil, videonun kendi linkini kopyala.',
    enginePreparing:
      'İndirme motoru hazırlanıyor… İlk açılışta bir kez olur, birkaç saniye sürer. Linkini şimdiden yapıştırabilirsin.',
    engineInstallFailed:
      'İndirme motoru kurulamadı. İnternet bağlantını kontrol edip tekrar dene.',
    tryAgain: 'Tekrar dene',
    offline: 'İnternet bağlantısı yok. Bağlanınca indirmeler çalışır.',
    activeQueue: 'İndirmeler',
    clearDone: 'Biteni temizle',
    emptyQueueTitle: 'İlk videonu indir',
    emptyQueueStep1: "X, TikTok ya da Instagram'da videonun linkini kopyala.",
    emptyQueueStep2: 'Yukarıdaki kutuya yapıştır; indirme kendiliğinden başlar.',
    emptyQueueStep3: 'Video, platform ve hesap adına göre klasörlenir:',
    emptyQueueNote: 'İpucu: üstteki "Kopyalanan linkleri indir" anahtarını açarsan, kopyaladığın linkler pencere kapalıyken de iner.',
    statusQueued: 'Sırada',
    statusFetchingInfo: 'Video bilgisi alınıyor…',
    statusDownloading: 'İndiriliyor %{p}',
    statusOrganizing: 'Klasöre yerleştiriliyor…',
    statusCompleted: 'İndirildi',
    statusDuplicate: 'Zaten kütüphanende',
    statusFailed: 'İndirilemedi',
    play: 'Oynat',
    reveal: 'Klasörde göster',
    downloadAgain: 'Yine de indir',
    retry: 'Tekrar dene',
    remove: 'Kaldır',
    details: 'Ayrıntı',
    platTwitter: 'X',
    platInstagram: 'Instagram',
    platTiktok: 'TikTok',
    platYoutube: 'YouTube',
    platReddit: 'Reddit',
    platOther: 'Diğer',
    searchPlaceholder: 'Başlık, @kullanıcı, #etiket veya video içi konuşma ara...',
    allPlatforms: 'Tüm Platformlar',
    allCollections: 'Tüm Koleksiyonlar',
    allCreators: 'Tüm Üreticiler',
    emptyLibrary:
      'Kütüphanen boş. İndirdiğin videolar burada platforma ve hesaba göre sıralanır.',
    downloadVideoBtn: 'Video indir',
    noFilterResults: 'Bu filtrelere uyan video yok.',
    clearFilters: 'Filtreleri temizle',
    copyFileTooltip: 'Dosyayı kopyala (sohbete yapıştırmak için)',
    revealTooltip: 'Klasörde göster',
    openOriginalTooltip: 'Orijinal gönderiyi aç',
    deleteHold: 'Silmek için basılı tut (video diskten de silinir)',
    deleteHoldHint: 'Silmek için basılı tut',
    copyFile: 'Dosyayı Kopyala',
    copied: 'Kopyalandı ✓',
    saveRoot: 'İndirme Ana Klasörü',
    chooseFolder: 'Klasör Seç',
    orgPreset: 'Klasör Organizasyon Yapısı',
    orgPresetPlatformCreatorMonth: 'Platform / @hesap / YYYY-AA (önerilen)',
    orgPresetPlatformCreator: 'Platform / @hesap',
    orgPresetCollection: 'Koleksiyon / Platform / @hesap',
    orgPresetDatePlatform: 'YYYY-AA / Platform',
    exampleHandle: '@hesap',
    exampleMonth: 'YYYY-AA',
    exampleFile: '2026-12-05_baslik_id.mp4',
    quality: 'Video Kalitesi',
    qualityBest: 'En iyi (MP4)',
    quality1080: 'En çok 1080p',
    quality720: 'En çok 720p',
    cookies: 'Tarayıcı Çerezleri (Otomatik)',
    cookiesNone: 'Yok',
    cookiesWindowsHint:
      "Windows'ta Chrome, Edge ve Brave çerezleri okunamıyor. Bu tarayıcılarda girişli gönderiler için bir cookies.txt dışa aktarıp (ör. 'Get cookies.txt' eklentisiyle) aşağıdan seç.",
    cookiesFile: 'Çerez dosyası (cookies.txt) — yalnız girişle görülen gönderiler için',
    chooseFile: 'Dosya Seç',
    clear: 'Temizle',
    collections: 'Koleksiyonlar',
    newCollectionPlaceholder: 'Yeni koleksiyon adı...',
    rulesTitle: 'Otomatik Yönlendirme Kuralları',
    ruleMatchPlaceholder: '@kullanıcı veya platform (ör. naval, tiktok)',
    add: 'Ekle',
    autoPaste: 'Link yapıştırınca otomatik indir',
    minimizeToTray: 'Pencereyi kapatınca sistem tepsisinde (arka planda) çalışmaya devam et',
    notifyOnComplete: 'İndirme tamamlanınca masaüstü bildirimi göster',
    launchAtStartup: 'Bilgisayar açılışında otomatik başlat',
    language: 'Dil / Language',
    engineRow: 'İndirme motoru: yt-dlp {v} · ffmpeg: {ffmpeg}',
    engineUpdate: 'Motoru güncelle',
    installEngine: 'Motoru kur',
    notInstalled: 'kurulu değil',
    installedNoVersion: 'kurulu',
    ffmpegReady: 'hazır',
    ffmpegNotFound: 'bulunamadı',
    extensionGuideTitle: 'Tarayıcı eklentisi',
    extensionGuideBody:
      'X, TikTok ve Instagram sayfalarına tek tıklık "Kaydet" butonu ekler. Kurmak için: 1) Aşağıdan eklenti klasörünü aç. 2) Edge\'de edge://extensions, Chrome\'da chrome://extensions sayfasında Geliştirici modunu aç. 3) "Paketlenmemiş öğe yükle" ile bu klasörü seç. Klasör uygulama kapanınca da yerinde kalır; 1.2.0 veya öncesinden yüklediysen bir kez buradan yeniden yükle.',
    openExtensionFolder: 'Eklenti klasörünü aç',
    extensionFolderMissing: 'Eklenti klasörü bu kurulumda bulunamadı.',
    bridgeLine: 'Eklenti bağlantısı: 127.0.0.1:{port}',
    quickTrim: 'Hızlı kırpma (sn):',
    close: 'Kapat',
    saveClip: 'Klibi kaydet',
    trimming: 'Kırpılıyor…',
    trimError: 'Bitiş, başlangıçtan büyük olmalı.',
    transcript: 'Konuşma metni:'
  },
  en: {
    subtitle: 'Saves X · TikTok · Instagram videos into tidy folders',
    tabDownload: 'Download',
    tabLibrary: 'Library',
    tabSettings: 'Settings',
    downloadsFolder: 'Downloads folder',
    clipboardButton: 'Download copied links',
    clipboardTitle:
      'When on, X, TikTok and Instagram links you copy download automatically.',
    pastePlaceholder: 'Paste an X, TikTok or Instagram video link here',
    pasteHint: 'Downloads start as soon as you paste. You can paste several links, one per line.',
    formatTitle: 'Format',
    collectionTitle: 'Collection',
    downloadBtn: 'Download',
    submitBusy: 'Adding',
    submitDone: 'Added',
    submitError: 'Not added',
    errorNoLink:
      "That's not a link. Open the video, use Share › Copy link, and paste it here.",
    errorUnsupported:
      "This link isn't supported: {host}. VaultClip downloads X, TikTok and Instagram videos.",
    errorNotVideo:
      "This link doesn't point to a video. Copy the video's own link, not a profile, channel, playlist or home page.",
    enginePreparing:
      'Getting the download engine ready… This happens once and takes a few seconds. You can paste your link now.',
    engineInstallFailed:
      "Couldn't set up the download engine. Check your internet connection and try again.",
    tryAgain: 'Try again',
    offline: "You're offline. Downloads will work once you reconnect.",
    activeQueue: 'Downloads',
    clearDone: 'Clear finished',
    emptyQueueTitle: 'Download your first video',
    emptyQueueStep1: 'Copy a video link from X, TikTok or Instagram.',
    emptyQueueStep2: 'Paste it in the box above; the download starts by itself.',
    emptyQueueStep3: 'The video is filed by platform and account:',
    emptyQueueNote:
      'Tip: turn on "Download copied links" at the top, and links you copy download even while the window is closed.',
    statusQueued: 'Queued',
    statusFetchingInfo: 'Getting video info…',
    statusDownloading: 'Downloading {p}%',
    statusOrganizing: 'Filing into folder…',
    statusCompleted: 'Saved',
    statusDuplicate: 'Already in your library',
    statusFailed: "Couldn't download",
    play: 'Play',
    reveal: 'Show in folder',
    downloadAgain: 'Download again',
    retry: 'Retry',
    remove: 'Remove',
    details: 'Details',
    platTwitter: 'X',
    platInstagram: 'Instagram',
    platTiktok: 'TikTok',
    platYoutube: 'YouTube',
    platReddit: 'Reddit',
    platOther: 'Other',
    searchPlaceholder: 'Search title, @creator, #tag, or spoken transcript...',
    allPlatforms: 'All Platforms',
    allCollections: 'All Collections',
    allCreators: 'All Creators',
    emptyLibrary:
      'Your library is empty. Videos you download show up here, sorted by platform and account.',
    downloadVideoBtn: 'Download a video',
    noFilterResults: 'No videos match these filters.',
    clearFilters: 'Clear filters',
    copyFileTooltip: 'Copy file (to paste into a chat)',
    revealTooltip: 'Show in folder',
    openOriginalTooltip: 'Open original post',
    deleteHold: 'Hold to delete (also removes the file from disk)',
    deleteHoldHint: 'Hold to delete',
    copyFile: 'Copy File',
    copied: 'Copied ✓',
    saveRoot: 'Download Root Folder',
    chooseFolder: 'Choose Folder',
    orgPreset: 'Folder Organization Structure',
    orgPresetPlatformCreatorMonth: 'Platform / @account / YYYY-MM (recommended)',
    orgPresetPlatformCreator: 'Platform / @account',
    orgPresetCollection: 'Collection / Platform / @account',
    orgPresetDatePlatform: 'YYYY-MM / Platform',
    exampleHandle: '@account',
    exampleMonth: 'YYYY-MM',
    exampleFile: '2026-12-05_title_id.mp4',
    quality: 'Video Quality',
    qualityBest: 'Best (MP4)',
    quality1080: 'Up to 1080p',
    quality720: 'Up to 720p',
    cookies: 'Browser Cookies (Auto)',
    cookiesNone: 'None',
    cookiesWindowsHint:
      "On Windows, Chrome, Edge and Brave cookies can't be read. For logged-in posts from those browsers, export a cookies.txt (e.g. with a 'Get cookies.txt' extension) and choose it below.",
    cookiesFile: 'Cookies file (cookies.txt) — only for posts that need login',
    chooseFile: 'Choose File',
    clear: 'Clear',
    collections: 'Collections',
    newCollectionPlaceholder: 'New collection name...',
    rulesTitle: 'Auto-Routing Rules',
    ruleMatchPlaceholder: '@creator or platform (e.g. naval, tiktok)',
    add: 'Add',
    autoPaste: 'Auto-download immediately on paste',
    minimizeToTray: 'Keep running in system tray / menu bar when window is closed',
    notifyOnComplete: 'Show desktop notification when a download completes',
    launchAtStartup: 'Launch automatically at system startup',
    language: 'Language / Dil',
    engineRow: 'Download engine: yt-dlp {v} · ffmpeg: {ffmpeg}',
    engineUpdate: 'Update engine',
    installEngine: 'Install engine',
    notInstalled: 'not installed',
    installedNoVersion: 'installed',
    ffmpegReady: 'ready',
    ffmpegNotFound: 'not found',
    extensionGuideTitle: 'Browser extension',
    extensionGuideBody:
      'Adds a one-click "Save" button on X, TikTok and Instagram. To install: 1) Open the extension folder below. 2) Turn on Developer mode at edge://extensions (Edge) or chrome://extensions (Chrome). 3) Click "Load unpacked" and pick that folder. The folder stays in place when the app closes; if you loaded the extension from 1.2.0 or older, load it once more from here.',
    openExtensionFolder: 'Open extension folder',
    extensionFolderMissing: "The extension folder isn't included in this install.",
    bridgeLine: 'Extension link: 127.0.0.1:{port}',
    quickTrim: 'Quick trim (s):',
    close: 'Close',
    saveClip: 'Save clip',
    trimming: 'Trimming…',
    trimError: 'End must be after start.',
    transcript: 'Transcript:'
  }
};

type Strings = typeof STRINGS.tr;

const ACTIVE_JOB_STATUSES = new Set<DownloadJob['status']>([
  'queued',
  'fetching_info',
  'downloading',
  'organizing'
]);

const COOKIE_BROWSER_LABELS: Record<CookiesBrowser, string> = {
  none: '',
  chrome: 'Google Chrome',
  brave: 'Brave',
  edge: 'Microsoft Edge',
  safari: 'Safari',
  firefox: 'Firefox'
};
const cookieBrowsers = cookieBrowsersFor(window.vaultclip?.platform ?? '');

function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function platformLabel(p: Platform, t: Strings): string {
  if (p === 'twitter') return t.platTwitter;
  if (p === 'instagram') return t.platInstagram;
  if (p === 'tiktok') return t.platTiktok;
  if (p === 'youtube') return t.platYoutube;
  if (p === 'reddit') return t.platReddit;
  return t.platOther;
}

function jobStatusLabel(job: DownloadJob, t: Strings): string {
  switch (job.status) {
    case 'queued':
      return t.statusQueued;
    case 'fetching_info':
      return t.statusFetchingInfo;
    case 'downloading':
      return t.statusDownloading.replace('{p}', String(Math.round(job.progress)));
    case 'organizing':
      return t.statusOrganizing;
    case 'completed':
      return t.statusCompleted;
    case 'duplicate':
      return t.statusDuplicate;
    case 'failed':
      return t.statusFailed;
    default:
      return '';
  }
}

function inputErrorText(error: InputError, t: Strings): string {
  if (error.kind === 'unsupported') return t.errorUnsupported.replace('{host}', error.host);
  if (error.kind === 'not_video') return t.errorNotVideo;
  return t.errorNoLink;
}

function dirname(p: string): string {
  const idx = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return idx > 0 ? p.slice(0, idx) : p;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// Example path under the preset select, with the placeholders the preset names use (VC-067).
function presetPreview(
  preset: OrganizationPreset,
  root: string,
  sep: string,
  words: { handle: string; file: string }
): string {
  const base = root || '~/Videos/VaultClip';
  const { handle, file } = words;
  switch (preset) {
    case 'platform_creator':
      return `${base}${sep}X-Twitter${sep}${handle}${sep}${file}`;
    case 'collection_platform_creator':
      return `${base}${sep}Inspiration${sep}X-Twitter${sep}${handle}${sep}${file}`;
    case 'date_platform':
      return `${base}${sep}2026-12${sep}X-Twitter${sep}${file}`;
    case 'platform_creator_month':
    default:
      return `${base}${sep}X-Twitter${sep}${handle}${sep}2026-12${sep}${file}`;
  }
}

function BrandMark({ size }: { size: number }) {
  const rawId = useId();
  const gradientId = `vc-brand-${rawId.replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 256 256">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#ec4899" />
        </linearGradient>
      </defs>
      <rect x="8" y="8" width="240" height="240" rx="56" fill={`url(#${gradientId})`} />
      <path
        d="M64 58L128 152L192 58"
        fill="none"
        stroke="#fff"
        strokeWidth="36"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="68" y="194" width="120" height="24" rx="12" fill="#fff" />
    </svg>
  );
}

// Skeleton handoff: the shimmer keeps the 16:9 box while the thumbnail loads, then cross-fades out.
function ThumbImage({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    setState(img && img.complete && img.naturalWidth > 0 ? 'loaded' : 'loading');
  }, [src]);
  if (state === 'error') return <Video size={32} color="#64748b" />;
  return (
    <>
      <span className={`thumb-skeleton ${state === 'loaded' ? 'is-done' : ''}`} aria-hidden="true" />
      <img
        ref={imgRef}
        className={`lib-thumb-img ${state === 'loaded' ? 'is-loaded' : ''}`}
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setState('loaded')}
        onError={() => setState('error')}
      />
    </>
  );
}

const HOLD_MS = 900;

// Hold to confirm: a destructive action runs only after the button is held for HOLD_MS
// (mouse, touch, or Enter/Space). Releasing early cancels and shows a short hint.
function HoldToConfirmButton({
  onConfirm,
  label,
  hint,
  className,
  children
}: {
  onConfirm: () => void;
  label: string;
  hint: string;
  className: string;
  children: React.ReactNode;
}) {
  const [holding, setHolding] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const hintTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    },
    []
  );

  const start = () => {
    if (holdTimer.current) return;
    setShowHint(false);
    setHolding(true);
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      setHolding(false);
      onConfirm();
    }, HOLD_MS);
  };

  const cancel = () => {
    if (!holdTimer.current) return;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
    setShowHint(true);
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setShowHint(false), 1800);
  };

  const isActivationKey = (key: string) => key === 'Enter' || key === ' ';

  return (
    <span className="hold-wrap">
      <button
        type="button"
        className={`${className} hold-btn ${holding ? 'is-holding' : ''}`}
        aria-label={label}
        title={label}
        style={{ '--hold-ms': `${HOLD_MS}ms` } as React.CSSProperties}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          start();
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onKeyDown={(e) => {
          if (!isActivationKey(e.key)) return;
          e.preventDefault();
          if (!e.repeat) start();
        }}
        onKeyUp={(e) => {
          if (!isActivationKey(e.key)) return;
          e.preventDefault();
          cancel();
        }}
        onBlur={cancel}
      >
        <span className="hold-fill" aria-hidden="true" />
        <span className="hold-content">{children}</span>
      </button>
      {showHint && (
        <span className="hold-hint" role="status">
          {hint}
        </span>
      )}
    </span>
  );
}

type SubmitState = 'idle' | 'busy' | 'done' | 'error';

export default function App() {
  const [tab, setTab] = useState<Tab>('download');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);

  const [urlInput, setUrlInput] = useState('');
  const [inputError, setInputError] = useState<InputError | null>(null);
  const [submitState, setSubmitState] = useState<SubmitState>('idle');
  const submitResetTimer = useRef<number | null>(null);
  const [clipboardSwitchAnimated, setClipboardSwitchAnimated] = useState(false);

  // Tap pill glide: one accent pill slides under the active tab instead of each tab painting its own.
  const navRef = useRef<HTMLElement>(null);
  const [tabIndicator, setTabIndicator] = useState<{ x: number; w: number } | null>(null);
  const [tabIndicatorReady, setTabIndicatorReady] = useState(false);
  const settingsLoaded = settings !== null;
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('.tab-btn.active');
      if (!active) return;
      setTabIndicator({ x: active.offsetLeft, w: active.offsetWidth });
    };
    measure();
    const frame = window.requestAnimationFrame(() => setTabIndicatorReady(true));
    const observer = new ResizeObserver(measure);
    nav.querySelectorAll('.tab-btn').forEach((btn) => observer.observe(btn));
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [tab, settingsLoaded]);

  useEffect(
    () => () => {
      if (submitResetTimer.current) window.clearTimeout(submitResetTimer.current);
    },
    []
  );
  const [selectedCollection, setSelectedCollection] = useState('Inbox');
  const [selectedFormat, setSelectedFormat] = useState<DownloadFormat>('mp4');
  const [newCollection, setNewCollection] = useState('');
  const [ruleMatch, setRuleMatch] = useState('');
  const [ruleCollection, setRuleCollection] = useState('Inbox');

  const [search, setSearch] = useState('');
  const [filterPlatform, setFilterPlatform] = useState<'all' | Platform>('all');
  const [filterCollection, setFilterCollection] = useState('all');
  const [filterCreator, setFilterCreator] = useState('all');

  const [bridgePort, setBridgePort] = useState<number | null>(null);
  const [playingItem, setPlayingItem] = useState<LibraryItem | null>(null);
  const [mediaToken, setMediaToken] = useState<string | null>(null);
  const [trimStart, setTrimStart] = useState('0');
  const [trimEnd, setTrimEnd] = useState('10');
  const [trimming, setTrimming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  const isMac = window.vaultclip.platform === 'darwin';

  useEffect(() => {
    void Promise.all([
      window.vaultclip.getSettings(),
      window.vaultclip.getEngineStatus(),
      window.vaultclip.getJobs(),
      window.vaultclip.getLibrary(),
      window.vaultclip.getMediaToken()
    ]).then(([s, e, j, l, token]) => {
      setSettings(s);
      setSelectedCollection(s.defaultCollection || 'Inbox');
      setSelectedFormat(s.defaultFormat || 'mp4');
      setRuleCollection(s.collections[0] || 'Inbox');
      setEngine(e);
      setJobs(j);
      setLibrary(l);
      setMediaToken(token);
    });

    window.vaultclip.getBridgePort().then(setBridgePort);

    const unsubJobs = window.vaultclip.onJobsChanged(setJobs);
    const unsubLib = window.vaultclip.onLibraryChanged(setLibrary);
    return () => {
      unsubJobs();
      unsubLib();
    };
  }, []);

  const engineMissing = engine !== null && !engine.ytDlpInstalled;
  useEffect(() => {
    if (!engineMissing) return;
    const interval = setInterval(() => {
      void window.vaultclip
        .getEngineStatus()
        .then((status) => setEngine(status))
        .catch(() => {});
    }, 2000);
    return () => clearInterval(interval);
  }, [engineMissing]);

  // The first `yt-dlp --version` can take several seconds (VC-010); ask again until it is known.
  const versionPending = engine !== null && engine.ytDlpInstalled && !engine.ytDlpVersion?.trim();
  useEffect(() => {
    if (!versionPending) return;
    let tries = 0;
    const interval = setInterval(() => {
      tries += 1;
      if (tries > 20) {
        clearInterval(interval);
        return;
      }
      void window.vaultclip
        .getEngineStatus()
        .then((status) => setEngine(status))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(interval);
  }, [versionPending]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const lang = settings?.language || 'tr';
  const t = STRINGS[lang];

  const activeJobsCount = jobs.filter((job) => ACTIVE_JOB_STATUSES.has(job.status)).length;
  const hasFinishedJobs = jobs.some((job) => !ACTIVE_JOB_STATUSES.has(job.status));

  const creators = useMemo(() => {
    const set = new Set<string>();
    library.forEach((item) => set.add(item.creatorHandle));
    return Array.from(set).sort();
  }, [library]);

  const filteredLibrary = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    return library.filter((item) => {
      if (filterPlatform !== 'all' && item.platform !== filterPlatform) return false;
      if (filterCollection !== 'all' && item.collection !== filterCollection) return false;
      if (filterCreator !== 'all' && item.creatorHandle !== filterCreator) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.creatorHandle.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.collection.toLowerCase().includes(q) ||
        (item.transcript || '').toLowerCase().includes(q) ||
        (item.tags || []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [library, search, filterPlatform, filterCollection, filterCreator]);

  const buildMediaUrl = (id: string): string => {
    const port = bridgePort ?? settings?.bridgePort ?? 47821;
    return `http://127.0.0.1:${port}/media?id=${encodeURIComponent(id)}&token=${encodeURIComponent(mediaToken || '')}`;
  };

  const buildThumbUrl = (item: LibraryItem): string | null => {
    if (item.thumbnailPath && mediaToken) {
      const port = bridgePort ?? settings?.bridgePort ?? 47821;
      return `http://127.0.0.1:${port}/thumb?id=${encodeURIComponent(item.id)}&token=${encodeURIComponent(mediaToken)}`;
    }
    return item.thumbnailUrl;
  };

  const triggerDownloadMany = async (rawText: string) => {
    if (!rawText.trim()) return;
    if (submitResetTimer.current) window.clearTimeout(submitResetTimer.current);
    setSubmitState('busy');
    const busySince = Date.now();
    const { checks } = checkLinks(rawText);
    const okLinks = checks.filter((check) => check.status === 'ok');
    for (const check of okLinks) {
      await window.vaultclip.enqueue({
        url: check.url,
        collection: selectedCollection,
        format: selectedFormat,
        source: 'app'
      });
    }

    const unsupported = checks.find((check) => check.status === 'unsupported_site');
    const notVideo = checks.find((check) => check.status === 'not_a_video');
    if (unsupported) {
      setInputError({ kind: 'unsupported', host: hostOf(unsupported.url) });
    } else if (notVideo) {
      setInputError({ kind: 'not_video' });
    } else if (checks.length === 0 && rawText.trim() !== '') {
      setInputError({ kind: 'no_links' });
    } else {
      setInputError(null);
    }

    if (okLinks.length > 0) setUrlInput('');

    // Button to progress: keep the spinner visible briefly, then show the result, then go back.
    const minBusyMs = 350;
    const elapsed = Date.now() - busySince;
    if (elapsed < minBusyMs) await new Promise((resolve) => window.setTimeout(resolve, minBusyMs - elapsed));
    setSubmitState(okLinks.length > 0 ? 'done' : 'error');
    submitResetTimer.current = window.setTimeout(() => setSubmitState('idle'), 1400);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    const { checks, hasNonLinkText } = checkLinks(pasted);
    if (settings?.autoDownloadOnPaste && (checks.length > 0 || hasNonLinkText)) {
      e.preventDefault();
      // Hatalı yapıştırmada metin kutuda görünür kalsın diye önce yazıyoruz.
      setUrlInput(pasted);
      void triggerDownloadMany(pasted);
    }
  };

  const updateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await window.vaultclip.updateSettings(patch);
    setSettings(updated);
  };

  const handleInstallEngine = async () => {
    if (engine) setEngine({ ...engine, installing: true });
    try {
      const next = await window.vaultclip.installEngine();
      setEngine(next);
    } catch {
      const next = await window.vaultclip.getEngineStatus();
      setEngine(next);
    }
  };

  const openPlayer = (item: LibraryItem) => {
    setPlayingItem(item);
    setTrimStart('0');
    setTrimEnd(String(item.duration && item.duration > 1 ? Math.min(item.duration, 15) : 10));
  };

  const handleCopyFile = async (item: LibraryItem) => {
    try {
      await window.vaultclip.copyFileToClipboard(item.filePath);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTrim = async () => {
    if (!playingItem) return;
    const s = Number(trimStart);
    const e = Number(trimEnd);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
      alert(t.trimError);
      return;
    }
    setTrimming(true);
    try {
      const trimmed = await window.vaultclip.trimLibraryItem(playingItem.id, s, e);
      setPlayingItem(trimmed);
    } catch (err) {
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setTrimming(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setFilterPlatform('all');
    setFilterCollection('all');
    setFilterCreator('all');
  };

  if (!settings) {
    return (
      <div className="boot-screen">
        <BrandMark size={48} />
      </div>
    );
  }

  const sep = settings.downloadRoot.includes('\\') ? '\\' : '/';
  const formatFolderPath = (p: string): string => {
    const rawRoot = settings.downloadRoot;
    const root = rawRoot.replace(/[\\/]+$/, '');
    let out = p;
    if (root && out.startsWith(root)) {
      const rootName = root.split(/[\\/]/).filter(Boolean).pop() || 'VaultClip';
      out = rootName + out.slice(root.length);
    }
    return out.replace(/[\\/]+/g, ' › ');
  };

  const engineInstallFailed = Boolean(
    engine && !engine.ytDlpInstalled && engine.lastInstallError && !engine.installing
  );
  const enginePreparing = Boolean(engine && !engine.ytDlpInstalled && !engineInstallFailed);
  const engineVersion = engine?.ytDlpInstalled
    ? engine.ytDlpVersion?.trim()
      ? `v${engine.ytDlpVersion.trim()}`
      : t.installedNoVersion
    : t.notInstalled;
  const engineRowText = t.engineRow
    .replace('{v}', engineVersion)
    .replace('{ffmpeg}', engine?.ffmpegInstalled ? t.ffmpegReady : t.ffmpegNotFound);

  return (
    <div className={`app-shell${isMac ? ' is-mac' : ''}`}>
      <header className="topbar">
        <div className="topbar-brand">
          <div className="brand-icon">
            <BrandMark size={30} />
          </div>
          <div>
            <div className="brand-title">VaultClip</div>
            <div className="brand-sub">{t.subtitle}</div>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className={`toggle-pill ${settings.autoWatchClipboard ? 'on' : ''}`}
            role="switch"
            aria-checked={settings.autoWatchClipboard}
            onClick={() => {
              setClipboardSwitchAnimated(true);
              void updateSettings({ autoWatchClipboard: !settings.autoWatchClipboard });
            }}
            title={t.clipboardTitle}
          >
            <span className="mini-switch" aria-hidden="true">
              <span
                key={settings.autoWatchClipboard ? 'on' : 'off'}
                className={`mini-knob ${clipboardSwitchAnimated ? 'animate' : ''}`}
              />
            </span>
            <Clipboard size={13} />
            {t.clipboardButton}
          </button>

          <button className="btn btn-sm" onClick={() => void window.vaultclip.openFolder(settings.downloadRoot)}>
            <FolderOpen size={14} />
            {t.downloadsFolder}
          </button>
        </div>
      </header>

      <nav className={`nav-tabs ${tabIndicator ? 'has-indicator' : ''}`} ref={navRef}>
        <span
          className={`tab-indicator ${tabIndicatorReady ? 'is-ready' : ''}`}
          aria-hidden="true"
          style={
            tabIndicator
              ? { transform: `translateX(${tabIndicator.x}px) scaleX(${tabIndicator.w / 100})`, opacity: 1 }
              : { opacity: 0 }
          }
        />
        <button className={`tab-btn ${tab === 'download' ? 'active' : ''}`} onClick={() => setTab('download')}>
          <Download size={15} />
          {t.tabDownload}
          {activeJobsCount > 0 && <span className="badge-count">{activeJobsCount}</span>}
        </button>
        <button className={`tab-btn ${tab === 'library' ? 'active' : ''}`} onClick={() => setTab('library')}>
          <Library size={15} />
          {t.tabLibrary}
          <span className="badge-count">{library.length}</span>
        </button>
        <button className={`tab-btn ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <SettingsIcon size={15} />
          {t.tabSettings}
        </button>
      </nav>

      <main className="main-content">
        {!isOnline && (
          <div className="banner banner-warn">
            <div className="banner-text">{t.offline}</div>
          </div>
        )}

        {engineInstallFailed && (
          <div className="banner banner-error">
            <div className="banner-text">{t.engineInstallFailed}</div>
            <button className="btn btn-sm btn-primary" onClick={() => void handleInstallEngine()}>
              {t.tryAgain}
            </button>
          </div>
        )}

        {enginePreparing && (
          <div className="banner">
            <div className="banner-text" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Loader2 size={16} className="spin" />
              <span>{t.enginePreparing}</span>
            </div>
          </div>
        )}

        {tab === 'download' && (
          <>
            <div className="card">
              <form
                className="paste-box"
                onSubmit={(e) => {
                  e.preventDefault();
                  void triggerDownloadMany(urlInput);
                }}
              >
                <textarea
                  className="input textarea-url"
                  rows={1}
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void triggerDownloadMany(urlInput);
                    }
                  }}
                  placeholder={t.pastePlaceholder}
                />
                <select
                  className="select"
                  value={selectedFormat}
                  onChange={(e) => setSelectedFormat(e.target.value as DownloadFormat)}
                  title={t.formatTitle}
                >
                  <option value="mp4">MP4</option>
                  <option value="mp3">MP3</option>
                  <option value="gif">GIF</option>
                </select>
                <select
                  className="select"
                  value={selectedCollection}
                  onChange={(e) => setSelectedCollection(e.target.value)}
                  title={t.collectionTitle}
                >
                  {settings.collections.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
                <button
                  className={`btn btn-primary submit-btn is-${submitState}`}
                  type="submit"
                  data-state={submitState}
                  disabled={submitState === 'busy' || (submitState === 'idle' && !urlInput.trim())}
                >
                  <span className="submit-icon" key={`i-${submitState}`} aria-hidden="true">
                    {submitState === 'busy' ? (
                      <Loader2 size={15} className="spin" />
                    ) : submitState === 'done' ? (
                      <CheckCircle2 size={15} />
                    ) : submitState === 'error' ? (
                      <AlertCircle size={15} />
                    ) : (
                      <Download size={15} />
                    )}
                  </span>
                  <span className="submit-label" key={`l-${submitState}`}>
                    {submitState === 'busy'
                      ? t.submitBusy
                      : submitState === 'done'
                        ? t.submitDone
                        : submitState === 'error'
                          ? t.submitError
                          : t.downloadBtn}
                  </span>
                </button>
                <span className="sr-only" role="status">
                  {submitState === 'busy'
                    ? t.submitBusy
                    : submitState === 'done'
                      ? t.submitDone
                      : submitState === 'error'
                        ? t.submitError
                        : ''}
                </span>
              </form>
              {inputError ? (
                <div className="input-error" role="alert">
                  {inputErrorText(inputError, t)}
                </div>
              ) : (
                <div className="paste-hint">{t.pasteHint}</div>
              )}
            </div>

            <div className="card">
              <div className="section-header">
                <div className="section-title">{t.activeQueue}</div>
                {hasFinishedJobs && (
                  <button className="btn btn-sm" onClick={() => void window.vaultclip.clearFinishedJobs()}>
                    {t.clearDone}
                  </button>
                )}
              </div>

              {jobs.length === 0 ? (
                <div className="empty-steps">
                  <div className="empty-steps-title">{t.emptyQueueTitle}</div>
                  <ol>
                    <li>{t.emptyQueueStep1}</li>
                    <li>{t.emptyQueueStep2}</li>
                    <li>
                      {t.emptyQueueStep3}
                      <div className="lib-path">
                        {formatFolderPath(
                          settings.downloadRoot + sep + 'TikTok' + sep + t.exampleHandle + sep + t.exampleMonth
                        )}
                      </div>
                    </li>
                  </ol>
                  <div className="hint">{t.emptyQueueNote}</div>
                </div>
              ) : (
                <div className="job-list">
                  {jobs.map((job) => {
                    const isActiveJob = ACTIVE_JOB_STATUSES.has(job.status);
                    const isIndeterminate =
                      job.status === 'queued' || job.status === 'fetching_info';
                    return (
                      <div className="job-row" key={job.id} data-status={job.status}>
                        <div className="job-top">
                          <div className="job-meta">
                            <span className={`platform-tag platform-${job.platform}`}>
                              {platformLabel(job.platform, t)}
                            </span>
                            <span className="thumb-pill">{job.format}</span>
                            {job.title ? (
                              <span className="job-title">
                                {job.creatorHandle ? `${atHandle(job.creatorHandle)} — ` : ''}
                                {job.title}
                              </span>
                            ) : (
                              <span className="job-url">{job.url}</span>
                            )}
                          </div>
                          <div className="job-status">
                            {job.status === 'completed' && <CheckCircle2 size={14} color="#22c55e" />}
                            {job.status === 'failed' && <AlertCircle size={14} color="#ef4444" />}
                            {job.status === 'duplicate' && <Info size={14} color="#60a5fa" />}
                            <span>{jobStatusLabel(job, t)}</span>
                          </div>
                        </div>

                        {isActiveJob && (
                          <div className="progress-track">
                            {isIndeterminate ? (
                              <div className="progress-fill indeterminate" />
                            ) : (
                              <div className="progress-fill" style={{ width: `${job.progress}%` }} />
                            )}
                          </div>
                        )}

                        {job.status === 'completed' && job.filePath && (
                          <>
                            <div className="job-path" title={job.filePath}>
                              {formatFolderPath(dirname(job.filePath))}
                            </div>
                            <div className="job-actions">
                              <button
                                className="btn btn-sm"
                                onClick={() => void window.vaultclip.openFile(job.filePath!)}
                              >
                                <Play size={13} />
                                {t.play}
                              </button>
                              <button
                                className="btn btn-sm"
                                onClick={() => void window.vaultclip.revealFile(job.filePath!)}
                              >
                                <FolderOpen size={13} />
                                {t.reveal}
                              </button>
                            </div>
                          </>
                        )}

                        {job.status === 'duplicate' && (
                          <>
                            {job.filePath && (
                              <div className="job-path" title={job.filePath}>
                                {formatFolderPath(dirname(job.filePath))}
                              </div>
                            )}
                            <div className="job-actions">
                              {job.filePath && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() => void window.vaultclip.revealFile(job.filePath!)}
                                >
                                  <FolderOpen size={13} />
                                  {t.reveal}
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() =>
                                  void window.vaultclip.enqueue({
                                    url: job.url,
                                    collection: job.collection,
                                    format: job.format,
                                    source: 'app',
                                    force: true
                                  })
                                }
                              >
                                <Download size={13} />
                                {t.downloadAgain}
                              </button>
                            </div>
                          </>
                        )}

                        {job.status === 'failed' && (
                          <>
                            {(job.errorCode || job.error) && (
                              <div className="job-error">{isJobErrorCode(job.errorCode) ? errorText(job.errorCode, lang) : job.error}</div>
                            )}
                            <div className="job-actions">
                              {canRetryJob(job.errorCode) && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() => void window.vaultclip.retryJob(job.id)}
                                >
                                  <RotateCcw size={13} />
                                  {t.retry}
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() => void window.vaultclip.removeJob(job.id)}
                              >
                                <Trash2 size={13} />
                                {t.remove}
                              </button>
                            </div>
                            {job.errorDetail && (
                              <details className="job-detail">
                                <summary>{t.details}</summary>
                                <pre>{job.errorDetail}</pre>
                              </details>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'library' && (
          <>
            <div className="filter-bar">
              <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                <Search
                  size={14}
                  style={{ position: 'absolute', left: 11, top: 12, color: 'var(--muted)' }}
                />
                <input
                  className="input"
                  style={{ width: '100%', paddingLeft: 32 }}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                />
              </div>

              <select
                className="select"
                value={filterPlatform}
                onChange={(e) => setFilterPlatform(e.target.value as 'all' | Platform)}
              >
                <option value="all">{t.allPlatforms}</option>
                <option value="twitter">{platformLabel('twitter', t)}</option>
                <option value="instagram">{platformLabel('instagram', t)}</option>
                <option value="tiktok">{platformLabel('tiktok', t)}</option>
                <option value="youtube">{platformLabel('youtube', t)}</option>
                <option value="reddit">{platformLabel('reddit', t)}</option>
                <option value="other">{platformLabel('other', t)}</option>
              </select>

              <select
                className="select"
                value={filterCollection}
                onChange={(e) => setFilterCollection(e.target.value)}
              >
                <option value="all">{t.allCollections}</option>
                {settings.collections.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                className="select"
                value={filterCreator}
                onChange={(e) => setFilterCreator(e.target.value)}
              >
                <option value="all">{t.allCreators}</option>
                {creators.map((cr) => (
                  <option key={cr} value={cr}>
                    {cr}
                  </option>
                ))}
              </select>
            </div>

            {library.length === 0 ? (
              <div className="card empty-steps">
                <div className="empty-steps-text">{t.emptyLibrary}</div>
                <div style={{ marginTop: 10 }}>
                  <button className="btn btn-primary" onClick={() => setTab('download')}>
                    <Download size={14} />
                    {t.downloadVideoBtn}
                  </button>
                </div>
              </div>
            ) : filteredLibrary.length === 0 ? (
              <div className="card empty-steps">
                <div className="empty-steps-text">{t.noFilterResults}</div>
                <div style={{ marginTop: 10 }}>
                  <button className="btn" onClick={clearFilters}>
                    {t.clearFilters}
                  </button>
                </div>
              </div>
            ) : (
              <div className="library-grid">
                {filteredLibrary.map((item) => {
                  const thumbSrc = buildThumbUrl(item);
                  return (
                    <div className="lib-card" key={item.id}>
                      <div className="lib-thumb-wrap" onClick={() => openPlayer(item)}>
                        {thumbSrc ? (
                          <ThumbImage src={thumbSrc} alt={item.title} />
                        ) : (
                          <Video size={32} color="#64748b" />
                        )}
                        <div className="lib-thumb-overlay">
                          <div className="play-circle">
                            <Play size={18} fill="#fff" />
                          </div>
                        </div>
                        <div className="thumb-badges">
                          <span className="thumb-pill">{item.format || 'mp4'}</span>
                          {item.duration ? <span className="thumb-pill">{formatDuration(item.duration)}</span> : null}
                        </div>
                      </div>

                      <div className="lib-card-head">
                        <span className={`platform-tag platform-${item.platform}`}>
                          {platformLabel(item.platform, t)}
                        </span>
                        <span className="lib-creator">{item.creatorHandle}</span>
                      </div>

                      <div className="lib-title" title={item.title}>
                        {item.title}
                      </div>

                      {item.tags && item.tags.length > 0 && (
                        <div className="tag-row">
                          {item.tags.slice(0, 5).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className="tag-chip"
                              onClick={() => setSearch(tag)}
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="lib-path" title={item.filePath}>
                        {formatFolderPath(item.filePath)}
                      </div>

                      <div className="lib-footer">
                        <div className="lib-footer-meta">
                          <span className="hint lib-size">{formatBytes(item.fileSize)}</span>
                          <select
                            className="select lib-collection-select"
                            style={{ padding: '3px 6px', fontSize: 11 }}
                            title={item.collection}
                            value={item.collection}
                            onChange={(e) =>
                              void window.vaultclip.updateLibraryItem(item.id, { collection: e.target.value })
                            }
                          >
                            {settings.collections.map((col) => (
                              <option key={col} value={col}>
                                {col}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="lib-footer-actions">
                          <button
                            className="btn btn-sm"
                            onClick={() => void handleCopyFile(item)}
                            title={t.copyFileTooltip}
                          >
                            <Copy size={13} />
                            {copiedId === item.id ? '✓' : ''}
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => void window.vaultclip.revealFile(item.filePath)}
                            title={t.revealTooltip}
                          >
                            <FolderOpen size={13} />
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => void window.vaultclip.openExternal(item.url)}
                            title={t.openOriginalTooltip}
                          >
                            <ExternalLink size={13} />
                          </button>
                          <HoldToConfirmButton
                            className="btn btn-sm btn-danger"
                            label={t.deleteHold}
                            hint={t.deleteHoldHint}
                            onConfirm={() => void window.vaultclip.removeLibraryItem(item.id, true)}
                          >
                            <Trash2 size={13} />
                          </HoldToConfirmButton>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'settings' && (
          <div className="settings-grid">
            <div className="card">
              <div className="section-title" style={{ marginBottom: 14 }}>
                {t.saveRoot}
              </div>
              <div className="field">
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="input input-grow" value={settings.downloadRoot} readOnly />
                  <button
                    className="btn"
                    onClick={async () => {
                      const picked = await window.vaultclip.selectFolder();
                      if (picked) await updateSettings({ downloadRoot: picked });
                    }}
                  >
                    {t.chooseFolder}
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="field-label">{t.orgPreset}</label>
                <select
                  className="select"
                  value={settings.organizationPreset}
                  onChange={(e) =>
                    void updateSettings({ organizationPreset: e.target.value as OrganizationPreset })
                  }
                >
                  <option value="platform_creator_month">{t.orgPresetPlatformCreatorMonth}</option>
                  <option value="platform_creator">{t.orgPresetPlatformCreator}</option>
                  <option value="collection_platform_creator">{t.orgPresetCollection}</option>
                  <option value="date_platform">{t.orgPresetDatePlatform}</option>
                </select>
                <div className="lib-path preset-preview" style={{ marginTop: 6 }}>
                  {presetPreview(settings.organizationPreset, settings.downloadRoot, sep, {
                    handle: t.exampleHandle,
                    file: t.exampleFile
                  })}
                </div>
              </div>

              <div className="field">
                <label className="field-label">{t.quality}</label>
                <select
                  className="select"
                  value={settings.quality}
                  onChange={(e) => void updateSettings({ quality: e.target.value as VideoQuality })}
                >
                  <option value="best">{t.qualityBest}</option>
                  <option value="1080p">{t.quality1080}</option>
                  <option value="720p">{t.quality720}</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">{t.cookies}</label>
                <select
                  className="select"
                  value={cookieBrowsers.includes(settings.cookiesBrowser) ? settings.cookiesBrowser : 'none'}
                  onChange={(e) => void updateSettings({ cookiesBrowser: e.target.value as CookiesBrowser })}
                >
                  {cookieBrowsers.map((b) => (
                    <option key={b} value={b}>
                      {b === 'none' ? t.cookiesNone : COOKIE_BROWSER_LABELS[b]}
                    </option>
                  ))}
                </select>
                {window.vaultclip.platform === 'win32' && <div className="hint">{t.cookiesWindowsHint}</div>}
              </div>

              <div className="field">
                <label className="field-label">{t.cookiesFile}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input input-grow"
                    value={settings.cookiesFilePath || ''}
                    placeholder="cookies.txt..."
                    readOnly
                  />
                  <button
                    className="btn"
                    onClick={async () => {
                      const picked = await window.vaultclip.selectCookiesFile();
                      if (picked) await updateSettings({ cookiesFilePath: picked });
                    }}
                  >
                    {t.chooseFile}
                  </button>
                  {settings.cookiesFilePath && (
                    <button className="btn" onClick={() => void updateSettings({ cookiesFilePath: '' })}>
                      {t.clear}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="section-title" style={{ marginBottom: 14 }}>
                {t.collections} & {t.rulesTitle}
              </div>

              <div className="field">
                <label className="field-label">{t.collections}</label>
                <div className="collection-chips">
                  {settings.collections.map((c) => (
                    <span key={c} className="toggle-pill on collection-chip" title={c}>
                      <span className="collection-chip-text">{c}</span>
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input input-grow"
                    value={newCollection}
                    onChange={(e) => setNewCollection(e.target.value)}
                    maxLength={60}
                    placeholder={t.newCollectionPlaceholder}
                  />
                  <button
                    className="btn"
                    onClick={() => {
                      const trimmed = newCollection.trim();
                      if (!trimmed || settings.collections.includes(trimmed)) return;
                      void updateSettings({ collections: [...settings.collections, trimmed] });
                      setNewCollection('');
                    }}
                  >
                    <Plus size={14} />
                    {t.add}
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="field-label">{t.rulesTitle}</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                  {(settings.rules || []).map((r) => (
                    <div className="rule-row" key={r.id}>
                      <span className="rule-text" title={`${r.match} → ${r.collection}`}>
                        <strong>{r.match}</strong> → {r.collection}
                      </span>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          void updateSettings({
                            rules: (settings.rules || []).filter((x) => x.id !== r.id)
                          })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
                {/* VC-066: wraps instead of pushing the select and Add out of the card (long collection names). */}
                <div className="rule-add-row">
                  <input
                    className="input rule-add-match"
                    value={ruleMatch}
                    onChange={(e) => setRuleMatch(e.target.value)}
                    maxLength={100}
                    placeholder={t.ruleMatchPlaceholder}
                  />
                  <select
                    className="select rule-add-select"
                    value={ruleCollection}
                    title={ruleCollection}
                    onChange={(e) => setRuleCollection(e.target.value)}
                  >
                    {settings.collections.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn"
                    onClick={() => {
                      const m = ruleMatch.trim();
                      if (!m) return;
                      const next = [
                        ...(settings.rules || []),
                        { id: String(Date.now()), match: m, collection: ruleCollection }
                      ];
                      void updateSettings({ rules: next });
                      setRuleMatch('');
                    }}
                  >
                    <Plus size={14} />
                    {t.add}
                  </button>
                </div>
              </div>

              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={settings.autoDownloadOnPaste}
                    onChange={(e) => void updateSettings({ autoDownloadOnPaste: e.target.checked })}
                  />
                  {t.autoPaste}
                </label>
              </div>

              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={settings.minimizeToTray}
                    onChange={(e) => void updateSettings({ minimizeToTray: e.target.checked })}
                  />
                  {t.minimizeToTray}
                </label>
              </div>

              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={settings.notifyOnComplete}
                    onChange={(e) => void updateSettings({ notifyOnComplete: e.target.checked })}
                  />
                  {t.notifyOnComplete}
                </label>
              </div>

              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={settings.launchAtStartup}
                    onChange={(e) => void updateSettings({ launchAtStartup: e.target.checked })}
                  />
                  {t.launchAtStartup}
                </label>
              </div>

              <div className="field">
                <label className="field-label">{t.language}</label>
                <select
                  className="select"
                  value={settings.language}
                  onChange={(e) => void updateSettings({ language: e.target.value as 'tr' | 'en' })}
                >
                  <option value="tr">Türkçe</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="hint">{engineRowText}</div>
                  <button
                    className="btn btn-sm"
                    disabled={engine?.installing}
                    onClick={() => void handleInstallEngine()}
                  >
                    <RefreshCw size={13} />
                    {engine?.ytDlpInstalled ? t.engineUpdate : t.installEngine}
                  </button>
                </div>
              </div>

              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div className="field-label">{t.extensionGuideTitle}</div>
                <div className="hint">{t.extensionGuideBody}</div>
                <button
                  className="btn btn-sm"
                  style={{ marginTop: 8, alignSelf: 'flex-start' }}
                  onClick={async () => {
                    const folder = await window.vaultclip.openExtensionFolder();
                    if (!folder) alert(t.extensionFolderMissing);
                  }}
                >
                  <FolderOpen size={13} />
                  {t.openExtensionFolder}
                </button>
                <div className="lib-path" style={{ marginTop: 6 }}>
                  {t.bridgeLine.replace('{port}', String(bridgePort ?? settings.bridgePort))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {playingItem && (
        <div className="modal-backdrop" onClick={() => setPlayingItem(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div>
                <div className="section-title">{playingItem.creatorHandle}</div>
                <div className="hint">{playingItem.title}</div>
              </div>
              <button
                className="btn btn-sm"
                aria-label={t.close}
                title={t.close}
                onClick={() => setPlayingItem(null)}
              >
                <X size={15} />
              </button>
            </div>

            {playingItem.format === 'mp3' ? (
              <audio
                className="modal-media"
                controls
                autoPlay
                src={buildMediaUrl(playingItem.id)}
              />
            ) : playingItem.format === 'gif' ? (
              <img
                className="modal-media"
                style={{ objectFit: 'contain' }}
                src={buildMediaUrl(playingItem.id)}
                alt={playingItem.title}
              />
            ) : (
              <video
                className="modal-media"
                controls
                autoPlay
                src={buildMediaUrl(playingItem.id)}
              />
            )}

            {playingItem.format !== 'gif' && (
              <div className="trim-bar">
                <Scissors size={14} color="#a5b4fc" />
                <span className="hint">{t.quickTrim}</span>
                <input
                  className="input"
                  style={{ width: 72, padding: '5px 8px' }}
                  type="number"
                  min={0}
                  value={trimStart}
                  onChange={(e) => setTrimStart(e.target.value)}
                />
                <span className="hint">→</span>
                <input
                  className="input"
                  style={{ width: 72, padding: '5px 8px' }}
                  type="number"
                  min={1}
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(e.target.value)}
                />
                <button className="btn btn-sm btn-primary" disabled={trimming} onClick={() => void handleTrim()}>
                  {trimming ? t.trimming : t.saveClip}
                </button>
              </div>
            )}

            {playingItem.transcript && (
              <div className="transcript-box">
                <strong>{t.transcript}</strong> {playingItem.transcript}
              </div>
            )}

            <div className="lib-footer">
              <span className="hint">
                {playingItem.fileName} · {formatBytes(playingItem.fileSize)}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm" onClick={() => void handleCopyFile(playingItem)}>
                  <Copy size={13} />
                  {copiedId === playingItem.id ? t.copied : t.copyFile}
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => void window.vaultclip.revealFile(playingItem.filePath)}
                >
                  <FolderOpen size={13} />
                  {t.reveal}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Library,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Settings as SettingsIcon,
  Sparkles,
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

type Tab = 'download' | 'library' | 'settings';

const STRINGS = {
  tr: {
    subtitle: 'X · Instagram · TikTok · YouTube · Reddit — Organize Video İndirici',
    tabDownload: 'İndir & Kuyruk',
    tabLibrary: 'Organize Kütüphane',
    tabSettings: 'Ayarlar & Kurallar',
    clipboardOn: 'Pano Takibi: AÇIK',
    clipboardOff: 'Pano Takibi: KAPALI',
    engineMissing: 'İndirme motoru (yt-dlp) henüz kurulu değil. Tek tıkla kurup hemen indirmeye başlayabilirsin.',
    installEngine: 'Motoru Kur (yt-dlp)',
    installing: 'Kuruluyor...',
    pastePlaceholder: 'Bir veya birden fazla X, Instagram, TikTok, YouTube Shorts veya Reddit linki yapıştır...',
    downloadBtn: 'İndir',
    activeQueue: 'İndirme Kuyruğu',
    clearDone: 'Tamamlananları Temizle',
    emptyQueue: 'Henüz aktif indirme yok. Yukarıya link yapıştır veya Cmd/Ctrl+Shift+V kullan.',
    searchPlaceholder: 'Başlık, @kullanıcı, #etiket veya video içi konuşma ara...',
    allPlatforms: 'Tüm Platformlar',
    allCollections: 'Tüm Koleksiyonlar',
    allCreators: 'Tüm Üreticiler',
    emptyLibrary: 'Kütüphanede henüz video yok.',
    reveal: 'Klasörde Göster',
    copyFile: 'Dosyayı Kopyala',
    copied: 'Kopyalandı ✓',
    openFolder: 'Ana Klasörü Aç',
    saveRoot: 'İndirme Ana Klasörü',
    chooseFolder: 'Klasör Seç',
    orgPreset: 'Klasör Organizasyon Yapısı',
    quality: 'Video Kalitesi',
    cookies: 'Tarayıcı Çerezleri (Otomatik)',
    cookiesFile: 'Netscape cookies.txt (Windows Chrome için önerilen)',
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
    extensionGuideTitle: 'Tarayıcı Eklentisi & Global Kısayol',
    extensionGuideBody:
      'X, Instagram, TikTok, YouTube ve Reddit üzerinde "Save" butonu için extension/ klasörünü chrome://extensions üzerinden yükle. Herhangi bir yerden Cmd/Ctrl+Shift+V ile panodaki linki anında indirebilirsin.'
  },
  en: {
    subtitle: 'X · Instagram · TikTok · YouTube · Reddit — Organized Video Downloader',
    tabDownload: 'Download & Queue',
    tabLibrary: 'Organized Library',
    tabSettings: 'Settings & Rules',
    clipboardOn: 'Clipboard Watch: ON',
    clipboardOff: 'Clipboard Watch: OFF',
    engineMissing: 'Download engine (yt-dlp) is not installed yet. Install it in one click to start downloading.',
    installEngine: 'Install Engine (yt-dlp)',
    installing: 'Installing...',
    pastePlaceholder: 'Paste one or multiple X, Instagram, TikTok, YouTube Shorts, or Reddit URLs...',
    downloadBtn: 'Download',
    activeQueue: 'Download Queue',
    clearDone: 'Clear Finished',
    emptyQueue: 'No downloads yet. Paste a link above or press Cmd/Ctrl+Shift+V.',
    searchPlaceholder: 'Search title, @creator, #tag, or spoken transcript...',
    allPlatforms: 'All Platforms',
    allCollections: 'All Collections',
    allCreators: 'All Creators',
    emptyLibrary: 'No videos in your library yet.',
    reveal: 'Show in Folder',
    copyFile: 'Copy File',
    copied: 'Copied ✓',
    openFolder: 'Open Root Folder',
    saveRoot: 'Download Root Folder',
    chooseFolder: 'Choose Folder',
    orgPreset: 'Folder Organization Structure',
    quality: 'Video Quality',
    cookies: 'Browser Cookies (Auto)',
    cookiesFile: 'Netscape cookies.txt (Recommended on Windows Chrome)',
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
    extensionGuideTitle: 'Browser Extension & Global Shortcut',
    extensionGuideBody:
      'Load extension/ in chrome://extensions for 1-click Save buttons on X, Instagram, TikTok, YouTube & Reddit. Press Cmd/Ctrl+Shift+V anywhere to download the link in your clipboard.'
  }
} as const;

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

function platformLabel(p: Platform): string {
  if (p === 'twitter') return 'X / Twitter';
  if (p === 'instagram') return 'Instagram';
  if (p === 'tiktok') return 'TikTok';
  if (p === 'youtube') return 'YouTube';
  if (p === 'reddit') return 'Reddit';
  return 'Other';
}

function presetPreview(preset: OrganizationPreset, root: string): string {
  const base = root || '~/Videos/VaultClip';
  switch (preset) {
    case 'platform_creator':
      return `${base}/X-Twitter/@creator/2026-12-05_title_id.mp4`;
    case 'collection_platform_creator':
      return `${base}/Inspiration/X-Twitter/@creator/2026-12-05_title_id.mp4`;
    case 'date_platform':
      return `${base}/2026-12/X-Twitter/2026-12-05_title_id.mp4`;
    case 'platform_creator_month':
    default:
      return `${base}/X-Twitter/@creator/2026-12/2026-12-05_title_id.mp4`;
  }
}

function extractUrlsFromText(text: string): string[] {
  return text
    .split(/[\r\n\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s));
}

export default function App() {
  const [tab, setTab] = useState<Tab>('download');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);

  const [urlInput, setUrlInput] = useState('');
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

  useEffect(() => {
    if (!engine || engine.ytDlpInstalled !== false) return;
    const interval = setInterval(() => {
      void window.vaultclip.getEngineStatus().then((status) => {
        setEngine(status);
        if (status.ytDlpInstalled) clearInterval(interval);
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [engine?.ytDlpInstalled]);

  const lang = settings?.language || 'tr';
  const t = STRINGS[lang];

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
    const urls = extractUrlsFromText(rawText);
    if (urls.length === 0) return;
    for (const u of urls) {
      await window.vaultclip.enqueue({
        url: u,
        collection: selectedCollection,
        format: selectedFormat,
        source: 'app'
      });
    }
    setUrlInput('');
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    const urls = extractUrlsFromText(pasted);
    if (settings?.autoDownloadOnPaste && urls.length > 0) {
      e.preventDefault();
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
    } catch (err) {
      const next = await window.vaultclip.getEngineStatus();
      setEngine(next);
      alert(err instanceof Error ? err.message : String(err));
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
      alert('End time must be greater than start time.');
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

  if (!settings) {
    return <div className="empty-state">VaultClip loading...</div>;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="brand-icon">
            <Video size={17} />
          </div>
          <div>
            <div className="brand-title">VaultClip</div>
            <div className="brand-sub">{t.subtitle}</div>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className={`toggle-pill ${settings.autoWatchClipboard ? 'on' : ''}`}
            onClick={() => void updateSettings({ autoWatchClipboard: !settings.autoWatchClipboard })}
            title="Auto-download copied links"
          >
            <Clipboard size={13} />
            {settings.autoWatchClipboard ? t.clipboardOn : t.clipboardOff}
          </button>

          <button className="btn btn-sm" onClick={() => void window.vaultclip.openFolder(settings.downloadRoot)}>
            <FolderOpen size={14} />
            {t.openFolder}
          </button>
        </div>
      </header>

      <nav className="nav-tabs">
        <button className={`tab-btn ${tab === 'download' ? 'active' : ''}`} onClick={() => setTab('download')}>
          <Download size={15} />
          {t.tabDownload}
          {jobs.length > 0 && <span className="badge-count">{jobs.length}</span>}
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
        {engine && !engine.ytDlpInstalled && (
          <div className="banner">
            <div className="banner-text">
              <strong>Engine Required:</strong> {t.engineMissing}
            </div>
            <button
              className="btn btn-primary"
              disabled={engine.installing}
              onClick={() => void handleInstallEngine()}
            >
              <Sparkles size={14} />
              {engine.installing ? t.installing : t.installEngine}
            </button>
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
                  onChange={(e) => setUrlInput(e.target.value)}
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
                  title="Format"
                >
                  <option value="mp4">MP4</option>
                  <option value="mp3">MP3</option>
                  <option value="gif">GIF</option>
                </select>
                <select
                  className="select"
                  value={selectedCollection}
                  onChange={(e) => setSelectedCollection(e.target.value)}
                >
                  {settings.collections.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
                <button className="btn btn-primary" type="submit" disabled={extractUrlsFromText(urlInput).length === 0}>
                  <Download size={15} />
                  {t.downloadBtn}
                </button>
              </form>
            </div>

            <div className="card">
              <div className="section-header">
                <div className="section-title">{t.activeQueue}</div>
                {jobs.length > 0 && (
                  <button className="btn btn-sm" onClick={() => void window.vaultclip.clearFinishedJobs()}>
                    {t.clearDone}
                  </button>
                )}
              </div>

              {jobs.length === 0 ? (
                <div className="empty-state">{t.emptyQueue}</div>
              ) : (
                <div className="job-list">
                  {jobs.map((job) => (
                    <div className="job-row" key={job.id}>
                      <div className="job-top">
                        <div className="job-meta">
                          <span className={`platform-tag platform-${job.platform}`}>{job.platform}</span>
                          <span className="thumb-pill">{job.format}</span>
                          <span className="job-title">
                            {job.creatorHandle ? `${job.creatorHandle} — ` : ''}
                            {job.title || job.url}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="hint">
                            {job.status === 'completed' && <CheckCircle2 size={14} color="#22c55e" />}
                            {' '}
                            {job.status} ({job.progress}%)
                          </span>
                          {job.filePath && (
                            <button
                              className="btn btn-sm"
                              onClick={() => void window.vaultclip.revealFile(job.filePath!)}
                            >
                              <FolderOpen size={13} />
                              {t.reveal}
                            </button>
                          )}
                        </div>
                      </div>
                      {(job.status === 'fetching_info' || job.status === 'downloading' || job.status === 'organizing') && (
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${job.progress}%` }} />
                        </div>
                      )}
                      {job.error && (
                        <div className="hint" style={{ color: '#fca5a5' }}>
                          {job.error}
                        </div>
                      )}
                    </div>
                  ))}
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
                <option value="twitter">X / Twitter</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="reddit">Reddit</option>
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

            {filteredLibrary.length === 0 ? (
              <div className="card empty-state">{t.emptyLibrary}</div>
            ) : (
              <div className="library-grid">
                {filteredLibrary.map((item) => {
                  const thumbSrc = buildThumbUrl(item);
                  return (
                    <div className="lib-card" key={item.id}>
                      <div className="lib-thumb-wrap" onClick={() => openPlayer(item)}>
                        {thumbSrc ? (
                          <img className="lib-thumb-img" src={thumbSrc} alt={item.title} loading="lazy" />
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
                          {platformLabel(item.platform)}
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
                        {item.filePath.replace(settings.downloadRoot, 'VaultClip')}
                      </div>

                      <div className="lib-footer">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="hint">{formatBytes(item.fileSize)}</span>
                          <select
                            className="select"
                            style={{ padding: '3px 6px', fontSize: 11 }}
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

                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            className="btn btn-sm"
                            onClick={() => void handleCopyFile(item)}
                            title={t.copyFile}
                          >
                            <Copy size={13} />
                            {copiedId === item.id ? '✓' : ''}
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => void window.vaultclip.revealFile(item.filePath)}
                            title={t.reveal}
                          >
                            <FolderOpen size={13} />
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => void window.vaultclip.openExternal(item.url)}
                            title="Open Original"
                          >
                            <ExternalLink size={13} />
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => void window.vaultclip.removeLibraryItem(item.id, true)}
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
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
                  <option value="platform_creator_month">Platform / @Creator / YYYY-MM (Önerilen)</option>
                  <option value="platform_creator">Platform / @Creator</option>
                  <option value="collection_platform_creator">Collection / Platform / @Creator</option>
                  <option value="date_platform">YYYY-MM / Platform</option>
                </select>
                <div className="lib-path" style={{ marginTop: 6 }}>
                  {presetPreview(settings.organizationPreset, settings.downloadRoot)}
                </div>
              </div>

              <div className="field">
                <label className="field-label">{t.quality}</label>
                <select
                  className="select"
                  value={settings.quality}
                  onChange={(e) => void updateSettings({ quality: e.target.value as VideoQuality })}
                >
                  <option value="best">Best Available (MP4)</option>
                  <option value="1080p">Max 1080p</option>
                  <option value="720p">Max 720p</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">{t.cookies}</label>
                <select
                  className="select"
                  value={settings.cookiesBrowser}
                  onChange={(e) => void updateSettings({ cookiesBrowser: e.target.value as CookiesBrowser })}
                >
                  <option value="none">None</option>
                  <option value="chrome">Google Chrome</option>
                  <option value="brave">Brave</option>
                  <option value="edge">Microsoft Edge</option>
                  <option value="safari">Safari</option>
                  <option value="firefox">Firefox</option>
                </select>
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
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {settings.collections.map((c) => (
                    <span key={c} className="toggle-pill on">
                      {c}
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input input-grow"
                    value={newCollection}
                    onChange={(e) => setNewCollection(e.target.value)}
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
                      <span>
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
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input input-grow"
                    value={ruleMatch}
                    onChange={(e) => setRuleMatch(e.target.value)}
                    placeholder={t.ruleMatchPlaceholder}
                  />
                  <select
                    className="select"
                    value={ruleCollection}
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
                  <div className="hint">
                    yt-dlp: {engine?.ytDlpInstalled ? `v${engine.ytDlpVersion}` : 'Not installed'} · ffmpeg:{' '}
                    {engine?.ffmpegInstalled ? 'Ready' : 'Not found'}
                  </div>
                  <button
                    className="btn btn-sm"
                    disabled={engine?.installing}
                    onClick={() => void handleInstallEngine()}
                  >
                    <RefreshCw size={13} />
                    {engine?.ytDlpInstalled ? 'Update yt-dlp' : t.installEngine}
                  </button>
                </div>
              </div>

              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div className="field-label">{t.extensionGuideTitle}</div>
                <div className="hint">{t.extensionGuideBody}</div>
                <div className="lib-path" style={{ marginTop: 6 }}>
                  Bridge API: http://127.0.0.1:{bridgePort ?? settings.bridgePort}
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
              <button className="btn btn-sm" onClick={() => setPlayingItem(null)}>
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
                <span className="hint">Quick Trim (s):</span>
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
                  {trimming ? 'Trimming...' : 'Save Clip'}
                </button>
              </div>
            )}

            {playingItem.transcript && (
              <div className="transcript-box">
                <strong>Transcript:</strong> {playingItem.transcript}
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

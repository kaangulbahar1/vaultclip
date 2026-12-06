import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clipboard,
  Download,
  ExternalLink,
  FolderOpen,
  Library,
  Play,
  Plus,
  RefreshCw,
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
    subtitle: 'X · Instagram · TikTok — Organize Video İndirici',
    tabDownload: 'İndir & Kuyruk',
    tabLibrary: 'Organize Kütüphane',
    tabSettings: 'Ayarlar & Eklenti',
    clipboardOn: 'Pano Takibi: AÇIK',
    clipboardOff: 'Pano Takibi: KAPALI',
    engineMissing: 'İndirme motoru (yt-dlp) henüz kurulu değil. Tek tıkla kurup hemen indirmeye başlayabilirsin.',
    installEngine: 'Motoru Kur (yt-dlp)',
    installing: 'Kuruluyor...',
    pastePlaceholder: 'Bir veya birden fazla Twitter/X, Instagram veya TikTok linki yapıştır (her satıra bir link)...',
    downloadBtn: 'İndir',
    activeQueue: 'İndirme Kuyruğu',
    clearDone: 'Tamamlananları Temizle',
    emptyQueue: 'Henüz aktif indirme yok. Yukarıya link yapıştır veya tarayıcı eklentisinden tıkla.',
    searchPlaceholder: 'Başlık, @kullanıcı, #etiket veya dosya ara...',
    allPlatforms: 'Tüm Platformlar',
    allCollections: 'Tüm Koleksiyonlar',
    allCreators: 'Tüm Üreticiler',
    emptyLibrary: 'Kütüphanede henüz video yok.',
    reveal: 'Klasörde Göster',
    openFolder: 'Ana Klasörü Aç',
    saveRoot: 'İndirme Ana Klasörü',
    chooseFolder: 'Klasör Seç',
    orgPreset: 'Klasör Organizasyon Yapısı',
    quality: 'Video Kalitesi',
    cookies: 'Tarayıcı Çerezleri (Özel/Yaş Sınırlı Gönderiler için)',
    collections: 'Koleksiyonlar',
    newCollectionPlaceholder: 'Yeni koleksiyon adı...',
    add: 'Ekle',
    autoPaste: 'Link yapıştırınca otomatik indir',
    minimizeToTray: 'Pencereyi kapatınca sistem tepsisinde (arka planda) çalışmaya devam et',
    notifyOnComplete: 'İndirme tamamlanınca masaüstü bildirimi göster',
    language: 'Dil / Language',
    extensionGuideTitle: 'Tarayıcı Eklentisi (Chrome / Edge / Brave / Arc)',
    extensionGuideBody:
      'Twitter/X, Instagram ve TikTok üzerinde gezerken videoların yanında doğrudan "Save" butonu görmek için extension/ klasörünü tarayıcına yükle (chrome://extensions -> Geliştirici Modu -> Paketlenmemiş öğe yükle).'
  },
  en: {
    subtitle: 'X · Instagram · TikTok — Organized Video Downloader',
    tabDownload: 'Download & Queue',
    tabLibrary: 'Organized Library',
    tabSettings: 'Settings & Extension',
    clipboardOn: 'Clipboard Watch: ON',
    clipboardOff: 'Clipboard Watch: OFF',
    engineMissing: 'Download engine (yt-dlp) is not installed yet. Install it in one click to start downloading.',
    installEngine: 'Install Engine (yt-dlp)',
    installing: 'Installing...',
    pastePlaceholder: 'Paste one or multiple X/Twitter, Instagram, or TikTok URLs (one per line)...',
    downloadBtn: 'Download',
    activeQueue: 'Download Queue',
    clearDone: 'Clear Finished',
    emptyQueue: 'No downloads yet. Paste a link above or click Save from the browser extension.',
    searchPlaceholder: 'Search title, @creator, #tag, or file...',
    allPlatforms: 'All Platforms',
    allCollections: 'All Collections',
    allCreators: 'All Creators',
    emptyLibrary: 'No videos in your library yet.',
    reveal: 'Show in Folder',
    openFolder: 'Open Root Folder',
    saveRoot: 'Download Root Folder',
    chooseFolder: 'Choose Folder',
    orgPreset: 'Folder Organization Structure',
    quality: 'Video Quality',
    cookies: 'Browser Cookies (for login-gated X/Instagram posts)',
    collections: 'Collections',
    newCollectionPlaceholder: 'New collection name...',
    add: 'Add',
    autoPaste: 'Auto-download immediately on paste',
    minimizeToTray: 'Keep running in system tray / menu bar when window is closed',
    notifyOnComplete: 'Show desktop notification when a download completes',
    language: 'Language / Dil',
    extensionGuideTitle: 'Browser Extension (Chrome / Edge / Brave / Arc)',
    extensionGuideBody:
      'To see a 1-click "Save" button directly on X/Twitter, Instagram, and TikTok posts, load the extension/ folder in your browser (chrome://extensions -> Developer Mode -> Load unpacked).'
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

  const [search, setSearch] = useState('');
  const [filterPlatform, setFilterPlatform] = useState<'all' | Platform>('all');
  const [filterCollection, setFilterCollection] = useState('all');
  const [filterCreator, setFilterCreator] = useState('all');
  const [playingItem, setPlayingItem] = useState<LibraryItem | null>(null);

  useEffect(() => {
    void Promise.all([
      window.vaultclip.getSettings(),
      window.vaultclip.getEngineStatus(),
      window.vaultclip.getJobs(),
      window.vaultclip.getLibrary()
    ]).then(([s, e, j, l]) => {
      setSettings(s);
      setSelectedCollection(s.defaultCollection || 'Inbox');
      setSelectedFormat(s.defaultFormat || 'mp4');
      setEngine(e);
      setJobs(j);
      setLibrary(l);
    });

    const unsubJobs = window.vaultclip.onJobsChanged(setJobs);
    const unsubLib = window.vaultclip.onLibraryChanged(setLibrary);
    return () => {
      unsubJobs();
      unsubLib();
    };
  }, []);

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
        (item.tags || []).some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [library, search, filterPlatform, filterCollection, filterCreator]);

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
            title="Auto-download copied X/IG/TikTok links"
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
                {filteredLibrary.map((item) => (
                  <div className="lib-card" key={item.id}>
                    <div className="lib-thumb-wrap" onClick={() => setPlayingItem(item)}>
                      {item.thumbnailUrl ? (
                        <img className="lib-thumb-img" src={item.thumbnailUrl} alt={item.title} loading="lazy" />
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
                      <span className="hint">
                        {formatBytes(item.fileSize)} · {item.collection}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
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
                ))}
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
            </div>

            <div className="card">
              <div className="section-title" style={{ marginBottom: 14 }}>
                {t.collections} & Engine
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
                  Bridge API: http://127.0.0.1:{settings.bridgePort}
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
                src={`http://127.0.0.1:${settings.bridgePort}/media?id=${playingItem.id}`}
              />
            ) : playingItem.format === 'gif' ? (
              <img
                className="modal-media"
                style={{ objectFit: 'contain' }}
                src={`http://127.0.0.1:${settings.bridgePort}/media?id=${playingItem.id}`}
                alt={playingItem.title}
              />
            ) : (
              <video
                className="modal-media"
                controls
                autoPlay
                src={`http://127.0.0.1:${settings.bridgePort}/media?id=${playingItem.id}`}
              />
            )}

            <div className="lib-footer">
              <span className="hint">
                {playingItem.fileName} · {formatBytes(playingItem.fileSize)}
              </span>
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
      )}
    </div>
  );
}

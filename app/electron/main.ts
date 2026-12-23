import { app, BrowserWindow, clipboard, nativeTheme, net, Notification, powerSaveBlocker, shell, type Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AppCommand, AppSettings, LibraryItem } from '../shared/types';
import { readAppVersion } from './appVersion';
import { LocalBridgeServer } from './bridge';
import { browseCookieDir, BrowseManager } from './browse';
import { CreatorService } from './creators';
import { DownloadManager } from './downloader';
import { DownloadEngine } from './engine';
import { syncExtensionFolder } from './extension-copy';
import { isSafeExternalUrl } from './guards';
import { registerIpc } from './ipc';
import { License, PUBLIC_KEY, SALES_OPEN } from './license';
import { loginItemOptions } from './loginItem';
import { isSupportedSocialUrl } from './organizer';
import { PhoneServer } from './phone';
import { sweepPortableLeftovers } from './portableCleanup';
import { applyMenu, applyTheme, createTray, newWindow, repaintFrame, updateTrayMenu, type TrayActions } from './shell';
import { AppStore, type RecoveryEvent } from './store';
import { testHook } from './testHooks';
import { backfillThumbnails, missingThumbSizes } from './thumbs';
import { UpdateCheck } from './updates';

/** Automatic saving stops below this much free space; saving by hand still works. */
const MIN_FREE_BYTES = 2 * 1024 ** 3;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: AppStore;
let engine: DownloadEngine;
let downloader: DownloadManager;
let bridge: LocalBridgeServer;
let creators: CreatorService;
let phone: PhoneServer;
let browse: BrowseManager;
let clipboardTimer: NodeJS.Timeout | null = null;
/** Asked for before the window had loaded. */
let pending: { channel: 'app:command' | 'app:openItem'; value: string } | null = null;

const language = () => store.getSettings().language;

function formatRecoveryEvent(ev: RecoveryEvent, lang: AppSettings['language']): string {
  const kept = ev.corruptName ?? '';
  if (lang === 'en') {
    switch (ev.outcome) {
      case 'restored': return `${ev.file} was corrupt; restored from backup (corrupt copy kept: ${kept}).`;
      case 'empty': return `${ev.file} was corrupt and no backup was usable; started fresh (corrupt copy kept: ${kept}).`;
      case 'missing-restored': return `${ev.file} was missing; recovered from backup.`;
      default: return `${ev.file} is corrupt and could not be moved; it will not be overwritten.`;
    }
  }
  switch (ev.outcome) {
    case 'restored': return `${ev.file} bozuktu; yedekten geri yüklendi (bozuk kopya: ${kept}).`;
    case 'empty': return `${ev.file} bozuktu ve kullanılabilir yedek yok; boş başlatıldı (bozuk kopya: ${kept}).`;
    case 'missing-restored': return `${ev.file} bulunamadı; yedekten geri yüklendi.`;
    default: return `${ev.file} bozuk ve taşınamadı; üzerine yazılmayacak.`;
  }
}

function notify(title: string, body: string, onClick?: () => void): void {
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title, body });
  if (onClick) notification.on('click', onClick);
  notification.show();
}

// ---- window ----------------------------------------------------------------------------------

function send(channel: string, value: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** Brings the window up and shows something in it, also when it has to load first. */
function showInWindow(channel: 'app:command' | 'app:openItem', value: string): void {
  const loading = !mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading();
  showMainWindow();
  if (loading) pending = { channel, value };
  else send(channel, value);
}
const command = (value: AppCommand) => showInWindow('app:command', value);
const openItem = (id: string) => showInWindow('app:openItem', id);

function createWindow(): void {
  const window = newWindow();
  mainWindow = window;
  // The window only ever shows the bundled UI. Links open in the user's browser; any attempt to
  // navigate the app window elsewhere or to open a new Electron window is refused.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  window.webContents.on('will-navigate', (event, url) => {
    const internal = url.startsWith('file://') || (devUrl ? url.startsWith(devUrl) : false);
    if (!internal) event.preventDefault();
  });
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));

  window.once('ready-to-show', () => window.show());
  window.webContents.on('did-finish-load', () => {
    if (!pending) return;
    const { channel, value } = pending;
    pending = null;
    // The page subscribes in its first effects.
    setTimeout(() => send(channel, value), 300);
  });
  window.on('close', (e) => {
    if (!isQuitting && store.getSettings().minimizeToTray) {
      e.preventDefault();
      window.hide();
    }
  });
  window.on('closed', () => {
    browse?.place(null, false);
    mainWindow = null;
  });
}

const trayActions: TrayActions = {
  open: showMainWindow,
  openFolder: () => {
    const root = store.getSettings().downloadRoot;
    fs.mkdirSync(root, { recursive: true });
    void shell.openPath(root);
  },
  toggleClipboard: () => {
    store.updateSettings({ autoWatchClipboard: !store.getSettings().autoWatchClipboard });
    settingsChanged({});
  },
  quit: () => {
    isQuitting = true;
    app.quit();
  }
};

/** Everything outside the window that follows a setting. */
function settingsChanged(patch: Partial<AppSettings>): void {
  const settings = store.getSettings();
  if (typeof patch.launchAtStartup === 'boolean') applyLoginItem(patch.launchAtStartup);
  if (patch.theme) applyTheme(patch.theme, mainWindow);
  if (patch.language) applyMenu(settings.language, command);
  if (tray) updateTrayMenu(tray, settings, trayActions);
  send('settings:changed', settings);
}

// ---- background work ---------------------------------------------------------------------------

async function readClipboardText(): Promise<string> {
  try {
    return (await clipboard.readText()).trim();
  } catch {
    return '';
  }
}

function startClipboardWatcher(): void {
  // Electron 45: clipboard reads are asynchronous. A tick is skipped while the previous read is pending.
  let last = '';
  let reading = true;
  void readClipboardText().then((text) => {
    last = text;
    reading = false;
  });
  clipboardTimer = setInterval(() => {
    if (!store.getSettings().autoWatchClipboard || reading) return;
    reading = true;
    void readClipboardText()
      .then((current) => {
        if (!current || current === last) return;
        last = current;
        if (isSupportedSocialUrl(current)) downloader.enqueue({ url: current, source: 'clipboard' });
      })
      .finally(() => {
        reading = false;
      });
  }, 1200);
}

function applyLoginItem(openAtLogin: boolean): void {
  try {
    app.setLoginItemSettings(loginItemOptions(openAtLogin));
  } catch {
    // ignore on unsupported environments
  }
}

function hasRoomForMore(): boolean {
  try {
    const stat = fs.statfsSync(store.getSettings().downloadRoot);
    return stat.bavail * stat.bsize > MIN_FREE_BYTES;
  } catch {
    return true;
  }
}

// The folder the user loads the browser extension from. Packaged builds use a copy in userData
// (VC-004: the Portable exe deletes its resources dir when it closes); dev uses the repo folder.
function extensionFolder(): string | null {
  if (!app.isPackaged) return path.join(__dirname, '..', '..', '..', 'extension');
  const dest = path.join(app.getPath('userData'), 'extension');
  try {
    syncExtensionFolder(path.join(process.resourcesPath, 'extension'), dest);
  } catch (err) {
    console.warn('[extension] copy failed:', err);
    if (!fs.existsSync(path.join(dest, 'manifest.json'))) return null;
  }
  return dest;
}

function notifySaved(item: LibraryItem): void {
  // A followed creator's videos are announced once per check, not one by one.
  if (!store.getSettings().notifyOnComplete || item.source === 'follow') return;
  notify(language() === 'tr' ? 'Arşive eklendi' : 'Added to your archive', item.title, () => openItem(item.id));
}

// Portable exe: remove the ~250 MB unpack dirs earlier launches left in %TEMP% (VC-054). Late,
// so the start itself is not slowed down by deleting files; again after 3 min for a dir that was
// closed less than 2 min before this start (too recent to be sure nothing is still unpacking).
function sweepPortable(): void {
  if (!app.isPackaged || !process.env.PORTABLE_EXECUTABLE_FILE) return;
  const listFile = path.join(app.getPath('userData'), 'portable-sweep.json');
  const sweep = () =>
    void sweepPortableLeftovers(app.getPath('temp'), path.basename(process.execPath), process.execPath, listFile).catch(() => {});
  setTimeout(sweep, 15_000).unref();
  setTimeout(sweep, 3 * 60_000).unref();
}

// ---- start -------------------------------------------------------------------------------------

function start(): void {
  store = new AppStore();
  const settings = store.getSettings();
  if (store.recoveryEvents.length > 0) {
    const messages = store.recoveryEvents.map((ev) => formatRecoveryEvent(ev, settings.language));
    for (const message of messages) console.warn('[store]', message);
    notify('VaultClip', messages.join('\n'));
  }
  applyTheme(settings.theme, null);
  applyMenu(settings.language, command);
  nativeTheme.on('updated', () => repaintFrame(mainWindow));

  engine = new DownloadEngine();
  // Clear the yt-dlp unpack folders that killed runs of an earlier session left (VC-053).
  engine.prepareTempDir();
  // Keep the extension folder in place from the first start, before the user ever opens it.
  extensionFolder();

  const thumbsDir = path.join(app.getPath('userData'), 'thumbs');
  const broadcastLibrary = () => send('library:changed', store.getLibrary());
  downloader = new DownloadManager(store, engine, thumbsDir, (platform) => browse.lendCookies(platform));
  browse = new BrowseManager(store, downloader, browseCookieDir(), (state) => send('browse:changed', state), openItem);
  bridge = new LocalBridgeServer(store, engine, downloader, openItem);
  // Unpackaged runs can open sales to test the licence screens.
  const license = new License(store, SALES_OPEN || testHook('SALES') === '1', testHook('PUBLIC_KEY') ?? PUBLIC_KEY);
  creators = new CreatorService(store, engine, (req) => downloader.enqueue(req), hasRoomForMore, () => license.state().limits.creators, () => net.isOnline());
  phone = new PhoneServer(store, downloader, {
    stateFile: path.join(app.getPath('userData'), 'phones.json'),
    webDir: path.join(__dirname, '..', '..', 'dist', 'phone'),
    version: readAppVersion(),
    host: testHook('PHONE_HOST'),
    onChange: (state) => send('phone:changed', state),
    onLibraryChange: broadcastLibrary
  });
  const updates = new UpdateCheck((info) => send('app:update', info));

  // The computer does not fall asleep in the middle of a download; the screen still may.
  let awake: number | null = null;
  downloader.subscribe(() => {
    const jobs = downloader.getJobs();
    send('jobs:changed', jobs);
    const busy = jobs.some((j) => ['queued', 'fetching_info', 'downloading', 'organizing'].includes(j.status));
    if (busy && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
    else if (!busy && awake !== null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
  });
  downloader.onComplete((item) => {
    broadcastLibrary();
    notifySaved(item);
  });
  creators.onChange(() => send('creators:changed', creators.list()));
  creators.onNewVideos((creator, count) => {
    if (!store.getSettings().notifyOnComplete) return;
    const tr = language() === 'tr';
    notify(creator.displayName, tr ? `${count} yeni video arşive ekleniyor` : `Saving ${count} new ${count === 1 ? 'video' : 'videos'}`, () => command('downloads'));
  });

  registerIpc({
    store, engine, downloader, bridge, browse, creators, phone, license, updates, thumbsDir,
    window: () => mainWindow,
    extensionFolder,
    broadcastLibrary,
    settingsChanged
  });

  bridge.start((err, port) => {
    if (err.code !== 'EADDRINUSE') return;
    notify(
      'VaultClip',
      language() === 'en'
        ? `The browser extension cannot connect: no free port (last tried ${port}). Everything else works.`
        : `Tarayıcı eklentisi bağlanamıyor: boş port yok (son denenen ${port}). Geri kalan her şey çalışıyor.`
    );
  });

  tray = createTray(trayActions);
  updateTrayMenu(tray, settings, trayActions);
  createWindow();
  startClipboardWatcher();
  sweepPortable();
  updates.start();
  if (settings.phoneEnabled && license.state().limits.phone) void phone.start();

  const sizes = missingThumbSizes(store.getLibrary());
  if (sizes.size > 0) store.patchLibrary(sizes);
  setTimeout(() => {
    void backfillThumbnails(store, engine, thumbsDir, 2)
      .then((r) => {
        if (r.created > 0) broadcastLibrary();
      })
      .catch(() => {});
  }, 4000);

  // Re-register at start only when the option is on (keeps the path current, e.g. a moved Portable
  // exe). Never delete here: the installed app and the Portable share one Run entry name, so a start
  // with the option off would remove the other copy's entry (D-034). Turning it off in Settings deletes it.
  if (settings.launchAtStartup) applyLoginItem(true);

  void engine.ensureYtDlp().catch(() => {});
  engine.updateYtDlpSilently();
  // Before anything new is queued: a new job rewrites the file these come from.
  downloader.resumeQueue();
  creators.start();
  setTimeout(() => void creators.tick().catch(() => {}), 20_000).unref();
}

app.on('second-instance', () => {
  if (store) showMainWindow();
});
app.on('activate', () => {
  if (store) showMainWindow();
});
if (gotLock) void app.whenReady().then(start);

app.on('before-quit', () => {
  isQuitting = true;
  if (clipboardTimer) clearInterval(clipboardTimer);
  creators?.stop();
  bridge?.stop();
  phone?.stop();
  // No yt-dlp may outlive the app (VC-065): end every tree now, and refuse new ones (a job that fails
  // because of this must not start the next queued job's yt-dlp).
  downloader?.stop();
  engine?.processes.stopAll();
  browse?.removeLeftoverCookieFiles();
});

// Last chance for paths that skip before-quit (an OS session end, app.exit()).
process.on('exit', () => {
  engine?.processes.stopAll();
});

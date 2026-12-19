import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray
} from 'electron';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { AppSettings, EnqueueRequest, LibraryItem } from '../shared/types';
import {
  cleanLibraryPatch,
  cleanSettingsPatch,
  isAllowedUserFile,
  isInsideDir,
  isSafeExternalUrl
} from './guards';
import { LocalBridgeServer } from './bridge';
import { DownloadManager, getUniqueFilePath, moveFileSafe } from './downloader';
import { DownloadEngine } from './engine';
import { syncExtensionFolder } from './extension-copy';
import { TRAY_ICON_16, TRAY_ICON_32, WINDOW_ICON_256 } from './iconData';
import { buildOrganizedPath, isSupportedSocialUrl } from './organizer';
import { AppStore, RecoveryEvent } from './store';
import { backfillThumbnails } from './thumbs';
import { sweepPortableLeftovers } from './portableCleanup';
import { loginItemOptions } from './loginItem';

const execFileAsync = promisify(execFile);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: AppStore;
let engine: DownloadEngine;
let downloader: DownloadManager;
let bridge: LocalBridgeServer;
let lastClipboardText = '';
let clipboardTimer: NodeJS.Timeout | null = null;


function formatRecoveryEvent(ev: RecoveryEvent, language: AppSettings['language']): string {
  const kept = ev.corruptName ?? '';
  if (language === 'en') {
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

function createTrayIcon(): Electron.NativeImage {
  const img = nativeImage.createFromDataURL(TRAY_ICON_16);
  img.addRepresentation({ scaleFactor: 2, dataURL: TRAY_ICON_32 });
  return img;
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

function updateTrayMenu(): void {
  if (!tray) return;
  const settings = store.getSettings();
  const tr = settings.language === 'tr';
  const menu = Menu.buildFromTemplate([
    { label: 'VaultClip', enabled: false },
    { type: 'separator' },
    { label: tr ? "VaultClip'i aç" : 'Open VaultClip', click: () => showMainWindow() },
    {
      label: tr
        ? `Kopyalanan linkleri indir: ${settings.autoWatchClipboard ? 'AÇIK' : 'KAPALI'}`
        : `Download copied links: ${settings.autoWatchClipboard ? 'ON' : 'OFF'}`,
      click: () => {
        store.updateSettings({ autoWatchClipboard: !store.getSettings().autoWatchClipboard });
        updateTrayMenu();
      }
    },
    {
      label: tr ? 'İndirilenler klasörünü aç' : 'Open downloads folder',
      click: () => {
        const root = store.getSettings().downloadRoot;
        fs.mkdirSync(root, { recursive: true });
        void shell.openPath(root);
      }
    },
    { type: 'separator' },
    {
      label: tr ? 'Çık' : 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  if (tray) return;
  tray = new Tray(createTrayIcon());
  tray.setToolTip('VaultClip');
  updateTrayMenu();
  tray.on('click', () => showMainWindow());
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 790,
    minWidth: 920,
    minHeight: 640,
    backgroundColor: '#0b0d12',
    title: 'VaultClip',
    icon: nativeImage.createFromDataURL(WINDOW_ICON_256),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // The window only ever shows the bundled UI. Links open in the user's browser; any attempt to
  // navigate the app window elsewhere or to open a new Electron window is refused.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const internal = url.startsWith('file://') || (devUrl ? url.startsWith(devUrl) : false);
    if (!internal) event.preventDefault();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting && store.getSettings().minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function broadcastJobs(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('jobs:changed', downloader.getJobs());
  }
}

function broadcastLibrary(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('library:changed', store.getLibrary());
  }
}

async function readClipboardText(): Promise<string> {
  try {
    return (await clipboard.readText()).trim();
  } catch {
    return '';
  }
}

function startClipboardWatcher(): void {
  // Electron 45: clipboard reads are asynchronous. A tick is skipped while the previous read is pending.
  let reading = true;
  void readClipboardText().then((text) => {
    lastClipboardText = text;
    reading = false;
  });
  clipboardTimer = setInterval(() => {
    const settings = store.getSettings();
    if (!settings.autoWatchClipboard || reading) return;
    reading = true;
    void readClipboardText()
      .then((current) => {
        if (!current || current === lastClipboardText) return;
        lastClipboardText = current;
        if (isSupportedSocialUrl(current)) {
          const latest = store.getSettings();
          downloader.enqueue({
            url: current,
            collection: latest.defaultCollection,
            format: latest.defaultFormat,
            source: 'clipboard'
          });
        }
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

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => store.getSettings());
  // Paths the app's own dialogs returned this session: the only new paths settings:update accepts.
  const picked = { folders: new Set<string>(), cookieFiles: new Set<string>() };
  ipcMain.handle('settings:update', (_e, rawPatch: unknown) => {
    const patch = cleanSettingsPatch(rawPatch, store.getSettings(), picked);
    const updated = store.updateSettings(patch);
    if (typeof patch.launchAtStartup === 'boolean') {
      applyLoginItem(updated.launchAtStartup);
    }
    updateTrayMenu();
    return updated;
  });

  ipcMain.handle('library:get', () => store.getLibrary());
  ipcMain.handle('library:updateItem', (_e, id: string, rawPatch: unknown) => {
    const patch = cleanLibraryPatch(rawPatch);
    const existing = store.getLibrary().find((x) => x.id === id);
    const settings = store.getSettings();
    let finalPatch: Partial<LibraryItem> = { ...patch };

    if (
      existing &&
      patch.collection &&
      patch.collection !== existing.collection &&
      settings.organizationPreset === 'collection_platform_creator' &&
      fs.existsSync(existing.filePath)
    ) {
      const organized = buildOrganizedPath({
        downloadRoot: settings.downloadRoot,
        preset: settings.organizationPreset,
        platform: existing.platform,
        creatorHandle: existing.creatorHandle,
        collection: patch.collection,
        title: existing.title,
        shortId: existing.id.slice(0, 8),
        extension: path.extname(existing.filePath) || `.${existing.format}`
      });
      const destPath = getUniqueFilePath(path.join(organized.dir, existing.fileName));
      moveFileSafe(existing.filePath, destPath);
      finalPatch = {
        ...finalPatch,
        filePath: destPath,
        fileName: path.basename(destPath)
      };
    }

    const updated = store.updateLibraryItem(id, finalPatch);
    broadcastLibrary();
    return updated;
  });

  ipcMain.handle('library:removeItem', (_e, id: string, deleteFile?: boolean) => {
    const items = store.removeLibraryItem(id, Boolean(deleteFile));
    broadcastLibrary();
    return items;
  });

  ipcMain.handle('library:trimItem', async (_e, id: string, startSec: number, endSec: number) => {
    const item = store.getLibrary().find((x) => x.id === id);
    if (!item || !fs.existsSync(item.filePath)) {
      throw new Error('Source media file not found.');
    }
    const parsed = path.parse(item.filePath);
    const rawOut = path.join(parsed.dir, `${parsed.name}_trim_${Math.floor(startSec)}-${Math.floor(endSec)}${parsed.ext}`);
    const outPath = getUniqueFilePath(rawOut);
    await engine.trimMedia(item.filePath, startSec, endSec, outPath);
    const stats = fs.statSync(outPath);

    const trimmed: LibraryItem = {
      ...item,
      id: crypto.randomUUID(),
      videoKey: `${item.videoKey}:trim:${Date.now()}`,
      title: `${item.title} (Trim ${Math.floor(startSec)}s–${Math.floor(endSec)}s)`,
      filePath: outPath,
      fileName: path.basename(outPath),
      fileSize: stats.size,
      duration: Math.max(1, Math.round(endSec - startSec)),
      downloadedAt: new Date().toISOString(),
      source: 'trim'
    };

    store.addLibraryItem(trimmed);
    broadcastLibrary();
    return trimmed;
  });

  ipcMain.handle('jobs:get', () => downloader.getJobs());
  ipcMain.handle('jobs:enqueue', (_e, req: EnqueueRequest) => downloader.enqueue(req));
  ipcMain.handle('jobs:clearFinished', () => downloader.clearFinishedJobs());
  ipcMain.handle('jobs:retry', (_e, id: string) => downloader.retryJob(id));
  ipcMain.handle('jobs:remove', (_e, id: string) => downloader.removeJob(id));

  ipcMain.handle('engine:status', () => engine.getStatus());
  ipcMain.handle('engine:install', () => engine.installYtDlp());
  ipcMain.handle('bridge:getMediaToken', () => bridge.getMediaToken());

  ipcMain.handle('shell:selectFolder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    picked.folders.add(result.filePaths[0]);
    return result.filePaths[0];
  });

  ipcMain.handle('shell:selectCookiesFile', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Netscape Cookies', extensions: ['txt'] }]
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    picked.cookieFiles.add(result.filePaths[0]);
    return result.filePaths[0];
  });

  // Renderer-supplied paths are limited to the download root and library files (guards.ts).
  const allowedFile = (filePath: unknown): filePath is string =>
    typeof filePath === 'string' &&
    isAllowedUserFile(
      filePath,
      store.getSettings().downloadRoot,
      store.getLibrary().map((item) => item.filePath)
    );

  ipcMain.handle('shell:openFolder', async (_e, folderPath: string) => {
    const root = store.getSettings().downloadRoot;
    if (typeof folderPath !== 'string' || !isInsideDir(folderPath, root)) {
      throw new Error('Folder is outside the download folder');
    }
    fs.mkdirSync(folderPath, { recursive: true });
    await shell.openPath(folderPath);
  });

  ipcMain.handle('shell:openFile', async (_e, filePath: string) => {
    if (!allowedFile(filePath) || !fs.existsSync(filePath)) {
      throw new Error('File not found');
    }
    await shell.openPath(filePath);
  });

  ipcMain.handle('shell:openExtensionFolder', async () => {
    const folder = extensionFolder();
    if (!folder || !fs.existsSync(folder)) return null;
    await shell.openPath(folder);
    return folder;
  });

  ipcMain.handle('shell:revealFile', (_e, filePath: string) => {
    if (!allowedFile(filePath)) return;
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const dir = path.dirname(filePath);
      if (fs.existsSync(dir)) void shell.openPath(dir);
    }
  });

  ipcMain.handle('shell:copyFileToClipboard', async (_e, filePath: string) => {
    if (!allowedFile(filePath) || !fs.existsSync(filePath)) {
      throw new Error('File not found');
    }
    if (process.platform === 'darwin') {
      const escaped = filePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      await execFileAsync('osascript', ['-e', `set the clipboard to (POSIX file "${escaped}")`]);
    } else if (process.platform === 'win32') {
      // The path goes through an environment variable, never into the command text: PowerShell also
      // treats curly quotes (’ ‘) as quotes, so escaping only ' allowed injection via a video title.
      await execFileAsync('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -LiteralPath $env:VAULTCLIP_COPY_PATH'], {
        env: { ...process.env, VAULTCLIP_COPY_PATH: filePath }
      });
    } else {
      await clipboard.writeText(filePath);
    }
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (isSafeExternalUrl(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('bridge:port', () => bridge.getPort());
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

app.on('second-instance', () => {
  if (!store) return;
  showMainWindow();
});

if (gotLock) {
  app.whenReady().then(() => {
    store = new AppStore();
    if (store.recoveryEvents.length > 0) {
      const messages = store.recoveryEvents.map((ev) => formatRecoveryEvent(ev, store.getSettings().language));
      for (const message of messages) {
        console.warn('[store]', message);
      }
      if (Notification.isSupported()) {
        new Notification({ title: 'VaultClip', body: messages.join('\n') }).show();
      }
    }
    engine = new DownloadEngine();
    // Clear the yt-dlp unpack folders that killed runs of an earlier session left (VC-053).
    engine.prepareTempDir();
    // Keep the extension folder in place from the first start, before the user ever opens it.
    extensionFolder();
    const thumbsDir = path.join(app.getPath('userData'), 'thumbs');
    downloader = new DownloadManager(store, engine, thumbsDir);
    bridge = new LocalBridgeServer(store, engine, downloader);

    let prevCompletedIds = new Set(store.getLibrary().map((i) => i.id));
    downloader.subscribe(() => {
      broadcastJobs();
      const currentLib = store.getLibrary();
      const currentIds = new Set(currentLib.map((i) => i.id));
      if (currentIds.size !== prevCompletedIds.size) {
        prevCompletedIds = currentIds;
        broadcastLibrary();
      }
    });

    downloader.onComplete((item) => {
      if (store.getSettings().notifyOnComplete && Notification.isSupported()) {
        const tr = store.getSettings().language === 'tr';
        const notif = new Notification({
          title: tr ? `İndirildi: ${item.creatorHandle}` : `Saved: ${item.creatorHandle}`,
          body: item.title
        });
        notif.on('click', () => {
          showMainWindow();
          shell.showItemInFolder(item.filePath);
        });
        notif.show();
      }
    });

    registerIpcHandlers();
    bridge.start((err, port) => {
      if (err.code !== 'EADDRINUSE' || !Notification.isSupported()) return;
      const message =
        store.getSettings().language === 'en'
          ? `Extension bridge unavailable (no free port, last tried ${port}). The app keeps running.`
          : `Uzantı köprüsü kullanılamıyor (boş port yok, son denenen ${port}). Uygulama çalışmaya devam ediyor.`;
      new Notification({
        title: 'VaultClip',
        body: message
      }).show();
    });

    // Portable exe: remove the ~250 MB unpack dirs earlier launches left in %TEMP% (VC-054). Late,
    // so the start itself is not slowed down by deleting files; again after 3 min for a dir that was
    // closed less than 2 min before this start (too recent to be sure nothing is still unpacking).
    if (app.isPackaged && process.env.PORTABLE_EXECUTABLE_FILE) {
      const listFile = path.join(app.getPath('userData'), 'portable-sweep.json');
      const sweep = () =>
        void sweepPortableLeftovers(app.getPath('temp'), path.basename(process.execPath), process.execPath, listFile).catch(
          () => {}
        );
      setTimeout(sweep, 15000).unref();
      setTimeout(sweep, 3 * 60 * 1000).unref();
    }

    setTimeout(() => {
      void backfillThumbnails(store, engine, thumbsDir, 2)
        .then((r) => {
          if (r.created > 0) broadcastLibrary();
        })
        .catch(() => {});
    }, 4000);

    createTray();
    createWindow();
    startClipboardWatcher();
    // Re-register at start only when the option is on (keeps the path current, e.g. a moved Portable
    // exe). Never delete here: the installed app and the Portable share one Run entry name, so a start
    // with the option off would remove the other copy's entry (D-034). Turning it off in Settings deletes it.
    if (store.getSettings().launchAtStartup) applyLoginItem(true);
    void engine.ensureYtDlp().catch(() => {});
    engine.updateYtDlpSilently();

    app.on('activate', () => {
      showMainWindow();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  if (clipboardTimer) clearInterval(clipboardTimer);
  bridge?.stop();
  // No yt-dlp may outlive the app (VC-065): end every tree now, and refuse new ones (a job that fails
  // because of this must not start the next queued job's yt-dlp).
  downloader?.stop();
  engine?.processes.stopAll();
});

// Last chance for paths that skip before-quit (an OS session end, app.exit()).
process.on('exit', () => {
  engine?.processes.stopAll();
});

import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, Notification, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, EnqueueRequest, LibraryItem } from '../shared/types';
import { LocalBridgeServer } from './bridge';
import { DownloadManager } from './downloader';
import { DownloadEngine } from './engine';
import { isSupportedSocialUrl } from './organizer';
import { AppStore } from './store';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: AppStore;
let engine: DownloadEngine;
let downloader: DownloadManager;
let bridge: LocalBridgeServer;
let lastClipboardText = '';
let clipboardTimer: NodeJS.Timeout | null = null;

function createTrayIcon(): Electron.NativeImage {
  // 16x16 clean minimalist rounded-square play glyph SVG
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18">
    <rect x="1" y="1" width="16" height="16" rx="4" fill="#6366f1"/>
    <polygon points="7,5.5 13,9 7,12.5" fill="#ffffff"/>
  </svg>`;
  const img = nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
  return img.resize({ width: 16, height: 16 });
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
  const menu = Menu.buildFromTemplate([
    { label: 'VaultClip', enabled: false },
    { type: 'separator' },
    { label: 'Open Window', click: () => showMainWindow() },
    {
      label: settings.autoWatchClipboard ? 'Clipboard Watch: ON' : 'Clipboard Watch: OFF',
      click: () => {
        store.updateSettings({ autoWatchClipboard: !store.getSettings().autoWatchClipboard });
        updateTrayMenu();
      }
    },
    {
      label: 'Open Downloads Folder',
      click: () => {
        const root = store.getSettings().downloadRoot;
        fs.mkdirSync(root, { recursive: true });
        void shell.openPath(root);
      }
    },
    { type: 'separator' },
    {
      label: 'Quit VaultClip',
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
  tray.setToolTip('VaultClip — Organized Video Downloader');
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
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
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

function startClipboardWatcher(): void {
  lastClipboardText = clipboard.readText().trim();
  clipboardTimer = setInterval(() => {
    const settings = store.getSettings();
    if (!settings.autoWatchClipboard) return;
    const current = clipboard.readText().trim();
    if (!current || current === lastClipboardText) return;
    lastClipboardText = current;
    if (isSupportedSocialUrl(current)) {
      downloader.enqueue({
        url: current,
        collection: settings.defaultCollection,
        format: settings.defaultFormat,
        source: 'clipboard'
      });
    }
  }, 1200);
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = store.updateSettings(patch);
    updateTrayMenu();
    return updated;
  });

  ipcMain.handle('library:get', () => store.getLibrary());
  ipcMain.handle('library:updateItem', (_e, id: string, patch: Partial<LibraryItem>) => {
    const updated = store.updateLibraryItem(id, patch);
    broadcastLibrary();
    return updated;
  });
  ipcMain.handle('library:removeItem', (_e, id: string, deleteFile?: boolean) => {
    const items = store.removeLibraryItem(id, Boolean(deleteFile));
    broadcastLibrary();
    return items;
  });

  ipcMain.handle('jobs:get', () => downloader.getJobs());
  ipcMain.handle('jobs:enqueue', (_e, req: EnqueueRequest) => downloader.enqueue(req));
  ipcMain.handle('jobs:clearFinished', () => downloader.clearFinishedJobs());

  ipcMain.handle('engine:status', () => engine.getStatus());
  ipcMain.handle('engine:install', () => engine.installYtDlp());

  ipcMain.handle('shell:selectFolder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('shell:openFolder', async (_e, folderPath: string) => {
    fs.mkdirSync(folderPath, { recursive: true });
    await shell.openPath(folderPath);
  });

  ipcMain.handle('shell:revealFile', (_e, filePath: string) => {
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const dir = path.dirname(filePath);
      if (fs.existsSync(dir)) void shell.openPath(dir);
    }
  });

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      await shell.openExternal(url);
    }
  });
}

app.whenReady().then(() => {
  store = new AppStore();
  engine = new DownloadEngine();
  downloader = new DownloadManager(store, engine);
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
      const notif = new Notification({
        title: `VaultClip — ${item.creatorHandle}`,
        body: `${item.title} (${item.format.toUpperCase()})`
      });
      notif.on('click', () => showMainWindow());
      notif.show();
    }
  });

  registerIpcHandlers();
  bridge.start();
  createTray();
  createWindow();
  startClipboardWatcher();
  engine.updateYtDlpSilently();

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (clipboardTimer) clearInterval(clipboardTimer);
  bridge?.stop();
});

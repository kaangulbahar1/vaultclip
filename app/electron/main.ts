import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, EnqueueRequest, LibraryItem } from '../shared/types';
import { LocalBridgeServer } from './bridge';
import { DownloadManager } from './downloader';
import { DownloadEngine } from './engine';
import { isSupportedSocialUrl } from './organizer';
import { AppStore } from './store';

let mainWindow: BrowserWindow | null = null;
let store: AppStore;
let engine: DownloadEngine;
let downloader: DownloadManager;
let bridge: LocalBridgeServer;
let lastClipboardText = '';
let clipboardTimer: NodeJS.Timeout | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1160,
    height: 780,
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
        source: 'clipboard'
      });
    }
  }, 1200);
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => store.updateSettings(patch));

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

  registerIpcHandlers();
  bridge.start();
  createWindow();
  startClipboardWatcher();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (clipboardTimer) clearInterval(clipboardTimer);
  bridge?.stop();
});

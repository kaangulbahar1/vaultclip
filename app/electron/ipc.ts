import { app, clipboard, dialog, ipcMain as channels, nativeImage, shell, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { fold } from '../shared/search';
import type { AppInfo, AppSettings, DownloadJob, EnqueueRequest, StorageInfo } from '../shared/types';
import { readAppVersion } from './appVersion';
import type { LocalBridgeServer } from './bridge';
import type { BrowseManager } from './browse';
import { SITE_HOME } from './browseRules';
import type { CreatorService } from './creators';
import type { DownloadManager } from './downloader';
import type { DownloadEngine } from './engine';
import {
  cleanBounds,
  cleanIds,
  cleanLibraryPatch,
  cleanSettingsPatch,
  isAllowedUserFile,
  isInsideDir,
  isSafeExternalUrl,
  MAX_COLLECTION_NAME
} from './guards';
import { WINDOW_ICON_256 } from './iconData';
import { moveToCollection, removeItems, trimItem } from './library';
import { testHook } from './testHooks';
import type { License } from './license';
import type { PhoneServer } from './phone';
import type { AppStore } from './store';
import type { UpdateCheck } from './updates';

const execFileAsync = promisify(execFile);
const INBOX = 'Inbox';

export interface Services {
  store: AppStore;
  engine: DownloadEngine;
  downloader: DownloadManager;
  bridge: LocalBridgeServer;
  browse: BrowseManager;
  creators: CreatorService;
  phone: PhoneServer;
  license: License;
  updates: UpdateCheck;
  thumbsDir: string;
  window: () => BrowserWindow | null;
  extensionFolder: () => string | null;
  broadcastLibrary: () => void;
  settingsChanged: (patch: Partial<AppSettings>) => void;
}

// Unpackaged test runs put "deleted" files in a folder of their own instead of the user's trash.
async function toTrash(file: string): Promise<void> {
  const testTrash = testHook('TRASH');
  if (!testTrash) return shell.trashItem(file);
  fs.mkdirSync(testTrash, { recursive: true });
  fs.renameSync(file, path.join(testTrash, path.basename(file)));
}

export function registerIpc(s: Services): void {
  const { store, engine, downloader, bridge, browse, creators, phone, license, thumbsDir } = s;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  // The app also shows other people's sites (browse.ts). Their preload offers them none of this, and even
  // a page that broke out of its sandbox is not answered here: only the app's own window is.
  const own = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
    const window = s.window();
    return window !== null && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame;
  };
  const ipcMain = {
    handle: <A extends unknown[]>(channel: string, answer: (event: IpcMainInvokeEvent, ...args: A) => unknown) =>
      channels.handle(channel, (event, ...args) => {
        if (!own(event)) throw new Error('Not allowed');
        return answer(event, ...(args as A));
      }),
    on: <A extends unknown[]>(channel: string, listen: (event: IpcMainEvent, ...args: A) => void) =>
      channels.on(channel, (event, ...args) => {
        if (own(event)) listen(event, ...(args as A));
      })
  };

  // ---- settings and app ----
  // Paths the app's own dialogs returned this session: the only new paths settings:update accepts.
  const picked = { folders: new Set<string>(), cookieFiles: new Set<string>() };
  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:update', (_e, raw: unknown) => {
    const patch = cleanSettingsPatch(raw, store.getSettings(), picked);
    const updated = store.updateSettings(patch);
    s.settingsChanged(patch);
    return updated;
  });
  ipcMain.handle('app:info', (): AppInfo => ({
    version: readAppVersion(),
    mediaBase: `http://127.0.0.1:${bridge.getPort() ?? 0}`,
    mediaToken: bridge.getMediaToken(),
    update: s.updates.get()
  }));
  ipcMain.handle('app:storage', async (): Promise<StorageInfo> => {
    const archiveBytes = store.getLibrary().reduce((sum, item) => sum + (item.fileSize || 0), 0);
    try {
      const root = store.getSettings().downloadRoot;
      const stat = await fs.promises.statfs(fs.existsSync(root) ? root : app.getPath('home'));
      return { archiveBytes, freeBytes: stat.bavail * stat.bsize };
    } catch {
      return { archiveBytes, freeBytes: null };
    }
  });

  // ---- archive ----
  ipcMain.handle('library:get', () => store.getLibrary());
  ipcMain.handle('library:hasFile', (_e, id: unknown) => fs.existsSync(store.getLibrary().find((x) => x.id === id)?.filePath ?? ''));
  ipcMain.handle('library:update', (_e, rawIds: unknown, raw: unknown) => {
    const ids = cleanIds(rawIds);
    const { collection, favorite } = cleanLibraryPatch(raw);
    const kept = collection ? moveToCollection(store, ids, collection) : [];
    if (favorite !== undefined) store.patchLibrary(new Map(ids.map((id) => [id, { favorite }])));
    s.broadcastLibrary();
    return kept;
  });
  ipcMain.handle('library:remove', async (_e, rawIds: unknown, deleteFiles: unknown) => {
    const kept = await removeItems(store, cleanIds(rawIds), deleteFiles === true ? toTrash : null);
    s.broadcastLibrary();
    return kept;
  });
  ipcMain.handle('library:trim', async (_e, id: unknown, start: unknown, end: unknown) => {
    const item = await trimItem(store, engine, thumbsDir, text(id), Number(start), Number(end));
    s.broadcastLibrary();
    return item;
  });
  ipcMain.on('library:drag', (event, rawIds: unknown) => {
    const ids = cleanIds(rawIds);
    const items = store.getLibrary().filter((item) => ids.includes(item.id) && fs.existsSync(item.filePath));
    if (items.length === 0) return;
    const thumb = items[0].thumbnailPath ? nativeImage.createFromPath(items[0].thumbnailPath) : nativeImage.createEmpty();
    const icon = (thumb.isEmpty() ? nativeImage.createFromDataURL(WINDOW_ICON_256) : thumb).resize({ height: 96 });
    event.sender.startDrag({ file: items[0].filePath, files: items.map((item) => item.filePath), icon });
  });

  // A clip can sit in a collection that is not in the list (1.x, older extensions); it can be tidied too.
  const collectionNames = (): string[] => [...new Set([...store.getSettings().collections, ...store.getLibrary().map((item) => item.collection)])];
  ipcMain.handle('collections:rename', (_e, rawFrom: unknown, rawTo: unknown) => {
    const from = text(rawFrom);
    const to = text(rawTo).trim();
    const taken = collectionNames().some((c) => c !== from && fold(c) === fold(to));
    if (from === INBOX || !collectionNames().includes(from) || !to || to.length > MAX_COLLECTION_NAME || taken) return false;
    store.replaceCollection(from, to);
    s.broadcastLibrary();
    s.settingsChanged({ collections: store.getSettings().collections });
    return true;
  });
  ipcMain.handle('collections:remove', (_e, rawName: unknown) => {
    const name = text(rawName);
    if (name === INBOX || !collectionNames().includes(name)) return false;
    store.replaceCollection(name, null);
    s.broadcastLibrary();
    s.settingsChanged({ collections: store.getSettings().collections });
    return true;
  });

  // ---- downloads ----
  ipcMain.handle('jobs:get', () => downloader.getJobs());
  ipcMain.handle('jobs:enqueue', (_e, req: EnqueueRequest): DownloadJob =>
    downloader.enqueue({ url: text(req?.url), collection: req?.collection, format: req?.format, force: req?.force === true, source: 'app' })
  );
  ipcMain.handle('jobs:clearFinished', () => downloader.clearFinishedJobs());
  ipcMain.handle('jobs:retry', (_e, id: unknown) => downloader.retryJob(text(id)));
  ipcMain.handle('jobs:cancel', (_e, id: unknown) => downloader.cancelJob(text(id)));
  ipcMain.handle('jobs:remove', (_e, id: unknown) => downloader.removeJob(text(id)));
  ipcMain.handle('engine:status', () => engine.getStatus());
  ipcMain.handle('engine:install', () => engine.installYtDlp());

  // ---- followed creators ----
  ipcMain.handle('creators:list', () => creators.list());
  ipcMain.handle('creators:add', (_e, input: unknown, options: { collection?: unknown; backfill?: unknown } | undefined) =>
    creators.add(text(input).slice(0, 2048), {
      collection: text(options?.collection) || undefined,
      backfill: typeof options?.backfill === 'number' ? options.backfill : 0
    })
  );
  ipcMain.handle('creators:update', (_e, id: unknown, patch: unknown) =>
    creators.update(text(id), patch && typeof patch === 'object' ? patch : {})
  );
  ipcMain.handle('creators:remove', (_e, id: unknown) => creators.remove(text(id)));
  ipcMain.handle('creators:check', (_e, id: unknown) => creators.check(text(id)));
  ipcMain.handle('creators:checkAll', () => creators.checkAll());

  // ---- in-app browser ----
  ipcMain.handle('browse:state', () => browse.state());
  ipcMain.handle('browse:open', (_e, site: unknown) => {
    if (typeof site === 'string' && site in SITE_HOME) browse.open(site as keyof typeof SITE_HOME);
  });
  ipcMain.on('browse:place', (_e, visible: unknown, bounds: unknown) => browse.place(s.window(), visible === true, cleanBounds(bounds)));
  ipcMain.handle('browse:back', () => browse.back());
  ipcMain.handle('browse:forward', () => browse.forward());
  ipcMain.handle('browse:reload', () => browse.reload());
  ipcMain.handle('browse:signOut', (_e, site: unknown) => {
    if (typeof site === 'string' && site in SITE_HOME) return browse.signOut(site as keyof typeof SITE_HOME);
  });

  // ---- phone ----
  ipcMain.handle('phone:state', () => phone.state());
  ipcMain.handle('phone:enable', async (_e, on: unknown) => {
    const enabled = on === true && license.state().limits.phone;
    store.updateSettings({ phoneEnabled: enabled });
    if (enabled) await phone.start();
    else phone.stop();
    s.settingsChanged({ phoneEnabled: enabled });
    return phone.state();
  });
  ipcMain.handle('phone:newCode', () => phone.newCode());
  ipcMain.handle('phone:dropCode', () => phone.dropCode());
  ipcMain.handle('phone:forget', (_e, id: unknown) => phone.forget(text(id)));

  // ---- licence ----
  ipcMain.handle('license:state', () => license.state());
  ipcMain.handle('license:activate', (_e, key: unknown) => license.activate(text(key)));
  ipcMain.handle('license:remove', () => license.remove());

  // ---- files and links ----
  ipcMain.handle('shell:selectFolder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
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

  // Paths from the window are limited to the download root and library files (guards.ts).
  const allowedFile = (filePath: unknown): filePath is string =>
    typeof filePath === 'string' &&
    isAllowedUserFile(
      filePath,
      store.getSettings().downloadRoot,
      store.getLibrary().map((item) => item.filePath)
    );
  ipcMain.handle('shell:openFolder', async (_e, folderPath: unknown) => {
    const root = store.getSettings().downloadRoot;
    if (typeof folderPath !== 'string' || !isInsideDir(folderPath, root)) throw new Error('Folder is outside the download folder');
    fs.mkdirSync(folderPath, { recursive: true });
    await shell.openPath(folderPath);
  });
  ipcMain.handle('shell:openFile', async (_e, filePath: unknown) => {
    if (!allowedFile(filePath) || !fs.existsSync(filePath)) throw new Error('File not found');
    await shell.openPath(filePath);
  });
  ipcMain.handle('shell:revealFile', (_e, filePath: unknown) => {
    if (!allowedFile(filePath)) return;
    if (fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return;
    }
    const dir = path.dirname(filePath);
    if (fs.existsSync(dir)) void shell.openPath(dir);
  });
  ipcMain.handle('shell:openExtensionFolder', async () => {
    const folder = s.extensionFolder();
    if (!folder || !fs.existsSync(folder)) return null;
    await shell.openPath(folder);
    return folder;
  });
  ipcMain.handle('shell:copyFileToClipboard', async (_e, filePath: unknown) => {
    if (!allowedFile(filePath) || !fs.existsSync(filePath)) throw new Error('File not found');
    if (process.platform === 'darwin') {
      // The path is an argument of the script, never part of its text.
      const script = ['on run argv', 'set the clipboard to (POSIX file (item 1 of argv))', 'end run'];
      await execFileAsync('osascript', [...script.flatMap((line) => ['-e', line]), filePath]);
    } else if (process.platform === 'win32') {
      // Through an environment variable, never in the command text: PowerShell also treats curly
      // quotes (’ ‘) as quotes, so escaping only ' allowed injection via a video title.
      await execFileAsync('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -LiteralPath $env:VAULTCLIP_COPY_PATH'], {
        env: { ...process.env, VAULTCLIP_COPY_PATH: filePath }
      });
    } else {
      await clipboard.writeText(filePath);
    }
  });
  ipcMain.handle('shell:openExternal', async (_e, url: unknown) => {
    if (isSafeExternalUrl(url)) await shell.openExternal(url);
  });
}

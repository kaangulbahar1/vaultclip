import { contextBridge, ipcRenderer } from 'electron';
import { AppSettings, DownloadJob, EngineStatus, EnqueueRequest, LibraryItem } from '../shared/types';

export interface VaultClipAPI {
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  getLibrary: () => Promise<LibraryItem[]>;
  updateLibraryItem: (id: string, patch: Partial<LibraryItem>) => Promise<LibraryItem | null>;
  removeLibraryItem: (id: string, deleteFile?: boolean) => Promise<LibraryItem[]>;
  trimLibraryItem: (id: string, startSec: number, endSec: number) => Promise<LibraryItem>;
  getJobs: () => Promise<DownloadJob[]>;
  enqueue: (req: EnqueueRequest) => Promise<DownloadJob>;
  clearFinishedJobs: () => Promise<void>;
  getEngineStatus: () => Promise<EngineStatus>;
  getMediaToken: () => Promise<string>;
  installEngine: () => Promise<EngineStatus>;
  selectFolder: () => Promise<string | null>;
  selectCookiesFile: () => Promise<string | null>;
  openFolder: (folderPath: string) => Promise<void>;
  revealFile: (filePath: string) => Promise<void>;
  copyFileToClipboard: (filePath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  getBridgePort: () => Promise<number | null>;
  onJobsChanged: (cb: (jobs: DownloadJob[]) => void) => () => void;
  onLibraryChanged: (cb: (items: LibraryItem[]) => void) => () => void;
}

const api: VaultClipAPI = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  getLibrary: () => ipcRenderer.invoke('library:get'),
  updateLibraryItem: (id, patch) => ipcRenderer.invoke('library:updateItem', id, patch),
  removeLibraryItem: (id, deleteFile = false) => ipcRenderer.invoke('library:removeItem', id, deleteFile),
  trimLibraryItem: (id, startSec, endSec) => ipcRenderer.invoke('library:trimItem', id, startSec, endSec),
  getJobs: () => ipcRenderer.invoke('jobs:get'),
  enqueue: (req) => ipcRenderer.invoke('jobs:enqueue', req),
  clearFinishedJobs: () => ipcRenderer.invoke('jobs:clearFinished'),
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  getMediaToken: () => ipcRenderer.invoke('bridge:getMediaToken'),
  installEngine: () => ipcRenderer.invoke('engine:install'),
  selectFolder: () => ipcRenderer.invoke('shell:selectFolder'),
  selectCookiesFile: () => ipcRenderer.invoke('shell:selectCookiesFile'),
  openFolder: (folderPath) => ipcRenderer.invoke('shell:openFolder', folderPath),
  revealFile: (filePath) => ipcRenderer.invoke('shell:revealFile', filePath),
  copyFileToClipboard: (filePath) => ipcRenderer.invoke('shell:copyFileToClipboard', filePath),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  getBridgePort: () => ipcRenderer.invoke('bridge:port'),
  onJobsChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, jobs: DownloadJob[]) => cb(jobs);
    ipcRenderer.on('jobs:changed', handler);
    return () => ipcRenderer.removeListener('jobs:changed', handler);
  },
  onLibraryChanged: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, items: LibraryItem[]) => cb(items);
    ipcRenderer.on('library:changed', handler);
    return () => ipcRenderer.removeListener('library:changed', handler);
  }
};

contextBridge.exposeInMainWorld('vaultclip', api);

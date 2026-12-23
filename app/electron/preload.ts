import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActivateResult,
  AddCreatorResult,
  AppCommand,
  AppInfo,
  AppSettings,
  BrowseSite,
  BrowseState,
  Creator,
  DownloadJob,
  EngineStatus,
  EnqueueRequest,
  LibraryItem,
  LicenseState,
  PhoneState,
  StorageInfo,
  UpdateInfo
} from '../shared/types';

type Off = () => void;

function on<T extends unknown[]>(channel: string) {
  return (cb: (...args: T) => void): Off => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => cb(...(args as T));
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

const call =
  <A extends unknown[], R>(channel: string) =>
  (...args: A): Promise<R> =>
    ipcRenderer.invoke(channel, ...args) as Promise<R>;

const api = {
  platform: process.platform,
  getInfo: call<[], AppInfo>('app:info'),
  getStorage: call<[], StorageInfo>('app:storage'),
  getSettings: call<[], AppSettings>('settings:get'),
  updateSettings: call<[patch: Partial<AppSettings>], AppSettings>('settings:update'),

  getLibrary: call<[], LibraryItem[]>('library:get'),
  hasFile: call<[id: string], boolean>('library:hasFile'),
  updateItems: call<[ids: string[], patch: { collection?: string; favorite?: boolean }], string[]>('library:update'),
  /** Returns the ids that could not be removed. */
  removeItems: call<[ids: string[], deleteFiles: boolean], string[]>('library:remove'),
  trimItem: call<[id: string, start: number, end: number], LibraryItem>('library:trim'),
  dragItems: (ids: string[]): void => ipcRenderer.send('library:drag', ids),
  renameCollection: call<[from: string, to: string], boolean>('collections:rename'),
  removeCollection: call<[name: string], boolean>('collections:remove'),

  getJobs: call<[], DownloadJob[]>('jobs:get'),
  enqueue: call<[req: EnqueueRequest], DownloadJob>('jobs:enqueue'),
  clearFinishedJobs: call<[], void>('jobs:clearFinished'),
  retryJob: call<[id: string], DownloadJob | null>('jobs:retry'),
  cancelJob: call<[id: string], void>('jobs:cancel'),
  removeJob: call<[id: string], void>('jobs:remove'),
  getEngineStatus: call<[], EngineStatus>('engine:status'),
  installEngine: call<[], EngineStatus>('engine:install'),

  getCreators: call<[], Creator[]>('creators:list'),
  addCreator: call<[input: string, options: { collection?: string; backfill?: number }], AddCreatorResult>('creators:add'),
  updateCreator: call<[id: string, patch: { enabled?: boolean; collection?: string }], void>('creators:update'),
  removeCreator: call<[id: string], void>('creators:remove'),
  checkCreator: call<[id: string], number>('creators:check'),
  checkAllCreators: call<[], void>('creators:checkAll'),

  browse: {
    state: call<[], BrowseState>('browse:state'),
    open: call<[site: BrowseSite], void>('browse:open'),
    place: (visible: boolean, bounds?: { x: number; y: number; width: number; height: number }): void =>
      ipcRenderer.send('browse:place', visible, bounds),
    back: call<[], void>('browse:back'),
    forward: call<[], void>('browse:forward'),
    reload: call<[], void>('browse:reload'),
    signOut: call<[site: BrowseSite], void>('browse:signOut')
  },

  phone: {
    state: call<[], PhoneState>('phone:state'),
    enable: call<[on: boolean], PhoneState>('phone:enable'),
    newCode: call<[], PhoneState>('phone:newCode'),
    dropCode: call<[], void>('phone:dropCode'),
    forget: call<[id: string], PhoneState>('phone:forget')
  },

  license: {
    state: call<[], LicenseState>('license:state'),
    activate: call<[key: string], ActivateResult>('license:activate'),
    remove: call<[], LicenseState>('license:remove')
  },

  selectFolder: call<[], string | null>('shell:selectFolder'),
  selectCookiesFile: call<[], string | null>('shell:selectCookiesFile'),
  openFolder: call<[folderPath: string], void>('shell:openFolder'),
  revealFile: call<[filePath: string], void>('shell:revealFile'),
  openFile: call<[filePath: string], void>('shell:openFile'),
  openExtensionFolder: call<[], string | null>('shell:openExtensionFolder'),
  copyFileToClipboard: call<[filePath: string], void>('shell:copyFileToClipboard'),
  openExternal: call<[url: string], void>('shell:openExternal'),

  onSettings: on<[AppSettings]>('settings:changed'),
  onLibrary: on<[LibraryItem[]]>('library:changed'),
  onJobs: on<[DownloadJob[]]>('jobs:changed'),
  onCreators: on<[Creator[]]>('creators:changed'),
  onBrowse: on<[BrowseState]>('browse:changed'),
  onPhone: on<[PhoneState]>('phone:changed'),
  onUpdate: on<[UpdateInfo]>('app:update'),
  onCommand: on<[AppCommand]>('app:command'),
  onOpenItem: on<[string]>('app:openItem')
};

export type VaultClipAPI = typeof api;

contextBridge.exposeInMainWorld('vaultclip', api);

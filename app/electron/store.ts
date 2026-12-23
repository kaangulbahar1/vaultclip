import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppSettings, Creator, EnqueueRequest, LibraryItem } from '../shared/types';

function getDefaultDownloadRoot(): string {
  try {
    const videosDir = app.getPath('videos');
    if (videosDir) {
      return path.join(videosDir, 'VaultClip');
    }
  } catch {
    // fallback below
  }
  return path.join(os.homedir(), 'Videos', 'VaultClip');
}

/** New profiles start in the system's language: Turkish on a Turkish system, English elsewhere (D-047). */
export function defaultLanguage(locale: string | undefined): AppSettings['language'] {
  return !locale || /^tr(?:[-_]|$)/i.test(locale) ? 'tr' : 'en';
}

function systemLocale(): string | undefined {
  try {
    return app.getPreferredSystemLanguages()[0] || app.getLocale();
  } catch {
    return undefined;
  }
}

export function getDefaultSettings(): AppSettings {
  const language = defaultLanguage(systemLocale());
  return {
    downloadRoot: getDefaultDownloadRoot(),
    organizationPreset: 'platform_creator_month',
    defaultCollection: 'Inbox',
    defaultFormat: 'mp4',
    // `Inbox` is the internal name of the default collection; the window shows it translated.
    collections: language === 'tr' ? ['Inbox', 'İlham', 'Kurgu', 'Referans'] : ['Inbox', 'Inspiration', 'Edits', 'Reference'],
    rules: [],
    autoWatchClipboard: false,
    autoDownloadOnPaste: true,
    minimizeToTray: true,
    notifyOnComplete: true,
    launchAtStartup: false,
    cookiesBrowser: 'none',
    cookiesFilePath: '',
    quality: 'best',
    bridgePort: 47821,
    language,
    theme: 'system',
    syncEnabled: true,
    syncIntervalHours: 6,
    phoneEnabled: false
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface RecoveryEvent {
  file: string;
  outcome: 'restored' | 'empty' | 'missing-restored' | 'unmovable';
  corruptName?: string;
}

/** A followed creator plus the video ids it already dealt with (never sent to the window). */
export interface StoredCreator extends Creator {
  /** Ids already listed: a video that is here is not new. */
  seen: string[];
  /** The profile's lists (a channel has two) that answered at least once. */
  listed?: string[];
}

export class AppStore {
  readonly recoveryEvents: RecoveryEvent[] = [];
  private readonly protectedPaths = new Set<string>();
  private settingsPath: string;
  private libraryPath: string;
  private settings: AppSettings;
  private library: LibraryItem[];
  private readonly creatorsPath: string;
  private readonly queuePath: string;
  private readonly licensePath: string;
  private creators: StoredCreator[];

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.settingsPath = path.join(userData, 'settings.json');
    this.libraryPath = path.join(userData, 'library.json');
    this.settings = this.loadSettings();
    this.library = this.loadLibrary();
    this.creatorsPath = path.join(userData, 'creators.json');
    this.queuePath = path.join(userData, 'queue.json');
    this.licensePath = path.join(userData, 'license.txt');
    const saved = this.readJsonWithRecovery(this.creatorsPath, (value) => Array.isArray(value)).data;
    this.creators = Array.isArray(saved)
      ? (saved as StoredCreator[])
          .filter((c) => c && typeof c.id === 'string' && typeof c.profileUrl === 'string')
          .map((c) => ({ ...c, seen: Array.isArray(c.seen) ? c.seen : [] }))
      : [];
  }

  private loadSettings(): AppSettings {
    const defaults = getDefaultSettings();
    const { data, found } = this.readJsonWithRecovery(this.settingsPath);
    if (isPlainObject(data)) {
      const parsed = data as Partial<AppSettings>;
      return {
        ...defaults,
        ...parsed,
        collections: Array.isArray(parsed.collections) && parsed.collections.length > 0
          ? parsed.collections
          : defaults.collections,
        rules: Array.isArray(parsed.rules) ? parsed.rules : defaults.rules
      };
    }
    if (!found) {
      try {
        this.writeJson(this.settingsPath, defaults);
      } catch {
        // ignore write error and keep in-memory defaults
      }
    }
    return defaults;
  }

  private loadLibrary(): LibraryItem[] {
    const { data } = this.readJsonWithRecovery(this.libraryPath, (value) => Array.isArray(value));
    if (Array.isArray(data)) {
      return (data as LibraryItem[]).map((item) => ({
        ...item,
        format: item.format || 'mp4',
        tags: Array.isArray(item.tags) ? item.tags : []
      }));
    }
    return [];
  }

  /** Returns the corrupt copy's file name, or null if it could not be preserved. */
  private moveAsideCorrupt(filePath: string): string | null {
    const base = path.basename(filePath).replace(/\.json$/i, '');
    const corruptName = `${base}.corrupt-${Date.now()}.json`;
    const corruptPath = path.join(path.dirname(filePath), corruptName);
    try {
      fs.renameSync(filePath, corruptPath);
      return corruptName;
    } catch {
      try {
        fs.copyFileSync(filePath, corruptPath);
        return corruptName;
      } catch {
        return null;
      }
    }
  }

  private restoreFromBackup(
    filePath: string,
    corruptName: string,
    isAcceptable: (value: unknown) => boolean
  ): { data: unknown; found: boolean } {
    const bakPath = filePath + '.bak';
    const fileName = path.basename(filePath);
    if (fs.existsSync(bakPath)) {
      try {
        const data = JSON.parse(fs.readFileSync(bakPath, 'utf-8')) as unknown;
        if (isAcceptable(data)) {
          fs.copyFileSync(bakPath, filePath);
          this.recoveryEvents.push({ file: fileName, outcome: 'restored', corruptName });
          return { data, found: true };
        }
      } catch {
        // backup is unusable
      }
    }
    this.recoveryEvents.push({ file: fileName, outcome: 'empty', corruptName });
    return { data: undefined, found: false };
  }

  private readJsonWithRecovery(
    filePath: string,
    isAcceptable: (value: unknown) => boolean = () => true
  ): { data: unknown; found: boolean } {
    const bakPath = filePath + '.bak';
    if (!fs.existsSync(filePath)) {
      if (fs.existsSync(bakPath)) {
        try {
          const data = JSON.parse(fs.readFileSync(bakPath, 'utf-8')) as unknown;
          if (isAcceptable(data)) {
            this.recoveryEvents.push({ file: path.basename(filePath), outcome: 'missing-restored' });
            return { data, found: true };
          }
        } catch {
          // backup is unusable
        }
      }
      return { data: undefined, found: false };
    }
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
      if (isAcceptable(data)) {
        return { data, found: true };
      }
    } catch {
      // corrupt JSON, handled below
    }
    const corruptName = this.moveAsideCorrupt(filePath);
    if (!corruptName) {
      // Could not preserve the bad file: never overwrite it; keep changes in memory only.
      this.recoveryEvents.push({ file: path.basename(filePath), outcome: 'unmovable' });
      this.protectedPaths.add(filePath);
      return { data: undefined, found: true };
    }
    return this.restoreFromBackup(filePath, corruptName, isAcceptable);
  }

  private writeJson(filePath: string, data: unknown): void {
    if (this.protectedPaths.has(filePath)) {
      console.warn('[store] refusing to overwrite unrecoverable file', filePath);
      return;
    }
    const tmp = filePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    if (fs.existsSync(filePath)) {
      try {
        JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        fs.copyFileSync(filePath, filePath + '.bak');
      } catch {
        // never back up a corrupt file over a good .bak
      }
    }
    fs.renameSync(tmp, filePath);
  }

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.settings = {
      ...this.settings,
      ...patch
    };
    this.writeJson(this.settingsPath, this.settings);
    return this.getSettings();
  }

  getLibrary(): LibraryItem[] {
    return [...this.library];
  }

  findByVideoKey(videoKey: string): LibraryItem | undefined {
    return this.library.find((item) => item.videoKey === videoKey && fs.existsSync(item.filePath));
  }

  addLibraryItem(item: LibraryItem): LibraryItem[] {
    this.library = [item, ...this.library.filter((x) => x.id !== item.id)];
    this.writeJson(this.libraryPath, this.library);
    return this.getLibrary();
  }

  updateLibraryItem(id: string, patch: Partial<LibraryItem>): LibraryItem | null {
    const idx = this.library.findIndex((item) => item.id === id);
    if (idx === -1) return null;
    this.library[idx] = { ...this.library[idx], ...patch };
    this.writeJson(this.libraryPath, this.library);
    return this.library[idx];
  }

  /** Several items in one write (thumbnail sizes, moving a selection). */
  patchLibrary(patches: ReadonlyMap<string, Partial<LibraryItem>>): LibraryItem[] {
    if (patches.size > 0) {
      this.library = this.library.map((item) => (patches.has(item.id) ? { ...item, ...patches.get(item.id) } : item));
      this.writeJson(this.libraryPath, this.library);
    }
    return this.getLibrary();
  }

  /** Takes clips out of the library, with their thumbnails. Their files are the caller's business. */
  removeLibraryItems(ids: ReadonlySet<string>): void {
    if (ids.size === 0) return;
    for (const item of this.library) {
      if (ids.has(item.id) && item.thumbnailPath) {
        try {
          fs.rmSync(item.thumbnailPath, { force: true });
        } catch {
          // a thumbnail left behind harms nothing
        }
      }
    }
    this.library = this.library.filter((item) => !ids.has(item.id));
    this.writeJson(this.libraryPath, this.library);
  }

  getCreators(): StoredCreator[] {
    return this.creators.map((c) => ({ ...c, seen: [...c.seen] }));
  }

  saveCreators(creators: StoredCreator[]): void {
    this.creators = creators.map((c) => ({ ...c, seen: [...c.seen] }));
    this.writeJson(this.creatorsPath, this.creators);
  }

  /** Links that were still waiting when the app closed. */
  readQueue(): EnqueueRequest[] {
    try {
      const data = JSON.parse(fs.readFileSync(this.queuePath, 'utf-8')) as unknown;
      return Array.isArray(data) ? (data as EnqueueRequest[]).filter((r) => r && typeof r.url === 'string') : [];
    } catch {
      return [];
    }
  }

  writeQueue(queue: EnqueueRequest[]): void {
    try {
      if (queue.length === 0) fs.rmSync(this.queuePath, { force: true });
      else this.writeJson(this.queuePath, queue);
    } catch {
      // the queue file only saves a restart; a full disk must not stop the download itself
    }
  }

  readLicenseKey(): string {
    try {
      return fs.readFileSync(this.licensePath, 'utf-8').trim();
    } catch {
      return '';
    }
  }

  writeLicenseKey(key: string): void {
    if (key) fs.writeFileSync(this.licensePath, `${key}\n`, 'utf-8');
    else fs.rmSync(this.licensePath, { force: true });
  }

  /** Renames or removes a collection everywhere it is used. `to` null = move its clips to Inbox. */
  replaceCollection(from: string, to: string | null): void {
    const target = to ?? 'Inbox';
    const s = this.settings;
    const names = [...s.collections.map((c) => (c === from ? target : c)), target];
    this.settings = {
      ...s,
      collections: Array.from(new Set(names)),
      defaultCollection: s.defaultCollection === from ? target : s.defaultCollection,
      rules: to === null ? s.rules.filter((r) => r.collection !== from) : s.rules.map((r) => (r.collection === from ? { ...r, collection: target } : r))
    };
    this.library = this.library.map((item) => (item.collection === from ? { ...item, collection: target } : item));
    this.creators = this.creators.map((c) => (c.collection === from ? { ...c, collection: target } : c));
    this.writeJson(this.settingsPath, this.settings);
    this.writeJson(this.libraryPath, this.library);
    this.writeJson(this.creatorsPath, this.creators);
  }
}

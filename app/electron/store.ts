import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppSettings, LibraryItem } from '../shared/types';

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

export function getDefaultSettings(): AppSettings {
  return {
    downloadRoot: getDefaultDownloadRoot(),
    organizationPreset: 'platform_creator_month',
    defaultCollection: 'Inbox',
    defaultFormat: 'mp4',
    collections: ['Inbox', 'Inspiration', 'Memes', 'Edits', 'Reference'],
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
    language: 'tr'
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

export class AppStore {
  readonly recoveryEvents: RecoveryEvent[] = [];
  private readonly protectedPaths = new Set<string>();
  private settingsPath: string;
  private libraryPath: string;
  private settings: AppSettings;
  private library: LibraryItem[];

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.settingsPath = path.join(userData, 'settings.json');
    this.libraryPath = path.join(userData, 'library.json');
    this.settings = this.loadSettings();
    this.library = this.loadLibrary();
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

  removeLibraryItem(id: string, deleteFile = false): LibraryItem[] {
    const target = this.library.find((item) => item.id === id);
    if (target && deleteFile && fs.existsSync(target.filePath)) {
      try {
        fs.unlinkSync(target.filePath);
      } catch {
        // ignore unlink error
      }
    }
    if (target?.thumbnailPath && fs.existsSync(target.thumbnailPath)) {
      try {
        fs.unlinkSync(target.thumbnailPath);
      } catch {
        // ignore thumbnail unlink error
      }
    }
    this.library = this.library.filter((item) => item.id !== id);
    this.writeJson(this.libraryPath, this.library);
    return this.getLibrary();
  }
}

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

export class AppStore {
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
    try {
      if (fs.existsSync(this.settingsPath)) {
        const raw = fs.readFileSync(this.settingsPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return {
          ...defaults,
          ...parsed,
          collections: Array.isArray(parsed.collections) && parsed.collections.length > 0
            ? parsed.collections
            : defaults.collections,
          rules: Array.isArray(parsed.rules) ? parsed.rules : defaults.rules
        };
      }
    } catch {
      // ignore corrupted settings and use defaults
    }
    this.writeJson(this.settingsPath, defaults);
    return defaults;
  }

  private loadLibrary(): LibraryItem[] {
    try {
      if (fs.existsSync(this.libraryPath)) {
        const raw = fs.readFileSync(this.libraryPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return (parsed as LibraryItem[]).map((item) => ({
            ...item,
            format: item.format || 'mp4',
            tags: Array.isArray(item.tags) ? item.tags : []
          }));
        }
      }
    } catch {
      // ignore corrupted library
    }
    return [];
  }

  private writeJson(filePath: string, data: unknown): void {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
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
    this.library = this.library.filter((item) => item.id !== id);
    this.writeJson(this.libraryPath, this.library);
    return this.getLibrary();
  }
}

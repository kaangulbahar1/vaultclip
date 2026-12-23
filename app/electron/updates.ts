import { app, net } from 'electron';
import type { UpdateInfo } from '../shared/types';
import { readAppVersion } from './appVersion';

// Asks GitHub for the newest release once a day and tells the window when it is newer than this one.
// The app never downloads or runs anything on its own; the button opens the release page.

const LATEST = 'https://api.github.com/repos/kaangulbahar1/vaultclip/releases/latest';
const DAY_MS = 24 * 60 * 60 * 1000;

export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim())?.slice(1).map(Number) ?? null;
  const a = parse(candidate);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export class UpdateCheck {
  private found: UpdateInfo | null = null;

  constructor(private readonly onFound: (info: UpdateInfo) => void) {}

  get(): UpdateInfo | null {
    return this.found;
  }

  start(): void {
    if (!app.isPackaged) return;
    setTimeout(() => void this.check(), 20_000).unref();
    setInterval(() => void this.check(), DAY_MS).unref();
  }

  private async check(): Promise<void> {
    try {
      const res = await net.fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) return;
      const { tag_name: tag, html_url: url } = (await res.json()) as { tag_name?: unknown; html_url?: unknown };
      if (typeof tag !== 'string' || typeof url !== 'string' || !url.startsWith('https://github.com/')) return;
      if (!isNewer(tag, readAppVersion())) return;
      this.found = { version: tag.replace(/^v/, ''), url };
      this.onFound(this.found);
    } catch {
      // offline; asked again tomorrow
    }
  }
}

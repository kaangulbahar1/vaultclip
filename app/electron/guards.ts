// Pure input guards for the IPC handlers, the local bridge and the job queue (hardening sprint 1).
// No Electron imports, so plain-Node unit tests can load the compiled module.
import path from 'node:path';
import type { AppSettings, CreatorRule, DownloadFormat, LibraryItem } from '../shared/types';

const FORMATS: readonly DownloadFormat[] = ['mp4', 'mp3', 'gif'];

/** True when `target` is `dir` itself or a path inside it (case-insensitive on Windows). */
export function isInsideDir(target: string, dir: string, platform: NodeJS.Platform = process.platform): boolean {
  if (typeof target !== 'string' || typeof dir !== 'string' || !target || !dir) return false;
  if (target.includes('\0') || dir.includes('\0')) return false;
  const p = platform === 'win32' ? path.win32 : path.posix;
  let a = p.resolve(target);
  let b = p.resolve(dir);
  if (platform === 'win32' || platform === 'darwin') {
    a = a.toLowerCase();
    b = b.toLowerCase();
  }
  const rel = p.relative(b, a);
  // `..foo` is a legitimate child name; only `..` itself or `../…` leaves the folder.
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel));
}

/**
 * Files the renderer may open, reveal or copy: library files and anything under the download root.
 * Anything else (an exe elsewhere on disk, a UNC path) is refused even if the renderer asks.
 */
export function isAllowedUserFile(
  target: string,
  downloadRoot: string,
  libraryPaths: readonly string[],
  platform: NodeJS.Platform = process.platform
): boolean {
  if (typeof target !== 'string' || !target || target.includes('\0')) return false;
  if (downloadRoot && isInsideDir(target, downloadRoot, platform)) return true;
  const p = platform === 'win32' ? path.win32 : path.posix;
  const norm = (x: string) => {
    const r = p.resolve(x);
    return platform === 'win32' || platform === 'darwin' ? r.toLowerCase() : r;
  };
  const wanted = norm(target);
  return libraryPaths.some((x) => typeof x === 'string' && x !== '' && norm(x) === wanted);
}

/** Only plain web links are handed to the OS browser. */
export function isSafeExternalUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 2048) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * The bridge listens on 127.0.0.1 only; a Host header naming any other host means a DNS-rebinding
 * page is talking to it through its own domain. Missing Host (HTTP/1.0 tools) is refused too.
 */
export function isLoopbackHost(host: string | undefined, port: number | null): boolean {
  if (!host || port === null) return false;
  const h = host.trim().toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}`;
}

/** Sliding-window rate limiter: at most `limit` hits in any `windowMs` span, per key. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  allow(key: string, now: number = Date.now()): boolean {
    const recent = (this.hits.get(key) || []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}

export function cleanFormat(value: unknown, fallback: DownloadFormat): DownloadFormat {
  return FORMATS.includes(value as DownloadFormat) ? (value as DownloadFormat) : fallback;
}

export function cleanCollection(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.trim().slice(0, 60) : '';
  return text || fallback;
}

export function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);
}

// Settings the renderer may change through `settings:update` (hardening sprint 3). The store used to
// merge whatever the renderer sent, so a compromised renderer could point `downloadRoot` at C:\ (then
// open any file through the download-root guard), point `cookiesFilePath` at any file (yt-dlp writes
// its cookie jar back to that file at the end of a run) or overwrite `bridgePort`. Now: unknown keys
// and wrong types are dropped, choices must be one of the known values, and the two paths are only
// accepted when they came from the app's own file dialog this session (or are unchanged; the cookie
// file may also be cleared).
const PRESETS: readonly AppSettings['organizationPreset'][] = [
  'platform_creator_month',
  'platform_creator',
  'collection_platform_creator',
  'date_platform'
];
const QUALITIES: readonly AppSettings['quality'][] = ['best', '1080p', '720p'];
const COOKIE_BROWSERS: readonly AppSettings['cookiesBrowser'][] = ['none', 'chrome', 'safari', 'edge', 'firefox', 'brave'];
const LANGUAGES: readonly AppSettings['language'][] = ['tr', 'en'];
const THEMES: readonly AppSettings['theme'][] = ['system', 'light', 'dark'];
const SYNC_HOURS: readonly number[] = [6, 12, 24];
const BOOLEAN_SETTINGS = [
  'autoWatchClipboard',
  'autoDownloadOnPaste',
  'syncEnabled',
  'minimizeToTray',
  'notifyOnComplete',
  'launchAtStartup'
] as const;

export interface PickedPaths {
  folders: ReadonlySet<string>;
  cookieFiles: ReadonlySet<string>;
}

function oneOf<T>(value: unknown, allowed: readonly T[]): value is T {
  return allowed.includes(value as T);
}

export const MAX_COLLECTION_NAME = 60;
export const MAX_RULE_MATCH = 100;
const MAX_LIST = 1000;

// A list field is taken whole or not at all: one bad entry refuses the update and the stored list
// stays as it was (nothing is silently cut or dropped). Entries already stored are accepted as they
// are, so a long name from an older version never blocks the user's next edit.
function cleanCollections(value: unknown, existing: readonly string[]): string[] | null {
  // Shrinking a list is always allowed, even one stored above the limit.
  if (!Array.isArray(value) || value.length === 0 || value.length > Math.max(MAX_LIST, existing.length)) return null;
  const names: string[] = [];
  for (const c of value) {
    if (typeof c !== 'string') return null;
    if (existing.includes(c)) {
      names.push(c);
      continue;
    }
    const name = c.trim();
    if (!name || name.length > MAX_COLLECTION_NAME) return null;
    names.push(name);
  }
  return Array.from(new Set(names));
}

function cleanRules(
  value: unknown,
  existing: readonly CreatorRule[],
  collections: readonly string[]
): CreatorRule[] | null {
  if (!Array.isArray(value) || value.length > Math.max(MAX_LIST, existing.length)) return null;
  const rules: CreatorRule[] = [];
  for (const entry of value) {
    const r = entry as Partial<CreatorRule> | null;
    if (!r || typeof r.id !== 'string' || typeof r.match !== 'string' || typeof r.collection !== 'string') return null;
    const stored = existing.find((x) => x.id === r.id && x.match === r.match && x.collection === r.collection);
    if (stored) {
      rules.push({ ...stored });
      continue;
    }
    const match = r.match.trim();
    if (!r.id || r.id.length > 40 || !match || match.length > MAX_RULE_MATCH) return null;
    // An existing collection is accepted by its exact name, even a long one from an older version.
    const collection = collections.includes(r.collection) ? r.collection : r.collection.trim();
    if (!collection || (!collections.includes(collection) && collection.length > MAX_COLLECTION_NAME)) return null;
    rules.push({ id: r.id, match, collection });
  }
  return rules;
}

export function cleanSettingsPatch(patch: unknown, current: AppSettings, picked: PickedPaths): Partial<AppSettings> {
  const out: Partial<AppSettings> = {};
  if (!patch || typeof patch !== 'object') return out;
  const p = patch as Record<string, unknown>;
  for (const key of BOOLEAN_SETTINGS) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  if (oneOf(p.organizationPreset, PRESETS)) out.organizationPreset = p.organizationPreset;
  if (oneOf(p.quality, QUALITIES)) out.quality = p.quality;
  if (oneOf(p.cookiesBrowser, COOKIE_BROWSERS)) out.cookiesBrowser = p.cookiesBrowser;
  if (oneOf(p.language, LANGUAGES)) out.language = p.language;
  if (oneOf(p.theme, THEMES)) out.theme = p.theme;
  if (oneOf(p.syncIntervalHours, SYNC_HOURS)) out.syncIntervalHours = p.syncIntervalHours;
  if (oneOf(p.defaultFormat, FORMATS)) out.defaultFormat = p.defaultFormat;
  if (p.defaultCollection !== undefined) {
    const c = cleanCollection(p.defaultCollection, '');
    if (c) out.defaultCollection = c;
  }
  const collections = p.collections === undefined ? null : cleanCollections(p.collections, current.collections || []);
  if (collections) out.collections = collections;
  const rules = p.rules === undefined ? null : cleanRules(p.rules, current.rules || [], out.collections || current.collections || []);
  if (rules) out.rules = rules;
  if (typeof p.downloadRoot === 'string' && (p.downloadRoot === current.downloadRoot || picked.folders.has(p.downloadRoot))) {
    out.downloadRoot = p.downloadRoot;
  }
  if (
    typeof p.cookiesFilePath === 'string' &&
    (p.cookiesFilePath === '' || p.cookiesFilePath === current.cookiesFilePath || picked.cookieFiles.has(p.cookiesFilePath))
  ) {
    out.cookiesFilePath = p.cookiesFilePath;
  }
  return out;
}

// The window changes an item's collection and its favourite mark, nothing else. Everything else on an
// item (above all `filePath`, which the open/reveal/delete handlers trust) is set by the main process.
export function cleanLibraryPatch(patch: unknown): Partial<Pick<LibraryItem, 'collection' | 'favorite'>> {
  if (!patch || typeof patch !== 'object') return {};
  const { collection: rawCollection, favorite } = patch as Record<string, unknown>;
  const collection = cleanCollection(rawCollection, '');
  return { ...(collection ? { collection } : {}), ...(typeof favorite === 'boolean' ? { favorite } : {}) };
}

export function cleanIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').slice(0, 10_000) : [];
}

export function cleanBounds(value: unknown): { x: number; y: number; width: number; height: number } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { x, y, width, height } = value as Record<string, unknown>;
  const all = [x, y, width, height];
  if (!all.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 20_000)) return undefined;
  const [a, b, c, d] = (all as number[]).map(Math.round);
  return { x: a, y: b, width: c, height: d };
}

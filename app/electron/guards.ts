// Pure input guards for the IPC handlers, the local bridge and the job queue (hardening sprint 1).
// No Electron imports, so plain-Node unit tests can load the compiled module.
import path from 'node:path';
import { DownloadFormat } from '../shared/types';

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

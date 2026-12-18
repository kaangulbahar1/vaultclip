import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DownloadFormat } from '../shared/types';
import { readAppVersion } from './appVersion';
import { DownloadManager, findExistingDownload } from './downloader';
import { DownloadEngine } from './engine';
import { bridgeLanguage, linkProblem, normalizeLinkToken } from '../shared/links';
import { cleanFormat, isLoopbackHost, RateLimiter } from './guards';
import { detectPlatform, extractVideoKey } from './organizer';
import { AppStore } from './store';

export const BRIDGE_PORTS = [47821, 38421, 29421];

const ALLOWED_ORIGIN_PREFIXES = ['chrome-extension://', 'moz-extension://'];

function isAllowedOrigin(origin: string | undefined): origin is string {
  if (!origin) return false;
  return ALLOWED_ORIGIN_PREFIXES.some((prefix) => origin.startsWith(prefix));
}

// API calls must come from the extension. Requests that carry an Origin must be an extension origin.
// Chrome/Edge MV3 service-worker fetches to a host listed in host_permissions carry NO Origin header,
// only `Sec-Fetch-Site: none` (measured 2026-12-16). Web pages cannot set Sec-Fetch-* headers, and
// everything a page can trigger (fetch, <img>, form posts, navigations it starts) is sent as
// cross-site/same-site, so a missing Origin is accepted only together with `Sec-Fetch-Site: none`.
export function isExtensionRequest(headers: http.IncomingHttpHeaders): boolean {
  const origin = headers.origin;
  if (typeof origin === 'string' && origin.length > 0) return isAllowedOrigin(origin);
  return headers['sec-fetch-site'] === 'none';
}

function tokensMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf-8');
  const b = Buffer.from(actual, 'utf-8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseRange(header: string, total: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;
  if (total <= 0) return null;

  let start: number;
  let end: number;

  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0 || !Number.isInteger(suffix)) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? total - 1 : Number(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isInteger(start) || !Number.isInteger(end)) {
      return null;
    }
    if (end > total - 1) end = total - 1;
  }

  if (start < 0 || start >= total || start > end) return null;
  return { start, end };
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webm') return 'video/webm';
  return 'video/mp4';
}

export class LocalBridgeServer {
  private server: http.Server | null = null;
  private readonly mediaToken = crypto.randomBytes(32).toString('hex');
  private activePort: number | null = null;
  // The extension saves one video per click; 30 a minute is far above human use and caps a runaway loop.
  private readonly downloadLimiter = new RateLimiter(30, 60_000);

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly downloader: DownloadManager
  ) {}

  getMediaToken(): string {
    return this.mediaToken;
  }

  getPort(): number | null {
    return this.activePort;
  }

  start(onError?: (err: NodeJS.ErrnoException, port: number) => void): void {
    if (this.server) return;
    const settingsPort = this.store.getSettings().bridgePort;
    const candidates = Array.from(new Set([...(settingsPort ? [settingsPort] : []), ...BRIDGE_PORTS]));
    let index = 0;

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const isTokenRoute = reqUrl.pathname === '/media' || reqUrl.pathname === '/thumb';
      const origin = req.headers.origin;

      // DNS rebinding guard: a page on evil.example that resolves to 127.0.0.1 still sends its own Host.
      if (!isLoopbackHost(req.headers.host, this.activePort)) {
        this.sendJson(res, 403, { ok: false, error: 'Forbidden' });
        return;
      }

      if (isTokenRoute) {
        // Media and thumbnails are private resources: the renderer proves access with a
        // per-launch token instead of an Origin header, so CORS is not used at all here.
        if (!tokensMatch(this.mediaToken, reqUrl.searchParams.get('token') || '')) {
          this.sendJson(res, 403, { ok: false, error: 'Forbidden' });
          return;
        }
      } else {
        if (!isExtensionRequest(req.headers)) {
          this.sendJson(res, 403, { ok: false, error: 'Forbidden' });
          return;
        }
        if (isAllowedOrigin(origin)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
        }
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }
      }

      if (req.method === 'GET' && reqUrl.pathname === '/health') {
        // The extension gives up after 10 s (4 s before 1.1.0). While the engine is being installed (first run) or
        // scanned by antivirus, getStatus can take longer, so answer within 2 s and report the
        // engine as not ready yet instead of letting the popup show "App Offline".
        const slowStatus = new Promise<{ ytDlpInstalled: boolean }>((resolve) =>
          setTimeout(() => resolve({ ytDlpInstalled: false }), 2000)
        );
        void Promise.race([
          this.engine.getStatus().catch(() => ({ ytDlpInstalled: false })),
          slowStatus
        ]).then((engineStatus) => {
          const settings = this.store.getSettings();
          this.sendJson(res, 200, {
            ok: true,
            app: 'VaultClip',
            version: readAppVersion(),
            collections: settings.collections,
            defaultCollection: settings.defaultCollection,
            defaultFormat: settings.defaultFormat,
            engineReady: engineStatus.ytDlpInstalled,
            port: this.activePort
          });
        });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/status') {
        this.sendJson(res, 200, {
          ok: true,
          jobs: this.downloader.getJobs().slice(0, 20),
          recentItems: this.store.getLibrary().slice(0, 20)
        });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/check') {
        const targetUrl = reqUrl.searchParams.get('url') || '';
        const format = cleanFormat(reqUrl.searchParams.get('format'), 'mp4');
        const platform = detectPlatform(targetUrl);
        const baseKey = extractVideoKey(targetUrl, platform);
        const existing = findExistingDownload(this.store, baseKey, format);
        this.sendJson(res, 200, {
          ok: true,
          exists: Boolean(existing),
          item: existing || null
        });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/media') {
        const id = reqUrl.searchParams.get('id') || '';
        const item = this.store.getLibrary().find((x) => x.id === id);
        if (!item || !fs.existsSync(item.filePath)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const stat = fs.statSync(item.filePath);
        const total = stat.size;
        const mime = getMimeType(item.filePath);
        const range = req.headers.range;

        if (range) {
          const parsed = parseRange(range, total);
          if (!parsed) {
            res.writeHead(416, {
              'Content-Range': `bytes */${total}`,
              'Accept-Ranges': 'bytes'
            });
            res.end();
            return;
          }
          const { start, end } = parsed;
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': mime
          });
          fs.createReadStream(item.filePath, { start, end }).pipe(res);
        } else {
          res.writeHead(200, {
            'Content-Length': total,
            'Content-Type': mime,
            'Accept-Ranges': 'bytes'
          });
          fs.createReadStream(item.filePath).pipe(res);
        }
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/thumb') {
        const id = reqUrl.searchParams.get('id') || '';
        const item = this.store.getLibrary().find((x) => x.id === id);
        if (!item || !item.thumbnailPath || !fs.existsSync(item.thumbnailPath)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const size = fs.statSync(item.thumbnailPath).size;
        res.writeHead(200, {
          'Content-Type': 'image/jpeg',
          'Content-Length': size,
          'Cache-Control': 'private, max-age=3600'
        });
        fs.createReadStream(item.thumbnailPath).pipe(res);
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/download') {
        if (!this.downloadLimiter.allow('extension')) {
          this.sendJson(res, 429, { ok: false, error: 'Too many requests' });
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf-8');
          if (body.length > 64 * 1024) {
            req.destroy();
          }
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}') as {
              url?: string;
              collection?: string;
              format?: DownloadFormat;
              tags?: string[];
              force?: boolean;
              lang?: string;
            };
            if (!parsed.url || typeof parsed.url !== 'string') {
              this.sendJson(res, 400, { ok: false, error: 'Missing url' });
              return;
            }
            // The popup shows this reason next to its own texts, so it follows the browser language (QA 1.2.1 F1).
            const problem = linkProblem(parsed.url, bridgeLanguage(parsed.lang, this.store.getSettings().language));
            if (problem) {
              this.sendJson(res, 400, { ok: false, error: problem });
              return;
            }
            const job = this.downloader.enqueue({
              // Same normalization the check used, so `x.com/u/status/1` (no scheme) is queued, not failed.
              url: normalizeLinkToken(parsed.url) ?? parsed.url,
              collection: parsed.collection,
              format: parsed.format,
              tags: parsed.tags,
              force: Boolean(parsed.force),
              source: 'extension'
            });
            if (job.status === 'failed') {
              this.sendJson(res, 400, { ok: false, error: job.error || 'Invalid url' });
              return;
            }
            this.sendJson(res, 200, { ok: true, job });
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Invalid JSON';
            this.sendJson(res, 400, { ok: false, error: msg });
          }
        });
        return;
      }

      this.sendJson(res, 404, { ok: false, error: 'Not found' });
    });

    this.server = server;
    server.on('error', (err: NodeJS.ErrnoException) => {
      const code = err.code;
      if ((code === 'EADDRINUSE' || code === 'EACCES') && index + 1 < candidates.length) {
        index += 1;
        server.listen(candidates[index], '127.0.0.1');
        return;
      }
      console.error('[bridge] server error', err.code, err.message);
      this.server = null;
      this.activePort = null;
      try {
        server.close();
      } catch {
        // ignore close error
      }
      onError?.(err, candidates[index]);
    });

    server.on('listening', () => {
      this.activePort = candidates[index];
    });

    server.listen(candidates[0], '127.0.0.1');
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
    this.activePort = null;
  }

  private sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  }
}

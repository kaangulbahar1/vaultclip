import crypto from 'node:crypto';
import http from 'node:http';
import { DownloadFormat } from '../shared/types';
import { readAppVersion } from './appVersion';
import { DownloadManager, findExistingDownload } from './downloader';
import { DownloadEngine } from './engine';
import { bridgeLanguage, linkProblem, normalizeLinkToken } from '../shared/links';
import { cleanFormat, isLoopbackHost, RateLimiter } from './guards';
import { detectPlatform, extractVideoKey } from './organizer';
import { mimeOf, sendFile } from './serveFile';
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

export class LocalBridgeServer {
  private server: http.Server | null = null;
  private readonly mediaToken = crypto.randomBytes(32).toString('hex');
  private activePort: number | null = null;
  // The extension saves one video per click; 30 a minute is far above human use and caps a runaway loop.
  private readonly downloadLimiter = new RateLimiter(30, 60_000);

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly downloader: DownloadManager,
    private readonly onOpenItem: (itemId: string) => void = () => {}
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
      let reqUrl: URL;
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        this.sendJson(res, 400, { ok: false, error: 'Bad request' });
        return;
      }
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
        const format = cleanFormat(reqUrl.searchParams.get('format'), this.store.getSettings().defaultFormat);
        const platform = detectPlatform(targetUrl);
        const baseKey = extractVideoKey(targetUrl, platform);
        const existing = findExistingDownload(this.store, baseKey, format);
        this.sendJson(res, 200, {
          ok: true,
          exists: Boolean(existing),
          itemId: existing?.id ?? null,
          item: existing || null
        });
        return;
      }

      if (req.method === 'GET' && (reqUrl.pathname === '/media' || reqUrl.pathname === '/thumb')) {
        const id = reqUrl.searchParams.get('id') || '';
        const item = this.store.getLibrary().find((x) => x.id === id);
        const file = reqUrl.pathname === '/media' ? item?.filePath : item?.thumbnailPath;
        if (!file) {
          res.writeHead(404);
          res.end('Not found');
        } else if (reqUrl.pathname === '/media') {
          sendFile(req, res, file, {}, mimeOf(file, 'video/mp4'));
        } else {
          sendFile(req, res, file, { 'Cache-Control': 'private, max-age=3600' }, 'image/jpeg');
        }
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/open') {
        this.readJson(req, res, (body) => {
          const id = (body as { itemId?: unknown }).itemId;
          const known = typeof id === 'string' && this.store.getLibrary().some((x) => x.id === id);
          if (known) this.onOpenItem(id);
          this.sendJson(res, known ? 200 : 404, { ok: known });
        });
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/download') {
        if (!this.downloadLimiter.allow('extension')) {
          this.sendJson(res, 429, { ok: false, error: 'Too many requests' });
          return;
        }
        this.readJson(req, res, (body) => {
          const parsed = body as {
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
            // The extension remembers its choice; the collection may have been renamed or removed since.
            collection: this.store.getSettings().collections.find((c) => c === parsed.collection),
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

  private readJson(req: http.IncomingMessage, res: http.ServerResponse, done: (body: unknown) => void): void {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size > 64 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        done(JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}') ?? {});
      } catch (err: unknown) {
        this.sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' });
      }
    });
  }

  private sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  }
}

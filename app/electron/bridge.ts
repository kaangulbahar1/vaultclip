import http from 'node:http';
import { DownloadManager } from './downloader';
import { DownloadEngine } from './engine';
import { detectPlatform, extractVideoKey } from './organizer';
import { AppStore } from './store';

export class LocalBridgeServer {
  private server: http.Server | null = null;

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly downloader: DownloadManager
  ) {}

  start(): void {
    const port = this.store.getSettings().bridgePort || 47821;
    if (this.server) return;

    this.server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);

      if (req.method === 'GET' && reqUrl.pathname === '/health') {
        void this.engine.getStatus().then((engineStatus) => {
          const settings = this.store.getSettings();
          this.sendJson(res, 200, {
            ok: true,
            app: 'VaultClip',
            version: '1.0.0',
            collections: settings.collections,
            defaultCollection: settings.defaultCollection,
            engineReady: engineStatus.ytDlpInstalled
          });
        });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/status') {
        this.sendJson(res, 200, {
          ok: true,
          jobs: this.downloader.getJobs().slice(0, 15),
          recentItems: this.store.getLibrary().slice(0, 15)
        });
        return;
      }

      if (req.method === 'GET' && reqUrl.pathname === '/check') {
        const targetUrl = reqUrl.searchParams.get('url') || '';
        const platform = detectPlatform(targetUrl);
        const key = extractVideoKey(targetUrl, platform);
        const existing = this.store.findByVideoKey(key);
        this.sendJson(res, 200, {
          ok: true,
          exists: Boolean(existing),
          item: existing || null
        });
        return;
      }

      if (req.method === 'POST' && reqUrl.pathname === '/download') {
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
              tags?: string[];
              force?: boolean;
            };
            if (!parsed.url || typeof parsed.url !== 'string') {
              this.sendJson(res, 400, { ok: false, error: 'Missing url' });
              return;
            }
            const job = this.downloader.enqueue({
              url: parsed.url,
              collection: parsed.collection,
              tags: parsed.tags,
              force: Boolean(parsed.force),
              source: 'extension'
            });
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

    this.server.listen(port, '127.0.0.1');
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }

  private sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  }
}

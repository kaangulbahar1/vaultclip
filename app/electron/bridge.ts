import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DownloadFormat } from '../shared/types';
import { DownloadManager } from './downloader';
import { DownloadEngine } from './engine';
import { detectPlatform, extractVideoKey } from './organizer';
import { AppStore } from './store';

export const BRIDGE_PORTS = [47821, 38421, 29421];

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webm') return 'video/webm';
  return 'video/mp4';
}

export class LocalBridgeServer {
  private server: http.Server | null = null;
  private activePort: number | null = null;

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly downloader: DownloadManager
  ) {}

  getPort(): number | null {
    return this.activePort;
  }

  start(): void {
    if (this.server) return;
    const settingsPort = this.store.getSettings().bridgePort;
    const candidates = Array.from(new Set([...(settingsPort ? [settingsPort] : []), ...BRIDGE_PORTS]));
    let index = 0;

    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

      if (req.method === 'GET' && reqUrl.pathname === '/health') {
        void this.engine.getStatus().then((engineStatus) => {
          const settings = this.store.getSettings();
          this.sendJson(res, 200, {
            ok: true,
            app: 'VaultClip',
            version: '1.0.0',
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
        const format = (reqUrl.searchParams.get('format') || 'mp4') as DownloadFormat;
        const platform = detectPlatform(targetUrl);
        const baseKey = extractVideoKey(targetUrl, platform);
        const existing =
          this.store.findByVideoKey(`${baseKey}:${format}`) ||
          (format === 'mp4' ? this.store.findByVideoKey(baseKey) : undefined);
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
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
          const chunkSize = end - start + 1;
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunkSize,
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
              format?: DownloadFormat;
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
              format: parsed.format,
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

    this.server = server;
    server.on('error', (err) => {
      const code = (err as NodeJS.ErrnoException).code;
      if ((code === 'EADDRINUSE' || code === 'EACCES') && index + 1 < candidates.length) {
        index += 1;
        server.listen(candidates[index], '127.0.0.1');
        return;
      }
      console.error('[VaultClip] Bridge server error:', err.message);
      this.server = null;
      this.activePort = null;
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

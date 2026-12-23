import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings, DownloadJob, EnqueueRequest, LibraryItem, PhoneClip, PhoneDevice, PhoneJob, PhoneState } from '../shared/types';
import { errorText } from '../shared/errors';
import { linkProblem, normalizeLinkToken } from '../shared/links';
import { matches } from '../shared/search';
import { cleanCollection, RateLimiter } from './guards';
import { mimeOf, sendFile } from './serveFile';

// The archive on a phone in the same network (D-050). The computer serves a small web app and an API;
// nothing goes through a server of ours. Off by default. A phone gets in with a one-time code shown on
// the computer and then keeps its own token, which the user can take back per device.

export const PHONE_PORTS = [47830, 47831, 47832];
const CODE_TTL_MS = 10 * 60_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const MAX_WRONG_CODES = 10;
const COOKIE = 'vaultclip';
const PAGE = 60;
const KNOCK_MS = 2_500;

interface StoredDevice extends PhoneDevice {
  tokenHash: string;
}

export interface PhoneArchive {
  getSettings(): Pick<AppSettings, 'language' | 'collections'>;
  getLibrary(): LibraryItem[];
  updateLibraryItem(id: string, patch: Partial<LibraryItem>): LibraryItem | null;
}

export interface PhoneQueue {
  enqueue(req: EnqueueRequest): DownloadJob;
  getJobs(): DownloadJob[];
}

export interface PhoneOptions {
  /** Where paired devices are remembered. */
  stateFile: string;
  /** Built files of the phone web app. */
  webDir: string;
  version: string;
  onChange: (state: PhoneState) => void;
  onLibraryChange: () => void;
  ports?: number[];
  /** Listen on this address only (tests); all of the computer's addresses otherwise. */
  host?: string;
  now?: () => number;
}

const sha256 = (text: string) => crypto.createHash('sha256').update(text).digest('hex');

/** Addresses of this computer a phone can reach, home networks first, virtual adapters last. */
export function lanAddresses(interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string[] {
  const found: { address: string; score: number }[] = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
      let score = 0;
      if (/^(utun|tun|tap|ppp|wg|bridge|vmnet|vnic|docker|br-|veth|awdl|llw)|vethernet|virtualbox|vmware|hyper-v|tailscale|zerotier|loopback/i.test(name)) score += 10;
      if (info.address.startsWith('192.168.')) score -= 2;
      else if (info.address.startsWith('10.')) score -= 1;
      else if (!/^172\.(1[6-9]|2\d|3[01])\./.test(info.address)) score += 5;
      found.push({ address: info.address, score });
    }
  }
  return found.sort((a, b) => a.score - b.score).map((f) => f.address);
}

/**
 * Only an IP address or a `.local` name may be used. A web page that points its own domain at this
 * computer (DNS rebinding) sends that domain here and is refused.
 */
export function isLanHost(host: string | undefined, port: number | null): boolean {
  if (!host || port === null) return false;
  const m = /^([a-z0-9.-]+):(\d+)$/i.exec(host.trim());
  if (!m || Number(m[2]) !== port) return false;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(m[1]) || /^[a-z0-9-]+\.local$/i.test(m[1]) || m[1] === 'localhost';
}

/** Only devices of the same network (or a VPN of one's own, 100.64/10) are answered, whatever they put
 *  in their Host header: a forwarded port or a public address must not open the archive to the internet. */
export function isNearby(address: string | undefined): boolean {
  const ip = (address ?? '').replace(/^::ffff:/i, '');
  if (ip === '::1' || /^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe[89ab][0-9a-f]:/i.test(ip)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(ip);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

function cookieToken(header: string | undefined): string {
  for (const part of (header || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return '';
}

export function toPhoneClip(item: LibraryItem): PhoneClip {
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    creatorHandle: item.creatorHandle,
    platform: item.platform,
    collection: item.collection,
    format: item.format,
    duration: item.duration,
    downloadedAt: item.downloadedAt,
    favorite: Boolean(item.favorite),
    thumb: Boolean(item.thumbnailPath),
    thumbWidth: item.thumbWidth,
    thumbHeight: item.thumbHeight
  };
}

function toPhoneJob(job: DownloadJob): PhoneJob {
  return {
    id: job.id,
    url: job.url,
    title: job.title,
    creatorHandle: job.creatorHandle,
    platform: job.platform,
    status: job.status,
    progress: job.progress,
    error: job.error,
    itemId: job.itemId
  };
}

export class PhoneServer {
  private server: http.Server | null = null;
  private port: number | null = null;
  private error: string | null = null;
  private blocked = false;
  private knocking: NodeJS.Timeout | null = null;
  private devices: StoredDevice[];
  private code: { text: string; expiresAt: number; wrong: number } | null = null;
  private readonly pairLimiter = new RateLimiter(10, 60_000);
  private readonly sendLimiter = new RateLimiter(30, 60_000);
  private readonly now: () => number;

  constructor(
    private readonly archive: PhoneArchive,
    private readonly queue: PhoneQueue,
    private readonly options: PhoneOptions
  ) {
    this.now = options.now ?? Date.now;
    this.devices = this.loadDevices();
  }

  private loadDevices(): StoredDevice[] {
    try {
      const raw = JSON.parse(fs.readFileSync(this.options.stateFile, 'utf-8')) as { devices?: StoredDevice[] };
      return (raw.devices ?? []).filter((d) => typeof d?.id === 'string' && /^[0-9a-f]{64}$/.test(d.tokenHash));
    } catch {
      return [];
    }
  }

  private saveDevices(): void {
    const tmp = `${this.options.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ devices: this.devices }, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmp, this.options.stateFile);
  }

  state(): PhoneState {
    const code = this.liveCode();
    return {
      enabled: this.server !== null,
      running: this.port !== null,
      port: this.port,
      addresses: this.addresses(),
      pairCode: code?.text ?? null,
      pairExpiresAt: code ? new Date(code.expiresAt).toISOString() : null,
      devices: this.devices.map(({ tokenHash: _hash, ...device }) => device),
      blocked: this.blocked,
      error: this.error
    };
  }

  private addresses(): string[] {
    if (this.port === null) return [];
    return this.options.host ? [this.options.host] : lanAddresses();
  }

  /**
   * Knocks on this computer's own network address. A firewall that waits for the user's permission (macOS)
   * lets nothing through and says nothing, so without this the phone would just spin.
   */
  private knock(): void {
    if (this.knocking) clearTimeout(this.knocking);
    this.knocking = null;
    const host = this.addresses()[0];
    const server = this.server;
    if (!host || !server || this.port === null) return;
    const settle = (blocked: boolean) => {
      if (this.server !== server) return;
      if (blocked !== this.blocked) {
        this.blocked = blocked;
        this.changed();
      }
      if (blocked) this.knocking = setTimeout(() => this.knock(), 3_000).unref();
    };
    const req = http.get({ host, port: this.port, path: '/', timeout: KNOCK_MS, agent: false }, (res) => {
      res.resume();
      settle(false);
    });
    req.on('timeout', () => {
      req.destroy();
      settle(true);
    });
    // Refused or unreachable: the network changed, which is not the firewall.
    req.on('error', () => {});
  }

  private changed(): void {
    this.options.onChange(this.state());
  }

  start(): Promise<PhoneState> {
    if (this.server) return Promise.resolve(this.state());
    const ports = this.options.ports ?? PHONE_PORTS;
    const host = this.options.host ?? '0.0.0.0';
    let index = 0;
    this.error = null;
    const server = http.createServer((req, res) => {
      try {
        this.handle(req, res);
      } catch (err: unknown) {
        console.error('[phone]', err);
        if (!res.headersSent) this.json(res, 500, { ok: false });
        else res.destroy();
      }
    });
    this.server = server;
    return new Promise((resolve) => {
      server.on('error', (err: NodeJS.ErrnoException) => {
        if (this.port === null && (err.code === 'EADDRINUSE' || err.code === 'EACCES') && index + 1 < ports.length) {
          index += 1;
          server.listen(ports[index], host);
          return;
        }
        this.error = err.code ?? err.message;
        this.server = null;
        this.port = null;
        this.changed();
        resolve(this.state());
      });
      server.on('listening', () => {
        const address = server.address();
        this.port = address && typeof address === 'object' ? address.port : ports[index];
        this.knock();
        this.changed();
        resolve(this.state());
      });
      server.listen(ports[0], host);
    });
  }

  stop(): void {
    this.code = null;
    this.port = null;
    this.blocked = false;
    if (this.knocking) clearTimeout(this.knocking);
    this.knocking = null;
    const server = this.server;
    this.server = null;
    server?.close();
    server?.closeAllConnections();
    this.changed();
  }

  /** A fresh code for the QR on the computer's screen; the previous one stops working. */
  newCode(): PhoneState {
    const text = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
    this.code = { text, expiresAt: this.now() + CODE_TTL_MS, wrong: 0 };
    this.knock();
    this.changed();
    return this.state();
  }

  dropCode(): void {
    if (!this.code) return;
    this.code = null;
    this.changed();
  }

  forget(deviceId: string): PhoneState {
    this.devices = this.devices.filter((d) => d.id !== deviceId);
    this.saveDevices();
    this.changed();
    return this.state();
  }

  private liveCode(): { text: string; expiresAt: number; wrong: number } | null {
    if (this.code && (this.code.expiresAt <= this.now() || this.code.wrong >= MAX_WRONG_CODES)) this.code = null;
    return this.code;
  }

  private deviceOf(req: http.IncomingMessage): StoredDevice | null {
    const bearer = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization ?? '')?.[1];
    const token = bearer ?? cookieToken(req.headers.cookie);
    if (!/^[0-9a-f]{64}$/.test(token)) return null;
    // Comparing hashes: the time it takes says nothing about the token itself.
    const hash = sha256(token);
    const device = this.devices.find((d) => d.tokenHash === hash);
    if (!device) return null;
    const last = device.lastSeenAt ? Date.parse(device.lastSeenAt) : 0;
    if (this.now() - last > 60_000) {
      device.lastSeenAt = new Date(this.now()).toISOString();
      this.saveDevices();
      this.changed();
    }
    return device;
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!isNearby(req.socket.remoteAddress) || !isLanHost(req.headers.host, this.port)) {
      this.json(res, 403, { ok: false });
      return;
    }
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const origin = req.headers.origin;
    const isApi = url.pathname.startsWith('/api/');
    // A page from elsewhere may neither read answers (no CORS headers) nor cause a change here.
    if (isApi && req.method !== 'GET' && origin && origin !== `http://${req.headers.host}`) {
      this.json(res, 403, { ok: false });
      return;
    }
    if (!isApi) {
      this.serveWeb(req, res, url.pathname);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/pair') {
      this.pair(req, res);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/hello') {
      this.hello(res, url);
      return;
    }
    const device = this.deviceOf(req);
    if (!device) {
      this.json(res, 401, { ok: false });
      return;
    }
    this.api(req, res, url, device);
  }

  /**
   * A phone app asks this before it sends its token anywhere: on another network something else can sit at
   * this computer's address. The phone names itself with a part of a hash of its token's hash; the answer is
   * signed with that hash, which only the computer it was paired with has. (D-050)
   */
  private hello(res: http.ServerResponse, url: URL): void {
    const [id, nonce] = [url.searchParams.get('id') ?? '', url.searchParams.get('nonce') ?? ''];
    if (!/^[0-9a-f]{16}$/.test(id) || !/^[0-9a-f]{32}$/.test(nonce)) {
      this.json(res, 400, { ok: false });
      return;
    }
    const device = this.devices.find((d) => sha256(d.tokenHash).startsWith(id));
    const proof = device && crypto.createHmac('sha256', device.tokenHash).update(nonce).digest('hex');
    this.json(res, 200, { ok: true, app: 'VaultClip', known: Boolean(device), proof });
  }

  private pair(req: http.IncomingMessage, res: http.ServerResponse): void {
    const from = req.socket.remoteAddress ?? '';
    if (!this.pairLimiter.allow(from)) {
      this.json(res, 429, { ok: false, reason: 'slow_down' });
      return;
    }
    this.readJson(req, res, (body) => {
      const { code, name } = body as { code?: unknown; name?: unknown };
      const live = this.liveCode();
      const given = typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
      if (!live || given.length !== CODE_LENGTH || !crypto.timingSafeEqual(Buffer.from(sha256(given)), Buffer.from(sha256(live.text)))) {
        if (live) live.wrong += 1;
        this.json(res, 403, { ok: false, reason: live ? 'wrong_code' : 'expired' });
        return;
      }
      this.code = null;
      const token = crypto.randomBytes(32).toString('hex');
      const at = new Date(this.now()).toISOString();
      const label = typeof name === 'string' ? name.replace(/\p{C}/gu, '').trim().slice(0, 40) : '';
      this.devices.push({ id: crypto.randomUUID(), name: label || 'Phone', createdAt: at, lastSeenAt: at, tokenHash: sha256(token) });
      this.saveDevices();
      res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);
      this.changed();
      // The phone apps keep the token themselves (their share sheet has no cookies).
      this.json(res, 200, { ok: true, token, hosts: this.hosts() });
    });
  }

  /** Every address this computer answers to. Routers hand out new numbers; the .local name stays. */
  private hosts(): string[] {
    const name = os.hostname().replace(/\.local$/i, '');
    const local = /^[a-z0-9-]{1,63}$/i.test(name) ? [`${name.toLowerCase()}.local`] : [];
    return [...this.addresses(), ...local].map((host) => `${host}:${this.port}`);
  }

  private api(req: http.IncomingMessage, res: http.ServerResponse, url: URL, device: StoredDevice): void {
    const settings = this.archive.getSettings();
    const id = /^\/api\/(?:thumb|media)\/([\w-]+)$/.exec(url.pathname)?.[1];
    if (id && (req.method === 'GET' || req.method === 'HEAD')) {
      const item = this.archive.getLibrary().find((x) => x.id === id);
      const thumb = url.pathname.startsWith('/api/thumb/');
      const file = thumb ? item?.thumbnailPath : item?.filePath;
      if (!item || !file) {
        this.json(res, 404, { ok: false });
        return;
      }
      if (thumb) {
        sendFile(req, res, file, { 'Cache-Control': 'private, max-age=86400' }, 'image/jpeg');
        return;
      }
      const headers: Record<string, string> = { 'Cache-Control': 'private, max-age=3600' };
      if (url.searchParams.has('download')) {
        headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(Buffer.from(item.fileName).toString()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;
      }
      sendFile(req, res, file, headers, mimeOf(file, 'video/mp4'));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/me') {
      this.json(res, 200, {
        ok: true,
        app: 'VaultClip',
        version: this.options.version,
        language: settings.language,
        device: device.name,
        collections: settings.collections,
        hosts: this.hosts()
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/library') {
      this.library(res, url);
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/jobs') {
      this.json(res, 200, { ok: true, jobs: this.queue.getJobs().slice(0, 30).map(toPhoneJob) });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/send') {
      if (!this.sendLimiter.allow(device.id)) {
        this.json(res, 429, { ok: false, reason: 'slow_down' });
        return;
      }
      this.readJson(req, res, (body) => this.send(res, body as { url?: unknown; collection?: unknown }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/favorite') {
      this.readJson(req, res, (body) => {
        const { id: itemId, favorite } = body as { id?: unknown; favorite?: unknown };
        const updated = typeof itemId === 'string' && typeof favorite === 'boolean' ? this.archive.updateLibraryItem(itemId, { favorite }) : null;
        if (updated) this.options.onLibraryChange();
        this.json(res, updated ? 200 : 404, { ok: Boolean(updated) });
      });
      return;
    }
    // A phone app opens the page with the token it kept and trades it for the page's cookie.
    if (req.method === 'POST' && url.pathname === '/api/session') {
      const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization ?? '')?.[1];
      if (token) res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`);
      this.json(res, token ? 200 : 400, { ok: Boolean(token) });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/leave') {
      res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
      this.forget(device.id);
      this.json(res, 200, { ok: true });
      return;
    }
    this.json(res, 404, { ok: false });
  }

  private library(res: http.ServerResponse, url: URL): void {
    const query = url.searchParams.get('q') ?? '';
    const collection = url.searchParams.get('collection');
    const favorites = url.searchParams.get('favorites') === '1';
    const from = Math.max(0, Number.parseInt(url.searchParams.get('from') ?? '0', 10) || 0);
    const found = this.archive.getLibrary().filter((item) => {
      if (collection && item.collection !== collection) return false;
      if (favorites && !item.favorite) return false;
      return matches(item, query);
    });
    this.json(res, 200, {
      ok: true,
      total: found.length,
      items: found.slice(from, from + PAGE).map(toPhoneClip),
      next: from + PAGE < found.length ? from + PAGE : null
    });
  }

  private send(res: http.ServerResponse, body: { url?: unknown; collection?: unknown }): void {
    const { language, collections } = this.archive.getSettings();
    // Shared text often has words around the link ("Look at this https://…").
    const raw = typeof body.url === 'string' ? body.url.slice(0, 4000) : '';
    const link = raw.split(/\s+/).map(normalizeLinkToken).find((u) => u !== null) ?? raw;
    const problem = /^https?:\/\//i.test(link) ? linkProblem(link, language) : errorText('invalid_url', language);
    if (problem) {
      this.json(res, 400, { ok: false, error: problem });
      return;
    }
    const wanted = cleanCollection(body.collection, '');
    const job = this.queue.enqueue({ url: link, collection: collections.includes(wanted) ? wanted : undefined, source: 'phone' });
    this.json(res, job.status === 'failed' ? 400 : 200, { ok: job.status !== 'failed', job: toPhoneJob(job), error: job.error });
  }

  private serveWeb(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      this.json(res, 405, { ok: false });
      return;
    }
    const name = pathname === '/' ? 'phone.html' : pathname.slice(1);
    // Flat, known names only: nothing in the address can climb out of the folder.
    if (!/^(?:assets\/)?[\w-]+(?:\.[\w-]+)*\.(?:html|js|css|woff2|png|svg|webmanifest)$/.test(name)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const cached = name.startsWith('assets/');
    sendFile(req, res, path.join(this.options.webDir, name), {
      'Cache-Control': cached ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    });
  }

  private readJson(req: http.IncomingMessage, res: http.ServerResponse, done: (body: object) => void): void {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 16 * 1024) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', () => {
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}');
      } catch {
        body = null;
      }
      if (!body || typeof body !== 'object') {
        this.json(res, 400, { ok: false });
        return;
      }
      try {
        done(body);
      } catch (err: unknown) {
        console.error('[phone]', err);
        if (!res.headersSent) this.json(res, 500, { ok: false });
      }
    });
  }

  private json(res: http.ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(payload));
  }
}

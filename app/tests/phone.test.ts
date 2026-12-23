import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DownloadJob, EnqueueRequest, LibraryItem } from '../shared/types';
import { isLanHost, isNearby, lanAddresses, PhoneServer } from '../electron/phone';
import { parseRange } from '../electron/serveFile';

vi.mock('electron', () => ({ app: { getPath: () => '' } }));

let root: string;
let phone: PhoneServer;
let library: LibraryItem[];
let sent: EnqueueRequest[];
let now: number;
let base: string;

const make = () =>
  new PhoneServer(
    {
      getSettings: () => ({ language: 'tr', collections: ['Inbox', 'Tarif'] }),
      getLibrary: () => library,
      updateLibraryItem: (id, patch) => {
        const found = library.find((i) => i.id === id);
        return found ? Object.assign(found, patch) : null;
      }
    },
    {
      enqueue: (req) => {
        sent.push(req);
        return { id: 'j1', status: 'queued', progress: 0, url: req.url, error: undefined } as DownloadJob;
      },
      getJobs: () => []
    },
    { stateFile: path.join(root, 'phone.json'), webDir: path.join(root, 'web'), version: '2.0.0', onChange: () => {}, onLibraryChange: () => {}, ports: [0], now: () => now }
  );

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-phone-'));
  fs.mkdirSync(path.join(root, 'web', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'web', 'phone.html'), '<title>telefon</title>');
  fs.writeFileSync(path.join(root, 'web', 'assets', 'a.js'), '1');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'gizli');
  fs.writeFileSync(path.join(root, 'v.mp4'), '0123456789');
  library = Array.from({ length: 130 }, (_, i) => ({
    id: `c${i}`, videoKey: '', url: 'https://x.com/a/status/1', platform: 'twitter', creatorHandle: '@a', creatorName: 'a', title: i === 7 ? 'Işıklı gece' : `Video ${i}`,
    collection: i % 2 ? 'Tarif' : 'Inbox', tags: [], format: 'mp4', filePath: path.join(root, 'v.mp4'), fileName: 'Kedi "ş".mp4', fileSize: 10, duration: 1, thumbnailUrl: null,
    downloadedAt: '2026-12-01T00:00:00Z', source: 'app', favorite: i < 3
  }));
  sent = [];
  now = Date.parse('2026-12-23T12:00:00Z');
  phone = make();
  await phone.start();
  base = `http://127.0.0.1:${phone.state().port}`;
});
afterEach(() => {
  phone.stop();
  fs.rmSync(root, { recursive: true, force: true });
});

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
async function pair(name = 'iPhone'): Promise<Record<string, string>> {
  const { pairCode } = phone.newCode();
  const res = await post('/api/pair', { code: pairCode, name });
  expect(res.status).toBe(200);
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

describe('phone server', () => {
  it('answers only the same network, whatever the caller claims', () => {
    for (const ip of ['127.0.0.1', '::ffff:192.168.1.20', '10.0.0.4', '172.20.1.1', '169.254.3.3', '100.101.1.1', '::1', 'fe80::1', 'fd12:3456::1']) expect(isNearby(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '::ffff:88.240.1.2', '172.32.0.1', '192.169.1.1', '100.128.0.1', '2a02:e0::1', '', undefined]) expect(isNearby(ip), String(ip)).toBe(false);
  });

  it('a name with half an emoji can still be copied to the phone, and a write that fails is an answer, not a crash', async () => {
    const auth = await pair();
    library[1].fileName = 'Gece \ud83c.mp4';
    const res = await fetch(`${base}/api/media/c1?download`, { headers: auth });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('Gece');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(library[2], 'favorite', { set: () => { throw new Error('ENOSPC'); }, get: () => true });
    expect((await post('/api/favorite', { id: 'c2', favorite: false }, auth)).status).toBe(500);
    expect((await fetch(`${base}/api/me`, { headers: auth })).status).toBe(200);
    vi.restoreAllMocks();
  });

  it('shows only its own page to a phone that is not paired', async () => {
    expect(await (await fetch(`${base}/`)).text()).toContain('telefon');
    for (const url of ['/api/me', '/api/library', '/api/media/c0', '/api/thumb/c0', '/api/jobs']) expect((await fetch(base + url)).status, url).toBe(401);
    expect((await post('/api/send', { url: 'https://x.com/a/status/1' })).status).toBe(401);
    expect(sent).toEqual([]);
  });

  it('never serves a file outside its folder', async () => {
    const raw = (p: string) =>
      new Promise<{ status: number; body: string }>((resolve, reject) => {
        http.get({ host: '127.0.0.1', port: phone.state().port!, path: p }, (res) => {
          let body = '';
          res.on('data', (d) => (body += d));
          res.on('end', () => resolve({ status: res.statusCode!, body }));
        }).on('error', reject);
      });
    for (const p of ['/../secret.txt', '/assets/../../secret.txt', '/assets/%2e%2e/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt', '/phone.json', '/assets/%00']) {
      const { status, body } = await raw(p);
      expect(body, p).not.toContain('gizli');
      expect(status === 200 && !body.includes('telefon'), p).toBe(false);
    }
  });

  it('refuses names that are not this computer, and changes asked by other pages', async () => {
    const { port } = phone.state();
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: port!, path: '/', headers: { Host: `rebind.example:${port}` } }, (res) => resolve(res.statusCode)).on('error', reject);
    });
    expect(status).toBe(403);
    const auth = await pair();
    expect((await post('/api/send', { url: 'https://x.com/a/status/1' }, { ...auth, Origin: 'https://evil.example' })).status).toBe(403);
    expect(sent).toEqual([]);
    expect(isLanHost('192.168.1.20:47830', 47830)).toBe(true);
    expect(isLanHost('kaan-mac.local:47830', 47830)).toBe(true);
    for (const bad of ['192.168.1.20:1', 'evil.example:47830', 'a.local.evil.example:47830', undefined, '192.168.1.20']) expect(isLanHost(bad, 47830), String(bad)).toBe(false);
  });

  it('trades the token a phone app kept for the cookie of its page', async () => {
    const kept = await pair();
    const { hosts } = (await (await fetch(`${base}/api/me`, { headers: kept })).json()) as { hosts: string[] };
    expect(hosts.every((h) => h.endsWith(`:${phone.state().port}`))).toBe(true);
    const res = await fetch(`${base}/api/session`, { method: 'POST', headers: kept });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await fetch(`${base}/api/me`, { headers: { Cookie: cookie.split(';')[0] } })).status).toBe(200);
    expect((await fetch(`${base}/api/session`, { method: 'POST', headers: { Authorization: `Bearer ${'0'.repeat(64)}` } })).status).toBe(401);
  });

  it('proves to a phone app that it is its computer before the app shows its token', async () => {
    const token = (await pair()).Authorization.slice(7);
    const hash = createHash('sha256').update(token).digest('hex');
    const id = createHash('sha256').update(hash).digest('hex').slice(0, 16);
    const nonce = 'ab'.repeat(16);
    const ask = async (query: string) => (await fetch(`${base}/api/hello?${query}`)).json();
    expect(await ask(`id=${id}&nonce=${nonce}`)).toEqual({ ok: true, app: 'VaultClip', known: true, proof: createHmac('sha256', hash).update(nonce).digest('hex') });
    expect(await ask(`id=${'0'.repeat(16)}&nonce=${nonce}`)).toEqual({ ok: true, app: 'VaultClip', known: false });
    expect(await ask(`id=${id}`)).toEqual({ ok: false });
  });

  it('uses a code once, for ten minutes, for ten wrong tries', async () => {
    const { pairCode } = phone.newCode();
    expect(pairCode).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    expect((await post('/api/pair', { code: pairCode!.toLowerCase().replace(/(.{4})/, '$1-') })).status).toBe(200);
    expect(await (await post('/api/pair', { code: pairCode })).json()).toMatchObject({ ok: false, reason: 'expired' });
    const late = phone.newCode().pairCode;
    now += 10 * 60_000 + 1;
    expect((await post('/api/pair', { code: late })).status).toBe(403);
    expect(phone.state().pairCode).toBeNull();
    now += 60_000;
    const last = phone.newCode().pairCode;
    const statuses = [];
    for (let i = 0; i < 12; i += 1) statuses.push((await post('/api/pair', { code: 'AAAAAAAA' })).status);
    expect(statuses.filter((s) => s === 403).length).toBeLessThanOrEqual(10);
    expect(statuses).toContain(429);
    expect((await post('/api/pair', { code: last })).status).not.toBe(200);
  });

  it('gives a paired phone the archive in pages, with search and filters', async () => {
    const auth = await pair();
    const get = async (q: string) => (await (await fetch(`${base}/api/library${q}`, { headers: auth })).json()) as { total: number; items: Record<string, unknown>[]; next: number | null };
    const first = await get('');
    expect([first.total, first.items.length, first.next]).toEqual([130, 60, 60]);
    expect((await get('?from=120')).next).toBeNull();
    expect((await get('?q=isikli')).items.map((i) => i.id)).toEqual(['c7']);
    expect((await get('?collection=Tarif')).total).toBe(65);
    expect((await get('?favorites=1')).total).toBe(3);
    expect(JSON.stringify(first)).not.toContain(root);
  });

  it('streams a part of a file and offers it as a download', async () => {
    const auth = await pair();
    const part = await fetch(`${base}/api/media/c0`, { headers: { ...auth, Range: 'bytes=2-4' } });
    expect([part.status, await part.text(), part.headers.get('content-range')]).toEqual([206, '234', 'bytes 2-4/10']);
    expect((await fetch(`${base}/api/media/c0`, { headers: { ...auth, Range: 'bytes=99-' } })).status).toBe(416);
    const whole = await fetch(`${base}/api/media/c0?download`, { headers: auth });
    expect(whole.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''Kedi%20%22%C5%9F%22.mp4");
    expect((await fetch(`${base}/api/media/yok`, { headers: auth })).status).toBe(404);
    expect((await fetch(`${base}/api/thumb/c0`, { headers: auth })).status).toBe(404);
  });

  it('takes links out of shared text and explains wrong ones', async () => {
    const auth = await pair();
    const ok = await post('/api/send', { url: 'Şuna bak https://www.tiktok.com/@a/video/7300000000000000001?x=1 çok iyi', collection: 'Tarif' }, auth);
    expect(ok.status).toBe(200);
    expect(sent[0]).toMatchObject({ collection: 'Tarif', source: 'phone' });
    expect(sent[0].url).toContain('/video/7300000000000000001');
    const words = await post('/api/send', { url: 'merhaba' }, auth);
    expect(words.status).toBe(400);
    expect((await words.json()).error).toMatch(/link değil.*Paylaş|not a link.*Share/);
    const bad = await post('/api/send', { url: 'https://x.com/naval' }, auth);
    expect([bad.status, ((await bad.json()) as { error: string }).error]).toEqual([400, expect.stringContaining('video')]);
    expect((await post('/api/favorite', { id: 'c9', favorite: true }, auth)).status).toBe(200);
    expect(library[9].favorite).toBe(true);
    expect((await post('/api/favorite', { id: 'c9', favorite: 'evet' }, auth)).status).toBe(404);
  });

  it('keeps phones across restarts, stores no token, and locks a forgotten one out', async () => {
    const auth = await pair('Kaan’ın iPhone’u');
    const file = fs.readFileSync(path.join(root, 'phone.json'), 'utf-8');
    expect(file).not.toContain(auth.Authorization.slice(7));
    phone.stop();
    phone = make();
    await phone.start();
    base = `http://127.0.0.1:${phone.state().port}`;
    expect((await fetch(`${base}/api/me`, { headers: auth })).status).toBe(200);
    phone.forget(phone.state().devices[0].id);
    expect((await fetch(`${base}/api/me`, { headers: auth })).status).toBe(401);
    const again = await pair();
    expect((await post('/api/leave', {}, again)).status).toBe(200);
    expect((await fetch(`${base}/api/me`, { headers: again })).status).toBe(401);
  });
});

describe('addresses and ranges', () => {
  it('puts the home network before virtual adapters', () => {
    const v4 = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null });
    expect(lanAddresses({ lo0: [v4('127.0.0.1', true)], utun4: [v4('10.8.0.2')], bridge100: [v4('192.168.64.1')], en0: [v4('192.168.1.20')], en1: [v4('169.254.3.3')] })).toEqual(['192.168.1.20', '192.168.64.1', '10.8.0.2']);
  });
  it('reads ranges strictly', () => {
    expect(parseRange('bytes=0-', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange('bytes=5-99', 10)).toEqual({ start: 5, end: 9 });
    for (const bad of ['bytes=10-', 'bytes=5-2', 'bytes=-0', 'bytes=-', 'bytes=0-1,3-4', 'items=0-1']) expect(parseRange(bad, 10), bad).toBeNull();
  });
});

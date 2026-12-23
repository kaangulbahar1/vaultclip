import net from 'node:net';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DownloadManager } from '../electron/downloader';
import type { DownloadEngine } from '../electron/engine';
import type { AppStore } from '../electron/store';
import { LocalBridgeServer } from '../electron/bridge';

let bridge: LocalBridgeServer;
let base: string;
const enqueue = vi.fn((request: { url: string; collection?: string }) => ({ id: 'job', status: 'queued', ...request }));

beforeEach(async () => {
  const free = await new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const store = { getSettings: () => ({ language: 'tr', collections: ['Inbox', 'Tarif'], bridgePort: free }), getLibrary: () => [{ id: 'here' }] };
  bridge = new LocalBridgeServer(store as unknown as AppStore, {} as DownloadEngine, { enqueue, getJobs: () => [] } as unknown as DownloadManager);
  bridge.start();
  await vi.waitFor(() => expect(bridge.getPort()).toBe(free));
  base = `http://127.0.0.1:${free}`;
});
afterEach(() => {
  bridge.stop();
  enqueue.mockClear();
});

const post = (pathname: string, body: unknown) =>
  fetch(`${base}${pathname}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'none' }, body: JSON.stringify(body) });

it('drops a collection the extension remembers but the app no longer has', async () => {
  await post('/download', { url: 'https://x.com/a/status/1', collection: 'Tarif' });
  await post('/download', { url: 'https://x.com/a/status/2', collection: 'Eski ad' });
  expect(enqueue.mock.calls.map(([request]) => request.collection)).toEqual(['Tarif', undefined]);
});

it('says when a saved clip is no longer in the archive', async () => {
  expect((await post('/open', { itemId: 'here' })).status).toBe(200);
  expect((await post('/open', { itemId: 'gone' })).status).toBe(404);
});

it('answers a broken address instead of falling over', async () => {
  const answer = await new Promise<string>((resolve, reject) => {
    const socket = net.connect(Number(new URL(base).port), '127.0.0.1', () => socket.write('GET // HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n'));
    let text = '';
    socket.on('data', (chunk) => (text += chunk)).on('end', () => resolve(text)).on('error', reject);
  });
  expect(answer).toMatch(/^HTTP\/1\.1 400/);
  expect((await fetch(`${base}/health`)).status).toBe(403);
});

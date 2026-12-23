import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, DownloadJob, LibraryItem } from '../shared/types';
import type { DownloadEngine, VideoMetadata } from '../electron/engine';
import { DownloadManager, findExistingDownload, trimJobs } from '../electron/downloader';
import { AppQuittingError } from '../electron/ytdlpProcesses';
import type { AppStore } from '../electron/store';

interface FakeStore extends AppStore {
  library: LibraryItem[];
}

function makeItem(overrides: Partial<LibraryItem>): LibraryItem {
  return {
    id: crypto.randomUUID(),
    videoKey: 'tiktok:1:mp4',
    url: 'https://www.tiktok.com/@user/video/1',
    platform: 'tiktok',
    creatorHandle: '@user',
    creatorName: 'User',
    title: 'Existing',
    collection: 'Inbox',
    tags: [],
    format: 'mp4',
    filePath: '/tmp/missing.mp4',
    fileName: 'missing.mp4',
    fileSize: 10,
    duration: 10,
    thumbnailUrl: null,
    downloadedAt: new Date().toISOString(),
    source: 'app',
    ...overrides
  };
}

function createFakeStore(downloadRoot: string, initial: LibraryItem[] = []): FakeStore {
  const library = [...initial];
  const settings: AppSettings = {
    downloadRoot,
    organizationPreset: 'platform_creator',
    defaultCollection: 'Inbox',
    defaultFormat: 'mp4',
    collections: ['Inbox'],
    rules: [],
    autoWatchClipboard: false,
    autoDownloadOnPaste: true,
    minimizeToTray: true,
    notifyOnComplete: false,
    launchAtStartup: false,
    cookiesBrowser: 'none',
    cookiesFilePath: '',
    quality: 'best',
    bridgePort: 47821,
    language: 'tr'
  };
  const store = {
    library,
    getSettings: () => ({ ...settings }),
    getLibrary: () => [...library],
    findByVideoKey: (key: string) => library.find((item) => item.videoKey === key && fs.existsSync(item.filePath)),
    addLibraryItem: (item: LibraryItem) => {
      library.push(item);
      return [...library];
    },
    updateLibraryItem: (id: string, patch: Partial<LibraryItem>) => {
      const idx = library.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      library[idx] = { ...library[idx], ...patch };
      return library[idx];
    },
    removeLibraryItems: (ids: ReadonlySet<string>) => {
      library.splice(0, library.length, ...library.filter((item) => !ids.has(item.id)));
    }
  };
  return store as unknown as FakeStore;
}

interface FakeEngine {
  fetchMetadata: () => Promise<VideoMetadata>;
  downloadToDir: ReturnType<typeof vi.fn>;
  extractFrame: ReturnType<typeof vi.fn>;
  readDuration: ReturnType<typeof vi.fn>;
}

function createFakeEngine(meta: VideoMetadata, withThumbnail: boolean): FakeEngine {
  const downloadToDir = vi.fn(async (_url: string, stagingDir: string, format: string) => {
    fs.mkdirSync(stagingDir, { recursive: true });
    const ext = format === 'mp3' ? 'mp3' : 'mp4';
    const media = path.join(stagingDir, `${meta.id}_00001.${ext}`);
    fs.writeFileSync(media, 'media-bytes');
    const thumbnails: string[] = [];
    if (withThumbnail) {
      const thumb = path.join(stagingDir, `${meta.id}_00001.jpg`);
      fs.writeFileSync(thumb, 'thumb-bytes');
      thumbnails.push(thumb);
    }
    return { files: [media], thumbnails, transcript: '' };
  });

  const extractFrame = vi.fn(async (_input: string, output: string) => {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, 'frame-bytes');
    return true;
  });

  return {
    fetchMetadata: async () => meta,
    downloadToDir,
    extractFrame,
    readDuration: vi.fn(async () => 12)
  };
}

function makeMeta(id: string): VideoMetadata {
  return {
    id,
    title: 'Test Video',
    creatorHandle: '@tester',
    creatorName: 'Tester',
    duration: 12,
    thumbnailUrl: 'https://cdn.example.com/thumb.jpg',
    uploadDate: new Date(2026, 0, 5),
    tags: []
  };
}

async function waitForJob(
  manager: DownloadManager,
  id: string,
  timeoutMs = 3000
): Promise<DownloadJob> {
  const started = Date.now();
  for (;;) {
    const job = manager.getJobs().find((j) => j.id === id);
    if (job && (job.status === 'completed' || job.status === 'duplicate' || job.status === 'failed')) {
      return job;
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`job ${id} did not finish in time: ${JSON.stringify(job)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('findExistingDownload', () => {
  const item = (videoKey: string): LibraryItem => makeItem({ videoKey });
  const lookup = (items: LibraryItem[]) => ({
    findByVideoKey: (key: string) => items.find((x) => x.videoKey === key)
  });

  it('matches the plain key', () => {
    const found = findExistingDownload(lookup([item('youtube:abc:mp4')]), 'youtube:abc', 'mp4');
    expect(found?.videoKey).toBe('youtube:abc:mp4');
  });

  it('matches the first file of a carousel', () => {
    const found = findExistingDownload(lookup([item('instagram:ABC123:mp4:1')]), 'instagram:ABC123', 'mp4');
    expect(found?.videoKey).toBe('instagram:ABC123:mp4:1');
  });

  it('matches the legacy bare key for mp4', () => {
    const found = findExistingDownload(lookup([item('twitter:123')]), 'twitter:123', 'mp4');
    expect(found?.videoKey).toBe('twitter:123');
  });

  it('does not match a bare key for mp3', () => {
    expect(findExistingDownload(lookup([item('twitter:123')]), 'twitter:123', 'mp3')).toBeUndefined();
  });

  it('returns undefined when nothing matches', () => {
    expect(findExistingDownload(lookup([]), 'reddit:abc', 'mp4')).toBeUndefined();
  });
});

describe('DownloadManager', () => {
  it('ends a tiktok short link as duplicate after metadata resolves the canonical key', async () => {
    const existingFile = path.join(tmpDir, 'existing.mp4');
    fs.writeFileSync(existingFile, 'existing');
    const store = createFakeStore(tmpDir, [
      makeItem({
        videoKey: 'tiktok:7300000000000000001:mp4',
        filePath: existingFile,
        title: 'Already here',
        creatorHandle: '@already'
      })
    ]);
    const engine = createFakeEngine(makeMeta('7300000000000000001'), true);
    const manager = new DownloadManager(
      store,
      engine as unknown as DownloadEngine,
      path.join(tmpDir, 'thumbs')
    );

    const queued = manager.enqueue({ url: 'https://vm.tiktok.com/ZMabcdef/', source: 'extension' });
    const job = await waitForJob(manager, queued.id);

    expect(job.status).toBe('duplicate');
    expect(job.progress).toBe(100);
    expect(job.title).toBe('Already here');
    expect(job.filePath).toBe(existingFile);
    expect(engine.downloadToDir).not.toHaveBeenCalled();
  });

  it('detects an existing carousel item before starting the job', () => {
    const existingFile = path.join(tmpDir, 'carousel.mp4');
    fs.writeFileSync(existingFile, 'existing');
    const store = createFakeStore(tmpDir, [
      makeItem({
        videoKey: 'instagram:ABC123:mp4:1',
        platform: 'instagram',
        filePath: existingFile
      })
    ]);
    const engine = createFakeEngine(makeMeta('ABC123'), true);
    const manager = new DownloadManager(
      store,
      engine as unknown as DownloadEngine,
      path.join(tmpDir, 'thumbs')
    );

    const job = manager.enqueue({ url: 'https://www.instagram.com/p/ABC123/', source: 'app' });

    expect(job.status).toBe('duplicate');
    expect(engine.downloadToDir).not.toHaveBeenCalled();
  });

  it('downloads anyway when force is set', async () => {
    const existingFile = path.join(tmpDir, 'existing.mp4');
    fs.writeFileSync(existingFile, 'existing');
    const store = createFakeStore(tmpDir, [
      makeItem({ videoKey: 'tiktok:7300000000000000001:mp4', filePath: existingFile })
    ]);
    const engine = createFakeEngine(makeMeta('7300000000000000001'), true);
    const manager = new DownloadManager(
      store,
      engine as unknown as DownloadEngine,
      path.join(tmpDir, 'thumbs')
    );

    const queued = manager.enqueue({ url: 'https://vm.tiktok.com/ZMabcdef/', force: true, source: 'app' });
    const job = await waitForJob(manager, queued.id);

    expect(job.status).toBe('completed');
    expect(engine.downloadToDir).toHaveBeenCalledTimes(1);
  });

  it('puts a clip downloaded again in the place of the one whose file is gone', async () => {
    const lost = makeItem({ id: 'lost', videoKey: 'tiktok:7300000000000000001:mp4', filePath: path.join(tmpDir, 'gone.mp4'), favorite: true });
    const store = createFakeStore(tmpDir, [lost]);
    const engine = createFakeEngine(makeMeta('7300000000000000001'), true);
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));

    const queued = manager.enqueue({ url: 'https://www.tiktok.com/@a/video/7300000000000000001', source: 'app' });
    expect((await waitForJob(manager, queued.id)).status).toBe('completed');
    expect(store.library).toHaveLength(1);
    expect(store.library[0].id).not.toBe('lost');
    expect(store.library[0].favorite).toBe(true);
  });

  it('keeps the record of a lost clip when downloading it again fails', async () => {
    const lost = makeItem({ id: 'lost', videoKey: 'tiktok:7300000000000000001:mp4', filePath: path.join(tmpDir, 'gone.mp4') });
    const store = createFakeStore(tmpDir, [lost]);
    const engine = createFakeEngine(makeMeta('7300000000000000001'), true);
    engine.downloadToDir.mockRejectedValue(new Error('ERROR: Video unavailable'));
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));

    const queued = manager.enqueue({ url: 'https://www.tiktok.com/@a/video/7300000000000000001', source: 'app' });
    expect((await waitForJob(manager, queued.id)).status).toBe('failed');
    expect(store.library.map((x) => x.id)).toEqual(['lost']);
  });

  it.each([
    ['@tester', 'Tarif'], // the account itself
    ['@test', 'Inbox'], // a rule made for another account whose name starts the same
    ['test', 'Tarif'] // a plain word also matches a part of a name
  ])('rule "%s" sends a clip of @tester to %s', async (match, expected) => {
    const store = createFakeStore(tmpDir);
    const settings = store.getSettings();
    store.getSettings = () => ({ ...settings, collections: ['Inbox', 'Tarif'], rules: [{ id: 'r', match, collection: 'Tarif' }] });
    const manager = new DownloadManager(store, createFakeEngine(makeMeta('5'), true) as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));

    const queued = manager.enqueue({ url: 'https://x.com/tester/status/5', source: 'app' });
    expect((await waitForJob(manager, queued.id)).status).toBe('completed');
    expect(store.library[0].collection).toBe(expected);
  });

  it('stores the yt-dlp thumbnail for a fresh download without calling extractFrame', async () => {
    const thumbsDir = path.join(tmpDir, 'thumbs');
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('999'), true);
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, thumbsDir);

    const queued = manager.enqueue({
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      source: 'app'
    });
    const job = await waitForJob(manager, queued.id);

    expect(job.status).toBe('completed');
    const item = store.library[store.library.length - 1];
    const expectedThumb = path.join(thumbsDir, `${item.id}.jpg`);
    expect(item.thumbnailPath).toBe(expectedThumb);
    expect(fs.existsSync(expectedThumb)).toBe(true);
    expect(engine.extractFrame).not.toHaveBeenCalled();
  });

  it('extracts a frame when yt-dlp produced no thumbnail', async () => {
    const thumbsDir = path.join(tmpDir, 'thumbs');
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('1000'), false);
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, thumbsDir);

    const queued = manager.enqueue({
      url: 'https://www.youtube.com/watch?v=zzzzzzzzzzz',
      source: 'app'
    });
    const job = await waitForJob(manager, queued.id);

    expect(job.status).toBe('completed');
    const item = store.library[store.library.length - 1];
    const expectedThumb = path.join(thumbsDir, `${item.id}.jpg`);
    expect(engine.extractFrame).toHaveBeenCalledTimes(1);
    expect(engine.extractFrame.mock.calls[0][0]).toBe(item.filePath);
    expect(engine.extractFrame.mock.calls[0][1]).toBe(expectedThumb);
    expect(item.thumbnailPath).toBe(expectedThumb);
  });

  it('refuses a YouTube channel or playlist link without starting yt-dlp (VC-065)', () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('1'), false);
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));

    for (const url of ['https://www.youtube.com/@mkbhd', 'https://www.youtube.com/playlist?list=PL1', 'https://www.reddit.com/r/videos/']) {
      const job = manager.enqueue({ url, source: 'clipboard' });
      expect(job.status).toBe('failed');
      expect(job.errorCode).toBe('not_a_video');
      expect(job.error).toMatch(/videoya gitmiyor/);
    }
    const other = manager.enqueue({ url: 'https://example.com/a', source: 'app' });
    expect(other.errorCode).toBe('unsupported_site');
    const bad = manager.enqueue({ url: 'ftp://example.com/a', source: 'app' });
    expect(bad.errorCode).toBe('invalid_url');
    expect(engine.downloadToDir).not.toHaveBeenCalled();
  });

  it('progress never goes back while yt-dlp restarts per stream, and a failure keeps its code (VC-058, VC-068)', async () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('2000'), false);
    const seen: number[] = [];
    engine.downloadToDir.mockImplementationOnce(
      async (_u: string, _d: string, _f: string, _s: unknown, onProgress: (p: number) => void) => {
        for (const p of [10, 41, 100, 0, 30, 100]) onProgress(p);
        throw new Error('ERROR: [twitter] 1: No video could be found in this tweet');
      }
    );
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));
    manager.subscribe(() => {
      const j = manager.getJobs()[0];
      if (j && j.status === 'downloading') seen.push(j.progress);
    });
    const queued = manager.enqueue({ url: 'https://x.com/a/status/2000', source: 'app' });
    const job = await waitForJob(manager, queued.id);

    expect(seen.length).toBeGreaterThan(3);
    expect(seen.every((v, i) => i === 0 || v >= seen[i - 1])).toBe(true);
    expect(job.status).toBe('failed');
    expect(job.errorCode).toBe('no_video');
    expect(job.error).toBe('Bu gönderide video yok.');
  });

  it('at quit: no direct-download fallback and no queued job starts (VC-065)', async () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('3000'), false);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetchMetadata = vi.fn(async () => {
      await gate;
      throw new AppQuittingError();
    });
    (engine as unknown as { fetchMetadata: typeof fetchMetadata }).fetchMetadata = fetchMetadata;
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));
    const a = manager.enqueue({ url: 'https://x.com/a/status/3001', source: 'app' });
    const b = manager.enqueue({ url: 'https://x.com/a/status/3002', source: 'app' });
    const c = manager.enqueue({ url: 'https://x.com/a/status/3003', source: 'app' });
    expect(fetchMetadata).toHaveBeenCalledTimes(2);

    manager.stop();
    release();
    await waitForJob(manager, a.id);
    await waitForJob(manager, b.id);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(engine.downloadToDir).not.toHaveBeenCalled();
    expect(fetchMetadata).toHaveBeenCalledTimes(2);
    expect(manager.getJobs().find((j) => j.id === c.id)?.status).toBe('queued');
  });

  it('a job whose start throws unexpectedly fails once instead of being picked again forever', async () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('4000'), false);
    const manager = new DownloadManager(store, engine as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));
    let calls = 0;
    const realGetSettings = store.getSettings;
    (store as unknown as { getSettings: () => unknown }).getSettings = () => {
      calls += 1;
      if (calls >= 2) throw new Error('settings unreadable');
      return realGetSettings();
    };
    const queued = manager.enqueue({ url: 'https://x.com/a/status/4000', source: 'app' });
    const job = await waitForJob(manager, queued.id);
    expect(job.status).toBe('failed');
    expect(job.errorCode).toBe('unknown');
    expect(job.errorDetail).toMatch(/settings unreadable/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBeLessThan(10);
  });

  const idle = () => new Promise((r) => setTimeout(r, 20));
  const loginError = new Error('ERROR: [twitter] Login required. Use --cookies');

  it('reads a post without the account first, and lends the session only when it is refused', async () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('9001'), true);
    const metadata = vi.fn(async (_u: string, _s: unknown, o: { cookiesFile?: string }) => {
      if (!o.cookiesFile) throw loginError;
      return makeMeta('9001');
    });
    const release = vi.fn();
    const lend = vi.fn(async () => ({ file: '/tmp/session.txt', release }));
    const manager = new DownloadManager(store, { ...engine, fetchMetadata: metadata } as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'), lend);
    const job = await waitForJob(manager, manager.enqueue({ url: 'https://x.com/a/status/9001' }).id);
    expect(job.status).toBe('completed');
    expect(metadata.mock.calls.map((c) => c[2].cookiesFile)).toEqual([undefined, '/tmp/session.txt']);
    expect(engine.downloadToDir.mock.calls[0].at(-1)).toMatchObject({ cookiesFile: '/tmp/session.txt' });
    expect(lend).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('says a login is needed when nobody signed in, and never lends for another error', async () => {
    const store = createFakeStore(tmpDir);
    const lend = vi.fn(async () => null);
    const failing = (err: Error) => ({ ...createFakeEngine(makeMeta('1'), true), fetchMetadata: async () => { throw err; }, downloadToDir: vi.fn(async () => { throw err; }) }) as unknown as DownloadEngine;
    const needs = new DownloadManager(store, failing(loginError), path.join(tmpDir, 'thumbs'), lend);
    expect(await waitForJob(needs, needs.enqueue({ url: 'https://x.com/a/status/9002' }).id)).toMatchObject({ status: 'failed', errorCode: 'login_required' });
    expect(lend).toHaveBeenCalledTimes(1);
    const gone = new DownloadManager(store, failing(new Error('HTTP Error 404: Not Found')), path.join(tmpDir, 'thumbs'), lend);
    expect(await waitForJob(gone, gone.enqueue({ url: 'https://x.com/a/status/9003' }).id)).toMatchObject({ status: 'failed', errorCode: 'not_found' });
    expect(lend).toHaveBeenCalledTimes(1);
  });

  it('cancels a running job for good and frees its place in the queue', async () => {
    const store = createFakeStore(tmpDir);
    const engine = createFakeEngine(makeMeta('1'), true);
    let progress!: (p: number) => void;
    const hanging = vi.fn((_u: string, _d: string, _f: string, _s: unknown, onProgress: (p: number) => void, o: { signal: AbortSignal }) => {
      progress = onProgress;
      return new Promise((_resolve, reject) => o.signal.addEventListener('abort', () => reject(new Error('killed'))));
    });
    const manager = new DownloadManager(store, { ...engine, downloadToDir: hanging } as unknown as DownloadEngine, path.join(tmpDir, 'thumbs'));
    const ids = [1, 2, 3].map((n) => manager.enqueue({ url: `https://x.com/a/status/${n}000000` }).id);
    await vi.waitFor(() => expect(hanging).toHaveBeenCalledTimes(2));
    manager.cancelJob(ids[0]);
    progress(50);
    await vi.waitFor(() => expect(hanging).toHaveBeenCalledTimes(3));
    const byId = (id: string) => manager.getJobs().find((j) => j.id === id)!;
    expect(byId(ids[0]).status).toBe('cancelled');
    manager.cancelJob(ids[2]);
    manager.cancelJob(ids[1]);
    await idle();
    expect(manager.getJobs().map((j) => j.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(store.library).toEqual([]);
    expect(fs.existsSync(path.join(tmpDir, '.tmp', ids[0]))).toBe(false);
    expect(manager.retryJob(ids[0])?.status).toBe('queued');
    expect(manager.getJobs()).toHaveLength(3);
  });

  it('writes waiting links down and queues them again in the same order', async () => {
    let file: { url: string }[] = [];
    const store = Object.assign(createFakeStore(tmpDir), { writeQueue: (q: { url: string }[]) => { file = q; }, readQueue: () => file });
    const never = { ...createFakeEngine(makeMeta('1'), true), fetchMetadata: () => new Promise(() => {}) } as unknown as DownloadEngine;
    const first = new DownloadManager(store as unknown as AppStore, never, path.join(tmpDir, 'thumbs'));
    for (const n of [1, 2, 3]) first.enqueue({ url: `https://x.com/a/status/${n}000000` });
    first.stop();
    expect(file.map((q) => q.url.slice(-7))).toEqual(['3000000', '2000000', '1000000']);
    const second = new DownloadManager(store as unknown as AppStore, never, path.join(tmpDir, 'thumbs'));
    expect(second.resumeQueue()).toBe(3);
    expect(second.getJobs().map((j) => j.url.slice(-7))).toEqual(['3000000', '2000000', '1000000']);
    second.stop();
  });

  it('keeps every waiting job when the list is shortened', () => {
    const jobs = Array.from({ length: 10 }, (_, i) => ({ id: String(i), status: i % 2 ? 'completed' : 'queued' })) as DownloadJob[];
    expect(trimJobs(jobs, 7).map((j) => j.id)).toEqual(['0', '1', '2', '3', '4', '6', '8']);
    expect(trimJobs(jobs, 2).every((j) => j.status === 'queued')).toBe(true);
  });
});

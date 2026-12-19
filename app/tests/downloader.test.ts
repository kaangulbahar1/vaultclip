import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, DownloadJob, LibraryItem } from '../shared/types';
import type { DownloadEngine, VideoMetadata } from '../electron/engine';
import { DownloadManager, findExistingDownload } from '../electron/downloader';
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
    }
  };
  return store as unknown as FakeStore;
}

interface FakeEngine {
  fetchMetadata: () => Promise<VideoMetadata>;
  downloadToDir: ReturnType<typeof vi.fn>;
  extractFrame: ReturnType<typeof vi.fn>;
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
    extractFrame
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
});

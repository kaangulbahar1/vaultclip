import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { classifyError, errorText, JobErrorCode } from '../shared/errors';
import { AppSettings, DownloadFormat, DownloadJob, EnqueueRequest, LibraryItem } from '../shared/types';
import { cleanCollection, cleanFormat, cleanTags } from './guards';
import { JobCancelledError, type DownloadEngine, type VideoMetadata } from './engine';
import { buildOrganizedPath, detectPlatform, extractVideoKey, isSupportedSocialUrl } from './organizer';
import { createProgressTracker, matchThumbnail } from './parse';
import type { AppStore } from './store';
import { AppQuittingError } from './ytdlpProcesses';
import { readJpegSize, thumbPathFor } from './thumbs';

type Listener = () => void;
type CompleteListener = (item: LibraryItem) => void;

export const MAX_URL_LENGTH = 2048;

export interface VideoKeyLookup {
  findByVideoKey(key: string): LibraryItem | undefined;
}

/**
 * Finds an already downloaded item for a video key. Carousel items are stored as
 * `key:format:N`, so the first file of a multi-file post must be checked too.
 */
export function findExistingDownload(
  store: VideoKeyLookup,
  baseKey: string,
  format: DownloadFormat
): LibraryItem | undefined {
  const exact = store.findByVideoKey(`${baseKey}:${format}`);
  if (exact) return exact;
  const carousel = store.findByVideoKey(`${baseKey}:${format}:1`);
  if (carousel) return carousel;
  if (format === 'mp4') {
    return store.findByVideoKey(baseKey);
  }
  return undefined;
}

/** Returns a human readable error, or null when the url is safe to hand to yt-dlp. */
export function validateSourceUrl(rawUrl: string): string | null {
  if (!rawUrl) return 'URL is required';
  if (rawUrl.length > MAX_URL_LENGTH) {
    return `URL is longer than ${MAX_URL_LENGTH} characters`;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'URL is not valid';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only http:// and https:// URLs are supported';
  }
  return null;
}

export function moveFileSafe(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      try {
        fs.copyFileSync(src, dest);
        fs.unlinkSync(src);
      } catch (failed: unknown) {
        // Half a copy, or a second copy of a file that is in use: the original stays the only one.
        fs.rmSync(dest, { force: true });
        throw failed;
      }
    } else {
      throw err;
    }
  }
}

export function getUniqueFilePath(targetPath: string): string {
  if (!fs.existsSync(targetPath)) return targetPath;
  const parsed = path.parse(targetPath);
  let counter = 2;
  while (counter < 1000) {
    const candidate = path.join(parsed.dir, `${parsed.name}_${counter}${parsed.ext}`);
    if (!fs.existsSync(candidate)) return candidate;
    counter += 1;
  }
  return path.join(parsed.dir, `${parsed.name}_${Date.now()}${parsed.ext}`);
}

export function friendlyError(raw: string, lang: 'tr' | 'en'): string {
  return errorText(classifyError(raw), lang);
}

export function errorDetail(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('ERROR:'));
  const text = (lines.length > 0 ? lines.join('\n') : raw).trim();
  return text.length > 600 ? text.slice(-600) : text;
}

function resolveCollectionByRules(
  requestedCollection: string,
  settings: AppSettings,
  creatorHandle: string,
  platform: string
): string {
  const isDefault = !requestedCollection || requestedCollection === settings.defaultCollection || requestedCollection === 'Inbox';
  if (!isDefault || !settings.rules || settings.rules.length === 0) {
    return requestedCollection || settings.defaultCollection || 'Inbox';
  }
  const needleCreator = creatorHandle.toLowerCase();
  const needlePlatform = platform.toLowerCase();
  for (const rule of settings.rules) {
    const m = rule.match.trim().toLowerCase();
    if (!m) continue;
    // "@ali" is that account only; a plain word also matches a part of a name ("@alicooks").
    const creatorMatches = m.startsWith('@') ? needleCreator.replace(/^@?/, '@') === m : needleCreator.includes(m);
    if (creatorMatches || needlePlatform === m) {
      return rule.collection;
    }
  }
  return requestedCollection || settings.defaultCollection || 'Inbox';
}

const ACTIVE_STATUSES = new Set(['queued', 'fetching_info', 'downloading', 'organizing']);
const MAX_JOBS = 200;

/** Keeps the list short by dropping the oldest finished rows; a waiting job is never dropped. */
export function trimJobs(jobs: DownloadJob[], max = MAX_JOBS): DownloadJob[] {
  let extra = jobs.length - max;
  if (extra <= 0) return jobs;
  const kept: DownloadJob[] = [];
  for (let i = jobs.length - 1; i >= 0; i -= 1) {
    if (extra > 0 && !ACTIVE_STATUSES.has(jobs[i].status)) extra -= 1;
    else kept.push(jobs[i]);
  }
  return kept.reverse();
}

/** Lends a cookie file of the in-app session for one run; `release` deletes it. Null = not signed in. */
export type SessionCookies = (platform: DownloadJob['platform']) => Promise<{ file: string; release: () => void } | null>;

// Errors a signed-in session can fix. Everything else fails the same way with or without cookies.
const LOGIN_CODES = new Set<JobErrorCode>(['login_required', 'private']);

export class DownloadManager {
  private jobs: DownloadJob[] = [];
  private activeCount = 0;
  private readonly maxConcurrency = 2;
  private listeners = new Set<Listener>();
  private completeListeners = new Set<CompleteListener>();
  private stopped = false;
  private readonly running = new Map<string, AbortController>();
  private savedQueue = '';

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly thumbsDir: string,
    private readonly sessionCookies: SessionCookies = async () => null
  ) {}

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onComplete(listener: CompleteListener): () => void {
    this.completeListeners.add(listener);
    return () => {
      this.completeListeners.delete(listener);
    };
  }

  private emit(): void {
    this.saveQueue();
    for (const listener of this.listeners) {
      listener();
    }
  }

  // Waiting and running links survive a quit or a crash: they are written down whenever the set
  // changes (not on every progress step) and queued again at the next start.
  private saveQueue(): void {
    if (this.stopped || typeof this.store.writeQueue !== 'function') return;
    const queue = this.jobs
      .filter((j) => ACTIVE_STATUSES.has(j.status))
      .map((j) => ({ url: j.url, collection: j.collection, format: j.format, tags: j.tags, source: j.source, force: Boolean(j.force) }));
    const key = JSON.stringify(queue);
    if (key === this.savedQueue) return;
    this.savedQueue = key;
    this.store.writeQueue(queue);
  }

  /** Queues what was still waiting when the app last closed. */
  resumeQueue(): number {
    const queue = this.store.readQueue();
    // Newest first in the file; enqueue puts each new job on top.
    for (const req of [...queue].reverse()) this.enqueue(req);
    return queue.length;
  }

  /** At quit (VC-065): no queued job starts any more. */
  stop(): void {
    this.stopped = true;
  }

  getJobs(): DownloadJob[] {
    return [...this.jobs];
  }

  clearFinishedJobs(): void {
    this.jobs = this.jobs.filter(
      (j) => j.status === 'queued' || j.status === 'fetching_info' || j.status === 'downloading' || j.status === 'organizing'
    );
    this.emit();
  }

  removeJob(id: string): void {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return;
    const status = this.jobs[idx].status;
    if (status === 'queued' || status === 'fetching_info' || status === 'downloading' || status === 'organizing') {
      return;
    }
    this.jobs.splice(idx, 1);
    this.emit();
  }

  /** Stops a waiting or running job. Its staging folder is removed when the run ends. Once the file is
   *  being filed there is nothing left to stop: the clip arrives a moment later. */
  cancelJob(id: string): void {
    const job = this.jobs.find((j) => j.id === id);
    if (!job || !ACTIVE_STATUSES.has(job.status) || job.status === 'organizing') return;
    const controller = this.running.get(id);
    this.updateJob(id, { status: 'cancelled', speed: undefined, eta: undefined });
    controller?.abort();
  }

  retryJob(id: string): DownloadJob | null {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return null;
    const oldJob = this.jobs[idx];
    if (oldJob.status !== 'failed' && oldJob.status !== 'cancelled') return null;
    this.jobs.splice(idx, 1);
    return this.enqueue({
      url: oldJob.url,
      collection: oldJob.collection,
      format: oldJob.format,
      tags: oldJob.tags,
      source: oldJob.source
    });
  }

  enqueue(req: EnqueueRequest): DownloadJob {
    const cleanUrl = String(req.url || '').trim().slice(0, 2048);
    const settings = this.store.getSettings();
    const platform = detectPlatform(cleanUrl);
    // Requests also arrive from the extension over the bridge: never trust their shape.
    const collection = cleanCollection(req.collection, (settings.defaultCollection || 'Inbox').trim());
    const format = cleanFormat(req.format, settings.defaultFormat || 'mp4');
    const tags = cleanTags(req.tags);
    const source = req.source || 'app';

    // Geçersiz adres, desteklenmeyen site ya da videoya gitmeyen link (profil, kanal, oynatma listesi;
    // VC-065): iş başlatmadan anlaşılır bir başarısız kayıt oluştur. The window and the bridge check the
    // same rules first; this is the last gate (clipboard, an older extension, a direct IPC call).
    const invalidCode: JobErrorCode | null = validateSourceUrl(cleanUrl)
      ? 'invalid_url'
      : platform === 'other'
        ? 'unsupported_site'
        : !isSupportedSocialUrl(cleanUrl)
          ? 'not_a_video'
          : null;
    if (invalidCode) {
      const failedJob: DownloadJob = {
        id: crypto.randomUUID(),
        url: cleanUrl,
        platform,
        collection,
        format,
        tags,
        source,
        status: 'failed',
        progress: 0,
        error: errorText(invalidCode, settings.language),
        errorCode: invalidCode,
        createdAt: new Date().toISOString()
      };
      this.jobs = trimJobs([failedJob, ...this.jobs]);
      this.emit();
      return failedJob;
    }

    const baseKey = extractVideoKey(cleanUrl, platform);
    if (!req.force) {
      const existing = findExistingDownload(this.store, baseKey, format);
      if (existing) {
        const dupJob: DownloadJob = {
          id: crypto.randomUUID(),
          url: cleanUrl,
          platform,
          collection,
          format,
          tags,
          source,
          status: 'duplicate',
          progress: 100,
          title: existing.title,
          creatorHandle: existing.creatorHandle,
          filePath: existing.filePath,
          itemId: existing.id,
          createdAt: new Date().toISOString()
        };
        this.jobs = trimJobs([dupJob, ...this.jobs]);
        this.emit();
        return dupJob;
      }

      const activeSame = this.jobs.find(
        (j) =>
          j.url === cleanUrl &&
          j.format === format &&
          (j.status === 'queued' || j.status === 'fetching_info' || j.status === 'downloading' || j.status === 'organizing')
      );
      if (activeSame) {
        return activeSame;
      }
    }

    const job: DownloadJob = {
      id: crypto.randomUUID(),
      url: cleanUrl,
      platform,
      collection,
      format,
      tags,
      source,
      status: 'queued',
      progress: 0,
      force: Boolean(req.force),
      createdAt: new Date().toISOString()
    };

    this.jobs = trimJobs([job, ...this.jobs]);
    this.emit();
    this.processQueue();
    return job;
  }

  private updateJob(id: string, patch: Partial<DownloadJob>): void {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return;
    // A cancelled job is over: late progress lines or the kill's own error must not revive it.
    if (this.jobs[idx].status === 'cancelled') return;
    this.jobs[idx] = { ...this.jobs[idx], ...patch };
    this.emit();
  }

  private processQueue(): void {
    if (this.stopped || this.activeCount >= this.maxConcurrency) return;
    const nextJob = [...this.jobs].reverse().find((j) => j.status === 'queued');
    if (!nextJob) return;

    this.activeCount += 1;
    void this.runJob(nextJob)
      .catch((err: unknown) => {
        // runJob handles its own errors; anything else must still end the job, or the queue would
        // pick the same job again forever.
        const current = this.jobs.find((j) => j.id === nextJob.id);
        if (current && ACTIVE_STATUSES.has(current.status)) {
          let language: AppSettings['language'] = 'tr';
          try {
            language = this.store.getSettings().language;
          } catch {
            // keep the default
          }
          this.updateJob(nextJob.id, {
            status: 'failed',
            errorCode: 'unknown',
            error: errorText('unknown', language),
            errorDetail: err instanceof Error ? err.message : String(err)
          });
        }
      })
      .finally(() => {
        this.activeCount -= 1;
        this.processQueue();
      });
  }

  private async runJob(job: DownloadJob): Promise<void> {
    const settings = this.store.getSettings();
    const stagingDir = path.join(settings.downloadRoot, '.tmp', job.id);
    const controller = new AbortController();
    this.running.set(job.id, controller);
    let cookies: Awaited<ReturnType<SessionCookies>> = null;
    // Public posts are always read without the user's account. Only when a post turns out to need a
    // login, and the user signed in inside the app, the run is repeated with that session (D-049).
    const withSession = async <T>(attempt: (cookiesFile?: string) => Promise<T>): Promise<T> => {
      try {
        return await attempt(cookies?.file);
      } catch (err) {
        if (cookies || controller.signal.aborted || this.stopped) throw err;
        if (!LOGIN_CODES.has(classifyError(err instanceof Error ? err.message : String(err)))) throw err;
        cookies = await this.sessionCookies(job.platform).catch(() => null);
        if (!cookies) throw err;
        return attempt(cookies.file);
      }
    };

    try {
      this.updateJob(job.id, { status: 'fetching_info', progress: 5 });

      let meta: VideoMetadata | null = null;
      try {
        meta = await withSession((cookiesFile) =>
          this.engine.fetchMetadata(job.url, settings, { signal: controller.signal, cookiesFile })
        );
        this.updateJob(job.id, {
          title: meta.title,
          creatorHandle: meta.creatorHandle
        });
      } catch (err) {
        // The app is quitting: no direct-download fallback (VC-065).
        if (err instanceof AppQuittingError || this.stopped) throw err;
        if (controller.signal.aborted) throw new JobCancelledError();
        // A post that needs a login or has no video fails the same way when downloaded directly.
        const code = classifyError(err instanceof Error ? err.message : String(err));
        if (LOGIN_CODES.has(code) || code === 'no_video') throw err;
        // Fallback to direct download if metadata pre-fetch fails
      }

      if (meta?.id && !job.force) {
        // Short links (vm.tiktok.com) only resolve to the canonical id after metadata,
        // so the second check has to happen here.
        const canonicalBase = extractVideoKey(job.url, job.platform, meta.id);
        const existing = findExistingDownload(this.store, canonicalBase, job.format);
        if (existing) {
          this.updateJob(job.id, {
            status: 'duplicate',
            progress: 100,
            title: existing.title,
            creatorHandle: existing.creatorHandle,
            filePath: existing.filePath,
            itemId: existing.id
          });
          return;
        }
      }

      this.updateJob(job.id, { status: 'downloading', progress: 10 });
      const track = createProgressTracker();
      let shownProgress = 10;
      let lastRateAt = 0;
      const result = await withSession((cookiesFile) =>
        this.engine.downloadToDir(
          job.url,
          stagingDir,
          job.format,
          settings,
          (pct, info) => {
            const mapped = Math.max(shownProgress, 10 + Math.round(track(pct) * 0.8));
            // The rate line changes many times a second; twice a second is enough to read.
            const now = Date.now();
            const showRate = info !== undefined && now - lastRateAt >= 500;
            if (mapped === shownProgress && !showRate) return;
            shownProgress = mapped;
            if (showRate) lastRateAt = now;
            this.updateJob(job.id, showRate ? { progress: mapped, speed: info.speed, eta: info.eta } : { progress: mapped });
          },
          { signal: controller.signal, cookiesFile }
        )
      );
      // Cancelled in the moment the download finished: keep nothing.
      if (controller.signal.aborted) throw new JobCancelledError();

      this.updateJob(job.id, { status: 'organizing', progress: 95, speed: undefined, eta: undefined });

      const creatorHandle = meta?.creatorHandle || `${job.platform}_user`;
      const creatorName = meta?.creatorName || creatorHandle;
      const title = meta?.title || `${job.platform} ${job.format}`;
      const mergedTags = Array.from(new Set([...(job.tags || []), ...(meta?.tags || [])]));
      const finalCollection = resolveCollectionByRules(job.collection, settings, creatorHandle, job.platform);

      let lastItem: LibraryItem | null = null;
      const totalFiles = result.files.length;

      for (let idx = 0; idx < totalFiles; idx += 1) {
        const downloadedPath = result.files[idx];
        const ext = path.extname(downloadedPath) || `.${job.format}`;
        const baseShortId = meta?.id || path.basename(downloadedPath, ext) || job.id.slice(0, 8);
        const shortId = totalFiles > 1 ? `${baseShortId}_${idx + 1}` : baseShortId;

        const organized = buildOrganizedPath({
          downloadRoot: settings.downloadRoot,
          preset: settings.organizationPreset,
          platform: job.platform,
          creatorHandle,
          collection: finalCollection,
          title,
          shortId,
          extension: ext,
          date: meta?.uploadDate || new Date()
        });

        const finalPath = getUniqueFilePath(organized.fullPath);
        const thumbSrc = matchThumbnail(downloadedPath, result.thumbnails || []);
        moveFileSafe(downloadedPath, finalPath);
        const stats = fs.statSync(finalPath);

        const itemId = crypto.randomUUID();
        const thumbDest = thumbPathFor(this.thumbsDir, itemId);
        let thumbnailPath: string | undefined;
        try {
          if (thumbSrc && fs.existsSync(thumbSrc)) {
            fs.mkdirSync(this.thumbsDir, { recursive: true });
            // copy, not move: carousel items can share one thumbnail
            fs.copyFileSync(thumbSrc, thumbDest);
            thumbnailPath = thumbDest;
          } else if (job.format !== 'mp3') {
            if (await this.engine.extractFrame(finalPath, thumbDest)) {
              thumbnailPath = thumbDest;
            }
          }
        } catch {
          // a missing thumbnail must never fail the download
        }

        const baseKey = extractVideoKey(job.url, job.platform, meta?.id);
        const videoKey = totalFiles > 1 ? `${baseKey}:${job.format}:${idx + 1}` : `${baseKey}:${job.format}`;

        const item: LibraryItem = {
          id: itemId,
          videoKey,
          url: job.url,
          platform: job.platform,
          creatorHandle: creatorHandle.startsWith('@') ? creatorHandle : `@${creatorHandle}`,
          creatorName,
          title: totalFiles > 1 ? `${title} (${idx + 1}/${totalFiles})` : title,
          collection: finalCollection,
          tags: mergedTags,
          transcript: result.transcript || undefined,
          format: job.format,
          filePath: finalPath,
          fileName: path.basename(finalPath),
          fileSize: stats.size,
          duration: meta?.duration ?? (await this.engine.readDuration(finalPath).catch(() => null)),
          thumbnailUrl: meta?.thumbnailUrl ?? null,
          downloadedAt: new Date().toISOString(),
          source: job.source
        };

        if (thumbnailPath) {
          item.thumbnailPath = thumbnailPath;
          const size = readJpegSize(thumbnailPath);
          if (size) {
            item.thumbWidth = size.width;
            item.thumbHeight = size.height;
          }
        }

        // Downloaded again because the file was gone: the new clip takes the old one's place.
        const lost = this.store
          .getLibrary()
          .find((x) => (x.videoKey === videoKey || (totalFiles === 1 && x.url === job.url && x.format === job.format)) && !fs.existsSync(x.filePath));
        if (lost) {
          item.favorite = lost.favorite;
          item.transcript ??= lost.transcript;
          this.store.removeLibraryItems(new Set([lost.id]));
        }
        this.store.addLibraryItem(item);
        lastItem = item;
      }

      if (lastItem) {
        this.updateJob(job.id, {
          status: 'completed',
          progress: 100,
          title: lastItem.title,
          creatorHandle: lastItem.creatorHandle,
          filePath: lastItem.filePath,
          itemId: lastItem.id
        });
        for (const cb of this.completeListeners) {
          cb(lastItem);
        }
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const rawMessage = err instanceof Error ? err.message : String(err);
      const code = classifyError(rawMessage);
      this.updateJob(job.id, {
        status: 'failed',
        speed: undefined,
        eta: undefined,
        error: errorText(code, this.store.getSettings().language),
        errorCode: code,
        errorDetail: errorDetail(rawMessage)
      });
    } finally {
      this.running.delete(job.id);
      // `let` assigned inside a closure: TypeScript cannot see that it may be set here.
      (cookies as Awaited<ReturnType<SessionCookies>>)?.release();
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}

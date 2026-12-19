import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { classifyError, errorText, JobErrorCode } from '../shared/errors';
import { AppSettings, DownloadFormat, DownloadJob, EnqueueRequest, LibraryItem } from '../shared/types';
import { cleanCollection, cleanFormat, cleanTags } from './guards';
import type { DownloadEngine, VideoMetadata } from './engine';
import { buildOrganizedPath, detectPlatform, extractVideoKey, isSupportedSocialUrl } from './organizer';
import { createProgressTracker, matchThumbnail } from './parse';
import type { AppStore } from './store';
import { AppQuittingError } from './ytdlpProcesses';
import { thumbPathFor } from './thumbs';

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
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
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
    if (needleCreator.includes(m) || needlePlatform === m) {
      return rule.collection;
    }
  }
  return requestedCollection || settings.defaultCollection || 'Inbox';
}

const ACTIVE_STATUSES = new Set(['queued', 'fetching_info', 'downloading', 'organizing']);

export class DownloadManager {
  private jobs: DownloadJob[] = [];
  private activeCount = 0;
  private readonly maxConcurrency = 2;
  private listeners = new Set<Listener>();
  private completeListeners = new Set<CompleteListener>();
  private stopped = false;

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine,
    private readonly thumbsDir: string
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
    for (const listener of this.listeners) {
      listener();
    }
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

  retryJob(id: string): DownloadJob | null {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return null;
    const oldJob = this.jobs[idx];
    if (oldJob.status !== 'failed') return null;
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
      this.jobs = [failedJob, ...this.jobs].slice(0, 100);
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
          createdAt: new Date().toISOString()
        };
        this.jobs = [dupJob, ...this.jobs].slice(0, 100);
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

    this.jobs = [job, ...this.jobs].slice(0, 100);
    this.emit();
    this.processQueue();
    return job;
  }

  private updateJob(id: string, patch: Partial<DownloadJob>): void {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return;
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

    try {
      this.updateJob(job.id, { status: 'fetching_info', progress: 5 });

      let meta: VideoMetadata | null = null;
      try {
        meta = await this.engine.fetchMetadata(job.url, settings);
        this.updateJob(job.id, {
          title: meta.title,
          creatorHandle: meta.creatorHandle
        });
      } catch (err) {
        // The app is quitting: no direct-download fallback (VC-065).
        if (err instanceof AppQuittingError || this.stopped) throw err;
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
            filePath: existing.filePath
          });
          return;
        }
      }

      this.updateJob(job.id, { status: 'downloading', progress: 10 });
      const track = createProgressTracker();
      let shownProgress = 10;
      const result = await this.engine.downloadToDir(job.url, stagingDir, job.format, settings, (pct) => {
        const mapped = 10 + Math.round(track(pct) * 0.8);
        if (mapped <= shownProgress) return;
        shownProgress = mapped;
        this.updateJob(job.id, { progress: mapped });
      });

      this.updateJob(job.id, { status: 'organizing', progress: 95 });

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
          duration: meta?.duration ?? null,
          thumbnailUrl: meta?.thumbnailUrl ?? null,
          downloadedAt: new Date().toISOString(),
          source: job.source
        };

        if (thumbnailPath) {
          item.thumbnailPath = thumbnailPath;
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
          filePath: lastItem.filePath
        });
        for (const cb of this.completeListeners) {
          cb(lastItem);
        }
      }
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const code = classifyError(rawMessage);
      this.updateJob(job.id, {
        status: 'failed',
        error: errorText(code, this.store.getSettings().language),
        errorCode: code,
        errorDetail: errorDetail(rawMessage)
      });
    } finally {
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, DownloadJob, EnqueueRequest, LibraryItem } from '../shared/types';
import { DownloadEngine, VideoMetadata } from './engine';
import { buildOrganizedPath, detectPlatform, extractVideoKey } from './organizer';
import { AppStore } from './store';

type Listener = () => void;
type CompleteListener = (item: LibraryItem) => void;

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
  const lower = raw.toLowerCase();
  const snippet = raw.replace(/\r?\n/g, ' ').slice(0, 160);
  const withRaw = (message: string): string => `${message} [${snippet}]`;

  if (
    lower.includes('empty media response') ||
    lower.includes('login required') ||
    lower.includes('log in') ||
    lower.includes('cookies')
  ) {
    return withRaw(
      lang === 'tr'
        ? "Bu gönderi giriş gerektiriyor. Ayarlar'da Tarayıcı Çerezleri ya da cookies.txt seç."
        : 'This post requires login. Choose Browser Cookies or a cookies.txt file in Settings.'
    );
  }

  if (
    lower.includes('ip address is blocked') ||
    lower.includes('not available in your country') ||
    lower.includes('geo')
  ) {
    return withRaw(lang === 'tr' ? 'Bu video bulunduğun bölgede engelli.' : 'This video is blocked in your region.');
  }

  if (lower.includes('no video could be found')) {
    return withRaw(lang === 'tr' ? 'Bu gönderide video yok.' : 'No video found in this post.');
  }

  if (lower.includes('private')) {
    return withRaw(lang === 'tr' ? 'Bu gönderi gizli.' : 'This post is private.');
  }

  if (
    lower.includes('unable to download webpage') ||
    lower.includes('timed out') ||
    lower.includes('getaddrinfo') ||
    lower.includes('connection')
  ) {
    return withRaw(
      lang === 'tr'
        ? 'Bağlantı hatası. İnternetini kontrol edip tekrar dene.'
        : 'Connection error. Check your internet and try again.'
    );
  }

  return raw;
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

export class DownloadManager {
  private jobs: DownloadJob[] = [];
  private activeCount = 0;
  private readonly maxConcurrency = 2;
  private listeners = new Set<Listener>();
  private completeListeners = new Set<CompleteListener>();

  constructor(
    private readonly store: AppStore,
    private readonly engine: DownloadEngine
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

  getJobs(): DownloadJob[] {
    return [...this.jobs];
  }

  clearFinishedJobs(): void {
    this.jobs = this.jobs.filter(
      (j) => j.status === 'queued' || j.status === 'fetching_info' || j.status === 'downloading' || j.status === 'organizing'
    );
    this.emit();
  }

  enqueue(req: EnqueueRequest): DownloadJob {
    const cleanUrl = req.url.trim();
    const settings = this.store.getSettings();
    const platform = detectPlatform(cleanUrl);
    const collection = (req.collection || settings.defaultCollection || 'Inbox').trim();
    const format = req.format || settings.defaultFormat || 'mp4';
    const tags = Array.isArray(req.tags) ? req.tags.filter(Boolean) : [];
    const source = req.source || 'app';

    const baseKey = extractVideoKey(cleanUrl, platform);
    const videoKey = `${baseKey}:${format}`;
    if (!req.force) {
      const existing = this.store.findByVideoKey(videoKey) || (format === 'mp4' ? this.store.findByVideoKey(baseKey) : undefined);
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
    if (this.activeCount >= this.maxConcurrency) return;
    const nextJob = [...this.jobs].reverse().find((j) => j.status === 'queued');
    if (!nextJob) return;

    this.activeCount += 1;
    void this.runJob(nextJob).finally(() => {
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
      } catch {
        // Fallback to direct download if metadata pre-fetch fails
      }

      this.updateJob(job.id, { status: 'downloading', progress: 10 });
      const result = await this.engine.downloadToDir(job.url, stagingDir, job.format, settings, (pct) => {
        const mapped = 10 + Math.round(pct * 0.8);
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
        moveFileSafe(downloadedPath, finalPath);
        const stats = fs.statSync(finalPath);

        const baseKey = extractVideoKey(job.url, job.platform, meta?.id);
        const videoKey = totalFiles > 1 ? `${baseKey}:${job.format}:${idx + 1}` : `${baseKey}:${job.format}`;

        const item: LibraryItem = {
          id: crypto.randomUUID(),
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
      const message = friendlyError(rawMessage, this.store.getSettings().language);
      this.updateJob(job.id, {
        status: 'failed',
        error: message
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

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppSettings, DownloadFormat, DownloadJob, EnqueueRequest, LibraryItem } from '../shared/types';
import { cleanCollection, cleanFormat, cleanTags } from './guards';
import type { DownloadEngine, VideoMetadata } from './engine';
import { buildOrganizedPath, detectPlatform, extractVideoKey } from './organizer';
import { matchThumbnail } from './parse';
import type { AppStore } from './store';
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
  const lower = raw.toLowerCase();
  const hasAny = (patterns: string[]): boolean => patterns.some((p) => lower.includes(p));
  const tr = lang === 'tr';

  // 0. İndirme motoru (yt-dlp) kurulamadı
  if (hasAny(['download engine', 'yt-dlp could not be installed', 'yt-dlp not found', 'yt-dlp bulunamadı'])) {
    return tr
      ? "İndirme motoru kurulamadı. İnternet bağlantını kontrol edip Tekrar dene'ye bas; sorun sürerse Ayarlar › Motoru kur."
      : "The download engine couldn't be installed. Check your internet connection and press Retry; if it keeps failing, use Settings › Install engine.";
  }

  // 1. Giriş gerektiren içerik
  if (
    hasAny(['empty media response', 'login required', 'log in', 'sign in', 'cookies', 'registered users'])
  ) {
    return tr
      ? 'Bu gönderi yalnız giriş yapınca görünüyor. Ayarlar › Çerez dosyası (cookies.txt) ile hesabını ekleyebilirsin.'
      : 'This post is only visible when logged in. Add your account in Settings › Cookies file (cookies.txt).';
  }

  // 2. Gönderide video yok
  if (hasAny(['no video could be found', 'no video formats found', "there's no video"])) {
    return tr ? 'Bu gönderide video yok.' : 'No video found in this post.';
  }

  // 3. Gizli gönderi
  if (hasAny(['private'])) {
    return tr
      ? 'Bu gönderi gizli ya da yalnız takipçilere açık.'
      : 'This post is private or followers-only.';
  }

  // 4. Bağlantı / ağ hatası
  if (
    hasAny([
      'failed to connect',
      'could not connect',
      'getaddrinfo',
      'failed to resolve',
      'could not resolve host',
      'name resolution',
      'name or service not known',
      'timed out',
      'connection refused',
      'connection reset',
      'connection aborted',
      'network is unreachable',
      'proxy',
      'curl: (6)',
      'curl: (7)',
      'curl: (28)',
      'errno 11001',
      'enotfound',
      'econnrefused'
    ])
  ) {
    return tr
      ? "İnternete bağlanılamadı. Bağlantını kontrol edip Tekrar dene'ye bas."
      : "Couldn't connect to the internet. Check your connection and press Retry.";
  }

  // 5. Video bulunamadı
  if (
    hasAny([
      'http error 404',
      'http error 410',
      'unsupported url',
      'unable to extract',
      'does not exist',
      'video unavailable',
      'has been removed',
      'not found'
    ])
  ) {
    return tr
      ? 'Video bulunamadı. Link yanlış olabilir ya da video silinmiş.'
      : 'Video not found. The link may be wrong or the video was deleted.';
  }

  // 6. TikTok / IP engeli
  if (hasAny(['ip address is blocked'])) {
    return tr
      ? 'Video açılamadı: silinmiş, gizli ya da bölgende engelli olabilir.'
      : "Couldn't open this video: it may be deleted, private or blocked in your region.";
  }

  // 7. Bölgesel engel
  if (hasAny(['not available in your country', 'geo restrict', 'geo-restrict', 'geoblock'])) {
    return tr ? 'Bu video bulunduğun bölgede engelli.' : 'This video is blocked in your region.';
  }

  // 8. Hız sınırı
  if (hasAny(['http error 429', 'too many requests', 'rate limit', 'rate-limit'])) {
    return tr
      ? 'Platform şu an çok fazla istek alıyor. Birkaç dakika sonra tekrar dene.'
      : 'The site is rate-limiting requests. Try again in a few minutes.';
  }

  // 9. Diğer hatalar
  return tr
    ? "Video indirilemedi. Linki tarayıcıda açıp videonun oynadığını kontrol et, sonra Tekrar dene'ye bas."
    : "Couldn't download this video. Open the link in your browser to check it plays, then press Retry.";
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

export class DownloadManager {
  private jobs: DownloadJob[] = [];
  private activeCount = 0;
  private readonly maxConcurrency = 2;
  private listeners = new Set<Listener>();
  private completeListeners = new Set<CompleteListener>();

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

    // Geçersiz adres ya da desteklenmeyen site: iş başlatmadan anlaşılır bir başarısız kayıt oluştur.
    const invalidReason =
      validateSourceUrl(cleanUrl) ||
      (platform === 'other'
        ? settings.language === 'tr'
          ? 'Bu link desteklenmiyor. VaultClip X, TikTok ve Instagram videolarını indirir.'
          : "This link isn't supported. VaultClip downloads X, TikTok and Instagram videos."
        : null);
    if (invalidReason) {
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
        error: invalidReason,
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
      const message = friendlyError(rawMessage, this.store.getSettings().language);
      this.updateJob(job.id, {
        status: 'failed',
        error: message,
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

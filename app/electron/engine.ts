import { app } from 'electron';
import { execFile, spawn, type SpawnOptions } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { effectiveCookieBrowser } from '../shared/cookies';
import { classifyError } from '../shared/errors';
import { AppSettings, DownloadFormat, EngineStatus } from '../shared/types';
import { createLineBuffer, extractHashtags, isThumbnailFile, parseProgressLine, parseVttToText, ProgressLine } from './parse';
import { buildDownloadArgs, isSubtitleFailureLine } from './ytdlpArgs';
import { testHook } from './testHooks';
import { IN_SESSION_MIN_AGE_MS, STARTUP_MIN_AGE_MS, sweepUnpackDirs, ytDlpEnv, ytDlpTempDir } from './ytdlpTemp';
import { AppQuittingError, YtDlpProcesses } from './ytdlpProcesses';

const execFileAsync = promisify(execFile);

/** Automated tests replace yt-dlp with a script, so they need no network. */
const TEST_ENGINE = testHook('ENGINE');
const ENGINE_SOURCE = testHook('ENGINE_SOURCE') ?? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';

// `yt-dlp --version` unpacks the whole exe first (and antivirus scans it on a fresh install), which
// took over 4 s on the dev machine: the old 4 s timeout killed it, left its _MEI folder behind and
// cached `null`, so Settings never showed the version (VC-053, VC-010). Now it may take a minute;
// getStatus waits for it only briefly and reports the version on a later call.
const VERSION_TIMEOUT_MS = 60000;
const STATUS_VERSION_WAIT_MS = 3000;

export interface VideoMetadata {
  id: string;
  title: string;
  creatorHandle: string;
  creatorName: string;
  duration: number | null;
  thumbnailUrl: string | null;
  uploadDate: Date | null;
  tags: string[];
}

export interface DownloadDirResult {
  files: string[];
  thumbnails: string[];
  transcript: string;
}

/** Per-run options: a cancel signal, and a cookie file that replaces the one from Settings. */
export interface RunOptions {
  signal?: AbortSignal;
  cookiesFile?: string;
}

export interface ProfileVideo {
  id: string;
  url: string;
  title: string;
}

export interface ProfileListing {
  displayName: string;
  /** Newest first. */
  videos: ProfileVideo[];
}

export class JobCancelledError extends Error {
  constructor() {
    super('Cancelled by the user.');
    this.name = 'JobCancelledError';
  }
}

export function findChecksum(sums: string, assetName: string): string | null {
  for (const rawLine of sums.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line);
    if (!match) continue;
    const fileName = match[2].trim();
    if (fileName === assetName) {
      return match[1].toLowerCase();
    }
  }
  return null;
}

/**
 * yt-dlp's flat playlist JSON as a list of videos. A YouTube channel page nests its tabs (Videos,
 * Shorts) as playlists inside the playlist; everything that is not a video is skipped.
 */
export function parseProfileListing(data: Record<string, unknown>): ProfileListing {
  const videos: ProfileVideo[] = [];
  const seen = new Set<string>();
  const walk = (entries: unknown): void => {
    if (!Array.isArray(entries)) return;
    for (const raw of entries) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as Record<string, unknown>;
      if (Array.isArray(e.entries)) {
        walk(e.entries);
        continue;
      }
      const id = typeof e.id === 'string' ? e.id : '';
      const url = [e.webpage_url, e.url].find((u): u is string => typeof u === 'string' && /^https?:\/\//.test(u));
      if (!id || !url || seen.has(id)) continue;
      seen.add(id);
      videos.push({ id, url, title: typeof e.title === 'string' ? e.title : '' });
    }
  };
  walk(data.entries);
  const name = [data.channel, data.uploader, data.title].find((n): n is string => typeof n === 'string' && n.trim() !== '');
  return { displayName: (name || '').trim(), videos };
}

// The metadata run of one link: a timeout ends the whole yt-dlp tree (VC-065).
const METADATA_TIMEOUT_MS = 30000;
// Listing a profile reads several pages of it.
const LISTING_TIMEOUT_MS = 90000;

export class DownloadEngine {
  // Every yt-dlp process (version, self-update, metadata, download); main.ts ends them all at quit.
  readonly processes = TEST_ENGINE
    ? new YtDlpProcesses(undefined, undefined, ((command: string, args: string[], options: SpawnOptions) =>
        spawn(process.execPath, [command, ...args], { ...options, env: { ...options.env, ELECTRON_RUN_AS_NODE: '1' } })) as typeof spawn)
    : new YtDlpProcesses();
  private installing = false;
  private installPromise: Promise<EngineStatus> | null = null;
  private lastInstallError: string | null = null;
  private updatePromise: Promise<void> | null = null;
  private versionCache: { path: string; mtimeMs: number; size: number; version: string } | null = null;
  private versionProbe: { key: string; promise: Promise<string | null> } | null = null;
  private sweepChain: Promise<unknown> = Promise.resolve();

  private getBinDir(): string {
    return path.join(app.getPath('userData'), 'bin');
  }

  private getTempDir(): string {
    return ytDlpTempDir(app.getPath('userData'));
  }

  // Environment for every yt-dlp process: its own temp dir instead of the user's %TEMP% (VC-053).
  private ytDlpEnv(): NodeJS.ProcessEnv {
    const dir = this.getTempDir();
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // yt-dlp reports a temp dir it cannot use itself
    }
    return ytDlpEnv(dir);
  }

  // Sweeps run one after another, never two at once over the same folder.
  private sweep(minAgeMs: number): Promise<unknown> {
    const dir = this.getTempDir();
    this.sweepChain = this.sweepChain.then(() => sweepUnpackDirs(dir, { minAgeMs })).catch(() => {});
    return this.sweepChain;
  }

  // At start: removes the unpack folders that runs killed in an earlier session (a quit or crash
  // mid-download, a timeout) left behind. Again 90 s later for those that were still too young
  // (killed less than a minute before this start) or still locked by a process that was ending.
  prepareTempDir(): void {
    try {
      fs.mkdirSync(this.getTempDir(), { recursive: true });
    } catch {
      return;
    }
    void this.sweep(STARTUP_MIN_AGE_MS);
    setTimeout(() => void this.sweep(STARTUP_MIN_AGE_MS), 90000).unref();
  }

  // After a yt-dlp process ends: removes older leftovers that no running process uses. Windows only:
  // elsewhere an open file does not stop a rename, so a running download could lose its folder.
  private sweepAfterRun(): void {
    if (process.platform !== 'win32') return;
    void this.sweep(IN_SESSION_MIN_AGE_MS);
  }

  private getLocalYtDlpPath(): string {
    const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
    return path.join(this.getBinDir(), exeName);
  }

  private async findExecutable(name: string, extraCandidates: string[]): Promise<string | null> {
    for (const candidate of extraCandidates) {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    }

    const locator = process.platform === 'win32' ? 'where' : 'which';
    try {
      const { stdout } = await execFileAsync(locator, [name], { timeout: 3000 });
      const firstLine = stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (firstLine && fs.existsSync(firstLine)) {
        return firstLine;
      }
    } catch {
      // not in PATH
    }
    return null;
  }

  async findYtDlp(): Promise<string | null> {
    if (TEST_ENGINE) return fs.existsSync(TEST_ENGINE) ? TEST_ENGINE : null;
    const localPath = this.getLocalYtDlpPath();
    const candidates = [localPath];
    if (process.platform === 'darwin') {
      candidates.push('/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp');
    } else if (process.platform === 'linux') {
      candidates.push('/usr/local/bin/yt-dlp', '/usr/bin/yt-dlp');
    }
    return this.findExecutable(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp', candidates);
  }

  async findFfmpeg(): Promise<string | null> {
    const candidates: string[] = [];
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const bundled = require('ffmpeg-static') as string | null;
      if (bundled) {
        candidates.push(bundled.replace('app.asar', 'app.asar.unpacked'));
        candidates.push(bundled);
      }
    } catch {
      // ffmpeg-static not available
    }

    if (process.platform === 'darwin') {
      candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg');
    } else if (process.platform === 'linux') {
      candidates.push('/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg');
    }
    return this.findExecutable(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg', candidates);
  }

  async getStatus(): Promise<EngineStatus> {
    const [ytDlpPath, ffmpegPath] = await Promise.all([this.findYtDlp(), this.findFfmpeg()]);
    let ytDlpVersion: string | null = null;
    if (ytDlpPath) {
      let stat: fs.Stats | null = null;
      try {
        stat = fs.statSync(ytDlpPath);
      } catch {
        stat = null;
      }
      if (
        stat &&
        this.versionCache &&
        this.versionCache.path === ytDlpPath &&
        this.versionCache.mtimeMs === stat.mtimeMs &&
        this.versionCache.size === stat.size
      ) {
        ytDlpVersion = this.versionCache.version;
      } else if (stat) {
        let timer: ReturnType<typeof setTimeout> | null = null;
        try {
          ytDlpVersion = await Promise.race([
            this.readVersion(ytDlpPath, stat),
            new Promise<null>((resolve) => {
              timer = setTimeout(() => resolve(null), STATUS_VERSION_WAIT_MS);
            })
          ]);
        } finally {
          if (timer) clearTimeout(timer);
        }
      }
    }
    return {
      ytDlpInstalled: Boolean(ytDlpPath),
      ytDlpPath,
      ytDlpVersion,
      ffmpegInstalled: Boolean(ffmpegPath),
      ffmpegPath,
      installing: this.installing,
      lastInstallError: this.lastInstallError
    };
  }

  // One `--version` run per exe file at a time; only a real version is cached, so a failed read is
  // tried again on the next call instead of hiding the version for the whole session.
  private readVersion(ytDlpPath: string, stat: fs.Stats): Promise<string | null> {
    const key = `${ytDlpPath}|${stat.mtimeMs}|${stat.size}`;
    if (this.versionProbe && this.versionProbe.key === key) return this.versionProbe.promise;
    const promise = (async () => {
      try {
        const { stdout } = await this.processes.run(ytDlpPath, ['--version'], {
          timeoutMs: VERSION_TIMEOUT_MS,
          env: this.ytDlpEnv()
        });
        const version = stdout.trim() || null;
        if (version) {
          this.versionCache = { path: ytDlpPath, mtimeMs: stat.mtimeMs, size: stat.size, version };
        }
        return version;
      } catch {
        return null;
      } finally {
        if (this.versionProbe && this.versionProbe.key === key) this.versionProbe = null;
        this.sweepAfterRun();
      }
    })();
    this.versionProbe = { key, promise };
    return promise;
  }

  async installYtDlp(): Promise<EngineStatus> {
    if (this.installPromise) {
      return this.installPromise;
    }
    this.installing = true;
    this.installPromise = (async () => {
      const targetPath = this.getLocalYtDlpPath();
      const tempPath = `${targetPath}.download`;
      try {
        const binDir = this.getBinDir();
        fs.mkdirSync(binDir, { recursive: true });

        const assetName =
          process.platform === 'darwin'
            ? 'yt-dlp_macos'
            : process.platform === 'win32'
              ? 'yt-dlp.exe'
              : 'yt-dlp';
        const downloadUrl = `${ENGINE_SOURCE}/${assetName}`;
        const sumsUrl = `${ENGINE_SOURCE}/SHA2-256SUMS`;

        const sumsResponse = await fetch(sumsUrl, { redirect: 'follow' });
        if (!sumsResponse.ok) {
          throw new Error(`Failed to download yt-dlp checksums (${sumsResponse.status} ${sumsResponse.statusText})`);
        }
        const expected = findChecksum(await sumsResponse.text(), assetName);
        if (!expected) {
          throw new Error(`No checksum found for ${assetName} in SHA2-256SUMS`);
        }

        const response = await fetch(downloadUrl, { redirect: 'follow' });
        if (!response.ok) {
          throw new Error(`Failed to download yt-dlp (${response.status} ${response.statusText})`);
        }
        const buf = Buffer.from(await response.arrayBuffer());
        const actual = crypto.createHash('sha256').update(buf).digest('hex');
        if (actual !== expected) {
          throw new Error(
            `yt-dlp checksum mismatch for ${assetName}: expected ${expected}, got ${actual}. The file was not installed.`
          );
        }
        // Async writes: the ~18 MB exe is scanned by antivirus on write/rename, which blocked the
        // main process (and the bridge) for several seconds when done synchronously.
        await fs.promises.writeFile(tempPath, buf);
        await fs.promises.rename(tempPath, targetPath);
        if (process.platform !== 'win32') {
          await fs.promises.chmod(targetPath, 0o755);
        }
        this.lastInstallError = null;
        return await this.getStatus();
      } catch (err) {
        this.lastInstallError = err instanceof Error ? err.message : String(err);
        try {
          if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        } catch {
          // ignore cleanup error
        }
        throw err;
      } finally {
        this.installing = false;
        this.installPromise = null;
      }
    })();
    return this.installPromise;
  }

  async ensureYtDlp(): Promise<string> {
    const existing = await this.findYtDlp();
    if (existing) {
      await this.waitForPendingUpdate();
      return existing;
    }
    try {
      await this.installYtDlp();
    } catch {
      // fall through to verification below
    }
    const installed = await this.findYtDlp();
    if (installed) {
      await this.waitForPendingUpdate();
      return installed;
    }
    throw new Error(
      'Download engine (yt-dlp) could not be installed. Check your internet connection and try again.'
    );
  }

  private async waitForPendingUpdate(): Promise<void> {
    const pending = this.updatePromise;
    if (!pending) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        pending,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 90000);
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  updateYtDlpSilently(): void {
    const localPath = this.getLocalYtDlpPath();
    if (!fs.existsSync(localPath)) return;
    let child: ReturnType<YtDlpProcesses['spawn']>;
    try {
      child = this.processes.spawn(localPath, ['-U'], { stdio: 'ignore', env: this.ytDlpEnv() });
    } catch {
      return;
    }
    this.updatePromise = new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.updatePromise = null;
        this.sweepAfterRun();
        resolve();
      };
      child.once('close', finish);
      child.once('error', finish);
    });
  }

  private buildCommonArgs(settings: AppSettings, ffmpegPath: string | null, cookiesFile?: string): string[] {
    const args: string[] = ['--no-warnings'];
    if (ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(ffmpegPath));
    }
    if (cookiesFile) {
      args.push('--cookies', cookiesFile);
    } else if (settings.cookiesFilePath && fs.existsSync(settings.cookiesFilePath)) {
      args.push('--cookies', settings.cookiesFilePath);
    } else {
      const browser = effectiveCookieBrowser(settings.cookiesBrowser, process.platform);
      if (browser) args.push('--cookies-from-browser', browser);
    }
    return args;
  }

  /** The newest videos of a profile page, without downloading anything (docs/chunks/07). */
  async listProfile(profileUrl: string, limit: number, settings: AppSettings, options: RunOptions = {}): Promise<ProfileListing> {
    const ytDlpPath = await this.ensureYtDlp();
    const args = [
      ...this.buildCommonArgs(settings, null, options.cookiesFile),
      '--flat-playlist',
      '--dump-single-json',
      '--playlist-end',
      String(Math.max(1, Math.floor(limit))),
      '--',
      profileUrl
    ];
    try {
      const { stdout } = await this.processes.run(ytDlpPath, args, {
        timeoutMs: LISTING_TIMEOUT_MS,
        maxBuffer: 30 * 1024 * 1024,
        env: this.ytDlpEnv(),
        signal: options.signal
      });
      return parseProfileListing(JSON.parse(stdout) as Record<string, unknown>);
    } finally {
      this.sweepAfterRun();
    }
  }

  async fetchMetadata(url: string, settings: AppSettings, options: RunOptions = {}): Promise<VideoMetadata> {
    const ytDlpPath = await this.ensureYtDlp();
    const ffmpegPath = await this.findFfmpeg();
    const args = [
      ...this.buildCommonArgs(settings, ffmpegPath, options.cookiesFile),
      '--no-playlist',
      '--dump-single-json',
      '--skip-download',
      '--',
      url
    ];

    const runYtDlp = () =>
      this.processes.run(ytDlpPath, args, {
        timeoutMs: METADATA_TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
        env: this.ytDlpEnv(),
        signal: options.signal
      });

    let stdout: string;
    try {
      ({ stdout } = await runYtDlp());
    } catch (err) {
      // No second try while the app quits: it would start a process the quit no longer sees.
      if (err instanceof AppQuittingError || this.processes.isStopping) throw err;
      if (options.signal?.aborted) throw new JobCancelledError();
      // Asking again cannot make a post public.
      if (['login_required', 'private', 'no_video'].includes(classifyError(err instanceof Error ? err.message : String(err)))) throw err;
      await new Promise<void>((resolve) => setTimeout(resolve, 1000));
      ({ stdout } = await runYtDlp());
    } finally {
      this.sweepAfterRun();
    }

    const data = JSON.parse(stdout) as Record<string, unknown>;
    const id = String(data.id || '');
    const rawDesc = String(data.description || '');
    // Instagram posts have no title; yt-dlp writes "Video by name" for them. Their own words say more.
    const firstWords = rawDesc.split('\n').map((line) => line.trim()).find(Boolean);
    const named = String(data.title || '');
    const madeUp = /^instagram/i.test(String(data.extractor_key || data.extractor || '')) && /^(?:video|post|reel|story) by \S+$/i.test(named);
    const rawTitle = (madeUp && firstWords) || named || firstWords || 'video';
    const title = rawTitle.slice(0, 120);
    const uploaderId = String(data.uploader_id || data.channel_id || '').trim();
    const uploader = String(data.uploader || data.channel || data.creator || '').trim();

    let creatorHandle = uploaderId || uploader || 'unknown';
    if (/^\d+$/.test(uploaderId) && typeof data.channel === 'string' && data.channel.trim() !== '') {
      creatorHandle = data.channel.trim();
    }
    if (data.uploader_url && typeof data.uploader_url === 'string') {
      const m = data.uploader_url.match(/(?:x\.com|twitter\.com|tiktok\.com|instagram\.com|youtube\.com|reddit\.com)\/(@?[A-Za-z0-9_.-]+)/);
      if (m && m[1]) {
        creatorHandle = m[1];
      }
    }

    let uploadDate: Date | null = null;
    if (typeof data.timestamp === 'number' && Number.isFinite(data.timestamp)) {
      uploadDate = new Date(data.timestamp * 1000);
    } else if (typeof data.upload_date === 'string' && /^\d{8}$/.test(data.upload_date)) {
      const y = Number(data.upload_date.slice(0, 4));
      const m = Number(data.upload_date.slice(4, 6)) - 1;
      const d = Number(data.upload_date.slice(6, 8));
      uploadDate = new Date(y, m, d);
    }

    const duration = typeof data.duration === 'number' && Number.isFinite(data.duration)
      ? Math.round(data.duration)
      : null;

    const thumbnailUrl = typeof data.thumbnail === 'string' ? data.thumbnail : null;
    const tags = extractHashtags(`${rawTitle} ${rawDesc}`);

    return {
      id,
      title,
      creatorHandle,
      creatorName: uploader || creatorHandle,
      duration,
      thumbnailUrl,
      uploadDate,
      tags
    };
  }

  async downloadToDir(
    url: string,
    stagingDir: string,
    format: DownloadFormat,
    settings: AppSettings,
    onProgress: (percent: number, info?: ProgressLine) => void,
    options: RunOptions = {}
  ): Promise<DownloadDirResult> {
    const ytDlpPath = await this.ensureYtDlp();
    const ffmpegPath = await this.findFfmpeg();
    if ((format === 'mp3' || format === 'gif') && !ffmpegPath) {
      throw new Error(`ffmpeg is required for ${format.toUpperCase()} conversion.`);
    }

    fs.mkdirSync(stagingDir, { recursive: true });
    const outputTemplate = path.join(stagingDir, '%(id)s_%(autonumber)s.%(ext)s');
    const argsFor = (subtitles: boolean) =>
      buildDownloadArgs({
        commonArgs: this.buildCommonArgs(settings, ffmpegPath, options.cookiesFile),
        outputTemplate,
        format,
        quality: settings.quality,
        url,
        subtitles
      });

    // Set by a run whose error output reported a failed subtitle (checked when it rejects).
    let subtitleFailure = false;
    const run = (args: string[]) =>
      new Promise<void>((resolve, reject) => {
        if (options.signal?.aborted) {
          reject(new JobCancelledError());
          return;
        }
        let child: ReturnType<YtDlpProcesses['spawn']>;
        try {
          child = this.processes.spawn(ytDlpPath, args, { env: this.ytDlpEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (e) {
          reject(e);
          return;
        }
        const cancel = () => this.processes.kill(child);
        options.signal?.addEventListener('abort', cancel, { once: true });
        let stderrTail = '';
        subtitleFailure = false;

        const handleLine = (line: string) => {
          const progress = parseProgressLine(line);
          if (progress) onProgress(Math.round(progress.percent), progress);
        };

        const out = createLineBuffer(handleLine);
        const err = createLineBuffer((line) => {
          handleLine(line);
          if (isSubtitleFailureLine(line)) subtitleFailure = true;
        });

        child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));

        child.stderr?.on('data', (chunk: Buffer) => {
          stderrTail = (stderrTail + chunk.toString('utf-8')).slice(-2000);
          err.push(chunk);
        });

        child.on('error', (e) => reject(e));
        child.on('close', (code) => {
          out.flush();
          err.flush();
          options.signal?.removeEventListener('abort', cancel);
          this.sweepAfterRun();
          if (options.signal?.aborted) {
            reject(new JobCancelledError());
          } else if (code === 0) {
            resolve();
          } else if (this.processes.isStopping) {
            reject(new AppQuittingError());
          } else {
            const cleanErr = stderrTail.trim() || `yt-dlp exited with code ${code}`;
            reject(new Error(cleanErr));
          }
        });
      });

    try {
      await run(argsFor(true));
    } catch (err) {
      if (!subtitleFailure || this.processes.isStopping || err instanceof JobCancelledError) throw err;
      // A subtitle failed (VC-008): the video matters, the transcript does not. One more run without
      // subtitles. Start clean so no half-written file of the first run is taken for the result;
      // the staging dir is this job's own (<downloadRoot>/.tmp/<jobId>, downloader.ts).
      for (const name of fs.readdirSync(stagingDir)) {
        fs.rmSync(path.join(stagingDir, name), { recursive: true, force: true });
      }
      await run(argsFor(false));
    }

    const allFiles = fs.readdirSync(stagingDir);
    const vttFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.vtt'));
    let transcript = '';
    if (vttFiles.length > 0) {
      try {
        transcript = parseVttToText(fs.readFileSync(path.join(stagingDir, vttFiles[0]), 'utf-8'));
      } catch {
        transcript = '';
      }
    }

    const thumbnails = allFiles
      .filter((f) => isThumbnailFile(f))
      .sort()
      .map((f) => path.join(stagingDir, f));

    const mediaFiles = allFiles
      .filter((f) => {
        const lower = f.toLowerCase();
        return (
          !isThumbnailFile(f) &&
          !lower.endsWith('.part') &&
          !lower.endsWith('.ytdl') &&
          !lower.endsWith('.vtt') &&
          !lower.endsWith('.srt')
        );
      })
      .sort()
      .map((f) => path.join(stagingDir, f));

    if (mediaFiles.length === 0) {
      throw new Error('Download finished but no output file was produced.');
    }

    if (format === 'gif' && ffmpegPath) {
      const gifResults: string[] = [];
      for (const mp4Path of mediaFiles) {
        const gifPath = path.join(stagingDir, `${path.parse(mp4Path).name}.gif`);
        await execFileAsync(
          ffmpegPath,
          [
            '-y',
            '-i',
            mp4Path,
            '-vf',
            'fps=15,scale=480:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
            '-loop',
            '0',
            gifPath
          ],
          { timeout: 120000 }
        );
        try {
          fs.unlinkSync(mp4Path);
        } catch {
          // ignore cleanup
        }
        gifResults.push(gifPath);
      }
      return { files: gifResults, thumbnails, transcript };
    }

    return { files: mediaFiles, thumbnails, transcript };
  }

  /** Seconds, read from the file itself, for sites that do not say how long a video is. */
  async readDuration(filePath: string): Promise<number | null> {
    const ffmpegPath = await this.findFfmpeg();
    if (!ffmpegPath) return null;
    // Without an output ffmpeg describes the file and ends with an error; the description is all we need.
    const text = await execFileAsync(ffmpegPath, ['-hide_banner', '-i', filePath], { timeout: 15000 }).then(
      ({ stderr }) => String(stderr),
      (err: { stderr?: unknown }) => String(err.stderr ?? '')
    );
    const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
    return m ? Math.max(1, Math.round(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]))) : null;
  }

  async extractFrame(inputPath: string, outputPath: string): Promise<boolean> {
    try {
      const ffmpegPath = await this.findFfmpeg();
      if (!ffmpegPath) return false;
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });

      const hasFrame = (): boolean => {
        try {
          return fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0;
        } catch {
          return false;
        }
      };

      const run = async (startSec: number): Promise<void> => {
        try {
          await execFileAsync(
            ffmpegPath,
            [
              '-y',
              '-ss',
              String(startSec),
              '-i',
              inputPath,
              '-frames:v',
              '1',
              '-vf',
              'scale=480:-2',
              '-q:v',
              '4',
              outputPath
            ],
            { timeout: 30000 }
          );
        } catch {
          // the output check below decides success
        }
      };

      await run(1);
      if (hasFrame()) return true;
      await run(0);
      return hasFrame();
    } catch {
      return false;
    }
  }

  async trimMedia(inputPath: string, startSec: number, endSec: number, outputPath: string): Promise<void> {
    const ffmpegPath = await this.findFfmpeg();
    if (!ffmpegPath) {
      throw new Error('ffmpeg is not available for trimming.');
    }
    const start = Math.max(0, startSec);
    const duration = Math.max(0.5, endSec - start);

    try {
      await execFileAsync(
        ffmpegPath,
        ['-y', '-ss', String(start), '-i', inputPath, '-t', String(duration), '-c', 'copy', outputPath],
        { timeout: 60000 }
      );
    } catch {
      await execFileAsync(
        ffmpegPath,
        ['-y', '-ss', String(start), '-i', inputPath, '-t', String(duration), outputPath],
        { timeout: 120000 }
      );
    }
  }
}

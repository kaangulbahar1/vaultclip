import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { AppSettings, DownloadFormat, EngineStatus } from '../shared/types';

const execFileAsync = promisify(execFile);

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
  transcript: string;
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_\u00C0-\u024F]{2,30})/g);
  if (!matches) return [];
  const unique = new Set(matches.map((m) => m.slice(1).toLowerCase()));
  return Array.from(unique).slice(0, 8);
}

function parseVttToText(vttContent: string): string {
  const lines = vttContent.split(/\r?\n/);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (
      !line ||
      line === 'WEBVTT' ||
      line.startsWith('Kind:') ||
      line.startsWith('Language:') ||
      /^\d+$/.test(line) ||
      /^\d{2}:\d{2}/.test(line) ||
      line.includes('-->')
    ) {
      continue;
    }
    const clean = line.replace(/<[^>]+>/g, '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.join(' ').slice(0, 8000);
}

export class DownloadEngine {
  private installing = false;
  private installPromise: Promise<EngineStatus> | null = null;
  private updatePromise: Promise<void> | null = null;
  private versionCache: { path: string; mtimeMs: number; size: number; version: string | null } | null = null;

  private getBinDir(): string {
    return path.join(app.getPath('userData'), 'bin');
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
      } else {
        try {
          const { stdout } = await execFileAsync(ytDlpPath, ['--version'], { timeout: 4000 });
          ytDlpVersion = stdout.trim() || null;
        } catch {
          ytDlpVersion = null;
        }
        if (stat) {
          this.versionCache = {
            path: ytDlpPath,
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            version: ytDlpVersion
          };
        }
      }
    }
    return {
      ytDlpInstalled: Boolean(ytDlpPath),
      ytDlpPath,
      ytDlpVersion,
      ffmpegInstalled: Boolean(ffmpegPath),
      ffmpegPath,
      installing: this.installing
    };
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

        let downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
        if (process.platform === 'darwin') {
          downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos';
        } else if (process.platform === 'win32') {
          downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
        }

        const response = await fetch(downloadUrl, { redirect: 'follow' });
        if (!response.ok) {
          throw new Error(`Failed to download yt-dlp (${response.status} ${response.statusText})`);
        }
        const arrayBuf = await response.arrayBuffer();
        fs.writeFileSync(tempPath, Buffer.from(arrayBuf));
        fs.renameSync(tempPath, targetPath);
        if (process.platform !== 'win32') {
          fs.chmodSync(targetPath, 0o755);
        }
        return await this.getStatus();
      } catch (err) {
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
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(localPath, ['-U'], { windowsHide: true, stdio: 'ignore' });
    } catch {
      return;
    }
    this.updatePromise = new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.updatePromise = null;
        resolve();
      };
      child.once('close', finish);
      child.once('error', finish);
    });
  }

  private buildCommonArgs(settings: AppSettings, ffmpegPath: string | null): string[] {
    const args: string[] = ['--no-warnings'];
    if (ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(ffmpegPath));
    }
    if (settings.cookiesFilePath && fs.existsSync(settings.cookiesFilePath)) {
      args.push('--cookies', settings.cookiesFilePath);
    } else if (settings.cookiesBrowser && settings.cookiesBrowser !== 'none') {
      args.push('--cookies-from-browser', settings.cookiesBrowser);
    }
    return args;
  }

  async fetchMetadata(url: string, settings: AppSettings): Promise<VideoMetadata> {
    const ytDlpPath = await this.ensureYtDlp();
    const ffmpegPath = await this.findFfmpeg();
    const args = [
      ...this.buildCommonArgs(settings, ffmpegPath),
      '--no-playlist',
      '--dump-single-json',
      '--skip-download',
      url
    ];

    const runYtDlp = () =>
      execFileAsync(ytDlpPath, args, {
        timeout: 30000,
        maxBuffer: 10 * 1024 * 1024
      });

    let stdout: string;
    try {
      ({ stdout } = await runYtDlp());
    } catch {
      await new Promise<void>((resolve) => setTimeout(resolve, 1000));
      ({ stdout } = await runYtDlp());
    }

    const data = JSON.parse(stdout) as Record<string, unknown>;
    const id = String(data.id || '');
    const rawTitle = String(data.title || data.description || 'video');
    const rawDesc = String(data.description || '');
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
    onProgress: (percent: number) => void
  ): Promise<DownloadDirResult> {
    const ytDlpPath = await this.ensureYtDlp();
    const ffmpegPath = await this.findFfmpeg();
    if ((format === 'mp3' || format === 'gif') && !ffmpegPath) {
      throw new Error(`ffmpeg is required for ${format.toUpperCase()} conversion.`);
    }

    fs.mkdirSync(stagingDir, { recursive: true });
    const outputTemplate = path.join(stagingDir, '%(id)s_%(autonumber)s.%(ext)s');
    const args = [
      ...this.buildCommonArgs(settings, ffmpegPath),
      '--newline',
      '--progress',
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs',
      'en.*,tr.*',
      '--sub-format',
      'vtt',
      '-o',
      outputTemplate
    ];

    if (format === 'mp3') {
      args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else {
      args.push('--merge-output-format', 'mp4');
      if (settings.quality === '1080p') {
        args.push('-S', 'vcodec:h264,res:1080,ext:mp4:m4a');
      } else if (settings.quality === '720p') {
        args.push('-S', 'vcodec:h264,res:720,ext:mp4:m4a');
      } else {
        args.push('-S', 'vcodec:h264,ext:mp4:m4a');
      }
    }

    args.push(url);

    await new Promise<void>((resolve, reject) => {
      const child = spawn(ytDlpPath, args, { windowsHide: true });
      let stderrTail = '';

      const handleLine = (line: string) => {
        const match = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (match) {
          const pct = Math.min(100, Math.max(0, Math.round(Number(match[1]))));
          onProgress(pct);
        }
      };

      child.stdout.on('data', (chunk: Buffer) => {
        chunk.toString('utf-8').split(/\r?\n/).forEach(handleLine);
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        stderrTail = (stderrTail + text).slice(-2000);
        text.split(/\r?\n/).forEach(handleLine);
      });

      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          const cleanErr = stderrTail.trim() || `yt-dlp exited with code ${code}`;
          reject(new Error(cleanErr));
        }
      });
    });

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

    const mediaFiles = allFiles
      .filter((f) => {
        const lower = f.toLowerCase();
        return (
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
      return { files: gifResults, transcript };
    }

    return { files: mediaFiles, transcript };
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

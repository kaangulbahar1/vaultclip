import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { AppSettings, EngineStatus } from '../shared/types';

const execFileAsync = promisify(execFile);

export interface VideoMetadata {
  id: string;
  title: string;
  creatorHandle: string;
  creatorName: string;
  duration: number | null;
  thumbnailUrl: string | null;
  uploadDate: Date | null;
}

export class DownloadEngine {
  private installing = false;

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
      try {
        const { stdout } = await execFileAsync(ytDlpPath, ['--version'], { timeout: 4000 });
        ytDlpVersion = stdout.trim() || null;
      } catch {
        ytDlpVersion = null;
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
    if (this.installing) {
      return this.getStatus();
    }
    this.installing = true;
    try {
      const binDir = this.getBinDir();
      fs.mkdirSync(binDir, { recursive: true });
      const targetPath = this.getLocalYtDlpPath();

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
      fs.writeFileSync(targetPath, Buffer.from(arrayBuf));
      if (process.platform !== 'win32') {
        fs.chmodSync(targetPath, 0o755);
      }
      return this.getStatus();
    } finally {
      this.installing = false;
    }
  }

  private buildCommonArgs(settings: AppSettings, ffmpegPath: string | null): string[] {
    const args: string[] = ['--no-playlist', '--no-warnings'];
    if (ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(ffmpegPath));
    }
    if (settings.cookiesBrowser && settings.cookiesBrowser !== 'none') {
      args.push('--cookies-from-browser', settings.cookiesBrowser);
    }
    return args;
  }

  async fetchMetadata(url: string, settings: AppSettings): Promise<VideoMetadata> {
    const ytDlpPath = await this.findYtDlp();
    if (!ytDlpPath) {
      throw new Error('yt-dlp is not installed. Click "Install Engine" in Settings.');
    }
    const ffmpegPath = await this.findFfmpeg();
    const args = [
      ...this.buildCommonArgs(settings, ffmpegPath),
      '--dump-single-json',
      '--skip-download',
      url
    ];

    const { stdout } = await execFileAsync(ytDlpPath, args, {
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024
    });

    const data = JSON.parse(stdout) as Record<string, unknown>;
    const id = String(data.id || '');
    const title = String(data.title || data.description || 'video').slice(0, 120);
    const uploaderId = String(data.uploader_id || data.channel_id || '').trim();
    const uploader = String(data.uploader || data.channel || data.creator || '').trim();

    let creatorHandle = uploaderId || uploader || 'unknown';
    if (!creatorHandle.startsWith('@') && uploaderId) {
      creatorHandle = uploaderId;
    }
    // For X/Twitter, yt-dlp provides uploader_id (handle) and uploader (display name)
    if (data.uploader_url && typeof data.uploader_url === 'string') {
      const m = data.uploader_url.match(/(?:x\.com|twitter\.com|tiktok\.com|instagram\.com)\/(@?[A-Za-z0-9_.-]+)/);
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

    return {
      id,
      title,
      creatorHandle,
      creatorName: uploader || creatorHandle,
      duration,
      thumbnailUrl,
      uploadDate
    };
  }

  async downloadToDir(
    url: string,
    stagingDir: string,
    settings: AppSettings,
    onProgress: (percent: number) => void
  ): Promise<string> {
    const ytDlpPath = await this.findYtDlp();
    if (!ytDlpPath) {
      throw new Error('yt-dlp is not installed. Click "Install Engine" in Settings.');
    }
    const ffmpegPath = await this.findFfmpeg();
    fs.mkdirSync(stagingDir, { recursive: true });

    const outputTemplate = path.join(stagingDir, '%(id)s.%(ext)s');
    const args = [
      ...this.buildCommonArgs(settings, ffmpegPath),
      '--newline',
      '--progress',
      '--merge-output-format',
      'mp4',
      '-o',
      outputTemplate
    ];

    if (settings.quality === '1080p') {
      args.push('-S', 'res:1080,ext:mp4:m4a');
    } else if (settings.quality === '720p') {
      args.push('-S', 'res:720,ext:mp4:m4a');
    } else {
      args.push('-S', 'ext:mp4:m4a');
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
        const text = chunk.toString('utf-8');
        text.split(/\r?\n/).forEach(handleLine);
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

    const files = fs.readdirSync(stagingDir).filter((f) => !f.endsWith('.part') && !f.endsWith('.ytdl'));
    if (files.length === 0) {
      throw new Error('Download finished but no output file was produced.');
    }
    // Prefer mp4 if multiple
    const mp4 = files.find((f) => f.toLowerCase().endsWith('.mp4')) || files[0];
    return path.join(stagingDir, mp4);
  }
}

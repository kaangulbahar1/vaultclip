// VC-008: DownloadEngine.downloadToDir with a fake yt-dlp process. A failure about subtitles is
// retried once without subtitles; any other failure is not retried.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings } from '../shared/types';

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-engine-ud-'));

vi.mock('electron', () => ({ app: { getPath: () => userData } }));

interface FakeRun {
  stderr?: string | string[]; // several strings: separate chunks
  code: number;
  files?: string[];
}
const runs: FakeRun[] = [];
const calls: string[][] = [];

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return {
    ...actual,
    spawn: vi.fn((_exe: string, args: string[]) => {
      calls.push(args);
      const run = runs.shift() ?? { code: 1, stderr: 'ERROR: unexpected extra run' };
      const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      setTimeout(() => {
        const template = args[args.indexOf('-o') + 1];
        for (const file of run.files ?? []) fs.writeFileSync(path.join(path.dirname(template), file), 'x');
        child.stdout.emit('data', Buffer.from('[download]  50.0% of 1MiB\n'));
        for (const part of [run.stderr ?? []].flat()) child.stderr.emit('data', Buffer.from(part));
        child.emit('close', run.code);
      }, 5);
      return child;
    })
  };
});

const { DownloadEngine } = await import('../electron/engine');

const settings = { quality: 'best', cookiesFilePath: '', cookiesBrowser: 'none' } as unknown as AppSettings;
let staging: string;

beforeEach(() => {
  runs.length = 0;
  calls.length = 0;
  staging = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-engine-stage-'));
  vi.spyOn(DownloadEngine.prototype, 'ensureYtDlp').mockResolvedValue('C:\\fake\\yt-dlp.exe');
  vi.spyOn(DownloadEngine.prototype, 'findFfmpeg').mockResolvedValue('C:\\fake\\ffmpeg.exe');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(staging, { recursive: true, force: true });
});

afterAll(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

describe('downloadToDir subtitle fallback (VC-008)', () => {
  it('a subtitle failure is retried once without subtitles and the video is kept', async () => {
    runs.push(
      {
        code: 1,
        stderr: "ERROR: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests\n",
        files: ['abc_00001.mp4.part', 'abc_00001.en.vtt']
      },
      { code: 0, files: ['abc_00001.mp4', 'abc_00001.jpg'] }
    );
    const progress: number[] = [];
    const result = await new DownloadEngine().downloadToDir(
      'https://www.youtube.com/watch?v=abc',
      staging,
      'mp4',
      settings,
      (p) => progress.push(p)
    );

    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('--sub-langs');
    expect(calls[1]).not.toContain('--sub-langs');
    expect(calls[1]).not.toContain('--write-subs');
    expect(calls[1].slice(-2)).toEqual(['--', 'https://www.youtube.com/watch?v=abc']);
    expect(result.files.map((f) => path.basename(f))).toEqual(['abc_00001.mp4']);
    expect(result.transcript).toBe('');
    // The first run's partial files were removed before the retry.
    expect(fs.readdirSync(staging).sort()).toEqual(['abc_00001.jpg', 'abc_00001.mp4']);
    expect(progress.length).toBeGreaterThan(0);
  });

  it('another failure is reported as it is, without a retry', async () => {
    runs.push({ code: 1, stderr: 'ERROR: [twitter] 1: No video could be found in this tweet\n' });
    await expect(
      new DownloadEngine().downloadToDir('https://x.com/a/status/1', staging, 'mp4', settings, () => {})
    ).rejects.toThrow(/No video could be found/);
    expect(calls).toHaveLength(1);
  });

  it('a second subtitle failure is reported, no third run', async () => {
    const sub = (lang: string) => `ERROR: Unable to download video subtitles for '${lang}': HTTP Error 429\n`;
    runs.push({ code: 1, stderr: sub('tr') }, { code: 1, stderr: sub('en') });
    await expect(
      new DownloadEngine().downloadToDir('https://www.youtube.com/watch?v=abc', staging, 'mp4', settings, () => {})
    ).rejects.toThrow(/subtitles for 'en'/);
    expect(calls).toHaveLength(2);
    expect(calls[1]).not.toContain('--sub-langs');
  });

  it('a subtitle error split across two output chunks is still recognised', async () => {
    runs.push(
      { code: 1, stderr: ['ERROR: Unable to download video ', "subtitles for 'en': HTTP Error 429\n"] },
      { code: 0, files: ['abc_00001.mp4'] }
    );
    await new DownloadEngine().downloadToDir('https://www.youtube.com/watch?v=abc', staging, 'mp4', settings, () => {});
    expect(calls).toHaveLength(2);
  });

  it('a subtitle error followed by long output is still retried (not only the 2,000-char tail)', async () => {
    const noise = `${'WARNING: some long diagnostic line\n'.repeat(200)}`;
    runs.push(
      { code: 1, stderr: `ERROR: Unable to download video subtitles for 'en': HTTP Error 429\n${noise}` },
      { code: 0, files: ['abc_00001.mp4'] }
    );
    const result = await new DownloadEngine().downloadToDir(
      'https://www.youtube.com/watch?v=abc',
      staging,
      'mp4',
      settings,
      () => {}
    );
    expect(calls).toHaveLength(2);
    expect(result.files.map((f) => path.basename(f))).toEqual(['abc_00001.mp4']);
  });
});

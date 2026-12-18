import { describe, expect, it } from 'vitest';
import { buildDownloadArgs, shouldRetryWithoutSubtitles, SUBTITLE_LANGS } from '../electron/ytdlpArgs';

const base = {
  commonArgs: ['--no-warnings', '--ffmpeg-location', 'C:\\ff'],
  outputTemplate: 'C:\\dl\\.tmp\\job\\%(id)s_%(autonumber)s.%(ext)s',
  format: 'mp4' as const,
  quality: 'best' as const,
  url: 'https://www.youtube.com/watch?v=abc',
  subtitles: true
};

describe('buildDownloadArgs', () => {
  it('asks only for plain en/tr and original English subtitles', () => {
    const args = buildDownloadArgs(base);
    expect(SUBTITLE_LANGS).toBe('en,tr,en-orig');
    expect(args[args.indexOf('--sub-langs') + 1]).toBe('en,tr,en-orig');
    expect(args).toContain('--write-subs');
    expect(args).toContain('--write-auto-subs');
    expect(args.join(' ')).not.toMatch(/\.\*/);
  });

  it('without subtitles leaves out every subtitle option and keeps the rest', () => {
    const withSubs = buildDownloadArgs(base);
    const without = buildDownloadArgs({ ...base, subtitles: false });
    for (const flag of ['--write-subs', '--write-auto-subs', '--sub-langs', '--sub-format', SUBTITLE_LANGS, 'vtt']) {
      expect(without).not.toContain(flag);
    }
    const subtitleOnly = new Set(['--write-subs', '--write-auto-subs', '--sub-langs', SUBTITLE_LANGS, '--sub-format', 'vtt']);
    expect(without).toEqual(withSubs.filter((a) => !subtitleOnly.has(a)));
  });

  it('keeps the URL last, after --, for every format and quality', () => {
    for (const format of ['mp4', 'mp3', 'gif'] as const) {
      for (const quality of ['best', '1080p', '720p'] as const) {
        const args = buildDownloadArgs({ ...base, format, quality });
        expect(args.slice(-2)).toEqual(['--', base.url]);
        expect(args.slice(0, 3)).toEqual(base.commonArgs);
      }
    }
  });

  it('picks the format options as before', () => {
    expect(buildDownloadArgs({ ...base, format: 'mp3' })).toEqual(expect.arrayContaining(['-x', '--audio-format', 'mp3']));
    const hd = buildDownloadArgs({ ...base, quality: '1080p' });
    expect(hd[hd.indexOf('-S') + 1]).toBe('vcodec:h264,res:1080,ext:mp4:m4a');
    const best = buildDownloadArgs(base);
    expect(best[best.indexOf('-S') + 1]).toBe('vcodec:h264,ext:mp4:m4a');
    expect(best[best.indexOf('--merge-output-format') + 1]).toBe('mp4');
  });
});

describe('shouldRetryWithoutSubtitles', () => {
  it('retries a failure about subtitles once (only when the run had subtitles)', () => {
    const err = "ERROR: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests";
    expect(shouldRetryWithoutSubtitles(err, true)).toBe(true);
    expect(shouldRetryWithoutSubtitles('WARNING: x\nERROR: Subtitles conversion failed', true)).toBe(true);
    expect(shouldRetryWithoutSubtitles(err, false)).toBe(false);
  });

  it('does not retry other failures', () => {
    expect(shouldRetryWithoutSubtitles('ERROR: [twitter] 123: No video could be found in this tweet', true)).toBe(false);
    expect(shouldRetryWithoutSubtitles('ERROR: unable to download video data: HTTP Error 429', true)).toBe(false);
    expect(shouldRetryWithoutSubtitles('', true)).toBe(false);
  });
});

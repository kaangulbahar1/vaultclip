import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  THUMB_EXTENSIONS,
  createLineBuffer,
  createProgressTracker,
  extractHashtags,
  isThumbnailFile,
  matchThumbnail,
  parseVttToText,
  parseProgressLine
} from '../electron/parse';

describe('parseVttToText', () => {
  it('drops the header, cue numbers, timestamps and tags', () => {
    const vtt = [
      'WEBVTT',
      'Kind: captions',
      'Language: en',
      '',
      '1',
      '00:00:00.000 --> 00:00:02.000',
      '<c>hello world</c>',
      '',
      '2',
      '00:00:02.000 --> 00:00:04.000',
      'second line'
    ].join('\n');
    expect(parseVttToText(vtt)).toBe('hello world second line');
  });

  it('removes duplicate lines', () => {
    const vtt = ['WEBVTT', '00:00:01.000 --> 00:00:02.000', 'same', 'same', 'other'].join('\n');
    expect(parseVttToText(vtt)).toBe('same other');
  });

  it('caps the transcript at 8000 characters', () => {
    const long = 'x'.repeat(12000);
    const out = parseVttToText(`WEBVTT\n00:00:01.000 --> 00:00:02.000\n${long}`);
    expect(out.length).toBe(8000);
  });

  it('returns an empty string for an empty file', () => {
    expect(parseVttToText('')).toBe('');
  });
});

describe('extractHashtags', () => {
  it('lowercases, dedupes and caps at 8 tags', () => {
    expect(extractHashtags('Loving #Hello and #world and again #hello')).toEqual(['hello', 'world']);
  });

  it('ignores single character tags', () => {
    expect(extractHashtags('#a #ok')).toEqual(['ok']);
  });

  it('caps the result at 8 entries', () => {
    const tags = Array.from({ length: 12 }, (_, i) => `#tag${i}`).join(' ');
    expect(extractHashtags(tags)).toHaveLength(8);
  });

  it('returns an empty array when there are no hashtags', () => {
    expect(extractHashtags('no tags here')).toEqual([]);
  });
});

describe('isThumbnailFile', () => {
  it('matches known thumbnail extensions case-insensitively', () => {
    expect(THUMB_EXTENSIONS).toEqual(['.jpg', '.jpeg', '.png', '.webp', '.image']);
    expect(isThumbnailFile('video.jpg')).toBe(true);
    expect(isThumbnailFile('VIDEO.JPG')).toBe(true);
    expect(isThumbnailFile('video.jpeg')).toBe(true);
    expect(isThumbnailFile('video.png')).toBe(true);
    expect(isThumbnailFile('video.webp')).toBe(true);
    expect(isThumbnailFile('video.image')).toBe(true);
  });

  it('rejects media files and files without an extension', () => {
    expect(isThumbnailFile('video.mp4')).toBe(false);
    expect(isThumbnailFile('video')).toBe(false);
  });
});

describe('matchThumbnail', () => {
  it('matches the thumbnail with the same stem', () => {
    const media = path.join('/tmp', 'abc_00001.mp4');
    const thumbs = [path.join('/tmp', 'abc_00001.jpg'), path.join('/tmp', 'abc_00002.jpg')];
    expect(matchThumbnail(media, thumbs)).toBe(thumbs[0]);
  });

  it('falls back to the only thumbnail', () => {
    const media = path.join('/tmp', 'abc_00001.mp4');
    const thumbs = [path.join('/tmp', 'something.jpg')];
    expect(matchThumbnail(media, thumbs)).toBe(thumbs[0]);
  });

  it('returns null when nothing matches and there are several thumbnails', () => {
    const media = path.join('/tmp', 'abc_00001.mp4');
    const thumbs = [path.join('/tmp', 'one.jpg'), path.join('/tmp', 'two.jpg')];
    expect(matchThumbnail(media, thumbs)).toBeNull();
  });

  it('returns null when there are no thumbnails', () => {
    expect(matchThumbnail(path.join('/tmp', 'abc_00001.mp4'), [])).toBeNull();
  });
});

describe('createLineBuffer', () => {
  it('joins lines split across chunks and characters split across bytes; flush gives the last line', () => {
    const lines: string[] = [];
    const buf = createLineBuffer((l) => lines.push(l));
    const ş = Buffer.from('ş', 'utf-8'); // 2 bytes
    buf.push(Buffer.from('[download]  10.0%\r\nERROR: Unable to '));
    buf.push(Buffer.from("download subtitles\nyarı"));
    buf.push(ş.subarray(0, 1));
    buf.push(Buffer.concat([ş.subarray(1), Buffer.from('ık')]));
    expect(lines).toEqual(['[download]  10.0%', 'ERROR: Unable to download subtitles']);
    buf.flush();
    expect(lines.at(-1)).toBe('yarışık');
    buf.flush();
    expect(lines).toHaveLength(3);
  });
});

describe('createProgressTracker (VC-058)', () => {
  const feed = (values: number[]) => {
    const track = createProgressTracker();
    return values.map((v) => Math.round(track(v)));
  };
  const nonDecreasing = (values: number[]) => values.every((v, i) => i === 0 || v >= values[i - 1]);

  it('never goes back when yt-dlp restarts at 0 % for the audio stream (QA: 10 → 41 → 31 → 82)', () => {
    const shown = feed([0, 39, 100, 26, 90, 100]);
    expect(nonDecreasing(shown)).toBe(true);
    expect(shown[shown.length - 1]).toBeLessThanOrEqual(100);
    expect(shown[shown.length - 1]).toBeGreaterThan(shown[2]);
  });

  it('never goes back on a 90 → 10 drop either (Instagram) and keeps moving in the second phase', () => {
    const shown = feed([10, 50, 90, 10, 50, 100]);
    expect(nonDecreasing(shown)).toBe(true);
    expect(shown[4]).toBeGreaterThan(shown[3]);
  });

  it('a single stream fills the first phase steadily', () => {
    expect(feed([0, 50, 100])).toEqual([0, 38, 75]);
  });

  it('many restarts (subtitles, VC-008 re-run) stay below 100 and never decrease', () => {
    const values: number[] = [];
    for (let i = 0; i < 10; i++) values.push(0, 50, 100);
    const shown = feed(values);
    expect(nonDecreasing(shown)).toBe(true);
    expect(Math.max(...shown)).toBeLessThanOrEqual(100);
  });

  it('ignores junk input', () => {
    const track = createProgressTracker();
    expect(track(Number.NaN)).toBe(0);
    expect(track(-5)).toBe(0);
    expect(track(500)).toBe(75);
  });
});

describe('parseProgressLine', () => {
  it('reads percent, speed and time left', () => {
    expect(parseProgressLine('[download]  42.3% of   10.00MiB at    2.50MiB/s ETA 00:09')).toEqual({ percent: 42.3, speed: 2621440, eta: 9 });
    expect(parseProgressLine('[download]   1.0% of ~ 1.20GiB at  900.00KiB/s ETA 01:02:03 (frag 1/90)')).toEqual({ percent: 1, speed: 921600, eta: 3723 });
    expect(parseProgressLine('[download] 100% of 10.00MiB in 00:00:04 at 2.4MiB/s')).toMatchObject({ percent: 100 });
    expect(parseProgressLine('[download]   0.0% of 10.00MiB at Unknown B/s ETA Unknown')).toEqual({ percent: 0 });
    expect(parseProgressLine('[Merger] Merging formats 50%')).toBeNull();
  });
});

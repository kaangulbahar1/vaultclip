import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  THUMB_EXTENSIONS,
  createLineBuffer,
  extractHashtags,
  isThumbnailFile,
  matchThumbnail,
  parseVttToText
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

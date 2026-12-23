import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryItem } from '../shared/types';
import { backfillThumbnails, needsThumbnail, thumbPathFor, jpegSize } from '../electron/thumbs';
import type { FrameExtractor, ThumbStore } from '../electron/thumbs';

function makeItem(overrides: Partial<LibraryItem>): LibraryItem {
  return {
    id: crypto.randomUUID(),
    videoKey: 'youtube:abc:mp4',
    url: 'https://www.youtube.com/watch?v=abc',
    platform: 'youtube',
    creatorHandle: '@creator',
    creatorName: 'Creator',
    title: 'Item',
    collection: 'Inbox',
    tags: [],
    format: 'mp4',
    filePath: '/tmp/missing.mp4',
    fileName: 'missing.mp4',
    fileSize: 10,
    duration: 10,
    thumbnailUrl: null,
    downloadedAt: new Date().toISOString(),
    source: 'app',
    ...overrides
  };
}

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-thumbs-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('thumbPathFor', () => {
  it('joins the thumbs dir with the item id and a jpg extension', () => {
    expect(thumbPathFor(path.join(tmpDir, 'thumbs'), 'abc-123')).toBe(
      path.join(tmpDir, 'thumbs', 'abc-123.jpg')
    );
  });
});

describe('needsThumbnail', () => {
  it('is false for mp3 items', () => {
    const media = path.join(tmpDir, 'audio.mp3');
    fs.writeFileSync(media, 'audio');
    expect(needsThumbnail(makeItem({ format: 'mp3', filePath: media }))).toBe(false);
  });

  it('is false when the media file is gone', () => {
    expect(needsThumbnail(makeItem({ filePath: path.join(tmpDir, 'gone.mp4') }))).toBe(false);
  });

  it('is true when the item has no thumbnail', () => {
    const media = path.join(tmpDir, 'video.mp4');
    fs.writeFileSync(media, 'video');
    expect(needsThumbnail(makeItem({ filePath: media }))).toBe(true);
  });

  it('is true when the thumbnail path is set but the file is missing', () => {
    const media = path.join(tmpDir, 'video.mp4');
    fs.writeFileSync(media, 'video');
    expect(
      needsThumbnail(
        makeItem({ filePath: media, thumbnailPath: path.join(tmpDir, 'thumbs', 'gone.jpg') })
      )
    ).toBe(true);
  });

  it('is false when the thumbnail exists', () => {
    const media = path.join(tmpDir, 'video.mp4');
    const thumb = path.join(tmpDir, 'video.jpg');
    fs.writeFileSync(media, 'video');
    fs.writeFileSync(thumb, 'thumb');
    expect(needsThumbnail(makeItem({ filePath: media, thumbnailPath: thumb }))).toBe(false);
  });
});

describe('backfillThumbnails', () => {
  it('creates a thumbnail only for items that need one', async () => {
    const thumbsDir = path.join(tmpDir, 'thumbs');

    const mp3Media = path.join(tmpDir, 'audio.mp3');
    fs.writeFileSync(mp3Media, 'audio');
    const mp3Item = makeItem({ format: 'mp3', filePath: mp3Media });

    const missingMediaItem = makeItem({ filePath: path.join(tmpDir, 'gone.mp4') });

    const validMedia = path.join(tmpDir, 'valid.mp4');
    fs.writeFileSync(validMedia, 'video');
    const validItem = makeItem({ filePath: validMedia });

    const library = [mp3Item, missingMediaItem, validItem];
    const updateLibraryItem = vi.fn((id: string, patch: Partial<LibraryItem>) => {
      const target = library.find((item) => item.id === id);
      if (!target) return null;
      Object.assign(target, patch);
      return target;
    });
    const store = {
      getLibrary: () => [...library],
      updateLibraryItem
    } as unknown as ThumbStore;

    const extractFrame = vi.fn(async (_input: string, output: string) => {
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, 'frame');
      return true;
    });
    const extractor = { extractFrame } as unknown as FrameExtractor;

    const result = await backfillThumbnails(store, extractor, thumbsDir, 2);

    expect(result).toEqual({ created: 1, failed: 0 });
    expect(extractFrame).toHaveBeenCalledTimes(1);
    expect(updateLibraryItem).toHaveBeenCalledTimes(1);
    expect(updateLibraryItem).toHaveBeenCalledWith(validItem.id, {
      thumbnailPath: thumbPathFor(thumbsDir, validItem.id)
    });
    expect(fs.existsSync(thumbPathFor(thumbsDir, validItem.id))).toBe(true);
  });

  it('counts failures without throwing', async () => {
    const thumbsDir = path.join(tmpDir, 'thumbs');
    const media = path.join(tmpDir, 'video.mp4');
    fs.writeFileSync(media, 'video');
    const item = makeItem({ filePath: media });

    const store = {
      getLibrary: () => [item],
      updateLibraryItem: vi.fn()
    } as unknown as ThumbStore;
    const extractor = {
      extractFrame: vi.fn(async () => {
        throw new Error('ffmpeg exploded');
      })
    } as unknown as FrameExtractor;

    const result = await backfillThumbnails(store, extractor, thumbsDir, 2);

    expect(result).toEqual({ created: 0, failed: 1 });
  });

  it('handles an empty library', async () => {
    const store = {
      getLibrary: () => [],
      updateLibraryItem: vi.fn()
    } as unknown as ThumbStore;
    const extractor = { extractFrame: vi.fn() } as unknown as FrameExtractor;

    await expect(backfillThumbnails(store, extractor, path.join(tmpDir, 'thumbs'))).resolves.toEqual({
      created: 0,
      failed: 0
    });
    expect(extractor.extractFrame).not.toHaveBeenCalled();
  });
});

describe('jpegSize', () => {
  const jpeg = (width: number, height: number, before = Buffer.alloc(0), sof = 0xc0) =>
    Buffer.concat([Buffer.from([0xff, 0xd8]), before, Buffer.from([0xff, sof, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0, 0])]);
  it('finds the frame size behind other segments', () => {
    const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 20]), Buffer.alloc(18, 0xff)]);
    const huffman = Buffer.from([0xff, 0xc4, 0, 4, 1, 2]);
    expect(jpegSize(jpeg(1080, 1920))).toEqual({ width: 1080, height: 1920 });
    expect(jpegSize(jpeg(640, 360, Buffer.concat([exif, huffman, Buffer.from([0xff])]), 0xc2))).toEqual({ width: 640, height: 360 });
  });
  it('gives nothing for other or broken files', () => {
    for (const bad of [Buffer.alloc(0), Buffer.from('GIF89a........'), jpeg(0, 10), jpeg(10, 10).subarray(0, 8)]) expect(jpegSize(bad)).toBeNull();
  });
});

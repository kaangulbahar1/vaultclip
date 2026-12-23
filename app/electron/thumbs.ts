import fs from 'node:fs';
import path from 'node:path';
import { LibraryItem } from '../shared/types';

export function thumbPathFor(thumbsDir: string, itemId: string): string {
  return path.join(thumbsDir, `${itemId}.jpg`);
}

/** Width and height from a JPEG's frame header, without decoding the picture. Null when it is no JPEG. */
export function jpegSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    // SOF0..SOF15 carry the size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

export function readJpegSize(file: string): { width: number; height: number } | null {
  try {
    return jpegSize(fs.readFileSync(file));
  } catch {
    return null;
  }
}

export interface ThumbStore {
  getLibrary(): LibraryItem[];
  updateLibraryItem(id: string, patch: Partial<LibraryItem>): unknown;
}

export interface FrameExtractor {
  extractFrame(input: string, output: string): Promise<boolean>;
}

export function needsThumbnail(item: LibraryItem): boolean {
  if (item.format === 'mp3') return false;
  if (!fs.existsSync(item.filePath)) return false;
  if (!item.thumbnailPath) return true;
  return !fs.existsSync(item.thumbnailPath);
}

export async function backfillThumbnails(
  store: ThumbStore,
  extractor: FrameExtractor,
  thumbsDir: string,
  concurrency = 2
): Promise<{ created: number; failed: number }> {
  const pending = store.getLibrary().filter(needsThumbnail);
  let created = 0;
  let failed = 0;
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < pending.length) {
      const item = pending[cursor];
      cursor += 1;
      const out = thumbPathFor(thumbsDir, item.id);
      try {
        const ok = await extractor.extractFrame(item.filePath, out);
        if (ok) {
          const size = readJpegSize(out);
          store.updateLibraryItem(item.id, {
            thumbnailPath: out,
            ...(size ? { thumbWidth: size.width, thumbHeight: size.height } : {})
          });
          created += 1;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
  };

  const workers: Promise<void>[] = [];
  const workerCount = Math.max(1, Math.min(concurrency, pending.length || 1));
  for (let i = 0; i < workerCount; i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);

  return { created, failed };
}

/** Picture sizes for items saved before 2.0 (read from the local thumbnails). */
export function missingThumbSizes(library: readonly LibraryItem[]): Map<string, Partial<LibraryItem>> {
  const patches = new Map<string, Partial<LibraryItem>>();
  for (const item of library) {
    if ((item.thumbWidth && item.thumbHeight) || !item.thumbnailPath) continue;
    const size = readJpegSize(item.thumbnailPath);
    if (size) patches.set(item.id, { thumbWidth: size.width, thumbHeight: size.height });
  }
  return patches;
}

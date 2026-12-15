import fs from 'node:fs';
import path from 'node:path';
import { LibraryItem } from '../shared/types';

export function thumbPathFor(thumbsDir: string, itemId: string): string {
  return path.join(thumbsDir, `${itemId}.jpg`);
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
          store.updateLibraryItem(item.id, { thumbnailPath: out });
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

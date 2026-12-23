import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LibraryItem } from '../shared/types';
import { getUniqueFilePath, moveFileSafe } from './downloader';
import { buildOrganizedPath } from './organizer';
import type { AppStore } from './store';
import { thumbPathFor } from './thumbs';

// Changes to clips already in the archive (window, phone). Paths are always worked out here, never
// taken from the caller.

/** Moves clips to a collection. With the "by collection" folder layout their files move too; a clip
 *  whose file cannot be moved (open in another program) stays where it is. Returns those ids. */
export function moveToCollection(store: AppStore, ids: readonly string[], collection: string): string[] {
  const kept: string[] = [];
  const settings = store.getSettings();
  const patches = new Map<string, Partial<LibraryItem>>();
  for (const item of store.getLibrary()) {
    if (!ids.includes(item.id) || item.collection === collection) continue;
    const patch: Partial<LibraryItem> = { collection };
    if (settings.organizationPreset === 'collection_platform_creator' && fs.existsSync(item.filePath)) {
      const organized = buildOrganizedPath({
        downloadRoot: settings.downloadRoot,
        preset: settings.organizationPreset,
        platform: item.platform,
        creatorHandle: item.creatorHandle,
        collection,
        title: item.title,
        shortId: item.id.slice(0, 8),
        extension: path.extname(item.filePath) || `.${item.format}`
      });
      const dest = getUniqueFilePath(path.join(organized.dir, item.fileName));
      try {
        moveFileSafe(item.filePath, dest);
      } catch (err) {
        console.error('[library] could not move:', err);
        kept.push(item.id);
        continue;
      }
      patch.filePath = dest;
      patch.fileName = path.basename(dest);
    }
    patches.set(item.id, patch);
  }
  store.patchLibrary(patches);
  return kept;
}

export interface Trimmer {
  trimMedia(input: string, start: number, end: number, output: string): Promise<void>;
}

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Saves a piece of a clip as a clip of its own. The original stays as it is. */
export async function trimItem(store: AppStore, trimmer: Trimmer, thumbsDir: string, id: string, start: number, end: number): Promise<LibraryItem> {
  const item = store.getLibrary().find((x) => x.id === id);
  if (!item || !fs.existsSync(item.filePath)) throw new Error('Source media file not found.');
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 0.1) throw new Error('Invalid range.');
  const parsed = path.parse(item.filePath);
  const out = getUniqueFilePath(path.join(parsed.dir, `${parsed.name}_trim_${Math.floor(start)}-${Math.floor(end)}${parsed.ext}`));
  await trimmer.trimMedia(item.filePath, start, end, out);
  const trimmed: LibraryItem = {
    ...item,
    id: crypto.randomUUID(),
    videoKey: `${item.videoKey}:trim:${Date.now()}`,
    title: `${item.title} (${clock(start)}–${clock(end)})`,
    filePath: out,
    fileName: path.basename(out),
    fileSize: fs.statSync(out).size,
    duration: Math.max(1, Math.round(end - start)),
    downloadedAt: new Date().toISOString(),
    favorite: false,
    source: 'trim'
  };
  // Its own copy of the thumbnail: deleting one clip must not blank the other.
  if (item.thumbnailPath && fs.existsSync(item.thumbnailPath)) {
    trimmed.thumbnailPath = thumbPathFor(thumbsDir, trimmed.id);
    fs.copyFileSync(item.thumbnailPath, trimmed.thumbnailPath);
  }
  store.addLibraryItem(trimmed);
  return trimmed;
}

/** Takes clips out of the archive. With `trash`, their files go to the system trash first; a file that
 *  cannot be moved there keeps its clip in the archive. Returns the ids that are still there. */
export async function removeItems(store: AppStore, ids: readonly string[], trash: ((file: string) => Promise<void>) | null): Promise<string[]> {
  const kept: string[] = [];
  const gone = new Set<string>();
  const wanted = new Set(ids);
  for (const item of store.getLibrary()) {
    const { id } = item;
    if (!wanted.has(id)) continue;
    if (trash && fs.existsSync(item.filePath)) {
      try {
        await trash(item.filePath);
      } catch (err) {
        console.error('[library] could not move to trash:', err);
        kept.push(id);
        continue;
      }
    }
    gone.add(id);
  }
  // Written once: with thousands of clips every write of the library takes a while.
  store.removeLibraryItems(gone);
  return kept;
}

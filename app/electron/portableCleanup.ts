import fs from 'node:fs';
import path from 'node:path';

// The Portable exe (electron-builder's NSIS "portable" target) unpacks the whole app (~250 MB) into
// the temp dir on every launch, runs it, and deletes the folder when the app's main process exits.
// Chromium helper processes of the same exe are often still running at that moment, so
// `VaultClip.exe` and `ffmpeg.dll` stay behind for good (QA 1.2.1 F4). A later Portable start
// removes those leftovers here (VC-054).
//
// Two layouts: since VC-054 every launch unpacks into its own NSIS plugin dir,
// `%TEMP%\ns<random>.tmp\app\`; versions up to 1.2.1 used one fixed `%TEMP%\<27-char build id>\`.

const PLUGIN_DIR = /^ns[A-Za-z0-9]{1,12}\.tmp$/;
const LEGACY_DIR = /^[A-Za-z0-9]{27}$/;
// A leftover is first renamed to <name>-vaultclip-old; when deleting it fails part way, the name is
// recorded in a small list in userData, and only listed names are deleted again later. That list,
// not the name, shows the folder is ours.
const MOVED_SUFFIX = '-vaultclip-old';
// A launch that is still unpacking can have no file open for a moment, so the rename test alone
// could pass. Leftovers are only touched once nothing in them changed for this long (the stub's
// own delete at close counts as a change).
export const PORTABLE_MIN_AGE_MS = 2 * 60 * 1000;

async function exists(p: string): Promise<boolean> {
  try {
    await fs.promises.lstat(p);
    return true;
  } catch {
    return false;
  }
}

// The layout of a temp-dir entry when it is an unpack dir of this app (its exe inside), else null.
export async function portableLayout(tempDir: string, name: string, exeName: string): Promise<'plugin' | 'legacy' | null> {
  const dir = path.join(tempDir, name);
  if (PLUGIN_DIR.test(name)) return (await exists(path.join(dir, 'app', exeName))) ? 'plugin' : null;
  if (LEGACY_DIR.test(name)) return (await exists(path.join(dir, exeName))) ? 'legacy' : null;
  return null;
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Newest change time of the folders an unpacking launch writes into, or null when one of them
// cannot be read (then the folder is left alone). `7z-out` exists only while the stub unpacks.
async function lastChangeMs(dir: string, layout: 'plugin' | 'legacy'): Promise<number | null> {
  const appDir = layout === 'plugin' ? path.join(dir, 'app') : dir;
  if (layout === 'plugin' && (await exists(path.join(dir, '7z-out')))) return Number.POSITIVE_INFINITY;
  let newest = 0;
  for (const p of [dir, appDir, path.join(appDir, 'resources'), path.join(appDir, 'locales')]) {
    try {
      newest = Math.max(newest, (await fs.promises.lstat(p)).mtimeMs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT' && p !== dir && p !== appDir) continue;
      return null;
    }
  }
  return newest;
}

async function readList(file: string): Promise<string[]> {
  try {
    const data: unknown = JSON.parse(await fs.promises.readFile(file, 'utf-8'));
    return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string' && x.endsWith(MOVED_SUFFIX)) : [];
  } catch {
    return [];
  }
}

async function writeList(file: string, names: string[]): Promise<void> {
  try {
    if (names.length === 0) await fs.promises.rm(file, { force: true });
    else await fs.promises.writeFile(file, JSON.stringify(names), 'utf-8');
  } catch {
    // the next start finds the leftover again by its exe, or not at all: nothing breaks
  }
}

export interface PortableSweepOptions {
  minAgeMs?: number;
  now?: number;
}

// Removes the unpack dirs that no running instance uses. The running app's own dir (the one that
// holds `ownExePath`) is never touched; another running Portable instance holds its exe open, and
// Windows refuses to rename a folder with an open file, so a rename comes first and only a folder
// that could be moved away is deleted. `listFile` (in userData) records moved folders whose
// deletion did not finish. Never throws.
export async function sweepPortableLeftovers(
  tempDir: string,
  exeName: string,
  ownExePath: string,
  listFile: string,
  { minAgeMs = PORTABLE_MIN_AGE_MS, now = Date.now() }: PortableSweepOptions = {}
): Promise<string[]> {
  const removed: string[] = [];
  let names: string[];
  try {
    names = await fs.promises.readdir(tempDir);
  } catch {
    return removed;
  }
  const pending = new Set(await readList(listFile));
  const remove = async (target: string, movedName: string): Promise<boolean> => {
    try {
      await fs.promises.rm(target, { recursive: true, force: true });
    } catch {
      // checked below
    }
    if (await exists(target)) {
      pending.add(movedName);
      return false;
    }
    pending.delete(movedName);
    return true;
  };

  for (const name of names) {
    const dir = path.join(tempDir, name);
    try {
      const st = await fs.promises.lstat(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      if (name.endsWith(MOVED_SUFFIX)) {
        if (pending.has(name) && (await remove(dir, name))) removed.push(name);
        continue;
      }
      const layout = await portableLayout(tempDir, name, exeName);
      if (!layout || isInside(ownExePath, dir)) continue;
      const changed = await lastChangeMs(dir, layout);
      if (changed === null || now - changed < minAgeMs) continue;
      const movedName = `${name}${MOVED_SUFFIX}`;
      await fs.promises.rename(dir, path.join(tempDir, movedName));
      if (await remove(path.join(tempDir, movedName), movedName)) removed.push(name);
    } catch {
      // in use (rename refused) or unreadable: the next sweep tries again
    }
  }
  // Forget listed folders that are gone (deleted by hand, TEMP cleaned).
  for (const movedName of [...pending]) {
    if (!(await exists(path.join(tempDir, movedName)))) pending.delete(movedName);
  }
  await writeList(listFile, [...pending]);
  return removed;
}

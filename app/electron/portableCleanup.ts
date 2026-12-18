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
// A leftover that an earlier sweep moved aside but could not delete completely.
const MOVED_SUFFIX = '-vaultclip-old';
// A launch that is still unpacking can have no file open for a moment, so the rename test alone
// could pass. Leftovers are only touched once nothing in them changed for this long (the stub's
// own delete at close counts as a change).
export const PORTABLE_MIN_AGE_MS = 2 * 60 * 1000;

// What marks a folder as this app's unpack dir: the exe, at the top (legacy) or in `app\`.
function appDirOf(dir: string, layout: 'plugin' | 'legacy'): string {
  return layout === 'plugin' ? path.join(dir, 'app') : dir;
}

// The folder to delete for a temp-dir entry, or null when it is not a Portable unpack dir of this app.
// A moved-aside folder still has to show it is ours: what could not be deleted (VaultClip.exe or
// ffmpeg.dll, the files a still-running helper kept open), or nothing at all.
export function portableLeftoverDir(tempDir: string, name: string, exeName: string): string | null {
  const dir = path.join(tempDir, name);
  if (name.endsWith(MOVED_SUFFIX)) {
    const base = name.slice(0, -MOVED_SUFFIX.length);
    const layout = PLUGIN_DIR.test(base) ? 'plugin' : LEGACY_DIR.test(base) ? 'legacy' : null;
    if (!layout) return null;
    try {
      if (fs.readdirSync(dir).length === 0) return dir;
    } catch {
      return null;
    }
    const inner = appDirOf(dir, layout);
    return [exeName, 'ffmpeg.dll'].some((f) => fs.existsSync(path.join(inner, f))) ? dir : null;
  }
  if (PLUGIN_DIR.test(name)) return fs.existsSync(path.join(dir, 'app', exeName)) ? dir : null;
  if (LEGACY_DIR.test(name)) return fs.existsSync(path.join(dir, exeName)) ? dir : null;
  return null;
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function lastChangeMs(dir: string): Promise<number> {
  let newest = 0;
  for (const p of [dir, path.join(dir, 'app')]) {
    try {
      newest = Math.max(newest, (await fs.promises.lstat(p)).mtimeMs);
    } catch {
      // no app\ in the legacy layout
    }
  }
  return newest;
}

// Removes the unpack dirs that no running instance uses. The running app's own dir (the one that
// holds `ownExePath`) is never touched; another running Portable instance holds its exe open, and
// Windows refuses to rename a folder with an open file, so a rename comes first and only a folder
// that could be moved away is deleted. Never throws.
export async function sweepPortableLeftovers(
  tempDir: string,
  exeName: string,
  ownExePath: string,
  { minAgeMs = PORTABLE_MIN_AGE_MS, now = Date.now() }: { minAgeMs?: number; now?: number } = {}
): Promise<string[]> {
  const removed: string[] = [];
  let names: string[];
  try {
    names = await fs.promises.readdir(tempDir);
  } catch {
    return removed;
  }
  for (const name of names) {
    const dir = portableLeftoverDir(tempDir, name, exeName);
    if (!dir || isInside(ownExePath, dir)) continue;
    try {
      const st = await fs.promises.lstat(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      const moved = name.endsWith(MOVED_SUFFIX);
      if (!moved && now - (await lastChangeMs(dir)) < minAgeMs) continue;
      let target = dir;
      if (!moved) {
        target = `${dir}${MOVED_SUFFIX}`;
        await fs.promises.rename(dir, target);
      }
      await fs.promises.rm(target, { recursive: true, force: true });
      removed.push(name);
    } catch {
      // in use, or a file could not be deleted yet: the next sweep tries again
    }
  }
  return removed;
}

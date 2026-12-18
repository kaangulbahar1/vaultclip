import fs from 'node:fs';
import path from 'node:path';

// The Portable exe (electron-builder's NSIS "portable" target) unpacks the whole app (~250 MB) into
// the temp dir on every launch, runs it, and deletes the folder when the app's main process exits.
// Chromium helper processes of the same exe are often still running at that moment, so
// `VaultClip.exe` and `ffmpeg.dll` stay behind for good (QA 1.2.1 F4). The next Portable start
// removes those leftovers here (VC-054).
//
// Two layouts: since VC-054 every launch unpacks into its own NSIS plugin dir,
// `%TEMP%\ns<random>.tmp\app\`; versions up to 1.2.1 used one fixed `%TEMP%\<27-char build id>\`.

const PLUGIN_DIR = /^ns[A-Za-z0-9]{1,12}\.tmp$/;
const LEGACY_DIR = /^[A-Za-z0-9]{27}$/;
// A leftover that an earlier sweep moved aside but could not delete completely.
const MOVED_SUFFIX = '-vaultclip-old';

// The folder to delete for a temp-dir entry, or null when it is not a Portable unpack dir of this app.
export function portableLeftoverDir(tempDir: string, name: string, exeName: string): string | null {
  if (name.endsWith(MOVED_SUFFIX)) {
    const base = name.slice(0, -MOVED_SUFFIX.length);
    return PLUGIN_DIR.test(base) || LEGACY_DIR.test(base) ? path.join(tempDir, name) : null;
  }
  if (PLUGIN_DIR.test(name)) {
    return fs.existsSync(path.join(tempDir, name, 'app', exeName)) ? path.join(tempDir, name) : null;
  }
  if (LEGACY_DIR.test(name)) {
    return fs.existsSync(path.join(tempDir, name, exeName)) ? path.join(tempDir, name) : null;
  }
  return null;
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Removes the unpack dirs that no running instance uses. The running app's own dir (the one that
// holds `ownExePath`) is never touched; another running Portable instance holds its exe open, and
// Windows refuses to rename a folder with an open file, so a rename comes first and only a folder
// that could be moved away is deleted. Never throws.
export async function sweepPortableLeftovers(
  tempDir: string,
  exeName: string,
  ownExePath: string
): Promise<string[]> {
  const removed: string[] = [];
  let names: string[];
  try {
    names = fs.readdirSync(tempDir);
  } catch {
    return removed;
  }
  for (const name of names) {
    const dir = portableLeftoverDir(tempDir, name, exeName);
    if (!dir || isInside(ownExePath, dir)) continue;
    try {
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      let target = dir;
      if (!name.endsWith(MOVED_SUFFIX)) {
        target = `${dir}${MOVED_SUFFIX}`;
        fs.renameSync(dir, target);
      }
      await fs.promises.rm(target, { recursive: true, force: true });
      removed.push(name);
    } catch {
      // in use, or a file could not be deleted yet: the next start tries again
    }
  }
  return removed;
}

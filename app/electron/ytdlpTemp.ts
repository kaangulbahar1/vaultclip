import fs from 'node:fs';
import path from 'node:path';

// yt-dlp.exe is a PyInstaller one-file build: every run unpacks itself into a fresh `_MEI<n>`
// folder (~30 MB) in the temp dir and removes it on a normal exit. A run that is killed (a
// timeout, the app quitting mid-download) leaves the folder behind. VaultClip therefore runs
// yt-dlp with its own temp dir, `<userData>/tmp`, and removes what is left there (VC-053), so
// nothing piles up in the user's %TEMP%.

const UNPACK_DIR = /^_MEI\d+$/;
// A folder younger than this may still be in the middle of being unpacked by a run that started
// a moment ago: between two extracted files nothing in it is open, so the lock test below could
// pass. The startup sweep runs before any yt-dlp process of this app exists and uses 0.
export const IN_SESSION_MIN_AGE_MS = 2 * 60 * 1000;

export function ytDlpTempDir(userDataDir: string): string {
  return path.join(userDataDir, 'tmp');
}

// The environment for every yt-dlp process: the PyInstaller bootloader and Python take the temp
// dir from TMP/TEMP on Windows and TMPDIR elsewhere.
export function ytDlpEnv(tempDir: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...base, TMP: tempDir, TEMP: tempDir, TMPDIR: tempDir };
}

export function isUnpackDirName(name: string): boolean {
  return UNPACK_DIR.test(name);
}

export interface SweepResult {
  removed: string[];
  kept: string[];
}

// Removes the leftover unpack folders in `tempDir`. A folder that a running yt-dlp still uses is
// skipped: on Windows a folder with an open file (python3x.dll is loaded for the whole run)
// cannot be renamed, so it is first renamed out of the way and only deleted once that worked.
// Never throws: a sweep must not stop a download or the app's start.
export function sweepUnpackDirs(
  tempDir: string,
  { minAgeMs = 0, now = Date.now() }: { minAgeMs?: number; now?: number } = {}
): SweepResult {
  const result: SweepResult = { removed: [], kept: [] };
  let names: string[];
  try {
    names = fs.readdirSync(tempDir);
  } catch {
    return result;
  }
  for (const name of names) {
    const deleting = name.endsWith('.del') && isUnpackDirName(name.slice(0, -4));
    if (!deleting && !isUnpackDirName(name)) continue;
    const dir = path.join(tempDir, name);
    try {
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink()) continue;
      const born = st.birthtimeMs || st.mtimeMs;
      if (!deleting && now - born < minAgeMs) {
        result.kept.push(name);
        continue;
      }
      let target = dir;
      if (!deleting) {
        target = `${dir}.del`;
        fs.renameSync(dir, target);
      }
      fs.rmSync(target, { recursive: true, force: true });
      result.removed.push(name);
    } catch {
      // in use (rename refused) or a file could not be deleted yet: the next sweep tries again
      result.kept.push(name);
    }
  }
  return result;
}

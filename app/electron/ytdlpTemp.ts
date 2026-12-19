import fs from 'node:fs';
import path from 'node:path';

// yt-dlp.exe is a PyInstaller one-file build: every run unpacks itself into a fresh `_MEI<n>`
// folder (~30 MB) in the temp dir and removes it on a normal exit. A run that is killed (a
// timeout, the app quitting mid-download) leaves the folder behind. VaultClip therefore runs
// yt-dlp with its own temp dir, `<userData>/tmp`, and removes what is left there (VC-053), so
// nothing piles up in the user's %TEMP%.

// PyInstaller names the folder _MEI followed by hex digits (seen: _MEI000048082, _MEI0000525c2).
const UNPACK_DIR = /^_MEI[0-9a-fA-F]+$/;
// Whether a folder is still in use is decided by renaming it: Windows refuses to rename a folder
// with an open file (python3x.dll stays loaded for the whole run). A folder is also skipped while
// it changed recently, because between two extracted files of a run that just started nothing in
// it is open. Start-up sweep: a yt-dlp child that outlived a crashed app could just be unpacking
// (unpacking takes about a second; a minute leaves a wide margin for a slow disk or antivirus).
export const STARTUP_MIN_AGE_MS = 60 * 1000;
// After each run, during a session with other downloads possibly running.
export const IN_SESSION_MIN_AGE_MS = 2 * 60 * 1000;
// POSIX lets a folder with open files be renamed, so there the rename proves nothing: only the
// start-up sweep runs there (engine.ts), and only for folders untouched for a day. macOS is not
// shipped yet (D-006).
export const POSIX_MIN_AGE_MS = 24 * 60 * 60 * 1000;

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

export interface SweepOptions {
  minAgeMs: number;
  now?: number;
  platform?: NodeJS.Platform;
}

// Removes the leftover unpack folders in `tempDir`: renamed out of the way first (fails while in
// use on Windows), then deleted asynchronously so the main process is not blocked. A temp dir that
// is itself a link (junction, symlink) is not swept, so a redirected folder cannot make it delete
// elsewhere. Never throws: a sweep must not stop a download or the app's start.
export async function sweepUnpackDirs(tempDir: string, options: SweepOptions): Promise<SweepResult> {
  const result: SweepResult = { removed: [], kept: [] };
  const now = options.now ?? Date.now();
  const platform = options.platform ?? process.platform;
  const minAgeMs = platform === 'win32' ? options.minAgeMs : Math.max(options.minAgeMs, POSIX_MIN_AGE_MS);
  let names: string[];
  try {
    const root = fs.lstatSync(tempDir);
    if (!root.isDirectory() || root.isSymbolicLink()) return result;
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
      // Last change of the folder's entries: a run that is still unpacking keeps it fresh.
      if (!deleting && now - st.mtimeMs < minAgeMs) {
        result.kept.push(name);
        continue;
      }
      let target = dir;
      if (!deleting) {
        target = `${dir}.del`;
        fs.renameSync(dir, target);
      }
      await fs.promises.rm(target, { recursive: true, force: true });
      result.removed.push(name);
    } catch {
      // in use (rename refused) or a file could not be deleted yet: the next sweep tries again
      result.kept.push(name);
    }
  }
  return result;
}

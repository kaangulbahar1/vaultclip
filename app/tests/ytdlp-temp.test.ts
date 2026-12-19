import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  IN_SESSION_MIN_AGE_MS,
  POSIX_MIN_AGE_MS,
  STARTUP_MIN_AGE_MS,
  isUnpackDirName,
  sweepUnpackDirs,
  ytDlpEnv,
  ytDlpTempDir
} from '../electron/ytdlpTemp';

let dir: string;

function makeUnpackDir(name: string): string {
  const full = path.join(dir, name);
  fs.mkdirSync(full, { recursive: true });
  fs.writeFileSync(path.join(full, 'python313.dll'), 'x');
  return full;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-ytdlp-temp-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('ytDlpEnv', () => {
  it('points TMP, TEMP and TMPDIR at the app temp dir and keeps the rest', () => {
    const env = ytDlpEnv('C:\\ud\\tmp', { PATH: 'p', TEMP: 'C:\\Users\\x\\Temp', TMP: 'C:\\Users\\x\\Temp' });
    expect(env).toEqual({ PATH: 'p', TEMP: 'C:\\ud\\tmp', TMP: 'C:\\ud\\tmp', TMPDIR: 'C:\\ud\\tmp' });
  });

  it('the temp dir lives in userData', () => {
    expect(ytDlpTempDir(path.join('a', 'ud'))).toBe(path.join('a', 'ud', 'tmp'));
  });
});

describe('isUnpackDirName', () => {
  it('matches only PyInstaller unpack folders', () => {
    expect(isUnpackDirName('_MEI123456')).toBe(true);
    expect(isUnpackDirName('_MEI0000525c2')).toBe(true); // hex, as PyInstaller names them
    expect(isUnpackDirName('_MEI')).toBe(false);
    expect(isUnpackDirName('_MEIxyz')).toBe(false);
    expect(isUnpackDirName('x_MEI12')).toBe(false);
    expect(isUnpackDirName('_MEI12.del')).toBe(false);
  });
});

describe('sweepUnpackDirs', () => {
  const old = () => Date.now() + 60 * 60 * 1000; // "now" an hour later: every folder is old

  it('removes leftover unpack folders and touches nothing else', async () => {
    makeUnpackDir('_MEI1001');
    makeUnpackDir('_MEI00004a2f0');
    fs.mkdirSync(path.join(dir, 'other'));
    fs.writeFileSync(path.join(dir, '_MEI1003'), 'a file, not a folder');

    const result = await sweepUnpackDirs(dir, { minAgeMs: STARTUP_MIN_AGE_MS, now: old(), platform: 'win32' });

    expect(result.removed.sort()).toEqual(['_MEI00004a2f0', '_MEI1001']);
    expect(fs.readdirSync(dir).sort()).toEqual(['_MEI1003', 'other']);
  });

  it('finishes a folder an earlier sweep renamed but could not delete', async () => {
    makeUnpackDir('_MEI2001.del');
    expect((await sweepUnpackDirs(dir, { minAgeMs: STARTUP_MIN_AGE_MS, platform: 'win32' })).removed).toEqual([
      '_MEI2001.del'
    ]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it.runIf(process.platform === 'win32')('keeps a folder that a running process still uses (Windows)', async () => {
    const live = makeUnpackDir('_MEI3001');
    const fd = fs.openSync(path.join(live, 'python313.dll'), 'r');
    try {
      // Windows refuses to rename a folder with an open file: that is the "in use" test.
      const result = await sweepUnpackDirs(dir, { minAgeMs: 0, now: old() });
      expect(result.kept).toEqual(['_MEI3001']);
      expect(fs.existsSync(path.join(live, 'python313.dll'))).toBe(true);
    } finally {
      fs.closeSync(fd);
    }
  });

  it('keeps recently changed folders: at start (1 min) and in a session (2 min), a run may still be unpacking', async () => {
    makeUnpackDir('_MEI4001');
    expect(await sweepUnpackDirs(dir, { minAgeMs: STARTUP_MIN_AGE_MS, platform: 'win32' })).toEqual({
      removed: [],
      kept: ['_MEI4001']
    });
    const in90s = Date.now() + 90 * 1000;
    expect((await sweepUnpackDirs(dir, { minAgeMs: IN_SESSION_MIN_AGE_MS, now: in90s, platform: 'win32' })).kept).toEqual([
      '_MEI4001'
    ]);
    const later = Date.now() + IN_SESSION_MIN_AGE_MS + 1000;
    expect(
      (await sweepUnpackDirs(dir, { minAgeMs: IN_SESSION_MIN_AGE_MS, now: later, platform: 'win32' })).removed
    ).toEqual(['_MEI4001']);
  });

  it('off Windows only removes folders older than any run (a rename does not prove it is unused)', async () => {
    makeUnpackDir('_MEI5001');
    const in20h = Date.now() + 20 * 60 * 60 * 1000;
    expect((await sweepUnpackDirs(dir, { minAgeMs: 0, now: in20h, platform: 'darwin' })).kept).toEqual(['_MEI5001']);
    const in7h = Date.now() + POSIX_MIN_AGE_MS + 60 * 60 * 1000;
    expect((await sweepUnpackDirs(dir, { minAgeMs: 0, now: in7h, platform: 'darwin' })).removed).toEqual(['_MEI5001']);
  });

  it('does not sweep through a temp dir that is a link to somewhere else', async () => {
    const target = path.join(dir, 'elsewhere');
    makeUnpackDir(path.join('elsewhere', '_MEI6001'));
    const link = path.join(dir, 'tmp-link');
    fs.symlinkSync(target, link, 'junction');
    expect(await sweepUnpackDirs(link, { minAgeMs: 0, now: old(), platform: 'win32' })).toEqual({ removed: [], kept: [] });
    expect(fs.existsSync(path.join(target, '_MEI6001'))).toBe(true);
  });

  it('a missing temp dir is not an error', async () => {
    expect(await sweepUnpackDirs(path.join(dir, 'missing'), { minAgeMs: 0 })).toEqual({ removed: [], kept: [] });
  });
});

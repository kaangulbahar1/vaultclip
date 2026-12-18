import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  IN_SESSION_MIN_AGE_MS,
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
    expect(isUnpackDirName('_MEI')).toBe(false);
    expect(isUnpackDirName('_MEIabc')).toBe(false);
    expect(isUnpackDirName('x_MEI12')).toBe(false);
    expect(isUnpackDirName('_MEI12.del')).toBe(false);
  });
});

describe('sweepUnpackDirs', () => {
  it('removes leftover unpack folders and touches nothing else', () => {
    makeUnpackDir('_MEI1001');
    makeUnpackDir('_MEI1002');
    fs.mkdirSync(path.join(dir, 'other'));
    fs.writeFileSync(path.join(dir, '_MEI1003'), 'a file, not a folder');

    const result = sweepUnpackDirs(dir);

    expect(result.removed.sort()).toEqual(['_MEI1001', '_MEI1002']);
    expect(fs.readdirSync(dir).sort()).toEqual(['_MEI1003', 'other']);
  });

  it('finishes a folder an earlier sweep renamed but could not delete', () => {
    makeUnpackDir('_MEI2001.del');
    expect(sweepUnpackDirs(dir).removed).toEqual(['_MEI2001.del']);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('keeps a folder that a running process still uses', () => {
    const live = makeUnpackDir('_MEI3001');
    const fd = fs.openSync(path.join(live, 'python313.dll'), 'r');
    try {
      const result = sweepUnpackDirs(dir);
      if (process.platform === 'win32') {
        // Windows refuses to rename a folder with an open file: that is the "in use" test.
        expect(result.kept).toEqual(['_MEI3001']);
        expect(fs.existsSync(path.join(live, 'python313.dll'))).toBe(true);
      }
    } finally {
      fs.closeSync(fd);
    }
  });

  it('in a session keeps folders younger than the minimum age (a run may still be unpacking)', () => {
    makeUnpackDir('_MEI4001');
    const result = sweepUnpackDirs(dir, { minAgeMs: IN_SESSION_MIN_AGE_MS });
    expect(result).toEqual({ removed: [], kept: ['_MEI4001'] });

    const later = Date.now() + IN_SESSION_MIN_AGE_MS + 1000;
    expect(sweepUnpackDirs(dir, { minAgeMs: IN_SESSION_MIN_AGE_MS, now: later }).removed).toEqual(['_MEI4001']);
  });

  it('a missing temp dir is not an error', () => {
    expect(sweepUnpackDirs(path.join(dir, 'missing'))).toEqual({ removed: [], kept: [] });
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PORTABLE_MIN_AGE_MS, portableLeftoverDir, sweepPortableLeftovers } from '../electron/portableCleanup';

let tmp: string;

function unpackDir(name: string, layout: 'plugin' | 'legacy'): string {
  const appDir = layout === 'plugin' ? path.join(tmp, name, 'app') : path.join(tmp, name);
  fs.mkdirSync(path.join(appDir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(appDir, 'VaultClip.exe'), 'x');
  fs.writeFileSync(path.join(appDir, 'ffmpeg.dll'), 'x');
  return appDir;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-portable-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('portableLeftoverDir', () => {
  it('recognises only this app\'s unpack dirs', () => {
    unpackDir('nsa1B2.tmp', 'plugin');
    unpackDir('AbCdEfGhIjKlMnOpQrStUvWxYz1', 'legacy');
    fs.mkdirSync(path.join(tmp, 'nsz9.tmp', 'app'), { recursive: true }); // another installer
    fs.mkdirSync(path.join(tmp, 'ZyXwVuTsRqPoNmLkJiHgFeDcBa9')); // another app's 27-char dir
    fs.mkdirSync(path.join(tmp, 'nsa1B2.tmp-vaultclip-old', 'app'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'nsa1B2.tmp-vaultclip-old', 'app', 'ffmpeg.dll'), 'x');
    fs.mkdirSync(path.join(tmp, 'nse5.tmp-vaultclip-old')); // emptied by an earlier sweep
    fs.mkdirSync(path.join(tmp, 'nsf6.tmp-vaultclip-old', 'notes'), { recursive: true }); // not ours
    fs.mkdirSync(path.join(tmp, 'photos-vaultclip-old'));

    expect(portableLeftoverDir(tmp, 'nsa1B2.tmp', 'VaultClip.exe')).toBe(path.join(tmp, 'nsa1B2.tmp'));
    expect(portableLeftoverDir(tmp, 'AbCdEfGhIjKlMnOpQrStUvWxYz1', 'VaultClip.exe')).toBe(
      path.join(tmp, 'AbCdEfGhIjKlMnOpQrStUvWxYz1')
    );
    expect(portableLeftoverDir(tmp, 'nsz9.tmp', 'VaultClip.exe')).toBeNull();
    expect(portableLeftoverDir(tmp, 'ZyXwVuTsRqPoNmLkJiHgFeDcBa9', 'VaultClip.exe')).toBeNull();
    expect(portableLeftoverDir(tmp, 'nsa1B2.tmp-vaultclip-old', 'VaultClip.exe')).toBe(
      path.join(tmp, 'nsa1B2.tmp-vaultclip-old')
    );
    expect(portableLeftoverDir(tmp, 'nse5.tmp-vaultclip-old', 'VaultClip.exe')).toBe(path.join(tmp, 'nse5.tmp-vaultclip-old'));
    expect(portableLeftoverDir(tmp, 'nsf6.tmp-vaultclip-old', 'VaultClip.exe')).toBeNull();
    expect(portableLeftoverDir(tmp, 'photos-vaultclip-old', 'VaultClip.exe')).toBeNull();
    expect(portableLeftoverDir(tmp, 'nsa1B2.tmp', 'Other.exe')).toBeNull();
  });
});

describe('sweepPortableLeftovers', () => {
  const later = () => Date.now() + PORTABLE_MIN_AGE_MS + 60 * 1000;

  it('keeps a dir that changed in the last 2 minutes (a launch may still be unpacking)', async () => {
    unpackDir('nsg7H8.tmp', 'plugin');
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', 'C:\\x\\VaultClip.exe')).toEqual([]);
    expect(fs.existsSync(path.join(tmp, 'nsg7H8.tmp', 'app', 'VaultClip.exe'))).toBe(true);
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', 'C:\\x\\VaultClip.exe', { now: later() })).toEqual([
      'nsg7H8.tmp'
    ]);
  });

  it('removes old unpack dirs, keeps the running app\'s own dir and unrelated folders', async () => {
    unpackDir('nsa1B2.tmp', 'plugin');
    unpackDir('AbCdEfGhIjKlMnOpQrStUvWxYz1', 'legacy');
    const own = unpackDir('nsOwn9.tmp', 'plugin');
    fs.mkdirSync(path.join(tmp, 'nsz9.tmp'));

    const removed = await sweepPortableLeftovers(tmp, 'VaultClip.exe', path.join(own, 'VaultClip.exe'), { now: later() });

    expect(removed.sort()).toEqual(['AbCdEfGhIjKlMnOpQrStUvWxYz1', 'nsa1B2.tmp']);
    expect(fs.readdirSync(tmp).sort()).toEqual(['nsOwn9.tmp', 'nsz9.tmp']);
  });

  it('keeps a dir that another running instance uses (open file)', async () => {
    const other = unpackDir('nsb5C6.tmp', 'plugin');
    const fd = fs.openSync(path.join(other, 'VaultClip.exe'), 'r');
    try {
      const removed = await sweepPortableLeftovers(tmp, 'VaultClip.exe', path.join(tmp, 'elsewhere', 'VaultClip.exe'), {
        now: later()
      });
      if (process.platform === 'win32') {
        expect(removed).toEqual([]);
        expect(fs.existsSync(path.join(other, 'VaultClip.exe'))).toBe(true);
      }
    } finally {
      fs.closeSync(fd);
    }
  });

  it('finishes a dir an earlier sweep moved aside; a missing temp dir is not an error', async () => {
    fs.mkdirSync(path.join(tmp, 'nsd7E8.tmp-vaultclip-old', 'app'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'nsd7E8.tmp-vaultclip-old', 'app', 'VaultClip.exe'), 'x'); // was locked then
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', 'C:\\x\\VaultClip.exe')).toEqual([
      'nsd7E8.tmp-vaultclip-old'
    ]);
    expect(await sweepPortableLeftovers(path.join(tmp, 'missing'), 'VaultClip.exe', 'C:\\x\\VaultClip.exe')).toEqual([]);
  });
});

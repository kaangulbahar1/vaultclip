import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PORTABLE_MIN_AGE_MS, portableLayout, sweepPortableLeftovers } from '../electron/portableCleanup';

let tmp: string;
let listFile: string;
const later = () => Date.now() + PORTABLE_MIN_AGE_MS + 60 * 1000;
const elsewhere = 'C:\\elsewhere\\VaultClip.exe';

function unpackDir(name: string, layout: 'plugin' | 'legacy'): string {
  const appDir = layout === 'plugin' ? path.join(tmp, name, 'app') : path.join(tmp, name);
  fs.mkdirSync(path.join(appDir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(appDir, 'VaultClip.exe'), 'x');
  fs.writeFileSync(path.join(appDir, 'ffmpeg.dll'), 'x');
  return appDir;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-portable-'));
  listFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-portable-ud-')), 'portable-sweep.json');
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(path.dirname(listFile), { recursive: true, force: true });
});

describe('portableLayout', () => {
  it("recognises only this app's unpack dirs", async () => {
    unpackDir('nsa1B2.tmp', 'plugin');
    unpackDir('AbCdEfGhIjKlMnOpQrStUvWxYz1', 'legacy');
    fs.mkdirSync(path.join(tmp, 'nsz9.tmp', 'app'), { recursive: true }); // another installer
    fs.mkdirSync(path.join(tmp, 'ZyXwVuTsRqPoNmLkJiHgFeDcBa9')); // another app's 27-char dir

    expect(await portableLayout(tmp, 'nsa1B2.tmp', 'VaultClip.exe')).toBe('plugin');
    expect(await portableLayout(tmp, 'AbCdEfGhIjKlMnOpQrStUvWxYz1', 'VaultClip.exe')).toBe('legacy');
    expect(await portableLayout(tmp, 'nsz9.tmp', 'VaultClip.exe')).toBeNull();
    expect(await portableLayout(tmp, 'ZyXwVuTsRqPoNmLkJiHgFeDcBa9', 'VaultClip.exe')).toBeNull();
    expect(await portableLayout(tmp, 'nsa1B2.tmp', 'Other.exe')).toBeNull();
  });
});

describe('sweepPortableLeftovers', () => {
  it("removes old unpack dirs, keeps the running app's own dir and unrelated folders", async () => {
    unpackDir('nsa1B2.tmp', 'plugin');
    unpackDir('AbCdEfGhIjKlMnOpQrStUvWxYz1', 'legacy');
    const own = unpackDir('nsOwn9.tmp', 'plugin');
    fs.mkdirSync(path.join(tmp, 'nsz9.tmp'));

    const removed = await sweepPortableLeftovers(tmp, 'VaultClip.exe', path.join(own, 'VaultClip.exe'), listFile, {
      now: later()
    });

    expect(removed.sort()).toEqual(['AbCdEfGhIjKlMnOpQrStUvWxYz1', 'nsa1B2.tmp']);
    expect(fs.readdirSync(tmp).sort()).toEqual(['nsOwn9.tmp', 'nsz9.tmp']);
    expect(fs.existsSync(listFile)).toBe(false);
  });

  it('keeps a dir that changed in the last 2 minutes, also deep inside (a launch may still be unpacking)', async () => {
    unpackDir('nsg7H8.tmp', 'plugin');
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile)).toEqual([]);

    // Top folders old, a file just landed in app\resources: still too recent.
    const old = new Date(Date.now() - 10 * 60 * 1000);
    fs.utimesSync(path.join(tmp, 'nsg7H8.tmp'), old, old);
    fs.utimesSync(path.join(tmp, 'nsg7H8.tmp', 'app'), old, old);
    fs.writeFileSync(path.join(tmp, 'nsg7H8.tmp', 'app', 'resources', 'app.asar'), 'x');
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile)).toEqual([]);

    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([
      'nsg7H8.tmp'
    ]);
  });

  it('keeps a dir whose stub is still unpacking (7z-out present)', async () => {
    unpackDir('nsh9I0.tmp', 'plugin');
    fs.mkdirSync(path.join(tmp, 'nsh9I0.tmp', '7z-out'));
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([]);
    expect(fs.existsSync(path.join(tmp, 'nsh9I0.tmp', 'app', 'VaultClip.exe'))).toBe(true);
  });

  it.runIf(process.platform === 'win32')('keeps a dir that another running instance uses (open file)', async () => {
    const other = unpackDir('nsb5C6.tmp', 'plugin');
    const fd = fs.openSync(path.join(other, 'VaultClip.exe'), 'r');
    try {
      expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([]);
      expect(fs.existsSync(path.join(other, 'VaultClip.exe'))).toBe(true);
    } finally {
      fs.closeSync(fd);
    }
  });

  it('a dir whose deletion stops part way is listed and finished by a later sweep; unlisted moved dirs are not touched', async () => {
    unpackDir('nsd7E8.tmp', 'plugin');
    // Not ours: same naming, never listed.
    fs.mkdirSync(path.join(tmp, 'nsq1.tmp-vaultclip-old', 'app'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'nsq1.tmp-vaultclip-old', 'app', 'ffmpeg.dll'), 'x');

    // The delete fails (a helper process still holds a file): the moved folder stays.
    const origRm = fs.promises.rm;
    fs.promises.rm = (async () => {
      throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
    }) as typeof fs.promises.rm;
    try {
      expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([]);
    } finally {
      fs.promises.rm = origRm;
    }
    expect(fs.existsSync(path.join(tmp, 'nsd7E8.tmp-vaultclip-old', 'app', 'VaultClip.exe'))).toBe(true);
    const listed = JSON.parse(fs.readFileSync(listFile, 'utf-8'));
    expect(listed).toEqual([
      { name: 'nsd7E8.tmp-vaultclip-old', ino: String(fs.lstatSync(path.join(tmp, 'nsd7E8.tmp-vaultclip-old'), { bigint: true }).ino) }
    ]);

    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([
      'nsd7E8.tmp-vaultclip-old'
    ]);
    expect(fs.existsSync(path.join(tmp, 'nsd7E8.tmp-vaultclip-old'))).toBe(false);
    expect(fs.existsSync(path.join(tmp, 'nsq1.tmp-vaultclip-old', 'app', 'ffmpeg.dll'))).toBe(true);
    expect(fs.existsSync(listFile)).toBe(false);
  });

  it('a listed name that now belongs to another folder (different file id) is not deleted', async () => {
    fs.mkdirSync(path.join(tmp, 'nsr2.tmp-vaultclip-old', 'data'), { recursive: true });
    fs.writeFileSync(listFile, JSON.stringify([{ name: 'nsr2.tmp-vaultclip-old', ino: '1' }]));
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: later() })).toEqual([]);
    expect(fs.existsSync(path.join(tmp, 'nsr2.tmp-vaultclip-old', 'data'))).toBe(true);
  });

  it('a 7z-out left by a killed stub stops counting as unpacking after 30 minutes', async () => {
    unpackDir('nsk1L2.tmp', 'plugin');
    fs.mkdirSync(path.join(tmp, 'nsk1L2.tmp', '7z-out'));
    const in40min = Date.now() + 40 * 60 * 1000;
    expect(await sweepPortableLeftovers(tmp, 'VaultClip.exe', elsewhere, listFile, { now: in40min })).toEqual([
      'nsk1L2.tmp'
    ]);
  });

  it('a missing temp dir is not an error', async () => {
    expect(await sweepPortableLeftovers(path.join(tmp, 'missing'), 'VaultClip.exe', elsewhere, listFile)).toEqual([]);
  });
});

// VC-051: the e2e harness must not leave anything in %TEMP%. These tests run the harness's temp
// helpers against a scratch temp dir (os.tmpdir() follows TEMP/TMP), no app or browser involved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const realTemp = os.tmpdir();
const scratch = fs.mkdtempSync(path.join(realTemp, 'vc-harness-test-'));
const saved = { TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
let h;

before(async () => {
  process.env.TEMP = scratch;
  process.env.TMP = scratch;
  process.env.TMPDIR = scratch;
  assert.equal(os.tmpdir(), scratch);
  h = await import('../e2e/lib/harness.mjs');
});

after(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  fs.rmSync(scratch, { recursive: true, force: true });
});

function fakeRoot(name, ownerPid, ageHours = 0) {
  const dir = path.join(scratch, name);
  fs.mkdirSync(path.join(dir, 'tmp', '_MEI123'), { recursive: true });
  if (ownerPid !== null) fs.writeFileSync(path.join(dir, 'owner.pid'), String(ownerPid));
  if (ageHours) {
    const t = new Date(Date.now() - ageHours * 3600 * 1000);
    fs.utimesSync(dir, t, t);
  }
  return dir;
}

test('a profile keeps its temp dir inside its root and cleanup removes the whole root', () => {
  const before = h.tempSnapshot();
  const profile = h.makeTempProfile('unit');
  assert.ok(profile.tempDir.startsWith(profile.root));
  assert.ok(fs.existsSync(path.join(profile.root, 'owner.pid')));
  fs.mkdirSync(path.join(profile.tempDir, '_MEI999'), { recursive: true });
  fs.writeFileSync(path.join(profile.downloadRoot, 'video.mp4'), 'x');
  assert.throws(() => h.assertNoTempGrowth(before), /iz bıraktı/);
  h.cleanupProfile(profile);
  assert.equal(fs.existsSync(profile.root), false);
  h.assertNoTempGrowth(before);
});

test('_MEI and Portable unpack dirs created during the run are removed; what cannot be removed fails', () => {
  const before = h.tempSnapshot();
  const mei = path.join(scratch, '_MEI4242');
  fs.mkdirSync(path.join(mei, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(mei, 'python3.dll'), 'x');
  const portable = path.join(scratch, 'AbCdEfGhIjKlMnOpQrStUvWxYz1');
  fs.mkdirSync(path.join(portable, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(portable, 'VaultClip.exe'), 'x');
  const otherApp = path.join(scratch, 'ZyXwVuTsRqPoNmLkJiHgFeDcBa9');
  fs.mkdirSync(otherApp);
  // VC-054: a Portable launch unpacks into its own NSIS plugin dir.
  const pluginDir = path.join(scratch, 'nsa1B2.tmp');
  fs.mkdirSync(path.join(pluginDir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'app', 'VaultClip.exe'), 'x');
  const otherInstaller = path.join(scratch, 'nsc3D4.tmp');
  fs.mkdirSync(otherInstaller);
  h.assertNoTempGrowth(before);
  assert.equal(fs.existsSync(mei), false);
  assert.equal(fs.existsSync(portable), false);
  assert.equal(fs.existsSync(pluginDir), false);
  assert.equal(fs.existsSync(otherApp), true, 'a 27-letter dir without VaultClip.exe is not ours');
  assert.equal(fs.existsSync(otherInstaller), true, 'another installer\'s plugin dir is not ours');
  fs.rmSync(otherApp, { recursive: true });
  fs.rmSync(otherInstaller, { recursive: true });

  // Not removable (here: a file, not a dir) and new: the check fails and names it.
  const before2 = h.tempSnapshot();
  const stuck = path.join(scratch, '_MEI5151');
  fs.writeFileSync(stuck, 'x');
  assert.throws(() => h.assertNoTempGrowth(before2), /_MEI5151/);
  fs.rmSync(stuck);
});

test('stale roots of dead runs are swept; live, unknown and unrelated entries are kept', () => {
  const dead = fakeRoot('vaultclip-e2e-dead-123-1797560000000', 2147483646);
  const live = fakeRoot('vaultclip-e2e-live-123-1797560000001', process.ppid);
  const malformed = fakeRoot('vaultclip-e2e-bad-123-1797560000002', null, 7);
  fs.writeFileSync(path.join(malformed, 'owner.pid'), '');
  const oldLegacy = fakeRoot('vaultclip-e2e-old-1797000000000', null);
  fs.mkdirSync(path.join(oldLegacy, 'ud'));
  fs.utimesSync(oldLegacy, new Date(Date.now() - 7 * 3600 * 1000), new Date(Date.now() - 7 * 3600 * 1000));
  const newLegacy = fakeRoot('vaultclip-e2e-new-1797000000001', null);
  const unrelated = fakeRoot('vaultclip-e2e-backup', null, 7);
  const file = path.join(scratch, 'vaultclip-e2e-file-1797000000002');
  fs.writeFileSync(file, 'x');
  const t = new Date(Date.now() - 7 * 3600 * 1000);
  fs.utimesSync(file, t, t);

  const removed = h.sweepStaleRoots();
  assert.deepEqual(removed.sort(), ['vaultclip-e2e-dead-123-1797560000000', 'vaultclip-e2e-old-1797000000000']);
  assert.equal(fs.existsSync(dead), false);
  assert.equal(fs.existsSync(oldLegacy), false);
  for (const kept of [live, malformed, newLegacy, unrelated, file]) assert.equal(fs.existsSync(kept), true, kept);

  // A parallel live run's root is not counted as our leak; an unowned new one is.
  assert.throws(
    () => h.assertNoTempGrowth(new Set()),
    (err) => !err.message.includes('live-123') && err.message.includes('new-1797000000001')
  );
  for (const p of [live, malformed, newLegacy, unrelated, file]) fs.rmSync(p, { recursive: true });
});

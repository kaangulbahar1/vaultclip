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

test('a new _MEI dir in the real temp dir fails the growth check', () => {
  const before = h.tempSnapshot();
  const mei = path.join(scratch, '_MEI4242');
  fs.mkdirSync(mei);
  assert.throws(() => h.assertNoTempGrowth(before), /_MEI4242/);
  fs.rmSync(mei, { recursive: true });
  h.assertNoTempGrowth(before);
});

test('stale roots of dead runs are swept; live, own and recent unowned roots are kept', () => {
  const dead = fakeRoot('vaultclip-e2e-dead-1', 2147483646);
  const live = fakeRoot('vaultclip-e2e-live-1', process.ppid);
  const oldUnowned = fakeRoot('vaultclip-e2e-old-1', null, 7);
  const newUnowned = fakeRoot('vaultclip-e2e-new-1', null);
  const removed = h.sweepStaleRoots();
  assert.deepEqual(removed.sort(), ['vaultclip-e2e-dead-1', 'vaultclip-e2e-old-1']);
  assert.equal(fs.existsSync(dead), false);
  assert.equal(fs.existsSync(oldUnowned), false);
  assert.equal(fs.existsSync(live), true);
  assert.equal(fs.existsSync(newUnowned), true);
  // A parallel live run's root is not counted as our leak; an unowned new one is.
  const before = new Set();
  assert.throws(() => h.assertNoTempGrowth(before), (err) => !err.message.includes('live-1') && err.message.includes('new-1'));
  fs.rmSync(live, { recursive: true });
  fs.rmSync(newUnowned, { recursive: true });
});

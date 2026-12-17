// Extension Save button polling rules (extension/poll.js), loaded the way the browser loads it: a plain script.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const extensionDir = path.join(here, '..', '..', 'extension');

function loadPoll() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(extensionDir, 'poll.js'), 'utf-8'), context);
  return context.VaultClipPoll;
}

describe('eklenti Save düğmesi takibi', () => {
  const { POLL_MAX_MS, nextStep } = loadPoll();

  test('yavaş indirme 60 sn sonra da takip edilir (eski sınır düğmeyi %10da donduruyordu)', () => {
    const step = nextStep({ id: 'a', status: 'downloading', progress: 10 }, 61_000);
    assert.deepEqual({ ...step }, { done: false, state: 'progress' });
    assert.equal(nextStep({ id: 'a', status: 'downloading', progress: 10 }, 5 * 60_000).done, false);
  });

  test('bitmiş, kopya ve hatalı iş takibi bitirir', () => {
    assert.equal(nextStep({ status: 'completed' }, 120_000).state, 'saved');
    assert.equal(nextStep({ status: 'duplicate' }, 1_000).state, 'saved');
    assert.equal(nextStep({ status: 'failed' }, 1_000).state, 'failed');
    assert.equal(nextStep({ status: 'completed' }, 1_000).done, true);
  });

  test('ara durumlar ve listeden düşen iş takibi sürdürür', () => {
    assert.equal(nextStep({ status: 'organizing' }, 1_000).state, 'organizing');
    assert.equal(nextStep({ status: 'queued' }, 1_000).state, 'queued');
    assert.equal(nextStep({ status: 'fetching_info' }, 1_000).done, false);
    assert.deepEqual({ ...nextStep(undefined, 1_000) }, { done: false, state: 'missing' });
  });

  test('üst sınır 10 dakika; sonra düğme uygulamaya yönlendirir', () => {
    assert.equal(POLL_MAX_MS, 10 * 60 * 1000);
    assert.equal(nextStep({ status: 'downloading' }, POLL_MAX_MS + 1).state, 'timeout');
    assert.equal(nextStep(undefined, POLL_MAX_MS + 1).state, 'timeout');
  });

  test('manifest poll.js dosyasını content.js den önce yükler', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf-8'));
    const js = manifest.content_scripts[0].js;
    assert.ok(js.indexOf('poll.js') !== -1 && js.indexOf('poll.js') < js.indexOf('content.js'), JSON.stringify(js));
  });
});

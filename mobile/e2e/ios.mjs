// The iPhone app against the real desktop app, in a simulator:
//   node mobile/e2e/ios.mjs [--device "iPhone 17"] [--pictures <folder>]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startComputer } from './computer.mjs';

const ios = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ios');
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const device = option('device', 'iPhone 17');
const pictures = option('pictures', '');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-ios-'));
const derived = option('derived', path.join(work, 'derived'));

// Never blocks: this process also serves the page the share test opens in Safari.
const run = (command, list, env = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, list, { cwd: ios, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const result = { stdout: '', stderr: '', status: null };
    child.stdout.setEncoding('utf-8').on('data', (text) => (result.stdout += text));
    child.stderr.setEncoding('utf-8').on('data', (text) => (result.stderr += text));
    child.on('error', reject);
    child.on('close', (status) => resolve({ ...result, status }));
  });
const must = (result, what) => {
  if (result.status === 0) return result;
  const lines = `${result.stdout}\n${result.stderr}`.split('\n').filter((l) => /error:|failed|FAILED/.test(l));
  throw new Error(`${what} başarısız:\n${lines.slice(0, 25).join('\n') || result.stderr.slice(-2000)}`);
};
const booted = JSON.parse((await run('xcrun', ['simctl', 'list', 'devices', 'available', '-j'])).stdout);
const found = Object.entries(booted.devices).flatMap(([runtime, list]) => list.map((d) => ({ ...d, runtime }))).find((d) => d.name === device || d.udid === device);
assert.ok(found, `simülatör yok: ${device}`);
const base = ['-project', 'VaultClip.xcodeproj', '-scheme', 'VaultClip', '-destination', `id=${found.udid}`, '-derivedDataPath', derived];

must(await run('xcodegen', []), 'xcodegen');
must(await run('xcodebuild', ['build-for-testing', ...base]), 'derleme');
console.log('✔ derlendi');

const computer = await startComputer();
let part = 0;
const tests = async (names, again = true) => {
  const result = path.join(work, `run-${++part}.xcresult`);
  const res = await run('xcodebuild', ['test-without-building', ...base, '-resultBundlePath', result, '-parallel-testing-enabled', 'NO', ...names.map((n) => `-only-testing:VaultClipUITests/PhoneFlows/${n}`)], {
    TEST_RUNNER_VAULTCLIP_ADDRESS: computer.address,
    TEST_RUNNER_VAULTCLIP_CODE: computer.code,
    TEST_RUNNER_VAULTCLIP_SHARE_PAGE: computer.sharePage('https://x.com/telefon/status/9200001'),
    TEST_RUNNER_VAULTCLIP_SHARE_PAGE_LATER: computer.sharePage('https://x.com/telefon/status/9200002')
  });
  if (pictures) {
    const raw = path.join(work, `pictures-${part}`);
    await run('xcrun', ['xcresulttool', 'export', 'attachments', '--path', result, '--output-path', raw]);
    const manifest = path.join(raw, 'manifest.json');
    fs.mkdirSync(pictures, { recursive: true });
    if (fs.existsSync(manifest)) {
      for (const a of JSON.parse(fs.readFileSync(manifest, 'utf-8')).flatMap((t) => t.attachments)) {
        const name = /^(\d+-[a-z]+)/.exec(a.suggestedHumanReadableName)?.[1] ?? `hata-${part}-${a.exportedFileName.slice(0, 6)}`;
        fs.copyFileSync(path.join(raw, a.exportedFileName), path.join(pictures, `${name}${path.extname(a.exportedFileName)}`));
      }
    }
  }
  // The simulator itself froze on a busy computer: said aloud, tried once more. A failed check is never repeated.
  if (res.status !== 0 && again && names.length === 1 && /main thread busy|Failed to get matching snapshots/.test(res.stdout)) {
    console.log(`… ${names[0]}: simülatör dondu, bir kez daha`);
    return tests(names, false);
  }
  must(res, names.join(', '));
  for (const name of names) console.log(`✔ ${name}`);
};

try {
  await run('xcrun', ['simctl', 'boot', found.udid]);
  await run('xcrun', ['simctl', 'bootstatus', found.udid]);
  await run('xcrun', ['simctl', 'uninstall', found.udid, 'com.vaultclip.phone']);
  await tests(['test1_connectsWithTheCode']);
  assert.equal((await computer.devices()).length, 1, 'bilgisayar telefonu listelemeli');
  await tests(['test2_remembersTheComputerAndPlays', 'test3_savesAVideoToPhotos', 'test4_sendsALinkFromTheShareSheet']);
  await computer.arrived('9200001');
  console.log('✔ paylaşılan link bilgisayara indi');
  await computer.reachable(false);
  await tests(['test5_keepsLinksWhileTheComputerIsAway']);
  assert.equal((await computer.jobs()).some((j) => j.url.includes('9200002')), false);
  await computer.reachable(true);
  await tests(['test6_deliversKeptLinksAndDisconnects']);
  await computer.arrived('9200002');
  console.log('✔ saklanan link sonradan indi');
  assert.equal((await computer.devices()).length, 0, 'bağlantı bilgisayarda da kesilmeli');
  console.log('✔ bağlantı iki tarafta da kesildi');
} finally {
  await computer.stop();
  if (found.state !== 'Booted') await run('xcrun', ['simctl', 'shutdown', found.udid]);
  fs.rmSync(work, { recursive: true, force: true });
}

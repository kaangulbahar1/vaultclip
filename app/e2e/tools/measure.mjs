// Measures start time (process spawn → UI with tabs rendered) and memory of a VaultClip build.
// Usage: VAULTCLIP_EXE=<exe> node e2e/tools/measure.mjs [runs]   (unset = dev build)
// Every run uses a fresh profile and closes the window like a user, so the Portable stub deletes its
// unpack dir before the next run starts. For the Portable exe it also reports when the unpacked
// VaultClip.exe process appeared (= the stub finished unpacking, VC-059).
import { spawnSync, execFile } from 'node:child_process';
import { makeTempProfile, cleanupProfile, launchApp, stopApp, Cdp, waitFor } from '../lib/harness.mjs';

const runs = Number(process.argv[2] || 3);
const portable = /portable/i.test(process.env.VAULTCLIP_EXE || '');

function appProcessRunning() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq VaultClip.exe', '/FO', 'CSV', '/NH'], { windowsHide: true }, (err, out) =>
      resolve(!err && /"VaultClip\.exe"/i.test(String(out)))
    );
  });
}

const results = [];
let memMb = null;
for (let i = 0; i < runs; i++) {
  const profile = makeTempProfile('measure');
  const port = 39400 + i;
  const t0 = Date.now();
  const { proc } = launchApp({ userData: profile.userData, cdpPort: port });
  let unpackedMs = null;
  let watching = portable;
  const watcher = (async () => {
    while (watching) {
      if (await appProcessRunning()) {
        unpackedMs = Date.now() - t0;
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  })();
  let cdp = null;
  try {
    cdp = await Cdp.connectPage(port, (t) => t.type === 'page' && String(t.url).includes('index.html'));
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length === 3`), {
      timeoutMs: 60000,
      intervalMs: 20,
      label: 'sekmeler'
    });
    const windowMs = Date.now() - t0;
    watching = false;
    await watcher;
    results.push({ windowMs, unpackedMs });
    if (i === runs - 1) {
      await new Promise((r) => setTimeout(r, 8000));
      const ps = spawnSync('powershell', ['-NoProfile', '-Command',
        `(Get-Process ${process.env.VAULTCLIP_EXE ? 'VaultClip' : 'electron'} -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -ge (Get-Date).AddSeconds(-120) } | Measure-Object WorkingSet64 -Sum).Sum`], { encoding: 'utf-8' });
      memMb = Math.round(Number(ps.stdout.trim()) / 1048576);
    }
  } finally {
    watching = false;
    await stopApp(proc, { closeWindow: cdp, finalWaitMs: 60000 });
    try {
      if (cdp) cdp.close();
    } catch {
      // the window is gone
    }
    cleanupProfile(profile);
  }
  console.log(`run ${i + 1}: ${JSON.stringify(results[results.length - 1])}`);
}
const windows = results.map((r) => r.windowMs).sort((a, b) => a - b);
console.log(JSON.stringify({ runs: results, medianWindowMs: windows[Math.floor(windows.length / 2)], memoryMb: memMb }));

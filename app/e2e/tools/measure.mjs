// Measures cold start (process spawn → UI with tabs rendered) and memory of a VaultClip build.
// Usage: VAULTCLIP_EXE=<exe> node e2e/tools/measure.mjs [runs]   (unset = dev build)
import { spawnSync } from 'node:child_process';
import { makeTempProfile, cleanupProfile, launchApp, stopApp, Cdp, waitFor } from '../lib/harness.mjs';

const runs = Number(process.argv[2] || 3);
const starts = [];
let memMb = null;
for (let i = 0; i < runs; i++) {
  const profile = makeTempProfile('measure');
  const port = 39400 + i;
  const t0 = Date.now();
  const { proc } = launchApp({ userData: profile.userData, cdpPort: port });
  try {
    const cdp = await Cdp.connectPage(port, (t) => t.type === 'page' && String(t.url).includes('index.html'));
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length === 3`), {
      timeoutMs: 30000,
      intervalMs: 20,
      label: 'sekmeler'
    });
    starts.push(Date.now() - t0);
    if (i === runs - 1) {
      await new Promise((r) => setTimeout(r, 8000));
      const exeName = process.env.VAULTCLIP_EXE ? 'VaultClip' : 'electron';
      const ps = spawnSync('powershell', ['-NoProfile', '-Command',
        `(Get-Process ${exeName} -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -ge (Get-Date).AddSeconds(-60) } | Measure-Object WorkingSet64 -Sum).Sum`], { encoding: 'utf-8' });
      memMb = Math.round(Number(ps.stdout.trim()) / 1048576);
    }
    cdp.close();
  } finally {
    await stopApp(proc);
    cleanupProfile(profile);
  }
}
starts.sort((a, b) => a - b);
console.log(JSON.stringify({ runs: starts, medianMs: starts[Math.floor(starts.length / 2)], memoryMb: memMb }));

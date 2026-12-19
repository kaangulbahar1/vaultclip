// VC-066 screenshots: the Settings "Collections & rules" card with a 60-character collection name, at the
// window width QA used (1008 px) and the minimum (920 px), each at 100 % and 150 % display scaling.
// 150 % is produced with CDP's device scale factor 1.5 (same CSS layout, 1.5× the pixels), which is
// what Windows' 150 % scaling does to a window of the same size in DIPs (D-036).
// Usage: npm run build && node e2e/tools/screens-settings.mjs [outDir]   (default: docs/screens)
import path from 'node:path';
import { repoRoot, makeTempProfile, cleanupProfile, launchApp, stopApp, Cdp, waitFor, screenshot } from '../lib/harness.mjs';

const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(repoRoot, 'docs', 'screens');
const LONG = 'Çok uzun bir koleksiyon adı, tam altmış karakter olsun diye!!'.slice(0, 60);
const UNBROKEN = 'A'.repeat(60);

const profile = makeTempProfile('screens-settings', {
  collections: ['Inbox', 'Inspiration', 'Tutorials', LONG, UNBROKEN],
  rules: [{ id: '1', match: 'khaby.lame', collection: LONG }]
});
const { proc } = launchApp({ userData: profile.userData, cdpPort: 39320 });
let cdp = null;
const written = [];
try {
  cdp = await Cdp.connectPage(39320, (t) => t.type === 'page' && String(t.url).includes('index.html'));
  await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length === 3`), { timeoutMs: 30000, label: 'sekmeler' });
  await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click()`);
  await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.rule-add-row'))`), { timeoutMs: 10000, label: 'kural satırı' });
  await cdp.evaluate(`(() => {
    const sel = document.querySelector('.rule-add-select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, ${JSON.stringify(UNBROKEN)});
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  const shots = [
    { width: 1008, height: 760, scale: 1, name: '24-uzun-koleksiyon-1008-100.png' },
    { width: 1008, height: 760, scale: 1.5, name: '25-uzun-koleksiyon-1008-150.png' },
    { width: 920, height: 640, scale: 1, name: '26-uzun-koleksiyon-920-100.png' },
    { width: 920, height: 640, scale: 1.5, name: '27-uzun-koleksiyon-920-150.png' }
  ];
  for (const s of shots) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: s.scale, mobile: false });
    await new Promise((r) => setTimeout(r, 250));
    await cdp.evaluate(`document.querySelector('.rule-add-row').closest('.card').querySelector('.section-title').scrollIntoView({ block: 'start' })`);
    await new Promise((r) => setTimeout(r, 250));
    written.push(await screenshot(cdp, path.join(outDir, s.name)));
  }
} finally {
  await stopApp(proc, { closeWindow: cdp });
  cleanupProfile(profile);
}
console.log(written.join('\n'));

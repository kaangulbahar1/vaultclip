// Pictures of the app with a made-up archive, for the docs, the site and the stores:
//   node e2e/screens.mjs <folder> [--lang tr,en] [--theme light,dark] [--size 1240x820] [--only archive,clip] [--scale 2]
// The clips are drawn by tools/demo-clips.cjs, so no picture shows anyone's real video.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Cdp, cleanupProfile, launchApp, makeTempProfile, screenshot, stopApp } from './lib/harness.mjs';
import { ensureDemoClips, seedDemo } from './lib/demo.mjs';
import { Ui } from './lib/ui.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : '../docs/screens');
const [width, height] = option('size', '1240x820').split('x').map(Number);
const only = option('only', '').split(',').filter(Boolean);
const wanted = (name) => only.length === 0 || only.includes(name);
const clips = ensureDemoClips(process.env.VAULTCLIP_DEMO_CLIPS || path.join(os.tmpdir(), 'vaultclip-demo-clips'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });

let port = 39700;
for (const lang of option('lang', 'tr').split(',')) {
  for (const theme of option('theme', 'light').split(',')) {
    const profile = makeTempProfile('screens', { theme });
    seedDemo(profile, clips, { lang });
    const app = launchApp({ userData: profile.userData, cdpPort: ++port, offline: true });
    try {
      const cdp = await Cdp.connectPage(port, (t) => t.type === 'page' && t.url.includes('index.html'));
      const ui = new Ui(cdp);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(option('scale', '2')), mobile: false });
      await ui.wait('$clip');
      await pause(1200);
      const shot = async (name) => {
        if (!wanted(name)) return;
        await pause(700);
        const file = path.join(out, `${name}-${lang}-${theme}.png`);
        await screenshot(cdp, file);
        console.log(file);
      };
      await shot('archive');
      await ui.click('$clip[data-id=demo-sea] .clip-open');
      await pause(1500);
      await shot('clip');
      await ui.click('$trim');
      await shot('trim');
      await ui.click('$clip-close');
      for (const view of ['downloads', 'browse', 'follow', 'phone', 'settings']) {
        if (!wanted(view)) continue;
        await ui.click(`$nav-${view}`);
        if (view === 'phone') await ui.click('$phone-switch');
        await shot(view);
      }
      cdp.close();
    } finally {
      await stopApp(app.proc);
      cleanupProfile(profile);
    }
  }
}

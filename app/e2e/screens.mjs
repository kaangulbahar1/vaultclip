// Pictures of the app with a made-up archive, for the docs, the site and the stores:
//   node e2e/screens.mjs <folder> [--lang tr,en] [--theme light,dark] [--size 1240x820] [--only archive,search,clip,trim,follow,phone,mobile] [--scale 2]
// The clips are drawn by tools/demo-clips.cjs, so no picture shows anyone's real video.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Cdp, cleanupProfile, launchApp, makeTempProfile, openPhoneTab, screenshot, startBrowser, stopApp, stopBrowser, waitFor } from './lib/harness.mjs';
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

/** The phone page, paired with the running app, in a phone-sized browser. */
async function mobile(ui, profile, lang, theme) {
  await ui.click('$nav-phone');
  if ((await ui.count('$phone-code')) === 0) await ui.click('$phone-switch');
  await ui.wait('$phone-code');
  const code = await ui.text('$phone-code');
  const address = (await ui.attr('$qr', 'data-text')).split('#')[0];
  const browser = await startBrowser({ profileDir: path.join(profile.root, 'browser'), port: ++port, lang });
  try {
    const cdp = await openPhoneTab(browser.port, address, { scale: 3, dark: theme === 'dark', lang });
    const page = new Ui(cdp);
    const shot = async (name) => {
      await pause(900);
      const file = path.join(out, `mobile-${name}-${lang}-${theme}.png`);
      await screenshot(cdp, file);
      console.log(file);
    };
    await page.wait('$connect');
    await shot('connect');
    await page.fill('#code', code);
    await page.click('$connect-button');
    await page.wait('$tile');
    await waitFor(() => page.run(() => [...document.images].every((i) => i.complete)), { label: 'resimler' });
    await shot('archive');
    await page.click('$tile[data-id=demo-sea]');
    await page.wait('$feed-video');
    await pause(1500);
    await shot('feed');
    await page.click('$feed-close');
    await page.click('$tab-send');
    await shot('send');
    cdp.close();
  } finally {
    await stopBrowser(browser);
  }
}

let port = 39700;
for (const lang of option('lang', 'tr').split(',')) {
  for (const theme of option('theme', 'light').split(',')) {
    const profile = makeTempProfile('screens', { theme });
    seedDemo(profile, clips, { lang });
    const app = launchApp({ userData: profile.userData, cdpPort: ++port, offline: true, env: { VAULTCLIP_TEST_PHONE_HOST: '127.0.0.1' } });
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
      if (wanted('search')) {
        await ui.fill('#omnibox', lang === 'en' ? 'water' : 'suya');
        await shot('search');
        await ui.fill('#omnibox', '');
      }
      await ui.click('$clip[data-id=demo-sea] .clip-open');
      await pause(1500);
      await shot('clip');
      await ui.click('$trim');
      // Store pictures for Windows are taken on a Mac too; the one label that differs is set by hand.
      if (args.includes('--windows')) {
        await ui.run((label) => {
          for (const el of document.querySelectorAll('button span')) if (el.textContent.includes('Finder')) el.textContent = label;
        }, lang === 'en' ? 'Show in folder' : 'Klasörde göster');
      }
      await shot('trim');
      await ui.click('$clip-close');
      for (const view of ['downloads', 'browse', 'follow', 'phone', 'settings']) {
        if (!wanted(view)) continue;
        await ui.click(`$nav-${view}`);
        if (view === 'phone') {
          await ui.click('$phone-switch');
          await ui.wait('$phone-address');
          await ui.run(() => (document.querySelector('[data-testid=phone-address]').textContent = '192.168.1.24:47830'));
        }
        await shot(view);
      }
      if (wanted('mobile')) await mobile(ui, profile, lang, theme);
      cdp.close();
    } finally {
      await stopApp(app.proc);
      cleanupProfile(profile);
    }
  }
}

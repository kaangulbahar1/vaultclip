// Pictures for the stores and the website's link preview: node e2e/store-images.mjs
// App pictures come from screens.mjs with the made-up archive; the tiles are drawn here from the mark.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appDir, cleanupProfile, makeTempProfile, openTab, repoRoot, screenshot, startBrowser, stopBrowser, waitFor } from './lib/harness.mjs';

const out = path.join(repoRoot, 'docs', 'store', 'images');
const site = path.join(repoRoot, 'site', 'public');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-store-'));
const screens = (...args) => {
  const run = spawnSync(process.execPath, [path.join(appDir, 'e2e', 'screens.mjs'), temp, ...args], { cwd: appDir, stdio: 'inherit' });
  if (run.status !== 0) throw new Error('Ekran görüntüleri alınamadı');
};
fs.mkdirSync(out, { recursive: true });

const url = (file) => `data:${file.endsWith('.svg') ? 'image/svg+xml' : 'image/webp'};base64,${fs.readFileSync(file).toString('base64')}`;
const font = fs.readFileSync(path.join(site, 'fonts', 'schibsted-grotesk-latin-wght-normal.woff2')).toString('base64');
const fontExt = fs.readFileSync(path.join(site, 'fonts', 'schibsted-grotesk-latin-ext-wght-normal.woff2')).toString('base64');
const mark = url(path.join(site, 'mark-on-dark.svg'));
const sea = url(path.join(site, 'clips', 'sea-large.webp'));
const page = (body, css) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: S; src: url(data:font/woff2;base64,${fontExt}); font-weight: 400 900; }
@font-face { font-family: S; src: url(data:font/woff2;base64,${font}); font-weight: 400 900; unicode-range: U+0000-00FF, U+0131, U+2000-206F; }
* { box-sizing: border-box; margin: 0 } body { font-family: S; background: #0e2a22; color: #f6f3ea; height: 100vh; overflow: hidden; position: relative } ${css}</style>${body}`;
const wide = (title) => page(`<img class="m" src="${mark}"><p>VaultClip</p><h1>${title}</h1><img class="c" src="${sea}">`, `
.m { position: absolute; left: 5vw; top: 5vw; width: 5vw } p { position: absolute; left: 11.4vw; top: 5.5vw; font-size: 2.6vw; font-weight: 640 }
h1 { position: absolute; left: 5vw; bottom: 5vw; width: 54vw; font-size: 7.1vw; line-height: .98; letter-spacing: -.026em; font-weight: 640; text-wrap: balance }
.c { position: absolute; right: 5vw; top: 6vw; width: 28vw; border-radius: 1.4vw }`);
const small = page(`<img class="m" src="${mark}"><p>VaultClip</p>`, `body { display: grid; place-content: center; justify-items: center; gap: 22px } .m { width: 120px } p { font-size: 40px; font-weight: 640; letter-spacing: -.01em }`);
const large = page(`<img class="m" src="${mark}"><p>VaultClip</p><img class="c" src="${sea}">`, `
.m { position: absolute; left: 130px; top: 190px; width: 180px } p { position: absolute; left: 350px; top: 192px; font-size: 114px; line-height: 1.25; font-weight: 640; letter-spacing: -.02em }
.c { position: absolute; right: 130px; top: 70px; width: 330px; border-radius: 20px }`);

const profile = makeTempProfile('store');
const browser = await startBrowser({ profileDir: path.join(profile.root, 'browser'), port: 39950 });
try {
  await waitFor(() => fetch(`http://127.0.0.1:${browser.port}/json/version`).then((r) => r.ok), { label: 'tarayıcı', timeoutMs: 90000 });
  const draw = async (html, width, height, file) => {
    const cdp = await openTab(browser.port, 'about:blank');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await cdp.send('Page.getFrameTree');
    await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
    await cdp.evaluate('document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode()))).then(() => true)');
    await screenshot(cdp, file);
    console.log(file);
    cdp.close();
  };
  await draw(small, 440, 280, path.join(out, 'tile-440x280.png'));
  await draw(large, 1400, 560, path.join(out, 'tile-1400x560.png'));
  await draw(wide('Keep the videos you want to keep.'), 1200, 630, path.join(site, 'og-en.png'));
  await draw(wide('Beğendiğin videolar kaybolmasın.'), 1200, 630, path.join(site, 'og-tr.png'));
} finally {
  await stopBrowser(browser);
  await cleanupProfile(profile);
}

if (!process.argv.includes('--tiles')) {
  const views = 'archive,search,trim,phone';
  for (const [prefix, size, scale] of [['app', '1280x720', '1.5'], ['browser', '1280x800', '1']]) {
    screens('--windows', '--lang', 'en,tr', '--theme', 'light', '--size', size, '--scale', scale, '--only', prefix === 'app' ? views : 'archive,search');
    for (const lang of ['en', 'tr'])
      for (const [i, view] of (prefix === 'app' ? views : 'archive,search').split(',').entries())
        fs.renameSync(path.join(temp, `${view}-${lang}-light.png`), path.join(out, `${prefix}-${lang}-${i + 1}-${view}.png`));
  }
}
fs.rmSync(temp, { recursive: true, force: true });

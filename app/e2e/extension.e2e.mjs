// The browser extension in a real Chrome or Edge, talking to the real app: popup, the button on the sites,
// refusals, and what it says when the app is closed. No real site is asked: lib/sites.mjs answers in their
// place and fixtures/fake-engine.cjs downloads. The button on the real sites is tested by app.e2e.mjs in the
// in-app browser, which runs the same content script.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { appDir, assertNoTempGrowth, browserPath, Cdp, cleanupProfile, launchApp, makeTempProfile, openTab, repoRoot, startBrowser, stopApp, stopBrowser, sweepStaleRoots, tempSnapshot, waitFor } from './lib/harness.mjs';
import { serveSites } from './lib/sites.mjs';
import { Ui } from './lib/ui.mjs';

const MESSAGES = Object.fromEntries(['tr', 'en'].map((lang) => [lang, JSON.parse(fs.readFileSync(path.join(repoRoot, 'extension', '_locales', lang, 'messages.json'), 'utf-8'))]));
const text = (lang, key) => MESSAGES[lang][key].message;

describe('Tarayıcı eklentisi', { skip: fs.existsSync(browserPath) ? false : `tarayıcı yok: ${browserPath}` }, () => {
  let tempBefore;
  let profile;
  let app;
  let appCdp;
  let extensionDir;
  const browsers = [];
  const jobs = () => appCdp.evaluate('window.vaultclip.getJobs()');

  before(async () => {
    sweepStaleRoots();
    tempBefore = tempSnapshot();
    profile = makeTempProfile('ext');
    app = launchApp({
      userData: profile.userData,
      cdpPort: 39302,
      offline: true,
      env: { VAULTCLIP_TEST_ENGINE: path.join(appDir, 'e2e', 'fixtures', 'fake-engine.cjs') }
    });
    appCdp = await Cdp.connectPage(39302, (t) => t.type === 'page' && t.url.includes('index.html'));
    // A copy that knows only this app's port: another VaultClip running on the machine must not get the
    // test's links. Nothing else in it is changed.
    const { mediaBase } = await waitFor(async () => {
      const info = await appCdp.evaluate('window.vaultclip?.getInfo()');
      return info?.mediaBase ? info : null;
    }, { label: 'köprü' });
    extensionDir = path.join(profile.root, 'extension');
    fs.cpSync(path.join(repoRoot, 'extension'), extensionDir, { recursive: true });
    const background = path.join(extensionDir, 'background.js');
    const source = fs.readFileSync(background, 'utf-8');
    const narrowed = source.replace(/const BRIDGE_PORTS = \[[^\]]*\];/, `const BRIDGE_PORTS = [${new URL(mediaBase).port}];`);
    assert.notEqual(narrowed, source);
    fs.writeFileSync(background, narrowed);
  });

  after(async () => {
    for (const browser of browsers) await stopBrowser(browser);
    appCdp?.close();
    if (app && app.proc.exitCode === null) await stopApp(app.proc);
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  async function browser(lang) {
    const started = await startBrowser({ extensionDir, profileDir: path.join(profile.root, `browser-${lang}`), port: 39222 + browsers.length, lang });
    browsers.push(started);
    return started;
  }

  async function popup({ port, extensionId }) {
    const page = new Ui(await openTab(port, `chrome-extension://${extensionId}/popup.html`));
    await page.cdp.send('Page.bringToFront');
    await waitFor(async () => !['checking', null].includes(await page.attr('#status-pill', 'data-state')), { label: 'açılır pencere' });
    return page;
  }

  async function site(port, url) {
    const page = new Ui(await openTab(port, 'about:blank'));
    await serveSites(page.cdp);
    await page.cdp.send('Page.enable');
    await page.cdp.send('Page.navigate', { url });
    await page.wait('.vaultclip-save', 20000);
    return page;
  }

  let main;
  test('açılır pencere uygulamaya bağlanır, tarayıcının dilinde yazar', async () => {
    main = await browser('tr');
    const page = await popup(main);
    const lang = (await page.run(() => chrome.i18n.getUILanguage())).startsWith('tr') ? 'tr' : 'en';
    assert.equal(await page.attr('#status-pill', 'data-state'), 'connected');
    assert.equal(await page.text('#status-pill'), text(lang, 'statusConnected'));
    assert.equal((await page.text('#download-tab-btn')).trim(), text(lang, 'saveTab'));
    assert.equal((await page.text('label[for=collection-select]')).trim(), text(lang, 'labelCollection'));
    page.cdp.close();
  });

  for (const [name, url, saved] of [
    ['X', 'https://x.com/home', '/kaydeden/status/1234500001'],
    ['Instagram', 'https://www.instagram.com/', '/reel/DTESTreel01'],
    ['TikTok', 'https://www.tiktok.com/foryou', '/@mavisu/video/7300000000000000001']
  ]) {
    test(`${name}: düğme videoyu kaydeder, ikinci basış arşivde açar`, async () => {
      const page = await site(main.port, url);
      await page.click('.vaultclip-save');
      await waitFor(
        async () => {
          const now = await page.run(() => {
            const el = document.querySelector('.vaultclip-save');
            return { state: el?.dataset.state, key: el?.dataset.key, seen: document.visibilityState, all: document.querySelectorAll('.vaultclip-save').length };
          });
          if (now.state === 'saved') return true;
          throw new Error(`düğme ${JSON.stringify(now)}, işler ${JSON.stringify((await jobs()).map((j) => [j.url.slice(-12), j.status, j.progress]))}`);
        },
        { timeoutMs: 45000, label: 'kaydedildi' }
      );
      const item = (await appCdp.evaluate('window.vaultclip.getLibrary()')).find((i) => i.url.includes(saved));
      assert.ok(item && fs.existsSync(item.filePath), saved);
      assert.equal(item.source, 'extension');
      await page.click('.vaultclip-save');
      await new Ui(appCdp).waitText('$clip-title', item.title);
      await new Ui(appCdp).click('$clip-close');
      page.cdp.close();
    });
  }

  test('sayfanın kendi kodu düğmeye basamaz', async () => {
    const before = (await jobs()).length;
    const page = await site(main.port, 'https://x.com/home');
    await page.run(() => [...document.querySelectorAll('.vaultclip-save')].at(-1).querySelector('button, [role=button]')?.click());
    await page.run(() => [...document.querySelectorAll('.vaultclip-save')].at(-1).click());
    await new Promise((r) => setTimeout(r, 800));
    assert.equal((await jobs()).length, before);
    page.cdp.close();
  });

  test('video olmayan sekme nedeniyle reddedilir, iş açılmaz', async () => {
    const before = (await jobs()).length;
    const page = await popup(main);
    const lang = (await page.run(() => chrome.i18n.getUILanguage())).startsWith('tr') ? 'tr' : 'en';
    await page.click('#download-tab-btn');
    await page.waitText('#tab-msg', lang === 'tr' ? 'video linki değil' : 'not a video link');
    assert.equal(await page.attr('#download-tab-btn', 'data-state'), 'rejected');
    assert.equal((await page.text('#download-tab-btn')).trim(), text(lang, 'cantSave'));
    assert.equal((await jobs()).length, before);
    page.cdp.close();
  });

  test('çevirisi olmayan dilde (Almanca) metinler İngilizce', async () => {
    const page = await popup(await browser('de'));
    const lang = (await page.run(() => chrome.i18n.getUILanguage())).startsWith('tr') ? 'tr' : 'en';
    assert.equal((await page.text('#download-tab-btn')).trim(), text(lang, 'saveTab'));
    page.cdp.close();
  });

  test('uygulama kapalıyken düğme ne yapılacağını söyler', async () => {
    const page = await site(main.port, 'https://x.com/home');
    appCdp.close();
    await stopApp(app.proc);
    await page.click('.vaultclip-save', { index: 1 });
    await waitFor(() => page.run(() => [...document.querySelectorAll('.vaultclip-save')][1].dataset.state === 'problem'), { timeoutMs: 40000, label: 'sorun durumu' });
    await page.wait('.vaultclip-bubble');
    assert.match(await page.text('.vaultclip-bubble'), /VaultClip/);
    page.cdp.close();
    const closed = await popup(main);
    assert.equal(await closed.attr('#status-pill', 'data-state'), 'offline');
    assert.equal(await closed.run(() => document.querySelector('#download-tab-btn').disabled), true);
    const lang = (await closed.run(() => chrome.i18n.getUILanguage())).startsWith('tr') ? 'tr' : 'en';
    assert.equal(await closed.text('#tab-msg'), text(lang, 'errOffline'));
    closed.cdp.close();
  });
});

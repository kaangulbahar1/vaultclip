// VaultClip smoke e2e: the real Electron app, no requests to X/TikTok/Instagram (the app may still
// fetch the yt-dlp engine from GitHub on a fresh profile; no assertion depends on it). Runs in CI on every PR
// (windows-latest) and against a packaged exe with VAULTCLIP_EXE (release + production smoke).
// Covers: window loads, bridge answers the extension and refuses web pages, empty states,
// inline link warnings (no job opened), tab pill + clipboard switch + reduced motion, window hardening
// (CSP, sandbox, window.open and outside navigation blocked), TR/EN switch; packaged builds only:
// the extension folder in userData survives a normal close and Edge loads it with the app closed (VC-004).
// The full networked suite (app.e2e.mjs, extension.e2e.mjs) stays a local release gate.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  repoRoot,
  edgePath,
  startEdge,
  stopEdge,
  findExtensionId,
  makeTempProfile,
  cleanupProfile,
  sweepStaleRoots,
  tempSnapshot,
  assertNoTempGrowth,
  launchApp,
  stopApp,
  waitFor,
  Cdp,
  typeAndSubmit
} from './lib/harness.mjs';

const CDP_PORT = 39311;

describe('VaultClip smoke (ağsız)', () => {
  let profile;
  let appProc;
  let cdp;
  let tempBefore;

  before(async () => {
    sweepStaleRoots();
    tempBefore = tempSnapshot();
    profile = makeTempProfile('smoke');
    const launched = launchApp({ userData: profile.userData, cdpPort: CDP_PORT });
    appProc = launched.proc;
    appProc.on('exit', (code) => {
      if (code) console.log(`Uygulama ${code} koduyla çıktı. Günlük:\n${launched.logs.join('')}`);
    });
    try {
      cdp = await Cdp.connectPage(
        CDP_PORT,
        (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
      );
    } catch (err) {
      // Diagnostics for CI: why did the window never show up?
      console.log(`Uygulama penceresi yok. exitCode=${appProc.exitCode} günlük:\n${launched.logs.join('') || '(boş)'}`);
      throw err;
    }
  });

  after(async () => {
    try {
      if (cdp) cdp.close();
    } catch {}
    try {
      if (appProc) await stopApp(appProc);
    } catch {}
    // VC-051: nothing of this run may stay in %TEMP%, also when a test failed.
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('1. Pencere açılır, marka ve sekmeler görünür', async () => {
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length === 3`), {
      timeoutMs: 30000,
      label: 'üç sekme'
    });
    const title = await cdp.evaluate('document.title');
    assert.equal(title, 'VaultClip');
    const api = await cdp.evaluate(`typeof window.vaultclip === 'object' && typeof window.require`);
    assert.equal(api, 'undefined', 'renderer Node erişimi olmamalı (require tanımsız)');
    const empty = await cdp.evaluate(`(document.querySelector('.empty-steps-title') || {}).innerText || ''`);
    assert.ok(empty.includes('İlk videonu indir'), `boş kuyruk adımları görünmeli: ${empty}`);
  });

  test('2. Köprü eklentiye yanıt verir, web sayfalarını reddeder', async () => {
    // Use this app's own port (another VaultClip on the machine could hold the first candidate port).
    const port = await waitFor(() => cdp.evaluate('window.vaultclip.getBridgePort()'), {
      timeoutMs: 30000,
      label: 'köprü portu'
    });
    const base = `http://127.0.0.1:${port}`;

    // The real MV3 service worker sends no Origin, only Sec-Fetch-Site: none (CHANGELOG 1.1.0).
    const real = await fetch(`${base}/health`, { headers: { 'Sec-Fetch-Site': 'none' } });
    assert.equal(real.status, 200, 'gerçek eklenti başlık biçimi kabul edilmeli');
    const health = await real.json();
    assert.equal(health.app, 'VaultClip');
    assert.equal(health.port, port);
    assert.equal(typeof health.version, 'string');

    const evil = await fetch(`${base}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.status, 403, 'web kökenli istek 403 almalı');
    const crossSite = await fetch(`${base}/status`, { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    assert.equal(crossSite.status, 403, 'Origin yok + cross-site istek 403 almalı');
    const noToken = await fetch(`${base}/media?id=x`);
    assert.equal(noToken.status, 403, 'jetonsuz medya isteği 403 almalı');

    // The extension sending a non-video link gets a clear reason and no failed job row (QA F2/F3).
    const profile = await fetch(`${base}/download`, {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'none', 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://x.com/naval' })
    });
    assert.equal(profile.status, 400);
    assert.match((await profile.json()).error, /videoya gitmiyor/);
    const popupUrl = await fetch(`${base}/download`, {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'none', 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'chrome-extension://abc/popup.html' })
    });
    assert.equal(popupUrl.status, 400);
    assert.equal(((await cdp.evaluate('window.vaultclip.getJobs()')) || []).length, 0, 'reddedilen linkler iş satırı açmamalı');

    // DNS rebinding: right headers, foreign Host (fetch cannot override Host, so use http.request).
    const rebindStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, path: '/health', headers: { Host: `rebind.example:${port}`, 'Sec-Fetch-Site': 'none' } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(rebindStatus, 403, 'yabancı Host başlığı 403 almalı');
  });

  test('3. Hatalı link satır içi uyarı verir, iş açmaz', async () => {
    const inputError = () =>
      cdp.evaluate(`(() => { const el = document.querySelector('.input-error'); return el ? el.innerText : ''; })()`);
    const cases = [
      ['https://example.com/foo', 'desteklenmiyor'],
      ['https://x.com/naval', 'videoya gitmiyor'],
      ['merhaba dünya', 'link değil']
    ];
    for (const [text, expected] of cases) {
      await typeAndSubmit(cdp, text);
      await waitFor(async () => (await inputError()).includes(expected), {
        timeoutMs: 5000,
        intervalMs: 100,
        label: `satır içi uyarı "${expected}"`
      });
    }
    const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
    assert.equal((jobs || []).length, 0, 'hatalı linkler iş açmamalı');
  });

  test('4. Kütüphane ve Ayarlar boş/varsayılan durumda açılır', async () => {
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[1].click()`);
    await waitFor(
      () => cdp.evaluate(`((document.querySelector('.empty-steps-text') || {}).innerText || '').includes('Kütüphanen boş')`),
      { timeoutMs: 5000, label: 'boş kütüphane metni' }
    );
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click()`);
    await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.settings-grid'))`), {
      timeoutMs: 5000,
      label: 'ayarlar ızgarası'
    });
  });

  test('5. Sekme göstergesi kayar, pano anahtarı, azaltılmış hareket', async () => {
    const indicatorOnActive = () =>
      cdp.evaluate(`(() => {
        const nav = document.querySelector('nav.nav-tabs');
        const ind = nav.querySelector('.tab-indicator');
        const act = nav.querySelector('.tab-btn.active');
        if (!ind || !act) return false;
        const a = act.getBoundingClientRect();
        const i = ind.getBoundingClientRect();
        return Math.abs(a.left - i.left) < 1.5 && Math.abs(a.width - i.width) < 1.5;
      })()`);
    for (const index of [2, 1, 0]) {
      await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[${index}].click()`);
      await waitFor(indicatorOnActive, { timeoutMs: 2000, intervalMs: 50, label: `gösterge sekme ${index} altında` });
    }
    const checked = () => cdp.evaluate(`document.querySelector('button.toggle-pill[role=switch]').getAttribute('aria-checked')`);
    const initial = await checked();
    assert.ok(initial === 'true' || initial === 'false', `pano anahtarında aria-checked yok: ${initial}`);
    for (const expected of [initial === 'true' ? 'false' : 'true', initial]) {
      await cdp.evaluate(`document.querySelector('button.toggle-pill[role=switch]').click()`);
      await waitFor(async () => (await checked()) === expected, { timeoutMs: 3000, intervalMs: 50, label: `anahtar ${expected}` });
    }
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      const reduced = await cdp.evaluate(`getComputedStyle(document.querySelector('.tab-indicator')).transitionDuration`);
      assert.equal(reduced, '0s', `azaltılmış harekette gösterge kaymamalı: ${reduced}`);
    } finally {
      await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    }
  });

  test('6. Pencere sertleştirmesi: CSP, sandbox, yeni pencere ve dış gezinme engelli', async () => {
    const csp = await cdp.evaluate(
      `(document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || ''`
    );
    assert.ok(csp.includes("script-src 'self'") && csp.includes("object-src 'none'"), `CSP yok ya da eksik: ${csp}`);
    const inline = await cdp.evaluate(`(() => {
      const el = document.createElement('script');
      el.textContent = 'window.__inlineRan = true';
      document.head.appendChild(el);
      return window.__inlineRan === true;
    })()`);
    assert.equal(inline, false, 'CSP satır içi betiği engellemeli');
    const sandboxed = await cdp.evaluate(`typeof process === 'undefined' || !process.versions || !process.versions.node`);
    assert.equal(sandboxed, true, 'renderer Node süreç nesnesine erişmemeli');
    const opened = await cdp.evaluate(`window.open('about:blank') === null`);
    assert.equal(opened, true, 'window.open reddedilmeli');
    const before = await cdp.evaluate('location.href');
    await cdp.evaluate(`setTimeout(() => { location.href = 'https://example.com/'; }, 0)`);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const after = await cdp.evaluate('location.href');
    assert.equal(after, before, `pencere dış adrese gitmemeli: ${after}`);
  });

  test('7. Dil İngilizceye geçer ve geri döner', async () => {
    const tabsText = () => cdp.evaluate(`Array.from(document.querySelectorAll('nav.nav-tabs button.tab-btn')).map((b) => b.innerText.trim()).join('|')`);
    await cdp.evaluate(`window.vaultclip.updateSettings({ language: 'en' })`);
    await cdp.evaluate(`setTimeout(() => location.reload(), 0)`);
    await waitFor(async () => /Library/.test(await tabsText()), { timeoutMs: 15000, label: 'İngilizce sekmeler' });
    await cdp.evaluate(`window.vaultclip.updateSettings({ language: 'tr' })`);
    await cdp.evaluate(`setTimeout(() => location.reload(), 0)`);
    await waitFor(async () => /Kütüphane/.test(await tabsText()), { timeoutMs: 15000, label: 'Türkçe sekmeler' });
  });

  // VC-004: the Portable exe unpacks resources into a temp dir and deletes it when the app closes, so the
  // extension the user loaded from resources/extension vanished. Packaged builds keep a copy in userData.
  test(
    '8. Paket: eklenti klasörü userData içinde, uygulama kapanınca da kalır ve Edge yükler',
    { skip: process.env.VAULTCLIP_EXE ? undefined : 'yalnız paketlenmiş uygulamada (VAULTCLIP_EXE)' },
    async () => {
      const extDir = path.join(profile.userData, 'extension');
      const bundled = JSON.parse(fs.readFileSync(path.join(repoRoot, 'extension', 'manifest.json'), 'utf-8'));
      const copied = await waitFor(
        () => {
          try {
            return JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf-8'));
          } catch {
            return null;
          }
        },
        { timeoutMs: 15000, label: 'userData/extension/manifest.json' }
      );
      assert.equal(copied.version, bundled.version, 'kopya, paketteki eklentiyle aynı sürüm olmalı');
      for (const rel of ['background.js', 'content.js', 'popup.html', path.join('_locales', 'en', 'messages.json')]) {
        assert.ok(fs.existsSync(path.join(extDir, rel)), `kopyada eksik: ${rel}`);
      }

      // Close the window like a user (the app quits normally, the Portable stub cleans its temp dir).
      const stopped = await stopApp(appProc, { closeWindow: cdp });
      assert.equal(stopped.graceful, true, 'uygulama pencere kapanınca kendisi çıkmalı (zorla kapatma değil)');
      assert.equal(appProc.exitCode, 0, 'normal çıkış kodu');
      // The Portable stub deletes its unpack dir right after the app exits; give it time, then check.
      await new Promise((resolve) => setTimeout(resolve, 3000));
      assert.ok(fs.existsSync(path.join(extDir, 'manifest.json')), 'eklenti klasörü uygulama kapanınca kalmalı');
      assert.ok(fs.existsSync(path.join(extDir, 'content.js')), 'eklenti dosyaları uygulama kapanınca kalmalı');

      if (!fs.existsSync(edgePath)) return;
      const edge = startEdge({ extensionDir: extDir, profileDir: path.join(profile.root, 'edge'), port: 39223 });
      try {
        const id = await findExtensionId(39223);
        assert.match(id, /^[a-p]{32}$/);
      } finally {
        await stopEdge(edge, 39223);
      }
    }
  );
});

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
import { fileURLToPath } from 'node:url';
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
  typeAndSubmit,
  screenshot
} from './lib/harness.mjs';

const CDP_PORT = 39311;
const CDP_PORT_LIB = 39312;
const CDP_PORT_PLAYER = 39313;
const LONG_LIB_COLLECTION = 'Kütüphane kartı için altmış karakterlik çok uzun koleksiyon adı!!'.slice(0, 60);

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
    // VC-065: a YouTube channel would make yt-dlp read the whole channel.
    const channel = await fetch(`${base}/download`, {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'none', 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://www.youtube.com/@mkbhd', lang: 'en-US' })
    });
    assert.equal(channel.status, 400);
    assert.match((await channel.json()).error, /channel/);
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
      // VC-067: the same site without https gets the same answer.
      ['example.com', 'desteklenmiyor: example.com'],
      ['https://x.com/naval', 'videoya gitmiyor'],
      // VC-065: YouTube channel, @handle and playlist links are refused like profiles.
      ['https://www.youtube.com/@mkbhd', 'kanal, oynatma listesi'],
      ['https://www.youtube.com/channel/UCBJycsmduvYEL83R_U4JriQ', 'videoya gitmiyor'],
      ['https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs', 'videoya gitmiyor'],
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

  // VC-066: a long collection name pushed the rule row's select and Add button out of the card
  // (QA 1.2.2 F2). Geometry at the default size, the size QA saw (1008) and the minimum (920).
  test('8. Uzun koleksiyon adı Ayarlar kartını taşırmaz (60 karakter, 1180/1008/920 px)', async () => {
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click()`);
    await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.rule-add-row'))`), { timeoutMs: 5000, label: 'kural satırı' });
    const longNames = ['A'.repeat(60), 'Çok uzun bir koleksiyon adı, tam altmış karakter olsun diye!!'.slice(0, 60)];
    for (const name of longNames) {
      assert.equal(name.length, 60);
      await cdp.evaluate(`(() => {
        const field = [...document.querySelectorAll('.field')].find((f) => f.querySelector('.collection-chips'));
        const input = field.querySelector('input');
        input.focus();
        input.select();
        return true;
      })()`);
      await cdp.send('Input.insertText', { text: name });
      await cdp.evaluate(`[...document.querySelectorAll('.field')].find((f) => f.querySelector('.collection-chips')).querySelector('button').click()`);
      await waitFor(() => cdp.evaluate(`[...document.querySelectorAll('.rule-add-select option')].some((o) => o.value === ${JSON.stringify(name)})`), {
        timeoutMs: 5000,
        label: `koleksiyon eklendi: ${name.slice(0, 10)}…`
      });
    }
    // The rule select shows the longest name (the worst case).
    await cdp.evaluate(`(() => {
      const sel = document.querySelector('.rule-add-select');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, ${JSON.stringify(longNames[0])});
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    const measure = () =>
      cdp.evaluate(`(() => {
        const row = document.querySelector('.rule-add-row');
        const card = row.closest('.card');
        const c = card.getBoundingClientRect();
        const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= c.left - 0.5 && r.right <= c.right + 0.5 && r.width > 0; };
        const chips = [...document.querySelectorAll('.collection-chip')];
        return {
          select: inside(row.querySelector('select')),
          add: inside(row.querySelector('button')),
          input: inside(row.querySelector('input')),
          chips: chips.every(inside),
          pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          selectValue: row.querySelector('select').value.length
        };
      })()`);
    try {
      for (const width of [1180, 1008, 920]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: false });
        await new Promise((r) => setTimeout(r, 150));
        const m = await measure();
        assert.deepEqual(
          { select: m.select, add: m.add, input: m.input, chips: m.chips, pageFits: m.pageFits },
          { select: true, add: true, input: true, chips: true, pageFits: true },
          `${width} px: kural satırı kartın içinde olmalı ${JSON.stringify(m)}`
        );
        assert.equal(m.selectValue, 60, 'seçim kutusu uzun adı göstermeli');
      }
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
  });

  // VC-068: a failed row follows a language switch made in Settings (no reload). VC-067: the empty-state
  // example path and the preset preview use the UI language's words.
  test('9. Dil değişince hatalı satır ve örnek yollar yeni dilde (yeniden yüklemeden)', async () => {
    const setLanguage = async (lang) => {
      await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click()`);
      await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.settings-grid'))`), { timeoutMs: 5000, label: 'ayarlar' });
      await cdp.evaluate(`(() => {
        const sel = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'en') && [...s.options].some((o) => o.value === 'tr'));
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        setter.call(sel, ${JSON.stringify(lang)});
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      await waitFor(async () => (await cdp.evaluate('window.vaultclip.getSettings()')).language === lang, { timeoutMs: 5000, label: `dil ${lang}` });
    };
    const previewText = () => cdp.evaluate(`document.querySelector('.preset-preview').innerText`);
    const downloadTab = async () => {
      await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[0].click()`);
      await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`), { timeoutMs: 5000, label: 'indir sekmesi' });
    };

    // Empty state first (no job rows yet in this profile).
    await setLanguage('en');
    assert.match(await previewText(), /@account/, 'EN önizleme @account göstermeli');
    await downloadTab();
    const enEmpty = await cdp.evaluate(`(document.querySelector('.empty-steps') || {}).innerText || ''`);
    assert.match(enEmpty, /@account › YYYY-MM/, `EN boş durum örneği: ${enEmpty}`);
    assert.doesNotMatch(enEmpty, /@hesap|YYYY-AA/);
    await setLanguage('tr');
    assert.match(await previewText(), /@hesap/, 'TR önizleme @hesap göstermeli');
    assert.doesNotMatch(await previewText(), /@creator/);
    await downloadTab();
    const trEmpty = await cdp.evaluate(`(document.querySelector('.empty-steps') || {}).innerText || ''`);
    assert.match(trEmpty, /@hesap › YYYY-AA/, `TR boş durum örneği: ${trEmpty}`);

    // A failed job without any network: the main process refuses a channel link itself (last gate).
    const job = await cdp.evaluate(`window.vaultclip.enqueue({ url: 'https://www.youtube.com/@mkbhd', source: 'app' })`);
    assert.equal(job.status, 'failed');
    assert.equal(job.errorCode, 'not_a_video');
    const rowError = () => cdp.evaluate(`(document.querySelector('.job-row[data-status="failed"] .job-error') || {}).innerText || ''`);
    await waitFor(async () => /videoya gitmiyor/.test(await rowError()), { timeoutMs: 5000, label: 'TR hata satırı' });
    // VC-071: a refused link can never succeed, so the failed row offers Remove only (no Retry).
    const rowButtons = () =>
      cdp.evaluate(`Array.from(document.querySelectorAll('.job-row[data-status="failed"] .job-actions button')).map((b) => b.innerText.trim())`);
    const permanentButtons = await rowButtons();
    assert.equal(permanentButtons.length, 1, `kalıcı hatada yalnız Kaldır olmalı: ${JSON.stringify(permanentButtons)}`);
    assert.doesNotMatch(permanentButtons[0], /Tekrar dene/);
    assert.match(permanentButtons[0], /Kaldır/, `kalan eylem Kaldır olmalı: ${permanentButtons[0]}`);
    await setLanguage('en');
    await downloadTab();
    await waitFor(async () => /doesn't point to a video/.test(await rowError()), { timeoutMs: 5000, label: 'EN hata satırı (yeniden yüklemeden)' });
    await setLanguage('tr');
    await downloadTab();
    await waitFor(async () => /videoya gitmiyor/.test(await rowError()), { timeoutMs: 5000, label: 'TR hata satırı geri' });
    await cdp.evaluate('window.vaultclip.clearFinishedJobs()');
  });

  // VC-004: the Portable exe unpacks resources into a temp dir and deletes it when the app closes, so the
  // extension the user loaded from resources/extension vanished. Packaged builds keep a copy in userData.
  test(
    '10. Paket: eklenti klasörü userData içinde, uygulama kapanınca da kalır ve Edge yükler',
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

// VC-070: its own app instance and profile (seeded with one library item), so the main suite above keeps
// asserting the empty library. Runs after it (--test-concurrency=1).
describe('VaultClip smoke: Kütüphane kartı, uzun koleksiyon adı (VC-070)', () => {
  let profile;
  let appProc;
  let cdp;
  let tempBefore;

  before(async () => {
    tempBefore = tempSnapshot();
    // VC-070: a library item filed in a 60-character collection (seeded like a user's earlier download).
    profile = makeTempProfile('smoke', { collections: ['Inbox', LONG_LIB_COLLECTION] });
    const seededFile = path.join(profile.downloadRoot, 'seed.mp4');
    fs.writeFileSync(seededFile, Buffer.alloc(1536 * 1024));
    fs.writeFileSync(
      path.join(profile.userData, 'library.json'),
      JSON.stringify([
        {
          id: 'seed-vc070',
          videoKey: 'x:seed-vc070',
          url: 'https://x.com/seed/status/1',
          platform: 'x',
          creatorHandle: '@seed',
          creatorName: 'Seed',
          title: 'Seeded item for the long collection name test',
          collection: LONG_LIB_COLLECTION,
          tags: [],
          format: 'mp4',
          filePath: seededFile,
          fileName: 'seed.mp4',
          fileSize: 1536 * 1024,
          duration: 12,
          thumbnailUrl: null,
          downloadedAt: new Date().toISOString(),
          source: 'app'
        }
      ])
    );
    const launched = launchApp({ userData: profile.userData, cdpPort: CDP_PORT_LIB });
    appProc = launched.proc;
    try {
      cdp = await Cdp.connectPage(
        CDP_PORT_LIB,
        (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
      );
    } catch (err) {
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
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  // VC-070: the Library card's collection select shrank neither the card nor the page (QA 1.2.3 F1).
  test('1. Uzun koleksiyon adı Kütüphane kartını taşırmaz (60 karakter, 1180/1008/920 px)', async () => {
    assert.equal(LONG_LIB_COLLECTION.length, 60);
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length >= 3`), { timeoutMs: 15000, label: 'sekmeler' });
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[1].click()`);
    await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.lib-card .lib-footer select'))`), { timeoutMs: 8000, label: 'kütüphane kartı' });
    const measure = () =>
      cdp.evaluate(`(() => {
        const card = document.querySelector('.lib-card');
        const c = card.getBoundingClientRect();
        const footer = card.querySelector('.lib-footer');
        const sel = footer.querySelector('select');
        const size = footer.querySelector('.lib-size');
        const buttons = [...footer.querySelectorAll('button')];
        const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= c.left - 0.5 && r.right <= c.right + 0.5 && r.width > 0; };
        const tops = [sel, size, ...buttons].map((el) => Math.round(el.getBoundingClientRect().top));
        const sr = size.getBoundingClientRect();
        return {
          select: inside(sel),
          size: inside(size),
          buttons: buttons.length >= 3 && buttons.every(inside),
          sizeOneLine: sr.height < 22,
          oneRow: Math.max(...tops) - Math.min(...tops) <= 8,
          title: sel.title,
          pageFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          selectWidth: Math.round(sel.getBoundingClientRect().width),
          cardWidth: Math.round(c.width)
        };
      })()`);
    try {
      for (const width of [1180, 1008, 920]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: false });
        await new Promise((r) => setTimeout(r, 200));
        const m = await measure();
        assert.deepEqual(
          { select: m.select, size: m.size, buttons: m.buttons, sizeOneLine: m.sizeOneLine, oneRow: m.oneRow, pageFits: m.pageFits },
          { select: true, size: true, buttons: true, sizeOneLine: true, oneRow: true, pageFits: true },
          `${width} px: kartın alt satırı kartın içinde, tek satırda olmalı ${JSON.stringify(m)}`
        );
        assert.equal(m.title, LONG_LIB_COLLECTION, 'tam ad title içinde olmalı');
        assert.ok(m.selectWidth < m.cardWidth, `seçim kutusu kısalmalı ${JSON.stringify(m)}`);
      }
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
  });
});

// VC-072: the player dialog must fit the window (QA 1.2.3 F3: at 920x640 it was ~5 px taller than the page and
// its bottom border was cut off). Own app instance and profile, seeded with a synthetic portrait video
// (e2e/fixtures/portrait-270x480.mp4, generated with ffmpeg testsrc, no network). Set VAULTCLIP_SHOT_DIR to
// also save a screenshot per viewport.
describe('VaultClip smoke: Oynatıcı penceresi ekrana sığar (VC-072)', () => {
  const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
  let profile;
  let appProc;
  let cdp;
  let tempBefore;

  before(async () => {
    tempBefore = tempSnapshot();
    profile = makeTempProfile('smoke');
    const TRANSCRIPT =
      'Synthetic transcript line one for the player fit test. Line two keeps going so the block wraps onto a second row. Line three makes sure it is not a one-liner.';
    const seed = (id, fixture, fileName, format, title) => {
      const file = path.join(profile.downloadRoot, fileName);
      fs.copyFileSync(path.join(FIXTURE_DIR, fixture), file);
      return {
        id,
        videoKey: `x:${id}`,
        url: `https://x.com/seed/status/${id}`,
        platform: 'x',
        creatorHandle: '@seed',
        creatorName: 'Seed',
        title,
        collection: 'Inbox',
        tags: [],
        format,
        filePath: file,
        fileName,
        fileSize: fs.statSync(file).size,
        duration: 2,
        // A transcript is what pushes the video dialog past a 640 px window (a block under the trim bar).
        transcript: TRANSCRIPT,
        thumbnailUrl: null,
        downloadedAt: new Date().toISOString(),
        source: 'app'
      };
    };
    fs.writeFileSync(
      path.join(profile.userData, 'library.json'),
      JSON.stringify([
        seed('seed-vc072', 'portrait-270x480.mp4', 'portrait.mp4', 'mp4', 'Synthetic portrait clip for the player fit test'),
        seed('seed-vc072-audio', 'tone.mp3', 'tone.mp3', 'mp3', 'Synthetic audio clip for the player fit test'),
        seed('seed-vc072-gif', 'tall.gif', 'tall.gif', 'gif', 'Synthetic tall gif for the player fit test')
      ])
    );
    const launched = launchApp({ userData: profile.userData, cdpPort: CDP_PORT_PLAYER });
    appProc = launched.proc;
    try {
      cdp = await Cdp.connectPage(
        CDP_PORT_PLAYER,
        (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
      );
    } catch (err) {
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
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  // Opens the player of the library card whose text contains `needle` (the library lists all seeded items).
  const openPlayerFor = async (needle) => {
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('.lib-card .lib-thumb-wrap').length >= 3`), { timeoutMs: 8000, label: 'kütüphane kartları' });
    const ok = await cdp.evaluate(`(() => {
      const card = [...document.querySelectorAll('.lib-card')].find((c) => c.innerText.includes(${JSON.stringify(needle)}));
      if (!card) return false;
      card.querySelector('.lib-thumb-wrap').click();
      return true;
    })()`);
    assert.equal(ok, true, `${needle} kartı bulunamadı`);
  };

  test('1. Oynatıcı 920x640 ve daha geniş pencerede ekrana sığar, kontroller erişilebilir, görüntü oranı korunur', async () => {
    await waitFor(() => cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn').length >= 3`), { timeoutMs: 15000, label: 'sekmeler' });
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[1].click()`);
    await openPlayerFor('portrait clip');
    await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.modal-box video'))`), { timeoutMs: 8000, label: 'oynatıcı penceresi' });
    // The synthetic clip must really decode (its metadata gives the aspect ratio we assert on).
    const intrinsic = await waitFor(
      () => cdp.evaluate(`(() => { const v = document.querySelector('.modal-box video'); return v && v.videoWidth ? { w: v.videoWidth, h: v.videoHeight } : null; })()`),
      { timeoutMs: 15000, label: 'video üst verisi' }
    );
    assert.deepEqual(intrinsic, { w: 270, h: 480 }, 'fixture 270x480 çözülmeli');

    const measure = () =>
      cdp.evaluate(`(() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        const box = document.querySelector('.modal-box');
        const b = box.getBoundingClientRect();
        const video = box.querySelector('video');
        const v = video.getBoundingClientRect();
        const within = (el, outer) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= outer.top - 0.5 && r.bottom <= outer.bottom + 0.5 && r.left >= outer.left - 0.5 && r.right <= outer.right + 0.5; };
        const controls = [...box.querySelectorAll('.section-header button, .trim-bar input, .trim-bar button, .lib-footer button')];
        const html = document.documentElement;
        // object-fit: contain letterboxes inside the element, so the drawn picture keeps videoWidth/videoHeight.
        const scale = Math.min(v.width / video.videoWidth, v.height / video.videoHeight);
        const drawnRatio = (video.videoWidth * scale) / (video.videoHeight * scale);
        return {
          vw, vh,
          boxTop: Math.round(b.top), boxBottom: Math.round(b.bottom),
          boxFits: b.top >= 0 && b.bottom <= vh && b.left >= 0 && b.right <= vw,
          boxScrolls: box.scrollHeight > box.clientHeight + 1,
          pageFits: html.scrollWidth <= html.clientWidth && html.scrollHeight <= html.clientHeight,
          videoInside: within(video, b),
          videoHeight: Math.round(v.height),
          objectFit: getComputedStyle(video).objectFit,
          ratio: Math.round((intrinsicRatio => intrinsicRatio)(drawnRatio) * 1000) / 1000,
          controlCount: controls.length,
          controlsInside: controls.every((el) => within(el, b) && !el.disabled),
          closeLabel: (box.querySelector('.section-header button').getAttribute('aria-label') || '').length > 0
        };
      })()`);

    const shotDir = process.env.VAULTCLIP_SHOT_DIR;
    try {
      for (const [width, height] of [[920, 640], [1180, 700]]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await new Promise((r) => setTimeout(r, 300));
        const m = await measure();
        const info = `${width}x${height}: ${JSON.stringify(m)}`;
        if (shotDir) await screenshot(cdp, path.join(shotDir, `player-${width}x${height}.png`));
        assert.equal(m.boxFits, true, `pencere ekrana sığmalı (alt kenar ${m.boxBottom} <= ${m.vh}) ${info}`);
        assert.equal(m.pageFits, true, `sayfa kaymamalı ${info}`);
        assert.equal(m.boxScrolls, false, `pencerenin içi kaymamalı (yedek kaydırma gerekmemeli) ${info}`);
        assert.equal(m.videoInside, true, `video pencerenin içinde olmalı ${info}`);
        assert.ok(m.videoHeight >= 200, `video kullanılabilir boyutta kalmalı ${info}`);
        assert.equal(m.objectFit, 'contain', `video görüntü oranını korumalı ${info}`);
        assert.equal(m.ratio, 0.563, `çizilen oran 270/480 olmalı ${info}`);
        assert.ok(m.controlCount >= 6, `kapat, kırpma girişleri/düğmeleri, kopyala ve göster bulunmalı ${info}`);
        assert.equal(m.controlsInside, true, `tüm kontroller pencerenin içinde ve etkin olmalı ${info}`);
        assert.equal(m.closeLabel, true, `kapat düğmesinin erişilebilir adı olmalı ${info}`);
      }
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
  });

  // Audio and gif dialogs share .modal-box / .modal-media; they must fit at 920x640 too (no regression from VC-072).
  for (const [kind, needle, selector] of [['Ses', 'audio clip', 'audio'], ['GIF', 'tall gif', 'img.modal-media']]) {
    test(`${kind === 'Ses' ? '2' : '3'}. ${kind} oynatıcısı 920x640 ve 1180x700'de ekrana sığar`, async () => {
      await cdp.evaluate(`(() => { const b = document.querySelector('.modal-box .section-header button'); if (b) b.click(); })()`);
      await new Promise((r) => setTimeout(r, 200));
      await openPlayerFor(needle);
      await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('.modal-box ${selector}'))`), { timeoutMs: 8000, label: `${kind} oynatıcı` });
      try {
        for (const [width, height] of [[920, 640], [1180, 700]]) {
          await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
          await new Promise((r) => setTimeout(r, 300));
          const m = await cdp.evaluate(`(() => {
            const box = document.querySelector('.modal-box');
            const b = box.getBoundingClientRect();
            const media = box.querySelector('${selector}').getBoundingClientRect();
            const html = document.documentElement;
            return {
              boxFits: b.top >= 0 && b.bottom <= window.innerHeight,
              boxBottom: Math.round(b.bottom), boxScrolls: box.scrollHeight > box.clientHeight + 1,
              pageFits: html.scrollWidth <= html.clientWidth && html.scrollHeight <= html.clientHeight,
              mediaInside: media.width > 0 && media.height > 0 && media.bottom <= b.bottom + 0.5 && media.right <= b.right + 0.5,
              mediaHeight: Math.round(media.height), mediaWidth: Math.round(media.width)
            };
          })()`);
          const info = `${kind} ${width}x${height}: ${JSON.stringify(m)}`;
          if (process.env.VAULTCLIP_SHOT_DIR) await screenshot(cdp, path.join(process.env.VAULTCLIP_SHOT_DIR, `player-${kind}-${width}x${height}.png`));
          assert.equal(m.boxFits, true, info);
          assert.equal(m.boxScrolls, false, info);
          assert.equal(m.pageFits, true, info);
          assert.equal(m.mediaInside, true, info);
          assert.ok(m.mediaHeight >= 40, info);
        }
      } finally {
        await cdp.send('Emulation.clearDeviceMetricsOverride');
      }
    });
  }
});

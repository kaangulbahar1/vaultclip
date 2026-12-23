// The website in a real browser: search, save button, folder layouts, trim handles, both languages, phone
// size, reduced motion. Served from site/public on this machine; nothing goes to the internet.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cleanupProfile, makeTempProfile, openTab, repoRoot, startBrowser, stopBrowser, waitFor } from './lib/harness.mjs';
import { Ui } from './lib/ui.mjs';

const site = path.join(repoRoot, 'site');
const root = path.join(site, 'public');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', mp4: 'video/mp4', woff2: 'font/woff2', txt: 'text/plain' };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const fileFor = (url) => {
  const file = path.join(root, decodeURIComponent(new URL(url, 'http://site').pathname));
  return fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
};

const serve = () =>
  new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const file = fileFor(req.url);
      if (!file.startsWith(root) || !fs.existsSync(file)) return void res.writeHead(404).end();
      const size = fs.statSync(file).size;
      const type = TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream';
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2] ? Number(range[2]) : size - 1;
      res.writeHead(range ? 206 : 200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) });
      return void fs.createReadStream(file, { start, end }).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });

describe('Site', () => {
  let server;
  let browser;
  let profile;
  let origin;
  const problems = [];

  /** A page at a size, with its errors and failed requests noted. */
  const open = async (url, { width = 1440, height = 900, reduce = false, dark = false } = {}) => {
    const cdp = await openTab(browser.port, 'about:blank');
    cdp.onEvent((method, e) => {
      if (method === 'Runtime.exceptionThrown') problems.push(`${url}: ${e.exceptionDetails.exception?.description ?? e.exceptionDetails.text}`);
      if (method === 'Network.responseReceived' && e.response.status >= 400) problems.push(`${e.response.status} ${e.response.url}`);
      if (method === 'Network.requestWillBeSent' && /^https?:/.test(e.request.url) && !e.request.url.startsWith(origin)) problems.push(`dışarıya istek: ${e.request.url}`);
    });
    for (const domain of ['Page', 'Runtime', 'Network']) await cdp.send(`${domain}.enable`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' },
        { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }
      ]
    });
    await cdp.send('Page.navigate', { url: origin + url });
    const ui = new Ui(cdp);
    await waitFor(() => ui.run(() => document.readyState === 'complete' && (!document.querySelector('#wall') || document.documentElement.classList.contains('js'))), { label: `${url} açılmalı`, timeoutMs: 60000 });
    return ui;
  };
  const shown = (ui) => ui.run(() => [...document.querySelectorAll('.tile:not([hidden])')].map((t) => t.dataset.scene));

  before(async () => {
    server = await serve();
    origin = `http://127.0.0.1:${server.address().port}`;
    profile = makeTempProfile('site');
    browser = await startBrowser({ profileDir: path.join(profile.root, 'browser'), port: 39930 });
    await waitFor(() => fetch(`http://127.0.0.1:${browser.port}/json/version`).then((r) => r.ok), { label: 'tarayıcı', timeoutMs: 90000 });
  });
  after(async () => {
    if (browser) await stopBrowser(browser);
    if (profile) await cleanupProfile(profile);
    server?.closeAllConnections();
    server?.close();
  });

  test('yayındaki sayfalar kaynaklarla aynı', () => {
    const pages = ['index.html', 'privacy/index.html', 'terms/index.html', 'tr/index.html', 'tr/privacy/index.html', 'tr/terms/index.html', 'site.css', 'site.js'];
    const read = () => pages.map((p) => fs.readFileSync(path.join(root, p), 'utf-8'));
    const old = read();
    const built = spawnSync(process.execPath, [path.join(site, 'build.mjs')], { encoding: 'utf-8' });
    assert.equal(built.status, 0, built.stderr);
    read().forEach((text, i) => assert.ok(text === old[i], `${pages[i]} eski: node site/build.mjs çalıştır`));
  });

  test('her sayfa ve her iç bağlantı açılıyor, iki dil birbirine bağlı', async () => {
    for (const url of ['/', '/privacy/', '/terms/', '/tr/', '/tr/privacy/', '/tr/terms/']) {
      const html = fs.readFileSync(fileFor(url), 'utf-8');
      assert.match(html, url.startsWith('/tr/') ? /<html lang="tr">/ : /<html lang="en">/);
      const links = [...html.matchAll(/(?:href|src|srcset|poster|data-src)="(\/[^"]*|#[^"]*)"/g)].map((m) => m[1]);
      assert.ok(links.length > 8);
      for (const link of links) {
        const [target, hash] = link.split('#');
        const file = fileFor(target || url);
        assert.ok(fs.existsSync(file), `${url} içindeki ${link} yok`);
        if (hash) assert.ok(fs.readFileSync(file, 'utf-8').includes(`id="${hash}"`), `${link} hedefi yok`);
      }
      const twin = url.startsWith('/tr/') ? url.slice(3) : `/tr${url}`;
      assert.ok(html.includes(`hreflang="${url.startsWith('/tr/') ? 'en' : 'tr'}">`) && links.includes(twin), `${url} öbür dile gitmiyor`);
    }
  });

  test('arama söylenen sözü bulur, eşleşmeyi gösterir ve temizlenir', async () => {
    const ui = await open('/tr/');
    assert.equal((await shown(ui)).length, 14);
    await ui.fill('#q', 'SUYA');
    assert.deepEqual((await shown(ui)).sort(), ['ink', 'leaf', 'pool']);
    assert.equal(await ui.text('#count'), '3 klip');
    assert.match(await ui.run(() => document.querySelector('#clip-ink .hit').innerHTML), /sonra <mark>suya<\/mark> dokunma/);
    await ui.fill('#q', 'gunes');
    assert.ok((await shown(ui)).includes('sea'), 'Türkçe harfsiz yazınca da bulmalı');
    await ui.click('[data-try="@kuzeyde"]');
    assert.deepEqual((await shown(ui)).sort(), ['aurora', 'snow']);
    assert.equal(await ui.attr('[data-try="@kuzeyde"]', 'aria-pressed'), 'true');
    await ui.fill('#q', 'zürafa');
    assert.deepEqual(await shown(ui), []);
    assert.match(await ui.text('#count'), /uyan bir şey yok/);
    await ui.click('#clear');
    assert.equal((await shown(ui)).length, 14);
    assert.equal(await ui.run(() => document.activeElement.id), 'q');
    ui.cdp.close();
  });

  test('açılıştaki klip kaydırınca arşivdeki yerine oturur, geri dönünce açılışa döner', async () => {
    const ui = await open('/');
    const box = (s) => ui.run((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }, s);
    const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 2, `${a} ≠ ${b}`));
    near(await box('#clip-sea .media'), await box('#slot'));
    await ui.run(() => window.scrollTo({ top: document.querySelector('#wall').getBoundingClientRect().top - 100, behavior: 'instant' }));
    await pause(300);
    assert.equal(await ui.run(() => document.querySelector('#clip-sea .media').style.transform), '');
    const [sea, wall] = [await box('#clip-sea'), await box('#wall')];
    assert.ok(Math.abs(sea[0] + sea[2] - (wall[0] + wall[2])) <= 2, 'klip ilk satırın sonunda durmalı');
    await ui.run(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await pause(300);
    near(await box('#clip-sea .media'), await box('#slot'));
    ui.cdp.close();
  });

  test('klip durdurulup yeniden oynatılabiliyor', async () => {
    const ui = await open('/');
    const playing = () => ui.run(() => !document.querySelector('#clip-sea video').paused);
    await waitFor(playing, { label: 'klip oynamalı' });
    await ui.click('#hero-toggle');
    assert.equal(await playing(), false);
    assert.equal(await ui.attr('#hero-toggle', 'aria-label'), 'Play the clip');
    await ui.click('#hero-toggle');
    await waitFor(playing, { label: 'yeniden oynamalı' });
    ui.cdp.close();
  });

  test('kaydet düğmesi ilerler, biter, ikinci basışta zaten arşivde der', async () => {
    const ui = await open('/');
    await ui.click('#save-button');
    assert.equal(await ui.attr('#save-button', 'data-state'), 'busy');
    await ui.wait('#save-button[data-state=done]');
    assert.equal(await ui.text('#save-say'), 'Saved to Light');
    await ui.click('#save-button');
    assert.equal(await ui.text('#save-say'), 'Already in your archive');
    ui.cdp.close();
  });

  test('klasör düzenleri uygulamanın kurduğu yollarla aynı', async () => {
    const { buildOrganizedPath } = await import('../dist-electron/electron/organizer.js');
    const ui = await open('/');
    const presets = { a: 'platform_creator_month', b: 'platform_creator', c: 'collection_platform_creator', d: 'date_platform' };
    const files = JSON.parse(await ui.attr('#tree', 'data-files'));
    const platform = { 'X-Twitter': 'twitter', Instagram: 'instagram', TikTok: 'tiktok', YouTube: 'youtube' };
    for (const [i, [key, preset]] of Object.entries(presets).entries()) {
      await ui.click('.layouts label', { index: i });
      assert.equal(await ui.run(() => document.querySelector('.layouts input:checked').value), key);
      const rows = await ui.run(() => [...document.querySelectorAll('#tree li')].map((li) => [li.children[1].textContent, li.children[2].textContent]));
      const real = files.map((f) => {
        const [date, , id] = f.name.replace('.mp4', '').split('_');
        const title = f.name.split('_')[1];
        const made = buildOrganizedPath({ downloadRoot: path.sep, preset, platform: platform[f.site], creatorHandle: f.who, collection: f.where, title, shortId: id, date: new Date(`${date}T12:00:00`) });
        return [made.dir.split(path.sep).filter(Boolean).join(' / '), made.fileName];
      });
      assert.deepEqual(rows.map((r) => r.join('|')).sort(), real.map((r) => r.join('|')).sort());
    }
    ui.cdp.close();
  });

  test('kesme uçları klavyeyle oynar ve birbirini geçmez', async () => {
    const ui = await open('/tr/');
    await ui.run(() => document.querySelector('#cut-a').focus());
    await ui.key('ArrowRight');
    assert.equal(await ui.text('#cut-say'), '0:01,3 ile 0:04,4 arası, 3,1 saniye');
    const [a, b] = await ui.run(() => {
      const el = document.querySelector('#cut-a');
      el.value = 6;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return [Number(el.value), Number(document.querySelector('#cut-b').value)];
    });
    assert.ok(b - a >= 0.5, `${a} ${b}`);
    ui.cdp.close();
  });

  test('telefonda ve dar pencerede yana taşma yok, koyu görünüm uygulanıyor', async () => {
    for (const [width, url] of [[360, '/'], [390, '/tr/'], [768, '/'], [1024, '/tr/'], [1920, '/'], [360, '/tr/terms/']]) {
      const ui = await open(url, { width, height: 800, dark: true });
      const [wide, bg] = await ui.run(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, getComputedStyle(document.body).backgroundColor]);
      assert.ok(wide <= 0, `${url} ${width}: ${wide} px taşıyor`);
      assert.equal(bg, 'rgb(18, 22, 20)');
      const small = await ui.run(() => [...document.querySelectorAll('main button, .cta, .layouts label')].filter((e) => e.offsetParent && (e.offsetHeight < 40 || e.offsetWidth < 40)).map((e) => e.outerHTML.slice(0, 80)));
      assert.deepEqual(small, [], `${url} ${width}: küçük dokunma alanı`);
      ui.cdp.close();
    }
  });

  test('hareket azaltılmışsa klip yerinden oynamaz ve kendiliğinden başlamaz', async () => {
    const ui = await open('/', { reduce: true });
    assert.equal(await ui.run(() => document.documentElement.classList.contains('fly')), false);
    await pause(500);
    assert.equal(await ui.run(() => [...document.querySelectorAll('video')].every((v) => v.paused)), true);
    await ui.fill('#q', 'water');
    assert.ok((await shown(ui)).length >= 3);
    ui.cdp.close();
  });

  test('sayfalarda hata, eksik dosya ya da dışarıya istek yok', () => assert.deepEqual(problems, []));
});

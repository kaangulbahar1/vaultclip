// The release gate: the real app with the real engine and the real sites. Run on the machine a release is
// made on (`npm --prefix app run test:e2e`); the sites refuse the shared addresses of CI runners, so CI
// runs smoke.e2e.mjs instead. The pages and posts used here are public and are read without an account.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { assertNoTempGrowth, Cdp, cleanupProfile, launchApp, makeTempProfile, probeMedia, stopApp, sweepStaleRoots, tempSnapshot, waitFor, waitJob, ytDlpProcessesUnder } from './lib/harness.mjs';
import { Ui } from './lib/ui.mjs';

const X_URL = 'https://x.com/CAF_Online/status/1349365911120195585';
const X_NO_VIDEO_URL = 'https://x.com/SpaceX/status/1869152431226949856';
const TIKTOK_URL = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';
const INSTAGRAM_URL = 'https://www.instagram.com/reel/CDUMkliABpa/';
const YOUTUBE_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

const isApp = (t) => t.type === 'page' && t.url.includes('index.html');

let tempBefore;
before(() => {
  sweepStaleRoots();
  tempBefore = tempSnapshot();
});
after(() => assertNoTempGrowth(tempBefore));

describe('Gerçek siteler ve gerçek motor', () => {
  const PORT = 39301;
  let profile;
  let app;
  let cdp;
  let ui;
  const library = () => cdp.evaluate('window.vaultclip.getLibrary()');

  async function launch() {
    app = launchApp({ userData: profile.userData, cdpPort: PORT });
    cdp = await Cdp.connectPage(PORT, isApp);
    ui = new Ui(cdp);
    await ui.wait('.sidebar', 30000);
  }

  before(async () => {
    profile = makeTempProfile('app');
    await launch();
  });
  after(async () => {
    cdp?.close();
    if (app) await stopApp(app.proc);
    cleanupProfile(profile);
  });

  async function save(url, folder, label) {
    await ui.paste('#omnibox', url);
    const job = await waitJob(cdp, url, { timeoutMs: 300000 });
    assert.equal(job.status, 'completed', `${label}: ${job.error || job.status}`);
    const item = (await library()).find((i) => i.id === job.itemId);
    assert.ok(item, `${label} arşivde yok`);
    assert.ok(item.filePath.startsWith(path.join(profile.downloadRoot, folder)), `${label} beklenmeyen klasörde: ${item.filePath}`);
    assert.ok(fs.statSync(item.filePath).size > 50 * 1024, `${label} dosyası çok küçük`);
    const media = probeMedia(item.filePath);
    assert.ok(media.h264 && media.audio, `${label}: H.264 görüntü ve ses olmalı\n${media.raw}`);
    assert.ok(item.thumbnailPath && fs.existsSync(item.thumbnailPath), `${label} küçük resmi yok`);
    assert.ok(item.thumbWidth > 0 && item.thumbHeight > 0);
    return item;
  }

  test('motor kendiliğinden kurulur', async () => {
    const status = await waitFor(
      async () => {
        const s = await cdp.evaluate('window.vaultclip.getEngineStatus()');
        return s.ytDlpVersion ? s : null;
      },
      { timeoutMs: 180000, intervalMs: 1000, label: 'yt-dlp' }
    );
    assert.match(status.ytDlpVersion, /^\d{4}\.\d{2}\.\d{2}/);
  });

  test('X videosu iner', () => save(X_URL, path.join('X-Twitter', '@CAF_Online'), 'X'));
  test('TikTok videosu iner', () => save(TIKTOK_URL, path.join('TikTok', '@khaby.lame'), 'TikTok'));
  test('Instagram videosu iner', () => save(INSTAGRAM_URL, 'Instagram', 'Instagram'));
  test('YouTube videosu iner', () => save(YOUTUBE_URL, 'YouTube', 'YouTube'));

  test('inen video pencerede oynar ve kesilir', async () => {
    const item = (await library()).find((i) => i.url === X_URL);
    await ui.click('$nav-archive');
    await ui.click(`$clip[data-id="${item.id}"] .clip-open`);
    await waitFor(() => cdp.evaluate(`document.querySelector('[data-testid=player]').currentTime > 0.5`), { label: 'oynuyor' });
    await ui.click('$trim');
    await ui.run(() => document.querySelector('[data-testid=trim-end]').focus());
    for (let i = 0; i < 5; i += 1) await ui.key('ArrowLeft');
    await ui.click('$trim-save');
    const made = await waitFor(async () => (await library()).find((i) => i.source === 'trim'), { timeoutMs: 90000, label: 'kesilen parça' });
    assert.ok(probeMedia(made.filePath).h264);
    assert.ok(made.duration < item.duration);
    await ui.key('Escape');
  });

  test('videosu olmayan gönderi bunu söyler', async () => {
    await ui.paste('#omnibox', X_NO_VIDEO_URL);
    const job = await waitJob(cdp, X_NO_VIDEO_URL, { timeoutMs: 120000 });
    assert.equal(job.status, 'failed');
    assert.equal(job.errorCode, 'no_video', job.errorDetail);
  });

  test('TikTok hesabı takip edilir, seçilmeyen eski videolar gelmez', async () => {
    const before = (await library()).length;
    await ui.click('$nav-follow');
    await ui.fill('$follow-link', 'https://www.tiktok.com/@khaby.lame');
    await ui.click('.follow-options [data-value="0"]');
    await ui.click('$follow-add');
    const creator = await waitFor(async () => (await cdp.evaluate('window.vaultclip.getCreators()')).find((c) => !c.checking && c.status !== 'new'), {
      timeoutMs: 150000,
      intervalMs: 1000,
      label: 'ilk bakış'
    });
    assert.equal(creator.status, 'ok');
    assert.equal((await library()).length, before);
    await cdp.evaluate(`window.vaultclip.removeCreator(${JSON.stringify(creator.id)})`);
  });

  // Each site is opened signed out, at one public post, and saved with our button inside the site's own row.
  for (const [site, url, near] of [
    ['x', 'https://x.com/MesoMax919/status/1575560063510810624', null],
    ['tiktok', 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738', '[data-e2e="share-icon"], [data-key-interaction="action_share"]'],
    ['instagram', 'https://www.instagram.com/reel/Chunk8-jurw/', null]
  ]) {
    test(`Gez: ${site} sayfasındaki düğme videoyu kaydeder`, async () => {
      // TikTok's button would only answer "already saved" for a clip in the archive.
      const known = (await library()).find((i) => i.url === url);
      if (known) await cdp.evaluate(`window.vaultclip.removeItems([${JSON.stringify(known.id)}], false)`);
      await cdp.evaluate(`window.vaultclip.browse.open('${site}')`);
      await ui.click('$nav-browse');
      const page = new Ui(await Cdp.connectPage(PORT, (t) => ['page', 'webview'].includes(t.type) && !isApp(t) && !t.url.startsWith('devtools')));
      try {
        let shown = false;
        for (let attempt = 1; attempt <= 3 && !shown; attempt += 1) {
          await page.cdp.evaluate(`location.href = ${JSON.stringify(url)}; true`).catch(() => {});
          shown = await waitFor(() => page.run(() => [...document.querySelectorAll('.vaultclip-save')].some((b) => b.getBoundingClientRect().width > 0)), { timeoutMs: 40000, intervalMs: 500, label: 'düğme' }).catch(() => false);
        }
        assert.ok(shown, `${site}: düğme çıkmadı (${await page.cdp.evaluate('document.title')})`);
        if (near) {
          const column = await page.run((s) => {
            const mine = [...document.querySelectorAll('.vaultclip-save')].find((b) => b.getBoundingClientRect().width > 0).getBoundingClientRect();
            const theirs = [...document.querySelectorAll(s)].find((b) => b.getBoundingClientRect().width > 0).getBoundingClientRect();
            return Math.abs(mine.x + mine.width / 2 - (theirs.x + theirs.width / 2));
          }, near);
          assert.ok(column < 6, `düğme sütunda ortalı değil: ${column}`);
        }
        // A real pointer: the button ignores clicks made by a page's own script. Pages still move while they load.
        await waitFor(
          async () => {
            const index = await page.run(() => [...document.querySelectorAll('.vaultclip-save')].findIndex((b) => b.getBoundingClientRect().width > 0));
            if (index < 0) return false;
            // Instagram invites visitors to sign up on top of the post; closed like a person would.
            const invited = await page.run(() => {
              const close = document.querySelector('[role=dialog] svg[aria-label="Close"], [role=dialog] svg[aria-label="Kapat"]')?.closest('[role=button], button');
              close?.click();
              return Boolean(close);
            });
            if (invited) return false;
            await page.click('.vaultclip-save', { index });
            await new Promise((r) => setTimeout(r, 700));
            return page.run(() => [...document.querySelectorAll('.vaultclip-save')].some((b) => ['busy', 'saved', 'problem'].includes(b.dataset.state)));
          },
          { timeoutMs: 30000, intervalMs: 500, label: `${site}: düğmeye basılabilmeli` }
        );
        const job = await waitFor(async () => (await cdp.evaluate('window.vaultclip.getJobs()')).find((j) => j.source === 'browse' && j.url.includes(url.split('/').filter(Boolean).pop()) && !['queued', 'fetching_info', 'downloading', 'organizing'].includes(j.status)), {
          timeoutMs: 180000,
          label: `${site} işi`
        });
        assert.equal(job.status, 'completed', job.errorDetail ?? job.error);
        await waitFor(() => page.run(() => [...document.querySelectorAll('.vaultclip-save')].some((b) => b.dataset.state === 'saved')), { label: 'düğme "kaydedildi"' });
      } finally {
        page.cdp.close();
      }
    });
  }

  test('ikinci kopya açılmaz, ilk pencere öne gelir', async () => {
    const second = launchApp({ userData: profile.userData });
    try {
      await waitFor(() => second.proc.exitCode !== null, { timeoutMs: 20000, label: 'ikinci kopyanın kapanması' });
      assert.equal(second.proc.exitCode, 0);
    } finally {
      if (second.proc.exitCode === null) await stopApp(second.proc);
    }
    assert.ok(await ui.count('.sidebar'));
  });
});

// The window is closed while the engine runs. Behind a proxy that never answers every run hangs, so there
// is always one to end; no request reaches a site.
describe('Kapanış', () => {
  let profile;
  let blackhole;
  let app;
  const held = new Set();
  const bin = () => path.join(profile.userData, 'bin');

  before(async () => {
    profile = makeTempProfile('kapanis');
    blackhole = net.createServer((socket) => {
      held.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => held.delete(socket));
    });
    await new Promise((resolve) => blackhole.listen(0, '127.0.0.1', resolve));
    // The engine, as the app would have put it there.
    const name = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux';
    const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${name}`);
    assert.ok(res.ok, `yt-dlp indirilemedi: ${res.status}`);
    fs.mkdirSync(bin(), { recursive: true });
    fs.writeFileSync(path.join(bin(), process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'), Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
  });
  after(async () => {
    if (app && app.proc.exitCode === null) await stopApp(app.proc);
    for (const p of ytDlpProcessesUnder(bin())) {
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
      else process.kill(p.pid, 'SIGKILL');
    }
    for (const socket of held) socket.destroy();
    await new Promise((resolve) => blackhole.close(resolve));
    cleanupProfile(profile);
  });

  test('indirme sürerken kapanınca motor da kapanır, link sonraki açılışta sürer', async () => {
    const proxy = `http://127.0.0.1:${blackhole.address().port}`;
    const env = { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, NO_PROXY: '' };
    app = launchApp({ userData: profile.userData, cdpPort: 39307, env });
    let cdp = await Cdp.connectPage(39307, isApp);
    await new Ui(cdp).wait('.sidebar', 30000);
    await cdp.evaluate(`window.vaultclip.enqueue({ url: '${YOUTUBE_URL}' })`);
    await waitFor(() => ytDlpProcessesUnder(bin()).length > 0, { timeoutMs: 150000, intervalMs: 500, label: 'çalışan yt-dlp' });
    const stopped = await stopApp(app.proc, { closeWindow: cdp });
    assert.equal(stopped.graceful, true, 'uygulama kendisi kapanmalı');
    await waitFor(() => ytDlpProcessesUnder(bin()).length === 0, { timeoutMs: 10000, label: 'geride yt-dlp kalmamalı' });
    app = launchApp({ userData: profile.userData, cdpPort: 39309, env });
    cdp = await Cdp.connectPage(39309, isApp);
    const jobs = await waitFor(async () => {
      const list = await cdp.evaluate('window.vaultclip?.getJobs()');
      return list?.length ? list : null;
    }, { label: 'bekleyen link' });
    assert.equal(jobs[0].url, YOUTUBE_URL);
    cdp.close();
  });
});

// VaultClip masaüstü uygulamasının gerçek ağ ve gerçek Electron süreciyle uçtan uca testleri.
// Motor kurulumu, köprü portu, indirme/klasörleme, kopya koruması, hata, oynatıcı, çerez ve tek kopya akışlarını doğrular.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  appDir,
  makeTempProfile,
  launchApp,
  stopApp,
  findBridge,
  waitFor,
  Cdp,
  probeMedia,
  typeAndSubmit,
  waitJob,
  EXTENSION_ORIGIN_HEADERS
} from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const { BRIDGE_PORTS } = require(path.join(appDir, 'dist-electron', 'electron', 'bridge.js'));

const X_URL = 'https://x.com/CAF_Online/status/1349365911120195585';
const TIKTOK_URL = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';
const IG_URL = 'https://www.instagram.com/reel/CDUMkliABpa/';
const X_NO_VIDEO_URL = 'https://x.com/SpaceX/status/1869152431226949856';
const IG_COOKIE_URL = 'https://www.instagram.com/reel/Chunk8-jurw/';

const ACTIVE_STATUSES = ['queued', 'fetching_info', 'downloading', 'organizing'];

async function fetchHealth(base) {
  const res = await fetch(`${base}/health`, { headers: EXTENSION_ORIGIN_HEADERS, signal: AbortSignal.timeout(3000) });
  if (!res.ok) throw new Error(`/health HTTP ${res.status}`);
  return res.json();
}

async function ensureDownloadTab(cdp) {
  await cdp.evaluate(`(() => {
    const btn = document.querySelectorAll('nav.nav-tabs button.tab-btn')[0];
    if (btn) btn.click();
    return Boolean(btn);
  })()`);
  await waitFor(
    () => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
    { timeoutMs: 5000, intervalMs: 150, label: 'indirme sekmesinin açılması' }
  );
}

async function ensureLibraryTab(cdp) {
  await cdp.evaluate(`(() => {
    const btn = document.querySelectorAll('nav.nav-tabs button.tab-btn')[1];
    if (btn) btn.click();
    return Boolean(btn);
  })()`);
}

async function assertDownloaded(cdp, profile, url, expectedDirs, label) {
  const job = await waitJob(cdp, url, { timeoutMs: 300000 });
  assert.equal(job.status, 'completed', `${label} işi tamamlanmadı: ${job.error || job.status}`);

  const library = await cdp.evaluate('window.vaultclip.getLibrary()');
  const item = library.find((x) => x && x.url === url);
  assert.ok(item, `${label} kaydı kütüphanede yok`);
  assert.ok(fs.existsSync(item.filePath), `${label} dosyası yok: ${item.filePath}`);
  const stats = fs.statSync(item.filePath);
  assert.ok(stats.size > 100 * 1024, `${label} dosyası 100 KB'den küçük: ${stats.size}`);

  const actualDir = path.dirname(item.filePath);
  assert.ok(
    expectedDirs.includes(actualDir),
    `${label} dosyası beklenmeyen klasörde: ${actualDir} (beklenen: ${expectedDirs.join(' | ')})`
  );

  const media = probeMedia(item.filePath);
  assert.equal(media.h264, true, `${label} dosyasında h264 video akışı yok:\n${media.raw}`);
  assert.equal(media.audio, true, `${label} dosyasında ses akışı yok:\n${media.raw}`);

  await waitFor(
    async () => {
      const text = await cdp.evaluate(`(() => {
        const list = document.querySelector('.job-list');
        return (list ? list.innerText : '') || (document.body ? document.body.innerText : '');
      })()`);
      return typeof text === 'string' && text.includes('completed');
    },
    { timeoutMs: 10000, intervalMs: 300, label: `${label} arayüzünde completed görünmesi` }
  );

  return { job, item };
}

describe('VaultClip uygulama uçtan uca', () => {
  let profile;
  let appProc;
  let cdp;
  let bridge;
  let health;
  let secondProc = null;

  before(async () => {
    profile = makeTempProfile('app');
    const launched = launchApp({ userData: profile.userData, cdpPort: 39301 });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      39301,
      (target) =>
        target.type === 'page' &&
        typeof target.url === 'string' &&
        target.url.includes('index.html')
    );
  });

  after(async () => {
    try {
      if (secondProc && secondProc.exitCode === null) await stopApp(secondProc);
    } catch {
      // yoksay
    }
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    try {
      if (appProc) await stopApp(appProc);
    } catch {
      // yoksay
    }
    if (profile) console.log(`Uygulama testi geçici profil dizini: ${profile.root}`);
  });

  test('1. Motor kendiliğinden kurulur', async () => {
    bridge = await findBridge(60000);
    health = await waitFor(
      async () => {
        try {
          const current = await fetchHealth(bridge.base);
          return current && current.app === 'VaultClip' && current.engineReady === true
            ? current
            : null;
        } catch {
          return null;
        }
      },
      { timeoutMs: 120000, intervalMs: 1000, label: 'engineReady=true' }
    );
    bridge.health = health;

    await waitFor(
      async () => {
        const text = await cdp.evaluate(`document.body ? document.body.innerText : ''`);
        return typeof text === 'string' && !text.includes('Engine Required');
      },
      { timeoutMs: 10000, intervalMs: 300, label: 'Engine Required uyarısının kaybolması' }
    );

    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    assert.ok(fs.existsSync(exePath), `yt-dlp.exe bulunamadı: ${exePath}`);
  });

  test('2. Köprü yedek portu', async () => {
    assert.ok(bridge, 'köprü bulunmalıydı');
    health = await fetchHealth(bridge.base);
    assert.equal(typeof health.port, 'number', `health.port sayı değil: ${health.port}`);
    assert.ok(
      BRIDGE_PORTS.includes(health.port),
      `health.port ${health.port} BRIDGE_PORTS içinde değil`
    );
    assert.equal(bridge.base, `http://127.0.0.1:${health.port}`);
    console.log(`Köprü aktif portu: ${health.port} (${bridge.base})`);
  });

  test('3. Arayüzden X indirme', async () => {
    await ensureDownloadTab(cdp);
    await typeAndSubmit(cdp, X_URL);
    const expectedDir = path.join(profile.downloadRoot, 'X-Twitter', '@CAF_Online', '2021-01');
    await assertDownloaded(cdp, profile, X_URL, [expectedDir], 'X');
  });

  test('4. Arayüzden TikTok indirme', async () => {
    await ensureDownloadTab(cdp);
    await typeAndSubmit(cdp, TIKTOK_URL);
    const expectedDir = path.join(profile.downloadRoot, 'TikTok', '@khaby.lame', '2023-07');
    await assertDownloaded(cdp, profile, TIKTOK_URL, [expectedDir], 'TikTok');
  });

  test('5. Arayüzden Instagram indirme', async () => {
    await ensureDownloadTab(cdp);
    await typeAndSubmit(cdp, IG_URL);
    const baseDir = path.join(profile.downloadRoot, 'Instagram', '@clippedinandfree');
    const expectedDirs = [path.join(baseDir, '2020-07'), path.join(baseDir, '2020-08')];
    await assertDownloaded(cdp, profile, IG_URL, expectedDirs, 'Instagram');
  });

  test('6. Kopya koruması', async () => {
    await ensureDownloadTab(cdp);
    const beforeLibrary = await cdp.evaluate('window.vaultclip.getLibrary()');
    const beforeCount = beforeLibrary.filter((x) => x && x.url === X_URL).length;
    assert.equal(beforeCount, 1, `X kaydı başlangıçta 1 olmalı, gelen: ${beforeCount}`);

    const beforeJobs = await cdp.evaluate('window.vaultclip.getJobs()');
    const beforeIds = new Set((beforeJobs || []).map((j) => j.id));

    await typeAndSubmit(cdp, X_URL);
    const duplicateJob = await waitFor(
      async () => {
        const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
        if (!Array.isArray(jobs)) return null;
        const fresh = jobs.find((j) => j && j.url === X_URL && !beforeIds.has(j.id));
        if (!fresh) return null;
        if (ACTIVE_STATUSES.includes(fresh.status)) return null;
        return fresh;
      },
      { timeoutMs: 60000, intervalMs: 250, label: 'yeni kopya işinin oluşması' }
    );
    assert.equal(duplicateJob.status, 'duplicate', `beklenen duplicate, gelen: ${duplicateJob.status}`);

    const afterLibrary = await cdp.evaluate('window.vaultclip.getLibrary()');
    const afterCount = afterLibrary.filter((x) => x && x.url === X_URL).length;
    assert.equal(afterCount, beforeCount, 'kütüphanedeki X kaydı sayısı değişmemeli');
  });

  test('7. Anlaşılır hata (videosuz X)', async () => {
    await ensureDownloadTab(cdp);
    await typeAndSubmit(cdp, X_NO_VIDEO_URL);
    const job = await waitJob(cdp, X_NO_VIDEO_URL, { timeoutMs: 300000 });
    assert.equal(job.status, 'failed', `beklenen failed, gelen: ${job.status}`);
    assert.ok(
      typeof job.error === 'string' && job.error.includes('Bu gönderide video yok'),
      `hata metni beklenen ifadeyi içermiyor: ${job.error}`
    );

    await waitFor(
      async () => {
        const text = await cdp.evaluate(`(() => {
          const list = document.querySelector('.job-list');
          return (list ? list.innerText : '') || (document.body ? document.body.innerText : '');
        })()`);
        return typeof text === 'string' && text.includes('Bu gönderide video yok');
      },
      { timeoutMs: 10000, intervalMs: 300, label: 'arayüzde anlaşılır hata metni' }
    );
  });

  test('8. Kütüphane oynatıcısı', async () => {
    await ensureLibraryTab(cdp);
    await waitFor(
      () =>
        cdp.evaluate(
          `Boolean(document.querySelector('.library-grid .lib-card .lib-thumb-wrap'))`
        ),
      { timeoutMs: 10000, intervalMs: 300, label: 'kütüphane kartının görünmesi' }
    );
    await cdp.evaluate(`(() => {
      const thumb = document.querySelector('.library-grid .lib-card .lib-thumb-wrap');
      if (!thumb) throw new Error('İlk kütüphane kartı bulunamadı');
      thumb.click();
      return true;
    })()`);

    const mediaUrl = await waitFor(
      async () => {
        const value = await cdp.evaluate(`(() => {
          const el = document.querySelector('.modal-box video, .modal-box audio');
          if (!el) return '';
          return el.getAttribute('src') || el.src || '';
        })()`);
        return typeof value === 'string' && value.length > 0 ? value : null;
      },
      { timeoutMs: 10000, intervalMs: 300, label: 'oynatıcı medya kaynağı' }
    );

    assert.ok(health && typeof health.port === 'number', 'köprü portu bilinmiyor');
    const prefix = `http://127.0.0.1:${health.port}/media?id=`;
    assert.ok(
      mediaUrl.startsWith(prefix),
      `oynatıcı src beklenen önekle başlamıyor: ${mediaUrl} (beklenen: ${prefix})`
    );

    const mediaRes = await fetch(mediaUrl, {
      headers: { Range: 'bytes=0-1023' },
      signal: AbortSignal.timeout(15000)
    });
    assert.ok(
      mediaRes.status === 200 || mediaRes.status === 206,
      `medya yanıtı beklenmeyen durumda: ${mediaRes.status}`
    );
    const contentType = mediaRes.headers.get('content-type') || '';
    assert.ok(
      contentType.startsWith('video/'),
      `medya content-type değeri video/ ile başlamıyor: ${contentType}`
    );
    await mediaRes.arrayBuffer();

    await cdp.evaluate(`(() => {
      const btn = document.querySelector('.modal-box .section-header button.btn');
      if (btn) btn.click();
      return true;
    })()`);
  });

  test('9. Çerez dosyası tesisatı', async () => {
    const cookiesPath = path.join(profile.root, 'cookies.txt');
    fs.writeFileSync(
      cookiesPath,
      '# Netscape HTTP Cookie File\n.example.com\tTRUE\t/\tFALSE\t2147483647\tvc_test\t1\n',
      'utf-8'
    );
    await cdp.evaluate(
      `(async () => { await window.vaultclip.updateSettings({ cookiesFilePath: ${JSON.stringify(cookiesPath)} }); return true; })()`
    );

    try {
      await ensureDownloadTab(cdp);
      await typeAndSubmit(cdp, IG_COOKIE_URL);
      const job = await waitJob(cdp, IG_COOKIE_URL, { timeoutMs: 300000 });
      assert.equal(
        job.status,
        'completed',
        `çerezli Instagram indirmesi tamamlanmadı: ${job.error || job.status}`
      );
      const library = await cdp.evaluate('window.vaultclip.getLibrary()');
      const item = library.find((x) => x && x.url === IG_COOKIE_URL);
      assert.ok(item, 'çerezli Instagram kaydı kütüphanede yok');
      assert.ok(fs.existsSync(item.filePath), `çerezli Instagram dosyası yok: ${item.filePath}`);
    } finally {
      await cdp.evaluate(
        `(async () => { await window.vaultclip.updateSettings({ cookiesFilePath: '' }); return true; })()`
      );
    }
  });

  test('10. Tek kopya', async () => {
    const launched = launchApp({ userData: profile.userData });
    secondProc = launched.proc;
    const exited = await new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => finish(false), 20000);
      secondProc.once('exit', () => finish(true));
      secondProc.once('error', () => finish(false));
      if (secondProc.exitCode !== null) finish(true);
    });

    if (!exited) {
      await stopApp(secondProc);
      throw new Error(
        `İkinci kopya 20 sn içinde kendiliğinden çıkmadı. Loglar: ${launched.logs.join('')}`
      );
    }

    const current = await fetchHealth(bridge.base);
    assert.equal(current.ok, true, 'ilk uygulamanın /health ok değeri true olmalı');
    assert.equal(current.app, 'VaultClip');
  });
});

describe('Eski motorla ilk açılış', () => {
  let profile;
  let appProc;
  let cdp;

  before(async () => {
    profile = makeTempProfile('oldengine');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch(
      'https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/yt-dlp.exe',
      { redirect: 'follow' }
    );
    if (!res.ok) {
      throw new Error(`yt-dlp 2026.12.06 indirilemedi: ${res.status} ${res.statusText}`);
    }
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));

    const launched = launchApp({ userData: profile.userData, cdpPort: 39303 });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      39303,
      (target) =>
        target.type === 'page' &&
        typeof target.url === 'string' &&
        target.url.includes('index.html')
    );
  });

  after(async () => {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    try {
      if (appProc) await stopApp(appProc);
    } catch {
      // yoksay
    }
    if (profile) console.log(`Eski motor testi geçici profil dizini: ${profile.root}`);
  });

  test('Motor güncellenirken ilk TikTok indirmesi bilgiyi kaybetmez', async () => {
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
      { timeoutMs: 15000, intervalMs: 100, label: 'indirme arayüzünün hazır olması' }
    );
    await typeAndSubmit(cdp, TIKTOK_URL);
    const job = await waitJob(cdp, TIKTOK_URL, { timeoutMs: 300000 });
    assert.equal(job.status, 'completed', `iş tamamlanmadı: ${job.error || job.status}`);

    const library = await cdp.evaluate('window.vaultclip.getLibrary()');
    const item = library.find((x) => x && x.url === TIKTOK_URL);
    assert.ok(item, 'TikTok kaydı kütüphanede yok');
    const expectedDir = path.join(profile.downloadRoot, 'TikTok', '@khaby.lame', '2023-07');
    assert.equal(
      path.dirname(item.filePath),
      expectedDir,
      `dosya beklenmeyen klasörde: ${item.filePath}`
    );
    assert.ok(fs.existsSync(item.filePath), `dosya yok: ${item.filePath}`);
    assert.equal(
      item.creatorHandle,
      '@khaby.lame',
      `creatorHandle beklenen değil: ${item.creatorHandle}`
    );
  });
});

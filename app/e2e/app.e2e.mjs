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
      const visible = await cdp.evaluate(
        `Boolean(document.querySelector('.job-row[data-status="completed"]'))`
      );
      return visible === true;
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
        const preparing = await cdp.evaluate(`(() => {
          const text = document.body ? document.body.innerText : '';
          return Boolean(document.querySelector('.banner:not(.banner-warn)')) || text.includes('İndirme motoru hazırlanıyor');
        })()`);
        return preparing !== true;
      },
      { timeoutMs: 10000, intervalMs: 300, label: 'motor hazırlanıyor bandının kaybolması' }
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

  test('11. Hatalı link satır içi uyarı verir, iş açmaz', async () => {
    await ensureDownloadTab(cdp);

    const waitInputError = (expected) =>
      waitFor(
        async () => {
          const text = await cdp.evaluate(
            `(() => { const el = document.querySelector('.input-error'); return el ? el.innerText : ''; })()`
          );
          return typeof text === 'string' && text.includes(expected);
        },
        { timeoutMs: 5000, intervalMs: 100, label: `satır içi uyarı "${expected}"` }
      );

    await typeAndSubmit(cdp, 'https://example.com/foo');
    await waitInputError('desteklenmiyor');
    const unsupportedError = await cdp.evaluate(
      `(() => { const el = document.querySelector('.input-error'); return el ? el.innerText : ''; })()`
    );
    assert.ok(
      unsupportedError.includes('desteklenmiyor') && unsupportedError.includes('example.com'),
      `desteklenmeyen site uyarısı beklenen metni içermiyor: ${unsupportedError}`
    );
    const jobsAfterUnsupported = await cdp.evaluate('window.vaultclip.getJobs()');
    assert.equal(
      (jobsAfterUnsupported || []).filter((j) => j && j.url === 'https://example.com/foo').length,
      0,
      'desteklenmeyen link için iş açılmamalı'
    );

    await typeAndSubmit(cdp, 'https://x.com/naval');
    await waitInputError('videoya gitmiyor');

    await typeAndSubmit(cdp, 'merhaba dünya');
    await waitInputError('link değil');

    await typeAndSubmit(cdp, 'x.com/CAF_Online/status/1349365911120195585');
    await waitFor(
      () => cdp.evaluate(`!document.querySelector('.input-error')`),
      { timeoutMs: 5000, intervalMs: 100, label: 'satır içi uyarının kalkması' }
    );
    const job = await waitJob(cdp, X_URL, { timeoutMs: 300000 });
    assert.ok(
      job.status === 'duplicate' || job.status === 'completed',
      `şemasız link işi duplicate ya da completed olmalı, gelen: ${job.status}`
    );
  });

  test('12. Tamamlanan satır dosyanın yerini ve düğmelerini gösterir', async () => {
    await ensureDownloadTab(cdp);
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('.job-row[data-status="completed"]'))`),
      { timeoutMs: 10000, intervalMs: 200, label: 'tamamlanan iş satırı' }
    );
    const rows = await cdp.evaluate(`(() => Array.from(document.querySelectorAll('.job-row[data-status="completed"]')).map((row) => {
      const pathEl = row.querySelector('.job-path');
      return {
        path: pathEl ? (pathEl.innerText || '').trim() : '',
        buttons: Array.from(row.querySelectorAll('button')).map((b) => (b.innerText || '').trim())
      };
    }))()`);
    assert.ok(Array.isArray(rows) && rows.length > 0, 'en az bir tamamlanan iş satırı olmalı');
    const validRow = rows.find(
      (row) =>
        typeof row.path === 'string' &&
        row.path.includes(' › ') &&
        ['TikTok', 'X-Twitter', 'Instagram'].some((name) => row.path.includes(name)) &&
        row.buttons.includes('Oynat') &&
        row.buttons.includes('Klasörde göster')
    );
    assert.ok(
      validRow,
      `beklenen yol ve düğmelere sahip tamamlanan satır yok: ${JSON.stringify(rows)}`
    );
  });

  test('13. Hata satırı anlaşılır, Tekrar dene çalışır', async () => {
    await ensureDownloadTab(cdp);
    const rowInfo = await waitFor(
      async () => {
        const info = await cdp.evaluate(`(() => {
          const rows = Array.from(document.querySelectorAll('.job-row[data-status="failed"]'));
          const row = rows.find((r) => {
            const el = r.querySelector('.job-error');
            return Boolean(el && (el.innerText || '').includes('Bu gönderide video yok'));
          });
          if (!row) return null;
          const errorEl = row.querySelector('.job-error');
          const detail = row.querySelector('.job-detail');
          const summary = detail ? detail.querySelector('summary') : null;
          return {
            errorText: errorEl ? (errorEl.innerText || '').trim() : '',
            hasDetail: Boolean(detail),
            summaryText: summary ? (summary.innerText || '').trim() : '',
            buttons: Array.from(row.querySelectorAll('button')).map((b) => (b.innerText || '').trim())
          };
        })()`);
        return info || null;
      },
      { timeoutMs: 10000, intervalMs: 200, label: 'anlaşılır hata satırı' }
    );
    assert.ok(!rowInfo.errorText.includes('['), `hata metni [ içermemeli: ${rowInfo.errorText}`);
    assert.equal(rowInfo.hasDetail, true, 'hata satırında .job-detail olmalı');
    assert.equal(
      rowInfo.summaryText,
      'Ayrıntı',
      `job-detail summary metni beklenen değil: ${rowInfo.summaryText}`
    );
    assert.ok(
      rowInfo.buttons.some((b) => b.startsWith('Tekrar dene')),
      `Tekrar dene düğmesi yok: ${JSON.stringify(rowInfo.buttons)}`
    );

    const beforeJobs = await cdp.evaluate('window.vaultclip.getJobs()');
    const beforeMatches = (beforeJobs || []).filter((j) => j && j.url === X_NO_VIDEO_URL);
    assert.equal(
      beforeMatches.length,
      1,
      `yeniden denemeden önce tek hatalı iş olmalı, gelen: ${beforeMatches.length}`
    );
    const oldJobId = beforeMatches[0].id;

    const clicked = await cdp.evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('.job-row[data-status="failed"]'));
      const row = rows.find((r) => {
        const el = r.querySelector('.job-error');
        return Boolean(el && (el.innerText || '').includes('Bu gönderide video yok'));
      });
      if (!row) return false;
      const btn = Array.from(row.querySelectorAll('button')).find((b) => (b.innerText || '').trim().startsWith('Tekrar dene'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    assert.equal(clicked, true, 'Tekrar dene düğmesine tıklanamadı');

    const fresh = await waitFor(
      async () => {
        const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
        const matches = (jobs || []).filter((j) => j && j.url === X_NO_VIDEO_URL);
        if (matches.length !== 1) return null;
        if (matches[0].id === oldJobId) return null;
        return matches[0];
      },
      { timeoutMs: 15000, intervalMs: 200, label: 'eski işin silinip yeni işin açılması' }
    );
    assert.ok(fresh && fresh.id !== oldJobId, 'yeni iş kaydı bulunamadı');

    const retried = await waitJob(cdp, X_NO_VIDEO_URL, { timeoutMs: 300000 });
    assert.equal(retried.status, 'failed', `yeniden denenen iş failed olmalı, gelen: ${retried.status}`);
    assert.ok(
      typeof retried.error === 'string' && retried.error.includes('Bu gönderide video yok'),
      `yeniden denenen iş hatası beklenen metni içermiyor: ${retried.error}`
    );
    assert.notEqual(retried.id, oldJobId, 'yeni iş kimliği eski işten farklı olmalı');
    const afterJobs = await cdp.evaluate('window.vaultclip.getJobs()');
    assert.equal(
      (afterJobs || []).filter((j) => j && j.url === X_NO_VIDEO_URL).length,
      1,
      'yeniden deneme sonrası aynı url ile tek iş olmalı'
    );
  });

  test('14. Silme onay ister', async () => {
    await ensureLibraryTab(cdp);
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('.lib-card'))`),
      { timeoutMs: 10000, intervalMs: 200, label: 'kütüphane kartı' }
    );
    const beforeLibrary = await cdp.evaluate('window.vaultclip.getLibrary()');
    assert.ok(
      Array.isArray(beforeLibrary) && beforeLibrary.length > 0,
      'silme denemesi öncesi kütüphanede kayıt olmalı'
    );
    const firstItem = beforeLibrary[0];

    await cdp.evaluate(`(() => {
      window.__vaultclipOrigConfirm = window.confirm;
      window.confirm = () => false;
      const btn = document.querySelector('.lib-card .btn-danger');
      if (!btn) throw new Error('.lib-card .btn-danger bulunamadı');
      btn.click();
      return true;
    })()`);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const afterLibrary = await cdp.evaluate('window.vaultclip.getLibrary()');
      assert.equal(
        afterLibrary.length,
        beforeLibrary.length,
        'onay reddedilince kütüphanedeki kayıt sayısı değişmemeli'
      );
      assert.ok(
        fs.existsSync(firstItem.filePath),
        `dosya diskte durmalı: ${firstItem.filePath}`
      );
    } finally {
      await cdp
        .evaluate(`(() => {
          if (window.__vaultclipOrigConfirm) window.confirm = window.__vaultclipOrigConfirm;
          delete window.__vaultclipOrigConfirm;
          return true;
        })()`)
        .catch(() => {});
    }
  });

  test('15. İnternet yokken anlaşılır hata ve Tekrar dene düğmesi', async () => {
    const offlineProfile = makeTempProfile('offline');
    const sourceBin = path.join(profile.userData, 'bin');
    const targetBin = path.join(offlineProfile.userData, 'bin');
    if (!fs.existsSync(sourceBin)) {
      throw new Error(`Kaynak motor klasörü bulunamadı: ${sourceBin}`);
    }
    fs.mkdirSync(targetBin, { recursive: true });
    fs.cpSync(sourceBin, targetBin, { recursive: true });

    const launched = launchApp({
      userData: offlineProfile.userData,
      cdpPort: 39302,
      env: {
        HTTPS_PROXY: 'http://127.0.0.1:9',
        HTTP_PROXY: 'http://127.0.0.1:9',
        ALL_PROXY: 'http://127.0.0.1:9'
      }
    });
    const offlineProc = launched.proc;
    let offlineCdp = null;

    try {
      offlineCdp = await Cdp.connectPage(
        39302,
        (target) =>
          target.type === 'page' &&
          typeof target.url === 'string' &&
          target.url.includes('index.html')
      );
      await waitFor(
        () => offlineCdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
        { timeoutMs: 30000, intervalMs: 250, label: 'çevrimdışı profilde arayüzün açılması' }
      );
      await ensureDownloadTab(offlineCdp);
      await typeAndSubmit(offlineCdp, TIKTOK_URL);
      const job = await waitJob(offlineCdp, TIKTOK_URL, { timeoutMs: 120000 });
      assert.equal(job.status, 'failed', `beklenen failed, gelen: ${job.status} (${job.error || ''})`);
      assert.ok(
        typeof job.error === 'string' && job.error.includes('İnternete bağlanılamadı'),
        `hata metni "İnternete bağlanılamadı" içermeli: ${job.error}`
      );
      assert.ok(
        typeof job.error === 'string' && !job.error.includes('['),
        `hata metni [ içermemeli: ${job.error}`
      );

      await waitFor(
        () =>
          offlineCdp.evaluate(`(() => {
            const rows = Array.from(document.querySelectorAll('.job-row[data-status="failed"]'));
            return rows.some((row) =>
              Array.from(row.querySelectorAll('button')).some((b) =>
                (b.innerText || '').trim().startsWith('Tekrar dene')
              )
            );
          })()`),
        { timeoutMs: 10000, intervalMs: 200, label: 'çevrimdışı hata satırında Tekrar dene düğmesi' }
      );

      await offlineCdp.send('Network.enable');
      await offlineCdp.send('Network.emulateNetworkConditions', {
        offline: true,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput: -1
      });
      await waitFor(
        () => offlineCdp.evaluate(`Boolean(document.querySelector('.banner.banner-warn'))`),
        { timeoutMs: 5000, intervalMs: 100, label: 'çevrimdışı uyarı bandı' }
      );
    } finally {
      try {
        if (offlineCdp) offlineCdp.close();
      } catch {
        // yoksay
      }
      try {
        await stopApp(offlineProc);
      } catch {
        // yoksay
      }
    }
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

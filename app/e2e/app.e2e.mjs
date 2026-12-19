// VaultClip masaüstü uygulamasının gerçek ağ ve gerçek Electron süreciyle uçtan uca testleri.
// Motor kurulumu, köprü portu, indirme/klasörleme, kopya koruması, hata, oynatıcı, çerez ve tek kopya akışlarını doğrular.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  appDir,
  makeTempProfile,
  cleanupProfile,
  sweepStaleRoots,
  tempSnapshot,
  assertNoTempGrowth,
  launchApp,
  stopApp,
  findBridge,
  waitFor,
  Cdp,
  probeMedia,
  typeAndSubmit,
  waitJob,
  ytDlpProcessesUnder,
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

  let tempBefore;
  let appLogs = null;

  before(async () => {
    sweepStaleRoots();
    tempBefore = tempSnapshot();
    profile = makeTempProfile('app');
    const launched = launchApp({ userData: profile.userData, cdpPort: 39301 });
    appProc = launched.proc;
    appLogs = launched.logs;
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
    // Timing-sensitive UI tests can suffer from GPU process restarts on machines without a desktop
    // session; print them so a failure can be placed.
    const gpu = (appLogs || []).join('').split('\n').filter((l) => /GPU process exited|WaitForGetOffsetInRange/.test(l));
    if (gpu.length) console.log(`Uygulama GPU günlüğü (${gpu.length} satır):\n${gpu.join('\n')}`);
    // VC-051: nothing of this run may stay in %TEMP%, also when a test failed.
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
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

  // The real cookie download runs in its own suite with the path already saved ("Çerez dosyası" below):
  // the window may only set paths that came from the app's own file dialogs (D-030).
  test('9. Pencere iletişim kutusundan gelmeyen yolu ayarlayamaz (çerez dosyası, indirme klasörü, kütüphane yolu)', async () => {
    const cookiesPath = path.join(profile.root, 'cookies.txt');
    fs.writeFileSync(cookiesPath, '# Netscape HTTP Cookie File\n.example.com\tTRUE\t/\tFALSE\t2147483647\tvc_test\t1\n', 'utf-8');
    const result = await cdp.evaluate(`(async () => {
      const before = await window.vaultclip.getSettings();
      const after = await window.vaultclip.updateSettings({
        cookiesFilePath: ${JSON.stringify(cookiesPath)},
        downloadRoot: 'C:\\\\',
        bridgePort: 1
      });
      const lib = await window.vaultclip.getLibrary();
      let libPath = null;
      if (lib.length > 0) {
        const updated = await window.vaultclip.updateLibraryItem(lib[0].id, { filePath: 'C:\\\\Windows\\\\notepad.exe' });
        libPath = { before: lib[0].filePath, after: updated && updated.filePath };
      }
      return { before, after, libPath };
    })()`);
    assert.equal(result.after.cookiesFilePath, result.before.cookiesFilePath, 'çerez dosyası yolu iletişim kutusu olmadan değişmemeli');
    assert.equal(result.after.downloadRoot, result.before.downloadRoot, 'indirme klasörü iletişim kutusu olmadan değişmemeli');
    assert.equal(result.after.bridgePort, result.before.bridgePort, 'köprü portu pencereden değişmemeli');
    assert.ok(result.libPath, 'kütüphanede en az bir kayıt olmalı (testler 3-5)');
    assert.equal(result.libPath.after, result.libPath.before, 'kütüphane kaydının dosya yolu pencereden değişmemeli');
  });

  const isPortable = /Portable-[^\\/]*\.exe$/i.test(process.env.VAULTCLIP_EXE || '');
  // The Portable exe unpacks the whole app (~250 MB) on every launch before the app starts and hands
  // over to the running instance (measured 33-38 s on the dev machine, the same as 1.2.1), so it gets
  // longer. Up to 1.2.1 this second launch never exited (VC-054).
  const secondExitMs = isPortable ? 120000 : 20000;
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
      const timer = setTimeout(() => finish(false), secondExitMs);
      secondProc.once('exit', () => finish(true));
      secondProc.once('error', () => finish(false));
      if (secondProc.exitCode !== null) finish(true);
    });
    // A launch that hands over quits normally (exit code 0, also through the Portable stub).
    if (exited) assert.equal(secondProc.exitCode, 0, `ikinci kopyanın çıkış kodu: ${secondProc.exitCode}`);

    if (!exited) {
      await stopApp(secondProc);
      throw new Error(
        `İkinci kopya ${secondExitMs / 1000} sn içinde kendiliğinden çıkmadı. Loglar: ${launched.logs.join('')}`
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

  test('14. Silme basılı tutma ister (fare ve klavye)', async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await ensureLibraryTab(cdp);
    await waitFor(
      () => cdp.evaluate(`document.querySelectorAll('.lib-card .hold-btn').length >= 2`),
      { timeoutMs: 10000, intervalMs: 200, label: 'kütüphanede en az iki silme düğmesi' }
    );
    const beforeLibrary = await cdp.evaluate('window.vaultclip.getLibrary()');
    assert.ok(Array.isArray(beforeLibrary) && beforeLibrary.length >= 2, 'kütüphanede en az iki kayıt olmalı');

    const center = await cdp.evaluate(`(() => {
      const b = document.querySelector('.lib-card .hold-btn');
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    const mouse = (type) =>
      cdp.send('Input.dispatchMouseEvent', { type, x: center.x, y: center.y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: center.x, y: center.y });

    // Kısa tıklama silmez, ipucu gösterir.
    await mouse('mousePressed');
    await sleep(150);
    await mouse('mouseReleased');
    await waitFor(
      () => cdp.evaluate(`(document.querySelector('.hold-hint') || {}).textContent === 'Silmek için basılı tut'`),
      { timeoutMs: 2000, intervalMs: 50, label: 'basılı tut ipucu' }
    );
    await sleep(1200);
    const afterShort = await cdp.evaluate('window.vaultclip.getLibrary()');
    assert.equal(afterShort.length, beforeLibrary.length, 'kısa tıklama kaydı silmemeli');
    for (const item of beforeLibrary) {
      assert.ok(fs.existsSync(item.filePath), `kısa tıklamadan sonra dosya durmalı: ${item.filePath}`);
    }

    // Fareyle basılı tutunca dolum görünür, süre dolunca kayıt ve dosya silinir.
    await mouse('mousePressed');
    await sleep(300);
    const holding = await cdp.evaluate(`Boolean(document.querySelector('.hold-btn.is-holding'))`);
    assert.equal(holding, true, 'basılı tutarken düğme is-holding olmalı');
    await sleep(900);
    await mouse('mouseReleased');
    const afterMouse = await waitFor(
      async () => {
        const lib = await cdp.evaluate('window.vaultclip.getLibrary()');
        return lib.length === beforeLibrary.length - 1 ? lib : null;
      },
      { timeoutMs: 5000, intervalMs: 100, label: 'fareyle basılı tutunca silinme' }
    );
    const removedByMouse = beforeLibrary.find((x) => !afterMouse.some((y) => y.id === x.id));
    assert.ok(removedByMouse, 'silinen kayıt bulunamadı');
    assert.ok(!fs.existsSync(removedByMouse.filePath), `dosya diskten silinmeli: ${removedByMouse.filePath}`);

    // Klavye: odak + Enter basılı tutma da siler.
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('.lib-card .hold-btn'))`),
      { timeoutMs: 5000, intervalMs: 100, label: 'kalan silme düğmesi' }
    );
    await cdp.evaluate(`(() => { document.querySelector('.lib-card .hold-btn').focus(); return true; })()`);
    const key = (type) =>
      cdp.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await key('keyDown');
    await sleep(1200);
    await key('keyUp');
    await waitFor(
      async () => (await cdp.evaluate('window.vaultclip.getLibrary()')).length === afterMouse.length - 1,
      { timeoutMs: 5000, intervalMs: 100, label: 'klavyeyle basılı tutunca silinme' }
    );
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
      cleanupProfile(offlineProfile);
    }
  });

  test('16. İndir düğmesi ilerleme ve sonuç gösterir', async () => {
    await ensureDownloadTab(cdp);
    const state = () =>
      cdp.evaluate(`(() => {
        const b = document.querySelector('form.paste-box button[type=submit]');
        return b ? { state: b.dataset.state, text: (b.innerText || '').trim() } : null;
      })()`);

    await typeAndSubmit(cdp, 'https://example.com/video');
    const failed = await waitFor(
      async () => {
        const s = await state();
        return s && s.state === 'error' ? s : null;
      },
      { timeoutMs: 3000, intervalMs: 40, label: 'düğmenin Eklenemedi durumu' }
    );
    assert.equal(failed.text, 'Eklenemedi');
    await waitFor(async () => (await state()).state === 'idle', {
      timeoutMs: 4000,
      intervalMs: 100,
      label: 'düğmenin İndir durumuna dönmesi'
    });

    await typeAndSubmit(cdp, X_URL);
    const done = await waitFor(
      async () => {
        const s = await state();
        return s && s.state === 'done' ? s : null;
      },
      { timeoutMs: 3000, intervalMs: 40, label: 'düğmenin Eklendi durumu' }
    );
    assert.equal(done.text, 'Eklendi');
    const back = await waitFor(
      async () => {
        const s = await state();
        return s && s.state === 'idle' ? s : null;
      },
      { timeoutMs: 4000, intervalMs: 100, label: 'düğmenin İndir durumuna dönmesi' }
    );
    assert.equal(back.text, 'İndir');
  });

  test('17. Sekme göstergesi kayar, pano anahtarı, azaltılmış hareket', async () => {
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
      await cdp.evaluate(`(() => { document.querySelectorAll('nav.nav-tabs button.tab-btn')[${index}].click(); return true; })()`);
      await waitFor(indicatorOnActive, { timeoutMs: 2000, intervalMs: 50, label: `gösterge sekme ${index} altında` });
    }

    const checked = () =>
      cdp.evaluate(`(document.querySelector('button.toggle-pill[role=switch]') || {}).getAttribute?.('aria-checked') ?? null`);
    const initial = await checked();
    assert.ok(initial === 'true' || initial === 'false', `pano anahtarında aria-checked yok: ${initial}`);
    const flip = async (expected) => {
      await cdp.evaluate(`(() => { document.querySelector('button.toggle-pill[role=switch]').click(); return true; })()`);
      await waitFor(async () => (await checked()) === expected, {
        timeoutMs: 3000,
        intervalMs: 50,
        label: `pano anahtarı ${expected}`
      });
    };
    await flip(initial === 'true' ? 'false' : 'true');
    const animated = await cdp.evaluate(`Boolean(document.querySelector('.mini-knob.animate'))`);
    assert.equal(animated, true, 'tıklamadan sonra düğme topu canlanmalı');
    await flip(initial);

    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      const reduced = await cdp.evaluate(`(() => ({
        knob: getComputedStyle(document.querySelector('.mini-knob')).animationName,
        indicator: getComputedStyle(document.querySelector('.tab-indicator')).transitionDuration
      }))()`);
      assert.equal(reduced.knob, 'none', `azaltılmış harekette top canlanmamalı: ${reduced.knob}`);
      assert.equal(reduced.indicator, '0s', `azaltılmış harekette gösterge kaymamalı: ${reduced.indicator}`);
    } finally {
      await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    }
  });

  test('18. Pano takibi kopyalanan linki kuyruğa alır (Electron 45 eşzamansız pano)', async () => {
    const setClipboard = (text) => {
      const r = spawnSync('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -Value $env:VC_CLIP'], {
        env: { ...process.env, VC_CLIP: text },
        windowsHide: true
      });
      assert.equal(r.status, 0, `Set-Clipboard başarısız: ${r.stderr}`);
    };
    const before = new Set(((await cdp.evaluate('window.vaultclip.getJobs()')) || []).map((j) => j.id));
    setClipboard('pano testi: link değil');
    await cdp.evaluate(`window.vaultclip.updateSettings({ autoWatchClipboard: true })`);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setClipboard(X_URL);
      const job = await waitFor(
        async () => {
          const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
          return (jobs || []).find((j) => j && !before.has(j.id) && j.source === 'clipboard' && j.url === X_URL) || null;
        },
        { timeoutMs: 15000, intervalMs: 250, label: 'panodan gelen iş' }
      );
      assert.ok(job, 'pano işi oluşmalı');
    } finally {
      await cdp.evaluate(`window.vaultclip.updateSettings({ autoWatchClipboard: false })`);
      setClipboard(' ');
    }
  });

  // Windows login entry (HKCU\...\Run). The Portable used to register its unpacked copy in %TEMP%,
  // which is deleted when the app closes, so nothing started at login (D-031).
  test('19. Bilgisayar açılışında başlat: giriş kaydı gerçek bir exe gösterir, kapatınca silinir', async (t) => {
    if (process.platform !== 'win32') {
      t.skip('yalnız Windows');
      return;
    }
    const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    // .NET registry API through PowerShell: Unicode-safe (JSON as UTF-8) and a failed read throws.
    const ps = (script, env = {}) => {
      const res = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; ${script}`],
        { encoding: 'utf-8', windowsHide: true, env: { ...process.env, ...env } }
      );
      if (res.status !== 0) throw new Error(`PowerShell kayıt komutu başarısız (${res.status}): ${res.stderr}`);
      return res.stdout;
    };
    const readRun = () => {
      const out = ps(
        `$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${RUN}'); $o=@{}; if ($k) { foreach ($n in $k.GetValueNames()) { $o[$n]=[string]$k.GetValue($n) } }; ConvertTo-Json -Compress -InputObject $o`
      );
      return new Map(Object.entries(JSON.parse(out.trim() || '{}')));
    };
    // The value name goes in as data (an env var), never into the PowerShell source.
    const deleteValue = (name) =>
      ps(`$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('${RUN}', $true); $k.DeleteValue($env:VC_RUN_NAME, $false)`, {
        VC_RUN_NAME: name
      });

    // The exe Electron registers: the Portable stub itself, else the running exe.
    const expectedExe = path.resolve(process.env.VAULTCLIP_EXE || require('electron'));
    const exeOf = (data) => path.resolve((data.match(/^"([^"]+)"/) || [null, data.split(' ')[0]])[1]);
    const isExpected = (data) => exeOf(data).toLowerCase() === expectedExe.toLowerCase();
    // Only used to refuse to run: any entry that could belong to a VaultClip or Electron copy.
    const isOurs = (name, data) =>
      /vaultclip|^electron\.app\./i.test(name) || /vaultclip/i.test(data) || data.toLowerCase().includes(expectedExe.toLowerCase());
    const before = readRun();
    const existing = [...before].filter(([name, data]) => isOurs(name, data));
    if (existing.length > 0) {
      // A real VaultClip install may own this entry (same AppUserModelId): never overwrite or delete it.
      t.skip(`zaten bir VaultClip/Electron Run kaydı var, dokunulmadı: ${existing.map(([n]) => n).join(', ')}`);
      return;
    }
    let created = null;
    try {
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: true })`);
      const entry = await waitFor(
        () => {
          // Ownership: a new value whose exe is exactly the one this app registers.
          const hit = [...readRun()].find(([name, data]) => !before.has(name) && isExpected(data));
          return hit || null;
        },
        { timeoutMs: 5000, intervalMs: 200, label: 'Run kaydı' }
      );
      created = entry[0];
      const data = entry[1];
      const exe = exeOf(data);
      assert.ok(fs.existsSync(exe), `Run kaydındaki exe yok: ${data}`);
      const relToTemp = path.relative(path.resolve(os.tmpdir()).toLowerCase(), exe.toLowerCase());
      assert.ok(
        relToTemp === '..' || relToTemp.startsWith(`..${path.sep}`) || path.isAbsolute(relToTemp),
        `Run kaydı %TEMP% içini gösteriyor: ${data}`
      );
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: false })`);
      await waitFor(() => !readRun().has(created), { timeoutMs: 5000, intervalMs: 200, label: 'Run kaydının silinmesi' });
    } finally {
      await cdp.evaluate(`window.vaultclip.updateSettings({ launchAtStartup: false })`).catch(() => {});
      // Only the value this test created, and only when it is still there.
      const now = created ? readRun().get(created) : undefined;
      if (now !== undefined && isExpected(now)) {
        deleteValue(created);
        assert.ok(!readRun().has(created), `test kendi Run kaydını silemedi: ${created}`);
      }
    }
  });
});

describe('Çerez dosyası (kayıtlı ayar)', () => {
  let profile;
  let appProc;
  let cdp;
  let tempBefore;
  let cookiesPath;

  before(async () => {
    tempBefore = tempSnapshot();
    profile = makeTempProfile('cookies', (root) => {
      cookiesPath = path.join(root, 'cookies.txt');
      fs.writeFileSync(cookiesPath, '# Netscape HTTP Cookie File\n.example.com\tTRUE\t/\tFALSE\t2147483647\tvc_test\t1\n', 'utf-8');
      return { cookiesFilePath: cookiesPath };
    });
    const launched = launchApp({ userData: profile.userData, cdpPort: 39306 });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      39306,
      (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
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
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Kayıtlı cookies.txt ile Instagram indirilir; Temizle yolu siler', async () => {
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
      { timeoutMs: 15000, intervalMs: 100, label: 'indirme arayüzünün hazır olması' }
    );
    const settings = await cdp.evaluate('window.vaultclip.getSettings()');
    assert.equal(settings.cookiesFilePath, cookiesPath, 'kayıtlı çerez dosyası yolu okunmalı');
    await typeAndSubmit(cdp, IG_COOKIE_URL);
    const job = await waitJob(cdp, IG_COOKIE_URL, { timeoutMs: 300000 });
    assert.equal(job.status, 'completed', `çerezli Instagram indirmesi tamamlanmadı: ${job.error || job.status}`);
    const library = await cdp.evaluate('window.vaultclip.getLibrary()');
    const item = library.find((x) => x && x.url === IG_COOKIE_URL);
    assert.ok(item, 'çerezli Instagram kaydı kütüphanede yok');
    assert.ok(fs.existsSync(item.filePath), `çerezli Instagram dosyası yok: ${item.filePath}`);
    const cleared = await cdp.evaluate(`window.vaultclip.updateSettings({ cookiesFilePath: '' })`);
    assert.equal(cleared.cookiesFilePath, '', 'Temizle çerez dosyası yolunu silmeli');
  });
});

describe('Eski motorla ilk açılış', () => {
  let profile;
  let appProc;
  let cdp;

  let tempBefore;

  before(async () => {
    tempBefore = tempSnapshot();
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
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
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

// VC-053: yt-dlp.exe (PyInstaller) unpacks into a _MEI* folder of ~30 MB per run. The app runs it
// with <userData>/tmp as its temp dir, so nothing lands in the user's %TEMP%: not on an idle start
// (version check, self-update), not when the app is killed mid-download; and the next start removes
// what the killed run left. This suite counts %TEMP% *before* the harness's own cleanup runs.
function newUnpackDirsInTemp(sinceMs) {
  const tmp = os.tmpdir();
  return fs.readdirSync(tmp).filter((name) => {
    if (!name.startsWith('_MEI')) return false;
    try {
      const st = fs.lstatSync(path.join(tmp, name));
      return st.isDirectory() && st.birthtimeMs >= sinceMs - 2000;
    } catch {
      return false;
    }
  });
}

function unpackDirsIn(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => /^_MEI[0-9a-fA-F]+$/.test(name));
  } catch {
    return [];
  }
}

describe('VC-053: yt-dlp %TEMP% içine iz bırakmaz', () => {
  let profile;
  let appProc = null;
  let cdp = null;
  let tempBefore;
  let startedAt;
  let killedDirs = [];
  const ytTemp = () => path.join(profile.userData, 'tmp');

  async function launch(port) {
    const launched = launchApp({ userData: profile.userData, cdpPort: port });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      port,
      (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
    );
    await waitFor(
      () => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
      { timeoutMs: 15000, intervalMs: 100, label: 'indirme arayüzünün hazır olması' }
    );
  }

  before(async () => {
    tempBefore = tempSnapshot();
    startedAt = Date.now();
    profile = makeTempProfile('meitemp');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', {
      redirect: 'follow'
    });
    if (!res.ok) throw new Error(`yt-dlp indirilemedi: ${res.status} ${res.statusText}`);
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));
    // A leftover of an earlier session that was killed: the first start must remove it.
    fs.mkdirSync(path.join(profile.userData, 'tmp', '_MEI99999'), { recursive: true });
    fs.writeFileSync(path.join(profile.userData, 'tmp', '_MEI99999', 'python313.dll'), 'x');
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    fs.utimesSync(path.join(profile.userData, 'tmp', '_MEI99999'), hourAgo, hourAgo);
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
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Boşta açılış: sürüm görünür, eski _MEI silinir, %TEMP% temiz', async () => {
    await launch(39304);
    await waitFor(() => !fs.existsSync(path.join(ytTemp(), '_MEI99999')) && !fs.existsSync(path.join(ytTemp(), '_MEI99999.del')), {
      timeoutMs: 10000,
      intervalMs: 250,
      label: 'önceki oturumdan kalan _MEI99999 klasörünün silinmesi'
    });

    const status = await waitFor(
      async () => {
        const s = await cdp.evaluate('window.vaultclip.getEngineStatus()');
        return s && s.ytDlpVersion ? s : null;
      },
      { timeoutMs: 70000, intervalMs: 1000, label: 'yt-dlp sürümünün okunması' }
    );
    assert.match(status.ytDlpVersion, /^\d{4}\.\d{2}\.\d{2}/, `beklenmeyen sürüm: ${status.ytDlpVersion}`);

    // Settings shows it (the renderer asks again until the first --version run is done).
    await cdp.evaluate(`document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click()`);
    await waitFor(
      () => cdp.evaluate(`document.body.innerText.includes(${JSON.stringify(`v${status.ytDlpVersion}`)})`),
      { timeoutMs: 15000, intervalMs: 500, label: 'Ayarlar ekranında yt-dlp sürümü' }
    );

    // Let the start-up runs (--version, -U) finish, then count without any cleanup by the harness.
    await new Promise((r) => setTimeout(r, 8000));
    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], 'boşta açılış %TEMP% içine _MEI bıraktı');
  });

  test('İndirme sırasında öldürülen uygulama %TEMP% içine _MEI bırakmaz; sonraki açılış temizler', async () => {
    const existing = new Set(unpackDirsIn(ytTemp()));
    await ensureDownloadTab(cdp);
    await typeAndSubmit(cdp, X_URL);
    // Wait until a yt-dlp run of this job is under way (metadata or download; its own unpack folder in
    // the app's temp dir exists only while it runs). The X video downloads in a second or two, so
    // waiting for the download phase alone would usually miss it.
    let last = null;
    try {
      await waitFor(
        async () => {
          const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
          const job = Array.isArray(jobs) ? jobs.find((j) => j && j.url === X_URL) : null;
          killedDirs = unpackDirsIn(ytTemp()).filter((name) => !existing.has(name));
          last = { status: job && job.status, error: job && job.error, dirs: unpackDirsIn(ytTemp()) };
          return job && ACTIVE_STATUSES.includes(job.status) && killedDirs.length > 0;
        },
        { timeoutMs: 90000, intervalMs: 100, label: 'indirme sırasında çalışan yt-dlp ve uygulama temp klasöründe yeni _MEI' }
      );
    } catch (err) {
      err.message += ` | son durum: ${JSON.stringify(last)}`;
      throw err;
    }
    try {
      cdp.close();
    } catch {
      // yoksay
    }
    cdp = null;
    await stopApp(appProc); // tree kill, like a crash or ending the task: yt-dlp cannot clean up
    appProc = null;
    await new Promise((r) => setTimeout(r, 3000));

    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], 'öldürülen indirme %TEMP% içine _MEI bıraktı');
    // The killed run could not clean up: its folder is still there, so the next start has work to do.
    const survived = unpackDirsIn(ytTemp()).filter((name) => killedDirs.includes(name));
    assert.ok(survived.length > 0, `öldürülen çalıştırmanın _MEI klasörü kalmadı (${killedDirs.join(', ')})`);
    console.log(`Öldürülen çalıştırmadan kalan klasörler (uygulama temp): ${survived.join(', ')}`);

    await launch(39305);
    // Start-up sweep: at once for folders untouched for a minute, again 90 s after start. Gone means
    // deleted too, not only renamed to <name>.del.
    const gone = () =>
      survived.every((name) => !fs.existsSync(path.join(ytTemp(), name)) && !fs.existsSync(path.join(ytTemp(), `${name}.del`)));
    await waitFor(gone, {
      timeoutMs: 120000,
      intervalMs: 500,
      label: 'sonraki açılışın öldürülen çalıştırmanın _MEI klasörlerini silmesi'
    });
    assert.deepEqual(newUnpackDirsInTemp(startedAt), [], '%TEMP% içinde _MEI var');
  });
});

// VC-065: no yt-dlp outlives the app. QA 1.2.2 F1 closed the window during a metadata fetch and two
// yt-dlp.exe kept running for 8+ minutes. Deterministic and without social-site traffic: the app runs
// with a proxy that accepts connections and never answers, so every yt-dlp run hangs (the start-up
// self-update and the job's metadata fetch). The window is closed like a user would; then no yt-dlp
// whose exe is in this profile may be left.
describe('VC-065: kapanışta yt-dlp süreci kalmaz', () => {
  let profile;
  let appProc = null;
  let cdp = null;
  let tempBefore;
  let blackhole;
  // Hosts the proxy was asked to CONNECT to (api.github.com / github.com: the self-update;
  // www.youtube.com: the job's metadata run).
  const connectHosts = [];
  const held = new Set();
  const connectionsTo = (domain) => connectHosts.filter((h) => h === domain || h.endsWith(`.${domain}`)).length;

  // A test that fails before its own close must not leave its app running: the next test's start
  // would only hand over to it (single instance) and the profile could not be removed.
  async function stopLeftoverApp() {
    try {
      if (cdp) cdp.close();
    } catch {
      // yoksay
    }
    cdp = null;
    if (appProc) {
      try {
        await stopApp(appProc);
      } catch {
        // yoksay
      }
    }
    appProc = null;
  }
  const bin = () => path.join(profile.userData, 'bin');

  async function launch(port) {
    const proxy = `http://127.0.0.1:${blackhole.address().port}`;
    const launched = launchApp({
      userData: profile.userData,
      cdpPort: port,
      env: { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, NO_PROXY: '' }
    });
    appProc = launched.proc;
    cdp = await Cdp.connectPage(
      port,
      (target) => target.type === 'page' && typeof target.url === 'string' && target.url.includes('index.html')
    );
    await waitFor(() => cdp.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`), {
      timeoutMs: 15000,
      intervalMs: 100,
      label: 'indirme arayüzünün hazır olması'
    });
  }

  // Closes the window like a user and, from that moment, gives the app 10 s to leave no yt-dlp behind.
  async function closeAndExpectNoYtDlp() {
    const requested = Date.now();
    const closing = stopApp(appProc, { closeWindow: cdp });
    let left = [];
    let goneAfterMs = null;
    for (;;) {
      const remaining = 10000 - (Date.now() - requested);
      if (remaining <= 0) break;
      left = ytDlpProcessesUnder(bin(), { timeoutMs: remaining });
      const at = Date.now() - requested;
      if (left.length === 0 && at <= 10000) {
        goneAfterMs = at;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    const stopped = await closing;
    cdp = null;
    appProc = null;
    assert.equal(stopped.graceful, true, 'uygulama pencere kapanınca kendisi çıkmalı (zorla kapatma değil)');
    assert.ok(goneAfterMs !== null && goneAfterMs <= 10000, `kapatma isteğinden 10 sn sonra hâlâ yt-dlp var: ${JSON.stringify(left)}`);
    // And none came back while the app finished exiting.
    const after = ytDlpProcessesUnder(bin());
    assert.deepEqual(after, [], `uygulama çıktıktan sonra yt-dlp var: ${JSON.stringify(after)}`);
    console.log(`Kapatma isteğinden ${goneAfterMs} ms sonra profilde yt-dlp yok.`);
  }

  before(async () => {
    tempBefore = tempSnapshot();
    profile = makeTempProfile('quitkill');
    const exePath = path.join(profile.userData, 'bin', 'yt-dlp.exe');
    fs.mkdirSync(path.dirname(exePath), { recursive: true });
    const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', { redirect: 'follow' });
    if (!res.ok) throw new Error(`yt-dlp indirilemedi: ${res.status} ${res.statusText}`);
    fs.writeFileSync(exePath, Buffer.from(await res.arrayBuffer()));
    blackhole = net.createServer((socket) => {
      // Read up to the end of the request line (it can arrive in pieces), then record the host.
      let head = '';
      const onData = (chunk) => {
        head += chunk.toString('latin1');
        if (!head.includes('\n') && head.length < 4096) return;
        socket.off('data', onData);
        const m = /^CONNECT\s+([^\s:]+)/i.exec(head);
        connectHosts.push(m ? m[1].toLowerCase() : '?');
      };
      socket.on('data', onData);
      held.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => held.delete(socket));
    });
    await new Promise((resolve) => blackhole.listen(0, '127.0.0.1', resolve));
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
    // If a test failed, the orphans would lock the profile: end them so cleanup can run.
    for (const p of profile ? ytDlpProcessesUnder(bin()) : []) {
      spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true });
    }
    for (const socket of held) socket.destroy();
    if (blackhole) await new Promise((resolve) => blackhole.close(resolve));
    cleanupProfile(profile);
    assertNoTempGrowth(tempBefore);
  });

  test('Açılıştaki motor güncellemesi sürerken pencere kapanır: 10 sn içinde profilde hiç yt-dlp kalmaz', async () => {
    const before = connectionsTo('github.com');
    try {
      await launch(39306);
      // The start-up self-update (`yt-dlp -U`) hangs on the proxy: wait for both of its processes.
      let seen = [];
      try {
        await waitFor(
          () => {
            seen = ytDlpProcessesUnder(bin()).filter((p) => /\s-U(\s|$)/.test(p.cmd));
            return seen.length >= 2 && connectionsTo('github.com') > before;
          },
          { timeoutMs: 30000, intervalMs: 500, label: 'açılıştaki yt-dlp -U (iki süreç, vekile bağlı)' }
        );
      } catch (err) {
        err.message += ` | süreçler: ${JSON.stringify(seen)} | vekil: ${JSON.stringify(connectHosts)}`;
        throw err;
      }
      console.log(`Kapanıştan önce yt-dlp -U: ${seen.map((p) => `${p.pid}<-${p.ppid}`).join(', ')}`);
      await closeAndExpectNoYtDlp();
    } finally {
      await stopLeftoverApp();
    }
  });

  test('Bilgi alınırken pencere kapanır: 10 sn içinde profilde hiç yt-dlp kalmaz', async () => {
    try {
      await runMetadataCase();
    } finally {
      await stopLeftoverApp();
    }
  });

  async function runMetadataCase() {
    await launch(39307);
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    await typeAndSubmit(cdp, url);
    // The job waits for the start-up self-update (it hangs too, until yt-dlp's own socket timeout),
    // then starts its metadata run. Wait until that run is alive with both of its processes.
    let seen = [];
    await waitFor(
      () => {
        seen = ytDlpProcessesUnder(bin()).filter((p) => p.cmd.includes('--dump-single-json'));
        return seen.length >= 2;
      },
      { timeoutMs: 150000, intervalMs: 1000, label: 'iş için çalışan yt-dlp (bilgi alma, iki süreç)' }
    );
    // The metadata run itself is held by the proxy (it asked for www.youtube.com, the self-update asks for github.com).
    await waitFor(() => connectionsTo('www.youtube.com') > 0, { timeoutMs: 15000, intervalMs: 250, label: 'bilgi alma vekile bağlandı (www.youtube.com)' });
    const jobs = await cdp.evaluate('window.vaultclip.getJobs()');
    assert.equal(jobs.find((j) => j.url === url)?.status, 'fetching_info');
    console.log(`Kapanıştan önce yt-dlp: ${seen.map((p) => `${p.pid}<-${p.ppid}`).join(', ')}`);
    await closeAndExpectNoYtDlp();
  }
});

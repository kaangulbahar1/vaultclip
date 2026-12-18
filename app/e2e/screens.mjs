// VaultClip belgeleme ekran görüntülerini gerçek Electron uygulamasından CDP ile alan düz betik.
// Kullanım: node e2e/screens.mjs [çıktıKlasörü] (varsayılan: app/../docs/screens)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  appDir,
  makeTempProfile,
  cleanupProfile,
  launchApp,
  stopApp,
  Cdp,
  waitFor,
  typeAndSubmit,
  waitJob,
  screenshot
} from './lib/harness.mjs';

const TIKTOK_URL = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';
const X_NO_VIDEO_URL = 'https://x.com/SpaceX/status/1869152431226949856';
const VIEWPORT = { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function switchTab(cdp, index, expectedSelector, label) {
  await cdp.evaluate(`(() => {
    const btn = document.querySelectorAll('nav.nav-tabs button.tab-btn')[${index}];
    if (!btn) throw new Error('Sekme düğmesi bulunamadı: ${index}');
    btn.click();
    return true;
  })()`);
  await waitFor(
    () => cdp.evaluate(`Boolean(document.querySelector(${JSON.stringify(expectedSelector)}))`),
    { timeoutMs: 10000, intervalMs: 100, label: `${label} sekmesinin görünmesi` }
  );
}

async function clearTextarea(cdp) {
  await cdp.evaluate(`(() => {
    const el = document.querySelector('textarea.textarea-url');
    if (!el) throw new Error('textarea.textarea-url bulunamadı');
    el.focus();
    el.select();
    return true;
  })()`);
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'Backspace',
    code: 'Backspace',
    windowsVirtualKeyCode: 8,
    nativeVirtualKeyCode: 8
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Backspace',
    code: 'Backspace',
    windowsVirtualKeyCode: 8,
    nativeVirtualKeyCode: 8
  });
  await waitFor(
    () =>
      cdp.evaluate(`(() => {
        const el = document.querySelector('textarea.textarea-url');
        return Boolean(el && el.value === '');
      })()`),
    { timeoutMs: 3000, intervalMs: 100, label: 'link kutusunun temizlenmesi' }
  );
}

async function main() {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(appDir, '..', 'docs', 'screens');
  const demoRoot = path.join(os.homedir(), 'Videos', 'VaultClip Demo');

  let cleanDemoRoot = false;
  let profile1 = null;
  let profile2 = null;
  let proc1 = null;
  let proc2 = null;
  let cdp1 = null;
  let cdp2 = null;

  const shot = async (cdp, name) => {
    const file = path.join(outDir, name);
    await screenshot(cdp, file);
    console.log(`ekran: ${file}`);
    return file;
  };

  try {
    if (fs.existsSync(demoRoot)) {
      throw new Error(
        `Demo indirme klasörü zaten var, kullanıcı verisine dokunulmuyor: ${demoRoot}`
      );
    }
    cleanDemoRoot = true;

    const demoSettings = {
      downloadRoot: demoRoot,
      notifyOnComplete: false,
      minimizeToTray: false
    };

    // İlk profil: yt-dlp kurulu değil; gerçek ilk açılış akışı yaşanır.
    profile1 = makeTempProfile('screens');
    fs.writeFileSync(
      path.join(profile1.userData, 'settings.json'),
      JSON.stringify(demoSettings, null, 2),
      'utf-8'
    );

    const launched1 = launchApp({ userData: profile1.userData, cdpPort: 39301 });
    proc1 = launched1.proc;
    cdp1 = await Cdp.connectPage(
      39301,
      (target) =>
        target.type === 'page' &&
        typeof target.url === 'string' &&
        target.url.includes('index.html')
    );
    await cdp1.send('Emulation.setDeviceMetricsOverride', VIEWPORT);

    // 01: motor hazırlanıyor bandı (görünmeden motor kurulursa uyar ve atla)
    let firstState = null;
    try {
      firstState = await waitFor(
        async () => {
          const hasBanner = await cdp1.evaluate(
            `Boolean(document.querySelector('.banner'))`
          );
          if (hasBanner) return 'banner';
          const engine = await cdp1.evaluate('window.vaultclip.getEngineStatus()');
          if (engine && engine.ytDlpInstalled) return 'ready';
          return null;
        },
        { timeoutMs: 20000, intervalMs: 100, label: 'ilk açılış motor bandı' }
      );
    } catch (err) {
      const engine = await cdp1
        .evaluate('window.vaultclip.getEngineStatus()')
        .catch(() => null);
      if (engine && engine.ytDlpInstalled) {
        firstState = 'ready';
      } else {
        throw err;
      }
    }
    if (firstState === 'banner') {
      await shot(cdp1, '01-ilk-acilis-motor-hazirlaniyor.png');
    } else {
      console.warn(
        'Uyarı: motor bandı görülmeden motor kuruldu; 01-ilk-acilis-motor-hazirlaniyor.png atlandı.'
      );
    }

    // 02: motor kurulduktan ve bant kaybolduktan sonra boş kuyruk
    await waitFor(
      async () => {
        const engine = await cdp1.evaluate('window.vaultclip.getEngineStatus()');
        return Boolean(engine && engine.ytDlpInstalled);
      },
      { timeoutMs: 180000, intervalMs: 500, label: 'motorun kurulması' }
    );
    await waitFor(
      () => cdp1.evaluate(`!document.querySelector('.banner')`),
      { timeoutMs: 15000, intervalMs: 100, label: 'motor bandının kaybolması' }
    );
    await shot(cdp1, '02-bos-kuyruk.png');

    // 03: TikTok indirmesi başlarken
    await typeAndSubmit(cdp1, TIKTOK_URL);
    await waitFor(
      () =>
        cdp1.evaluate(
          `Boolean(document.querySelector('.job-row[data-status="downloading"], .job-row[data-status="fetching_info"]'))`
        ),
      { timeoutMs: 60000, intervalMs: 50, label: 'indiriliyor satırı' }
    );
    await delay(450); // sekme göstergesi ve İndir düğmesi geçişi otursun
    await shot(cdp1, '03-indiriliyor.png');

    // 04: indirme tamamlanınca
    const tiktokJob = await waitJob(cdp1, TIKTOK_URL, { timeoutMs: 300000 });
    if (tiktokJob.status !== 'completed') {
      throw new Error(
        `TikTok indirmesi tamamlanmadı: ${tiktokJob.status} (${tiktokJob.error || ''})`
      );
    }
    await delay(600);
    await shot(cdp1, '04-indirildi.png');

    // 05: hatalı link uyarısı
    await typeAndSubmit(cdp1, 'https://example.com/video');
    await waitFor(
      () => cdp1.evaluate(`Boolean(document.querySelector('.input-error'))`),
      { timeoutMs: 5000, intervalMs: 100, label: 'hatalı link uyarısı' }
    );
    await waitFor(
      () => cdp1.evaluate(`(document.querySelector('form.paste-box button[type=submit]') || {}).dataset?.state === 'error'`),
      { timeoutMs: 3000, intervalMs: 30, label: 'İndir düğmesinin Eklenemedi durumu' }
    );
    await delay(260); // düğme metninin belirme geçişi bitsin
    await shot(cdp1, '05-hatali-link.png');

    // 06: iki hata satırı ve açılmış ilk ayrıntı
    await clearTextarea(cdp1);
    await typeAndSubmit(cdp1, X_NO_VIDEO_URL);
    await waitJob(cdp1, X_NO_VIDEO_URL, { timeoutMs: 300000 });
    const nobodyTikTokUrl = 'https://www.tiktok.com/@nobody/video/1';
    await typeAndSubmit(cdp1, nobodyTikTokUrl);
    await waitJob(cdp1, nobodyTikTokUrl, { timeoutMs: 300000 });
    await cdp1.evaluate(`(() => {
      const detail = document.querySelector('.job-detail');
      if (!detail) throw new Error('.job-detail bulunamadı');
      detail.open = true;
      return true;
    })()`);
    await delay(400);
    await shot(cdp1, '06-hata-satirlari.png');

    // 21: İndir düğmesi "Ekleniyor" anı (aynı TikTok linki yeniden; kopya olduğu için indirme başlamaz)
    await typeAndSubmit(cdp1, TIKTOK_URL);
    await waitFor(
      () => cdp1.evaluate(`(document.querySelector('form.paste-box button[type=submit]') || {}).dataset?.state === 'busy'`),
      { timeoutMs: 3000, intervalMs: 20, label: 'İndir düğmesinin Ekleniyor durumu' }
    );
    await delay(150); // metnin belirme geçişi bitsin (meşgul durumu en az 350 ms sürer)
    await shot(cdp1, '21-indir-ekleniyor.png');
    await delay(1800);

    // 19: küçük resim yüklenirken iskelet. Görsel istekleri CDP Fetch ile bekletilir, sonra serbest bırakılır.
    const pausedImages = [];
    let releaseImages = false;
    // Requests that arrive after the screenshot (lazy images) are let through at once; otherwise they
    // would stay paused forever (seen with Electron 45).
    const stopListening = cdp1.onEvent((method, params) => {
      if (method !== 'Fetch.requestPaused') return;
      if (releaseImages) void cdp1.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
      else pausedImages.push(params.requestId);
    });
    await cdp1.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Image', requestStage: 'Request' }] });
    await switchTab(cdp1, 1, '.lib-card', 'Kütüphane');
    await waitFor(
      () => cdp1.evaluate(`Boolean(document.querySelector('.lib-card .thumb-skeleton:not(.is-done)'))`),
      { timeoutMs: 5000, intervalMs: 50, label: 'küçük resim iskeleti' }
    );
    await delay(500);
    await shot(cdp1, '19-iskelet.png');
    releaseImages = true;
    for (const requestId of pausedImages) {
      await cdp1.send('Fetch.continueRequest', { requestId }).catch(() => {});
    }
    await waitFor(
      () => cdp1.evaluate(`Boolean(document.querySelector('.lib-card .lib-thumb-img.is-loaded'))`),
      { timeoutMs: 10000, intervalMs: 100, label: 'küçük resmin iskeletten devralması' }
    );
    stopListening();
    await cdp1.send('Fetch.disable');

    // 07: kütüphane
    await delay(1500);
    await shot(cdp1, '07-kutuphane.png');

    // 17: silme basılı tutuluyor (gerçek fare basışı; 900 ms dolmadan bırakılır, kayıt silinmez)
    const holdCenter = await cdp1.evaluate(`(() => {
      const b = document.querySelector('.lib-card .hold-btn');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (holdCenter) {
      const mouse = (type) =>
        cdp1.send('Input.dispatchMouseEvent', { type, x: holdCenter.x, y: holdCenter.y, button: 'left', clickCount: 1 });
      await cdp1.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: holdCenter.x, y: holdCenter.y });
      await mouse('mousePressed');
      await delay(420);
      await shot(cdp1, '17-basili-tut-sil.png');
      await mouse('mouseReleased');
      await delay(200);
      await shot(cdp1, '18-basili-tut-ipucu.png');
      await delay(1900);
    }

    // 20: sekme pill'i Kütüphane'den Ayarlar'a kayarken. Gerçek geçiş, CDP Animation ile 1/10 hızda.
    await cdp1.send('Animation.enable');
    await cdp1.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    await cdp1.evaluate(`(() => { document.querySelectorAll('nav.nav-tabs button.tab-btn')[2].click(); return true; })()`);
    await delay(1100);
    await shot(cdp1, '20-sekme-kaymasi.png');
    await cdp1.send('Animation.setPlaybackRate', { playbackRate: 1 });
    await cdp1.send('Animation.disable');
    await delay(800);

    // 08 ve 09: ayarlar (sayfa uzunsa en alta kaydırılmış ikinci görüntü)
    await switchTab(cdp1, 2, '.settings-grid', 'Ayarlar');
    await cdp1.evaluate(
      `(() => { const el = document.querySelector('.main-content'); if (el) el.scrollTop = 0; return true; })()`
    );
    await delay(300);
    await shot(cdp1, '08-ayarlar.png');
    const scrollInfo = await cdp1.evaluate(`(() => {
      const el = document.querySelector('.main-content');
      if (!el) return null;
      return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
    })()`);
    if (scrollInfo && scrollInfo.scrollHeight > scrollInfo.clientHeight + 1) {
      await cdp1.evaluate(`(() => {
        const el = document.querySelector('.main-content');
        if (el) el.scrollTop = 1e6;
        return true;
      })()`);
      await delay(300);
      await shot(cdp1, '09-ayarlar-eklenti.png');
    }

    // Çevrimdışı ikinci profil: motor yt-dlp kopyalanır, aynı demo kökü kullanılır.
    profile2 = makeTempProfile('screens-offline');
    fs.writeFileSync(
      path.join(profile2.userData, 'settings.json'),
      JSON.stringify(demoSettings, null, 2),
      'utf-8'
    );
    const binSource = path.join(profile1.userData, 'bin');
    const binTarget = path.join(profile2.userData, 'bin');
    if (!fs.existsSync(binSource)) {
      throw new Error(`Motor klasörü bulunamadı: ${binSource}`);
    }
    fs.mkdirSync(binTarget, { recursive: true });
    fs.cpSync(binSource, binTarget, { recursive: true });

    const launched2 = launchApp({
      userData: profile2.userData,
      cdpPort: 39303,
      env: {
        HTTPS_PROXY: 'http://127.0.0.1:9',
        HTTP_PROXY: 'http://127.0.0.1:9',
        ALL_PROXY: 'http://127.0.0.1:9'
      }
    });
    proc2 = launched2.proc;
    cdp2 = await Cdp.connectPage(
      39303,
      (target) =>
        target.type === 'page' &&
        typeof target.url === 'string' &&
        target.url.includes('index.html')
    );
    await cdp2.send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await waitFor(
      () => cdp2.evaluate(`Boolean(document.querySelector('textarea.textarea-url'))`),
      { timeoutMs: 30000, intervalMs: 200, label: 'çevrimdışı profilde arayüz' }
    );
    await waitFor(
      async () => {
        const engine = await cdp2.evaluate('window.vaultclip.getEngineStatus()');
        return Boolean(engine && engine.ytDlpInstalled);
      },
      { timeoutMs: 30000, intervalMs: 200, label: 'çevrimdışı profilde motor hazır' }
    );

    await cdp2.send('Network.enable');
    await cdp2.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1
    });
    await typeAndSubmit(cdp2, TIKTOK_URL);
    const offlineJob = await waitJob(cdp2, TIKTOK_URL, { timeoutMs: 120000 });
    if (offlineJob.status !== 'failed') {
      throw new Error(
        `Çevrimdışı indirme failed olmalı, gelen: ${offlineJob.status} (${offlineJob.error || ''})`
      );
    }
    await waitFor(
      () => cdp2.evaluate(`Boolean(document.querySelector('.banner.banner-warn'))`),
      { timeoutMs: 5000, intervalMs: 100, label: 'çevrimdışı bandı' }
    );
    await waitFor(
      () => cdp2.evaluate(`Boolean(document.querySelector('.job-row[data-status="failed"]'))`),
      { timeoutMs: 10000, intervalMs: 100, label: 'çevrimdışı hata satırı' }
    );
    await delay(300);
    await shot(cdp2, '12-cevrimdisi.png');

    // 13: boş kütüphane (ağ geri açılır, çevrimdışı bandı kalkar)
    await cdp2.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1
    });
    await switchTab(cdp2, 1, '.empty-steps-text', 'Kütüphane');
    await waitFor(
      () => cdp2.evaluate(`!document.querySelector('.banner.banner-warn')`),
      { timeoutMs: 5000, intervalMs: 100, label: 'çevrimdışı bandının kalkması' }
    );
    await delay(200);
    await shot(cdp2, '13-kutuphane-bos.png');
  } catch (err) {
    console.error(
      `Ekran görüntüsü betiği hatası: ${err && err.stack ? err.stack : String(err)}`
    );
    process.exitCode = 1;
  } finally {
    try {
      if (cdp2) cdp2.close();
    } catch {
      // yoksay
    }
    try {
      if (proc2) await stopApp(proc2);
    } catch (err) {
      console.error(
        `İkinci uygulama kapatılamadı: ${err && err.message ? err.message : String(err)}`
      );
      process.exitCode = 1;
    }
    try {
      if (cdp1) cdp1.close();
    } catch {
      // yoksay
    }
    try {
      if (proc1) await stopApp(proc1);
    } catch (err) {
      console.error(
        `İlk uygulama kapatılamadı: ${err && err.message ? err.message : String(err)}`
      );
      process.exitCode = 1;
    }
    for (const profile of [profile2, profile1]) {
      try {
        cleanupProfile(profile);
      } catch (err) {
        console.error(err && err.message ? err.message : String(err));
        process.exitCode = 1;
      }
    }
    if (cleanDemoRoot) {
      try {
        fs.rmSync(demoRoot, { recursive: true, force: true });
      } catch (err) {
        console.error(
          `Demo indirme klasörü silinemedi: ${err && err.message ? err.message : String(err)}`
        );
        process.exitCode = 1;
      }
    }
  }
}

main();

// The real app, driven like a person would, without the internet: yt-dlp is replaced by
// fixtures/fake-engine.cjs and the sites in Browse by lib/sites.mjs. Runs in CI on every pull request and
// on any developer machine. Real sites and the real engine are covered by app.e2e.mjs (release gate).
// With VAULTCLIP_EXE set (a packaged build) only the parts that need no replacement engine run.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { assertNoTempGrowth, Cdp, sweepStaleRoots, tempSnapshot, waitFor } from './lib/harness.mjs';
import { serveSites } from './lib/sites.mjs';
import { FIXTURES, jobDone, jobsOf, libraryOf, packaged, seedLibrary, Session, settingsOf } from './lib/session.mjs';
import { Ui } from './lib/ui.mjs';

let tempBefore;
before(() => {
  sweepStaleRoots();
  tempBefore = tempSnapshot();
});
after(() => assertNoTempGrowth(tempBefore));

describe('İlk açılış ve kaydetme', () => {
  const s = new Session('smoke');
  let ui;
  let bridge;
  before(async () => ({ ui } = await s.start()));
  after(() => s.end());

  test('karşılama ekranı açılır, pencerenin Node erişimi yoktur', async () => {
    await ui.wait('$welcome');
    assert.equal(await s.cdp.evaluate('document.title'), 'VaultClip');
    assert.equal(await s.cdp.evaluate('typeof window.require + typeof window.process'), 'undefinedundefined');
    assert.match(await ui.text('$welcome'), /Beğendiğin videolar kaybolmasın/);
    assert.equal(await s.cdp.evaluate(`document.fonts.check('16px "Schibsted Grotesk Variable"')`), true, 'yazı tipi uygulamanın içinden gelmeli');
  });

  test('köprü eklentiye yanıt verir, web sayfalarını reddeder', async () => {
    // This app's own port: another VaultClip on the machine can hold the first one.
    bridge = (await s.cdp.evaluate('window.vaultclip.getInfo()')).mediaBase;
    const asExtension = { 'Sec-Fetch-Site': 'none', 'Content-Type': 'application/json' };
    const health = await fetch(`${bridge}/health`, { headers: asExtension });
    assert.equal(health.status, 200);
    assert.equal((await health.json()).app, 'VaultClip');
    assert.equal((await fetch(`${bridge}/health`, { headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await fetch(`${bridge}/status`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await fetch(`${bridge}/media?id=x`)).status, 403, 'jetonsuz medya isteği');
    const refuse = async (url, lang) => {
      const res = await fetch(`${bridge}/download`, { method: 'POST', headers: asExtension, body: JSON.stringify({ url, lang }) });
      assert.equal(res.status, 400);
      return (await res.json()).error;
    };
    assert.match(await refuse('https://x.com/naval'), /videoya gitmiyor/);
    assert.match(await refuse('https://www.youtube.com/@mkbhd', 'en-US'), /channel/);
    await refuse('chrome-extension://abc/popup.html');
    assert.deepEqual(await jobsOf(ui), [], 'reddedilen linkler iş açmamalı');
    // DNS rebinding: right headers, foreign Host (fetch cannot set Host).
    const status = await new Promise((resolve, reject) => {
      const { port } = new URL(bridge);
      http.get({ host: '127.0.0.1', port, path: '/health', headers: { Host: `rebind.example:${port}`, 'Sec-Fetch-Site': 'none' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
  });

  test('yanlış linkler nedenini söyler ve iş açmaz', async () => {
    for (const [text, expected] of [
      ['https://example.com/foo', 'example.com desteklenmiyor'],
      ['https://x.com/naval', 'videoya gitmiyor'],
      ['https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs', 'videoya gitmiyor']
    ]) {
      await ui.fill('#omnibox', text);
      await ui.waitText('$link-problem', expected);
      await ui.key('Enter');
    }
    await ui.fill('#omnibox', 'https://www.tiktok.com/@mavisu');
    await ui.waitText('#omnibox-note', 'takip et');
    await ui.fill('#omnibox', '');
    assert.deepEqual(await jobsOf(ui), []);
  });

  test('karşılama kutusu link olmayan yazıda ne yapılacağını söyler', async () => {
    await ui.fill('$welcome-link', 'merhaba');
    await ui.click('$welcome-save');
    await ui.waitText('$welcome-problem', 'Linki kopyala');
    await ui.fill('$welcome-link', 'https://www.tiktok.com/@mavisu');
    await ui.waitText('$welcome', 'takip et');
    await ui.fill('$welcome-link', '');
    assert.deepEqual(await jobsOf(ui), []);
  });

  test('yapıştırılan link iner, küçük resmi ve klasörüyle arşive girer', { skip: packaged }, async () => {
    await ui.fill('$welcome-link', 'https://x.com/kaydeden/status/1234567001');
    await ui.click('$welcome-save');
    await ui.wait('$job[data-status]');
    const job = await jobDone(ui, '1234567001');
    const [item] = await libraryOf(ui);
    assert.equal(item.id, job.itemId);
    assert.equal(item.creatorHandle, '@kaydeden');
    assert.ok(fs.existsSync(item.filePath) && item.filePath.startsWith(s.profile.downloadRoot));
    await ui.click('$job-open');
    await ui.waitText('$clip-title', 'Deneme videosu 1234567001');
    await waitFor(() => s.cdp.evaluate(`document.querySelector('[data-testid=player]').currentTime > 0.3`), { label: 'video oynamalı' });
    await ui.key('Escape');
    await ui.gone('$clipview');
    await waitFor(() => s.cdp.evaluate(`(document.querySelector('[data-testid=clip] img')?.naturalWidth ?? 0) > 0`), { label: 'küçük resim' });
  });

  test('üst alana yapıştırınca ek tuş gerekmez; aynı video ikinci kez inmez', { skip: packaged }, async () => {
    await ui.paste('#omnibox', 'https://x.com/kaydeden/status/1234567002');
    await jobDone(ui, '1234567002');
    await ui.paste('#omnibox', 'https://x.com/kaydeden/status/1234567002?s=20');
    await ui.waitText('$toast', 'Bu video arşivinde var');
    await ui.click('$toast .toast-action');
    await ui.waitText('$clip-title', '1234567002');
    await ui.click('$clip-close');
    assert.equal((await libraryOf(ui)).length, 2);
  });

  test('başlığı ve süresi olmayan Instagram videosu sözleri ve süresiyle girer', { skip: packaged }, async () => {
    await ui.paste('#omnibox', 'https://www.instagram.com/reel/DAbc1234567');
    await jobDone(ui, 'DAbc1234567');
    const item = (await libraryOf(ui)).find((i) => i.platform === 'instagram');
    assert.equal(item.title, 'Sabahın ilk kahvesi');
    assert.ok(item.duration > 0, `süre: ${item.duration}`);
  });

  test('ses olarak kaydetme seçilebilir', { skip: packaged }, async () => {
    await ui.fill('#omnibox', 'https://x.com/kaydeden/status/1234567003');
    await ui.click('$format');
    await ui.click('$option-mp3');
    await ui.click('$save');
    await jobDone(ui, '1234567003');
    assert.equal((await libraryOf(ui)).find((i) => i.url.includes('1234567003')).format, 'mp3');
  });

  test('iptal edilen indirme durur ve yeniden denenebilir', { skip: packaged }, async () => {
    await ui.paste('#omnibox', 'https://x.com/yavas/status/5550000001');
    await ui.click('$nav-downloads');
    await jobDone(ui, '5550000001', 'downloading');
    await waitFor(async () => /MB\/sn.*kaldı/.test((await ui.text('$job[data-status=downloading]')) ?? ''), { label: 'hız ve kalan süre' });
    assert.equal(await ui.text('$running'), '1');
    await ui.click('$job[data-status=downloading] $job-cancel');
    await jobDone(ui, '5550000001', 'cancelled');
    await ui.click('$job[data-status=cancelled] $job-retry');
    await jobDone(ui, '5550000001', 'completed', 40000);
    assert.equal(fs.existsSync(path.join(s.profile.downloadRoot, '.tmp')) && fs.readdirSync(path.join(s.profile.downloadRoot, '.tmp')).length > 0, false, 'geçici dosya kalmamalı');
  });

  test('hata satırı ne yapılacağını söyler', { skip: packaged }, async () => {
    await ui.paste('#omnibox', 'https://x.com/silinmis/status/4040000001');
    await jobDone(ui, '4040000001', 'failed');
    await ui.waitText('$job[data-status=failed]', 'Video bulunamadı');
    await ui.click('$clear-finished');
    await ui.wait('$empty');
  });

  test('eklentiden gelen istek iner, "aç" isteği videoyu pencerede açar', { skip: packaged }, async () => {
    const headers = { 'Sec-Fetch-Site': 'none', 'Content-Type': 'application/json' };
    const sent = await (await fetch(`${bridge}/download`, { method: 'POST', headers, body: JSON.stringify({ url: 'https://x.com/eklenti/status/1234567004' }) })).json();
    assert.equal(sent.ok, true);
    const job = await jobDone(ui, '1234567004');
    assert.equal((await libraryOf(ui)).find((i) => i.id === job.itemId).source, 'extension');
    assert.equal((await fetch(`${bridge}/open`, { method: 'POST', headers, body: JSON.stringify({ itemId: job.itemId }) })).status, 200);
    await ui.waitText('$clip-title', '1234567004');
    await ui.click('$clip-close');
  });
});

describe('İnternetsiz ilk açılış', { skip: packaged }, () => {
  let source;
  let working = false;
  const s = new Session('motorsuz', { seed: (p) => (s.env.VAULTCLIP_TEST_ENGINE = path.join(p.root, 'engine.cjs')) });
  before(async () => {
    const file = Buffer.from('engine');
    const sum = crypto.createHash('sha256').update(file).digest('hex');
    source = http.createServer((req, res) => {
      res.statusCode = working ? 200 : 503;
      res.end(working ? (req.url.endsWith('SUMS') ? ['yt-dlp', 'yt-dlp.exe', 'yt-dlp_macos'].map((n) => `${sum}  ${n}`).join('\n') : file) : '');
    });
    await new Promise((r) => source.listen(0, '127.0.0.1', r));
    s.prepare();
    s.env.VAULTCLIP_TEST_ENGINE_SOURCE = `http://127.0.0.1:${source.address().port}`;
    await s.start();
  });
  after(async () => {
    await s.end();
    source.close();
  });

  test('motor kurulamayınca bunu söyler, Tekrar dene ile kurulur', async () => {
    await s.ui.waitText('$engine-failed', 'kurulamadı', 30000);
    working = true;
    fs.writeFileSync(s.env.VAULTCLIP_TEST_ENGINE, `require(${JSON.stringify(path.join(FIXTURES, 'fake-engine.cjs'))});`);
    await s.ui.click('$engine-again');
    await s.ui.gone('.welcome-engine');
    await s.ui.fill('$welcome-link', 'https://x.com/a/status/1234567050');
    await s.ui.click('$welcome-save');
    await jobDone(s.ui, '1234567050');
  });
});

describe('Pencere kapanınca', { skip: packaged }, () => {
  const closeWindow = `electron.BrowserWindow.getAllWindows()[0].close()`;
  const windows = `electron.BrowserWindow.getAllWindows().map((w) => w.isVisible())`;

  test('çalışmayı sürdür açıksa gizlenir, indirmeye devam eder ve geri gelir; kapalıysa uygulama biter', async () => {
    const s = new Session('kapanis', { settings: { minimizeToTray: true }, mainPort: 39290 });
    await s.start();
    await s.inMain(closeWindow);
    assert.deepEqual(await s.inMain(windows), [false]);
    await s.cdp.evaluate(`window.vaultclip.enqueue({ url: 'https://x.com/a/status/1234567060', format: 'mp4' })`);
    await jobDone(s.ui, '1234567060');
    await s.inMain(`electron.app.emit('second-instance', {}, [], '')`);
    await waitFor(async () => (await s.inMain(windows))[0] === true, { label: 'pencere geri geldi' });
    await s.cdp.evaluate(`window.vaultclip.updateSettings({ minimizeToTray: false })`);
    await s.inMain(closeWindow).catch(() => {}); // the answer can be lost with the app
    if (process.platform === 'darwin') await waitFor(async () => (await s.inMain(windows).catch(() => [])).length === 0, { label: 'pencere kapandı' });
    else await waitFor(() => s.app.proc.exitCode !== null, { label: 'uygulama kapandı' });
    await s.end();
  });
});

describe('Arşiv', () => {
  const s = new Session('arsiv', {
    settings: { collections: ['Inbox', 'Gezi', 'Tarifler'] },
    seed: (p) =>
      seedLibrary(p, [
        { id: 'a', title: 'Kumulların üstünde sabah', creatorHandle: '@colyuruyus', platform: 'tiktok', daysAgo: 0 },
        { id: 'b', title: 'Sütü tek seferde dök', creatorHandle: '@kahveci', platform: 'instagram', daysAgo: 1, transcript: 'önce suyu kaynat sonra bekle' },
        { id: 'c', title: 'Şehrin ışıkları', creatorHandle: '@geceisi', daysAgo: 2 },
        { id: 'd', title: 'Yalnız ses kaydı', creatorHandle: '@sesler', platform: 'youtube', format: 'mp3', daysAgo: 3 },
        { id: 'e', title: 'Hareketli resim', creatorHandle: '@gifci', platform: 'reddit', format: 'gif', daysAgo: 4 },
        { id: 'f', title: 'Kayıp dosya', creatorHandle: '@kahveci', platform: 'instagram', daysAgo: 45, missing: true },
        { id: 'g', title: 'Silinecek video', creatorHandle: '@geceisi', daysAgo: 46 },
        { id: 'h', title: 'Dosyası kalacak video', creatorHandle: '@geceisi', daysAgo: 47 }
      ])
  });
  let ui;
  const ids = () => ui.run(() => [...document.querySelectorAll('[data-testid=clip]')].map((c) => c.dataset.id));
  before(async () => {
    ({ ui } = await s.start());
    await ui.wait('$clip');
  });
  after(() => s.end());

  test('videolar aylara ayrılır, dolu satırlar sağ kenarda biter', async () => {
    const heads = await ui.run(() => [...document.querySelectorAll('.wall-head')].map((h) => h.innerText));
    assert.ok(heads.length >= 2 && heads.every((h) => /^[A-ZŞİÇÜÖ].+ \d{4}$/.test(h)), heads.join());
    assert.equal(await ui.text('$archive-count'), '8 video');
    // Give the wall enough shapes for full rows: widths of every full row add up to the wall.
    const off = await ui.run(() => {
      const wall = document.querySelector('.wall').getBoundingClientRect();
      return Math.max(...[...document.querySelectorAll('.wall-row')].map((r) => r.lastElementChild.getBoundingClientRect().right - wall.right));
    });
    assert.ok(off < 1, `satır taşıyor: ${off}`);
  });

  test('arama başlıkta, hesapta ve konuşmada bulur', async () => {
    for (const [query, expected] of [['kumul', ['a']], ['kahveci', ['b', 'f']], ['suyu kaynat', ['b']], ['ŞEHRİN', ['c']]]) {
      await ui.fill('#omnibox', query);
      await waitFor(async () => (await ids()).join() === expected.join(), { label: `"${query}" sonuçları` });
      if (query === 'suyu kaynat') {
        assert.equal(await ui.text('$clip-found mark'), 'suyu kaynat');
        assert.equal(await ui.text('$clip-found'), 'önce suyu kaynat sonra bekle');
      }
      if (query === 'kahveci') assert.equal(await ui.text('$clip-found'), 'Sütü tek seferde dök');
    }
    await ui.fill('#omnibox', 'olmayan bir şey');
    await ui.waitText('$empty', 'Bunu bulamadım');
    await ui.click('$empty button');
    await waitFor(async () => (await ids()).length > 5, { label: 'arama temizlenmeli' });
  });

  test('site süzgeci ve sıralama', async () => {
    await ui.click('$platforms [data-value=instagram]');
    await waitFor(async () => (await ids()).join() === 'b,f', { label: 'yalnız Instagram' });
    // The pill sits under the chosen option once it has glided there.
    await waitFor(
      () =>
        ui.run(() => {
          const box = document.querySelector('[data-testid=platforms]');
          const a = box.querySelector('[data-on=true]').getBoundingClientRect();
          const b = box.querySelector('.glide').getBoundingClientRect();
          return Math.abs(a.x - b.x) < 1 && Math.abs(a.width - b.width) < 1;
        }),
      { label: 'gösterge seçimin altında' }
    );
    await ui.key('ArrowRight');
    await waitFor(async () => (await ids()).join() !== 'b,f', { label: 'ok tuşu sonraki siteye geçer' });
    await ui.click('$platforms [data-value=all]');
    await ui.click('$sort');
    await ui.click('$option-oldest');
    await waitFor(async () => (await ids())[0] === 'h', { label: 'en eski başta' });
    await ui.click('$sort');
    await ui.key('Escape');
    await ui.gone('.menu');
    await ui.click('$sort');
    await ui.click('$option-newest');
  });

  test('favori kalıcıdır ve Favoriler’de görünür', async () => {
    await ui.hover('$clip[data-id=c]');
    await ui.click('$clip[data-id=c] $clip-heart');
    await waitFor(async () => (await libraryOf(ui)).find((i) => i.id === 'c').favorite === true, { label: 'favori kaydı' });
    await ui.click('$nav-archive-favorites');
    await waitFor(async () => (await ids()).join() === 'c', { label: 'favoriler' });
    await ui.click('$nav-archive');
  });

  test('video oynar, yan bilgiler ve komşu geçişi çalışır', async () => {
    await ui.click('$clip[data-id=a] .clip-open');
    await ui.waitText('$clip-title', 'Kumulların');
    await waitFor(() => s.cdp.evaluate(`document.querySelector('[data-testid=player]').currentTime > 0.2`), { label: 'oynuyor' });
    await ui.click('$play');
    await waitFor(() => s.cdp.evaluate(`document.querySelector('[data-testid=player]').paused`), { label: 'durdu' });
    await ui.key('ArrowDown');
    await ui.waitText('$clip-title', 'Sütü');
    await ui.click('summary');
    assert.match(await ui.text('.transcript'), /suyu kaynat/);
    await ui.key('ArrowUp');
    await ui.waitText('$clip-title', 'Kumulların');
    await ui.key('Escape');
    await ui.gone('$clipview');
  });

  test('ses ve GIF de açılır; dosyası olmayan video bunu söyler', async () => {
    await ui.click('$clip[data-id=d] .clip-open');
    await ui.wait('.player[data-sound=true]');
    await ui.key('ArrowDown');
    await waitFor(() => s.cdp.evaluate(`(document.querySelector('.clipview-stage > img')?.naturalWidth ?? 0) > 0`), { label: 'GIF' });
    await ui.key('ArrowDown');
    await ui.waitText('$missing', 'Dosya yerinde değil');
    await ui.key('Escape');
  });

  test('sıradaki video ekrandaki sıraya uyar; kapanınca klavye o videoya döner', async () => {
    await ui.click('$platforms [data-value=instagram]');
    await waitFor(async () => (await ids()).join() === 'b,f', { label: 'yalnız Instagram' });
    await ui.click('$clip[data-id=b] .clip-open');
    await ui.waitText('$clip-title', 'Sütü');
    assert.equal(await ui.run(() => document.querySelector('.topbar').inert), true, 'örtülen arama kutusuna sekmeyle gidilmez');
    await ui.key('ArrowDown');
    await ui.waitText('$clip-title', 'Kayıp dosya');
    await ui.key('ArrowUp');
    await ui.waitText('$clip-title', 'Sütü');
    await ui.key('Escape');
    await ui.gone('$clipview');
    await waitFor(() => ui.run(() => document.activeElement?.closest('[data-testid=clip]')?.dataset.id === 'b'), { label: 'odak videoya döner' });
    await ui.click('$platforms [data-value=all]');
  });

  test('dosyası kaybolan video yeniden inince eskisinin yerine geçer', { skip: packaged }, async () => {
    await ui.click('$clip[data-id=f] .clip-open');
    await ui.waitText('$missing', 'Dosya yerinde değil');
    const { url } = (await libraryOf(ui)).find((i) => i.id === 'f');
    await ui.click('$missing button');
    await waitFor(async () => (await libraryOf(ui)).some((i) => i.url === url && i.id !== 'f'), { timeoutMs: 40000, label: 'yeniden inmeli' });
    assert.equal((await libraryOf(ui)).filter((i) => i.url === url).length, 1, 'arşivde tek kayıt kalır');
    await ui.click('$nav-archive');
  });

  test('bir parça kesilir ve yeni video olur', async () => {
    await ui.click('$clip[data-id=a] .clip-open');
    await waitFor(() => s.cdp.evaluate(`document.querySelector('[data-testid=player]').duration > 1`), { label: 'süre' });
    await ui.click('$trim');
    await ui.wait('$trim-bar');
    await ui.key('Escape');
    await ui.gone('$trim-bar');
    assert.equal(await ui.count('$clipview'), 1, 'ilk Escape yalnız kesmeden çıkar');
    assert.equal(await ui.run(() => document.activeElement?.dataset.testid), 'trim', 'odak pencerede kalır');
    await ui.click('$trim');
    await ui.wait('$trim-bar');
    await ui.run(() => document.querySelector('[data-testid=trim-start]').focus());
    const before = Number(await ui.attr('$trim-start', 'aria-valuenow'));
    await ui.key('ArrowRight');
    await ui.key('ArrowRight');
    await waitFor(async () => Number(await ui.attr('$trim-start', 'aria-valuenow')) > before, { label: 'tutamak kaydı' });
    await ui.click('$trim-save');
    const made = await waitFor(async () => (await libraryOf(ui)).find((i) => i.source === 'trim'), { timeoutMs: 40000, label: 'kesilen parça' });
    assert.ok(fs.existsSync(made.filePath));
    assert.ok(made.duration >= 0 && made.duration < 3);
    assert.ok(fs.existsSync(path.join(s.profile.downloadRoot, 'a.mp4')), 'asıl video değişmez');
    await ui.click('$clip-close');
  });

  test('taşıma, kural önerisi ve kuralın uygulanması', { skip: packaged }, async () => {
    await ui.click('$clip[data-id=c] .clip-open');
    await ui.click('$clip-collection');
    await ui.click('$option-Gezi');
    await ui.waitText('$toast', '@geceisi videoları hep Gezi');
    // The message covers neither the delete button nor the controls, also in the smallest window.
    for (const [width, height] of [[920, 640], [1240, 820]]) {
      await s.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      for (const button of ['$view-delete', '$play', '$trim', '$clip-close']) await ui.at(button);
    }
    await s.cdp.send('Emulation.clearDeviceMetricsOverride');
    await ui.click('$toast .toast-action');
    await waitFor(async () => (await settingsOf(ui)).rules.length === 1, { label: 'kural' });
    await ui.click('$clip-close');
    await ui.paste('#omnibox', 'https://x.com/geceisi/status/1234567010');
    await jobDone(ui, '1234567010');
    assert.equal((await libraryOf(ui)).find((i) => i.url.includes('1234567010')).collection, 'Gezi');
  });

  test('koleksiyon eklenir, seçilen videolar taşınır, adı değişir, kaldırılınca videolar kalır', async () => {
    await ui.click('$new-collection');
    await ui.fill('$collection-name', 'Gezi');
    await ui.waitText('.nav-field', 'Bu ad zaten var');
    await ui.fill('$collection-name', 'Bitkiler');
    await ui.key('Enter');
    await ui.wait('$collection[data-name=Bitkiler]');
    await ui.hover('$clip[data-id=a]');
    await ui.click('$clip[data-id=a] $clip-check');
    await ui.click('$clip[data-id=b] .clip-open');
    await ui.waitText('$selection', '2 seçili');
    await ui.click('$move-selected');
    await ui.run(() => [...document.querySelectorAll('[data-testid=move-to]')].find((b) => b.innerText.includes('Bitkiler')).setAttribute('data-testid', 'move-here'));
    await ui.click('$move-here');
    await ui.gone('$selection');
    await ui.click('$collection[data-name=Bitkiler]');
    await waitFor(async () => (await ids()).join() === 'a,b', { label: 'koleksiyonda iki video' });
    await waitFor(
      () =>
        ui.run(() => {
          const row = document.querySelector('[data-testid=collection][data-name=Bitkiler]').getBoundingClientRect();
          const pill = document.querySelector('.sidebar > .glide').getBoundingClientRect();
          return Math.abs(row.y - pill.y) < 1 && Math.abs(row.width - pill.width) < 1;
        }),
      { label: 'gösterge koleksiyonun altında' }
    );
    await ui.hover('$collection[data-name=Bitkiler]');
    await ui.click('.nav-row:has([data-name=Bitkiler]) $collection-more');
    await ui.wait('$collection-remove');
    await ui.key('End');
    assert.equal(await ui.run(() => document.activeElement?.dataset.testid), 'collection-remove', 'kaldırma düğmesine ok tuşuyla ulaşılır');
    await ui.click('$collection-rename');
    await ui.fill('$collection-name', 'Balkon');
    await ui.key('Enter');
    await ui.waitText('$archive-title', 'Balkon');
    assert.equal((await libraryOf(ui)).filter((i) => i.collection === 'Balkon').length, 2);
    // A name as long as the field allows leaves the counts and menus where they are.
    await ui.click('$new-collection');
    await ui.fill('$collection-name', 'Yaz tatilinde tek tek denenecek uzun uzun tarifler ve fikirler');
    await ui.key('Enter');
    await ui.wait('$collection[data-name^="Yaz tatilinde"]');
    const list = await ui.run(() => {
      const el = document.querySelector('.collections');
      const edge = document.querySelector('.sidebar').getBoundingClientRect().right;
      return { wider: el.scrollWidth - el.clientWidth, shifted: el.scrollLeft, out: [...el.querySelectorAll('.nav-more, small')].filter((x) => x.getBoundingClientRect().right > edge).length };
    });
    assert.deepEqual(list, { wider: 0, shifted: 0, out: 0 });
    await ui.hover('$collection[data-name=Balkon]');
    await ui.click('.nav-row:has([data-name=Balkon]) $collection-more');
    assert.match(await ui.text('$collection-remove'), /basılı tut/);
    await ui.hold('$collection-remove');
    await ui.gone('$collection[data-name=Balkon]');
    const moved = (await libraryOf(ui)).filter((i) => ['a', 'b'].includes(i.id));
    assert.ok(moved.every((i) => i.collection === 'Inbox' && fs.existsSync(i.filePath)));
  });

  test('silmek için basılı tutmak gerekir; dosya çöpe gider', async () => {
    const file = path.join(s.profile.downloadRoot, 'g.mp4');
    await ui.click('$nav-archive');
    await ui.click('$clip[data-id=g] .clip-open');
    await ui.hold('$view-delete', 250);
    await new Promise((r) => setTimeout(r, 900));
    assert.ok(fs.existsSync(file), 'kısa basış silmemeli');
    await ui.hold('$view-delete');
    await ui.waitText('$toast', 'taşındı');
    assert.equal(fs.existsSync(file), false);
    // The packaged app ignores the test's own trash folder and uses the system's; there only the file being gone is checked.
    if (!process.env.VAULTCLIP_EXE) assert.equal(fs.readdirSync(s.trash).length, 1, 'dosya çöpte olmalı, yok olmamalı');
    assert.equal((await libraryOf(ui)).some((i) => i.id === 'g'), false);
  });

  test('arşivden çıkarılan videonun dosyası kalır', async () => {
    await ui.hover('$clip[data-id=h]');
    await ui.click('$clip[data-id=h] $clip-more');
    await ui.run(() => [...document.querySelectorAll('.menu button')].find((b) => b.innerText.startsWith('Arşivden çıkar')).setAttribute('data-testid', 'detach'));
    await ui.click('$detach');
    await waitFor(async () => !(await libraryOf(ui)).some((i) => i.id === 'h'), { label: 'kayıt silindi' });
    assert.ok(fs.existsSync(path.join(s.profile.downloadRoot, 'h.mp4')));
  });
});

describe('Ayarlar, dil, görünüm ve güvenlik', () => {
  const s = new Session('ayar', { settings: { theme: 'light' }, seed: (p) => seedLibrary(p, [{ id: 'a' }, { id: 'b', platform: 'tiktok' }]) });
  let ui;
  before(async () => ({ ui } = await s.start()));
  after(() => s.end());
  const background = () => ui.run(() => getComputedStyle(document.body).backgroundColor);

  test('dil hemen değişir, görünüm koyuya geçer, ikisi de yeniden açılışta kalır', async () => {
    await ui.click('$nav-settings');
    await ui.click('$language [data-value=en]');
    await ui.waitText('$nav-archive', 'Archive');
    assert.equal(await ui.run(() => document.documentElement.lang), 'en');
    const light = await background();
    await ui.click('$theme [data-value=dark]');
    await waitFor(async () => (await background()) !== light, { label: 'koyu zemin' });
    const dark = await background();
    await ui.click('$watch-clipboard');
    await waitFor(async () => (await settingsOf(ui)).autoWatchClipboard === true, { label: 'pano ayarı' });
    await ui.click('$watch-clipboard');
    await waitFor(async () => (await settingsOf(ui)).autoWatchClipboard === false, { label: 'pano ayarı kapandı' });
    await s.stop();
    ({ ui } = await s.start());
    await ui.waitText('$nav-archive', 'Archive');
    assert.equal(await background(), dark);
    await ui.click('$nav-settings');
    await ui.click('$language [data-value=tr]');
    await ui.waitText('$nav-archive', 'Arşiv');
  });

  test('düzen ve kalite seçimleri kaydedilir', async () => {
    await ui.click('$layout');
    await ui.click('$option-date_platform');
    await waitFor(async () => (await settingsOf(ui)).organizationPreset === 'date_platform', { label: 'klasör düzeni' });
    await ui.waitText('$layout', 'Ay, site');
    assert.equal(await ui.count('$licence'), 0, 'satış açılmadan lisans alanı görünmez');
  });

  test('en küçük pencerede hiçbir ekran yana taşmaz', async () => {
    for (const lang of ['tr', 'en']) {
      await s.cdp.evaluate(`window.vaultclip.updateSettings({ language: '${lang}' })`);
      await s.cdp.send('Emulation.setDeviceMetricsOverride', { width: 920, height: 640, deviceScaleFactor: 1, mobile: false });
      for (const view of ['archive', 'downloads', 'browse', 'follow', 'phone', 'settings']) {
        await ui.click(`$nav-${view}`);
        await ui.wait(`.stage[data-view=${view}]`);
        const wide = await ui.run(() => {
          const stage = document.querySelector('.stage');
          const edge = stage.getBoundingClientRect().right;
          return [...stage.querySelectorAll('button, input, h1, h2, p')].filter((el) => el.getBoundingClientRect().right > edge + 1).map((el) => el.outerHTML.slice(0, 90));
        });
        assert.deepEqual(wide, [], `${lang}/${view}`);
      }
    }
    await s.cdp.send('Emulation.clearDeviceMetricsOverride');
    await s.cdp.evaluate(`window.vaultclip.updateSettings({ language: 'tr' })`);
  });

  test('azaltılmış hareket isteyen için geçiş ve kayma yoktur', async () => {
    await s.cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await new Promise((r) => setTimeout(r, 400)); // what the test before this one set in motion
    await ui.click('$nav-follow');
    await ui.wait('.stage[data-view=follow]');
    const running = await ui.run(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && Number(a.effect.getComputedTiming().duration) > 20)
        .map((a) => `${a.animationName ?? a.transitionProperty ?? 'animate'} ${a.effect.target.className} ${a.effect.getComputedTiming().duration}`)
    );
    assert.deepEqual(running, []);
    // A menu is usable from the keyboard the moment it opens (Windows servers have animations off).
    await ui.click('$nav-archive');
    await ui.click('$sort');
    assert.equal(await ui.run(() => document.activeElement.dataset.testid), 'option-newest', 'odak menüye geçmeli');
    await ui.key('Escape');
    await ui.gone('.menu', 2000);
    await s.cdp.send('Emulation.setEmulatedMedia', { features: [] });
  });

  test('klavyeyle gezilir, her düğmenin adı vardır', async () => {
    for (const view of ['archive', 'downloads', 'browse', 'follow', 'phone', 'settings']) {
      await ui.click(`$nav-${view}`);
      await ui.wait(`.stage[data-view=${view}]`);
      const nameless = await ui.run(() =>
        [...document.querySelectorAll('button, input, [role=switch]')].filter((el) => !(el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || '').trim()).map((el) => el.outerHTML.slice(0, 120))
      );
      assert.deepEqual(nameless, [], view);
    }
    await ui.click('$nav-archive');
    await ui.run(() => document.querySelector('.clip-open').focus());
    await ui.key('Enter');
    await ui.wait('$clipview');
    await ui.key('Escape');
    await ui.gone('$clipview');
  });

  test('pencere sıkı kapalıdır: CSP, yeni pencere ve dış adres engeli', async () => {
    assert.match(await ui.run(() => document.querySelector('meta[http-equiv]').content), /default-src 'self'/);
    assert.equal(await ui.run(() => String(window.open('https://example.com'))), 'null');
    await s.cdp.evaluate(`location.href = 'https://example.com'; true`).catch(() => {});
    await new Promise((r) => setTimeout(r, 500));
    assert.match(await s.cdp.evaluate('location.href'), /index\.html/);
    // The window can only ask for files the app knows.
    assert.match(await s.cdp.evaluate(`window.vaultclip.openFile('/etc/hosts').then(() => 'açıldı', (e) => String(e))`), /File not found/);
    await s.cdp.evaluate(`window.vaultclip.updateSettings({ downloadRoot: '/etc', cookiesFilePath: '/etc/hosts' })`);
    const now = await settingsOf(ui);
    assert.equal(now.downloadRoot, s.profile.downloadRoot);
    assert.equal(now.cookiesFilePath, '');
  });
});

describe('Büyük arşiv', () => {
  const s = new Session('buyuk', { seed: (p) => seedLibrary(p, Array.from({ length: 4000 }, (_, i) => ({ shared: true, daysAgo: i / 8 }))) });
  after(() => s.end());

  test('4000 videoda yalnız görünen satırlar çizilir ve kaydırma sona ulaşır', async () => {
    const { ui } = await s.start();
    await ui.wait('$clip', 20000);
    assert.equal(await ui.text('$archive-count'), '4.000 video');
    assert.ok((await ui.count('$clip')) < 120);
    await ui.run(() => document.querySelector('.stage').scrollTo(0, 1e7));
    await ui.wait('$clip[data-id="clip-3999"]');
    assert.ok((await ui.count('$clip')) < 120);
  });
});

describe('Gez', { skip: packaged }, () => {
  const s = new Session('gez');
  let ui;
  let page;
  let asked;
  before(async () => ({ ui } = await s.start()));
  after(async () => {
    page?.cdp.close();
    await s.end();
  });

  const open = async (site) => {
    await ui.click(page ? `$browse-site [data-value=${site}]` : `$browse-${site}`);
    if (!page) {
      const cdp = await Cdp.connectPage(s.port, (t) => t.type !== 'service_worker' && !t.url.includes('index.html') && !t.url.startsWith('devtools'));
      asked = await serveSites(cdp);
      page = new Ui(cdp);
      await cdp.evaluate('1');
    }
    await waitFor(async () => (await s.cdp.evaluate('window.vaultclip.browse.state()')).site === site, { label: site });
    // The first page was asked for before anyone could answer in the site's place.
    await s.cdp.evaluate('window.vaultclip.browse.reload()');
    await waitFor(() => page.cdp.evaluate(`document.title.toLowerCase() === '${site}' && document.readyState === 'complete'`), { label: `${site} sayfası` });
    await page.wait('.vaultclip-save', 15000);
  };

  const saveHere = async (wantedUrl) => {
    await page.click('.vaultclip-save');
    await waitFor(async () => (await page.attr('.vaultclip-save', 'data-state')) === 'saved', { timeoutMs: 25000, label: 'düğme "kaydedildi" olmalı' });
    const item = (await libraryOf(ui)).find((i) => i.url.includes(wantedUrl));
    assert.ok(item, `${wantedUrl} arşivde olmalı`);
    assert.equal(item.source, 'browse');
    return item;
  };

  test('X: düğme Paylaş’ın yanında, gönderinin kendi linkini kaydeder, sonra videoyu açar', async () => {
    await ui.click('$nav-browse');
    await ui.wait('$browse-start');
    await open('x');
    assert.equal(await page.count('.vaultclip-save'), 2, 'her videolu gönderide bir düğme');
    const near = await page.run(() => {
      const mine = document.querySelector('.vaultclip-save').getBoundingClientRect();
      const share = document.querySelector('[data-engagement-action=share]').getBoundingClientRect();
      return { gap: Math.abs(mine.x - share.x), level: Math.abs(mine.y - share.y), size: Math.abs(mine.height - share.height) };
    });
    assert.ok(near.gap < 80 && near.level < 3 && near.size < 3, JSON.stringify(near));
    await saveHere('/kaydeden/status/1234500001');
    await page.click('.vaultclip-save');
    await ui.waitText('$clip-title', '1234500001');
    await ui.click('$clip-close');
    await ui.click('$nav-browse');
  });

  test('Instagram: düğme Kaydet simgesinin yanında', async () => {
    await open('instagram');
    await saveHere('/reel/DTESTreel01');
  });

  test('TikTok: düğme sağdaki sütunda, sütunu genişletmez', async () => {
    await open('tiktok');
    const width = () => page.run(() => document.querySelector('section').getBoundingClientRect().width);
    const before = await width();
    await saveHere('/@mavisu/video/7300000000000000001');
    assert.ok((await width()) <= before + 1);
  });

  test('site dışına çıkan adres pencerede açılmaz, gerçek siteye istek gitmez', async () => {
    await page.cdp.evaluate(`location.href = 'https://example.com/'; true`).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    assert.match(await page.cdp.evaluate('location.href'), /tiktok\.com/);
    assert.ok(asked.length > 0);
  });

  test('sayfa uygulamanın iç kapılarına ulaşamaz', async () => {
    assert.equal(await page.cdp.evaluate('typeof window.vaultclip + typeof window.VaultClipHost + typeof window.require'), 'undefinedundefinedundefined');
  });

  test('giriş isteyen video, Gez’de oturum varken onunla iner', async () => {
    await ui.paste('#omnibox', 'https://x.com/kapali/status/4030000001');
    await jobDone(ui, '4030000001', 'failed');
    await ui.click('$nav-downloads');
    await ui.click('$job[data-status=failed] $job-sign-in');
    await waitFor(async () => (await s.cdp.evaluate('window.vaultclip.browse.state()')).site === 'x', { label: 'Gez X’te açılmalı' });
    // Signing in, as the site would do it.
    await page.cdp.send('Network.setCookie', { name: 'auth_token', value: 'test', domain: '.x.com', path: '/', secure: true, httpOnly: true });
    await page.cdp.send('Network.setCookie', { name: 'sessionid', value: 'baska', domain: '.instagram.com', path: '/', secure: true });
    await waitFor(async () => (await s.cdp.evaluate('window.vaultclip.browse.state()')).signedIn.includes('x'), { label: 'oturum görülmeli' });
    await ui.click('$nav-downloads');
    await ui.click('$job[data-status=failed] $job-retry');
    await jobDone(ui, '4030000001');
    const withCookies = s.engineCalls().filter((a) => a.includes('--cookies') && a.at(-1).includes('4030000001'));
    assert.ok(withCookies.length > 0);
    assert.equal(fs.existsSync(withCookies[0][withCookies[0].indexOf('--cookies') + 1]), false, 'geçici oturum dosyası silinmeli');
    assert.equal(s.engineCalls().some((a) => a.includes('--cookies') && !a.at(-1).includes('4030000001')), false, 'oturum yalnız gerektiğinde kullanılır');
  });
});

describe('Takip', { skip: packaged }, () => {
  const s = new Session('takip');
  let ui;
  before(async () => ({ ui } = await s.start()));
  after(() => s.end());
  const saved = async () => (await libraryOf(ui)).filter((i) => i.source === 'follow').length;

  test('X ve Instagram profilleri nedeniyle reddedilir', async () => {
    await ui.click('$nav-follow');
    for (const [link, text] of [['https://x.com/naval', 'X profilleri'], ['instagram.com/nasa', 'Instagram profilleri'], ['merhaba', 'profil linki değil']]) {
      await ui.fill('$follow-link', link);
      await ui.click('$follow-add');
      await ui.waitText('$follow-problem', text);
    }
  });

  test('eski videolardan seçilen kadarı, sonra yalnız yeniler gelir', async () => {
    fs.writeFileSync(s.profilesFile, '20');
    await ui.fill('$follow-link', 'tiktok.com/@mavisu');
    await ui.click('.follow-options [data-value="10"]');
    await ui.click('$follow-add');
    await ui.wait('$creator');
    await waitFor(async () => (await saved()) === 10, { timeoutMs: 60000, label: '10 eski video' });
    await ui.waitText('$creator', '10 video geldi');
    fs.writeFileSync(s.profilesFile, '23');
    await ui.click('$creator-more');
    await ui.click('$creator-check');
    await waitFor(async () => (await saved()) === 13, { timeoutMs: 40000, label: '3 yeni video' });
    await ui.fill('$follow-link', 'https://www.tiktok.com/@mavisu?lang=tr');
    await ui.click('$follow-add');
    await ui.waitText('$follow-problem', 'zaten takip ediyorsun');
  });

  test('duraklatılır; bırakmak basılı tutmayı ister ve videolar kalır', async () => {
    await ui.click('$creator-switch');
    await ui.wait('$creator[data-enabled=false]');
    await ui.click('$creator-more');
    await ui.hold('$creator-remove');
    await ui.wait('$follow-empty');
    assert.equal(await saved(), 13);
  });
});

describe('Lisans', { skip: packaged }, () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const s = new Session('lisans', { env: { VAULTCLIP_TEST_SALES: '1', VAULTCLIP_TEST_PUBLIC_KEY: publicKey.export({ format: 'jwk' }).x } });
  let ui;
  before(async () => ({ ui } = await s.start()));
  after(() => s.end());

  test('satış açıkken ücretsiz sınırlar geçerlidir, geçerli anahtar kaldırır', async () => {
    const { issue } = await import('../../tools/license/issue.mjs');
    await ui.click('$nav-phone');
    assert.equal(await ui.count('$phone-switch'), 0, 'telefon Pro’ya ait');
    await ui.click('.page.phone .btn-primary');
    await ui.wait('$licence');
    await ui.fill('$licence-key', 'VC2-uydurma.anahtar');
    await ui.click('$licence-activate');
    await ui.waitText('$licence', 'geçerli değil');
    const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
    await ui.fill('$licence-key', issue(other, 'Sahte'));
    await ui.click('$licence-activate');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await s.cdp.evaluate('window.vaultclip.license.state()')).pro, false, 'başka anahtarla imzalanan kabul edilmez');
    await new Promise((r) => setTimeout(r, 2600));
    await ui.fill('$licence-key', issue(privateKey.export({ type: 'pkcs8', format: 'pem' }), 'Deneme Kullanıcısı'));
    await ui.click('$licence-activate');
    await ui.waitText('#settings-about', 'Deneme Kullanıcısı adına etkin');
    await ui.click('$nav-phone');
    await ui.wait('$phone-switch');
  });
});

// The pull request workflow calls this file; there it brings the other offline suites along, so the phone
// page, the website and the extension are tested on Windows too (steps of their own: backlog VC-077).
if (process.env.CI && !packaged) for (const suite of ['phone', 'site', 'extension']) await import(`./${suite}.e2e.mjs`);

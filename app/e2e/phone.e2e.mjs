// The archive on a phone: the real app serves the page, a phone-sized Chrome (Edge on Windows) opens it
// the way a phone does after scanning the code. No internet: see smoke.e2e.mjs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertNoTempGrowth, openPhoneTab, startBrowser, stopBrowser, sweepStaleRoots, tempSnapshot, waitFor } from './lib/harness.mjs';
import { jobsOf, libraryOf, packaged, seedLibrary, Session, settingsOf } from './lib/session.mjs';
import { Ui } from './lib/ui.mjs';

let tempBefore;
before(() => {
  sweepStaleRoots();
  tempBefore = tempSnapshot();
});
after(() => assertNoTempGrowth(tempBefore));

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Telefon', { skip: packaged }, () => {
  const s = new Session('phone', {
    settings: { collections: ['Inbox', 'Tarif', 'Gezi'] },
    seed: (profile) =>
      seedLibrary(profile, [
        { title: 'Işıklı gece yürüyüşü', creatorHandle: '@geceisi', collection: 'Gezi', favorite: true },
        { title: 'Bir tencerede makarna', collection: 'Tarif' },
        { title: 'Dosyası taşınmış', missing: true },
        { title: 'Yalnız ses', format: 'mp3' },
        { title: 'Uzun GIF', format: 'gif' },
        ...Array.from({ length: 80 }, (_, i) => ({ title: `Eski video ${i}`, daysAgo: 10 + i }))
      ])
  });
  let ui;
  let browser;
  let phone;
  let address;
  const errors = [];

  const openPage = async (hash = '') => {
    const cdp = await openPhoneTab(browser.port, `${address}${hash}`);
    cdp.onEvent((method, e) => {
      if (method === 'Runtime.exceptionThrown') errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text);
    });
    await cdp.send('Runtime.enable');
    return new Ui(cdp);
  };
  /** A finger moving up or down the screen. */
  const swipe = async (from, to) => {
    const touch = (type, y) => phone.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
    await touch('touchStart', from);
    for (let i = 1; i <= 8; i += 1) await touch('touchMove', from + ((to - from) * i) / 8);
    await touch('touchEnd');
    // The page glides to rest; a tap before that only stops it, as on any phone.
    let last = -1;
    await waitFor(
      async () => {
        const top = await phone.run(() => document.querySelector('.feed').scrollTop);
        const still = top === last && top % 844 === 0;
        last = top;
        return still;
      },
      { label: 'kaydırma durmalı', intervalMs: 80, timeoutMs: 5000 }
    );
  };

  before(async () => {
    ({ ui } = await s.start());
    browser = await startBrowser({ profileDir: path.join(s.profile.root, 'browser'), port: 39360 });
  });
  after(async () => {
    phone?.cdp.close();
    if (browser) await stopBrowser(browser);
    await s.end();
    assert.deepEqual(errors, [], 'telefon sayfasında hata olmamalı');
  });

  test('kapalı başlar; açılınca kod ve adres görünür', async () => {
    await ui.click('$nav-phone');
    assert.equal((await ui.run(() => window.vaultclip.phone.state())).running, false);
    await ui.click('$phone-switch');
    await ui.wait('$phone-code');
    const qr = await ui.attr('$qr', 'data-text');
    address = qr.split('#')[0];
    assert.match(await ui.text('$phone-code'), /^[A-Z0-9]{8}$/);
    assert.equal(qr.split('#')[1], await ui.text('$phone-code'));
    assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  });

  test('yanlış kod nedenini söyler, doğru kod bağlar', async () => {
    phone = await openPage();
    await phone.wait('$connect');
    assert.equal(await phone.count('$tile'), 0, 'bağlanmadan video görünmez');
    await phone.fill('#code', 'YANLIS22');
    await phone.click('$connect-button');
    await phone.waitText('.problem', 'Kod tutmadı');
    await phone.fill('#code', (await ui.text('$phone-code')).toLowerCase());
    await phone.waitText('$connect-button', 'Bağlan');
    await phone.click('$connect-button');
    await phone.wait('$tile');
    await ui.waitText('$phone-device', 'Pixel 9 Pro');
  });

  test('arşiv sayfa sayfa gelir, satırlar ekrana oturur', async () => {
    assert.match(await phone.text('$count'), /85 video/);
    const layout = await phone.run(() => ({ over: document.documentElement.scrollWidth - innerWidth, rights: [...document.querySelectorAll('.wall-row')].slice(0, -1).map((r) => Math.round(r.lastElementChild.getBoundingClientRect().right)) }));
    assert.ok(layout.over <= 0, 'yana taşma olmamalı');
    assert.ok(layout.rights.every((r) => Math.abs(r - 376) <= 1), `satırlar sağ kenarda bitmeli: ${layout.rights}`);
    await waitFor(
      async () => {
        await phone.run(() => {
          const screen = document.querySelector('.screen');
          screen.scrollTop = screen.scrollHeight;
        });
        return (await phone.count('$tile')) === 85;
      },
      { label: 'son video' }
    );
    await phone.run(() => (document.querySelector('.screen').scrollTop = 0));
  });

  test('çentikli telefonda başlık ve arama düğmesi örtülmez', async () => {
    await phone.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34 } });
    const hit = await phone.run(() => {
      const over = (sel) => {
        const el = document.querySelector(sel);
        const r = el.getBoundingClientRect();
        return { top: r.top, seen: el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
      };
      return { title: over('.top h1'), search: over('[data-testid=search-open]'), tab: over('[data-testid=tab-send]') };
    });
    assert.ok(hit.title.top >= 62, `başlık durum çubuğunun altında olmalı: ${hit.title.top}`);
    assert.deepEqual([hit.title.seen, hit.search.seen, hit.tab.seen], [true, true, true]);
    await phone.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
  });

  test('arama ve koleksiyon süzgeci', async () => {
    await phone.click('$search-open');
    await phone.fill('$search', 'isikli gece');
    await waitFor(async () => (await phone.count('$tile')) === 1, { label: 'tek sonuç' });
    await phone.fill('$search', 'olmayan söz');
    await phone.waitText('$empty', '“olmayan söz”');
    await phone.click('$search-open');
    await waitFor(async () => (await phone.count('$tile')) >= 60, { label: 'tüm arşiv geri gelmeli' });
    const chip = (name) => phone.run((n) => [...document.querySelectorAll('[data-testid=chip]')].findIndex((c) => c.textContent === n), name);
    await phone.click('$chip', { index: await chip('Tarif') });
    await waitFor(async () => (await phone.count('$tile')) === 1, { label: 'Tarif' });
    await phone.click('$chip', { index: await chip('Favoriler') });
    await waitFor(async () => (await phone.attr('$tile', 'data-id')) === 'clip-0', { label: 'favori' });
    await phone.click('$chip', { index: await chip('Tümü') });
    await waitFor(async () => (await phone.count('$tile')) >= 60, { label: 'tümü' });
  });

  test('video tam ekran oynar, yukarı kaydırınca sıradaki gelir', async () => {
    await phone.click('$tile[data-id=clip-0]');
    await waitFor(() => phone.run(() => (document.querySelector('[data-testid=feed-video]')?.currentTime ?? 0) > 0.3), { label: 'oynamalı' });
    await phone.click('$feed-tap');
    assert.equal(await phone.run(() => document.querySelector('[data-testid=feed-video]').paused), true, 'dokununca durur');
    await swipe(640, 160);
    await waitFor(() => phone.run(() => document.querySelector('.feed-page[aria-hidden=false]')?.dataset.id === 'clip-1' && !document.querySelector('[data-testid=feed-video]').paused), { label: 'ikinci video oynamalı' });
    assert.equal(await phone.run(() => [...document.querySelectorAll('.feed video')].filter((v) => !v.paused).length), 1, 'aynı anda tek video');
  });

  test('favori bilgisayara işlenir', async () => {
    await phone.click('.feed-page[aria-hidden=false] $feed-heart');
    await waitFor(async () => (await libraryOf(ui)).find((i) => i.id === 'clip-1').favorite === true, { label: 'favori' });
    assert.equal(await phone.attr('.feed-page[aria-hidden=false] $feed-heart', 'aria-pressed'), 'true');
  });

  test('video telefona dosya olarak iner', async () => {
    const dir = path.join(s.profile.root, 'telefon');
    fs.mkdirSync(dir);
    await phone.cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
    await phone.click('.feed-page[aria-hidden=false] $feed-save');
    const original = fs.statSync(path.join(s.profile.downloadRoot, 'clip-1.mp4')).size;
    await waitFor(() => fs.readdirSync(dir).some((f) => f.endsWith('.mp4') && fs.statSync(path.join(dir, f)).size === original), { label: 'inen dosya' });
  });

  test('yeri değişmiş dosya bunu söyler, ses ve GIF açılır', async () => {
    await swipe(640, 160);
    await phone.waitText('.feed-page[data-id=clip-2]', 'yerinde değil');
    await swipe(640, 160);
    await waitFor(() => phone.run(() => document.querySelector('.feed-page[data-id=clip-3] video')?.readyState >= 2), { label: 'ses' });
    await swipe(640, 160);
    await waitFor(() => phone.run(() => document.querySelector('.feed-page[data-id=clip-4] img.feed-media')?.naturalWidth > 0), { label: 'gif' });
    await phone.click('$feed-close');
    await phone.gone('$feed');
    assert.ok((await phone.count('$tile')) >= 60, 'arşiv yerinde durur');
  });

  test('izlerken yeni video gelince ekrandaki değişmez; kapanınca odak izlenen videoya döner', async () => {
    await phone.click('$tile[data-id=clip-1]');
    await phone.wait('$feed-video');
    assert.equal(await phone.run(() => document.getElementById('root').inert), true, 'arkadaki sayfaya ulaşılmaz');
    await ui.run(() => window.vaultclip.enqueue({ url: 'https://x.com/baskasi/status/9100000' }));
    await waitFor(async () => (await jobsOf(ui)).some((j) => j.url.includes('9100000') && j.status === 'completed'), { timeoutMs: 40000, label: 'yeni video' });
    await pause(6500); // the page asks the computer every five seconds
    assert.equal(await phone.run(() => document.querySelector('.feed-page[aria-hidden=false]').dataset.id), 'clip-1');
    await phone.click('$feed-close');
    await phone.gone('$feed');
    await waitFor(() => phone.run(() => document.activeElement?.dataset.id === 'clip-1'), { label: 'odak' });
    await phone.waitText('$count', '86 video');
    // "Watch" has to find the clip whatever the archive was showing.
    const chip = await phone.run(() => [...document.querySelectorAll('[data-testid=chip]')].findIndex((c) => c.textContent === 'Gezi'));
    await phone.click('$chip', { index: chip });
    await waitFor(async () => (await phone.count('$tile')) === 1, { label: 'Gezi' });
  });

  test('gönderilen link bilgisayara iner ve telefonda izlenir', async () => {
    await phone.click('$tab-send');
    await phone.fill('$send-link', 'merhaba');
    await phone.click('$send-button');
    await phone.waitText('$send-problem', 'link');
    await phone.run(() => {
      const select = document.querySelector('[data-testid=send-collection]');
      select.value = 'Tarif';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await phone.fill('$send-link', 'Şuna bak https://x.com/telefon/status/9100001');
    await waitFor(async () => (await phone.attr('$send-button', 'data-phase')) === 'idle', { label: 'düğme hazır' });
    await phone.click('$send-button');
    await waitFor(async () => (await jobsOf(ui)).some((j) => j.url.includes('9100001') && j.status === 'completed'), { label: 'inmeli' });
    const item = (await libraryOf(ui)).find((i) => i.url.includes('9100001'));
    assert.equal(item.collection, 'Tarif');
    assert.ok(fs.existsSync(item.filePath));
    await phone.waitText('$sent', 'Arşivde');
    await phone.click('$sent-watch');
    await waitFor(() => phone.run((id) => document.querySelector('.feed-page[aria-hidden=false]')?.dataset.id === id, item.id), { label: 'yeni video açılmalı' });
    await phone.click('$feed-close');
    await phone.gone('$feed');
  });

  test('yeniden açılınca kod istemez; dil bilgisayarla aynıdır; hareketi azalt ayarına uyar', async () => {
    await phone.cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await phone.cdp.send('Page.reload');
    await phone.wait('$tile');
    await ui.cdp.evaluate(`window.vaultclip.updateSettings({ language: 'en' })`);
    assert.equal((await settingsOf(ui)).language, 'en');
    await phone.cdp.send('Page.reload');
    await phone.waitText('.top h1', 'Archive');
    await phone.click('$tile[data-id=clip-0]');
    await phone.wait('$feed-video');
    await pause(500);
    assert.equal(await phone.run(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0);
    await phone.click('$feed-close');
    await phone.gone('$feed');
  });

  test('düğmelerin adı vardır ve parmakla basılacak kadar büyüktür', async () => {
    const bad = await phone.run(() =>
      [...document.querySelectorAll('button, a, input, select')]
        .filter((el) => !el.closest('[inert]') && el.getClientRects().length)
        .map((el) => ({ name: el.getAttribute('aria-label') || el.textContent.trim() || el.labels?.[0]?.textContent, h: el.getBoundingClientRect().height, what: el.className || el.tagName }))
        .filter((x) => !x.name || x.h < 36)
    );
    assert.deepEqual(bad, []);
  });

  test('bilgisayar bağlantıyı kesince telefon kod ister', async () => {
    await ui.hold('$phone-forget');
    await ui.gone('$phone-device');
    await phone.wait('$connect', 15000);
  });

  test('QR ile açılan sayfa kendiliğinden bağlanır; telefon da bağlantıyı kesebilir', async () => {
    await ui.wait('$phone-code');
    const code = await ui.text('$phone-code');
    phone.cdp.close();
    phone = await openPage(`#${code}`);
    await phone.wait('$tile');
    assert.equal(await phone.run(() => location.hash), '', 'kod adreste kalmaz');
    await phone.click('$tab-send');
    await phone.hold('$leave');
    await phone.wait('$connect');
    await ui.gone('$phone-device');
  });

  test('bağlantı kapatılınca telefon neyi kontrol edeceğini söyler', async () => {
    await ui.wait('$phone-code');
    const code = await ui.text('$phone-code');
    await phone.fill('#code', code);
    await phone.click('$connect-button');
    await phone.wait('$tile');
    await ui.click('$phone-switch');
    await phone.wait('$off', 30000);
    assert.match(await phone.text('$off'), /same Wi-Fi|aynı Wi-Fi/);
    await ui.click('$phone-switch');
    await waitFor(async () => (await ui.run(() => window.vaultclip.phone.state())).running, { label: 'yeniden açılmalı' });
    await phone.click('$retry');
    await phone.wait('$tile');
  });
});

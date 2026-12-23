// The Android app against the real desktop app, in a running emulator or phone:
//   node mobile/e2e/android.mjs [--serial emulator-5580] [--pictures <folder>] [--apk <file>]
// Native screens are read with uiautomator and tapped with real touches; the archive page over DevTools.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cdp, waitFor } from '../../app/e2e/lib/harness.mjs';
import { Ui } from '../../app/e2e/lib/ui.mjs';
import { startComputer } from './computer.mjs';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'android');
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const APP = 'com.vaultclip.phone';
const DEVTOOLS = 47990;
const pictures = option('pictures', '');
const apk = option('apk', path.join(here, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'));
const run = (list, extra = {}) => spawnSync('adb', list, { encoding: 'utf-8', maxBuffer: 1 << 28, ...extra });
const serial = option('serial', run(['devices']).stdout.split('\n').find((l) => l.startsWith('emulator-') && l.endsWith('device'))?.split('\t')[0]);
assert.ok(serial, 'açık bir emülatör yok');
assert.ok(fs.existsSync(apk), `uygulama derlenmemiş: ${apk}`);
const adb = (...list) => {
  const res = run(['-s', serial, ...list]);
  if (res.status !== 0) throw new Error(`adb ${list.join(' ')}: ${res.stderr || res.stdout}`);
  return res.stdout.trim();
};
const shell = (...list) => adb('shell', ...list);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let step = 0;
const picture = (name) => {
  if (!pictures) return;
  fs.mkdirSync(pictures, { recursive: true });
  fs.writeFileSync(path.join(pictures, `${++step}-${name}.png`), run(['-s', serial, 'exec-out', 'screencap', '-p'], { encoding: 'buffer' }).stdout);
};

/** What is on the native screen: [{ text, id, enabled, x, y }]. */
const screen = () => {
  run(['-s', serial, 'shell', 'uiautomator', 'dump', '/sdcard/vc.xml']);
  const xml = run(['-s', serial, 'exec-out', 'cat', '/sdcard/vc.xml']).stdout;
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const get = (name) => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1] ?? '';
    const [x1, y1, x2, y2] = (get('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    const plain = (s) => s.replaceAll('&#8217;', '’').replaceAll('&amp;', '&').replaceAll('&quot;', '"');
    return { text: plain(get('text') || get('content-desc')), kind: get('class').split('.').pop(), enabled: get('enabled') === 'true', x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  });
};
const see = (text, timeoutMs = 60000) => waitFor(() => screen().find((n) => n.text === text || (text instanceof RegExp && text.test(n.text))), { label: `ekranda ${text}`, timeoutMs, intervalMs: 700 });
const tap = async (text) => {
  let last = '';
  const spot = await waitFor(
    () => {
      const node = screen().find((n) => n.text === text && n.enabled);
      const now = node && `${node.x},${node.y}`;
      const still = now && now === last;
      last = now;
      return still ? node : null;
    },
    { label: `${text} düğmesi`, timeoutMs: 60000, intervalMs: 400 }
  );
  shell('input', 'tap', spot.x, spot.y);
};
const field = async (index, value) => {
  const box = () => screen().filter((n) => n.kind === 'EditText')[index];
  // A busy emulator drops letters; a person would see it and type again.
  for (let tries = 0; tries < 4; tries += 1) {
    const spot = await waitFor(box, { label: `${index}. alan`, timeoutMs: 60000 });
    shell('input', 'tap', spot.x, spot.y);
    await pause(500);
    shell('input', 'keycombination', '113', '29');
    shell('input', 'keyevent', '67');
    shell('input', 'text', value);
    await pause(300);
    if (box()?.text === value) return;
  }
  throw new Error(`alana yazılamadı: ${value}`);
};
const back = () => shell('input', 'keyevent', '4');
const open = () => shell('am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const share = (text) => shell('am', 'start', '-W', '-n', `${APP}/.ShareActivity`, '-a', 'android.intent.action.SEND', '-t', 'text/plain', '--es', 'android.intent.extra.TEXT', `'${text}'`);

/** The page inside the app. */
const archive = async () => {
  const cdp = await waitFor(
    async () => {
      const pid = run(['-s', serial, 'shell', 'pidof', APP]).stdout.trim();
      if (!pid) return null;
      adb('forward', `tcp:${DEVTOOLS}`, `localabstract:webview_devtools_remote_${pid}`);
      const list = await fetch(`http://127.0.0.1:${DEVTOOLS}/json`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => []);
      return list.some((p) => p.url.includes(computer.address)) ? Cdp.connectPage(DEVTOOLS, (p) => p.url.includes(computer.address)) : null;
    },
    { label: 'arşiv sayfası açılmalı', timeoutMs: 90000, intervalMs: 800 }
  );
  const page = new Ui(cdp);
  await page.wait('$tile', 60000);
  return page;
};
const done = (text) => console.log(`✔ ${text}`);

const computer = await startComputer();
try {
  run(['-s', serial, 'uninstall', APP]);
  adb('install', '-r', apk);
  shell('cmd', 'locale', 'set-app-locales', APP, '--locales', 'tr');
  adb('reverse', `tcp:${computer.phonePort}`, `tcp:${computer.phonePort}`);

  // Cards that close by themselves stay long enough for this slow way of reading the screen.
  shell('settings', 'put', 'secure', 'accessibility_non_interactive_ui_timeout_ms', '20000');
  open();
  await see('Bilgisayarını bağla.');
  picture('baglan');
  await tap('Elle yaz');
  await see('Adres');
  assert.equal(screen().find((n) => n.text === 'Bağlan').enabled, false, 'boşken bağlanılmaz');
  await field(0, 'example.com:80');
  await field(1, computer.code);
  assert.equal(screen().find((n) => n.text === 'Bağlan').enabled, false, 'ev ağı dışındaki adres kabul edilmez');
  await field(0, computer.address);
  await field(1, 'YANLIS22');
  back();
  await tap('Bağlan');
  await see('Kod tutmadı. Bilgisayardaki kodu kontrol et.');
  picture('yanlis-kod');
  await field(1, computer.code);
  back();
  await tap('Bağlan');
  let page = await archive();
  assert.equal((await computer.devices()).length, 1, 'bilgisayar telefonu listelemeli');
  await waitFor(() => page.run(() => document.querySelector('[data-testid=tile] img')?.dataset.shown === 'true'), { label: 'küçük resimler', timeoutMs: 60000 });
  picture('arsiv');
  done('elle yazılan kodla bağlandı, yanlış kod ve yabancı adres reddedildi');

  page.cdp.close();
  shell('am', 'force-stop', APP);
  open();
  page = await archive();
  assert.doesNotMatch(await page.run(() => location.href), /#t=/, 'anahtar adreste kalmamalı');
  await page.click('$tile[data-id=demo-sea]');
  await waitFor(() => page.run(() => (document.querySelector('[data-testid=feed-video]')?.currentTime ?? 0) > 0.3), { label: 'video oynamalı', timeoutMs: 60000 });
  picture('izleme');
  done('yeniden açılınca bilgisayarı hatırladı, video oynadı');

  // Left by the run before this one: the gallery outlives the app.
  shell('content', 'delete', '--uri', 'content://media/external/video/media', '--where', `"_display_name LIKE 'Bugünün son dakikası%'"`);
  const before = shell('content', 'query', '--uri', 'content://media/external/video/media', '--projection', '_display_name');
  assert.doesNotMatch(before, /Bugünün son dakikası/);
  await page.click('.feed-page[aria-hidden=false] $feed-save');
  const saved = await waitFor(() => /_display_name=Bugünün son dakikası[^\n]*/.exec(shell('content', 'query', '--uri', 'content://media/external/video/media', '--projection', '_display_name:relative_path:_size:is_pending'))?.[0], { label: 'video galeride olmalı', timeoutMs: 60000 });
  assert.match(saved, /relative_path=Movies\/VaultClip\//);
  assert.match(saved, /is_pending=0/);
  const size = Number(shell('stat', '-c', '%s', "'/sdcard/Movies/VaultClip/Bugünün son dakikası.mp4'"));
  assert.equal(size, await computer.sizeOf('demo-sea'), 'dosyanın tamamı gelmeli');
  done(`video galeriye kaydedildi (${size} bayt)`);
  back();
  await page.gone('$feed-video');
  done('geri tuşu videoyu kapattı, uygulama açık kaldı');
  page.cdp.close();

  share('Şuna bak https://x.com/telefon/status/9100001');
  await see('Bilgisayarına gönderildi');
  picture('paylas');
  await computer.arrived('9100001');
  back();
  done('paylaşılan link bilgisayara indi');
  share('merhaba');
  await see('Gönderilemedi');
  await see(/link/i); // the computer's own words
  back();
  done('linksiz paylaşım nedenini söyledi');

  await computer.reachable(false);
  share('https://x.com/telefon/status/9100002');
  await see('Bilgisayarına ulaşılamadı', 90000);
  picture('uzakta');
  back();
  shell('am', 'force-stop', APP);
  open();
  await see('Bilgisayarına ulaşılamıyor.', 90000);
  picture('kapali');
  assert.equal((await computer.jobs()).some((j) => j.url.includes('9100002')), false);
  await computer.reachable(true);
  await tap('Tekrar dene');
  page = await archive();
  await computer.arrived('9100002');
  done('bilgisayar kapalıyken link saklandı, açılınca gitti');

  await page.click('$tab-send');
  await page.hold('$leave', 1800).catch(() => {}); // the page is gone before the finger lifts
  await see('Bilgisayarını bağla.');
  await waitFor(async () => (await computer.devices()).length === 0, { label: 'bilgisayar da unutmalı' });
  page.cdp.close();
  share('https://x.com/telefon/status/9100003');
  await see('Bağlı bilgisayar yok');
  back();
  done('bağlantı iki tarafta da kesildi');

  const crashes = shell('logcat', '-d', '-b', 'crash', '--pid', '0').includes(APP);
  assert.equal(crashes || adb('logcat', '-d', '-b', 'crash').includes(APP), false, 'uygulama hiç çökmemeli');
  done('çökme yok');
} catch (e) {
  picture('hata');
  throw e;
} finally {
  run(['-s', serial, 'shell', 'settings', 'delete', 'secure', 'accessibility_non_interactive_ui_timeout_ms']);
  run(['-s', serial, 'reverse', '--remove-all']);
  run(['-s', serial, 'forward', '--remove', `tcp:${DEVTOOLS}`]);
  await computer.stop();
}

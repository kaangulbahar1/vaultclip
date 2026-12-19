// Hardening sprint 1: ağsız birim testleri — IPC/köprü/kuyruk korumaları ve çerez tarayıcısı budaması.
// Derlenmiş ana süreç modüllerini (dist-electron) saf Node ortamında doğrular.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guards = require(path.join(appDir, 'dist-electron', 'electron', 'guards.js'));
const cookies = require(path.join(appDir, 'dist-electron', 'shared', 'cookies.js'));

describe('güvenlik korumaları (guards)', () => {
  test('isInsideDir kök içini kabul eder, dışarı kaçışı ve null baytı reddeder', () => {
    const root = 'C:\\Users\\a\\Videos\\VaultClip';
    assert.equal(guards.isInsideDir(root, root, 'win32'), true);
    assert.equal(guards.isInsideDir(`${root}\\TikTok\\x.mp4`, root, 'win32'), true);
    assert.equal(guards.isInsideDir('c:\\users\\A\\videos\\vaultclip\\x.mp4', root, 'win32'), true);
    assert.equal(guards.isInsideDir(`${root}\\..\\evil.exe`, root, 'win32'), false);
    assert.equal(guards.isInsideDir('C:\\Users\\a\\Videos\\VaultClipEvil\\x.mp4', root, 'win32'), false);
    assert.equal(guards.isInsideDir('D:\\x.mp4', root, 'win32'), false);
    assert.equal(guards.isInsideDir(`${root}\\x.mp4\0.exe`, root, 'win32'), false);
    assert.equal(guards.isInsideDir('', root, 'win32'), false);
    assert.equal(guards.isInsideDir(`${root}\\..foo\\x.mp4`, root, 'win32'), true);
    assert.equal(guards.isInsideDir(`${root}\\..`, root, 'win32'), false);
    assert.equal(guards.isInsideDir('/home/a/dl/x.mp4', '/home/a/dl', 'linux'), true);
    assert.equal(guards.isInsideDir('/home/a/DL/x.mp4', '/home/a/dl', 'linux'), false);
  });

  test('isAllowedUserFile yalnız indirme kökünü ve kütüphane dosyalarını kabul eder', () => {
    const root = 'C:\\dl';
    const lib = ['E:\\old\\clip.mp4'];
    assert.equal(guards.isAllowedUserFile('C:\\dl\\X\\a.mp4', root, lib, 'win32'), true);
    assert.equal(guards.isAllowedUserFile('e:\\OLD\\clip.mp4', root, lib, 'win32'), true);
    assert.equal(guards.isAllowedUserFile('C:\\Windows\\System32\\calc.exe', root, lib, 'win32'), false);
    assert.equal(guards.isAllowedUserFile('\\\\server\\share\\a.exe', root, lib, 'win32'), false);
    assert.equal(guards.isAllowedUserFile(42, root, lib, 'win32'), false);
  });

  test('isSafeExternalUrl yalnız http(s) bağlantılarını geçirir', () => {
    assert.equal(guards.isSafeExternalUrl('https://x.com/a/status/1'), true);
    assert.equal(guards.isSafeExternalUrl('http://example.com'), true);
    assert.equal(guards.isSafeExternalUrl('file:///C:/Windows/calc.exe'), false);
    assert.equal(guards.isSafeExternalUrl('javascript:alert(1)'), false);
    assert.equal(guards.isSafeExternalUrl('ms-msdt:/id'), false);
    assert.equal(guards.isSafeExternalUrl('not a url'), false);
    assert.equal(guards.isSafeExternalUrl(`https://a.com/${'x'.repeat(3000)}`), false);
  });

  test('isLoopbackHost DNS rebinding Host başlıklarını reddeder', () => {
    assert.equal(guards.isLoopbackHost('127.0.0.1:47821', 47821), true);
    assert.equal(guards.isLoopbackHost('LOCALHOST:47821', 47821), true);
    assert.equal(guards.isLoopbackHost('evil.example:47821', 47821), false);
    assert.equal(guards.isLoopbackHost('127.0.0.1:1', 47821), false);
    assert.equal(guards.isLoopbackHost(undefined, 47821), false);
    assert.equal(guards.isLoopbackHost('127.0.0.1:47821', null), false);
  });

  test('RateLimiter pencere başına sınırı uygular ve pencere geçince açar', () => {
    const limiter = new guards.RateLimiter(3, 1000);
    assert.deepEqual([0, 10, 20, 30].map((t) => limiter.allow('k', t)), [true, true, true, false]);
    assert.equal(limiter.allow('other', 30), true);
    assert.equal(limiter.allow('k', 1001), true);
  });

  test('clean* eklentiden gelen biçim, koleksiyon ve etiketleri düzeltir', () => {
    assert.equal(guards.cleanFormat('mp3', 'mp4'), 'mp3');
    assert.equal(guards.cleanFormat('exe', 'mp4'), 'mp4');
    assert.equal(guards.cleanFormat(undefined, 'gif'), 'gif');
    assert.equal(guards.cleanCollection('  Memes ', 'Inbox'), 'Memes');
    assert.equal(guards.cleanCollection({}, 'Inbox'), 'Inbox');
    assert.equal(guards.cleanCollection('x'.repeat(100), 'Inbox').length, 60);
    assert.deepEqual(guards.cleanTags(['a', 1, ' b ', '', null]), ['a', 'b']);
    assert.equal(guards.cleanTags(Array.from({ length: 50 }, (_, i) => `t${i}`)).length, 20);
    assert.deepEqual(guards.cleanTags('a,b'), []);
  });
});

describe('çerez tarayıcısı budaması', () => {
  test('Windows yalnız Firefox sunar, kayıtlı Chrome yok sayılır', () => {
    assert.deepEqual(cookies.cookieBrowsersFor('win32'), ['none', 'firefox']);
    assert.ok(cookies.cookieBrowsersFor('darwin').includes('safari'));
    assert.equal(cookies.effectiveCookieBrowser('chrome', 'win32'), null);
    assert.equal(cookies.effectiveCookieBrowser('firefox', 'win32'), 'firefox');
    assert.equal(cookies.effectiveCookieBrowser('chrome', 'darwin'), 'chrome');
    assert.equal(cookies.effectiveCookieBrowser('none', 'darwin'), null);
  });
});

describe('köprü link denetimi (QA F2/F3)', () => {
  const { linkProblem } = require(path.join(appDir, 'dist-electron', 'shared', 'links.js'));

  test('video linkini geçirir, profil/desteklenmeyen/sayfa dışı linkleri anlaşılır nedenle reddeder', () => {
    assert.equal(linkProblem('https://x.com/CAF_Online/status/1349365911120195585', 'tr'), null);
    assert.equal(linkProblem('https://www.tiktok.com/@khaby.lame/video/7255327059302419738', 'en'), null);
    assert.equal(linkProblem('x.com/CAF_Online/status/1349365911120195585', 'tr'), null);
    assert.match(linkProblem('https://x.com/naval', 'tr'), /videoya gitmiyor/);
    assert.match(linkProblem('https://example.com/a', 'tr'), /desteklenmiyor: example\.com/);
    assert.match(linkProblem('https://example.com/a', 'en'), /isn't supported: example\.com/);
    assert.match(linkProblem('chrome-extension://abc/popup.html', 'tr'), /video linki değil/);
    assert.match(linkProblem('', 'en'), /not a video link/);
  });

  test('ret nedeni tarayıcı dilinde (QA 1.2.1 F1): tr* Türkçe, başka dil İngilizce, dil yoksa uygulamanın dili', () => {
    const { bridgeLanguage } = require(path.join(appDir, 'dist-electron', 'shared', 'links.js'));
    assert.equal(bridgeLanguage('tr', 'en'), 'tr');
    assert.equal(bridgeLanguage('tr-TR', 'en'), 'tr');
    assert.equal(bridgeLanguage('TR_tr', 'en'), 'tr');
    assert.equal(bridgeLanguage('en-US', 'tr'), 'en');
    assert.equal(bridgeLanguage('fr', 'tr'), 'en');
    assert.equal(bridgeLanguage('de-DE', 'tr'), 'en');
    assert.equal(bridgeLanguage('trk', 'tr'), 'en');
    // An extension from 1.2.0 sends no language: keep the app's.
    assert.equal(bridgeLanguage(undefined, 'tr'), 'tr');
    assert.equal(bridgeLanguage('', 'en'), 'en');
    assert.equal(bridgeLanguage(42, 'tr'), 'tr');
    assert.equal(bridgeLanguage(['tr'], 'en'), 'en');
  });
});

describe('IPC ayar ve kütüphane yamaları (sertleştirme #2)', () => {
  const current = {
    downloadRoot: 'C:\\Users\\u\\Videos\\VaultClip',
    organizationPreset: 'platform_creator_month',
    defaultCollection: 'Inbox',
    defaultFormat: 'mp4',
    collections: ['Inbox'],
    rules: [],
    autoWatchClipboard: false,
    autoDownloadOnPaste: true,
    minimizeToTray: true,
    notifyOnComplete: true,
    launchAtStartup: false,
    cookiesBrowser: 'none',
    cookiesFilePath: '',
    quality: 'best',
    bridgePort: 47821,
    language: 'tr'
  };
  const none = { folders: new Set(), cookieFiles: new Set() };

  test('bilinen anahtarlar doğru türle geçer, bilinmeyen ve yanlış türde olanlar düşer', () => {
    const out = guards.cleanSettingsPatch(
      {
        language: 'en',
        quality: '720p',
        minimizeToTray: false,
        autoWatchClipboard: 'yes',
        organizationPreset: 'evil',
        bridgePort: 1,
        cookiesBrowser: 'chrome',
        rules: [{ id: '1', match: ' naval ', collection: 'Fikir' }],
        collections: ['Inbox', ' Fikir ', 'Inbox'],
        __proto__x: 1
      },
      current,
      none
    );
    assert.deepEqual(out, {
      language: 'en',
      quality: '720p',
      minimizeToTray: false,
      cookiesBrowser: 'chrome',
      rules: [{ id: '1', match: 'naval', collection: 'Fikir' }],
      collections: ['Inbox', 'Fikir']
    });
    assert.deepEqual(guards.cleanSettingsPatch(null, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch('x', current, none), {});
  });

  test('liste alanı ya bütün kabul edilir ya hiç: kötü bir öğe güncellemeyi reddeder, hiçbir şey kırpılmaz', () => {
    const long = 'a'.repeat(61);
    assert.deepEqual(guards.cleanSettingsPatch({ collections: ['Inbox', long] }, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch({ collections: ['Inbox', 5] }, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch({ collections: ['Inbox', '  '] }, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch({ collections: [] }, current, none), {});
    assert.deepEqual(
      guards.cleanSettingsPatch({ rules: [{ id: '1', match: 'a', collection: 'Inbox' }, { id: 2, match: 'x', collection: 'y' }] }, current, none),
      {}
    );
    assert.deepEqual(guards.cleanSettingsPatch({ rules: [{ id: '1', match: 'b'.repeat(101), collection: 'Inbox' }] }, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch({ rules: [] }, current, none), { rules: [] });
  });

  test('eski sürümden kalan uzun ad ve kural sonraki düzenlemeyi engellemez, olduğu gibi kalır', () => {
    const long = 'x'.repeat(80);
    const oldRule = { id: 'old', match: 'm'.repeat(150), collection: long };
    const withOld = { ...current, collections: ['Inbox', long], rules: [oldRule] };
    assert.deepEqual(guards.cleanSettingsPatch({ collections: ['Inbox', long, 'Yeni'] }, withOld, none), {
      collections: ['Inbox', long, 'Yeni']
    });
    assert.deepEqual(
      guards.cleanSettingsPatch({ rules: [oldRule, { id: 'n', match: 'naval', collection: 'Yeni' }] }, withOld, none),
      { rules: [oldRule, { id: 'n', match: 'naval', collection: 'Yeni' }] }
    );
  });

  test('indirme klasörü yalnız iletişim kutusundan gelirse ya da değişmediyse kabul edilir', () => {
    assert.deepEqual(guards.cleanSettingsPatch({ downloadRoot: 'C:\\' }, current, none), {});
    assert.deepEqual(guards.cleanSettingsPatch({ downloadRoot: current.downloadRoot }, current, none), {
      downloadRoot: current.downloadRoot
    });
    const picked = { folders: new Set(['D:\\Videos']), cookieFiles: new Set() };
    assert.deepEqual(guards.cleanSettingsPatch({ downloadRoot: 'D:\\Videos' }, current, picked), { downloadRoot: 'D:\\Videos' });
  });

  test('uzun eski koleksiyona kural eklenebilir; sınırın üstündeki eski liste küçültülebilir', () => {
    const long = 'y'.repeat(80);
    const withOld = { ...current, collections: ['Inbox', long] };
    assert.deepEqual(guards.cleanSettingsPatch({ rules: [{ id: 'r', match: 'naval', collection: long }] }, withOld, none), {
      rules: [{ id: 'r', match: 'naval', collection: long }]
    });
    assert.deepEqual(guards.cleanSettingsPatch({ rules: [{ id: 'r', match: 'naval', collection: 'z'.repeat(61) }] }, withOld, none), {});
    const many = Array.from({ length: 1005 }, (_, i) => `C${i}`);
    const big = { ...current, collections: many };
    assert.deepEqual(guards.cleanSettingsPatch({ collections: many.slice(0, 1004) }, big, none), { collections: many.slice(0, 1004) });
    assert.deepEqual(guards.cleanSettingsPatch({ collections: [...many, 'yeni'] }, big, none), {});
  });

  test('çerez dosyası: boş, değişmemiş ya da iletişim kutusundan; başka her yol reddedilir', () => {
    const picked = { folders: new Set(), cookieFiles: new Set(['C:\\picked.txt']) };
    assert.deepEqual(guards.cleanSettingsPatch({ cookiesFilePath: 'C:\\Windows\\win.ini' }, current, picked), {});
    assert.deepEqual(guards.cleanSettingsPatch({ cookiesFilePath: '\\\\server\\share\\cookies.txt' }, current, picked), {});
    assert.deepEqual(guards.cleanSettingsPatch({ cookiesFilePath: '' }, current, picked), { cookiesFilePath: '' });
    assert.deepEqual(guards.cleanSettingsPatch({ cookiesFilePath: 'C:\\picked.txt' }, current, picked), {
      cookiesFilePath: 'C:\\picked.txt'
    });
    const withCookies = { ...current, cookiesFilePath: 'C:\\old\\cookies.txt' };
    assert.deepEqual(guards.cleanSettingsPatch({ cookiesFilePath: 'C:\\old\\cookies.txt' }, withCookies, none), {
      cookiesFilePath: 'C:\\old\\cookies.txt'
    });
  });

  test('kütüphane yaması yalnız koleksiyonu değiştirir; dosya yolu asla', () => {
    assert.deepEqual(guards.cleanLibraryPatch({ collection: ' Fikir ', filePath: 'C:\\Windows\\notepad.exe' }), {
      collection: 'Fikir'
    });
    assert.deepEqual(guards.cleanLibraryPatch({ filePath: 'C:\\x' }), {});
    assert.deepEqual(guards.cleanLibraryPatch({ collection: '' }), {});
    assert.deepEqual(guards.cleanLibraryPatch(undefined), {});
  });
});

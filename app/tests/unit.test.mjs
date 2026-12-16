// VaultClip derlenmiş ana süreç modülleri için ağsız birim testleri.
// organizer, downloader, iconData ve bridge davranışlarını saf Node ortamında doğrular.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDir = path.join(appDir, 'dist-electron', 'electron');

const organizer = require(path.join(electronDir, 'organizer.js'));
const downloader = require(path.join(electronDir, 'downloader.js'));
const bridge = require(path.join(electronDir, 'bridge.js'));

describe('organizer', () => {
  test('detectPlatform bağlantı adreslerini doğru platforma eşler', () => {
    const cases = [
      ['https://x.com/CAF_Online/status/1349365911120195585', 'twitter'],
      ['https://twitter.com/CAF_Online/status/1349365911120195585', 'twitter'],
      ['https://mobile.twitter.com/CAF_Online/status/1349365911120195585', 'twitter'],
      ['https://www.instagram.com/reel/CDUMkliABpa/', 'instagram'],
      ['https://vm.tiktok.com/ZMabc123/', 'tiktok'],
      ['https://www.tiktok.com/@khaby.lame/video/7255327059302419738', 'tiktok'],
      ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
      ['https://www.reddit.com/r/test/comments/abc123/baslik/', 'reddit'],
      ['https://example.com/video', 'other'],
      ['bozuk url', 'other']
    ];
    for (const [url, expected] of cases) {
      assert.equal(organizer.detectPlatform(url), expected, url);
    }
  });

  test('isSupportedSocialUrl sosyal video linklerini ayırt eder', () => {
    assert.equal(
      organizer.isSupportedSocialUrl('https://x.com/CAF_Online/status/1349365911120195585'),
      true
    );
    assert.equal(organizer.isSupportedSocialUrl('https://x.com/CAF_Online'), false);
    assert.equal(
      organizer.isSupportedSocialUrl('https://www.instagram.com/reel/CDUMkliABpa/'),
      true
    );
    assert.equal(organizer.isSupportedSocialUrl('https://www.instagram.com/p/ABC123xyz/'), true);
    assert.equal(organizer.isSupportedSocialUrl('https://www.instagram.com/clippedinandfree/'), false);
    assert.equal(
      organizer.isSupportedSocialUrl('https://www.tiktok.com/@khaby.lame/video/7255327059302419738'),
      true
    );
    assert.equal(organizer.isSupportedSocialUrl('https://vm.tiktok.com/ZMabc123/'), true);
  });

  test('extractVideoKey video kimliğini çıkarır ve sorgu dizgesinden etkilenmez', () => {
    const xUrl = 'https://x.com/CAF_Online/status/1349365911120195585';
    const igUrl = 'https://www.instagram.com/reel/CDUMkliABpa/';
    const tiktokUrl = 'https://www.tiktok.com/@khaby.lame/video/7255327059302419738';

    assert.equal(
      organizer.extractVideoKey(xUrl, organizer.detectPlatform(xUrl)),
      'twitter:1349365911120195585'
    );
    assert.equal(
      organizer.extractVideoKey(igUrl, organizer.detectPlatform(igUrl)),
      'instagram:CDUMkliABpa'
    );
    assert.equal(
      organizer.extractVideoKey(tiktokUrl, organizer.detectPlatform(tiktokUrl)),
      'tiktok:7255327059302419738'
    );

    const xWithQuery = `${xUrl}?s=20`;
    const igWithQuery = `${igUrl}?s=20`;
    const tiktokWithQuery = `${tiktokUrl}?s=20`;
    assert.equal(
      organizer.extractVideoKey(xWithQuery, organizer.detectPlatform(xWithQuery)),
      'twitter:1349365911120195585'
    );
    assert.equal(
      organizer.extractVideoKey(igWithQuery, organizer.detectPlatform(igWithQuery)),
      'instagram:CDUMkliABpa'
    );
    assert.equal(
      organizer.extractVideoKey(tiktokWithQuery, organizer.detectPlatform(tiktokWithQuery)),
      'tiktok:7255327059302419738'
    );
  });

  test('sanitizeSegment yasak karakterleri kaldırır, fallback ve uzunluk sınırını uygular', () => {
    assert.equal(organizer.sanitizeSegment('a<b>c:d"e/f\\g|h?i*j'), 'abcdefghij');
    assert.equal(organizer.sanitizeSegment('   ', 'fallback'), 'fallback');
    assert.equal(organizer.sanitizeSegment('???', 'fallback'), 'fallback');
    assert.equal(organizer.sanitizeSegment('abcdefghijklmnopqrstuvwxyz', 'fallback', 10), 'abcdefghij');
    assert.equal(organizer.sanitizeSegment('x'.repeat(100), 'fallback').length, 70);
  });

  test('normalizeCreatorHandle @ işaretini düzenler ve boşta platform varsayılanı kullanır', () => {
    assert.equal(organizer.normalizeCreatorHandle('@@ali', 'twitter'), '@ali');
    assert.equal(organizer.normalizeCreatorHandle('', 'twitter'), '@twitter_user');
    assert.equal(organizer.normalizeCreatorHandle(undefined, 'tiktok'), '@tiktok_user');
    assert.equal(organizer.normalizeCreatorHandle('@@', 'instagram'), '@instagram_user');
  });

  test('buildOrganizedPath dört preset için klasör yapısını ve dosya adını üretir', () => {
    const downloadRoot = path.join(os.tmpdir(), 'vaultclip-unit-dl');
    const baseInput = {
      downloadRoot,
      platform: 'twitter',
      creatorHandle: '@creator',
      collection: 'Inspiration',
      title: 'Harika Video',
      shortId: 'abc123',
      extension: 'mp4',
      date: new Date(2024, 6, 5, 12, 0, 0)
    };
    const expectedFileName = '2024-07-05_Harika Video_abc123.mp4';
    const cases = [
      ['platform_creator', path.join(downloadRoot, 'X-Twitter', '@creator')],
      [
        'collection_platform_creator',
        path.join(downloadRoot, 'Inspiration', 'X-Twitter', '@creator')
      ],
      ['date_platform', path.join(downloadRoot, '2024-07', 'X-Twitter')],
      [
        'platform_creator_month',
        path.join(downloadRoot, 'X-Twitter', '@creator', '2024-07')
      ]
    ];

    for (const [preset, expectedDir] of cases) {
      const result = organizer.buildOrganizedPath({ ...baseInput, preset });
      assert.equal(result.dir, expectedDir, preset);
      assert.equal(result.fileName, expectedFileName, preset);
      assert.equal(result.fullPath, path.join(expectedDir, expectedFileName), preset);
    }
  });
});

describe('shared/links', () => {
  const links = require(path.join(appDir, 'dist-electron', 'shared', 'links.js'));

  test('checkLinks desteklenen ve desteklenmeyen linkleri sınıflandırır', () => {
    const unsupported = links.checkLinks('https://example.com/foo');
    assert.equal(unsupported.checks.length, 1);
    assert.equal(unsupported.checks[0].status, 'unsupported_site');

    const shorthand = links.checkLinks('x.com/naval/status/123');
    assert.equal(shorthand.checks.length, 1);
    assert.equal(shorthand.checks[0].url, 'https://x.com/naval/status/123');
    assert.equal(shorthand.checks[0].status, 'ok');

    const notVideo = links.checkLinks('https://x.com/naval');
    assert.equal(notVideo.checks.length, 1);
    assert.equal(notVideo.checks[0].status, 'not_a_video');

    const text = links.checkLinks('merhaba dünya');
    assert.equal(text.checks.length, 0);
    assert.equal(text.hasNonLinkText, true);

    const duplicate = links.checkLinks(
      'https://www.tiktok.com/@a/video/1 https://www.tiktok.com/@a/video/1'
    );
    assert.equal(duplicate.checks.length, 1);
  });
});

describe('downloader', () => {
  test('friendlyError kategorileri tr ve en için anlaşılır metne çevirir', () => {
    const categories = [
      {
        raw: 'ERROR: login required to view this post',
        tr: 'yalnız giriş yapınca',
        en: 'only visible when logged in'
      },
      {
        raw: 'ERROR: The video is not available in your country',
        tr: 'bölgede engelli',
        en: 'blocked in your region'
      },
      {
        raw: 'ERROR: No video could be found in this tweet',
        tr: 'Bu gönderide video yok',
        en: 'No video found'
      },
      {
        raw: 'ERROR: This video is private',
        tr: 'gizli',
        en: 'private'
      },
      {
        raw: 'ERROR: Unable to download webpage: timed out',
        tr: 'İnternete bağlanılamadı',
        en: "Couldn't connect"
      },
      {
        raw: 'ERROR: [TikTok] 7255327059302419738: Unable to download webpage: Failed to perform, curl: (7) Failed to connect to www.tiktok.com:443 over proxy 127.0.0.1 after 0 ms: Could not connect to server.',
        tr: 'İnternete bağlanılamadı',
        en: "Couldn't connect"
      },
      {
        raw: 'ERROR: [generic] foo: Unable to download webpage: HTTP Error 404: Not Found (caused by <HTTPError 404: Not Found>)',
        tr: 'Video bulunamadı',
        en: 'Video not found'
      },
      {
        raw: 'ERROR: [TikTok] 1: Your IP address is blocked from accessing this post',
        tr: 'silinmiş, gizli ya da bölgende engelli',
        en: 'deleted, private or blocked'
      },
      {
        raw: 'Download engine (yt-dlp) could not be installed. Check your internet connection and try again.',
        tr: 'İndirme motoru kurulamadı',
        en: "download engine couldn't be installed"
      },
      {
        raw: 'ERROR: something totally new',
        tr: 'Video indirilemedi',
        en: "Couldn't download this video"
      }
    ];

    for (const category of categories) {
      const trMessage = downloader.friendlyError(category.raw, 'tr');
      const enMessage = downloader.friendlyError(category.raw, 'en');
      assert.ok(trMessage.includes(category.tr), `tr: ${category.raw} -> ${trMessage}`);
      assert.ok(enMessage.includes(category.en), `en: ${category.raw} -> ${enMessage}`);
      assert.ok(!trMessage.includes('['), `tr mesajı ham çıktı içermemeli: ${trMessage}`);
      assert.ok(!enMessage.includes('['), `en mesajı ham çıktı içermemeli: ${enMessage}`);
    }
  });

  test('errorDetail yalnız ERROR satırlarını döndürür ve son 600 karakterle sınırlar', () => {
    const raw = ['WARNING: atlanacak', 'ERROR: ilk satır', 'rastgele metin', '  ERROR: ikinci satır'].join('\n');
    const detail = downloader.errorDetail(raw);
    assert.equal(detail, 'ERROR: ilk satır\nERROR: ikinci satır');
    assert.ok(!detail.includes('WARNING'));
    assert.ok(!detail.includes('rastgele'));

    const longDetail = downloader.errorDetail(`ERROR: ${'x'.repeat(2000)}`);
    assert.ok(longDetail.length <= 600, `uzunluk 600'ü aşmamalı: ${longDetail.length}`);
  });

  test('getUniqueFilePath var olan dosya için _2 eki üretir', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultclip-unit-'));
    try {
      const target = path.join(dir, 'klip.mp4');
      fs.writeFileSync(target, 'a');
      assert.equal(downloader.getUniqueFilePath(target), path.join(dir, 'klip_2.mp4'));

      fs.writeFileSync(path.join(dir, 'klip_2.mp4'), 'b');
      assert.equal(downloader.getUniqueFilePath(target), path.join(dir, 'klip_3.mp4'));

      const fresh = path.join(dir, 'yeni.mp4');
      assert.equal(downloader.getUniqueFilePath(fresh), fresh);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('ikonlar ve bridge', () => {
  test('iconData gömülü PNG ikonlarını ve build/icon.ico girdilerini doğrular', () => {
    const iconData = require(path.join(electronDir, 'iconData.js'));
    const expectedIcons = [
      ['TRAY_ICON_16', 16],
      ['TRAY_ICON_32', 32],
      ['WINDOW_ICON_256', 256]
    ];

    for (const [name, size] of expectedIcons) {
      const dataUrl = iconData[name];
      assert.ok(dataUrl.startsWith('data:image/png;base64,'), `${name} data URL öneki`);
      const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${name} PNG imzası`);
      assert.equal(buf.readUInt32BE(16), size, `${name} genişlik`);
      assert.equal(buf.readUInt32BE(20), size, `${name} yükseklik`);
    }

    const ico = fs.readFileSync(path.join(appDir, 'build', 'icon.ico'));
    assert.equal(ico.readUInt16LE(0), 0, 'ICO reserved');
    assert.equal(ico.readUInt16LE(2), 1, 'ICO type');
    assert.equal(ico.readUInt16LE(4), 9, 'ICO count');
    const widths = new Set();
    for (let i = 0; i < 9; i += 1) {
      widths.add(ico.readUInt8(6 + i * 16));
    }
    assert.deepEqual(widths, new Set([16, 20, 24, 32, 40, 48, 64, 128, 0]));
  });

  test('BRIDGE_PORTS yedek port sırasını korur', () => {
    assert.deepEqual(bridge.BRIDGE_PORTS, [47821, 38421, 29421]);
  });

  test('isExtensionRequest eklentiyi kabul eder, web sayfalarını reddeder', () => {
    const ok = bridge.isExtensionRequest;
    // Gerçek MV3 servis çalışanı: Origin yok, Sec-Fetch-Site: none (Edge'de ölçüldü)
    assert.equal(ok({ 'sec-fetch-site': 'none' }), true);
    assert.equal(ok({ origin: 'chrome-extension://abc', 'sec-fetch-site': 'cross-site' }), true);
    assert.equal(ok({ origin: 'moz-extension://abc' }), true);
    // Web sayfası fetch'i, <img>/form isteği, sandbox iframe, başlıksız istek
    assert.equal(ok({ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }), false);
    assert.equal(ok({ 'sec-fetch-site': 'cross-site' }), false);
    assert.equal(ok({ origin: 'null', 'sec-fetch-site': 'cross-site' }), false);
    assert.equal(ok({ origin: 'https://evil.example', 'sec-fetch-site': 'none' }), false);
    assert.equal(ok({}), false);
  });
});

describe('sürüm notları', () => {
  const { sectionFor } = require(path.join(appDir, 'scripts', 'release-notes.cjs'));
  const changelog = '# Changelog\n\n## [Unreleased]\n- yeni\n\n## [1.2.0] - 2026-12-17\n### Added\n- bir\n\n## [1.1.0] - 2026-12-16\n- eski\n';

  test('sectionFor yalnız istenen sürümün bölümünü döndürür', () => {
    assert.equal(sectionFor(changelog, 'v1.2.0'), '### Added\n- bir');
    assert.equal(sectionFor(changelog, '1.1.0'), '- eski');
    assert.equal(sectionFor(changelog, 'v9.9.9'), null);
  });

  test('gerçek CHANGELOG.md her yayınlanmış sürüm için bölüm içerir', () => {
    const real = fs.readFileSync(path.join(appDir, '..', 'CHANGELOG.md'), 'utf-8');
    for (const v of ['1.0.0', '1.1.0']) assert.ok(sectionFor(real, v), `CHANGELOG.md ${v} bölümü yok`);
  });
});

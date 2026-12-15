// VaultClip derlenmiş ana süreç modülleri için ağsız birim testleri.
// organizer, downloader, trayIcon ve bridge davranışlarını saf Node ortamında doğrular.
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
const trayIcon = require(path.join(electronDir, 'trayIcon.js'));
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

describe('downloader', () => {
  test('friendlyError kategorileri tr ve en için anlaşılır metne çevirir', () => {
    const categories = [
      {
        raw: 'ERROR: login required to view this post',
        tr: 'giriş gerektir',
        en: 'requires login'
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
        tr: 'Bağlantı hatası',
        en: 'Connection error'
      }
    ];

    for (const category of categories) {
      const trMessage = downloader.friendlyError(category.raw, 'tr');
      const enMessage = downloader.friendlyError(category.raw, 'en');
      assert.ok(trMessage.includes(category.tr), `tr: ${category.raw} -> ${trMessage}`);
      assert.ok(enMessage.includes(category.en), `en: ${category.raw} -> ${enMessage}`);
      assert.ok(trMessage.includes(`[${category.raw}]`), `tr ham parça: ${trMessage}`);
      assert.ok(enMessage.includes(`[${category.raw}]`), `en ham parça: ${enMessage}`);
    }
  });

  test('friendlyError eşleşmeyen mesajı aynen döndürür ve ham parçayı 160 karakterle sınırlar', () => {
    const unmatched = 'Beklenmeyen ham hata metni';
    assert.equal(downloader.friendlyError(unmatched, 'tr'), unmatched);
    assert.equal(downloader.friendlyError(unmatched, 'en'), unmatched);

    const longRaw = `login required\n${'b'.repeat(200)}`;
    const message = downloader.friendlyError(longRaw, 'en');
    const start = message.indexOf('[');
    const end = message.lastIndexOf(']');
    assert.ok(start >= 0 && end > start, `ham parça köşeli parantez içinde değil: ${message}`);
    const snippet = message.slice(start + 1, end);
    assert.equal(snippet, longRaw.replace(/\r?\n/g, ' ').slice(0, 160));
    assert.equal(snippet.length, 160);
    assert.ok(!message.includes('\n'), 'ham parça tek satıra indirgenmeli');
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

describe('trayIcon ve bridge', () => {
  test('createTrayBitmap(32) şeffaf köşe, beyaz üçgen ve indigo zemin üretir', () => {
    const buf = trayIcon.createTrayBitmap(32);
    assert.equal(buf.length, 32 * 32 * 4);
    const pixelIndex = (x, y) => (y * 32 + x) * 4;

    assert.equal(buf[pixelIndex(0, 0) + 3], 0);
    assert.deepEqual([...buf.subarray(pixelIndex(16, 16), pixelIndex(16, 16) + 4)], [
      0xff,
      0xff,
      0xff,
      0xff
    ]);
    assert.deepEqual([...buf.subarray(pixelIndex(8, 16), pixelIndex(8, 16) + 4)], [
      0xf1,
      0x66,
      0x63,
      0xff
    ]);
  });

  test('BRIDGE_PORTS yedek port sırasını korur', () => {
    assert.deepEqual(bridge.BRIDGE_PORTS, [47821, 38421, 29421]);
  });
});

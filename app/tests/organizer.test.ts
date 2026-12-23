import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildOrganizedPath,
  detectPlatform,
  extractVideoKey,
  isSupportedSocialUrl,
  sanitizeSegment
} from '../electron/organizer';

describe('detectPlatform', () => {
  it('detects every supported platform', () => {
    expect(detectPlatform('https://x.com/user/status/123')).toBe('twitter');
    expect(detectPlatform('https://twitter.com/user/status/123')).toBe('twitter');
    expect(detectPlatform('https://www.instagram.com/reel/ABC/')).toBe('instagram');
    expect(detectPlatform('https://instagr.am/p/ABC123/')).toBe('instagram');
    expect(detectPlatform('https://www.tiktok.com/@user/video/7300000000000000001')).toBe('tiktok');
    expect(detectPlatform('https://vm.tiktok.com/ZMabcdef/')).toBe('tiktok');
    expect(detectPlatform('https://vt.tiktok.com/ZMabcdef/')).toBe('tiktok');
    expect(detectPlatform('https://www.youtube.com/watch?v=abcdefghijk')).toBe('youtube');
    expect(detectPlatform('https://youtu.be/abcdefghijk')).toBe('youtube');
    expect(detectPlatform('https://m.youtube.com/watch?v=abcdefghijk')).toBe('youtube');
    expect(detectPlatform('https://www.reddit.com/r/videos/comments/abc123/title/')).toBe('reddit');
    expect(detectPlatform('https://redd.it/abc123')).toBe('reddit');
  });

  it('returns other for unknown hosts and garbage', () => {
    expect(detectPlatform('https://example.com/video/1')).toBe('other');
    expect(detectPlatform('not a url at all')).toBe('other');
    expect(detectPlatform('')).toBe('other');
  });
});

describe('isSupportedSocialUrl', () => {
  it('accepts a post url for every platform', () => {
    expect(isSupportedSocialUrl('https://x.com/user/status/123456')).toBe(true);
    expect(isSupportedSocialUrl('https://www.instagram.com/reel/ABC123/')).toBe(true);
    expect(isSupportedSocialUrl('https://www.instagram.com/p/ABC123/')).toBe(true);
    expect(isSupportedSocialUrl('https://www.tiktok.com/@user/video/7300000000000000001')).toBe(true);
    expect(isSupportedSocialUrl('https://vm.tiktok.com/ZMabcdef/')).toBe(true);
    expect(isSupportedSocialUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(true);
    expect(isSupportedSocialUrl('https://youtu.be/abcdefghijk')).toBe(true);
    expect(isSupportedSocialUrl('https://www.reddit.com/r/videos/comments/abc123/title/')).toBe(true);
    expect(isSupportedSocialUrl('https://redd.it/abc123')).toBe(true);
  });

  it('rejects profile pages, unknown hosts and invalid input', () => {
    expect(isSupportedSocialUrl('https://x.com/someuser')).toBe(false);
    expect(isSupportedSocialUrl('https://www.instagram.com/someuser/')).toBe(false);
    expect(isSupportedSocialUrl('https://www.tiktok.com/@someuser')).toBe(false);
    expect(isSupportedSocialUrl('https://www.youtube.com/@somechannel')).toBe(false);
    expect(isSupportedSocialUrl('https://www.reddit.com/r/videos/')).toBe(false);
    expect(isSupportedSocialUrl('https://example.com/watch?v=abcdefghijk')).toBe(false);
    expect(isSupportedSocialUrl('garbage')).toBe(false);
  });
});

describe('extractVideoKey', () => {
  it('builds the canonical key per platform', () => {
    expect(extractVideoKey('https://x.com/user/status/123456', 'twitter')).toBe('twitter:123456');
    expect(extractVideoKey('https://www.instagram.com/p/ABC123/?igsh=1', 'instagram')).toBe('instagram:ABC123');
    expect(extractVideoKey('https://www.instagram.com/reel/XYZ_9-/', 'instagram')).toBe('instagram:XYZ_9-');
    expect(extractVideoKey('https://www.tiktok.com/@user/video/7300000000000000001', 'tiktok')).toBe(
      'tiktok:7300000000000000001'
    );
    expect(extractVideoKey('https://www.reddit.com/r/videos/comments/abc123/title/', 'reddit')).toBe('reddit:abc123');
    // short redd.it links carry the id in the path only, so the raw url is the key for now
    expect(extractVideoKey('https://redd.it/abc123', 'reddit')).toBe('reddit:https://redd.it/abc123');
  });

  it('handles the three youtube url shapes', () => {
    expect(extractVideoKey('https://www.youtube.com/watch?v=abcdefghijk', 'youtube')).toBe('youtube:abcdefghijk');
    expect(extractVideoKey('https://www.youtube.com/shorts/abcdefghijk', 'youtube')).toBe('youtube:abcdefghijk');
    expect(extractVideoKey('https://youtu.be/abcdefghijk?t=30', 'youtube')).toBe('youtube:abcdefghijk');
  });

  it('falls back to the metadata id for tiktok short links', () => {
    expect(extractVideoKey('https://vm.tiktok.com/ZMabcdef/', 'tiktok', '7300000000000000001')).toBe(
      'tiktok:7300000000000000001'
    );
  });

  it('uses the raw url when a short link has no fallback id', () => {
    expect(extractVideoKey('https://vm.tiktok.com/ZMabcdef/', 'tiktok')).toBe('tiktok:https://vm.tiktok.com/ZMabcdef/');
  });

  it('uses the fallback id for an invalid url', () => {
    expect(extractVideoKey('garbage', 'tiktok', '7300000000000000001')).toBe('tiktok:7300000000000000001');
  });
});

describe('sanitizeSegment', () => {
  it('never cuts an emoji in half', () => {
    expect(sanitizeSegment(`${'a'.repeat(59)}🎬 son`, 'x', 60)).toBe('a'.repeat(59));
    expect(sanitizeSegment(`${'a'.repeat(58)}🎬 son`, 'x', 60)).toBe(`${'a'.repeat(58)}🎬`);
  });
  it('removes illegal characters', () => {
    expect(sanitizeSegment('a<b>c:d/e\\f|g?h*i')).toBe('abcdefghi');
  });

  it('collapses newlines and tabs into single spaces', () => {
    expect(sanitizeSegment('  hello\n\nworld\tagain  ')).toBe('hello world again');
  });

  it('strips leading and trailing dots', () => {
    expect(sanitizeSegment('..name..')).toBe('name');
  });

  it('falls back when nothing is left', () => {
    expect(sanitizeSegment('...', 'fallback')).toBe('fallback');
    expect(sanitizeSegment('   ', 'fallback')).toBe('fallback');
  });

  it('truncates to maxLen', () => {
    expect(sanitizeSegment('a'.repeat(100), 'fallback', 10)).toBe('aaaaaaaaaa');
  });
});

describe('buildOrganizedPath', () => {
  const downloadRoot = path.join(path.sep === '\\' ? 'C:\\Users\\tester\\VaultClip' : '/tmp/tester/VaultClip');
  const date = new Date(2026, 0, 5);

  const base = {
    downloadRoot,
    platform: 'youtube' as const,
    creatorHandle: '@creator',
    collection: 'Inbox',
    title: 'My Video',
    shortId: 'clip1',
    date
  };

  it('uses platform/creator/month by default', () => {
    const result = buildOrganizedPath({ ...base, preset: 'platform_creator_month' });
    const expectedDir = path.join(downloadRoot, 'YouTube', '@creator', '2026-01');
    expect(result.dir).toBe(expectedDir);
    expect(result.fileName).toBe('2026-01-05_My Video_clip1.mp4');
    expect(result.fullPath).toBe(path.join(expectedDir, '2026-01-05_My Video_clip1.mp4'));
  });

  it('uses platform/creator for platform_creator', () => {
    const result = buildOrganizedPath({ ...base, preset: 'platform_creator' });
    expect(result.dir).toBe(path.join(downloadRoot, 'YouTube', '@creator'));
  });

  it('uses collection/platform/creator for collection_platform_creator', () => {
    const result = buildOrganizedPath({ ...base, preset: 'collection_platform_creator', collection: 'Memes' });
    expect(result.dir).toBe(path.join(downloadRoot, 'Memes', 'YouTube', '@creator'));
  });

  it('uses month/platform for date_platform', () => {
    const result = buildOrganizedPath({ ...base, preset: 'date_platform' });
    expect(result.dir).toBe(path.join(downloadRoot, '2026-01', 'YouTube'));
  });

  it('normalizes the extension with and without a dot', () => {
    expect(buildOrganizedPath({ ...base, preset: 'platform_creator', extension: '.gif' }).fileName).toBe(
      '2026-01-05_My Video_clip1.gif'
    );
    expect(buildOrganizedPath({ ...base, preset: 'platform_creator', extension: 'mp3' }).fileName).toBe(
      '2026-01-05_My Video_clip1.mp3'
    );
  });

  it('falls back for a missing title and collection', () => {
    const result = buildOrganizedPath({
      ...base,
      preset: 'collection_platform_creator',
      title: '',
      collection: ''
    });
    expect(result.dir).toBe(path.join(downloadRoot, 'Inbox', 'YouTube', '@creator'));
    expect(result.fileName).toBe('2026-01-05_video_clip1.mp4');
  });
});

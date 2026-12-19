// VC-065 (one video only: no channel, @handle, playlist, subreddit or user page) and VC-067 (a bare
// `domain.tld` is a link, so it gets the same answer as with https).
import { describe, expect, it } from 'vitest';
import { checkLinks, isSupportedSocialUrl, linkProblem, normalizeLinkToken } from '../shared/links';

const status = (text: string) => checkLinks(text).checks.map((c) => c.status);

describe('YouTube and Reddit links (VC-065)', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/aqz-KE-bpKQ',
    'https://www.youtube.com/live/jfKfPfyJRdk',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/watch/?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch_popup?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch.php?v=dQw4w9WgXcQ',
    'https://www.youtube.com/?v=dQw4w9WgXcQ',
    'https://www.youtube.com/e/dQw4w9WgXcQ',
    'https://v.redd.it/abc123xyz/DASH_720.mp4',
    'https://www.reddit.com/user/someone/comments/1abcde/title/',
    'youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.reddit.com/r/videos/comments/1abcde/some_title/',
    'https://old.reddit.com/r/videos/comments/1abcde/',
    'https://www.reddit.com/r/videos/s/AbCdEf123',
    'https://redd.it/1abcde',
    'https://v.redd.it/abc123xyz'
  ])('accepts one video: %s', (url) => {
    expect(status(url)).toEqual(['ok']);
  });

  it.each([
    'https://www.youtube.com/@mkbhd',
    'https://www.youtube.com/@mkbhd/videos',
    'https://www.youtube.com/channel/UCBJycsmduvYEL83R_U4JriQ',
    'https://www.youtube.com/c/mkbhd',
    'https://www.youtube.com/user/marquesbrownlee',
    'https://www.youtube.com/playlist?list=PL590L5WQmH8fJ54F369BLDSqIwcs-TCfs',
    'https://www.youtube.com/',
    'https://www.youtube.com/results?search_query=cats',
    'https://www.youtube.com/watch',
    'https://youtu.be/',
    'youtube.com/@mkbhd',
    'https://www.reddit.com/r/videos/',
    'https://www.reddit.com/user/spez',
    'https://www.reddit.com/',
    'https://redd.it/',
    'https://www.youtube.com/embed/videoseries?list=PL123456789',
    'https://www.youtube.com/embed/live_stream?channel=UC123456789',
    'https://www.youtube.com/shorts/',
    'https://www.youtube.com/watch?v=short',
    'https://www.reddit.com/r/comments/hot',
    'https://www.reddit.com/user/comments/submitted',
    'https://v.redd.it/abc123xyz/a/b',
    'https://www.youtube.com/e/videoseries',
    'https://x.com/naval'
  ])('refuses a channel, playlist, profile or home page: %s', (url) => {
    expect(status(url)).toEqual(['not_a_video']);
  });

  it('gives the reason in Turkish and English and names channels and playlists', () => {
    const tr = linkProblem('https://www.youtube.com/@mkbhd', 'tr');
    const en = linkProblem('https://www.youtube.com/@mkbhd', 'en');
    expect(tr).toMatch(/videoya gitmiyor/);
    expect(tr).toMatch(/kanal/);
    expect(tr).toMatch(/oynatma listesi/);
    expect(en).toMatch(/doesn't point to a video/);
    expect(en).toMatch(/channel/);
    expect(en).toMatch(/playlist/);
    expect(linkProblem('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'tr')).toBeNull();
  });

  it('isSupportedSocialUrl (clipboard watcher, enqueue) follows the same rule', () => {
    expect(isSupportedSocialUrl('https://www.youtube.com/@mkbhd')).toBe(false);
    expect(isSupportedSocialUrl('https://www.youtube.com/playlist?list=PL1')).toBe(false);
    expect(isSupportedSocialUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
  });
});

describe('bare domains (VC-067)', () => {
  it('treats example.com with and without https the same way', () => {
    expect(status('example.com')).toEqual(['unsupported_site']);
    expect(status('example.com/video/1')).toEqual(['unsupported_site']);
    expect(status('https://example.com/video/1')).toEqual(['unsupported_site']);
    expect(linkProblem('example.com/a', 'tr')).toMatch(/desteklenmiyor: example\.com/);
    expect(linkProblem('https://example.com/a', 'tr')).toMatch(/desteklenmiyor: example\.com/);
  });

  it.each([
    'merhaba dünya',
    'a@b.com',
    'video.mp4',
    'v1.2.2',
    'e.g',
    'notes.txt',
    'report.pdf',
    'clip.mov',
    'chrome-extension://abc/popup.html',
    'ftp://example.com/a'
  ])(
    'keeps plain text plain: %s',
    (text) => {
      const { checks, hasNonLinkText } = checkLinks(text);
      expect(checks).toEqual([]);
      expect(hasNonLinkText).toBe(true);
    }
  );

  it('still sends the extension a "not a video link" answer for non-web links', () => {
    expect(linkProblem('chrome-extension://abc/popup.html', 'en')).toMatch(/not a video link/);
    expect(normalizeLinkToken('x.com/naval/status/1')).toBe('https://x.com/naval/status/1');
  });
});

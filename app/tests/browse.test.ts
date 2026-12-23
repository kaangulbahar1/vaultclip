import { describe, expect, it } from 'vitest';
import { browserUserAgent, isSignedIn, siteOf, staysInside, toCookieFile } from '../electron/browseRules';

describe('in-app browser rules', () => {
  it('knows its three sites by their real host only', () => {
    expect(siteOf('https://x.com/home')).toBe('x');
    expect(siteOf('https://mobile.twitter.com/a')).toBe('x');
    expect(siteOf('https://www.instagram.com/reel/x/')).toBe('instagram');
    expect(siteOf('https://vm.tiktok.com/abc')).toBe('tiktok');
    for (const fake of ['https://x.com.evil.example/', 'https://notx.com/', 'http://x.com/', 'https://evil.example/x.com', 'javascript:alert(1)', '']) {
      expect(siteOf(fake), fake).toBeNull();
    }
  });

  it('keeps sign-in pages inside and everything else out', () => {
    expect(staysInside('https://accounts.google.com/o/oauth2/v2/auth')).toBe(true);
    expect(staysInside('https://www.facebook.com/login')).toBe(true);
    for (const out of ['https://google.com/', 'https://facebook.com.evil.example/', 'file:///etc/passwd', 'data:text/html,x', 'https://apps.apple.com/']) {
      expect(staysInside(out), out).toBe(false);
    }
  });

  const cookies = [
    { name: 'auth_token', value: 'secret', domain: '.x.com', path: '/', secure: true, httpOnly: true, expirationDate: 1800000000.4 },
    { name: 'lang', value: 'tr\tTRUE\nevil', domain: 'x.com' },
    { name: 'sessionid', value: 'other-site', domain: '.instagram.com', path: '/', secure: true },
    { name: 'auth_token', value: 'fake', domain: '.fakex.com', path: '/' }
  ];

  it('sees a session only by the site’s own session cookie', () => {
    expect(isSignedIn(cookies, 'x')).toBe(true);
    expect(isSignedIn(cookies, 'tiktok')).toBe(false);
    expect(isSignedIn([{ name: 'auth_token', value: '', domain: '.x.com' }], 'x')).toBe(false);
    expect(isSignedIn([{ name: 'auth_token', value: 'a', domain: '.fakex.com' }], 'x')).toBe(false);
  });

  it('writes one site’s cookies, one per line, whatever is in them', () => {
    const lines = toCookieFile(cookies, 'x').trim().split('\n');
    expect(lines).toEqual([
      '# Netscape HTTP Cookie File',
      '#HttpOnly_.x.com\tTRUE\t/\tTRUE\t1800000000\tauth_token\tsecret',
      'x.com\tFALSE\t/\tFALSE\t0\tlang\ttrTRUEevil'
    ]);
  });

  it('drops the app’s name from the user agent', () => {
    expect(browserUserAgent('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) vaultclip-app/2.0.0 Chrome/150.0.0.0 Electron/45.8.2 Safari/537.36')).toBe(
      'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
    );
  });
});

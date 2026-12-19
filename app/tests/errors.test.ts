// VC-068: a failed job keeps a code; the window renders the text for the code in the current language.
import { describe, expect, it } from 'vitest';
import { classifyError, errorText, isJobErrorCode, JOB_ERROR_CODES } from '../shared/errors';
import { friendlyError } from '../electron/downloader';

describe('job error codes (VC-068)', () => {
  it.each([
    ['ERROR: [twitter] 1: No video could be found in this tweet', 'no_video'],
    ['ERROR: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>', 'offline'],
    ['ERROR: [youtube] abc: Video unavailable', 'not_found'],
    ['ERROR: [instagram] x: Requested content is not available, rate-limit reached or login required', 'login_required'],
    ['ERROR: HTTP Error 429: Too Many Requests', 'rate_limited'],
    ['ERROR: [TikTok] 1: Your IP address is blocked from accessing this post', 'blocked'],
    ['Download engine (yt-dlp) could not be installed.', 'engine_missing'],
    ['yt-dlp timed out after 30 s', 'offline'],
    ['something strange', 'unknown']
  ])('classifies %s as %s', (raw, code) => {
    expect(classifyError(raw)).toBe(code);
  });

  it('has a Turkish and an English text for every code, and they differ', () => {
    for (const code of JOB_ERROR_CODES) {
      const tr = errorText(code, 'tr');
      const en = errorText(code, 'en');
      expect(tr.length).toBeGreaterThan(10);
      expect(en.length).toBeGreaterThan(10);
      expect(tr).not.toBe(en);
    }
    expect(errorText('no_video', 'tr')).toBe('Bu gönderide video yok.');
    expect(errorText('no_video', 'en')).toBe('No video found in this post.');
  });

  it('friendlyError stays the same text as before (code → text)', () => {
    const raw = 'ERROR: [twitter] 1: No video could be found in this tweet';
    expect(friendlyError(raw, 'en')).toBe(errorText('no_video', 'en'));
  });

  it('recognises only known codes (jobs from a newer or older build)', () => {
    expect(isJobErrorCode('no_video')).toBe(true);
    expect(isJobErrorCode('evil')).toBe(false);
    expect(isJobErrorCode(undefined)).toBe(false);
  });
});

// VC-068: a failed job keeps a code; the window renders the text for the code in the current language.
import { describe, expect, it } from 'vitest';
import { canRetryJob, classifyError, errorText, isJobErrorCode, JOB_ERROR_CODES } from '../shared/errors';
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

  it('hides Retry for permanent codes only, by code and not by text (VC-071)', () => {
    for (const code of ['not_a_video', 'unsupported_site', 'invalid_url']) {
      expect(canRetryJob(code)).toBe(false);
    }
    for (const code of ['no_video', 'offline', 'rate_limited', 'unknown']) expect(canRetryJob(code)).toBe(true);
    // Ambiguous extractor failure: "no video formats found" mixed with a timeout stays retryable.
    const mixed = 'ERROR: [generic] No video formats found; HTTP Error: the read operation timed out';
    expect(classifyError(mixed)).toBe('no_video');
    expect(canRetryJob(classifyError(mixed))).toBe(true);
    // Old jobs without a code, or codes from another build, keep Retry.
    expect(canRetryJob(undefined)).toBe(true);
    expect(canRetryJob('evil')).toBe(true);
  });
});

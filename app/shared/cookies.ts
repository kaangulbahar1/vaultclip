import { CookiesBrowser } from './types';

// Browsers yt-dlp can read cookies from on each OS (feature pruning, docs/DECISIONS.md D-008).
// On Windows, Chrome, Edge and Brave encrypt cookies with app-bound encryption that yt-dlp cannot
// read, and Safari does not exist; offering them only produced a confusing failed download.
export function cookieBrowsersFor(platform: string): CookiesBrowser[] {
  if (platform === 'win32') return ['none', 'firefox'];
  if (platform === 'darwin') return ['none', 'chrome', 'brave', 'edge', 'safari', 'firefox'];
  return ['none', 'chrome', 'brave', 'edge', 'firefox'];
}

/** The browser to pass to yt-dlp, or null when the saved choice is not usable on this OS. */
export function effectiveCookieBrowser(saved: CookiesBrowser | undefined, platform: string): CookiesBrowser | null {
  if (!saved || saved === 'none') return null;
  return cookieBrowsersFor(platform).includes(saved) ? saved : null;
}

// Pure rules of the in-app browser (no Electron imports, unit-tested).
import type { BrowseSite, Platform } from '../shared/types';

export const SITE_HOME: Record<BrowseSite, string> = {
  x: 'https://x.com/home',
  instagram: 'https://www.instagram.com/',
  tiktok: 'https://www.tiktok.com/foryou'
};

const SITE_HOSTS: Record<BrowseSite, readonly string[]> = {
  x: ['x.com', 'twitter.com'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com']
};

// Pages the sites themselves send people to while signing in. Everything else opens in the real browser.
const SIGN_IN_HOSTS = ['accounts.google.com', 'appleid.apple.com', 'facebook.com', 'accountscenter.instagram.com'];

/** The cookie that exists only while signed in. */
const SESSION_COOKIE: Record<BrowseSite, string> = { x: 'auth_token', instagram: 'sessionid', tiktok: 'sessionid' };

export const BROWSE_SITES = Object.keys(SITE_HOME) as BrowseSite[];

function hostMatches(host: string, base: string): boolean {
  return host === base || host.endsWith(`.${base}`);
}

function hostOf(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' ? u.hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function siteOf(rawUrl: string): BrowseSite | null {
  const host = hostOf(rawUrl);
  if (!host) return null;
  return BROWSE_SITES.find((site) => SITE_HOSTS[site].some((base) => hostMatches(host, base))) ?? null;
}

/** May the in-app browser itself open this page? https only, the three sites and their sign-in pages. */
export function staysInside(rawUrl: string): boolean {
  if (siteOf(rawUrl)) return true;
  const host = hostOf(rawUrl);
  return host !== null && SIGN_IN_HOSTS.some((base) => hostMatches(host, base));
}

export interface PlainCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expirationDate?: number;
}

export function platformSite(platform: Platform): BrowseSite | null {
  if (platform === 'twitter') return 'x';
  if (platform === 'instagram' || platform === 'tiktok') return platform;
  return null;
}

function belongsTo(cookie: PlainCookie, site: BrowseSite): boolean {
  const domain = (cookie.domain || '').replace(/^\./, '').toLowerCase();
  return SITE_HOSTS[site].some((base) => hostMatches(domain, base));
}

export function isSignedIn(cookies: readonly PlainCookie[], site: BrowseSite): boolean {
  return cookies.some((c) => c.name === SESSION_COOKIE[site] && c.value !== '' && belongsTo(c, site));
}

/** One site's cookies as a Netscape cookie file for yt-dlp. Other sites' cookies never go in. */
export function toCookieFile(cookies: readonly PlainCookie[], site: BrowseSite): string {
  const clean = (v: string) => v.replace(/[\t\r\n]/g, '');
  const lines = cookies
    .filter((c) => belongsTo(c, site) && c.name)
    .map((c) => {
      const domain = clean(c.domain || '');
      return [
        `${c.httpOnly ? '#HttpOnly_' : ''}${domain}`,
        domain.startsWith('.') ? 'TRUE' : 'FALSE',
        clean(c.path || '/'),
        c.secure ? 'TRUE' : 'FALSE',
        String(Math.floor(c.expirationDate ?? 0)),
        clean(c.name),
        clean(c.value)
      ].join('\t');
    });
  return `# Netscape HTTP Cookie File\n${lines.join('\n')}\n`;
}

/** Chromium's own user agent: the site sees the browser engine it really runs in, without the app's name. */
export function browserUserAgent(electronUserAgent: string): string {
  return electronUserAgent.replace(/\s(?:VaultClip|vaultclip-app|Electron)\/\S+/gi, '');
}

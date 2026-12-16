import { Platform } from './types';

export function detectPlatform(rawUrl: string): Platform {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 'mobile.twitter.com' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com' ||
      host.endsWith('.x.com') ||
      host.endsWith('.twitter.com')
    ) {
      return 'twitter';
    }
    if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com')) {
      return 'instagram';
    }
    if (
      host === 'tiktok.com' ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com' ||
      host.endsWith('.tiktok.com')
    ) {
      return 'tiktok';
    }
    if (
      host === 'youtube.com' ||
      host === 'youtu.be' ||
      host === 'm.youtube.com' ||
      host.endsWith('.youtube.com')
    ) {
      return 'youtube';
    }
    if (
      host === 'reddit.com' ||
      host === 'redd.it' ||
      host === 'old.reddit.com' ||
      host.endsWith('.reddit.com')
    ) {
      return 'reddit';
    }
    return 'other';
  } catch {
    return 'other';
  }
}

export function isSupportedSocialUrl(rawUrl: string): boolean {
  const platform = detectPlatform(rawUrl);
  if (platform === 'other') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (platform === 'twitter') {
      return /\/status\/\d+/.test(u.pathname);
    }
    if (platform === 'instagram') {
      return /\/(reel|reels|p|tv)\/[A-Za-z0-9_-]+/.test(u.pathname);
    }
    if (platform === 'tiktok') {
      return /\/video\/\d+/.test(u.pathname) || u.hostname.startsWith('vm.') || u.hostname.startsWith('vt.');
    }
    if (platform === 'youtube') {
      return /\/shorts\/[A-Za-z0-9_-]+/.test(u.pathname) || u.searchParams.has('v') || u.hostname.includes('youtu.be');
    }
    if (platform === 'reddit') {
      return /\/comments\/[A-Za-z0-9]+/.test(u.pathname) || u.hostname.includes('redd.it');
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeLinkToken(token: string): string | null {
  // Baştaki/sondaki boşluk, tırnak/parantez ve sondaki noktalama işaretlerini kırpar.
  const cleaned = token
    .trim()
    .replace(/^[\s<>()"']+/, '')
    .replace(/[\s<>()"'.,;!?]+$/, '');
  if (!cleaned) return null;
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (/^(www\.|m\.|mobile\.|vm\.|vt\.)?(x\.com|twitter\.com|tiktok\.com|instagram\.com|youtube\.com|youtu\.be|reddit\.com)\//i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return null;
}

export type LinkCheck = { url: string; status: 'ok' | 'unsupported_site' | 'not_a_video' };

export function checkLinks(text: string): { checks: LinkCheck[]; hasNonLinkText: boolean } {
  const checks: LinkCheck[] = [];
  const seen = new Set<string>();
  let hasNonLinkText = false;

  for (const part of text.split(/\s+/)) {
    if (!part) continue;
    const url = normalizeLinkToken(part);
    if (!url) {
      hasNonLinkText = true;
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);

    const platform = detectPlatform(url);
    let status: LinkCheck['status'];
    if (platform === 'other') {
      status = 'unsupported_site';
    } else if (
      (platform === 'twitter' || platform === 'instagram' || platform === 'tiktok') &&
      !isSupportedSocialUrl(url)
    ) {
      status = 'not_a_video';
    } else {
      status = 'ok';
    }
    checks.push({ url, status });
  }

  return { checks, hasNonLinkText };
}

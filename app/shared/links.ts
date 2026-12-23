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
      host === 'v.redd.it' ||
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
      // One video only (VC-065): a channel, @handle, playlist or home page makes yt-dlp read the whole
      // list. `watch?v=…&list=…` is one video (yt-dlp runs with --no-playlist).
      // Video ids are 11 characters; `videoseries` and `live_stream` are 11 too but name a playlist
      // and a channel's stream (`/embed/videoseries?list=…`), so they are refused by name.
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      const isVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id) && id !== 'videoseries' && id !== 'live_stream';
      if (host === 'youtu.be') return isVideoId(u.pathname.split('/')[1] || '');
      if (/^\/(?:watch|watch_popup|watch\.php)?\/?$/.test(u.pathname)) return isVideoId(u.searchParams.get('v') || '');
      const m = /^\/(?:shorts|live|embed|v|e)\/([^/?#]+)\/?$/.exec(u.pathname);
      return Boolean(m && isVideoId(m[1]));
    }
    if (platform === 'reddit') {
      // A post (`/comments/<id>`, a share link `/r/<sub>/s/<id>`, a redd.it short link), not a subreddit or user page.
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      if (host === 'redd.it') return /^\/[A-Za-z0-9]+\/?$/.test(u.pathname);
      // v.redd.it: the video itself, also a direct stream file (`/<id>/DASH_720.mp4`).
      if (host === 'v.redd.it') return /^\/[A-Za-z0-9]+(?:\/[\w.-]+)?\/?$/.test(u.pathname);
      return (
        /^\/(?:(?:r|u|user)\/[A-Za-z0-9_-]+\/)?comments\/[a-z0-9]{3,}(?:\/|$)/i.test(u.pathname) ||
        /^\/r\/[A-Za-z0-9_]+\/s\/[A-Za-z0-9]+\/?$/.test(u.pathname)
      );
    }
    return false;
  } catch {
    return false;
  }
}

const BARE_DOMAIN_TLDS = new Set([
  'com', 'net', 'org', 'io', 'co', 'tr', 'de', 'uk', 'us', 'eu', 'fr', 'nl', 'it', 'es', 'ru', 'me', 'tv', 'app',
  'dev', 'info', 'biz', 'ly', 'gg', 'be', 'ca', 'au', 'jp', 'in', 'br', 'xyz', 'site', 'online', 'live', 'social'
]);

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
  // Any other bare `domain.tld/path` is a link too, so `example.com/a` and `https://example.com/a` get the
  // same answer ("not supported", VC-067). The top-level part must be letters only: `v1.2.2` and
  // `video.mp4` stay plain text; `a@b.com` has a character no host has. Without a path only common
  // top-level domains count, so a file name (`notes.txt`, `report.pdf`, `clip.mov`) stays plain text.
  const bare = /^((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,24}))(?::\d{1,5})?([/?#]\S*)?$/i.exec(cleaned);
  if (bare && (bare[3] || BARE_DOMAIN_TLDS.has(bare[2].toLowerCase()))) {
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
    } else if (!isSupportedSocialUrl(url)) {
      status = 'not_a_video';
    } else {
      status = 'ok';
    }
    checks.push({ url, status });
  }

  return { checks, hasNonLinkText };
}

/**
 * Language for a bridge answer the extension shows (D-022). The extension sends the browser's UI language
 * (`chrome.i18n.getUILanguage()`) and shows its own texts in Turkish for `tr*` and English otherwise, so the
 * reason must follow the same rule. An extension from 1.2.0 sends nothing: keep the app's language then.
 */
export function bridgeLanguage(browserLanguage: unknown, appLanguage: 'tr' | 'en'): 'tr' | 'en' {
  if (typeof browserLanguage !== 'string' || !browserLanguage.trim()) return appLanguage;
  return /^tr(?:[-_]|$)/i.test(browserLanguage.trim()) ? 'tr' : 'en';
}

/** The reason for a link to a profile, channel, playlist or home page (app warning, bridge, enqueue). */
export function notAVideoText(language: 'tr' | 'en'): string {
  return language === 'tr'
    ? 'Bu link bir videoya gitmiyor. Profil, kanal, oynatma listesi ya da ana sayfa değil, videonun kendi linkini kopyala.'
    : "This link doesn't point to a video. Copy the video's own link, not a profile, channel, playlist or home page.";
}

/**
 * Why a link sent by the extension cannot be downloaded, in the user's language, or null when it can.
 * The bridge answers with this instead of opening a failed job row (QA 2026-12-17 F2/F3), using the
 * same rules and wording as the app's inline warning under the link box.
 */
export function linkProblem(rawUrl: string, language: 'tr' | 'en'): string | null {
  const tr = language === 'tr';
  const url = normalizeLinkToken(String(rawUrl || ''));
  if (!url || !/^https?:\/\//i.test(url)) {
    return tr
      ? 'Bu bir video linki değil. Videonun kendi sayfasında Kaydet\'e bas.'
      : "That's not a video link. Use Save on the video's own page.";
  }
  const { checks } = checkLinks(url);
  const status = checks[0]?.status ?? 'unsupported_site';
  if (status === 'unsupported_site') {
    let host = url;
    try {
      host = new URL(url).hostname;
    } catch {
      // keep the raw text
    }
    return tr
      ? `Bu link desteklenmiyor: ${host}. VaultClip X, Instagram, TikTok, YouTube ve Reddit videolarını kaydeder.`
      : `This link isn't supported: ${host}. VaultClip saves videos from X, Instagram, TikTok, YouTube and Reddit.`;
  }
  if (status === 'not_a_video') {
    return notAVideoText(language);
  }
  return null;
}

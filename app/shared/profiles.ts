import type { CreatorPlatform, ProfileProblem } from './types';

// Which profile links can be followed (chunk 07). TikTok accounts and YouTube channels: the engine
// lists them without an account. X profiles cannot be listed at all, and listing Instagram profiles
// in bulk can get the user's own account limited, so both are refused with a reason (D-048).

export interface ProfileRef {
  platform: CreatorPlatform;
  handle: string;
  profileUrl: string;
}

export type ProfileParse = { ok: true; profile: ProfileRef } | { ok: false; problem: ProfileProblem };

const NOT_A_PROFILE: ProfileParse = { ok: false, problem: 'not_a_profile' };

export function parseProfileInput(input: string): ProfileParse {
  const text = String(input || '').trim();
  if (!text || text.length > 300 || /\s/.test(text)) return NOT_A_PROFILE;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return NOT_A_PROFILE;
  }
  const host = url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  let first = parts[0] || '';
  try {
    first = decodeURIComponent(first);
  } catch {
    return NOT_A_PROFILE;
  }

  if (host === 'tiktok.com') {
    const m = /^@([A-Za-z0-9_.]{2,24})$/.exec(first);
    if (!m || (parts.length > 1 && parts[1] !== 'video')) return NOT_A_PROFILE;
    return { ok: true, profile: { platform: 'tiktok', handle: `@${m[1]}`, profileUrl: `https://www.tiktok.com/@${m[1]}` } };
  }
  if (host === 'youtube.com') {
    // Handles may contain letters of any script.
    const handle = /^@([\p{L}\p{N}_.·-]{3,30})$/u.exec(first);
    if (handle) {
      const path = `@${handle[1]}`;
      return { ok: true, profile: { platform: 'youtube', handle: path, profileUrl: `https://www.youtube.com/${encodeURI(path)}` } };
    }
    if (first === 'channel' && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1] || '')) {
      return { ok: true, profile: { platform: 'youtube', handle: parts[1], profileUrl: `https://www.youtube.com/channel/${parts[1]}` } };
    }
    if ((first === 'c' || first === 'user') && /^[A-Za-z0-9_-]{2,60}$/.test(parts[1] || '')) {
      return { ok: true, profile: { platform: 'youtube', handle: parts[1], profileUrl: `https://www.youtube.com/${first}/${parts[1]}` } };
    }
    return NOT_A_PROFILE;
  }
  if (host === 'x.com' || host === 'twitter.com') return { ok: false, problem: 'unsupported_x' };
  if (host === 'instagram.com') return { ok: false, problem: 'unsupported_instagram' };
  return /\./.test(host) ? { ok: false, problem: 'unsupported_site' } : NOT_A_PROFILE;
}

/** The pages to list for one creator. A YouTube channel keeps Shorts and videos on separate tabs. */
export function profileListUrls(profile: Pick<ProfileRef, 'platform' | 'profileUrl'>): string[] {
  if (profile.platform === 'youtube') return [`${profile.profileUrl}/shorts`, `${profile.profileUrl}/videos`];
  return [profile.profileUrl];
}

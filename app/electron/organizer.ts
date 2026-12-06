import path from 'node:path';
import { OrganizationPreset, Platform } from '../shared/types';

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

export function extractVideoKey(rawUrl: string, platform: Platform, fallbackId?: string): string {
  try {
    const u = new URL(rawUrl.trim());
    if (platform === 'twitter') {
      const m = u.pathname.match(/\/status\/(\d+)/);
      if (m) return `twitter:${m[1]}`;
    }
    if (platform === 'instagram') {
      const m = u.pathname.match(/\/(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/);
      if (m) return `instagram:${m[2]}`;
    }
    if (platform === 'tiktok') {
      const m = u.pathname.match(/\/video\/(\d+)/);
      if (m) return `tiktok:${m[1]}`;
    }
    if (platform === 'youtube') {
      const v = u.searchParams.get('v');
      if (v) return `youtube:${v}`;
      const shorts = u.pathname.match(/\/shorts\/([A-Za-z0-9_-]+)/);
      if (shorts) return `youtube:${shorts[1]}`;
      if (u.hostname.includes('youtu.be') && u.pathname.length > 1) {
        return `youtube:${u.pathname.slice(1).split('/')[0]}`;
      }
    }
    if (platform === 'reddit') {
      const m = u.pathname.match(/\/comments\/([A-Za-z0-9]+)/);
      if (m) return `reddit:${m[1]}`;
    }
  } catch {
    // ignore URL parse error
  }
  if (fallbackId) {
    return `${platform}:${fallbackId}`;
  }
  return `${platform}:${rawUrl.trim()}`;
}

export function platformFolderName(platform: Platform): string {
  switch (platform) {
    case 'twitter':
      return 'X-Twitter';
    case 'instagram':
      return 'Instagram';
    case 'tiktok':
      return 'TikTok';
    case 'youtube':
      return 'YouTube';
    case 'reddit':
      return 'Reddit';
    default:
      return 'Other';
  }
}

export function sanitizeSegment(input: string, fallback = 'unknown', maxLen = 70): string {
  const cleaned = input
    .normalize('NFKC')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();

  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen).trim() || fallback;
}

export function normalizeCreatorHandle(rawHandle: string | undefined, platform: Platform): string {
  const raw = (rawHandle || '').trim();
  if (!raw) return `@${platform}_user`;
  const withoutAt = raw.replace(/^@+/, '');
  const safe = sanitizeSegment(withoutAt, `${platform}_user`, 45);
  return `@${safe}`;
}

export function formatDateParts(date: Date): { monthFolder: string; datePrefix: string } {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return {
    monthFolder: `${yyyy}-${mm}`,
    datePrefix: `${yyyy}-${mm}-${dd}`
  };
}

export interface OrganizePathInput {
  downloadRoot: string;
  preset: OrganizationPreset;
  platform: Platform;
  creatorHandle: string;
  collection: string;
  title: string;
  shortId: string;
  extension?: string;
  date?: Date;
}

export function buildOrganizedPath(input: OrganizePathInput): { dir: string; fileName: string; fullPath: string } {
  const date = input.date ?? new Date();
  const { monthFolder, datePrefix } = formatDateParts(date);
  const platformDir = platformFolderName(input.platform);
  const creatorDir = normalizeCreatorHandle(input.creatorHandle, input.platform);
  const collectionDir = sanitizeSegment(input.collection || 'Inbox', 'Inbox', 40);
  const cleanTitle = sanitizeSegment(input.title || 'video', 'video', 60);
  const cleanId = sanitizeSegment(input.shortId || String(Date.now()), 'clip', 24);
  const ext = (input.extension || 'mp4').replace(/^\./, '');

  const fileName = `${datePrefix}_${cleanTitle}_${cleanId}.${ext}`;

  let dir: string;
  switch (input.preset) {
    case 'platform_creator':
      dir = path.join(input.downloadRoot, platformDir, creatorDir);
      break;
    case 'collection_platform_creator':
      dir = path.join(input.downloadRoot, collectionDir, platformDir, creatorDir);
      break;
    case 'date_platform':
      dir = path.join(input.downloadRoot, monthFolder, platformDir);
      break;
    case 'platform_creator_month':
    default:
      dir = path.join(input.downloadRoot, platformDir, creatorDir, monthFolder);
      break;
  }

  return {
    dir,
    fileName,
    fullPath: path.join(dir, fileName)
  };
}

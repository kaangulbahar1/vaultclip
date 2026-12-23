import type { DownloadJob, LibraryItem, Platform } from '../../shared/types';

export type Lang = 'tr' | 'en';

export const PLATFORM_NAMES: Record<Platform, string> = {
  twitter: 'X',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  reddit: 'Reddit',
  other: 'Web'
};

export function clock(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

export function bytes(value: number, lang: Lang): string {
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = value / 1000;
  let i = 0;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000;
    i += 1;
  }
  return `${n.toLocaleString(lang, { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

const upperFirst = (text: string, lang: Lang) => text.charAt(0).toLocaleUpperCase(lang) + text.slice(1);

export function monthKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthName(key: string, lang: Lang): string {
  if (!key) return '';
  const [year, month] = key.split('-').map(Number);
  return upperFirst(new Date(year, month - 1, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' }), lang);
}

export function longDate(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "5 minutes ago" for recent times, a date for older ones. */
export function ago(iso: string, lang: Lang, now = Date.now()): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  if (Number.isNaN(minutes)) return '';
  if (minutes > -1) return lang === 'tr' ? 'az önce' : 'just now';
  if (minutes > -60) return rtf.format(minutes, 'minute');
  if (minutes > -60 * 24) return rtf.format(Math.round(minutes / 60), 'hour');
  if (minutes > -60 * 24 * 7) return rtf.format(Math.round(minutes / 1440), 'day');
  return longDate(iso, lang);
}

/** The words of a search match in any order, in titles, creators, tags and spoken text. */
export function matches(item: LibraryItem, query: string): boolean {
  const words = query.toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = `${item.title} ${item.creatorHandle} ${item.creatorName} ${item.collection} ${PLATFORM_NAMES[item.platform]} ${item.tags.join(' ')} ${item.transcript ?? ''}`.toLocaleLowerCase('tr');
  return words.every((w) => text.includes(w));
}

export const isActive = (job: DownloadJob): boolean =>
  job.status === 'queued' || job.status === 'fetching_info' || job.status === 'downloading' || job.status === 'organizing';

export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
}

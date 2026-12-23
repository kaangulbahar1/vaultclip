// A failed job stores a code next to its text, and the window renders the text for the code in the
// language it shows now, so a language switch changes failed rows too (VC-068). `job.error` keeps the
// text in the language of the moment it failed, for older windows, the bridge and logs.
import { notAVideoText } from './links';

export type JobErrorCode =
  | 'engine_missing'
  | 'login_required'
  | 'no_video'
  | 'private'
  | 'offline'
  | 'not_found'
  | 'blocked'
  | 'geo_blocked'
  | 'rate_limited'
  | 'unsupported_site'
  | 'not_a_video'
  | 'invalid_url'
  | 'unknown';

export const JOB_ERROR_CODES: readonly JobErrorCode[] = [
  'engine_missing',
  'login_required',
  'no_video',
  'private',
  'offline',
  'not_found',
  'blocked',
  'geo_blocked',
  'rate_limited',
  'unsupported_site',
  'not_a_video',
  'invalid_url',
  'unknown'
];

export function isJobErrorCode(value: unknown): value is JobErrorCode {
  return typeof value === 'string' && (JOB_ERROR_CODES as readonly string[]).includes(value);
}

/**
 * Input refusals: the link itself is the problem, so Retry can never succeed; Remove stays.
 * `no_video` is not here: it also covers the generic extractor message "no video formats found",
 * which can come with a timeout or other temporary trouble, so it keeps Retry (also for stored jobs).
 */
const PERMANENT_ERROR_CODES: readonly JobErrorCode[] = ['unsupported_site', 'not_a_video', 'invalid_url'];

/** True when a failed row should offer Retry. Decided by the stable code, never by the localized text. */
export function canRetryJob(errorCode: unknown): boolean {
  return !(isJobErrorCode(errorCode) && PERMANENT_ERROR_CODES.includes(errorCode));
}

/** Sorts raw yt-dlp/engine output into one of the codes above (rules in order, first match wins). */
export function classifyError(raw: string): JobErrorCode {
  const lower = raw.toLowerCase();
  const hasAny = (patterns: string[]): boolean => patterns.some((p) => lower.includes(p));

  if (hasAny(['download engine', 'yt-dlp could not be installed', 'yt-dlp not found', 'yt-dlp bulunamadı'])) {
    return 'engine_missing';
  }
  if (hasAny(['empty media response', 'login required', 'log in', 'sign in', 'cookies', 'registered users'])) {
    return 'login_required';
  }
  if (hasAny(['no video could be found', 'no video formats found', "there's no video"])) return 'no_video';
  if (hasAny(['private'])) return 'private';
  if (
    hasAny([
      'failed to connect',
      'could not connect',
      'getaddrinfo',
      'failed to resolve',
      'could not resolve host',
      'name resolution',
      'name or service not known',
      'timed out',
      'connection refused',
      'connection reset',
      'connection aborted',
      'network is unreachable',
      'proxy',
      'curl: (6)',
      'curl: (7)',
      'curl: (28)',
      'errno 11001',
      'enotfound',
      'econnrefused'
    ])
  ) {
    return 'offline';
  }
  if (
    hasAny([
      'http error 404',
      'http error 410',
      'unsupported url',
      'unable to extract',
      'does not exist',
      'video unavailable',
      'has been removed',
      'not found'
    ])
  ) {
    return 'not_found';
  }
  if (hasAny(['ip address is blocked'])) return 'blocked';
  if (hasAny(['not available in your country', 'geo restrict', 'geo-restrict', 'geoblock'])) return 'geo_blocked';
  if (hasAny(['http error 429', 'too many requests', 'rate limit', 'rate-limit'])) return 'rate_limited';
  return 'unknown';
}

/** The sentence a failed row shows for a code, in the given language. */
export function errorText(code: JobErrorCode, lang: 'tr' | 'en'): string {
  const tr = lang === 'tr';
  switch (code) {
    case 'engine_missing':
      return tr
        ? "İndirme motoru kurulamadı. İnternet bağlantını kontrol edip Tekrar dene'ye bas; sorun sürerse Ayarlar › Hakkında'dan motoru yeniden kur."
        : "The download engine couldn't be installed. Check your internet connection and press Retry; if it keeps failing, reinstall the engine in Settings › About.";
    case 'login_required':
      return tr
        ? "Bu gönderi yalnız giriş yapınca görünüyor. Gez'de hesabına giriş yap, sonra Tekrar dene'ye bas."
        : 'This post is only visible when signed in. Sign in under Browse, then press Retry.';
    case 'no_video':
      return tr ? 'Bu gönderide video yok.' : 'No video found in this post.';
    case 'private':
      return tr
        ? "Bu gönderi gizli ya da yalnız takipçilere açık. Hesabın görebiliyorsa Gez'de giriş yapıp Tekrar dene'ye bas."
        : 'This post is private or followers-only. If your account can see it, sign in under Browse and press Retry.';
    case 'offline':
      return tr
        ? "İnternete bağlanılamadı. Bağlantını kontrol edip Tekrar dene'ye bas."
        : "Couldn't connect to the internet. Check your connection and press Retry.";
    case 'not_found':
      return tr
        ? 'Video bulunamadı. Link yanlış olabilir ya da video silinmiş.'
        : 'Video not found. The link may be wrong or the video was deleted.';
    case 'blocked':
      return tr
        ? 'Video açılamadı: silinmiş, gizli ya da bölgende engelli olabilir.'
        : "Couldn't open this video: it may be deleted, private or blocked in your region.";
    case 'geo_blocked':
      return tr ? 'Bu video bulunduğun bölgede engelli.' : 'This video is blocked in your region.';
    case 'rate_limited':
      return tr
        ? 'Platform şu an çok fazla istek alıyor. Birkaç dakika sonra tekrar dene.'
        : 'The site is rate-limiting requests. Try again in a few minutes.';
    case 'unsupported_site':
      return tr
        ? 'Bu link desteklenmiyor. VaultClip X, Instagram, TikTok, YouTube ve Reddit videolarını kaydeder.'
        : "This link isn't supported. VaultClip saves videos from X, Instagram, TikTok, YouTube and Reddit.";
    case 'not_a_video':
      return notAVideoText(lang);
    case 'invalid_url':
      return tr
        ? 'Bu bir link değil. Videoyu açıp Paylaş › Linki kopyala ile linkini al, buraya yapıştır.'
        : "That's not a link. Open the video, use Share › Copy link, and paste it here.";
    default:
      return tr
        ? "Video indirilemedi. Linki tarayıcıda açıp videonun oynadığını kontrol et, sonra Tekrar dene'ye bas."
        : "Couldn't download this video. Open the link in your browser to check it plays, then press Retry.";
  }
}

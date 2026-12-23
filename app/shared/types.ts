import type { JobErrorCode } from './errors';

export type Platform = 'twitter' | 'instagram' | 'tiktok' | 'youtube' | 'reddit' | 'other';

export type OrganizationPreset =
  | 'platform_creator_month'
  | 'platform_creator'
  | 'collection_platform_creator'
  | 'date_platform';

export type CookiesBrowser = 'none' | 'chrome' | 'safari' | 'edge' | 'firefox' | 'brave';

export type VideoQuality = 'best' | '1080p' | '720p';

export type DownloadFormat = 'mp4' | 'mp3' | 'gif';

export interface CreatorRule {
  id: string;
  match: string;
  collection: string;
}

export type ThemeChoice = 'system' | 'light' | 'dark';

/** Where a save came from. `follow` = a followed creator's new video, `browse` = the in-app browser. */
export type SaveSource = 'app' | 'clipboard' | 'extension' | 'browse' | 'phone' | 'follow';

export interface AppSettings {
  downloadRoot: string;
  organizationPreset: OrganizationPreset;
  defaultCollection: string;
  defaultFormat: DownloadFormat;
  collections: string[];
  rules: CreatorRule[];
  autoWatchClipboard: boolean;
  autoDownloadOnPaste: boolean;
  minimizeToTray: boolean;
  notifyOnComplete: boolean;
  launchAtStartup: boolean;
  cookiesBrowser: CookiesBrowser;
  cookiesFilePath: string;
  quality: VideoQuality;
  bridgePort: number;
  language: 'tr' | 'en';
  theme: ThemeChoice;
  /** Check followed creators while the app runs. */
  syncEnabled: boolean;
  syncIntervalHours: number;
  /** Let phones on the same network reach the archive. Off until the user turns it on. */
  phoneEnabled: boolean;
}

export interface LibraryItem {
  id: string;
  videoKey: string;
  url: string;
  platform: Platform;
  creatorHandle: string;
  creatorName: string;
  title: string;
  collection: string;
  tags: string[];
  transcript?: string;
  format: DownloadFormat;
  filePath: string;
  fileName: string;
  fileSize: number;
  duration: number | null;
  thumbnailUrl: string | null;
  thumbnailPath?: string;
  /** Pixel size of the local thumbnail, so the archive can lay out a row before the image loads. */
  thumbWidth?: number;
  thumbHeight?: number;
  favorite?: boolean;
  downloadedAt: string;
  source: SaveSource | 'trim';
}

export type JobStatus =
  | 'queued'
  | 'fetching_info'
  | 'downloading'
  | 'organizing'
  | 'completed'
  | 'duplicate'
  | 'failed'
  | 'cancelled';

export interface DownloadJob {
  id: string;
  url: string;
  platform: Platform;
  collection: string;
  format: DownloadFormat;
  tags: string[];
  source: SaveSource;
  status: JobStatus;
  progress: number;
  /** Bytes per second and seconds left, only while downloading and only when yt-dlp knows them. */
  speed?: number;
  eta?: number;
  title?: string;
  creatorHandle?: string;
  filePath?: string;
  /** The library item this job produced (or already had). */
  itemId?: string;
  error?: string;
  /** What went wrong, so the window can show `error` in its current language (VC-068). */
  errorCode?: JobErrorCode;
  force?: boolean;
  errorDetail?: string;
  createdAt: string;
}

export interface EngineStatus {
  ytDlpInstalled: boolean;
  ytDlpPath: string | null;
  ytDlpVersion: string | null;
  ffmpegInstalled: boolean;
  ffmpegPath: string | null;
  installing: boolean;
  lastInstallError: string | null;
}

export interface EnqueueRequest {
  url: string;
  collection?: string;
  format?: DownloadFormat;
  tags?: string[];
  source?: SaveSource;
  force?: boolean;
}

export type CreatorPlatform = 'tiktok' | 'youtube';
export type CreatorStatus = 'new' | 'ok' | 'offline' | 'needs_login' | 'rate_limited' | 'not_found' | 'error';

export interface Creator {
  id: string;
  platform: CreatorPlatform;
  handle: string;
  displayName: string;
  profileUrl: string;
  collection: string;
  enabled: boolean;
  status: CreatorStatus;
  lastCheckedAt: string | null;
  createdAt: string;
  /** How many older videos the first check may save. */
  backfill: number;
  /** Videos queued because of this follow, in total and by the last check. */
  savedCount: number;
  lastNewCount: number;
  checking?: boolean;
}

export type ProfileProblem = 'not_a_profile' | 'unsupported_x' | 'unsupported_instagram' | 'unsupported_site' | 'already_followed' | 'limit_reached';

export type AddCreatorResult = { ok: true; creator: Creator } | { ok: false; problem: ProfileProblem };

export type BrowseSite = 'x' | 'instagram' | 'tiktok';

export interface BrowseState {
  site: BrowseSite | null;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Sites with a signed-in session inside the app. */
  signedIn: BrowseSite[];
  error: string | null;
}

export interface PhoneDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface PhoneState {
  enabled: boolean;
  running: boolean;
  port: number | null;
  /** Addresses a phone can use, best guess first. */
  addresses: string[];
  /** One-time code of the shown QR, and when it stops working. */
  pairCode: string | null;
  pairExpiresAt: string | null;
  devices: PhoneDevice[];
  /** This computer's firewall turns connections away, so no phone can get in. */
  blocked: boolean;
  error: string | null;
}

/** A library item as a phone sees it: no file paths, no internal keys. */
export interface PhoneClip {
  id: string;
  url: string;
  title: string;
  creatorHandle: string;
  platform: Platform;
  collection: string;
  format: DownloadFormat;
  duration: number | null;
  downloadedAt: string;
  favorite: boolean;
  thumb: boolean;
  thumbWidth?: number;
  thumbHeight?: number;
}

export type PhoneJob = Pick<
  DownloadJob,
  'id' | 'url' | 'title' | 'creatorHandle' | 'platform' | 'status' | 'progress' | 'error' | 'itemId'
>;

export interface LicenseState {
  /** False while VaultClip is in early access: everything is open and nothing is sold (D-051). */
  salesOpen: boolean;
  pro: boolean;
  /** Who the licence was issued to, as written on the receipt. */
  owner: string | null;
  limits: { creators: number; phone: boolean };
}

export type ActivateResult = { ok: true; state: LicenseState } | { ok: false; reason: 'invalid' | 'other_product' };

/** What the menu, tray or a notification asks the window to show. */
export type AppCommand = 'archive' | 'downloads' | 'browse' | 'follow' | 'phone' | 'settings' | 'search';

export interface UpdateInfo {
  version: string;
  url: string;
}

export interface AppInfo {
  version: string;
  mediaBase: string;
  mediaToken: string;
  update: UpdateInfo | null;
}

export interface StorageInfo {
  freeBytes: number | null;
  archiveBytes: number;
}

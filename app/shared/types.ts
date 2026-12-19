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
  downloadedAt: string;
  source: 'app' | 'clipboard' | 'extension' | 'trim';
}

export type JobStatus =
  | 'queued'
  | 'fetching_info'
  | 'downloading'
  | 'organizing'
  | 'completed'
  | 'duplicate'
  | 'failed';

export interface DownloadJob {
  id: string;
  url: string;
  platform: Platform;
  collection: string;
  format: DownloadFormat;
  tags: string[];
  source: 'app' | 'clipboard' | 'extension';
  status: JobStatus;
  progress: number;
  title?: string;
  creatorHandle?: string;
  filePath?: string;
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
  source?: 'app' | 'clipboard' | 'extension';
  force?: boolean;
}

import type { AppSettings, DownloadFormat } from '../shared/types';

// Subtitles are only used for the library's searchable transcript. `en.*,tr.*` matched every
// auto-translated variant YouTube offers (en-de, tr-fr, ...): dozens of extra requests per video,
// and one failing (often HTTP 429) killed the whole download (VC-008). Now: the plain languages and
// the original English track only, and a failure that is about subtitles is retried without them.
export const SUBTITLE_LANGS = 'en,tr,en-orig';

export interface DownloadArgsInput {
  commonArgs: string[];
  outputTemplate: string;
  format: DownloadFormat;
  quality: AppSettings['quality'];
  url: string;
  subtitles: boolean;
}

export function buildDownloadArgs(input: DownloadArgsInput): string[] {
  // One video even when the link also names a playlist (`watch?v=…&list=…`, VC-065).
  const args = [...input.commonArgs, '--no-playlist', '--newline', '--progress'];
  if (input.subtitles) {
    args.push('--write-subs', '--write-auto-subs', '--sub-langs', SUBTITLE_LANGS, '--sub-format', 'vtt');
  }
  args.push('--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', input.outputTemplate);

  if (input.format === 'mp3') {
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else {
    args.push('--merge-output-format', 'mp4');
    if (input.quality === '1080p') {
      args.push('-S', 'vcodec:h264,res:1080,ext:mp4:m4a');
    } else if (input.quality === '720p') {
      args.push('-S', 'vcodec:h264,res:720,ext:mp4:m4a');
    } else {
      args.push('-S', 'vcodec:h264,ext:mp4:m4a');
    }
  }

  args.push('--', input.url);
  return args;
}

// Whether a line of yt-dlp's error output reports a failed subtitle (e.g. "ERROR: Unable to download
// video subtitles for 'en': HTTP Error 429"). Checked on every line as it arrives, not on the
// shortened tail kept for the error message, so long output after it cannot hide it.
export function isSubtitleFailureLine(line: string): boolean {
  return /\bERROR\b/.test(line) && /subtitle/i.test(line);
}

import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_\u00C0-\u024F]{2,30})/g);
  if (!matches) return [];
  const unique = new Set(matches.map((m) => m.slice(1).toLowerCase()));
  return Array.from(unique).slice(0, 8);
}

export function parseVttToText(vttContent: string): string {
  const lines = vttContent.split(/\r?\n/);
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (
      !line ||
      line === 'WEBVTT' ||
      line.startsWith('Kind:') ||
      line.startsWith('Language:') ||
      /^\d+$/.test(line) ||
      /^\d{2}:\d{2}/.test(line) ||
      line.includes('-->')
    ) {
      continue;
    }
    const clean = line.replace(/<[^>]+>/g, '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.join(' ').slice(0, 8000);
}

export const THUMB_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.image'];

export function isThumbnailFile(name: string): boolean {
  return THUMB_EXTENSIONS.includes(path.extname(name).toLowerCase());
}

/** Picks the thumbnail that belongs to a media file in the same staging directory. */
export function matchThumbnail(mediaFile: string, thumbFiles: string[]): string | null {
  const mediaStem = path.parse(mediaFile).name;
  const exact = thumbFiles.find((thumb) => path.parse(thumb).name === mediaStem);
  if (exact) return exact;
  if (thumbFiles.length === 1) return thumbFiles[0];
  return null;
}

// Turns a child process's output chunks into whole lines. A chunk can end in the middle of a line
// (or of a UTF-8 character), so the rest is kept until the next chunk; flush() hands over the last
// line when the stream ends.
export function createLineBuffer(onLine: (line: string) => void): { push(chunk: Buffer): void; flush(): void } {
  const decoder = new StringDecoder('utf8');
  let rest = '';
  return {
    push(chunk: Buffer) {
      const lines = (rest + decoder.write(chunk)).split(/\r?\n/);
      rest = lines.pop() ?? '';
      for (const line of lines) onLine(line);
    },
    flush() {
      const last = rest + decoder.end();
      rest = '';
      if (last) onLine(last);
    }
  };
}

/**
 * Turns yt-dlp's per-file percentages into one bar that never goes back (VC-058). yt-dlp restarts at
 * 0 % for every file of a job (video stream, then audio stream; a subtitle; the VC-008 re-run), so a
 * drop means the next file started. The first file fills up to 75 % of the bar, every later file
 * 75 % of what is left, so the bar keeps moving and never passes 100. Returns 0-100.
 */
export function createProgressTracker(): (percent: number) => number {
  const SHARE = 0.75;
  let base = 0;
  let span = 100 * SHARE;
  let lastRaw = 0;
  let shown = 0;
  return (percent: number) => {
    const raw = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
    if (raw < lastRaw) {
      base = shown;
      span = (100 - base) * SHARE;
    }
    lastRaw = raw;
    shown = Math.max(shown, Math.min(100, base + (span * raw) / 100));
    return shown;
  };
}

export interface ProgressLine {
  percent: number;
  /** Bytes per second. */
  speed?: number;
  /** Seconds left. */
  eta?: number;
}

const SIZE_UNITS: Record<string, number> = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 };

/**
 * One yt-dlp progress line (`[download]  45.3% of 10.00MiB at 2.50MiB/s ETA 00:03`), or null.
 * Speed and time left are missing when yt-dlp does not know them ("Unknown B/s", "ETA Unknown").
 */
export function parseProgressLine(line: string): ProgressLine | null {
  const m = /\[download\]\s+(\d+(?:\.\d+)?)%/.exec(line);
  if (!m) return null;
  const out: ProgressLine = { percent: Math.min(100, Math.max(0, Number(m[1]))) };
  const speed = /\bat\s+(\d+(?:\.\d+)?)\s*([KMGT]iB|B)\/s/.exec(line);
  if (speed) out.speed = Math.round(Number(speed[1]) * SIZE_UNITS[speed[2]]);
  const eta = /\bETA\s+((?:\d+:)?\d{1,2}:\d{2})\b/.exec(line);
  if (eta) out.eta = eta[1].split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return out;
}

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

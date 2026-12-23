// Sends a file over HTTP with range support, so a player can seek. Used by the local bridge and the
// phone server.
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';

export function parseRange(header: string, total: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || total <= 0) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;
  let start: number;
  let end: number;
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? total - 1 : Number(rawEnd);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
    end = Math.min(end, total - 1);
  }
  if (start >= total || start > end) return null;
  return { start, end };
}

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

export function mimeOf(filePath: string, fallback = 'application/octet-stream'): string {
  return MIME[path.extname(filePath).toLowerCase()] ?? fallback;
}

function pipe(stream: fs.ReadStream, res: http.ServerResponse): void {
  // A file that disappears mid-way, or a player that stops listening, ends only this answer.
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

export function sendFile(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
  headers: Record<string, string> = {},
  mime = mimeOf(filePath)
): void {
  let total: number;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) throw new Error('not a file');
    total = stat.size;
  } catch {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const base = { ...headers, 'Content-Type': mime, 'Accept-Ranges': 'bytes' };
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const range = parseRange(rangeHeader, total);
    if (!range) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}`, 'Accept-Ranges': 'bytes' });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...base,
      'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
      'Content-Length': range.end - range.start + 1
    });
    if (req.method === 'HEAD') res.end();
    else pipe(fs.createReadStream(filePath, range), res);
    return;
  }
  res.writeHead(200, { ...base, 'Content-Length': total });
  if (req.method === 'HEAD') res.end();
  else pipe(fs.createReadStream(filePath), res);
}

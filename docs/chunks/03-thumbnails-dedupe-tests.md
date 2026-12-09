# Chunk 03: Local thumbnails, dedupe fixes, first tests

Read `CLAUDE.md`, then only: `app/electron/organizer.ts`, `app/electron/engine.ts`, `app/electron/downloader.ts`, `app/shared/types.ts`, `app/package.json`. In `app/src/App.tsx` only touch the thumbnail `<img>` (grep `thumbnailUrl`).

## Problems
- Library thumbnails are remote CDN URLs; Instagram/TikTok ones expire within hours, so the library fills with broken images.
- Dedupe misses: `vm.tiktok.com`/`vt.tiktok.com` short links get a key from the raw URL, not the video id; multi-file posts (Instagram carousels) are stored as `key:format:N`, so the pre-check for `key:format` never matches and they re-download.
- There are no tests.

## Do
1. Move pure helpers out of `engine.ts` into `app/electron/parse.ts` (`parseVttToText`, `extractHashtags`) so they can be tested without Electron.
2. Thumbnails: save one JPEG per item to `<userData>/thumbs/<itemId>.jpg` (use yt-dlp `--write-thumbnail --convert-thumbnails jpg` in the staging dir, else extract a frame at 1s with ffmpeg). Add `thumbnailPath?: string` to `LibraryItem`. Serve it via a bridge route `/thumb?id=&token=` (same token as `/media`, see chunk 01) and use it in the UI, falling back to `thumbnailUrl`. On startup, backfill missing thumbs for existing items in the background with ffmpeg, a few at a time.
3. Dedupe: after `fetchMetadata` in `runJob`, compute the canonical key with `meta.id`; if it already exists, finish the job as `duplicate` without downloading. In the pre-check, also match `key:format:1`.
4. Tests: add `vitest` to `app` with a `test` script. Cover `detectPlatform`, `isSupportedSocialUrl`, `extractVideoKey` (incl. short links and fallback), `sanitizeSegment`, `buildOrganizedPath` for every preset, `parseVttToText`.

## Done when
Tests pass; a TikTok short link of an already-downloaded video ends as `duplicate`.

Then follow `docs/chunks/_finish.md`.

# Chunk 07: Creators model and profile listing

Read `CLAUDE.md`, then only: `app/electron/db.ts`, `app/electron/engine.ts` (`buildCommonArgs`, `fetchMetadata`), `app/electron/organizer.ts`, `app/shared/types.ts`, `app/electron/preload.ts`. Use the `enqueue` signature in `downloader.ts`; don't read the rest.

## Goal
The backend for "follow a creator": store creators, list a profile's videos, queue the ones not seen yet. No scheduler (chunk 08) and no UI (chunk 09).

## Do
- Types + DB migration:
  - `creators`: id, platform, handle, profileUrl, displayName, collection, format, backfillLimit (default 30), enabled, status (`ok` | `needs_cookies` | `rate_limited` | `not_found` | `error`), lastError, lastCheckedAt, createdAt.
  - `creator_seen`: creatorId, videoKey, firstSeenAt, jobId; primary key (creatorId, videoKey).
- `organizer.ts`: `parseProfileInput(input)` accepting full URLs or `@handle` + platform. Supported:
  - TikTok: `tiktok.com/@x`
  - YouTube: `youtube.com/@x`, normalized to the `/videos` tab (and `/shorts` as a second list)
  - Instagram: `instagram.com/x`, excluding reserved paths like `p`, `reel`, `explore`, `stories`; marked experimental
  - X/Twitter: rejected with a clear "not supported" message

  Unit test this.
- `engine.ts`: `listProfileVideos(profileUrl, limit, settings)` using `--flat-playlist --dump-single-json --playlist-end <limit> -- <url>`. Return `{ id, url, title, timestamp }[]`, newest first.
- `app/electron/creators.ts` (`CreatorService`):
  - `add`, `update`, `remove` (option to keep files), `list`, `checkNow(id)`
  - `checkNow` lists the profile, diffs against `creator_seen`, enqueues new videos with `source: 'sync'`, `creatorId`, and the creator's collection and format
  - The first check is limited to `backfillLimit`; later checks look at the latest 50
  - Errors go through the chunk 06 classifier and set `status`
- IPC + preload: `creators:list|add|update|remove|checkNow`.

## Verify for real
Run the local yt-dlp against one public TikTok profile and one YouTube channel. Write down the result in a short "Platform notes" section at the end of this file: what worked, whether cookies were needed, and how long it took.

## Done when
Adding a creator and calling `checkNow` queues up to `backfillLimit` jobs. A second `checkNow` queues nothing new.

Then follow `docs/chunks/_finish.md`.

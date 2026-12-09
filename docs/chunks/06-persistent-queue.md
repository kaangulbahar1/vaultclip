# Chunk 06: Persistent job queue

Read `CLAUDE.md`, then only: `app/electron/downloader.ts`, `app/electron/db.ts`, `app/shared/types.ts`, `app/electron/preload.ts`, and in `app/electron/engine.ts` only `downloadToDir`. Grep `jobs:` in `app/electron/main.ts` for the IPC handlers.

## Problem
Jobs live only in memory and the list is cut with `slice(0, 100)`, so queued jobs beyond 100 are silently dropped and everything is lost on restart. Creator sync (chunks 07–08) will queue hundreds of jobs.

## Do
- DB migration: `jobs` table with every `DownloadJob` field plus `priority` (manual 10, sync 0), `attempts`, `nextAttemptAt`, `updatedAt`, `creatorId` (nullable). Add `'sync'` to the job `source` type and `'paused' | 'cancelled'` to `JobStatus`.
- On startup, jobs left in `fetching_info`/`downloading`/`organizing` go back to `queued`.
- Scheduling: pick the highest priority, oldest `queued` job whose `nextAttemptAt` has passed. Global limit 3, per-platform limits (tiktok 1, instagram 1, youtube 2, twitter 2, others 2), and a random 3–8 s gap between starts on the same platform.
- Retries: classify errors. Transient (network, 5xx, timeouts, rate limit) retry up to 3 times with backoff 30 s, 2 min, 10 min. Permanent (private, removed, unsupported URL, login required) fail at once with a readable message. Put the classifier in a pure function in `app/electron/parse.ts` and unit test it with real yt-dlp error strings.
- Cancel: `downloadToDir` takes an `AbortSignal` and kills the child process; staging dir is cleaned up.
- IPC + preload: `jobs:pause`, `jobs:resume`, `jobs:cancel`, `jobs:retry`, `jobs:pauseAll`, `jobs:resumeAll`. `jobs:get` returns the latest 200 for the UI; the queue itself has no cap.
- Clear finished deletes completed/duplicate/cancelled rows only.

## Done when
Queue 150 URLs (a script calling `enqueue` is fine), quit mid-way, relaunch: the rest continue. Cancel kills the yt-dlp process. Explain how you checked.

## Out of scope
UI buttons for these controls (chunk 09 adds them).

Then follow `docs/chunks/_finish.md`.

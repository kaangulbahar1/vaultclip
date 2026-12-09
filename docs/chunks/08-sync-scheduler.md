# Chunk 08: Sync scheduler

Read `CLAUDE.md`, then only: `app/electron/creators.ts`, `app/shared/types.ts` (`AppSettings`), `app/electron/store.ts` (defaults only). Grep `app.whenReady` in `app/electron/main.ts` to wire it in.

## Goal
Creators are checked automatically while the app runs in the tray, without tripping platform rate limits or filling the disk.

## Do
- Settings: `syncEnabled` (true), `syncIntervalHours` (6), `minFreeGb` (5).
- `app/electron/scheduler.ts`:
  - Ticks every 5 minutes and checks one creator at a time
  - A creator is due at `lastCheckedAt + interval ± 20% jitter`
  - Skips creators that are disabled or in `needs_cookies`/`not_found`
  - Keep the "who is due" logic in a pure function `computeDueCreators(now, creators, settings, cooldowns)` and unit test it
- Rate limits: when a check comes back `rate_limited`, put that platform on a 2-hour cooldown (in memory is fine) and skip its creators until it ends.
- Disk guard: before each check, `fs.statfs(downloadRoot)`. Below `minFreeGb`, pause sync and queued sync jobs and show one Notification (not one per tick).
- Sleep/wake: use `powerMonitor` `suspend`/`resume`. On resume, wait 2 minutes before the first check.
- Notifications: one per check that found new videos ("@x: 3 new videos"), respecting `notifyOnComplete`. Never one per video.
- Tray menu: "Sync now" and a "Sync: ON/OFF" toggle.

## Done when
Unit tests cover due/cooldown logic. With the interval temporarily set low, a followed creator gets checked automatically (describe how you checked, then restore the interval).

Then follow `docs/chunks/_finish.md`.

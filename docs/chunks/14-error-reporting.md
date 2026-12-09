# Chunk 14: Opt-in error reporting and platform health

Read `CLAUDE.md`, then only: `app/electron/downloader.ts`, `app/electron/parse.ts` (error classifier), `app/electron/db.ts`, `app/shared/types.ts`, `app/src/components/SettingsTab.tsx`.

## Goal
Know when a platform breaks before users complain, without collecting anything personal.

## Do
- Setting `errorReporting` (default off), asked once on first run with a plain explanation.
- `@sentry/electron` initialised only when the setting is on and a DSN is provided at build time (env `SENTRY_DSN`). Without a DSN it does nothing.
- What gets sent for failed jobs:
  - App version, OS, platform name, error class, yt-dlp version
  - stderr truncated to 1 KB with URLs, file paths, @handles and emails scrubbed (pure function, unit tested)
  - Nothing else
- Local "Platform health" card in Settings: success/failure counts per platform over the last 7 days from the `jobs` table, plus the most common error class.
- "Copy diagnostic report" button: the same scrubbed info for the last 20 failures, for support emails.

## Done when
The scrubber tests pass and the app runs normally with reporting off and no DSN.

Then follow `docs/chunks/_finish.md`.

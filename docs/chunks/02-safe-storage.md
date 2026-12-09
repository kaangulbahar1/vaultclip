# Chunk 02: Safe storage and single instance

Read `CLAUDE.md`, then only: `app/electron/store.ts`, `app/electron/main.ts`, `app/electron/bridge.ts` (only `start()`), `app/electron/engine.ts` (only `installYtDlp`).

## Problems
- `loadLibrary()` returns `[]` when `library.json` fails to parse; the next write overwrites the file, so one bad read wipes the whole library. Same pattern in `loadSettings()`.
- `writeJson` writes in place; a crash mid-write corrupts the file.
- No single-instance lock: a second launch creates a second tray and crashes on EADDRINUSE because the bridge server has no `error` listener.
- `installYtDlp` writes a downloaded binary without checking it.

## Do
- Atomic writes: write to `<file>.tmp`, then `fs.renameSync` over the target. Keep one rolling backup `<file>.bak` of the previous good version.
- On parse failure: move the bad file to `<name>.corrupt-<timestamp>.json`, try `<file>.bak`, and only fall back to empty/defaults if both fail. Never silently overwrite. Show a Notification when recovery happened.
- `app.requestSingleInstanceLock()`; if not acquired, quit. On `second-instance`, call `showMainWindow()`.
- Bridge: add a server `error` listener. On EADDRINUSE, log and show a Notification ("extension bridge unavailable"); the app must keep running.
- yt-dlp install: download `SHA2-256SUMS` from the same release (`https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS`), verify the SHA-256 of the binary for the right asset name (`yt-dlp_macos`, `yt-dlp.exe`, `yt-dlp`), write to a temp file and rename only if it matches. Throw a clear error otherwise.

## Done when
- Writing garbage into `library.json` and starting the app restores from `.bak` (or keeps the corrupt copy) instead of losing data. Explain how you checked.
- Launching the app twice focuses the first window; no crash.

## Out of scope
SQLite (chunk 05).

Then follow `docs/chunks/_finish.md`.

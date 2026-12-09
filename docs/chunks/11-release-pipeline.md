# Chunk 11: Release pipeline and auto-update

Read `CLAUDE.md`, then only: `.github/workflows/build.yml`, `app/package.json`, `app/scripts/afterSign.js`. Grep `app.whenReady` in `app/electron/main.ts` to wire the updater.

## Problems
- Every push to main overwrites the files of one `latest` release.
- Version is stuck at 1.0.0 and there is no auto-update.
- The macOS build is arm64 only (Intel Macs can't run it), ad-hoc signed and not notarized, so users see a "damaged" warning.
- Windows builds are unsigned.

## Do
- CI:
  - Pushes to main build and upload artifacts only (no release)
  - Pushing a `v*` tag publishes a versioned GitHub Release via electron-builder `--publish always`, including `latest*.yml`
  - Bump actions to current majors (Node 20 deprecation warning)
- macOS:
  - `universal` (or arm64 + x64) dmg and zip
  - `hardenedRuntime` with an entitlements file (Electron needs `allow-jit` and `allow-unsigned-executable-memory`)
  - Notarization from secrets: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`, `CSC_LINK`, `CSC_KEY_PASSWORD`
  - When the secrets are missing, keep today's ad-hoc path so CI still passes
  - Check that the bundled ffmpeg binary ends up signed (`codesign -dv`)
- Windows: read `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD` if present; unsigned otherwise.
- `electron-updater`:
  - Check at startup and every 6 hours
  - Download in the background, then a Notification plus a tray item "Restart to update"
  - On macOS, disable it when the app isn't properly signed (Squirrel.Mac requires a signature) and log why
- `docs/RELEASING.md`: the five-line release procedure (bump version, tag, push tag) and which secrets the user has to add.

## Needs from the user
An Apple Developer account and the secrets above. Without them, do everything else and list what's missing.

## Done when
The workflow is valid (`actionlint` if available, otherwise careful review) and `npm run dist:mac` still works locally without secrets. Don't push tags yourself.

Then follow `docs/chunks/_finish.md`.

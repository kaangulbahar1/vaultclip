# VaultClip

Electron desktop app (macOS + Windows) that downloads social videos (TikTok, Instagram, X, YouTube, Reddit) with yt-dlp and files them into an organized folder tree. A Chrome MV3 extension adds "Save" buttons on those sites and talks to the app over a local HTTP bridge.

Product direction and work plan: `docs/ROADMAP.md`. Work is done in chunks: `docs/chunks/NN-*.md`. When asked to do a chunk, read that file first and read only the files it lists unless you hit a real need.

## Map
- `app/electron/main.ts`: app lifecycle, tray, IPC handlers, clipboard watcher, global shortcut
- `app/electron/engine.ts`: yt-dlp/ffmpeg discovery and install, metadata fetch, download, trim
- `app/electron/downloader.ts`: job queue (`DownloadManager`), moves files into the library
- `app/electron/organizer.ts`: platform detection, video keys (dedupe), folder/file naming presets
- `app/electron/store.ts`: settings + library persistence (`AppStore`)
- `app/electron/parse.ts`: pure helpers (VTT to text, hashtags, thumbnail file matching)
- `app/electron/thumbs.ts`: local thumbnails in `<userData>/thumbs/<itemId>.jpg`, startup backfill
- `app/tests/`: `npm --prefix app test` builds, then runs vitest (`*.test.ts`) and node tests (`unit.test.mjs`); `tests/e2e/real-run.cjs` is a networked real run (`npm --prefix app run test:real`, needs a build and `VAULTCLIP_YTDLP`)
- `app/e2e/`: Windows e2e (app + Edge extension), `npm --prefix app run test:e2e`
- `app/electron/bridge.ts`: local HTTP server on 127.0.0.1:47821 used by the extension and the player
- `app/electron/preload.ts`: `window.vaultclip` API exposed to the renderer
- `app/shared/types.ts`: types shared by main and renderer
- `app/src/App.tsx`, `app/src/styles.css`: React UI
- `extension/`: MV3 extension (`background.js` talks to the bridge, `content.js` injects buttons)
- `.github/workflows/ci.yml`: every PR runs lint, typecheck, unit tests, build, smoke e2e (`app/e2e/smoke.e2e.mjs`, no social-site traffic)
- `.github/workflows/build.yml`: a `vX.Y.Z` tag builds and publishes the release (Windows exe; the macOS dmg is an unpublished artifact)
- Process: `docs/PROCESS.md` (SDLC), `docs/BACKLOG.md`, `docs/RELEASE.md`, `docs/DECISIONS.md`, `CHANGELOG.md`

## Rules
- Verify every change with `npm run lint && npm run typecheck && npm test` from the repo root, plus `npm run test:smoke` for UI or main-process changes.
- yt-dlp is always spawned with an argument array. Never build a shell string; always put `--` before a URL.
- Never host or upload users' media anywhere. Only metadata may leave the machine.
- Keep UI strings in the existing style (Turkish default, `language` setting).
- Work goes through a branch + PR into main (docs/PROCESS.md). Only a `vX.Y.Z` tag publishes a release (docs/RELEASE.md); pushing main does not.

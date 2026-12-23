# VaultClip

Electron desktop app (Windows; macOS built, not published yet) that keeps social videos (X, Instagram, TikTok; pasted links also from YouTube and Reddit) in an organized archive on the user's own computer, with yt-dlp. X, Instagram and TikTok open inside the app with a save button in the site's own row; a Chrome/Edge MV3 extension adds the same button in the user's browser. The archive can be watched from a phone on the same Wi-Fi.

Product direction: `docs/V2.md`. Why things are the way they are: `docs/DECISIONS.md` (2.0 starts at D-045). Work list: `docs/BACKLOG.md`.

## Map
- `app/electron/main.ts`: app lifecycle, windows, tray; `ipc.ts`: what the interface may ask; `shell.ts`: folders, clipboard, trash
- `app/electron/engine.ts`, `ytdlpArgs.ts`, `ytdlpProcesses.ts`, `ytdlpTemp.ts`: yt-dlp/ffmpeg install, metadata, download, trim, process clean-up
- `app/electron/downloader.ts`: job queue (`DownloadManager`), moves files into the library
- `app/electron/organizer.ts`: platform detection, video keys (dedupe), folder/file naming presets
- `app/electron/store.ts`, `library.ts`: settings and library persistence (settings.json and library.json of 1.x must keep working)
- `app/electron/browse.ts`, `browseRules.ts`: the sites inside the app; `app/electron/creators.ts`: follows; `app/electron/phone.ts`: archive server for phones
- `app/electron/bridge.ts`: local HTTP server on 127.0.0.1:47821 used by the extension and the player
- `app/electron/license.ts`: offline licences (`SALES_OPEN` is false: everything is open); keys are made with `tools/license/`, the private key is never in this repository
- `app/electron/testHooks.ts`: `VAULTCLIP_TEST_*`, ignored in a packaged app
- `app/shared/`: types and pure code used by main, interface and phone page
- `app/src/`: React interface (`views/`, `ui/`, `lib/strings.ts` for both languages, `styles/`)
- `app/phone/`: the page phones open; `mobile/ios`, `mobile/android`: native shells around it (`mobile/README.md`)
- `extension/`: MV3 extension (`background.js` talks to the bridge, `sites.js` knows each site's button row; also used by the in-app sites through `app/scripts/build-browse.mjs`)
- `site/`: website, own generator (`site/README.md`); `docs/store/`: store texts and pictures
- Tests: `app/tests/` (`npm --prefix app test`: vitest + node), `app/e2e/smoke.e2e.mjs` + `phone.e2e.mjs` (`test:smoke`, real app, offline engine), `extension.e2e.mjs` (`test:extension`), `site.e2e.mjs` (`test:site`), `app.e2e.mjs` and `windows.e2e.mjs` (`test:e2e`, real sites), `mobile/e2e/{ios,android}.mjs`
- `.github/workflows/ci.yml`: every PR on Windows and macOS; `.github/workflows/build.yml`: a `vX.Y.Z` tag builds and publishes the Windows release
- Process: `docs/PROCESS.md` (SDLC), `docs/RELEASE.md`, `CHANGELOG.md`

## Rules
- Verify every change with `npm run lint && npm run typecheck && npm test` from the repo root, plus `npm run test:smoke` for UI or main-process changes.
- yt-dlp is always spawned with an argument array. Never build a shell string; always put `--` before a URL.
- Never host or upload users' media anywhere. Only metadata may leave the machine.
- Interface texts exist in Turkish and English (`language` setting; a new profile follows the system, D-047).
- This repository is public: business plans live in `business/` (ignored by git), keys never go in.
- Work goes through a branch + PR into main (docs/PROCESS.md). Only a `vX.Y.Z` tag publishes a release (docs/RELEASE.md); pushing main does not.

# Changelog

All notable changes to VaultClip. Format: [Keep a Changelog](https://keepachangelog.com/), versions follow [semver](https://semver.org/).
The section for a version is used as its GitHub release notes (`app/scripts/release-notes.cjs`), so write it for users first.

## [Unreleased]

### Fixed
- The video player dialog is no longer taller than the window: at 920x640 its bottom border was cut off when the item had a transcript. The dialog is capped to the window height, the video shrinks first and keeps its aspect ratio, and the close button now has an accessible name ("Close" / "Kapat").
- A failed download that can never succeed (a link that is not a video, an unsupported site, or an invalid link) no longer shows a "Retry" button; only "Remove" is left. Temporary and ambiguous failures (offline, rate limit, unknown, and "no video found", which can also be a timeout) keep Retry.

## [1.2.3] - 2026-12-19

### Fixed
- A YouTube channel, `@handle` or playlist link (and a Reddit subreddit or user page) is no longer accepted. The engine used to start reading the whole channel and never finish. VaultClip now says, in Turkish or English, that the link does not point to a video. A single video link (`watch?v=…`, also with `&list=…`, Shorts, `youtu.be/…`) works as before.
- Closing VaultClip now stops every download-engine process it started. Before, a process could keep running in the background for minutes after the window closed, using memory and keeping files locked.
- Settings: a long collection name no longer pushes the rule row's list and "Add" button out of the card. The row wraps, and long names end with "…".
- Download progress no longer jumps back (the video and audio parts each used to restart at 0 %), and the account name shows with @ while downloading, as it does once saved.
- A failed download's message now switches language together with the rest of the app.
- `example.com` and `https://example.com` now get the same answer ("not supported"). The English empty state and the Turkish folder preview use their own language's placeholders (`@account / YYYY-MM`, `@hesap / YYYY-AA`).

### Changed
- Portable version: opens about twice as fast. On the test machine the window appears after about 8 s instead of 14-18 s. The Portable file is larger: 168 MB instead of 118 MB.

## [1.2.2] - 2026-12-19

### Fixed
- VaultClip no longer fills your temporary folder: the download engine used to leave a ~30 MB folder in `%TEMP%` at almost every start and whenever a download was interrupted. It now works in VaultClip's own data folder and cleans up after itself. Folders that older versions already left in `%TEMP%` are named like those of other programs (`_MEI…`), so VaultClip does not touch them; Windows' Disk Cleanup or Storage Sense removes them.
- Settings › Engine shows the engine's version again (it often said only "installed").
- Portable version: opening VaultClip while it is already running brings the open window to the front instead of hanging in the background; reopening right after closing works; the ~250 MB that the Portable left in `%TEMP%` after closing is removed on a later start.
- A video no longer fails because one of its subtitles could not be downloaded (seen on YouTube): VaultClip asks for fewer subtitle languages and, if a subtitle still fails, saves the video without it.
- Portable version: "Launch automatically at system startup" did nothing, because it pointed at a temporary copy of the app that is deleted when VaultClip closes. It now starts the Portable exe you have. Starting one copy of VaultClip (installed or Portable) with that option off no longer removes the other copy's startup entry.

### Removed
- The global shortcut Ctrl+Shift+V. It took that key combination away from every other program while VaultClip ran in the tray, so "paste" in Windows Terminal and "paste as plain text" in browsers, Slack, Word and VS Code stopped working. To download links without opening the window, turn on "Download copied links" at the top of the app.

### Security
- Settings and library changes coming from the app's window are now checked in the background process: unknown or malformed values are ignored, and the download folder and cookies file can only be changed through the app's own file dialogs.
- Electron 45.8.2 (latest security patch of the line).

### Process
- Hardening sprint #2: feature inventory, security pass, two rounds of independent review. Unit tests no longer leave folders in `%TEMP%`.

## [1.2.1] - 2026-12-18

### Fixed
- Portable version: the browser extension stopped working after you closed VaultClip, because its folder was deleted with the app's temporary files. The extension folder now lives in VaultClip's data folder (`%APPDATA%\VaultClip\extension`), stays after the app closes and is updated with the app. **If you loaded the extension from 1.2.0 or older, load it once more from Settings › Browser extension › Open extension folder.**

### Changed
- The browser extension speaks Turkish and English: the Save button, the popup and job statuses follow your browser's language (English for other languages). The popup lists job statuses in words instead of raw codes like `[failed]`, and platform names (X, TikTok) instead of internal keys. When the app refuses a page (not a video), its reason is also in your browser's language.
- The Save button shows a thin progress bar while a video downloads; the popup's button shows a spinner while sending. Both respect your system's reduced-motion setting.

### Process
- End-to-end test runs no longer leave gigabytes of temporary folders behind, and every e2e suite checks that it cleaned up.

## [1.2.0] - 2026-12-18

### Fixed
- The extension's Save button kept showing a percentage (for example "10%") when a download took longer than a minute, even after the video was saved. It now follows the download to the end.
- When the extension sends a link that is not a video (a profile, an unsupported site, the extension's own page), the app answers with a clear reason in your language instead of adding a failed row with an English error. The popup and the Save button show that reason.

### Changed
- Settings › Browser cookies explains on Windows how to use Chrome/Edge/Brave logins (export a cookies.txt).

### Process
- Development process for a Tier A project: `docs/PROCESS.md`, `docs/BACKLOG.md`, `docs/RELEASE.md`, `docs/DECISIONS.md`, this changelog.
- CI on every pull request: lint (new ESLint setup for app and extension), typecheck, unit tests, build, smoke e2e on the real app (no requests to X/TikTok/Instagram), production dependency audit.
- Releases are published only from version tags (`vX.Y.Z`), after tests and a smoke run on the packaged app. A push to `main` no longer publishes a "latest" build.

### Security
- Updated the built-in browser engine (Electron 33 → 45); the old version no longer received security fixes.
- The app window is sandboxed, has a strict content security policy and can no longer be navigated away or open new windows; links open in your browser.
- The app only opens, reveals or copies files in your download folder or library.
- The local link to the extension rejects requests from other websites more strictly (DNS-rebinding protection) and limits how fast downloads can be queued.

### Changed
- Settings › Cookies from browser lists only browsers that work on your system (Windows: Firefox; for Chrome/Edge use a cookies.txt file).
- The extension shows its Save button only on X, TikTok and Instagram (no longer on YouTube and Reddit). Pasting a YouTube or Reddit link in the app still works.
- Smaller installer: unused files and extra Chromium languages are no longer packaged.

### Fixed
- The extension's Save button no longer appears at the screen edge for TikTok preview videos that are scrolled out of view sideways.
- The extension e2e retries when X serves the post page without rendering the post (seen as an intermittent failure of the X Save-button test).

## [1.1.0] - 2026-12-16

### Added
- App icon everywhere: installer, exe, window, tray (separate bold drawing below 32 px) and extension.
- First-run guidance: empty queue shows three steps and where the file will land; "engine is being prepared" banner, red banner with Retry if the engine cannot be installed.
- Finished rows show the folder (`VaultClip › TikTok › @account › 2023-07`) with Play and Show in folder; failed rows have Retry and Remove; duplicate rows have "Download anyway".
- Inline warning under the link box for unsupported sites, profile links and text that is not a link (no job is opened); `x.com/...` without `https://` is accepted.
- Offline banner; empty and no-results states in the library.
- Micro-interactions: sliding tab pill, Download button that turns into progress and then success/error, press-and-hold to delete in the library, thumbnail skeleton with cross-fade, clipboard switch with a squash animation. All honour reduced motion and work with keyboard and screen readers.
- "Open extension folder" in Settings; the extension ships inside the installer.

### Changed
- Clear, Turkish error messages instead of raw yt-dlp output (raw output under "Details"); separate messages for not found, offline, login required, private and rate-limited.
- Remaining English texts in settings, tray menu, trim window, notifications and tooltips translated.

### Fixed
- The extension always showed "App Offline": real MV3 service workers send no `Origin` header; the bridge now accepts a missing Origin only together with `Sec-Fetch-Site: none`.
- On first run the extension no longer shows "App Offline" while the engine installs (bridge answers within 2 s).

## [1.0.0] - 2026-12-15

First Windows release.

### Added
- One-click Windows installer and portable exe; yt-dlp downloads and installs itself on first run.
- Download from X, TikTok and Instagram into `Videos\VaultClip\Platform\@account\YYYY-MM\`, with duplicate protection, MP4/MP3/GIF, quality setting, cookies.txt for login-only posts.
- Library with thumbnails, player, quick trim, filters by platform, collection and account; tray mode and global shortcut (Ctrl+Shift+V downloads the link on the clipboard).
- Browser extension (Chrome/Edge/Brave): Save button on X, TikTok and Instagram that sends the video to the app over a local bridge.
- Local bridge security: extension-only origins, per-launch media token; settings and library stored safely (atomic writes, single instance).

# VaultClip backlog

Single source of truth for work (process: `docs/PROCESS.md`). Re-prioritized at the start of every sprint.

**Sources used to build it (2026-12-17):** `STATE.md`, `v1.1.md` (folded in here and deleted), `docs/ROADMAP.md` chunks 04-15, TODO/FIXME/debug leftovers in the code (one `console.log`, no TODO/FIXME), the hardening review of sprint 0. There is no `docs/qa/` folder, no open GitHub issue and no Hermes QA report for this project yet; new QA passes go to `docs/qa/YYYY-MM-DD-*.md` and their findings land here.

Priority: **P0** broken for users now · **P1** next sprint · **P2** soon · **P3** someday.
Size: **S** < half a day · **M** about a day · **L** several days.
`Kaan` = needs money, Kaan's identity or an account; agents do everything else around it.

## Next up (in order; sprint 4 shipped as v1.2.3, D-036..D-041)

| ID | Title | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-070 | **Merged (#15, unreleased).** Library card: a long collection name (60 characters) widens the card's collection select out of the card; the size text wraps, the icon buttons drop to a second row, and at 920x640 the page scrolls sideways (QA 1.2.3 F1) | UX | P2 | S | The select shrinks with ellipsis (`min-width: 0; max-width: 100%`) and the name shows in its `title`; smoke test files an item in a 60-character collection and checks the card geometry at 1180, 1008 and 920 px. |
| VC-055 | Extension: the tooltip of a job that failed during download shows the app's error text in the app's language, not the browser's (QA 1.2.1, rest of F1). Also: a video link longer than the URL limit passes the bridge's check and is then refused by `enqueue` with an English-only text (`validateSourceUrl`) | bug | P3 | S | The bridge `/status` returns a failure code next to the text, and the extension shows its own `_locales` text for known codes; e2e with an English browser and a Turkish app sees English. |
| VC-056 | Extension popup polish (QA 1.2.1 F5, F6): no next step when the app is closed (`errOffline` exists, not shown); light scrollbar in the dark popup | UX | P3 | S | Offline popup shows the `errOffline` line under the button; job list has a dark scrollbar; e2e checks the offline line in tr and en. |
| VC-057 | App window keeps `<html lang="tr">` in English mode, so screen readers read English with Turkish pronunciation (QA 1.2.1 F7) | a11y | P3 | S | `document.documentElement.lang` follows the `language` setting; smoke test reads it in both languages. |
| VC-013 | Show download speed and time left | UX | P2 | S | Download rows show speed and ETA parsed from yt-dlp progress lines (TR/EN), hidden when unknown. Unit test on the parser; e2e sees the fields during a real download. |
| VC-020 | Split `App.tsx` (1,700 lines) into components | tech-debt | P2 | M | Roadmap chunk 04. Behaviour unchanged: unit, smoke and full e2e green, screenshots identical. |
| VC-012 | Main process stalls 2-4 s while the engine installs on first run | perf | P2 | M | Profile the first run; the stall source (antivirus scan, SHA-256, sync I/O) is found and moved off the main thread. Bridge `/health` answers in < 500 ms during install (measured in e2e). |
| VC-019 | Old 1.0.0 files on the GitHub `latest` release | cleanup | P2 | S | Releases are now published per tag (`vX.Y.Z`); the old `latest` release is marked as superseded in its notes and its 1.0.0 assets are removed. README links to the newest tagged release. |

## Later

| ID | Title | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-001 | Windows code signing (SmartScreen warning) | security | P1 | M | `Kaan` (paid certificate or Azure Trusted Signing). Then `win.azureSignOptions`/`certificateFile` in electron-builder; Setup and Portable exe show the publisher; RELEASE.md updated. |
| VC-003 | Pass Instagram cookies from the extension | feature | P2 | L | Logged-in Instagram posts download without exporting cookies.txt: the extension sends only the Instagram session cookies to the bridge on user action, stored with safeStorage, never logged. Needs an Instagram account to verify (`Kaan` for the account). |
| VC-015 | Chrome Web Store listing | feature | P2 | M | `Kaan` (developer account). Store package built in CI, listing text TR/EN, privacy statement (no media leaves the machine). |
| VC-016 | macOS package verified on a real Mac | feature | P2 | L | `.dmg` built and opened on a Mac; yt-dlp self-install and `ffmpeg-static` work; tray icon as template image; ad-hoc signature passes Gatekeeper with the documented right-click flow. Needs a Mac. |
| VC-017 | Apple notarization | security | P3 | M | `Kaan` ($99/year Apple Developer). Roadmap chunk 11. |
| VC-007 | Optional HEVC for best quality | feature | P3 | S | Settings toggle "En iyi kalite (HEVC, Windows'ta eklenti gerekebilir)"; default stays h264. Unit test on the format selector. |
| VC-011 | Collection names are English (Inbox, Inspiration, …) | UX | P3 | M | Default collection names follow the language for new profiles; existing folders are not renamed (no data migration). |
| VC-009 | Verify `vm.tiktok.com` short-link dedupe on a normal network | test | P3 | S | Real short link downloads once, second paste is `duplicate` (the dev machine IP is blocked by TikTok). |
| VC-014 | Save button on a logged-in X timeline | test | P3 | S | Extension e2e on a logged-in X timeline (`Kaan` for a test account). |
| VC-032 | `VaultClip.bat` dev launcher fails on Node 26 + npm 11 | bug | P3 | S | Root cause (found in sprint 0): npm 11 does not run dependency install scripts unless approved, and Electron 45 downloads its binary lazily anyway; the e2e harness now runs `electron/install.js` when the binary is missing. The launcher runs `node node_modules/electron/install.js` when `node_modules/electron/dist` is empty, or the repo approves the electron/ffmpeg-static install scripts (`npm install-scripts approve`). |
| VC-033 | E2E for MP3/GIF formats, collections and routing rules | test | P2 | S | App e2e downloads one post as MP3 and one as GIF (ffprobe checks the stream) and a routing rule sends a creator to its collection folder. |
| VC-034 | ffmpeg is 80 MB of the 136 MB installer | perf | P3 | M | Evaluate a smaller ffmpeg build with only the codecs used (h264/aac merge, mp3, gif, trim); installer shrinks by ≥ 40 MB with all e2e formats green. |
| VC-035 | Routing rules: explain what they do; Enter adds a collection/rule | UX | P2 | S | One explanatory sentence under "Otomatik Yönlendirme Kuralları" (TR/EN); Enter in both inputs adds; e2e covers adding a rule with Enter. (QA 2026-12-17 F6) |
| VC-036 | Player: Esc closes it; close button has an aria-label | UX | P3 | S | Esc closes the player and returns focus to the card; screen-reader label "Kapat/Close". (QA F7) |
| VC-037 | Copy consistency: "Dosyayı kopyala" casing, tray label says "menu bar" on Windows | UX | P3 | S | One casing everywhere; tray wording platform-aware. (QA F8) |
| VC-038 | Row/card polish: full-ish download path, duration badge for Instagram, Play on duplicate rows | UX | P3 | S | Rows show a shortened real path with the full path as tooltip; Instagram cards show duration; duplicate rows offer Play. (QA F9, F10) |
| VC-039 | Settings left column half empty at default size; "engine ready" confirmation | UX | P3 | S | Balanced settings columns at 1180×790 (screenshot); a short "Motor hazır" toast after first install. (QA F11, F12) |
| VC-060 | Collections can be added but not removed or renamed (hardening #2 inventory, D-029) | UX | P3 | S | Settings lists collections with a remove action (hold to confirm, files stay where they are; rules pointing to it are removed too); TR/EN; e2e adds and removes one. Also: downloads and library moves cut collection names to 60 characters (`cleanCollection`), so a longer name from before v1.2.2 is filed under a cut name; accept existing names exactly (D-034). |
| VC-061 | Optional, configurable global shortcut (Ctrl+Shift+V was removed, D-029) | feature | P3 | S | Off by default; Settings lets the user pick a combination, and the app refuses ones Windows or common apps use (Ctrl+Shift+V, Ctrl+Alt+V); registration failure is shown; e2e registers and unregisters. |
| VC-062 | Build tooling: `tar` ≤ 8.0.1 advisories under electron-builder 26 (D-030) | security | P3 | S | electron-builder (or an `overrides` entry) brings tar ≥ 8.0.2; `dist:win` builds Setup + Portable and the packaged smoke is green; `npm audit` shows no high. |
| VC-064 | App e2e test 11 flaked once: Download button not enabled within 5 s after the second bad link (hardening #2, D-033) | test | P3 | S | Reproduce with 20 runs of test 11 alone; if it recurs, log the button's `data-state` and input value on timeout and fix the cause (app or harness). |
| VC-071 | **Merged (#16, unreleased).** "Retry" is offered on failed rows that can never succeed (refused link `not_a_video`/`unsupported_site`/`invalid_url`). `no_video` is an ambiguous extractor failure (it also covers "no video formats found", possibly with a timeout), so it keeps Retry, also for stored jobs (QA 1.2.3 F4) | UX | P3 | S | Rows with a permanent error code show no Retry (only Remove); a unit or smoke test covers one permanent and one temporary code. |
| VC-072 | **Fixed on `fix/vc-072-player-fit`, draft PR (unreleased).** Player dialog is about 5 px taller than the page at 920x640, so its bottom border is cut off (QA 1.2.3 F3) | UX | P3 | S | The dialog's height is capped to the viewport (`max-height: calc(100vh - 2*margin)`, video scales); screenshot at 920x640 shows the whole dialog. Done: `.modal-box` max-height `calc(100vh - 48px)`, video `object-fit: contain` and shrinks first; smoke suite "Oynatıcı" (synthetic 270x480 clip + transcript) at 920x640 and 1180x700; audio and gif dialogs also covered (no regression); red/green screens 31-32 (28 is superseded: no transcript, not clipped). |
| VC-069 | yt-dlp tree kill relies on `taskkill.exe`; if it fails, the fallback kills only the first process and its child may survive (review D-043) | tech-debt | P3 | M | Windows Job Object with kill-on-close for every yt-dlp process (native helper or addon, reviewed for attack surface); unit test with a failing taskkill; app e2e still zero yt-dlp after close. |
| VC-018 | X DOM selector fragility | tech-debt | P3 | S | X Save-button selector moved to one constant with a fallback; a fixture HTML test in the extension e2e. |

## Roadmap (creator tracking and selling, see `docs/ROADMAP.md`)

| ID | Chunk | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-021 | 05 SQLite storage layer | tech-debt | P2 | M | As in chunk 05. |
| VC-022 | 06 Persistent job queue | feature | P2 | M | As in chunk 06. |
| VC-023 | 07 Creators model and profile listing | feature | P2 | M | As in chunk 07. |
| VC-024 | 08 Sync scheduler | feature | P2 | M | As in chunk 08. |
| VC-025 | 09 Creators tab UI | feature | P2 | M | As in chunk 09. |
| VC-026 | 10 Extension "Follow" button | feature | P3 | S | As in chunk 10. |
| VC-027 | 11 Release pipeline and auto-update | feature | P2 | M | As in chunk 11 (needs VC-001 for Windows auto-update trust). |
| VC-028 | 12 Licensing and free/Pro limits | feature | P3 | M | As in chunk 12; payment provider decision first (`Kaan`). |
| VC-029 | 13 Landing page and legal pages | feature | P3 | S | As in chunk 13. |
| VC-030 | 14 Opt-in error reporting | feature | P3 | S | As in chunk 14. |
| VC-031 | 15 Cloud index design doc | feature | P3 | S | As in chunk 15. |

## Done (merged; the version is the release it ships in)

| ID | Title | Type | Shipped |
|---|---|---|---|
| VC-040 | Process: PROCESS, BACKLOG, RELEASE, CHANGELOG, DECISIONS | tech-debt | v1.2.0 |
| VC-041 | CI on every PR: lint, typecheck, unit tests, build, smoke e2e | tech-debt | v1.2.0 |
| VC-042 | Releases only from version tags (no release build on every push to main) | tech-debt | v1.2.0 |
| VC-043 | ESLint for app and extension | tech-debt | v1.2.0 |
| VC-044 | Electron 33 → 45 (EOL runtime with high advisories), electron-builder 26, vitest 5 | security | v1.2.0 |
| VC-045 | Window/IPC hardening: sandbox, CSP, navigation lock, path guards; bridge Host check, rate limit, input cleaning | security | v1.2.0 |
| VC-046 | Prune unusable cookie browsers on Windows; remove extension YouTube/Reddit buttons | cleanup | v1.2.0 |
| VC-047 | Smaller package: renderer libs out of app.asar, 2 Chromium locales | perf | v1.2.0 |
| VC-048 | Remove debug `console.log`; secrets scan of tree + history (clean) | cleanup | v1.2.0 |
| VC-049 | Tests: guards unit tests, clipboard-watch e2e, smoke hardening checks | test | v1.2.0 |
| VC-050 | Bridge rejects non-video links with a clear TR/EN reason; Windows cookies hint (QA F2, F3, F5) | bug | v1.2.0 |
| VC-052 | Extension Save button froze at "10%" on downloads over 60 s (poll cap); found in the release e2e | bug | v1.2.0 |
| VC-051 | E2E runs leave nothing in %TEMP%: one root per run with its own TEMP/TMP, tree kill, cleanup + growth check in every suite | tech-debt | v1.2.1 |
| VC-004 | Extension folder kept in `<userData>/extension` (Portable deleted it on close); refreshed on version change | bug | v1.2.1 |
| VC-002 | Extension texts in Turkish and English (`chrome.i18n`, browser language, English fallback); data-state for tests | UX | v1.2.1 |
| VC-053 | yt-dlp runs with `<userData>/tmp`; leftover `_MEI*` folders swept (rename test + minimum age); nothing in %TEMP% (D-026) | bug | v1.2.2 |
| VC-010 | Settings shows the yt-dlp version: `--version` no longer killed after 4 s, failures not cached, renderer asks again | bug | v1.2.2 |
| VC-008 | Subtitles `en,tr,en-orig`; a subtitle error retries once without subtitles instead of failing the download (D-028) | bug | v1.2.2 |
| VC-054 | Portable: unpack dir per launch, a second launch hands over and exits (code 0); later starts remove old unpack dirs (D-027) | bug | v1.2.2 |
| VC-063 | Hardening #2: renderer settings/library patches validated (D-030), Portable launch-at-startup entry (D-031), Ctrl+Shift+V removed (D-029), Electron 45.8.2, unit tests clean their temp dirs | security | v1.2.2 |
| VC-065 | YouTube channel/@handle/playlist and Reddit subreddit/user links refused everywhere (TR/EN); every yt-dlp tree ended at timeout and at quit; e2e proves zero yt-dlp after close (D-037) | bug | v1.2.3 |
| VC-066 | Settings rule row wraps, select/chips ellipsize; 60-character collection stays inside the card at 1180/1008/920 px (D-038) | UX | v1.2.3 |
| VC-059 | Portable zip payload: window 14.2 s → ~7.5 s median on the dev machine (D-039) | perf | v1.2.3 |
| VC-058 | Progress never goes backwards within a job; creator shows with @ while downloading (D-040) | UX | v1.2.3 |
| VC-068 | Failed jobs store an error code; the row follows a runtime language switch (D-040) | UX | v1.2.3 |
| VC-067 | Bare `domain.tld` is a link (same answer as https); empty state and preset preview use the UI language's placeholders (D-040) | UX | v1.2.3 |

# VaultClip backlog

Single source of truth for work (process: `docs/PROCESS.md`). Re-prioritized at the start of every sprint.

**Sources used to build it (2026-12-17):** `STATE.md`, `v1.1.md` (folded in here and deleted), `docs/ROADMAP.md` chunks 04-15, TODO/FIXME/debug leftovers in the code (one `console.log`, no TODO/FIXME), the hardening review of sprint 0. There is no `docs/qa/` folder, no open GitHub issue and no Hermes QA report for this project yet; new QA passes go to `docs/qa/YYYY-MM-DD-*.md` and their findings land here.

Priority: **P0** broken for users now · **P1** next sprint · **P2** soon · **P3** someday.
Size: **S** < half a day · **M** about a day · **L** several days.
`Kaan` = needs money, Kaan's identity or an account; agents do everything else around it.

## Next up (sprint 1 candidates, in order)

| ID | Title | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-004 | Portable build: extension folder disappears when the app closes | bug | P1 | S | On first run the app copies `resources/extension` to `<userData>/extension` (and refreshes it when the app version changes); "Eklenti klasörünü aç" opens that copy. Unit test for the copy/refresh rule; e2e loads the extension from the copied folder. |
| VC-002 | Extension texts in Turkish and English (QA 2026-12-17 F1) | UX | P1 | S | Popup and in-page texts (Save, Saved ✓, Connected, App Offline, Save Current Tab, collection/format labels, job statuses instead of raw `[failed]` keys) come from `chrome.i18n` with `_locales/tr` and `_locales/en`; browser language decides. Extension e2e checks `data-state` attributes, not English text, and passes in both locales. |
| VC-008 | A subtitle error kills the whole download (QA F4, seen on YouTube) | bug | P2 | S | `--sub-langs` narrowed to `en,tr,en-orig`; if yt-dlp fails and stderr mentions subtitles, retry once with no subtitles. Unit test on the args and the retry decision. |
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
| VC-010 | `getStatus()` returns `ytDlpVersion: null` on the first call | bug | P3 | S | Version read retried in the background after the 4 s timeout; Settings shows the real version within 10 s of start. |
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
| VC-018 | X DOM selector fragility | tech-debt | P3 | S | X Save-button selector moved to one constant with a fallback; a fixture HTML test in the extension e2e. |
| VC-051 | E2E runs leak GBs into %TEMP% (found in the C: cleanup, 2026-12-17) | tech-debt | P1 | S | In 2 days, about 400 `vaultclip-e2e-*` profile dirs (~4.5 GB, `app/e2e/lib/harness.mjs:33`, `tests/e2e/real-run.cjs:20`) and 291 `_MEI*` dirs (8.2 GB) piled up in %TEMP%. The `_MEI*` dirs are yt-dlp.exe's PyInstaller unpack folders, left behind when `taskkill /F` kills yt-dlp. Every e2e run removes its temp root in `finally` (also on failure). yt-dlp is stopped gracefully before any force kill, or the harness deletes `_MEI*` dirs that the run created. After a full e2e run, %TEMP% contains no new `vaultclip-e2e-*` or `_MEI*` dirs (checked by the harness). |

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

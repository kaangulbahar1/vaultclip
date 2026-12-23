# VaultClip backlog

Single source of truth for work (process: `docs/PROCESS.md`). Re-prioritized at the start of every sprint.

**Sources used to build it (2026-12-17):** `STATE.md`, `v1.1.md` (folded in here and deleted), `docs/ROADMAP.md` chunks 04-15, TODO/FIXME/debug leftovers in the code (one `console.log`, no TODO/FIXME), the hardening review of sprint 0. There is no `docs/qa/` folder, no open GitHub issue and no Hermes QA report for this project yet; new QA passes go to `docs/qa/YYYY-MM-DD-*.md` and their findings land here.

Priority: **P0** broken for users now · **P1** next sprint · **P2** soon · **P3** someday.
Size: **S** < half a day · **M** about a day · **L** several days.
`Kaan` = needs money, Kaan's identity or an account; agents do everything else around it.

## Next up (after 2.0.0, D-045..D-057)

| ID | Title | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-073 | Publish the website (`site/`) | feature | P1 | S | `Kaan` (domain, legal name, contact e-mail in `site/config.mjs`). Then `node site/build.mjs --release` passes, the site is online and `site.e2e` passes against the public address. |
| VC-074 | Phone apps in TestFlight and Play internal testing | feature | P1 | M | `Kaan` (Apple Developer and Play accounts). The builds from `mobile/` install from both stores' test tracks; scanning with a real camera and a phone on real Wi-Fi are checked there for the first time. |
| VC-075 | Switch sales on | feature | P2 | M | `Kaan` (a payment provider's written yes, seller details). `SALES_OPEN` is true, a bought key unlocks Pro in the packaged app, a refunded one can be refused in the next version. |
| VC-076 | Phone archive over VPN addresses (Tailscale, `100.64.0.0/10`) | feature | P3 | S | The app lists the VPN address when there is one and the phone finds the computer away from home. The apps already accept these addresses. |
| VC-077 | CI on macOS too, with a step of its own for each offline suite | test | P2 | S | `Kaan` once: `gh auth refresh -h github.com -s workflow` (GitHub lets no app change workflow files without it). Then `ci.yml` runs on `windows-latest` and `macos-latest` and the import at the end of `smoke.e2e.mjs` goes. |
| VC-055 | Extension: the reason of a job that failed during download shows in the app's language, not the browser's (QA 1.2.1, rest of F1) | bug | P3 | S | The bridge `/status` returns the failure code next to the text, and the extension shows its own `_locales` text for known codes; e2e with an English browser and a Turkish app sees English. |
| VC-012 | Main process stalls 2-4 s while the engine installs on first run | perf | P2 | M | Profile the first run; the stall source (antivirus scan, SHA-256, sync I/O) is found and moved off the main thread. Bridge `/health` answers in < 500 ms during install (measured in e2e). |
| VC-019 | Old 1.0.0 files on the GitHub `latest` release | cleanup | P2 | S | Releases are now published per tag (`vX.Y.Z`); the old `latest` release is marked as superseded in its notes and its 1.0.0 assets are removed. README links to the newest tagged release. |

## Later

| ID | Title | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-001 | Windows code signing (SmartScreen warning) | security | P1 | M | `Kaan` (paid certificate or Azure Trusted Signing). Then `win.azureSignOptions`/`certificateFile` in electron-builder; Setup and Portable exe show the publisher; RELEASE.md updated. |
| VC-015 | Chrome Web Store listing | feature | P2 | M | `Kaan` (developer account). Store package built in CI, listing text TR/EN, privacy statement (no media leaves the machine). |
| VC-017 | Apple signing and notarization; then publish the Mac package | security | P1 | M | `Kaan` ($99/year Apple Developer). Roadmap chunk 11. |
| VC-007 | Optional HEVC for best quality | feature | P3 | S | Settings toggle "En iyi kalite (HEVC, Windows'ta eklenti gerekebilir)"; default stays h264. Unit test on the format selector. |
| VC-009 | Verify `vm.tiktok.com` short-link dedupe on a normal network | test | P3 | S | Real short link downloads once, second paste is `duplicate` (the dev machine IP is blocked by TikTok). |
| VC-014 | Save button on a logged-in X timeline | test | P3 | S | Extension e2e on a logged-in X timeline (`Kaan` for a test account). |
| VC-032 | `VaultClip.bat` dev launcher fails on Node 26 + npm 11 | bug | P3 | S | Root cause (found in sprint 0): npm 11 does not run dependency install scripts unless approved, and Electron 45 downloads its binary lazily anyway; the e2e harness now runs `electron/install.js` when the binary is missing. The launcher runs `node node_modules/electron/install.js` when `node_modules/electron/dist` is empty, or the repo approves the electron/ffmpeg-static install scripts (`npm install-scripts approve`). |
| VC-034 | ffmpeg is 80 MB of the 136 MB installer | perf | P3 | M | Evaluate a smaller ffmpeg build with only the codecs used (h264/aac merge, mp3, gif, trim); installer shrinks by ≥ 40 MB with all e2e formats green. |
| VC-061 | Optional, configurable global shortcut (Ctrl+Shift+V was removed, D-029) | feature | P3 | S | Off by default; Settings lets the user pick a combination, and the app refuses ones Windows or common apps use (Ctrl+Shift+V, Ctrl+Alt+V); registration failure is shown; e2e registers and unregisters. |
| VC-062 | Build tooling: `tar` ≤ 8.0.1 advisories under electron-builder 26 (D-030) | security | P3 | S | electron-builder (or an `overrides` entry) brings tar ≥ 8.0.2; `dist:win` builds Setup + Portable and the packaged smoke is green; `npm audit` shows no high. |
| VC-064 | App e2e test 11 flaked once: Download button not enabled within 5 s after the second bad link (hardening #2, D-033) | test | P3 | S | Reproduce with 20 runs of test 11 alone; if it recurs, log the button's `data-state` and input value on timeout and fix the cause (app or harness). |
| VC-069 | yt-dlp tree kill relies on `taskkill.exe`; if it fails, the fallback kills only the first process and its child may survive (review D-043) | tech-debt | P3 | M | Windows Job Object with kill-on-close for every yt-dlp process (native helper or addon, reviewed for attack surface); unit test with a failing taskkill; app e2e still zero yt-dlp after close. |

## Roadmap (creator tracking and selling, see `docs/ROADMAP.md`)

| ID | Chunk | Type | P | Size | Acceptance criterion |
|---|---|---|---|---|---|
| VC-021 | 05 SQLite storage layer | tech-debt | P2 | M | As in chunk 05. |
| VC-022 | 06 Persistent job queue | feature | P2 | M | As in chunk 06. |
| VC-026 | 10 Extension "Follow" button | feature | P3 | S | As in chunk 10. |
| VC-027 | 11 Release pipeline and auto-update | feature | P2 | M | As in chunk 11 (needs VC-001 for Windows auto-update trust). |
| VC-030 | 14 Opt-in error reporting | feature | P3 | S | As in chunk 14. |
| VC-031 | 15 Cloud index design doc | feature | P3 | S | As in chunk 15. |

## Done (merged; the version is the release it ships in)

| ID | Title | Type | Shipped |
|---|---|---|---|
| VC-013, VC-018, VC-020, VC-036..VC-039, VC-056, VC-057, VC-060, VC-070, VC-071, VC-072 | Interface items of 1.x, fixed with the new interface (D-045) | UX | v2.0.0 |
| VC-003, VC-011, VC-035 | Posts behind a login (in-app session instead of exported cookies), collection names in the profile's language, rules offered when a clip is moved | feature | v2.0.0 |
| VC-016 | macOS package built, opened and smoke-tested on a real Mac (publishing waits for VC-017, D-057) | feature | v2.0.0 |
| VC-023, VC-024, VC-025 | Follow TikTok accounts and YouTube channels | feature | v2.0.0 |
| VC-028 | Offline licences, not switched on (D-051) | feature | v2.0.0 |
| VC-029 | Website and legal pages, built and tested, not online (D-056) | feature | v2.0.0 |
| VC-033 | E2E for MP3, GIF, collections and rules | test | v2.0.0 |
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

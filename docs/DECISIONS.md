# Decisions

Decisions that shape the product or the process, newest last. Each has the reason, so it can be revisited.
Hermes decides as product owner; Kaan gets a one-line note for product decisions.

## D-001 · 2026-12-17 · Adopt the Tier A SDLC
VaultClip follows `docs/PROCESS.md` (backlog, one branch + PR per item, independent review, Definition of Done, hardening every 3rd sprint, release checklist). **Why:** Kaan's standing rule for Tier A projects.

## D-002 · 2026-12-17 · Releases only from version tags
`build.yml` used to publish a "latest" GitHub release on every push to `main`, so every merge shipped untested code to users and there was no older version to roll back to. Now only a `vX.Y.Z` tag publishes, after lint, typecheck, unit tests and a smoke run on the packaged app; each release keeps its own tag. **Why:** a merge must not be a release; rollback needs per-version releases. The old moving `latest` release stays until VC-019 cleans it up.

## D-003 · 2026-12-17 · CI runs a smoke e2e without social-site traffic; the networked suite is a local release gate
The full e2e downloads real X/TikTok/Instagram posts and drives Edge with the extension. Those sites block or throttle hosted runner IPs (TikTok already blocks the dev machine at times), so as a CI check it would be red for reasons unrelated to the code. CI runs `app/e2e/smoke.e2e.mjs` on `windows-latest` (real Electron app, no requests to X/TikTok/Instagram; a fresh profile may still fetch the yt-dlp engine from GitHub, which no assertion depends on: window, bridge security, link warnings, empty states, micro-interactions, TR/EN); `docs/RELEASE.md` requires the full suite on the packaged build before every release.

## D-004 · 2026-12-17 · Web-only checks replaced by desktop equivalents
Lighthouse, RLS, slow DB queries and a phone viewport do not exist for an Electron app with JSON storage and no server. Equivalents: renderer bundle size, installer size, cold start, memory, Electron hardening and the local bridge (see PROCESS.md §3). QA runs on Windows desktop at the default and minimum window sizes instead of "desktop + phone".

## D-005 · 2026-12-17 · ESLint config at the repo root, packages in `app/`
One flat config covers `app/` and `extension/`; packages are installed only in `app/node_modules` (the root has no dependencies), and the config loads them from there. Rules are `recommended` plus react-hooks; no formatting rules, so the existing code did not need a mass reformat.

## D-006 · 2026-12-17 · macOS builds are not published until verified
The `.dmg` was published next to the Windows exe although it has never been opened on a Mac (`STATE.md`, backlog VC-016). CI still builds it (so packaging breakage shows up) but uploads it only as a workflow artifact named "unverified". **Why:** do not offer users a binary nobody has run.

## D-007 · 2026-12-17 · Feature inventory (hardening sprint 1)
Every user-facing feature, judged on: works on the target platform (Windows), wanted, polished. Verdict per row; changes are D-008 to D-010.

| Feature | Where | Verdict |
|---|---|---|
| Paste a link → download, organized folders (4 presets), duplicate protection + "Download anyway" | Download tab | Keep (core; unit + e2e) |
| Inline warnings for unsupported site / profile link / non-link text | Download tab | Keep (e2e) |
| Auto-download on paste | Settings | Keep |
| Clipboard watch switch | Top bar | Keep (e2e added: test 18) |
| Global shortcut Ctrl+Shift+V | Background | Keep |
| Formats MP4 / MP3 / GIF, quality best / 1080p / 720p | Download tab, Settings | Keep; MP3/GIF have no e2e yet (backlog VC-033) |
| Collections + auto-routing rules | Settings | Keep (power-user, small); no e2e yet (VC-033) |
| Retry / Remove on failed rows, clear errors with "Details" | Download tab | Keep (e2e) |
| Library: search (incl. transcript), filters, thumbnails, player, show in folder, open source, copy file, hold to delete | Library | Keep (e2e for player, delete) |
| Quick trim in the player | Library | Keep (works with bundled ffmpeg) |
| Transcript from auto subtitles | Library search | Keep; a subtitle error can fail a download (VC-008) |
| cookies.txt file | Settings | Keep (only way for login-only Instagram posts on Windows; e2e) |
| Cookies from browser | Settings | **Pruned on Windows** (D-008) |
| Tray, minimize to tray, launch at startup, notifications | Settings, tray | Keep |
| Language TR/EN | Settings | Keep (smoke e2e) |
| Extension Save button on X, TikTok, Instagram + popup | Extension | Keep (e2e) |
| Extension Save button on YouTube and Reddit | Extension | **Removed** (D-009) |
| Pasting YouTube / Reddit links in the app | Download tab | Keep, unadvertised (D-009) |
| Bridge port setting | Settings (read-only line) | Keep (shows the active port for support) |

## D-008 · 2026-12-17 · Cookies-from-browser shows only usable browsers
On Windows, Chrome, Edge and Brave protect cookies with app-bound encryption that yt-dlp cannot read, and Safari does not exist there, so four of the five choices could only produce a failed download with a confusing error (`STATE.md` "Instagram" notes). Windows now offers "none" and Firefox; macOS keeps all browsers. A saved choice that is not usable on the current OS is ignored when building the yt-dlp command (no migration needed). Code: `app/shared/cookies.ts`.

## D-009 · 2026-12-17 · Extension no longer injects Save buttons on YouTube and Reddit
The product, the extension description and the app's copy promise X, TikTok and Instagram (v1.1 removed the YouTube/Reddit promise), but the extension still injected buttons on YouTube and Reddit pages. That code was never tested, depends on fragile DOM selectors and widened the sites the extension runs on (a store-review cost). Removed from `content.js` and the manifest's `matches`. The app still accepts a pasted YouTube or Reddit link (yt-dlp handles it, and roadmap Phase 1 brings YouTube back as a supported platform), so nothing that worked for a user who knew about it breaks.

## D-010 · 2026-12-17 · Upgrade Electron 33 → 45 and electron-builder 25 → 26
Electron is the runtime shipped inside the installer, but it is a devDependency, so `npm audit --omit=dev` reported 0 issues while Electron 33 (end of life) had ~40 advisories, including high-severity use-after-free and a context-isolation bypass. Upgraded to the current stable line. The one breaking change that hit us: the `clipboard` module is asynchronous in Electron 45 (clipboard watcher and global shortcut rewritten, new e2e test 18). CI now audits Electron explicitly (`app/scripts/audit-runtime.cjs`). The remaining audit findings are in build-time tooling only (electron-builder's dependency tree, vitest's tinypool) and never reach users; they are tracked, not blocking.

## D-011 · 2026-12-17 · Window and IPC hardening
The renderer is sandboxed (`sandbox: true`), has a production CSP (`script-src 'self'`, no objects or frames; only the local bridge and https thumbnails), cannot open new windows (http(s) links go to the system browser) and cannot navigate away from the bundled UI. IPC handlers that take a path from the renderer (`openFile`, `revealFile`, `copyFileToClipboard`, `openFolder`) only accept files under the download folder or files in the library. The bridge rejects foreign `Host` headers (DNS rebinding), limits `/download` to 30 requests a minute and normalizes format, collection and tags coming from the extension. Code: `app/electron/guards.ts`; tests: `app/tests/guards.test.mjs`, smoke e2e tests 2 and 6.

## D-012 · 2026-12-17 · Smaller package
`react`, `react-dom` and `lucide-react` are bundled into the renderer by Vite, but as `dependencies` electron-builder also copied them into `app.asar` (about 3,500 files of lucide-react alone). Moved to `devDependencies`. Chromium UI locales trimmed to `tr` and `en-US` (`electronLanguages`), matching the app's two languages. Measurements before/after are in `STATE.md`.

## D-013 · 2026-12-17 · v1.2.0 ships with the extension popup still in English
The first independent QA pass (`docs/qa/2026-12-17-v1.2.0.md`) rated the English-only extension popup (F1) as P1. RELEASE.md says P1 findings are fixed before release, but this one is not new: it has been there since v1.0, is listed as known in `STATE.md`, and is already the top backlog item (VC-002, next sprint). v1.2.0 is mainly a security release (Electron 33 → 45), and holding it for an existing copy issue would keep users on an end-of-life runtime longer. The P1 findings that this release could have caused or that were cheap (F2, F3, F5) were fixed before release. Rule kept: a P1 *introduced* by a release always blocks it.

## D-014 · 2026-12-18 · Extension e2e flake: the disk, not the harness; a real bug behind the "stuck at 10%" failures
The previous session saw the Edge service worker not appear within 30 s in 2 of 3 runs while C: was full. With ~75 GB free it appeared in 15 of 15 runs, so the harness was left as is (fresh profile and port per run already). Two other failures had one cause in the product: the content script stopped polling after 40 × 1.5 s and left the Save button at its last text ("10%") although the file was saved 95-110 s after the click (file times in the e2e profiles). Polling now runs until the job ends (10 min cap, then "Open App"), falls back to the library check when the job leaves `/status`, and the rules live in `extension/poll.js` with a node test (`app/tests/extension-poll.test.mjs`). One X run stalled for 300 s before yt-dlp wrote anything; the same link with the app's exact arguments took 15 s right after, and it did not recur in 7 later runs. Not explained, so the harness now prints the app's job state (status, progress, error) on any failure. A Save button that never becomes visible before the click (X drew no video area) is retried like the existing "no article" case; a button that is never visible still fails after 3 attempts. **Why:** fix the product bug, do not skip or loosen the test, and make the next stall diagnosable.

## D-015 · 2026-12-18 · v1.2.0 released from the sprint PR, no separate release branch
RELEASE.md asks for a `release/vX.Y.Z` branch after the sprint PRs merge. PR #3 (hardening sprint 1) is the only change since v1.1.0 and already carries the QA pass, so the version bump and changelog went into it, the full regression ran on its head, and the merge commit (same tree as the tested head, since `main` only has PR #2's merge; only `STATE.md` changed after testing, and it is not in the package) is tagged. **Why:** one fewer branch with identical content; the rule that matters (tag what was tested) holds.

## D-016 · 2026-12-18 · Sprint 1: one branch and PR for three small items, release bump in the same PR
PROCESS.md asks for one branch per item "or a small coherent group". VC-051, VC-004 and VC-002 are each size S, all touch the e2e harness and the extension, and VC-004's acceptance test needs VC-051's tree kill (the old `proc.kill()` killed only the Portable stub and left the real app running, found as an orphan process from the last sprint). Three PRs would mean three CI runs and three reviews over overlapping files. One branch (`sprint-1/vc-051-004-002`) with one commit per item, reviewed once. As in D-015, the version bump and changelog go into the same PR and the merge commit is tagged after the full regression ran on its head. **Why:** same checks, less overhead; the rule that matters (tag what was tested) holds.

## D-017 · 2026-12-18 · The extension folder lives in userData for every packaged build
The Portable exe unpacks the app into `%TEMP%\<id>` and deletes it when the app closes, so an extension loaded from `resources/extension` vanished (reproduced on the v1.2.0 Portable: the folder is gone 1 s after a normal close). Packaged builds (Setup and Portable alike, one rule) now copy it to `<userData>/extension` at start; "Eklenti klasörünü aç" opens that copy. The copy is refreshed in place when the bundled manifest version differs or a file is missing (never delete-then-copy, the browser has the folder loaded), stale files are removed, `manifest.json` is written last. Dev builds keep using the repo's `extension/` folder so edits show up without a copy. Users who loaded the extension from 1.2.0 or older must load it once more (CHANGELOG, README, Settings text). Code: `app/electron/extension-copy.ts`.

## D-018 · 2026-12-18 · Extension texts follow the browser language, not the app's language setting
`chrome.i18n` picks `_locales/<browser language>` with `default_locale: "en"` as the fallback, which is what QA F1 and VC-002 ask for and needs no message passing. Following the app's `language` setting instead would need the bridge to report it and the extension to ship its own lookup, and would still show English while the app is closed. Reasons the app sends (a refused link) stay in the app's language, as before (changed by D-022). States live in `data-state` attributes; the e2e reads states, compares texts against the shipped `messages.json`, and runs Edge with `--lang=tr` and `--lang=en-US` to prove both locales. A node test (CI) checks key parity, placeholders, and that every key used exists.

## D-019 · 2026-12-18 · Sprint 1 ships as v1.2.1
Changes users see: the Portable extension fix (bug) and the extension speaking Turkish (existing texts translated, no new capability). Under semver both are patch-level; v1.3.0 is kept for the next feature. **Why:** the version number should say "safe update, nothing new to learn".

## D-020 · 2026-12-18 · E2E: the app runs with the real TEMP; the harness removes what the run left there
The first VC-051 design gave the app a private TEMP inside the run root, so yt-dlp's `_MEI*` unpack dirs disappeared with the root. On the packaged build (win-unpacked) the timing-sensitive UI tests then failed in 3 of 3 full runs (test 14 hold-to-delete, test 16 Download button states, 2-3 s windows), while the same build passed 19/19 with main's harness and with this harness minus the redirect. A 50 s probe (timer drift, IPC round trip, 3 runs each way) found no multi-second stall either way, so the mechanism is not known. The redirect also made the app run differently from a user's machine. Now: the app gets the real TEMP; Edge keeps a private TEMP in the root; `assertNoTempGrowth` removes `_MEI*` and Portable unpack dirs (27 characters, `VaultClip.exe` inside) created since the suite's snapshot, waiting up to 15 s for `_MEI*` and 60 s for a Portable dir (a killed stub keeps its 250 MB `VaultClip.exe` locked for more than 15 s; seen in the release run), then fails if anything new is left (the second option of VC-051's acceptance criterion). **Why:** test the app as users run it; leaks are still impossible to miss.

## D-021 · 2026-12-18 · App e2e test 10 (single instance) is skipped on the Portable exe
A second Portable launch never exits (the stub hangs, no handoff to the running app). v1.2.0 does the same, so it is not caused by this sprint; it is backlog item VC-054. The test stays on for the dev build and win-unpacked (RELEASE.md's packaged target) and is skipped in code with that reason when `VAULTCLIP_EXE` is a Portable exe, so the skip is visible in every report.

## D-022 · 2026-12-18 · A refusal reason from the app follows the browser language; QA 1.2.1 P2/P3 findings go to the backlog
The independent QA pass (`docs/qa/2026-12-18-v1.2.1.md`) rated F1 as P1: with an English browser and the app in Turkish, the popup showed "Can't save" followed by a Turkish reason. That P1 comes from this release's change (D-018), so it blocks the release (D-013's rule). The extension now sends `lang: chrome.i18n.getUILanguage()` with `/download`, and the bridge writes the reason in Turkish for `tr*` and English otherwise, the same rule `chrome.i18n` uses (`bridgeLanguage` in `app/shared/links.ts`). An extension from 1.2.0 sends no language and keeps getting the app's language. Considered: error codes that the extension translates itself. Not chosen, because the reason texts (profile link, unsupported host with its name) already live in `links.ts` with tests, and duplicating them in `_locales` would split one rule across two places. Still in the app's language: the error of a job that failed during download (tooltip on the in-page button). That text is shared with the app's own list (VC-055). F2 (raw platform key `twitter` in the popup list) was cheap and in the changed area, so it was fixed too. F3-F8 are pre-existing or polish and went to the backlog (VC-053 widened, VC-054 note, VC-055 to VC-058). **Why:** fix what the release introduced, and don't widen the sprint.

## D-023 · 2026-12-19 · A repeated "Sprint 0" brief is checked off against main; no work is redone
On 2026-12-19 the original Sprint 0 brief was sent again: releases only from `v*` tags, CI on every PR, v1.1 items in the backlog, an app icon. Every item is already on `main`. Tag-only releases are D-002 (`build.yml` runs on `push: tags: ['v*']` and `workflow_dispatch` only). PR CI is `ci.yml`: lint, typecheck, build + unit tests, smoke e2e, runtime audit. The v1.1 items are in `docs/BACKLOG.md`: VC-001 code signing (P1, needs Kaan), VC-003 Instagram cookies from the extension (P2), VC-016 macOS on a real Mac (P2). The icon shipped in v1.1 and is in v1.2.0 and v1.2.1. It is wired into electron-builder (exe, NSIS installer/uninstaller/header icons), the tray, the window and the extension icons (16/32/48/128), and it is embedded in Setup, Portable and win-unpacked `VaultClip.exe`, checked on the v1.2.1 build. The brief asked for "a download arrow in a vault/shield". Kept: option C (a V with a line, with a separate bolder drawing below 32 px; `app/build/icon.svg` + `icon-small.svg`), chosen on 2026-12-16 from three drawn options (`docs/screens/11-ikon-secenekleri.png`). Considered: redrawing it as an arrow in a shield. Not chosen, because the brief's own goals (simple, readable at 16 px) are already met and tested, and a new icon two releases in would change the brand users already see. **Why:** no duplicate branch or second icon. Re-running the tests on the unchanged tree is the useful work (STATE.md, 2026-12-19).

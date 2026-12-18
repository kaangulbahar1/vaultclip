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

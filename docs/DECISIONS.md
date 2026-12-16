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

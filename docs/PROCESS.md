# VaultClip development process (SDLC)

Kaan's standing rule for **Tier A** projects (arkipel, fon-takip, GentlemansGuide, vaultclip, focus-pup, sidequest-journal), adapted to this repo: an Electron desktop app (Windows first, macOS later) plus a Chrome/Edge MV3 extension. There is no server and no database, so checks such as RLS and slow queries are replaced by their desktop equivalents below. The website (`site/`) and the phone page have their own e2e.

Roles: **Hermes** is the PM/product owner. Coding agents are the developers. A **different agent or model** does QA and code review (Codex reviews Claude's PRs, or a reviewer subagent on another model). Kaan gets one line per release and is only asked about money, his identity or account access.

## 1. Backlog — `docs/BACKLOG.md`
- Single source of truth. Each item: ID (`VC-NNN`), title, type (feature / bug / tech-debt / cleanup / perf / security / UX), priority P0-P3, size S/M/L, acceptance criterion.
- Inputs: QA passes (`docs/qa/`), Hermes change requests, user feedback, TODO/FIXME in code, `docs/ROADMAP.md` chunks, GitHub issues.
- Re-prioritize at the start of every sprint. Delete stale items instead of letting them pile up. Done items move to the "Done" section with the release they shipped in.

## 2. Sprint (one focused batch, about 1-3 days of agent work)
- Pick the top items. One branch per item (or a small coherent group): `feat/VC-012-short-name`, `fix/…`, `chore/…`, `hardening/sprint-N`. Then a PR into `main`.
- **Definition of Done**
  - Acceptance criterion met.
  - Tests added or updated and green: `npm --prefix app test` (vitest + node unit tests) and `npm --prefix app run test:smoke` (real app, no requests to X/TikTok/Instagram). Flows that touch downloading or the extension also run the full suite `npm --prefix app run test:e2e` locally (it needs real X/TikTok/Instagram and Edge, so it is not a CI check).
  - `npm run lint` and `npm run typecheck` clean, `npm run build:app` passes.
  - UI changes: screenshots from the real app (`npm --prefix app run screens`, saved in `docs/screens/`) at the default window size; layout changes also at the minimum window size (920×640, e.g. with CDP `Emulation.setDeviceMetricsOverride`); Kaan's UI micro-interaction rule applied where it fits, and the PR lists which patterns were used.
  - UI strings in Turkish and English (`language` setting); Turkish is the default.
  - `STATE.md` and `docs/BACKLOG.md` updated; `CHANGELOG.md` entry under "Unreleased".
- **Code review**: before merge an independent reviewer checks correctness, security, readability and scope creep:
  `codex exec "review the diff of branch <branch> vs main: correctness, security, scope, dead code; list findings"`.
  Fix the findings (or record why not in the PR) before merging. Merge with a merge commit.
- **CI** (`.github/workflows/ci.yml`) runs on every PR and must be green: lint, typecheck, unit tests, build, and the offline e2e suites (smoke, which brings phone, site and extension along on CI) on Windows. macOS joins with VC-077; until then the same suites run on a Mac before a release.

## 3. Hardening sprint (every 3rd sprint, or before a big release)
- **Cleanup**: dead code, unused files and dependencies, debug leftovers (`console.log`), commented-out blocks; consistent naming.
- **Feature pruning**: list every user-facing feature (inventory in `docs/DECISIONS.md`), judge whether it works on the target platforms, is wanted and polished. Confusing, broken or half-done features are removed or hidden; the reasoning goes into `docs/DECISIONS.md`. Hermes decides; Kaan gets a one-line note.
- **Optimization** (desktop equivalents of Lighthouse): renderer bundle size (`app/dist/assets`), installer and portable exe size, cold start to first paint, memory of the main and renderer processes, engine (yt-dlp) start-up time.
- **Security**: `npm audit` (app), secrets scan of the tree and git history, Electron hardening (contextIsolation, sandbox, CSP, navigation and `window.open` blocked, IPC inputs validated), local bridge (`127.0.0.1`, extension-only origin, Host check, rate limit on `/download`, token for media), yt-dlp always spawned with an argument array and `--` before the URL, no media ever leaves the machine.
- **Tests**: fill gaps on core flows; remove flaky or meaningless tests.

## 4. Release — `docs/RELEASE.md`
Checklist in `docs/RELEASE.md`: freeze, full regression on the packaged build, independent first-time-user QA (Windows desktop, TR and EN; the app has no phone target), semver bump + CHANGELOG + tag `vX.Y.Z`, CI publishes the release from the tag, production smoke on the published exe, rollback path, 3-line note for Kaan.
P0 bugs after a release: hotfix branch from the tag, same checklist in short form.

## 5. Cadence and reporting
- Hermes moves the project through backlog → sprint → review → (hardening every 3rd sprint) → release without waiting for Kaan.
- Report to Kaan: one line per release (version, what users get, quality evidence).
- No interactive questions: decisions and their reasons go into `STATE.md` / `docs/DECISIONS.md`.

## Sprint log
| Sprint | Type | Dates | Result |
|---|---|---|---|
| 0 | Process setup + hardening #1 | 2026-12-17 | v1.2.0 |
| 1 | VC-051, VC-004, VC-002 | 2026-12-18 | v1.2.1 |
| 2 | VC-053 (+VC-010), VC-054, VC-008 | 2026-12-19 | merged, shipped in v1.2.2 |
| 3 | Hardening #2 | 2026-12-19 | v1.2.2 |
| 4 | VC-065, VC-066, VC-059, VC-058 + VC-067 + VC-068 | 2026-12-19 | v1.2.3 |
| 5 | 2.0 remaster (D-045..D-057) | 2026-12-23 | v2.0.0 |

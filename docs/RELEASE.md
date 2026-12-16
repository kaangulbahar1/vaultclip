# Release checklist

Every release follows this list (process: `docs/PROCESS.md`). Copy it into the release PR description and tick it.
Target platforms: **Windows 10/11 desktop** (macOS packages are built but not published until VC-016). The app has no phone or web target.

## 1. Freeze
- [ ] All sprint PRs merged into `main`; CI green on the last merge.
- [ ] From here on only fixes go in (on a `release/vX.Y.Z` branch if `main` must keep moving).

## 2. Full regression on a production build
- [ ] `npm run lint && npm run typecheck && npm test` (vitest + node unit tests).
- [ ] `npm --prefix app run dist:win` builds `VaultClip-Setup-X.Y.Z.exe` and `VaultClip-Portable-X.Y.Z.exe`.
- [ ] Smoke e2e on the packaged app:
      `VAULTCLIP_EXE=app/release/win-unpacked/VaultClip.exe node --test --test-concurrency=1 app/e2e/smoke.e2e.mjs`.
- [ ] Full networked suite on the packaged app (real X/TikTok/Instagram + Edge extension):
      `VAULTCLIP_EXE=… npm --prefix app run test:e2e` (skip the build step by running `node --test --test-concurrency=1 --test-timeout=900000 e2e/app.e2e.mjs e2e/extension.e2e.mjs` from `app/`).
      A failure caused by a site being down or blocking the IP is retried once and noted in the PR; any other failure blocks the release.
- [ ] Screenshots refreshed if the UI changed (`npm --prefix app run screens`).

## 3. Independent QA
- [ ] A fresh agent (not the one that wrote the code) installs the release build as a first-time user, on Windows desktop, at the default and the minimum window size, once in Turkish and once in English.
- [ ] It checks every main flow: first run and engine install, paste a link (X, TikTok, Instagram), duplicate, bad link, offline, library (play, trim, show in folder, hold to delete), settings (folder, preset, quality, cookies, language), tray, extension popup and Save button.
- [ ] It checks empty and error states and all copy (TR/EN, no raw English or raw engine output in Turkish mode).
- [ ] Findings saved to `docs/qa/YYYY-MM-DD-vX.Y.Z.md`; P0/P1 findings fixed before release, the rest go to `docs/BACKLOG.md`.

## 4. Version, changelog, tag
- [ ] Version bumped (semver) in `package.json`, `app/package.json` and `app/package-lock.json` (`npm --prefix app version X.Y.Z --no-git-tag-version`, then the root `package.json` by hand); README file names updated.
- [ ] `CHANGELOG.md`: "Unreleased" renamed to `## [X.Y.Z] - YYYY-MM-DD`, written for users.
- [ ] `STATE.md` and `docs/BACKLOG.md` updated (shipped items moved to Done with the version).
- [ ] Merge to `main`, then `git tag vX.Y.Z && git push origin vX.Y.Z`.

## 5. Publish (CI)
- [ ] The tag starts `.github/workflows/build.yml`: it checks that the tag matches `app/package.json`, runs lint/typecheck/tests, builds the installers, runs the smoke e2e on the packaged app and publishes GitHub release `vX.Y.Z` (Setup, Portable, extension zip; notes from this changelog), marked as latest.
- [ ] There is no staging channel for a desktop app: the "staging" step is the packaged-app smoke in CI plus the local regression above.

## 6. Production smoke
- [ ] Download `VaultClip-Portable-X.Y.Z.exe` from the published GitHub release (not the local build) and run the smoke e2e against it:
      `VAULTCLIP_EXE=<downloaded exe> node --test --test-concurrency=1 app/e2e/smoke.e2e.mjs`.
- [ ] The release page lists Setup, Portable and the extension zip; the notes match the changelog.
- [ ] **Rollback path:** the previous tag's release stays published. If the new release is broken, mark the previous release as latest again (`gh release edit vPREV --latest`), mark the broken one as pre-release, then hotfix. (v1.1.0 and older were published under the moving `latest` tag only; the first rollback target with its own tag is v1.2.0.)

## 7. Note for Kaan
- [ ] Three lines: version, what changed for users, quality evidence (tests, QA result).

## Hotfix (P0 after a release)
Branch `hotfix/vX.Y.Z+1` from the tag → fix + test → CI green → steps 2 (unit + smoke + the affected e2e only), 4, 5, 6, 7.

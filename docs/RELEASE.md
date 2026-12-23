# Release checklist

Every release follows this list (process: `docs/PROCESS.md`). Copy it into the release PR description and tick it.
Target platforms: **Windows 10/11 desktop** (the macOS package is built and smoke-tested but not published until it is signed, VC-017). The phone apps and the website have their own steps in `mobile/README.md` and `site/README.md`; the phone page ships inside the app.

## 1. Freeze and prepare the version
- [ ] All sprint PRs merged into `main`; CI green on the last merge.
- [ ] Branch `release/vX.Y.Z`. From here on only fixes go in.
- [ ] Version bumped (semver) **before** testing, so the build that is tested is the build that ships: `npm --prefix app version X.Y.Z --no-git-tag-version` (app `package.json` + lockfile), root `package.json` and `extension/manifest.json` by hand (the extension ships with the app and carries the same version; CI refuses a tag that does not match both), README file names.
- [ ] `CHANGELOG.md`: "Unreleased" renamed to `## [X.Y.Z] - YYYY-MM-DD`, written for users.

## 2. Full regression on a production build
- [ ] `npm run lint && npm run typecheck && npm test` (vitest + node unit tests).
- [ ] `npm --prefix app run dist:win` builds `VaultClip-Setup-X.Y.Z.exe` and `VaultClip-Portable-X.Y.Z.exe`.
- [ ] Smoke e2e on the packaged app (PowerShell, from `app/`):
      `$env:VAULTCLIP_EXE = (Resolve-Path release\win-unpacked\VaultClip.exe).Path; node --test --test-concurrency=1 e2e/smoke.e2e.mjs`
- [ ] Full networked suite on the packaged app (real X/TikTok/Instagram + Edge; the extension test loads the extension bundled in the package), same shell:
      `node --test --test-concurrency=1 --test-timeout=900000 e2e/app.e2e.mjs e2e/extension.e2e.mjs e2e/windows.e2e.mjs`
      A failure caused by a site being down or blocking the IP is retried once and noted in the PR; any other failure blocks the release.
- [ ] Screenshots refreshed if the UI changed (`npm --prefix app run screens`).

## 3. Independent QA
- [ ] A fresh agent (not the one that wrote the code) installs the release build as a first-time user, on Windows desktop, at the default and the minimum window size, once in Turkish and once in English.
- [ ] It checks every main flow: first run and engine install, paste a link (X, TikTok, Instagram), duplicate, bad link, offline, archive (search, play, trim, collections, hold to delete), Browse, Follow, Phone (pair, watch, send a link), settings (folder, preset, quality, language), tray, extension popup and save button.
- [ ] It checks empty and error states and all copy (TR/EN, no raw English or raw engine output in Turkish mode).
- [ ] Findings saved to `docs/qa/YYYY-MM-DD-vX.Y.Z.md`; P0/P1 findings fixed before release, the rest go to `docs/BACKLOG.md`.

## 4. Merge and tag the tested commit
- [ ] `STATE.md` and `docs/BACKLOG.md` updated (shipped items marked with the version).
- [ ] Release PR merged into `main` (merge commit); tag exactly the tested commit: `git tag vX.Y.Z <sha> && git push origin vX.Y.Z`.

## 5. Publish (CI)
- [ ] The tag starts `.github/workflows/build.yml`: it checks that the tag matches `app/package.json` and `extension/manifest.json`, runs lint/typecheck/tests, builds the installers, runs the smoke e2e on the packaged app, checks that Setup, Portable and the extension zip all exist, then a separate job (the only one with write access) publishes GitHub release `vX.Y.Z` with notes from this changelog, marked as latest.
- [ ] There is no staging channel for a desktop app: the "staging" step is the packaged-app smoke in CI plus the local regression above.

## 6. Production smoke
- [ ] Download `VaultClip-Portable-X.Y.Z.exe` from the published GitHub release (not the local build): `gh release download vX.Y.Z -p "VaultClip-Portable-*" -D <empty dir>`, then run the smoke e2e against it (PowerShell, from `app/`):
      `$env:VAULTCLIP_EXE = (Resolve-Path <dir>\VaultClip-Portable-X.Y.Z.exe).Path; node --test --test-concurrency=1 e2e/smoke.e2e.mjs`
- [ ] The release page lists Setup, Portable and the extension zip; the notes match the changelog.
- [ ] **Rollback path:** the previous tag's release stays published. If the new release is broken, mark the previous release as latest again (`gh release edit vPREV --latest`), mark the broken one as pre-release, then hotfix. (v1.1.0 and older were published under the moving `latest` tag only; the first rollback target with its own tag is v1.2.0.)

## 7. Note for Kaan
- [ ] Three lines: version, what changed for users, quality evidence (tests, QA result).

## Hotfix (P0 after a release)
Branch `hotfix/vX.Y.Z+1` from the tag → fix + test → CI green → steps 1 (version), 2 (unit + smoke + the affected e2e only), 4, 5, 6, 7.

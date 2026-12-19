# Caveats, blockers and honest limits

Nothing here is published. No store account was created or touched. This page separates
what **blocks a submission** (owner decisions) from **known limits** that the copy already
works around or that a reviewer may still raise.

## Blocking before submission (owner must decide)

1. **No license / EULA in the repository.** The Microsoft Store requires *Applicable
   license terms* (10,000 chars). There is no `LICENSE` file, so the project is
   "all rights reserved" by default. The owner must choose a license or write EULA terms;
   do not copy a generic one into the listing without that decision.
2. **No privacy policy URL.** The app accesses the network and the user's social accounts
   (via a `cookies.txt` the user chooses), so Partner Center's "does this product access,
   collect, or transmit personal information?" should be answered **Yes** and needs a
   policy URL. The Chrome privacy tab recommends/requires one as well. `docs/chunks/13-site-legal.md`
   is not built; there is no `site/` in the repo.
3. **Accounts and names.** A Microsoft Partner Center account and a Chrome Web Store
   developer account are needed to submit; the product name `VaultClip` is not reserved.
   This pack does not create accounts or publish anything.
4. **Installer answers not verified.** `Architecture: x64` follows the electron-builder
   default, and `/S` is the NSIS silent switch, but neither was tested on a clean Windows
   machine for the Store package page. Confirm both before submitting.
5. **Age-rating questionnaire** is not answered. The app shows no mature content of its
   own; it displays thumbnails and titles of videos the user downloads. Owner must fill it.
6. **Legal name / "Developed by" / copyright holder.** The copy uses `© 2026 VaultClip`;
   the owner must confirm the exact legal name for `kaangulbahar1`.
7. **Code signing (VC-001).** Setup and Portable are unsigned. Windows SmartScreen may
   show an unknown-publisher warning for downloads from GitHub. Do not claim the app is
   signed, and confirm during certification whether the Store requires a signed installer
   for an MSI/EXE submission.

## Known limits reflected in the copy

- **Windows only.** No macOS claim anywhere. macOS packages exist in CI but were never
  verified on a Mac (VC-016) and are not published. No phone or web app.
- **Rights and platform terms.** All copy says to save only videos you own or have
  permission to keep, that VaultClip does not host or upload media, and that it is not
  affiliated with X Corp., Instagram, Meta or TikTok. It does not claim to bypass logins
  or paywalls. Platform terms and store policies on downloader utilities may still be a
  review risk; this pack cannot guarantee acceptance.
- **Chrome Web Store companion-app requirement.** The extension does nothing without the
  desktop app on 127.0.0.1. That is stated in the summary, the detailed description, the
  single-purpose field and the first screenshot. Reviewers may still scrutinize a
  "download-saver" extension; the privacy answers and permission justifications are written
  to match the manifest exactly.
- **YouTube and Reddit are not advertised.** The app accepts single YouTube and Reddit
  video links (VC-065 tests), and some QA screenshots contain a YouTube row, but all
  listing copy names only X, Instagram and TikTok. This avoids promising YouTube
  downloading in a browser-extension listing. If a reviewer asks, the screenshots are of
  the desktop app, not of the extension.
- **Extension install flow.** Until the extension is live in the Chrome Web Store, the
  desktop app's Settings text tells users to load the folder unpacked. The listing copy
  says the extension is bundled and that Settings shows how to load it. If the Store
  listing goes live, updating that in-app text requires a new app version (not part of this
  docs-only PR).
- **Turkish is optional.** The app and extension already ship Turkish strings, and the
  Turkish listing and screenshots are complete, but add them only together. The Chrome
  Web Store title/summary for `tr` come from `_locales/tr/messages.json`; other dashboard
  fields are entered per locale. The privacy tab is entered once (English).
- **What "no telemetry" is based on.** Code review of `app/electron/` and `extension/`
  shows network calls only to the local bridge, the yt-dlp GitHub release (engine download,
  SHA-256 checked) and the video sources the user submits. There is no analytics SDK, no
  account, no ads. That is the basis for the privacy wording.

## Assets: known imperfections

- **Chrome card 03 (settings)** shows the 1.2.3 Settings capture scrolled to the Browser
  extension section; a clipped folder-preview line with a test-profile path is visible at
  the top of the inner window. It is synthetic QA data, not personal data. Regenerate the
  card if a top-of-Settings capture becomes available.
- **MS Store screenshot 05 was changed from Settings to the failed-row state.** The
  scrolled Settings capture was not a complete standalone window, so it was dropped from
  the Store set. The build script and `assets/manifest.json` reflect the change.
- **Public content in screenshots.** QA captures show real public post titles, handles and
  thumbnails (X, Instagram, TikTok, YouTube) from the 2026-12-19 test run. They are
  ordinary public posts, but they are third-party content and trademarks. If the owner
  prefers zero third-party imagery, replace the source captures with posts of their own
  (the QA folder keeps the scripts' outputs; a re-capture is a separate task).
- **Chrome 128 icon padding.** 120 px artwork in a 128 px canvas instead of Chrome's
  suggested 96 px art with 16 px padding. Design guidance, not a hard rule; see `icons.md`.
- **`icon16.png` corner alpha** is 24/255, so its corners are nearly square at 16 px.
  Cosmetic; unchanged to match the shipped product icon.
- **Sizes in copy.** "about 136 MB installer" comes from the v1.2.3 GitHub asset
  (135,688,941 bytes). Installed size was not measured and is not claimed.
- **Screenshot button labels.** The 1.2.3 captures were taken before the VC-071 change
  (hide Retry on permanent errors); the failed-row capture used for MS 05 has a
  temporary-style error ("No video found in this post") where Retry is still expected.
  That is consistent with 1.2.3; no copy mentions Retry behavior.

## What was verified for this pack

- Copy claims were checked against `README.md`, `CHANGELOG.md`, `STATE.md`,
  `docs/RELEASE.md`, `docs/ROADMAP.md`, `app/src/App.tsx`, `app/shared/links.ts`,
  `app/electron/{engine,main,organizer}.ts`, `extension/manifest.json` and
  `extension/{background,content,popup}.js`.
- Length limits, manifest/listing consistency, links and image dimensions are checked by
  `tools/validate_store.py`; the latest run is recorded in [`VALIDATION.md`](VALIDATION.md).
- Images were inspected visually (selected English and Turkish screenshots, icons, tiles,
  poster, Chrome cards) and via alpha/size measurements.

# Store field map — what to fill in each dashboard

Both stores take the copy from the files next to this one. This page maps each dashboard
field to its value, its limit, and whether it is required. Limits come from the vendor
documentation (sources at the bottom); the validator in `tools/validate_store.py` enforces
every numeric limit listed here against the `<!-- field:… -->` blocks.

Primary locale: **English (en-US)**. Optional secondary locale: **Turkish (tr-TR)**.

## Chrome Web Store

Dashboard: <https://chrome.google.com/webstore/devconsole>. One item: the extension from
`extension/` (v1.2.3, MV3).

| Field | Required | Limit | Value for v1.2.3 |
|---|---|---|---|
| Item name | yes | 75 chars | From `manifest.json` → `__MSG_extName__`: `VaultClip — Organized Social Video Saver` (en), `VaultClip — Düzenli Sosyal Video Kaydedici` (tr). Not typed in the dashboard; change `_locales`, bump version, rebuild the zip. |
| Summary | yes | 132 chars | From `manifest.json` → `__MSG_extDescription__`: `Saves X, TikTok and Instagram videos to VaultClip on your computer with one click.` |
| Detailed description | yes | 16,000 chars | `listing-en.md` → `chrome_description`; Turkish in `listing-tr.md`. First sentence states the purpose (policy: no keyword spam). |
| Category | yes | one | **Tools**. Alternative: Workflow & Planning. |
| Language | yes | one | **English**. Add Turkish as a second locale once the `tr` listing and screenshots are ready. |
| Store icon | yes | 128×128 PNG | `assets/icons/chrome-web-store-icon-128.png` (same icon as in the zip manifest). |
| Screenshots | yes, 1–5 | 1280×800 or 640×400 | `assets/chrome/en/01…04` (4 shots; 5 is the maximum). Turkish: `assets/chrome/tr/01…04`. `…/fullbleed/` holds an alternate style of shots 2–4. |
| Small promo tile | no | 440×280 PNG/JPEG | `assets/icons/chrome-small-tile-440x280.png`. |
| Marquee promo tile | no | 1400×560 PNG/JPEG | `assets/icons/chrome-marquee-1400x560.png`. Not localizable. |
| Privacy — single purpose | yes | 1,000 chars | `listing-en.md` → `chrome_single_purpose`. |
| Privacy — permission justifications | yes | free text | `listing-en.md` → `chrome_justify_storage`, `chrome_justify_activetab`, `chrome_justify_host`, `chrome_justify_sites`. Exactly match `manifest.json` (see `permissions.md`). |
| Privacy — remote code | yes | yes/no | **No**. All code is in the zip; no `eval`, no remote scripts, no `importScripts`. |
| Privacy — data usage | yes | checkboxes | No user data collected. The extension stores two settings and a local port number and sends the chosen page link to the app on 127.0.0.1 only. |
| Privacy policy URL | conditional | URL | **Missing** — see `caveats.md`. No data leaves the device. |
| Distribution | yes | — | Public, all regions, free. |
| Test instructions | no | free text | Optional: "Install the VaultClip desktop app for Windows from the GitHub release first. The extension needs it running on 127.0.0.1." |

Package to upload: the `VaultClip-Extension.zip` asset attached to the v1.2.3 GitHub
release. It contains `manifest.json` (version 1.2.3), `_locales/en`, `_locales/tr`,
`icons/icon{16,32,48,128}.png`, the four scripts, `popup.html` and `content.css`.

## Microsoft Store (MSI/EXE app submission)

Dashboard: Partner Center → Apps and games → new **MSI/EXE app** submission. The installer
is the NSIS per-user Setup exe.

| Page / field | Required | Limit | Value for v1.2.3 |
|---|---|---|---|
| Availability — Markets | yes | — | All markets. |
| Availability — Discoverability | yes | — | Available in Microsoft Store. |
| Availability — Pricing | yes | — | Free. No trial. |
| Properties — Category | yes | one | **Photo + video**. Secondary: **Utilities + tools › File managers**. |
| Properties — Privacy policy URL | conditional | URL | **Missing**. The product accesses the network and the user's social accounts (cookies/cookies.txt); prepare one before submitting. See `caveats.md`. |
| Properties — Website / support | no | URL | `https://github.com/kaangulbahar1/vaultclip` and its Issues page. |
| Properties — Notes for certification | recommended | 2,000 chars | `listing-en.md` → `ms_notes_for_certification`. |
| Properties — System requirements | no | 200 chars each | "Windows 10 or 11 (x64)", "Internet connection". GPU/memory fields: not applicable. |
| Age ratings | yes | questionnaire | **Not answered yet.** The app is a utility and shows no mature content of its own; linked sites contain user-generated content. Owner must complete the questionnaire. |
| Packages — App type | yes | EXE or MSI | **EXE**. |
| Packages — Architecture | yes | — | **x64** (electron-builder default target, built on `windows-latest`; ARM64 not built or tested). |
| Packages — Installer URL | yes | URL | `https://github.com/kaangulbahar1/vaultclip/releases/download/v1.2.3/VaultClip-Setup-1.2.3.exe` (135.7 MB). |
| Packages — Installer parameters | yes | — | `/S` for silent install (NSIS). **Not yet verified on Windows** — confirm on a clean machine before submitting. |
| Packages — Language | yes | — | English (en-US); Turkish (tr-TR) once the second listing is added. |
| Store listing — Description | yes | 10,000 chars | `listing-en.md` → `ms_description`; Turkish in `listing-tr.md`. |
| Store listing — Short description | no | 1,000 chars | `listing-en.md` → `ms_short_description`. |
| Store listing — App features | no | 200 chars × 20 | 12 bullets (`ms_feature`) in each language file. |
| Store listing — What's new | no | 1,500 chars | `listing-en.md` → `ms_whats_new`. |
| Store listing — Keywords | no | 40 chars × 7 terms, max 21 unique words | 7 terms (`ms_keyword`) per language. |
| Store listing — Screenshots | yes (1), 4+ recommended | 1366×768 or larger PNG, max 10, 50 MB each | `assets/msstore/en/01…05.png`; Turkish `assets/msstore/tr/01…05.png`. |
| Store listing — Store logos | 1:1 box art required, 2:3 poster recommended | 1:1 300×300, 2:3 720×1080 | `assets/icons/msstore-box-art-300.png`, `assets/icons/msstore-poster-720x1080.png`. |
| Store listing — Copyright and trademark info | no | 200 chars | `© 2026 VaultClip` — owner to confirm the legal name. |
| Store listing — Applicable license terms | yes | 10,000 chars | **Missing** — there is no LICENSE or EULA in the repository. Owner must choose before submission (see `caveats.md`). |
| Store listing — Developed by | no | 255 chars | Owner to confirm the display name for `kaangulbahar1`. |

Product name: reserve **VaultClip** in Partner Center. Alternatives if the name is taken:
`VaultClip — Organized Video Downloader`, `VaultClip: Save and Organize Videos`.

## Product facts used in the copy

Every claim above is traceable to a file in this repository:

| Claim | Evidence |
|---|---|
| Version 1.2.3; Windows 10/11; macOS unverified | `app/package.json`, `extension/manifest.json`, `package.json`, `README.md`, `docs/RELEASE.md`, `STATE.md` |
| X/Twitter, Instagram, TikTok links; folder presets; duplicate protection; library filters | `README.md`, `app/shared/links.ts`, `app/electron/organizer.ts`, `app/src/App.tsx` |
| MP4/MP3/GIF, quality caps, trim, collections, auto-routing, cookies.txt | `app/src/App.tsx`, `CHANGELOG.md` |
| Save button on X/Instagram/TikTok; popup jobs; offline message | `extension/manifest.json`, `extension/content.js`, `extension/background.js`, `extension/_locales/en/messages.json` |
| Extension permissions and host access | `extension/manifest.json` (see `permissions.md`) |
| Engine installed on first run from GitHub with SHA-256 check; media stays local | `app/electron/engine.ts`, `CLAUDE.md`, `docs/ROADMAP.md` |
| English + Turkish UI; extension follows browser language | `app/src/App.tsx`, `extension/_locales/*/messages.json` |
| Tray, startup, notifications | `app/src/App.tsx`, `app/electron/main.ts` |
| macOS: not published, not verified on a Mac | `docs/BACKLOG.md` VC-016, `README.md`, `STATE.md` |

## Documentation sources

- Chrome Web Store listing fields: <https://developer.chrome.com/docs/webstore/cws-dashboard-listing>
- Chrome Web Store images: <https://developer.chrome.com/docs/webstore/images>
- Chrome Web Store privacy tab: <https://developer.chrome.com/docs/webstore/cws-dashboard-privacy>
- Chrome Web Store categories: <https://developer.chrome.com/docs/webstore/best_practices>
- Extension manifest name / description limits: <https://developer.chrome.com/docs/extensions/reference/manifest/name>, <https://developer.chrome.com/docs/extensions/reference/manifest/description>
- Microsoft Store MSI/EXE submission fields: <https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/create-app-submission>
- Microsoft Store MSI/EXE screenshots and logos: <https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/screenshots-and-images>
- Microsoft Store MSI/EXE categories: <https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/categories-and-subcategories>

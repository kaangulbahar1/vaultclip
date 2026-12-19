# Extension permissions and privacy answers

Source of truth: [`extension/manifest.json`](../../extension/manifest.json) at v1.2.3, and
the scripts it loads. The Chrome Web Store privacy tab must match this file exactly; the
Microsoft Store capability answers are at the end.

## Manifest (v1.2.3)

| Manifest key | Value |
|---|---|
| `manifest_version` | `3` |
| `name` / `description` | `__MSG_extName__` / `__MSG_extDescription__` (localized) |
| `default_locale` | `en`; locales shipped: `en`, `tr` |
| `version` | `1.2.3` |
| `permissions` | `storage`, `activeTab` |
| `host_permissions` | `http://127.0.0.1/*` |
| `background` | `service_worker: background.js` |
| `action` | `popup.html`, `default_title: VaultClip` |
| `content_scripts` | matches `*://x.com/*`, `*://twitter.com/*`, `*://*.instagram.com/*`, `*://*.tiktok.com/*`; JS `poll.js`, `content.js`; CSS `content.css`; `run_at: document_idle` |
| `icons` | `16`, `32`, `48`, `128` PNG in `icons/` |

Not requested: `tabs`, `cookies`, `downloads`, `webRequest`, `scripting`, `management`,
`notifications`, `alarms`, `web_accessible_resources`, `externally_connectable`,
`content_security_policy` overrides. There is no remote script, no `eval`, no
`new Function`, and no `importScripts`.

## What each permission does — and the reviewer justification

| Permission | Why the extension needs it | What it does **not** do | Chrome privacy tab field |
|---|---|---|---|
| `storage` | Saves the chosen collection, the chosen format and the local bridge port in `chrome.storage.local` (keys: `selectedCollection`, `selectedFormat`, `bridgePort`). | No browsing history, no page content, no identifiers. | `chrome_justify_storage` in `listing-en.md` |
| `activeTab` | When the user opens the popup and clicks **Save Current Tab**, `popup.js` calls `chrome.tabs.query({ active: true, currentWindow: true })` to read that tab's URL. Also reads the current tab URL on normal use. | No background reading of tabs; access only after the user invokes the extension. | `chrome_justify_activetab` |
| `host_permissions: http://127.0.0.1/*` | `background.js` calls the VaultClip desktop app's local HTTP bridge: `GET /health`, `GET /status`, `GET /check`, `POST /download` on ports 47821, 38421 or 29421 (first one that answers `app: "VaultClip"`). | No external hosts; no telemetry; no remote server. | `chrome_justify_host` |
| Content scripts on `x.com`, `twitter.com`, `*.instagram.com`, `*.tiktok.com` | Injects the Save button on video posts, follows job status with `GET /status`, and reads the post's video URL when the user clicks Save. The four match patterns are the only sites where any content script runs. | No access to any other site; no reading of pages the user does not visit. | `chrome_justify_sites` |

The extension's only network requests go to `http://127.0.0.1:<47821|38421|29421>/…` (see
`findBridgeBase` and `requestBridge` in `extension/background.js`). The popup and the service
worker exchange messages via `chrome.runtime.sendMessage`; no `fetch` targets a remote URL.

## Data flows (for the privacy tab)

1. **Settings:** collection name, format (`mp4`/`mp3`/`gif`) and bridge port → `chrome.storage.local` on this device.
2. **On Save:** the current tab's URL (or the post link the content script found) → `POST http://127.0.0.1:<port>/download` to the desktop app on this device.
3. **On status polling:** job id/state from `GET /status` on the local bridge; shown in the button and popup.
4. **Nothing** is sent to the developer, to Google, or to any analytics/ad service. No account, no cookies read by the extension.

Chrome's privacy tab: **no user-data types collected** (CWS defines collection as
transmitting data off the device; this extension only talks to localhost), **remote code:
No**, limited-use certification applies. A privacy policy URL is still recommended (see
`caveats.md`).

## What the user sees at install (Chrome / Edge)

Chrome builds the warning from `host_permissions` and `content_scripts`:

> Read and change your data on x.com, twitter.com, instagram.com, tiktok.com
> and 127.0.0.1

That is the full extent of the access. The listing copy explains both halves so the
warning does not surprise reviewers or users.

## Microsoft Store capability answers

The app is an Electron desktop program, not a packaged MSIX, so the Store asks about
privacy and capabilities in the submission rather than in a manifest.

| Question | Answer for v1.2.3 |
|---|---|
| Does this product access, collect, or transmit personal information? | **It accesses the network and local user files; it does not send data to the developer.** It downloads videos the user chooses from X/Instagram/TikTok/YouTube/Reddit single links, reads a optional `cookies.txt` the user selects, and stores settings/library locally. No account, no telemetry, no ads. Because the app does access online accounts/content, answer **Yes** and provide a privacy policy URL — currently missing. |
| Privacy policy URL | **Missing** — see `caveats.md`. |
| Non-Microsoft drivers or NT services | No. |
| Accessibility guidelines tested | No claim. |
| Pen/ink, touch, camera, microphone, NFC, Bluetooth, telephony | None. |
| Network access | Needed: yt-dlp engine download from `github.com/yt-dlp/yt-dlp/releases` on first run (SHA-256 verified) and video downloads from the links the user submits; the bundled extension talks to `127.0.0.1` only. |
| Local data | Settings, library index, thumbnails in the app's user-data folder; downloaded media in the folder the user chooses; a cookies file only if the user selects one. |
| Account | None. |

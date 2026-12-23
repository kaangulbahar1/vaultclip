# Store pack

Text and pictures for the Chrome Web Store, Edge Add-ons and the Microsoft Store, written for 2.0. Nothing here has been submitted. Accounts, agreements and the submit button belong to the owner.

| File | For |
|---|---|
| [listing-en.md](listing-en.md) | Every field, permission reasons, reviewer notes |
| [listing-tr.md](listing-tr.md) | Turkish text for the same fields |
| `images/app-*.png` | App pictures, 1920x1080 (Microsoft Store wants at least 1366x768, up to 10) |
| `images/browser-*.png` | 1280x800 for Chrome and Edge |
| `images/tile-440x280.png`, `images/tile-1400x560.png` | Chrome's small and large promo tiles |

Make the pictures again with `node app/e2e/store-images.mjs` after the interface changes. All clips and people in them are made up.

## Before submitting

| Needed | Why |
|---|---|
| The website online | Both stores ask for a privacy address (`/privacy/`) and a support address |
| A store build without YouTube | Both stores act on complaints about it, and Chrome's own rules forbid it. The extension already has none; the app needs a store build |
| yt-dlp and FFmpeg inside the package | Microsoft Store policy 10.2.2: an app must not fetch the program it depends on |
| Electron no more than two major versions behind Chromium | Microsoft Store policy 10.2.1 |
| Age rating questionnaire | Answer "yes" to unrestricted web access: the app has a browser |

## Words to leave out

- Platform names in the app's name, titles, icons and tiles. In sentences they are fine, together with "not connected to".
- "Downloader", "no watermark", "private videos", "bypass", "unlimited".
- User numbers, ratings, awards or reviews we don't have.

# Chunk 01: Bridge security

Read `CLAUDE.md`, then only: `app/electron/bridge.ts`, `app/electron/engine.ts` (only the args building in `fetchMetadata` and `downloadToDir`), `app/electron/downloader.ts` (`enqueue`), `app/electron/preload.ts`, `extension/background.js`. Grep `bridgePort` in `app/src/App.tsx` instead of reading the whole file.

## Problem
The local bridge on 127.0.0.1:47821 sends `Access-Control-Allow-Origin: *`. Any website the user visits can read `/status` (library, file paths), stream files via `/media?id=`, and start downloads via `/download` using the user's browser cookies. URLs are also passed to yt-dlp unvalidated and without `--`, so a value starting with `-` is read as a yt-dlp option.

## Do
- API endpoints (`/health`, `/status`, `/check`, `/download`, and any later ones): accept only requests whose `Origin` starts with `chrome-extension://` or `moz-extension://`. Reflect that exact origin in `Access-Control-Allow-Origin` (never `*`). Reject others with 403, including preflights.
- `/media`: require a `token` query param equal to a random per-launch secret (crypto.randomBytes). Expose it to the renderer through a new IPC call (`bridge:getMediaToken`) and use it in the player `src` in App.tsx.
- Range header: handle suffix ranges (`bytes=-500`), clamp `end` to file size, return 416 for invalid ranges.
- `enqueue`: reject anything that is not an `http:`/`https:` URL or is longer than 2048 chars (job status `failed` with a clear error, or throw for IPC and return 400 for the bridge).
- yt-dlp: add `'--'` right before the URL in both `fetchMetadata` and `downloadToDir`.
- The extension hardcodes port 47821. If the Settings UI lets the user change `bridgePort`, remove that control (keep the setting internal).

## Done when
- `curl -H 'Origin: https://evil.example' http://127.0.0.1:47821/status` returns 403; same with `Origin: chrome-extension://abc` returns 200.
- `/media` without the token returns 403; the in-app player still plays.
- The extension's Save button still works (reason through `background.js`; its fetches carry the extension origin).

## Out of scope
Pairing tokens for the extension, new endpoints.

Then follow `docs/chunks/_finish.md`.

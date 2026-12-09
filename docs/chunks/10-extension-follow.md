# Chunk 10: Extension "Follow" button

Read `CLAUDE.md`, then only: `extension/content.js`, `extension/content.css`, `extension/background.js`, `extension/manifest.json`, `app/electron/bridge.ts`. For the backend call, use the `CreatorService` method signatures in `app/electron/creators.ts` (read just the class outline).

## Goal
While browsing a creator's profile, one click follows them in VaultClip.

## Do
- Bridge (keeps chunk 01's origin checks):
  - `GET /creators/check?url=` returns `{ followed, creator }`
  - `POST /creators` with `{ url }` adds the creator and triggers a first check
- `background.js`: `CHECK_CREATOR` and `FOLLOW_CREATOR` messages.
- `content.js`:
  - Detect profile pages on TikTok (`/@handle`), YouTube (`/@handle` and its tabs) and Instagram (`/<handle>/`, excluding reserved paths)
  - Show one floating "Follow in VaultClip" button that turns into "Following ✓"
  - These sites are SPAs: re-detect on URL change (poll `location.href` or hook history), and never inject twice
- No button on X profiles.
- Offline app: the button says "Open VaultClip", like the existing Save button.
- Bump the extension version in `manifest.json`.

## Done when
The logic is checked against the URL patterns (add a small pure function and test it if practical), and the bridge endpoints answer with curl using an extension Origin header.

Then follow `docs/chunks/_finish.md`.

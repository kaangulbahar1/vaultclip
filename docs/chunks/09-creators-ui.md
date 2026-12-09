# Chunk 09: Creators tab UI

Read `CLAUDE.md`, then only: `app/src/App.tsx`, `app/src/components/JobList.tsx`, `app/src/components/SettingsTab.tsx`, `app/src/hooks/useVaultclip.ts`, `app/src/global.d.ts`, `app/electron/preload.ts`, `app/shared/types.ts`. Skim `app/src/styles.css` only for existing class names. Don't read the Electron backend; if an IPC call you need is missing, add it in `preload.ts` and `main.ts` only.

## Goal
Make creator tracking usable. This is the screen the product is sold on.

## Do
- New `app/src/components/CreatorsTab.tsx`, added as a tab:
  - "Add creator" input that takes a profile URL, with inline errors from `parseProfileInput` (e.g. X not supported) and an "experimental, may get your account rate-limited" note for Instagram
  - List rows: platform, handle, status badge, last checked (relative), video count, new since last viewed
  - Row actions: Check now, Pause/Resume, Edit (collection, format, backfill limit), Remove (ask whether to keep files)
  - Clicking a creator opens the Library filtered to that creator
  - Empty state explaining what following does, in one sentence
- `JobList`: Pause/Resume/Cancel/Retry per job plus Pause all/Resume all (IPC from chunk 06). Sync jobs show a small "sync" tag.
- `SettingsTab`: a Sync section with enabled, interval, and minimum free space.
- Strings in Turkish and English, following how the app already handles `language`.
- Live updates: subscribe to a `creators:changed` event (add it in main/preload if missing, emitted after add/update/check).

## Done when
In dev mode you can add a creator, see it check, see jobs appear, pause and resume them. Describe what you clicked.

Then follow `docs/chunks/_finish.md`.

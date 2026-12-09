# Chunk 04: Split App.tsx into components

Read `CLAUDE.md`, then `app/src/App.tsx` (the whole file, that's the job) and `app/src/global.d.ts`. Do not read the Electron side.

## Goal
`App.tsx` is ~1,040 lines in one component. Later chunks add a Creators tab and queue controls; they should only need to open small files. This is a pure refactor: no behavior or visual change.

## Do
- `app/src/lib/format.ts`: formatBytes, formatDuration, platformLabel, presetPreview, extractUrlsFromText.
- `app/src/hooks/useVaultclip.ts`: initial load of settings/engine/jobs/library and the `onJobsChanged`/`onLibraryChanged` subscriptions.
- `app/src/components/`: `DownloadTab.tsx`, `JobList.tsx`, `LibraryTab.tsx`, `SettingsTab.tsx`, `PlayerModal.tsx`, plus small shared pieces if obvious. Keep existing class names so `styles.css` keeps working.
- `App.tsx` keeps only layout, tab switching, and wiring; aim for under 150 lines.
- Add a one-line comment at the top of each new file saying what it owns, so future sessions can pick files without reading them.

## Done when
Typecheck and build pass, and a manual click-through (dev mode or reasoning through props) shows every tab renders the same as before. Say which you did.

Then follow `docs/chunks/_finish.md`.

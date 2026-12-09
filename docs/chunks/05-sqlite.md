# Chunk 05: SQLite storage layer

Read `CLAUDE.md`, then only: `app/electron/store.ts`, `app/shared/types.ts`, `app/package.json`, `.github/workflows/build.yml`. Grep for `store.` usages instead of reading callers.

## Goal
Replace `library.json` with SQLite so later chunks (persistent queue, creators, thousands of items) have a real database. Settings stay in `settings.json`.

## Do
- Add `better-sqlite3` (+ types). Add a `postinstall` of `electron-builder install-app-deps` so the native module is built for Electron's ABI; make sure electron-builder unpacks the `.node` file from asar.
- `app/electron/db.ts`: open `<userData>/vaultclip.db`, WAL mode, a `schema_version` table and a tiny ordered migration runner. Migration 1: `library` table (columns for every `LibraryItem` field; `tags` as JSON text; unique index on `videoKey`; index on `creatorHandle`, `platform`, `collection`, `downloadedAt`) and an FTS5 table over title, creatorHandle, tags, transcript.
- One-time import: if the table is empty and `library.json` exists, import in one transaction, then rename the file to `library.json.migrated`.
- Keep the public method signatures of `AppStore` the same so callers don't change. Add `searchLibrary(query)` using FTS (UI can adopt it later).
- `findByVideoKey` becomes an indexed lookup (still check the file exists).

## Watch out
- Unit tests run under Node, but the module is built for Electron. Keep DB code out of the vitest suite, or run DB tests with `ELECTRON_RUN_AS_NODE=1`. Don't fight the ABI.
- Verify the packaged app, not just dev: run `npm run dist:mac` locally and confirm the app opens and the library loads. Windows can only be verified by CI; tell the user a push is needed and ask before pushing.

## Done when
Existing library imports intact (counts match), new downloads persist across restarts, the packaged macOS app runs.

Then follow `docs/chunks/_finish.md`.

# Chunk 15: Cloud index design doc

Read `CLAUDE.md`, `docs/ROADMAP.md`, and the type/table definitions only (`app/shared/types.ts`, migrations in `app/electron/db.ts`). Don't read UI code.

## Goal
A design doc to decide on before writing any server code. No code in this chunk.

## Write `docs/cloud-design.md` covering
- **What syncs:** creators, seen video keys, library metadata (title, creator, date, tags, collection, transcript?). Never media files or thumbnails.
- **Auth and accounts:** email magic link vs OAuth; device linking; what happens when Pro is offline-key based (chunk 12) and accounts arrive.
- **Sync protocol:** local-first with a change log and last-write-wins per field; conflict cases.
- **New-video detection while the computer is off.** Each option has legal, cost and blocking risks, so compare them honestly:
  - (a) Only clients check, the cloud just relays and notifies
  - (b) The server polls platforms itself (this is scraping from your own servers)
  - (c) Official APIs where they exist (YouTube Data API)
- **Teams:** shared creator lists and collections, roles, per-seat billing.
- **Web panel scope for v1.**
- **Hosting choice and a monthly cost estimate at 100 and 1,000 users.**
- **Privacy and data deletion; what changes in `privacy.html`.**
- **Pricing tiers** that follow from the above.
- **Open questions** for the user, with a recommendation for each.

Keep it under ~3 pages. End with a proposed chunk list (16+) in the same style as `docs/chunks/`.

Then follow `docs/chunks/_finish.md` (skip the build step if no code changed).

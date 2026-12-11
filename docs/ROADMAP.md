# VaultClip Roadmap

## Product
"The archive of the creators you follow stays up to date by itself."

VaultClip is moving from a one-off downloader to a creator-tracking library. You add a creator once; VaultClip pulls their recent videos, then fetches only new ones on a schedule, filed into an organized folder tree. Downloads always happen on the user's machine. A later cloud layer syncs metadata only (never media).

Business model: free tier plus one-time Pro first (Phase 2), subscription only once the cloud index exists (Phase 3).

## Phases

### Phase 0: Hardening (2–3 days)
Fix what makes the current app unsafe or lossy. Required before any new feature.

### Phase 1: Creator tracking (2–3 weeks)
SQLite storage, persistent queue, profile listing, sync scheduler, Creators UI, extension "Follow" button. Platform order: TikTok and YouTube first, Instagram marked experimental, X not supported.

### Phase 2: Ready to sell (1–2 weeks, can overlap Phase 1)
Signed, notarized builds with auto-update, licensing with a free/Pro limit, landing page and legal pages, opt-in error reporting.

### Phase 3: Cloud index (4–6 weeks, only after Phase 1 has real users)
Accounts, metadata sync, new-video notifications, web panel, team sharing. Needs decisions first (solo creators vs agencies, payment provider); chunk 15 only produces the design doc.

## Chunks
Run them in order unless "Needs" says otherwise. Tick the box when a chunk is merged.

| # | Chunk | Phase | Needs | Size |
|---|---|---|---|---|
| [x] 01 | [Bridge security](chunks/01-bridge-security.md) | 0 | – | S |
| [ ] 02 | [Safe storage and single instance](chunks/02-safe-storage.md) | 0 | – | S |
| [ ] 03 | [Local thumbnails, dedupe fixes, first tests](chunks/03-thumbnails-dedupe-tests.md) | 0 | – | M |
| [ ] 04 | [Split App.tsx into components](chunks/04-ui-split.md) | 1 | – | M |
| [ ] 05 | [SQLite storage layer](chunks/05-sqlite.md) | 1 | 02 | M |
| [ ] 06 | [Persistent job queue](chunks/06-persistent-queue.md) | 1 | 05 | M |
| [ ] 07 | [Creators model and profile listing](chunks/07-creators-engine.md) | 1 | 06 | M |
| [ ] 08 | [Sync scheduler](chunks/08-sync-scheduler.md) | 1 | 07 | M |
| [ ] 09 | [Creators tab UI](chunks/09-creators-ui.md) | 1 | 04, 08 | M |
| [ ] 10 | [Extension "Follow" button](chunks/10-extension-follow.md) | 1 | 01, 07 | S |
| [ ] 11 | [Release pipeline and auto-update](chunks/11-release-pipeline.md) | 2 | – | M |
| [ ] 12 | [Licensing and free/Pro limits](chunks/12-licensing.md) | 2 | 09 | M |
| [ ] 13 | [Landing page and legal pages](chunks/13-site-legal.md) | 2 | – | S |
| [ ] 14 | [Opt-in error reporting](chunks/14-error-reporting.md) | 2 | 06 | S |
| [ ] 15 | [Cloud index design doc](chunks/15-cloud-design.md) | 3 | 09 | S |

Size: S = one short session, M = one longer session.

## Open decisions
- **Payment provider** (blocks selling, not building). Paddle prohibits downloaders; Lemon Squeezy is winding down. Confirm in writing that the chosen provider accepts this product before integrating.
- **Windows code signing route**: OV certificate vs Azure Trusted Signing (check eligibility from Turkey).
- **Apple Developer account** ($99/year) needed for chunk 11 notarization and macOS auto-update.
- **First customer: solo creator or agency** (only needed for Phase 3).

## Known risks
- Platforms change constantly; yt-dlp breakage is the normal state. Budget weekly maintenance.
- Instagram bulk fetching can get the user's own account action-blocked; keep limits low and say so in the UI.
- Never host media; keep positioning on "your own archive", not "download anything".

# Finishing a chunk (applies to every chunk)
1. `npm run typecheck && npm run build:app` from the repo root must pass. Run `npm --prefix app test` too once tests exist (chunk 03 adds them).
2. Tick the chunk's box in `docs/ROADMAP.md`. If you changed the plan for later chunks, edit those chunk files briefly.
3. Commit locally with a clear message. Do not push unless the user asks (a push to main triggers a release build).
4. Report in a few lines: what changed, what you verified, what you could not verify.

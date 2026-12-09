# Chunk 13: Landing page and legal pages

Read `CLAUDE.md` and `docs/ROADMAP.md` (Product section) only. No app code needed, except one small About/Licenses addition at the end.

## Goal
A simple site to sell from, and the legal pages any payment provider will ask for.

## Do
- `site/` as plain static HTML/CSS (no framework, no build step):
  - `index.html`:
    - Hero built on "The archive of the creators you follow stays up to date by itself."
    - How it works in 3 steps, supported platforms (Instagram marked experimental)
    - Free vs Pro table with price placeholders
    - Download buttons pointing to the latest GitHub release
    - Short FAQ
  - `privacy.html`: media never leaves the device, what is stored locally, error reporting is opt-in.
  - `terms.html`: personal-use license, user is responsible for respecting copyright and platform terms, no warranty.
  - `licenses.html`: third-party notices (yt-dlp Unlicense, FFmpeg via ffmpeg-static under GPL with a link to its source, Electron MIT, React MIT, better-sqlite3 MIT).
- Positioning: "your own archive of creators you follow", never "download anything from anyone". Don't name competitors.
- Put a visible note at the top of the terms and privacy source files that they are templates and need a lawyer's review.
- App: add a "Licenses" link in Settings (About) that opens the bundled notices, and ship the notices file with the app.

## Done when
The pages open from disk and read well on a phone width.

Then follow `docs/chunks/_finish.md`.

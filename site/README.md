# VaultClip website

Static pages in English (`/`) and Turkish (`/tr/`). No framework, no cookies, no analytics, no requests to other hosts.

- `config.mjs`: version, download links, and the three values it needs before it goes online: `origin`, `owner`, `email`.
- `src/strings.mjs`: every sentence and the sample archive. `src/page.mjs`, `src/legal.mjs`: the pages. `src/site.css`, `src/site.js`.
- `node site/build.mjs` writes `site/public`, which is committed and is the folder to host as it is. `--release` fails while a value is missing.
- Test: `npm --prefix app run test:site` (needs a build of the app, because the folder paths are compared with the app's own).

The clips and people are made up (`app/e2e/tools/demo-clips.cjs`); the pictures in `public/app` come from `node app/e2e/screens.mjs`.
Do not add invented reviews, user numbers or logos, and do not name platforms in headlines (`docs/store/caveats.md`).

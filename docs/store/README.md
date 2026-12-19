# VaultClip store distribution pack

English-first listing pack for shipping VaultClip v1.2.3 to the **Microsoft Store**
(MSI/EXE) and the **Chrome Web Store** (extension). Turkish is included as an optional
secondary locale. Nothing is published; no accounts were created or changed.

Status: **prepared for review**. Submission blockers (license terms, privacy policy, age
rating, accounts) are listed in [`caveats.md`](caveats.md).

## Read in this order

| File | What it is |
|---|---|
| [`listing-en.md`](listing-en.md) | Primary English copy: titles, short/long descriptions, 12 feature bullets, keywords, What's new, Chrome privacy answers, certification notes. Copy-marked blocks are machine-validated. |
| [`listing-tr.md`](listing-tr.md) | Optional Turkish localization of the same fields. |
| [`store-fields.md`](store-fields.md) | Field-by-field map for both dashboards: required/optional, limits, value, plus the evidence table for every product claim. |
| [`permissions.md`](permissions.md) | Explanations derived from the real `extension/manifest.json`, data flows, and Microsoft Store capability answers. |
| [`screenshots.md`](screenshots.md) | Screenshot sets (EN/TR, Store and Chrome), sources, captions, redaction note. |
| [`icons.md`](icons.md) | Icon/logo/tile measurements and the one guideline deviation found. |
| [`caveats.md`](caveats.md) | Honest limits and blockers: unsigned builds, no macOS claim, rights, missing license and privacy policy, screenshot content. |
| [`VALIDATION.md`](VALIDATION.md) | Latest validator output (lengths, links, images, manifest consistency). |

## Assets

- `assets/msstore/{en,tr}/01…05.png` — 1366×768 Store screenshots (empty, queue, saved,
  refused link, failed row).
- `assets/chrome/{en,tr}/01…04.png` — 1280×800 Chrome cards; `fullbleed/` has an alternate
  style for shots 2–4.
- `assets/icons/` — 300×300 box art, 720×1080 poster, 512 px source icon, Chrome 128 px
  icon, 440×280 tile, 1400×560 marquee.
- `assets/source/` — the 2× extension popup captures used by Chrome shot 01.
- `assets/manifest.json` — output → source → size → transform for every image.

All store images are generated from existing verified artifacts in `docs/qa/out-1.2.3/`
and `extension/`; no UI is invented.

## Tools

```bash
# rebuild images from the QA captures (needs Pillow + Liberation fonts)
python3 docs/store/tools/make_store_assets.py

# validate copy limits, links, manifest consistency and image specs
python3 docs/store/tools/validate_store.py

# same, and refresh VALIDATION.md
python3 docs/store/tools/validate_store.py --write-report
```

`make_store_assets.py` is deterministic for the inputs in the repo: it reads only
`docs/qa/out-1.2.3/*.png`, `docs/store/assets/source/popup-*-2x.png`, `app/build/icon.png`
and `extension/icons/icon128.png`.

## Scope

Docs and store assets only. No app, extension or workflow code is changed; the only
behavioural consequence is the new `docs/store/` tree. Product version stays **1.2.3**.

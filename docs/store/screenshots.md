# Store screenshots and images

All store images are built by `tools/make_store_assets.py` from screenshots that already
exist in the repository (`docs/qa/out-1.2.3/` for the Windows app, and the extension popup
captured from `extension/` in Chromium). No UI is drawn or mocked. The script only:

- fits the real window into the store aspect ratio (1366×768 or 1280×800) and extends the
  window's own background on the sides,
- pixelates the local cookies-file path in the Settings capture,
- adds headline/caption typography around the real window for the Chrome cards,
- builds promo tiles and the poster from the real app icon.

Rebuild everything with:

```bash
python3 docs/store/tools/make_store_assets.py
```

`assets/manifest.json` records every output with its source file, size and transform.

## Microsoft Store — 5 screenshots per locale (1366×768 PNG)

| # | English file | Source (QA v1.2.3) | Suggested caption |
|---|---|---|---|
| 01 | `assets/msstore/en/01-empty.png` | `en-02-empty-download.png` | Paste a link. VaultClip files it. |
| 02 | `assets/msstore/en/02-queue.png` | `en-04-queue-active.png` | Several links at once, with progress that only moves forward. |
| 03 | `assets/msstore/en/03-done.png` | `en-05-queue-done.png` | Saved rows show Play and Show in folder; duplicates are marked. |
| 04 | `assets/msstore/en/04-bad.png` | `en-03-bad-3.png` | A channel link is refused before a download starts. |
| 05 | `assets/msstore/en/05-error.png` | `en-07-failed-row.png` | A failed download says why, with Retry or Remove. |

Turkish (`assets/msstore/tr/01…05`): built from `tr-02-empty-download.png`,
`tr-04-queue-active.png`, `tr-05-queue-done.png`, `tr-03-bad-3.png`, `tr-07-failed-row.png`.
Use the Turkish captions from `assets/manifest.json` (`caption_en` field; the key name is
historical — the value is the caption for that asset).

Why the fifth shot is an error state: the 1.2.3 Settings capture is scrolled, so its top
edge shows a clipped folder-preview line with a test-profile path. A standalone Store
screenshot should be a complete window, so the clean failed-row capture is used instead.
Settings is still shown in the Chrome card (see below), where the scrolled region is the
subject of the card.

## Chrome Web Store — 4 screenshots per locale (1280×800 PNG, max 5)

Cards combine the real UI with a short headline. Locale comes from the listing language.

| # | English file | Source | Headline |
|---|---|---|---|
| 01 | `assets/chrome/en/01-save-button-popup.png` | popup, 696×338 source scaled 1.45× (see `assets/source/popup-en-2x.png`) | Save the video. Keep it organized. |
| 02 | `assets/chrome/en/02-done.png` | `en-05-queue-done.png` | Saved and filed away. |
| 03 | `assets/chrome/en/03-settings.png` | `en-15-settings.png` (cookies path pixelated) | One extension. One local app. |
| 04 | `assets/chrome/en/04-queue.png` | `en-04-queue-active.png` | Many links. One paste. |

Turkish: `assets/chrome/tr/01…04`, same sources with `tr-*`.

`assets/chrome/{en,tr}/fullbleed/02…04.png` are alternate 1280×800 full-bleed renders of
the same three app states (no right-hand text column). Use either the cards or the
full-bleed set, not both, so the listing stays at four screenshots.

### Notes on the Chrome card 03

The card is about loading the extension, so it deliberately shows the Settings panel
scrolled to **Browser extension**. The top of the inner scroll area therefore shows the
tail of the folder-preview line from the real 1.2.3 capture (test-profile folder name,
e.g. `154\d1\…`). It is not personal data; `d1`/`dl` is the synthetic QA profile folder.
If a future capture starts at the top of Settings, regenerate this card from it.

## Icons and promo art

| File | Size | Used for |
|---|---|---|
| `assets/icons/msstore-box-art-300.png` | 300×300 | Microsoft Store 1:1 box art (required) |
| `assets/icons/msstore-poster-720x1080.png` | 720×1080 | Microsoft Store 2:3 poster (recommended) |
| `assets/icons/msstore-icon-512.png` | 512×512 | Source icon, same pixels as `app/build/icon.png` |
| `assets/icons/chrome-web-store-icon-128.png` | 128×128 | Chrome Web Store icon (copy of `extension/icons/icon128.png`) |
| `assets/icons/chrome-small-tile-440x280.png` | 440×280 | Chrome small promo tile (optional) |
| `assets/icons/chrome-marquee-1400x560.png` | 1400×560 | Chrome marquee (optional) |

## Verified artifacts and limitations

- App screenshots come from `docs/qa/2026-12-19-v1.2.3.md` / `out-1.2.3/`, captured from
  the packaged Windows build at 1008×699 (and 904×571 at the minimum size) in fresh
  profiles. They are real v1.2.3 pixels.
- `assets/source/popup-en-2x.png` and `popup-tr-2x.png` are the extension popup rendered
  at 2× from `extension/` against a local mock bridge (synthetic data), captured in
  Chromium. The extension code itself is not modified.
- Screenshots contain real public post titles/handles and thumbnails from the QA run
  (including a YouTube row, because the app accepts single YouTube links). The listing copy
  advertises X, Instagram and TikTok only. See `caveats.md` before publishing.
- The Settings capture has a real local path under `C:\Users\…` in the cookies field; the
  build script pixelates that field in every output that contains Settings. No other
  personally identifying string was found in the selected captures (manual review; the
  synthetic download root is shown as `dl` or `d1`).

# Icon check

Measured from the files in this repository at v1.2.3. "Alpha bbox" is the bounding box of
non-transparent pixels; it shows how much of the canvas the artwork fills.

## Product icons

| File | Size | Format | Alpha bbox | Notes |
|---|---|---|---|---|
| `app/build/icon.png` | 512×512 | PNG, RGBA | 16,16–496,496 (480 px art) | Source app icon; 16 px transparent padding each side; transparent corners. Clean rounded square, no baked border. |
| `app/build/icon.ico` | 256×256 base | ICO, RGBA | 8,8–248,248 | Contains 16, 20, 24, 32, 40, 48, 64, 128 and 256 px entries. Embedded in the Windows exe/Setup/Portable (verified in v1.2.1, unchanged since: `app/electron/iconData.ts` uses the same generator). |
| `extension/icons/icon16.png` | 16×16 | PNG, RGBA | full canvas | Corner pixel alpha is 24/255 (nearly opaque): at 16 px the rounded corner is almost square. `make-icons.cjs` uses `icon-small.svg` below 32 px. |
| `extension/icons/icon32.png` | 32×32 | PNG, RGBA | 1,1–31,31 | 1 px padding. |
| `extension/icons/icon48.png` | 48×48 | PNG, RGBA | 1,1–47,47 | 1 px padding. |
| `extension/icons/icon128.png` | 128×128 | PNG, RGBA | 4,4–124,124 (120 px art) | Copy used as the Chrome Web Store icon. |

### Chrome Web Store 128 px icon

`assets/icons/chrome-web-store-icon-128.png` is an exact copy of
`extension/icons/icon128.png` (so the listing icon and the icon in the zip match).
Chrome's image guidance suggests 96×96 artwork with 16 px transparent padding inside the
128 px canvas; this icon uses 120×120 artwork with 4 px padding. That is a visual-weight
guideline, not a hard requirement. The icon is on-brand and reads well on dark and light
backgrounds. **Decision:** keep it identical to the in-product icon; revisit only if it
looks oversized next to other listings (all four extension sizes come from `make-icons.cjs`,
so a change means regenerating the product icons too).

## Microsoft Store logos

| Asset | Size required | File | Result |
|---|---|---|---|
| 1:1 box art (required) | 300×300 | `assets/icons/msstore-box-art-300.png` | 300×300 RGBA, alpha bbox 7,7–293,293; downscaled from the 512 px app icon; transparent corners; no text. **Pass.** |
| 2:3 poster art (recommended) | 720×1080 | `assets/icons/msstore-poster-720x1080.png` | 720×1080 RGB; icon, name and subtitle sit in the top two thirds (nothing important in the bottom third). **Pass.** |
| App icon source | 512×512 | `assets/icons/msstore-icon-512.png` | Identical to `app/build/icon.png`. |

## Chrome promo tiles

| Asset | Size | File | Result |
|---|---|---|---|
| Small promo tile | 440×280 | `assets/icons/chrome-small-tile-440x280.png` | 440×280 PNG; icon + "VaultClip" + "Save social videos. Keep them organized."; no truncated text. **Pass.** |
| Marquee | 1400×560 | `assets/icons/chrome-marquee-1400x560.png` | 1400×560 PNG; icon + "VaultClip" + "Organized video downloads for X (Twitter), Instagram and TikTok."; fits on one line. **Pass.** |

## Not covered

- No macOS `.icns` check: macOS builds are unproven (VC-016) and not part of this listing.
- No Windows light/dark tile assets, splash screen or MSIX logos: the Store submission here
  is MSI/EXE, which uses the 1:1 box art and 2:3 poster above.

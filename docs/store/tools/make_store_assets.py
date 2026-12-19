#!/usr/bin/env python3
"""Build the VaultClip store image set from real v1.2.3 artifacts.

Sources:
  * docs/qa/out-1.2.3/*.png  — screenshots captured from the packaged Windows app (EN/TR).
  * docs/store/assets/source/popup-*-2x.png — the v1.2.3 extension popup, captured in
    Chromium from extension/ against a local mock bridge (no user data).
  * app/build/icon.png — the app icon.

No UI is invented. The desktop screenshots keep their real pixels; the background is
extended on the sides for the store aspect ratios, and the local username in the
Settings screenshot is pixelated. See docs/store/screenshots.md.

Run from anywhere:  python3 docs/store/tools/make_store_assets.py
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[3]
STORE = ROOT / "docs" / "store"
ASSETS = STORE / "assets"
QA = ROOT / "docs" / "qa" / "out-1.2.3"
SRC = ASSETS / "source"
ICON = ROOT / "app" / "build" / "icon.png"
FONT_B = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"

INK = (11, 13, 18)
BODY = (158, 168, 186)
FAINT = (120, 131, 150)
WHITE = (245, 247, 252)
ACCENT = (165, 180, 252)

# The cookies-file field holds a local path with the test machine's user name.
REDACT_BOX = (52, 390, 288, 415)

MANIFEST = []


# ---------------------------------------------------------------- helpers

def background(w: int, h: int) -> Image.Image:
    base = Image.new("RGB", (w, h), INK)

    def glow(cx, cy, r, colour, strength):
        # 0 in the centre, 255 at the rim; invert and square it for a soft falloff.
        mask = Image.radial_gradient("L").resize((r * 2, r * 2), Image.Resampling.BILINEAR)
        lut = [int(((1 - i / 255) ** 2) * strength * 255) for i in range(256)]
        base.paste(Image.new("RGB", (r * 2, r * 2), colour), (cx - r, cy - r), mask.point(lut))

    glow(int(w * 0.86), int(-h * 0.10), int(w * 0.62), (99, 102, 241), 0.30)
    glow(int(w * 0.08), int(h * 1.06), int(w * 0.55), (236, 72, 153), 0.14)
    glow(int(w * 0.45), int(h * 0.50), int(w * 0.80), (28, 37, 64), 0.20)
    return base


def rounded_mask(w: int, h: int, r: int, ss: int = 3) -> Image.Image:
    m = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * ss - 1, h * ss - 1), radius=r * ss, fill=255)
    return m.resize((w, h), Image.Resampling.LANCZOS)


def paste_rounded(canvas: Image.Image, img: Image.Image, xy, radius=16, border=True) -> None:
    x, y = xy
    w, h = img.size
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x - 2, y + 18, x + w + 2, y + h + 18), radius=radius + 6, fill=(0, 0, 0, 200))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(26)))
    canvas.paste(img, (x, y), rounded_mask(w, h, radius))
    if border:
        ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        ImageDraw.Draw(ov).rounded_rectangle((x, y, x + w - 1, y + h - 1), radius=radius, outline=(52, 61, 84, 255), width=1)
        canvas.alpha_composite(ov)


def fit_font(lines, max_w, font_path, max_size, min_size):
    for size in range(max_size, min_size - 1, -1):
        font = ImageFont.truetype(font_path, size)
        if max(font.getlength(line) for line in lines) <= max_w:
            return font
    return ImageFont.truetype(font_path, min_size)


def wrap(text: str, font, max_w) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        trial = (cur + " " + word).strip()
        if font.getlength(trial) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def draw_tracked(draw, xy, text, font, fill, tracking=1.6):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += font.getlength(ch) + tracking


def pixelate(im: Image.Image, box, block=10) -> Image.Image:
    crop = im.crop(box)
    sw, sh = crop.size
    crop = crop.resize((max(1, sw // block), max(1, sh // block)), Image.Resampling.BILINEAR).resize((sw, sh), Image.Resampling.NEAREST)
    im.paste(crop, box[:2])
    return im


def widen_to(im: Image.Image, w: int, h: int) -> Image.Image:
    """Fit the real window to height h and extend the app background on both sides.

    The edge strips are sampled a few pixels inside the window (so the scrollbar at the
    right edge is not repeated); the rows are uniform, so the extension is seamless.
    """
    im = im.convert("RGB")
    # Drop the 16 px scrollbar strip at the right edge; the window background is then
    # uniform all the way across, so the side extension is seamless.
    im = im.crop((0, 0, im.width - 16, im.height))
    nw = round(im.width * h / im.height)
    resized = im.resize((nw, h), Image.Resampling.LANCZOS)
    if resized.width > w:
        left = (resized.width - w) // 2
        resized = resized.crop((left, 0, left + w, h))
    canvas = Image.new("RGB", (w, h))
    pad_l = (w - resized.width) // 2
    pad_r = w - resized.width - pad_l
    if pad_l:
        canvas.paste(resized.crop((2, 0, 8, h)).resize((pad_l, h), Image.Resampling.BILINEAR), (0, 0))
    if pad_r:
        # Background bands match on both sides; sample the safe left edge so buttons at the right do not bleed in.
        canvas.paste(resized.crop((2, 0, 8, h)).resize((pad_r, h), Image.Resampling.BILINEAR), (w - pad_r, 0))
    canvas.paste(resized, (pad_l, 0))
    return canvas


def add_manifest(out: Path, source: str, size, transform: str, caption: str, redacted: bool = False) -> None:
    MANIFEST.append({
        "output": str(out.relative_to(STORE)),
        "source": source,
        "size": f"{size[0]}x{size[1]}",
        "transform": transform,
        "caption_en": caption,
        "redacted": redacted,
    })


# ---------------------------------------------------------------- cards

def make_card(img: Image.Image, out: Path, *, kind: str, kicker: str, headline: str, sub: str, foot: str, source: str, caption: str) -> None:
    canvas = background(1280, 800).convert("RGBA")
    draw = ImageDraw.Draw(canvas)

    if kind == "popup":
        # Header across the top, the real popup large underneath.
        icon = Image.open(ICON).convert("RGBA").resize((46, 46), Image.Resampling.LANCZOS)
        canvas.alpha_composite(icon, (80, 64))
        fk = ImageFont.truetype(FONT_B, 13)
        draw_tracked(draw, (138, 80), kicker.upper(), fk, ACCENT, 1.6)
        lines = headline.split("\n")
        fh = fit_font(lines, 1120, FONT_B, 56, 38)
        y = 112
        for line in lines:
            draw.text((80, y), line, font=fh, fill=WHITE)
            y += int(fh.size * 1.15)
        y += 4
        fs = ImageFont.truetype(FONT_R, 20)
        for line in wrap(sub, fs, 1120):
            draw.text((80, y), line, font=fs, fill=BODY)
            y += 30
        pimg = img.resize((round(img.width * 1.45), round(img.height * 1.45)), Image.Resampling.LANCZOS)
        px, py = (1280 - pimg.width) // 2, max(y + 24, 270)
        paste_rounded(canvas, pimg, (px, py), radius=18)
        ff = ImageFont.truetype(FONT_R, 13)
        draw.text((1200 - ff.getlength(foot), 80), foot, font=ff, fill=FAINT)
        canvas.convert("RGB").save(out, optimize=True)
        add_manifest(out, source, (1280, 800),
                     f"full-bleed 1280x800 card; real popup at 1.45x ({pimg.size[0]}x{pimg.size[1]}); brand background + header",
                     caption)
        return

    scale = min(800 / img.width, 555 / img.height)
    img = img.resize((round(img.width * scale), round(img.height * scale)), Image.Resampling.LANCZOS)
    xy, text_x, text_w = (48, 122), 892, 340
    icon_y, head_y, head_max, head_min, sub_size, foot_y = 190, 252, 40, 28, 17, 724
    paste_rounded(canvas, img, xy, radius=14)

    icon = Image.open(ICON).convert("RGBA").resize((40, 40), Image.Resampling.LANCZOS)
    canvas.alpha_composite(icon, (text_x, icon_y))
    draw = ImageDraw.Draw(canvas)
    fk = ImageFont.truetype(FONT_B, 13)
    draw_tracked(draw, (text_x + 40 + 12, icon_y + 12), kicker.upper(), fk, ACCENT, 1.6)

    lines = headline.split("\n")
    fh = fit_font(lines, text_w, FONT_B, head_max, head_min)
    lh = int(fh.size * 1.14)
    y = head_y
    for line in lines:
        draw.text((text_x, y), line, font=fh, fill=WHITE)
        y += lh

    fs = ImageFont.truetype(FONT_R, sub_size)
    y += 12
    for line in wrap(sub, fs, text_w):
        draw.text((text_x, y), line, font=fs, fill=BODY)
        y += int(sub_size * 1.45)

    draw.line((text_x, foot_y - 14, text_x + 36, foot_y - 14), fill=(99, 102, 241), width=2)
    ff = ImageFont.truetype(FONT_R, 13)
    fy = foot_y
    for line in wrap(foot, ff, text_w):
        draw.text((text_x, fy), line, font=ff, fill=FAINT)
        fy += 18

    canvas.convert("RGB").save(out, optimize=True)
    add_manifest(out, source, (1280, 800), f"full-bleed 1280x800 card; real UI at 1:1 aspect ({img.size[0]}x{img.size[1]}); brand background + caption", caption)


# ---------------------------------------------------------------- icons / tiles

def tile(out: Path, w: int, h: int, icon_size: int, icon_xy, title: str, title_dx: int, title_y: int,
         tagline: str, tag_dx: int, tag_y: int, tag_size: int, tag_w: int, source: str, caption: str, title_max: int = 78) -> None:
    canvas = background(w, h).convert("RGBA")
    icon = Image.open(ICON).convert("RGBA").resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    canvas.alpha_composite(icon, icon_xy)
    draw = ImageDraw.Draw(canvas)
    ft = fit_font([title], w - title_dx - 24, FONT_B, title_max, 24)
    draw.text((title_dx, title_y), title, font=ft, fill=WHITE)
    fg = ImageFont.truetype(FONT_R, tag_size)
    y = tag_y
    for line in wrap(tagline, fg, tag_w):
        draw.text((tag_dx, y), line, font=fg, fill=BODY)
        y += int(tag_size * 1.45)
    canvas.convert("RGB").save(out, optimize=True)
    add_manifest(out, source, (w, h), "brand tile built from the app icon and listing copy", caption)


# ---------------------------------------------------------------- data

SYNC = {
    "en": {
        "empty": ("en-02-empty-download.png", "Paste a link. VaultClip files it."),
        "queue": ("en-04-queue-active.png", "Several links at once, with progress that only moves forward."),
        "done": ("en-05-queue-done.png", "Saved rows show Play and Show in folder; duplicates are marked."),
        "bad": ("en-03-bad-3.png", "A channel link is refused before a download starts."),
        "error": ("en-07-failed-row.png", "A failed download says why, with Retry or Remove."),
        "settings": ("en-15-settings.png", "Settings: folder rules, quality, cookies, language, engine, extension."),
    },
    "tr": {
        "empty": ("tr-02-empty-download.png", "Linki yapıştırın; VaultClip klasörler."),
        "queue": ("tr-04-queue-active.png", "Birkaç link aynı anda; ilerleme yalnızca ileri gider."),
        "done": ("tr-05-queue-done.png", "Biten satırlarda Oynat ve Klasörde göster; kopyalar işaretli."),
        "bad": ("tr-03-bad-3.png", "Kanal linki, indirme başlamadan reddedilir."),
        "error": ("tr-07-failed-row.png", "Başarısız indirme nedenini söyler; Tekrar dene ya da Kaldır."),
        "settings": ("tr-15-settings.png", "Ayarlar: klasör kuralları, kalite, çerezler, dil, motor, eklenti."),
    },
}

CARDS = {
    "en": {
        "popup": dict(kicker="VaultClip for browser", headline="Save the video. Keep it organized.",
                      sub="One click on X, Instagram or TikTok. VaultClip downloads it and files it by platform, creator and month.",
                      foot="Requires the VaultClip desktop app for Windows."),
        "done": dict(kicker="Desktop app", headline="Saved and\nfiled away.",
                     sub="Finished rows have Play and Show in folder. A video you already saved is marked, not downloaded twice.",
                     foot="VaultClip 1.2.3 · Windows 10/11"),
        "settings": dict(kicker="Browser extension", headline="One extension.\nOne local app.",
                         sub="Settings › Browser extension opens the folder. Load it once in Chrome, Edge or Brave.",
                         foot="The extension talks only to the app on this PC, over 127.0.0.1."),
        "queue": dict(kicker="Download queue", headline="Many links.\nOne paste.",
                      sub="Paste links one per line. Progress never goes backwards, and several downloads run at once.",
                      foot="MP4, MP3 and GIF · Best, 1080p or 720p"),
    },
    "tr": {
        "popup": dict(kicker="Tarayıcı için VaultClip", headline="Videoyu kaydet. Düzenli kalsın.",
                      sub="X, Instagram ve TikTok'ta tek tık. VaultClip indirir; dosyayı platform, hesap ve aya göre klasörler.",
                      foot="Windows için VaultClip masaüstü uygulaması gerekir."),
        "done": dict(kicker="Masaüstü uygulaması", headline="İndirildi.\nYerini buldu.",
                     sub="Biten her satırda Oynat ve Klasörde göster var. Daha önce kaydettiğin video ikinci kez indirilmez.",
                     foot="VaultClip 1.2.3 · Windows 10/11"),
        "settings": dict(kicker="Tarayıcı eklentisi", headline="Bir eklenti.\nBir yerel uygulama.",
                         sub="Ayarlar › Tarayıcı eklentisi › Eklenti klasörünü aç. Chrome, Edge ya da Brave'e bir kez yükle.",
                         foot="Eklenti yalnızca bu bilgisayardaki uygulamayla, 127.0.0.1 üzerinden konuşur."),
        "queue": dict(kicker="İndirme kuyruğu", headline="Birçok link.\nTek yapıştırma.",
                      sub="Linkleri alt alta yapıştır. İlerleme geri gitmez; birkaç indirme aynı anda çalışır.",
                      foot="MP4, MP3 ve GIF · En iyi, 1080p ya da 720p"),
    },
}


def main() -> None:
    for lang in ("en", "tr"):
        # ----- Microsoft Store: pure screenshots, 1366x768
        ms_dir = ASSETS / "msstore" / lang
        ms_dir.mkdir(parents=True, exist_ok=True)
        # The scrolled settings capture shows a clipped temp-path fragment at the top,
        # so the fifth shot is the failed-row state (clean, full window) instead.
        order = ["empty", "queue", "done", "bad", "error"]
        for i, key in enumerate(order, 1):
            fname, caption = SYNC[lang][key]
            src = QA / fname
            im = Image.open(src).convert("RGB")
            redacted = key == "settings"
            if redacted:
                im = pixelate(im, REDACT_BOX)
            out = ms_dir / f"{i:02d}-{key}.png"
            widen_to(im, 1366, 768).save(out, optimize=True)
            add_manifest(out, f"docs/qa/out-1.2.3/{fname}", (1366, 768),
                         "fit to 1366x768 and extend the real window background on the sides"
                         + ("; cookies-file path pixelated" if redacted else ""),
                         caption, redacted)

        # ----- Chrome Web Store: 1280x800 cards
        cw_dir = ASSETS / "chrome" / lang
        cw_dir.mkdir(parents=True, exist_ok=True)
        popup_src = SRC / f"popup-{lang}-2x.png"
        make_card(Image.open(popup_src).convert("RGB"), cw_dir / "01-save-button-popup.png",
                  kind="popup", source=f"docs/store/assets/source/popup-{lang}-2x.png",
                  caption="Extension popup, v1.2.3, connected to a local bridge.", **CARDS[lang]["popup"])
        for i, key in ((2, "done"), (3, "settings"), (4, "queue")):
            fname, caption = SYNC[lang][key]
            src = QA / fname
            im = Image.open(src).convert("RGB")
            redacted = key == "settings"
            if redacted:
                im = pixelate(im, REDACT_BOX)
            out = cw_dir / f"{i:02d}-{key}.png"
            make_card(im, out, kind="app", source=f"docs/qa/out-1.2.3/{fname}",
                      caption=caption, **CARDS[lang][key])

        # ----- Chrome full-bleed alternatives for the app screens
        fb_dir = cw_dir / "fullbleed"
        fb_dir.mkdir(parents=True, exist_ok=True)
        for i, key in ((2, "done"), (3, "settings"), (4, "queue")):
            fname, caption = SYNC[lang][key]
            im = Image.open(QA / fname).convert("RGB")
            redacted = key == "settings"
            if redacted:
                im = pixelate(im, REDACT_BOX)
            out = fb_dir / f"{i:02d}-{key}.png"
            widen_to(im, 1280, 800).save(out, optimize=True)
            add_manifest(out, f"docs/qa/out-1.2.3/{fname}", (1280, 800),
                         "fit to 1280x800 and extend the real window background on the sides"
                         + ("; cookies-file path pixelated" if redacted else ""),
                         caption, redacted)

    # ----- icons and tiles
    icons = ASSETS / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    icon = Image.open(ICON).convert("RGBA")
    icon.resize((300, 300), Image.Resampling.LANCZOS).save(icons / "msstore-box-art-300.png", optimize=True)
    add_manifest(icons / "msstore-box-art-300.png", "app/build/icon.png", (300, 300), "downscale 512 to 300", "Microsoft Store 1:1 box art.")
    icon.save(icons / "msstore-icon-512.png", optimize=True)
    add_manifest(icons / "msstore-icon-512.png", "app/build/icon.png", (512, 512), "copy", "App icon, 512 px.")
    ext_icon = Image.open(ROOT / "extension" / "icons" / "icon128.png").convert("RGBA")
    ext_icon.save(icons / "chrome-web-store-icon-128.png", optimize=True)
    add_manifest(icons / "chrome-web-store-icon-128.png", "extension/icons/icon128.png", (128, 128), "copy", "Chrome Web Store 128 px icon.")

    tile(icons / "chrome-small-tile-440x280.png", 440, 280, 92, (30, 96), "VaultClip", 140, 92,
         "Save social videos. Keep them organized.", 140, 146, 16, 274,
         "app/build/icon.png", "Chrome Web Store small promo tile (optional).", title_max=46)
    tile(icons / "chrome-marquee-1400x560.png", 1400, 560, 176, (200, 190), "VaultClip", 412, 176,
         "Organized video downloads for X (Twitter), Instagram and TikTok.", 414, 296, 26, 800,
         "app/build/icon.png", "Chrome Web Store marquee (optional).", title_max=92)
    # 2:3 poster: centred layout, everything important in the top two thirds.
    poster = background(720, 1080).convert("RGBA")
    pi = icon.resize((220, 220), Image.Resampling.LANCZOS)
    poster.alpha_composite(pi, (250, 210))
    pd = ImageDraw.Draw(poster)
    pf_title = ImageFont.truetype(FONT_B, 64)
    tw = pf_title.getlength("VaultClip")
    pd.text(((720 - tw) / 2, 470), "VaultClip", font=pf_title, fill=WHITE)
    pf_sub = ImageFont.truetype(FONT_R, 26)
    sub = "Organized video downloader"
    pd.text(((720 - pf_sub.getlength(sub)) / 2, 566), sub, font=pf_sub, fill=BODY)
    pf_small = ImageFont.truetype(FONT_R, 19)
    small = "X (Twitter) · Instagram · TikTok · Windows 10/11"
    pd.text(((720 - pf_small.getlength(small)) / 2, 620), small, font=pf_small, fill=FAINT)
    poster.convert("RGB").save(icons / "msstore-poster-720x1080.png", optimize=True)
    add_manifest(icons / "msstore-poster-720x1080.png", "app/build/icon.png", (720, 1080),
                 "brand poster from the app icon; icon, title and subtitle in the top two thirds",
                 "Microsoft Store 2:3 poster (optional).")

    (ASSETS / "manifest.json").write_text(json.dumps(MANIFEST, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(MANIFEST)} assets")


if __name__ == "__main__":
    main()

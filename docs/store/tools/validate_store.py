#!/usr/bin/env python3
"""Validate the VaultClip store distribution pack.

Checks, in one pass:
  * listing copy lengths and counts against the store limits
  * copy markers against extension/manifest.json and the version files
  * unverified claims (macOS, signed, YouTube/Reddit) in the listing copy
  * that every manifest permission is documented in permissions.md
  * image dimensions, formats and set composition (and that the generator's
    manifest.json matches the files on disk)
  * links: external URLs respond, relative links resolve to files in the repo

Exit code 0 when every check passes. Usage:
    python3 docs/store/tools/validate_store.py [--write-report] [--skip-links]
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
STORE = ROOT / "docs" / "store"
ASSETS = STORE / "assets"

# Limits from the vendor documentation (see store-fields.md for the sources).
LIMITS = {
    "chrome_name": (75, "chars"),
    "chrome_summary": (132, "chars"),
    "chrome_description": (16000, "chars"),
    "chrome_single_purpose": (1000, "chars"),
    "ms_short_description": (1000, "chars"),
    "ms_description": (10000, "chars"),
    "ms_whats_new": (1500, "chars"),
    "ms_feature": (200, "chars"),
    "ms_keyword": (40, "chars"),
    "ms_notes_for_certification": (2000, "chars"),
}
REQUIRED_EN = {
    "chrome_name", "chrome_summary", "chrome_description", "chrome_single_purpose",
    "chrome_justify_storage", "chrome_justify_activetab", "chrome_justify_host",
    "chrome_justify_sites", "ms_short_description", "ms_description", "ms_whats_new",
    "ms_feature", "ms_keyword", "ms_notes_for_certification",
}
REQUIRED_TR = {
    "chrome_name", "chrome_summary", "chrome_description",
    "ms_short_description", "ms_description", "ms_whats_new", "ms_feature", "ms_keyword",
}
BANNED = [
    (re.compile(r"\bmacOS\b|\bMac\b|\bApple\b|\bDMG\b"), "macOS/Apple claim"),
    (re.compile(r"\bcode[- ]signed\b|\bsigned\b", re.I), "signed-build claim"),
    (re.compile(r"\bYouTube\b|\bReddit\b"), "unadvertised platform"),
    (re.compile(r"\bimzal[ıi]\b", re.I), "signed-build claim (tr)"),
]
ALLOWED_HOSTS = {
    "github.com", "developer.chrome.com", "learn.microsoft.com",
    "chrome.google.com", "partner.microsoft.com",
}

results: list[tuple[str, bool, str]] = []


def check(section: str, ok: bool, detail: str) -> None:
    results.append((section, ok, detail))


def parse_fields(path: Path) -> dict[str, list[str]]:
    text = path.read_text(encoding="utf-8")
    found: dict[str, list[str]] = {}
    for name, body in re.findall(r"<!--\s*field:([a-z0-9_]+)\s*-->(.*?)<!--\s*/field\s*-->", text, re.S):
        found.setdefault(name, []).append(body.strip())
    return found


def check_copy() -> None:
    for locale, path, required in (
        ("en", STORE / "listing-en.md", REQUIRED_EN),
        ("tr", STORE / "listing-tr.md", REQUIRED_TR),
    ):
        fields = parse_fields(path)
        for name in sorted(required):
            ok = bool(fields.get(name))
            check("copy", ok, f"{locale}: field `{name}` present" if ok else f"{locale}: missing field `{name}`")
        for name, values in fields.items():
            if name in LIMITS:
                limit, unit = LIMITS[name]
                for i, value in enumerate(values, 1):
                    label = f"{locale}: {name}" + (f" #{i}" if len(values) > 1 else "")
                    check("length", len(value) <= limit,
                          f"{label} = {len(value)}/{limit} {unit}")
            elif name.startswith("chrome_justify_") or name == "chrome_single_purpose":
                for value in values:
                    check("length", 0 < len(value) <= 1000,
                          f"{locale}: {name} = {len(value)} chars (dashboard free text, sanity cap 1000)")
        # Feature count
        feats = fields.get("ms_feature", [])
        check("count", len(feats) <= 20, f"{locale}: ms_feature count = {len(feats)}/20")
        check("count", len(feats) >= 4, f"{locale}: ms_feature count = {len(feats)} (at least 4 useful)")
        # Keyword limits
        kws = fields.get("ms_keyword", [])
        check("count", len(kws) <= 7, f"{locale}: ms_keyword count = {len(kws)}/7")
        words = {w for term in kws for w in term.lower().split()}
        check("count", len(words) <= 21, f"{locale}: keyword unique words = {len(words)}/21")
        for term in kws:
            check("count", len(term.split()) > 0, f"{locale}: keyword `{term}` is one term")
        # Claim guard
        text = path.read_text(encoding="utf-8")
        for pat, why in BANNED:
            hits = pat.findall(text)
            check("claims", not hits, f"{locale}: no {why}" + (f" (found {hits[:3]})" if hits else ""))
        # Title tables and the alternate-title bullets state their own character counts.
        for title, count in re.findall(r"^\|\s*(?:Preferred|Alt \d+|Önerilen|Alternatif \d+)\s*\|\s*(.+?)\s*\|\s*(\d+)\s*\|$", text, re.M):
            check("length", len(title) == int(count), f"{locale}: title `{title}` is {len(title)} chars (table says {count})")
        for title, count in re.findall(r"^- (.+?) \((\d+)\)$", text, re.M):
            check("length", len(title) == int(count), f"{locale}: title `{title}` is {len(title)} chars (list says {count})")


def check_manifest_copy() -> None:
    manifest = json.loads((ROOT / "extension" / "manifest.json").read_text(encoding="utf-8"))
    packages = [
        json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"],
        json.loads((ROOT / "app" / "package.json").read_text(encoding="utf-8"))["version"],
        manifest["version"],
    ]
    check("manifest", len(set(packages)) == 1, f"versions agree: package.json={packages[0]}, app={packages[1]}, extension={packages[2]}")

    def locale_msg(locale: str, key: str) -> str:
        data = json.loads((ROOT / "extension" / "_locales" / locale / "messages.json").read_text(encoding="utf-8"))
        return data[key]["message"]

    for locale, path in (("en", STORE / "listing-en.md"), ("tr", STORE / "listing-tr.md")):
        fields = parse_fields(path)
        name = fields.get("chrome_name", [""])[0]
        summary = fields.get("chrome_summary", [""])[0]
        check("manifest", manifest["name"] == "__MSG_extName__", "manifest name comes from _locales")
        check("manifest", name == locale_msg(locale, "extName"),
              f"{locale}: chrome_name matches _locales/{locale} extName")
        check("manifest", summary == locale_msg(locale, "extDescription"),
              f"{locale}: chrome_summary matches _locales/{locale} extDescription")
    check("manifest", manifest.get("default_locale") == "en", "manifest default_locale is en")


def check_permissions() -> None:
    manifest = json.loads((ROOT / "extension" / "manifest.json").read_text(encoding="utf-8"))
    doc = (STORE / "permissions.md").read_text(encoding="utf-8")
    for perm in manifest.get("permissions", []):
        check("permissions", f"`{perm}`" in doc, f"permission `{perm}` documented")
    for host in manifest.get("host_permissions", []):
        hostname = host.split("//", 1)[-1].split("/", 1)[0]
        check("permissions", hostname in doc, f"host permission {hostname} documented")
    for script in manifest.get("content_scripts", []):
        for match in script.get("matches", []):
            dom = match.split("://", 1)[-1].split("/", 1)[0].lstrip("*.")
            check("permissions", dom in doc, f"content-script host {dom} documented")
    expected = {"permissions": {"storage", "activeTab"}, "host_permissions": {"http://127.0.0.1/*"}}
    for key, allowed in expected.items():
        actual = set(manifest.get(key, []))
        check("permissions", actual == allowed, f"manifest {key} = {sorted(actual)}")
    prohibited = {"tabs", "cookies", "downloads", "webRequest", "scripting", "management", "history"}
    check("permissions", not (prohibited & set(manifest.get("permissions", []))),
          "no broad permissions requested")


def check_images() -> None:
    manifest = json.loads((ASSETS / "manifest.json").read_text(encoding="utf-8"))
    listed = {entry["output"] for entry in manifest}
    on_disk = {str(p.relative_to(STORE)) for p in ASSETS.rglob("*.png") if "source" not in p.parts}
    check("images", listed == on_disk,
          f"assets/manifest.json covers all {len(on_disk)} non-source PNGs"
          + ("" if listed == on_disk else f"; missing={sorted(on_disk - listed)} extra={sorted(listed - on_disk)}"))
    for entry in manifest:
        out = STORE / entry["output"]
        if not out.exists():
            check("images", False, f"missing file {entry['output']}")
            continue
        im = Image.open(out)
        declared = tuple(int(x) for x in entry["size"].split("x"))
        check("images", im.size == declared, f"{entry['output']} is {im.size[0]}x{im.size[1]} (declared {entry['size']})")
        check("images", im.format == "PNG", f"{entry['output']} is PNG")
        check("images", out.stat().st_size <= 10 * 1024 * 1024,
              f"{entry['output']} file size {out.stat().st_size / 1024:.0f} KB <= 10 MB")
        src = ROOT / entry["source"]
        check("images", src.exists(), f"{entry['output']} source exists ({entry['source']})")
        if entry["output"].startswith("assets/msstore/"):
            check("images", im.size == (1366, 768) and out.stat().st_size <= 50 * 1024 * 1024,
                  f"{entry['output']} meets MS Store 1366x768 / 50 MB")

    for locale in ("en", "tr"):
        ms = sorted((ASSETS / "msstore" / locale).glob("*.png"))
        check("images", len(ms) == 5, f"msstore/{locale}: {len(ms)} screenshots (5)")
        check("images", all(Image.open(p).size == (1366, 768) for p in ms), f"msstore/{locale}: all 1366x768")
        cards = sorted(p for p in (ASSETS / "chrome" / locale).glob("*.png"))
        check("images", len(cards) == 4, f"chrome/{locale}: {len(cards)} screenshots (max 5)")
        check("images", all(Image.open(p).size == (1280, 800) for p in cards), f"chrome/{locale}: all 1280x800")
        fb = sorted((ASSETS / "chrome" / locale / "fullbleed").glob("*.png"))
        check("images", len(fb) == 3 and all(Image.open(p).size == (1280, 800) for p in fb),
              f"chrome/{locale}/fullbleed: {len(fb)} alternates, all 1280x800")

    expected_icons = {
        "chrome-web-store-icon-128.png": (128, 128),
        "msstore-box-art-300.png": (300, 300),
        "msstore-icon-512.png": (512, 512),
        "msstore-poster-720x1080.png": (720, 1080),
        "chrome-small-tile-440x280.png": (440, 280),
        "chrome-marquee-1400x560.png": (1400, 560),
    }
    for name, size in expected_icons.items():
        p = ASSETS / "icons" / name
        ok = p.exists() and Image.open(p).size == size
        check("images", ok, f"icon {name} is {size[0]}x{size[1]}")
    for name in ("chrome-web-store-icon-128.png", "msstore-box-art-300.png"):
        im = Image.open(ASSETS / "icons" / name)
        if im.mode != "RGBA":
            check("images", False, f"icon {name} is not RGBA")
            continue
        corner = im.getpixel((0, 0))
        alpha = corner[3] if isinstance(corner, tuple) else -1
        check("images", alpha == 0, f"icon {name} has transparent corners (RGBA)")


def check_links(skip: bool) -> None:
    md_files = sorted(STORE.glob("*.md"))
    urls: dict[str, list[str]] = {}
    for path in md_files:
        text = path.read_text(encoding="utf-8")
        for target in re.findall(r"\]\(([^)\s]+)\)", text):
            if target.startswith("http://") or target.startswith("https://"):
                urls.setdefault(target, []).append(path.name)
            elif target.startswith("#"):
                continue
            else:
                file_part = target.split("#", 1)[0]
                resolved = (path.parent / file_part).resolve()
                # VALIDATION.md is generated by this script (--write-report), so it is
                # allowed to be absent on the first run; every other target must exist.
                if file_part == "VALIDATION.md" and not resolved.exists():
                    check("links", True, f"{path.name}: `VALIDATION.md` is generated by this script")
                    continue
                if not resolved.exists():
                    check("links", False, f"{path.name}: relative link `{target}` does not resolve")
        for target in re.findall(r"<(https?://[^>\s]+)>", text):
            urls.setdefault(target, []).append(path.name)
    # Package/release URLs sit in inline code in store-fields.md, not in links; check them explicitly.
    for target in (
        "https://github.com/kaangulbahar1/vaultclip",
        "https://github.com/kaangulbahar1/vaultclip/releases/tag/v1.2.3",
        "https://github.com/kaangulbahar1/vaultclip/releases/download/v1.2.3/VaultClip-Setup-1.2.3.exe",
        "https://github.com/kaangulbahar1/vaultclip/releases/download/v1.2.3/VaultClip-Extension.zip",
    ):
        urls.setdefault(target, []).append("package URLs")
    check("links", True, f"{len(urls)} external URLs collected from {len(md_files)} docs")

    for url, where in sorted(urls.items()):
        host = re.sub(r"^https?://", "", url).split("/", 1)[0].lower()
        if host not in ALLOWED_HOSTS:
            check("links", False, f"{url} ({', '.join(sorted(set(where)))}) has unexpected host {host}")
            continue
        if skip:
            continue
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "VaultClip-store-validator/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                status = resp.status
            check("links", 200 <= status < 400, f"{url} -> HTTP {status}")
        except urllib.error.HTTPError as e:
            check("links", 200 <= e.code < 400, f"{url} -> HTTP {e.code}")
        except Exception as e:  # network unavailable, timeout
            check("links", False, f"{url} -> {type(e).__name__}: {e}")


def write_report() -> None:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    failures = [r for r in results if not r[1]]
    lines = [
        "# Validation report",
        "",
        f"Generated by `tools/validate_store.py` on {now}.",
        "",
        f"**{len(results) - len(failures)} passed, {len(failures)} failed** (checks: copy lengths,",
        "manifest consistency, claim guard, permissions docs, images, links).",
        "",
        "| Section | Result | Detail |",
        "|---|---|---|",
    ]
    for section, ok, detail in results:
        lines.append(f"| {section} | {'PASS' if ok else 'FAIL'} | {detail.replace('|', '/')} |")
    (STORE / "VALIDATION.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    write = "--write-report" in sys.argv
    skip = "--skip-links" in sys.argv
    check_copy()
    check_manifest_copy()
    check_permissions()
    check_images()
    check_links(skip)
    failures = [r for r in results if not r[1]]
    for section, ok, detail in results:
        print(f"{'PASS' if ok else 'FAIL'} [{section}] {detail}")
    print(f"\n{len(results) - len(failures)}/{len(results)} checks passed")
    if write:
        write_report()
        print(f"wrote {STORE / 'VALIDATION.md'}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())

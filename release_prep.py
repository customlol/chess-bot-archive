#!/usr/bin/env python3
"""
Build Firefox (MV2) and Chrome (MV3) release bundles from archived_bots.json.
"""

import argparse
import base64
import json
import math
import shutil
import struct
import subprocess
import sys
import urllib.parse
import zipfile
import zlib
from pathlib import Path

SPEECH_XOR_KEY = b"cH3$sWh1$p3rER"

VERBATIM_CAT_BOTS = {
    "ScaredyCatBot": {
        "source_note": "Jan 2023 community logs (partial)",
        "phraseList": {
            "random": "*cough, cough* Sorry, fur ball.",
        },
        "speech_map": {
            "botchat-player_starts-1": "If I purr and act cute, will you let me win?",
            "botchat-computer_starts-1": "If I purr and act cute, will you let me win?",
            "botchat-computer_idle_banter-1": "*cough, cough* Sorry, fur ball.",
        },
    },
    "AngryDinnerCatBot": {
        "source_note": "Jan 2023 community logs (partial)",
        "phraseList": {
            "lost": "*hissing* No! Let's play again!",
            "beingChecked": "*hisses* GET AWAY!",
            "random": "*hisses* Chess bad, relaxing good! Meow.",
        },
        "speech_map": {
            "botchat-player_starts-1": "*hisses* Chess bad, relaxing good! Meow.",
            "botchat-computer_starts-1": "*hisses* Chess bad, relaxing good! Meow.",
            "botchat-player_win_by_checkmate-1": "*hissing* No! Let's play again!",
            "botchat-player_gives_check-1": "*hisses* GET AWAY!",
            "botchat-computer_idle_banter-1": "*hisses* GET AWAY!",
        },
    },
    "MrGrumpersBot": {
        "source_note": "Jan 2023 community logs (partial)",
        "phraseList": {
            "promotingPawn": "If only I could promote the pawn to a cat this game would be more interesting.",
            "random": "I don't understand why chess has horses instead of cats.",
        },
        "speech_map": {
            "botchat-player_starts-1": "I'd rather be playing with the box where the chess pieces came in, but I guess we can play chess, too.",
            "botchat-computer_starts-1": "I'd rather be playing with the box where the chess pieces came in, but I guess we can play chess, too.",
            "botchat-computer_idle_banter-1": "I don't understand why chess has horses instead of cats.",
            "botchat-computer_promotes-1": "If only I could promote the pawn to a cat this game would be more interesting.",
            "botchat-player_promotes-1": "If only I could promote the pawn to a cat this game would be more interesting.",
        },
    },
    "CatspurrovBot": {
        "source_note": "Jan 2023 community logs (partial)",
        "phraseList": {
            "losing": "*Hissing Noises*",
            "random": "What do you call a rodent losing its balance? A mouse slip!",
        },
        "speech_map": {
            "botchat-player_starts-1": "I can make a sophisticated move!",
            "botchat-computer_starts-1": "I can make a sophisticated move!",
            "botchat-player_strong_advantage-1": "*Hissing Noises*",
            "botchat-computer_idle_banter-1": "What do you call a rodent losing its balance? A mouse slip!",
            "botchat-computer_idle_banter-2": "I can make a sophisticated move!",
        },
    },
    "M3GANbot": {
        "source_note": "Jan 2023 community logs (partial)",
        "phraseList": {
            "openingD4Nf6Indian": "I like the horse!",
            "random": "After I beat you, I am coming for the rest of the cats.",
        },
        "speech_map": {
            "botchat-player_starts-1": "After I beat you, I am coming for the rest of the cats.",
            "botchat-computer_starts-1": "After I beat you, I am coming for the rest of the cats.",
            "botchat-computer_opening_d4_nf6_indian-1": "I like the horse!",
            "botchat-player_opening_d4_nf6_indian-1": "I like the horse!",
        },
    },
}

LOCAL_SPEECH_FALLBACKS = {
    "zotez": "data/speech/Zotez.txt",
    "zombianobot": "data/speech/ZombianoBot.txt",
    "zombiachtchi": "data/speech/Zombiachtchi.txt",
    "zombaru": "data/speech/Zombaru.txt",
}

FIREFOX_ROOT_FILES = {
    "manifest.json",
    "background.js",
    "save_game_guard.js",
    "storage.js",
    "content.js",
    "styles.css",
    "popup.html",
    "popup.js",
    "options.html",
    "options.js",
    "README.md",
}

CHROME_ROOT_FILES = {
    "background_chrome.js",
    "page_hook.js",
    "save_game_guard.js",
    "storage.js",
    "content.js",
    "styles.css",
    "popup.html",
    "popup.js",
    "options.html",
    "options.js",
    "README.md",
}

KEEP_WHEN_TIDYING = FIREFOX_ROOT_FILES | CHROME_ROOT_FILES | {"data", "icons", "dist"}
IGNORED_FILENAMES = {".DS_Store", "Thumbs.db", "desktop.ini"}
CHROME_ICON_SIZES = (16, 32, 48, 128)

BROWSER_SHIM = (
    "if (typeof globalThis.browser === 'undefined' && typeof globalThis.chrome !== 'undefined') {\n"
    "  globalThis.browser = globalThis.chrome;\n"
    "}\n"
)


def xor_bytes(data: bytes, key: bytes = SPEECH_XOR_KEY) -> bytes:
    klen = len(key)
    return bytes(b ^ key[i % klen] for i, b in enumerate(data))


def encrypt_speech_map(smap: dict) -> bytes:
    cleaned = {k: v.replace("*", "\u2217").strip() for k, v in sorted(smap.items()) if v and v.strip()}
    payload = {"bot_actions": {}, "speech_map": cleaned}
    json_bytes = json.dumps(payload, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    return base64.b64encode(xor_bytes(json_bytes, SPEECH_XOR_KEY))


def backfill_cat_bots(archive_path: Path, force: bool = False) -> int:
    data = json.loads(archive_path.read_text(encoding="utf-8"))
    speech_dir = archive_path.parent / "speech"
    speech_dir.mkdir(parents=True, exist_ok=True)

    target_by_lower = {k.lower(): (k, v) for k, v in VERBATIM_CAT_BOTS.items()}
    updated = 0

    for g in data.get("botGroups", []):
        for b in g.get("botPersonalities", []):
            uname = b.get("username", "")
            hit = target_by_lower.get(uname.lower())
            if not hit:
                continue
            _, info = hit
            if b.get("_hasSpeech") and not b.get("_partialSpeech") and not force:
                print(f"  [SKIP] {uname} already has speech (use --force to overwrite).")
                continue

            enc = encrypt_speech_map(info["speech_map"])
            out_file = speech_dir / f"{uname}.txt"
            out_file.write_bytes(enc)

            if isinstance(b.get("phraseList"), dict):
                for pk, pv in info["phraseList"].items():
                    if pk in b["phraseList"]:
                        b["phraseList"][pk] = pv

            b["v2"] = True
            b["_hasSpeech"] = True
            b["_partialSpeech"] = True
            b["_speechNote"] = info["source_note"]
            b["_localSpeech"] = f"data/speech/{uname}.txt"
            updated += 1
            print(f"  [OK] {uname} -> {out_file.name}")

    if updated > 0:
        if "meta" not in data or not isinstance(data["meta"], dict):
            data["meta"] = {}
        data["meta"]["speechBotCount"] = sum(
            1 for g in data.get("botGroups", []) for b in g.get("botPersonalities", []) if b.get("_hasSpeech")
        )
        archive_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"[+] Updated {archive_path} (speechBotCount={data['meta']['speechBotCount']})")

    return updated


def tidy_extension_root(root_dir: Path) -> Path:
    backup_dir = root_dir.parent / f"_{root_dir.name}_dev_backup"
    backup_dir.mkdir(parents=True, exist_ok=True)

    moved = 0
    for item in sorted(root_dir.iterdir()):
        if item.name in KEEP_WHEN_TIDYING or item.name == Path(__file__).name:
            continue
        dst = backup_dir / item.name
        if dst.exists():
            idx = 2
            while (backup_dir / f"{item.name}_{idx}").exists():
                idx += 1
            dst = backup_dir / f"{item.name}_{idx}"
        shutil.move(str(item), str(dst))
        print(f"  [MOVED] {item.name} -> {dst}")
        moved += 1

    print(f"[+] Moved {moved} item(s) to {backup_dir}")
    return backup_dir


def _png_chunk(tag: bytes, payload: bytes) -> bytes:
    crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)


def _write_fallback_icon_png(path: Path, size: int) -> None:
    rows = []
    radius = size * 0.22
    bg_top = (129, 182, 76)
    bg_bot = (92, 140, 48)
    fg = (255, 255, 255)

    for y in range(size):
        row = bytearray([0])
        ny = (y + 0.5) / size
        t = y / max(1, size - 1)
        br = int(bg_top[0] * (1 - t) + bg_bot[0] * t)
        bg = int(bg_top[1] * (1 - t) + bg_bot[1] * t)
        bb = int(bg_top[2] * (1 - t) + bg_bot[2] * t)

        for x in range(size):
            nx = (x + 0.5) / size
            cx = max(radius, min(size - radius, x + 0.5))
            cy = max(radius, min(size - radius, y + 0.5))
            dist = math.hypot((x + 0.5) - cx, (y + 0.5) - cy) - radius
            alpha = max(0.0, min(1.0, 0.5 - dist))
            if alpha <= 0.0:
                row.extend((0, 0, 0, 0))
                continue

            in_head = math.hypot(nx - 0.5, ny - 0.30) <= 0.145
            in_collar = 0.43 <= ny <= 0.50 and abs(nx - 0.5) <= 0.175
            in_stem = 0.49 <= ny <= 0.72 and abs(nx - 0.5) <= (0.095 + (ny - 0.49) * 0.42)
            in_base = 0.71 <= ny <= 0.81 and abs(nx - 0.5) <= 0.265

            if in_head or in_collar or in_stem or in_base:
                row.extend((fg[0], fg[1], fg[2], int(round(alpha * 255))))
            else:
                row.extend((br, bg, bb, int(round(alpha * 255))))
        rows.append(bytes(row))

    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(raw, level=9))
        + _png_chunk(b"IEND", b"")
    )
    path.write_bytes(png)


def ensure_chrome_png_icons(root_dir: Path) -> bool:
    icons_dir = root_dir / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)
    svg_path = icons_dir / "icon.svg"

    missing_sizes = [s for s in CHROME_ICON_SIZES if not (icons_dir / f"icon-{s}.png").is_file()]
    if not missing_sizes:
        print("  [OK] Chrome PNG icons present.")
        return False

    if svg_path.is_file():
        try:
            import cairosvg  # type: ignore

            for s in missing_sizes:
                cairosvg.svg2png(
                    url=str(svg_path),
                    write_to=str(icons_dir / f"icon-{s}.png"),
                    output_width=s,
                    output_height=s,
                )
            print("  [OK] Rendered icons via cairosvg.")
            return False
        except Exception:
            pass

        inkscape = shutil.which("inkscape")
        if inkscape:
            try:
                for s in missing_sizes:
                    subprocess.run(
                        [
                            inkscape,
                            str(svg_path),
                            "--export-type=png",
                            f"--export-filename={icons_dir / f'icon-{s}.png'}",
                            "-w",
                            str(s),
                            "-h",
                            str(s),
                        ],
                        check=True,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                print("  [OK] Rendered icons via inkscape.")
                return False
            except Exception:
                pass

    for s in missing_sizes:
        _write_fallback_icon_png(icons_dir / f"icon-{s}.png", s)
    print("  [OK] Generated fallback PNG icons for Chrome.")
    return True


def build_chrome_speech_rules(root_dir: Path, archive_data: dict) -> list:
    slug_to_rel = dict(LOCAL_SPEECH_FALLBACKS)
    for g in archive_data.get("botGroups", []):
        for b in g.get("botPersonalities", []):
            uname = (b.get("username") or "").strip()
            rel = (b.get("_localSpeech") or "").strip()
            if uname and rel:
                slug_to_rel[uname.lower()] = rel

    rules = []
    rule_id = 1
    for slug_lower, rel_path in sorted(slug_to_rel.items()):
        clean_rel = rel_path.lstrip("/")
        if not (root_dir / clean_rel).is_file():
            continue
        encoded_ext_path = "/" + "/".join(urllib.parse.quote(p) for p in clean_rel.split("/"))
        encoded_slug = urllib.parse.quote(slug_lower, safe="-_.")
        rules.append(
            {
                "id": rule_id,
                "priority": 1,
                "action": {
                    "type": "redirect",
                    "redirect": {"extensionPath": encoded_ext_path},
                },
                "condition": {
                    "urlFilter": f"||speech-assets.chess.com/encrypted/{encoded_slug}/",
                    "isUrlFilterCaseSensitive": False,
                    "resourceTypes": ["xmlhttprequest", "other"],
                },
            }
        )
        rule_id += 1
    return rules


def build_chrome_manifest(ff_manifest: dict) -> dict:
    icon_map = {str(s): f"icons/icon-{s}.png" for s in CHROME_ICON_SIZES}
    return {
        "manifest_version": 3,
        "name": ff_manifest.get("name", "Bot Archive (for Chess.com)"),
        "version": ff_manifest.get("version", "2.6.0"),
        "description": ff_manifest.get("description", ""),
        "icons": icon_map,
        "permissions": ["storage", "declarativeNetRequest"],
        "host_permissions": [
            "*://www.chess.com/play/computer*",
            "*://api.chess.com/*",
            "*://speech-assets.chess.com/*",
        ],
        "background": {
            "service_worker": "background_chrome.js",
        },
        "declarative_net_request": {
            "rule_resources": [
                {
                    "id": "speech_redirects",
                    "enabled": True,
                    "path": "rules_speech.json",
                }
            ]
        },
        "content_scripts": [
            {
                "matches": ["*://www.chess.com/play/computer*"],
                "js": ["page_hook.js", "save_game_guard.js"],
                "run_at": "document_start",
                "world": "MAIN",
            },
            {
                "matches": ["*://www.chess.com/play/computer*"],
                "js": ["storage.js", "content.js"],
                "css": ["styles.css"],
                "run_at": "document_start",
                "world": "ISOLATED",
            },
        ],
        "action": {
            "default_icon": icon_map,
            "default_title": ff_manifest.get("browser_action", {}).get(
                "default_title", ff_manifest.get("name", "Bot Archive (for Chess.com)")
            ),
            "default_popup": ff_manifest.get("browser_action", {}).get("default_popup", "popup.html"),
        },
        "options_ui": {
            "page": ff_manifest.get("options_ui", {}).get("page", "options.html"),
            "open_in_tab": bool(ff_manifest.get("options_ui", {}).get("open_in_tab", True)),
        },
        "web_accessible_resources": [
            {
                "resources": [
                    "data/archived_bots.json",
                    "data/group_themes.json",
                    "data/themes/*",
                    "data/speech/*",
                    "data/books/*",
                ],
                "matches": [
                    "*://www.chess.com/*",
                    "*://*.chess.com/*",
                ],
            }
        ],
    }


def _copy_dir_filtered(src_dir: Path, dst_dir: Path) -> int:
    count = 0
    for fp in sorted(src_dir.rglob("*")):
        if not fp.is_file():
            continue
        if fp.name in IGNORED_FILENAMES or fp.suffix.lower() in {".bak", ".tmp"}:
            continue
        out = dst_dir / fp.relative_to(src_dir)
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(fp, out)
        count += 1
    return count


def _zip_directory(src_dir: Path, zip_path: Path) -> tuple:
    added = 0
    raw_bytes = 0
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for fp in sorted(src_dir.rglob("*")):
            if not fp.is_file():
                continue
            rel = fp.relative_to(src_dir).as_posix()
            zf.write(fp, arcname=rel)
            added += 1
            raw_bytes += fp.stat().st_size
    return added, raw_bytes


def build_firefox_package(root_dir: Path, version: str) -> Path:
    dist_dir = root_dir / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)
    zip_path = dist_dir / f"chess-bot-archive-firefox-v{version}.zip"

    added = 0
    raw_bytes = 0
    missing = []

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for fname in sorted(FIREFOX_ROOT_FILES):
            fp = root_dir / fname
            if fp.is_file():
                zf.write(fp, arcname=fname)
                added += 1
                raw_bytes += fp.stat().st_size
            elif fname != "README.md":
                missing.append(fname)

        for dname in ("data", "icons"):
            dp = root_dir / dname
            if not dp.is_dir():
                missing.append(f"{dname}/")
                continue
            for fp in sorted(dp.rglob("*")):
                if not fp.is_file():
                    continue
                if fp.name in IGNORED_FILENAMES or fp.suffix.lower() in {".bak", ".tmp"}:
                    continue
                zf.write(fp, arcname=fp.relative_to(root_dir).as_posix())
                added += 1
                raw_bytes += fp.stat().st_size

    print(
        f"  [firefox] {zip_path.name} ({added} files, {zip_path.stat().st_size / (1024 * 1024):.2f} MB)"
    )
    if missing:
        print(f"    missing: {', '.join(missing)}")
    return zip_path


def build_chrome_package(root_dir: Path, ff_manifest: dict, archive_data: dict) -> tuple:
    version = str(ff_manifest.get("version", "2.6.0")).strip()
    dist_dir = root_dir / "dist"
    unpacked_dir = dist_dir / "chrome-unpacked"
    if unpacked_dir.exists():
        try:
            shutil.rmtree(unpacked_dir)
        except PermissionError:
            print(f"  [warn] {unpacked_dir} is locked by another process; updating files in place.")
    unpacked_dir.mkdir(parents=True, exist_ok=True)

    missing = []
    for fname in sorted(CHROME_ROOT_FILES):
        fp = root_dir / fname
        if not fp.is_file():
            if fname != "README.md":
                missing.append(fname)
            continue
        dst = unpacked_dir / fname
        if fname == "popup.js":
            raw_popup = fp.read_text(encoding="utf-8")
            if "globalThis.browser" not in raw_popup:
                raw_popup = BROWSER_SHIM + "\n" + raw_popup
            dst.write_text(raw_popup, encoding="utf-8")
        else:
            shutil.copy2(fp, dst)

    for dname in ("data", "icons"):
        dp = root_dir / dname
        if dp.is_dir():
            _copy_dir_filtered(dp, unpacked_dir / dname)
        else:
            missing.append(f"{dname}/")

    chrome_manifest = build_chrome_manifest(ff_manifest)
    (unpacked_dir / "manifest.json").write_text(
        json.dumps(chrome_manifest, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    rules = build_chrome_speech_rules(root_dir, archive_data)
    (unpacked_dir / "rules_speech.json").write_text(
        json.dumps(rules, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    zip_path = dist_dir / f"chess-bot-archive-chrome-v{version}.zip"
    added, raw_bytes = _zip_directory(unpacked_dir, zip_path)
    print(
        f"  [chrome]  {zip_path.name} ({added} files, {len(rules)} rules, {zip_path.stat().st_size / (1024 * 1024):.2f} MB)"
    )
    print(f"  [unpacked] {unpacked_dir}")
    if missing:
        print(f"    missing: {', '.join(missing)}")
    return zip_path, unpacked_dir


def main():
    ap = argparse.ArgumentParser(description="Prepare speech data and build Firefox + Chrome packages.")
    ap.add_argument("--archive", default="data/archived_bots.json", help="Path to data/archived_bots.json")
    ap.add_argument("--skip-backfill", action="store_true", help="Skip speech backfill")
    ap.add_argument("--force", action="store_true", help="Overwrite existing speech files")
    ap.add_argument("--tidy", action="store_true", help="Move non-extension files into a sibling backup folder")
    args = ap.parse_args()

    archive_path = Path(args.archive).resolve()
    if not archive_path.is_file():
        print(f"Not found: {archive_path}")
        sys.exit(1)

    root_dir = archive_path.parent.parent
    manifest_path = root_dir / "manifest.json"
    if not manifest_path.is_file():
        print(f"Not found: {manifest_path}")
        sys.exit(1)

    if not args.skip_backfill:
        print("Backfilling speech...")
        backfill_cat_bots(archive_path, force=args.force)

    if args.tidy:
        print("Tidying workspace...")
        tidy_extension_root(root_dir)

    print("Checking icons...")
    ensure_chrome_png_icons(root_dir)

    print("Packaging builds...")
    ff_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    archive_data = json.loads(archive_path.read_text(encoding="utf-8"))
    version = str(ff_manifest.get("version", "2.6.0")).strip()

    build_firefox_package(root_dir, version)
    build_chrome_package(root_dir, ff_manifest, archive_data)


if __name__ == "__main__":
    main()

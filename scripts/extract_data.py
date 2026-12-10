#!/usr/bin/env python3
"""
Extract Pieces of Heart from the saved Zelda Dungeon wiki pages in source/
into assets/js/data.js (as window.ZELDA_GAMES), and copy the thumbnail
images into assets/hearts/<game-id>/.

Run from the repo root:
    python3 scripts/extract_data.py
"""

import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source"
ASSETS = ROOT / "assets"

# Per-game configuration. `world` maps piece number -> light/dark pickup side
# for games that have that dimension (A Link to the Past); games set to None
# simply have no world tags or world filter.
GAMES = [
    {
        "id": "alttp",
        "html_glob": "A Link to the Past*.html",
        "title": "A Link to the Past",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_to_the_Past_Heart_Pieces",
        "retrieved": "2026-12-08",
        "intro": (
            "A Link to the Past is the first game in The Legend of Zelda series to "
            "implement Pieces of Heart. Link starts his quest with 3 full Heart "
            "Containers, and the overworld is filled with 24 Pieces of Heart. Every "
            "4 Pieces of Heart collected add a full Heart Container to Link's health."
        ),
        "pieces_per_container": 4,
        "credit_note": (
            "World tags mark where each piece is picked up; some light-world "
            "pickups still require Dark World travel."
        ),
        "maps": [
            {
                "src_file": "LightWorldHearts_VOj4.gif",
                "dest": "LightWorldHearts.gif",
                "alt": "Map of Light World heart piece locations",
                "caption": "Light World",
            },
            {
                "src_file": "DarkWorldHearts_VOj4.gif",
                "dest": "DarkWorldHearts.gif",
                "alt": "Map of Dark World heart piece locations",
                "caption": "Dark World",
            },
        ],
        # Where each piece is physically picked up (light world vs dark world).
        # Pieces marked "light" may still involve Dark World travel (e.g.
        # warping), but the Piece of Heart itself is collected on the Light
        # World side.
        "world": {
            1: "light",   # Lost Woods
            2: "light",   # Kakariko Village (well)
            3: "light",   # Kakariko Village (Blind's Hideout)
            4: "light",   # 15-Second Game
            5: "light",   # Great Swamp
            6: "light",   # Desert of Mystery (Aginah's cave)
            7: "light",   # West of the Sanctuary
            8: "light",   # Desert Palace (cliff outside)
            9: "light",   # Zora's Waterfall
            10: "light",  # Death Mountain (cave below Spectacle Rock)
            11: "dark",   # Spectacle Rock (Dark World)
            12: "light",  # Near the House of Lumberjacks (post-Agahnim)
            13: "dark",   # Pyramid of Power (Dark World)
            14: "light",  # Cave south of Haunted Grove (mirror warp)
            15: "light",  # Lake Hylia island (mirror warp)
            16: "light",  # Graveyard cave (mirror warp)
            17: "dark",   # Village of Outcasts (Game of Chance)
            18: "light",  # Treasure Field (Digging Game)
            19: "dark",   # Base of Death Mountain (Dark World cave)
            20: "dark",   # Stake Garden (Dark World)
            21: "dark",   # Swamp of Evil (Dark World)
            22: "light",  # Desert of Mystery cave (via Swamp of Evil mirror)
            23: "light",  # Death Mountain (Light World side of cave)
            24: "light",  # Death Mountain cave by Turtle Rock (Light World)
        },
    },
    {
        "id": "tp",
        "html_glob": "Twilight Princess*.html",
        "title": "Twilight Princess",
        "source": "https://www.zeldadungeon.net/wiki/Twilight_Princess_Heart_Pieces",
        "retrieved": "2026-12-09",
        "intro": (
            "Twilight Princess scatters 45 Pieces of Heart across Hyrule, from "
            "familiar fields like Ordon Village and Lake Hylia to the depths of "
            "dungeons like Goron Mines and the Palace of Twilight. Unlike other "
            "Zelda games, it takes 5 Pieces of Heart to form a Heart Container, "
            "so all 45 pieces add 9 full containers — a maximum of 20 hearts. "
            "Many pieces hide behind side quests, mini-games, and items you "
            "will only find later in the adventure."
        ),
        "pieces_per_container": 5,
        "credit_note": (
            "Directions follow the GameCube / HD orientation — if you play the "
            "Wii version or Hero Mode, reverse them (east becomes west)."
        ),
        "maps": [],
        # Twilight Princess pieces are not split across two worlds; the game
        # has no world filter dimension.
        "world": None,
    },
]


def strip_tags(s: str) -> str:
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def clean_url(href: str | None) -> str | None:
    """Keep real wiki article links; drop edit/redlink hrefs."""
    if not href:
        return None
    href = html.unescape(href)
    if "action=edit" in href or "redlink" in href:
        return None
    return href


def parse_conditions(raw: str) -> list[str]:
    raw = raw.strip()
    if raw.lower() in ("none", ""):
        return []
    m = re.match(r"^Acquire\s+(?:the\s+)?(.*)$", raw, re.IGNORECASE)
    if m:
        return [p.strip() for p in m.group(1).split(",") if p.strip()]
    return [raw]


def extract_game(cfg: dict) -> dict:
    html_files = sorted(SRC.glob(cfg["html_glob"]))
    if len(html_files) != 1:
        sys.exit(f"{cfg['id']}: expected 1 html file matching {cfg['html_glob']!r}, "
                 f"found {len(html_files)}")
    html_file = html_files[0]
    files_dir = html_file.with_name(html_file.stem + "_files")
    if not files_dir.is_dir():
        sys.exit(f"{cfg['id']}: missing asset directory {files_dir.name}")

    raw = html_file.read_text(encoding="utf-8")
    boxes = re.findall(r'<li class="gallerybox".*?</li>', raw, re.S)
    if not boxes:
        sys.exit(f"{cfg['id']}: no gallery boxes found — is this the right saved page?")

    hearts_dir = ASSETS / "hearts" / cfg["id"]
    hearts_dir.mkdir(parents=True, exist_ok=True)

    pieces = []
    for box in boxes:
        # Thumbnail inside the box, e.g. 500px-Alttp_heart_07_VOj4.png or
        # 400px-Tp_heart_12_MWX1.jpg — resolve it inside the saved _files dir.
        img_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]*heart[_-](\d+)[^"/]*\.(?:png|jpe?g))"',
                          box, re.I)
        gt_m = re.search(r'<div class="gallerytext".*?>(.*)</div></div></li>', box, re.S)
        if not img_m or not gt_m:
            continue

        src_name, _ = img_m.group(1), img_m.group(2)
        src_img = files_dir / src_name
        if not src_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally: {src_name}", file=sys.stderr)
            continue

        text = strip_tags(gt_m.group(1))
        m = re.match(
            r"Location:\s*(.*?)\s*Conditions:\s*(.*?)\s*Heart Piece #(\d+):\s*(.*)$",
            text,
        )
        if not m:
            print(f"WARN: {cfg['id']}: could not parse box for image {src_name}",
                  file=sys.stderr)
            continue

        location, conditions_raw, piece_num, description = m.groups()
        piece_num = int(piece_num)

        # Location link: first anchor inside the Location paragraph.
        loc_p = re.search(r"<b>Location</b>:\s*(.*?)</p>", box, re.S)
        location_url = None
        if loc_p:
            a = re.search(r'<a[^>]+href="([^"]+)"', loc_p.group(1))
            if a:
                location_url = clean_url(a.group(1))

        ext = src_img.suffix.lower()
        dest_img = hearts_dir / f"heart-{piece_num:02d}{ext}"
        shutil.copyfile(src_img, dest_img)

        world_map = cfg["world"]
        if world_map and piece_num not in world_map:
            sys.exit(f"{cfg['id']}: piece #{piece_num} has no world classification — "
                     f"update the 'world' map for this game")
        pieces.append({
            "id": piece_num,
            "image": f"assets/hearts/{cfg['id']}/heart-{piece_num:02d}{ext}",
            "location": location,
            "locationUrl": location_url,
            "conditions": parse_conditions(conditions_raw),
            "conditionText": conditions_raw,
            "world": world_map.get(piece_num) if world_map else None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    if not pieces:
        sys.exit(f"{cfg['id']}: extracted 0 pieces — parser needs updating?")

    # Overview maps (if the game has any) live in assets/world/.
    maps_out = []
    world_dir = ASSETS / "world"
    if cfg["maps"]:
        world_dir.mkdir(parents=True, exist_ok=True)
    for mp in cfg["maps"]:
        src = files_dir / mp["src_file"]
        if src.exists():
            shutil.copyfile(src, world_dir / mp["dest"])
            maps_out.append({
                "src": f"assets/world/{mp['dest']}",
                "alt": mp["alt"],
                "caption": mp["caption"],
            })
        else:
            print(f"WARN: {cfg['id']}: map not saved locally: {mp['src_file']}",
                  file=sys.stderr)

    return {
        "id": cfg["id"],
        "title": cfg["title"],
        "source": cfg["source"],
        "retrieved": cfg["retrieved"],
        "intro": cfg["intro"],
        "creditNote": cfg["credit_note"],
        "piecesPerContainer": cfg["pieces_per_container"],
        "maps": maps_out,
        "heartPieces": pieces,
    }


def main() -> None:
    games = [extract_game(cfg) for cfg in GAMES]

    # Remove stale flat heart images from the old single-game layout.
    old_hearts = ASSETS / "hearts"
    for stale in old_hearts.iterdir():
        if stale.is_file():
            stale.unlink()

    out = ASSETS / "js" / "data.js"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "// Generated by scripts/extract_data.py — do not edit by hand.\n"
        "window.ZELDA_GAMES = "
        + json.dumps(games, indent=2, ensure_ascii=False)
        + ";\n",
        encoding="utf-8",
    )

    for g in games:
        print(f"Wrote {len(g['heartPieces'])} heart pieces for {g['title']} "
              f"({out.relative_to(ROOT)})")
        for p in g["heartPieces"]:
            conds = ", ".join(p["conditions"]) if p["conditions"] else "None"
            world = f"[{p['world']}] " if p["world"] else ""
            print(f"  #{p['id']:>2} {world}{p['location'][:40]:<40} | {conds[:48]}")


if __name__ == "__main__":
    main()
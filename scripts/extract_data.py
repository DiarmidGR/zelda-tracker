#!/usr/bin/env python3
"""
Extract collectibles from the saved Zelda Dungeon wiki pages in source/
into frontend/assets/js/data.js (as window.ZELDA_GAMES), and copy the
images into frontend/assets/hearts/<game-id>/.

Eleven page layouts are supported (per-game "parser" setting):
  - "gallery"      — heart-piece pages: one <li class="gallerybox"> per piece
                     with "Location: ... Conditions: ... Heart Piece #N: ..." text.
                     Only boxes inside the page's "Locations" section count, so
                     map galleries that reuse the heart image naming (Skyward
                     Sword's "Location Maps") never collide with piece ids.
  - "poe-gallery"  — the Twilight Princess Poe Souls page: one
                     <li class="gallerybox"> per Imp Poe soul under the
                     "Poe Soul Locations" gallery, captioned "Location: ...
                     Conditions: ... Poe Soul #N: ...". The page's later
                     "Location Maps" gallery reuses the soul numbering, so
                     only boxes between the two h2 headings count.
  - "sections"     — the Upgrades page: each upgrade is an h2/h3 heading followed
                     by a sprite <figure> and description paragraphs
  - "oot-sections" — the OoT (Switch 2) heart-piece page: one h3 "Heart Piece
                     NN: ..." section per piece with an instruction list and a
                     gallery of numbered location shots plus a map. The parser
                     composites the map and the last location shot into a single
                     side-by-side image (ALttP style) so the UI stays
                     single-image.
  - "skulltula-gallery" — the OoT (Switch 2) Gold Skulltulas page: one
                     <ul class="gallery"> per Gold Skulltula under per-area h3
                     sections, each holding a screenshot box (the how-to-find
                     text) and a map box (the "Location: ..." caption). The map
                     and the screenshot are composited into a single
                     side-by-side image, the same rule the OoT heart pieces
                     follow.
  - "items"        — the Items page: h3 items under selected h2 sections, each
                     with a sprite <figure> and description paragraphs. The
                     tracked sections and, optionally, the exact h3 headings
                     to keep within them come from cfg["tracked_sections"]
                     (a plain cfg["sections"] list keeps every h3 under the
                     named sections). A "bottles" block appends extra pieces
                     parsed from a second saved page (heading- or
                     gallery-based). Items that also exist on
                     a paired collection's page (matched by name, or via
                     per-item aliases) reuse that collection's already-extracted
                     sprite and gain a "sync" reference so the app keeps
                     progress in step across both tabs.
  - "scrolls"      — the Tiger Scrolls page: one h2 section per technique,
                     each with a wikitable of Required Items / Get from /
                     Location lines, a banner screenshot and a one-paragraph
                     explanation. Cards carry committed custom per-scroll
                     icons; the banners move to the lightbox as locationImage.
  - "albw-hp-table" — the A Link Between Worlds heart-piece table: one
                     wikitable row per piece (Number / Location / Requirements
                     / Details / Screenshots); the row's first screenshot is
                     the card image.
  - "albw-maiamai-gallery" — the Maiamai Locations page: per-area galleries
                     under the Hyrule and Lorule sections, each box captioned
                     "Requirements: ..."; the area map and shot are composited
                     side by side, the way the Skulltulas are.
  - "albw-upgrades-table" — the A Link Between Worlds Upgrades table: one
                     wikitable row per upgrade; the "Upgraded" artwork cell is
                     the card image, with a configured fallback for the rows
                     the wiki leaves as No_Image.
   - "defined"      — collections the wiki never lists as a gallery (the
                     original Legend of Zelda's Triforce Shards and Heart
                     Containers): the piece data lives in the GAMES config
                     and one shared artwork file sits loose in source/,
                     copied into the collection's assets for every card.

Run from the repo root:
    python3 scripts/extract_data.py
"""

import html
import json
import re
import shutil
import struct
import sys
from pathlib import Path
from urllib.parse import quote, unquote

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source"
# Web root: the pages and assets live under frontend/. Asset paths written
# into data.js stay relative to this root ("assets/..."), because the pages
# that load them live there too.
WEB = ROOT / "frontend"
ASSETS = WEB / "assets"

# A Link to the Past icon swaps. The wiki's Items pages render some entries as
# smooth artwork; the saved "Gallery:A Link to the Past Items" page carries the
# real pixel-art sprites for them (its Inventory and Overworld sprite sections).
# Keyed by the committed icon filename the parsers produce, valued by the
# gallery page's original upload. Shared by both ALttP lists, since the items
# collection syncs several of its pieces onto the upgrades files.
ALttP_PIXEL_ICON_SWAPS = {
    "arrow-capacity.png": "BowArrows-ALttP-Sprite.png",
    "silver-arrows.png": "Silver-Arrows-Sprite.png",
    "bombs.png": "Bombs.png",
    "magic-meter.png": None,  # UI gauge; the gallery has no sprite for it
    "boomerang.png": "Boomerang-Sprite.png",
    "magical-boomerang.png": "MagicBoomerang.png",
    "fighter-s-shield.png": "Fighters-Shield.png",
    "red-shield.png": "Fire-Shield.png",
    "mirror-shield.png": "Mirror-Shield.png",
    "green-jerkin.png": "Green-Tunic-Sprite.png",
    "blue-mail.png": "Blue-Mail.png",
    "red-mail.png": "Red-Mail.png",
    "fighter-s-sword.png": "Fighters-Sword-Inventory.png",
    "master-sword.png": "Master-Sword-Inventory.png",
    "tempered-sword.png": "Tempered-Sword-Inventory.png",
    "golden-sword.png": "Golden-Sword-Inventory.png",
    "power-glove.png": "Power-Glove.png",
    "titan-s-mitt.png": "Titans-Mitt.png",
    "pegasus-boots.png": "Pegasus_Boots.png",
    "zora-s-flippers.png": "ZoraFlippers.png",
    "moon-pearl.png": "MoonPearl-ALttP-Inventory.png",
    "lamp.png": "Lamp-Sprite.png",
    "bow.png": "Bow-Arrows-Sprite.png",
    "bug-catching-net.png": "BugCatchingNet.png",
    "hookshot.png": "Hookshot-ALTTP.png",
    "mushroom.png": "Mushroom-ALttP-Inventory.png",
    "magic-powder.png": "MagicPowder.png",
    "fire-rod.png": "FireRodMiniature.png",
    "ice-rod.png": "IceRod.png",
    "magic-hammer.png": "Magic-Hammer.png",
    "flute.png": "Flute.png",
    "book-of-mudora.png": "Book-Of-Mudora.png",
    "shovel.png": "Shovel-ALTTP.png",
    "cane-of-somaria.png": "Cane-Of-Somaria.png",
    "cane-of-byrna.png": "CaneOfByrnaSprite.png",
    "magic-cape.png": "MagicCapeSprite.png",
    "magic-mirror.png": "Magic-Mirror.png",
    "ether-medallion.png": "Ether-Medallion.png",
    "quake-medallion.png": "Quake-Medallion.png",
    "bombos-medallion.png": "Bombos-Medallion.png",
}

# World-tag labels keyed by the world value a game's pieces carry. The app
# looks them up through each game's emitted "worlds" map, so a game can
# introduce its own worlds (A Link Between Worlds splits its pieces across
# Hyrule and Lorule instead of light and dark) without UI code changes.
WORLD_LABELS = {
    "light": "Light World",
    "dark": "Dark World",
    "hyrule": "Hyrule",
    "lorule": "Lorule",
}

# Per-game configuration. `world` maps piece number -> the world side a piece
# is picked up on for games that have that dimension (A Link to the Past:
# light/dark; A Link Between Worlds: hyrule/lorule); games set to None simply
# have no world tags or world filter. `labels` supplies the nouns the UI uses
# for the collectibles ("heart pieces" vs "upgrades").
#
# List order drives the switcher: game tabs appear in first-appearance order,
# so keep the games in release order (The Legend of Zelda 1986, A Link to
# the Past 1991, Ocarina of Time 1998, Wind Waker 2002, The Minish Cap 2004,
# Twilight Princess 2006, Skyward Sword 2011, A Link Between Worlds 2013).
# Within a game, an Items collection must follow the Upgrades collection it
# syncs with — extraction registers sync targets before parsing items.
GAMES = [
    {
        "id": "zelda-hearts",
        # The original Legend of Zelda (1986) opens the switcher — the first
        # game in the series — with its three collections in the order Heart
        # Containers, Triforce Shards, Items. Collections are grouped under a
        # game for the two-tier switcher: "game_id" selects the game tab,
        # "game_title" its label.
        "game_id": "zelda",
        "game_title": "The Legend of Zelda",
        # Defined collection: the wiki's Heart Containers page galleries the
        # five secret containers only (the Second Quest renumbers them), so
        # the eight boss containers are described from the dungeon pages here.
        "parser": "defined",
        # Every card carries its own in-game shot instead of one shared
        # emblem: the boss-fight screenshot from the piece's dungeon page for
        # the eight boss drops, the wiki's First Quest location screenshot for
        # the five secrets (the "art" keys on the pieces below). Full-bleed
        # renders, not centred sprites.
        "sprite": False,
        # The shots are native NES captures, so the lightbox keeps their
        # pixels crisp when it scales them up.
        "pixelated": True,
        "title": "The Legend of Zelda — Heart Containers",
        "title_logo": "assets/titles/zelda.webp",
        "nav_icon": "assets/icons/zelda.png",
        # Heart-container emblem beside the Heart Containers collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers",
        "pieces_per_container": None,
        # Each container adds one heart on its own, so there are no sub-pieces
        # to bundle — but the row still earns its keep: Link starts the game
        # with three hearts, and the row shows his full sixteen-heart health
        # filling up as the containers are collected.
        "heart_row": True,
        # Hearts Link carries from the outset. The heart row renders them
        # first, always lit, ahead of the thirteen collectible containers.
        "start_hearts": 3,
        "labels": {
            "item": "heart container",
            "itemPlural": "heart containers",
            "collection": "Heart Containers",
        },
        "world": None,
        # The wiki counts 13 Heart Containers scattered across Hyrule:
        # eight dropped by the Level 1–8 bosses, five hidden in secret
        # First Quest locations. Captions are the First Quest ones — the
        # Second Quest renumbers the same five.
        "pieces": [
            {
                "location": "Level 1: The Eagle",
                "art": "Aquamentus-Eagle-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_1:_The_Eagle",
                "description": "Defeat Aquamentus, the boss of Level 1: The "
                               "Eagle, to claim its Heart Container.",
            },
            {
                "location": "Level 2: The Moon",
                "art": "Dodongo-Moon-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_2:_The_Moon",
                "description": "Defeat Dodongo, the boss of Level 2: The "
                               "Moon, to claim its Heart Container.",
            },
            {
                "location": "Level 3: The Manji",
                "art": "Manhandla-Manji-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_3:_The_Manji",
                "description": "Defeat Manhandla, the boss of Level 3: The "
                               "Manji, to claim its Heart Container.",
            },
            {
                "location": "Level 4: The Snake",
                "art": "Gleeok-Snake-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_4:_The_Snake",
                "description": "Defeat Gleeok, the boss of Level 4: The "
                               "Snake, to claim its Heart Container.",
            },
            {
                "location": "Level 5: The Lizard",
                "art": "Digdogger-Lizard-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_5:_The_Lizard",
                "description": "Defeat Digdogger, the boss of Level 5: The "
                               "Lizard, to claim its Heart Container.",
            },
            {
                "location": "Level 6: The Dragon",
                "art": "Gohma-Dragon-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_6:_The_Dragon",
                "description": "Defeat Gohma, the boss of Level 6: The "
                               "Dragon, to claim its Heart Container.",
            },
            {
                "location": "Level 7: The Demon",
                "art": "Aquamentus-Demon-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_7:_The_Demon",
                "description": "Defeat Aquamentus, the boss of Level 7: The "
                               "Demon, to claim its Heart Container.",
            },
            {
                "location": "Level 8: The Lion",
                "art": "Gleeok-Lion-LoZ.png",
                "url": "https://www.zeldadungeon.net/wiki/Level_8:_The_Lion",
                "description": "Defeat Gleeok, the boss of Level 8: The "
                               "Lion, to claim its Heart Container.",
            },
            {
                "location": "Southeast Sea",
                "art": "LoZ_HC_001.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers#First_Quest",
                "conditionText": "Acquire Bombs",
                "description": "From the start screen head right four screens "
                               "and use a bomb on the wall to reveal a cave. "
                               "Enter and claim the Heart Container. If you "
                               "need bombs, head right four more screens and "
                               "up one screen, enter the cave, and purchase "
                               "some for 20 Rupees.",
            },
            {
                "location": "One screen north of Level 2: The Moon",
                "art": "LoZ_HC_002.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers#First_Quest",
                "conditionText": "Acquire Bombs",
                "description": "From the start screen head right four screens, "
                               "up five, and right one. Blast the right side "
                               "of the large rock using a bomb to reveal this "
                               "location. Inside you will find a Heart "
                               "Container.",
            },
            {
                "location": "One screen south of Level 1: The Eagle",
                "art": "LoZ_HC_003.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers#First_Quest",
                "conditionText": "Acquire the Blue or Red Candle",
                "description": "From the start screen head right one screen, "
                               "up three, and left one. Burn the fifth bush "
                               "from the right using the Candle to reveal a "
                               "staircase. You can purchase the Blue Candle "
                               "from many shops, or alternatively you can "
                               "obtain the Red Candle in Level 7: The Demon.",
            },
            {
                "location": "Northeastern Sea",
                "art": "LoZ_HC_004.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers#First_Quest",
                "conditionText": "Acquire the Raft",
                "description": "From the start screen head right eight "
                               "screens, up four, and use the Raft to head up "
                               "once more. Enter the cave here to claim the "
                               "Heart Container.",
            },
            {
                "location": "Eastern Sea",
                "art": "LoZ_HC_005.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Heart_Containers#First_Quest",
                "conditionText": "Acquire the Stepladder",
                "description": "From the start screen head right eight screens "
                               "and up two. Use the stepladder to climb to the "
                               "Heart Container in the sea.",
            },
        ],
    },
    {
        "id": "zelda-shards",
        "game_id": "zelda",
        "game_title": "The Legend of Zelda",
        # Defined collection: the wiki has no shard gallery to parse, so the
        # pieces live in this config and one shared sprite sits loose in
        # source/, copied into the collection's assets for every card.
        "parser": "defined",
        "art": "Triforce-Shard-LoZ.png",
        # The shard sprite is flat NES-style art, so cards keep it crisp.
        "pixelated": True,
        "title": "The Legend of Zelda — Triforce Shards",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/zelda.webp",
        # Emblem shown beside the game tab in the switcher — the wiki's
        # game-nav icon for the original Legend of Zelda.
        "nav_icon": "assets/icons/zelda.png",
        # Full-Triforce emblem beside the Triforce Shards collection tab.
        "collection_icon": "assets/icons/triforce.png",
        # No saved page: the shard article supplies the collection lore and
        # each piece links to its dungeon's own wiki page.
        "source": "https://www.zeldadungeon.net/wiki/Triforce_Shard",
        "pieces_per_container": None,
        # No heart row — this collection tracks the Triforce of Wisdom, which
        # the app draws as a single golden triangle filling up instead.
        "heart_row": False,
        # Draw the progress as the Triforce: one golden triangle that fills up
        # in eight pieces, one per shard, the way the menu fills it as Link
        # gathers the Triforce of Wisdom.
        "triforce": True,
        "labels": {
            "item": "Triforce Shard",
            "itemPlural": "Triforce Shards",
            "collection": "Triforce Shards",
        },
        "world": None,
        # One shard per dungeon from Level 1 to Level 8, each labelled by
        # its dungeon and guardian. Level 9: Death Mountain holds no shard —
        # the eight fragments already form the Triforce of Wisdom by then.
        "pieces": [
            {
                "location": "Level 1: The Eagle",
                "url": "https://www.zeldadungeon.net/wiki/Level_1:_The_Eagle",
                "description": "Zelda broke the Triforce of Wisdom into eight "
                               "pieces and hid each of them in a different "
                               "dungeon across Hyrule. Aquamentus guards the "
                               "first shard in Level 1: The Eagle, and "
                               "collecting a shard fully heals Link's hearts.",
            },
            {
                "location": "Level 2: The Moon",
                "url": "https://www.zeldadungeon.net/wiki/Level_2:_The_Moon",
                "description": "Dodongo guards the second Triforce Shard in "
                               "Level 2: The Moon, and returns as a mini-boss "
                               "of Level 5: The Lizard and Level 7: The Demon.",
            },
            {
                "location": "Level 3: The Manji",
                "url": "https://www.zeldadungeon.net/wiki/Level_3:_The_Manji",
                "description": "Manhandla is the third guardian of the "
                               "Triforce Shard, encountered in Level 3: The "
                               "Manji. It later appears as a mini-boss of "
                               "Level 4: The Snake and Level 8: The Lion.",
            },
            {
                "location": "Level 4: The Snake",
                "url": "https://www.zeldadungeon.net/wiki/Level_4:_The_Snake",
                "description": "Gleeok guards the fourth Triforce Shard in "
                               "Level 4: The Snake, where the multi-headed "
                               "dragon is fought with two heads for the first "
                               "time.",
            },
            {
                "location": "Level 5: The Lizard",
                "url": "https://www.zeldadungeon.net/wiki/Level_5:_The_Lizard",
                "description": "Digdogger is the guardian of the fifth "
                               "Triforce Shard and the final boss of Level 5: "
                               "The Lizard. Play the Recorder to shrink it "
                               "before attacking.",
            },
            {
                "location": "Level 6: The Dragon",
                "url": "https://www.zeldadungeon.net/wiki/Level_6:_The_Dragon",
                "description": "Gohma, the crab-like creature, is the final "
                               "boss of Level 6: The Dragon and guards the "
                               "sixth Triforce Shard. Shoot an Arrow into its "
                               "eye to defeat it.",
            },
            {
                "location": "Level 7: The Demon",
                "url": "https://www.zeldadungeon.net/wiki/Level_7:_The_Demon",
                "description": "Aquamentus returns to guard the seventh "
                               "Triforce Shard in Level 7: The Demon.",
            },
            {
                "location": "Level 8: The Lion",
                "url": "https://www.zeldadungeon.net/wiki/Level_8:_The_Lion",
                "description": "The boss of Level 8: The Lion is Gleeok, who "
                               "guards the eighth Triforce Shard. With all "
                               "eight fragments restored, Link forges the "
                               "Triforce of Wisdom and heads into Death "
                               "Mountain to destroy Ganon.",
            },
        ],
    },
    {
        "id": "zelda-items",
        "game_id": "zelda",
        "game_title": "The Legend of Zelda",
        "html_glob": "The Legend of Zelda Items*.html",
        "parser": "items",
        "title": "The Legend of Zelda — Items",
        "title_logo": "assets/titles/zelda.webp",
        "nav_icon": "assets/icons/zelda.png",
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Legend_of_Zelda_Items",
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        "world": None,
        # Collectibles only. The Equipment list drops the consumables (Food,
        # Life Potion, 2nd Potion), the Dungeon list drops the Triforce
        # Fragment (the Shards collection covers it), and the page's
        # Miscellaneous section is out of scope. The wiki's item sprites are
        # smooth renders, so no pixel-art swap applies.
        "tracked_sections": {
            "Equipment": [
                "Sword", "White Sword", "Magical Sword", "Wooden Shield",
                "Magical Shield", "Boomerang", "Magical Boomerang", "Bomb",
                "Bow", "Arrow", "Silver Arrow", "Candle", "Recorder",
                "Letter", "Magical Rod",
            ],
            "Inventory": [
                "Raft", "Book of Magic", "Blue Ring", "Red Ring",
                "Stepladder", "Magical Key", "Power Bracelet",
            ],
            "Dungeon": ["Compass", "Dungeon Map", "Small Key"],
        },
        # Arrow and the Dungeon consumables stay in the tracked lists so they
        # keep their id slots, but untracked drops them from the grid — an
        # outright removal would shift every later id and remap saved
        # progress onto the wrong piece.
        "untracked": ["Arrow", "Compass", "Dungeon Map", "Small Key"],
    },
    {
        "id": "alttp-heartpieces",
        # Collections are grouped under a game for the two-tier switcher:
        # "game_id" selects the game tab, "game_title" its label.
        "game_id": "alttp",
        "game_title": "A Link to the Past",
        "html_glob": "A Link to the Past Heart Pieces*.html",
        "parser": "gallery",
        "title": "A Link to the Past",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/alttp.webp",
        # Emblem shown beside the game tab in the switcher — cropped from
        # the game-nav icon on the Zelda Dungeon homepage (caption removed;
        # the switcher button supplies the game name as text).
        "nav_icon": "assets/icons/alttp.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        # Wiki source page; used to build per-piece location links.
        "source": "https://www.zeldadungeon.net/wiki/A_Link_to_the_Past_Heart_Pieces",
        "pieces_per_container": 4,
        # The mini heart tracker only makes sense for heart-piece collections.
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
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
        "id": "oot-heartpieces",
        "game_id": "oot",
        "game_title": "Ocarina of Time",
        "html_glob": "Ocarina of Time Heart Pieces*.html",
        "parser": "oot-sections",
        "title": "Ocarina of Time",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/oot.webp",
        # Emblem shown beside the game tab in the switcher — the wiki's
        # Ocarina of Time menu icon, matching the other game emblems.
        "nav_icon": "assets/icons/oot.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Heart_Pieces",
        # Four pieces form a heart container in the Switch 2 remake.
        "pieces_per_container": 4,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # The Switch 2 remake has no light/dark world split.
        "world": None,
    },
    {
        "id": "oot-skulltulas",
        "game_id": "oot",
        "game_title": "Ocarina of Time",
        "html_glob": "Ocarina of Time Gold Skulltulas*.html",
        "parser": "skulltula-gallery",
        "title": "Ocarina of Time — Gold Skulltulas",
        # Same game as the heart-pieces collection, so the header keeps the
        # same title artwork and the switcher tab keeps the same emblem.
        "title_logo": "assets/titles/oot.webp",
        "nav_icon": "assets/icons/oot.png",
        # Gold-skulltula emblem beside the Gold Skulltulas collection tab.
        "collection_icon": "assets/icons/skulltula.png",
        "source": "https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Gold_Skulltulas",
        # Skulltulas are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for the Skulltulas list.
        "heart_row": False,
        "labels": {
            "item": "Gold Skulltula",
            "itemPlural": "Gold Skulltulas",
            "collection": "Gold Skulltulas",
        },
        # The Switch 2 remake has no light/dark world split.
        "world": None,
    },
    {
        "id": "oot-upgrades",
        "game_id": "oot",
        "game_title": "Ocarina of Time",
        "html_glob": "Ocarina of Time Upgrades*.html",
        "parser": "sections",
        "title": "Ocarina of Time — Upgrades",
        # Same game as the other OoT collections, so the header keeps the
        # same title artwork and switcher emblem.
        "title_logo": "assets/titles/oot.webp",
        "nav_icon": "assets/icons/oot.png",
        # Pouch emblem beside the Upgrades collection tab.
        "collection_icon": "assets/icons/upgrades.png",
        "source": "https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Upgrades",
        # Upgrades are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for upgrade-style collections.
        "heart_row": False,
        # The Switch 2 remake's upgrade icons are smooth renders, not pixel
        # art, so this collection skips the pixelated treatment the sprite
        # lists use (no "pixel_art" key).
        "labels": {
            "item": "upgrade",
            "itemPlural": "upgrades",
            "collection": "Upgrades",
        },
        # Display-name overrides for categories: the wiki heading pairs the
        # old-version name with the Switch 2 one; the tracker shows the
        # Switch 2 naming that its icons and in-game text use.
        "category_overrides": {
            "Deku Seeds Bullet Bag / Deku-Seed Bag": "Deku-Seed Bag",
        },
        # Pieces Link already has at the start of the game — the Kokiri Wallet
        # he carries rupees in, and the Deku-Nut/Deku-Stick bags whose base
        # capacities he holds from the outset. They count as collected always
        # and are not toggleable off; names resolve against the extracted
        # pieces' locations or extraction fails loudly.
        "default_items": ["Kokiri Wallet", "Initial Deku-Stick Bag", "Initial Deku-Nut Bag"],
        # Upgrades have no light/dark dimension.
        "world": None,
    },
    {
        "id": "oot-items",
        "game_id": "oot",
        "game_title": "Ocarina of Time",
        "html_glob": "Ocarina of Time Items*.html",
        "parser": "items",
        "title": "Ocarina of Time — Items",
        # Same game as the other OoT collections, so the header keeps the
        # same title artwork and switcher emblem.
        "title_logo": "assets/titles/oot.webp",
        "nav_icon": "assets/icons/oot.png",
        # Slingshot emblem beside the Items collection tab — the same emblem
        # the ALttP items list uses.
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Items",
        # Items are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for item-style collections.
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        # The Switch 2 item icons are smooth renders, not pixel art, so this
        # collection skips the pixelated treatment (no "pixel_art" key).
        # Items have no light/dark dimension.
        "world": None,
        # The page lists far more than the tracker follows: the Trading,
        # Consumables, Dungeon, and Key Items sections stay out entirely, and
        # within the tracked sections only these exact wiki headings are kept
        # (version-specific extras like Giant's Knife and the Stone/Shard of
        # Agony, and the wallets/bags/quivers/gifts of the Collection section,
        # stay out). Every heading listed here must be found on the page or
        # extraction fails loudly.
        "tracked_sections": {
            "Items (Main)": [
                "Deku Stick", "Deku Nut", "Fairy Slingshot", "Bomb", "Bombchu",
                "Boomerang", "Magic Beans", "Fairy Bow", "Fire Arrow",
                "Ice Arrow", "Light Arrow", "Hookshot", "Longshot",
                "Megaton Hammer", "Din's Fire", "Farore's Wind", "Nayru's Love",
                "Business Scrub Seed (Switch 2)",
            ],
            "Equipment": [
                "Kokiri Sword", "Master Sword", "Biggoron Sword",
                "Deku Shield", "Hylian Shield", "Mirror Shield",
                "Kokiri Tunic", "Hero's Clothes (Switch 2)", "Goron Tunic",
                "Zora Tunic", "Lens(es) of Truth",
                "Keaton Mask", "Skull Mask", "Spooky Mask", "Bunny Hood",
                "Mask of Truth", "Goron Mask", "Zora Mask", "Gerudo Mask",
                "Fairy-Kid Mask (Switch 2, amiibo-exclusive)",
                "Princess Mask (Switch 2, amiibo-exclusive)",
                "Kokiri Boots", "Iron Boots", "Hover Boots",
                "Echo Gem (Switch 2)",
            ],
            "Collection": [
                "Fairy Ocarina", "Ocarina of Time", "Goron Bracelet",
                "Silver Gauntlets", "Golden Gauntlets", "Silver Scale",
                "Golden Scale",
            ],
        },
        # Display-name cleanup: the wiki headings carry version and amiibo
        # suffixes that read as noise on a Switch 2 tracker's cards.
        "rename": {
            "Business Scrub Seed (Switch 2)": "Business Scrub Seed",
            "Hero's Clothes (Switch 2)": "Hero's Clothes",
            "Echo Gem (Switch 2)": "Echo Gem",
            "Fairy-Kid Mask (Switch 2, amiibo-exclusive)": "Fairy-Kid Mask",
            "Princess Mask (Switch 2, amiibo-exclusive)": "Princess Mask",
        },
        # Card-tag cleanup: the wiki's "(Main)" disambiguator is noise on a
        # tag (it exists to separate the page's item lists from each other).
        "category_overrides": {
            "Items (Main)": "Items",
        },
        # Pieces Link already has at the start of the game — worn or carried
        # from the outset, never found. They count as collected always and are
        # not toggleable off. Names resolve against the extracted pieces'
        # locations; every name must match exactly one piece or extraction
        # fails loudly.
        "default_items": ["Kokiri Tunic", "Kokiri Boots"],
        # The five Switch 2 bottles. The Items page's bottle section predates
        # the remake's fifth bottle (the Potion Shop one), so the bottles are
        # sourced from the wiki's dedicated Bottles page instead; the artwork
        # comes from the Items page's saved icons, which show each bottle's
        # content at acquisition (filled bottles carry their contents' icons,
        # the rest are empty).
        "bottles": {
            "html_glob": "Ocarina of Time Bottles*.html",
            "source": "https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Bottles",
            "pieces": [
                {"heading": "Potion Shop (Switch 2 only)",
                 "name": "Potion Shop Bottle",
                 "art": "124px-Red_Potion_-_OOTNS2_icon_YM3s.png"},
                {"heading": "Cucco Lady",
                 "name": "Cucco Lady's Bottle",
                 "art": "124px-Empty_Bottle_-_OOTNS2_icon_YM3s.png"},
                {"heading": "Super Cuccos",
                 "name": "Talon's Bottle",
                 "art": "124px-Lon_Lon_Milk_-_OOTNS2_icon_YM3s.png"},
                {"heading": "Ruto's Letter",
                 "name": "Ruto's Letter Bottle",
                 "art": "124px-Letter_in_a_Bottle_-_OOTNS2_icon_YM3s.png"},
                {"heading": "Big Poes",
                 "name": "Poe Collector's Bottle",
                 "art": "124px-Empty_Bottle_-_OOTNS2_icon_YM3s.png"},
            ],
        },
        # Overlapping items (Silver/Golden Scale, Goron Bracelet,
        # Silver/Golden Gauntlets) share progress with the Upgrades
        # collection; their names match exactly, so no sync_aliases are
        # needed.
        "sync_collection": "oot-upgrades",
    },
    {
        "id": "alttp-upgrades",
        "game_id": "alttp",
        "game_title": "A Link to the Past",
        "html_glob": "A Link to the Past Upgrades*.html",
        "parser": "sections",
        "title": "A Link to the Past — Upgrades",
        # Smooth artwork icons come from the saved Items gallery instead.
        "pixel_icons": ALttP_PIXEL_ICON_SWAPS,
        "pixel_icon_page": "Gallery:A Link to the Past Items*.html",
        # Same game as the heart-pieces collection, so the header keeps the
        # same title artwork when switching between its collections.
        "title_logo": "assets/titles/alttp.webp",
        # Same game group as the heart-pieces collection, so the switcher
        # tab keeps the same emblem.
        "nav_icon": "assets/icons/alttp.png",
        # Pouch emblem beside the Upgrades collection tab.
        "collection_icon": "assets/icons/upgrades.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_to_the_Past_Upgrades",
        # Upgrades are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for upgrade-style collections.
        "heart_row": False,
        "labels": {
            "item": "upgrade",
            "itemPlural": "upgrades",
            "collection": "Upgrades",
        },
        # The wiki art for this list is NES pixel art — keep its crisp edges.
        "pixel_art": True,
        # Display-name overrides: the wiki heading stays the source of truth
        # for anchors and image slugs, but the card label can read better.
        "rename": {
            "Bombs": "Bomb Capacity",
        },
        # Link's starting outfit — worn from the outset, never found. Counts
        # as collected always and is not toggleable off; the name resolves
        # against the extracted pieces' locations or extraction fails loudly.
        "default_items": ["Green Jerkin"],
        # Upgrades have no light/dark dimension.
        "world": None,
    },
    {
        "id": "alttp-items",
        "game_id": "alttp",
        "game_title": "A Link to the Past",
        "html_glob": "A Link to the Past Items*.html",
        "parser": "items",
        "title": "A Link to the Past — Items",
        # Smooth artwork icons come from the saved Items gallery instead.
        "pixel_icons": ALttP_PIXEL_ICON_SWAPS,
        "pixel_icon_page": "Gallery:A Link to the Past Items*.html",
        # Same game as the other two ALttP collections, so the header keeps
        # the same title artwork and switcher emblem.
        "title_logo": "assets/titles/alttp.webp",
        "nav_icon": "assets/icons/alttp.png",
        # Slingshot emblem beside the Items collection tab.
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_to_the_Past_Items",
        # Items are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for item-style collections.
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        # The wiki art for this list predates the pixelated-vs-smooth split;
        # keep its current pixelated rendering.
        "pixel_art": True,
        # Items have no light/dark dimension.
        "world": None,
        # Only these sections of the Items page are tracked; the page also
        # lists Bottle, Misc, Dungeon, and Quest items, which stay out.
        "sections": ["Equipment", "Inventory"],
        # Link's starting outfit — the same piece the Upgrades list carries,
        # so it is given by default here too and the two tabs stay in step.
        "default_items": ["Green Jerkin"],
        # Items that also appear on the Upgrades page under a slightly
        # different name (singular vs plural, or a renamed display label).
        # Both names must resolve to a piece on the sync collection or
        # extraction fails loudly.
        "sync_aliases": {
            "Silver Arrow": "Silver Arrows",
            "Bomb": "Bomb Capacity",
        },
        # Overlapping items share their progress with this collection's
        # pieces (the app mirrors toggles between the two stores).
        "sync_collection": "alttp-upgrades",
    },
    {
        "id": "tww-heartpieces",
        "game_id": "tww",
        "game_title": "The Wind Waker",
        "html_glob": "The Wind Waker Heart Pieces*.html",
        "parser": "gallery",
        "title": "The Wind Waker",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/tww.webp",
        # Emblem shown beside the game tab in the switcher — the same Zelda
        # Dungeon game-nav emblem the other games use (Wind Waker's sword),
        # cropped caption-free like the rest.
        "nav_icon": "assets/icons/tww.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Heart_Pieces",
        # Four pieces form one heart container in The Wind Waker (the page's
        # 44 pieces cover 11 containers on top of the starting hearts).
        "pieces_per_container": 4,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # The Wind Waker has no light/dark world split.
        "world": None,
    },
    {
        "id": "tww-shards",
        "game_id": "tww",
        "game_title": "The Wind Waker",
        "html_glob": "The Wind Waker Items*.html",
        "parser": "items",
        "title": "The Wind Waker — Triforce Shards",
        # Same game as the items collection, so the header keeps the same
        # title artwork and switcher emblem.
        "title_logo": "assets/titles/tww.webp",
        "nav_icon": "assets/icons/tww.png",
        # Triforce emblem beside the Triforce Shards collection tab — the
        # same emblem the original Legend of Zelda's shard list uses.
        "collection_icon": "assets/icons/triforce.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Items",
        # Items are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "shard",
            "itemPlural": "shards",
            "collection": "Triforce Shards",
        },
        # The Wind Waker has no light/dark world split.
        "world": None,
        # The eight Triforce Shards of the Items page's own section, each
        # with its own artwork on the card.
        "tracked_sections": {
            "Triforce Shards": [f"Triforce Shard {i}" for i in range(1, 9)],
        },
        # The whole collection shares one section heading, so a "Triforce
        # Shards" category tag would repeat the collection name on every
        # card.
        "category_overrides": {"Triforce Shards": None},
    },
    {
        "id": "tww-charts",
        "game_id": "tww",
        "game_title": "The Wind Waker",
        "html_glob": "The Wind Waker Treasure Charts*.html",
        "parser": "tww-charts",
        "title": "The Wind Waker — Treasure Charts",
        # Same game as the other Wind Waker collections, so the header keeps
        # the same title artwork and switcher emblem.
        "title_logo": "assets/titles/tww.webp",
        "nav_icon": "assets/icons/tww.png",
        # Rolled-chart emblem beside the Treasure Charts collection tab,
        # derived from the wiki's chart artwork.
        "collection_icon": "assets/icons/charts.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Treasure_Charts",
        # Charts are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "chart",
            "itemPlural": "charts",
            "collection": "Treasure Charts",
        },
        # The Wind Waker has no light/dark world split.
        "world": None,
        # The wiki carries one rolled-chart render for the whole collection;
        # every card shares it.
        "art": "Treasure_Chart_Artwork_(TWW).png",
    },
    {
        "id": "tww-upgrades",
        "game_id": "tww",
        "game_title": "The Wind Waker",
        # Defined collection: the wiki's Upgrades page is prose-only — the
        # 2026 capture embeds no images at all — so the twelve pieces live in
        # this config with artwork borrowed from adjacent wiki files.
        "parser": "defined",
        "title": "The Wind Waker — Upgrades",
        # Same game as the other Wind Waker collections, so the header keeps
        # the same title artwork and switcher emblem.
        "title_logo": "assets/titles/tww.webp",
        "nav_icon": "assets/icons/tww.png",
        # Pouch emblem beside the Upgrades collection tab — the same emblem
        # the OoT and ALBW upgrade lists use.
        "collection_icon": "assets/icons/upgrades.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades",
        # Upgrades are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for upgrade-style collections.
        "heart_row": False,
        "labels": {
            "item": "upgrade",
            "itemPlural": "upgrades",
            "collection": "Upgrades",
        },
        # The Wind Waker has no light/dark world split.
        "world": None,
        # The wiki renders art only for the wallet tiers; the quivers, bomb
        # bags, starting wallet, magic meters and Hurricane Spin have no
        # artwork of their own. Their cards borrow adjacent Wind Waker art —
        # the hero's bow for the starting quiver (it comes with the Bow &
        # Arrow), fire & ice arrows for the quiver upgrades, a bomb for the
        # bomb bags, the first wallet tier for the starting wallet, and the
        # magic jar model for both meters and the spin — the wiki's own
        # magic-meter art is a 273×16 HUD gauge, a sliver beside the other
        # renders. The wallet PNGs ship with an
        # opaque black background, so source/ carries a transparent copy.
        # The Wind Waker renders are smooth, not pixel art, so the sprite
        # lists skip the pixelated treatment.
        "sprite": True,
        "pixelated": False,
        "pieces": [
            {
                "location": "Original Quiver",
                "art": "Hero-Bow-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Original_Quiver",
                "category": "Quiver",
                "description": "The smallest quiver, obtained when Link receives "
                               "the Bow & Arrow from the Tower of the Gods. It "
                               "holds only 30 arrows.",
            },
            {
                "location": "Thorned Fairy Island Upgrade",
                "art": "Fire-Ice-Arrows-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Thorned_Fairy_Island_Upgrade",
                "category": "Quiver",
                "description": "One of the two quiver upgrades, found on Thorned "
                               "Fairy Island (G4). Pound the stakes blocking the "
                               "entrance with the Skull Hammer and speak to the "
                               "fairy inside: Link carries up to 60 arrows — or "
                               "99 if he has already visited the Great Fairy on "
                               "Western Fairy Island.",
            },
            {
                "location": "Western Fairy Island Upgrade",
                "art": "Fire-Ice-Arrows-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Western_Fairy_Island_Upgrade",
                "category": "Quiver",
                "description": "The other quiver upgrade, found on Western Fairy "
                               "Island (A3). Pound the stake with the Skull "
                               "Hammer to quench the flames blocking the entrance, "
                               "then speak to the fairy inside: Link carries up to "
                               "60 arrows — or 99 if he has already visited the "
                               "Great Fairy on Thorned Fairy Island.",
            },
            {
                "location": "Original Bomb Bag",
                "art": "Bomb-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Original_Bomb_Bag",
                "category": "Bomb Bag",
                "description": "Link's first bomb bag, holding up to 30 bombs. "
                               "The bombs are the primary reward of the quest to "
                               "find Jabun: the pirates steal them from the Bomb "
                               "Shop and stash them aboard their ship, and Link "
                               "wins them back after playing Niko's game while "
                               "they are stalled at Windfall Island.",
            },
            {
                "location": "Bigger Bomb Bag",
                "art": "Bomb-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Bigger_Bomb_Bag",
                "category": "Bomb Bag",
                "description": "The first bomb bag upgrade, found on Southern "
                               "Fairy Island. Blow open the panel blocking the "
                               "door with the bombs Link already carries, drop "
                               "down the hole and speak to the fairy to raise his "
                               "capacity to 60 bombs.",
            },
            {
                "location": "Biggest Bomb Bag",
                "art": "Bomb-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Biggest_Bomb_Bag",
                "category": "Bomb Bag",
                "description": "The second and final bomb bag upgrade, found on "
                               "Eastern Fairy Island. Use one of Link's bombs to "
                               "blow open the rock next to the shell, then speak "
                               "to the fairy inside to raise his capacity to the "
                               "maximum 99 bombs.",
            },
            {
                "location": "Original Wallet",
                "art": "Wallet-Upgrade-1-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Original_Wallet",
                "category": "Wallet",
                "description": "The wallet Link carries from the very start of "
                               "the game on Outset Island. In the original "
                               "release it holds up to 200 rupees; in The Wind "
                               "Waker HD it holds 500 rupees instead.",
            },
            {
                "location": "Bigger Wallet",
                "art": "Wallet-Upgrade-1-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Bigger_Wallet",
                "category": "Wallet",
                "description": "The first wallet upgrade, hidden high above "
                               "Outset Island. The bridge to the Forest of "
                               "Fairies is broken, so Link uses the Deku Leaf to "
                               "float over, blows up the rock with a bomb and "
                               "speaks to the fairy inside to raise his capacity "
                               "to 1,000 rupees.",
            },
            {
                "location": "Biggest Wallet",
                "art": "Wallet-Upgrade-2-TWW.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Biggest_Wallet",
                "category": "Wallet",
                "description": "The second and final wallet upgrade, found on "
                               "Northern Fairy Island. Sail there, head inside "
                               "the shell and speak to the fairy to raise Link's "
                               "capacity to the maximum 5,000 rupees.",
            },
            {
                "location": "Original Magic Meter",
                "art": "TWW_Magic_Jar_Model.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Original_Magic_Meter",
                "category": "Magic Meter",
                "description": "The magic meter Link receives after obtaining "
                               "the Deku Leaf atop the Great Deku Tree in the "
                               "Forest Haven. When the gauge runs out, magic "
                               "items such as the Deku Leaf and the Fire & Ice "
                               "Arrows cannot be used; Link recovers magic by "
                               "cutting grass and collecting magic jars, or by "
                               "buying green potions.",
            },
            {
                "location": "Biggest Magic Meter",
                "art": "TWW_Magic_Jar_Model.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Biggest_Magic_Meter",
                "category": "Magic Meter",
                "description": "The second and only magic meter upgrade, found "
                               "near Two-Eye Reef. Sail there and search the "
                               "water for a flock of seagulls; entering the area "
                               "summons a Big Octo, and defeating it draws out a "
                               "fairy who upgrades the meter.",
            },
            {
                "location": "Hurricane Spin",
                "art": "TWW_Magic_Jar_Model.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Upgrades#Hurricane_Spin",
                # The wiki gives the spin its own top-level section with no
                # upgrade family beneath it, so the card carries no category
                # tag rather than one that repeats its name.
                "category": None,
                "description": "Link learns this ability from Orca on Outset "
                               "Island in exchange for 10 Knight's Crests — "
                               "found in chests and as spoils from Darknuts. It "
                               "charges a spin attack into a larger one that "
                               "lasts several seconds.",
            },
        ],
    },
    {
        "id": "tww-items",
        "game_id": "tww",
        "game_title": "The Wind Waker",
        "html_glob": "The Wind Waker Items*.html",
        "parser": "items",
        "title": "The Wind Waker — Items",
        # Same game as the heart-pieces collection, so the header keeps the
        # same title artwork and switcher emblem.
        "title_logo": "assets/titles/tww.webp",
        "nav_icon": "assets/icons/tww.png",
        # Slingshot emblem beside the Items collection tab — the same emblem
        # the OoT, Minish Cap and ALttP items lists use.
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Items",
        # Items are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        # The Wind Waker has no light/dark world split.
        "world": None,
        # The Items page also lists Charts, Dungeon Items and the GCN Tingle
        # Tuner items, which stay out; within a tracked section only the
        # named headings are items — the Trading Sequence section's own
        # header heading is not one of its twelve entries.
        "tracked_sections": {
            "Inventory/Equipment": [
                "Hero's Sword", "Master Sword", "Hero's Shield", "Mirror Shield",
                "Telescope", "Sail", "Swift Sail (HD only)", "Wind Waker",
                "Grappling Hook", "Tingle Bottle (HD only)", "Picto Box",
                "Deluxe Picto Box", "Power Bracelets", "Iron Boots",
                "Magic Armor", "Boomerang", "Deku Leaf", "Hero's Bow",
                "Fire & Ice Arrows", "Light Arrows", "Bomb", "Hookshot",
                "Skull Hammer", "Spoils Bag", "Bait Bag", "Delivery Bag",
                "Pirate's Charm", "Hero's Charm", "All-Purpose Bait",
                "Hyoi Pear", "Complimentary ID", "Fill-Up Coupon",
                "Cabana Deed",
            ],
            "Bottled Items": [
                "Bottle", "Bottled Water", "Bottled Forest Water",
                "Forest Firefly", "Bottled Fairy", "Elixir Soup", "Red Potion",
                "Green Potion", "Blue Potion",
            ],
            "Goddess Pearls": ["Din's Pearl", "Farore's Pearl", "Nayru's Pearl"],
            "Spoils": [
                "Boko Baba Seed", "Red Chu Jelly", "Green Chu Jelly",
                "Blue Chu Jelly", "Golden Feather", "Joy Pendant",
                "Knight's Crest", "Skull Necklace",
            ],
            "Trading Sequence Items": [
                "Town Flower", "Sea Flower", "Exotic Flower", "Pinwheel",
                "Sickle Moon Flag", "Big Catch Flag", "Big Sale Flag",
                "Hero's Flag", "Fountain Idol", "Skull Tower Idol",
                "Postman Statue", "Shop Guru Statue",
            ],
            "Letters": [
                "Note to Mom", "Father's Letter", "Maggie's Letter",
                "Moblin's Letter",
            ],
        },
        # The letters, spoils, goddess pearls and the Bottled Items contents
        # list, plus Hyoi Pear and All-Purpose Bait, are story, mail and
        # misc entries rather than things tracked as found: they stay in the
        # tracked lists so every later id keeps its slot, but untracked drops
        # them from the grid. The four bottles actually found across the
        # Great Sea are appended instead (see extra_pieces below).
        "untracked": [
            "Hyoi Pear", "All-Purpose Bait",
            "Note to Mom", "Father's Letter", "Maggie's Letter",
            "Moblin's Letter",
            "Boko Baba Seed", "Red Chu Jelly", "Green Chu Jelly",
            "Blue Chu Jelly", "Golden Feather", "Joy Pendant",
            "Knight's Crest", "Skull Necklace",
            "Din's Pearl", "Farore's Pearl", "Nayru's Pearl",
            "Bottle", "Bottled Water", "Bottled Forest Water",
            "Forest Firefly", "Bottled Fairy", "Elixir Soup",
            "Red Potion", "Green Potion", "Blue Potion",
        ],
        # The four bottles found across the Great Sea live on the wiki's
        # Bottles page rather than the Items page, so they are defined here
        # with their own location links and prose; every card shares the
        # wiki's empty-bottle render, copied once from source/.
        "extra_art": "Bottle_(TWW).png",
        "extra_image": "bottle.png",
        "extra_category": "Bottles",
        "extra_pieces": [
            {
                "name": "Bottle #1",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Bottles#Bottle_%231",
                "description": (
                    "Location: Dragon Roost Island. Speak with Medli in the "
                    "shrine's circular chamber, help her reach the far ledge, "
                    "and she hands over the first bottle — the only bottle "
                    "the story must give you."
                ),
            },
            {
                "name": "Bottle #2",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Bottles#Bottle_%232",
                "description": (
                    "Location: Bomb Island. Follow Old Man Ho Ho's telescope "
                    "to the submarine offshore, defeat the enemies inside and "
                    "claim the second bottle."
                ),
            },
            {
                "name": "Bottle #3",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Bottles#Bottle_%233",
                "description": (
                    "Location: Rock Spire Isle. Beedle's Shop Ship sells the "
                    "third bottle for 500 rupees once you can sail anywhere "
                    "on the Great Sea."
                ),
            },
            {
                "name": "Bottle #4",
                "url": "https://www.zeldadungeon.net/wiki/The_Wind_Waker_Bottles#Bottle_%234",
                "description": (
                    "Location: Windfall Island. After the Forsaken Fortress, "
                    "follow Mila to Zunari's safe at night and answer every "
                    "question with the first option to earn the fourth and "
                    "final bottle."
                ),
            },
        ],
        # Swift Sail (HD only) carries only a main-article hatnote, so a
        # missing description is expected rather than an extraction error.
        "optional_descriptions": True,
    },
    {
        "id": "tmc-heartpieces",
        "game_id": "tmc",
        "game_title": "The Minish Cap",
        "html_glob": "The Minish Cap Heart Pieces*.html",
        "parser": "gallery",
        "title": "The Minish Cap",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/tmc.webp",
        # Emblem shown beside the game tab in the switcher — The Minish
        # Cap's Four Sword from the wiki's item art, cropped caption-free
        # like the rest (Wind Waker's tab carries its sword the same way).
        "nav_icon": "assets/icons/tmc.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Heart_Pieces",
        # Four pieces form one heart container in The Minish Cap (the
        # page's 44 pieces cover 11 containers on top of the starting hearts).
        "pieces_per_container": 4,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # The Minish Cap has no light/dark world split.
        "world": None,
        # The page's gallery ends with a one-off "Full Heart Container" box
        # (a whole heart container from Lake Hylia rather than one of the 44
        # pieces), so it drops out quietly instead of warning about a box
        # the caption regex cannot match.
        "skip_boxes": ["Full Heart Container"],
    },
    {
        "id": "tmc-scrolls",
        "game_id": "tmc",
        "game_title": "The Minish Cap",
        "html_glob": "Tiger Scroll*.html",
        "parser": "scrolls",
        "title": "The Minish Cap — Tiger Scrolls",
        # Same game as the heart-pieces, items and upgrades collections, so the header
        # keeps the same title artwork and switcher emblem.
        "title_logo": "assets/titles/tmc.webp",
        "nav_icon": "assets/icons/tmc.png",
        # Rolled-scroll emblem beside the Tiger Scrolls collection tab —
        # the wiki's Tiger Scrolls infobox sprite, saved as-is.
        "collection_icon": "assets/icons/scroll.png",
        "source": "https://www.zeldadungeon.net/wiki/Tiger_Scroll",
        # Scrolls are not grouped into heart containers.
        "pieces_per_container": None,
        # No heart-piece tracker for scroll-style collections.
        "heart_row": False,
        "labels": {
            "item": "tiger scroll",
            "itemPlural": "tiger scrolls",
            "collection": "Tiger Scrolls",
        },
        "world": None,
    },
    {
        "id": "tmc-upgrades",
        "game_id": "tmc",
        "game_title": "The Minish Cap",
        # Defined collection: the wiki has no Minish Cap Upgrades page — the
        # Items page carries the wallet, quiver and bomb bag galleries — so
        # the twelve pieces live in this config with artwork from those
        # galleries.
        "parser": "defined",
        "title": "The Minish Cap — Upgrades",
        # Same game as the other Minish Cap collections, so the header keeps
        # the same title artwork and switcher emblem.
        "title_logo": "assets/titles/tmc.webp",
        "nav_icon": "assets/icons/tmc.png",
        # Pouch emblem beside the Upgrades collection tab — the same emblem
        # the OoT, ALttP and ALBW upgrade lists use.
        "collection_icon": "assets/icons/upgrades.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items",
        # Upgrades are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for upgrade-style collections.
        "heart_row": False,
        "labels": {
            "item": "upgrade",
            "itemPlural": "upgrades",
            "collection": "Upgrades",
        },
        # The Minish Cap has no light/dark world split.
        "world": None,
        # The wiki renders each wallet, quiver and bomb bag tier as its own
        # gallery box on the Items page. The art is GBA pixel art, so the
        # sprite lists keep the pixelated treatment — crisp edges, like the
        # TMC items list.
        "sprite": True,
        "pixelated": True,
        "pieces": [
            {
                "location": "Wallet",
                "art": "WalletMC.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Wallet",
                "category": "Wallet",
                "description": "Link's wallet holds up to 100 rupees at the "
                               "start of the game. Three upgrades raise its "
                               "capacity one step at a time — to 300, then "
                               "500, and finally the maximum of 999 rupees.",
            },
            {
                "location": "Wallet (First Upgrade)",
                "art": "WalletMC2.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Wallet",
                "category": "Wallet",
                "description": "One of three wallet upgrades, bought from "
                               "Stockwell's Shop in Hyrule Town for 80 rupees. "
                               "Each upgrade raises the wallet's capacity one "
                               "step rather than to a fixed amount, so the "
                               "rupees Link can carry depend on how many "
                               "upgrades he has already obtained.",
            },
            {
                "location": "Wallet (Second Upgrade)",
                "art": "WalletMC3.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Wallet",
                "category": "Wallet",
                "description": "One of three wallet upgrades, granted by the "
                               "Great Butterfly Fairy in her fountain hidden "
                               "in the Minish Woods. Use the Cane of Pacci on "
                               "the hole in the far northeast of Eastern Hills "
                               "to reach her, then promise to give her all of "
                               "Link's rupees and she will upgrade the wallet "
                               "without payment.",
            },
            {
                "location": "Wallet (Third Upgrade)",
                "art": "WalletMC4.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Wallet",
                "category": "Wallet",
                "description": "The last of three wallet upgrades, found by "
                               "fusing kinstones with Mayor Hagen in Hyrule "
                               "Town. The fusion drains the pond at Lon Lon "
                               "Ranch, revealing a staircase and a grotto "
                               "whose chest upgrades the wallet.",
            },
            {
                "location": "Quiver",
                "art": "Quivermc.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Quiver",
                "category": "Quiver",
                "description": "Link carries up to 30 arrows from the moment "
                               "he obtains the Bow — no quiver item comes with "
                               "it. Three upgrades raise that capacity one step "
                               "at a time — to 50, then 70, and finally the "
                               "maximum of 99 arrows.",
            },
            {
                "location": "Quiver (First Upgrade)",
                "art": "Quivermc2.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Quiver",
                "category": "Quiver",
                "description": "One of three quiver upgrades, bought from "
                               "Stockwell's Shop in Hyrule Town for 600 rupees. "
                               "Each upgrade raises the quiver's capacity one "
                               "step rather than to a fixed amount, so the "
                               "arrows Link can carry depend on how many "
                               "upgrades he has already obtained.",
            },
            {
                "location": "Quiver (Second Upgrade)",
                "art": "Quivermc3.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Quiver",
                "category": "Quiver",
                "description": "One of three quiver upgrades, found by fusing "
                               "kinstones with a Forest Minish in a crack in "
                               "the ground at the Wind Ruins. The fusion causes "
                               "a beanstalk to grow; Link climbs it to reach a "
                               "chest that upgrades the quiver.",
            },
            {
                "location": "Quiver (Third Upgrade)",
                "art": "Quivermc4.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Quiver",
                "category": "Quiver",
                "description": "The last of three quiver upgrades, granted by "
                               "the Great Dragonfly Fairy in Royal Valley. Bomb "
                               "open the wall between the two short fences near "
                               "the valley entrance to reach her cave, then "
                               "answer her five riddles correctly — no, no, yes, "
                               "no, no.",
            },
            {
                "location": "Bomb Bag",
                "art": "Bomb-Bagmc.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Bomb_Bag",
                "category": "Bomb Bag",
                "description": "Belari, the Minish who lives west of Minish "
                               "Village, gives Link the Bomb Bag after he "
                               "completes the Deepwood Shrine; it holds up to 10 "
                               "bombs. Three upgrades raise that capacity one "
                               "step at a time — to 30, then 50, and finally the "
                               "maximum of 99 bombs.",
            },
            {
                "location": "Bomb Bag (First Upgrade)",
                "art": "Bomb-Bagmc2.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Bomb_Bag",
                "category": "Bomb Bag",
                "description": "One of three bomb bag upgrades, bought from "
                               "Stockwell's Shop in Hyrule Town for 600 rupees — "
                               "though it is not sold in the European version of "
                               "the game. Each upgrade raises the bomb bag's "
                               "capacity one step rather than to a fixed amount, "
                               "so the bombs Link can carry depend on how many "
                               "upgrades he has already obtained.",
            },
            {
                "location": "Bomb Bag (Second Upgrade)",
                "art": "Bomb_Bagmc3.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Bomb_Bag",
                "category": "Bomb Bag",
                "description": "One of three bomb bag upgrades, granted by the "
                               "Great Mayfly Fairy at Mt. Crenel. While scaling "
                               "Crenel Wall, bomb open the hole in the far-right "
                               "wall by the 'no bomb throwing!' sign, then throw "
                               "a bomb into her fountain and honestly answer "
                               "'neither' when she asks which bomb you dropped.",
            },
            {
                "location": "Bomb Bag (Third Upgrade)",
                "art": "Bomb-Bagmc4.png",
                "url": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items#Bomb_Bag",
                "category": "Bomb Bag",
                "description": "The last of three bomb bag upgrades, found by "
                               "fusing kinstones with Belari after completing the "
                               "Temple of Droplets. The fusion reveals a chest in "
                               "the Wind Ruins that upgrades the bomb bag.",
            },
        ],
    },
    {
        "id": "tmc-items",
        "game_id": "tmc",
        "game_title": "The Minish Cap",
        "html_glob": "The Minish Cap Items*.html",
        "parser": "items",
        "title": "The Minish Cap — Items",
        # Same game as the heart-pieces collection, so the header keeps the
        # same title artwork and switcher emblem.
        "title_logo": "assets/titles/tmc.webp",
        "nav_icon": "assets/icons/tmc.png",
        # Slingshot emblem beside the Items collection tab — the same emblem
        # the OoT and ALttP items lists use.
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Items",
        # Items are not grouped into heart containers, so there is no
        # pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for item-style collections.
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        # The wiki art for this list is GBA pixel art — keep its crisp
        # edges, like the ALttP lists.
        "pixel_art": True,
        # Items have no light/dark dimension.
        "world": None,
        # The wiki folds Minish Cap's equipment and inventory into one page
        # (there is no separate Upgrades page), and it lists far more than
        # the tracker follows: the Quest Items, Potions and Recovery Items,
        # Pick-up, and Dungeon Items sections stay out entirely, and within
        # the tracked sections only these exact wiki headings are kept — the
        # Bomb Bag, Wallet, Quiver and Light Arrow entries are image
        # galleries with no prose, so they stay out here too; the Upgrades
        # collection covers the Bomb Bag, Wallet and Quiver galleries. The
        # generic Bottle entry is replaced by the four bottles the wiki
        # tracks on its dedicated Bottles page (see the bottles block below).
        # Every heading listed here must be found on the page or extraction
        # fails loudly.
        "tracked_sections": {
            "Equipment": [
                "Smith's Sword", "Broken Picori Blade", "White Sword",
                "Four Sword", "Small Shield", "Mirror Shield", "Grip Ring",
                "Flippers", "Power Bracelets", "Kinstone Bag",
            ],
            "Inventory": [
                "Bomb", "Remote Bomb", "Boomerang",
                "Magical Boomerang", "Gust Jar", "Cane of Pacci",
                "Pegasus Boots", "Bow", "Mole Mitts", "Ocarina of Wind",
                "Flame Lantern", "Roc's Cape",
            ],
        },
        # The four bottles, sourced from the wiki's dedicated Bottles page —
        # a gallery with one box per bottle — instead of the Items page's
        # single generic Bottle entry. Each entry names the box's location
        # screenshot (saved on the Bottles page itself), the Location line
        # the box describes (validated against the page), and the display
        # name the tracker shows, named by where the bottle is found. The
        # description carries the page's "Required Items" line plus the
        # walkthrough prose. The Bottles page only carries screenshots, so
        # the cards show the Items page's bottle sprite instead (shared by
        # all four bottles, like the wiki's own icon) and the screenshots
        # move to the lightbox as locationImage.
        "bottles": {
            "html_glob": "The Minish Cap Bottles*.html",
            "source": "https://www.zeldadungeon.net/wiki/The_Minish_Cap_Bottles",
            "layout": "gallery",
            "sprite_art": "112px-Bottle-mc.png",
            "pieces": [
                {"name": "Trilby Highlands Bottle", "location": "Trilby Highlands",
                 "art": "MCBottle1.png"},
                {"name": "Lake Hylia Bottle", "location": "Lake Hylia",
                 "art": "MCBottle2.PNG"},
                {"name": "Eastern Hills Bottle", "location": "Eastern Hills",
                 "art": "MCBottle3.PNG"},
                {"name": "Lon Lon Ranch Bottle", "location": "Lon Lon Ranch",
                 "art": "MCBottle4.PNG"},
            ],
        },
        # No sync collection: the Upgrades tab covers the Bomb Bag, Wallet
        # and Quiver galleries this Items list deliberately leaves out, so
        # the two collections share no pieces to mirror. Smith's Sword is
        # the opening story gift (Master Smith hands it over), not worn from
        # the outset, so it is earned progress rather than given by default.
    },
    {
        "id": "tp-heartpieces",
        "game_id": "tp",
        "game_title": "Twilight Princess",
        # Narrowed from "Twilight Princess*.html" once the Poe Souls page
        # joined source/ — both pages start with the game's name.
        "html_glob": "Twilight Princess Heart Pieces*.html",
        "parser": "gallery",
        "title": "Twilight Princess",
        "title_logo": "assets/titles/tp.webp",
        "nav_icon": "assets/icons/tp.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/Twilight_Princess_Heart_Pieces",
        "pieces_per_container": 5,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # Twilight Princess pieces are not split across two worlds; the game
        # has no world filter dimension.
        "world": None,
    },
    {
        "id": "tp-poes",
        "game_id": "tp",
        "game_title": "Twilight Princess",
        "html_glob": "Twilight Princess Poe Souls*.html",
        "parser": "poe-gallery",
        "title": "Twilight Princess — Poe Souls",
        # Same game as the heart-pieces collection, so the header keeps the
        # same title artwork and the switcher tab keeps the same emblem.
        "title_logo": "assets/titles/tp.webp",
        "nav_icon": "assets/icons/tp.png",
        # Ghost-Poe emblem beside the Poe Souls collection tab — a Poe from
        # the wiki, the same creature the Imp Poes are.
        "collection_icon": "assets/icons/poe.png",
        "source": "https://www.zeldadungeon.net/wiki/Twilight_Princess_Poe_Souls",
        # The 60 Imp Poe souls are not grouped into heart containers, so
        # there is no pieces-per-container math for this collection.
        "pieces_per_container": None,
        # No heart-piece tracker for the Poe Souls list.
        "heart_row": False,
        "labels": {
            "item": "Poe Soul",
            "itemPlural": "Poe Souls",
            "collection": "Poe Souls",
        },
        # Twilight Princess pieces are not split across two worlds; the game
        # has no world filter dimension.
        "world": None,
    },
    {
        "id": "ss-heartpieces",
        "game_id": "ss",
        "game_title": "Skyward Sword",
        "html_glob": "Skyward Sword Heart Pieces*.html",
        "parser": "gallery",
        "title": "Skyward Sword",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/ss.webp",
        # Emblem shown beside the game tab in the switcher — the same Zelda
        # Dungeon game-nav emblem the other games use (Skyward Sword's
        # Goddess statue face), cropped caption-free like the rest.
        "nav_icon": "assets/icons/ss.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/Skyward_Sword_Heart_Pieces",
        # The wiki states the 24 pieces offer 6 additional heart containers,
        # so four pieces per container.
        "pieces_per_container": 4,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # Skyward Sword has no light/dark world split. The page's "Location
        # Maps" section reuses the heart image naming for its map shots; the
        # gallery parser slices to the "Locations" gallery so those boxes
        # never collide with piece ids.
        "world": None,
    },
    {
        "id": "albw-heartpieces",
        "game_id": "albw",
        "game_title": "A Link Between Worlds",
        "html_glob": "A Link Between Worlds Heart Pieces*.html",
        "parser": "albw-hp-table",
        "title": "A Link Between Worlds",
        # Title artwork shown in the header while this game is selected.
        "title_logo": "assets/titles/albw.webp",
        # Emblem shown beside the game tab in the switcher.
        "nav_icon": "assets/icons/albw.png",
        # Heart-container emblem beside the Heart Pieces collection tab.
        "collection_icon": "assets/icons/heartpiece.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_Between_Worlds_Heart_Pieces",
        # Four pieces form a heart container, like most of the series.
        "pieces_per_container": 4,
        "heart_row": True,
        "labels": {
            "item": "heart piece",
            "itemPlural": "heart pieces",
            "collection": "Heart Pieces",
        },
        # The wiki splits the 28 pieces by world: "The first 14 can be
        # acquired while in Hyrule, while the next 14 will have to wait until
        # Link first enters Lorule."
        "world": {**{n: "hyrule" for n in range(1, 15)},
                  **{n: "lorule" for n in range(15, 29)}},
    },
    {
        "id": "albw-maiamai",
        "game_id": "albw",
        "game_title": "A Link Between Worlds",
        "html_glob": "A Link Between Worlds Maiamai Locations*.html",
        "parser": "albw-maiamai-gallery",
        "title": "A Link Between Worlds — Maiamai",
        # Same game as the other three ALBW collections, so the header keeps
        # the same title artwork and switcher emblem.
        "title_logo": "assets/titles/albw.webp",
        "nav_icon": "assets/icons/albw.png",
        # Maiamai emblem beside the Maiamai collection tab.
        "collection_icon": "assets/icons/maiamai.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_Between_Worlds_Maiamai_Locations",
        # Maiamai are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            # "Maiamai are pink creatures" — the wiki uses the same word for
            # one and many.
            "item": "Maiamai",
            "itemPlural": "Maiamai",
            "collection": "Maiamai",
        },
        # The parser derives each piece's world structurally from the page's
        # h2 sections (Hyrule Maiamai / Lorule Maiamai) and cross-checks it
        # against this map: the first 50 Maiamai sit in Hyrule, the last 50
        # in Lorule.
        "world": {**{n: "hyrule" for n in range(1, 51)},
                  **{n: "lorule" for n in range(51, 101)}},
    },
    {
        "id": "albw-upgrades",
        "game_id": "albw",
        "game_title": "A Link Between Worlds",
        "html_glob": "A Link Between Worlds Item Upgrades*.html",
        "parser": "albw-upgrades-table",
        "title": "A Link Between Worlds — Upgrades",
        "title_logo": "assets/titles/albw.webp",
        "nav_icon": "assets/icons/albw.png",
        # Pouch emblem beside the Upgrades collection tab.
        "collection_icon": "assets/icons/upgrades.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_Between_Worlds_Item_Upgrades",
        # Upgrades are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "upgrade",
            "itemPlural": "upgrades",
            "collection": "Upgrades",
        },
        # Upgrades exist on both world sides; no world dimension.
        "world": None,
        # The Great Spin Attack cannot be toggled by hand: collecting all 100
        # Maiamai grants it automatically, so the app derives its state from
        # the Maiamai collection instead.
        "count_sync": {
            "piece": "Great Spin Attack",
            "collection": "albw-maiamai",
            "count": 100,
        },
        # The wiki has no artwork for the Great Spin Attack (its table cells
        # carry the No_Image placeholder); the Upgrades emblem stands in.
        "image_fallback": "assets/icons/upgrades.png",
    },
    {
        "id": "albw-items",
        "game_id": "albw",
        "game_title": "A Link Between Worlds",
        "html_glob": "A Link Between Worlds Items*.html",
        "parser": "items",
        "title": "A Link Between Worlds — Items",
        "title_logo": "assets/titles/albw.webp",
        "nav_icon": "assets/icons/albw.png",
        # Slingshot emblem beside the Items collection tab.
        "collection_icon": "assets/icons/items.png",
        "source": "https://www.zeldadungeon.net/wiki/A_Link_Between_Worlds_Items",
        # Items are not grouped into heart containers.
        "pieces_per_container": None,
        "heart_row": False,
        "labels": {
            "item": "item",
            "itemPlural": "items",
            "collection": "Items",
        },
        # Items exist on both world sides; no world dimension.
        "world": None,
        # Only these twelve of the base "Items" section's sixteen headings
        # are tracked (Bombs, Foul Fruit, Hint Glasses and Scoot Fruit stay
        # out); the page also lists Upgraded Items and Bottled Items sections,
        # which stay out entirely.
        "tracked_sections": {
            "Items": [
                "Boomerang",
                "Bottles (5)",
                "Bow",
                "Bow of Light",
                "Bug Net",
                "Fire Rod",
                "Hammer",
                "Hookshot",
                "Ice Rod",
                "Lamp",
                "Sand Rod",
                "Tornado Rod",
            ],
        },
        # The Bow of Light's wiki icon is a 32px thumbnail — half the size of
        # every other sprite on the card grid — so the card uses the larger
        # render of the same art, loose in source/.
        "art_overrides": {"Bow of Light": "Bow-of-light.png"},
        # The whole collection shares one section heading, so an "Items"
        # category tag would repeat the collection name on every card.
        "category_overrides": {"Items": None},
        # Only three of the twelve tracked items carry prose on the page
        # (Bottles, Bow of Light, Lamp); the rest are image-only, so a
        # missing description is expected rather than an extraction error.
        "optional_descriptions": True,
        # No sync with the Upgrades collection: none of the twelve base items
        # also appears on the Upgrades page under the same name.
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


def absolute_wiki_url(href: str | None) -> str | None:
    """clean_url plus absolutization. Older saved pages store absolute
    hrefs, but the A Link Between Worlds pages carry relative ones
    (/wiki/...), which would resolve against wherever the tracker is
    served from instead of the wiki — prefix the site root for those."""
    href = clean_url(href)
    if href and not href.startswith("http"):
        href = "https://www.zeldadungeon.net" + href
    return href


def normalize_pixel_sprite(path: Path, footprint: int = 64, max_k: int = 8) -> None:
    """Normalize a wiki sprite to its native grid, scaled to the card footprint.

    The wiki uploads the small SNES sprites as integer-scale copies, so every
    KxK block of the upscaled file is one flat colour. Dividing by the largest
    such block recovers the native pixel grid (true pixel art, no smoothing);
    multiplying back up by an integer factor to ~64px — the footprint the card
    and modal CSS expects for sprites — keeps the rendered icon the same size
    it was before the swap while the UI's nearest-neighbour scaling keeps its
    edges crisp.
    """
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    px = im.load()
    best = 1
    for k in range(2, max_k + 1):
        if w % k or h % k:
            continue
        uniform = True
        for x in range(0, w, k):
            for y in range(0, h, k):
                base = px[x, y]
                for i in range(k):
                    for j in range(k):
                        if px[x + i, y + j] != base:
                            uniform = False
                            break
                    if not uniform:
                        break
                if not uniform:
                    break
            if not uniform:
                break
        if uniform:
            best = k
    nw, nh = w // best, h // best
    factor = max(1, footprint // max(nw, nh))
    if best > 1 or factor > 1:
        im = im.resize((nw * factor, nh * factor), Image.NEAREST)
        im.save(path)


def apply_pixel_icons(cfg: dict, pieces: list[dict]) -> None:
    """Swap smooth artwork icons for pixel sprites from the gallery page.

    The ALttP Items pages render some entries as smooth artwork; the saved
    Items gallery page carries the real pixel-art sprites for them. Each
    swapped icon is copied from that page's saved files, normalized to its
    native pixel grid and scaled to the card footprint, then written over
    the committed icon, so a card and any synced collection sharing the
    file update together. Pieces whose icon is already pixel art are left
    untouched.
    """
    swap = cfg.get("pixel_icons")
    if not swap:
        return
    matches = sorted(SRC.glob(cfg["pixel_icon_page"]))
    if len(matches) != 1:
        sys.exit(f"{cfg['id']}: expected 1 html file matching "
                 f"{cfg['pixel_icon_page']!r}, found {len(matches)}")
    files_dir = matches[0].with_name(matches[0].stem + "_files")
    if not files_dir.is_dir():
        sys.exit(f"{cfg['id']}: missing asset directory {files_dir.name}")

    swapped = set()
    for piece in pieces:
        base = piece["image"].rsplit("/", 1)[-1]
        src_name = swap.get(base)
        if not src_name:
            continue
        dest = WEB / piece["image"]
        if base not in swapped:
            swapped.add(base)
            src = files_dir / src_name
            if not src.exists():
                sys.exit(f"{cfg['id']}: pixel icon source missing in "
                         f"{files_dir.name}: {src_name}")
            shutil.copyfile(src, dest)
            normalize_pixel_sprite(dest)
        size = image_size(dest)
        piece["imageWidth"], piece["imageHeight"] = size


def white_to_transparent(path: Path, threshold: int = 240) -> Path:
    """Make the flat near-white backdrop of wiki artwork transparent.

    Flood-fills inward from the image border, so only the backdrop the
    artwork sits on drops out; near-white pixels enclosed by the art (the
    scroll's paper, a sword's pale blade facets) stay opaque. The flood
    steps only through fully opaque backdrop pixels, so artwork that
    already ships with a transparent background is left untouched.
    Backdrop candidates are flat whites: min-channel at or above the
    threshold, or a low-saturation near-white (JPEG chroma noise puts a
    few 255/255/230 pixels in the corners). Formats without an alpha
    channel (JPEG renders) are re-encoded as PNG beside the original and
    the original removed, so callers must use the returned path.
    """
    im = Image.open(path)
    fmt = im.format
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    stack = ([(x, 0) for x in range(w)] + [(x, h - 1) for x in range(w)] +
             [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)])
    seen = set()
    removed = False
    while stack:
        x, y = stack.pop()
        if (x, y) in seen:
            continue
        seen.add((x, y))
        r, g, b, a = px[x, y]
        spread = max(r, g, b) - min(r, g, b)
        if a != 255 or not (min(r, g, b) >= threshold or
                            (min(r, g, b) >= 215 and spread <= 45)):
            continue
        px[x, y] = (r, g, b, 0)
        removed = True
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nxt = (x + dx, y + dy)
            if 0 <= nxt[0] < w and 0 <= nxt[1] < h and nxt not in seen:
                stack.append(nxt)
    if not removed:
        return path
    if fmt == "JPEG":
        png = path.with_suffix(".png")
        rgba.save(png)
        path.unlink()
        return png
    rgba.save(path)
    return path


def image_size(path: Path) -> tuple[int, int] | None:
    """Intrinsic pixel size of a PNG or JPEG, read straight from its headers.

    The UI stamps width/height on thumbnails so the browser can reserve the
    image's box and the grid does not shift while images load. Returns None
    for anything else (e.g. an unexpected format)."""
    data = path.read_bytes()
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", data[16:24])
        return int(w), int(h)
    if data[:2] == b"\xff\xd8":  # JPEG: walk segments to the first SOF marker
        i = 2
        while i + 9 <= len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return int(w), int(h)
            if marker == 0x01 or 0xD0 <= marker <= 0xD9:  # standalone segments
                i += 2
                continue
            i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
        return None
    return None


def parse_conditions(raw: str) -> list[str]:
    raw = raw.strip()
    if raw.lower() in ("none", ""):
        return []
    m = re.match(r"^Acquire\s+(?:the\s+)?(.*)$", raw, re.IGNORECASE)
    if m:
        # Most pages comma-join the requirements ("Acquire the Flippers,
        # Kinstone Bag"); The Minish Cap page sometimes repeats the verb
        # after a semicolon instead ("Acquire the Flippers; acquire the
        # Roc's Cape") and a couple of entries end in a stray period, so
        # split on both separators, drop the repeated verb, and trim the
        # punctuation back off each part.
        parts = []
        for chunk in re.split(r"[;,]", m.group(1)):
            chunk = re.sub(r"^\s*acquire\s+(?:the\s+)?", "", chunk, flags=re.IGNORECASE)
            chunk = chunk.strip().rstrip(".").strip()
            if chunk:
                parts.append(chunk)
        return parts
    return [raw]


def parse_gallery_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """Heart-piece pages: one <li class="gallerybox"> per piece."""
    # Only the "Locations" gallery holds the pieces. Later sections on some
    # pages (Skyward Sword's "Location Maps") are galleries of map shots that
    # reuse the heart image naming (e.g. Ss_heart_24b), so parsing the whole
    # document would collide piece ids with those map boxes. Every heart-piece
    # page opens its piece gallery under an h2 starting with "Locations".
    loc = None
    for m in re.finditer(r'<h2[^>]*>(.*?)</h2>', raw, re.S):
        if strip_tags(m.group(1)).startswith("Locations"):
            loc = m
            break
    if loc is None:
        sys.exit(f"{cfg['id']}: no 'Locations' section found — is this the right saved page?")
    nxt = re.search(r'<h2[^>]*>', raw[loc.end():])
    section = raw[loc.start():loc.end() + (nxt.start() if nxt else len(raw))]

    boxes = re.findall(r'<li class="gallerybox".*?</li>', section, re.S)
    if not boxes:
        sys.exit(f"{cfg['id']}: no gallery boxes found — is this the right saved page?")

    pieces = []
    skip_markers = cfg.get("skip_boxes") or []
    for box in boxes:
        # The box's single thumbnail image, e.g. 500px-Alttp_heart_07_VOj4.png
        # or the bare /wiki/images/.../Mc_heart_01.png the Minish Cap page
        # links — resolve it inside the saved _files dir. The caption, not
        # the file name, is what identifies the piece: The Minish Cap page
        # stores piece #19 as Minishcap_heartpiece.png, breaking the
        # heart-NN naming every other page follows.
        img_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"', box, re.I)
        gt_m = re.search(r'<div class="gallerytext".*?>(.*)</div></div></li>', box, re.S)
        if not img_m or not gt_m:
            continue

        src_name = img_m.group(1)
        text = strip_tags(gt_m.group(1))

        # Boxes the config lists in "skip_boxes" (one-off gallery entries
        # that are not pieces) drop out quietly instead of warning.
        if any(marker in text for marker in skip_markers):
            continue

        src_img = files_dir / src_name
        if not src_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally: {src_name}", file=sys.stderr)
            continue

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
        size = image_size(dest_img)

        world_map = cfg["world"]
        if world_map and piece_num not in world_map:
            sys.exit(f"{cfg['id']}: piece #{piece_num} has no world classification — "
                     f"update the 'world' map for this game")
        conditions = parse_conditions(conditions_raw)
        pieces.append({
            "id": piece_num,
            "image": f"assets/hearts/{cfg['id']}/heart-{piece_num:02d}{ext}",
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": location,
            "locationUrl": location_url,
            "conditions": conditions,
            # The wiki writes "None" for pieces with no requirement; the UI
            # reads an empty conditionText as "no conditions", so drop the
            # placeholder instead of printing it on cards and in the lightbox.
            "conditionText": "" if conditions_raw.strip().lower() in ("none", "")
                             else conditions_raw,
            "world": world_map.get(piece_num) if world_map else None,
            "category": None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    return pieces


def parse_poe_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """Twilight Princess Poe Souls page: one <li class="gallerybox"> per Imp
    Poe soul under the "Poe Soul Locations" gallery, captioned "Location: ...
    Conditions: ... Poe Soul #N: ...".

    Like the heart-piece parser, only the piece gallery counts: the page's
    later "Location Maps" section is a gallery of map thumbnails captioned
    "Poe Soul #N" that reuse the soul numbering, so boxes outside the
    "Poe Soul Locations" section are sliced away before parsing. Several
    souls share one screenshot (e.g. PoeSoul3.jpg covers #3–5); each piece
    still gets its own copy under the collection's hearts dir."""
    loc = None
    for m in re.finditer(r'<h2[^>]*>(.*?)</h2>', raw, re.S):
        if strip_tags(m.group(1)).startswith("Poe Soul Locations"):
            loc = m
            break
    if loc is None:
        sys.exit(f"{cfg['id']}: no 'Poe Soul Locations' section found — "
                 f"is this the right saved page?")
    nxt = re.search(r'<h2[^>]*>', raw[loc.end():])
    section = raw[loc.start():loc.end() + (nxt.start() if nxt else len(raw))]

    boxes = re.findall(r'<li class="gallerybox".*?</li>', section, re.S)
    if not boxes:
        sys.exit(f"{cfg['id']}: no gallery boxes found — is this the right saved page?")

    pieces = []
    seen_nums: set[int] = set()
    for box in boxes:
        # The box's thumbnail image, e.g. 400px-PoeSoul1.jpg — resolve it
        # inside the saved _files dir. The caption, not the file name, is
        # what identifies the piece: shared screenshots (PoeSoul2728.jpg
        # for #27 and #28) break one-file-per-piece.
        img_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"', box, re.I)
        gt_m = re.search(r'<div class="gallerytext".*?>(.*)</div></div></li>', box, re.S)
        if not img_m or not gt_m:
            continue

        src_name = img_m.group(1)
        text = strip_tags(gt_m.group(1))

        src_img = files_dir / src_name
        if not src_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally: {src_name}",
                  file=sys.stderr)
            continue

        m = re.match(
            r"Location:\s*(.*?)\s*Conditions:\s*(.*?)\s*Poe Soul #(\d+):\s*(.*)$",
            text,
        )
        if not m:
            print(f"WARN: {cfg['id']}: could not parse box for image {src_name}",
                  file=sys.stderr)
            continue

        location, conditions_raw, piece_num, description = m.groups()
        piece_num = int(piece_num)
        if piece_num in seen_nums:
            sys.exit(f"{cfg['id']}: duplicate Poe Soul #{piece_num} — "
                     f"fix the saved page")
        seen_nums.add(piece_num)

        # Location link: first anchor inside the Location paragraph. The Poe
        # page stores relative /wiki/... hrefs, so absolutize them the way
        # the A Link Between Worlds parser does.
        loc_p = re.search(r"<b>Location</b>:\s*(.*?)</p>", box, re.S)
        location_url = None
        if loc_p:
            a = re.search(r'<a[^>]+href="([^"]+)"', loc_p.group(1))
            if a:
                location_url = absolute_wiki_url(a.group(1))

        ext = src_img.suffix.lower()
        dest_img = hearts_dir / f"poe-{piece_num:02d}{ext}"
        shutil.copyfile(src_img, dest_img)
        size = image_size(dest_img)

        conditions = parse_conditions(conditions_raw)
        pieces.append({
            "id": piece_num,
            "image": f"assets/hearts/{cfg['id']}/poe-{piece_num:02d}{ext}",
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": location,
            "locationUrl": location_url,
            "conditions": conditions,
            # The wiki writes "None" for souls with no requirement; the UI
            # reads an empty conditionText as "no conditions", so drop the
            # placeholder instead of printing it on cards and in the lightbox.
            "conditionText": "" if conditions_raw.strip().lower() in ("none", "")
                             else conditions_raw,
            # Twilight Princess has no world split.
            "world": None,
            "category": None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    return pieces


def parse_section_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """Upgrades-style pages: h2/h3 headings introduce each upgrade, followed
    by a sprite <figure> and description paragraphs."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    # Headings may carry extra anchor spans before the mw-headline span
    # (e.g. "Fighter's Sword"), so allow anything between <hN> and the span.
    head_re = re.compile(
        r'<h([23])>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)">([\s\S]*?)</span>')
    heads = []
    for m in head_re.finditer(body):
        heads.append({
            "level": int(m.group(1)),
            "anchor": m.group(2),
            "title": strip_tags(m.group(3)),
            "pos": m.start(),
            "end": m.end(),
        })
    if not heads:
        sys.exit(f"{cfg['id']}: no section headings found — parser needs updating?")

    # Items: every h3 belongs to the preceding h2 category; an h2 with no h3
    # children is itself a standalone item.
    items = []
    current_h2 = None
    for i, h in enumerate(heads):
        if h["level"] == 2:
            current_h2 = h["title"]
            h["has_children"] = i + 1 < len(heads) and heads[i + 1]["level"] == 3
        else:
            items.append({"name": h["title"], "anchor": h["anchor"],
                          "category": current_h2, "pos": h["pos"], "end": h["end"]})
    for h in heads:
        if h["level"] == 2 and not h["has_children"]:
            items.append({"name": h["title"], "anchor": h["anchor"],
                          "category": None, "pos": h["pos"], "end": h["end"]})

    # Keep the page's own order (standalone h2s like "Bombs" sit between the
    # grouped sections, so sort by position rather than collection order).
    items.sort(key=lambda it: it["pos"])

    starts = [h["pos"] for h in heads]
    found = []
    seen_slugs: set[str] = set()
    for it in items:
        after = [p for p in starts if p > it["end"]]
        chunk = body[it["end"]:after[0] if after else len(body)]

        img_m = re.search(r'<img[^>]+src="([^"]+)"', chunk)
        src_name = unquote(img_m.group(1)).split("/")[-1] if img_m else None
        src_img = files_dir / src_name if src_name else None
        if src_img is None or not src_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally for {it['name']!r}",
                  file=sys.stderr)
            continue

        paras = re.findall(r"<p>([\s\S]*?)</p>", chunk)
        description = " ".join(strip_tags(p) for p in paras)
        if not description:
            print(f"WARN: {cfg['id']}: no description for {it['name']!r}",
                  file=sys.stderr)
            continue

        slug = re.sub(r"[^a-z0-9]+", "-", it["name"].lower()).strip("-")
        if not slug or slug in seen_slugs:
            sys.exit(f"{cfg['id']}: cannot build a unique image slug for {it['name']!r}")
        seen_slugs.add(slug)

        ext = src_img.suffix.lower()
        dest_img = hearts_dir / f"{slug}{ext}"
        shutil.copyfile(src_img, dest_img)
        found.append({
            "name": it["name"],
            "category": it["category"],
            "image": f"assets/hearts/{cfg['id']}/{slug}{ext}",
            "size": image_size(dest_img),
            "locationUrl": cfg["source"] + "#" + quote(it["anchor"]),
            "description": description,
        })

    if not found:
        sys.exit(f"{cfg['id']}: extracted 0 upgrades — parser needs updating?")

    return [
        {
            "id": n,
            "image": f["image"],
            "imageWidth": f["size"][0] if f["size"] else None,
            "imageHeight": f["size"][1] if f["size"] else None,
            "location": cfg.get("rename", {}).get(f["name"], f["name"]),
            "locationUrl": f["locationUrl"],
            "conditions": [],
            "conditionText": "",
            "world": None,
            "category": cfg.get("category_overrides", {}).get(f["category"], f["category"]),
            "description": f["description"],
            "sprite": True,
            "pixelated": bool(cfg.get("pixel_art", False)),
        }
        for n, f in enumerate(found, start=1)
    ]


def parse_items_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path,
                       sync_pieces: list[dict]) -> list[dict]:
    """Items-page style collections: h2 sections introduce groups of items and
    each h3 item is followed by a sprite <figure> and description paragraphs
    (same shape as the Upgrades page).

    Which items are kept comes from the config: cfg["tracked_sections"] maps
    each tracked h2 section to the exact h3 headings to keep within it (a
    plain cfg["sections"] list instead keeps every h3 under the named
    sections). Every tracked heading must produce a piece — a tracked item
    whose image is missing fails extraction loudly rather than silently
    shrinking the collection. A missing description only fails the same way
    unless cfg["optional_descriptions"] is set (the A Link Between Worlds
    Items page documents just three of its twelve tracked items); those
    items still count, they simply carry no description prose.

    Items that also exist on the paired collection's page are matched by name
    (exact, or through cfg["sync_aliases"] for singular/plural variants). A
    matched item reuses the paired piece's already-extracted sprite instead of
    copying a second copy of the image, and gains a "sync" reference so the
    app can keep the two collections' progress in step.

    cfg["untracked"] names tracked items that stay in the id sequence but are
    never emitted: dropping a tracked item outright would shift every id after
    it and remap saved progress onto the wrong piece, so a removed item keeps
    its slot and simply produces no card.

    cfg["art_overrides"] maps item headings to a loose artwork file in
    source/ that replaces the page's figure — for items whose wiki icon is
    too small next to the collection's larger renders.

    cfg["extra_pieces"] appends cards for items the saved page doesn't carry
    (the Wind Waker's four Great Sea bottles come from the wiki's Bottles
    article); they take the ids right after the tracked ones — untracked
    drops keep their numbers, so saved progress stays put — and share the
    render named by cfg["extra_art"], copied once under cfg["extra_image"]
    and tagged with cfg["extra_category"]."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    # Headings may carry extra anchor spans before the mw-headline span
    # (e.g. "Fighter's Sword"), so allow anything between <hN> and the span.
    head_re = re.compile(
        r'<h([23])>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)">([\s\S]*?)</span>')
    heads = []
    for m in head_re.finditer(body):
        heads.append({
            "level": int(m.group(1)),
            "anchor": m.group(2),
            "title": strip_tags(m.group(3)),
            "pos": m.start(),
            "end": m.end(),
        })
    if not heads:
        sys.exit(f"{cfg['id']}: no section headings found — parser needs updating?")

    tracked = cfg.get("tracked_sections")
    seen_sections = {h["title"] for h in heads if h["level"] == 2}
    if tracked:
        # Explicit heading allowlist: validate that every tracked section and
        # heading actually exists on the page before extracting anything.
        missing_sections = [s for s in tracked if s not in seen_sections]
        if missing_sections:
            sys.exit(f"{cfg['id']}: page is missing tracked section(s): "
                     f"{', '.join(missing_sections)}")
        page_items = {h["title"] for h in heads if h["level"] == 3}
        missing_items = [n for names in tracked.values() for n in names
                         if n not in page_items]
        if missing_items:
            sys.exit(f"{cfg['id']}: page is missing tracked item(s): "
                     f"{', '.join(missing_items)}")
    else:
        tracked = {s: None for s in cfg["sections"]}
        missing = [s for s in tracked if s not in seen_sections]
        if missing:
            sys.exit(f"{cfg['id']}: page is missing tracked section(s): {', '.join(missing)}")

    # Items: every tracked h3 under a tracked h2; the h2s themselves are
    # never items. A section tracked with a heading list skips headings
    # outside the list.
    items = []
    current = None
    for h in heads:
        if h["level"] == 2:
            current = h["title"] if h["title"] in tracked else None
        elif current and (tracked[current] is None or h["title"] in tracked[current]):
            items.append({"name": h["title"], "anchor": h["anchor"],
                          "category": current, "pos": h["pos"], "end": h["end"]})
    if not items:
        sys.exit(f"{cfg['id']}: no items found under {sorted(tracked)} — "
                 f"parser needs updating?")

    starts = [h["pos"] for h in heads]
    aliases = cfg.get("sync_aliases", {})
    rename = cfg.get("rename", {})
    untracked = set(cfg.get("untracked", []))
    found = []
    produced: set[tuple[str, str]] = set()
    seen_slugs: set[str] = set()
    next_id = 1
    for it in items:
        if it["name"] in untracked:
            # Counted for the id sequence, never emitted: the slot keeps the
            # ids of every later item exactly where saved progress expects.
            next_id += 1
            continue
        after = [p for p in starts if p > it["end"]]
        chunk = body[it["end"]:after[0] if after else len(body)]

        # Pick the item's artwork. The first figure image is normally the item
        # icon, but some items list an older-version render first and the
        # Switch 2 icon second (Din's Fire, Mirror Shield, ...), and the
        # instruction blocks carry control-button sprites. Skip the button
        # sprites and prefer the Switch 2 icon when one is present.
        candidates = []
        for im in re.finditer(r'<img[^>]+src="([^"]+)"', chunk):
            src_name = unquote(im.group(1)).split("/")[-1]
            if src_name.startswith("OOT_text_button"):
                continue
            candidates.append(src_name)
        ns2 = [n for n in candidates if "OOTNS2" in n]
        src_name = ns2[0] if ns2 else (candidates[0] if candidates else None)
        # cfg["art_overrides"] swaps an item's artwork for a loose file in
        # source/: the wiki's Bow of Light icon is a 32px thumbnail while the
        # rest of the list carries ~800px renders, so a larger render of the
        # same art sits loose in source/ and overrides the page's figure.
        override = cfg.get("art_overrides", {}).get(it["name"])
        src_img = SRC / override if override else (files_dir / src_name if src_name else None)
        if src_img is None or not src_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally for {it['name']!r}",
                  file=sys.stderr)
            continue

        paras = re.findall(r"<p>([\s\S]*?)</p>", chunk)
        description = " ".join(strip_tags(p) for p in paras)
        if not description and not cfg.get("optional_descriptions"):
            print(f"WARN: {cfg['id']}: no description for {it['name']!r}",
                  file=sys.stderr)
            continue

        # Pair with the same item on the sync collection's page, if present.
        # Matching uses the wiki heading (the sync collection's names come
        # from the same wiki), while the display name may be renamed.
        name = it["name"]
        if name in aliases:
            partner = next((p for p in sync_pieces if p["location"] == aliases[name]), None)
            if partner is None:
                sys.exit(f"{cfg['id']}: alias {name!r} -> {aliases[name]!r} matches "
                         f"nothing in {cfg['sync_collection']!r} — fix the aliases")
        else:
            partner = next((p for p in sync_pieces if p["location"] == name), None)

        display = rename.get(name, name)
        produced.add((it["category"], name))
        if partner:
            # Overlapping item: reuse the existing sprite asset rather than
            # saving a second copy of the same picture.
            image = partner["image"]
            width = partner["imageWidth"]
            height = partner["imageHeight"]
        else:
            slug = re.sub(r"[^a-z0-9]+", "-", display.lower()).strip("-")
            if not slug or slug in seen_slugs:
                sys.exit(f"{cfg['id']}: cannot build a unique image slug for {display!r}")
            seen_slugs.add(slug)
            ext = src_img.suffix.lower()
            dest_img = hearts_dir / f"{slug}{ext}"
            shutil.copyfile(src_img, dest_img)
            size = image_size(dest_img)
            image = f"assets/hearts/{cfg['id']}/{slug}{ext}"
            width = size[0] if size else None
            height = size[1] if size else None

        piece = {
            "id": next_id,
            "image": image,
            "imageWidth": width,
            "imageHeight": height,
            "location": display,
            "locationUrl": cfg["source"] + "#" + quote(it["anchor"]),
            "conditions": [],
            "conditionText": "",
            "world": None,
            "category": cfg.get("category_overrides", {}).get(it["category"], it["category"]),
            "description": description,
            "sprite": True,
            "pixelated": bool(cfg.get("pixel_art", False)),
        }
        if partner:
            piece["sync"] = {"collection": cfg["sync_collection"], "id": partner["id"]}
        next_id += 1
        found.append(piece)

    # Every tracked heading must have produced a piece; a skipped one means a
    # broken image or description on the saved page. Untracked names are
    # excluded — they keep their id slot but never become cards.
    if cfg.get("tracked_sections"):
        wanted = {(section, name) for section, names in cfg["tracked_sections"].items()
                  for name in names if name not in untracked}
        missed = sorted(wanted - produced)
        if missed:
            sys.exit(f"{cfg['id']}: tracked item(s) produced no piece "
                     f"(missing image or description): "
                     f"{', '.join(f'{cat}/{name}' for cat, name in missed)}")

    # Config-defined extra pieces: cards for items the saved page doesn't
    # carry. They append after every tracked id slot and share one render.
    if cfg.get("extra_pieces"):
        art_src = SRC / cfg["extra_art"]
        if not art_src.exists():
            sys.exit(f"{cfg['id']}: extra artwork missing in source/: {cfg['extra_art']}")
        dest_img = hearts_dir / cfg["extra_image"]
        shutil.copyfile(art_src, dest_img)
        size = image_size(dest_img)
        image = f"assets/hearts/{cfg['id']}/{cfg['extra_image']}"
        for extra in cfg["extra_pieces"]:
            found.append({
                "id": next_id,
                "image": image,
                "imageWidth": size[0] if size else None,
                "imageHeight": size[1] if size else None,
                "location": extra["name"],
                "locationUrl": extra["url"],
                "conditions": [],
                "conditionText": "",
                "world": None,
                "category": cfg.get("extra_category"),
                "description": extra["description"],
                "sprite": True,
                "pixelated": bool(cfg.get("pixel_art", False)),
            })
            next_id += 1

    return found


def parse_tww_charts_pieces(cfg: dict, raw: str, files_dir: Path,
                            hearts_dir: Path) -> list[dict]:
    """The Wind Waker Treasure Charts table: one wikitable row per chart —
    Chart Number, Location, Location Details, Treasure Location and Treasure.
    The five charts the HD release swapped in for Triforce Charts carry an
    "(HD-only)" marker in their number cell, which the card repeats as a
    condition note.

    Every chart shares the wiki's single rolled-chart render, copied from
    source/ once the way the defined collections' shared art is; the table's
    16px rupee and heart icons are display noise, so the treasure rides in
    the description instead."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    table_m = re.search(r'<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>[\s\S]*?</table>', body)
    if table_m is None:
        sys.exit(f"{cfg['id']}: no wikitable found — is this the right saved page?")

    art_src = SRC / cfg["art"]
    if not art_src.exists():
        sys.exit(f"{cfg['id']}: shared chart artwork missing in source/: {cfg['art']}")
    dest_img = hearts_dir / "treasure-chart.png"
    shutil.copyfile(art_src, dest_img)
    size = image_size(dest_img)
    image = f"assets/hearts/{cfg['id']}/treasure-chart.png"

    pieces = []
    seen = set()
    for row in re.findall(r"<tr[^>]*>([\s\S]*?)</tr>", table_m.group(0)):
        cells = re.findall(r"<td[^>]*>([\s\S]*?)</td>", row)
        if len(cells) < 5:
            continue  # the header row carries <th> cells, not <td>
        first = strip_tags(cells[0])
        num_m = re.match(r"(\d+)", first)
        if num_m is None:
            continue  # not a numbered chart row
        num = int(num_m.group(1))
        if num in seen:
            sys.exit(f"{cfg['id']}: chart #{num} appears twice — fix the parser")
        seen.add(num)

        location = strip_tags(cells[1])
        details = strip_tags(cells[2])
        treasure_at = strip_tags(cells[3])
        treasure = strip_tags(cells[4])
        # The wiki draws rupee amounts as a 16px rupee icon plus the number,
        # so the currency word never reaches the text; put it back.
        if "Rupee icon" in cells[4] and re.search(r"\d", treasure):
            treasure = f"{treasure} Rupees"
        for column, value in (("Location", location), ("Location Details", details),
                              ("Treasure Location", treasure_at), ("Treasure", treasure)):
            if not value:
                sys.exit(f"{cfg['id']}: chart #{num} has an empty {column!r} cell — "
                         f"fix the parser")
        # The card's location link points at the place the chart is found.
        location_url = None
        a = re.search(r'<a[^>]+href="([^"]+)"', cells[1])
        if a:
            location_url = absolute_wiki_url(a.group(1))

        pieces.append({
            "id": num,
            "image": image,
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": location,
            "locationUrl": location_url,
            "conditions": [],
            "conditionText": "HD only" if "HD" in first else "",
            "world": None,
            "category": None,
            "description": f"{details} Treasure: {treasure} at {treasure_at}.",
            "sprite": True,
            "pixelated": False,
        })

    if sorted(seen) != list(range(1, 47)):
        sys.exit(f"{cfg['id']}: expected charts 1-46, found {sorted(seen)}")
    return pieces


def parse_albw_hp_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """A Link Between Worlds heart-piece table: one wikitable row per piece —
    Number, Location (with its wiki link), Requirements (possibly several,
    <br />-separated), Details prose, and a Screenshots cell whose first shot
    stands in for the piece; later rows carry extra angles of the same spot
    that the card does not need."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    table = re.search(r'<table class="wikitable"[\s\S]*?</table>', body)
    if table is None:
        sys.exit(f"{cfg['id']}: no wikitable found — is this the right saved page?")
    rows = re.findall(r'<tr[^>]*>[\s\S]*?</tr>', table.group(0))

    pieces = []
    for row in rows:
        cells = re.findall(r'<td[^>]*>([\s\S]*?)</td>', row)
        if len(cells) < 5:
            continue  # the header row carries <th> cells, not <td>
        num = int(strip_tags(cells[0]))
        location = strip_tags(cells[1])

        # Location link: the anchor in the Location cell. Redlinked places
        # (Fortune's Choice, Lorule Field) carry edit hrefs that clean_url
        # drops, so those pieces simply have no link.
        location_url = None
        a = re.search(r'<a[^>]+href="([^"]+)"', cells[1])
        if a:
            location_url = absolute_wiki_url(a.group(1))

        # Requirements: one or more <br />-separated items; the wiki writes
        # "None" for pieces with no requirement.
        conditions: list[str] = []
        for part in re.split(r"<br\s*/?>", cells[2]):
            conditions.extend(parse_conditions(strip_tags(part)))

        description = strip_tags(cells[3])

        # The card carries the row's first screenshot.
        img_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"', cells[4], re.I)
        if img_m is None:
            sys.exit(f"{cfg['id']}: heart piece #{num} has no screenshot in its row")
        src_img = files_dir / img_m.group(1)
        if not src_img.exists():
            sys.exit(f"{cfg['id']}: heart piece #{num} screenshot not saved locally: "
                     f"{img_m.group(1)}")

        world_map = cfg["world"]
        if num not in world_map:
            sys.exit(f"{cfg['id']}: piece #{num} has no world classification — "
                     f"update the 'world' map for this game")

        ext = src_img.suffix.lower()
        dest_img = hearts_dir / f"heart-{num:02d}{ext}"
        shutil.copyfile(src_img, dest_img)
        size = image_size(dest_img)

        pieces.append({
            "id": num,
            "image": f"assets/hearts/{cfg['id']}/heart-{num:02d}{ext}",
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": location,
            "locationUrl": location_url,
            "conditions": conditions,
            # The UI reads an empty conditionText as "no conditions".
            "conditionText": ", ".join(conditions),
            "world": world_map[num],
            "category": None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    nums = [p["id"] for p in pieces]
    if nums != list(range(1, len(nums) + 1)):
        sys.exit(f"{cfg['id']}: heart-piece rows are not numbered 1..{len(nums)} "
                 f"continuously — check the saved page")
    return pieces


def parse_albw_maiamai_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """A Link Between Worlds Maiamai page: the 100 Maiamai sit in per-area
    galleries under two h2 sections — "Hyrule Maiamai" and "Lorule Maiamai" —
    each area introduced by an h3 with one map image before its gallery, and
    every gallery box captioned "Requirements: <item>. <prose>". The area map
    and the shot are composited into a single side-by-side image, the same
    rule the Gold Skulltulas follow."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    # The two world sections and their h2 anchors. Every Maiamai gallery must
    # sit under one of them; the Mother Maiamai intro section carries none.
    world_anchors = {"Hyrule_Maiamai": "hyrule", "Lorule_Maiamai": "lorule"}

    heads = []
    for m in re.finditer(
            r'<h([23])[^>]*>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)">([\s\S]*?)</span>',
            body):
        heads.append({"level": int(m.group(1)), "anchor": m.group(2),
                      "title": strip_tags(m.group(3)), "pos": m.start(), "end": m.end()})
    if not heads:
        sys.exit(f"{cfg['id']}: no section headings found — parser needs updating?")

    pieces = []
    n = 0
    for gal in re.finditer(r'<ul class="gallery[^"]*"[\s\S]*?</ul>', body):
        # The h3 area this gallery belongs to, and the world h2 above it.
        area = None
        world = None
        for h in heads:
            if h["pos"] >= gal.start():
                break
            if h["level"] == 2:
                world = world_anchors.get(h["anchor"])
            elif h["level"] == 3:
                area = h
        if area is None or world is None:
            continue  # a gallery outside the two Maiamai sections

        # The area's map: the first image between the h3 and the gallery.
        map_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"',
                          body[area["end"]:gal.start()], re.I)
        if map_m is None:
            sys.exit(f"{cfg['id']}: Maiamai area {area['title']!r} has no map image")
        map_img = files_dir / map_m.group(1)
        if not map_img.exists():
            sys.exit(f"{cfg['id']}: area map not saved locally: {map_m.group(1)}")

        for box in re.findall(r'<li class="gallerybox"[\s\S]*?</li>', gal.group(0)):
            img_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"', box, re.I)
            gt_m = re.search(r'<div class="gallerytext">([\s\S]*?)</div>', box)
            if img_m is None or gt_m is None:
                sys.exit(f"{cfg['id']}: a Maiamai gallery box in {area['title']!r} "
                         f"is missing its image or caption")
            shot_img = files_dir / img_m.group(1)
            if not shot_img.exists():
                sys.exit(f"{cfg['id']}: Maiamai shot not saved locally: {img_m.group(1)}")

            text = strip_tags(gt_m.group(1))
            cap = re.match(r"^Requirements:\s*(.+?)\.\s", text)
            if cap is None:
                sys.exit(f"{cfg['id']}: Maiamai #{n + 1} caption does not start with "
                         f"'Requirements: ...': {text[:80]!r}")
            requirement = cap.group(1)
            description = text[cap.end():]

            n += 1
            if n not in cfg["world"]:
                sys.exit(f"{cfg['id']}: the 'world' map covers Maiamai 1.."
                         f"{max(cfg['world'])}, but the page has at least {n}")
            if cfg["world"][n] != world:
                sys.exit(f"{cfg['id']}: Maiamai #{n} sits under the {world} section but "
                         f"the 'world' map says {cfg['world'][n]!r} — fix the map")

            dest_img = hearts_dir / f"maimai-{n:03d}.png"
            compose_pair(map_img, shot_img, dest_img)
            size = image_size(dest_img)

            if requirement.strip().lower() == "none":
                conditions: list[str] = []
                condition_text = ""
            else:
                # Comma-joined requirements split into one condition each;
                # "Hammer or Titan's Mitt" has no comma and stays whole.
                conditions = [p for part in requirement.split(", ")
                              for p in parse_conditions(part)]
                condition_text = requirement

            pieces.append({
                "id": n,
                "image": f"assets/hearts/{cfg['id']}/maimai-{n:03d}.png",
                "imageWidth": size[0] if size else None,
                "imageHeight": size[1] if size else None,
                "location": area["title"],
                "locationUrl": cfg["source"] + "#" + quote(area["anchor"]),
                "conditions": conditions,
                "conditionText": condition_text,
                "world": world,
                "category": None,
                "description": description,
            })

    if len(pieces) != len(cfg["world"]):
        sys.exit(f"{cfg['id']}: extracted {len(pieces)} Maiamai, expected "
                 f"{len(cfg['world'])} — check the saved page")
    return pieces


def parse_albw_upgrade_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """A Link Between Worlds Upgrades table: one wikitable row per upgrade —
    Item, Location, Requirement* (footnoted), Procurement, Upgrade effect,
    and the Original/Upgraded artwork pair. The Upgraded cell is the piece's
    art; the Great Spin Attack row carries the wiki's No_Image placeholder in
    both art cells and falls back to the configured emblem instead."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    table = re.search(r'<table class="wikitable"[\s\S]*?</table>', body)
    if table is None:
        sys.exit(f"{cfg['id']}: no wikitable found — is this the right saved page?")
    rows = re.findall(r'<tr[^>]*>[\s\S]*?</tr>', table.group(0))

    fallback = cfg.get("image_fallback")
    if fallback and not (WEB / fallback).exists():
        sys.exit(f"{cfg['id']}: image fallback missing on disk: {fallback}")

    pieces = []
    seen_slugs: set[str] = set()
    n = 0
    for row in rows:
        cells = re.findall(r'<td[^>]*>([\s\S]*?)</td>', row)
        if len(cells) < 7:
            continue  # the header row carries <th> cells, not <td>
        name = strip_tags(cells[0])

        # Requirement footnote: "10 Maiamais*" points at the page's note about
        # returning Maiamai in batches of ten; the asterisk adds nothing on a
        # card, so it is trimmed.
        requirement = strip_tags(cells[2]).rstrip("*").strip()
        conditions = parse_conditions(requirement)

        # Procurement and the upgrade effect read as one description.
        proc = strip_tags(cells[3])
        effect = strip_tags(cells[4])
        if proc and effect:
            joiner = "" if proc.endswith((".", "!", "?")) else "."
            description = f"{proc}{joiner} {effect}"
        else:
            description = proc or effect

        # The Upgraded cell holds the piece's artwork; the wiki's No_Image
        # placeholder (or a missing cell) falls back to the configured emblem.
        art_m = re.search(r'<img[^>]+src="[^"]*?/([^"/]+\.(?:png|jpe?g))"', cells[6], re.I)
        if art_m is None or art_m.group(1) == "No_Image.png":
            if not fallback:
                sys.exit(f"{cfg['id']}: upgrade {name!r} has no artwork and no "
                         f"image_fallback is configured")
            image = fallback
            size = image_size(WEB / fallback)
        else:
            src_img = files_dir / art_m.group(1)
            if not src_img.exists():
                sys.exit(f"{cfg['id']}: upgrade {name!r} artwork not saved locally: "
                         f"{art_m.group(1)}")
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
            if not slug or slug in seen_slugs:
                sys.exit(f"{cfg['id']}: cannot build a unique image slug for {name!r}")
            seen_slugs.add(slug)
            ext = src_img.suffix.lower()
            dest_img = hearts_dir / f"{slug}{ext}"
            shutil.copyfile(src_img, dest_img)
            # The sword-level and "nice weapon" renders ship on a flat white
            # backdrop; drop it so the art floats on the card instead of
            # sitting in a white box. JPEG renders come back re-encoded as
            # PNG (JPEG has no alpha channel), so the reference follows the
            # returned name.
            dest_img = white_to_transparent(dest_img)
            size = image_size(dest_img)
            image = f"assets/hearts/{cfg['id']}/{dest_img.name}"

        # Link to the upgrade's own wiki article; the table rows carry no
        # anchors of their own.
        item_url = None
        a = re.search(r'<a[^>]+href="([^"]+)"', cells[0])
        if a:
            item_url = absolute_wiki_url(a.group(1))
        if item_url is None:
            item_url = cfg["source"]

        n += 1
        pieces.append({
            "id": n,
            "image": image,
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": name,
            "locationUrl": item_url,
            "conditions": conditions,
            "conditionText": "" if requirement.strip().lower() in ("none", "")
                              else requirement,
            "world": None,
            "category": None,
            "description": description,
            # Upgrade artwork centres in the card and modal like the other
            # upgrade lists'; the ALBW renders are smooth, not pixel art.
            "sprite": True,
            "pixelated": bool(cfg.get("pixel_art", False)),
        })

    if not pieces:
        sys.exit(f"{cfg['id']}: extracted 0 upgrades — parser needs updating?")
    return pieces


def parse_bottles_pieces(cfg: dict, bottles_cfg: dict, files_dir: Path,
                         hearts_dir: Path, start_id: int) -> list[dict]:
    """Bottle pieces appended to an items collection from a second wiki page.

    Two page layouts, chosen by bottles_cfg["layout"] (default "headings"):

    - "headings" (the OoT Switch 2 bottles): the Items page's bottle section
      lists what bottles can hold and predates the remake's fifth bottle, so
      the five bottles are sourced from the wiki's dedicated Ocarina of Time
      Bottles page instead: each entry in bottles_cfg["pieces"] names the page
      section that describes one acquisition (its prose becomes the
      description), the display name the tracker shows (named by where the
      bottle is acquired), and the artwork filename on the Items page. The
      artwork shows the bottle's content at acquisition — filled bottles carry
      their contents' Switch 2 icons, the rest use the empty-bottle icon —
      because the Bottles page itself carries only screenshots and maps, while
      the bottle icons live with the Items page's other icons.

    - "gallery" (the Minish Cap bottles): the Bottles page is a gallery with
      one box per bottle, each pairing a location screenshot with its
      "Location" and "Required Items" lines and the acquisition prose. Each
      entry names the screenshot artwork (saved on the Bottles page itself),
      the Location line the box describes — validated against the page, so a
      reordered or edited page can't silently mislabel a bottle — and the
      display name the tracker shows (named by where the bottle is found).
      The description carries the page's "Required Items" line plus the
      walkthrough prose. The page only carries screenshots, so when the
      config names a sprite_art (the Items page's bottle icon), the cards
      show that shared sprite and the screenshots move to the lightbox as
      locationImage."""
    html_files = sorted(SRC.glob(bottles_cfg["html_glob"]))
    if len(html_files) != 1:
        sys.exit(f"{cfg['id']}: expected 1 html file matching "
                 f"{bottles_cfg['html_glob']!r}, found {len(html_files)}")
    bottles_html = html_files[0]
    raw = bottles_html.read_text(encoding="utf-8")

    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: bottles page has no parser-output div — "
                 f"is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    layout = bottles_cfg.get("layout", "headings")
    if layout == "gallery":
        # Each gallery box is one bottle; the box text after the split runs
        # to the next box (or the page end for the last one).
        boxes = body.split('<li class="gallerybox"')[1:]
        if not boxes:
            sys.exit(f"{cfg['id']}: bottles page has no gallery boxes — "
                     f"parser needs updating?")
        bottles_files = bottles_html.with_name(bottles_html.stem + "_files")
        if not bottles_files.is_dir():
            sys.exit(f"{cfg['id']}: missing asset directory {bottles_files.name}")
    elif layout == "headings":
        # h2 and h3 headings both delimit a bottle's section, so the last
        # bottle stops at the page's next h2 rather than running into the
        # footer.
        head_re = re.compile(
            r'<h([23])>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)">([\s\S]*?)</span>')
        heads = [{"title": strip_tags(m.group(3)), "anchor": m.group(2),
                  "pos": m.start(), "end": m.end()} for m in head_re.finditer(body)]
        if not heads:
            sys.exit(f"{cfg['id']}: bottles page has no section headings — "
                     f"parser needs updating?")
    else:
        sys.exit(f"{cfg['id']}: unknown bottles layout {layout!r}")

    # A configured sprite_art (the Items page's bottle icon) becomes the card
    # art for every bottle; the screenshots stay saved under their slug names
    # and move to the lightbox. Saved once, shared by all the pieces.
    sprite_dest = None
    sprite_art_name = bottles_cfg.get("sprite_art")
    if sprite_art_name:
        sprite_src = files_dir / sprite_art_name
        if not sprite_src.exists():
            sys.exit(f"{cfg['id']}: bottle sprite artwork not saved locally: "
                     f"{sprite_art_name}")
        sprite_dest = hearts_dir / "bottle.png"
        shutil.copyfile(sprite_src, sprite_dest)
    sprite_size = image_size(sprite_dest) if sprite_dest else None

    pieces = []
    piece_id = start_id
    for entry in bottles_cfg["pieces"]:
        if layout == "gallery":
            art_name = entry["art"]
            box = next((b for b in boxes if art_name in b), None)
            if box is None:
                sys.exit(f"{cfg['id']}: bottles page gallery has no box for "
                         f"artwork {art_name!r} — fix the bottle config")
            gt = re.search(r'<div class="gallerytext"[^>]*>([\s\S]*?)</div>', box)
            if not gt:
                sys.exit(f"{cfg['id']}: gallery box for {art_name!r} carries "
                         f"no gallerytext — parser needs updating?")
            text = strip_tags(gt.group(1))
            # The box must open with the Location line the config names.
            expected = f"Location: {entry['location']}."
            if not text.startswith(expected):
                sys.exit(f"{cfg['id']}: gallery box for {art_name!r} does not "
                         f"start with {expected!r} — it reads {text[:60]!r}…")
            req_at = text.find("Required Items: ")
            if req_at == -1:
                sys.exit(f"{cfg['id']}: gallery box for {art_name!r} has no "
                         f"'Required Items' line — parser needs updating?")
            description = text[req_at:]
            art = bottles_files / art_name
            if not art.exists():
                sys.exit(f"{cfg['id']}: bottle artwork not saved locally: {art_name}")
            anchor = None
            # Cards carry the shared bottle sprite when one is configured;
            # without one the gallery screenshot itself is the card art.
            sprite, pixelated = (True, True) if sprite_dest else (False, False)
        else:
            heading = entry["heading"]
            idx = next((i for i, h in enumerate(heads) if h["title"] == heading), None)
            if idx is None:
                sys.exit(f"{cfg['id']}: bottles page is missing section {heading!r} — "
                         f"fix the bottle config")
            h = heads[idx]
            after = [x["pos"] for x in heads[idx + 1:]]
            chunk = body[h["end"]:after[0] if after else len(body)]

            description = " ".join(t for t in
                                   (strip_tags(p) for p in re.findall(r"<p>([\s\S]*?)</p>", chunk))
                                   if t)
            if not description:
                sys.exit(f"{cfg['id']}: no description for bottle section {heading!r}")

            art = files_dir / entry["art"]
            if not art.exists():
                sys.exit(f"{cfg['id']}: bottle artwork not saved locally: {entry['art']}")
            anchor = h["anchor"]
            sprite, pixelated = True, False

        slug = re.sub(r"[^a-z0-9]+", "-", entry["name"].lower()).strip("-")
        ext = art.suffix.lower()
        dest_img = hearts_dir / f"{slug}{ext}"
        shutil.copyfile(art, dest_img)
        shot_size = image_size(dest_img)
        # With a sprite configured the card art is the sprite and the
        # screenshot becomes the lightbox locationImage; without one the
        # screenshot stays the card art and there is no locationImage.
        if sprite_dest:
            image_path = f"assets/hearts/{cfg['id']}/{sprite_dest.name}"
            img_size = sprite_size
            loc_image = f"assets/hearts/{cfg['id']}/{slug}{ext}"
        else:
            image_path = f"assets/hearts/{cfg['id']}/{slug}{ext}"
            img_size = shot_size
            loc_image = None

        pieces.append({
            "id": piece_id,
            "image": image_path,
            "imageWidth": img_size[0] if img_size else None,
            "imageHeight": img_size[1] if img_size else None,
            "locationImage": loc_image,
            "locationImageWidth": shot_size[0] if loc_image and shot_size else None,
            "locationImageHeight": shot_size[1] if loc_image and shot_size else None,
            "location": entry["name"],
            # Gallery boxes carry no anchors, so the link lands on the page.
            "locationUrl": bottles_cfg["source"] + ("#" + quote(anchor) if anchor else ""),
            "conditions": [],
            "conditionText": "",
            "world": None,
            "category": "Bottles",
            "description": description,
            "sprite": sprite,
            "pixelated": pixelated,
        })
        piece_id += 1
    return pieces


def parse_defined_pieces(cfg: dict, hearts_dir: Path) -> list[dict]:
    """Collections defined in the GAMES config rather than parsed from a page.

    The original Legend of Zelda's Triforce Shards and Heart Containers have
    no wiki gallery listing them, so their piece data lives directly in the
    config and the artwork sits as a loose file (or files) in source/. A
    collection-level "art" is copied once and shared by every card, the way
    the bottles sprite is; a piece-level "art" overrides it, the way the
    Heart Containers give each card its own in-game shot.

    Each config entry supplies the card location, the full wiki url it links
    to (a dungeon page, or the gallery page plus its section anchor), and the
    card prose; conditions, conditionText and per-piece art are optional and
    default empty / to the collection's art.
    """
    def card_art(name: str) -> tuple[str, tuple]:
        """Copy one artwork file from source/ into the collection's assets."""
        art_src = SRC / name
        if not art_src.exists():
            sys.exit(f"{cfg['id']}: defined-collection artwork missing in "
                     f"source/: {name}")
        dest_img = hearts_dir / name
        shutil.copyfile(art_src, dest_img)
        return f"assets/hearts/{cfg['id']}/{name}", image_size(dest_img)

    copied: dict[str, tuple[str, tuple]] = {}
    pieces = []
    for n, entry in enumerate(cfg["pieces"], 1):
        if not entry.get("description"):
            sys.exit(f"{cfg['id']}: piece #{n} ({entry['location']!r}) has no "
                     f"description — fix the config")
        art_name = entry.get("art") or cfg.get("art")
        if not art_name:
            sys.exit(f"{cfg['id']}: piece #{n} ({entry['location']!r}) carries "
                     f"no artwork — fix the config")
        if art_name not in copied:
            copied[art_name] = card_art(art_name)
        image_path, art_size = copied[art_name]
        pieces.append({
            "id": n,
            "image": image_path,
            "imageWidth": art_size[0] if art_size else None,
            "imageHeight": art_size[1] if art_size else None,
            "location": entry["location"],
            "locationUrl": entry["url"],
            "conditions": entry.get("conditions", []),
            "conditionText": entry.get("conditionText", ""),
            "world": None,
            "category": entry.get("category"),
            "description": entry["description"],
            "sprite": bool(cfg.get("sprite", True)),
            "pixelated": bool(cfg.get("pixelated", False)),
        })
    return pieces


def parse_scroll_pieces(cfg: dict, raw: str, files_dir: Path,
                        hearts_dir: Path) -> list[dict]:
    """Tiger Scrolls page: one h2 section per Blade Brother technique.

    Each section pairs the technique's name with a wikitable carrying its
    Required Items / Get from / Location lines, a banner screenshot of the
    technique, and a one-paragraph explanation. The cards carry committed
    custom per-scroll icons (user-made artwork under each slug's name, not
    wiki-sourced), while the wiki banners move to the lightbox as
    locationImage.
    """
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    head_re = re.compile(
        r'<h2>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)">([\s\S]*?)</span>')
    heads = [{"title": strip_tags(m.group(2)), "anchor": m.group(1),
              "pos": m.start(), "end": m.end()} for m in head_re.finditer(body)]
    if not heads:
        sys.exit(f"{cfg['id']}: no technique headings found — parser needs updating?")

    def row(table: str, label: str) -> str:
        """The text of one wikitable row, past its bold label."""
        head = f"<b>{label}</b>"
        at = table.find(head)
        if at == -1:
            return ""
        end = table.find("</td>", at + len(head))
        return strip_tags(table[at + len(head):end])

    pieces = []
    for i, h in enumerate(heads):
        after = [x["pos"] for x in heads[i + 1:]]
        chunk = body[h["end"]:after[0] if after else len(body)]
        table_m = re.search(r'<table class="wikitable"[\s\S]*?</table>', chunk)
        if not table_m:
            sys.exit(f"{cfg['id']}: section {h['title']!r} has no info table — "
                     f"parser needs updating?")
        table = table_m.group(0)
        art_m = re.search(r'<figure[^>]*>[\s\S]*?<img src="[^"]*/([^"]+)"', table)
        if not art_m:
            sys.exit(f"{cfg['id']}: section {h['title']!r} has no banner artwork")
        art = files_dir / art_m.group(1)
        if not art.exists():
            sys.exit(f"{cfg['id']}: banner artwork not saved locally: {art_m.group(1)}")

        required = row(table, "Required Items:")
        get_from = row(table, "Get from&#160;:")
        location = row(table, "Location&#160;:")
        for label, value in (("Required Items", required), ("Get from", get_from),
                             ("Location", location)):
            if not value:
                sys.exit(f"{cfg['id']}: section {h['title']!r} is missing its "
                         f"{label!r} line — parser needs updating?")

        description = " ".join(t for t in
                               (strip_tags(li) for li in re.findall(r"<li>([\s\S]*?)</li>", chunk))
                               if t)
        if not description:
            sys.exit(f"{cfg['id']}: no description for scroll {h['title']!r}")

        slug = re.sub(r"[^a-z0-9]+", "-", h["title"].lower()).strip("-")
        # The wiki banner becomes the lightbox image under the -banner name;
        # the slug name belongs to the committed custom card icon.
        dest_img = hearts_dir / f"{slug}-banner.png"
        shutil.copyfile(art, dest_img)
        # Drop the wiki's white backdrop so the banner floats on the modal's
        # dark panel instead of sitting in a white box.
        white_to_transparent(dest_img)
        shot_size = image_size(dest_img)
        icon = hearts_dir / f"{slug}.png"
        if not icon.exists():
            sys.exit(f"{cfg['id']}: missing custom scroll icon {slug}.png — "
                     f"the card icons are committed artwork, not wiki-sourced")
        icon_size = image_size(icon)

        pieces.append({
            "id": i + 1,
            "image": f"assets/hearts/{cfg['id']}/{slug}.png",
            "imageWidth": icon_size[0] if icon_size else None,
            "imageHeight": icon_size[1] if icon_size else None,
            "locationImage": f"assets/hearts/{cfg['id']}/{slug}-banner.png",
            "locationImageWidth": shot_size[0] if shot_size else None,
            "locationImageHeight": shot_size[1] if shot_size else None,
            "location": h["title"],
            # Technique anchors on the shared page, like the bottles'.
            "locationUrl": cfg["source"] + "#" + quote(h["anchor"]),
            "conditions": [f"Required Items: {required}",
                           f"Get from: {get_from}",
                           f"Location: {location}"],
            "conditionText": f"Required Items: {required}",
            "world": None,
            "category": None,
            "description": description,
            "sprite": True,
            "pixelated": True,
        })
    return pieces


def compose_pair(map_img: Path, shot_img: Path, dest: Path) -> None:
    """Side-by-side composite in the ALttP style: map on the left, location
    screenshot on the right, on a transparent canvas sized to the shot's
    height. The map is scaled to fit a 300px-wide column and never upscaled;
    the shots are all the same size, so the composite height is uniform."""
    shot = Image.open(shot_img).convert("RGBA")
    mp = Image.open(map_img).convert("RGBA")
    scale = min(300 / mp.width, shot.height / mp.height, 1.0)
    mw, mh = max(1, round(mp.width * scale)), max(1, round(mp.height * scale))
    mp = mp.resize((mw, mh), Image.LANCZOS)
    gap = 8
    canvas = Image.new("RGBA", (mw + gap + shot.width, shot.height), (0, 0, 0, 0))
    canvas.paste(mp, (0, (shot.height - mh) // 2), mp)
    canvas.paste(shot, (mw + gap, 0))
    canvas.save(dest)


def parse_oot_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """OoT (Switch 2) heart-piece page: one h3 "Heart Piece NN: ..." section
    per piece, an instruction <ul>, and a gallery of numbered location shots
    plus a map. The map and the third location shot (falling back to an
    earlier shot when the third is missing, e.g. piece #05) are composited
    into a single side-by-side image, matching the single-image pieces the
    other games ship."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    heads = []
    for m in re.finditer(r"<h3[^>]*>([\s\S]*?)</h3>", body):
        inner = m.group(1)
        title = re.sub(r"\[edit\]\s*$", "", strip_tags(inner)).strip()
        hm = re.match(r"Heart Piece (\d+):\s*(.+)$", title)
        if not hm:
            continue
        am = re.search(r'<span class="mw-headline" id="([^"]+)"', inner)
        heads.append({
            "num": int(hm.group(1)),
            "location": hm.group(2).strip(),
            "anchor": am.group(1) if am else None,
            "pos": m.start(),
            "end": m.end(),
        })
    if not heads:
        sys.exit(f"{cfg['id']}: no heart-piece headings found — parser needs updating?")

    pieces = []
    for i, h in enumerate(heads):
        after = [x["pos"] for x in heads[i + 1:]]
        chunk = body[h["end"]:after[0] if after else len(body)]

        # Instructions: the first plain <ul> after the heading (the gallery
        # <ul> carries a class, so it never matches).
        ul_m = re.search(r"<ul>([\s\S]*?)</ul>", chunk)
        description = ""
        if ul_m:
            items = [strip_tags(li) for li in re.findall(r"<li[^>]*>([\s\S]*?)</li>", ul_m.group(1))]
            description = " ".join(t for t in items if t)

        # Gallery: the numbered location shots plus the map for this piece.
        shots: dict[int, Path] = {}
        map_img = None
        for im in re.finditer(r'<img[^>]+src="([^"]+)"', chunk):
            name = unquote(im.group(1)).split("/")[-1]
            gm = re.search(r"OoTNS2-Heart-Piece-(\d+)-(\d+|Map)", name)
            if not gm or int(gm.group(1)) != h["num"]:
                continue
            path = files_dir / name
            if not path.exists():
                print(f"WARN: {cfg['id']}: image not saved locally: {name}", file=sys.stderr)
                continue
            if gm.group(2) == "Map":
                map_img = path
            else:
                shots[int(gm.group(2))] = path

        # Piece #05 has no third shot; fall back to the last one we have.
        shot_img = shots.get(3) or shots.get(2) or shots.get(1)
        if shot_img is None or map_img is None:
            print(f"WARN: {cfg['id']}: piece #{h['num']:02d} is missing a shot or "
                  f"map — skipped", file=sys.stderr)
            continue

        dest_img = hearts_dir / f"heart-{h['num']:02d}.png"
        compose_pair(map_img, shot_img, dest_img)
        size = image_size(dest_img)
        pieces.append({
            "id": h["num"],
            "image": f"assets/hearts/{cfg['id']}/heart-{h['num']:02d}.png",
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": h["location"],
            "locationUrl": (cfg["source"] + "#" + quote(h["anchor"])) if h["anchor"] else None,
            # The OoT page has no Conditions field; the instruction list is
            # the whole walkthrough for the piece.
            "conditions": [],
            "conditionText": "",
            "world": None,
            "category": None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    if len(pieces) != len(heads):
        print(f"WARN: {cfg['id']}: extracted {len(pieces)} of {len(heads)} headings",
              file=sys.stderr)
    return pieces


def parse_skulltula_pieces(cfg: dict, raw: str, files_dir: Path, hearts_dir: Path) -> list[dict]:
    """OoT (Switch 2) Gold Skulltulas page: one <ul class="gallery"> per
    Gold Skulltula, grouped under per-area h3 sections. Each gallery holds a
    screenshot box (the how-to-find text) and a map box (the "Location: ..."
    caption); the map and the screenshot are composited into a single
    side-by-side image, the same rule the OoT heart pieces follow.

    The piece number comes from the image filenames
    (Gold-Skulltula-OOTNS2-NNN-...), not from the caption: the wiki labels
    Gold Skulltula #47's caption "#46" by mistake, so the filenames are the
    source of truth and caption mismatches only warn."""
    start = raw.find('<div class="mw-content-ltr mw-parser-output"')
    if start == -1:
        sys.exit(f"{cfg['id']}: no parser-output div found — is this the right saved page?")
    catlinks = raw.find('<div id="catlinks"', start)
    body = raw[start:catlinks] if catlinks != -1 else raw[start:]

    # Area headings in document order; each gallery belongs to the h3 section
    # it sits under, and the heading anchor backs the piece's location link.
    heads = []
    for m in re.finditer(
            r'<h3[^>]*>(?:(?!</h)[\s\S])*?<span class="mw-headline" id="([^"]+)"', body):
        heads.append((m.start(), m.group(1)))

    galleries = list(re.finditer(r'<ul class="gallery[^"]*"[\s\S]*?</ul>', body))
    if not galleries:
        sys.exit(f"{cfg['id']}: no galleries found — is this the right saved page?")

    pieces = []
    seen_nums: set[int] = set()
    for m in galleries:
        gal = m.group(0)
        cap_m = re.search(r'<li class="gallerycaption">Gold Skulltula #(\d+)</li>', gal)
        cap_num = int(cap_m.group(1)) if cap_m else None

        # Screenshot and map box inside this gallery, each with its caption.
        screen_img, map_img = None, None
        screen_num = None
        description = location = None
        for box in re.findall(r'<li class="gallerybox"[\s\S]*?</li>', gal):
            im = re.search(r'<img[^>]+src="([^"]+)"', box)
            gt = re.search(r'<div class="gallerytext">([\s\S]*?)</div>', box)
            if not im:
                continue
            name = unquote(im.group(1)).split("/")[-1]
            fm = re.search(r"Gold-Skulltula-OOTNS2-(\d{3})-(Screen|Map)", name)
            if not fm:
                continue
            text = strip_tags(gt.group(1)) if gt else ""
            if fm.group(2) == "Screen":
                screen_img = files_dir / name
                screen_num = int(fm.group(1))
                description = text
            else:
                map_img = files_dir / name
                location = re.sub(r"^Location:\s*", "", text)

        if screen_img is None or map_img is None or screen_num is None:
            print(f"WARN: {cfg['id']}: Gold Skulltula {cap_num} is missing a "
                  f"screenshot or map — skipped", file=sys.stderr)
            continue
        if not screen_img.exists() or not map_img.exists():
            print(f"WARN: {cfg['id']}: image not saved locally for Gold Skulltula "
                  f"#{screen_num:03d} — skipped", file=sys.stderr)
            continue
        if screen_num in seen_nums:
            sys.exit(f"{cfg['id']}: duplicate Gold Skulltula #{screen_num:03d} — "
                     f"fix the saved page")
        seen_nums.add(screen_num)
        if cap_num is not None and cap_num != screen_num:
            print(f"WARN: {cfg['id']}: caption says Gold Skulltula #{cap_num} but the "
                  f"images are #{screen_num:03d} — trusting the filenames",
                  file=sys.stderr)

        # Location link: the anchor of the h3 section this gallery sits under.
        anchor = None
        for pos, a in heads:
            if pos < m.start():
                anchor = a
            else:
                break

        dest_img = hearts_dir / f"skulltula-{screen_num:03d}.png"
        compose_pair(map_img, screen_img, dest_img)
        size = image_size(dest_img)
        pieces.append({
            "id": screen_num,
            "image": f"assets/hearts/{cfg['id']}/skulltula-{screen_num:03d}.png",
            "imageWidth": size[0] if size else None,
            "imageHeight": size[1] if size else None,
            "location": location,
            "locationUrl": (cfg["source"] + "#" + quote(anchor)) if anchor else None,
            # The page has no Conditions field; the screenshot caption is the
            # whole walkthrough for the Skulltula.
            "conditions": [],
            "conditionText": "",
            "world": None,
            "category": None,
            "description": description,
        })

    pieces.sort(key=lambda p: p["id"])
    if pieces:
        nums = {p["id"] for p in pieces}
        missing = sorted(set(range(1, max(nums) + 1)) - nums)
        if missing:
            print(f"WARN: {cfg['id']}: extracted {len(pieces)} Gold Skulltulas, "
                  f"missing #{missing}", file=sys.stderr)
    return pieces


def extract_game(cfg: dict, registry: dict) -> dict:
    parser = cfg.get("parser", "gallery")
    hearts_dir = ASSETS / "hearts" / cfg["id"]
    hearts_dir.mkdir(parents=True, exist_ok=True)

    # Defined collections carry their pieces in the GAMES config and their
    # artwork as loose files in source/ — there is no saved wiki page to
    # locate. Every other parser works from one saved page plus its asset
    # directory, so the page guards below apply to those only.
    if parser == "defined":
        pieces = parse_defined_pieces(cfg, hearts_dir)
    else:
        html_files = sorted(SRC.glob(cfg["html_glob"]))
        if len(html_files) != 1:
            sys.exit(f"{cfg['id']}: expected 1 html file matching {cfg['html_glob']!r}, "
                     f"found {len(html_files)}")
        html_file = html_files[0]
        files_dir = html_file.with_name(html_file.stem + "_files")
        if not files_dir.is_dir():
            sys.exit(f"{cfg['id']}: missing asset directory {files_dir.name}")

        raw = html_file.read_text(encoding="utf-8")

        if parser == "gallery":
            pieces = parse_gallery_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "poe-gallery":
            pieces = parse_poe_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "sections":
            pieces = parse_section_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "oot-sections":
            pieces = parse_oot_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "skulltula-gallery":
            pieces = parse_skulltula_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "albw-hp-table":
            pieces = parse_albw_hp_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "albw-maiamai-gallery":
            pieces = parse_albw_maiamai_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "albw-upgrades-table":
            pieces = parse_albw_upgrade_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "items":
            sync_cfg = cfg.get("sync_collection")
            sync_pieces = registry[sync_cfg]["heartPieces"] if sync_cfg else []
            pieces = parse_items_pieces(cfg, raw, files_dir, hearts_dir, sync_pieces)
            # Some item collections append pieces sourced from a second page
            # (the OoT and Minish Cap bottles come from the wiki's dedicated
            # Bottles pages); the OoT artwork still comes from this page's saved
            # icons, while the Minish Cap screenshots come from the Bottles
            # page's own saved files.
            bottles_cfg = cfg.get("bottles")
            if bottles_cfg:
                pieces.extend(parse_bottles_pieces(cfg, bottles_cfg, files_dir,
                                                   hearts_dir, len(pieces) + 1))
        elif parser == "tww-charts":
            pieces = parse_tww_charts_pieces(cfg, raw, files_dir, hearts_dir)
        elif parser == "scrolls":
            pieces = parse_scroll_pieces(cfg, raw, files_dir, hearts_dir)
        else:
            sys.exit(f"{cfg['id']}: unknown parser {parser!r}")

    # Smooth artwork icons yield to the gallery page's pixel sprites.
    apply_pixel_icons(cfg, pieces)

    if not pieces:
        sys.exit(f"{cfg['id']}: extracted 0 pieces — parser needs updating?")

    # Pieces given by default resolve from their config names to piece ids
    # here, so a typo or a renamed wiki heading fails loudly instead of
    # silently dropping the default.
    default_ids = []
    by_location = {}
    for p in pieces:
        by_location.setdefault(p["location"], []).append(p["id"])
    for name in cfg.get("default_items", []):
        matches = by_location.get(name)
        if not matches:
            sys.exit(f"{cfg['id']}: default item {name!r} matches no extracted piece")
        if len(matches) > 1:
            sys.exit(f"{cfg['id']}: default item {name!r} matches multiple pieces: {matches}")
        default_ids.append(matches[0])

    # Count-synced pieces derive their collected state from another
    # collection's total (ALBW's Great Spin Attack: all 100 Maiamai). The
    # referenced collection must already be registered — keep it earlier in
    # GAMES — and its threshold must be reachable within that collection.
    count_sync = cfg.get("count_sync")
    if count_sync:
        name = count_sync["piece"]
        matches = [p for p in pieces if p["location"] == name]
        if len(matches) != 1:
            sys.exit(f"{cfg['id']}: count-sync piece {name!r} matches "
                     f"{len(matches)} extracted pieces")
        ref_collection = count_sync["collection"]
        ref_game = registry.get(ref_collection)
        if ref_game is None:
            sys.exit(f"{cfg['id']}: count-sync collection {ref_collection!r} is not "
                     f"registered before this collection — move it earlier in GAMES")
        threshold = count_sync["count"]
        total = len(ref_game["heartPieces"])
        if not 1 <= threshold <= total:
            sys.exit(f"{cfg['id']}: count-sync threshold {threshold} is outside "
                     f"1..{total} for {ref_collection!r}")
        matches[0]["countSync"] = {"collection": ref_collection, "count": threshold}

    logo = cfg.get("title_logo")
    if logo and not (WEB / logo).exists():
        sys.exit(f"{cfg['id']}: title logo missing on disk: {logo}")

    nav_icon = cfg.get("nav_icon")
    if nav_icon and not (WEB / nav_icon).exists():
        sys.exit(f"{cfg['id']}: nav icon missing on disk: {nav_icon}")

    collection_icon = cfg.get("collection_icon")
    if collection_icon and not (WEB / collection_icon).exists():
        sys.exit(f"{cfg['id']}: collection icon missing on disk: {collection_icon}")

    game = {
        "id": cfg["id"],
        "title": cfg["title"],
        "titleLogo": logo,
        "navIcon": nav_icon,
        "collectionIcon": collection_icon,
        "piecesPerContainer": cfg["pieces_per_container"],
        "heartRow": cfg["heart_row"],
        "gameId": cfg["game_id"],
        "gameTitle": cfg["game_title"],
        "labels": cfg["labels"],
        "heartPieces": pieces,
    }
    # Emitted only where the collection has given-by-default pieces; the app
    # counts them as collected from the start and refuses to toggle them off.
    if default_ids:
        game["defaultIds"] = default_ids

    # Emitted only where Link starts the game with hearts of his own (the
    # original Legend of Zelda: 3). The heart row renders those first, always
    # lit, ahead of the collectible pieces — the collection itself still
    # counts only what the player can earn.
    if cfg.get("start_hearts"):
        game["startHearts"] = cfg["start_hearts"]

    # Emitted only for the Triforce of Wisdom collection: the app swaps the
    # heart row for a single golden triangle that fills up piece by piece.
    if cfg.get("triforce"):
        game["triforce"] = True

    # World-tag labels for the filter, ordered by first appearance so the
    # app can relabel its two world buttons from this map (ALttP: Light World
    # / Dark World; ALBW: Hyrule / Lorule). Games without a world dimension
    # emit nothing and keep the world filter hidden.
    world_map = cfg.get("world")
    if world_map:
        for value in set(world_map.values()):
            if value not in WORLD_LABELS:
                sys.exit(f"{cfg['id']}: world value {value!r} has no entry in "
                         f"WORLD_LABELS")
        game["worlds"] = {value: WORLD_LABELS[value]
                          for value in dict.fromkeys(world_map.values())}
    return game


def main() -> None:
    # Extract in GAMES order, registering each finished game so later
    # "items" collections can look up pieces on their sync collection.
    registry: dict[str, dict] = {}
    games = []
    for cfg in GAMES:
        game = extract_game(cfg, registry)
        registry[cfg["id"]] = game
        games.append(game)

    # Mirror sync references both ways: the items parser points each
    # overlapping item at its Upgrades counterpart, and every counterpart
    # gets a pointer back so the app can sync progress from either tab.
    for g in games:
        by_id = {p["id"]: p for p in g["heartPieces"]}
        for other in games:
            for p in other["heartPieces"]:
                ref = p.get("sync")
                if not ref or ref["collection"] != g["id"]:
                    continue
                target = by_id.get(ref["id"])
                if target is None:
                    sys.exit(f"{g['id']}: sync reference #{ref['id']} matches "
                             f"nothing in {g['id']} — fix the aliases")
                target.setdefault("sync", {"collection": other["id"], "id": p["id"]})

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
        label = g["labels"]["itemPlural"]
        print(f"Wrote {len(g['heartPieces'])} {label} for {g['title']} "
              f"({out.relative_to(ROOT)})")
        for p in g["heartPieces"]:
            conds = ", ".join(p["conditions"]) if p["conditions"] else ""
            world = f"[{p['world']}] " if p["world"] else ""
            cat = f"[{p['category']}] " if p.get("category") else ""
            print(f"  #{p['id']:>2} {world}{cat}{p['location'][:40]:<40} | {conds[:48]}")


if __name__ == "__main__":
    main()
#!/usr/bin/env python3
"""Normalise the UI icon assets: one square canvas per family, clean edges.

The switcher and chip rows draw every emblem into a fixed box, so icons that
arrive at different canvas sizes with different transparent margins render at
different apparent sizes, and wiki crops that carry semi-transparent halos
leave dirty edges on the dark header. This script puts every icon on the
family's square canvas:

* strip alpha below 96 (faint halo pixels) and drop disconnected specks
  under 20 px (stray corner pixels, mottled residue around crops);
* trim to the remaining content;
* scale the content to fit the inner box — LANCZOS when shrinking,
  NEAREST when growing so pixel-art sprites stay crisp;
* centre it on a transparent canvas with the family's padding.

Families: game-nav emblems 64x64 (padding 8), collection emblems 256x256
(padding 16), the favicon 256x256 (padding 16). Re-running is idempotent: an
already-normalised icon fits its box unchanged. The smoke test asserts the
canvas sizes, so a hand-added icon that breaks the convention fails the suite.
"""

import os
import sys
from collections import deque

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "frontend")
ICONS = os.path.join(WEB, "assets", "icons")

NAV_CANVAS, NAV_PAD = 64, 8
COLLECTION_CANVAS, COLLECTION_PAD = 256, 16
FAVICON_CANVAS, FAVICON_PAD = 256, 16

ALPHA_CUTOFF = 96      # below this an edge pixel is halo, not art
SPECK_PIXELS = 20      # disconnected components smaller than this are residue


def clean_alpha(im):
    """Zero faint alpha and drop tiny disconnected components."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    mask = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            if px[x, y][3] >= ALPHA_CUTOFF:
                mask[y * w + x] = 1

    # Label connected components and blank the specks.
    seen = bytearray(w * h)
    sizes = []
    components = []
    for start in range(w * h):
        if not mask[start] or seen[start]:
            continue
        comp = []
        seen[start] = 1
        queue = deque([start])
        while queue:
            idx = queue.popleft()
            comp.append(idx)
            x, y = idx % w, idx // w
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if mask[nidx] and not seen[nidx]:
                            seen[nidx] = 1
                            queue.append(nidx)
        sizes.append(len(comp))
        components.append(comp)

    keep = [comp for comp, size in zip(components, sizes) if size >= SPECK_PIXELS]
    kept = set()
    for comp in keep:
        kept.update(comp)
    out = rgba.copy()
    out_px = out.load()
    for idx in range(w * h):
        if mask[idx] and idx not in kept:
            r, g, b, _ = out_px[idx % w, idx // w]
            out_px[idx % w, idx // w] = (r, g, b, 0)
        elif not mask[idx] and out_px[idx % w, idx // w][3] != 0:
            r, g, b, _ = out_px[idx % w, idx // w]
            out_px[idx % w, idx // w] = (r, g, b, 0)
    return out


def trim(im):
    bbox = im.getbbox()
    if bbox is None:
        return im
    return im.crop(bbox)


def fit_and_center(im, canvas, pad):
    box = canvas - 2 * pad
    w, h = im.size
    scale = min(box / w, box / h)
    if scale < 1:
        im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))),
                       Image.LANCZOS)
    elif scale != 1:
        im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))),
                       Image.NEAREST)
    canvas_im = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    offset = (canvas - im.width) // 2, (canvas - im.height) // 2
    canvas_im.alpha_composite(im, offset)
    return canvas_im


def normalise(path, canvas, pad):
    im = Image.open(path)
    before = im.size
    im = clean_alpha(im)
    im = trim(im)
    im = fit_and_center(im, canvas, pad)
    if path.lower().endswith(".webp"):
        im.save(path, "WEBP", lossless=True)
    else:
        im.save(path, "PNG", optimize=True)
    print(f"{os.path.basename(path):16} {before[0]}x{before[1]} -> {canvas}x{canvas}")


def main():
    families = [
        ([f"assets/icons/{n}.png" for n in
          ("zelda", "alttp", "oot", "tww", "tmc", "tp", "ss", "albw")],
         NAV_CANVAS, NAV_PAD),
        ([f"assets/icons/{n}.png" for n in
          ("heartpiece", "skulltula", "upgrades", "items", "scroll", "maiamai",
           "triforce", "charts")],
         COLLECTION_CANVAS, COLLECTION_PAD),
        (["favicon.webp"], FAVICON_CANVAS, FAVICON_PAD),
    ]
    missing = []
    for rels, canvas, pad in families:
        for rel in rels:
            path = os.path.join(WEB, rel)
            if not os.path.exists(path):
                missing.append(rel)
                continue
            normalise(path, canvas, pad)
    if missing:
        sys.exit("missing icon files: " + ", ".join(missing))


if __name__ == "__main__":
    main()
---
version: 2
slug: "frontend-index-html"
primary_target: "frontend/index.html"
related_targets: ["frontend/assets/css/style.css"]
---

# Surface brief — index.html

<!-- impeccable:surface-brief 1 -->

## Scope

Rebuild the site header as a tab-bar nav: an identity bar (brand left, sign-in right), an evenly-spread game tab row where all six games are visible at every width, and a band pairing a fixed-size artwork slot with the collection chip row. Composition, data flow, and the stats strip / toolbar below stay as they are. `signin.html` is untouched.

## Mode

Operate — the visitor completes a task: pick a game and collection, then check collectibles off.

## Audience

Zelda players on their own device, mostly phones mid-session or between sessions, scanning quickly to pick up where they left off.

## Job

Choose game and collection without losing their place: the header must never reflow when the selection changes, and the active selection must always be on screen.

## Proof

- Switching games or collections produces no header layout shift: fixed artwork box on every screen, fixed-height rows, left-anchored chip column that never re-centres.
- All six game tabs are visible at every width (emblems alone below 1000px, with one fixed aria-hidden active-game line naming the selection beneath the row; full name in aria-label and title); collection chips never push past the viewport — one line on wide screens, a sideways strip with edge fades and the active chip scrolled into view on rebuild at mid widths, a vertical column beside the artwork below 640px (one collection per row, full column width, counts right-aligned, nothing scrolls), and a tighter tier below 400px (smaller artwork box, lighter chip hand) so even the longest collection name stays whole.
- `npm test` (smoke + dom) passes; the Impeccable detector stays clean on the changed files.

## Constraints

- Static HTML/CSS/JS, no framework, no new dependencies.
- Keep the ids and dom_test.js contracts: direct-child buttons in `#game-switch` / `#collection-switch`, `.game-icon`, `.collection-icon`, `.tab-label`, `.tab-count`, the `has-logo` class, and the subtitle copy ("Collectible tracker" when artwork shows).
- The shared stylesheet still serves signin.html; its panel, fields, cream CTA, and register modal stay intact.
- Field Journal world stays pinned: pine-night sheet, hairline grouping, sand chip for active options, gold reserved for the thread. No new decoration, no glows, no washes.

## Direction

Tab-bar nav, chosen by the user from three dealt options (tab bar / stabilise current pills / mobile dropdowns). Identity slimmed to one bar; games become a full-width evenly-spread tab row (icon + name at ≥1000px, emblems alone with an active-game name line below at narrower widths); collections become chips beside the fixed artwork slot; every variable box is fixed-size so switching never moves the header. Code-led build inside the pinned world.

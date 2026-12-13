---
name: Zelda Tracker
description: A fan-made multi-game collectible tracker — a quiet field journal set on pine night, where hairlines, type, and one gold thread carry the hierarchy.
colors:
  bg: "#0b201a"
  panel: "#14352a"
  panel-edge: "#2f5c47"
  hairline: "rgba(47, 92, 71, 0.55)"
  inset-well: "rgba(5, 14, 10, 0.7)"
  text: "#f1ead9"
  text-dim: "#a4b29a"
  moss-bright: "#4c9670"
  teal: "#6cba94"
  gold: "#d3ba7e"
  gold-bright: "#e8d795"
  red: "#e5606b"
  sand-chip: "#c9ae79"
  sand-ink: "#14291c"
  light-tag: "#e3cd85"
  dark-tag: "#8fb5a3"
typography:
  body:
    fontFamily: "\"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.5
  brand:
    fontFamily: "Georgia, \"Times New Roman\", serif"
    fontSize: "clamp(1.3rem, 2.6vw, 1.7rem)"
    fontWeight: 600
    letterSpacing: "0.02em"
  label:
    fontFamily: "\"Segoe UI\", system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    letterSpacing: "0.03em"
rounded:
  sm: "8px"
  md: "12px"
  panel: "14px"
  pill: "999px"
components:
  cta:
    backgroundColor: "{colors.text}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
    padding: "0.85rem 1.3rem"
  cta-hover:
    backgroundColor: "#f8f3e6"
  toggle:
    backgroundColor: "{colors.text}"
    textColor: "{colors.panel}"
    rounded: "{rounded.sm}"
    padding: "0.65rem 1.3rem"
  toggle-pressed:
    backgroundColor: "{colors.gold}"
    textColor: "#241c08"
  chip-active:
    backgroundColor: "{colors.sand-chip}"
    textColor: "{colors.sand-ink}"
  button-ghost:
    backgroundColor: "rgba(7, 18, 13, 0.7)"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.9rem"
  button-ghost-hover:
    backgroundColor: "rgba(76, 150, 112, 0.18)"
  input:
    backgroundColor: "{colors.inset-well}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0.55rem 0.9rem"
---

# Design System: Zelda Tracker

## Overview

**Creative North Star: "The Field Journal"**

One quiet sheet of deep pine night, set like a well-kept field journal. The page groups itself with hairline rules drawn in the panel-edge family — the journal's ruling lines — and hierarchy is carried by type scale, weight, and spacing rather than by containers. There is no landscape, no diorama, no background wash, and no floating gradient panel: the forest-and-sand identity of the original palette survives as color and type, stripped of scenery.

The world runs on a single warm accent. Gold is a thread, not a theme: it appears only where it does work — the collected count, the progress fill, the card numbers — and always flat. Selection and collection get their own honest states instead: sand chips mark the active option, heart-red marks what has been collected, and cream call-to-action buttons with dark-green ink mark what to press next. The only ornamental voice left is the cursor fairy, a documented exception that keeps one small winged light alive over the sheet.

The de-slop pass removed the background washes, the clip-path mountain silhouettes, and the gradient panels with inset highlights; the world survives as palette and type.

**Key Characteristics:**
- Flat pine-night ground (`#0b201a`); grouping by hairline rules, never by gradient panels or inset highlights
- One gold thread (`#d3ba7e` / `#e8d795`), flat and reserved: count, progress fill, card numbers
- Cream text (`#f1ead9`) with dim sage secondary (`#a4b29a`); sand chips (`#c9ae79`) for active options; heart-red (`#e5606b`) for collected states
- Italic Georgia serif brand voice — smaller and un-glowed; system sans for everything functional
- Offset-and-blur shadow reserved for the two surfaces that truly float: the lightbox and register dialog

## Colors

A dark forest palette sampled from a Zelda screenshot mosaic — dark greens for the ground, warm sands for the states — with cream text and exactly one gold accent.

### Ground & Grouping
- **Pine-Night Ground** (#0b201a): the flat sheet every page stands on; also the browser `theme-color`. No washes, no radial glows, no silhouettes on it.
- **Panel Green** (#14352a): the panel tone, worn only by the two floating surfaces (lightbox, register dialog) and as the cream CTA's ink.
- **Panel Edge** (#2f5c47): the one-pixel control border — inputs, segmented pills, ghost buttons, progress track.
- **Hairline** (rgba(47, 92, 71, 0.55)): the journal's grouping line — `.panel` boxes, header/footer rules, cards. Always 1px, never a gradient or inset highlight.
- **Inset Well** (rgba(5, 14, 10, 0.7)): the darker-than-ground well for fields, search, segmented tracks, and the card-heart button; the family ranges 0.6–0.95 alpha for hover deepening.

### Text
- **Cream** (#f1ead9): primary text and the CTA fill — the page's lightest voice.
- **Dim Sage** (#a4b29a): secondary text, subtitles, labels, placeholders, footer.

### The Gold Thread
- **Gold** (#d3ba7e) and **Gold-Bright** (#e8d795): the single warm accent, exactly reserved. The gold thread runs count → progress fill → card numbers (and the lightbox number); it also carries the brand's gold word, the quiet gold link voice (footer credits, guest link, register trigger), the completion banner, the pressed toggle, and the focus ring. Flat, never glowing. Selection text (gold over dark ink) is the same family.
- **Sand Chip** (#c9ae79) with **Sand Ink** (#14291c): the active-option state on segmented switchers and filters — a functional state, not decoration; the ink keeps the label well above 4.5:1.

### States & Signals
- **Heart-Red** (#e5606b): collected states only — filled mini-hearts, the collected card-heart, the complete-banner heart, the sign-in heart, and form errors. Hover lightens to #ef7f8a; the danger button's hover uses a red tint with #ffb3b3 text.
- **Moss-Bright** (#4c9670): hover energy — ghost-button borders and the moss tint washes on hover (rgba tints of 0.16–0.18).
- **Teal** (#6cba94): the wiki-link tag voice in the lightbox.
- **Light Tag** (#e3cd85) / **Dark Tag** (#8fb5a3): Light World / Dark World pill tags — tinted background, border, and text all from the tag color.
- **Muted Heart** (#3d5c4b): empty heart containers in the stats grid, so red can own the filled ones.

### Named Rules

**The Gold Thread Rule.** Gold appears only where it does work — the count, the progress fill, the card numbers, the brand's gold word, the quiet link voice, and the focus ring — and it always ships flat. A gold element that decorates rather than marks progress, state, or pressability is out of world.

**The Hairline Rule.** Grouping is drawn, not built: hairline rules in the panel-edge family (rgba(47, 92, 71, 0.55) for boxes, #2f5c47 for controls) and flat surfaces. Gradient panels with inset highlights do not ship; the sheet stays one flat pine-night ground.

**The One Floating Rule.** Only the lightbox and the register dialog float, over their backdrops (rgba(4, 12, 9, 0.78)), carrying the offset+blur shadow token. Everything else is drawn on the sheet. Zero-offset colored halos are decoration and do not ship.

## Typography

**Body / Label Fonts:** "Segoe UI", system-ui, -apple-system, sans-serif at 1rem with 1.5 line-height — the functional voice for every control, card, and field. **Brand Display Font:** Georgia, "Times New Roman", serif — always italic, weight 600, 0.02em tracking. The italic serif carries the identity alone: smaller than the old glow-treated brand and un-glowed, it never needs a halo to read as the world's voice.

### Hierarchy
- **Brand** (italic serif 600, clamp(1.3rem, 2.6vw, 1.7rem), 0.02em): the identity bar's brand, compact enough to share the bar with the account utility; the gold word inside it stays gold but loses its glow. The sign-in brand scales the same voice up to clamp(2.1rem, 5.5vw, 3.25rem); the register dialog scales it down to 1.45rem.
- **Body** (sans 1rem, 1.5): fields, buttons at 0.9–1rem, card locations at 0.95rem/600.
- **Secondary** (dim sage): subtitles at 1.05rem, stats notes and conditions at 0.9rem, footer at 0.85rem.
- **Label** (sans 0.875rem, 600, 0.03em): form labels and small caps-less labels; tags run 0.78rem/600/0.03em in pills.
- **Numbers** (tabular): `font-variant-numeric: tabular-nums` on the count, result count, card numbers, and lightbox number; the collected count is the thread's loudest stop — gold-bright, 700, 1.4rem.
- **No uppercase letter-spaced CTAs.** Buttons and CTAs are set in ordinary case; weight and color carry them.

## Layout

One centered column — `.wrap` at `min(1100px, 100% - 2rem)` — with a flex-column body that pins the footer to the bottom. The header is a tab-bar nav in three stacked bands, each fixed in shape so switching games or collections never reflows it: an identity bar (brand left, account utility right), the game tab row — the journal's pill track stretched full-width, one evenly-spread tab per game — and a band pairing the selected game's title artwork in a fixed 220×150 slot (object-fit contain; 150×104 at ≤640px) with a left-anchored column of subtitle over collection chips. The chips keep their natural width and the column never re-centres, so a game with more or fewer collections lands the same way.

- **Stats strip:** flex-wrap panel, 0.75rem/1.5rem gaps; the heart grid is a 12-column auto grid (4px gaps) that app.js refines to a divisor of the piece count so every row comes out full.
- **Toolbar:** flex-wrap panel with 0.75rem/1rem gaps; actions push right with `margin-left: auto` (dropping back at ≤640px).
- **Card grid:** `repeat(auto-fill, minmax(230px, 1fr))`, 1rem gaps; tightens to minmax(160px, 1fr) at ≤640px.
- **Sign-in:** a self-centering flex column (flex: 1) above the footer; the panel holds `min(460px, 100%)` and tightens its padding at ≤480px. Both dialogs cap at `calc(100dvh - 2rem)` and scroll internally on short viewports.
- **Breakpoints:** 1000px (game tabs drop to emblems and the active-game name line appears beneath the row), 640px (toolbar/grid; artwork slot shrinks to 150×104), 480px (sign-in padding), plus `pointer: coarse` rules that grow touch targets (segmented buttons to 0.65rem/0.95rem padding, card-heart to 40px, quiet triggers to comfortable chips).
- **Spacing rhythm:** rem-based throughout — 0.4–0.9rem inside components, 1–1.5rem between sections, 1.25rem above main bands. No pixel-token spacing scale; the rhythm is the observed rem family.

## Elevation & Depth

Flat by doctrine, with depth only where meaning requires it. The sheet is one flat ground; wells sink darker (inset-well family); grouping boxes are hairlines; the panel tone appears only on surfaces that genuinely float.

**Shadow Vocabulary:**
- `--shadow: 0 10px 30px rgba(3, 10, 7, 0.55)` — the offset+blur float token, worn only by the lightbox and register dialog over their backdrops.
- `0 3px 10px rgba(2, 8, 6, 0.45)` — the small lift under the cream CTA buttons (sign-in CTA, lightbox toggle); the one place a pressed-able sheet control carries a shadow.
- Image drop-shadows (0 2px 8px / 0 3px 4px / 0 4px 8px black family) seat artwork — game logo, card thumbnails, lightbox screenshot — on the sheet.
- Focus rings, not shadows, mark keyboard focus: global 2px gold-bright outline with 2px offset; inset gold ring inside the overflow-clipped segmented pills; a 2px gold ring on the card-heart. Functional rings are not decorative halos.

**The Zero-Halo Rule.** Zero-offset colored glows and halos do not ship — the brand halo, the gold-word halo, and the progress-fill glow were removed in the de-slop pass. **Documented exception:** the cursor fairy keeps its radial breathing glow, wing drop-shadow, and spark glows as the world's single ornamental voice (mouse only, never under reduced motion).

## Shapes

Four radii, no more: 8px for pressed-able lifts (CTAs, close buttons), 12px (`--radius`) for every control (search, ghost buttons, segmented pills, cards), 14px for panels and dialogs, 999px pills for the progress bar, tags, and the round card-heart. No clip-path anywhere — the mountain silhouettes were removed — and no notched or angled forms: the journal's geometry is soft rectangles and circles only. Borders do the shaping: 1px hairline for grouping boxes, 1px panel-edge for controls and inset wells, and segmented buttons divide on a 1px panel-edge left border inside one clipped pill.

## Components

**Header — the journal's cover strip:** three stacked bands on the pine sheet, closed by one hairline rule into `<main>`: the identity bar (italic serif brand left, quiet sign-out right), the game tab row, and the artwork band. The tab row is the pill track stretched full-width — evenly-spread cells, sand chip on the active game — so all six games are visible at every width; below 1000px the cells carry emblems alone and one fixed centered line names the active game beneath them. The band holds the game's title artwork in its fixed slot beside the subtitle and the collection chips; the artwork's entrance fade replays on game switch and never moves the band.

**Sign-out utility** — the identity bar's quiet voice, one step quieter than the toolbar chip: a `.btn` ghost at 0.85rem with 0.35rem/0.8rem padding on the bar's right edge (account.js flips it between Sign in and Sign out). Hover and focus inherit the ghost button and the global ring; coarse pointers grow it back to a comfortable target.

**Segmented switchers & filters** — the pill group: one panel-edge bordered, overflow-hidden track on an inset-well ground, transparent buttons in dim sage at 600 weight. Hover warms to cream text on a moss tint (rgba(76, 150, 112, 0.16)); the active option flips to the sand chip (#c9ae79 fill, #14291c ink) — flat, no gradient. Focus is an inset gold ring because the pill clips outer outlines. The game switcher is the header's tab bar: 26px square Zelda Dungeon emblems beside each name at ≥1000px, emblems alone below, with every tab keeping its full name in `aria-label` and `title`. Collection buttons run one step smaller (0.85rem), keep their natural width without wrapping mid-label, and sit in a strip that scrolls sideways on narrow screens while app.js keeps the active chip in view.

**Ghost buttons** — the toolbar's working chips (.btn): inset-well ground, panel-edge border, 12px radius, 0.5rem/0.9rem padding. Hover lifts the border to moss-bright on a moss tint; `.btn-danger` hovers red instead (red border, red tint, #ffb3b3 text). No fill, no shadow until pressed-able CTAs.

**Stats strip** — the collection's at-a-glance report, leading `<main>` as a hairline panel: heart grid (muted #3d5c4b empty → heart-red filled at scale 1.12), the gold-bright count at 1.4rem/700 with tabular numerals, dim-sage total and label, and the 14px pill progress track — inset-well ground, panel-edge border, flat gold fill that eases its width over 0.35s. The completion banner is the page's one warm moment: gold hairline border, 8% gold tint, gold-bright text — a whisper, never a gradient wash.

**Cards** — index cards on the journal sheet: hairline box, 12px radius, flat until touched. Hover or focus lifts 2px and draws the gold border. Thumbnails run full-bleed with a soft drop-shadow; uncollected pieces sit grayscale(0.85) brightness(0.6) while collected ones keep full color — the signal, with no treatment of their own. Upgrade sprites center at 64px with `image-rendering: pixelated`. Body: gold-bright tabular card number, 600 location, dim-sage condition clamped to 3 lines.

**Card-heart toggle** — the quick collect button: a 32px inset-well circle over the thumbnail's top-left corner, dim-sage outline heart; hover or focus warms it to #ef7f8a at scale 1.12 with a gold focus ring; collected cards flip it to heart-red. Coarse pointers grow it to 40px. Pieces Link starts with (the Kokiri Tunic and Boots in the OoT Items list, the Kokiri Wallet and the starting Deku-Stick/Deku-Nut bags in the OoT Upgrades list, the Green Jerkin in ALttP) are given by default and carry no heart toggle at all — there is nothing to toggle, so the control would be a dead affordance; the card still reads collected through its state classes, and the lightbox explains the fact ("Given by default" tag, stated toggle).

**Lightbox** — one of the two floating surfaces: flat panel tone, panel-edge border, 14px radius, `--shadow` over a rgba(4, 12, 9, 0.78) backdrop. Quiet corner close button (dim sage → gold-bright on hover) in a reserved top band so it never sits on the full-bleed screenshot (45dvh cap, object-fit contain). Gold-bright tabular number, location heading, pill tags, condition list, italic dim description, and the cream toggle CTA — which flips to a flat gold fill with #241c08 ink once the piece is collected (`aria-pressed="true"`). Given-by-default pieces keep the gold fill but the button states the fact ("✓ Collected — given by default", `aria-disabled="true"`) instead of offering an action.

**Tags** — 999px pills at 0.78rem/600: Light World in the light-tag family, Dark World in the dark-tag family, equipment categories in the gold family, wiki links in teal (hover deepens the tint), and "Given by default" in dim sage — a statement of fact, not a state earned, so it stays out of the gold and red voices. Each pill takes its color for background tint, border, and text together. Given-by-default pieces carry the tag in the lightbox only; the cards' tag slots belong to the world and category tags.

**Sign-in panel** — one hairline panel set on the night sheet (min(460px, 100%), left-aligned field stack): dim-sage labels at label spec, inset-well fields with gold caret and gold focus (border plus 3px rgba(211, 186, 126, 0.25) ring — the same treatment as the toolbar search), heart-red form errors, and the cream CTA (ordinary case, 700 weight, small lift shadow, hover lightens to #f8f3e6 and rises 1px). Below it, the guest link and the register trigger speak the quiet gold voice (gold → gold-bright with underline on hover).

**Register modal** — the sign-in panel's language in a native `<dialog>`: the lightbox's floating treatment (panel tone, panel-edge border, 14px, `--shadow`, same backdrop), the italic serif scaled to a 1.45rem centered heading, the quiet corner close, and the field stack, inputs, and cream CTA reused unchanged from the sign-in classes.

**Cursor fairy (signature component — documented exception)** — the world's one ornamental voice: a small winged light built entirely in code (SVG wings, radial glow, CSS sparks; no image files), mouse only, never under reduced motion. It flies blue — rgb(150, 215, 255) — and cross-fades to gold, rgb(255, 212, 120), when it perches over anything pressable; a breathing halo, 0.14s wing-flap, body glint, and a shedding spark trail keep it alive. Its glows are the exception to the Zero-Halo Rule and nothing else may borrow them.

**Footer** — the journal's closing rule: one hairline across the sheet, no band. Dim sage at 0.85rem with gold links (0.15em underline offset); carries the fan-made / not-affiliated note and the Zelda Dungeon credits.

## Do's and Don'ts

### Do:
- **Do** keep the ground flat: one pine-night sheet (#0b201a), grouped by hairline rules (rgba(47, 92, 71, 0.55)) and panel-edge control borders (#2f5c47).
- **Do** reserve gold for the thread — count, progress fill, card numbers, brand word, quiet links, focus ring — and keep every gold surface flat.
- **Do** mark the active option with the sand chip (#c9ae79 on #14291c) and collected states with heart-red (#e5606b); let grayscale-vs-color carry the card's collected signal.
- **Do** set CTAs in cream (#f1ead9 with #14352a ink), ordinary case, weight and color doing the work.
- **Do** keep the brand voice italic Georgia serif, 600, 0.02em — smaller and un-glowed.
- **Do** replay the logo entrance fade (650ms ease-out) only on game switch, and let reduced-motion users get an instant swap.
- **Do** theme the small stuff from the palette: scrollbar (panel-edge on transparent), caret (gold-bright), selection (gold family with dark ink), `theme-color` (#0b201a), `color-scheme: dark`.
- **Do** keep the cursor fairy as the single ornamental exception, mouse-only and silent under reduced motion.
- **Do** respect the shared stylesheet: signin.html's panel, fields, cream CTA, and register modal draw from the same classes — change a shared token, and both surfaces move together.

### Don't:
- **Don't** add background washes, radial glows, clip-path silhouettes, or gradient panels with inset highlights — the de-slop pass removed all of them, and the world survives as palette and type.
- **Don't** ship zero-offset colored halos; the offset+blur `--shadow` (0 10px 30px rgba(3, 10, 7, 0.55)) belongs only to the lightbox and register dialog over their backdrops.
- **Don't** uppercase or letter-space CTAs, and don't re-glow the gold brand word — color, not halo, carries it.
- **Don't** let gold drift into decoration beyond its reservation, and don't use gold for a state that sand or heart-red already owns.
- **Don't** give sheet-level controls shadows; depth on the sheet is hairline and tone only (the cream CTA's 0 3px 10px lift and the fairy's glows are the standing exceptions).
- **Don't** break the sign-in page while refining the tracker, and don't contradict PRODUCT.md: the Zelda Dungeon credit travels with the data, and the fan-made footer stays.

---
version: 1
slug: "frontend-index-html"
primary_target: "frontend/index.html"
related_targets: ["frontend/assets/css/style.css"]
---

# Surface brief — index.html

<!-- impeccable:surface-brief 1 -->

## Scope

A de-slop pass on the existing main tracking page. Composition, markup semantics, features, and data flow stay as they are; the surface treatment changes: the landscape diorama and the floating gradient-panel treatment give way to a quiet field-journal structure. `signin.html` is untouched — the build must not break the sign-in page's shared classes in the same stylesheet.

## Mode

Operate — the visitor completes a task: check off collectibles, search and filter, and pick up where they left off.

## Audience

Zelda players on their own device — the owner and other players. Many arrive mid-session or between play sessions, scanning quickly rather than browsing.

## Job

Check collectibles off (heart pieces, upgrades), search and filter the list, switch game and collection, export/import progress. Success: the page gets out of the task's way — count, grid, and toggles read at a glance with nothing decorative competing.

## Proof

The detector currently flags four dark-glow slop hits (brand halo, gold-word halo, progress-fill glow) and two organic-clip-path mountain polygons on this page. The finished build clears those hits without losing the forest-and-sand identity: the world survives as palette and type, not as diorama.

## Constraints

- Refinement, not a redesign: keep index.html's markup semantics, ids, and the app.js / fairy.js / account.js contracts; static HTML/CSS, no framework, no new dependencies.
- Keep every feature: two-tier game/collection switcher, stats strip (heart grid, count, progress), search + world/status filters, mark-all / reset / export / import, lightbox, complete banner, sign-in corner utility, footer credits, cursor fairy, keyboard accessibility, reduced-motion support, responsive layout.
- The shared stylesheet also serves signin.html: do not break the sign-in page (its panel, fields, cream CTA, register modal).
- The two src-less `<img>` tags (game-logo, lightbox-img) are intentional until JS fills them — not broken images.
- Preserve product truth: fan-made / not-affiliated footer, Zelda Dungeon credits.

## Direction

Field Journal — the distill concept, chosen by the user from three de-slop concepts (Quiet Night / Field Journal / Cut Paper). Drop the landscape and the floating-panel treatment: hairline grouping, one gold accent used only where it does work, hierarchy carried by type scale and spacing. Code-led build.

## Direction contract

THESIS: The tracker as a well-set field journal — one quiet sheet of pine night where hairlines, type, and a single gold thread carry the hierarchy, refusing the decorated-dashboard default of floating gradient cards and glow.

OWN-WORLD: The deep pine-night ground of the incumbent palette, with no background washes, no mountain silhouettes, no fixed radial glows; grouping by hairline rules in the panel-edge family instead of gradient panels with inset highlights; cream text with dim sage for secondary; one gold accent reserved for the count, the active segment, the progress fill, and card numbers; sand chips stay for active options (functional state, not decoration); no uppercase letter-spaced CTAs; the italic serif brand stays but smaller and un-glowed.

STORY: The player arrives, recognises their game from the artwork and switchers, sees the count and progress without decoration competing, and checks pieces off quickly; the only ornamental voice is the single gold thread running count → active filter → progress → card numbers. Belief: this tool respects their time.

FIRST VIEWPORT: Header (brand, game artwork, both switcher rows) above the stats strip (heart grid, count, progress bar), then the toolbar and the first row of cards; primary action is the card heart toggle and the search field.

FORM: Field Journal distill, pinned whole by the user's choice among the dealt concepts — "drop the landscape and floating panels entirely; hairline grouping, one gold accent used only where it works, typography and spacing carry the hierarchy"; roll skipped for a narrow refinement. seed: none (pinned)

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

## Open decisions

None — the user chose the Field Journal direction from the three concepts; scope (de-slop the main tracking page, kept gentle in ambition but bold in treatment) and the untouched sign-in page are confirmed.

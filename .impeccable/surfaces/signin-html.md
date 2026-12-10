---
version: 1
slug: "signin-html"
primary_target: "frontend/signin.html"
related_targets: []
---

# Surface brief — signin.html

<!-- impeccable:surface-brief 1 -->

## Scope

A new standalone sign-in page (`frontend/signin.html`) inside the established forest-and-sand world. The tracker stays at `frontend/index.html`; nothing on the tracker changes.

## Mode

Operate — the visitor completes one task: sign in and continue to the tracker.

## Audience

Zelda players on their own device — the owner and other players who use the tracker.

## Job

Enter email and password, press Sign in. No auth logic for now: the form posts straight to the tracking page (`index.html`). A "Continue without signing in" link goes to the tracking page too. A "Register new user" control under the Sign in button opens a register dialog (email, password, confirm password, Create account); with no backend yet the dialog is UI only and the form is inert.

## Proof

No accounts exist yet; the page promises them. It must read as part of the tracker and must never trap the visitor away from the tracker.

## Constraints

- Inherit the incumbent visual world from `frontend/assets/css/style.css`: tokens, panels, ridgelines, italic serif brand with gold "Zelda", cream CTA, gold accents.
- Plain static HTML/CSS; no framework, no auth JS.
- Keep the site footer (fan-made / not-affiliated note and Zelda Dungeon credit).
- Responsive, keyboard accessible, palette focus rings, reduced-motion safe.

## Direction

Panel on the mountain scene — index 3 of the grounded structure list, THE ROLL lead, chosen by the user on the decision page (sketch `.impeccable/mocks/decision/assigned.html`). Code-led build.

## Direction contract

THESIS: One door in the night — the tracker's landscape is the hero and a single floating panel is the only act. It refuses the category default of a boxed auth card on a flat backdrop and any marketing hero.

OWN-WORLD: Deep pine night with sage ridgelines and warm radial glow; one rounded forest-green gradient panel with sand-gold accents; italic serif brand with a glowing gold "Zelda"; cream CTA with dark-green text; dark inset fields.

STORY: The visitor recognises the tracker's face, sees one panel asking email and password, presses the cream Sign in button and lands on the tracker — or passes straight through on "Continue without signing in". Belief: their collection is one door away.

FIRST VIEWPORT: Brand centered near the top over the hazy ridgelines, subtitle beneath, a small glowing heart as the pivot, then the 460px panel with labeled email + password fields and a full-width cream Sign in button; the guest link sits below the panel. Primary action: the Sign in button at the panel's foot.

FORM: Panel on the mountain scene — position 3 of the grounded ordered list, dealt as THE ROLL lead and picked on the decision page; build matches its sketch arrangement, palette, type and density. seed:79c712ece4ad7efe

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

## Open decisions

None — structure, fields (email + password), page role (standalone, links to the tracker), and extras (guest link) are all confirmed by the user.

// DOM smoke test: loads app.js against a minimal DOM shim and exercises
// rendering, filtering, toggling, persistence, game switching, and
// mark-all/reset across twenty-two of the twenty-six collections: the
// original Legend of Zelda's Heart Containers, Triforce Shards and Items,
// the ALttP, OoT, TWW, Minish Cap, Twilight Princess and Skyward Sword
// heart-piece lists, the ALttP, OoT, ALBW and Minish Cap Upgrades and
// Items lists (including the progress sync between the paired
// Upgrades/Items collections and the Maiamai-derived Great Spin Attack),
// the OoT Gold Skulltulas, the Twilight Princess Poe Souls, the Minish Cap
// Tiger Scrolls and the ALBW Maiamai. The four remaining Wind Waker tabs —
// Triforce Shards, Treasure Charts, Items and Upgrades — are covered by
// their switcher assertions.
// Also covered: URL-hash selection mirroring, the status filter surviving
// collection and game switches, the fixed site title, and the pre-rename
// collection-id migration.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
// Web root: the pages and assets live under frontend/.
const web = path.join(root, "frontend");
let failures = 0;
const assert = (cond, msg) => {
  if (cond) console.log("ok: " + msg);
  else { failures++; console.error("FAIL: " + msg); }
};

/* ------------------------------------------------------------------ *
 * Minimal DOM shim                                                    *
 * ------------------------------------------------------------------ */

class ClassList {
  constructor(el) { this.el = el; this.set = new Set(); }
  add(...c) { c.forEach((x) => this.set.add(x)); this.sync(); }
  remove(...c) { c.forEach((x) => this.set.delete(x)); this.sync(); }
  contains(c) { return this.set.has(c); }
  toggle(c, force) {
    const want = force === undefined ? !this.set.has(c) : !!force;
    if (want) this.set.add(c); else this.set.delete(c);
    this.sync();
    return want;
  }
  sync() { this.el._className = [...this.set].join(" "); }
}

class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.style = {};
    this._text = "";
    this._className = "";
    this.classList = new ClassList(this);
    this.handlers = {};
    this.hidden = false;
    this.value = "";
    this.files = null;
    this.parentNode = null;
  }
  get className() { return this._className; }
  set className(v) {
    this._className = v;
    this.classList.set = new Set(v.split(/\s+/).filter(Boolean));
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    // Keep classList in step with the class attribute, like a real DOM.
    if (k === "class") {
      this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean));
    }
  }
  toggleAttribute(k, force) {
    const want = force === undefined ? !(k in this.attrs) : !!force;
    if (want) this.attrs[k] = "";
    else delete this.attrs[k];
    if (k === "hidden") this.hidden = want;
    return want;
  }
  getAttribute(k) { return this.attrs[k] ?? null; }
  appendChild(child) {
    if (child.tagName === "#FRAGMENT") {
      child.children.slice().forEach((c) => this.appendChild(c));
      child.children = [];
      return child;
    }
    this.children.push(child);
    child.parentNode = this;
    return child;
  }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  dispatch(type, ev = {}) {
    ev.target ||= this;
    ev.preventDefault ||= () => {};
    ev.stopPropagation ||= () => {};
    (this.handlers[type] || []).forEach((fn) => fn(ev));
  }
  click() { this.dispatch("click"); }
  // simple descendant search by class name or attribute presence
  querySelectorAll(selector) {
    const out = [];
    const walk = (el) => {
      for (const c of el.children) {
        if (selector.startsWith(".")) {
          if (c.classList.contains(selector.slice(1))) out.push(c);
        } else if (selector.startsWith("[")) {
          const name = selector.slice(1, -1);
          if (name in c.dataset || name in c.attrs) out.push(c);
        }
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  showModal() { this._shown = true; }
  close() { this._shown = false; }
}

const ids = [
  "site-header", "game-switch", "collection-switch", "game-subtitle", "game-logo", "active-game",
  "heart-row", "triforce", "count-collected",
  "stats-total",
  "stats-label", "progress-bar", "progress-fill", "stats-note", "search",
  "world-filter", "result-count", "complete-banner", "complete-text", "grid",
  "no-results", "btn-all", "btn-reset", "btn-export",
  "btn-import", "import-file", "lightbox", "lightbox-close", "lightbox-img",
  "lightbox-num", "lightbox-location", "lightbox-tags", "lightbox-conds",
  "lightbox-desc", "lightbox-toggle",
];
const byId = {};
ids.forEach((id) => (byId[id] = new El("div")));

// toolbar buttons carrying data-world / data-status, like in index.html
const worldBtns = ["all", "light", "dark"].map((w) => {
  const b = new El("button"); b.dataset.world = w; return b;
});
const statusBtns = ["all", "collected", "remaining"].map((s) => {
  const b = new El("button"); b.dataset.status = s; return b;
});

const document = {
  title: "Zelda Tracker", // the page's <title>; app.js must never change it
  createElement: (t) => new El(t),
  createElementNS: (_ns, t) => new El(t), // the Triforce meter is built in SVG
  createTextNode: (t) => { const n = new El("#text"); n._text = String(t); return n; },
  createDocumentFragment: () => { const f = new El("fragment"); f.tagName = "#FRAGMENT"; return f; },
  getElementById: (id) => byId[id] ?? null,
  querySelectorAll: (sel) => {
    if (sel === "[data-world]") return worldBtns;
    if (sel === "[data-status]") return statusBtns;
    return [];
  },
  body: new El("body"),
};

const store = {};
const localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const alerts = [];
const confirms = [];
// app.js registers its window listeners (account sync, hashchange) here;
// the suite never fires the auth event — the sync code stays offline — but
// fires hashchange by hand to model back/forward jumps and URL edits.
const windowHandlers = {};
const windowStub = {
  confirm: (m) => { confirms.push(m); return true; },
  alert: (m) => alerts.push(m),
  addEventListener: (type, fn) => { (windowHandlers[type] ||= []).push(fn); },
  Blob: class { constructor(parts) { this.parts = parts; } },
};
const urlStub = { createObjectURL: () => "blob:x", revokeObjectURL: () => {} };

/* ------------------------------------------------------------------ *
 * Load the real scripts                                                *
 * ------------------------------------------------------------------ */

new Function("window", fs.readFileSync(path.join(web, "assets/js/data.js"), "utf8"))(windowStub);

const appCode = fs.readFileSync(path.join(web, "assets/js/app.js"), "utf8");
// location is part of the browser surface app.js now uses (the URL hash);
// the stub records writes so assertions can inspect them.
const locationStub = { hash: "" };
const loadApp = () =>
  new Function("window", "document", "localStorage", "URL", "location", appCode)(
    windowStub, document, localStorage, urlStub, locationStub
  );
// The Legend of Zelda (1986) now leads the switcher, so an empty memory
// would boot into it; the suite's first section asserts the ALttP-default
// view, so remember that selection up front.
store["zelda-tracker-game"] = "alttp-heartpieces";
loadApp();

/* ------------------------------------------------------------------ *
 * Assertions — A Link to the Past (default game)                       *
 * ------------------------------------------------------------------ */

const grid = byId["grid"];
const cards = () => grid.querySelectorAll(".card");
const ALttp_KEY = "zelda-tracker-collected:alttp-heartpieces";
const TP_KEY = "zelda-tracker-collected:tp-heartpieces";

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker on load");
assert(locationStub.hash === "#alttp-heartpieces", "initial load mirrors the default selection into the hash");
// Header logo: ALttP artwork is the centrepiece, subtitle simplifies to match
const logo = byId["game-logo"];
assert(logo.getAttribute("src") === "assets/titles/alttp.webp", "header logo shows ALttP artwork");
assert(logo.hidden === false && logo.alt === "A Link to the Past", "header logo visible and labelled for ALttP");
assert(logo.classList.contains("in"), "header logo plays its entrance animation");
assert(byId["site-header"].classList.contains("has-logo"), "header gets has-logo class for games with artwork");
assert(byId["game-subtitle"].textContent === "Collectible tracker", "subtitle simplifies when artwork is shown");
assert(byId["active-game"].textContent === "A Link to the Past",
  "the narrow-screen game name line names the active game");
assert(byId["heart-row"].children.length === 24, "heart row renders 24 mini-hearts");
assert(byId["heart-row"].hidden === false, "heart row visible for a heart-piece collection");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(12, auto)",
  "ALttP heart row lays out in 12 even columns (24 divides evenly)");

// Two-tier switcher: eight games in release order, and ALttP offers
// Heart Pieces + Upgrades + Items
const gameButtons = byId["game-switch"].children;
assert(gameButtons.length === 8, "game switcher renders one button per game (8)");
assert(gameButtons.map((b) => b.textContent).join("|") ===
  "The Legend of Zelda|A Link to the Past|Ocarina of Time|The Wind Waker|The Minish Cap|Twilight Princess|Skyward Sword|A Link Between Worlds",
  "game tabs appear in release order (1986, 1991, 1998, 2002, 2004, 2006, 2011, 2013)");
assert(gameButtons[0].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/zelda.png",
  "The Legend of Zelda game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[1].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/alttp.png",
  "ALttP game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[2].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/oot.png",
  "Ocarina of Time game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[3].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/tww.png",
  "The Wind Waker game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[4].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/tmc.png",
  "The Minish Cap game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[5].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/tp.png",
  "Twilight Princess game tab shows its Zelda Dungeon nav icon");
assert(gameButtons[7].querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/albw.png",
  "A Link Between Worlds game tab shows its Zelda Dungeon nav icon");
const collectionButtons = byId["collection-switch"].children;
assert(collectionButtons.length === 3,
  "ALttP collection switcher shows Heart Pieces + Upgrades + Items");
assert(collectionButtons[0].dataset.collection === "alttp-heartpieces" && collectionButtons[0].classList.contains("active"),
  "Heart Pieces tab active by default for ALttP");
assert(collectionButtons[1].dataset.collection === "alttp-upgrades" &&
  collectionButtons[1].querySelector(".tab-label").textContent === "Upgrades",
  "second ALttP tab is Upgrades");
assert(collectionButtons[2].dataset.collection === "alttp-items" &&
  collectionButtons[2].querySelector(".tab-label").textContent === "Items",
  "third ALttP tab is Items");
assert(collectionButtons[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "ALttP Heart Pieces tab shows the heart-container emblem");
assert(collectionButtons[1].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/upgrades.png",
  "ALttP Upgrades tab shows the pouch emblem");
assert(cards().length === 24, "grid renders 24 cards");
assert(byId["result-count"].textContent.includes("24"), "result count mentions 24 pieces");
assert(byId["stats-total"].textContent === "/ 24", "stats total reads / 24");
assert(byId["count-collected"].textContent === "0", "collected count starts at 0");
assert(byId["world-filter"].hidden === false, "world filter visible for ALttP");

// Filter: dark world
worldBtns[2].click(); // dark
assert(cards().length === 6, "dark-world filter shows 6 cards");
assert(cards().every((c) => c.querySelectorAll(".tag")[0].textContent === "Dark World"),
  "every visible card carries the Dark World tag");
worldBtns[0].click(); // back to all
assert(cards().length === 24, "clearing world filter restores 24 cards");

// Status filter with nothing collected
statusBtns[1].click(); // collected
assert(cards().length === 0 && byId["no-results"].hidden === false,
  "'collected' filter with empty progress shows empty state");
statusBtns[0].click();

// Search
byId["search"].value = "zora";
byId["search"].dispatch("input");
const zoraCount = cards().length;
assert(zoraCount > 0 && zoraCount < 24, `search "zora" narrows results (${zoraCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Collect a single piece via the lightbox toggle
cards()[0].click(); // opens lightbox for piece #1
assert(byId["lightbox"]._shown === true, "clicking a card opens the lightbox");
assert(byId["lightbox-location"].textContent === "Lost Woods", "lightbox shows piece location");
assert(byId["lightbox-num"].textContent === "#01 of 24", "lightbox number uses per-game total");
assert(byId["lightbox-conds"].hidden === true && byId["lightbox-conds"].children.length === 0,
  "piece #1 has no wiki conditions, so no conditions list is shown");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "1", "toggling in lightbox marks piece collected");
assert(byId["lightbox"]._shown === true, "lightbox stays open after toggle");
assert(JSON.parse(store[ALttp_KEY]).includes(1), "ALttP progress persisted under namespaced key");
byId["lightbox-close"].click();

// A piece with a requirement renders its conditions as list items
cards()[1].click(); // piece #2 requires bombs
assert(byId["lightbox-conds"].hidden === false &&
  byId["lightbox-conds"].children.length === 1,
  "conditions render as list items when the piece has them");
byId["lightbox-close"].click();

// Quick-toggle heart button on the card (piece #1 is collected at this point)
const firstCard = cards()[0];
const firstHeart = firstCard.querySelector(".card-heart");
assert(firstHeart !== null, "cards carry a quick-toggle heart button");
assert(firstHeart.textContent === "\u2665", "collected piece shows a filled heart");
assert(firstHeart.getAttribute("aria-pressed") === "true", "heart button reports collected state");
firstHeart.click();
assert(byId["count-collected"].textContent === "0", "clicking the heart marks the piece not collected");
assert(firstHeart.textContent === "\u2661", "heart reverts to outline when uncollected");
assert(firstHeart.getAttribute("aria-pressed") === "false", "heart button reports uncollected state");
assert(byId["lightbox"]._shown === false, "heart click does not open the lightbox");
firstHeart.click();
assert(byId["count-collected"].textContent === "1", "clicking the heart again re-collects the piece");
assert(JSON.parse(store[ALttp_KEY]).includes(1), "quick-toggle persists to localStorage");

// Clicking the card body (not the heart) still opens the lightbox
firstCard.click();
assert(byId["lightbox"]._shown === true, "clicking the card body still opens the lightbox");
assert(byId["lightbox-img"].getAttribute("width") === "500",
  "lightbox image carries the piece's intrinsic width");
byId["lightbox-close"].click();

// Mark all / reset
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "24", "mark-all sets count to 24");
assert(byId["progress-fill"].style.width === "100%", "progress bar reaches 100%");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 24/24");
assert(byId["complete-text"].textContent.includes("24"), "banner text uses 24");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears progress");
assert(byId["complete-banner"].hidden === true, "banner hidden after reset");

/* ------------------------------------------------------------------ *
 * Switch to Twilight Princess                                          *
 * ------------------------------------------------------------------ */

gameButtons[5].click(); // Twilight Princess

assert(byId["collection-switch"].children.length === 2 &&
  byId["collection-switch"].children[0].dataset.collection === "tp-heartpieces" &&
  byId["collection-switch"].children[1].dataset.collection === "tp-poes",
  "TP collection switcher shows Heart Pieces + Poe Souls tabs");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "TP Heart Pieces tab shows the heart-container emblem");
assert(byId["collection-switch"].children[1].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/poe.png",
  "TP Poe Souls tab shows the ghost-Poe emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker across game switches");
assert(logo.getAttribute("src") === "assets/titles/tp.webp", "header logo switches to TP artwork");
assert(byId["active-game"].textContent === "Twilight Princess",
  "the narrow-screen game name line follows the game switch");
assert(cards().length === 45, "TP grid renders 45 cards");
assert(byId["heart-row"].children.length === 45, "TP heart row renders 45 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(9, auto)",
  "TP heart row lays out in 9 even columns (45 divides evenly)");
assert(byId["stats-total"].textContent === "/ 45", "TP stats total reads / 45");
assert(byId["world-filter"].hidden === true, "world filter hidden for TP");
assert(byId["count-collected"].textContent === "0", "TP progress starts empty");
assert(store["zelda-tracker-game"] === "tp-heartpieces", "selected game persisted to localStorage");
assert(cards().every((c) => c.querySelectorAll(".tag").length === 0),
  "TP cards carry no world tags");

// Search within TP
byId["search"].value = "goron";
byId["search"].dispatch("input");
const goronCount = cards().length;
assert(goronCount > 0 && goronCount < 45, `TP search "goron" narrows results (${goronCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Collect one TP piece; ALttP progress must stay untouched
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Faron Woods", "TP lightbox shows piece location");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[TP_KEY]).includes(1), "TP progress persisted under its own key");
assert(JSON.parse(store[ALttp_KEY]).length === 0, "ALttP progress untouched by TP toggle");
byId["lightbox-close"].click();

// Per-game isolation: back to ALttP shows 0, TP still shows 1
gameButtons[1].click(); // A Link to the Past
assert(cards().length === 24 && byId["count-collected"].textContent === "0",
  "switching back to ALttP shows its own (reset) progress");
gameButtons[5].click(); // Twilight Princess (Minish Cap sits at index 4 now)
assert(cards().length === 45 && byId["count-collected"].textContent === "1",
  "switching back to TP restores its progress");

// TP container math: five pieces per heart container, not four
assert(byId["stats-note"].textContent.includes("1 of 5 pieces"),
  "TP progress note counts 5 pieces per container");
byId["btn-all"].click();
assert(byId["stats-note"].textContent.includes("9 extra heart containers"),
  "45 TP pieces make 9 heart containers");
byId["btn-reset"].click();
cards()[0].click();
byId["lightbox-toggle"].click();
byId["lightbox-close"].click();
assert(byId["count-collected"].textContent === "1", "TP re-seeded with 1 piece for reload check");

/* ------------------------------------------------------------------ *
 * Persistence survives a "reload"                                      *
 * ------------------------------------------------------------------ */

// A leftover legacy single-game key should be migrated away on load.
store["zelda-tracker-collected"] = "[3, 7]";
// Model a real page reload: the browser recreates every element, so drop the
// previous app instance's listeners and its generated markup before loading
// the app again — otherwise stale handlers and switcher buttons linger and
// two app instances end up fighting over the same elements.
ids.forEach((id) => { byId[id].handlers = {}; });
worldBtns.forEach((el) => { el.handlers = {}; });
statusBtns.forEach((el) => { el.handlers = {}; });
Object.keys(windowHandlers).forEach((k) => delete windowHandlers[k]);
byId["game-switch"].children = [];
byId["collection-switch"].children = [];
loadApp();
assert(store["zelda-tracker-collected"] === undefined, "legacy storage key removed on load");
assert(store["zelda-tracker-game"] === "tp-heartpieces", "reload restores last selected game");
assert(cards().length === 45, "reload renders TP grid");
assert(byId["count-collected"].textContent === "1", "reload reads persisted TP progress");

/* ------------------------------------------------------------------ *
 * Twilight Princess — Poe Souls                                       *
 * ------------------------------------------------------------------ */

// The 60 Imp Poe souls live on their own wiki page (a single gallery of
// screenshots captioned with location, conditions and walkthrough text).
// The collection pairs with nothing, so its toggle touches no other store.
const TP_POES_KEY = "zelda-tracker-collected:tp-poes";
const poeBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "tp-poes");
assert(poeBtn !== undefined && poeBtn.querySelector(".tab-label").textContent === "Poe Souls",
  "TP collection switcher offers the Poe Souls tab");
assert(poeBtn.querySelector(".tab-count").textContent === "0/60",
  "the Poe Souls tab counts zero of sixty");
poeBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the Poe Souls");
assert(logo.getAttribute("src") === "assets/titles/tp.webp",
  "header logo keeps TP artwork for its Poe Souls tab");
assert(cards().length === 60, "Poe Souls grid renders 60 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for the Poe Souls");
assert(byId["stats-total"].textContent === "/ 60", "Poe Souls stats total reads / 60");
assert(byId["stats-label"].textContent === "Poe Souls", "stats label switches to Poe Souls");
assert(byId["result-count"].textContent.includes("Poe Souls"), "result count says Poe Souls");
assert(byId["world-filter"].hidden === true, "world filter hidden for the Poe Souls");
assert(store["zelda-tracker-game"] === "tp-poes", "Poe Souls game persisted to localStorage");

// No given-by-default pieces: every soul is fought for, so progress starts
// at 0 and every card carries its heart toggle.
assert(byId["count-collected"].textContent === "0", "Poe Souls start with nothing collected");
assert(cards().every((c) => c.querySelector(".card-heart") !== null),
  "every Poe Soul card carries a heart toggle");
assert(byId["stats-note"].textContent === "Nothing collected yet \u2014 get going!",
  "Poe Souls note at zero progress invites you to get going");

// Lightbox: soul #1 has no conditions; the shared screenshots mean several
// souls show the same location shot.
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Jovani's House",
  "Poe Souls lightbox shows the soul's location");
assert(byId["lightbox-num"].textContent === "#01 of 60",
  "Poe Souls lightbox number uses the 60-piece total");
assert(byId["lightbox-img"].src === "assets/hearts/tp-poes/poe-01.jpg",
  "Poe Souls lightbox shows the soul screenshot");
assert(byId["lightbox-conds"].hidden === true,
  "soul #1 has no conditions, so no conditions list is shown");
assert(byId["lightbox-desc"].textContent.length > 50,
  "Poe Souls lightbox shows the walkthrough text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[TP_POES_KEY]).includes(1), "Poe Soul progress persisted under its own key");
assert(JSON.parse(store[TP_KEY]).length === 1,
  "Poe Souls toggle leaves the TP heart-pieces store untouched");
assert(byId["collection-switch"].children
  .find((b) => b.dataset.collection === "tp-heartpieces")
  .querySelector(".tab-count").textContent === "1/45",
  "the Heart Pieces tab count stays truthful from its own store");

// No heart-container math: a plain progress note instead
assert(byId["stats-note"].textContent.includes("1 of 60 collected"),
  "Poe Souls progress note is a plain count (no heart containers)");

// Search within the Poe Souls: the Castle Town souls are the only hit set
byId["search"].value = "castle town";
byId["search"].dispatch("input");
assert(cards().length === 3,
  "Poe Souls search \"castle town\" finds the three Castle Town souls");
byId["search"].value = "";
byId["search"].dispatch("input");

// A conditioned soul shows its wiki requirement in the lightbox
cards()[2].click(); // soul #3 needs the Master Sword
assert(byId["lightbox-conds"].hidden === false &&
  byId["lightbox-conds"].children.length === 1,
  "soul #3 shows its single Master Sword condition");
byId["lightbox-close"].click();

// Mark all and reset on the Poe Souls
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "60", "mark-all sets the Poe Souls count to 60");
assert(byId["stats-note"].textContent === "100% done",
  "Poe Souls note at full progress just says 100% done");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 60/60 Poe Souls");
assert(byId["complete-text"].textContent.includes("Poe Souls"),
  "completion banner uses the Poe Souls collection name");
assert(byId["collection-switch"].children.find((b) => b.dataset.collection === "tp-poes")
  .querySelector(".tab-count").textContent === "60/60",
  "the Poe Souls tab count reaches 60/60");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears the Poe Souls progress");
assert(!confirms[confirms.length - 1].includes("given by default"),
  "the Poe Souls reset warning has no given-by-default pieces to keep");

/* ------------------------------------------------------------------ *
  * Switch to A Link to the Past — Upgrades                            *
  * ------------------------------------------------------------------ */

const UPGRADES_KEY = "zelda-tracker-collected:alttp-upgrades";
// The reload restored TP; pick ALttP in the game row, then the Upgrades tab.
const gameBtns = byId["game-switch"].children;
assert(gameBtns.length === 8, "game row still offers all eight games after reload");
gameBtns[1].click(); // A Link to the Past
const upgBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-upgrades");
assert(upgBtn !== undefined, "collection switcher includes the upgrades tab");
upgBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the upgrades collection");
assert(logo.getAttribute("src") === "assets/titles/alttp.webp", "header logo keeps ALttP artwork for its Upgrades tab");
assert(cards().length === 18, "upgrades grid renders 18 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for upgrades");
assert(byId["stats-total"].textContent === "/ 18", "upgrades stats total reads / 18");
assert(byId["world-filter"].hidden === true, "world filter hidden for upgrades");
assert(byId["stats-label"].textContent === "Upgrades", "stats label switches to Upgrades");
assert(byId["result-count"].textContent.includes("upgrades"), "result count says upgrades");
assert(store["zelda-tracker-game"] === "alttp-upgrades", "upgrades game persisted to localStorage");
const upgThumbImg = cards()[0].querySelector(".card-thumb")
  .children.find((c) => c.tagName === "IMG");
assert(upgThumbImg.classList.contains("pixelated"),
  "ALttP upgrades are pixel art and keep the pixelated treatment");

// Green Jerkin is given by default: Link starts with it, so it counts as
// collected from the outset — and its card carries no heart toggle at all,
// since there is nothing to toggle.
assert(byId["count-collected"].textContent === "1",
  "upgrades progress starts at the default Green Jerkin");
const jerkinCard = cards().find((c) => c.dataset.id === "14");
assert(jerkinCard.querySelector(".card-heart") === null,
  "the default Green Jerkin's card carries no heart toggle");
assert(jerkinCard.classList.contains("collected"),
  "the default Green Jerkin's card still reads as collected");

// The fixed piece in the lightbox: a Given by default tag and a toggle that
// states the fact instead of offering an action.
jerkinCard.click();
assert(byId["lightbox-tags"].children.some((t) => t.textContent === "Given by default"),
  "the given piece's lightbox carries a Given by default tag");
assert(byId["lightbox-toggle"].getAttribute("aria-disabled") === "true" &&
  byId["lightbox-toggle"].textContent === "\u2713 Collected \u2014 given by default",
  "the given piece's lightbox toggle states it is given by default");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "1",
  "the fixed lightbox toggle changes nothing");
byId["lightbox-close"].click();

// 16 of the 18 upgrades carry an equipment-category tag; Bomb Capacity and
// the Magic Meter are standalone sections with no category.
assert(cards().filter((c) => c.querySelectorAll(".tag").length > 0).length === 16,
  "16 upgrade cards carry a category tag");

// The wiki heading "Bombs" is displayed as "Bomb Capacity" on its card.
assert(cards().find((c) => c.dataset.id === "3").querySelector(".card-loc").textContent === "Bomb Capacity",
  "upgrades card relabels the Bombs upgrade as Bomb Capacity");

// Search within upgrades
byId["search"].value = "sword";
byId["search"].dispatch("input");
const swordCount = cards().length;
assert(swordCount >= 4 && swordCount < 18, `upgrades search "sword" narrows results (${swordCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: upgrade name as location, sprite image, no conditions list
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Arrow Capacity",
  "upgrades lightbox shows the upgrade name");
assert(byId["lightbox-img"].classList.contains("sprite"),
  "upgrades lightbox image gets the sprite class");
assert(byId["lightbox-conds"].hidden === true,
  "upgrades lightbox hides the conditions list");
assert(byId["lightbox-desc"].textContent.length > 50,
  "upgrades lightbox shows a description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[UPGRADES_KEY]).includes(1),
  "upgrades progress persisted under its own key");
assert(JSON.parse(store[TP_KEY]).length === 1, "TP progress untouched by upgrades toggle");
assert(JSON.parse(store[ALttp_KEY]).length === 0, "ALttP heart progress untouched by upgrades toggle");
byId["lightbox-close"].click();

// No heart-container math: a plain progress note instead
assert(byId["stats-note"].textContent.includes("2 of 18 collected"),
  "upgrades progress note is a plain count (no heart containers)");
byId["btn-all"].click();
assert(byId["stats-note"].textContent === "100% done",
  "upgrades note at full progress just says 100% done");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 18/18 upgrades");
assert(byId["complete-text"].textContent.includes("Upgrades"),
  "completion banner uses the upgrades collection name");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "1",
  "reset clears upgrades progress but keeps the default Green Jerkin");
assert(confirms[confirms.length - 1].includes("given by default stay collected"),
  "the reset warning names the items that stay collected");

// Switching back to the Heart Pieces tab restores the heart-row tracker
const heartBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-heartpieces");
assert(heartBtn !== undefined && heartBtn.querySelector(".tab-label").textContent === "Heart Pieces",
  "ALttP collection switcher still offers the Heart Pieces tab");
heartBtn.click();
assert(byId["heart-row"].hidden === false && byId["heart-row"].children.length === 24,
  "heart-row tracker returns for the ALttP heart pieces tab");
assert(cards().length === 24, "heart pieces tab renders 24 cards");

/* ------------------------------------------------------------------ *
  * Switch to A Link to the Past — Items (and progress sync)           *
  * ------------------------------------------------------------------ */

const ITEMS_KEY = "zelda-tracker-collected:alttp-items";
const itemsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-items");
assert(itemsBtn !== undefined && itemsBtn.querySelector(".tab-label").textContent === "Items",
  "ALttP collection switcher offers the Items tab");
itemsBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the items collection");
assert(logo.getAttribute("src") === "assets/titles/alttp.webp",
  "header logo keeps ALttP artwork for its Items tab");
assert(cards().length === 38, "items grid renders 38 cards");
const itemsIcon = itemsBtn.querySelector(".collection-icon");
assert(itemsIcon && itemsIcon.getAttribute("src") === "assets/icons/items.png",
  "Items tab shows the slingshot emblem");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for items");
assert(byId["stats-total"].textContent === "/ 38", "items stats total reads / 38");
assert(byId["stats-label"].textContent === "Items", "stats label switches to Items");
assert(byId["result-count"].textContent.includes("items"), "result count says items");
assert(byId["world-filter"].hidden === true, "world filter hidden for items");
assert(store["zelda-tracker-game"] === "alttp-items", "items game persisted to localStorage");
assert(byId["count-collected"].textContent === "1",
  "items progress starts at the default Green Jerkin");
assert(cards().find((c) => c.dataset.id === "8").querySelector(".card-heart") === null,
  "the default Green Jerkin has no heart toggle on the items tab either");

// Every item card carries exactly one category tag: Equipment or Inventory.
assert(cards().every((c) => {
  const tags = c.querySelectorAll(".tag");
  return tags.length === 1 &&
    (tags[0].textContent === "Equipment" || tags[0].textContent === "Inventory");
}), "every item card carries an Equipment or Inventory category tag");

// Search within items: the three medallions are the only "medallion" hits
byId["search"].value = "medallion";
byId["search"].dispatch("input");
assert(cards().length === 3, "items search \"medallion\" finds 3 medallions");
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: sprite styling, description, no conditions list
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Fighter's Sword",
  "items lightbox shows the item name");
assert(byId["lightbox-img"].classList.contains("sprite"),
  "items lightbox image gets the sprite class");
assert(byId["lightbox-img"].src === "assets/hearts/alttp-upgrades/fighter-s-sword.png",
  "overlapping item reuses the Upgrades sprite asset");
assert(byId["lightbox-conds"].hidden === true, "items lightbox hides the conditions list");
assert(byId["lightbox-desc"].textContent.length > 50, "items lightbox shows a description");
byId["lightbox-close"].click();

/* Progress sync: toggling a paired item mirrors onto the other tab's store.
 * Items #18 "Silver Arrow" pairs with Upgrades #2 "Silver Arrows". */

const silverHeart = cards().find((c) => c.dataset.id === "18").querySelector(".card-heart");
silverHeart.click();
assert(byId["count-collected"].textContent === "2",
  "toggling Silver Arrow collects it beside the default jerkin");
assert(JSON.parse(store[ITEMS_KEY]).includes(18), "Silver Arrow persisted on the items tab");
assert(JSON.parse(store[UPGRADES_KEY]).includes(2),
  "Silver Arrows mirrored as collected on the upgrades tab");

// The mirror is visible from the other tab too.
const upgBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-upgrades");
upgBtn2.click();
assert(cards().find((c) => c.dataset.id === "2").classList.contains("collected"),
  "upgrades tab shows the mirrored Silver Arrows as collected");
assert(byId["count-collected"].textContent === "2",
  "upgrades tab counts the mirrored piece beside its default");

// Un-toggling on the upgrades tab mirrors back.
const upgSilverHeart = cards().find((c) => c.dataset.id === "2").querySelector(".card-heart");
upgSilverHeart.click();
assert(JSON.parse(store[UPGRADES_KEY]).length === 1 &&
  JSON.parse(store[UPGRADES_KEY]).includes(14),
  "un-toggling leaves only the default jerkin in the upgrades store");
assert(!JSON.parse(store[ITEMS_KEY]).includes(18),
  "un-toggling mirrors back onto the items tab");

// Mark all on items: the 16 paired upgrades follow, the two extras don't.
const itemsBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-items");
itemsBtn2.click();
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "38", "mark-all sets items count to 38");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 38/38");
assert(byId["complete-text"].textContent.includes("Items"),
  "completion banner uses the items collection name");
const upgStore = JSON.parse(store[UPGRADES_KEY]);
assert(upgStore.length === 16, "mark-all mirrors the 16 paired pieces onto upgrades");
assert(!upgStore.includes(1) && !upgStore.includes(4),
  "Arrow Capacity and Magic Meter (no items counterpart) stay uncollected");

// Reset on items clears the mirrored upgrades pieces too.
byId["btn-reset"].click();
assert(JSON.parse(store[ITEMS_KEY]).length === 1 &&
  JSON.parse(store[ITEMS_KEY]).includes(8),
  "reset clears items progress but keeps the default jerkin");
assert(JSON.parse(store[UPGRADES_KEY]).length === 1 &&
  JSON.parse(store[UPGRADES_KEY]).includes(14),
  "reset mirrors the default jerkin onto the upgrades tab");

/* ------------------------------------------------------------------ *
  * Switch to Ocarina of Time (Switch 2)                               *
  * ------------------------------------------------------------------ */

const OOT_KEY = "zelda-tracker-collected:oot-heartpieces";
gameBtns[2].click(); // Ocarina of Time

assert(byId["collection-switch"].children.length === 4 &&
  byId["collection-switch"].children[0].dataset.collection === "oot-heartpieces" &&
  byId["collection-switch"].children[1].dataset.collection === "oot-skulltulas" &&
  byId["collection-switch"].children[2].dataset.collection === "oot-upgrades" &&
  byId["collection-switch"].children[3].dataset.collection === "oot-items",
  "OoT collection switcher shows Heart Pieces + Gold Skulltulas + Upgrades + Items");
assert(byId["collection-switch"].children[2].querySelector(".tab-label").textContent === "Upgrades" &&
  byId["collection-switch"].children[2].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/upgrades.png",
  "third OoT tab is Upgrades with the pouch emblem");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "OoT Heart Pieces tab shows the heart-container emblem");
assert(byId["collection-switch"].children[1].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/skulltula.png",
  "Gold Skulltulas tab shows the gold-skulltula emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for Ocarina of Time");
assert(logo.getAttribute("src") === "assets/titles/oot.webp", "header logo switches to OoT artwork");
assert(cards().length === 36, "OoT grid renders 36 cards");
assert(byId["heart-row"].children.length === 36, "OoT heart row renders 36 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(12, auto)",
  "OoT heart row lays out in 12 even columns (36 divides evenly)");
assert(byId["stats-total"].textContent === "/ 36", "OoT stats total reads / 36");
assert(byId["world-filter"].hidden === true, "world filter hidden for OoT");
assert(byId["count-collected"].textContent === "0", "OoT progress starts empty");
assert(store["zelda-tracker-game"] === "oot-heartpieces", "OoT game persisted to localStorage");
assert(cards().every((c) => c.querySelectorAll(".tag").length === 0),
  "OoT cards carry no world tags");

// Search within OoT: five pieces mention Kakariko (four locations, one description)
byId["search"].value = "kakariko";
byId["search"].dispatch("input");
assert(cards().length === 5, "OoT search \"kakariko\" finds 5 pieces");
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: composite image, no conditions, walkthrough as description
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Kakariko Village - Man on a Roof",
  "OoT lightbox shows the piece location");
assert(byId["lightbox-num"].textContent === "#01 of 36", "OoT lightbox number uses the 36-piece total");
assert(byId["lightbox-img"].getAttribute("width") === "640",
  "OoT lightbox image carries the composite's intrinsic width");
assert(byId["lightbox-conds"].hidden === true,
  "OoT lightbox hides the conditions list (the wiki page has none)");
assert(byId["lightbox-desc"].textContent.length > 50,
  "OoT lightbox shows the instruction text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[OOT_KEY]).includes(1), "OoT progress persisted under its own key");
assert(JSON.parse(store[TP_KEY]).length === 1, "TP progress untouched by OoT toggle");
assert(JSON.parse(store[ALttp_KEY]).length === 0, "ALttP progress untouched by OoT toggle");
byId["lightbox-close"].click();

// Container math: four pieces per heart container
assert(byId["stats-note"].textContent.includes("1 of 4 pieces"),
  "OoT progress note counts 4 pieces per container");
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "36", "mark-all sets OoT count to 36");
assert(byId["stats-note"].textContent.includes("9 extra heart containers"),
  "36 OoT pieces make 9 heart containers");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 36/36");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears OoT progress");

/* ------------------------------------------------------------------ *
  * Switch to Ocarina of Time — Gold Skulltulas                        *
  * ------------------------------------------------------------------ */

const SKULLTULAS_KEY = "zelda-tracker-collected:oot-skulltulas";
const gsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-skulltulas");
assert(gsBtn !== undefined && gsBtn.querySelector(".tab-label").textContent === "Gold Skulltulas",
  "OoT collection switcher offers the Gold Skulltulas tab");
gsBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the Gold Skulltulas collection");
assert(logo.getAttribute("src") === "assets/titles/oot.webp",
  "header logo keeps OoT artwork for its Gold Skulltulas tab");
assert(cards().length === 100, "Gold Skulltulas grid renders 100 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for Gold Skulltulas");
assert(byId["stats-total"].textContent === "/ 100", "Gold Skulltulas stats total reads / 100");
assert(byId["stats-label"].textContent === "Gold Skulltulas", "stats label switches to Gold Skulltulas");
assert(byId["result-count"].textContent.includes("Gold Skulltulas"),
  "result count says Gold Skulltulas");
assert(byId["world-filter"].hidden === true, "world filter hidden for Gold Skulltulas");
assert(store["zelda-tracker-game"] === "oot-skulltulas",
  "Gold Skulltulas game persisted to localStorage");
assert(byId["count-collected"].textContent === "0", "Gold Skulltulas progress starts empty");

// Search within the list: six Skulltulas live in Gerudo territory
byId["search"].value = "gerudo";
byId["search"].dispatch("input");
assert(cards().length === 6, "Gold Skulltulas search \"gerudo\" finds 6");
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: map-and-screenshot composite, how-to-find text as description,
// no conditions list
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Great Deku Tree (3F)",
  "Gold Skulltulas lightbox shows the piece location");
assert(byId["lightbox-num"].textContent === "#01 of 100",
  "Gold Skulltulas lightbox number uses the 100-piece total");
assert(byId["lightbox-img"].getAttribute("width") === "708",
  "Gold Skulltulas lightbox image carries the composite's intrinsic width");
assert(byId["lightbox-conds"].hidden === true,
  "Gold Skulltulas lightbox hides the conditions list (the wiki page has none)");
assert(byId["lightbox-desc"].textContent.length > 50,
  "Gold Skulltulas lightbox shows the how-to-find text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[SKULLTULAS_KEY]).includes(1),
  "Gold Skulltulas progress persisted under its own key");
assert(JSON.parse(store[OOT_KEY]).length === 0,
  "OoT heart progress untouched by Gold Skulltulas toggle");
byId["lightbox-close"].click();

// No heart-container math: a plain progress note instead
assert(byId["stats-note"].textContent.includes("1 of 100 collected"),
  "Gold Skulltulas progress note is a plain count (no heart containers)");
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "100", "mark-all sets Gold Skulltulas count to 100");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 100/100");
assert(byId["complete-text"].textContent.includes("Gold Skulltulas"),
  "completion banner uses the Gold Skulltulas collection name");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears Gold Skulltulas progress");

/* ------------------------------------------------------------------ *
 * Switch to Ocarina of Time — Upgrades                                *
 * ------------------------------------------------------------------ */

const OOT_UPGRADES_KEY = "zelda-tracker-collected:oot-upgrades";
const ootUpgBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-upgrades");
assert(ootUpgBtn !== undefined && ootUpgBtn.querySelector(".tab-label").textContent === "Upgrades",
  "OoT collection switcher offers the Upgrades tab");
ootUpgBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the OoT Upgrades collection");
assert(logo.getAttribute("src") === "assets/titles/oot.webp",
  "header logo keeps OoT artwork for its Upgrades tab");
assert(cards().length === 27, "OoT Upgrades grid renders 27 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for OoT Upgrades");
assert(byId["stats-total"].textContent === "/ 27", "OoT Upgrades stats total reads / 27");
assert(byId["stats-label"].textContent === "Upgrades", "stats label switches to Upgrades");
assert(store["zelda-tracker-game"] === "oot-upgrades",
  "OoT Upgrades game persisted to localStorage");
const ootThumb = cards()[0].querySelector(".card-thumb");
const ootThumbImg = ootThumb.children.find((c) => c.tagName === "IMG");
assert(ootThumb.classList.contains("sprite"),
  "OoT Upgrades thumbnails use the centred sprite layout");
assert(!ootThumbImg.classList.contains("pixelated"),
  "OoT upgrade icons are smooth renders and skip the pixelated treatment");

// Lightbox: sprite layout without the pixelated treatment, upgrade name shown
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Initial Bomb Bag",
  "OoT Upgrades lightbox shows the upgrade name");
assert(byId["lightbox-img"].classList.contains("sprite") &&
  !byId["lightbox-img"].classList.contains("pixelated"),
  "OoT Upgrades lightbox image keeps the sprite layout without pixelated");
byId["lightbox-close"].click();

const seedCard = cards().find((c) => c.textContent.includes("Initial Deku-Seed Bag"));
const seedTag = seedCard && seedCard.querySelector(".category");
assert(seedTag !== null && seedTag.textContent === "Deku-Seed Bag",
  "seed-bag category tag shows the Switch 2 name, not the wiki slash-heading");

assert(store[OOT_UPGRADES_KEY] === undefined, "OoT Upgrades progress starts empty");

// The three given-by-default pieces — Kokiri Wallet, Initial Deku-Stick Bag,
// Initial Deku-Nut Bag: Link starts with them, so they count from the outset
// and carry no heart toggle.
assert(byId["count-collected"].textContent === "3",
  "OoT Upgrades progress starts at the three given pieces");
["7", "10", "25"].forEach(function (id) {
  const givenCard = cards().find((c) => c.dataset.id === id);
  assert(givenCard.querySelector(".card-heart") === null,
    "the given upgrade #" + id + " carries no heart toggle");
  assert(givenCard.classList.contains("collected"),
    "the given upgrade #" + id + " still reads as collected");
});

// Completion counts on the tabs themselves
const ootUpgTab = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-upgrades");
const ootCount = ootUpgTab.querySelector(".tab-count");
assert(ootCount.textContent === "3/27",
  "OoT Upgrades tab counts its three given pieces from the start");
byId["btn-all"].click();
assert(ootCount.textContent === "27/27" && ootCount.classList.contains("complete"),
  "mark-all fills the tab count and flags the collection complete");
byId["btn-reset"].click();
assert(ootCount.textContent === "3/27" && !ootCount.classList.contains("complete"),
  "reset clears the tab count back to the three given pieces");
assert(JSON.parse(store[OOT_UPGRADES_KEY]).length === 3,
  "the reset leaves only the three given pieces in the OoT Upgrades store");
const gsCount = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-skulltulas")
  .querySelector(".tab-count");
assert(gsCount.textContent === "0/100", "sibling tabs carry their own counts");
const ootItemsChip = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-items")
  .querySelector(".tab-count");
assert(ootItemsChip.textContent === "2/55",
  "the OoT Items tab counts its two given pieces from the start");

/* ------------------------------------------------------------------ *
 * Switch to Ocarina of Time — Items (and progress sync)              *
 * ------------------------------------------------------------------ */

const OOT_ITEMS_KEY = "zelda-tracker-collected:oot-items";
const ootItemsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-items");
assert(ootItemsBtn !== undefined && ootItemsBtn.querySelector(".tab-label").textContent === "Items",
  "OoT collection switcher offers the Items tab");
ootItemsBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for the OoT Items collection");
assert(logo.getAttribute("src") === "assets/titles/oot.webp",
  "header logo keeps OoT artwork for its Items tab");
assert(cards().length === 55, "OoT Items grid renders 55 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for OoT Items");
assert(byId["stats-total"].textContent === "/ 55", "OoT Items stats total reads / 55");
assert(byId["stats-label"].textContent === "Items", "stats label switches to Items");
assert(byId["world-filter"].hidden === true, "world filter hidden for OoT Items");
assert(store["zelda-tracker-game"] === "oot-items", "OoT Items game persisted to localStorage");
// A reset on the Upgrades tab mirrors its empty state onto Items (the paired
// pieces now have back-references), so the store may already hold [].
assert(!store[OOT_ITEMS_KEY] || JSON.parse(store[OOT_ITEMS_KEY]).length === 0,
  "OoT Items progress starts empty");
const ootItemsIcon = ootItemsBtn.querySelector(".collection-icon");
assert(ootItemsIcon && ootItemsIcon.getAttribute("src") === "assets/icons/items.png",
  "OoT Items tab shows the slingshot emblem");

// The two given-by-default pieces — Kokiri Tunic and Kokiri Boots, worn from
// the outset: counted from the start, no heart toggle on their cards (they
// cannot be toggled), and kept out of the "not collected" filter.
assert(byId["count-collected"].textContent === "2",
  "OoT Items progress starts at the two given pieces");
["25", "38"].forEach(function (id) {
  const givenCard = cards().find((c) => c.dataset.id === id);
  assert(givenCard.querySelector(".card-heart") === null,
    "the given piece #" + id + " carries no heart toggle");
  assert(givenCard.classList.contains("collected"),
    "the given piece #" + id + " still reads as collected");
});
statusBtns[2].click(); // remaining
assert(cards().length === 53, "the not-collected filter leaves the given pieces out");
statusBtns[0].click(); // back to all

// The 55 items span four categories: the page's main item list, Equipment,
// the tracked Collection section, and the five bottles from the Bottles page.
assert(cards().every((c) => {
  const tags = c.querySelectorAll(".tag");
  return tags.length === 1 &&
    ["Items", "Equipment", "Collection", "Bottles"].includes(tags[0].textContent);
}), "every OoT item card carries an Items/Equipment/Collection/Bottles tag");
assert(cards().filter((c) => c.querySelector(".tag").textContent === "Bottles").length === 5,
  "five bottle cards close out the OoT Items list");

// Switch 2 icons are smooth renders: no pixelated treatment on thumbs.
const ootItemThumb = cards()[0].querySelector(".card-thumb");
const ootItemThumbImg = ootItemThumb.children.find((c) => c.tagName === "IMG");
assert(ootItemThumb.classList.contains("sprite") && !ootItemThumbImg.classList.contains("pixelated"),
  "OoT item thumbnails use the sprite layout without the pixelated treatment");

// Search within items: exactly the four tunics mention "tunic"
byId["search"].value = "tunic";
byId["search"].dispatch("input");
assert(cards().length === 4, "OoT Items search \"tunic\" finds the 4 tunics");
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: sprite layout, item name, description, no conditions list
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Deku Stick",
  "OoT Items lightbox shows the item name");
assert(byId["lightbox-img"].classList.contains("sprite") &&
  !byId["lightbox-img"].classList.contains("pixelated"),
  "OoT Items lightbox image keeps the sprite layout without pixelated");
assert(byId["lightbox-conds"].hidden === true,
  "OoT Items lightbox hides the conditions list");
assert(byId["lightbox-desc"].textContent.length > 50,
  "OoT Items lightbox shows a description");
byId["lightbox-close"].click();

// The given piece in the lightbox: a Given by default tag and a toggle that
// states the fact instead of offering an action.
const tunicCard = cards().find((c) => c.dataset.id === "25");
tunicCard.click();
assert(byId["lightbox-tags"].children.some((t) => t.textContent === "Given by default"),
  "the given piece's lightbox carries a Given by default tag");
assert(byId["lightbox-toggle"].getAttribute("aria-disabled") === "true" &&
  byId["lightbox-toggle"].textContent === "\u2713 Collected \u2014 given by default",
  "the given piece's lightbox toggle states it is given by default");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "2",
  "the fixed lightbox toggle changes nothing");
byId["lightbox-close"].click();

/* Progress sync: the five overlapping pieces mirror onto the Upgrades tab.
 * Items #49 "Silver Scale" pairs with Upgrades #13 "Silver Scale". */
const ootSilverHeart = cards().find((c) => c.dataset.id === "49").querySelector(".card-heart");
ootSilverHeart.click();
assert(JSON.parse(store[OOT_ITEMS_KEY]).includes(49),
  "Silver Scale persisted on the OoT Items tab");
assert(JSON.parse(store[OOT_UPGRADES_KEY]).includes(13),
  "Silver Scale mirrored as collected on the OoT Upgrades tab");

// The mirror is visible from the other tab too, and un-toggling mirrors back.
const ootUpgBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-upgrades");
ootUpgBtn2.click();
assert(cards().find((c) => c.dataset.id === "13").classList.contains("collected"),
  "OoT Upgrades tab shows the mirrored Silver Scale as collected");
const ootUpgSilverHeart = cards().find((c) => c.dataset.id === "13").querySelector(".card-heart");
ootUpgSilverHeart.click();
const ootUpgAfterUntoggle = JSON.parse(store[OOT_UPGRADES_KEY]);
assert(ootUpgAfterUntoggle.length === 3 && !ootUpgAfterUntoggle.includes(13),
  "un-toggling leaves the OoT Upgrades store with only the three given pieces");
assert(!JSON.parse(store[OOT_ITEMS_KEY]).includes(49),
  "un-toggling mirrors back onto the OoT Items tab");

// Mark all on items: all 55 items collected; the five paired upgrades
// follow, the other 19 upgrades don't (three of those are the given ones).
const ootItemsBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-items");
ootItemsBtn2.click();
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "55", "mark-all sets OoT Items count to 55");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 55/55");
assert(byId["complete-text"].textContent.includes("Items"),
  "completion banner uses the items collection name");
const ootUpgStore = JSON.parse(store[OOT_UPGRADES_KEY]);
assert(ootUpgStore.length === 8 &&
  [7, 10, 25, 13, 14, 22, 23, 24].every((id) => ootUpgStore.includes(id)),
  "mark-all mirrors the 5 paired pieces onto OoT Upgrades alongside its three given pieces");

// Reset on items clears the mirrored upgrades pieces too.
byId["btn-reset"].click();
assert(JSON.parse(store[OOT_ITEMS_KEY]).length === 2 &&
  JSON.parse(store[OOT_ITEMS_KEY]).includes(25) &&
  JSON.parse(store[OOT_ITEMS_KEY]).includes(38),
  "reset clears OoT Items progress but keeps the two given pieces");
const ootUpgAfterReset = JSON.parse(store[OOT_UPGRADES_KEY]);
assert(ootUpgAfterReset.length === 3 && !ootUpgAfterReset.includes(13),
  "reset mirrors the cleared state onto the OoT Upgrades tab, keeping its three given pieces");

/* ------------------------------------------------------------------ *
 * URL hash mirrors the selection; the site title never changes        *
 * ------------------------------------------------------------------ */

// Every selection is mirrored into the URL hash so views can be bookmarked
// or shared; the suite's last switch left the OoT Items collection open.
assert(locationStub.hash === "#oot-items", "the selected collection is reflected in the URL hash");

// Back/forward style jump: a hashchange to another valid collection
// switches the app to it, exactly like navigating history.
locationStub.hash = "#oot-skulltulas";
windowHandlers.hashchange.forEach((fn) => fn());
assert(cards().length === 100, "hashchange to #oot-skulltulas renders the Gold Skulltulas grid");
const gsTab = byId["collection-switch"].children.find((b) => b.dataset.collection === "oot-skulltulas");
assert(gsTab.classList.contains("active"), "hashchange marks the Gold Skulltulas tab active");

locationStub.hash = "#tp-heartpieces";
windowHandlers.hashchange.forEach((fn) => fn());
assert(cards().length === 45, "hashchange to #tp-heartpieces renders the Twilight Princess grid");

// Unknown ids fall back to the first game and the hash self-heals.
locationStub.hash = "#not-a-game";
windowHandlers.hashchange.forEach((fn) => fn());
assert(cards().length === 13, "unknown hash falls back to the first game");
assert(locationStub.hash === "#zelda-hearts", "unknown hash is normalised to the fallback selection");

// A fresh load with a hash wins over the remembered selection.
store["zelda-tracker-game"] = "tp-heartpieces";
locationStub.hash = "#alttp-items";
ids.forEach((id) => { byId[id].handlers = {}; });
worldBtns.forEach((el) => { el.handlers = {}; });
statusBtns.forEach((el) => { el.handlers = {}; });
Object.keys(windowHandlers).forEach((k) => delete windowHandlers[k]);
byId["game-switch"].children = [];
byId["collection-switch"].children = [];
loadApp();
assert(cards().length === 38, "hash on load wins over the remembered selection");
assert(store["zelda-tracker-game"] === "alttp-items", "hash on load becomes the remembered selection");
assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker after hash-driven switches");

/* ------------------------------------------------------------------ *
 * Pre-rename ids fold onto the explicit "-heartpieces" ids           *
 * ------------------------------------------------------------------ */

// A browser that last ran the pre-rename app holds progress, a remembered
// selection and a pending sync delta under the bare game ids. Loading must
// fold all of it onto the renamed collections and clean up after itself.
delete store[ALttp_KEY]; // clean slate for the fold check
store["zelda-tracker-collected:alttp"] = "[1, 2]";
store["zelda-tracker-game"] = "oot";
store["zelda-tracker-sync-queue"] = JSON.stringify([{ collection: "alttp", item: "3", collected: true }]);
locationStub.hash = "";
ids.forEach((id) => { byId[id].handlers = {}; });
worldBtns.forEach((el) => { el.handlers = {}; });
statusBtns.forEach((el) => { el.handlers = {}; });
Object.keys(windowHandlers).forEach((k) => delete windowHandlers[k]);
byId["game-switch"].children = [];
byId["collection-switch"].children = [];
loadApp();
assert(store["zelda-tracker-collected:alttp-heartpieces"] === "[1, 2]",
  "old ALttP progress folds onto the renamed collection");
assert(store["zelda-tracker-collected:alttp"] === undefined,
  "the pre-rename progress key is removed");
assert(store["zelda-tracker-game"] === "oot-heartpieces",
  "the remembered selection folds onto the renamed collection");
assert(cards().length === 36, "the renamed selection opens the OoT heart-pieces grid");
const queued = JSON.parse(store["zelda-tracker-sync-queue"] || "[]");
assert(queued.length === 1 && queued[0].collection === "alttp-heartpieces",
  "a pending sync delta under an old id is renamed");

// An old bookmark (#tp) opens the renamed collection and rewrites itself.
locationStub.hash = "#tp";
ids.forEach((id) => { byId[id].handlers = {}; });
worldBtns.forEach((el) => { el.handlers = {}; });
statusBtns.forEach((el) => { el.handlers = {}; });
Object.keys(windowHandlers).forEach((k) => delete windowHandlers[k]);
byId["game-switch"].children = [];
byId["collection-switch"].children = [];
loadApp();
assert(cards().length === 45, "a legacy #tp bookmark opens Twilight Princess");
assert(locationStub.hash === "#tp-heartpieces", "the legacy bookmark self-heals to the renamed id");
assert(store["zelda-tracker-game"] === "tp-heartpieces", "the legacy bookmark becomes the remembered selection");

/* ------------------------------------------------------------------ *
  * Switch to The Wind Waker, The Minish Cap and Skyward Sword pieces *
  * ------------------------------------------------------------------ */

const TWW_KEY = "zelda-tracker-collected:tww-heartpieces";
const SS_KEY = "zelda-tracker-collected:ss-heartpieces";

// The section above left Twilight Princess open after its reload; re-read the
// game row and pick The Wind Waker.
const twwGameBtn = byId["game-switch"].children[3];
assert(twwGameBtn.textContent === "The Wind Waker" &&
  twwGameBtn.querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/tww.png",
  "The Wind Waker game tab shows its label and nav icon");
twwGameBtn.click();

assert(byId["collection-switch"].children.length === 5 &&
  byId["collection-switch"].children.map((c) => c.dataset.collection).join(",") ===
    "tww-heartpieces,tww-shards,tww-charts,tww-upgrades,tww-items",
  "TWW collection switcher shows the five Wind Waker tabs");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "TWW Heart Pieces tab shows the heart-container emblem");
assert(byId["collection-switch"].children[3].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/upgrades.png",
  "TWW Upgrades tab shows the pouch emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for The Wind Waker");
assert(logo.getAttribute("src") === "assets/titles/tww.webp", "header logo switches to TWW artwork");
assert(cards().length === 44, "TWW grid renders 44 cards");
assert(byId["heart-row"].hidden === false && byId["heart-row"].children.length === 44,
  "TWW heart row renders 44 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(11, auto)",
  "TWW heart row lays out in 11 even columns (44 divides evenly)");
assert(byId["stats-total"].textContent === "/ 44", "TWW stats total reads / 44");
assert(byId["world-filter"].hidden === true, "world filter hidden for TWW");
assert(store["zelda-tracker-game"] === "tww-heartpieces", "TWW game persisted to localStorage");
assert(cards().every((c) => c.querySelectorAll(".tag").length === 0),
  "TWW cards carry no world tags");

// Lightbox: screenshot thumbnail, walkthrough text, no conditions on #1
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Forsaken Fortress",
  "TWW lightbox shows piece location");
assert(byId["lightbox-num"].textContent === "#01 of 44", "TWW lightbox number uses the 44-piece total");
assert(byId["lightbox-img"].getAttribute("width") === "400",
  "TWW lightbox image carries the screenshot's intrinsic width");
assert(byId["lightbox-conds"].hidden === true,
  "TWW piece #1 has no wiki conditions, so no conditions list is shown");
assert(byId["lightbox-desc"].textContent.length > 50,
  "TWW lightbox shows the walkthrough text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[TWW_KEY]).includes(1), "TWW progress persisted under its own key");
assert(JSON.parse(store[TP_KEY]).length === 1, "TP progress untouched by TWW toggle");
byId["lightbox-close"].click();

// Partial progress counts four pieces towards the next container
assert(byId["stats-note"].textContent.includes("1 of 4 pieces towards the next one"),
  "TWW progress note counts 4 pieces per container");

// A piece with a requirement renders its conditions as list items
cards()[39].click(); // piece #40 needs Treasure Chart #2
assert(byId["lightbox-conds"].hidden === false &&
  byId["lightbox-conds"].children.length === 1,
  "TWW piece #40 renders its Treasure Chart condition");
byId["lightbox-close"].click();

// Search within TWW
byId["search"].value = "windfall";
byId["search"].dispatch("input");
const windfallCount = cards().length;
assert(windfallCount > 0 && windfallCount < 44, `TWW search "windfall" narrows results (${windfallCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Container math at full progress: 44 pieces make 11 heart containers
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "44", "mark-all sets TWW count to 44");
assert(byId["stats-note"].textContent.includes("11 extra heart containers"),
  "44 TWW pieces make 11 heart containers");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 44/44");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears TWW progress");

// Switch to The Minish Cap
const TMC_KEY = "zelda-tracker-collected:tmc-heartpieces";
const tmcGameBtn = byId["game-switch"].children[4];
assert(tmcGameBtn.textContent === "The Minish Cap" &&
  tmcGameBtn.querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/tmc.png",
  "The Minish Cap game tab shows its label and nav icon");
tmcGameBtn.click();

assert(byId["collection-switch"].children.length === 4 &&
  byId["collection-switch"].children.map((c) => c.dataset.collection).join(",") ===
    "tmc-heartpieces,tmc-scrolls,tmc-upgrades,tmc-items",
  "TMC collection switcher shows the four Minish Cap tabs");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "TMC Heart Pieces tab shows the heart-container emblem");
assert(byId["collection-switch"].children[2].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/upgrades.png",
  "TMC Upgrades tab shows the pouch emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for The Minish Cap");
assert(logo.getAttribute("src") === "assets/titles/tmc.webp", "header logo switches to TMC artwork");
assert(cards().length === 44, "TMC grid renders 44 cards");
assert(byId["heart-row"].hidden === false && byId["heart-row"].children.length === 44,
  "TMC heart row renders 44 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(11, auto)",
  "TMC heart row lays out in 11 even columns (44 divides evenly)");
assert(byId["stats-total"].textContent === "/ 44", "TMC stats total reads / 44");
assert(byId["world-filter"].hidden === true, "world filter hidden for TMC");
assert(store["zelda-tracker-game"] === "tmc-heartpieces", "TMC game persisted to localStorage");
assert(cards().every((c) => c.querySelectorAll(".tag").length === 0),
  "TMC cards carry no world tags");

// Lightbox: piece art width, location, and no conditions on #1
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Minish Woods",
  "TMC lightbox shows piece location");
assert(byId["lightbox-num"].textContent === "#01 of 44", "TMC lightbox number uses the 44-piece total");
assert(byId["lightbox-img"].getAttribute("width") === "240",
  "TMC lightbox image carries the piece art's intrinsic width");
assert(byId["lightbox-conds"].hidden === true,
  "TMC piece #1 has no wiki conditions, so no conditions list is shown");
assert(byId["lightbox-desc"].textContent.length > 50,
  "TMC lightbox shows the walkthrough text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[TMC_KEY]).includes(1), "TMC progress persisted under its own key");
assert(JSON.parse(store[TWW_KEY]).length === 0, "TWW progress untouched by TMC toggle");
byId["lightbox-close"].click();

// Partial progress counts four pieces towards the next container
assert(byId["stats-note"].textContent.includes("1 of 4 pieces towards the next one"),
  "TMC progress note counts 4 pieces per container");

// The wiki joins piece #25's requirements with a semicolon and repeats the
// verb; both halves still render as separate condition list items
cards()[24].click(); // piece #25 needs Flippers, then Roc's Cape (PAL)
assert(byId["lightbox-conds"].hidden === false &&
  byId["lightbox-conds"].children.length === 2,
  "TMC piece #25 renders both of its wiki conditions");
byId["lightbox-close"].click();

// Search within TMC
byId["search"].value = "Minish Village";
byId["search"].dispatch("input");
const minishVillageCount = cards().length;
assert(minishVillageCount > 0 && minishVillageCount < 44,
  `TMC search "Minish Village" narrows results (${minishVillageCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Container math at full progress: 44 pieces make 11 heart containers
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "44", "mark-all sets TMC count to 44");
assert(byId["stats-note"].textContent.includes("11 extra heart containers"),
  "44 TMC pieces make 11 heart containers");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 44/44");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears TMC progress");

// The Minish Cap wiki folds equipment and inventory into one Items page.
// Its Bomb Bag, Wallet and Quiver galleries are image-only sections that the
// Upgrades tab covers; the Items tab here carries the Equipment and
// Inventory sections the Upgrades tab leaves out.
const TMC_ITEMS_KEY = "zelda-tracker-collected:tmc-items";
const tmcItemsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "tmc-items");
assert(tmcItemsBtn !== undefined && tmcItemsBtn.querySelector(".tab-label").textContent === "Items",
  "TMC collection switcher offers the Items tab");
tmcItemsBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for TMC items");
assert(logo.getAttribute("src") === "assets/titles/tmc.webp",
  "header logo keeps TMC artwork for its Items tab");
assert(cards().length === 26, "TMC items grid renders 26 cards");
assert(tmcItemsBtn.querySelector(".collection-icon")?.getAttribute("src") === "assets/icons/items.png",
  "TMC Items tab shows the slingshot emblem");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for TMC items");
assert(byId["stats-total"].textContent === "/ 26", "TMC items stats total reads / 26");
assert(byId["stats-label"].textContent === "Items", "stats label switches to Items");
assert(byId["result-count"].textContent.includes("items"), "result count says items");
assert(byId["world-filter"].hidden === true, "world filter hidden for TMC items");
assert(store["zelda-tracker-game"] === "tmc-items", "TMC items game persisted to localStorage");

// No given-by-default pieces: Smith's Sword is an opening story gift rather
// than something Link starts with, so every card carries its heart toggle.
assert(byId["count-collected"].textContent === "0", "TMC items start with nothing collected");
assert(cards().every((c) => c.querySelector(".card-heart") !== null),
  "every TMC item card carries a heart toggle");

// Every item card carries exactly one category tag: Equipment, Inventory or
// Bottles (the four bottles come from the wiki's dedicated Bottles page).
assert(cards().every((c) => {
  const tags = c.querySelectorAll(".tag");
  return tags.length === 1 &&
    (tags[0].textContent === "Equipment" || tags[0].textContent === "Inventory" ||
     tags[0].textContent === "Bottles");
}), "every TMC item card carries an Equipment, Inventory or Bottles category tag");

// TMC item art is GBA pixel art, so thumbnails keep the pixelated treatment.
const tmcItemThumbImg = cards()[0].querySelector(".card-thumb")
  .children.find((c) => c.tagName === "IMG");
assert(tmcItemThumbImg.classList.contains("pixelated"),
  "TMC items are pixel art and keep the pixelated treatment");

// The four bottles are appended after the tracked items and come from the
// wiki's dedicated Bottles page, which only carries screenshots: the cards
// show the shared bottle sprite as a centred pixel-art thumbnail, and the
// location screenshots move to the lightbox.
const tmcBottleCards = cards().slice(22);
assert(tmcBottleCards.length === 4, "the last four TMC item cards are the bottles");
assert(tmcBottleCards.map((c) => c.querySelector(".card-loc").textContent).join("|") ===
  "Trilby Highlands Bottle|Lake Hylia Bottle|Eastern Hills Bottle|Lon Lon Ranch Bottle",
  "the four bottles are named after the places they are found");
assert(tmcBottleCards.every((c) => c.querySelector(".tag").textContent === "Bottles"),
  "each bottle card carries the Bottles category tag");
assert(tmcBottleCards.every((c) => c.querySelector(".card-thumb").classList.contains("sprite")),
  "bottle cards show the bottle sprite in the centred sprite layout");
assert(tmcBottleCards.every((c) => {
  const img = c.querySelector(".card-thumb").children.find((ch) => ch.tagName === "IMG");
  return img.classList.contains("pixelated") &&
    img.src === "assets/hearts/tmc-items/bottle.png";
}), "every bottle card shows the same pixel-art bottle sprite");

// Search within TMC items: the two boomerangs are the only "boomerang" hits
byId["search"].value = "boomerang";
byId["search"].dispatch("input");
assert(cards().length === 2,
  "TMC items search \"boomerang\" finds the Boomerang and the Magical Boomerang");
byId["search"].value = "";
byId["search"].dispatch("input");

// Lightbox: sprite styling with the pixelated treatment, description, no conditions
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Smith's Sword",
  "TMC items lightbox shows the item name");
assert(byId["lightbox-img"].classList.contains("sprite") &&
  byId["lightbox-img"].classList.contains("pixelated"),
  "TMC items lightbox image is pixel art in the sprite layout");
assert(byId["lightbox-img"].src === "assets/hearts/tmc-items/smith-s-sword.png",
  "TMC items lightbox shows the item sprite");
assert(byId["lightbox-conds"].hidden === true, "TMC items lightbox hides the conditions list");
assert(byId["lightbox-desc"].textContent.length > 50, "TMC items lightbox shows a description");
byId["lightbox-close"].click();

// The bottle lightbox swaps to the location screenshot — full-bleed, not the
// sprite layout the card uses.
tmcBottleCards[0].click();
assert(byId["lightbox-img"].src === "assets/hearts/tmc-items/trilby-highlands-bottle.png",
  "the bottle lightbox shows the location screenshot");
assert(!byId["lightbox-img"].classList.contains("sprite"),
  "the bottle lightbox screenshot renders full-bleed, not in the sprite layout");
assert(byId["lightbox-location"].textContent === "Trilby Highlands Bottle",
  "the bottle lightbox names the bottle");
byId["lightbox-close"].click();

// Progress lives under its own key and mirrors nothing: the Upgrades tab
// covers the Bomb Bag, Wallet and Quiver galleries this Items list leaves
// out, so the two collections share no pieces.
const tmcItemHeart = cards()[0].querySelector(".card-heart");
tmcItemHeart.click();
assert(byId["count-collected"].textContent === "1", "toggling Smith's Sword collects it");
assert(JSON.parse(store[TMC_ITEMS_KEY]).includes(1), "TMC item progress persisted under its own key");
assert(JSON.parse(store[TMC_KEY]).length === 0,
  "TMC items toggle leaves the heart-pieces store untouched");

// Mark all and reset on TMC items
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "26", "mark-all sets TMC items count to 26");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 26/26");
assert(byId["complete-text"].textContent.includes("Items"),
  "completion banner uses the items collection name");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears TMC items progress");

// Tiger Scrolls: the Minish Cap's second collection tab — eight Blade Brother
// techniques. Cards carry each scroll's custom icon; the lightbox shows the
// per-scroll banner with the required-items / get-from / location lines.
const tmcScrollsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "tmc-scrolls");
assert(tmcScrollsBtn !== undefined && tmcScrollsBtn.querySelector(".tab-label").textContent === "Tiger Scrolls",
  "TMC collection switcher offers the Tiger Scrolls tab");
assert(tmcScrollsBtn.querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/scroll.png",
  "Tiger Scrolls tab shows the rolled-scroll emblem");
tmcScrollsBtn.click();

assert(cards().length === 8, "Tiger Scrolls grid renders 8 cards");
assert(cards().map((c) => c.querySelector(".card-loc").textContent).join("|") ===
  "Spin Attack|Sword Beam|Dash Attack|Peril Beam|Rock Breaker|Roll Attack|Down Thrust|Great Spin Attack",
  "the eight scrolls are named after the techniques they teach");
assert(cards().every((c) => c.querySelector(".card-thumb").classList.contains("sprite")),
  "scroll cards show the scroll sprite in the centred sprite layout");
const SCROLL_SLUGS = ["spin-attack", "sword-beam", "dash-attack", "peril-beam",
  "rock-breaker", "roll-attack", "down-thrust", "great-spin-attack"];
assert(cards().every((c, i) => {
  const img = c.querySelector(".card-thumb").children.find((ch) => ch.tagName === "IMG");
  return img.classList.contains("pixelated") &&
    img.src === `assets/hearts/tmc-scrolls/${SCROLL_SLUGS[i]}.png`;
}), "every scroll card shows its own custom scroll icon");

// Lightbox: the technique banner, full-bleed, with the three info lines.
cards()[0].click();
assert(byId["lightbox-img"].src === "assets/hearts/tmc-scrolls/spin-attack-banner.png",
  "the scroll lightbox shows the technique banner");
assert(!byId["lightbox-img"].classList.contains("sprite"),
  "the scroll lightbox banner renders full-bleed, not in the sprite layout");
assert(byId["lightbox-location"].textContent === "Spin Attack",
  "the scroll lightbox names the technique");
assert(byId["lightbox-conds"].children.length === 3 &&
  byId["lightbox-conds"].children[0].textContent === "Required Items: Smith's Sword",
  "the scroll lightbox lists the required items, get-from and location lines");
assert(byId["lightbox-desc"].textContent.length > 50,
  "the scroll lightbox shows the technique description");
byId["lightbox-close"].click();

/* ------------------------------------------------------------------ *
  * The Minish Cap — Upgrades                                         *
  * ------------------------------------------------------------------ */

// The wiki has no Minish Cap Upgrades page: the twelve pieces come from the
// Items page's Wallet, Quiver and Bomb Bag galleries, four tiers each. The
// Upgrades tab covers exactly the galleries the Items tab leaves out, so
// the two collections share no pieces and mirror nothing.
const TMC_UPG_KEY = "zelda-tracker-collected:tmc-upgrades";
const tmcUpgBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "tmc-upgrades");
assert(tmcUpgBtn !== undefined && tmcUpgBtn.querySelector(".tab-label").textContent === "Upgrades",
  "TMC collection switcher offers the Upgrades tab");
assert(tmcUpgBtn.querySelector(".tab-count").textContent === "0/12",
  "the Upgrades tab counts zero of twelve");
tmcUpgBtn.click();

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for TMC upgrades");
assert(logo.getAttribute("src") === "assets/titles/tmc.webp",
  "header logo keeps TMC artwork for its Upgrades tab");
assert(cards().length === 12, "TMC upgrades grid renders 12 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for TMC upgrades");
assert(byId["stats-total"].textContent === "/ 12", "TMC upgrades stats total reads / 12");
assert(byId["stats-label"].textContent === "Upgrades", "stats label switches to Upgrades");
assert(byId["result-count"].textContent.includes("upgrades"), "result count says upgrades");
assert(byId["world-filter"].hidden === true, "world filter hidden for TMC upgrades");
assert(store["zelda-tracker-game"] === "tmc-upgrades", "TMC upgrades game persisted to localStorage");

// No given-by-default pieces: the wallet, quiver and bomb bag all start
// empty, so progress starts at 0 and every card carries its heart toggle.
assert(byId["count-collected"].textContent === "0", "TMC upgrades start with nothing collected");
assert(cards().every((c) => c.querySelector(".card-heart") !== null),
  "every TMC upgrade card carries a heart toggle");

// Wallet, Quiver, Bomb Bag — base plus three upgrade tiers each, in gallery
// order, matching the wiki's Items page galleries.
assert(cards().map((c) => c.querySelector(".card-loc").textContent).join("|") ===
  "Wallet|Wallet (First Upgrade)|Wallet (Second Upgrade)|Wallet (Third Upgrade)|" +
  "Quiver|Quiver (First Upgrade)|Quiver (Second Upgrade)|Quiver (Third Upgrade)|" +
  "Bomb Bag|Bomb Bag (First Upgrade)|Bomb Bag (Second Upgrade)|Bomb Bag (Third Upgrade)",
  "the twelve upgrades are the wallet, quiver and bomb bag galleries in order");

// Every card carries exactly one category tag: Wallet, Quiver or Bomb Bag.
assert(cards().every((c) => {
  const tags = c.querySelectorAll(".tag");
  return tags.length === 1 &&
    (tags[0].textContent === "Wallet" || tags[0].textContent === "Quiver" ||
     tags[0].textContent === "Bomb Bag");
}), "every TMC upgrade card carries a Wallet, Quiver or Bomb Bag category tag");

// GBA pixel art: the centred sprite layout with crisp pixelated edges, like
// the items list.
assert(cards().every((c) => {
  const thumb = c.querySelector(".card-thumb");
  const img = thumb.children.find((ch) => ch.tagName === "IMG");
  return thumb.classList.contains("sprite") && img.classList.contains("pixelated");
}), "TMC upgrade thumbnails are pixel art in the centred sprite layout");

// Lightbox: upgrade name, pixelated sprite, description, no conditions.
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Wallet",
  "TMC upgrades lightbox shows the upgrade name");
assert(byId["lightbox-num"].textContent === "#01 of 12",
  "TMC upgrades lightbox number uses the 12-piece total");
assert(byId["lightbox-img"].classList.contains("sprite") &&
  byId["lightbox-img"].classList.contains("pixelated"),
  "TMC upgrades lightbox image is pixel art in the sprite layout");
assert(byId["lightbox-img"].src === "assets/hearts/tmc-upgrades/WalletMC.png",
  "TMC upgrades lightbox shows the wallet sprite");
assert(byId["lightbox-conds"].hidden === true, "TMC upgrades lightbox hides the conditions list");
assert(byId["lightbox-desc"].textContent.length > 50,
  "TMC upgrades lightbox shows a description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[TMC_UPG_KEY]).includes(1), "TMC upgrade progress persisted under its own key");
assert(JSON.parse(store[TMC_ITEMS_KEY]).length === 0,
  "TMC upgrades toggle leaves the items store untouched");

// No heart-container math: a plain progress note instead
assert(byId["stats-note"].textContent.includes("1 of 12 collected"),
  "TMC upgrades progress note is a plain count (no heart containers)");

// Search within TMC upgrades: the wallet family is the only "wallet" hit set
byId["search"].value = "wallet";
byId["search"].dispatch("input");
assert(cards().length === 4,
  "TMC upgrades search \"wallet\" finds the wallet and its three upgrades");
byId["search"].value = "";
byId["search"].dispatch("input");

// Mark all and reset on TMC upgrades
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "12", "mark-all sets TMC upgrades count to 12");
assert(byId["stats-note"].textContent === "100% done",
  "TMC upgrades note at full progress just says 100% done");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 12/12 upgrades");
assert(byId["complete-text"].textContent.includes("Upgrades"),
  "completion banner uses the upgrades collection name");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears TMC upgrades progress");
assert(!confirms[confirms.length - 1].includes("given by default"),
  "the TMC upgrades reset warning has no given-by-default pieces to keep");

// Switch to Skyward Sword
const ssGameBtn = byId["game-switch"].children[6];
assert(ssGameBtn.textContent === "Skyward Sword" &&
  ssGameBtn.querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/ss.png",
  "Skyward Sword game tab shows its label and nav icon");
ssGameBtn.click();

assert(byId["collection-switch"].children.length === 1 &&
  byId["collection-switch"].children[0].dataset.collection === "ss-heartpieces",
  "SS collection switcher shows only the Heart Pieces tab");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "SS Heart Pieces tab shows the heart-container emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for Skyward Sword");
assert(logo.getAttribute("src") === "assets/titles/ss.webp", "header logo switches to SS artwork");
assert(cards().length === 24, "SS grid renders 24 cards");
assert(byId["heart-row"].hidden === false && byId["heart-row"].children.length === 24,
  "SS heart row renders 24 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(12, auto)",
  "SS heart row lays out in 12 even columns (24 divides evenly)");
assert(byId["stats-total"].textContent === "/ 24", "SS stats total reads / 24");
assert(byId["world-filter"].hidden === true, "world filter hidden for SS");
assert(store["zelda-tracker-game"] === "ss-heartpieces", "SS game persisted to localStorage");
assert(JSON.parse(store[TWW_KEY]).length === 0 && JSON.parse(store[TP_KEY]).length === 1,
  "SS progress starts empty without touching other games' stores");

// Lightbox: screenshot thumbnail; piece #24 carries a wiki condition
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Faron Woods",
  "SS lightbox shows piece location");
assert(byId["lightbox-num"].textContent === "#01 of 24", "SS lightbox number uses the 24-piece total");
assert(byId["lightbox-conds"].hidden === true,
  "SS piece #1 has no wiki conditions, so no conditions list is shown");
assert(byId["lightbox-desc"].textContent.length > 50,
  "SS lightbox shows the walkthrough text as description");
byId["lightbox-close"].click();

cards()[23].click(); // piece #24 needs the Life Tree Fruit
assert(byId["lightbox-conds"].hidden === false &&
  byId["lightbox-conds"].children.length === 1,
  "SS piece #24 renders its Life Tree Fruit condition");
byId["lightbox-close"].click();

// Search within SS
byId["search"].value = "skyloft";
byId["search"].dispatch("input");
const skyloftCount = cards().length;
assert(skyloftCount > 0 && skyloftCount < 24, `SS search "skyloft" narrows results (${skyloftCount} cards)`);
byId["search"].value = "";
byId["search"].dispatch("input");

// Container math at full progress: the wiki's 24 pieces offer 6 containers
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "24", "mark-all sets SS count to 24");
assert(byId["stats-note"].textContent.includes("6 extra heart containers"),
  "24 SS pieces make 6 heart containers");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 24/24");
byId["btn-reset"].click();
assert(byId["count-collected"].textContent === "0", "reset clears SS progress");

/* ------------------------------------------------------------------ *
 * Switch to A Link Between Worlds — Heart Pieces (world filter)       *
 * ------------------------------------------------------------------ */

const ALBW_KEY = "zelda-tracker-collected:albw-heartpieces";
const MAIAMAI_KEY = "zelda-tracker-collected:albw-maiamai";
const ALBW_UPG_KEY = "zelda-tracker-collected:albw-upgrades";

const albwGameBtn = byId["game-switch"].children[7];
assert(albwGameBtn.textContent === "A Link Between Worlds" &&
  albwGameBtn.querySelectorAll(".game-icon")[0]?.getAttribute("src") === "assets/icons/albw.png",
  "A Link Between Worlds game tab shows its label and nav icon");
albwGameBtn.click();

assert(byId["collection-switch"].children.length === 4 &&
  byId["collection-switch"].children[0].dataset.collection === "albw-heartpieces" &&
  byId["collection-switch"].children[1].dataset.collection === "albw-maiamai" &&
  byId["collection-switch"].children[2].dataset.collection === "albw-upgrades" &&
  byId["collection-switch"].children[3].dataset.collection === "albw-items",
  "ALBW collection switcher shows Heart Pieces + Maiamai + Upgrades + Items");
assert(byId["collection-switch"].children[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "ALBW Heart Pieces tab shows the heart-container emblem");
assert(byId["collection-switch"].children[1].querySelector(".tab-label").textContent === "Maiamai" &&
  byId["collection-switch"].children[1].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/maiamai.png",
  "second ALBW tab is Maiamai with its emblem");

assert(document.title === "Zelda Tracker", "site title stays Zelda Tracker for A Link Between Worlds");
assert(logo.getAttribute("src") === "assets/titles/albw.webp", "header logo switches to ALBW artwork");
assert(cards().length === 28, "ALBW grid renders 28 cards");
assert(byId["heart-row"].children.length === 28, "ALBW heart row renders 28 mini-hearts");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(7, auto)",
  "ALBW heart row lays out in 7 even columns (28 divides evenly)");
assert(byId["stats-total"].textContent === "/ 28", "ALBW stats total reads / 28");
assert(store["zelda-tracker-game"] === "albw-heartpieces", "ALBW game persisted to localStorage");

// The two world buttons relabel themselves from the game's worlds map:
// ALBW splits its pieces across Hyrule and Lorule instead of light and dark.
assert(byId["world-filter"].hidden === false, "world filter visible for ALBW");
assert(worldBtns[1].dataset.world === "hyrule" && worldBtns[1].textContent === "Hyrule",
  "first world button relabels to Hyrule for ALBW");
assert(worldBtns[2].dataset.world === "lorule" && worldBtns[2].textContent === "Lorule",
  "second world button relabels to Lorule for ALBW");

worldBtns[1].click(); // Hyrule
assert(cards().length === 14, "Hyrule filter shows the first 14 pieces");
assert(cards().every((c) => c.querySelectorAll(".tag")[0].textContent === "Hyrule"),
  "every visible card carries the Hyrule tag");
worldBtns[2].click(); // Lorule
assert(cards().length === 14, "Lorule filter shows the next 14 pieces");
assert(cards().every((c) => c.querySelectorAll(".tag")[0].textContent === "Lorule"),
  "every visible card carries the Lorule tag");
worldBtns[0].click(); // back to all
assert(cards().length === 28, "clearing the world filter restores 28 cards");

// Lightbox: piece #1 — the Kakariko Village well
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Kakariko Village",
  "ALBW lightbox shows piece location");
assert(byId["lightbox-num"].textContent === "#01 of 28", "ALBW lightbox number uses the 28-piece total");
assert(byId["lightbox-conds"].hidden === true,
  "ALBW piece #1 has no wiki conditions, so no conditions list is shown");
assert(byId["lightbox-desc"].textContent.length > 50,
  "ALBW lightbox shows the walkthrough text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[ALBW_KEY]).includes(1), "ALBW progress persisted under its own key");
assert(JSON.parse(store[TP_KEY]).length === 1, "TP progress untouched by ALBW toggle");
byId["lightbox-close"].click();

// Container math: four pieces per heart container
assert(byId["stats-note"].textContent.includes("1 of 4 pieces"),
  "ALBW progress note counts 4 pieces per container");
byId["btn-reset"].click();
assert(JSON.parse(store[ALBW_KEY]).length === 0, "reset clears ALBW progress");

/* ------------------------------------------------------------------ *
 * ALBW — Maiamai (and the Great Spin Attack count sync)               *
 * ------------------------------------------------------------------ */

const maiamaiBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-maiamai");
assert(maiamaiBtn !== undefined && maiamaiBtn.querySelector(".tab-label").textContent === "Maiamai",
  "ALBW collection switcher offers the Maiamai tab");
maiamaiBtn.click();

assert(cards().length === 100, "Maiamai grid renders 100 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for Maiamai");
assert(byId["stats-total"].textContent === "/ 100", "Maiamai stats total reads / 100");
assert(byId["stats-label"].textContent === "Maiamai", "stats label switches to Maiamai");
assert(store["zelda-tracker-game"] === "albw-maiamai", "Maiamai game persisted to localStorage");
assert(cards().every((c) => c.querySelector(".card-heart") !== null),
  "every Maiamai card carries a heart toggle");

// Lightbox: the area as location, the requirement as a condition, the
// map-and-screenshot composite as the image
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Lake Hylia (Southeast Hyrule)",
  "Maiamai lightbox shows the area");
assert(byId["lightbox-num"].textContent === "#01 of 100", "Maiamai lightbox number uses the 100-piece total");
assert(byId["lightbox-conds"].children.length === 1 &&
  byId["lightbox-conds"].children[0].textContent === "Merge",
  "Maiamai lightbox lists the requirement as a condition");
assert(byId["lightbox-desc"].textContent.length > 50,
  "Maiamai lightbox shows the how-to-find text as description");
byId["lightbox-toggle"].click();
assert(JSON.parse(store[MAIAMAI_KEY]).includes(1), "Maiamai progress persisted under its own key");
// One Maiamai short of the threshold: Great Spin Attack stays locked.
assert(JSON.parse(store[ALBW_UPG_KEY] || "[]").length === 0,
  "one Maiamai leaves the Great Spin Attack locked");
byId["lightbox-close"].click();

// Mark all: the 100th Maiamai unlocks Great Spin Attack on the Upgrades tab.
byId["btn-all"].click();
assert(byId["count-collected"].textContent === "100", "mark-all sets Maiamai count to 100");
assert(byId["complete-banner"].hidden === false, "completion banner appears at 100/100");
assert(byId["complete-text"].textContent.includes("Maiamai"),
  "completion banner uses the Maiamai collection name");
assert(JSON.parse(store[ALBW_UPG_KEY]).includes(17),
  "all 100 Maiamai unlock the Great Spin Attack on the Upgrades store");
const albwUpgTab = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-upgrades");
assert(albwUpgTab.querySelector(".tab-count").textContent === "1/20",
  "the Upgrades tab counts the unlocked Great Spin Attack");

/* ------------------------------------------------------------------ *
 * ALBW — Upgrades (the derived Great Spin Attack)                     *
 * ------------------------------------------------------------------ */

const albwUpgBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-upgrades");
assert(albwUpgBtn !== undefined && albwUpgBtn.querySelector(".tab-label").textContent === "Upgrades",
  "ALBW collection switcher offers the Upgrades tab");
albwUpgBtn.click();

assert(cards().length === 20, "ALBW Upgrades grid renders 20 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for ALBW Upgrades");
assert(byId["stats-total"].textContent === "/ 20", "ALBW Upgrades stats total reads / 20");
assert(byId["stats-label"].textContent === "Upgrades", "stats label switches to Upgrades");
assert(store["zelda-tracker-game"] === "albw-upgrades", "ALBW Upgrades game persisted to localStorage");

// The Great Spin Attack is derived state: no heart toggle on its card, and
// the lightbox explains the lock instead of offering a control.
assert(byId["count-collected"].textContent === "1",
  "Upgrades progress counts only the unlocked Great Spin Attack");
const gsaCard = cards().find((c) => c.dataset.id === "17");
assert(gsaCard.querySelector(".card-heart") === null,
  "the Great Spin Attack's card carries no heart toggle");
assert(gsaCard.classList.contains("collected"),
  "the Great Spin Attack's card reads as collected once the Maiamai are all in");
gsaCard.click();
assert(byId["lightbox-toggle"].getAttribute("aria-disabled") === "true" &&
  byId["lightbox-toggle"].textContent === "\u2713 Collected \u2014 all 100 Maiamai",
  "the unlocked Great Spin Attack's lightbox toggle states the condition");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "1",
  "the derived lightbox toggle changes nothing");
byId["lightbox-close"].click();

// Falling back below the threshold relocks it: reset the Maiamai and the
// Great Spin Attack's derived state disappears with them.
const maiamaiBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-maiamai");
maiamaiBtn2.click();
byId["btn-reset"].click();
assert(JSON.parse(store[MAIAMAI_KEY]).length === 0, "reset clears Maiamai progress");
assert(JSON.parse(store[ALBW_UPG_KEY]).length === 0,
  "reset relocks the Great Spin Attack on the Upgrades store");
const albwUpgBtn2 = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-upgrades");
albwUpgBtn2.click();
const gsaCard2 = cards().find((c) => c.dataset.id === "17");
assert(gsaCard2.querySelector(".card-heart") === null,
  "the locked Great Spin Attack still carries no heart toggle");
assert(!gsaCard2.classList.contains("collected"),
  "the Great Spin Attack reads as not collected below the threshold");
gsaCard2.click();
assert(byId["lightbox-toggle"].getAttribute("aria-disabled") === "true" &&
  byId["lightbox-toggle"].textContent === "\u2661 Locked \u2014 collect 100 Maiamai",
  "the locked Great Spin Attack's lightbox toggle explains the requirement");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "0",
  "the locked lightbox toggle changes nothing");
byId["lightbox-close"].click();

/* ------------------------------------------------------------------ *
 * ALBW — Items                                                        *
 * ------------------------------------------------------------------ */

const albwItemsBtn = byId["collection-switch"].children.find((b) => b.dataset.collection === "albw-items");
assert(albwItemsBtn !== undefined && albwItemsBtn.querySelector(".tab-label").textContent === "Items",
  "ALBW collection switcher offers the Items tab");
albwItemsBtn.click();

assert(cards().length === 12, "ALBW Items grid renders 12 cards");
assert(byId["heart-row"].hidden === true, "heart-row tracker hidden for ALBW Items");
assert(byId["stats-total"].textContent === "/ 12", "ALBW Items stats total reads / 12");
assert(byId["stats-label"].textContent === "Items", "stats label switches to Items");
assert(byId["world-filter"].hidden === true, "world filter hidden for ALBW Items");
assert(store["zelda-tracker-game"] === "albw-items", "ALBW Items game persisted to localStorage");

// The twelve tracked headings of the page's Items section, in page order;
// Bombs, Foul Fruit, Hint Glasses and Scoot Fruit stay out.
assert(cards().map((c) => c.querySelector(".card-loc").textContent).join("|") ===
  "Boomerang|Bottles (5)|Bow|Bow of Light|Bug Net|Fire Rod|Hammer|Hookshot|Ice Rod|Lamp|Sand Rod|Tornado Rod",
  "the twelve tracked items render in page order");
// The collection is already named Items, so no card repeats it as a tag —
// and with no world dimension there is no world tag either.
assert(cards().every((c) => c.querySelectorAll(".tag").length === 0),
  "ALBW item cards carry no tags at all");
// Smooth 3DS renders: centred sprite layout without the pixelated treatment.
assert(cards().every((c) => {
  const thumb = c.querySelector(".card-thumb");
  const img = thumb.children.find((ch) => ch.tagName === "IMG");
  return thumb.classList.contains("sprite") && !img.classList.contains("pixelated");
}), "ALBW item thumbnails use the centred sprite layout without pixelation");

// Lightbox: item name, sprite image, description on the three prose items
cards()[1].click(); // Bottles (5) — one of the three with walkthrough prose
assert(byId["lightbox-location"].textContent === "Bottles (5)",
  "items lightbox shows the item name");
assert(byId["lightbox-img"].classList.contains("sprite"),
  "items lightbox image gets the sprite class");
assert(byId["lightbox-desc"].textContent.length > 50,
  "the prose item shows its description");
byId["lightbox-close"].click();

/* ------------------------------------------------------------------ *
 * The status filter survives collection switches                      *
 * ------------------------------------------------------------------ */

// All / Collected / Remaining is view state: picking Remaining on one
// collection and moving to another must keep Remaining picked, in the
// same game and across game groups. Search and world filters still reset.
byId["game-switch"].children[1].click(); // A Link to the Past -> Heart Pieces
assert(locationStub.hash === "#alttp-heartpieces", "game tab opens its first collection");

statusBtns[2].click(); // Remaining
assert(statusBtns[2].classList.contains("active") &&
  statusBtns[2].getAttribute("aria-pressed") === "true",
  "Remaining is picked on Heart Pieces");
assert(cards().length === 24 - parseInt(byId["count-collected"].textContent, 10),
  "Remaining hides collected pieces on Heart Pieces");

// The carried-over filter must apply to the new collection, not just stay lit.
const itemsTab = byId["collection-switch"].children.find((b) => b.dataset.collection === "alttp-items");
assert(itemsTab !== undefined, "ALttP collection switcher offers the Items tab");
itemsTab.click();

assert(statusBtns[2].classList.contains("active") &&
  statusBtns[2].getAttribute("aria-pressed") === "true",
  "Remaining stays picked when switching collections");
assert(cards().every((c) => !c.classList.contains("collected")),
  "the Items grid respects the carried-over Remaining filter");
assert(cards().length === 38 - parseInt(byId["count-collected"].textContent, 10),
  "Remaining shows only the not-collected items");

// The sibling buttons still work on the new collection.
statusBtns[1].click(); // Collected
assert(cards().length === parseInt(byId["count-collected"].textContent, 10) &&
  cards().every((c) => c.classList.contains("collected")),
  "Collected filter shows exactly the collected pieces on Items");

// It also survives a game-group switch.
statusBtns[2].click(); // Remaining again
byId["game-switch"].children[2].click(); // Ocarina of Time -> Heart Pieces
assert(statusBtns[2].classList.contains("active"),
  "Remaining survives the switch to another game");
assert(cards().length === 36 - parseInt(byId["count-collected"].textContent, 10),
  "Remaining applies to the OoT grid too");

// Tidy up: back to All.
statusBtns[0].click();
assert(cards().length === 36, "All filter restores the full OoT grid");

/* ------------------------------------------------------------------ *
 * The Legend of Zelda — the first game in the switcher                *
 * ------------------------------------------------------------------ */

byId["game-switch"].children[0].click(); // The Legend of Zelda

assert(byId["active-game"].textContent === "The Legend of Zelda",
  "the narrow-screen game name line names the first game");
assert(logo.getAttribute("src") === "assets/titles/zelda.webp" &&
  logo.alt === "The Legend of Zelda" && logo.hidden === false,
  "header logo shows the original Legend of Zelda artwork");

// Three collections in order: Heart Containers, Triforce Shards, Items
const zeldaTabs = byId["collection-switch"].children;
assert(zeldaTabs.length === 3 &&
  zeldaTabs.map((b) => b.dataset.collection).join(",") ===
    "zelda-hearts,zelda-shards,zelda-items",
  "Zelda offers Heart Containers + Triforce Shards + Items in order");
assert(zeldaTabs[0].classList.contains("active"),
  "Heart Containers tab active by default for Zelda");
assert(zeldaTabs[0].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/heartpiece.png",
  "Heart Containers tab shows the heart-container emblem");
assert(zeldaTabs[1].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/triforce.png",
  "Triforce Shards tab shows the full-Triforce emblem");
assert(zeldaTabs[2].querySelectorAll(".collection-icon")[0]?.getAttribute("src") === "assets/icons/items.png",
  "Items tab shows the items emblem");

// Heart Containers: the default collection — 13 plain containers, boss drops
// then First Quest secrets
assert(cards().length === 13, "Heart Containers grid renders 13 containers");
assert(byId["result-count"].textContent === "Showing all 13 heart containers",
  "result count uses the heart containers plural label");
assert(byId["world-filter"].hidden === true, "world filter hidden for Zelda");
assert(byId["triforce"].hidden === true, "Triforce meter hidden outside the shard collection");

// Heart row: Link's full health — the 3 hearts he starts the game with plus
// the 13 collectible containers, laid out 8 across
assert(byId["heart-row"].hidden === false && byId["heart-row"].children.length === 16,
  "Zelda heart row renders 16 mini-hearts — 3 starting hearts plus 13 containers");
assert(byId["heart-row"].style.gridTemplateColumns === "repeat(8, auto)",
  "Zelda heart row lays out 8 hearts per row");

const zeldaRow = byId["heart-row"].children;
assert([0, 1, 2].every((i) => zeldaRow[i].classList.contains("full")) &&
  zeldaRow.slice(3).every((h) => !h.classList.contains("full")),
  "the 3 starting hearts are lit and every container heart starts dark");

// Boss cards carry their dungeon's boss-fight screenshot — a full-bleed
// NES capture, not the old shared emblem and not a centred sprite
const heartThumb = cards()[0].querySelector(".card-thumb")
  .children.find((c) => c.tagName === "IMG");
assert(heartThumb.src === "assets/hearts/zelda-hearts/Aquamentus-Eagle-LoZ.png",
  "first container card shows its dungeon's boss-fight screenshot");
assert(!cards()[0].querySelector(".card-thumb").classList.contains("sprite"),
  "container screenshots render full-bleed, not as centred sprites");
assert(heartThumb.classList.contains("pixelated"),
  "NES container screenshots keep the pixelated treatment");
assert(cards()[0].querySelector(".card-loc").textContent === "Level 1: The Eagle",
  "first container is the Level 1 boss drop");
cards()[0].click();
assert(byId["lightbox-conds"].hidden === true,
  "boss container lightbox hides the conditions section");
byId["lightbox-close"].click();

// Secret heart #9: the wiki's First Quest caption and condition
assert(cards()[8].querySelector(".card-loc").textContent === "Southeast Sea",
  "first secret container keeps its wiki location caption");
assert(cards()[8].querySelector(".card-cond").textContent === "Acquire Bombs",
  "secret container card shows its condition text");
cards()[8].click();
assert(byId["lightbox-conds"].children[0]?.textContent === "Acquire Bombs",
  "secret container lightbox lists the wiki condition");
byId["lightbox-close"].click();

// Collecting a container lights the next heart in the row; the 3 starting
// hearts stay lit underneath
cards()[0].querySelector(".card-heart").click();
assert(zeldaRow[3].classList.contains("full") &&
  !zeldaRow[4].classList.contains("full"),
  "collecting a container lights the next heart in the row");

// Triforce meter: stands in for the heart row on the shard collection —
// one golden triangle, built from eight clipped fill bands, starting empty.
zeldaTabs[1].click();
assert(byId["heart-row"].hidden === true, "heart row hidden for the shard collection");
const triforceBands = () => byId["triforce"].querySelectorAll(".triforce-band");
assert(byId["triforce"].hidden === false, "Triforce meter shown for the shard collection");
assert(triforceBands().length === 8, "Triforce meter built from 8 fill bands");
assert(triforceBands().every((b) => !b.classList.contains("full")),
  "Triforce meter starts fully unlit");

// Triforce Shards grid: one shard per Level 1–8 dungeon
assert(cards().length === 8, "grid renders the 8 Triforce Shards");
assert(byId["result-count"].textContent === "Showing all 8 Triforce Shards",
  "result count uses the Triforce Shards plural label");
assert(byId["stats-total"].textContent === "/ 8", "stats total reads / 8");

const shardThumb = cards()[0].querySelector(".card-thumb")
  .children.find((c) => c.tagName === "IMG");
assert(shardThumb.src === "assets/hearts/zelda-shards/Triforce-Shard-LoZ.png",
  "shard card shows the shared wiki shard sprite");
assert(shardThumb.classList.contains("pixelated"),
  "shard sprite keeps its pixelated treatment");
assert(cards()[0].querySelector(".card-loc").textContent === "Level 1: The Eagle",
  "first shard card is labelled by its dungeon");

// Shard lightbox: dungeon location, lore prose, no conditions section
cards()[0].click();
assert(byId["lightbox-location"].textContent === "Level 1: The Eagle",
  "shard lightbox shows the dungeon location");
assert(byId["lightbox-img"].classList.contains("sprite") &&
  byId["lightbox-img"].classList.contains("pixelated"),
  "shard lightbox art keeps the sprite treatment");
assert(byId["lightbox-conds"].hidden === true,
  "shard lightbox hides the empty conditions section");
assert(byId["lightbox-desc"].textContent.includes("Triforce of Wisdom"),
  "first shard carries the Triforce-of-Wisdom lore");
byId["lightbox-toggle"].click();
assert(JSON.parse(store["zelda-tracker-collected:zelda-shards"]).includes(1),
  "shard progress persists under its own key");
assert(triforceBands()[0].classList.contains("full") &&
  triforceBands().filter((b) => b.classList.contains("full")).length === 1,
  "the first collected shard lights the Triforce's bottom band");
byId["lightbox-close"].click();

// Items collection: 21 collectibles — Arrow and the Dungeon consumables are
// untracked — each tagged with its wiki section
zeldaTabs[2].click();
assert(byId["triforce"].hidden === true, "Triforce meter hidden outside the shard collection");
assert(byId["heart-row"].hidden === true, "heart row stays hidden for the items collection");
assert(cards().length === 21, "Items grid renders 21 collectibles");
assert(byId["result-count"].textContent === "Showing all 21 items",
  "result count uses the lowercase items plural");
assert(cards().every((c) => {
  const tags = c.querySelectorAll(".tag");
  return tags.length === 1 &&
    (tags[0].textContent === "Equipment" || tags[0].textContent === "Inventory");
}), "every item card carries an Equipment or Inventory category tag");

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll DOM tests passed.");

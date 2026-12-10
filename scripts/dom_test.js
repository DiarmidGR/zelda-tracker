// DOM smoke test: loads app.js against a minimal DOM shim and exercises
// rendering, filtering, toggling, persistence, game switching, and
// mark-all/reset for both games.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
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
  setAttribute(k, v) { this.attrs[k] = String(v); }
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
  "game-switch", "game-subtitle", "heart-row", "count-collected", "stats-total",
  "progress-bar", "progress-fill", "stats-note", "search", "world-filter",
  "result-count", "complete-banner", "complete-text", "grid", "no-results",
  "intro-text", "about-maps", "credit-link", "credit-date", "credit-note",
  "credit-maps-part", "btn-all", "btn-reset", "btn-export", "btn-import",
  "import-file", "lightbox", "lightbox-close", "lightbox-img", "lightbox-num",
  "lightbox-location", "lightbox-tags", "lightbox-conds", "lightbox-desc",
  "lightbox-toggle",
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
  title: "",
  createElement: (t) => new El(t),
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
const windowStub = {
  confirm: () => true,
  alert: (m) => alerts.push(m),
  Blob: class { constructor(parts) { this.parts = parts; } },
};
const urlStub = { createObjectURL: () => "blob:x", revokeObjectURL: () => {} };

/* ------------------------------------------------------------------ *
 * Load the real scripts                                                *
 * ------------------------------------------------------------------ */

new Function("window", fs.readFileSync(path.join(root, "assets/js/data.js"), "utf8"))(windowStub);

const appCode = fs.readFileSync(path.join(root, "assets/js/app.js"), "utf8");
const loadApp = () =>
  new Function("window", "document", "localStorage", "URL", appCode)(
    windowStub, document, localStorage, urlStub
  );
loadApp();

/* ------------------------------------------------------------------ *
 * Assertions — A Link to the Past (default game)                       *
 * ------------------------------------------------------------------ */

const grid = byId["grid"];
const cards = () => grid.querySelectorAll(".card");
const ALttp_KEY = "zelda-tracker-collected:alttp";
const TP_KEY = "zelda-tracker-collected:tp";

assert(document.title.includes("A Link to the Past"), "document title names the default game");
assert(byId["heart-row"].children.length === 24, "heart row renders 24 mini-hearts");
assert(cards().length === 24, "grid renders 24 cards");
assert(byId["result-count"].textContent.includes("24"), "result count mentions 24 pieces");
assert(byId["stats-total"].textContent === "/ 24", "stats total reads / 24");
assert(byId["intro-text"].textContent.length > 50, "intro text populated");
assert(byId["count-collected"].textContent === "0", "collected count starts at 0");
assert(byId["world-filter"].hidden === false, "world filter visible for ALttP");
assert(byId["about-maps"].children.length === 2, "about section shows 2 overview maps");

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
assert(byId["lightbox-conds"].children.length === 1, "lightbox conditions render as list items");
byId["lightbox-toggle"].click();
assert(byId["count-collected"].textContent === "1", "toggling in lightbox marks piece collected");
assert(byId["lightbox"]._shown === true, "lightbox stays open after toggle");
assert(JSON.parse(store[ALttp_KEY]).includes(1), "ALttP progress persisted under namespaced key");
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

const gameButtons = byId["game-switch"].children;
assert(gameButtons.length === 2, "game switcher renders one button per game");
gameButtons[1].click(); // Twilight Princess

assert(document.title.includes("Twilight Princess"), "title updates after switching game");
assert(cards().length === 45, "TP grid renders 45 cards");
assert(byId["heart-row"].children.length === 45, "TP heart row renders 45 mini-hearts");
assert(byId["stats-total"].textContent === "/ 45", "TP stats total reads / 45");
assert(byId["world-filter"].hidden === true, "world filter hidden for TP");
assert(byId["about-maps"].hidden === true && byId["about-maps"].children.length === 0,
  "TP has no overview maps");
assert(byId["count-collected"].textContent === "0", "TP progress starts empty");
assert(store["zelda-tracker-game"] === "tp", "selected game persisted to localStorage");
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
gameButtons[0].click();
assert(cards().length === 24 && byId["count-collected"].textContent === "0",
  "switching back to ALttP shows its own (reset) progress");
gameButtons[1].click();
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
loadApp();
assert(store["zelda-tracker-collected"] === undefined, "legacy storage key removed on load");
assert(store["zelda-tracker-game"] === "tp", "reload restores last selected game");
assert(cards().length === 45, "reload renders TP grid");
assert(byId["count-collected"].textContent === "1", "reload reads persisted TP progress");

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll DOM tests passed.");

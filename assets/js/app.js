/* Hyrule Heart Tracker — app logic.
 *
 * Multi-game tracker: renders the heart pieces for the selected game from
 * window.ZELDA_GAMES, wires up search / world / status filters, and persists
 * "collected" state per game in localStorage. Games without a light/dark
 * world dimension (e.g. Twilight Princess) simply hide the world filter.
 */
(function () {
  "use strict";

  var GAMES = window.ZELDA_GAMES;
  var STORE_PREFIX = "zelda-tracker-collected:";
  var LEGACY_STORE_KEY = "zelda-tracker-collected";
  var GAME_STORE_KEY = "zelda-tracker-game";

  /* ------------------------------------------------------------------ *
   * State                                                              *
   * ------------------------------------------------------------------ */

  var game = null;        // current game object
  var PIECES = [];        // heart pieces of the current game
  var pieceById = new Map(); // piece id -> piece, for the current game
  var hasWorld = false;   // does the current game have a light/dark dimension?
  var collected = new Set();
  var filters = { query: "", world: "all", status: "all" };

  function storeKey(g) { return STORE_PREFIX + g.id; }

  function findGame(id) {
    return GAMES.find(function (g) { return g.id === id; }) || null;
  }

  /* One-time migration: progress saved under the old single-game key
   * belongs to A Link to the Past. */
  function migrateLegacyProgress() {
    try {
      var legacy = localStorage.getItem(LEGACY_STORE_KEY);
      if (legacy === null) return;
      var alttp = findGame("alttp");
      if (alttp && localStorage.getItem(storeKey(alttp)) === null) {
        localStorage.setItem(storeKey(alttp), legacy);
      }
      localStorage.removeItem(LEGACY_STORE_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  function loadCollected(g) {
    try {
      var raw = JSON.parse(localStorage.getItem(storeKey(g)));
      if (Array.isArray(raw)) {
        var valid = {};
        g.heartPieces.forEach(function (p) { valid[p.id] = true; });
        // keep only ids that exist, drop anything stale
        var kept = raw.filter(function (id) { return valid[id] === true; });
        return new Set(kept);
      }
    } catch (e) { /* corrupted storage — start fresh */ }
    return new Set();
  }

  function saveCollected() {
    try {
      localStorage.setItem(storeKey(game), JSON.stringify(Array.from(collected)));
    } catch (e) { /* storage unavailable (private mode etc.) */ }
  }

  /* ------------------------------------------------------------------ *
   * DOM refs                                                           *
   * ------------------------------------------------------------------ */

  var $ = function (id) { return document.getElementById(id); };

  var elGameSwitch = $("game-switch");
  var elSubtitle = $("game-subtitle");
  var elHeartRow = $("heart-row");
  var elCount = $("count-collected");
  var elStatsTotal = $("stats-total");
  var elProgressBar = $("progress-bar");
  var elProgressFill = $("progress-fill");
  var elStatsNote = $("stats-note");
  var elSearch = $("search");
  var elWorldFilter = $("world-filter");
  var elResultCount = $("result-count");
  var elBanner = $("complete-banner");
  var elCompleteText = $("complete-text");
  var elGrid = $("grid");
  var elNoResults = $("no-results");
  var elIntro = $("intro-text");
  var elAboutMaps = $("about-maps");
  var elCreditLink = $("credit-link");
  var elCreditDate = $("credit-date");
  var elCreditNote = $("credit-note");
  var elCreditMapsPart = $("credit-maps-part");
  var elBtnAll = $("btn-all");
  var elImportFile = $("import-file");

  var elLightbox = $("lightbox");
  var elLbImg = $("lightbox-img");
  var elLbNum = $("lightbox-num");
  var elLbLocation = $("lightbox-location");
  var elLbTags = $("lightbox-tags");
  var elLbConds = $("lightbox-conds");
  var elLbDesc = $("lightbox-desc");
  var elLbToggle = $("lightbox-toggle");

  var lightboxPiece = null;
  var gameButtons = [];
  var worldButtons = [];
  var statusButtons = [];

  document.querySelectorAll("[data-world]").forEach(function (b) { worldButtons.push(b); });
  document.querySelectorAll("[data-status]").forEach(function (b) { statusButtons.push(b); });
  /* ------------------------------------------------------------------ *
   * Rendering                                                          *
   * ------------------------------------------------------------------ */

  // "1 heart container" / "3 heart containers"
  function plural(count, noun) {
    return count + " " + noun + (count === 1 ? "" : "s");
  }

  // Light/dark world tag; shared by the card and lightbox renderers.
  // Returns null for games without a world dimension.
  function worldTag(piece) {
    if (!piece.world) return null;
    var span = document.createElement("span");
    span.className = "tag " + piece.world;
    span.textContent = piece.world === "light" ? "Light World" : "Dark World";
    return span;
  }

  // Heart row: one little heart per piece, filled as you collect.
  function buildHeartRow() {
    elHeartRow.textContent = "";
    for (var i = 0; i < PIECES.length; i++) {
      var span = document.createElement("span");
      span.className = "mini-heart";
      span.setAttribute("aria-hidden", "true");
      span.textContent = "\u2665"; // ♥
      elHeartRow.appendChild(span);
    }
  }

  // Accessible label for the quick-toggle heart button on a card.
  function heartLabel(piece, isCollected) {
    return "Heart piece " + piece.id + " (" + piece.location + "): " +
      (isCollected
        ? "collected — activate to mark as not collected"
        : "not collected — activate to mark as collected");
  }

  // Single source of truth for everything on a card that depends on the
  // collected state. Applied when the card is built and re-applied in
  // place whenever the collected set changes.
  function applyCardState(card, piece) {
    var isCollected = collected.has(piece.id);
    card.classList.toggle("collected", isCollected);
    card.setAttribute("aria-label",
      "Heart piece " + piece.id + ": " + piece.location +
      (isCollected ? " (collected)" : " (not collected)") +
      ". Press Enter for details.");

    var heart = card.querySelector(".card-heart");
    heart.textContent = isCollected ? "\u2665" : "\u2661"; // ♥ / ♡
    heart.setAttribute("aria-pressed", String(isCollected));
    heart.setAttribute("aria-label", heartLabel(piece, isCollected));
  }

  // Re-apply card state without re-rendering the grid, so keyboard focus
  // stays on the control the user just activated.
  function syncCardStates() {
    elGrid.querySelectorAll(".card").forEach(function (card) {
      var piece = pieceById.get(Number(card.dataset.id));
      if (piece) applyCardState(card, piece);
    });
  }

  function makeCard(piece) {
    var card = document.createElement("article");
    card.className = "card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.dataset.id = String(piece.id);

    var thumbWrap = document.createElement("div");
    thumbWrap.className = "card-thumb";
    var img = document.createElement("img");
    img.src = piece.image;
    img.alt = "Heart piece " + piece.id + " thumbnail";
    img.loading = "lazy";
    thumbWrap.appendChild(img);

    // Quick-toggle heart in the corner: marks the piece collected without
    // opening the lightbox. stopPropagation keeps the card's own click
    // (open details) from firing.
    var heart = document.createElement("button");
    heart.type = "button";
    heart.className = "card-heart";
    heart.addEventListener("click", function (ev) {
      ev.stopPropagation();
      togglePiece(piece.id);
    });
    thumbWrap.appendChild(heart);

    var body = document.createElement("div");
    body.className = "card-body";

    var head = document.createElement("div");
    head.className = "card-head";

    var num = document.createElement("span");
    num.className = "card-num";
    num.textContent = "#" + String(piece.id).padStart(2, "0");

    head.appendChild(num);

    var tag = worldTag(piece);
    if (tag) head.appendChild(tag);

    var loc = document.createElement("p");
    loc.className = "card-loc";
    loc.textContent = piece.location;

    var conds = document.createElement("p");
    conds.className = "card-cond";
    conds.textContent = piece.conditionText;

    body.appendChild(head);
    body.appendChild(loc);
    body.appendChild(conds);

    card.appendChild(thumbWrap);
    card.appendChild(body);

    // Click opens the lightbox (the heart button stops propagation, so its
    // clicks never reach here). Enter / Space do the same for keyboard
    // users, but only when the key originates on the card itself.
    card.addEventListener("click", function () { openLightbox(piece); });
    card.addEventListener("keydown", function (ev) {
      if (ev.target !== card) return;
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        openLightbox(piece);
      }
    });

    applyCardState(card, piece);
    return card;
  }

  function matchesFilters(piece) {
    if (hasWorld && filters.world !== "all" && piece.world !== filters.world) return false;
    if (filters.status === "collected" && !collected.has(piece.id)) return false;
    if (filters.status === "remaining" && collected.has(piece.id)) return false;

    if (filters.query) {
      var q = filters.query;
      var haystack = (
        piece.location + " " +
        piece.conditionText + " " +
        (piece.description || "") + " " +
        (piece.world || "")
      ).toLowerCase();
      if (haystack.indexOf(q) === -1) return false;
    }
    return true;
  }

  function renderGrid() {
    elGrid.textContent = "";
    var visible = 0;
    var frag = document.createDocumentFragment();

    PIECES.forEach(function (piece) {
      if (matchesFilters(piece)) {
        frag.appendChild(makeCard(piece));
        visible++;
      }
    });

    elGrid.appendChild(frag);
    elNoResults.hidden = visible !== 0;
    elResultCount.textContent = visible === PIECES.length
      ? "Showing all " + PIECES.length + " heart pieces"
      : "Showing " + visible + " of " + PIECES.length + " heart pieces";
  }

  // Pure description of progress: full heart containers plus leftover pieces.
  // Twilight Princess needs 5 pieces per container; most games need 4.
  function containerNote(count, total, per) {
    var containers = Math.floor(count / per);
    var leftover = count % per;

    if (count === 0) {
      return "Nothing collected yet \u2014 get going!";
    }
    if (count < total) {
      return count + " of " + total + " collected \u2014 " +
        (containers > 0 ? plural(containers, "full heart container") + " and " : "") +
        leftover + " of " + per + " pieces towards the next one.";
    }
    if (leftover === 0) {
      return "All " + total + " collected \u2014 that's " +
        plural(containers, "extra heart container") + ". You are a hero!";
    }
    return "All " + total + " collected \u2014 that's " + containers +
      " heart containers plus " + plural(leftover, "spare piece") +
      ". You are a hero!";
  }

  function renderStats() {
    var count = collected.size;
    var total = PIECES.length;
    var pct = Math.round((count / total) * 100);

    elCount.textContent = count;
    elProgressFill.style.width = pct + "%";
    elProgressBar.setAttribute("aria-valuenow", String(count));
    elProgressBar.setAttribute("aria-valuetext",
      count + " of " + total + " heart pieces collected (" + pct + "%)");

    var hearts = elHeartRow.children;
    for (var i = 0; i < hearts.length; i++) {
      hearts[i].classList.toggle("full", i < count);
    }

    elStatsNote.textContent = containerNote(count, total, game.piecesPerContainer || 4);
    elBanner.hidden = count !== total;
  }

  function togglePiece(id) {
    if (collected.has(id)) collected.delete(id);
    else collected.add(id);
    saveCollected();
    renderStats();
    if (filters.status !== "all") {
      renderGrid(); // the collected set feeds the filter — re-derive what is shown
    } else {
      syncCardStates(); // in-place update keeps focus on the toggled control
    }
  }

  /* ------------------------------------------------------------------ *
   * Lightbox                                                           *
   * ------------------------------------------------------------------ */

  function openLightbox(piece) {
    lightboxPiece = piece;

    elLbImg.src = piece.image;
    elLbImg.alt = "Heart piece " + piece.id + " thumbnail";
    elLbNum.textContent = "#" + String(piece.id).padStart(2, "0") + " of " + PIECES.length;
    elLbLocation.textContent = piece.location;

    elLbTags.textContent = "";
    var tag = worldTag(piece);
    if (tag) elLbTags.appendChild(tag);

    if (piece.locationUrl) {
      var link = document.createElement("a");
      link.className = "tag link";
      link.href = piece.locationUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Zelda Dungeon \u2197";
      elLbTags.appendChild(link);
    }

    elLbConds.textContent = "";
    (piece.conditions && piece.conditions.length ? piece.conditions : [piece.conditionText || "None"])
      .forEach(function (cond) {
        var li = document.createElement("li");
        li.textContent = cond;
        elLbConds.appendChild(li);
      });
    elLbDesc.textContent = piece.description || "";
    elLbDesc.hidden = !piece.description;

    updateLightboxToggle();
    elLightbox.showModal();
  }

  function updateLightboxToggle() {
    var isCollected = collected.has(lightboxPiece.id);
    elLbToggle.textContent = isCollected
      ? "\u2713 Collected \u2014 mark as not collected"
      : "\u2661 Mark as collected";
    elLbToggle.setAttribute("aria-pressed", String(isCollected));
  }

  $("lightbox-close").addEventListener("click", function () {
    elLightbox.close();
  });
  elLightbox.addEventListener("click", function (ev) {
    // Close when clicking the backdrop (the dialog element itself).
    if (ev.target === elLightbox) elLightbox.close();
  });
  elLbToggle.addEventListener("click", function () {
    togglePiece(lightboxPiece.id);
    updateLightboxToggle();
  });

  /* ------------------------------------------------------------------ *
   * Game switching                                                     *
   * ------------------------------------------------------------------ */

  function buildGameSwitch() {
    GAMES.forEach(function (g) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = g.title;
      b.dataset.game = g.id;
      b.addEventListener("click", function () { switchGame(g.id); });
      elGameSwitch.appendChild(b);
      gameButtons.push(b);
    });
  }

  function syncGameSwitch() {
    gameButtons.forEach(function (b) {
      var active = b.dataset.game === game.id;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  // Header / stats / about text that depends on the selected game.
  function applyGameChrome() {
    var total = PIECES.length;

    document.title = "Pieces of Heart \u2014 " + game.title + " Tracker";
    elSubtitle.textContent = game.title + " \u2014 collectible tracker";
    elStatsTotal.textContent = "/ " + total;
    elProgressBar.setAttribute("aria-valuemax", String(total));
    elBtnAll.setAttribute("title", "Mark all " + total + " pieces as collected");
    elCompleteText.textContent =
      "All " + total + " Pieces of Heart collected \u2014 every last one is yours!";
    elIntro.textContent = game.intro;
    elWorldFilter.hidden = !hasWorld;

    elAboutMaps.textContent = "";
    game.maps.forEach(function (m) {
      var figure = document.createElement("figure");
      var img = document.createElement("img");
      img.src = m.src;
      img.alt = m.alt;
      img.setAttribute("width", "256");
      img.setAttribute("height", "224");
      var cap = document.createElement("figcaption");
      cap.textContent = m.caption;
      figure.appendChild(img);
      figure.appendChild(cap);
      elAboutMaps.appendChild(figure);
    });
    elAboutMaps.hidden = game.maps.length === 0;

    elCreditLink.href = game.source;
    elCreditDate.textContent = game.retrieved;
    elCreditNote.textContent = game.creditNote || "";
    elCreditMapsPart.textContent =
      game.maps.length ? ", map screenshots and overview maps" : "";
  }

  function syncFilterButtons() {
    worldButtons.forEach(function (b) {
      var active = b.dataset.world === filters.world;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    statusButtons.forEach(function (b) {
      var active = b.dataset.status === filters.status;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  // Load the named game (falling back to the first game when the id is
  // unknown or missing) and rebuild every piece of game-dependent UI.
  function switchGame(id) {
    game = findGame(id) || GAMES[0];
    PIECES = game.heartPieces;
    pieceById = new Map(PIECES.map(function (p) { return [p.id, p]; }));
    hasWorld = PIECES.some(function (p) { return !!p.world; });

    try { localStorage.setItem(GAME_STORE_KEY, game.id); } catch (e) { /* ignore */ }

    collected = loadCollected(game);
    filters = { query: "", world: "all", status: "all" };
    elSearch.value = "";

    syncGameSwitch();
    syncFilterButtons();
    applyGameChrome();
    buildHeartRow();
    renderStats();
    renderGrid();
  }

  /* ------------------------------------------------------------------ *
   * Toolbar                                                            *
   * ------------------------------------------------------------------ */

  elSearch.addEventListener("input", function () {
    filters.query = elSearch.value.trim().toLowerCase();
    renderGrid();
  });

  worldButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      filters.world = btn.dataset.world;
      syncFilterButtons();
      renderGrid();
    });
  });

  statusButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      filters.status = btn.dataset.status;
      syncFilterButtons();
      renderGrid();
    });
  });

  elBtnAll.addEventListener("click", function () {
    PIECES.forEach(function (p) { collected.add(p.id); });
    saveCollected();
    renderStats();
    renderGrid();
  });

  $("btn-reset").addEventListener("click", function () {
    if (!window.confirm("Clear all progress for " + game.title +
        "? Every heart piece will be marked as not collected.")) return;
    collected.clear();
    saveCollected();
    renderStats();
    renderGrid();
  });

  /* ------------------------------------------------------------------ *
   * Export / import                                                    *
   * ------------------------------------------------------------------ */

  $("btn-export").addEventListener("click", function () {
    var payload = {
      app: "hyrule-heart-tracker",
      game: game.id,
      exported: new Date().toISOString(),
      collected: Array.from(collected).sort(function (a, b) { return a - b; }),
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "zelda-heart-progress-" + game.id + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  $("btn-import").addEventListener("click", function () {
    elImportFile.click();
  });

  elImportFile.addEventListener("change", function () {
    var file = elImportFile.files && elImportFile.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        // Only accept files this app exported — an unrelated JSON document
        // that happens to carry a "collected" array must never silently
        // overwrite progress.
        if (!parsed || parsed.app !== "hyrule-heart-tracker") {
          throw new Error("not a tracker export");
        }
        var ids = parsed.collected;
        if (!Array.isArray(ids)) throw new Error("missing collected array");
        // Exports from the old single-game version have no game field;
        // they belong to A Link to the Past.
        var target = findGame(parsed.game || "alttp");
        if (!target) throw new Error("unknown game");
        var validIds = new Set(target.heartPieces.map(function (p) { return p.id; }));
        var clean = Array.from(new Set(ids.map(Number)))
          .filter(function (id) { return validIds.has(id); });

        if (target !== game) switchGame(target.id);
        collected = new Set(clean);
        saveCollected();
        renderStats();
        renderGrid();
      } catch (e) {
        window.alert("Sorry, that file could not be read as Zelda heart progress.");
      } finally {
        elImportFile.value = "";
      }
    };
    reader.readAsText(file);
  });

  /* ------------------------------------------------------------------ *
   * Init                                                               *
   * ------------------------------------------------------------------ */

  migrateLegacyProgress();
  buildGameSwitch();

  var savedGameId = null;
  try { savedGameId = localStorage.getItem(GAME_STORE_KEY); } catch (e) { /* ignore */ }

  switchGame(savedGameId); // falls back to the first game when unset or stale
})();

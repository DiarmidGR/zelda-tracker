/* Zelda Tracker — app logic.
 *
 * Multi-game tracker: renders the collectibles (heart pieces or upgrades)
 * for the selected collection from window.ZELDA_GAMES, wires up search /
 * world / status filters, persists "collected" state per collection in
 * localStorage, and mirrors the selected collection in the URL hash so any
 * view can be bookmarked or shared. The switcher is two-tier: the first row
 * picks a game, the second picks one of that game's collections.
 * Games without a light/dark world dimension (e.g. Twilight Princess) simply
 * hide the world filter; collections without heart containers (e.g. the
 * Upgrades list) hide the heart-piece tracker and use a plain progress note.
 */
(function () {
  "use strict";

  var GAMES = window.ZELDA_GAMES;
  var STORE_PREFIX = "zelda-tracker-collected:";
  var LEGACY_STORE_KEY = "zelda-tracker-collected";
  var GAME_STORE_KEY = "zelda-tracker-game";

  /* The heart-piece collections used to carry the bare game id ("alttp",
   * "tp", "oot"); the explicit "-heartpieces" suffix now matches the other
   * collections ("alttp-upgrades", "oot-skulltulas"). Stored progress, the
   * remembered selection, pending sync deltas, old bookmarks and server
   * rows under the bare names are folded onto the new ids — see
   * migrateCollectionIds() and normalizeId(). */
  var LEGACY_COLLECTION_IDS = {
    alttp: "alttp-heartpieces",
    tp: "tp-heartpieces",
    oot: "oot-heartpieces",
  };

  function normalizeId(id) {
    return LEGACY_COLLECTION_IDS[id] || id;
  }

  /* ------------------------------------------------------------------ *
   * State                                                              *
   * ------------------------------------------------------------------ */

  var game = null;        // current game object
  var PIECES = [];        // collectibles of the current game
  var pieceById = new Map(); // piece id -> piece, for the current game
  var hasWorld = false;   // does the current game have a light/dark dimension?
  var collected = new Set();
  // Piece ids given to the player by default in the current collection (worn
  // from the outset, etc.). They always count as collected and refuse to be
  // toggled off; refreshed from game.defaultIds in switchGame().
  var defaultIds = new Set();
  var filters = { query: "", world: "all", status: "all" };
  // Nouns for the current game's collectibles ("heart pieces" vs "upgrades");
  // refreshed from game.labels in switchGame().
  var LBL = { item: "heart piece", itemPlural: "heart pieces", collection: "Pieces of Heart" };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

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
      var alttp = findGame("alttp-heartpieces");
      if (alttp && localStorage.getItem(storeKey(alttp)) === null) {
        localStorage.setItem(storeKey(alttp), legacy);
      }
      localStorage.removeItem(LEGACY_STORE_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  /* One-time migration for the collection-id rename: fold stored progress,
   * the remembered selection and any pending sync deltas from the bare game
   * ids onto the explicit "-heartpieces" ids, so nothing is lost. Old keys
   * are removed once folded; a newer key already present wins. */
  function migrateCollectionIds() {
    try {
      Object.keys(LEGACY_COLLECTION_IDS).forEach(function (old) {
        var oldKey = STORE_PREFIX + old;
        var newKey = STORE_PREFIX + LEGACY_COLLECTION_IDS[old];
        if (localStorage.getItem(oldKey) !== null && localStorage.getItem(newKey) === null) {
          localStorage.setItem(newKey, localStorage.getItem(oldKey));
        }
        localStorage.removeItem(oldKey);
      });
      var saved = localStorage.getItem(GAME_STORE_KEY);
      if (saved && LEGACY_COLLECTION_IDS[saved]) {
        localStorage.setItem(GAME_STORE_KEY, LEGACY_COLLECTION_IDS[saved]);
      }
      var queue = readQueue();
      var stale = queue.some(function (c) { return !!LEGACY_COLLECTION_IDS[c.collection]; });
      if (stale) {
        queue.forEach(function (c) { c.collection = normalizeId(c.collection); });
        writeQueue(queue);
      }
    } catch (e) { /* storage unavailable */ }
  }

  /* Pieces that also exist on another collection carry a "sync" reference
   * to the matching piece there (e.g. the Items tab's "Silver Arrow" and the
   * Upgrades tab's "Silver Arrows" are the same upgrade). Toggling either
   * copy mirrors the change onto the other so progress stays in step across
   * both tabs. */
  function syncPartnerOf(piece) {
    var ref = piece && piece.sync;
    if (!ref) return null;
    var g = findGame(ref.collection);
    if (!g) return null;
    var p = null;
    g.heartPieces.forEach(function (x) { if (x.id === ref.id) p = x; });
    return p ? { game: g, piece: p } : null;
  }

  // Read a collection's stored ids as a raw set (no validity filtering).
  function readStore(g) {
    try {
      var raw = JSON.parse(localStorage.getItem(storeKey(g)));
      return Array.isArray(raw) ? new Set(raw) : new Set();
    } catch (e) { return new Set(); }
  }

  function writeStore(g, ids) {
    try {
      localStorage.setItem(storeKey(g), JSON.stringify(Array.from(ids)));
    } catch (e) { /* storage unavailable (private mode etc.) */ }
  }

  // Mirror the current collection's collected state onto every partner
  // collection it shares pieces with: each synced piece's partner id follows
  // the same collected/not-collected state. Idempotent and cheap, so it can
  // run after every save.
  function mirrorSyncedIds(want) {
    var updates = {}; // collection id -> { game, pairs: [{to, on}] }
    PIECES.forEach(function (p) {
      var partner = syncPartnerOf(p);
      if (!partner) return;
      var cid = partner.game.id;
      if (!updates[cid]) updates[cid] = { game: partner.game, pairs: [] };
      updates[cid].pairs.push({ to: partner.piece.id, on: want.has(p.id) });
    });
    Object.keys(updates).forEach(function (cid) {
      var entry = updates[cid];
      var store = readStore(entry.game);
      entry.pairs.forEach(function (pair) {
        if (pair.on) store.add(pair.to);
        else store.delete(pair.to);
      });
      writeStore(entry.game, store);
    });
  }

  // Pieces that derive their collected state from another collection's
  // total carry a "countSync" reference (ALBW's Great Spin Attack unlocks
  // once all 100 Maiamai are collected). The state is computed from the
  // referenced collection — never stored or toggled by hand — so the UI
  // explains the lock instead of offering a control.
  function countSyncInfo(piece) {
    var ref = piece && piece.countSync;
    if (!ref) return null;
    var g = findGame(ref.collection);
    if (!g) return null;
    return { game: g, count: ref.count };
  }

  // How many of a collection's pieces are collected, read from its store.
  // Saves always write the store before anything derives from it, so the
  // store is the single source of truth here.
  function countCollectedIn(g) {
    var stored = readStore(g);
    var valid = {};
    g.heartPieces.forEach(function (p) { valid[p.id] = true; });
    var n = 0;
    stored.forEach(function (id) { if (valid[id] === true) n++; });
    return n;
  }

  function countSyncMet(piece) {
    var info = countSyncInfo(piece);
    if (!info) return false;
    return countCollectedIn(info.game) >= info.count;
  }

  // Mirror a just-saved collection onto the derived state of every
  // count-synced piece anywhere that points at it: collecting the 100th
  // Maiamai marks Great Spin Attack collected in the Upgrades store, and
  // falling back below the threshold clears it again. Derived pieces are
  // never hand-toggled, so the mirror only ever writes the derived value.
  function mirrorCountSources(saved) {
    GAMES.forEach(function (g) {
      if (g.id === saved.id) return;
      var store = null;
      var changed = false;
      g.heartPieces.forEach(function (p) {
        var ref = p.countSync;
        if (!ref || ref.collection !== saved.id) return;
        if (store === null) store = readStore(g);
        if (countCollectedIn(saved) >= ref.count) store.add(p.id);
        else store.delete(p.id);
        changed = true;
      });
      if (changed) writeStore(g, store);
    });
  }

  function loadCollected(g) {
    var kept = new Set();
    try {
      var raw = JSON.parse(localStorage.getItem(storeKey(g)));
      if (Array.isArray(raw)) {
        var valid = {};
        g.heartPieces.forEach(function (p) { valid[p.id] = true; });
        // keep only ids that exist, drop anything stale
        raw.forEach(function (id) { if (valid[id] === true) kept.add(id); });
      }
    } catch (e) { /* corrupted storage — start fresh */ }
    // Synced pieces inherit collected state from their partner collection so
    // the two tabs agree even when one store predates the pairing (e.g. an
    // upgrades save made before the Items tab existed).
    g.heartPieces.forEach(function (p) {
      var partner = syncPartnerOf(p);
      if (!partner || kept.has(p.id)) return;
      if (readStore(partner.game).has(partner.piece.id)) kept.add(p.id);
    });
    // Count-synced pieces derive from the referenced collection's total
    // rather than from this store: collected exactly when that collection
    // has reached the threshold, and removed when it has not — however the
    // store may have been written before the pairing existed.
    g.heartPieces.forEach(function (p) {
      if (!p.countSync) return;
      if (countSyncMet(p)) kept.add(p.id);
      else kept.delete(p.id);
    });
    // Pieces given by default count as collected no matter what the store
    // holds — the store only ever carries progress the player made, so old
    // saves and exports alike pick the defaults up from here.
    (g.defaultIds || []).forEach(function (id) { kept.add(id); });
    return kept;
  }

  function saveCollected() {
    writeStore(game, collected);
    mirrorSyncedIds(collected);
    mirrorCountSources(game); // derived pieces follow the just-saved collection's total
    queueSyncDiff(); // no-op for guests; queues the deltas a signed-in visitor just made
    flushQueue();
    updateCollectionCounts();
  }

  /* ------------------------------------------------------------------ *
   * Account sync                                                       *
   *                                                                    *
   * When a visitor is signed in (account.js dispatches "auth:signed-  *
   * in"), the server holds their collection and localStorage becomes  *
   * a cache of it. The rules:                                         *
   *  - on load the server's state wins, except for collections the   *
   *    account has never touched, where guest progress uploads       *
   *    instead of being overwritten                                  *
   *  - every local change is queued as a per-item delta and flushed  *
   *    immediately; unsent deltas survive reloads in SYNC_QUEUE_KEY, *
   *    so offline edits are never lost                               *
   *  - lastSynced records what the client believes the server holds, *
   *    so diffs only ever queue real changes                         *
   * ------------------------------------------------------------------ */

  var SYNC_QUEUE_KEY = "zelda-tracker-sync-queue";
  var signedIn = false;
  var lastSynced = null; // collection id -> Set of item ids believed to be on the server
  var flushInFlight = false;

  function readQueue() {
    try {
      var raw = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY));
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }

  function writeQueue(queue) {
    try {
      if (queue.length) localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
      else localStorage.removeItem(SYNC_QUEUE_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  // Queue one delta, superseding any pending delta for the same item — the
  // visitor's latest intent wins — and record it in lastSynced so the next
  // diff won't queue it again.
  function queueDelta(collectionId, itemId, on) {
    var queue = readQueue().filter(function (c) {
      return !(c.collection === collectionId && c.item === itemId);
    });
    queue.push({ collection: collectionId, item: itemId, collected: on });
    writeQueue(queue);
    if (lastSynced) {
      var set = lastSynced.get(collectionId);
      if (!set) { set = new Set(); lastSynced.set(collectionId, set); }
      if (on) set.add(itemId); else set.delete(itemId);
    }
  }

  // Send the queued deltas. On success the queue empties; on failure it
  // stays and retries on the next change or page load.
  function flushQueue() {
    if (!signedIn || flushInFlight) return;
    var queue = readQueue();
    if (!queue.length) return;
    flushInFlight = true;
    fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes: queue }),
    })
      .then(function (res) {
        if (!res.ok) throw new Error("sync rejected: " + res.status);
        writeQueue([]);
      })
      .catch(function () {
        /* offline or rejected — the queue stands and retries later */
      })
      .finally(function () { flushInFlight = false; });
  }

  // Diff every collection's local store against what the client believes the
  // server holds, queueing the differences. Runs after every save, so the
  // mirrored partner collections (ALttP upgrades <-> items) are covered too.
  function queueSyncDiff() {
    if (!signedIn || !lastSynced) return;
    GAMES.forEach(function (g) {
      var now = new Set();
      readStore(g).forEach(function (id) { now.add(String(id)); });
      var before = lastSynced.get(g.id) || new Set();
      now.forEach(function (id) {
        if (!before.has(id)) queueDelta(g.id, id, true);
      });
      before.forEach(function (id) {
        if (!now.has(id)) queueDelta(g.id, id, false);
      });
    });
  }

  // Wire-format ids are strings; the local stores carry the piece ids as
  // data.js declares them (numbers today). Convert back for storage,
  // dropping anything that doesn't belong to the collection.
  function toNativeIds(g, stringSet) {
    var byString = new Map();
    g.heartPieces.forEach(function (p) { byString.set(String(p.id), p.id); });
    var out = new Set();
    stringSet.forEach(function (s) {
      if (byString.has(s)) out.add(byString.get(s));
    });
    return out;
  }

  // Re-read the current collection from (possibly sync-updated) storage and
  // repaint — without disturbing search or filters the visitor may have set
  // while the sync was in flight.
  function refreshFromStore() {
    collected = loadCollected(game);
    buildHeartRow();
    renderStats();
    renderGrid();
    if (lightboxPiece) updateLightboxToggle();
  }

  // One-time reconciliation when the session is confirmed: pull the server's
  // state, apply it over the browser's cache, and upload guest progress into
  // collections the account has never touched.
  function startSync() {
    signedIn = true;
    // Baseline: what the visitor sees locally is what we believe the server
    // holds until the pull says otherwise — keeps edits made while the pull
    // is in flight diffable instead of lost.
    lastSynced = new Map();
    GAMES.forEach(function (g) {
      var set = new Set();
      readStore(g).forEach(function (id) { set.add(String(id)); });
      lastSynced.set(g.id, set);
    });

    fetch("/api/progress")
      .then(function (res) {
        if (!res.ok) throw new Error("progress pull failed: " + res.status);
        return res.json();
      })
      .then(function (data) {
        var server = (data && data.progress && typeof data.progress === "object")
          ? data.progress : {};
        // Rows saved before the collection-id rename carry the bare game
        // ids; fold them onto the explicit ones so server progress survives.
        Object.keys(server).forEach(function (k) {
          var next = LEGACY_COLLECTION_IDS[k];
          if (next && server[next] === undefined) server[next] = server[k];
        });
        var queue = readQueue();
        var changed = false;

        GAMES.forEach(function (g) {
          var serverSet = new Set(Array.isArray(server[g.id]) ? server[g.id].map(String) : []);
          // Deltas the queue still holds are the visitor's most recent
          // intent — they land on top of the server's state.
          var believed = new Set(serverSet);
          queue.forEach(function (c) {
            if (c.collection !== g.id) return;
            if (c.collected) believed.add(c.item); else believed.delete(c.item);
          });
          lastSynced.set(g.id, believed);

          var local = readStore(g);
          if (serverSet.size === 0 && local.size > 0) {
            // The account has never touched this collection: guest progress
            // uploads instead of being overwritten.
            local.forEach(function (id) { queueDelta(g.id, String(id), true); });
            return;
          }
          var localStr = new Set();
          local.forEach(function (id) { localStr.add(String(id)); });
          var differs = localStr.size !== believed.size;
          if (!differs) {
            localStr.forEach(function (id) { if (!believed.has(id)) differs = true; });
          }
          if (differs) {
            writeStore(g, toNativeIds(g, believed));
            changed = true;
          }
        });

        if (changed) refreshFromStore();
        flushQueue();
      })
      .catch(function () {
        /* offline: the local cache stands; the queue retries later */
      });
  }

  /* ------------------------------------------------------------------ *
   * DOM refs                                                           *
   * ------------------------------------------------------------------ */

  var $ = function (id) { return document.getElementById(id); };

  var elGameSwitch = $("game-switch");
  var elCollectionSwitch = $("collection-switch");
  var elSubtitle = $("game-subtitle");
  var elLogo = $("game-logo");
  var elHeader = $("site-header");
  var elActiveGame = $("active-game");
  var elHeartRow = $("heart-row");
  var elTriforce = $("triforce");
  var elCount = $("count-collected");
  var elStatsTotal = $("stats-total");
  var elStatsLabel = $("stats-label");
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
  var collectionButtons = [];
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

  function pct(count, total) {
    return Math.round((count / total) * 100);
  }

  // World tag; shared by the card and lightbox renderers. The label comes
  // from the game's "worlds" map (Light World / Dark World for ALttP,
  // Hyrule / Lorule for ALBW); games without a world dimension return null.
  function worldTag(piece) {
    if (!piece.world) return null;
    var span = document.createElement("span");
    span.className = "tag " + piece.world;
    var worlds = game.worlds || {};
    span.textContent = worlds[piece.world] ||
      (piece.world === "light" ? "Light World" : "Dark World");
    return span;
  }

  // Equipment-category tag (Arrows, Swords, Mails…); only upgrade-style
  // pieces carry one. Returns null otherwise.
  function categoryTag(piece) {
    if (!piece.category) return null;
    var span = document.createElement("span");
    span.className = "tag category";
    span.textContent = piece.category;
    // The card tag ellipsizes long category names; the tooltip carries
    // the full text to the hover.
    span.title = piece.category;
    return span;
  }

  // "Given by default" tag for the lightbox: pieces Link starts with (worn
  // from the outset) carry it so the fixed toggle reads as a fact, not a
  // missing control. Cards skip it — their tag slots belong to the world and
  // category tags.
  function givenTag(piece) {
    if (!defaultIds.has(piece.id)) return null;
    var span = document.createElement("span");
    span.className = "tag given";
    span.textContent = "Given by default";
    return span;
  }

  // Heart row: one little heart per piece, filled as you collect. Where Link
  // starts the game with hearts of his own (game.startHearts — the original
  // Legend of Zelda gives him 3), those come first and stay lit, so the row
  // reads as his full health rather than only his haul. The column count is
  // chosen to divide the heart count evenly (fewest rows first, capped at 12
  // so the row stays inside the stats panel), so every row comes out full and
  // the tracker reads as a deliberate heart grid rather than a ragged wrap.
  // If nothing divides evenly, 12 columns is a sane fallback.
  function buildHeartRow() {
    elHeartRow.textContent = "";
    var total = heartCount();
    var cols = 12;
    for (var c = 12; c >= 4; c--) {
      if (total % c === 0) { cols = c; break; }
    }
    elHeartRow.style.gridTemplateColumns = "repeat(" + cols + ", auto)";
    for (var i = 0; i < total; i++) {
      var span = document.createElement("span");
      span.className = "mini-heart";
      span.setAttribute("aria-hidden", "true");
      span.textContent = "\u2665"; // ♥
      elHeartRow.appendChild(span);
    }
  }

  // Hearts the row renders: the collectible pieces plus any hearts Link
  // starts the game with (game.startHearts, e.g. the original Legend of
  // Zelda's 3). Collections without heart containers never render the row,
  // so the extra hearts only ever apply where heartRow is on.
  function heartCount() {
    return PIECES.length + (game.startHearts || 0);
  }

  // The Triforce of Wisdom meter: a single golden triangle that fills up in
  // eight pieces, one per shard, the way the menu fills it as Link gathers
  // the Triforce of Wisdom. The silhouette is the classic Triforce — three
  // triangles meeting corner-to-corner — and eight horizontal bands clipped
  // to it fill bottom-up, each band one collected shard. Only the collection
  // that carries the triforce flag ever shows it.
  var SVG_NS = "http://www.w3.org/2000/svg";
  // The outline as three triangles sharing corners: apex (36,2), base corners
  // (4,58) and (68,58), and the edge midpoints (20,30), (52,30), (36,58)
  // where the arms meet. Non-overlapping, so one path fills the whole shape.
  var TRIFORCE_PATH = "M36 2 L52 30 L20 30 Z" +
                      " M20 30 L4 58 L36 58 Z" +
                      " M52 30 L36 58 L68 58 Z";

  function buildTriforce() {
    elTriforce.textContent = "";

    // Clip the fill bands to the silhouette so each band shows only the
    // Triforce part of its slice — the middle bands wrap around the empty
    // centre and the bottom ones split into the two legs.
    var defs = document.createElementNS(SVG_NS, "defs");
    var clip = document.createElementNS(SVG_NS, "clipPath");
    clip.setAttribute("id", "triforce-clip");
    var clipShape = document.createElementNS(SVG_NS, "path");
    clipShape.setAttribute("d", TRIFORCE_PATH);
    clip.appendChild(clipShape);
    defs.appendChild(clip);
    elTriforce.appendChild(defs);

    // The dim, empty Triforce silhouette underneath the gold fill.
    var base = document.createElementNS(SVG_NS, "path");
    base.setAttribute("class", "triforce-base");
    base.setAttribute("d", TRIFORCE_PATH);
    elTriforce.appendChild(base);

    // Eight bands, bottom slice first: band 0 is the base and fills with the
    // first shard, band 7 the apex and fills with the eighth.
    var group = document.createElementNS(SVG_NS, "g");
    group.setAttribute("clip-path", "url(#triforce-clip)");
    for (var i = 0; i < 8; i++) {
      var band = document.createElementNS(SVG_NS, "rect");
      band.setAttribute("class", "triforce-band");
      band.setAttribute("data-band", String(i));
      band.setAttribute("x", "-2");
      band.setAttribute("y", String(51 - 7 * i)); // 58 is the base, 7 per band
      band.setAttribute("width", "76");
      band.setAttribute("height", "7");
      band.setAttribute("aria-hidden", "true");
      group.appendChild(band);
    }
    elTriforce.appendChild(group);
  }

  // Accessible label for the quick-toggle heart button on a card.
  function heartLabel(piece, isCollected) {
    var base = cap(LBL.item) + " " + piece.id + " (" + piece.location + "): ";
    return base + (isCollected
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
      cap(LBL.item) + " " + piece.id + ": " + piece.location +
      (isCollected ? " (collected)" : " (not collected)") +
      ". Press Enter for details.");

    // Given-by-default pieces carry no heart button (makeCard skips it —
    // there is nothing to toggle); the collected class and aria-label above
    // still carry the state.
    var heart = card.querySelector(".card-heart");
    if (!heart) return;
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
    img.alt = cap(LBL.item) + " " + piece.id + " thumbnail";
    img.loading = "lazy";
    // Decode off the main thread so a burst of thumbnails (a game switch
    // rebuilds the whole grid) never blocks a frame on image decoding.
    img.decoding = "async";
    // Intrinsic dimensions so the browser reserves the image's box up front —
    // the grid does not shift as thumbnails load.
    if (piece.imageWidth && piece.imageHeight) {
      img.setAttribute("width", String(piece.imageWidth));
      img.setAttribute("height", String(piece.imageHeight));
    }
    if (piece.sprite) thumbWrap.classList.add("sprite");
    // Pixel-art sprites keep crisp edges under nearest-neighbour scaling;
    // smooth renders (the Switch 2 upgrade icons) must not get the treatment.
    if (piece.pixelated) img.classList.add("pixelated");
    thumbWrap.appendChild(img);

    // Quick-toggle heart in the corner: marks the piece collected without
    // opening the lightbox. stopPropagation keeps the card's own click
    // (open details) from firing. Given-by-default and count-synced pieces
    // get no heart at all — they can never be toggled, so the control would
    // be a dead affordance; the card still reads its state through the
    // collected class and aria-label.
    if (!defaultIds.has(piece.id) && !piece.countSync) {
      var heart = document.createElement("button");
      heart.type = "button";
      heart.className = "card-heart";
      heart.addEventListener("click", function (ev) {
        ev.stopPropagation();
        togglePiece(piece.id);
      });
      thumbWrap.appendChild(heart);
    }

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
    var catTag = categoryTag(piece);
    if (catTag) head.appendChild(catTag);

    var loc = document.createElement("p");
    loc.className = "card-loc";
    loc.textContent = piece.location;

    var conds = document.createElement("p");
    conds.className = "card-cond";
    conds.textContent = piece.conditionText;
    if (!piece.conditionText) conds.hidden = true;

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
        (piece.category || "") + " " +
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
    elNoResults.textContent = "No " + LBL.itemPlural + " match your filters.";
    elResultCount.textContent = visible === PIECES.length
      ? "Showing all " + PIECES.length + " " + LBL.itemPlural
      : "Showing " + visible + " of " + PIECES.length + " " + LBL.itemPlural;
  }

  // Pure description of progress: full heart containers plus leftover pieces.
  // Twilight Princess needs 5 pieces per container; most games need 4.
  // Games with no container math (piecesPerContainer null, e.g. the Upgrades
  // list) get a simple "X of Y collected" note instead.
  function containerNote(count, total, per) {
    if (!per) {
      if (count === 0) return "Nothing collected yet \u2014 get going!";
      if (count === total) return pct(count, total) + "% done";
      return count + " of " + total + " collected \u2014 " + pct(count, total) + "% done.";
    }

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
        plural(containers, "extra heart container") + ".";
    }
    return "All " + total + " collected \u2014 that's " + containers +
      " heart containers plus " + plural(leftover, "spare piece") + ".";
  }

  function renderStats() {
    var count = collected.size;
    var total = PIECES.length;
    var pct = Math.round((count / total) * 100);

    elCount.textContent = count;
    elProgressFill.style.width = pct + "%";
    elProgressBar.setAttribute("aria-valuenow", String(count));
    elProgressBar.setAttribute("aria-valuetext",
      count + " of " + total + " " + LBL.itemPlural + " collected (" + pct + "%)");

    // The row's first hearts are the ones Link started with (game.startHearts)
    // — always lit — and the rest fill with the collected pieces, so a
    // collection without starting hearts still fills from index 0.
    var hearts = elHeartRow.children;
    var startHearts = game.startHearts || 0;
    for (var i = 0; i < hearts.length; i++) {
      hearts[i].classList.toggle("full", i < startHearts + count);
    }

    // The Triforce meter fills bottom-up: band i (0 = the base slice) lights
    // with the i-th collected shard. Collections without the meter have no
    // bands, so this is a no-op everywhere else.
    var bands = elTriforce.querySelectorAll(".triforce-band");
    for (var b = 0; b < bands.length; b++) {
      bands[b].classList.toggle("full", b < count);
    }

    elStatsLabel.textContent = LBL.collection;
    // null piecesPerContainer (upgrade-style collections) means "no heart
    // container math" — containerNote renders a plain count for that.
    elStatsNote.textContent = containerNote(count, total, game.piecesPerContainer);
    elBanner.hidden = count !== total;
  }

  function togglePiece(id) {
    // Given-by-default pieces are fixed: always collected, never toggleable.
    if (defaultIds.has(id)) return;
    // Count-synced pieces derive from another collection's total — there is
    // nothing to toggle here; the referenced collection decides.
    if (pieceById.get(id) && pieceById.get(id).countSync) return;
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

    // The cards show the item art; pieces that carry a location image (the
    // Minish Cap bottles and tiger scrolls) swap the modal to that image
    // instead — a location screenshot or the technique banner.
    var modalImage = piece.locationImage || piece.image;
    elLbImg.src = modalImage;
    elLbImg.alt = piece.locationImage
      ? piece.location
      : cap(LBL.item) + " " + piece.id + " thumbnail";
    // Sprite treatment belongs to the item art only — a location screenshot
    // is a full-bleed render like the heart-piece shots.
    var itemArt = modalImage === piece.image;
    elLbImg.classList.toggle("sprite", itemArt && !!piece.sprite);
    elLbImg.classList.toggle("pixelated", itemArt && !!piece.pixelated);
    // Same intrinsic-size reservation as the cards, so opening the lightbox
    // does not reflow while the image decodes.
    var modalW = piece.locationImage ? piece.locationImageWidth : piece.imageWidth;
    var modalH = piece.locationImage ? piece.locationImageHeight : piece.imageHeight;
    if (modalW && modalH) {
      elLbImg.setAttribute("width", String(modalW));
      elLbImg.setAttribute("height", String(modalH));
    }
    elLbNum.textContent = "#" + String(piece.id).padStart(2, "0") + " of " + PIECES.length;
    elLbLocation.textContent = piece.location;

    elLbTags.textContent = "";
    var tag = worldTag(piece);
    if (tag) elLbTags.appendChild(tag);
    var catTag = categoryTag(piece);
    if (catTag) elLbTags.appendChild(catTag);
    var given = givenTag(piece);
    if (given) elLbTags.appendChild(given);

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
    // Upgrade-style pieces have no conditions list — hide the section entirely
    // instead of claiming "None".
    if (piece.conditions && piece.conditions.length) {
      piece.conditions.forEach(function (cond) {
        var li = document.createElement("li");
        li.textContent = cond;
        elLbConds.appendChild(li);
      });
      elLbConds.hidden = false;
    } else if (piece.conditionText) {
      var li = document.createElement("li");
      li.textContent = piece.conditionText;
      elLbConds.appendChild(li);
      elLbConds.hidden = false;
    } else {
      elLbConds.hidden = true;
    }
    elLbDesc.textContent = piece.description || "";
    elLbDesc.hidden = !piece.description;

    updateLightboxToggle();
    elLightbox.showModal();
  }

  function updateLightboxToggle() {
    var isCollected = collected.has(lightboxPiece.id);
    var isDefault = defaultIds.has(lightboxPiece.id);
    var sync = countSyncInfo(lightboxPiece);
    // Given-by-default pieces state the fact instead of offering an action.
    // Count-synced pieces explain their lock the same way: the referenced
    // collection decides, so the button reads "Locked — collect N …" until
    // the total is reached and "Collected — all N …" once it is.
    if (sync) {
      var plural = (sync.game.labels && sync.game.labels.itemPlural) || "items";
      elLbToggle.textContent = isCollected
        ? "\u2713 Collected \u2014 all " + sync.count + " " + plural
        : "\u2661 Locked \u2014 collect " + sync.count + " " + plural;
      elLbToggle.setAttribute("aria-pressed", String(isCollected));
      elLbToggle.setAttribute("aria-disabled", "true");
      return;
    }
    elLbToggle.textContent = isDefault
      ? "\u2713 Collected \u2014 given by default"
      : (isCollected
        ? "\u2713 Collected \u2014 mark as not collected"
        : "\u2661 Mark as collected");
    elLbToggle.setAttribute("aria-pressed", String(isCollected));
    elLbToggle.setAttribute("aria-disabled", String(isDefault));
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
   * URL state                                                         *
   * ------------------------------------------------------------------ */

  // The selected collection is mirrored into the URL hash (#oot-skulltulas)
  // so every view can be bookmarked or shared. The hash is the whole routing
  // story: static hosts serve index.html for every path, a fragment never
  // collides with real files, and the browser's own back/forward stack gives
  // free navigation between selections.

  function hashId() {
    var h = location.hash.replace(/^#/, "");
    // A pre-rename bookmark (#alttp) opens the renamed collection (#alttp-heartpieces).
    return h ? normalizeId(h) : null;
  }

  function writeHash(id) {
    var want = "#" + id;
    if (location.hash !== want) location.hash = want;
  }

  // Back/forward jumps and hand-edited hashes. Our own writes always land on
  // the id we already selected, so the equality check ignores them; unknown
  // ids fall back through switchGame, which normalises the hash. A legacy
  // spelling of the current selection rewrites itself to the new id.
  window.addEventListener("hashchange", function () {
    var id = hashId();
    if (!id) return;
    if (game && id === game.id) { writeHash(id); return; }
    switchGame(id);
  });

  /* ------------------------------------------------------------------ *
   * Game / collection switching                                       *
   * ------------------------------------------------------------------ */

  // First switcher row: one button per game group, in first-appearance
  // order. Clicking a game selects its first collection.
  function buildGameSwitch() {
    var groups = [];
    GAMES.forEach(function (g) {
      if (!groups.some(function (x) { return x.id === g.gameId; })) {
        groups.push({ id: g.gameId, title: g.gameTitle, icon: g.navIcon || null });
      }
    });
    groups.forEach(function (grp) {
      var b = document.createElement("button");
      b.type = "button";
      // Game emblem to the left of the name, cropped from the game-nav
      // icons on the Zelda Dungeon homepage. Decorative: the button text
      // already names the game, so the icon carries no alt text. The CSS
      // gives it a fixed box, so the layout never shifts while it loads.
      if (grp.icon) {
        var icon = document.createElement("img");
        icon.className = "game-icon";
        icon.setAttribute("src", grp.icon);
        icon.setAttribute("alt", "");
        b.appendChild(icon);
      }
      // The game name rides in its own span so a squeezed tab can
      // ellipsize it instead of wrapping; the button's aria-label and title
      // carry the full name for the emblem-only narrow-screen tabs (CSS
      // hides the span below 1000px).
      var name = document.createElement("span");
      name.className = "game-name";
      name.textContent = grp.title;
      b.appendChild(name);
      b.setAttribute("aria-label", grp.title);
      b.setAttribute("title", grp.title);
      b.dataset.game = grp.id;
      b.addEventListener("click", function () {
        var first = GAMES.find(function (g) { return g.gameId === grp.id; });
        if (first) switchGame(first.id);
      });
      elGameSwitch.appendChild(b);
      gameButtons.push(b);
    });
  }

  // Second switcher row: the collections belonging to the current game
  // group. Rebuilt on every switch because its contents depend on the
  // selected game.
  function buildCollectionSwitch(current) {
    elCollectionSwitch.textContent = "";
    collectionButtons = [];
    GAMES.forEach(function (g) {
      if (g.gameId !== current.gameId) return;
      var b = document.createElement("button");
      b.type = "button";
      // Heart-container emblem to the left of the name on heart-piece
      // tabs. Decorative: the tab text already names the collection, so
      // the icon carries no alt text. The CSS gives it a fixed box, so
      // the layout never shifts while it loads.
      if (g.collectionIcon) {
        var icon = document.createElement("img");
        icon.className = "collection-icon";
        icon.setAttribute("src", g.collectionIcon);
        icon.setAttribute("alt", "");
        b.appendChild(icon);
      }
      var label = document.createElement("span");
      label.className = "tab-label";
      label.textContent = g.labels ? g.labels.collection : g.title;
      b.appendChild(label);
      // Completion count (collected/total) rides after the name so every
      // tab reports its own status at a glance; filled in by
      // updateCollectionCounts on build and on every save.
      var count = document.createElement("span");
      count.className = "tab-count";
      b.appendChild(count);
      b.dataset.collection = g.id;
      b.addEventListener("click", function () { switchGame(g.id); });
      elCollectionSwitch.appendChild(b);
      collectionButtons.push(b);
    });
    updateCollectionCounts();
  }

  // Completion count beside each collection tab: collected/total for that
  // collection, recomputed from storage so tabs you are not sitting on stay
  // truthful — synced pairs mirror between the collections they share, so
  // a save here can move another tab's count too.
  function updateCollectionCounts() {
    collectionButtons.forEach(function (b) {
      var span = b.querySelector(".tab-count");
      if (!span) return;
      var g = null;
      GAMES.forEach(function (c) { if (c.id === b.dataset.collection) g = c; });
      if (!g) return;
      var total = g.heartPieces.length;
      var done = loadCollected(g).size;
      span.textContent = done + "/" + total;
      span.classList.toggle("complete", done === total);
    });
  }

  function syncGameSwitch() {
    gameButtons.forEach(function (b) {
      var active = b.dataset.game === game.gameId;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    collectionButtons.forEach(function (b) {
      var active = b.dataset.collection === game.id;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  // Header / stats text that depends on the selected game.
  function applyGameChrome() {
    var total = PIECES.length;

    // The tab title deliberately never follows the selection: it stays the
    // site's name ("Zelda Tracker", from the page's <title>) so an open row
    // of tabs reads consistently. The selection lives in the URL hash and
    // the header instead.

    // Header identity: the game's title artwork is the centrepiece when one
    // exists (the active switcher tab already names the game, so the subtitle
    // only needs to say what this page is). Without artwork the subtitle
    // carries the game name instead, keeping the header informative.
    // `has-logo` lets CSS lay the artwork out beside the text on wide screens.
    elHeader.classList.toggle("has-logo", !!game.titleLogo);
    if (game.titleLogo) {
      var srcChanged = elLogo.getAttribute("src") !== game.titleLogo;
      if (srcChanged) {
        elLogo.setAttribute("src", game.titleLogo);
      }
      elLogo.alt = game.gameTitle;
      var wasHidden = elLogo.hidden;
      elLogo.hidden = false;
      // Replay the entrance fade only when the artwork actually changes —
      // i.e. a game switch (or the logo becoming visible again). Switching
      // collections within one game keeps the same logo and must not
      // re-animate.
      if (srcChanged || wasHidden) {
        elLogo.classList.remove("in");
        void elLogo.offsetWidth;
        elLogo.classList.add("in");
      }
      elSubtitle.textContent = "Collectible tracker";
    } else {
      elLogo.hidden = true;
      elLogo.classList.remove("in");
      elSubtitle.textContent = game.gameTitle + " \u2014 collectible tracker";
    }
    // The narrow-screen name line beneath the emblem-only game tabs.
    elActiveGame.textContent = game.gameTitle;
    elStatsTotal.textContent = "/ " + total;
    elProgressBar.setAttribute("aria-valuemax", String(total));
    elBtnAll.setAttribute("title", "Mark all " + total + " " + LBL.itemPlural + " as collected");
    elCompleteText.textContent =
      "All " + total + " " + LBL.collection + " collected \u2014 every last one is yours!";
    elWorldFilter.hidden = !hasWorld;
    // Relabel the two world buttons from the game's worlds map: they are
    // static markup (Light World / Dark World), and a game that splits its
    // pieces across differently named worlds (ALBW: Hyrule / Lorule) takes
    // the map's values in order. Without a worlds map the buttons keep the
    // light/dark labels — and where there are no worlds at all the filter
    // is hidden, so their labels never matter.
    if (hasWorld) {
      var values = game.worlds ? Object.keys(game.worlds) : ["light", "dark"];
      var sides = worldButtons.filter(function (b) { return b.dataset.world !== "all"; });
      if (values.length === sides.length) {
        sides.forEach(function (b, i) {
          b.dataset.world = values[i];
          b.textContent = (game.worlds && game.worlds[values[i]]) ||
            (values[i] === "light" ? "Light World" : "Dark World");
        });
      }
    }
    // The mini heart tracker is only meaningful for heart-piece collections,
    // and the Triforce meter only for the Triforce of Wisdom collection.
    // The meter is an SVG element, which has no .hidden property (that is
    // HTMLElement-only), so toggle the attribute directly.
    elHeartRow.hidden = !game.heartRow;
    elTriforce.toggleAttribute("hidden", !game.triforce);
    elGrid.setAttribute("aria-label", LBL.collection);
    elSearch.setAttribute("aria-label", "Search " + LBL.itemPlural);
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

  // While the collection strip scrolls sideways (mid widths; below 640px it
  // is a vertical column where every chip is already on screen) a rebuild —
  // a game switch, or a hash jump — must leave the active chip visible, so
  // the strip's scrollLeft is nudged just far enough to bring it into view.
  // Only the strip moves — never the page — and environments without layout
  // geometry simply skip the nudge.
  function keepActiveChipInView() {
    var strip = elCollectionSwitch.parentNode;
    var btn = null;
    collectionButtons.forEach(function (b) {
      if (b.classList.contains("active")) btn = b;
    });
    if (!strip || !btn) return;
    if (typeof btn.getBoundingClientRect !== "function" ||
        typeof strip.getBoundingClientRect !== "function") return;
    var bRect = btn.getBoundingClientRect();
    var sRect = strip.getBoundingClientRect();
    if (bRect.left < sRect.left) strip.scrollLeft += bRect.left - sRect.left;
    else if (bRect.right > sRect.right) strip.scrollLeft += bRect.right - sRect.right;
  }

  // The chip strip only scrolls when the chips outrun it. When they do, its
  // edges fade (CSS) to say "more this way" — the fade follows the scroll
  // position, so whichever end holds content fades and the true end of the
  // strip never does. Called after every rebuild, on every scroll, and on
  // resize, since overflow depends on the viewport width.
  function syncStripFades() {
    var strip = elCollectionSwitch.parentNode;
    if (!strip || typeof strip.scrollWidth !== "number") return;
    // Below 640px the strip is a vertical column that never scrolls
    // sideways, and the fade belongs to the horizontal strip only.
    var sideways = typeof window.getComputedStyle === "function" &&
      window.getComputedStyle(strip).overflowX === "auto";
    var max = strip.scrollWidth - strip.clientWidth;
    strip.classList.toggle("has-overflow", sideways && max > 1);
    strip.classList.toggle("scrolled-start", strip.scrollLeft <= 1);
    strip.classList.toggle("scrolled-end", strip.scrollLeft >= max - 1);
  }

  var elSwitchStrip = elCollectionSwitch.parentNode;
  if (elSwitchStrip && elSwitchStrip.addEventListener) {
    elSwitchStrip.addEventListener("scroll", syncStripFades, { passive: true });
  }
  window.addEventListener("resize", syncStripFades);

  // Load the named game (falling back to the first game when the id is
  // unknown or missing) and rebuild every piece of game-dependent UI.
  function switchGame(id) {
    game = findGame(id) || GAMES[0];
    PIECES = game.heartPieces;
    pieceById = new Map(PIECES.map(function (p) { return [p.id, p]; }));
    hasWorld = PIECES.some(function (p) { return !!p.world; });
    LBL = game.labels || { item: "heart piece", itemPlural: "heart pieces", collection: "Pieces of Heart" };

    try { localStorage.setItem(GAME_STORE_KEY, game.id); } catch (e) { /* ignore */ }
    writeHash(game.id);

    defaultIds = new Set(game.defaultIds || []);
    collected = loadCollected(game);
    // The status filter (All / Collected / Remaining) is view state the
    // visitor picks once and expects to survive a collection switch. The
    // search query and world filter are per-collection, so they reset with
    // the search box below.
    filters = { query: "", world: "all", status: filters.status };
    elSearch.value = "";

    buildCollectionSwitch(game);
    syncGameSwitch();
    keepActiveChipInView();
    syncStripFades();
    syncFilterButtons();
    applyGameChrome();
    buildHeartRow();
    buildTriforce();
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
    PIECES.forEach(function (p) {
      // Count-synced pieces derive from another collection's total and are
      // never marked by hand — "mark all" skips them, exactly like the
      // per-piece toggle refuses them.
      if (!p.countSync) collected.add(p.id);
    });
    saveCollected();
    renderStats();
    renderGrid();
  });

  $("btn-reset").addEventListener("click", function () {
    var msg = "Clear all progress for " + game.title +
        "? Every " + LBL.item + " will be marked as not collected.";
    if (defaultIds.size) {
      msg += " " + cap(LBL.itemPlural) + " given by default stay collected.";
    }
    if (!window.confirm(msg)) return;
    collected.clear();
    // Given-by-default pieces survive the reset — they were never progress.
    defaultIds.forEach(function (id) { collected.add(id); });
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
        // Exports made before a piece became given-by-default (or any file
        // missing them) still get the defaults folded back in.
        defaultIds.forEach(function (id) { collected.add(id); });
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
  migrateCollectionIds();
  buildGameSwitch();

  var savedGameId = null;
  try { savedGameId = localStorage.getItem(GAME_STORE_KEY); } catch (e) { /* ignore */ }

  // A hash in the URL wins over the remembered selection — a shared or
  // bookmarked link must open exactly the view it points at. Falls back to
  // the first game when both are unset or stale.
  switchGame(hashId() || savedGameId);

  // account.js (loaded after this file) announces a confirmed session; the
  // tracker then reconciles with the server. Guests never reach startSync,
  // and the DOM test never fires the event — no network in either.
  window.addEventListener("auth:signed-in", startSync);
})();

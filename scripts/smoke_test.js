// Smoke test: verifies app.js <-> index.html <-> data.js <-> filesystem consistency.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
// Web root: the pages and assets live under frontend/.
const web = path.join(root, "frontend");
const html = fs.readFileSync(path.join(web, "index.html"), "utf8");
const app = fs.readFileSync(path.join(web, "assets/js/app.js"), "utf8");

let failures = 0;
const fail = (msg) => { failures++; console.error("FAIL: " + msg); };
const ok = (msg) => console.log("ok: " + msg);

// PNG canvas size from the IHDR header (big-endian uint32 width/height at
// bytes 16/20). The icon convention (scripts/normalize_icons.py): every
// game-nav emblem is a 64x64 canvas, every collection emblem 256x256, so the
// switcher rows draw them at one apparent size.
const pngSize = (file) => {
  const buf = fs.readFileSync(path.join(web, file));
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
};

// 1. Every id app.js looks up must exist in index.html.
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
const appIds = new Set([
  ...[...app.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]),
  ...[...app.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]),
]);
for (const id of appIds) {
  if (!htmlIds.has(id)) fail(`app.js looks up #${id} which is not in index.html`);
}
ok(`checked ${appIds.size} element ids used by app.js`);

// 2. data.js loads in a fake window; check schema + image files.
const window = {};
new Function("window", fs.readFileSync(path.join(web, "assets/js/data.js"), "utf8"))(window);
const games = window.ZELDA_GAMES;
if (!Array.isArray(games) || games.length < 2) fail("window.ZELDA_GAMES missing or malformed");

const expectedCounts = { "zelda-shards": 8, "zelda-items": 21, "zelda-hearts": 13, "alttp-heartpieces": 24, "tp-heartpieces": 45, "tp-poes": 60, "oot-heartpieces": 36, "alttp-upgrades": 18, "oot-skulltulas": 100, "oot-items": 55, "tww-heartpieces": 44, "tww-items": 47, "tww-shards": 8, "tww-charts": 46, "tww-upgrades": 12, "tmc-heartpieces": 44, "tmc-items": 26, "tmc-scrolls": 8, "tmc-upgrades": 12, "ss-heartpieces": 24, "albw-heartpieces": 28, "albw-maiamai": 100, "albw-upgrades": 20, "albw-items": 12 };
const gameIds = new Set();
const groupTitles = new Map();
const groupIcons = new Map();

for (const g of games || []) {
  if (gameIds.has(g.id)) fail(`duplicate game id "${g.id}"`);
  gameIds.add(g.id);

  for (const f of ["id", "title", "piecesPerContainer",
    "heartRow", "gameId", "gameTitle", "labels", "heartPieces"]) {
    if (!(f in g)) fail(`game ${g.id}: missing field "${f}"`);
  }
  const expectedGameId = { "zelda-shards": "zelda", "zelda-items": "zelda", "zelda-hearts": "zelda", "alttp-heartpieces": "alttp", "tp-heartpieces": "tp", "tp-poes": "tp", "oot-heartpieces": "oot", "alttp-upgrades": "alttp", "oot-skulltulas": "oot", "oot-items": "oot", "tww-heartpieces": "tww", "tww-items": "tww", "tww-shards": "tww", "tww-charts": "tww", "tww-upgrades": "tww", "tmc-heartpieces": "tmc", "tmc-items": "tmc", "tmc-scrolls": "tmc", "tmc-upgrades": "tmc", "ss-heartpieces": "ss", "albw-heartpieces": "albw", "albw-maiamai": "albw", "albw-upgrades": "albw", "albw-items": "albw" };
  if (expectedGameId[g.id] !== undefined && g.gameId !== expectedGameId[g.id]) {
    fail(`game ${g.id}: expected game group "${expectedGameId[g.id]}", got "${g.gameId}"`);
  }
  const expectedHeartRow = { "zelda-shards": false, "zelda-items": false, "zelda-hearts": true, "alttp-heartpieces": true, "tp-heartpieces": true, "tp-poes": false, "oot-heartpieces": true, "alttp-upgrades": false, "oot-skulltulas": false, "oot-items": false, "tww-heartpieces": true, "tww-items": false, "tww-shards": false, "tww-charts": false, "tww-upgrades": false, "tmc-heartpieces": true, "tmc-items": false, "tmc-scrolls": false, "tmc-upgrades": false, "ss-heartpieces": true, "albw-heartpieces": true, "albw-maiamai": false, "albw-upgrades": false, "albw-items": false };
  if (expectedHeartRow[g.id] !== undefined && g.heartRow !== expectedHeartRow[g.id]) {
    fail(`game ${g.id}: expected heartRow ${expectedHeartRow[g.id]}, got ${g.heartRow}`);
  }
  // Hearts Link starts the game with (the original Legend of Zelda: 3). Only
  // those collections declare startHearts; the heart row renders them first,
  // always lit, ahead of the collectible pieces.
  const expectedStartHearts = { "zelda-hearts": 3 };
  if (expectedStartHearts[g.id] !== undefined) {
    if (g.startHearts !== expectedStartHearts[g.id]) {
      fail(`game ${g.id}: expected startHearts ${expectedStartHearts[g.id]}, got ${g.startHearts}`);
    }
  } else if (g.startHearts !== undefined) {
    fail(`game ${g.id}: unexpected startHearts ${g.startHearts}`);
  }
  // Only the Triforce of Wisdom collection swaps the heart row for the
  // Triforce meter: one golden triangle that fills up piece by piece.
  if (g.id === "zelda-shards") {
    if (g.triforce !== true) {
      fail(`game ${g.id}: expected triforce true, got ${g.triforce}`);
    }
  } else if (g.triforce !== undefined) {
    fail(`game ${g.id}: unexpected triforce ${g.triforce}`);
  }
  const prevTitle = groupTitles.get(g.gameId);
  if (prevTitle && prevTitle !== g.gameTitle) {
    fail(`game group "${g.gameId}" has inconsistent titles (${prevTitle} vs ${g.gameTitle})`);
  }
  groupTitles.set(g.gameId, g.gameTitle);
  // Optional per-game emblem for the switcher tab; must be consistent
  // across a game's collections and present on disk when declared.
  const prevIcon = groupIcons.get(g.gameId);
  if (prevIcon !== undefined && prevIcon !== (g.navIcon || null)) {
    fail(`game group "${g.gameId}" has inconsistent nav icons (${prevIcon} vs ${g.navIcon || null})`);
  }
  groupIcons.set(g.gameId, g.navIcon || null);
  if (g.navIcon && !fs.existsSync(path.join(web, g.navIcon))) {
    fail(`game ${g.id}: nav icon missing on disk: ${g.navIcon}`);
  }
  if (g.collectionIcon && !fs.existsSync(path.join(web, g.collectionIcon))) {
    fail(`game ${g.id}: collection icon missing on disk: ${g.collectionIcon}`);
  }
  if (g.navIcon && g.navIcon.endsWith(".png")) {
    const [w, h] = pngSize(g.navIcon);
    if (w !== 64 || h !== 64) {
      fail(`game ${g.id}: nav icon ${g.navIcon} is ${w}x${h}, convention is 64x64`);
    }
  }
  if (g.collectionIcon && g.collectionIcon.endsWith(".png")) {
    const [w, h] = pngSize(g.collectionIcon);
    if (w !== 256 || h !== 256) {
      fail(`game ${g.id}: collection icon ${g.collectionIcon} is ${w}x${h}, convention is 256x256`);
    }
  }
  for (const f of ["item", "itemPlural", "collection"]) {
    if (!g.labels || !(f in g.labels) || !g.labels[f]) {
      fail(`game ${g.id}: missing label "${f}"`);
    }
  }
  const expectedPer = { "zelda-shards": null, "zelda-items": null, "zelda-hearts": null, "alttp-heartpieces": 4, "tp-heartpieces": 5, "tp-poes": null, "oot-heartpieces": 4, "alttp-upgrades": null, "oot-skulltulas": null, "oot-items": null, "tww-heartpieces": 4, "tww-items": null, "tww-shards": null, "tww-charts": null, "tww-upgrades": null, "tmc-heartpieces": 4, "tmc-items": null, "tmc-scrolls": null, "ss-heartpieces": 4, "albw-heartpieces": 4, "albw-maiamai": null, "albw-upgrades": null, "albw-items": null };
  if (expectedPer[g.id] !== undefined && g.piecesPerContainer !== expectedPer[g.id]) {
    fail(`game ${g.id}: expected ${expectedPer[g.id]} pieces per container, got ${g.piecesPerContainer}`);
  }
  if (!Array.isArray(g.heartPieces)) { fail(`game ${g.id}: heartPieces not an array`); continue; }

  if (expectedCounts[g.id] !== undefined && g.heartPieces.length !== expectedCounts[g.id]) {
    fail(`game ${g.id}: expected ${expectedCounts[g.id]} pieces, got ${g.heartPieces.length}`);
  }

  const seenIds = new Set();
  for (const p of g.heartPieces) {
    for (const f of ["id", "image", "location", "conditions", "conditionText", "world", "category", "description"]) {
      if (!(f in p)) fail(`${g.id} piece ${p.id}: missing field "${f}"`);
    }
    // Worlds come from the game's emitted "worlds" map (light/dark for
    // ALttP, hyrule/lorule for ALBW); a game without one must not tag
    // its pieces with a world.
    const allowedWorlds = g.worlds ? Object.keys(g.worlds) : [];
    if (p.world !== null && !allowedWorlds.includes(p.world)) {
      fail(`${g.id} piece ${p.id}: bad world "${p.world}"`);
    }
    if (p.category !== null && typeof p.category !== "string") {
      fail(`${g.id} piece ${p.id}: bad category ${JSON.stringify(p.category)}`);
    }
    if (seenIds.has(p.id)) fail(`${g.id}: duplicate piece id ${p.id}`);
    seenIds.add(p.id);
    const img = path.join(web, p.image);
    if (!fs.existsSync(img)) fail(`${g.id} piece ${p.id}: image missing on disk: ${p.image}`);
  }

  const counts = g.heartPieces.reduce((a, p) => (a[p.world] = (a[p.world] || 0) + 1, a), {});
  const worldParts = (g.worlds ? Object.keys(g.worlds) : [])
    .map((w) => `${w}: ${counts[w] || 0}`);
  ok(`game ${g.id} "${g.title}": ${g.heartPieces.length} pieces — ${worldParts.join(", ")}${worldParts.length ? ", " : ""}none: ${counts.null || 0}`);
}

// 3. Every "sync" reference must point at a collection that exists —
//    the paired-tabs progress mirroring breaks silently otherwise.
const collectionIds = new Set(games.map((g) => g.id));
for (const g of games || []) {
  for (const p of g.heartPieces || []) {
    if (p.sync && !collectionIds.has(p.sync.collection)) {
      fail(`${g.id} piece ${p.id}: sync points at unknown collection "${p.sync.collection}"`);
    }
  }
}
ok("all sync references point at known collections");

// 3a. Count-synced pieces (derived state, never toggled): every "countSync"
//     must point at a known collection and a threshold that collection can
//     actually reach — the app derives the piece from that total.
for (const g of games || []) {
  for (const p of g.heartPieces || []) {
    if (!p.countSync) continue;
    const ref = (games || []).find((x) => x.id === p.countSync.collection);
    if (!ref) {
      fail(`${g.id} piece ${p.id}: countSync points at unknown collection "${p.countSync.collection}"`);
      continue;
    }
    if (!(p.countSync.count >= 1 && p.countSync.count <= ref.heartPieces.length)) {
      fail(`${g.id} piece ${p.id}: countSync count ${p.countSync.count} is outside 1..${ref.heartPieces.length} for "${p.countSync.collection}"`);
    }
  }
}
ok("all countSync references point at reachable totals");

// 3b. Given-by-default pieces: every collection that hands the player items
//     at the start declares them in defaultIds. The declared ids must resolve
//     to exactly the expected items (matched by location, so an id reshuffle
//     can't mask a regression), and no other collection may declare any.
const expectedDefaults = {
  "oot-items": ["Kokiri Tunic", "Kokiri Boots"],
  "oot-upgrades": ["Kokiri Wallet", "Initial Deku-Stick Bag", "Initial Deku-Nut Bag"],
  "alttp-upgrades": ["Green Jerkin"],
  "alttp-items": ["Green Jerkin"],
};
for (const g of games || []) {
  const declared = g.defaultIds;
  const wantNames = expectedDefaults[g.id];
  if (wantNames) {
    if (!Array.isArray(declared)) {
      fail(`${g.id}: expected defaultIds, got ${JSON.stringify(declared)}`);
      continue;
    }
    const byId = new Map(g.heartPieces.map((p) => [p.id, p]));
    const names = declared.map((id) => (byId.get(id) ? byId.get(id).location : undefined));
    if (names.some((n) => n === undefined)) {
      fail(`${g.id}: defaultIds contains an unknown piece id`);
    } else if (names.slice().sort().join(", ") !== wantNames.slice().sort().join(", ")) {
      fail(`${g.id}: defaultIds resolve to ${JSON.stringify(names)}, expected ${JSON.stringify(wantNames)}`);
    }
  } else if (declared !== undefined) {
    fail(`${g.id}: unexpected defaultIds ${JSON.stringify(declared)}`);
  }
}
ok("given-by-default pieces resolve to the expected items");

// 4. All files referenced by index.html exist.
for (const m of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
  if (!fs.existsSync(path.join(web, m[1]))) fail(`index.html references missing file: ${m[1]}`);
}
ok("all assets referenced by index.html exist");

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll checks passed.");
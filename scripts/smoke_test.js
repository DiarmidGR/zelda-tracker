// Smoke test: verifies app.js <-> index.html <-> data.js <-> filesystem consistency.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "assets/js/app.js"), "utf8");

let failures = 0;
const fail = (msg) => { failures++; console.error("FAIL: " + msg); };
const ok = (msg) => console.log("ok: " + msg);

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
new Function("window", fs.readFileSync(path.join(root, "assets/js/data.js"), "utf8"))(window);
const games = window.ZELDA_GAMES;
if (!Array.isArray(games) || games.length < 2) fail("window.ZELDA_GAMES missing or malformed");

const expectedCounts = { alttp: 24, tp: 45 };
const gameIds = new Set();

for (const g of games || []) {
  if (gameIds.has(g.id)) fail(`duplicate game id "${g.id}"`);
  gameIds.add(g.id);

  for (const f of ["id", "title", "source", "retrieved", "intro", "creditNote", "piecesPerContainer", "maps", "heartPieces"]) {
    if (!(f in g)) fail(`game ${g.id}: missing field "${f}"`);
  }
  const expectedPer = { alttp: 4, tp: 5 };
  if (expectedPer[g.id] !== undefined && g.piecesPerContainer !== expectedPer[g.id]) {
    fail(`game ${g.id}: expected ${expectedPer[g.id]} pieces per container, got ${g.piecesPerContainer}`);
  }
  if (!Array.isArray(g.heartPieces)) { fail(`game ${g.id}: heartPieces not an array`); continue; }

  if (expectedCounts[g.id] !== undefined && g.heartPieces.length !== expectedCounts[g.id]) {
    fail(`game ${g.id}: expected ${expectedCounts[g.id]} pieces, got ${g.heartPieces.length}`);
  }

  const seenIds = new Set();
  for (const p of g.heartPieces) {
    for (const f of ["id", "image", "location", "conditions", "conditionText", "world", "description"]) {
      if (!(f in p)) fail(`${g.id} piece ${p.id}: missing field "${f}"`);
    }
    if (p.world !== null && !["light", "dark"].includes(p.world)) {
      fail(`${g.id} piece ${p.id}: bad world "${p.world}"`);
    }
    if (seenIds.has(p.id)) fail(`${g.id}: duplicate piece id ${p.id}`);
    seenIds.add(p.id);
    const img = path.join(root, p.image);
    if (!fs.existsSync(img)) fail(`${g.id} piece ${p.id}: image missing on disk: ${p.image}`);
  }

  for (const m of g.maps || []) {
    if (!fs.existsSync(path.join(root, m.src))) fail(`${g.id}: map missing on disk: ${m.src}`);
  }

  const counts = g.heartPieces.reduce((a, p) => (a[p.world] = (a[p.world] || 0) + 1, a), {});
  ok(`game ${g.id} "${g.title}": ${g.heartPieces.length} pieces — light: ${counts.light || 0}, dark: ${counts.dark || 0}, none: ${counts.null || 0}`);
}

// 3. All files referenced by index.html exist.
for (const m of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g)) {
  if (!fs.existsSync(path.join(root, m[1]))) fail(`index.html references missing file: ${m[1]}`);
}
ok("all assets referenced by index.html exist");

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll checks passed.");
// Progress endpoints: the signed-in player's collected items, synced as
// deltas. The frontend owns the full picture (it pulls everything on load);
// these endpoints only ever apply or read per-item changes, so two devices
// never clobber each other's collections.
const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

const COLLECTION_RE = /^[a-z0-9][a-z0-9-]{0,63}$/i;
const ITEM_RE = /^[\x21-\x7E]{1,64}$/; // printable ASCII, no whitespace
const MAX_CHANGES = 1000;

router.use(requireAuth);

// GET /api/progress — every collection that has collected items.
router.get("/", async (req, res) => {
  const [rows] = await pool.execute(
    "SELECT collection_id, item_id FROM progress WHERE user_id = ? ORDER BY collection_id, item_id",
    [req.user.id]
  );
  const progress = {};
  for (const row of rows) {
    if (!progress[row.collection_id]) progress[row.collection_id] = [];
    progress[row.collection_id].push(row.item_id);
  }
  res.json({ progress });
});

// POST /api/progress — apply a batch of delta changes:
//   { "changes": [{ "collection": "alttp-heartpieces", "item": "3", "collected": true }] }
// collected=true inserts the row (INSERT IGNORE keeps the first collected_at),
// collected=false deletes it. The whole batch lands in one transaction.
router.post("/", async (req, res) => {
  const changes = req.body && req.body.changes;
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_CHANGES) {
    res.status(400).json({ error: "Provide a changes array of 1-" + MAX_CHANGES + " entries." });
    return;
  }
  for (const change of changes) {
    if (
      !change ||
      typeof change.collection !== "string" || !COLLECTION_RE.test(change.collection) ||
      typeof change.item !== "string" || !ITEM_RE.test(change.item) ||
      typeof change.collected !== "boolean"
    ) {
      res.status(400).json({ error: "Each change needs a collection, an item, and a boolean collected." });
      return;
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const change of changes) {
      if (change.collected) {
        await conn.execute(
          "INSERT IGNORE INTO progress (user_id, collection_id, item_id) VALUES (?, ?, ?)",
          [req.user.id, change.collection, change.item]
        );
      } else {
        await conn.execute(
          "DELETE FROM progress WHERE user_id = ? AND collection_id = ? AND item_id = ?",
          [req.user.id, change.collection, change.item]
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  res.json({ ok: true, applied: changes.length });
});

module.exports = router;

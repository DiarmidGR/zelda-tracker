// Auth endpoints: register, login, logout, and "who am I".
const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db");
const { signToken, setSessionCookie, clearSessionCookie, requireAuth } = require("../middleware/auth");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const BCRYPT_ROUNDS = 10;

function publicUser(row) {
  return { id: row.id, email: row.email };
}

// POST /api/auth/register — create an account and sign it in.
router.post("/register", async (req, res) => {
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");

  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (password.length < MIN_PASSWORD) {
    res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD} characters.` });
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const [result] = await pool.execute(
      "INSERT INTO users (email, password_hash) VALUES (?, ?)",
      [email, passwordHash]
    );
    const [rows] = await pool.execute("SELECT id, email FROM users WHERE id = ?", [
      result.insertId,
    ]);
    setSessionCookie(res, signToken(rows[0]));
    res.status(201).json({ user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      res.status(409).json({ error: "An account with that email already exists." });
      return;
    }
    throw err;
  }
});

// POST /api/auth/login — check credentials and sign in.
router.post("/login", async (req, res) => {
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");

  const [rows] = await pool.execute(
    "SELECT id, email, password_hash FROM users WHERE email = ?",
    [email]
  );
  const user = rows[0];
  // One generic answer for unknown email and wrong password, so the endpoint
  // never reveals which addresses are registered.
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  setSessionCookie(res, signToken(user));
  res.json({ user: publicUser(user) });
});

// POST /api/auth/logout — drop the session cookie.
router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me — the signed-in user, or 401.
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: { id: req.user.id, email: req.user.email } });
});

module.exports = router;

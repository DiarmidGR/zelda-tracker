// The Express app: JSON bodies, session cookies, the /api surface, and the
// static frontend served from ../frontend — one origin for pages and API,
// so the frontend can call /api/... with no CORS anywhere.
const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const pool = require("./db");
const authRoutes = require("./routes/auth");
const progressRoutes = require("./routes/progress");

const app = express();

app.use(express.json());
app.use(cookieParser());

// Health check: is the process up, and can it reach MySQL?
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "up" });
  } catch {
    res.status(503).json({ status: "ok", db: "down" });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/progress", progressRoutes);

// Unknown API routes answer in JSON, the shape the frontend expects.
app.use("/api", (req, res) => {
  res.status(404).json({ error: "Not found." });
});

// The static site lives one level up. Clean URLs: express.static serves
// index.html at /, while /signin serves the sign-in page. The .html spellings
// (/index.html, /signin.html) redirect to their clean addresses so existing
// links and bookmarks keep working.
const frontendDir = path.join(__dirname, "..", "..", "frontend");

// Clean-URL routes, declared before express.static so they win over the raw
// .html files sitting in the same directory.
app.get("/signin", (req, res) => {
  res.sendFile(path.join(frontendDir, "signin.html"));
});
app.get("/signin.html", (req, res) => {
  res.redirect("/signin");
});
app.get("/index.html", (req, res) => {
  res.redirect("/");
});

app.use(express.static(frontendDir));

// Final error handler: log the real error, answer generically, never leak
// internals. (express.json body-parse failures arrive as err.type.)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    res.status(400).json({ error: "Invalid JSON body." });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Server error." });
});

module.exports = app;

// Backend configuration: loads backend/.env and validates what the server
// needs. Everything else reads from here — never from process.env directly.
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. ` +
        "Copy backend/.env.example to backend/.env and fill it in."
    );
  }
  return value;
}

const config = {
  port: Number(process.env.PORT || 3000),
  db: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: required("DB_USER"),
    password: required("DB_PASSWORD"),
    database: process.env.DB_NAME || "zelda_tracker",
    // MySQL 8's caching_sha2_password needs the server's RSA public key on
    // first auth. mysql2 only fetches it over TLS unless this is enabled —
    // fine for localhost dev; for a remote host prefer real TLS instead.
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true",
  },
  jwtSecret: required("JWT_SECRET"),
  cookie: {
    name: "poh_session",
    // Only true when the site is served over HTTPS (production deployment);
    // plain-http dev would silently drop a secure cookie.
    secure: process.env.COOKIE_SECURE === "true",
    maxAgeMs: 30 * 24 * 60 * 60 * 1000, // 30 days — matches the token expiry
  },
};

module.exports = config;

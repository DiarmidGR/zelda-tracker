// Session helpers: JWT signing plus the httpOnly cookie that carries it.
const jwt = require("jsonwebtoken");
const config = require("../config");

const TOKEN_TTL = "30d";

function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, config.jwtSecret, {
    expiresIn: TOKEN_TTL,
  });
}

function setSessionCookie(res, token) {
  res.cookie(config.cookie.name, token, {
    httpOnly: true, // no script can read the session
    sameSite: "lax", // sent on top-level navigation, not on cross-site posts
    secure: config.cookie.secure,
    path: "/",
    maxAge: config.cookie.maxAgeMs,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(config.cookie.name, { path: "/" });
}

// requireAuth: verify the session cookie and attach { id, email } as req.user.
// Routes that need a signed-in visitor mount this first.
function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[config.cookie.name];
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: Number(payload.sub), email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: "Session expired — please sign in again." });
  }
}

module.exports = { signToken, setSessionCookie, clearSessionCookie, requireAuth };

# Zelda Tracker — backend

Express + MySQL API for the tracker, plus static serving of `../frontend`.
Sessions are JWTs in an httpOnly cookie; passwords are bcrypt hashes. The
schema lives in `schema.sql` and is applied by `scripts/migrate.js`.

## Quick start (dev)

From this directory:

    npm install          # once
    cp .env.example .env # once — then edit the passwords
    npm run db:up        # start the local MySQL 8.4 container (compose.yaml)
    npm run migrate      # create the users table (safe to re-run)
    npm run dev          # http://localhost:3000 — restarts on file changes

The server serves the frontend itself, so open http://localhost:3000 (not
the python static server) for the sign-in flow to work — pages and API share
one origin, no CORS.

Optional phpMyAdmin against the dev database, the same tool you use on the
hosted one:

    docker compose --profile admin up -d   # then http://localhost:8080

## Configuration

Everything comes from `backend/.env` (gitignored; `.env.example` is the
template):

| Variable            | Dev default              | Notes                                   |
| ------------------- | ------------------------ | --------------------------------------- |
| `PORT`              | `3000`                   | HTTP port                               |
| `DB_HOST`           | `127.0.0.1`              | prod: your hosted MySQL host            |
| `DB_PORT`           | `3306`                   | prod: as given by your host             |
| `DB_NAME`           | `zelda_tracker`          |                                          |
| `DB_USER`           | `zelda`                  | prod: the phpMyAdmin account's user     |
| `DB_PASSWORD`       | dev-only value           | prod: that account's password           |
| `DB_ROOT_PASSWORD`  | dev-only value           | dev container only                      |
| `JWT_SECRET`        | **required**             | generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `COOKIE_SECURE`     | `false`                  | set `true` when serving over HTTPS      |

## Deployment

Production runs from the repo root, not this directory: `compose.prod.yaml`
bundles the app (image built from the root `Dockerfile`, serving `../frontend`)
with MySQL 8.4 on a named volume. Secrets come from `.env` / the stack
environment — `.env.prod.example` is the template — and the stack refuses to
start if a required one is missing.

    # from the repo root
    cp .env.prod.example .env    # fill in DB_PASSWORD, DB_ROOT_PASSWORD, JWT_SECRET
    docker compose -f compose.prod.yaml up -d --build
    docker compose -f compose.prod.yaml run --rm app node backend/scripts/migrate.js

The migrate command is idempotent — re-run it after schema changes. The app
binds to `127.0.0.1` only, so a reverse proxy on the host should forward to
`http://127.0.0.1:3000` (or `$APP_PORT`) and terminate TLS; `COOKIE_SECURE` is
already `true` in the stack. MySQL is not published — only the app reaches it,
over the internal network.

In Portainer: create the stack from `compose.prod.yaml` (build context is the
repo root, Dockerfile is `Dockerfile`), set the `.env.prod.example` variables
under the stack's environment, deploy, then run the migrate command once from
the stack's container console. The root README's "Deploy" section repeats
these steps.

### Alternative: a hosted database

1. Point `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` at the
   hosted MySQL (the one you browse in phpMyAdmin), set a fresh
   `JWT_SECRET`, and `COOKIE_SECURE=true`.
2. Run `npm run migrate` once against it — it creates the database if the
   account may, then applies `schema.sql`.
3. `npm start` (no `--watch`). The same `frontend/` tree is served from
   `../frontend`, so deploy the repo layout as-is.

## API

| Method | Path                 | Auth | Does                                   |
| ------ | -------------------- | ---- | -------------------------------------- |
| GET    | `/api/health`        | —    | process + database reachability        |
| POST   | `/api/auth/register` | —    | create account, sign in                |
| POST   | `/api/auth/login`    | —    | check credentials, sign in             |
| POST   | `/api/auth/logout`   | —    | clear the session cookie               |
| GET    | `/api/auth/me`       | cookie | the signed-in user, or 401           |
| GET    | `/api/progress`      | cookie | every collected item, per collection |
| POST   | `/api/progress`      | cookie | apply a batch of delta changes       |

JSON in and out: `{"email": "...", "password": "..."}` for register/login.
Progress is exchanged as deltas, never whole-set overwrites, so two devices
never clobber each other:

    GET  /api/progress  ->  {"progress": {"alttp-heartpieces": ["1", "2"], "tp-heartpieces": ["5"]}}
    POST /api/progress  <-  {"changes": [{"collection": "alttp-heartpieces", "item": "3", "collected": true}]}

`collected: true` inserts the row (idempotent), `false` deletes it; the whole
batch applies in one transaction. Ids are opaque strings — collection ids are
the game ids from the frontend's `data.js`, item ids the pieces within it, so
a new game is a data change, never a schema one. Errors are `{"error":
"message"}` with a fitting status (400 / 401 / 409).

## Layout

    src/server.js    entry point, graceful shutdown
    src/app.js       express app: middleware, routes, static, error handler
    src/config.js    .env loading + validation
    src/db.js        mysql2 pool
    src/middleware/auth.js   JWT + cookie helpers, requireAuth
    src/routes/auth.js       register / login / logout / me
    src/routes/progress.js   get / post collected-item deltas
    scripts/migrate.js       applies schema.sql
    schema.sql                users + progress tables (idempotent)
    compose.yaml              local MySQL 8.4 (+ optional phpMyAdmin)

## Not here yet

- Rate limiting on the auth endpoints, password reset, account deletion

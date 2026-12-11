# Pieces of Heart — production app image.
#
# The Express backend serves the static frontend from ../frontend, so BOTH
# directories must travel in the image as siblings under /app. Build from the
# repo root (the compose stack does this for you):
#
#   docker build -t pieces-of-heart .
#
# Secrets are never baked in — .env is excluded via .dockerignore and the
# runtime config comes entirely from compose environment variables.

FROM node:22-bookworm-slim
# Pinned LTS for reproducibility. The app is plain Express/CommonJS with no
# native modules, so bumping this to match a newer dev Node (e.g.
# node:26-bookworm-slim) is a safe one-line change.

WORKDIR /app

# Install production dependencies first. This layer is cached until the
# lockfile changes, so ordinary code edits don't re-run npm install.
COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy the application and the frontend. Keeping backend/ and frontend/ as
# siblings under /app is the layout src/app.js expects (it resolves the site
# as ../frontend). --chown so the unprivileged runtime user can read them.
COPY --chown=node:node backend/ ./backend/
COPY --chown=node:node frontend/ ./frontend/

# Drop privileges: run as the base image's unprivileged "node" user.
USER node

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "backend/src/server.js"]
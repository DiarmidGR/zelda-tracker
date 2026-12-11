#!/usr/bin/env bash
#
# push_image.sh — build the Zelda Tracker app image and push it to the
# self-hosted registry, so the production stack (compose.prod.yaml) can pull it
# on the target VM. The repo is never needed on the VM; run this from the dev
# machine.
#
# Usage:
#   scripts/push_image.sh              # build + push :latest and :<git-sha>
#   scripts/push_image.sh v1.2.3       # build + push :latest and :v1.2.3
#
# Prereqs (one-time):
#   - Be logged in to the registry:   docker login registry.local.diarmid.ca
#   - Trust its certificate. If it's signed by a private CA, add the CA cert to
#     BOTH this machine and the target VM at:
#       /etc/docker/certs.d/registry.local.diarmid.ca/ca.crt
#     (a cert from a public CA, or one already trusted by the OS, needs nothing)
#
# Override the image location via env vars if needed:
#   REGISTRY=registry.local.diarmid.ca IMAGE=zelda-tracker/app scripts/push_image.sh

set -euo pipefail

# --- Config ------------------------------------------------------------------
REGISTRY="${REGISTRY:-registry.local.diarmid.ca}"
IMAGE="${IMAGE:-zelda-tracker/app}"
# Repo root (this script lives in scripts/, so go up one level).
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# --- Tag ---------------------------------------------------------------------
# Default tag is the current git short SHA (immutable, good for rollback).
# Pass an explicit tag as $1 to use that instead (e.g. a version number).
if [ $# -ge 1 ]; then
  TAG="$1"
else
  TAG="$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo latest)"
fi

REPO="${REGISTRY}/${IMAGE}"

echo "==> Building ${REPO}:${TAG} from ${ROOT_DIR}"
docker build -t "${REPO}:${TAG}" -f "${ROOT_DIR}/Dockerfile" "${ROOT_DIR}"

# Always also publish :latest so compose.prod.yaml's default image ref picks it up.
docker tag "${REPO}:${TAG}" "${REPO}:latest"

echo "==> Pushing ${REPO}:${TAG} and ${REPO}:latest"
docker push "${REPO}:${TAG}"
docker push "${REPO}:latest"

echo
echo "Done. Deploy:"
echo "  1. In Portainer, redeploy the stack (it pulls ${REPO}:latest)."
echo "  2. If the new image isn't picked up, pull first — a cached :latest can be reused."
echo "  3. Migrate (once on first run / after schema changes):"
echo "       docker compose -f compose.prod.yaml run --rm app node backend/scripts/migrate.js"
echo "  To pin an immutable tag instead of :latest, set APP_IMAGE=${REPO}:${TAG} in the stack env."
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
docker compose build
# Stage 67: wait while someone is on the free assessment or in a chat, then restart.
node --env-file=.env.local scripts/deploy-guard.mjs || echo "[deploy guard] The check itself failed. Going on."
docker compose up -d

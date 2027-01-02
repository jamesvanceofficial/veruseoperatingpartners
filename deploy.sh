#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
IMAGE=verus-os-verus-os
# Stage 73: under 8 GB free, stop here. Nothing has been built or changed yet.
node scripts/disk.mjs space
# Keep hold of what is live now, so it can be the rollback copy. Docker may have dropped the running image's own record.
running=$(docker inspect verus-os --format '{{.Image}}' 2>/dev/null || true)
docker tag "$running" "$IMAGE:before" 2>/dev/null || docker tag "$IMAGE:latest" "$IMAGE:before" 2>/dev/null || echo "[deploy] There is no earlier version to keep."
docker compose build
# Stage 67: wait while someone is on the free assessment or in a chat, then restart.
node --env-file=.env.local scripts/deploy-guard.mjs || echo "[deploy guard] The check itself failed. Going on."
docker compose up -d
# The live check. Nothing is cleaned up unless all of it passes.
healthy=""
for _ in $(seq 45); do
  [ "$(docker inspect verus-os --format '{{.State.Health.Status}}')" = healthy ] && { healthy=yes; break; }
  sleep 2
done
failed=""
for path in / /start /scan /contact /book /login; do
  code=$(curl -s -o /dev/null -m 20 --retry 3 --retry-all-errors -w '%{http_code}' "https://verusoperatingpartners.com$path" || true)
  [ "$code" = 200 ] || failed="$failed $path ($code)"
done
if [ -z "$healthy" ] || [ -n "$failed" ]; then
  echo "[live check] FAILED.${healthy:+ The container is healthy.}${failed:+ Not loading:$failed.} Nothing was cleaned up. The version before this one is kept as $IMAGE:before."
  exit 1
fi
echo "[live check] Passed."
node scripts/disk.mjs clean || echo "[clean up] It didn't finish. The site is live; run it again with: node scripts/disk.mjs clean"
node --env-file=.env.local scripts/disk.mjs measure || echo "[disk] What uses the disk could not be saved for the Dashboard."

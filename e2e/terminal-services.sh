#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Starts what e2e/terminal.mjs talks to, and leaves it running: the API on 8080, the web client on 5173, the folder
# RELEASE on 9000, and with PLAYWRIGHT=1 a browser for another computer on 3333. PostgreSQL and Redis run already.
# Used by .github/workflows/terminal-systems.yml.   bash e2e/terminal-services.sh <folder with the built files>
set -euo pipefail
RELEASE=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
export DATABASE_URL=${DATABASE_URL:-postgres://capetown:capetown@localhost:5432/capetown} REDIS_URL=${REDIS_URL:-redis://localhost:6379}
export LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret DEV_LOGIN=1 NODE_ENV=test PQ_KEY_PACKAGES=1 RESET_DELAY_SECONDS=15
export CORS_ORIGINS=http://localhost:5173 PASSKEY_ORIGINS=http://localhost:5173 WEBAUTHN_RP_ID=localhost
mkdir -p /tmp/e2e/logs
run() { local name=$1; shift; nohup "$@" > "/tmp/e2e/logs/$name.log" 2>&1 < /dev/null & }
(cd apps/server && run api node --import tsx src/index.ts)
(cd apps/web && VITE_API_URL=http://localhost:8080 run web npx vite --port 5173 --strictPort)
(cd "$RELEASE" && run files python3 -m http.server 9000 --bind 127.0.0.1)
[ "${PLAYWRIGHT:-}" != 1 ] || run browser playwright run-server --host 127.0.0.1 --port 3333
for u in http://localhost:8080/health http://localhost:5173/ http://127.0.0.1:9000/; do
  curl -fsS --retry 60 --retry-delay 1 --retry-all-errors -o /dev/null "$u" 2>/dev/null || { echo "$u does not answer"; tail -n 20 /tmp/e2e/logs/*.log; exit 1; }
done

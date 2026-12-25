#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Runs every browser test in e2e/ against a local API and web app, and fails if any test fails.
# Used as the gate before the site is published, and locally:  bash e2e/run-all.sh [test ...]
#
# Needs, already running:
#   PostgreSQL  DATABASE_URL (default postgres://capetown:capetown@localhost:5432/capetown)
#   Redis       REDIS_URL    (default redis://localhost:6379)
#   LiveKit     livekit-server --dev on :7880 (key "devkey", secret "secret")
# Needs installed: the wasm module (pnpm build:mls), dependencies (pnpm install), and Playwright
# with Chromium, findable by node (NODE_PATH for a global install).
# The script starts the API (with the test login) and the web app itself, and stops them at the end.
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
LOGS=${E2E_LOGS:-/tmp/e2e/logs}
mkdir -p /tmp/e2e "$LOGS"
# Some tests save screenshots for the design folder; on a machine without it they must not fail for that.
SHOTS=/mnt/project-files/capetown/redesign
mkdir -p "$SHOTS" 2>/dev/null || { sudo -n mkdir -p "$SHOTS" && sudo -n chown -R "$(id -u)" /mnt/project-files; } 2>/dev/null || true

export DATABASE_URL=${DATABASE_URL:-postgres://capetown:capetown@localhost:5432/capetown}
export REDIS_URL=${REDIS_URL:-redis://localhost:6379}
export LIVEKIT_API_KEY=${LIVEKIT_API_KEY:-devkey} LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET:-secret}
export DEV_LOGIN=1 NODE_ENV=test PQ_KEY_PACKAGES=1 SCREEN_TIME=1
# The messenger's second address and the information site, as in deploy/docker-compose.yml (new-address.mjs).
export CORS_ORIGINS=http://localhost:5173,https://capetown-app.site,https://getcapetown.app PASSKEY_ORIGINS=http://localhost:5173,https://capetown-app.site,https://getcapetown.app
export WEBAUTHN_RP_ID=localhost INFO_ORIGIN=https://getcapetown.com
# The identity reset waits 24 hours in production; reset-delay.mjs needs it short.
export RESET_DELAY_SECONDS=${RESET_DELAY_SECONDS:-15}
# One account's hourly budget for filling other devices' queues is 1 GB in production; limits.mjs needs to reach it.
export RELAY_BYTES_PER_HOUR=${RELAY_BYTES_PER_HOUR:-67108864}
# The iPhone app signs in with a Google client of its own; native-app.mjs needs the server to name one.
export GOOGLE_IOS_CLIENT_ID=${GOOGLE_IOS_CLIENT_ID:-100000000000-e2etestclient0000000000000000000.apps.googleusercontent.com}

# Apple's push service, played by native-calls.mjs on this port; the key is made up for each run.
export APNS_KEY=${APNS_KEY:-$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 2>/dev/null | base64 -w0)}
export APNS_KEY_ID=${APNS_KEY_ID:-E2ETESTKEY} APNS_TEAM_ID=${APNS_TEAM_ID:-E2ETESTTEA} APNS_HOST=${APNS_HOST:-http://localhost:9443}

# Small fixtures the tests upload.
node -e '
const fs = require("fs");
const files = {
  "kb.png": "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAcElEQVR4nO3aQQ3AIBBFwVI1iKiSKkYWIjhMSN4o+C973bG++dzs1QNOFaAVoBWgFaAVoBWgFaAVoBWgjfkvveHI9RcoQCtAK0ArQCtAK0ArQCtAK0ArQCtAG/1KYAVoBWgFaAVoBWgFaAVoBWgFaBsKEwQghs+k7gAAAABJRU5ErkJggg==",
  "story.jpg": "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDJooorxD7oKKKKACiiigAooooAi87/AGf1o87/AGf1qKivuv7IwX8n4v8AzPz/APtnHfz/AIL/ACJfO/2f1o87/Z/WoqKP7IwX8n4v/MP7Zx38/wCC/wAiXzv9n9aPO/2f1qKij+yMF/J+L/zD+2cd/P8Agv8AIl87/Z/Wjzv9n9aioo/sjBfyfi/8w/tnHfz/AIL/ACCipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yKipfJ/2v0o8n/a/Sj+18F/P+D/AMg/sbHfyfiv8yWiiivhT9ACiiigAooooAKKKKAP/9k=",
};
for (const [f, b64] of Object.entries(files)) if (!fs.existsSync("/tmp/e2e/" + f)) fs.writeFileSync("/tmp/e2e/" + f, Buffer.from(b64, "base64"));
'

pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done; }
trap cleanup EXIT

(cd apps/server && exec node --import tsx src/index.ts) > "$LOGS/api.log" 2>&1 &
pids+=($!)
(cd apps/web && VITE_API_URL=http://localhost:8080 exec npx vite --port 5173 --strictPort) > "$LOGS/web.log" 2>&1 &
pids+=($!)

wait_for() { for _ in $(seq 1 60); do curl -fsS -m 2 "$1" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
wait_for http://localhost:8080/health || { echo "FAIL  the API did not start:"; tail -20 "$LOGS/api.log"; exit 1; }
wait_for http://localhost:5173/ || { echo "FAIL  the web app did not start:"; tail -20 "$LOGS/web.log"; exit 1; }
[ "$(curl -fsS -m 3 http://localhost:7880/ 2>/dev/null)" = OK ] || { echo "FAIL  LiveKit does not answer on :7880 (start: livekit-server --dev)"; exit 1; }

# Which tests run. Named on the command line: those. Otherwise it depends on the version on top of CHANGELOG.md:
# a big release (x.y or x.y.0) runs everything; a small fix (x.y.z) runs the short list in e2e/quick.txt, which
# holds the basics (sign-in, messages, a call) and the tests for what the fix touched. E2E_FULL=1 runs everything.
version=$(grep -m1 -oE '^## [0-9]+\.[0-9]+(\.[0-9]+)?' CHANGELOG.md | cut -c4-)
# A small fix on top of a big release that is not on the site yet (several versions pushed between two builds)
# still needs the full run for that big release: the short list is taken only when the site already shows the
# same x.y. If the site cannot be asked, everything runs.
if [ $# -eq 0 ] && [ "${E2E_FULL:-}" != 1 ] && [[ "$version" =~ ^[0-9]+\.[0-9]+\.[1-9][0-9]*$ ]]; then
  live=$(curl -fsS -m 10 "${E2E_LIVE_URL:-https://capetown-app.site/version.json}" 2>/dev/null | grep -oE '"version":"[0-9]+\.[0-9]+' | cut -d'"' -f4)
  if [ "$live" != "${version%.*}" ]; then
    echo "v$version is a small fix, but the site shows v${live:-unknown}, not v${version%.*}: running everything."
    E2E_FULL=1
  fi
fi
if [ $# -gt 0 ]; then tests=("$@");
elif [ "${E2E_FULL:-}" != 1 ] && [[ "$version" =~ ^[0-9]+\.[0-9]+\.[1-9][0-9]*$ ]] && [ -f e2e/quick.txt ]; then
  tests=()
  while read -r n _; do case "$n" in ''|\#*) ;; *) [ -f "e2e/$n.mjs" ] && tests+=("$n") ;; esac; done < e2e/quick.txt
  echo "Small fix v$version: short test list (${#tests[@]} tests). E2E_FULL=1 runs all."
else
  tests=()
  for f in e2e/*.mjs; do n=$(basename "$f" .mjs); [ "$n" = ui ] || tests+=("$n"); done
fi

# A test passes when it exits 0, prints no FAIL line, dies with no uncaught error, and collected no page errors.
run_one() {
  local name=$1 out="$LOGS/$1.log" code
  # Every test comes from this one address; each starts with fresh request limits (route exists only with DEV_LOGIN).
  curl -s -o /dev/null -X POST http://localhost:8080/dev/reset-limits || true
  timeout "${E2E_TIMEOUT:-300}" node "e2e/$name.mjs" > "$out" 2>&1
  code=$?
  if [ $code -ne 0 ]; then echo "exit code $code" >> "$out"; return 1; fi
  if grep -qE '(^|[^A-Za-z])FAIL([^A-Za-z]|$)' "$out"; then return 1; fi
  if grep -qE '^(Error|TypeError|ReferenceError|TimeoutError)|^Node\.js v' "$out"; then return 1; fi
  # Page errors the tests collected. Google's sign-in script failing to load (no network to Google) is not ours.
  if grep -E '^errors:? ' "$out" | sed -E "s/ ?'(${E2E_IGNORE_ERRORS:-gis is not defined})',?//g" | grep -vqE '^errors:? \[ ?\]$'; then return 1; fi
  return 0
}

failed=()
for t in "${tests[@]}"; do
  if run_one "$t"; then echo "PASS  $t"; continue; fi
  # One retry: browser timing on a loaded machine. A test that fails twice is a real failure.
  cp "$LOGS/$t.log" "$LOGS/$t.first.log"
  if run_one "$t"; then echo "PASS  $t (second try)"; continue; fi
  echo "FAIL  $t"; tail -15 "$LOGS/$t.log" | sed 's/^/      /'
  failed+=("$t")
done

echo
if [ ${#failed[@]} -gt 0 ]; then echo "${#failed[@]} of ${#tests[@]} tests failed: ${failed[*]}"; exit 1; fi
echo "All ${#tests[@]} tests passed."

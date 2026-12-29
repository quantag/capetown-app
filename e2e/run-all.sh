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
export DEV_LOGIN=1 NODE_ENV=test PQ_KEY_PACKAGES=1 SCREEN_TIME=1 APP_USE=1 VISITS=1 ATTACK_ADDRESSES=1 ATTACKS_HOST=/tmp/e2e/attacks-host.json SSH_RELAY=all SSH_RELAY_PRIVATE=1 MAIL_RELAY=all TESTER_RELAY=all DB_RELAY=all CALENDAR_RELAY=all GIT_RELAY=all AI_RELAY=all PICTURE_RELAY=all MICROSOFT_CLIENT_ID=00000000-0000-4000-8000-00000000e2e0 CHECKS=all VPN_RELAY=all
# The messenger's second address and the information site, as in deploy/docker-compose.yml (new-address.mjs).
export CORS_ORIGINS=http://localhost:5173,https://capetown-app.site,https://gatecape.app,https://getcapetown.app PASSKEY_ORIGINS=http://localhost:5173,https://capetown-app.site,https://gatecape.app,https://getcapetown.app
export WEBAUTHN_RP_ID=localhost INFO_ORIGIN=https://gatecape.com,https://getcapetown.com
# The identity reset waits 24 hours in production; reset-delay.mjs needs it short.
export RESET_DELAY_SECONDS=${RESET_DELAY_SECONDS:-15}
# One account's hourly budget for filling other devices' queues is 1 GB in production; limits.mjs needs to reach it.
export RELAY_BYTES_PER_HOUR=${RELAY_BYTES_PER_HOUR:-67108864}
# A Disk holds 1 GB per account in production; disk.mjs needs to fill one.
export DISK_BYTES_PER_USER=${DISK_BYTES_PER_USER:-3000000} DISK_FREE_BYTES=${DISK_FREE_BYTES:-0} DISK_FREE_PERCENT=${DISK_FREE_PERCENT:-0}
# The iPhone app signs in with a Google client of its own; native-app.mjs needs the server to name one.
export GOOGLE_IOS_CLIENT_ID=${GOOGLE_IOS_CLIENT_ID:-100000000000-e2etestclient0000000000000000000.apps.googleusercontent.com}

# Apple's push service, played by native-calls.mjs on this port; the key is made up for each run.
export APNS_KEY=${APNS_KEY:-$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 2>/dev/null | base64 -w0)}
export APNS_KEY_ID=${APNS_KEY_ID:-E2ETESTKEY} APNS_TEAM_ID=${APNS_TEAM_ID:-E2ETESTTEA} APNS_HOST=${APNS_HOST:-http://localhost:9443}

# A Share-IT server for files over 100 MB, played by big-file.mjs on this port.
export BIG_FILES_URL=${BIG_FILES_URL:-http://localhost:9555/api}

# MET Norway's forecasts, played by weather.mjs on this port.
export WEATHER_URL=${WEATHER_URL:-http://localhost:9556/forecast}

# The service with the machines of PC, played by pc.mjs on this socket.
export PC=${PC:-admin} PC_KEY=${PC_KEY:-e2e-key-of-the-pcs-00000000000000000000} PC_DOOR=${PC_DOOR:-/tmp/e2e/pc.sock}

# The folder of the service on the machine, played by server.mjs (deploy/control.py).
export CONTROL_DIR=${CONTROL_DIR:-/tmp/e2e/control}

# CelesTrak's orbits of satellites, played by astro.mjs on this port.
export SKY_URL=${SKY_URL:-http://localhost:9558/gp}

# Microsoft's and ORCID's sign-in, played by outside-signin.mjs on this port.
export ORCID_CLIENT_ID=${ORCID_CLIENT_ID:-APP-E2ETESTCLIENT000} ORCID_CLIENT_SECRET=${ORCID_CLIENT_SECRET:-e2e-orcid-secret} ORCID_BASE=${ORCID_BASE:-http://localhost:9557}
export MICROSOFT_CLIENT_SECRET=${MICROSOFT_CLIENT_SECRET:-e2e-microsoft-secret} MICROSOFT_BASE=${MICROSOFT_BASE:-http://localhost:9557/ms}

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

# E2E_NODES=3 runs that many API nodes on one database and Redis, behind e2e/balancer.mjs, which gives every
# request to the next node in turn: the tests then prove that it does not matter which node a request reaches.
NODES=${E2E_NODES:-1}
if [ "$NODES" -gt 1 ]; then
  # All nodes run in apps/server and so share one attachments folder, as the nodes of one server share a volume
  # (unless E2E_STORES=1, below).
  ports=()
  for i in $(seq 1 "$NODES"); do
    ports+=($((8080 + i)))
    # E2E_STORES=1: every node is a server of its own for uploaded files (own folder, own store name) and copies
    # what it lacks from the others, as nodes on different servers do. Tests that look into the folder itself
    # (gallery, saved, housekeeping) are for the shared folder.
    store=()
    [ "${E2E_STORES:-}" != 1 ] || { rm -rf "/tmp/e2e/store$i"; peers=""; for j in $(seq 1 "$NODES"); do [ "$j" = "$i" ] || peers="$peers,s$j=http://localhost:$((8080 + j))"; done
      store=(FILE_STORE="s$i" ATTACHMENTS_DIR="/tmp/e2e/store$i" NODE_URL="http://localhost:$((8080 + i))" NODE_PEERS="${peers#,}"); }
    (cd apps/server && exec env PORT=$((8080 + i)) NODE_ID="node$i" PUBLIC_API_URL=http://localhost:8080 "${store[@]}" node --import tsx src/index.ts) > "$LOGS/api$i.log" 2>&1 &
    pids+=($!)
    # The first one makes the tables; the others then find them.
    [ "$i" -gt 1 ] || for _ in $(seq 1 60); do curl -fsS -m 2 http://localhost:8081/health >/dev/null 2>&1 && break; sleep 1; done
  done
  for p in "${ports[@]}"; do for _ in $(seq 1 60); do curl -fsS -m 2 "http://localhost:$p/health" >/dev/null 2>&1 && break; sleep 1; done; done
  node e2e/balancer.mjs 8080 "${ports[@]}" > "$LOGS/balancer.log" 2>&1 &
  pids+=($!)
  echo "$NODES API nodes behind a balancer."
else
  (cd apps/server && exec node --import tsx src/index.ts) > "$LOGS/api.log" 2>&1 &
  pids+=($!)
fi
(cd apps/web && VITE_API_URL=http://localhost:8080 exec node node_modules/vite/bin/vite.js --port 5173 --strictPort) > "$LOGS/web.log" 2>&1 &
pids+=($!)

wait_for() { for _ in $(seq 1 60); do curl -fsS -m 2 "$1" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
wait_for http://localhost:8080/health || { echo "FAIL  the API did not start:"; tail -20 "$LOGS/api.log"; exit 1; }
wait_for http://localhost:5173/ || { echo "FAIL  the web app did not start:"; tail -20 "$LOGS/web.log"; exit 1; }
[ "$(curl -fsS -m 3 http://localhost:7880/ 2>/dev/null)" = OK ] || { echo "FAIL  LiveKit does not answer on :7880 (start: livekit-server --dev)"; exit 1; }

# Which tests run. Named on the command line: those. Everything runs only for a big release that the person
# names (their rule since 2026-12-27): E2E_FULL=1, or the file e2e/full-run holding the version on top of the
# changelog. Otherwise, for every build, the short run, as e2e/quick.txt describes it:
#   the fixed core,
#   every test that changed since the build that is on the site,
#   every test named like a source file that changed since then (ui/games/Bomber.tsx: bomber, bomber-net),
#   the tests of every rule in quick.txt that a changed path matches, and its hand list.
# The build on the site names its commit in version.json. If that commit cannot be found here, or the head does
# not come from it, the run says so and takes the wider set (the first rule) instead of guessing.
version=$(grep -m1 -oE '^## [0-9]+\.[0-9]+(\.[0-9]+)?' CHANGELOG.md | cut -c4-)
if [ "$(cat e2e/full-run 2>/dev/null | tr -d '[:space:]')" = "$version" ]; then E2E_FULL=1; fi
all=()
for f in e2e/*.mjs; do n=$(basename "$f" .mjs); [ "$n" = ui ] || [ "$n" = balancer ] || all+=("$n"); done
server_changed=
if [ $# -gt 0 ]; then tests=("$@");
elif [ "${E2E_FULL:-}" = 1 ] || [ ! -f e2e/quick.txt ]; then tests=("${all[@]}"); server_changed=1; echo "Full run: ${#tests[@]} tests.";
else
  picked=$(mktemp)
  grep -vE '^[[:space:]]*(#|@|!|$)' e2e/quick.txt | awk '{print $1}' > "$picked"
  base=${E2E_SINCE:-$(curl -fsS -m 10 "${E2E_LIVE_URL:-https://gatecape.app/version.json}" 2>/dev/null | grep -oE '"build":"[0-9a-f]{7,40}' | cut -d'"' -f4)}
  if [ -n "$base" ] && ! git cat-file -e "$base^{commit}" 2>/dev/null; then git fetch -q --deepen=400 2>/dev/null || true; fi
  if [ -n "$base" ] && git merge-base --is-ancestor "$base" HEAD 2>/dev/null; then
    changed=$(git diff --name-only "$base" HEAD; git diff --name-only HEAD)
    note="changes since ${base:0:7}"
  else
    # Not found: as if the gate itself had changed, which takes the wider set.
    changed=e2e/run-all.sh
    note="the build on the site (${base:-unknown}) was not found in this history, so the wider set runs"
  fi
  echo "$changed" | sed -nE 's#^e2e/([^/]+)\.mjs$#\1#p' >> "$picked"
  # Names of the changed source files, in small letters with no signs: "apps/web/src/ui/games/BomberNet.tsx" gives "bombernet".
  stems=$(echo "$changed" | grep -vE '^(e2e/|docs/|CHANGELOG)' | sed -E 's#.*/##; s#\.[A-Za-z0-9]+$##' | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9\n' | sort -u)
  for n in "${all[@]}"; do
    # A test belongs to a file when the file's name begins with the test's first word (four letters or more).
    w=${n%%-*}; [ ${#w} -ge 4 ] || continue
    echo "$stems" | grep -q "^$w" && echo "$n" >> "$picked"
  done
  while IFS= read -r line; do
    pattern=$(echo "${line%% : *}" | sed -E 's/^@[[:space:]]*//'); names=${line#* : }
    echo "$changed" | grep -qE "$pattern" && echo "$names" | tr ' ' '\n' >> "$picked"
  done < <(grep -E '^@ .* : ' e2e/quick.txt)
  echo "$changed" | grep -q '^apps/server/' && server_changed=1
  tests=()
  while read -r n; do [ -f "e2e/$n.mjs" ] && [ "$n" != ui ] && [ "$n" != balancer ] && tests+=("$n"); done < <(awk 'NF && !seen[$0]++' "$picked")
  rm -f "$picked"
  echo "Short run: ${#tests[@]} of ${#all[@]} tests ($note). E2E_FULL=1 or e2e/full-run with v$version runs all."
fi
# The server's own unit tests take seconds; they run when the server changed and in the full run. Some files in
# apps/server/test are vitest files, the others are programs that end by themselves (run with tsx).
server_unit() {
  cd apps/server || return 1
  local f plain=()
  for f in test/*.test.ts; do if grep -q "from 'vitest'" "$f"; then plain+=("$f"); else node --import tsx "$f" || return 1; fi; done
  [ ${#plain[@]} -eq 0 ] || npx vitest run "${plain[@]}"
}
if [ -n "$server_changed" ] && ! (server_unit) > "$LOGS/server-unit.log" 2>&1; then
  echo "FAIL  the server's unit tests:"; tail -20 "$LOGS/server-unit.log"; exit 1
fi

# A test passes when it exits 0, prints no FAIL line, dies with no uncaught error, and collected no page errors.
run_one() {
  local name=$1 out="$LOGS/$1.log" code
  # Every test comes from this one address; each starts with fresh request limits (route exists only with DEV_LOGIN).
  curl -s -o /dev/null -X POST http://localhost:8080/dev/reset-limits || true
  # "! name 900" in e2e/quick.txt gives a test its own limit in seconds.
  local limit; limit=$(awk -v n="$name" '$1=="!" && $2==n {print $3; exit}' e2e/quick.txt 2>/dev/null)
  timeout "${E2E_TIMEOUT:-${limit:-300}}" node "e2e/$name.mjs" > "$out" 2>&1
  code=$?
  if [ $code -ne 0 ]; then echo "exit code $code" >> "$out"; return 1; fi
  if grep -qE '(^|[^A-Za-z])FAIL([^A-Za-z]|$)' "$out"; then return 1; fi
  if grep -qE '^(Error|TypeError|ReferenceError|TimeoutError)|^Node\.js v' "$out"; then return 1; fi
  # Page errors the tests collected. Google's sign-in script failing to load (no network to Google) is not ours.
  if grep -E '^errors:? ' "$out" | sed -E "s/ ?'(${E2E_IGNORE_ERRORS:-gis is not defined})',?//g" | grep -vqE '^errors:? \[ ?\]$'; then return 1; fi
  return 0
}

# Tests run side by side, as many as the machine has cores (E2E_JOBS=1: one after another). A test that fails
# beside others is run once more alone, after the rest, so a machine that was too busy does not fail the run; a
# test that fails alone too is a real failure. Tests marked "! name" in e2e/quick.txt never run beside others:
# they come first, one by one, with the same two tries.
JOBS=${E2E_JOBS:-$(nproc 2>/dev/null || echo 1)}
: > "$LOGS/times.txt"; : > "$LOGS/passed-alone.txt"
timed_one() { local s=$SECONDS c; run_one "$1"; c=$?; echo "$((SECONDS - s)) $1" >> "$LOGS/times.txt"; return $c; }
failed=()
alone=("${tests[@]}")
[ ${#tests[@]} -gt 1 ] || JOBS=1
echo "$JOBS at a time on $(nproc 2>/dev/null || echo '?') cores."
if [ "$JOBS" -gt 1 ]; then
  solo=" $(grep -E '^! ' e2e/quick.txt 2>/dev/null | awk '{print $2}' | tr '\n' ' ')"
  beside=()
  for t in "${tests[@]}"; do
    case "$solo" in *" $t "*) ;; *) beside+=("$t"); continue ;; esac
    if timed_one "$t"; then echo "PASS  $t"; continue; fi
    cp "$LOGS/$t.log" "$LOGS/$t.first.log"
    if timed_one "$t"; then echo "PASS  $t (second try)"; continue; fi
    echo "FAIL  $t"; { grep -a ": false\|^FAIL" "$LOGS/$t.log" | head -10; echo "..."; tail -15 "$LOGS/$t.log"; } | sed 's/^/      /'
    failed+=("$t")
  done
  side_one() { if timed_one "$1"; then echo "PASS  $1"; else cp "$LOGS/$1.log" "$LOGS/$1.first.log"; echo "$1" >> "$LOGS/again.txt"; fi; }
  export -f run_one timed_one side_one; export LOGS
  : > "$LOGS/again.txt"
  [ ${#beside[@]} -eq 0 ] || printf '%s\n' "${beside[@]}" | xargs -P "$JOBS" -I{} bash -c 'side_one {}'
  mapfile -t alone < "$LOGS/again.txt"
  [ ${#alone[@]} -eq 0 ] || echo "Failed beside others, now alone: ${alone[*]}"
fi
for t in "${alone[@]}"; do
  if timed_one "$t"; then
    # Said aloud and kept in a list, so that a real race is not hidden for good by the second try.
    if [ "$JOBS" -gt 1 ]; then echo "PASS  $t (second try, alone; FAILED BESIDE OTHERS, see $t.first.log)"; echo "$t" >> "$LOGS/passed-alone.txt"; else echo "PASS  $t"; fi
    continue
  fi
  if [ "$JOBS" -le 1 ]; then
    # One retry: browser timing on a loaded machine. A test that fails twice is a real failure.
    cp "$LOGS/$t.log" "$LOGS/$t.first.log"
    if timed_one "$t"; then echo "PASS  $t (second try)"; continue; fi
  fi
  echo "FAIL  $t"; { grep -a ": false\|^FAIL" "$LOGS/$t.log" | head -10; echo "..."; tail -15 "$LOGS/$t.log"; } | sed 's/^/      /'
  failed+=("$t")
done

echo
[ "$NODES" -gt 1 ] && echo "Requests per node: $(curl -s -m 3 http://localhost:8080/balancer)"
if [ ${#failed[@]} -gt 0 ]; then echo "${#failed[@]} of ${#tests[@]} tests failed: ${failed[*]}"; exit 1; fi
echo "All ${#tests[@]} tests passed."
[ ! -s "$LOGS/passed-alone.txt" ] || echo "Passed only alone (look for a race): $(tr '\n' ' ' < "$LOGS/passed-alone.txt")"

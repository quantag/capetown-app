#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Builds the program as one file for each kind of computer: out/capetown-linux-x64.gz and out/capetown-linux-arm64.gz.
# It is Node.js as nodejs.org publishes it, checked against the sums below, with dist/capetown.cjs put inside.
# Needs the encryption module (pnpm build:mls) and an x64 Linux.   bash apps/terminal/build.sh
set -euo pipefail
cd "$(dirname "$0")"
NODE=v26.15.1
# From https://nodejs.org/dist/v26.15.1/SHASUMS256.txt. Change them only together with the version.
declare -A SHA=(
  [x64]=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae
  [arm64]=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420
)
CACHE=${NODE_CACHE:-$PWD/.node}
mkdir -p "$CACHE" out
for a in x64 arm64; do
  f="$CACHE/node-$NODE-linux-$a.tar.xz"
  [ -f "$f" ] || curl -fsSL --retry 3 -o "$f" "https://nodejs.org/dist/$NODE/$(basename "$f")"
  echo "${SHA[$a]}  $f" | sha256sum -c --quiet
  rm -rf "$CACHE/$a" && mkdir "$CACHE/$a"
  tar -xJf "$f" -C "$CACHE/$a" --strip-components=1 "node-$NODE-linux-$a/bin/node" "node-$NODE-linux-$a/LICENSE"
done
npx tsc --noEmit
npx vite build --logLevel error
for a in x64 arm64; do
  cat > "$CACHE/sea-$a.json" <<JSON
{ "main": "$PWD/dist/capetown.cjs", "executable": "$CACHE/$a/bin/node", "output": "$PWD/out/capetown-linux-$a",
  "disableExperimentalSEAWarning": true, "useSnapshot": false, "useCodeCache": false,
  "execArgv": ["--disable-warning=ExperimentalWarning"], "execArgvExtension": "none" }
JSON
  "$CACHE/x64/bin/node" --build-sea="$CACHE/sea-$a.json"
  chmod 755 "out/capetown-linux-$a"
  gzip -9nc "out/capetown-linux-$a" > "out/capetown-linux-$a.gz"
done
cp "$CACHE/x64/LICENSE" out/NODE-LICENSE.txt
[ "$(out/capetown-linux-x64 --version)" = "capetown $(node -p 'require("./package.json").version')" ]
(cd out && sha256sum capetown-linux-x64.gz capetown-linux-arm64.gz | tee SHA256SUMS && ls -la)

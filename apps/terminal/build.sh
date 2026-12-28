#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Builds the program for each system, from dist/capetown.cjs and Node.js as nodejs.org publishes it, checked against
# the sums below:
#   out/capetown-linux-{x64,arm64}.gz        one file, dist/capetown.cjs put inside Node.js
#   out/capetown-macos-{x64,arm64}.tar.gz    Node.js and dist/capetown.cjs side by side: that keeps Apple's signature on
#                                            Node.js whole, and the one-file form does not start on Intel Macs
#   out/capetown-freebsd.gz                  only dist/capetown.cjs: nodejs.org has nothing for FreeBSD, its packages do
# Needs the encryption module (pnpm build:mls) and an x64 Linux.   bash apps/terminal/build.sh
set -euo pipefail
cd "$(dirname "$0")"
NODE=v26.15.1
# From https://nodejs.org/dist/v26.15.1/SHASUMS256.txt. Change them only together with the version.
declare -A SHA=(
  [linux-x64]=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae
  [linux-arm64]=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420
  [darwin-x64]=ebe87985d5839d0a8e44eadaab59b7beb8c06e5f76edd492c3f00c4859311fc9
  [darwin-arm64]=6c0bb15defe2f5ce840456c1fbb47a9e53a5783ae6a6da0014b73bb81f0d2d20
)
CACHE=${NODE_CACHE:-$PWD/.node}
mkdir -p "$CACHE" out
for a in linux-x64 linux-arm64 darwin-x64 darwin-arm64; do
  f="$CACHE/node-$NODE-$a.tar.xz"
  [ -f "$f" ] || curl -fsSL --retry 3 -o "$f" "https://nodejs.org/dist/$NODE/$(basename "$f")"
  echo "${SHA[$a]}  $f" | sha256sum -c --quiet
  rm -rf "$CACHE/$a" && mkdir "$CACHE/$a"
  tar -xJf "$f" -C "$CACHE/$a" --strip-components=1 "node-$NODE-$a/bin/node" "node-$NODE-$a/LICENSE"
done
npx tsc --noEmit
npx vite build --logLevel error
for a in x64 arm64; do
  cat > "$CACHE/sea-$a.json" <<JSON
{ "main": "$PWD/dist/capetown.cjs", "executable": "$CACHE/linux-$a/bin/node", "output": "$PWD/out/capetown-linux-$a",
  "disableExperimentalSEAWarning": true, "useSnapshot": false, "useCodeCache": false,
  "execArgv": ["--disable-warning=ExperimentalWarning"], "execArgvExtension": "none" }
JSON
  "$CACHE/linux-x64/bin/node" --build-sea="$CACHE/sea-$a.json"
  chmod 755 "out/capetown-linux-$a"
  gzip -9nc "out/capetown-linux-$a" > "out/capetown-linux-$a.gz"
done
for a in x64 arm64; do
  d="$CACHE/mac-$a" && rm -rf "$d" && mkdir "$d"
  cp "$CACHE/darwin-$a/bin/node" dist/capetown.cjs "$d" && cp "$CACHE/darwin-$a/LICENSE" "$d/NODE-LICENSE.txt"
  chmod 755 "$d/node" && chmod 644 "$d/capetown.cjs" "$d/NODE-LICENSE.txt"
  tar -C "$d" --format=ustar --owner=0 --group=0 --numeric-owner --mtime=@0 -cf - NODE-LICENSE.txt capetown.cjs node | gzip -9n > "out/capetown-macos-$a.tar.gz"
done
gzip -9nc dist/capetown.cjs > out/capetown-freebsd.gz
cp "$CACHE/linux-x64/LICENSE" out/NODE-LICENSE.txt
[ "$(out/capetown-linux-x64 --version)" = "capetown $(node -p 'require("./package.json").version')" ]
(cd out && sha256sum capetown-*.gz | tee SHA256SUMS && ls -la)

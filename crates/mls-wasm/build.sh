#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Builds the OpenMLS wasm module into apps/web/src/mls/pkg.
# Needs: rustup target add wasm32-unknown-unknown
#        cargo install wasm-bindgen-cli --version <same as Cargo.lock> (also wasm-opt optional)
set -euo pipefail
cd "$(dirname "$0")"
cargo build --target wasm32-unknown-unknown --release
OUT=../../apps/web/src/mls/pkg
rm -rf "$OUT" && mkdir -p "$OUT"
wasm-bindgen --target web --out-dir "$OUT" target/wasm32-unknown-unknown/release/capetown_mls.wasm
if command -v wasm-opt >/dev/null; then
  wasm-opt -Os "$OUT/capetown_mls_bg.wasm" -o "$OUT/capetown_mls_bg.wasm"
fi
ls -la "$OUT"

#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Builds the TLS client (rustls) of the Mail tool into apps/web/src/lib/mail/pkg. Needs the same as ../mls-wasm/build.sh, and clang.
set -euo pipefail
cd "$(dirname "$0")"
# One wasm-bindgen program builds both modules, so both must ask for the same version of it.
ver() { grep -A1 '^name = "wasm-bindgen"$' "$1" | tail -1; }
[ "$(ver Cargo.lock)" = "$(ver ../mls-wasm/Cargo.lock)" ] || { echo "wasm-bindgen in crates/tls-wasm/Cargo.lock differs from crates/mls-wasm/Cargo.lock"; exit 1; }
cargo build --locked --target wasm32-unknown-unknown --release
OUT=../../apps/web/src/lib/mail/pkg
rm -rf "$OUT" && mkdir -p "$OUT"
wasm-bindgen --target web --out-dir "$OUT" target/wasm32-unknown-unknown/release/capetown_tls.wasm
if command -v wasm-opt >/dev/null; then
  wasm-opt -Os "$OUT/capetown_tls_bg.wasm" -o "$OUT/capetown_tls_bg.wasm"
fi
ls -la "$OUT"

#!/bin/sh
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Installs or updates CapeTown for the terminal.   curl -fsSL https://getcapetown.com/linux/install.sh | sh
# It downloads one file from the releases of the open source repository, checks it against the sum below, and puts it
# into ~/.local/bin (for root: /usr/local/bin). CAPETOWN_BIN=/some/folder chooses another place. Nothing else is changed.
# The site's build fills in the version and the sums (apps/web/vite.info.config.ts).
set -eu

main() {
  version='%VERSION%'
  fail() { echo "CapeTown was not installed: $*" >&2; exit 1; }

  [ "$(uname -s)" = Linux ] || fail "this program is for Linux. On other computers use https://getcapetown.app"
  case "$(uname -m)" in
    x86_64 | amd64) arch=x64 sum='%X64%' ;;
    aarch64 | arm64) arch=arm64 sum='%ARM64%' ;;
    *) fail "there is no version for $(uname -m), only for x86_64 and aarch64." ;;
  esac
  for c in gzip sha256sum mktemp; do command -v $c >/dev/null 2>&1 || fail "$c is missing."; done

  if [ -n "${CAPETOWN_BIN:-}" ]; then bin=$CAPETOWN_BIN
  elif [ "$(id -u)" = 0 ]; then bin=/usr/local/bin
  else bin=$HOME/.local/bin; fi
  mkdir -p "$bin" || fail "cannot create $bin."

  # Inside the target folder, so that the last step is a rename: an open CapeTown keeps running its old file.
  tmp=$(mktemp -d "$bin/.capetown.XXXXXX") || fail "cannot write to $bin."
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM

  url=${CAPETOWN_DOWNLOADS:-https://github.com/quantag/capetown-app/releases/download/linux}/capetown-$version-linux-$arch.gz
  echo "Downloading CapeTown $version for $arch, about 50 MB..."
  if command -v curl >/dev/null 2>&1; then curl -fL --retry 3 --progress-bar -o "$tmp/c.gz" "$url" || fail "the download did not work: $url"
  elif command -v wget >/dev/null 2>&1; then wget -q -O "$tmp/c.gz" "$url" || fail "the download did not work: $url"
  else fail "curl or wget is needed."; fi
  echo "$sum  $tmp/c.gz" | sha256sum -c - >/dev/null 2>&1 || fail "the downloaded file is not the one that was published. Try again later."
  gzip -dc "$tmp/c.gz" > "$tmp/capetown" || fail "no room in $bin? It needs about 210 MB for a moment."
  chmod 755 "$tmp/capetown"

  if ! said=$("$tmp/capetown" --version 2>&1); then
    echo "$said" >&2
    case "$said" in
      *libatomic* | *libstdc++* | *libgcc*) fail "a system library is missing. Install it, then run this again:
  Debian, Ubuntu:  apt install libatomic1 libstdc++6
  Fedora, RHEL:    dnf install libatomic libstdc++" ;;
      *GLIBC* | *"not found"*) fail "this Linux is too old or uses another C library. It needs glibc 2.28 or newer (Debian 10, Ubuntu 20.04, RHEL 8); Alpine does not work." ;;
      *) fail "the program does not start here." ;;
    esac
  fi
  mv -f "$tmp/capetown" "$bin/capetown"
  echo "Installed $said in $bin."
  case ":$PATH:" in
    *":$bin:"*) echo "Start it with: capetown" ;;
    *) echo "$bin is not in your PATH. Start it with: $bin/capetown
To make \"capetown\" work, add this line to ~/.profile and sign in again:
  export PATH=\"$bin:\$PATH\"" ;;
  esac
}

main

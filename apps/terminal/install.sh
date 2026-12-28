#!/bin/sh
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Installs or updates GateCape for the terminal on Linux, macOS and FreeBSD.
#   curl -fsSL https://gatecape.com/terminal/install.sh | sh
# It downloads one file from the releases of the open source repository, checks it against the sum below, and puts the
# program into ~/.local/bin (for root: /usr/local/bin). CAPETOWN_BIN=/some/folder chooses another place. On macOS and
# FreeBSD its parts lie in ~/.local/lib/capetown (for root: /usr/local/lib/capetown). Nothing else is changed.
# The site's build fills in the version and the sums (apps/web/vite.info.config.ts).
set -eu

main() {
  version='%VERSION%'
  fail() { echo "GateCape was not installed: $*" >&2; exit 1; }

  system=$(uname -s) machine=$(uname -m)
  # A shell that runs translated on an Apple chip calls it an Intel one.
  if [ "$system" = Darwin ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then machine=arm64; fi
  case "$machine" in
    x86_64 | amd64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) fail "there is no version for $machine, only for x86_64 and arm64." ;;
  esac
  node=
  case "$system-$arch" in
    Linux-x64) file=linux-x64.gz size=50 sum='%LINUX_X64%' ;;
    Linux-arm64) file=linux-arm64.gz size=50 sum='%LINUX_ARM64%' ;;
    Darwin-x64) file=macos-x64.tar.gz size=50 sum='%MACOS_X64%' ;;
    Darwin-arm64) file=macos-arm64.tar.gz size=50 sum='%MACOS_ARM64%' ;;
    FreeBSD-*) file=freebsd.gz size=2 sum='%FREEBSD%'
      # There is no Node.js for FreeBSD at nodejs.org, so the one from FreeBSD's packages runs the program.
      # For root only that one: the PATH may still be another user's (su, sudo), and this node will run for everybody.
      if [ "$(id -u)" = 0 ]; then node=/usr/local/bin/node; else node=$(command -v node) || node=; fi
      case "$node" in /*) ;; '') ;; *) fail "\"node\" is found in the current folder ($node). Take \".\" out of your PATH." ;; esac
      [ -x "$node" ] || fail "Node.js is missing. As root run \"pkg install node26\", then run this again."
      major=$("$node" -p 'process.versions.node.split(".")[0]' 2>/dev/null) || major=0
      [ "$major" -ge 24 ] 2>/dev/null || fail "$node is too old. GateCape needs Node.js 24 or newer. As root run \"pkg install node26\", then run this again." ;;
    *) fail "this program is for Linux, macOS and FreeBSD. On other computers use https://gatecape.app" ;;
  esac
  for c in gzip tar mktemp; do command -v $c >/dev/null 2>&1 || [ "$c-$system" = tar-Linux ] || fail "$c is missing."; done
  if command -v sha256sum >/dev/null 2>&1; then sha() { sha256sum < "$1"; }
  elif command -v shasum >/dev/null 2>&1; then sha() { shasum -a 256 < "$1"; }
  elif command -v sha256 >/dev/null 2>&1; then sha() { sha256 -q "$1"; }
  else fail "sha256sum is missing."; fi

  if [ -n "${CAPETOWN_BIN:-}" ]; then bin=$CAPETOWN_BIN parts=$CAPETOWN_BIN/capetown-parts
  elif [ "$(id -u)" = 0 ]; then bin=/usr/local/bin parts=/usr/local/lib/capetown
  else bin=$HOME/.local/bin parts=$HOME/.local/lib/capetown; fi
  case "$bin" in /*) ;; *) fail "CAPETOWN_BIN must be a full path." ;; esac
  # The program's starter holds these paths between single quotes.
  case "$bin$node" in *\'*) fail "the folder's name must not have an apostrophe in it: $bin" ;; esac
  mkdir -p "$bin" || fail "cannot create $bin."

  # Inside the target folder, so that the last step is a rename: an open GateCape keeps running its old file.
  tmp=$(mktemp -d "$bin/.capetown.XXXXXX") || fail "cannot write to $bin."
  new=
  trap 'rm -rf "$tmp" ${new:+"$new"}' EXIT
  trap 'exit 1' HUP INT TERM

  url=${CAPETOWN_DOWNLOADS:-https://github.com/quantag/capetown-app/releases/download/linux}/capetown-$version-$file
  echo "Downloading GateCape $version, about $size MB..."
  if command -v curl >/dev/null 2>&1; then curl -fL --retry 3 --progress-bar -o "$tmp/c.gz" "$url" || fail "the download did not work: $url"
  elif command -v wget >/dev/null 2>&1; then wget -q -O "$tmp/c.gz" "$url" || fail "the download did not work: $url"
  elif command -v fetch >/dev/null 2>&1; then fetch -q -o "$tmp/c.gz" "$url" || fail "the download did not work: $url"
  else fail "curl or wget is needed."; fi
  got=$(sha "$tmp/c.gz") || got=
  [ "${got%% *}" = "$sum" ] || fail "the downloaded file is not the one that was published. Try again later."

  if [ "$system" = Linux ]; then
    gzip -dc "$tmp/c.gz" > "$tmp/capetown" || fail "no room in $bin? It needs about 210 MB for a moment."
  else
    # The parts go into a new folder each time, and a small starter in $bin points to it.
    mkdir -p "$parts" && new=$(mktemp -d "$parts/$version.XXXXXX") || fail "cannot write to $parts."
    chmod 755 "$new"
    if [ "$system" = Darwin ]; then
      tar -xzf "$tmp/c.gz" -C "$new" node capetown.cjs NODE-LICENSE.txt || fail "no room in $parts? It needs about 200 MB for a moment."
      node=$new/node
    else
      gzip -dc "$tmp/c.gz" > "$new/capetown.cjs" && chmod 644 "$new/capetown.cjs" || fail "no room in $parts?"
    fi
    cat > "$tmp/capetown" <<STARTER
#!/bin/sh
# Starts GateCape for the terminal. https://gatecape.com/terminal/
unset NODE_OPTIONS
[ -x '$node' ] || { echo 'GateCape needs $node, and it is gone. Install GateCape again: https://gatecape.com/terminal/' >&2; exit 1; }
exec '$node' --disable-warning=ExperimentalWarning '$new/capetown.cjs' "\$@"
STARTER
  fi
  chmod 755 "$tmp/capetown"

  if ! said=$("$tmp/capetown" --version 2>&1); then
    echo "$said" >&2
    case "$system-$said" in
      Linux-*libatomic* | Linux-*libstdc++* | Linux-*libgcc*) fail "a system library is missing. Install it, then run this again:
  Debian, Ubuntu:  apt install libatomic1 libstdc++6
  Fedora, RHEL:    dnf install libatomic libstdc++" ;;
      Linux-*GLIBC* | Linux-*"not found"*) fail "this Linux is too old or uses another C library. It needs glibc 2.28 or newer (Debian 10, Ubuntu 20.04, RHEL 8); Alpine does not work." ;;
      Darwin-*) fail "the program does not start here. It needs macOS 13.5 or newer, and this is $(sw_vers -productVersion 2>/dev/null)." ;;
      *) fail "the program does not start here." ;;
    esac
  fi
  mv -f "$tmp/capetown" "$bin/capetown"
  if [ -n "$new" ]; then
    # Older versions go. One that is still open has read its files already.
    kept=$new new=
    for d in "$parts"/[0-9]*.[0-9]*.[0-9]*.??????; do [ "$d" = "$kept" ] || rm -rf "$d"; done
  fi
  echo "Installed $said in $bin."
  case ":$PATH:" in
    *":$bin:"*) echo "Start it with: capetown" ;;
    *) profile='~/.profile'; case "${SHELL:-}" in */zsh) profile='~/.zprofile' ;; esac
      echo "$bin is not in your PATH. Start it with: $bin/capetown
To make \"capetown\" work, add this line to $profile and sign in again:
  export PATH=\"$bin:\$PATH\"" ;;
  esac
}

main

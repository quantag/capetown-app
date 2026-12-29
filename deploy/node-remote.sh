#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Runs on a server that carries one API node and nothing else of GateCape. It is put there by the line that
# "server-setup.sh node add <name>" prints on the first server, as /opt/capetown-node/node.sh.
#   node.sh status   is the node running, and which release
#   node.sh sync     look for a new release now (a timer does it every minute)
#   node.sh update   put a newer node.sh in place of this one. Only by hand: the first server can give this machine a
#                    new program for the container, which has no rights here, but no new commands for root
#   node.sh leave    take everything of the node off this server. Only needed when the first server is gone or could not
#                    reach this one: "node remove <name>" there does it from afar
# It keeps to itself: the folder /opt/capetown-node, one container and one volume named capetown-node, the network
# interface capetown0, the Docker network capetown-node, two systemd units and, if a drive was named for the files, a
# folder capetown-node on it. Nothing listens on a public address.
set -uo pipefail
cd /opt/capetown-node || exit 1
# NAME, ADDRESS (of this node on the private link), MAIN (of the first server there), and FILES: the drive the files
# go to, empty for a Docker volume on this server's own disk. MEMORY and CPUS: what the node may use at most; other
# programs of this machine come first (its share of a busy processor and disk is small, and it is the first to go when
# memory runs out).
FILES="" MEMORY=1500m CPUS=1
. ./conf
C=capetown-node
# Raised when a release needs something new of this script (the line "script" in the release).
SCRIPT=1
say() { printf '%s\n' "$*"; }

fetch() { curl -fsS --connect-timeout 5 -m "${3:-60}" -H @token -H "X-Script: $SCRIPT" -o "$2" "http://$MAIN:8399/$1"; }
sum() { sha256sum "$1" 2>/dev/null | cut -d' ' -f1; }
signed() { openssl pkeyutl -verify -pubin -inkey release.pub -rawin -in "$1" -sigfile "$1.sig" >/dev/null 2>&1; }
line() { sed -n "s/^$1 //p" "${2:-release}" 2>/dev/null; }

ready() { # waits up to $1 seconds
  local i; for ((i = 0; i < $1; i += 2)); do
    docker exec "$C" node -e "fetch('http://127.0.0.1:8080/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >/dev/null 2>&1 && return 0
    sleep 2
  done; return 1
}
# The folder on the drive is this node's own: made by the line that set the node up, root's, no link, with the node's
# name in it. Anything else there is not touched.
own_folder() {
  local d="$FILES/capetown-node"
  mountpoint -q "$FILES" || { say "FAIL  the drive for the files is not mounted at $FILES"; return 1; }
  [ -d "$d" ] && [ ! -L "$d" ] && [ "$(stat -c %u "$d")" = 0 ] && [ -f "$d/.node" ] && [ ! -L "$d/.node" ] && [ "$(cat "$d/.node")" = "$NAME" ] \
    && [ -d "$d/files" ] && [ ! -L "$d/files" ] || { say "FAIL  $d is not the folder this node was set up with"; return 1; }
}
start() { # $1: the tag of the image
  local files="type=volume,source=capetown-node,target=/data/attachments"
  if [ -n "$FILES" ]; then
    # Without the drive nothing starts, or the files would fill the disk the drive was meant to spare. The timer tries
    # again every minute. Docker itself refuses too when the folder is not there.
    own_folder || return 1
    files="type=bind,source=$FILES/capetown-node/files,target=/data/attachments"
  fi
  # A network of its own, so that no other container here reaches it; no rights on this machine, whatever the image says.
  docker network inspect "$C" >/dev/null 2>&1 || docker network create "$C" >/dev/null || return 1
  docker run -d --name "$C" --restart unless-stopped --network "$C" --env-file node.env \
    --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges --workdir /app --entrypoint node \
    --memory "$MEMORY" --memory-swap "$MEMORY" --cpus "$CPUS" --cpu-shares 256 --pids-limit 512 --oom-score-adj 500 \
    -e NODE_ID="$NAME" -e FILE_STORE="$NAME" -e NODE_URL="http://$ADDRESS:8380" -e NODE_AWAY=1 \
    -p "$ADDRESS:8380:8080" --mount "$files" --log-opt max-size=20m --log-opt max-file=5 "$1" dist/index.js >/dev/null
}

sync() {
  # One at a time: the timer and a person may both ask.
  exec 9>lock; flock -n 9 || { say "a look for a new release is under way"; return 0; }
  umask 077
  rm -rf new; mkdir new
  if ! fetch release new/release || ! fetch release.sig new/release.sig; then
    say "the first server does not answer over the private link"
    # The node may go on by itself: after this machine started, Docker may have been there before the link.
    [ "$(docker inspect -f '{{.State.Running}}' "$C" 2>/dev/null)" = false ] && docker start "$C" >/dev/null
    return 1
  fi
  # Taken out on the first server, and every file is on another one: the node cleans up after itself. The word is signed
  # and names this node and its token, so it is good for no other node and no later one of the same name.
  if fetch leave new/leave 2>/dev/null && fetch leave.sig new/leave.sig 2>/dev/null; then
    if signed new/leave && [ "$(cat new/leave)" = "leave $NAME $(sed 's/^Authorization: Bearer //' token | tr -d '\n' | sha256sum | cut -d' ' -f1)" ]; then
      say "the first server has taken this node out"; leave now; exit
    fi
  fi
  # Only what the first server itself has signed is run here, and never something older than what was run before.
  signed new/release || { say "FAIL  the release is not signed by the first server"; return 1; }
  local now next; now=$(line made); next=$(line made new/release)
  [[ "$next" =~ ^[0-9]+$ ]] || return 1
  [ "$next" -ge "${now:-0}" ] || { say "FAIL  the release on offer is older than the present one"; return 1; }
  if [ "$next" = "${now:-0}" ]; then
    [ "$(docker inspect -f '{{.State.Running}}' "$C" 2>/dev/null)" = true ] || docker start "$C" >/dev/null 2>&1 || start "$(line image)"
    return 0
  fi
  [ "$(cat failed 2>/dev/null)" = "$next" ] && { say "release $next did not start here; waiting for the next one"; return 1; }

  if [ "$(line script new/release)" -gt "$SCRIPT" ] 2>/dev/null; then
    say "release $next needs a newer script here: sudo bash /opt/capetown-node/node.sh update"; return 1
  fi
  fetch node.env new/node.env && [ "$(sum new/node.env)" = "$(line node.env new/release)" ] || { say "FAIL  the settings are not what the release names"; return 1; }
  local image; image=$(line image new/release)
  [[ "$image" =~ ^capetown-node:[0-9a-f]{12}$ ]] || return 1
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    say "fetching the program"
    fetch image.tgz new/image.tgz 1800 && [ "$(sum new/image.tgz)" = "$(line image.tgz new/release)" ] || { say "FAIL  the image is not what the release names"; return 1; }
    # Files only, under the name given here: "docker load" would take whatever names stand in the archive.
    nice -n 19 gunzip -c new/image.tgz | docker import - "$image" >/dev/null || { say "FAIL  the image cannot be loaded"; return 1; }
    rm -f new/image.tgz
  fi

  say "starting release $next"
  [ -f node.env ] && cp -p node.env node.env.before
  mv new/node.env node.env
  docker rm -f "$C-before" >/dev/null 2>&1
  if docker inspect "$C" >/dev/null 2>&1; then docker stop -t 15 "$C" >/dev/null; docker rename "$C" "$C-before"; fi
  if start "$image" && ready 120; then
    mv new/release release
    rm -f failed node.env.before
    docker rm -f "$C-before" >/dev/null 2>&1
    # Images of earlier releases, of this node only.
    docker image ls capetown-node --format '{{.Repository}}:{{.Tag}}' | grep -vx "$image" | xargs -r docker image rm >/dev/null 2>&1
    say "OK    the node runs release $next"
    return 0
  fi
  say "FAIL  the new release does not start:"
  docker logs --tail 20 "$C" 2>&1
  docker rm -f "$C" >/dev/null 2>&1
  echo "$next" > failed
  if docker inspect "$C-before" >/dev/null 2>&1; then
    [ -f node.env.before ] && mv node.env.before node.env
    docker rename "$C-before" "$C" && docker start "$C" >/dev/null && say "the one before runs again"
  fi
  return 1
}

leave() {
  if [ "${1:-}" != now ] && fetch release /dev/null 2>/dev/null; then
    say "This node is still in the list of the first server. Run there first:  sudo bash capetown/deploy/server-setup.sh node remove $NAME"; return 1
  fi
  systemctl disable --now capetown-node.timer >/dev/null 2>&1
  docker rm -f "$C" "$C-before" >/dev/null 2>&1
  if [ -n "$FILES" ]; then
    if own_folder; then rm -rf --one-file-system "$FILES/capetown-node"; else say "MISS  the folder of the files stays; look at it yourself"; fi
  else docker volume rm capetown-node >/dev/null 2>&1; fi
  docker network rm "$C" >/dev/null 2>&1
  docker image ls capetown-node --format '{{.Repository}}:{{.Tag}}' | xargs -r docker image rm >/dev/null 2>&1
  curl -fsS -m 10 -H @token -X PUT -d left "http://$MAIN:8399/left" >/dev/null 2>&1
  systemctl disable --now wg-quick@capetown0 >/dev/null 2>&1
  rm -f /etc/wireguard/capetown0.conf /etc/systemd/system/capetown-node.service /etc/systemd/system/capetown-node.timer
  systemctl daemon-reload
  cd / && rm -rf /opt/capetown-node
  say "OK    nothing of the node is left on this server (Docker and wireguard-tools stay installed)"
}

update() {
  umask 077; rm -rf newer; mkdir newer
  fetch release newer/release && fetch release.sig newer/release.sig && fetch node.sh newer/node.sh || { say "the first server does not answer over the private link"; return 1; }
  signed newer/release && [ "$(sum newer/node.sh)" = "$(line node.sh newer/release)" ] || { say "FAIL  it is not signed by the first server"; return 1; }
  if cmp -s newer/node.sh node.sh; then say "OK    this is the newest script ($SCRIPT)"; rm -rf newer; return 0; fi
  say "New script: $(sed -n 's/^SCRIPT=//p' newer/node.sh), present one: $SCRIPT. What changes:"
  # cat -v: signs that move the cursor or colour the text cannot hide a line here.
  diff -u node.sh newer/node.sh | cat -v
  printf 'Type yes to put it in place: '; local y; read -r y; [ "$y" = yes ] || { say "Nothing was changed."; rm -rf newer; return 1; }
  install -m 700 newer/node.sh node.sh.new && mv node.sh.new node.sh; rm -rf newer
  say "OK    in place"
  exec bash /opt/capetown-node/node.sh sync
}

case "${1:-status}" in
  update) update ;;
  sync) sync ;;
  leave) leave ;;
  status)
    say "node $NAME, release $(line made), container: $(docker inspect -f '{{.State.Status}}' "$C" 2>/dev/null || echo none)"
    if ready 2; then say "OK    ready"; else say "MISS  not ready"; exit 1; fi ;;
  *) say "usage: node.sh status|sync|update|leave"; exit 2 ;;
esac

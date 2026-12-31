#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# More API nodes: on this server beside the first one, and on other servers. Called through server-setup.sh:
#   node list              all nodes and how they are
#   node local <count>     how many further nodes run on this server (0 takes them away)
#   node add <name>        a node on another server: prints one line to paste there, and waits for it
#            [--files <drive>]    keeps the uploaded files on this drive there (a mount point, /mnt/...)
#            [--at <address>]     where this server is reached, if it is not the address it goes out with
#   node cancel            calls off a line that was printed and is still waited for
#   node remove <name>     takes that node out: its files are copied to the others, then it cleans up on its server
#   node sync              brings all nodes to what the first one runs ("apply" does it at its end)
#   node hold <name>       a node gets no requests any more, until: node unhold <name>
#   node restart <name>    starts a node of this server again (api-1, api-2 ...)
#   node pause             stops the further nodes on this server until the next sync
#
# What a node is: one more container of the API on the same database and Redis (README.md, "Several API nodes").
# Apache on this server shares requests out among them and leaves out whichever does not answer /ready.
#
# Nodes on other servers reach the database, Redis and the files of this one over a WireGuard link of their own
# (interface capetown0). PostgreSQL and Redis publish nothing; one container (link.mjs) listens on the link's address
# and lets the listed nodes through. If the link or that container fails, this server's own nodes do not notice.
# No pipefail: "grep -q" ends early, and what writes to it would then count as failed.
set -u
umask 022

DEPLOY="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$DEPLOY/.env"
# What this script remembers: the list of nodes, keys, and what the other servers fetch. For root alone.
S="${NODES_STATE:-/etc/capetown-nodes}"
LIST="$S/list"            # "name number endpoint-key preshared-key token-hash public-address end" of each node elsewhere; end: 0, or until when its printed line may be used
APACHE_FILE=/etc/apache2/capetown-nodes.conf
WG=capetown0
WG_CONF=/etc/wireguard/$WG.conf
WG_PORT="${LINK_PORT:-51871}"
LOCAL_FIRST=8381 LOCAL_MAX=8
# Connections to the database: what a node here may hold (apps/server/src/db.ts), what the door lets a node elsewhere hold
# (link.mjs), and what is left for everything else.
POOL=20 POOL_AWAY=30 SPARE=30
# What nodes on other servers do not get: lines and checks to addresses people choose, which must not leave from there, and
# what brings files in (config.away in apps/server/src/config.ts). Uploads of attachments are named in write_apache.
HOME_ONLY="/ssh /vpn /mail /tester /calendar-line /git-line /ai-line /picture-line /pg /pc /probe /beat /disk /control /cluster"

say() { printf '%s\n' "$*"; }
ok() { say "OK    $*"; }
bad() { say "MISS  $*"; }
die() { say "FAIL  $*"; exit 1; }

env_get() { sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | tail -1; }
env_set() { # the new file is whole before it takes the place of the old one, which holds the only copy of the secrets
  local t; t=$(mktemp "$DEPLOY/.env.XXXXXX") || die "$ENV_FILE cannot be written (disk full?)"
  if { grep -v "^$1=" "$ENV_FILE"; printf '%s=%s\n' "$1" "$2"; } > "$t" \
    && [ "$(sed '$d' "$t" | sha256sum)" = "$(grep -v "^$1=" "$ENV_FILE" | sha256sum)" ] && [ "$(tail -1 "$t")" = "$1=$2" ] \
    && chown --reference="$ENV_FILE" "$t" && chmod --reference="$ENV_FILE" "$t" && sync "$t" && mv "$t" "$ENV_FILE"; then return 0; fi
  rm -f "$t"; die "$ENV_FILE cannot be written (disk full?); it is as it was"
}
compose() { (cd "$DEPLOY" && docker compose "$@" </dev/null); }
MAIN_PORT=$(env_get API_PORT); MAIN_PORT=${MAIN_PORT:-8380}

main_id() { compose ps -q api 2>/dev/null | head -1; }
locals() { docker ps -a --filter label=capetown.node=local --format '{{.Names}}' 2>/dev/null | sort -V; }
local_count() { local n; n=$(cat "$S/local" 2>/dev/null); echo "${n:-0}"; }
# Nodes elsewhere: those that belong to it, and all with the printed lines that may still be used.
remotes() { [ -f "$LIST" ] && awk '$7==0{print $1}' "$LIST"; }
listed() { [ -f "$LIST" ] && awk -v now="$(date +%s)" '$7==0||$7>now{print $1}' "$LIST"; }
field() { awk -v n="$1" -v f="$2" '$1==n{print $f}' "$LIST"; }
net() { local n; n=$(cat "$S/net" 2>/dev/null); echo "${n:-10.77.0}"; }
ready_at() { [ "$(curl -sS -m 4 -o /dev/null -w '%{http_code}' "$1/ready" 2>/dev/null)" = 200 ]; }
wait_ready() { local i; for ((i = 0; i < $2; i += 2)); do ready_at "$1" && return 0; sleep 2; done; return 1; }

need_main() {
  [ "$(id -u)" = 0 ] || die "run this as root (sudo)"
  [ -f "$ENV_FILE" ] || die "$ENV_FILE is not there: run \"server-setup.sh apply\" first"
  [ -n "$(main_id)" ] || die "the API is not running here: run \"server-setup.sh apply\" first"
  mkdir -p "$S" && chmod 700 "$S"
}
# Puts the text $2 into the file $1 in one step, or leaves the file as it was: on a full disk nothing may end up cut off.
put() {
  local t; t=$(mktemp "$1.XXXXXX") || return 1
  if { [ -z "$2" ] || printf '%s\n' "$2"; } > "$t" && [ "$(cat "$t")" = "$2" ] && sync "$t" && mv "$t" "$1"; then return 0; fi
  rm -f "$t"; bad "$1 cannot be written (disk full?); it is as it was"; return 1
}
# One change at a time.
lock() { exec 8>"$S/lock"; flock -w "${NODES_WAIT:-600}" 8 || { bad "another change of the nodes is under way"; exit 7; }; }

# Whether a node other than $1 among the first $2 of this server answers and gets requests. What only this server's nodes
# answer (HOME_ONLY) needs one of them, also when others elsewhere are left.
one_left() { local i; for ((i = 1; i <= $2; i++)); do [ "api-$i" = "$1" ] || held "api-$i" || ! ready_at "http://127.0.0.1:$(home_port $i)" || return 0; done; return 1; }

# Room at the database for $1 nodes here and $2 elsewhere.
room_for() {
  local max need=$(( $1 * POOL + $2 * POOL_AWAY + SPARE )); max=$(compose exec -T postgres psql -X -At -U capetown -d capetown -c 'SHOW max_connections' 2>/dev/null)
  [[ "$max" =~ ^[0-9]+$ ]] || die "the database does not answer"
  [ "$need" -le "$max" ] || { bad "the database takes $max connections, and so many nodes need $need. More: DB_CONNECTIONS in deploy/.env, then \"server-setup.sh apply\"."; exit 5; }
}

# ---------- Apache ----------
# With no further node the file is not there and the site asks the one API directly, as ever (apache/capetown-backend-ssl.conf).
# Nodes that somebody took out ("node hold") are left out until they are put back, whatever happens meanwhile. If that
# would leave none on this server, all of them count.
held() { [ -f "$S/held/$1" ]; }
home_port() { [ "$1" = 1 ] && echo "$MAIN_PORT" || echo $((LOCAL_FIRST + $1 - 2)); }
home_members() {
  local i all="" in=""
  for ((i = 1; i <= $(local_count) + 1; i++)); do
    all="$all http://127.0.0.1:$(home_port $i)"; held "api-$i" || in="$in http://127.0.0.1:$(home_port $i)"
  done
  printf '%s\n' ${in:-$all}
}
apache_members() {
  home_members
  local n; for n in $(remotes); do [ -f "$S/out/$n" ] || held "$n" || say "http://$(net).$(field "$n" 2):8380"; done
}
write_apache() {
  local which m t p text
  # Not when only one is left of several: without the file the site asks api-1, which may be the one that is out.
  if [ "$(local_count)" = 0 ] && [ -z "$(remotes)" ]; then
    [ -f "$APACHE_FILE" ] || return 0
    mv "$APACHE_FILE" "$S/apache.before"
  else
    grep -qs 'capetown-nodes.conf' /etc/apache2/sites-enabled/capetown-backend-ssl.conf || die "Apache's site for the API does not know of nodes yet: run \"server-setup.sh apply\" first"
    a2enmod -q rewrite proxy_balancer lbmethod_byrequests slotmem_shm proxy_hcheck >/dev/null || die "Apache has no balancer modules"
    t="$S/apache.new"
    text=$(
      say "# Written by deploy/nodes.sh. Changes made here are lost."
      say "<IfModule !watchdog_module>"
      say "    # The checks of the nodes need it; most builds have it inside."
      say "    LoadModule watchdog_module /usr/lib/apache2/modules/mod_watchdog.so"
      say "</IfModule>"
      say "ProxyHCExpr capetown_ok {%{REQUEST_STATUS} =~ /^2/}"
      for which in api:apache_members home:home_members; do
        say "<Proxy \"balancer://capetown-${which%%:*}\">"
        for m in $(${which#*:}); do
          say "    BalancerMember \"$m\" upgrade=websocket timeout=3600 connectiontimeout=3 ttl=30 retry=5 hcmethod=GET hcuri=/ready hcexpr=capetown_ok hcinterval=3 hcpasses=1 hcfails=2"
        done
        say "    ProxySet lbmethod=byrequests"
        say "</Proxy>"
      done
      say "# For the nodes on this server alone: what goes out to addresses of people's choice, and what brings files in."
      for p in $HOME_ONLY; do say "ProxyPass $p balancer://capetown-home$p"; done
      say "RewriteEngine On"
      say "RewriteCond %{REQUEST_METHOD} =PUT"
      say 'RewriteRule "^/(attachments/[0-9a-fA-F-]{36}/blob)$" "balancer://capetown-home/$1" [P]'
    )
    put "$t" "$text" || return 1
    cmp -s "$t" "$APACHE_FILE" && { rm -f "$t"; return 0; }
    [ -f "$APACHE_FILE" ] && cp "$APACHE_FILE" "$S/apache.before" || rm -f "$S/apache.before"
    install -m 644 "$t" "$APACHE_FILE.new" && cmp -s "$t" "$APACHE_FILE.new" && mv "$APACHE_FILE.new" "$APACHE_FILE" || { rm -f "$t" "$APACHE_FILE.new"; bad "$APACHE_FILE cannot be written (disk full?); it is as it was"; return 1; }
    rm -f "$t"
  fi
  if apache2ctl configtest >/dev/null 2>&1 && systemctl reload apache2; then return 0; fi
  apache2ctl configtest 2>&1 | tail -5
  if [ -f "$S/apache.before" ]; then mv "$S/apache.before" "$APACHE_FILE"; else rm -f "$APACHE_FILE"; fi
  systemctl reload apache2
  bad "Apache did not take the new list of nodes; it goes on with the one before"; return 1
}

# ---------- further nodes on this server ----------
# All of what the first container was started with: image, settings, folders. Another one is made when it changes.
main_mark() { docker inspect -f '{{.Image}} {{json .Config.Env}} {{json .Mounts}}' "$1" | sha256sum | cut -c1-16; }
start_local() { # $1: its number (2, 3 ...), $2: the first container, $3: its mark
  local name="capetown-api-$1" port=$((LOCAL_FIRST + $1 - 2)) network e
  network=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$2" | cut -d' ' -f1)
  e=$(mktemp "$S/env.XXXXXX"); docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$2" | grep -v '^NODE_ID=' | sed '/^$/d' > "$e"
  docker run -d --name "$name" --restart unless-stopped --label capetown.node=local --label "capetown.mark=$3" \
    --network "$network" --volumes-from "$2" --env-file "$e" -e NODE_ID="api-$1" -p "127.0.0.1:$port:8080" \
    --log-opt max-size=20m --log-opt max-file=5 "$(docker inspect -f '{{.Image}}' "$2")" >/dev/null
  local r=$?; rm -f "$e"; return $r
}
sync_local() {
  local want main mark i name n failed=0; want=$(local_count)
  main=$(main_id); mark=$(main_mark "$main")
  for ((i = 2; i <= want + 1; i++)); do
    name="capetown-api-$i"
    if [ "$(docker inspect -f '{{index .Config.Labels "capetown.mark"}} {{.State.Running}}' "$name" 2>/dev/null)" = "$mark true" ]; then continue; fi
    # One after the other, so that all the others go on answering meanwhile.
    docker stop -t 15 "$name" >/dev/null 2>&1; docker rm -f "$name" >/dev/null 2>&1
    if start_local "$i" "$main" "$mark" && wait_ready "http://127.0.0.1:$((LOCAL_FIRST + i - 2))" 90; then ok "node api-$i"
    else bad "node api-$i does not answer; requests go to the others. Its last lines:"; docker logs --tail 15 "$name" 2>&1; failed=1; fi
  done
  for name in $(locals); do
    n=${name##*-}; [ "$n" -le $((want + 1)) ] && continue
    docker stop -t 15 "$name" >/dev/null; docker rm -f "$name" >/dev/null && ok "node api-$n is gone"
  done
  return $failed
}
set_local() {
  [[ "${1:-}" =~ ^[0-9]$ ]] && [ "$1" -le $LOCAL_MAX ] || die "usage: node local <0 to $LOCAL_MAX>"
  need_main; lock
  local was i; was=$(local_count)
  room_for $((1 + $1)) "$(listed | wc -l)"
  if [ "$1" -gt "$was" ]; then
    # A server without memory takes the database down too.
    i=$(awk '/^MemAvailable/{print int($2 / 1024)}' /proc/meminfo)
    [ "$i" -ge $((1000 + 500 * ($1 - was))) ] || { bad "$i MB of memory are free; $((1000 + 500 * ($1 - was))) are needed for so many more nodes"; exit 6; }
  fi
  [ "$1" -ge "$was" ] || one_left "" $((1 + $1)) || { bad "none of the nodes that would be left answers and gets requests: put one back first (node unhold)"; exit 3; }
  for ((i = was; i < $1; i++)); do
    ss -ltn | awk '{print $4}' | grep -qE "[:.]$((LOCAL_FIRST + i))\$" && die "port $((LOCAL_FIRST + i)) is used by something else on this server"
  done
  echo "$1" > "$S/local"
  # A node that comes later under the same name is a new one.
  for ((i = $1 + 2; i <= LOCAL_MAX + 1; i++)); do rm -f "$S/held/api-$i"; done
  [ "$1" -gt 0 ] || rm -f "$S/held/api-1"
  if [ "$1" -lt "$was" ]; then
    # Apache first, so that nothing is sent to a node that stops.
    write_apache; sleep 2; sync_local
  else
    sync_local || { echo "$was" > "$S/local"; sync_local; die "nothing was changed for Apache"; }
    write_apache || return 1
  fi
  ok "$((1 + $1)) node(s) on this server"
}

# ---------- the link to other servers ----------
server_address() {
  local d; d=$(env_get DOMAIN)
  curl -4 -fsS -m 5 https://api.ipify.org 2>/dev/null || getent ahostsv4 "api.${d:-localhost}" | awk 'NR==1{print $1}'
}
write_link() {
  local n t p op then text; t="$S/wg.new"
  text=$(
    say "# Written by deploy/nodes.sh: the private link between the servers of GateCape."
    say "[Interface]"
    say "Address = $(net).1/24"
    say "ListenPort = $WG_PORT"
    say "PrivateKey = $(cat "$S/link.key")"
    for p in "Up -I &&" "Down -D ;"; do
      read -r p op then <<< "$p"
      # The link's address answers on the link alone, whatever arrives elsewhere with it written on.
      say "Post$p = iptables -w 10 -t raw $op PREROUTING -d $(net).1/32 ! -i %i -j DROP $then iptables -w 10 -t raw $op PREROUTING -d $(net).1/32 -i lo -j ACCEPT"
      # From the link come: requests at the door, and nodes copying files from each other. Nothing else on this server is open to them.
      say "Post$p = iptables -w 10 -t mangle $op PREROUTING -i %i -m conntrack --ctstate NEW -j DROP $then iptables -w 10 -t mangle $op PREROUTING -i %i -d $(net).1/32 -p tcp -m multiport --dports 5432,6379,8380,8399 -j ACCEPT $then iptables -w 10 -t mangle $op PREROUTING -i %i -d $(net).0/24 ! -s $(net).1/32 -p tcp --dport 8380 -j ACCEPT"
      say "Post$p = iptables -w 10 $op FORWARD -i %i -o %i -p tcp --dport 8380 -j ACCEPT $then iptables -w 10 $op FORWARD -i %i -o %i -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT"
    done
    for n in $(listed); do
      say ""; say "# $n"; say "[Peer]"
      say "PublicKey = $(field "$n" 3)"; say "PresharedKey = $(field "$n" 4)"; say "AllowedIPs = $(net).$(field "$n" 2)/32"
    done
  )
  put "$t" "$text" || return 1
  mkdir -p /etc/wireguard
  # Rules of an older version of this file are taken back by the file that made them.
  if [ -f "$WG_CONF" ] && wg show "$WG" >/dev/null 2>&1 && [ "$(grep '^Post' "$WG_CONF")" != "$(grep '^Post' "$t")" ]; then wg-quick down "$WG" >/dev/null 2>&1; fi
  install -m 600 "$t" "$WG_CONF"; cmp -s "$t" "$WG_CONF" || { rm -f "$t"; bad "$WG_CONF cannot be written (disk full?)"; return 1; }
  rm -f "$t"
  if wg show "$WG" >/dev/null 2>&1; then wg syncconf "$WG" <(wg-quick strip "$WG")
  else systemctl enable "wg-quick@$WG" >/dev/null 2>&1; systemctl restart "wg-quick@$WG"; wg show "$WG" >/dev/null 2>&1; fi
}
# Whether nothing on this server uses these addresses: no route but the default one leads there.
free_net() {
  local a; for a in 1 2 100 254; do ip -4 route get "$1.$a" fibmatch 2>/dev/null | head -1 | grep -q '^default' || return 1; done
  ! { ip -4 route show table all; ip -4 addr show; } | grep -q "${1//./\\.}\."
}
install_link() {
  local octet base
  if ! command -v wg-quick >/dev/null; then
    say "installing wireguard-tools"
    # Nothing else is upgraded, and no service is restarted for it.
    export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1
    { apt-get update -q; apt-get install -y -q --no-upgrade --no-remove --no-install-recommends wireguard-tools; } >/dev/null 2>&1
    command -v wg-quick >/dev/null || die "wireguard-tools cannot be installed (apt-get install wireguard-tools)"
  fi
  if [ ! -f "$S/link.key" ]; then
    # A small private network that nothing here uses yet.
    base=""
    for octet in 77 78 79 87 97; do
      if free_net "10.$octet.0"; then base="10.$octet.0"; break; fi
    done
    [ -n "$base" ] || die "no free private network was found for the link"
    echo "$base" > "$S/net"
    (umask 077; wg genkey > "$S/link.key"; openssl genpkey -algorithm ed25519 -out "$S/release.key" 2>/dev/null)
    openssl pkey -in "$S/release.key" -pubout -out "$S/release.pub" 2>/dev/null
  fi
  # After a start of the machine Docker waits for the link: the door below listens on its address.
  mkdir -p /etc/systemd/system/docker.service.d
  printf '[Unit]\nAfter=wg-quick@%s.service\n' "$WG" > /etc/systemd/system/docker.service.d/capetown-link.conf
  systemctl daemon-reload
  if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then ufw allow "$WG_PORT/udp" >/dev/null && ok "ufw: opened $WG_PORT/udp"; fi
  mkdir -p "$S/depot" "$S/inbox" "$S/out"; touch "$LIST"
  # The door runs as the image's account "node" (1000) and only reads the first, only writes the second.
  chown 1000 "$S/inbox"; chmod 700 "$S/inbox"
  write_link || die "the link does not start (journalctl -u wg-quick@$WG)"
}
write_door_list() {
  local n; put "$S/depot/nodes.new" "$(for n in $(listed); do say "$(net).$(field "$n" 2) $(field "$n" 5) $(field "$n" 7)"; done)" || return 1
  chgrp 1000 "$S/depot/nodes.new"; chmod 640 "$S/depot/nodes.new"; mv "$S/depot/nodes.new" "$S/depot/nodes"
}
sync_door() {
  local main image mark network; main=$(main_id); image=$(docker inspect -f '{{.Image}}' "$main")
  mark=$(cat "$DEPLOY/link.mjs" <(echo "$image $(net)") | sha256sum | cut -c1-16)
  [ "$(docker inspect -f '{{index .Config.Labels "capetown.mark"}} {{.State.Running}}' capetown-link 2>/dev/null)" = "$mark true" ] && return 0
  network=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$main" | cut -d' ' -f1)
  chgrp 1000 "$S/depot"; chmod 750 "$S/depot"
  install -m 644 "$DEPLOY/link.mjs" "$S/link.mjs"
  docker rm -f capetown-link >/dev/null 2>&1
  docker run -d --name capetown-link --restart unless-stopped --label "capetown.mark=$mark" --network "$network" \
    --read-only --cap-drop ALL --security-opt no-new-privileges \
    -v "$S/link.mjs:/link.mjs:ro" -v "$S/depot:/depot:ro" -v "$S/inbox:/inbox" \
    -p "$(net).1:5432:5432" -p "$(net).1:6379:6379" -p "$(net).1:8380:8380" -p "$(net).1:8399:8399" \
    --log-opt max-size=5m --log-opt max-file=2 "$image" node /link.mjs >/dev/null || { bad "the door for the other servers does not start"; return 1; }
}

# ---------- what the nodes elsewhere run ----------
publish() {
  local d="$S/depot" main id tag t n peers
  main=$(main_id); id=$(docker inspect -f '{{.Image}}' "$main")
  tag="capetown-node:$(echo "$id" | sed 's/^sha256://' | cut -c1-12)"
  umask 077
  # The settings of the first container, with the ways to the database and Redis over the link.
  put "$d/node.env.new" "$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$main" \
    | sed -E '/^$/d;/^(PATH|HOME|HOSTNAME|NODE_VERSION|YARN_VERSION|NODE_ID|NODE_URL|NODE_AWAY|FILE_STORE|MONITOR_SEALED|PC|PC_KEY|PC_DOOR)=/d' \
    | sed -E "s#^(DATABASE_URL=postgres://[^@]*@)postgres:5432/#\1$(net).1:5432/#; s#^(REDIS_URL=redis://([^@]*@)?)redis:6379#\1$(net).1:6379#")" || return 1
  grep -q "^DATABASE_URL=.*@$(net).1:5432/" "$d/node.env.new" && grep -q "^REDIS_URL=.*@$(net).1:6379" "$d/node.env.new" || { rm -f "$d/node.env.new"; bad "the settings of the API do not name the database and Redis as expected"; return 1; }
  if [ "$(cat "$S/image" 2>/dev/null)" != "$tag" ] || [ ! -s "$d/image.tgz" ]; then
    say "packing the program for the other servers"
    # The files alone; how they are started, and with which few rights, stands in node-remote.sh.
    n=$(docker create "$id") && docker export "$n" | gzip -1 > "$d/image.new" && [ "${PIPESTATUS[0]}${PIPESTATUS[1]}" = 00 ] || { docker rm "$n" >/dev/null 2>&1; rm -f "$d/image.new"; bad "the program cannot be packed (free disk space?)"; return 1; }
    docker rm "$n" >/dev/null; mv "$d/image.new" "$d/image.tgz"; echo "$tag" > "$S/image"
  fi
  cp "$DEPLOY/node-remote.sh" "$d/node.sh.new"; cmp -s "$DEPLOY/node-remote.sh" "$d/node.sh.new" || { rm -f "$d/node.sh.new"; bad "the release cannot be written (disk full?)"; return 1; }
  t="script $(sed -n 's/^SCRIPT=//p' "$DEPLOY/node-remote.sh")
image $tag
image.tgz $(sha256sum "$d/image.tgz" | cut -d' ' -f1)
node.env $(sha256sum "$d/node.env.new" | cut -d' ' -f1)
node.sh $(sha256sum "$d/node.sh.new" | cut -d' ' -f1)"
  if [ "$(sed 1d "$d/release" 2>/dev/null)" != "$t" ]; then
    # Never the same or a smaller number, even when the clock was set back.
    n=$(sed -n 's/^made //p' "$d/release" 2>/dev/null); n=$(( ${n:-0} + 1 )); [ "$(date +%s)" -gt "$n" ] && n=$(date +%s)
    put "$d/release.new" "made $n
$t" || return 1
    openssl pkeyutl -sign -inkey "$S/release.key" -rawin -in "$d/release.new" -out "$d/release.sig.new" && [ "$(stat -c %s "$d/release.sig.new")" = 64 ] || { bad "the release cannot be signed"; return 1; }
    mv "$d/node.env.new" "$d/node.env"; mv "$d/node.sh.new" "$d/node.sh"
    mv "$d/release.sig.new" "$d/release.sig"; mv "$d/release.new" "$d/release"
    chgrp 1000 "$d"/*; chmod 640 "$d"/*
    ok "release $n is there for the other servers; each takes it within two minutes"
  else rm -f "$d/node.env.new" "$d/node.sh.new"; fi
}
# The first container's own settings that follow from the list, and its restart if they changed.
main_settings() {
  local n url="" peers="" changed=0 new
  if [ -n "$(remotes)" ]; then
    url="http://$(net).1:8380"; peers="main=$url"
    for n in $(remotes); do peers="$peers,$n=http://$(net).$(field "$n" 2):8380"; done
  fi
  [ "$(env_get NODE_URL)" = "$url" ] || { env_set NODE_URL "$url"; changed=1; }
  [ "$(env_get NODE_PEERS)" = "$peers" ] || { env_set NODE_PEERS "$peers"; changed=1; }
  # The lines of the SSH client and its like leave from every node, and must not lead to any of our servers.
  new=$(printf '%s\n' "$(env_get SSH_OWN_ADDRESSES)" $(cat "$S/own-added" 2>/dev/null) | tr ',' '\n' | sed '/^$/d' | sort -u)
  # Those this script added and that no node has any more go again.
  for n in $(cat "$S/own-added" 2>/dev/null); do awk '{print $6}' "$LIST" | grep -qxF "$n" || new=$(printf '%s\n' "$new" | grep -vxF "$n"); done
  for n in $(awk '$6!="-"{print $6}' "$LIST"); do printf '%s\n' "$new" | grep -qxF "$n" || { new=$(printf '%s\n%s\n' "$new" "$n"); echo "$n" >> "$S/own-added"; }; done
  new=$(printf '%s\n' "$new" | sed '/^$/d' | sort -u | paste -sd,)
  [ "$(printf '%s' "$(env_get SSH_OWN_ADDRESSES)" | tr ',' '\n' | sed '/^$/d' | sort -u | paste -sd,)" = "$new" ] || { env_set SSH_OWN_ADDRESSES "$new"; changed=1; }
  if [ $changed = 1 ]; then
    compose up -d --no-deps api 2>&1 | tail -2
    wait_ready "http://127.0.0.1:$MAIN_PORT" 90 || { bad "the API does not answer after its restart"; return 1; }
  fi
}
sync_all() {
  local r=0
  sync_local || r=1
  # Printed lines whose time is over: out of the list, the link and the door.
  if [ -f "$LIST" ] && [ "$(listed | wc -l)" != "$(wc -l < "$LIST")" ]; then drop_lines "$(comm -23 <(cut -d' ' -f1 "$LIST" | sort) <(listed | sort))"; rm -f "$S/line"; main_settings || r=1; fi
  if [ -n "$(listed)" ]; then write_link || bad "the link does not start (journalctl -u wg-quick@$WG)"; sync_door || r=1; write_door_list || r=1; publish || r=1
  elif [ -f "$S/link.key" ]; then no_link; fi
  write_apache || r=1
  return $r
}

add() {
  local name="${1:-}" at="" files="" room number key pub psk token line body i got
  [ $# -gt 0 ] && shift
  while [ $# -gt 0 ]; do
    case "$1" in --files) files=${2:-} ;; --at) at=${2:-} ;; *) die "usage: node add <name> [--files <drive there>] [--at <address of this server>]" ;; esac
    [ -n "${2:-}" ] || die "$1 needs a value"
    shift 2
  done
  [[ "$files" =~ ^(/[A-Za-z0-9._-]+)*$ ]] && [[ ! "$files/" =~ /\.\.?/ ]] || die "--files takes the path of a drive's mount point on the new server"
  [[ "$name" =~ ^[a-z][a-z0-9-]{0,20}$ ]] && [ "$name" != main ] && [[ ! "$name" =~ ^api-[0-9]+$ ]] || die "usage: node add <name> [--files <drive there>] [--at <address of this server>]   (the name: small letters, digits and dashes; not api-<number>, which are the nodes here)"
  need_main; lock
  [ -n "$(env_get DB_APP_USER)" ] || die "the API still uses the database's administrative account: run \"db-roles.sh apply\" first"
  [ -n "$(env_get REDIS_PASSWORD)" ] || die "Redis has no password yet: run \"server-setup.sh apply\" first"
  if listed | grep -qx "$name"; then die "there is a node with this name already, or a line that waits for it (node cancel)"; fi
  if [ -f "$LIST" ]; then drop_lines "$name" || exit 1; fi
  room_for $((1 + $(local_count))) $((1 + $(listed | wc -l)))
  install_link
  at=${at:-$(server_address)}
  [[ "$at" =~ ^[A-Za-z0-9.-]+$ ]] || die "the public address of this server is not known: node add $name --at <address>"
  for number in $(seq 2 254); do awk '{print $2}' "$LIST" | grep -qx "$number" || break; done
  # Every server ends up with all uploaded files. On top come 3 GB for the program and what always stays free (files.ts).
  room=$(sql "SELECT ceil(COALESCE(sum(size), 0) * 1.25 / 1073741824)::int FROM attachments WHERE deleted_at IS NULL AND stores <> '{}'")
  [[ "$room" =~ ^[0-9]+$ ]] || die "the database does not answer"
  key=$(wg genkey); pub=$(printf '%s' "$key" | wg pubkey); psk=$(wg genpsk); token=$(openssl rand -hex 24)
  JOINING=$name
  trap undo_add EXIT; trap 'exit 1' INT TERM HUP
  mkdir -p "$S/out"; : > "$S/out/$name"
  rm -f "$S/inbox/$(net).$number"
  set_line "$name" "$number" "$pub" "$psk" "$(printf '%s' "$token" | sha256sum | cut -d' ' -f1)" - $(( $(date +%s) + 1800 )) || exit 1
  write_link || { undo_add; die "the link did not take the new node"; }
  write_door_list && sync_door && publish || { undo_add; exit 1; }

  # The line for the other server: a small script that sets up the link, checks that what it fetches there is signed
  # by this server, and hands over to node.sh. The key and the token in it are good for this one time: the node makes
  # its own at once, and this side forgets these.
  body=$(cat <<BOOT
set -u
m() {
trap '' HUP
f() { echo "FAIL  \$*"; exit 1; }
[ "\$(id -u)" = 0 ] || f "root is needed (sudo)"
[ -e /opt/capetown-node ] && f "there is a node here already (/opt/capetown-node)"
[ "\$(uname -m)" = $(uname -m) ] || f "this machine is a \$(uname -m), the first server a $(uname -m)"
[ -d /run/systemd/system ] || f "systemd is needed"
ls /etc/systemd/system/capetown-node.* >/dev/null 2>&1 && f "there are systemd units named capetown-node here already"
{ [ -e /etc/wireguard/$WG.conf ] || ip link show $WG >/dev/null 2>&1; } && f "there is a network interface $WG here already"
for a in 1 $number 100 254; do ip -4 route get $(net).\$a fibmatch 2>/dev/null | head -1 | grep -q '^default' || f "addresses $(net).x lead somewhere here already"; done
ss -ltnH | awk '{print \$4}' | grep -qE '^(0\.0\.0\.0|\*|\[::\]):8380\$' && f "port 8380 is used here on every address"
p=""; for x in wg-quick:wireguard-tools curl:curl openssl:openssl iptables:iptables; do command -v \${x%:*} >/dev/null || p="\$p \${x#*:}"; done
command -v openssl >/dev/null && { openssl version | grep -qE 'OpenSSL ([3-9]|[1-9][0-9])' || f "OpenSSL 3 is needed, this is \$(openssl version) (Ubuntu 22.04 or newer)"; }
R=/var/lib; if command -v docker >/dev/null; then R=\$(docker info -f '{{.DockerRootDir}}' 2>/dev/null); [ -d "\$R" ] || f "Docker does not answer"
for x in container:capetown-node container:capetown-node-before volume:capetown-node network:capetown-node; do docker \${x%:*} inspect \${x#*:} >/dev/null 2>&1 && f "there is a Docker \${x%:*} named \${x#*:} here already"; done
[ -z "\$(docker image ls -q capetown-node)" ] || f "there is a Docker image named capetown-node here already"
else
[ "\$({ ss -ltnH; ss -lunH; } | awk '{print \$4}' | grep -vcE '^127\.|^\[::1\]|:(22|68|546)\$')" = 0 ] && [ "\$(cat /proc/sys/net/ipv4/ip_forward)" = 0 ] && ! command -v containerd >/dev/null || f "Docker is not installed, and this machine has other work. Installing it changes the firewall: do that yourself first, then paste the line again"
p="\$p docker.io"; fi
r() { a=\$(df --output=avail -BG \$1 | tail -1 | tr -dc 0-9); t=\$(df --output=size -BG \$1 | tail -1 | tr -dc 0-9); n=\$2; [ \$3 = 0 ] || n=\$((n + (t/10 > 5 ? t/10 : 5))); [ "\$a" -ge \$n ] || f "\$n GB of free disk are needed under \$1, \$a are free"; echo "OK    disk: \$a GB free under \$1, \$n needed"; }
F='$files'; if [ -n "\$F" ]; then mountpoint -q "\$F" || f "no drive is mounted at \$F"
[ "\$(stat -c %u "\$F")" = 0 ] && [ -z "\$(find "\$F" -maxdepth 0 -perm /022)" ] || f "others than root may write in \$F"
{ [ -e "\$F/capetown-node" ] || [ -L "\$F/capetown-node" ]; } && f "there is a \$F/capetown-node already"
r "\$F" $room 1; r "\$R" 3 0; else r "\$R" $((room + 2)) 1; fi
a=\$(awk '/^MemAvailable/{print int(\$2/1024)}' /proc/meminfo); [ "\$a" -ge 2500 ] || f "2500 MB of free memory are needed, \$a are free"; echo "OK    memory: \$a MB free"
c=\$(( (\$(nproc)+1)/2 ))
echo "What this does here:"
[ -z "\$p" ] || echo " - installs:\$(echo " \$p" | tr -s ' '), upgrading and restarting nothing"
echo " - a private encrypted link to $at: network interface $WG, addresses $(net).x, nothing to open in the firewall. A few rules are added for it; yours and your other links stay as they are"
echo " - one container, at most 1500 MB of memory and \$c of \$(nproc) processors, with no rights on this machine, reachable over that link alone. New versions of it come from the first server by themselves"
echo " - the folder /opt/capetown-node, a systemd timer, and the uploaded files in \${F:-a Docker volume}"
echo " - the node knows the passwords of the whole service: root here is trusted like root on the first server"
echo " Nothing is restarted. On the first server, \"node remove $name\" takes all of it away again; installed packages stay."
if [ "\${GO:-}" != yes ]; then printf 'Type yes to go on: '; read -r y 2>/dev/null </dev/tty || y=; [ "\$y" = yes ] || { echo; echo "Nothing was changed."; exit 0; }; fi
[ -z "\$p" ] || { echo "installing \$p"; export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1; { apt-get update -q; apt-get install -y -q --no-upgrade --no-remove --no-install-recommends \$p; } >/tmp/capetown-node.log 2>&1 || f "cannot install: \$p (see /tmp/capetown-node.log)"; case "\$p" in *docker.io*) systemctl start docker || f "Docker does not start (journalctl -u docker)";; esac; }
umask 077; W=/etc/wireguard/$WG.conf; D=/opt/capetown-node; mkdir -p \$D /etc/wireguard; cd \$D
M=; u() { systemctl disable --now wg-quick@$WG >/dev/null 2>&1; rm -rf \$W \$D; [ -z "\$M" ] || rm -rf "\$M"; f "\$*"; }
if [ -n "\$F" ]; then mkdir -m 755 "\$F/capetown-node" || u "\$F/capetown-node cannot be made"; M="\$F/capetown-node"; echo "$name" > "\$M/.node"; install -d -o 1000 -g 1000 -m 700 "\$M/files"; fi
w() { cat > \$W <<E
[Interface]
Address = $(net).$number/24
PrivateKey = \$1
\$(for x in "Up -I &&" "Down -D ;"; do set -- \$x; echo "Post\$1 = iptables -w 10 -t raw \$2 PREROUTING -d $(net).$number/32 ! -i %i -j DROP \$3 iptables -w 10 -t raw \$2 PREROUTING -d $(net).$number/32 -i lo -j ACCEPT"
echo "Post\$1 = iptables -w 10 -t mangle \$2 PREROUTING -i %i -m conntrack --ctstate NEW -j DROP \$3 iptables -w 10 -t mangle \$2 PREROUTING -i %i -d $(net).$number/32 -p tcp --dport 8380 -j ACCEPT"; done)
[Peer]
PublicKey = $(wg pubkey < "$S/link.key")
PresharedKey = $psk
Endpoint = $at:$WG_PORT
AllowedIPs = $(net).0/24
PersistentKeepalive = 25
E
}
g() { for x in 1 2 3 4 5; do curl -fsS --connect-timeout 5 -m 60 -H @token -o \$1 http://$(net).1:8399/\$1 2>/dev/null && return; sleep 2; done; return 1; }
w '$key'; echo "Authorization: Bearer $token" > token
printf 'NAME=$name\nADDRESS=$(net).$number\nMAIN=$(net).1\nFILES=$files\nMEMORY=1500m\nCPUS=%s\n' \$c > conf
cat > release.pub <<E
$(cat "$S/release.pub")
E
systemctl enable --now wg-quick@$WG >/dev/null 2>&1 || u "the link does not start (journalctl -u wg-quick@$WG)"
g release && g release.sig && g node.sh || u "the first server cannot be reached at $at, UDP port $WG_PORT. Is that port open in its provider's firewall?"
openssl pkeyutl -verify -pubin -inkey release.pub -rawin -in release -sigfile release.sig >/dev/null 2>&1 && grep -qx "node.sh \$(sha256sum node.sh | cut -d' ' -f1)" release || u "what came over the link is not signed by the first server"
rm release release.sig; chmod 700 node.sh
k=\$(wg genkey); t=\$(openssl rand -hex 24)
echo "\$(echo \$k | wg pubkey) \$(printf %s \$t | sha256sum | cut -d' ' -f1)" | curl -fsS -m 20 -H @token -T - http://$(net).1:8399/key || u "the first server did not take the key"
w "\$k"; echo "Authorization: Bearer \$t" > token
sleep 4; wg syncconf $WG <(wg-quick strip $WG)
g release || g release || u "the first server did not take the new key"; rm release
printf '[Unit]\nDescription=GateCape API node\nAfter=network-online.target docker.service wg-quick@$WG.service\n[Service]\nType=oneshot\nTimeoutStartSec=3600\nExecStart=/bin/bash /opt/capetown-node/node.sh sync\n' > /etc/systemd/system/capetown-node.service
printf '[Unit]\nDescription=GateCape API node: new releases\n[Timer]\nOnBootSec=20\nOnUnitInactiveSec=60\nRandomizedDelaySec=45\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/capetown-node.timer
chmod 644 /etc/systemd/system/capetown-node.*; systemctl daemon-reload; systemctl enable --now capetown-node.timer >/dev/null 2>&1; systemctl start --no-block capetown-node.service
echo "OK    this server is connected. The node starts by itself in a few minutes; the first server says when it takes part."
}
m </dev/null
BOOT
)
  # Unpacked as a whole first (gzip checks its sum): a line that lost a piece on its way through a terminal does nothing.
  line="(if x=\$(echo $(printf '%s\n' "$body" | gzip -9n | base64 -w0) | base64 -d | gunzip); then printf '%s\n' \"\$x\" | \$(command -v sudo) bash; else echo 'FAIL  The line arrived damaged. Nothing was changed. Paste it again.'; fi)"
  # Not into the output that is kept: whoever started this shows it from there, and it goes when it was used.
  (umask 077; say "$line" > "$S/line")
  say
  say "Below is one line for the other server. Paste it there within 30 minutes. It holds a key that works once: send it"
  say "to nobody and into no chat, not as a picture either. It first looks whether everything fits, says what it will do, and"
  say "changes nothing until you type yes. (Shown again by: node line)"
  say "The node there will know the passwords of the whole service: a break-in on that server would be one here."
  say "UDP port $WG_PORT of this server must be reachable from there (a provider's firewall in front of it, if there is one)."
  say "Waiting for $name ...  (to call it off: node cancel)"
  # Meanwhile an update of this server, or another node, may go on.
  flock -u 8
  rm -f "$S/cancel"; touch "$S/line.ready"
  for ((i = 0; i < 1800; i++)); do
    [ -s "$S/inbox/$(net).$number" ] && break
    [ -e "$S/cancel" ] && { rm -f "$S/cancel"; lock; undo_add; die "called off; the line above is of no use any more"; }
    sleep 1
  done
  rm -f "$S/line"
  lock
  got=$(cat "$S/inbox/$(net).$number" 2>/dev/null); rm -f "$S/inbox/$(net).$number"
  [[ "$got" =~ ^[A-Za-z0-9+/]{43}=\ [0-9a-f]{64}$ ]] || { undo_add; die "$name did not come within 30 minutes. Nothing was changed; run \"node add $name\" for a new line."; }
  # Where it came from, for the addresses our lines never lead to.
  body=$(wg show "$WG" endpoints | awk -v k="$pub" '$1==k{print $2}' | sed -E 's/:[0-9]+$//; s/^\[|\]$//g')
  [[ "$body" =~ ^[0-9a-fA-F.:]+$ ]] || body=-
  set_line "$name" "$number" "${got% *}" "$psk" "${got#* }" "$body" 0 || { undo_add; exit 1; }
  write_link && write_door_list || { undo_add; die "the link did not take the node's own key"; }
  ok "$name is connected, from the address $body. If that is not your server: node remove $name --lost, at once, and new passwords"
  main_settings && sync_local && publish || { undo_add; exit 1; }
  say "$name fetches the program and starts ..."
  if ! wait_ready "http://$(net).$number:8380" 1200; then
    # It stays connected and goes on trying; Apache does not know of it yet.
    JOINING=""; trap - EXIT INT TERM HUP
    die "$name did not start within 20 minutes. Look there: journalctl -u capetown-node. When it runs, take it in with: node sync   To give up: node remove $name"
  fi
  JOINING=""; trap - EXIT INT TERM HUP
  rm -f "$S/out/$name"
  write_apache || exit 1
  ok "$name takes part. $(apache_members | wc -l) nodes share the requests."
  say "It copies the files of this server now (see: node list)."
}
set_line() { put "$LIST" "$(grep -sv "^$1 " "$LIST"; say "$*")"; }
drop_lines() { local n; for n in $1; do put "$LIST" "$(grep -v "^$n " "$LIST")" || return 1; rm -f "$S/out/$n"; done; }
undo_add() {
  [ -n "${JOINING:-}" ] || return 0
  local name=$JOINING; JOINING=""
  rm -f "$S/line"; drop_lines "$name"
  write_link; write_door_list; main_settings
  [ -n "$(listed)" ] || no_link
}
# After the last node: nothing of the link stays on this server either.
no_link() {
  docker rm -f capetown-link >/dev/null 2>&1
  systemctl disable --now "wg-quick@$WG" >/dev/null 2>&1
  rm -f "$WG_CONF" /etc/systemd/system/docker.service.d/capetown-link.conf
  rmdir /etc/systemd/system/docker.service.d 2>/dev/null
  systemctl daemon-reload
  if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then ufw delete allow "$WG_PORT/udp" >/dev/null; fi
  rm -rf "$S/line" "$S/depot" "$S/inbox" "$S/image" "$S/link.mjs" "$S/link.key" "$S/net" "$S/release.key" "$S/release.pub"
}

sql() { compose exec -T postgres psql -X -q -At -v ON_ERROR_STOP=1 -U capetown -d capetown -c "$1"; }
remove() {
  local name="${1:-}" lost="${2:-}" number alone i addr gone silent=0
  need_main; lock
  [ -f "$LIST" ] && remotes | grep -qx "$name" || die "there is no node \"$name\" (node list)"
  number=$(field "$name" 2)
  # No new requests, then the files that only it has.
  mkdir -p "$S/out"; : > "$S/out/$name"; write_apache || exit 1
  local left="SELECT count(*) FROM attachments WHERE deleted_at IS NULL AND (exp IS NULL OR exp > now()) AND stores = ARRAY['$name']"
  for ((i = 0; i < 120; i++)); do
    alone=$(sql "$left") || die "the database does not answer"
    [ "$alone" = 0 ] && break
    # Silent for a minute: it is not only starting again.
    if ready_at "http://$(net).$number:8380"; then silent=0; else silent=$((silent + 1)); fi
    if [ $silent -ge 8 ] || [ "$i" = 119 ]; then
      [ "$lost" = --lost ] && { bad "$alone file(s) that only $name had are lost"; break; }
      die "$alone file(s) are on $name alone and it does not hand them over. Start it and try again, or give them up: node remove $name --lost   To let it take part again: node sync"
    fi
    [ $((i % 6)) = 0 ] && say "$alone file(s) are still being copied from $name"
    sleep 5
  done
  # Uploads never end on a node elsewhere (takeUpload in files.ts), so what was copied by now is all there is.
  # Everything is copied. The node hears that it is out, takes itself off its server and closes the link from its side.
  addr="$(net).$number"; gone=0
  if ready_at "http://$addr:8380" && [ "$lost" != --lost ]; then
    printf 'leave %s %s\n' "$name" "$(field "$name" 5)" > "$S/depot/leave.$addr.new"
    if openssl pkeyutl -sign -inkey "$S/release.key" -rawin -in "$S/depot/leave.$addr.new" -out "$S/depot/leave.sig.$addr"; then
      chgrp 1000 "$S/depot/leave"*; chmod 640 "$S/depot/leave"*
      rm -f "$S/inbox/$addr.left"; mv "$S/depot/leave.$addr.new" "$S/depot/leave.$addr"
      say "$name gets no requests any more and cleans up on its server (up to two minutes) ..."
      for ((i = 0; i < 180; i++)); do [ -f "$S/inbox/$addr.left" ] && { gone=1; break; }; sleep 1; done
    fi
    rm -f "$S/depot/leave"*".$addr"* "$S/inbox/$addr.left"
  fi
  rm -f "$S/held/$name"
  drop_lines "$name" || die "$name is still in the list: make room on the disk, then: node remove $name --lost"
  rm -f "$S/inbox/$addr.script"
  write_link; write_door_list
  sql "UPDATE attachments SET stores = array_remove(stores, '$name') WHERE '$name' = ANY(stores)" || bad "the table of files still names $name"
  main_settings; sync_local
  if [ -n "$(listed)" ]; then publish; else no_link; fi
  write_apache
  if [ $gone = 1 ]; then ok "$name is out, and nothing of it is left on its server"
  else
    ok "$name is out, but its server did not clean up by itself. There: sudo bash /opt/capetown-node/node.sh leave"
    say "If that server is no longer yours or somebody broke in there, change the service's passwords as well."
    say "Until then it still holds this service's settings with their passwords, though the link is closed for it."
  fi
}

list() {
  need_main
  local i n all files hs
  say "api-1  this server  $(ready_at "http://127.0.0.1:$MAIN_PORT" && echo ready || echo 'NOT READY')$(! held api-1 || echo '  (taken out)')"
  for ((i = 0; i < $(local_count); i++)); do say "api-$((i + 2))  this server  $(ready_at "http://127.0.0.1:$((LOCAL_FIRST + i))" && echo ready || echo 'NOT READY')$(held "api-$((i + 2))" && echo '  (taken out)')"; done
  [ -n "$(remotes)" ] || return 0
  all=$(sql "SELECT count(*) FROM attachments WHERE deleted_at IS NULL AND stores <> '{}'")
  for n in $(remotes); do
    files=$(sql "SELECT count(*) FROM attachments WHERE deleted_at IS NULL AND '$n' = ANY(stores)")
    hs=$(wg show "$WG" latest-handshakes 2>/dev/null | awk -v k="$(field "$n" 3)" '$1==k{print $2}')
    [ "${hs:-0}" -gt 0 ] 2>/dev/null && hs="last heard of $(( $(date +%s) - hs )) s ago" || hs="not heard of"
    say "$n  $(net).$(field "$n" 2)  $(ready_at "http://$(net).$(field "$n" 2):8380" && echo ready || echo 'NOT READY')  link: $hs  files: $files of $all$([ -f "$S/out/$n" ] && echo '  (gets no requests)')$(held "$n" && echo '  (taken out)')"
    n="$S/inbox/$(net).$(field "$n" 2).script"
    [ -f "$n" ] && [ "$(tr -dc 0-9 < "$n" | head -c 6)" -lt "$(sed -n 's/^SCRIPT=//p' "$DEPLOY/node-remote.sh")" ] && say "    needs a newer script to take new versions. There: sudo bash /opt/capetown-node/node.sh update"
  done
  return 0
}
sync_cmd() {
  # Called after every update, on servers with one node as well: nothing to do there.
  [ -d "$S" ] || return 0
  need_main; lock
  local n; for n in $(remotes); do [ -f "$S/out/$n" ] && ready_at "http://$(net).$(field "$n" 2):8380" && rm -f "$S/out/$n"; done
  sync_all
}
pause() { local n; for n in $(locals); do docker stop -t 15 "$n" >/dev/null && ok "$n is stopped until the next sync"; done; }

# ---------- one node, by hand or from the admin's app "Server" (control.py) ----------
# Exit 3: refused, because no other node of this server would answer. Exit 4: there is no such node. Exit 5 (room_for,
# "node local"): the database has no room for so many. Exit 6: too little memory for them. Exit 7: another change is under way.
here() { [[ "$1" =~ ^api-([1-9])$ ]] && [ "${BASH_REMATCH[1]}" -le $(($(local_count) + 1)) ]; }
hold() {
  local name="${1:-}"
  need_main; lock
  here "$name" || remotes | grep -qx -- "$name" || { bad "there is no node \"$name\" (node list)"; exit 4; }
  held "$name" && { ok "$name is out already"; return 0; }
  one_left "$name" $(($(local_count) + 1)) || { bad "$name stays: no other node of this server answers"; exit 3; }
  mkdir -p "$S/held" && put "$S/held/$name" "$(date +%s)" || exit 1
  write_apache || { rm -f "$S/held/$name"; exit 1; }
  ok "$name gets no new requests. Connections that are open stay until they end. Back again: node unhold $name"
}
unhold() {
  local name="${1:-}"
  need_main; lock
  here "$name" || remotes | grep -qx -- "$name" || { bad "there is no node \"$name\" (node list)"; exit 4; }
  held "$name" || { ok "$name is not out"; return 0; }
  rm -f "$S/held/$name"
  write_apache || { put "$S/held/$name" "$(date +%s)"; exit 1; }
  ok "$name gets requests again"
}
# The container as it is, with the settings it has. Requests go to the other nodes meanwhile; with one node the service
# is away for some seconds.
restart() {
  local name="${1:-}" n id
  # Not need_main: this is also for the first node when it does not run.
  [ "$(id -u)" = 0 ] && [ -f "$ENV_FILE" ] || die "run this as root (sudo), after \"server-setup.sh apply\""
  mkdir -p "$S" && chmod 700 "$S"; lock
  here "$name" || { bad "there is no node \"$name\" on this server (node list)"; exit 4; }
  n=${name#api-}
  # The only one there is may go away for these seconds. Of several, not the last one that works.
  if [ "$(local_count)" -gt 0 ] && ! held "$name" && ready_at "http://127.0.0.1:$(home_port "$n")" && ! one_left "$name" $(($(local_count) + 1)); then
    bad "$name goes on: no other node of this server answers and gets requests"; exit 3
  fi
  if [ "$n" = 1 ]; then id=$(compose ps -aq api 2>/dev/null | head -1); else id="capetown-api-$n"; fi
  [ -n "$id" ] && docker restart -t 15 "$id" >/dev/null || die "$name does not start"
  wait_ready "http://127.0.0.1:$(home_port "$n")" 90 || die "$name started but does not answer"
  ok "$name runs again"
}

# Adding and removing restart the API. Whoever sits in GateCape's own SSH client is cut off then, so these run in a
# session of their own, with their output in a file that is shown meanwhile.
detached() {
  if [ -n "${NODES_DETACHED:-}" ]; then "$@"; return; fi
  need_main
  local log="$S/last.log" pid; : > "$log"; chmod 600 "$log"; rm -f "$S/line.ready"
  say "If the connection breaks off, this goes on by itself. Its output: $log"
  NODES_DETACHED=1 setsid bash "$DEPLOY/nodes.sh" "$@" </dev/null >"$log" 2>&1 &
  pid=$!
  if [ "$1" = add ]; then
    while kill -0 "$pid" 2>/dev/null; do
      if [ -f "$S/line.ready" ]; then sleep 1.2; echo; cat "$S/line"; echo; break; fi
      sleep 0.3
    done &
  fi
  tail -n +1 -f -s 0.3 --pid="$pid" "$log"; wait "$pid"
}

JOINING=""
case "${1:-list}" in
  list) list ;;
  local) if [ -n "${NODES_DETACHED:-}" ]; then set_local "${2:-}"; else detached local "${2:-}"; fi ;;
  add) if [ -n "${NODES_DETACHED:-}" ]; then add "${@:2}"; else detached add "${@:2}"; fi ;;
  remove) if [ -n "${NODES_DETACHED:-}" ]; then remove "${2:-}" "${3:-}"; else detached remove "${2:-}" "${3:-}"; fi ;;
  hold) hold "${2:-}" ;;
  unhold) unhold "${2:-}" ;;
  restart) if [ -n "${NODES_DETACHED:-}" ]; then restart "${2:-}"; else detached restart "${2:-}"; fi ;;
  sync) sync_cmd ;;
  line) cat "$S/line" 2>/dev/null || say "no line is waiting for its server" ;;
  cancel) touch "$S/cancel" 2>/dev/null; say "a line that still waits for its server is called off" ;;
  pause) pause ;;
  *) say "usage: node list | local <count> | add <name> [--files <drive>] [--at <address>] | remove <name> [--lost] | line | cancel | hold <name> | unhold <name> | restart <name> | sync | pause"; exit 2 ;;
esac

#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# "PC" in Apps, Development: small Linux machines for people on this server (README.md, "PC"). Off until switched on.
#   sudo bash pc.sh on [folder]   prepares disk and firewall and starts it, for admins only. The folder (default
#                                 /var/lib/capetown-pc) holds one file of 60 GB with all machines in it
#   sudo bash pc.sh off           stops every machine and the service at once; the machines stay on the disk
#   sudo bash pc.sh remove        off, and deletes all machines and everything this script made
#   sudo bash pc.sh status        what runs, and which version of gVisor guards it
#   sudo bash pc.sh firewall      (every minute, by itself) puts the server's own rules for the service back if they are gone
#   sudo bash pc.sh sync          after an update of the code (server-setup.sh does it)
set -euo pipefail
umask 022
HERE=$(cd "$(dirname "$0")" && pwd)
ENV="$HERE/.env" NIC=capetown-pc UNIT=capetown-pc
MNT=/var/lib/capetown-pc-disk DNS="1.1.1.1 9.9.9.9"
say() { printf '%s\n' "$*"; }
ok() { say "OK    $*"; }
die() { say "FAIL  $*"; exit 1; }
[ "$(id -u)" = 0 ] || die "run it with sudo"
[ -f "$ENV" ] || die "there is no $ENV: set the server up first"
get() { sed -n "s/^$1=//p" "$ENV" | tail -1; }
# .env is the only copy of the secrets: written whole beside it, checked, then put in its place.
put() { rewrite "$1" "$1=$2"; }
unput() { rewrite "$1"; }
rewrite() {
  local n; n=$(mktemp "$ENV.XXXXXX")
  chown --reference="$ENV" "$n"; chmod --reference="$ENV" "$n"
  { grep -v "^$1=" "$ENV" || true; [ $# -lt 2 ] || printf '%s\n' "$2"; } > "$n" || { rm -f "$n"; die "$ENV could not be written"; }
  [ "$(grep -vc "^$1=" "$n" || true)" = "$(grep -vc "^$1=" "$ENV" || true)" ] && { [ $# -lt 2 ] || [ "$(tail -1 "$n")" = "$2" ]; } || { rm -f "$n"; die "$ENV could not be written"; }
  mv "$n" "$ENV"
}
dc() { (cd "$HERE" && docker compose --profile pc "$@"); }
is_on() { [ "$(get PC)" = admin ]; }

# This server's own addresses: those of its network cards, and what its names lead to. A machine reaches none of them.
# One that was known once stays: a name that does not answer today must not open the way to it.
own() {
  local d h; d=$(get DOMAIN)
  { ip -4 -o addr show scope global | awk -v n=$NIC '$2 != n {print $4}' | cut -d/ -f1
    for h in "$d" "www.$d" "api.$d" "livekit.$d" "turn.$d" $(printf '%s,%s' "$(get EXTRA_ORIGINS)" "$(get INFO_ORIGIN)" | tr ',' '\n' | sed -n 's#^https\?://##p'); do { getent ahostsv4 "$h" 2>/dev/null || true; } | awk '{print $1}'; done
    get PC_OWN_ADDRESSES | tr ',' '\n'
  } | grep -E '^[0-9]+(\.[0-9]+){3}$' | grep -v '^127\.' | sort -u
}

# Newer kernels stop counting who has how much on the disk while something large is erased, to save time. Here the count
# is the limit, and what is erased is small: never stop. Forgotten at each mount, so it is said again every minute.
count() {
  local f="/sys/fs/btrfs/$(findmnt -no UUID "$MNT" 2>/dev/null)/qgroups/drop_subtree_threshold"
  if [ -w "$f" ] && [ "$(cat "$f")" != 8 ]; then echo 8 > "$f" || true; fi
}

# The server's own rules for the service's network, tied to its bridge and to nothing else. The service has a set of its
# own inside; these are here because the thing that is guarded must not be the only one that guards.
firewall() {
  local w="iptables -w 10" a
  own_now=$(own | paste -sd, -); [ -n "$own_now" ] || die "this server's own addresses are not known"
  $w -N CAPETOWN-PC-NEW 2>/dev/null || $w -F CAPETOWN-PC-NEW
  a="$w -A CAPETOWN-PC-NEW"
  $a -m conntrack --ctstate ESTABLISHED -j RETURN
  local n; for n in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4 ${own_now//,/ }; do $a -d "$n" -j DROP; done
  for n in $DNS; do $a -d "$n" -p udp --dport 53 -j RETURN; $a -d "$n" -p tcp --dport 53 -j RETURN; done
  $a -p tcp -m multiport --dports 80,443 -j RETURN
  $a -j DROP
  # The new set is complete before it takes the old one's place.
  $w -N DOCKER-USER 2>/dev/null || true
  $w -I DOCKER-USER 1 -i $NIC -j CAPETOWN-PC-NEW
  while $w -D DOCKER-USER -i $NIC -j CAPETOWN-PC 2>/dev/null; do :; done
  $w -F CAPETOWN-PC 2>/dev/null && $w -X CAPETOWN-PC
  $w -E CAPETOWN-PC-NEW CAPETOWN-PC
  $w -C INPUT -i $NIC -j DROP 2>/dev/null || $w -I INPUT 1 -i $NIC -j DROP
  if command -v ip6tables >/dev/null; then ip6tables -w 10 -C INPUT -i $NIC -j DROP 2>/dev/null || ip6tables -w 10 -I INPUT 1 -i $NIC -j DROP 2>/dev/null || true; fi
}
# Whether everything is where it belongs: the way out first in its chain, the way in closed before anything else opens it.
firewall_fine() {
  [ "$(iptables -w 10 -S DOCKER-USER 2>/dev/null | grep '^-A' | head -1)" = "-A DOCKER-USER -i $NIC -j CAPETOWN-PC" ] &&
    [ "$(iptables -w 10 -S INPUT | grep '^-A' | head -1)" = "-A INPUT -i $NIC -j DROP" ] &&
    [ "$(iptables -w 10 -S CAPETOWN-PC 2>/dev/null | tail -1)" = "-A CAPETOWN-PC -j DROP" ]
}
firewall_keep() {
  firewall_fine && return 0
  while iptables -w 10 -D INPUT -i $NIC -j DROP 2>/dev/null; do :; done
  firewall
  firewall_fine || { dc kill pc || true; die "the firewall rules for the PCs could not be set: they were stopped"; }
  ok "firewall rules for the PCs set"
}
firewall_gone() {
  local w="iptables -w 10"
  while $w -D INPUT -i $NIC -j DROP 2>/dev/null; do :; done
  while $w -D DOCKER-USER -i $NIC -j CAPETOWN-PC 2>/dev/null; do :; done
  $w -F CAPETOWN-PC 2>/dev/null && $w -X CAPETOWN-PC || true
  while ip6tables -w 10 -D INPUT -i $NIC -j DROP 2>/dev/null; do :; done
}

# One file with the whole room given to it at once, so the machines never take more of the disk than that.
disk() {
  local folder=$1 gb=60 free keep=20
  [ ! -L "$folder" ] || die "$folder is a link"
  if [ -e "$folder" ] && [ ! -e "$folder/capetown-pc" ]; then [ -d "$folder" ] && [ -z "$(ls -A "$folder")" ] || die "$folder is there already and is not ours"; fi
  local up; up=$(dirname "$folder"); [ -d "$up" ] && [ "$(stat -c %u "$up")" = 0 ] || die "$up is no folder of root's"
  if [ ! -e "$folder/capetown-pc" ]; then
    free=$(df --output=avail -BG "$up" | tail -1 | tr -dc 0-9)
    [ $((free - gb)) -ge $keep ] || die "$folder: $free GB are free there; $gb GB are needed and $keep GB must stay free"
    command -v mkfs.btrfs >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-remove btrfs-progs >/dev/null
    modprobe btrfs 2>/dev/null || true
    grep -qw btrfs /proc/filesystems || die "this server's kernel has no btrfs"
    install -d -m 700 -o root -g root "$folder"
    rm -f "$folder/machines.img"
    fallocate -l ${gb}G "$folder/machines.img"; chmod 600 "$folder/machines.img"
    mkfs.btrfs -q "$folder/machines.img"
    : > "$folder/capetown-pc"
    ok "$gb GB in $folder"
  fi
  [ "$(stat -c %u "$folder")" = 0 ] || die "$folder is not root's"
  # Not its rights once it is mounted: gVisor's processes, which are nobody, must get through its top folder.
  mountpoint -q "$MNT" || install -d -m 700 "$MNT"
  cat > "/etc/systemd/system/$(systemd-escape -p --suffix=mount "$MNT")" <<U
[Unit]
Description=GateCape: the disk of the PCs
RequiresMountsFor=$folder
[Mount]
What=$folder/machines.img
Where=$MNT
Type=btrfs
Options=loop,nodev,nosuid,noatime
[Install]
WantedBy=multi-user.target
U
  chmod 644 "/etc/systemd/system/$(systemd-escape -p --suffix=mount "$MNT")"; systemctl daemon-reload
  systemctl enable -q "$(systemd-escape -p --suffix=mount "$MNT")"
  mountpoint -q "$MNT" || systemctl start "$(systemd-escape -p --suffix=mount "$MNT")"
  mountpoint -q "$MNT" || die "the disk of the PCs is not mounted"
  : > "$MNT/capetown-pc"
}
# The real disk under the folder, for the limit on reading and writing.
drive() { local d; d=$(df --output=source "$1" | tail -1); d=$(lsblk -no PKNAME "$d" 2>/dev/null | head -1 | grep . || basename "$d"); [ -b "/dev/$d" ] && echo "/dev/$d"; }

settings() {
  local n; n=$(nproc)
  [ "$n" -ge 4 ] || die "this server has only $n processor cores; the PCs would need them all"
  put PC_CORES "$((n - (n / 4 > 4 ? 4 : n / 4)))-$((n - 1))"
  put PC_OWN_ADDRESSES "$(own | paste -sd, -)"
  local d; d=$(drive "$(get PC_FOLDER)") || die "which drive $(get PC_FOLDER) lies on was not found, so its reading and writing could not be limited"
  put PC_DRIVE "$d"
  [ -n "$(get PC_KEY)" ] || put PC_KEY "$(openssl rand -hex 32)"
}
timer() {
  cat > /etc/systemd/system/$UNIT-firewall.service <<U
[Unit]
Description=GateCape: the server's firewall rules for the PCs
After=docker.service
[Service]
Type=oneshot
ExecStart=/bin/bash $HERE/pc.sh firewall
U
  cat > /etc/systemd/system/$UNIT-firewall.timer <<U
[Unit]
Description=GateCape: looks every minute that the firewall rules for the PCs are there
[Timer]
OnBootSec=5s
OnUnitActiveSec=60s
AccuracySec=5s
[Install]
WantedBy=timers.target
U
  systemctl daemon-reload; systemctl enable -q --now $UNIT-firewall.timer
}
up() {
  dc build -q pc || die "the service could not be built"
  dc up -d --no-deps pc
  say "waiting for its check: a throwaway PC tries what no PC may do (up to two minutes)"
  local h=""; for _ in $(seq 60); do h=$(dc exec -T pc node /opt/pc/door.mjs status 2>/dev/null || true); case "$h" in *'"ready":true'*) ok "the check passed"; return 0 ;; esac; sleep 2; done
  dc logs --no-log-prefix --tail 15 pc
  die "the check did not pass, so no PC can be started. Nothing else on this server is affected"
}
# The emergency stop. It believes only what it sees. compose needs a sound .env and compose file, so Docker itself is
# asked too: for what holds the disk of the machines, which nothing else on this server does.
there() { docker ps -aq --filter "volume=$MNT"; }
halt() {
  local left
  dc rm -sf pc || true
  left=$(there) || die "Docker does not answer, so whether the PCs were stopped is NOT known. systemctl stop docker stops everything on this server"
  for c in $left; do docker rm -f "$c" >/dev/null 2>&1 || true; done
  left=$(there) || die "Docker does not answer, so whether the PCs were stopped is NOT known"
  [ -z "$left" ] || die "the PCs are STILL RUNNING: docker could not stop $left"
}
api() { if [ -f "$HERE/server-setup.sh" ]; then bash "$HERE/server-setup.sh" api-again; else (cd "$HERE" && docker compose up -d --no-deps api); fi; }

case "${1:-status}" in
  on)
    [ "${2:-}" != all ] || die "for everybody it is not ready yet: README.md, \"PC\""
    folder=${2:-$(get PC_FOLDER)}; folder=${folder:-/var/lib/capetown-pc}
    case "$folder" in /*) ;; *) die "the folder must be a whole path" ;; esac
    [ -z "$(get PC_FOLDER)" ] || [ "$(get PC_FOLDER)" = "$folder" ] || die "the PCs are in $(get PC_FOLDER) already"
    [ "$(uname -m)" = x86_64 ] || die "only for x86-64 servers"
    disk "$folder"; count; put PC_FOLDER "$folder"; settings
    firewall_keep; timer
    up
    put PC admin; api; ok "PC is on, for admins" ;;
  off)
    put PC off || say "MISS  .env still says that PC is on"
    # The app closes also when the machines could not be stopped.
    bad=0; (halt) || bad=1; api || say "MISS  the API did not start again without PC"
    [ $bad = 0 ] || exit 1
    ok "PC is off; every machine was stopped"
    say "The machines stay on the disk, also those of accounts that are deleted meanwhile or unused for 30 days: they are"
    say "erased when PC is on again. To erase all of them now: server-setup.sh pc remove" ;;
  remove)
    folder=$(get PC_FOLDER); [ -n "$folder" ] || die "there is nothing to remove"
    read -r -p "This deletes every PC with everything in it. Type remove: " a; [ "$a" = remove ] || die "nothing was removed"
    put PC off; halt
    systemctl disable -q --now $UNIT-firewall.timer 2>/dev/null || true
    m=$(systemd-escape -p --suffix=mount "$MNT"); systemctl disable -q --now "$m" 2>/dev/null || true
    ! mountpoint -q "$MNT" || die "$MNT is still in use"
    rm -f "/etc/systemd/system/$m" /etc/systemd/system/$UNIT-firewall.service /etc/systemd/system/$UNIT-firewall.timer; systemctl daemon-reload
    firewall_gone
    if [ ! -L "$folder" ] && [ -e "$folder/capetown-pc" ] && [ "$(stat -c %u "$folder")" = 0 ]; then rm -f "$folder/machines.img" "$folder/capetown-pc"; rmdir "$folder" || true; fi
    rmdir "$MNT" 2>/dev/null || true
    # Its network and its image. The volume of its socket stays, empty: the API's own container holds it.
    project=$(dc config --format json 2>/dev/null | sed -n '2s/.*"name": "\([^"]*\)".*/\1/p')
    if [ -n "$project" ]; then docker network rm "${project}_pc" >/dev/null 2>&1 || true; docker image rm "$project-pc" >/dev/null 2>&1 || true; fi
    for k in PC_FOLDER PC_CORES PC_DRIVE PC_OWN_ADDRESSES PC_KEY; do unput $k; done
    api; ok "the PCs are gone" ;;
  firewall) if is_on || dc ps -q pc 2>/dev/null | grep -q .; then count; firewall_keep; fi ;;
  sync) if is_on; then settings; firewall_keep; firewall; up; fi ;;
  status)
    if is_on; then say "PC is on, for admins"; else say "PC is off"; exit 0; fi
    firewall_fine && ok "the server's firewall rules" || say "MISS  the server's firewall rules"
    mountpoint -q "$MNT" && ok "their disk: $(df -h --output=used,size "$MNT" | tail -1 | awk '{print $1" of "$2" used"}')" || say "MISS  their disk"
    dc exec -T pc node /opt/pc/door.mjs status || say "MISS  the service"
    dc exec -T pc runsc --version 2>/dev/null | head -1 || true ;;
  *) say "usage: $0 on [folder]|off|remove|status"; exit 2 ;;
esac

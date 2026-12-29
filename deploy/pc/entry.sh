#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Starts the service behind "PC": the rules of its network, a Docker of its own, and the door. Runs in the "pc" container
# only. When Docker or the door ends, everything ends, and compose starts it again. The disk of the machines is mounted
# by the server itself (pc.sh) and handed in at /pcs: this container has no disk of the server.
set -euo pipefail
say() { echo "pc: $*"; }
[ -e /pcs/capetown-pc ] && [ "$(stat -f -c %T /pcs)" = btrfs ] || { say "the disk of the machines is not mounted (server-setup.sh pc status)"; sleep 30; exit 1; }
# gVisor's own processes are nobody, and their folder lies in here.
chmod 755 /pcs
# Where the kernel says whether it still knows how much each machine has.
export PC_UUID=$(btrfs filesystem show /pcs | sed -n 's/.*uuid: \([0-9a-f-]*\).*/\1/p')
# Counting starts before the first machine is there.
[ -e "/sys/fs/btrfs/$PC_UUID/qgroups" ] || btrfs quota enable /pcs
# Docker makes a group for each machine.
awk '$3 ~ /^cgroup/ {print $2}' /proc/mounts | while read -r m; do mount -o remount,bind,rw "$m"; done

# The network. Machines sit on the bridge "pcs". Everything they send goes through PC-OUT, which ends in DROP; replies
# come back by the state of the connection. Rules are in place before Docker, so no machine ever runs without them. The
# server has a second set of its own for this container (pc.sh, firewall), which nothing in here can change.
NET=10.231.0.0/16 DNS="${PC_DNS:-1.1.1.1 9.9.9.9}"
ip link add pcs type bridge && ip addr add 10.231.0.1/16 dev pcs && ip link set pcs up
# Between two machines the bridge itself would pass things on, and iptables does not see that.
ebtables-nft -P FORWARD DROP
iptables -P FORWARD DROP; iptables -P INPUT DROP
iptables -A INPUT -i lo -j ACCEPT
# Docker and the door themselves have no business outside.
iptables -P OUTPUT DROP; iptables -A OUTPUT -o lo -j ACCEPT
iptables -N PC-OUT
o() { iptables -A PC-OUT "$@"; }
o ! -s "$NET" -j DROP
# More than this much a second is thrown away, which slows a transfer down. Per machine, sent and received.
o -m hashlimit --hashlimit-name pc-up --hashlimit-mode srcip --hashlimit-above "${PC_UP:-2mb/s}" --hashlimit-burst 8mb -j DROP
for n in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4; do o -d "$n" -j DROP; done
[ -n "${PC_OWN_ADDRESSES:-}" ] || { say "the server's own addresses are not known (server-setup.sh pc on)"; sleep 30; exit 1; }
for n in ${PC_OWN_ADDRESSES//,/ }; do o -d "$n" -j DROP; done
o -m conntrack --ctstate ESTABLISHED -j ACCEPT
for d in $DNS; do
  o -p udp -d "$d" --dport 53 -m hashlimit --hashlimit-name pc-dns --hashlimit-mode srcip --hashlimit-upto 30/s --hashlimit-burst 100 -j ACCEPT
  o -p tcp -d "$d" --dport 53 -m hashlimit --hashlimit-name pc-dnst --hashlimit-mode srcip --hashlimit-upto 5/s --hashlimit-burst 10 -j ACCEPT
done
# The web only: enough for packages, git and downloads, and no way to other servers' SSH, mail or databases. The two
# numbers make it useless for searching the net or flooding somebody.
o -p tcp --syn -m multiport --dports 80,443 -m connlimit --connlimit-above "${PC_CONNECTIONS:-100}" --connlimit-mask 32 --connlimit-saddr -j REJECT --reject-with tcp-reset
o -p tcp --syn -m multiport --dports 80,443 -m hashlimit --hashlimit-name pc-new --hashlimit-mode srcip --hashlimit-upto "${PC_NEW:-5/s}" --hashlimit-burst 60 -m conntrack --ctstate NEW -j ACCEPT
o -j DROP
iptables -A FORWARD -i pcs -o pcs -j DROP
iptables -A FORWARD -i pcs -j PC-OUT
iptables -A FORWARD -o pcs -m hashlimit --hashlimit-name pc-down --hashlimit-mode dstip --hashlimit-above "${PC_DOWN:-10mb/s}" --hashlimit-burst 20mb -j DROP
iptables -A FORWARD -o pcs -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
[ ! -e /proc/sys/net/ipv6/conf/all/disable_ipv6 ] || echo 1 > /proc/sys/net/ipv6/conf/all/disable_ipv6

# Docker's own iptables rules are switched off (its FORWARD rules would let machines out past ours), so the one thing
# needed of them, the shared address, is set here.
iptables -t nat -A POSTROUTING -s "$NET" ! -o pcs -j MASQUERADE
[ "$(cat /proc/sys/net/ipv4/ip_forward)" = 1 ] || echo 1 > /proc/sys/net/ipv4/ip_forward

# After a kill or a power cut its old number still lies there, and Docker would never start again.
rm -f /var/run/docker.pid /var/run/docker/containerd/containerd.pid
dind dockerd --host=unix:///var/run/docker.sock &
D=$!
for _ in $(seq 60); do docker version >/dev/null 2>&1 && break; kill -0 $D 2>/dev/null || exit 1; sleep 0.5; done

# What a new PC starts with, once per version of it.
export PC_IMAGE=machine:$(cat /machine/etc/os-release /machine/var/lib/dpkg/status /machine/etc/motd /machine/etc/profile.d/greeting.sh | sha256sum | cut -c1-16)
if ! docker image inspect "$PC_IMAGE" >/dev/null 2>&1; then
  say "unpacking what a new PC starts with"
  tar -C /machine --numeric-owner -c . | docker import - "$PC_IMAGE" >/dev/null
fi
# Older ones go as soon as no PC was made from them.
docker images --format '{{.Repository}}:{{.Tag}}' | { grep '^machine:' || true; } | { grep -vxF "$PC_IMAGE" || true; } | while read -r i; do docker rmi "$i" >/dev/null 2>&1 || true; done

# What quotas of erased machines left behind.
btrfs qgroup clear-stale /pcs 2>/dev/null || true

# The three files every machine sees and none can write into. Docker's own would lie outside a machine's room on the disk.
mkdir -p /opt/pc/etc; chmod 755 /opt/pc /opt/pc/etc
printf '127.0.0.1\tlocalhost\n127.0.1.1\tpc\n' > /opt/pc/etc/hosts; echo pc > /opt/pc/etc/hostname
for d in $DNS; do echo "nameserver $d"; done > /opt/pc/etc/resolv.conf; chmod 644 /opt/pc/etc/*

node /opt/pc/door.mjs & N=$!
over() { trap - TERM INT; kill $N 2>/dev/null; wait $N 2>/dev/null; kill $D 2>/dev/null; wait $D 2>/dev/null; exit "${1:-0}"; }
trap 'over 0' TERM INT
wait -n || true
say "Docker or the door ended"; over 1

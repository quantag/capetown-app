#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# The trial's far end: real OpenVPN servers on TCP (needs root, /dev/net/tun, apt install openvpn openssh-server),
# an SSH server and a byte source behind them. Everything lands in /tmp/ovpn. See README.md beside this file.
set -e
mkdir -p /tmp/ovpn/pki && cd /tmp/ovpn/pki
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout ca.key -out ca.crt -days 30 -subj "/CN=Trial CA" 2>/dev/null
mk() { openssl req -newkey rsa:2048 -nodes -keyout $1.key -out $1.csr -subj "/CN=$1" 2>/dev/null; printf "basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=$2\n" > $1.ext; openssl x509 -req -in $1.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out $1.crt -days 30 -extfile $1.ext 2>/dev/null; }
mk server serverAuth; mk client clientAuth
openvpn --genkey tls-crypt tc.key; openvpn --genkey tls-auth ta.key
openvpn --genkey tls-crypt-v2-server tc2s.key; openvpn --tls-crypt-v2 tc2s.key --genkey tls-crypt-v2-client tc2c.key
cd /tmp/ovpn
printf '#!/bin/sh\n[ "$username" = "anna" ] && [ "$password" = "right horse" ] && exit 0\nexit 1\n' > check.sh; chmod +x check.sh
base() { printf "dev $1\ndev-type tun\ntopology subnet\nca pki/ca.crt\ncert pki/server.crt\nkey pki/server.key\ndh none\nkeepalive 10 60\nverb 3\nduplicate-cn\nproto tcp-server\nport $2\nserver 10.$3.0.0 255.255.255.0\n"; }
{ base tun10 11940 8; echo "tls-crypt pki/tc.key"; echo "data-ciphers AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305"; } > crypt.conf
{ base tun12 11942 12; } > plain.conf
{ base tun13 11943 13; echo "tls-auth pki/ta.key 0"; echo "data-ciphers CHACHA20-POLY1305"; } > auth.conf
{ base tun14 11944 14; echo "tls-crypt-v2 pki/tc2s.key"; echo "data-ciphers AES-128-GCM"; } > crypt2.conf
{ base tun15 11945 15; echo "tls-crypt pki/tc.key"; echo "script-security 3"; echo "auth-user-pass-verify /tmp/ovpn/check.sh via-env"; echo "verify-client-cert none"; echo "username-as-common-name"; } > user.conf
for c in crypt plain auth crypt2 user; do openvpn --cd /tmp/ovpn --config $c.conf --log /tmp/ovpn/$c.log --daemon ovpn-$c; done
mkdir -p /run/sshd; ssh-keygen -A >/dev/null; useradd -m -s /bin/bash trial 2>/dev/null || true; echo 'trial:trial-pass-1' | chpasswd
/usr/sbin/sshd -p 2222 -o PasswordAuthentication=yes
cat > source.py <<'P'
import socket, threading
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(('0.0.0.0', 9)); s.listen(8)
def serve(c):
    try:
        c.sendall(b'bytes follow\n'); block = b'x' * 65536
        for _ in range(800): c.sendall(block)
    except Exception: pass
    c.close()
while True:
    c, _ = s.accept(); threading.Thread(target=serve, args=(c,), daemon=True).start()
P
(nohup python3 -I source.py >/dev/null 2>&1 &)
echo "servers: crypt 11940 (10.8.0.1), plain 11942, auth 11943, crypt2 11944, user 11945 (anna / right horse); ssh 2222 (trial / trial-pass-1); bytes on port 9"

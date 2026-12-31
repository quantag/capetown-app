#!/bin/bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
# Runs INSIDE the tool of cluster.py (see Dockerfile): no network, a read-only system, /w in memory only.
# What it gets comes as a tar on its input, what it made leaves as a tar on its output; nothing else leaves.
# Every name and number in the files it reads was checked by cluster.py before; this script trusts none of them
# further than as text for a certificate.
set -euo pipefail
umask 077
cd /w && mkdir in out && tar -x -C in --no-same-owner --no-same-permissions
exec 3>&1 1>&2   # only the tar at the end may write to the real output
I=/w/in O=/w/out
openssl version | grep -Eq '^OpenSSL (3\.([5-9]|[1-9][0-9])|[4-9])' || { echo "this OpenSSL is too old for ML-DSA"; exit 3; }

spki() { openssl pkey -inform DER -in "$1" -pubout -outform DER | openssl dgst -sha256 -r | cut -d' ' -f1; }
certspki() { openssl x509 -in "$1" -pubkey -noout | openssl pkey -pubin -pubout -outform DER | openssl dgst -sha256 -r | cut -d' ' -f1; }
serial() { echo "0x01$(openssl rand -hex 15)"; }   # not secret, only different
conf() {  # conf <file> <common name> <what: root|signing> <hash of the other half's key>
  local name id gen; name=$(cat $I/name); id=$(cat $I/id); gen=$(cat $I/generation 2>/dev/null || echo 0)
  {
    printf '[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nO=GateCape cluster %s\nCN=%s\n' "$name" "$2"
    printf '[root]\nbasicConstraints=critical,CA:true,pathlen:1\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n'
    printf 'subjectAltName=URI:urn:gatecape:cluster:%s,URI:urn:gatecape:id:%s,URI:urn:gatecape:pair:%s\n' "$name" "$id" "$4"
    printf '[signing]\nbasicConstraints=critical,CA:true,pathlen:0\nkeyUsage=critical,digitalSignature,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n'
    printf 'subjectAltName=URI:urn:gatecape:cluster:%s,URI:urn:gatecape:id:%s,URI:urn:gatecape:signing:%s,URI:urn:gatecape:pair:%s\n' "$name" "$id" "$gen" "$4"
  } > "$1"
}
selfsigned() {  # selfsigned <key> <other key> <out>
  conf /w/c "root" root "$(spki "$2")"
  openssl req -new -x509 -key "$1" -keyform DER -config /w/c -extensions root -days "$(cat $I/root-days)" -set_serial "$(serial)" -out "$3"
}
issued() {  # issued <key> <other key> <root key> <root cert> <out>
  conf /w/c "signing $(cat $I/generation)" signing "$(spki "$2")"
  openssl req -new -key "$1" -keyform DER -config /w/c -out /w/csr
  openssl x509 -req -in /w/csr -CA "$4" -CAkey "$3" -CAkeyform DER -extfile /w/c -extensions signing -days "$(cat $I/signing-days)" -set_serial "$(serial)" -out "$5" 2>/dev/null
}
same() { [ "$(spki "$1")" = "$(certspki "$2")" ]; }

case "${1:-}" in
  # A new cluster: the four certificates of the root pair and of the first signing pair. No key leaves.
  init)
    # The secret bytes of the four keys were drawn by cluster.py on the server itself; here they only become keys.
    for k in root-ed root-ml sign-ed sign-ml; do openssl pkey -inform DER -in $I/$k.key -noout; done
    K=$I
    selfsigned $K/root-ed.key $K/root-ml.key $O/root-ed.crt
    selfsigned $K/root-ml.key $K/root-ed.key $O/root-ml.crt
    issued $K/sign-ed.key $K/sign-ml.key $K/root-ed.key $O/root-ed.crt $O/sign-ed.crt
    issued $K/sign-ml.key $K/sign-ed.key $K/root-ml.key $O/root-ml.crt $O/sign-ml.crt
    spki $K/root-ed.key > $O/root-ed.hash; spki $K/root-ml.key > $O/root-ml.hash ;;
  # Are these two keys the root's? (The keys were built again from the line the admin keeps.)
  check)
    if same $I/root-ed.key $I/root-ed.crt && same $I/root-ml.key $I/root-ml.crt; then echo yes > $O/same; fi ;;
  # Both signatures of the signing pair under one text.
  sign)
    same $I/sign-ed.key $I/sign-ed.crt || exit 4
    same $I/sign-ml.key $I/sign-ml.crt || exit 4
    openssl pkeyutl -sign -inkey $I/sign-ed.key -keyform DER -rawin -in $I/text -out $O/sig-ed
    openssl pkeyutl -sign -inkey $I/sign-ml.key -keyform DER -in $I/text -out $O/sig-ml ;;
  # Everything somebody else can check, and what the certificates say. Needs no key.
  look)
    for h in ed ml; do
      openssl verify -x509_strict -CAfile $I/root-$h.crt $I/root-$h.crt >/dev/null
      openssl verify -x509_strict -CAfile $I/root-$h.crt $I/sign-$h.crt >/dev/null
      openssl x509 -in $I/sign-$h.crt -pubkey -noout > /w/pub-$h
    done
    openssl pkeyutl -verify -pubin -inkey /w/pub-ed -rawin -in $I/text -sigfile $I/sig-ed >/dev/null
    openssl pkeyutl -verify -pubin -inkey /w/pub-ml -in $I/text -sigfile $I/sig-ml >/dev/null
    for c in root-ed root-ml sign-ed sign-ml; do
      {
        echo "key=$(certspki $I/$c.crt)"
        echo "print=$(openssl x509 -in $I/$c.crt -outform DER | openssl dgst -sha256 -r | cut -d' ' -f1)"
        openssl x509 -in $I/$c.crt -noout -serial -startdate -enddate -dateopt iso_8601
        echo "algorithm=$(openssl x509 -in $I/$c.crt -noout -text | sed -n 's/^ *Public Key Algorithm: //p' | head -1)"
        echo "signed=$(openssl x509 -in $I/$c.crt -noout -text | sed -n 's/^ *Signature Algorithm: //p' | head -1)"
        echo "names=$(openssl x509 -in $I/$c.crt -noout -ext subjectAltName | tail -n +2 | tr -d ' \n')"
      } > $O/$c.txt
    done
    openssl version > $O/version
    echo yes > $O/good ;;
  *) echo "unknown work"; exit 2 ;;
esac
tar -c -C $O . >&3

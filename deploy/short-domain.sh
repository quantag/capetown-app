#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
#
# The short address for profile links, on the web server (needs root). server-setup.sh apply runs it too.
#   gcape.me/<username>, also with @   goes to https://gatecape.app/@<username>
#   anything else there                goes to https://gatecape.com/
# It only sends on: no file is served from it, it is in no list of the API's origins, and no passkey belongs to it.
# Every name of the right shape is sent on alike, so the answer never says whether somebody has that name. The
# address asked for is not written into the access log, and the query is dropped.
#
#   short-domain.sh check   only looks
#   short-domain.sh apply   the Apache site, its certificate (certbot), then the https part
#   short-domain.sh undo    takes the site out again (the certificate stays)
#
# Until the DNS record of the name leads to this server, apply changes nothing and says so. The app shows the short
# address only once the API server itself got the right answer from it (apps/server/src/shortLink.ts).
set -u
MODE="${1:-check}"
NAME="${SHORT:-gcape.me}"
APP="${APP:-gatecape.app}"
INFO="${INFO:-gatecape.com}"
A2="${A2:-/etc/apache2}"
LE="${LE:-/etc/letsencrypt}"
ACME="${ACME:-/var/www/${NAME//./-}-acme}"
SITE="$A2/sites-available/${NAME//./-}.conf"
CERT="$LE/live/$NAME"
FAILED=0

say() { printf '%s\n' "$*"; }
ok() { say "  OK    $*"; }
bad() { say "  FAIL  $*"; FAILED=1; }
sound() { apache2ctl configtest 2>&1 | grep -q 'Syntax OK'; }
re() { printf '%s' "${1//./\\.}"; }
first4() { getent ahostsv4 "$1" 2>/dev/null | awk 'NR==1 { print $1 }'; }
# Where the name answers a request made on this very server.
goes() { curl -s -m 10 --noproxy '*' -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "$NAME:${2:-443}:127.0.0.1" "${3:-https}://$NAME$1"; }
has_cert() { [ -s "$CERT/fullchain.pem" ] && [ -s "$CERT/privkey.pem" ]; }

# The rules of both parts. A username: a letter, then 2 to 31 letters, digits or _ (as in the API and the app).
sends() {
  cat <<RULES
    RewriteEngine On
    RewriteCond %{REQUEST_URI} !^/\\.well-known/acme-challenge/
    RewriteRule ^/@?([A-Za-z][A-Za-z0-9_]{2,31})/?\$ https://$APP/@\$1 [R=302,L,QSD]
    RewriteCond %{REQUEST_URI} !^/\\.well-known/acme-challenge/
    RewriteRule ^ https://$INFO/ [R=302,L,QSD]
    Header always set Referrer-Policy "no-referrer"
    Header always set X-Robots-Tag "noindex"
    Header always set X-Content-Type-Options "nosniff"
    Header always set Cache-Control "no-store"
    # When and how it answered, never which address was asked for: a name in a link is somebody's.
    CustomLog \${APACHE_LOG_DIR}/${NAME//./-}-access.log "%t %>s"
RULES
}
site() {
  say "# Written by deploy/short-domain.sh. $NAME only sends on, it serves no page."
  say "<VirtualHost *:80>"
  say "    ServerName $NAME"
  # The certificate's own check is the one thing that is answered here.
  say "    Alias /.well-known/acme-challenge/ $ACME/.well-known/acme-challenge/"
  say "    <Directory $ACME>"
  say "        Require all granted"
  say "        Options None"
  say "        AllowOverride None"
  say "    </Directory>"
  sends
  say "</VirtualHost>"
  if [ "${1:-}" = https ]; then
    say "<IfModule mod_ssl.c>"
    say "<VirtualHost *:443>"
    say "    ServerName $NAME"
    say "    SSLEngine on"
    say "    SSLCertificateFile $CERT/fullchain.pem"
    say "    SSLCertificateKeyFile $CERT/privkey.pem"
    [ -f "$LE/options-ssl-apache.conf" ] && say "    Include $LE/options-ssl-apache.conf"
    say '    Header always set Strict-Transport-Security "max-age=31536000"'
    sends
    say "</VirtualHost>"
    say "</IfModule>"
  fi
}

check() {
  say "== $NAME"
  local here there got
  here=$(first4 "$APP"); there=$(first4 "$NAME")
  if [ -z "$there" ]; then bad "$NAME has no DNS record yet"; elif [ "$there" = "$here" ]; then ok "DNS leads to this server ($there)"; else bad "DNS of $NAME leads to $there, $APP is at $here"; fi
  [ -f "$A2/sites-enabled/$(basename "$SITE")" ] && ok "Apache site" || { bad "no Apache site yet"; return; }
  has_cert && ok "certificate" || { bad "no certificate yet"; return; }
  got=$(goes /gatecape_probe); [ "$got" = "302 https://$APP/@gatecape_probe" ] && ok "https://$NAME/gatecape_probe goes to $APP/@gatecape_probe" || bad "https://$NAME/gatecape_probe answers: $got"
  got=$(goes /@gatecape_probe); [ "$got" = "302 https://$APP/@gatecape_probe" ] && ok "the same with @" || bad "https://$NAME/@gatecape_probe answers: $got"
  got=$(goes /); [ "$got" = "302 https://$INFO/" ] && ok "https://$NAME/ goes to $INFO" || bad "https://$NAME/ answers: $got"
  got=$(goes '/a/b?x=1'); [ "$got" = "302 https://$INFO/" ] && ok "anything else goes to $INFO, the query dropped" || bad "https://$NAME/a/b?x=1 answers: $got"
}

# Puts a site file in place; if Apache does not take it, the one before comes back.
put() {
  local keep=""
  [ -f "$SITE" ] && { keep=$(mktemp); cp "$SITE" "$keep"; }
  site "${1:-}" > "$SITE"
  a2enmod -q rewrite headers ${1:+ssl} >/dev/null 2>&1; a2ensite -q "$(basename "$SITE")" >/dev/null 2>&1
  if sound; then systemctl reload apache2; return 0; fi
  apache2ctl configtest 2>&1 | tail -3
  if [ -n "$keep" ]; then cp "$keep" "$SITE"; else a2dissite -q "$(basename "$SITE")" >/dev/null 2>&1; rm -f "$SITE"; fi
  sound && systemctl reload apache2
  return 1
}

apply() {
  [ "$(id -u)" = 0 ] || { bad "run it with sudo"; exit 1; }
  sound || { bad "Apache's configuration has an error already, nothing was changed"; exit 1; }
  local here there
  here=$(first4 "$APP"); there=$(first4 "$NAME")
  if [ -z "$there" ] || [ "$there" != "$here" ]; then bad "the DNS record of $NAME does not lead to this server yet (it has: ${there:-none}, $APP: ${here:-none}); nothing was changed, run apply again later"; exit 1; fi
  # A site for this name that somebody made by hand is left alone, and so is everything else.
  local other
  other=$(grep -RlEi "^[[:space:]]*Server(Name|Alias)[[:space:]]+(.*[[:space:]])?$(re "$NAME")([[:space:]]|\$)" "$A2/sites-enabled/" "$A2/sites-available/" 2>/dev/null | while read -r f; do readlink -f "$f"; done | sort -u | grep -vxF "$(readlink -f "$SITE" 2>/dev/null || printf '%s' "$SITE")" | head -1)
  if [ -n "$other" ]; then bad "there is an Apache site for $NAME already, not made by this script ($other); nothing was changed. Take it out, or leave the short address to it"; exit 1; fi
  mkdir -p "$ACME/.well-known/acme-challenge"
  if has_cert; then put https && ok "site with https" || { bad "Apache did not accept the site, undone"; exit 1; }
  else
    put && ok "site, http part" || { bad "Apache did not accept the site, undone"; exit 1; }
    command -v certbot >/dev/null || { bad "certbot is not installed: no certificate, the short address stays off"; exit 1; }
    local log; log=$(mktemp)
    # For this one name, by a file in its own folder: no other site and no other certificate is touched.
    if certbot certonly --webroot -w "$ACME" --non-interactive --cert-name "$NAME" -d "$NAME" >"$log" 2>&1 && has_cert; then
      ok "certificate for $NAME"
      put https && ok "site with https" || { bad "Apache did not accept the https part; the http part stays"; exit 1; }
    else bad "certificate for $NAME:"; tail -6 "$log"; exit 1; fi
  fi
  sleep 2; check
}

undo() {
  [ "$(id -u)" = 0 ] || { bad "run it with sudo"; exit 1; }
  a2dissite -q "$(basename "$SITE")" >/dev/null 2>&1; rm -f "$SITE"
  if sound; then systemctl reload apache2; ok "the site of $NAME is out; its certificate stays in $CERT"; else bad "Apache's configuration has an error now: apache2ctl configtest"; fi
}

case "$MODE" in
  check) check ;;
  apply) apply ;;
  undo) undo ;;
  site) site "${2:-}" ;;
  *) say "usage: $0 check|apply|undo"; exit 2 ;;
esac
exit "$FAILED"

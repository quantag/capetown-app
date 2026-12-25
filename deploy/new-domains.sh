#!/usr/bin/env bash
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
#
# Prepares the two new addresses on the web server (needs root). server-setup.sh apply runs it too.
#   getcapetown.app   the messenger, the same files and the same rules as the present address
#   getcapetown.com   the information site: home page, help, public games
#
#   new-domains.sh check   only looks
#   new-domains.sh apply   security headers and rules, the www names, and folders the upload can write to
#   new-domains.sh undo    takes the rules out again
#
# The Apache sites (virtual hosts) and their first certificates are made by hand, like the present one. This script
# finds them. It never changes the present address. If Apache does not accept a change, it is taken back.
set -u
MODE="${1:-check}"
OLD="${OLD:-capetown-app.site}"
APP="${APP:-getcapetown.app}"
INFO="${INFO:-getcapetown.com}"
WWW="${WWW:-/var/www}"
A2="${A2:-/etc/apache2}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULES="$A2/conf-available/capetown-new-sites.conf"
FAILED=0

say() { printf '%s\n' "$*"; }
ok() { say "  OK    $*"; }
bad() { say "  FAIL  $*"; FAILED=1; }
sound() { apache2ctl configtest 2>&1 | grep -q 'Syntax OK'; }
re() { printf '%s' "${1//./\\.}"; }
# The files of the Apache sites for a name, as real paths.
sites() { grep -RlEi "^[[:space:]]*Server(Name|Alias)[[:space:]]+(.*[[:space:]])?$(re "$1")([[:space:]]|\$)" "$A2/sites-enabled/" 2>/dev/null | while read -r f; do readlink -f "$f"; done | sort -u; }
value() { local key=$1; shift; [ $# -gt 0 ] && sed -nE "s/^[[:space:]]*$key[[:space:]]+\"?([^\"[:space:]]+)\"?.*/\1/pI" "$@" | head -1; }
# shellcheck disable=SC2046
root_of() { local r; r=$(value DocumentRoot $(sites "$1")); printf '%s' "${r%/}"; }
# shellcheck disable=SC2046
cert_of() { value SSLCertificateFile $(sites "$1"); }
names_in() { openssl x509 -in "$1" -noout -ext subjectAltName 2>/dev/null | grep -oE 'DNS:[^,[:space:]]+' | cut -d: -f2; }
has_www() { openssl x509 -in "$1" -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:www\.$(re "$2")"; }
code() { curl -s -m 10 -o /dev/null -w '%{http_code}' --resolve "$1:443:127.0.0.1" "https://$1$2"; }

check() {
  local d r
  for d in "$APP" "$INFO"; do
    say "== $d"
    r=$(root_of "$d")
    if [ -n "$r" ] && [ -d "$r" ]; then ok "Apache site with the folder $r"; else bad "no Apache site with a folder for $d"; continue; fi
    [ "$(stat -c %U:%G "$r")" = "$(stat -c %U:%G "$WWW/$OLD")" ] && ok "the upload can write there" || bad "the folder belongs to $(stat -c %U:%G "$r"), the present site's to $(stat -c %U:%G "$WWW/$OLD")"
    curl -sI -m 10 --resolve "$d:443:127.0.0.1" "https://$d/" | grep -qi '^content-security-policy:' && ok "https://$d/ answers with the security headers" || bad "https://$d/ answers $(code "$d" /) without the security headers"
    case "$(code "www.$d" /)" in 200|301|302) ok "https://www.$d/ answers" ;; *) bad "https://www.$d/ has no certificate yet" ;; esac
  done
}

# Rules inside <If> come last: a hand-made Apache site often has a <Directory> with rewrite rules of its own, and those
# replace the rewrite rules written for the folder here (the headers stay).
rules() {
  say "# Written by deploy/new-domains.sh"
  # The messenger: exactly the rules of the present address.
  sed -n "/^<Directory /,/^<\/Directory>/p" "$HERE/apache/capetown-site.conf" | sed "s#^<Directory .*#<Directory $1>#; s#^</Directory>#$(www_to "$APP")\n</Directory>#"
  # The information site: no page is made up for an unknown address.
  sed -n "/^<Directory /,/^<\/Directory>/p" "$HERE/apache/capetown-info.conf" | sed "s#^<Directory .*#<Directory $2>#; s#^</Directory>#$(www_to "$INFO")\n    <If \"true\">\n        RewriteEngine Off\n    </If>\n</Directory>#"
}
# Sends www. to the one address (the certificate's own check apart). Plain http is sent to https by certbot's rule.
www_to() { printf '%s' "\\n    <If \"%{HTTP_HOST} == 'www.$1' \&\& %{REQUEST_URI} !~ m,^/.well-known/acme-challenge/,\">\\n        RewriteEngine Off\\n        RedirectMatch 301 ^/(.*) https://$1/\$1\\n    </If>"; }

# Adds www. to the Apache site and to its certificate.
www() {
  local d=$1 cert name f n keep all; cert=$(cert_of "$d")
  [ -n "$cert" ] || { bad "$d has no https site yet"; return; }
  has_www "$cert" "$d" && { ok "the certificate covers www.$d"; return; }
  getent ahostsv4 "www.$d" >/dev/null || { bad "www.$d has no DNS record yet"; return; }
  command -v certbot >/dev/null || { bad "certbot is not installed"; return; }
  case "$cert" in /etc/letsencrypt/live/?*/*.pem) ;; *) bad "the certificate of $d ($cert) is not one of certbot's: add www.$d to it by hand"; return ;; esac
  # certbot replaces the whole list of names: a certificate that several sites share must keep all of them.
  all=(); for n in $(names_in "$cert"); do all+=(-d "$n"); done
  [ "${#all[@]}" -gt 0 ] || { bad "cannot read the names in $cert, left as it is"; return; }
  keep=$(mktemp -d)
  for f in $(sites "$d"); do
    cp "$f" "$keep/"
    grep -qiE "^[[:space:]]*Server(Name|Alias)[[:space:]].*www\.$(re "$d")" "$f" || sed -i -E "s/^([[:space:]]*)ServerName[[:space:]]+$(re "$d")[[:space:]]*\$/&\n\1ServerAlias www.$d/I" "$f"
  done
  if ! sound; then for f in $(sites "$d"); do cp "$keep/$(basename "$f")" "$f"; done; bad "Apache did not accept www.$d, undone"; return; fi
  systemctl reload apache2
  name=$(basename "$(dirname "$cert")")
  if certbot certonly --apache --non-interactive --expand --cert-name "$name" "${all[@]}" -d "www.$d" >"$keep/log" 2>&1; then systemctl reload apache2; ok "the certificate covers www.$d now"
  else bad "certificate for www.$d:"; tail -6 "$keep/log"; fi
}

apply() {
  [ "$(id -u)" = 0 ] || { bad "run it with sudo"; exit 1; }
  sound || { bad "Apache's configuration has an error already, nothing was changed"; exit 1; }
  local app info r keep=""
  app=$(root_of "$APP"); info=$(root_of "$INFO")
  # Only these two folders, and really these: the rules and the owner change must never reach another project's files.
  for r in "$APP=$app" "$INFO=$info"; do
    if [ "${r#*=}" != "$WWW/${r%%=*}" ] || [ ! -d "${r#*=}" ] || [ "$(readlink -f "${r#*=}")" != "$(readlink -f "$WWW")/${r%%=*}" ]; then
      bad "the Apache site of ${r%%=*} must have the folder $WWW/${r%%=*} (it has: ${r#*=}), nothing was changed"; exit 1
    fi
  done
  [ -f "$RULES" ] && { keep=$(mktemp); cp "$RULES" "$keep"; }
  rules "$app" "$info" > "$RULES"
  a2enmod -q headers rewrite >/dev/null; a2enconf -q capetown-new-sites >/dev/null
  if sound; then systemctl reload apache2; ok "rules for $app and $info"
  else
    bad "Apache did not accept the rules, undone:"; apache2ctl configtest 2>&1 | tail -3
    if [ -n "$keep" ]; then cp "$keep" "$RULES"; else a2disconf -q capetown-new-sites >/dev/null; rm -f "$RULES"; fi
    exit 1
  fi
  for r in "$app" "$info"; do chown -R --reference="$WWW/$OLD" "$r"; chmod --reference="$WWW/$OLD" "$r"; done
  www "$APP"; www "$INFO"
  sleep 2; check
}

undo() {
  [ "$(id -u)" = 0 ] || { bad "run it with sudo"; exit 1; }
  a2disconf -q capetown-new-sites >/dev/null; rm -f "$RULES"
  if sound; then systemctl reload apache2; ok "the rules are out. $APP now has no security headers: if the messenger is there already, switch that site off (a2dissite) or run apply again"; else bad "Apache's configuration has an error"; fi
}

case "$MODE" in
  check) check ;;
  apply) apply ;;
  undo) undo ;;
  *) say "usage: $0 check|apply|undo"; exit 2 ;;
esac
exit "$FAILED"

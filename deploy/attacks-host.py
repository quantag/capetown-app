#!/usr/bin/env python3
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
"""Counts attacks that only the host sees, for the admin's Analytics app (see README.md, "Attacks").

server-setup.sh installs it as a systemd timer, every five minutes, under a user of its own (capetown-watch) that may
read logs and nothing else, has no network and writes one folder. It counts:
  - failed tries and bans at the SSH port, from fail2ban's log
  - scans of our web sites, from Apache's logs: addresses only a search for holes asks for
The result is numbers per hour in sums.json, which the API reads (apps/server/src/attacks.ts). No address, no path and no
other text from a log is ever written. What the logs hold was chosen by strangers: only the fixed patterns below look at
it, a line counts up to 2,000 bytes, and a run reads 20 MB of a file at most.
"""
import glob
import json
import os
import re
import sys
import time
from datetime import datetime

OUT = os.environ.get('STATE_DIRECTORY', '/var/lib/capetown-watch')
APACHE = os.environ.get('APACHE_LOGS', '/var/log/apache2')
FAIL2BAN = os.environ.get('FAIL2BAN_LOG', '/var/log/fail2ban.log')
OURS = re.compile(rb'^(?:[a-z0-9-]+\.)?(?:gatecape\.com|gatecape\.app|getcapetown\.com|getcapetown\.app|capetown-app\.site|%s):\d+ ' % re.escape(os.environ.get('DOMAIN', 'capetown-app.site')).encode())
RUN_MAX, LINE_MAX, KEEP_HOURS = 20_000_000, 2_000, 72

# The same list as SCANS in apps/server/src/attacks.ts; change both together.
SCANS = [
    ('Commands', re.compile(rb'\.\./|%2e%2e|/etc/passwd|/bin/(?:ba)?sh|cgi-bin|\$(?:\{|%7b)|(?:<|%3c)script|union(?:\+| |%20|/\*).{0,20}select', re.I)),
    ('WordPress', re.compile(rb'/(?:wp-[a-z]+|wordpress|xmlrpc\.php)', re.I)),
    ('Secrets', re.compile(rb'/\.(?:env|git|aws|ssh|svn|ds_store|htpasswd|htaccess|vscode|docker)|/(?:id_rsa|config\.(?:json|php|ya?ml)|credentials|secrets?\.(?:json|ya?ml))|\.(?:sql|bak|pem)(?:\.gz)?$', re.I)),
    ('Admin pages', re.compile(rb'^/(?:phpmyadmin|pma|adminer|admin|administrator|manager/html|cpanel|solr|actuator|jenkins|console|telescope|_profiler|server-status|boaform|hnap1)(?:/|\.|$)', re.I)),
    ('Other programs', re.compile(rb'\.(?:php\d?|aspx?|jspx?|cgi)$', re.I)),
]
REQUEST = re.compile(rb'\[(\d\d/[A-Z][a-z]{2}/\d{4}:\d\d):\d\d:\d\d ([+-]\d{4})\] "[A-Z]{3,8} ([^ "]{1,1000})')
SSH = re.compile(rb'^(\d{4}-\d\d-\d\d \d\d):\d\d:\d\d,\d+ fail2ban\.\w+\s+\[\d+\]: (?:INFO|NOTICE)\s+\[sshd[a-z-]*\] (Found|Ban) ')


def new_lines(path, seen, now_seen):
    """The whole lines added since the last run. A file is known by its inode, so a renamed (rotated) one is read to its end."""
    try:
        with open(path, 'rb') as f:
            st = os.fstat(f.fileno())
            size, key = st.st_size, '%d:%d' % (st.st_dev, st.st_ino)
            at = seen.get(key, 0)
            at = at if isinstance(at, int) and 0 <= at <= size else 0
            if size - at > RUN_MAX:
                f.seek(size - RUN_MAX)
                f.readline(RUN_MAX)
                at = f.tell()
            f.seek(at)
            data = f.read(RUN_MAX)
    except OSError:
        return
    end = data.rfind(b'\n') + 1
    now_seen[key] = at + end
    for line in data[:end].split(b'\n'):
        yield line[:LINE_MAX]


def hour(t):
    return time.strftime('%Y-%m-%dT%H', time.gmtime(t))


def main():
    file, state = os.path.join(OUT, 'sums.json'), {}
    try:
        with open(file, encoding='utf-8') as f:
            state = json.load(f)
    except (OSError, ValueError):
        pass
    seen, hours, now_seen, now = state.get('seen') or {}, state.get('hours') or {}, {}, time.time()

    def add(t, word):
        if now - KEEP_HOURS * 3600 < t <= now + 60:
            h = hours.setdefault(hour(t), {})
            h[word] = h.get(word, 0) + 1

    for path in sorted(p for end in ('', '.1') for p in glob.glob(os.path.join(APACHE, '*access*.log' + end))):
        name = os.path.basename(path)
        # The API counts its own refusals; the line of a call server's address says nothing here.
        if name.startswith(('capetown-api', 'capetown-livekit')):
            continue
        own = 'gatecape' in name or 'capetown' in name
        for line in new_lines(path, seen, now_seen):
            if not own and not OURS.match(line):
                continue
            m = REQUEST.search(line)
            if not m:
                continue
            asked = m[3].split(b'?')[0]
            word = next((w for w, r in SCANS if r.search(asked)), None)
            if word:
                try:
                    add(datetime.strptime((m[1] + b' ' + m[2]).decode(), '%d/%b/%Y:%H %z').timestamp(), word)
                except ValueError:
                    pass
    for path in (FAIL2BAN, FAIL2BAN + '.1'):
        for line in new_lines(path, seen, now_seen):
            m = SSH.match(line)
            if m:
                try:
                    # fail2ban writes the machine's own time, with no zone.
                    add(time.mktime(time.strptime(m[1].decode(), '%Y-%m-%d %H')), 'ssh-ban' if m[2] == b'Ban' else 'ssh-try')
                except (ValueError, OverflowError):
                    pass

    oldest = hour(now - KEEP_HOURS * 3600)
    out = {'at': int(now * 1000), 'hours': {h: v for h, v in sorted(hours.items()) if h >= oldest}, 'seen': now_seen}
    with open(file + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(out, f)
    os.chmod(file + '.tmp', 0o644)
    os.replace(file + '.tmp', file)


if __name__ == '__main__':
    sys.exit(main())

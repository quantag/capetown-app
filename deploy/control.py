#!/usr/bin/env python3
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
"""The door between the admin's app "Server" and this machine (README.md, "Server"). Runs as root, started by systemd as
capetown-control; server-setup.sh installs it.

The API runs in a container and must not hold the Docker socket or any right on this machine. It can only put a small
file into one folder, asking for one thing out of a short fixed list; this program looks there once a second, does it,
and writes down how the servers are for the API to read. It listens on no port and no socket.

  /var/lib/capetown-control         root's alone (0700): uid 1000 may be a person's account on this machine. The API
                                    reaches the two folders in it through the mounts of its container
  /var/lib/capetown-control/ask     the API writes here (uid 1000), nothing in it is trusted
  /var/lib/capetown-control/state   this program writes here, the API and the monitor read
  /var/lib/capetown-control/lock    held by an action, and by server-setup.sh while it updates the server

Rules for whoever changes this:
1. What can be asked for is a word of DO and a target that is compared with a list made here. Never a command, a path, an
   option or a text of the asker's, and nothing of it goes into a shell.
2. Whoever breaks into the API can write asks. So nothing belongs into the list that would give them more than they have
   there: no database, no settings, no update, no other server, nothing that is not GateCape's. Every action has a small
   number per hour, and the monitor tells the support account's devices about each one (monitor.ts).
   The data nodes (deploy/mirror) are the one exception to "no other server", under rules of their own (security read
   of 2026-12-31): a wish names a data node by its name and one of a few fixed things, never an address, a key or a
   path; what makes things less safe (take nothing new, a limit, no copies of the database) is not done for 24 hours,
   shows as waiting from the first second, is told at once like every action, and can be called back; the last data
   node that takes files, and the last that takes copies of the database, cannot be told to stop. Nothing here can delete a file on a data node.
3. What it answers are numbers and words fixed here: no output of a command, no address, no path, no setting.
"""
import calendar
import fcntl
import json
import os
import re
import signal
import socket
import stat
import subprocess
import sys
import threading
import time

ROOT, ASKER = (int(n) for n in os.environ.get('CONTROL_OWNERS', '0 1000').split())   # another pair only in the tests
HOME = os.environ.get('CONTROL_HOME', '/var/lib/capetown-control')
ASK, STATE = os.path.join(HOME, 'ask'), os.path.join(HOME, 'state')
DEPLOY = os.environ.get('CONTROL_DEPLOY') or os.path.dirname(os.path.realpath(__file__))   # the service, which runs from a copy, gets it from its unit
NODES = os.environ.get('NODES_STATE', '/etc/capetown-nodes')
LOCAL_FIRST, MOST = 8381, 9          # as in nodes.sh: the port of api-2, and how many nodes one server takes
ALL_PER_HOUR = 30                    # actions, whoever asks
FRESH_MS, AHEAD_MS = 60_000, 10_000  # an ask older than the first is not done any more, nor one from later than the second
NAMES_PER_LOOK = 100                 # a folder somebody filled up costs no more than this at a time
KEEP = 20                            # how many finished actions are shown
EVERY = 10                           # seconds between two looks at the servers
NAME = re.compile(r'[0-9a-f]{32}\.json')
NODE = re.compile(r'api-[1-9]')   # always with fullmatch: "$" would let a line break through
# What the app calls them, and their names in docker-compose.yml. "restart" is there for the last two alone.
SERVICES = {'db': 'postgres', 'redis': 'redis', 'calls': 'livekit', 'monitor': 'monitor'}
CAN_RESTART = ('calls', 'monitor')
# How an action ended (nodes.sh has its own exit codes for the ones it refuses).
CODES = {0: 'ok', 3: 'last', 4: 'gone', 5: 'room', 6: 'memory', 7: 'busy'}
# Data nodes: what the app may wish, and what mirror.py is told for it ("set <what> <value>").
MIRROR = os.environ.get('CONTROL_MIRROR', '/etc/capetown-mirror')
DATA_ID = re.compile(r'[a-z0-9][a-z0-9-]{0,39}')
DATA = {'data-on': ('role', 'mirror'), 'data-off': ('role', 'off'), 'copies-on': ('db-copies', 'on'), 'copies-off': ('db-copies', 'off'), 'data-limit': ('limit', None)}
WAITS = ('data-off', 'copies-off', 'data-limit')    # less safe: done a day later, unless called back (data-undo)
WAIT_MS = int(os.environ.get('CONTROL_WAIT_MS', 24 * 3_600_000))
GIVE_UP_MS = 3_600_000               # a wish that is due and cannot be done is tried for this long
MOST_WAITING = 20


def per_hour(do, to):
    """Restarting the monitor again and again would blind it, and restarting the calls ends all of them."""
    return 2 if to == 'monitor' else 3 if to == 'calls' else 6


def now():
    return int(time.time() * 1000)


def log(text):
    print(text, flush=True)


def run(args, seconds):
    """A fixed list of arguments, no shell. Its output goes to the journal alone. Answers the exit code. What is not ready
    in time is ended with everything it started."""
    env = {'PATH': '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', 'HOME': '/root', 'LANG': 'C.UTF-8', 'NODES_DETACHED': '1', 'NODES_WAIT': '3', 'NODES_STATE': NODES}
    try:
        p = subprocess.Popen(args, stdin=subprocess.DEVNULL, env=env, start_new_session=True)
    except OSError as e:
        log(f'{args[0]}: {type(e).__name__}')
        return 1
    try:
        return p.wait(seconds)
    except subprocess.TimeoutExpired:
        log(f'{args[0]}: not ready after {seconds} s, ended')
        os.killpg(p.pid, signal.SIGKILL)
        p.wait()
        return 1


def read(path, most=20_000):
    try:
        with open(path, encoding='utf-8', errors='replace') as f:
            return f.read(most)
    except OSError:
        return ''


# ---------- how the servers are ----------

def containers():
    """GateCape's containers on this machine, by name in the app. Others are not looked at. None: Docker does not answer."""
    try:
        out = []
        for mark in (f'com.docker.compose.project.working_dir={DEPLOY}', 'capetown.node=local'):
            out += subprocess.run(['docker', 'ps', '-aq', '--no-trunc', '--filter', f'label={mark}'], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=15, check=True).stdout.split()
        if not out:
            return {}
        # One that goes away in between makes "inspect" fail for itself alone; the rest is still printed.
        made = json.loads(subprocess.run(['docker', 'inspect', *out], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=20, check=False).stdout or '[]')
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    ours = {}
    for c in made:
        labels = (c.get('Config') or {}).get('Labels') or {}
        name = c.get('Name', '').lstrip('/')
        if labels.get('com.docker.compose.project.working_dir') == DEPLOY and labels.get('com.docker.compose.oneoff') != 'True':
            service = labels.get('com.docker.compose.service')
            if service == 'api':
                ours['api-1'] = c
            for ours_name, theirs in SERVICES.items():
                if service == theirs:
                    ours[ours_name] = c
        elif labels.get('capetown.node') == 'local' and re.fullmatch(r'capetown-api-[2-9]', name):
            ours[name.removeprefix('capetown-')] = c
    return ours


def when(text):
    """Docker's time in milliseconds; 0 for "never"."""
    try:
        t = time.strptime(text[:19], '%Y-%m-%dT%H:%M:%S')
        return calendar.timegm(t) * 1000 if t.tm_year > 1970 else 0
    except (ValueError, OverflowError):
        return 0


def memory(cid):
    for path in (f'/sys/fs/cgroup/system.slice/docker-{cid}.scope/memory.current', f'/sys/fs/cgroup/docker/{cid}/memory.current'):
        t = read(path, 40).strip()
        if t.isdigit():
            return int(t)
    return 0


def facts(c):
    if c is None:
        return {'run': 'missing', 'since': 0, 'restarts': 0, 'mem': 0, 'health': ''}
    s = c.get('State') or {}
    run_ = s.get('Status')
    health = (s.get('Health') or {}).get('Status')
    return {
        'run': run_ if run_ in ('running', 'restarting', 'exited', 'paused', 'created', 'dead') else 'other',
        'since': when(s.get('StartedAt', '')) if run_ == 'running' else when(s.get('FinishedAt', '')),
        'restarts': int(c.get('RestartCount') or 0),
        'mem': memory(c['Id']) if run_ == 'running' and re.fullmatch(r'[0-9a-f]{64}', c.get('Id', '')) else 0,
        'health': health if health in ('healthy', 'unhealthy', 'starting') else '',
    }


REAL = ('ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'zfs', 'f2fs', 'jfs')
DRIVES = 12   # more than that are not told
PC_DISK = '/var/lib/capetown-pc-disk'   # where pc.sh mounts the one file that holds all machines of the app PC


def drives(ours):
    """The drives of this machine: where each is mounted, how large it is, how much is used and free, and what of
    GateCape lies on it (the system, the database, the uploaded files, the file of the app PC with what it takes). Only looked at from outside: nothing in the
    folders is opened, and what a container may have laid there is not followed."""
    def device(path):
        try:
            return os.lstat(path).st_dev
        except (OSError, TypeError, ValueError):
            return None

    def source(name, inside):
        for m in ((ours or {}).get(name) or {}).get('Mounts') or []:
            if isinstance(m, dict) and m.get('Destination') == inside and isinstance(m.get('Source'), str) and m['Source'].startswith('/'):
                return device(m['Source'])
        return None
    holds = {'system': device('/'), 'database': source('db', '/var/lib/postgresql/data'), 'files': source('api-1', '/data/attachments')}
    # The file of the app PC is no drive of its own: it is told with the drive it lies on, as what it takes there.
    pc = None
    for line in read('/proc/self/mounts', 200_000).splitlines():
        f = line.split()
        if len(f) >= 3 and f[1] == PC_DISK and re.fullmatch(r'/dev/loop\d{1,4}', f[0]):
            try:
                st = os.lstat(read(f'/sys/block/{f[0][5:]}/loop/backing_file', 4096).strip())
                v = os.statvfs(PC_DISK)
                if stat.S_ISREG(st.st_mode):
                    pc = {'device': st.st_dev, 'reserved': st.st_blocks * 512, 'used': (v.f_blocks - v.f_bfree) * v.f_frsize}
            except (OSError, ValueError):
                pass
    # One drive mounted in several places (or a btrfs with subvolumes) is one drive: told once, at its shortest place.
    seen = {}
    for line in read('/proc/self/mounts', 200_000).splitlines() + ['- / -']:
        f = line.split()
        if len(f) < 3 or (f[2] not in REAL and f[1] != '/'):
            continue
        at = re.sub(r'\\([0-7]{3})', lambda m: chr(int(m.group(1), 8)), f[1])
        if at == PC_DISK or at.startswith(('/boot', '/var/lib/docker/', '/run/', '/snap/')):
            continue
        d = device(at)
        if d is None:
            continue
        key = f[0] if f[0].startswith('/dev/') else next((k for k, v in seen.items() if d in v['devices']), d)
        one = seen.setdefault(key, {'at': at, 'devices': set()})
        one['devices'].add(d)
        if len(at) < len(one['at']):
            one['at'] = at
    out = []
    for one in sorted(seen.values(), key=lambda x: (x['at'] != '/', x['at']))[:DRIVES]:
        at = one['at']
        try:
            v = os.statvfs(at)
        except OSError:
            continue
        if not v.f_blocks:
            continue
        out.append({
            'at': at if re.fullmatch(r'[\x21-\x7e]{1,80}', at) else '', 'total': v.f_blocks * v.f_frsize, 'free': v.f_bavail * v.f_frsize,
            'used': (v.f_blocks - v.f_bfree) * v.f_frsize, 'holds': [k for k, dev in holds.items() if dev in one['devices']],
            'pc': pc['reserved'] if pc and pc['device'] in one['devices'] else 0, 'pcUsed': pc['used'] if pc and pc['device'] in one['devices'] else 0,
        })
    return out


def setting(name):
    found = re.findall(rf'^{name}=(.*)$', read(os.path.join(DEPLOY, '.env'), 200_000), re.M)
    return found[-1].strip() if found else ''


def main_port():
    p = setting('API_PORT')
    return int(p) if p.isdigit() else 8380


def count():
    n = read(os.path.join(NODES, 'local'), 10).strip()
    return 1 + (int(n) if n.isdigit() else 0)


def ready(host, port):
    """Whether the node itself says 200 on /ready. Only the first line of its answer is read: no redirect is followed
    (a node must not send root's service to another address), and the whole question has 4 seconds."""
    end = time.monotonic() + 4
    try:
        with socket.create_connection((host, int(port)), timeout=4) as s:
            s.sendall(f'GET /ready HTTP/1.1\r\nHost: {host}:{port}\r\nConnection: close\r\n\r\n'.encode())
            line = b''
            while b'\n' not in line and len(line) < 200:
                s.settimeout(max(0.01, end - time.monotonic()))
                more = s.recv(200)
                if not more or time.monotonic() > end:
                    return False
                line += more
        return re.match(rb'HTTP/1\.[01] 200[ \r]', line) is not None
    except Exception:  # whatever it is, the node does not answer
        return False


def away_nodes():
    """Nodes on other servers (nodes.sh, LIST): name and number."""
    out = []
    for line in read(os.path.join(NODES, 'list')).splitlines():
        f = line.split()
        if len(f) == 7 and f[6] == '0' and re.fullmatch(r'[a-z][a-z0-9-]{0,20}', f[0]) and f[1].isdigit():
            out.append((f[0], f[1]))
    return out


def names():
    return [f'api-{i}' for i in range(1, count() + 1)]


def look():
    ours = containers()
    port, net = main_port(), read(os.path.join(NODES, 'net'), 40).strip() or '10.77.0'
    nodes, places = [], []  # places: host and port
    for i, name in enumerate(names(), 1):
        node_id = (setting('NODE_ID') or name) if i == 1 else name
        nodes.append({'name': name, 'id': node_id[:64], 'away': False, **facts((ours or {}).get(name))})
        places.append(('127.0.0.1', port if i == 1 else LOCAL_FIRST + i - 2))
    for name, number in away_nodes():
        nodes.append({'name': name, 'id': name, 'away': True, 'run': 'away', 'since': 0, 'restarts': 0, 'mem': 0, 'health': ''})
        places.append((f'{net}.{number}', 8380))
    answers = [False] * len(places)

    def ask(i):
        answers[i] = ready(*places[i])
    threads = [threading.Thread(target=ask, args=(i,), daemon=True) for i in range(len(places))]
    for t in threads:
        t.start()
    for t in threads:
        t.join(6)
    for i, n in enumerate(nodes):
        n['ready'] = answers[i]
        n['out'] = os.path.exists(os.path.join(NODES, 'held', n['name'])) or (n['away'] and os.path.exists(os.path.join(NODES, 'out', n['name'])))
    d = os.statvfs('/')
    return {
        'docker': ours is not None, 'nodes': nodes, 'services': [{'name': s, **facts((ours or {}).get(s))} for s in SERVICES],
        'disk': {'free': d.f_bavail * d.f_frsize, 'total': d.f_blocks * d.f_frsize}, 'drives': drives(ours), 'most': MOST,
    }


# ---------- what is asked for ----------

def sound():
    """Whether the folders are what server-setup.sh made: no links, root's, and closed to everybody else."""
    try:
        top, ask, state = (os.lstat(p) for p in (HOME, ASK, STATE))
    except OSError:
        return False
    return (all(stat.S_ISDIR(s.st_mode) for s in (top, ask, state)) and top.st_uid == ROOT and not top.st_mode & 0o077
            and state.st_uid == ROOT and not state.st_mode & 0o022 and ask.st_uid == ASKER)


def take():
    """The next ask, out of a folder that somebody else writes: one of ours by name, a plain small file, or nothing."""
    try:
        # The folder is opened once and everything is done in what was opened, whatever is put in its place meanwhile.
        folder = os.open(ASK, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    except OSError:
        return None
    try:
        with os.scandir(folder) as entries:
            names_ = [e.name for _, e in zip(range(NAMES_PER_LOOK), entries)]
        asks = [n for n in names_ if NAME.fullmatch(n)]
        # Whatever else lies here goes: at once when there is much of it, otherwise what the API left half written.
        for n in names_:
            if n not in asks:
                try:
                    if len(names_) == NAMES_PER_LOOK or time.time() - os.stat(n, dir_fd=folder, follow_symlinks=False).st_mtime > 60:
                        os.unlink(n, dir_fd=folder)
                except OSError:
                    pass
        for n in asks:
            text = ''
            try:
                # No link is followed, and a pipe does not hold us up.
                fd = os.open(n, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=folder)
                try:
                    if stat.S_ISREG(os.fstat(fd).st_mode):
                        text = os.read(fd, 301).decode('ascii', 'replace')
                finally:
                    os.close(fd)
            except OSError:
                pass
            # Gone before anything is done, so that nothing is done twice.
            try:
                os.unlink(n, dir_fd=folder)
            except OSError:
                continue
            ask = understood(text)
            if ask:
                return {'id': n[:32], **ask}
        return None
    except OSError:
        return None
    finally:
        os.close(folder)


def data_nodes():
    """The data nodes this server knows, by name, whether each takes new files and whether copies of the database. From mirror.py's own
    settings, which only root writes."""
    found = {}
    def one(path, name):
        try:
            c = json.loads(read(path) or 'null')
        except ValueError:
            return
        if isinstance(c, dict):
            n = name or str(c.get('name') or 'data1')
            if DATA_ID.fullmatch(n) and n not in ('main', 'mirror'):
                found[n] = {'db': bool(c.get('db')), 'takes': c.get('role') != 'off'}
    one(os.path.join(MIRROR, 'conf.json'), '')
    try:
        for n in sorted(os.listdir(os.path.join(MIRROR, 'nodes')))[:50]:
            if DATA_ID.fullmatch(n):
                one(os.path.join(MIRROR, 'nodes', n, 'conf.json'), n)
    except OSError:
        pass
    return found


def last_of(do, node):
    """From the app nobody takes away the only second place of the files, or of the copies of the database. By command on
    the server it stays possible."""
    known = data_nodes()
    return do == 'copies-off' and [n for n, f in known.items() if f['db']] == [node] or do == 'data-off' and [n for n, f in known.items() if f['takes']] == [node]


def understood(text):
    if len(text) > 300:
        return None
    try:
        a = json.loads(text)
    except (ValueError, RecursionError):
        return None
    if not isinstance(a, dict) or set(a) != {'do', 'to', 'at'} or type(a['at']) is not int or not isinstance(a['do'], str) or not isinstance(a['to'], str):
        return None
    if not -AHEAD_MS < now() - a['at'] < FRESH_MS:
        return None
    do, to = a['do'], a['to']
    if do == 'count':
        fine = re.fullmatch(r'[1-9]', to)
    elif do == 'restart':
        fine = NODE.fullmatch(to) or to in CAN_RESTART
    elif do in ('out', 'in'):
        fine = NODE.fullmatch(to) or to in [n for n, _ in away_nodes()]
    elif do in DATA or do == 'data-undo':
        node, _, gb = to.partition(' ')
        fine = node in data_nodes() and (re.fullmatch(r'[1-9][0-9]{0,4}', gb) if do == 'data-limit' else not gb and ' ' not in to)
    else:
        fine = False
    return {'do': do, 'to': to} if fine else None


def act(do, to):
    """Does it, unless the server is being updated right now: then it is refused and not kept for later."""
    with open(os.path.join(HOME, 'lock'), 'a', encoding='utf-8') as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return 'busy'
        return really(do, to)


def really(do, to):
    if do in DATA:
        node, _, gb = to.partition(' ')
        known = data_nodes()
        if node not in known:
            return 'gone'
        if last_of(do, node):
            return 'last'
        what, value = DATA[do]
        # mirror.py waits for a round that is under way; one that takes longer than this is tried again later.
        return 'ok' if run(['python3', '-I', os.path.join(DEPLOY, 'mirror', 'mirror.py'), 'set', '--node', node, what, value or gb], 120) == 0 else 'busy'
    nodes_sh = ['bash', os.path.join(DEPLOY, 'nodes.sh')]
    if do == 'count':
        return CODES.get(run([*nodes_sh, 'local', str(int(to) - 1)], 900), 'failed')
    if do in ('out', 'in'):
        return CODES.get(run([*nodes_sh, 'hold' if do == 'out' else 'unhold', to], 60), 'failed')
    if NODE.fullmatch(to):
        return CODES.get(run([*nodes_sh, 'restart', to], 180), 'failed')
    c = (containers() or {}).get(to)
    if not c or not re.fullmatch(r'[0-9a-f]{64}', c.get('Id', '')):
        return 'gone'
    return 'ok' if run(['docker', 'restart', '-t', '15', c['Id']], 90) == 0 else 'failed'


class Door:
    def __init__(self):
        self.doing, self.done, self.stop = None, [], False
        self.waiting = []
        try:
            kept = json.loads(read(os.path.join(HOME, 'waiting.json')) or '[]')
            self.waiting = [w for w in kept if isinstance(w, dict) and w.get('do') in WAITS and isinstance(w.get('to'), str) and type(w.get('at')) is int and type(w.get('due')) is int][:MOST_WAITING]
        except ValueError:
            pass
        self.lock = threading.Lock()
        try:
            kept = json.loads(read(os.path.join(STATE, 'done.json'), 100_000) or '[]')
            self.done = [d for d in kept if isinstance(d, dict) and type(d.get('at')) is int][-200:]
        except ValueError:
            pass

    def put(self, name, value, mode):
        path = os.path.join(STATE, name)
        with open(path + '.new', 'w', encoding='utf-8') as f:
            os.fchmod(f.fileno(), mode)
            json.dump(value, f, separators=(',', ':'))
        os.replace(path + '.new', path)

    def tell(self):
        seen = look()
        with self.lock:
            self.put('state.json', {'v': 1, 'at': now(), **seen, 'doing': self.doing, 'done': self.done[-KEEP:][::-1],
                                    'waiting': [{k: w[k] for k in ('id', 'do', 'to', 'at', 'due')} for w in self.waiting]}, 0o644)

    def telling(self):
        """In a thread of its own: an action may take a minute, and the picture goes on meanwhile."""
        while not self.stop:
            try:
                self.tell()
            except Exception as e:  # a full disk, say: tried again
                log(f'the state was not written: {type(e).__name__}')
            for _ in range(EVERY * 2):
                if self.stop:
                    return
                time.sleep(0.5)

    def too_many(self, ask, at):
        """What was refused by the nodes counts as well; only what was over the limit already does not."""
        hour = [d for d in self.done if d['at'] > at - 3_600_000 and d.get('how') != 'limit']
        return len(hour) >= ALL_PER_HOUR or sum(1 for d in hour if d.get('to') == ask['to'] or ask['do'] == d.get('do') == 'count') >= per_hour(ask['do'], ask['to'])

    def once(self):
        ask = take()
        if not ask:
            return
        start = now()
        if self.too_many(ask, start):
            how = 'limit'
            # One line for all of them, or somebody who asks again and again would push the rest out of the list.
            with self.lock:
                self.done = [d for d in self.done if d.get('how') != 'limit']
        elif ask['do'] == 'data-undo':
            with self.lock:
                left = [w for w in self.waiting if w['to'].partition(' ')[0] != ask['to']]
                how = 'ok' if len(left) < len(self.waiting) else 'gone'
                self.waiting = left
            self.keep_waiting()
            log(f"data-undo {ask['to']}: {how}")
        elif ask['do'] in WAITS:
            # Not done now. It shows as waiting at once, the monitor tells it at once, and a day is left to call it back.
            node = ask['to'].partition(' ')[0]
            with self.lock:
                self.waiting = [w for w in self.waiting if not (w['do'] == ask['do'] and w['to'].partition(' ')[0] == node)]
                how = 'last' if last_of(ask['do'], node) else 'waits' if len(self.waiting) < MOST_WAITING else 'limit'
                if how == 'waits':
                    self.waiting.append({**ask, 'at': start, 'due': start + WAIT_MS})
            self.keep_waiting()
            log(f"{ask['do']} {ask['to']}: {how}")
        else:
            log(f"{ask['do']} {ask['to']}")
            with self.lock:
                self.doing = {**ask, 'at': start}
            self.safe_tell()
            how = act(ask['do'], ask['to'])
            log(f"{ask['do']} {ask['to']}: {how}")
        with self.lock:
            self.doing = None
            self.done.append({**ask, 'at': start, 'ended': now(), 'how': how})
            self.done = self.done[-200:]
            try:
                self.put('done.json', self.done, 0o600)
            except OSError as e:
                log(f'what was done could not be kept: {type(e).__name__}')
        self.safe_tell()

    def keep_waiting(self):
        path = os.path.join(HOME, 'waiting.json')
        try:
            with open(path + '.new', 'w', encoding='utf-8') as f:
                os.fchmod(f.fileno(), 0o600)
                json.dump(self.waiting, f, separators=(',', ':'))
            os.replace(path + '.new', path)
        except OSError as e:
            log(f'what waits could not be kept: {type(e).__name__}')

    def due(self):
        """What waited its day is done now. One at a time; what cannot be done yet is tried again a minute later."""
        t = now()
        with self.lock:
            w = next((w for w in self.waiting if w['due'] <= t and w.get('again', 0) <= t), None)
        if not w:
            return
        how = act(w['do'], w['to'])
        log(f"{w['do']} {w['to']} (asked a day ago): {how}")
        with self.lock:
            if how == 'busy' and t - w['due'] < GIVE_UP_MS:
                w['again'] = t + 60_000
                return
            self.waiting = [x for x in self.waiting if x is not w]
            self.done.append({'id': w['id'], 'do': w['do'], 'to': w['to'], 'at': w['at'], 'ended': now(), 'how': how})
            self.done = self.done[-200:]
            try:
                self.put('done.json', self.done, 0o600)
            except OSError:
                pass
        self.keep_waiting()
        self.safe_tell()

    def safe_tell(self):
        try:
            self.tell()
        except Exception as e:
            log(f'the state was not written: {type(e).__name__}')


def main():
    os.umask(0o022)
    if len(sys.argv) > 1 and sys.argv[1] == 'look':
        print(json.dumps(look(), indent=1))
        return
    if not sound():
        sys.exit(f'{HOME} is not as server-setup.sh made it: nothing is done')
    door = Door()

    def leave(*_):
        # An action under way is finished first (TimeoutStopSec in the unit).
        door.stop = True
    signal.signal(signal.SIGTERM, leave)
    signal.signal(signal.SIGINT, leave)
    t = threading.Thread(target=door.telling, daemon=True)
    t.start()
    log('ready')
    while not door.stop:
        door.once()
        door.due()
        time.sleep(1)


if __name__ == '__main__':
    main()

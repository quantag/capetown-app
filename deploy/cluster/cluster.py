#!/usr/bin/env python3
"""The cluster: one name and one root of trust for a whole GateCape backend.

    cluster init --adopt     gives the GateCape that runs on this server a name and its own certificates
    cluster status           what the cluster is, and whether everything it says about itself still checks
    cluster publish          puts the cluster's public statement where the API serves it (the apply does this)

Run through deploy/server-setup.sh (as root), on the FIRST server only.

What `init` makes
  - the ROOT pair of keys. It is shown ONCE as one line and kept on no server: whoever has it can make a new signing
    key for this cluster, nobody else can. It is one of the two secrets of a backend (the other is the recovery key
    of the database copies).
  - the SIGNING pair, generation 1, signed by the root. It stays on this server, readable by root only, and never
    enters a container that serves anybody. Later it signs the certificates of service nodes and of devices.
  - the STATEMENT: the cluster's name, its id, and the four certificates, signed by the signing pair. It holds no
    address of any server. The API hands it to everybody at GET /cluster, and an app that knows the root's
    fingerprint can check that it speaks to this cluster and no other.

Everything is a PAIR: one certificate with a classical key (Ed25519, RFC 8410) and one with a post-quantum key
(ML-DSA, FIPS 204, RFC 9881; the root has ML-DSA-87, the signing key ML-DSA-65). Each half names the hash of the
other half's key, and whoever checks must find BOTH signatures good. Data nodes get no certificate: they go on
behind their one SSH key.

The secret bytes of every key are drawn by this program, on the server itself. They become keys and certificates in
OpenSSL 3.5, in a tool that runs for a moment with no network and no swap (deploy/cluster/Dockerfile), for this
server's own OpenSSL cannot make ML-DSA keys. The root's key passes through that tool's memory and this program's
memory and through nothing else; it is never an argument of a command and never a file on a drive.
"""
import base64
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.environ.get('CLUSTER_DIR', '/etc/capetown-cluster')
# The folder the API reads (and cannot write): the same one the door of the app Server answers in.
PUBLIC = os.environ.get('CLUSTER_PUBLIC', '/var/lib/capetown-control/state/cluster.json')
ENV = os.environ.get('CLUSTER_ENV', os.path.join(os.path.dirname(HERE), '.env'))
IMAGE = os.environ.get('CLUSTER_IMAGE', 'capetown-pki')
DOCKER = shutil.which('docker') or '/usr/bin/docker'
NAME = re.compile(r'^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$')
HEX = re.compile(r'^[0-9a-f]{64}$')
ROOT_DAYS, SIGNING_DAYS = 20 * 365, 400
# What stands in front of the 32 bytes of each private key in its usual form (PKCS#8); the bytes themselves are all
# that is secret, so the line the admin keeps holds only those.
ED = bytes.fromhex('302e020100300506032b657004220420')
ML87 = bytes.fromhex('3034020100300b060960864801650304031304228020')
ML65 = bytes.fromhex('3034020100300b060960864801650304031204228020')
# What each certificate must be: the kind of its key, and the kind of key that signed it. Anything else is no pair.
KINDS = {'root-ed': ('ED25519', 'ED25519'), 'root-ml': ('ML-DSA-87', 'ML-DSA-87'), 'sign-ed': ('ED25519', 'ED25519'), 'sign-ml': ('ML-DSA-65', 'ML-DSA-87')}
MARK = 'GCROOT1'
SAYS = b'GateCape cluster statement v1\n'
CERTS = ('root-ed', 'root-ml', 'sign-ed', 'sign-ml')


class Stop(Exception):
    pass


def tool(work, files):
    """Runs one piece of work of make.sh in the tool and gives back the files it made. No network, nothing kept."""
    if subprocess.run([DOCKER, 'image', 'inspect', IMAGE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        print('Building the tool for the certificates (once, a minute) ...')
        if subprocess.run([DOCKER, 'build', '-q', '-t', IMAGE, HERE], stdout=subprocess.DEVNULL).returncode:
            raise Stop('the tool for the certificates cannot be built (docker build -t %s %s)' % (IMAGE, HERE))
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode='w') as t:
        for name, data in files.items():
            data = data if isinstance(data, bytes) else str(data).encode()
            i = tarfile.TarInfo(name)
            i.size, i.mode = len(data), 0o600
            t.addfile(i, io.BytesIO(data))
    r = subprocess.run([DOCKER, 'run', '--rm', '-i', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
                        '--security-opt', 'no-new-privileges', '--pids-limit', '64', '--memory', '256m', '--memory-swap', '256m',
                        '--tmpfs', '/w:rw,noexec,nosuid,mode=700,size=8m', '-v', os.path.join(HERE, 'make.sh') + ':/make.sh:ro',
                        IMAGE, 'bash', '/make.sh', work], input=b.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=300)
    if r.returncode:
        raise Stop('the tool for the certificates failed at "%s": %s' % (work, r.stderr.decode(errors='replace').strip()[-300:] or r.returncode))
    out = {}
    with tarfile.open(fileobj=io.BytesIO(r.stdout)) as t:
        for m in t:
            if m.isfile() and re.match(r'^(\./)?[a-z0-9.-]{1,40}$', m.name) and m.size <= 65536:
                out[m.name.replace('./', '', 1)] = t.extractfile(m).read()
    return out


def line_of(ed, ml):
    """The root's two keys as the one line the admin keeps: a mark, the 64 bytes, six bytes that catch a typing slip."""
    raw = ed + ml
    s = base64.b32encode(raw + hashlib.sha256(MARK.encode() + raw).digest()[:6]).decode()
    return MARK + '-' + '-'.join(s[i:i + 4] for i in range(0, len(s), 4))


def keys_of(line):
    """The two keys out of that line, or Stop. Spaces, line ends and small letters are forgiven."""
    s = re.sub(r'[\s-]', '', line).upper()
    if not s.startswith(MARK):
        raise Stop('that is not a root key of a cluster (it begins with %s)' % MARK)
    s = s[len(MARK):]
    try:
        raw = base64.b32decode(s + '=' * (-len(s) % 8))
    except Exception:
        raise Stop('that root key has a character that cannot be in it')
    if len(raw) != 70 or hashlib.sha256(MARK.encode() + raw[:64]).digest()[:6] != raw[64:]:
        raise Stop('that root key is not complete or has a slip in it')
    return raw[:32], raw[32:64]


def facts(text):
    return dict(l.split('=', 1) for l in text.decode().splitlines() if '=' in l)


def fingerprint(ed_key, ml_key):
    """What an app shows and compares: one hash over the hashes of the root's two public keys."""
    return hashlib.sha256(bytes.fromhex(ed_key) + bytes.fromhex(ml_key)).hexdigest()


def spaced(h):
    return ' '.join(h[i:i + 4] for i in range(0, 32, 4)).upper()


def looked(certs, statement, sig):
    """Checks all of it as a stranger would, with no key: both chains, both signatures, that each half names the other,
    and that the certificates and the statement tell the same name, id and generation. Gives back what was read."""
    d = json.loads(statement)
    f = {**{c + '.crt': certs[c] for c in CERTS}, 'text': SAYS + statement.encode(), 'sig-ed': sig['ed25519'], 'sig-ml': sig['mldsa65']}
    try:
        out = tool('look', f)
    except subprocess.TimeoutExpired:
        raise Stop('the tool for the certificates did not answer')
    except Stop as e:
        if 'cannot be built' in str(e):
            raise
        out = {}
    if out.get('good', b'').strip() != b'yes':
        raise Stop('the certificates or the signatures do not check')
    told = {c: facts(out[c + '.txt']) for c in CERTS}
    if any(not HEX.match(told[c].get('key', '')) for c in CERTS):
        raise Stop('a certificate could not be read')
    for c in CERTS:
        if (told[c].get('algorithm'), told[c].get('signed')) != KINDS[c]:
            raise Stop('the certificate %s is of another kind than a cluster\'s (%s, signed with %s)' % (c, told[c].get('algorithm'), told[c].get('signed')))
    told['tool'] = out.get('version', b'?').decode(errors='replace').split(' (')[0].strip()[:40]
    for a, b in (('root-ed', 'root-ml'), ('root-ml', 'root-ed'), ('sign-ed', 'sign-ml'), ('sign-ml', 'sign-ed')):
        want = ['URI:urn:gatecape:cluster:%s' % d['name'], 'URI:urn:gatecape:id:%s' % d['id']]
        if a.startswith('sign'):
            want.append('URI:urn:gatecape:signing:%d' % d['generation'])
        want.append('URI:urn:gatecape:pair:%s' % told[b]['key'])
        if told[a].get('names', '').split(',') != want:
            raise Stop('the certificate %s says something else than the statement' % a)
    for c in CERTS:
        if d['certificates'][c] != certs[c].decode():
            raise Stop('the statement holds another certificate %s' % c)
    if d['fingerprint'] != fingerprint(told['root-ed']['key'], told['root-ml']['key']):
        raise Stop('the fingerprint in the statement is not the root\'s')
    return d, told


def own_look(certs, p):
    """The classical half once more, by the server's own OpenSSL, so that the tool is not the only judge. None where
    that cannot be asked."""
    o = shutil.which('openssl')
    if not o:
        return None
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        f = lambda n: os.path.join(t, n)
        for c in ('root-ed', 'sign-ed'):
            open(f(c), 'wb').write(certs[c])
        open(f('text'), 'wb').write(SAYS + p['statement'].encode())
        open(f('sig'), 'wb').write(base64.b64decode(p['sig']['ed25519']))
        q = dict(stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if subprocess.run([o, 'verify', '-CAfile', f('root-ed'), f('sign-ed')], **q).returncode:
            return False
        pub = subprocess.run([o, 'x509', '-in', f('sign-ed'), '-pubkey', '-noout'], **q)
        open(f('pub'), 'wb').write(pub.stdout)
        return subprocess.run([o, 'pkeyutl', '-verify', '-pubin', '-inkey', f('pub'), '-rawin', '-in', f('text'), '-sigfile', f('sig')], **q).returncode == 0


def have():
    """What this server keeps of its cluster, or None."""
    try:
        with open(os.path.join(DIR, 'statement.json')) as f:
            p = json.load(f)
        certs = {c: open(os.path.join(DIR, c + '.crt'), 'rb').read() for c in CERTS}
        return p, certs
    except FileNotFoundError:
        return None


def put(path, data, mode):
    tmp = path + '.new'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, 'wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.chmod(tmp, mode)
    os.rename(tmp, path)


def publish(quiet=False):
    h = have()
    if not h:
        raise Stop('this server has no cluster yet (cluster init --adopt)')
    folder = os.path.dirname(PUBLIC)
    if not os.path.isdir(folder):
        os.makedirs(folder)
        os.chmod(folder, 0o755)
    if os.path.islink(folder):
        raise Stop('%s is a link; nothing is written through it' % folder)
    put(PUBLIC, json.dumps(h[0]).encode(), 0o644)
    if not quiet:
        print('The statement of the cluster is where the API serves it (GET /cluster).')


def clear():
    sys.stdout.write('\033[H\033[2J\033[3J')
    sys.stdout.flush()


def init(a):
    if '--adopt' not in a:
        raise Stop('on a server where GateCape already runs: cluster init --adopt. (A cluster on an empty server comes later; '
                   'until then install GateCape first, then adopt it.)')
    if [x for x in a if x != '--adopt']:
        raise Stop('cluster init --adopt takes nothing else; it asks for the name')
    if have() or os.path.exists(os.path.join(DIR, 'sign-ed.key')):
        raise Stop('this server already belongs to a cluster (cluster status). A cluster is made once.')
    if not os.path.exists(ENV):
        raise Stop('no GateCape runs from here (%s is missing): there is nothing to adopt' % ENV)
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        raise Stop('this shows a key and asks questions: run it in a terminal, not through a pipe')
    print('\nThis gives the GateCape on this server a name and its own certificates. Nothing that runs is stopped or changed,\n'
          'and nobody who uses it notices anything.\n')
    name = input('Name of the cluster (small letters, digits and "-", 3 to 40 characters): ').strip()
    if not NAME.match(name) or '--' in name:
        raise Stop('that name cannot be used: small letters, digits and single "-" inside, 3 to 40 characters')
    ident = secrets.token_hex(16)
    # The secret bytes are drawn HERE, by this server's own source of chance; the tool only turns them into keys.
    ed, ml = secrets.token_bytes(32), secrets.token_bytes(32)
    sk = {'sign-ed.key': ED + secrets.token_bytes(32), 'sign-ml.key': ML65 + secrets.token_bytes(32)}
    line = line_of(ed, ml)
    del ed, ml
    # The line is what the keys are made from: so what is shown is, by its making, what gives the root back.
    ed, ml = keys_of(line)
    roots = {'root-ed.key': ED + ed, 'root-ml.key': ML87 + ml}
    del ed, ml
    made = tool('init', {**roots, **sk, 'name': name, 'id': ident, 'generation': 1, 'root-days': ROOT_DAYS, 'signing-days': SIGNING_DAYS})
    certs = {c: made[c + '.crt'] for c in CERTS}
    if tool('check', {**roots, 'root-ed.crt': certs['root-ed'], 'root-ml.crt': certs['root-ml']}).get('same', b'').strip() != b'yes':
        raise Stop('the root key does not come back from its line; nothing was made')
    del roots
    d = {'v': 1, 'name': name, 'id': ident, 'generation': 1, 'made': int(time.time()),
         'fingerprint': fingerprint(made['root-ed.hash'].decode().strip(), made['root-ml.hash'].decode().strip()),
         'certificates': {c: certs[c].decode() for c in CERTS}}
    statement = json.dumps(d, sort_keys=True, separators=(',', ':'))
    sk = {**sk, 'sign-ed.crt': certs['sign-ed'], 'sign-ml.crt': certs['sign-ml']}
    s = tool('sign', {**sk, 'text': SAYS + statement.encode()})
    sig = {'ed25519': s['sig-ed'], 'mldsa65': s['sig-ml']}
    looked(certs, statement, sig)
    print("""
This is the ROOT KEY of the cluster "%s". It is shown ONCE, now, and is kept on no server:

    %s

 - Whoever has it can make this cluster's signing keys. It is needed rarely: once a year for a new signing key, and
   when the first server is lost or was in wrong hands.
 - Keep it on paper or in a password manager OUTSIDE the servers and outside GateCape, beside the recovery key of the
   database copies: one paper, two lines. These two are all the secrets of a backend.
 - Put it into no chat and no picture. The screen is cleared once you have typed its end. (Inside tmux, screen or a
   recorded session the clearing does not reach their history: do not run this there.)
 - If it is lost, nothing stops today; but the next signing key needs a new cluster, and every app must be told.
""" % (name, '\n    '.join(line[i:i + 40].rstrip('-') for i in range(0, len(line), 40))))
    try:
        end = re.sub(r'[\s-]', '', input('When it is saved, type its LAST TWO GROUPS (eight characters): ')).upper()
    finally:
        clear()
    if end != line[-9:].replace('-', ''):
        raise Stop('that is not its end. Nothing was made; run the command again for a new key.')
    del line
    os.makedirs(DIR, mode=0o700, exist_ok=True)
    os.chmod(DIR, 0o700)
    for k in ('sign-ed.key', 'sign-ml.key'):
        put(os.path.join(DIR, k), sk[k], 0o600)
    for c in CERTS:
        put(os.path.join(DIR, c + '.crt'), certs[c], 0o600)
    # The statement last: with it on the drive the cluster exists.
    put(os.path.join(DIR, 'statement.json'), json.dumps({'statement': statement, 'sig': {k: base64.b64encode(v).decode() for k, v in sig.items()}}).encode(), 0o600)
    publish(quiet=True)
    print('The cluster "%s" exists.\n\n  Fingerprint of its root:  %s\n\n'
          'The apps will show this fingerprint; it is not secret. The signing key (generation 1) is on this server, for root only,\n'
          'and is good for %d days. "cluster status" shows all of it again, except the root key.' % (name, spaced(d['fingerprint']), SIGNING_DAYS))


def status(a):
    h = have()
    if not h:
        print('This server belongs to no cluster yet (cluster init --adopt).')
        return
    p, certs = h
    d, told = looked(certs, p['statement'], {k: base64.b64decode(v) for k, v in p['sig'].items()})
    print('Cluster "%s"' % d['name'])
    print('  id                    %s' % d['id'])
    print('  made                  %s' % time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(d['made'])))
    print('  fingerprint of root   %s' % spaced(d['fingerprint']))
    print('  signing key           generation %d, on this server' % d['generation'])
    what = {'root-ed': 'root, classical', 'root-ml': 'root, post-quantum', 'sign-ed': 'signing, classical', 'sign-ml': 'signing, post-quantum'}
    for c in CERTS:
        t = told[c]
        print('  %-21s %s, good until %s, certificate %s...' % (what[c], t.get('algorithm', '?'), t.get('notAfter', '?')[:10], t.get('print', '')[:16]))
    left = None
    try:
        left = int((time.mktime(time.strptime(told['sign-ed']['notAfter'][:19], '%Y-%m-%dT%H:%M:%S')) - time.timezone - time.time()) / 86400)
    except Exception:
        pass
    print('  All certificates and both signatures of the statement check (tool: %s).' % told['tool'])
    own = own_look(certs, p)
    if own is not None:
        print('  This server\'s own OpenSSL finds the classical half good too.' if own else '  THIS SERVER\'S OWN OPENSSL DOES NOT FIND THE CLASSICAL HALF GOOD, while the tool does: trust neither until that is understood.')
    if left is not None and left < 60:
        print('  THE SIGNING KEY ENDS IN %d DAYS: it needs a new one, made with the root key.' % left)
    try:
        same = json.load(open(PUBLIC)) == p
    except Exception:
        same = False
    print('  The API serves the statement (GET /cluster).' if same else '  The API does NOT serve the statement yet: cluster publish (or the apply) puts it there.')


def main(a):
    if os.geteuid() != 0 and 'CLUSTER_DIR' not in os.environ:
        raise Stop('run it as root, through deploy/server-setup.sh')
    os.umask(0o077)
    if a[:1] == ['init']:
        init(a[1:])
    elif a[:1] in (['status'], []):
        status(a[1:])
    elif a[:1] == ['publish']:
        publish()
    else:
        raise Stop('cluster init --adopt | status | publish')


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Stop as e:
        print('Not done: %s' % e, file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)

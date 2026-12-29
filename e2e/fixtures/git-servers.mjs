// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Git servers for e2e/git.mjs, played here: real git behind https (its own http-backend) and behind SSH, and the two
// answers of GitHub's service that Git asks for. (The at sign of made-up addresses is written \x40.)
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:https';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
const { Server, utils } = createRequire(new URL('../../apps/server/package.json', import.meta.url))('ssh2');

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'Mia', GIT_AUTHOR_EMAIL: 'mia\x40example.org', GIT_COMMITTER_NAME: 'Mia', GIT_COMMITTER_EMAIL: 'mia\x40example.org' };
export const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
export const put = (dir, path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
/** A bare repository `root/owner/name.git`, and a clone of it to work in as somebody else. */
export function repository(root, name, files) {
  const bare = join(root, name), own = mkdtempSync(join(tmpdir(), 'gitown-'));
  mkdirSync(dirname(bare), { recursive: true });
  git(root, 'init', '-q', '--bare', '-b', 'main', bare); git(bare, 'config', 'http.receivepack', 'true');
  git(root, 'clone', '-q', bare, own);
  for (const [p, t] of Object.entries(files)) put(own, p, t);
  git(own, 'add', '-A'); git(own, 'commit', '-qm', 'The beginning'); git(own, 'push', '-q', 'origin', 'HEAD:main');
  return { bare, own, commit(changes, message) { for (const [p, t] of Object.entries(changes)) if (t === null) git(own, 'rm', '-q', p); else put(own, p, t); git(own, 'add', '-A'); git(own, 'commit', '-qm', message); git(own, 'push', '-q', 'origin', 'HEAD'); } };
}
/** `asked` holds every request: method, address, headers. Everything under /private/ needs the token, with `closed` everything.
 * `use` puts another certificate there for the connections that come after. */
export function httpsGit(root, cert, { user, token, closed = false }) {
  const asked = [], right = `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`;
  const srv = createServer({ ...cert }, (q, a) => {
    asked.push({ method: q.method, url: q.url, headers: q.headers });
    const u = new URL(q.url, 'https://x'), json = (s, x) => { const b = JSON.stringify(x); a.writeHead(s, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) }); a.end(b); };
    if (u.pathname === '/user' || u.pathname === '/user/repos') {
      if (q.headers.authorization !== `Bearer ${token}`) return json(401, { message: 'Bad credentials' });
      return json(200, u.pathname === '/user' ? { login: user, id: 4242, name: 'Amy Example' } : [{ full_name: `${user}/lighthouse`, private: true, description: 'The lamp and its log', pushed_at: '2026-12-20T10:00:00Z', default_branch: 'main', size: 12 }, { full_name: `${user}/harbour`, private: false, description: null, pushed_at: '2026-12-01T10:00:00Z', default_branch: 'main', size: 3 }]);
    }
    if (u.pathname.startsWith('/old/')) { a.writeHead(301, { location: q.url.replace('/old/', '/open/') }); return a.end(); }
    if (u.pathname.startsWith('/away/')) { a.writeHead(302, { location: `https://127.0.0.1:1${q.url}` }); return a.end(); }
    if ((closed || u.pathname.startsWith('/private/') || q.url.includes('git-receive-pack')) && q.headers.authorization !== right) { a.writeHead(401, { 'www-authenticate': 'Basic realm="git"' }); return a.end(); }
    const p = spawn('git', ['http-backend'], { env: { ...env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: decodeURIComponent(u.pathname), QUERY_STRING: u.search.slice(1), REQUEST_METHOD: q.method, CONTENT_TYPE: q.headers['content-type'] ?? '', REMOTE_USER: user, REMOTE_ADDR: '127.0.0.1', ...(q.headers['git-protocol'] ? { GIT_PROTOCOL: q.headers['git-protocol'] } : {}) } });
    q.pipe(p.stdin); p.stdin.on('error', () => {});
    let head = Buffer.alloc(0), open = false;
    p.stdout.on('data', (d) => {
      if (open) return a.write(d);
      head = Buffer.concat([head, d]);
      const at = head.indexOf('\r\n\r\n');
      if (at < 0) return;
      const h = Object.fromEntries(head.subarray(0, at).toString().split('\r\n').map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()])), status = parseInt(h.status ?? '200', 10);
      delete h.status; a.writeHead(status, h); open = true; a.write(head.subarray(at + 4));
    });
    p.stdout.on('end', () => a.end());
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, asked, use: (c) => srv.setSecureContext(c), close: () => srv.close() })));
}
/** `ran` holds every command that was asked for. Only the key in `allow` is let in. */
export function sshGit(root, allow) {
  const ran = [], key = utils.generateKeyPairSync('ed25519').private;
  const srv = new Server({ hostKeys: [key] }, (c) => {
    c.on('error', () => {});
    c.on('authentication', (x) => { const k = allow.key && utils.parseKey(allow.key); if (x.method === 'publickey' && k && x.key.data.equals(k.getPublicSSH()) && (!x.signature || k.verify(x.blob, x.signature, x.hashAlgo) === true)) x.accept(); else x.reject(['publickey']); });
    c.on('session', (ok) => ok().on('exec', (yes, no, info) => {
      ran.push(info.command);
      const m = /^(git-upload-pack|git-receive-pack) '([^']+)'$/.exec(info.command);
      if (!m) return no();
      const s = yes(), p = spawn('git', [m[1].slice(4), join(root, m[2])], { env });
      s.pipe(p.stdin); p.stdin.on('error', () => {}); p.stdout.pipe(s, { end: false }); p.stderr.pipe(s.stderr, { end: false });
      p.on('close', (code) => { s.exit(code ?? 1); s.end(); });
    }));
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, ran, close: () => srv.close() })));
}

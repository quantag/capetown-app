// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The one door for API nodes on other servers (deploy/nodes.sh starts it on the first server, in a container of its
// own, only while there are such nodes). It listens on the address of the private WireGuard link alone and passes
// connections on to PostgreSQL and Redis, and requests for copies of files to the API. Only the addresses of nodes in the list get
// through: taking a node out of the list shuts it out at once. The containers behind it publish nothing themselves.
//
// It also hands the nodes what they run: the image, their settings and their script, signed on the host (this process
// cannot sign). Those hold secrets, so besides the address a node shows a token; other programs on a node's machine
// share its address and have none.
import { createServer as tcp, connect } from 'node:net';
import { createServer as http, request } from 'node:http';
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';

const DEPOT = process.env.DEPOT || '/depot', INBOX = process.env.INBOX || '/inbox';
const [API, API_PORT] = (process.env.API || 'api:8080').split(':');
/** Port, where it leads, and how many connections one node may hold: its pool and a little for a restart (nodes.sh counts with the first). */
const DOORS = JSON.parse(process.env.DOORS || '[[5432,"postgres:5432",30],[6379,"redis:6379",20]]');
const FILES = new Set(['release', 'release.sig', 'node.env', 'node.sh', 'image.tgz']);
/** What a server gets that has the printed line and not yet a key of its own. Nothing secret. */
const FIRST = new Set(['release', 'release.sig', 'node.sh']);
/** A connection that says nothing at its start is closed after this time. */
const SILENT_MS = 10_000;

/** The nodes: "address sha256-of-token end" a line. `end`: 0, or until when (seconds) a printed line may still be used. */
let nodes = new Map();
const open = new Map();
const from = (s) => (s.remoteAddress ?? '').replace(/^::ffff:/, '');
const node = (s) => { const n = nodes.get(from(s)); return n && (!n.end || n.end > Date.now() / 1000) ? n : undefined; };
const joined = (s) => node(s)?.end === 0;
const look = () => {
  try {
    nodes = new Map(readFileSync(`${DEPOT}/nodes`, 'utf8').split('\n').map((l) => l.trim().split(' ')).filter((p) => p.length === 3 && /^\d+$/.test(p[2]))
      .map(([address, hash, end]) => [address, { hash, end: Number(end) }]));
  } catch { nodes = new Map(); }
  for (const all of open.values()) for (const s of [...all]) if (!node(s)) s.destroy();
};
/**
 * Counts a connection of a node at a door. Every program on a node's machine shares its address, and none may use up
 * what the others need: over its number, the connection of this node that has been silent longest goes.
 */
const enter = (s, door, max) => {
  const key = `${from(s)} ${door}`, all = open.get(key) ?? new Set();
  open.set(key, all);
  if (all.size >= max) { const old = [...all].reduce((a, b) => (a.last <= b.last ? a : b)); all.delete(old); old.destroy(); }
  s.last = Date.now();
  all.add(s);
  s.on('data', () => { s.last = Date.now(); });
  s.on('error', () => s.destroy());
  s.on('close', () => { all.delete(s); if (!all.size && open.get(key) === all) open.delete(key); });
};
setInterval(look, 2000);
look();

for (const [port, to, max] of DOORS) {
  const [host, at] = to.split(':');
  tcp((s) => {
    if (!joined(s)) return s.destroy();
    enter(s, port, max);
    const silent = setTimeout(() => s.destroy(), SILENT_MS);
    // The other side is asked only once this one has spoken.
    s.once('data', (first) => {
      clearTimeout(silent);
      s.pause();
      const far = connect({ host, port: Number(at) });
      for (const x of [s, far]) { x.setNoDelay(true); x.setKeepAlive(true, 30_000); }
      far.write(first);
      far.on('data', () => { s.last = Date.now(); });
      far.on('error', () => s.destroy()); far.on('close', () => s.destroy());
      s.on('close', () => far.destroy());
      s.pipe(far); far.pipe(s);
    });
    s.on('close', () => clearTimeout(silent));
  }).listen(Number(port));
}
/** An HTTP door: the limits of the connections, and slow beginnings end. */
const web = (port, max, handle) => {
  const server = http({ headersTimeout: SILENT_MS, requestTimeout: 30_000, keepAliveTimeout: 5_000, connectionsCheckingInterval: 2_000 }, handle);
  server.on('connection', (s) => { if (!node(s)) return s.destroy(); enter(s, port, max); });
  server.listen(port);
};
// Of the API only the copies of files; the link in the address is signed by the nodes (files.ts).
web(8380, 64, (req, res) => {
  const no = (code) => { res.writeHead(code).end(); };
  if (!joined(req.socket) || req.method !== 'GET' || !/^\/node\/blob\/[0-9a-f-]{36}\?[\w=&-]{1,200}$/.test(req.url ?? '')) return no(404);
  const far = request({ host: API, port: Number(API_PORT), path: req.url, headers: { host: 'node' } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers['content-length'] ? { 'content-length': r.headers['content-length'] } : {});
    r.on('error', () => res.destroy()); r.pipe(res);
  });
  far.on('error', () => { if (res.headersSent) res.destroy(); else no(502); });
  res.on('close', () => far.destroy());
  far.end();
});

const known = (req) => {
  const want = node(req.socket)?.hash, got = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1];
  if (!want || !got) return false;
  const a = Buffer.from(want, 'hex'), b = createHash('sha256').update(got).digest();
  return a.length === b.length && timingSafeEqual(a, b);
};
web(8399, 4, (req, res) => {
  const no = (code) => { res.writeHead(code).end(); };
  if (!known(req)) return no(404);
  const name = (req.url ?? '').slice(1), mine = joined(req.socket);
  // Before the node has a key of its own: what it needs for making one.
  if (!mine && !(req.method === 'GET' ? FIRST.has(name) : name === 'key')) return no(404);
  // Which script runs there, for "node list".
  const script = /^\d{1,6}$/.exec(req.headers['x-script'] ?? '')?.[0];
  if (mine && script && name === 'release') try { writeFileSync(`${INBOX}/${from(req.socket)}.script`, script, { mode: 0o600 }); } catch { /* only for the list */ }
  // "leave" is there for a node that is being taken out: for its address alone.
  const file = name === 'leave' || name === 'leave.sig' ? `${name}.${from(req.socket)}` : FILES.has(name) ? name : null;
  if (req.method === 'GET' && file) {
    let size;
    try { size = statSync(`${DEPOT}/${file}`).size; } catch { return no(name === file ? 503 : 404); }
    res.writeHead(200, { 'content-length': size, 'cache-control': 'no-store' });
    return createReadStream(`${DEPOT}/${file}`).on('error', () => res.destroy()).pipe(res);
  }
  // A new node replaces the key and the token it was given in the printed line by its own (nodes.sh takes them from here).
  if (req.method === 'PUT' && name === 'key' && !mine) {
    let body = '';
    req.on('data', (b) => { body += b; if (body.length > 300) req.destroy(); });
    req.on('end', () => {
      if (!/^[A-Za-z0-9+/]{43}= [0-9a-f]{64}\n?$/.test(body)) return no(400);
      try { writeFileSync(`${INBOX}/${from(req.socket)}`, body.trim() + '\n', { flag: 'wx', mode: 0o600 }); } catch { return no(409); }
      no(204);
    });
    return;
  }
  // It has cleaned up and closes the link now.
  if (req.method === 'PUT' && name === 'left') {
    req.resume();
    try { writeFileSync(`${INBOX}/${from(req.socket)}.left`, 'left\n', { mode: 0o600 }); } catch { return no(503); }
    return no(204);
  }
  no(404);
});
process.on('SIGTERM', () => process.exit(0));

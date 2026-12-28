// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
// Stands in front of several API nodes in the tests (E2E_NODES in run-all.sh): every request and every WebSocket
// goes to the next node in turn, so two steps of one flow almost never meet the same node. What a web server with
// several upstreams does in production, at its most unkind.
//   node e2e/balancer.mjs <listen port> <node port> <node port> ...
// GET /balancer says how many requests each node got; POST /balancer/down/<n> and /up/<n> take a node out and back.
import http from 'node:http';
import net from 'node:net';

const [listen, ...ports] = process.argv.slice(2).map(Number);
const sent = ports.map(() => 0), down = new Set();
let turn = 0;
const next = () => {
  for (let i = 0; i < ports.length; i++) { const n = turn++ % ports.length; if (!down.has(n)) return n; }
  return -1;
};

const server = http.createServer((req, res) => {
  const m = /^\/balancer(?:\/(down|up)\/(\d+))?$/.exec(req.url ?? '');
  if (m) {
    if (m[1] === 'down') down.add(Number(m[2])); else if (m[1] === 'up') down.delete(Number(m[2]));
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify({ ports, sent, down: [...down] }));
  }
  // Like a web server in front, it takes no request body over 16 MB (the API's own limits are far below): a node
  // that refuses such a body closes the connection while it is still being sent, and the answer is lost on the way.
  if (Number(req.headers['content-length'] ?? 0) > 16 * 1024 * 1024) {
    res.writeHead(413, { 'content-type': 'application/json', connection: 'close' });
    res.end('{"error":"too large"}');
    return req.resume();
  }
  const n = next();
  if (n < 0) { res.writeHead(503); return res.end(); }
  sent[n]++;
  // A node may answer before it has read the whole request (too large, not signed in) and close: the answer still
  // goes to the caller, and what the caller is still sending is taken and dropped, as a web server in front does.
  const drain = () => { req.unpipe(); req.resume(); };
  let answered = false;
  const up = http.request({ host: '127.0.0.1', port: ports[n], method: req.method, path: req.url, headers: req.headers }, (r) => {
    answered = true;
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
    r.on('end', drain);
  });
  up.on('error', (e) => {
    drain();
    console.log(`${e.code} ${req.method} ${req.url} length ${req.headers['content-length'] ?? '-'} answered ${answered}`);
    // The answer can be on its way although writing to the node failed: give it a moment before saying 502.
    setTimeout(() => { if (!answered && !res.headersSent) { res.writeHead(502); res.end(); } else if (!answered) res.end(); }, 300);
  });
  req.pipe(up);
});
server.on('upgrade', (req, socket, head) => {
  const n = next();
  if (n < 0) return socket.destroy();
  sent[n]++;
  const up = net.connect(ports[n], '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    if (head.length) up.write(head);
    socket.pipe(up); up.pipe(socket);
  });
  const end = () => { socket.destroy(); up.destroy(); };
  up.on('error', end); socket.on('error', end); up.on('close', end); socket.on('close', end);
});
server.listen(listen, '127.0.0.1');

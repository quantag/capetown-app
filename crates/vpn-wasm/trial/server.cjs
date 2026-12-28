// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
// The trial's stand-in for GateCape's server: static files, and a relay that passes bytes between a page and one TCP address.
const http = require('http'), fs = require('fs'), net = require('net'), path = require('path');
const { WebSocketServer } = require(process.argv[2]);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = http.createServer((q, r) => {
  const f = path.join('/tmp/trial', path.normalize(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith('/tmp/trial/') || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'text/plain' }); fs.createReadStream(f).pipe(r);
});
new WebSocketServer({ server }).on('connection', (ws, q) => {
  const u = new URL(q.url, 'http://x'), s = net.connect(Number(u.searchParams.get('port')), '127.0.0.1');
  s.setNoDelay(true);
  let first = true, bytes = 0;
  ws.on('message', (d) => { if (first) { first = false; console.log('first frame from the page:', d.length, 'bytes, opcode byte 0x' + d[2].toString(16)); } bytes += d.length; s.write(d); });
  s.on('data', (d) => { bytes += d.length; ws.send(d); });
  s.on('close', () => ws.close()); s.on('error', () => ws.close()); ws.on('close', () => { console.log('relay passed', bytes, 'bytes'); s.destroy(); });
});
server.listen(8099, () => console.log('listening'));

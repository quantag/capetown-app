// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Plays the program "GateCape Kinect" (apps/kinect) for the tests: the same address, the same check of the page's
// site and the same pictures as lib/vr/depth.ts describes them, with a drawn person in place of a sensor.
//   KINDS               the two Kinects: `one` (for Xbox 360) and `two` (for Xbox One), which see differently
//   frames(n, kind)     the pictures: somebody in front of the sensor who sways, the sensor 1.1 m over the floor
//   helper(origins, kind)   the listening program; returns { close, seen }
//   node e2e/fixtures/kinect-helper.mjs <file> [one]   writes the pictures to a file for `GateCapeKinect.exe --play <file>`
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
export const PORT = 47370;
// `away`: how far the person stands, in metres, to be seen whole.
export const KINDS = { two: { w: 512, h: 424, wide: 70.6, high: 60, away: 2 }, one: { w: 640, h: 480, wide: 57, high: 43, away: 3 } };

export async function frames(n = 12, kind = KINDS.two) {
  const { w: W, h: H, away } = kind;
  const sharp = web('sharp'), out = [];
  const tanW = Math.tan((kind.wide * Math.PI) / 360), tanH = Math.tan((kind.high * Math.PI) / 360);
  for (let k = 0; k < n; k++) {
    const rgb = Buffer.alloc(W * H * 3), mm = Buffer.alloc(W * H * 2), sway = Math.sin((k / n) * Math.PI * 2) * 0.12;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // The point as far away as the person that this ray meets, in metres: to the right and up from the sensor (1.1 m over the floor).
      const px = ((x + 0.5) / W - 0.5) * 2 * tanW * away - sway, py = (0.5 - (y + 0.5) / H) * 2 * tanH * away + 1.1;
      // A person 1.75 m tall: head, body, legs, each round like a pillar.
      let half = 0, col = [0, 0, 0];
      if (py > 1.5 && py < 1.75) { half = Math.sqrt(Math.max(0, 0.0156 - (py - 1.625) ** 2)); col = [232, 185, 152]; }
      else if (py > 0.85 && py <= 1.5) { half = 0.24; col = [47, 127, 143]; }
      else if (py > 0.02 && py <= 0.85) { half = Math.abs(px) > 0.03 ? 0.2 : 0; col = [40, 52, 90]; }
      if (!half || Math.abs(px) >= half) continue;
      const depth = away - Math.sqrt(half * half - px * px) * 0.6, i = y * W + x;
      rgb[i * 3] = col[0]; rgb[i * 3 + 1] = col[1]; rgb[i * 3 + 2] = col[2];
      mm.writeUInt16LE(Math.round(depth * 1000), i * 2);
    }
    const jpeg = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 82 }).toBuffer();
    const head = Buffer.alloc(20);
    head.write('GCS1', 0, 'latin1'); head.writeUInt16LE(W, 4); head.writeUInt16LE(H, 6); head.writeUInt32LE(jpeg.length, 8);
    // Up is straight up (the sensor is level), 1.1 m over the floor.
    head.writeInt16LE(0, 12); head.writeInt16LE(10000, 14); head.writeInt16LE(0, 16); head.writeUInt16LE(1100, 18);
    out.push(Buffer.concat([head, jpeg, mm]));
  }
  return out;
}

// A WebSocket as far as this needs one: it answers the opening request, then only sends.
const piece = (opcode, data) => {
  const n = data.length, head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([head, data]);
};
export async function helper(origins, kind = KINDS.two) {
  const list = await frames(12, kind), seen = { refused: 0, served: 0 }, open = new Set();
  const http = createServer((q, r) => { r.writeHead(426); r.end(); });
  http.on('upgrade', (q, socket) => {
    if (!origins.includes(q.headers.origin)) { seen.refused++; socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return; }
    const accept = createHash('sha1').update(`${q.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    seen.served++; open.add(socket);
    socket.write(piece(1, Buffer.from(JSON.stringify({ 'gatecape-sensor': 1, name: 'A drawn person', w: kind.w, h: kind.h, wide: kind.wide, high: kind.high }))));
    let i = 0; const t = setInterval(() => { if (socket.writableLength < 4_000_000) socket.write(piece(2, list[i++ % list.length])); }, 66);
    const end = () => { clearInterval(t); open.delete(socket); socket.destroy(); };
    // Whatever the page sends (it only ever closes) ends the line.
    socket.on('data', end); socket.on('close', end); socket.on('error', end);
  });
  await new Promise((r, f) => { http.once('error', f); http.listen(PORT, '127.0.0.1', r); });
  return { seen, close: () => new Promise((r) => { for (const c of open) c.destroy(); http.close(() => r()); }) };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[2]) {
  const parts = [];
  for (const f of await frames(12, KINDS[process.argv[3]] ?? KINDS.two)) { const n = Buffer.alloc(4); n.writeInt32LE(f.length); parts.push(n, f); }
  writeFileSync(process.argv[2], Buffer.concat(parts));
  console.log('written', process.argv[2]);
}

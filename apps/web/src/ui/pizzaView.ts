// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { COMING, CROSSING, CAR, DOOR, DX, DY, ISLAND, J, L, LEAVING, LEN, LINE, SIGN_HIGH, TILT, TRAIN, WARN, WIDE, Z0, Z1, barred, carAt, choose, degree, goalOf, laneDir, laneTo, lightOf, nodeX, nodeY, onLane, onTurn, open, overLen, routeOf, signPlaces, turned, type Car, type Dir, type Game, type SignId, type Stand, type Town, type Walker } from '../lib/games/pizza';
import { drawSign, trafficLight } from './roadSigns';

/**
 * The picture of Pizza Driver, seen from above at a slant. Lengths are those of the map; the ground is squeezed by TILT
 * from north to south, and what stands on it goes straight up by its height times UP. The town with its houses, trees
 * and signs is drawn once, and nothing in it ever stands in front of a road, so cars, people and trains simply go on
 * top, the far ones first. A town that is too large for the window is shown in part: the picture follows the car.
 */
type C = CanvasRenderingContext2D;
const UP = 0.72, PI2 = Math.PI * 2;
/** Land around the outer roads, as it is seen: at the sides, behind, in front. */
const SIDE = 2.75, BACK = 2.85, FRONT = 2.45;
/** A sign is half this wide, and its middle is this high over its foot. */
const SIGN = 0.6, HIGH = SIGN_HIGH - SIGN;
/** At least so many pixels (of the page) for one length of the map, or no child could read the signs. */
const LEAST = 19.5;
const INK = '#26313f', GRASS = '#93cf63', PAVE = '#e4ddcf', ROAD = '#5b6372', WHITE = '#fdfdfb', RED = '#d9363e';
const ROOFS = ['#e0704a', '#4f8fd6', '#8a6bd1', '#3fa58c', '#d3576f', '#c98a35', '#5877b8'], WALLS = ['#fff3dc', '#f7e3c8', '#eef1f5', '#fbe9e2'];
const PAINT = ['#ffd23c', '#4aa3f0', '#58c26b', '#b679e0', '#ff9340', '#7fd6d0', '#f0f2f5'];
const SHIRTS = ['#e5484d', '#3f7fe0', '#f2a71b', '#37a36b'], HAIR = ['#4a2f1c', '#d9a441', '#22242b', '#a5512a'], SKIN = ['#f6cfa8', '#e9b48a', '#b97c50', '#f3c49c'];

const rect = (c: C, x: number, y: number, w: number, h: number, r: number, f: string, line = 0) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); } };
const dot = (c: C, x: number, y: number, r: number, f: string, line = 0) => { c.beginPath(); c.arc(x, y, r, 0, PI2); c.fillStyle = f; c.fill(); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); } };
const shade = (c: C, x: number, y: number, w: number, h: number) => { c.fillStyle = 'rgba(25,45,35,.24)'; c.beginPath(); c.ellipse(x, y, w, h, 0, 0, PI2); c.fill(); };
const shape = (c: C, p: number[], f: string, line = 0) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fillStyle = f; c.fill(); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.lineJoin = 'round'; c.stroke(); } };

/** A round pizza from above. */
export function pizza(c: C, x: number, y: number, r: number) {
  dot(c, x, y, r, '#d9973f', r * 0.12); dot(c, x, y, r * 0.8, '#ffd766');
  for (const [a, k] of [[0.3, 0.45], [1.7, 0.5], [2.9, 0.42], [4.1, 0.5], [5.3, 0.45]]) dot(c, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, r * 0.17, '#d23c30');
  c.fillStyle = '#3f9a4a'; for (const a of [1, 2.4, 3.6, 4.8, 6]) c.fillRect(x + Math.cos(a) * r * 0.25 - r * 0.05, y + Math.sin(a) * r * 0.25 - r * 0.05, r * 0.12, r * 0.12);
}
/** Where a house stands in its block: as far south as it goes, so that its roof hides no sign of the road behind it. */
const HOUSE = { w: 1.25, back: 0.05, front: 1.75, wall: 1.05, roof: 0.95 };
function house(c: C, cx: number, cy: number, side: Dir, i: number, shop: boolean) {
  const { w } = HOUSE, foot = (cy + HOUSE.front) * TILT, rear = (cy + HOUSE.back) * TILT, eave = foot - HOUSE.wall * UP, mid = (foot + rear) / 2, top = mid - (HOUSE.wall + HOUSE.roof) * UP, back = rear - HOUSE.wall * UP, colour = shop ? '#d8453c' : ROOFS[i % ROOFS.length];
  c.fillStyle = 'rgba(25,45,35,.2)'; c.beginPath(); c.moveTo(cx + w, foot); c.lineTo(cx + w + 0.45, foot - 0.25); c.lineTo(cx + w + 0.45, rear); c.lineTo(cx + w, rear); c.fill();
  rect(c, cx - w, eave, w * 2, foot - eave, 0.03, shop ? '#fff7e6' : WALLS[i % WALLS.length], 0.09);
  rect(c, cx - 0.24, foot - 0.56, 0.48, 0.56, 0.05, shop ? '#2f7a4a' : ['#8a5a3c', '#3f6f9e', '#a8433a'][i % 3], 0.06); dot(c, cx + 0.13, foot - 0.27, 0.04, '#ffd766');
  for (const x of [-0.98, 0.46]) { rect(c, cx + x, foot - 0.55, 0.52, 0.34, 0.03, '#bfe4fb', 0.06); c.fillStyle = 'rgba(38,49,63,.7)'; c.fillRect(cx + x + 0.24, foot - 0.55, 0.04, 0.34); }
  // The roof: the far slope is only a rim, the near one is seen in full.
  shape(c, [cx - w - 0.13, back + 0.06, cx - w + 0.12, top, cx + w - 0.12, top, cx + w + 0.13, back + 0.06], colour, 0.09);
  shape(c, [cx - w - 0.16, eave + 0.07, cx - w + 0.12, top, cx + w - 0.12, top, cx + w + 0.16, eave + 0.07], colour, 0.09);
  c.strokeStyle = 'rgba(38,49,63,.2)'; c.lineWidth = 0.05; for (const k of [0.3, 0.55, 0.8]) { const y = top + (eave + 0.07 - top) * k, q = 0.12 - 0.28 * k; c.beginPath(); c.moveTo(cx - w + q + 0.05, y); c.lineTo(cx + w - q - 0.05, y); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(cx - w + 0.16, top + 0.05, w * 2 - 0.32, 0.09);
  if (!shop) { const x = cx + (i % 2 ? 0.55 : -0.85); rect(c, x, top - 0.16, 0.3, 0.42, 0.03, '#c98f78', 0.06); return; }
  for (let k = 0; k < 10; k++) shape(c, [cx - w + k * 0.25, eave + 0.02, cx - w + k * 0.25 + 0.25, eave + 0.02, cx - w + k * 0.25 + 0.25, eave + 0.2, cx - w + k * 0.25, eave + 0.2], k % 2 ? '#fff' : '#2f8f4e');
  dot(c, cx, (top + eave) / 2 + 0.02, 0.6, '#fff', 0.07); pizza(c, cx, (top + eave) / 2 + 0.02, 0.49);
}
interface Box { x0: number; x1: number; y0: number; y1: number }
const touch = (a: Box, b: Box, by = 0) => a.x0 < b.x1 + by && b.x0 < a.x1 + by && a.y0 < b.y1 + by && b.y0 < a.y1 + by;
const TREE = 1.42;
/** A tree with its foot at (x, y) of the picture. */
function tree(c: C, x: number, y: number, k: number) {
  const f = ['#4fa04a', '#5cb053', '#3f8f57'][k % 3]; shade(c, x + 0.14, y, 0.48, 0.2); rect(c, x - 0.08, y - 0.5, 0.16, 0.52, 0.04, '#8a5a3c', 0.05);
  if (k % 3 === 2) { for (const [w, a, b] of [[0.5, 0.3, 0.8], [0.4, 0.62, 1.12], [0.29, 0.94, TREE]]) shape(c, [x - w, y - a, x, y - b, x + w, y - a], f, 0.08); return; }
  const at = [[-0.26, -0.62, 0.27], [0.26, -0.62, 0.27], [0, -0.5, 0.28], [-0.17, -0.94, 0.29], [0.18, -0.94, 0.28], [0, -1.1, 0.28]];
  for (const [a, b, r] of at) { c.beginPath(); c.arc(x + a, y + b, r + 0.045, 0, PI2); c.fillStyle = INK; c.fill(); }
  for (const [a, b, r] of at) { c.beginPath(); c.arc(x + a, y + b, r, 0, PI2); c.fillStyle = f; c.fill(); }
  c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(x - 0.14, y - 1.06, 0.2, 0, PI2); c.fill();
}
function bush(c: C, x: number, y: number, k: number) {
  for (const p of [INK, k % 2 ? '#5cb053' : '#4fa04a']) for (const [a, b, r] of [[-0.2, -0.16, 0.18], [0.2, -0.16, 0.18], [0, -0.25, 0.23]]) { c.beginPath(); c.arc(x + a, y + b, r + (p === INK ? 0.045 : 0), 0, PI2); c.fillStyle = p; c.fill(); }
  if (k % 3 === 0) for (const [a, b] of [[-0.18, -0.18], [0.02, -0.3], [0.2, -0.16]]) dot(c, x + a, y + b, 0.055, k % 2 ? '#ffe14d' : '#ff7d9c');
}
/** A board with red and white stripes on two feet, from one place on the ground to another. */
function board(c: C, ax: number, ay: number, bx: number, by: number, low: number, high: number) {
  const Y = (y: number, z: number) => y * TILT - z * UP, n = 8, side = Math.abs(bx - ax) < 0.1 ? 0.13 : 0; // seen from its end, only the top is left
  c.strokeStyle = '#3a4350'; c.lineWidth = 0.09; for (const k of [0.12, 0.88]) { const x = ax + (bx - ax) * k, y = ay + (by - ay) * k; c.beginPath(); c.moveTo(x, Y(y, 0)); c.lineTo(x, Y(y, low + 0.1)); c.stroke(); }
  for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n, x0 = ax + (bx - ax) * p, x1 = ax + (bx - ax) * q, y0 = ay + (by - ay) * p, y1 = ay + (by - ay) * q; shape(c, side ? [ax - side, Y(y0, high), ax + side, Y(y0, high), ax + side, Y(y1, high), ax - side, Y(y1, high)] : [x0, Y(y0, low), x1, Y(y1, low), x1, Y(y1, high), x0, Y(y0, high)], i % 2 ? '#fff' : RED); }
  c.beginPath(); for (const [x, y] of side ? [[ax - side, Y(ay, high)], [ax + side, Y(ay, high)], [ax + side, Y(by, high)], [ax - side, Y(by, high)]] : [[ax, Y(ay, low)], [bx, Y(by, low)], [bx, Y(by, high)], [ax, Y(ay, high)]]) c.lineTo(x, y); c.closePath(); c.strokeStyle = INK; c.lineWidth = 0.05; c.stroke();
}

/** The ground: grass, roads, lines. Drawn with the squeeze already set. */
function ground(c: C, t: Town, x0: number, y0: number, x1: number, y1: number) {
  c.fillStyle = GRASS; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  c.fillStyle = 'rgba(255,255,255,.13)'; for (let y = Math.floor(y0 / 2) * 2, i = 0; y < y1; y += 2) for (let x = Math.floor(x0 / 2) * 2; x < x1; x += 2, i++) { const k = Math.sin(x * 12.9 + y * 78.2) * 43758.5, f = k - Math.floor(k); c.beginPath(); c.ellipse(x + f * 1.4, y + ((f * 7) % 1) * 1.4, 0.14 + f * 0.1, 0.07, 0, 0, PI2); c.fill(); }
  const arms = (n: number) => ([0, 1, 2, 3] as Dir[]).filter((d) => t.exits[n][d] >= 0);
  const bend = (n: number) => { const a = arms(n); return a.length === 2 && turned(a[0], 2) !== a[1] ? a : undefined; };
  const box = (d: Dir, from: number, to: number, a: number, b: number, n: number) => { const r = turned(d, 1), x = nodeX(t, n), y = nodeY(t, n), px = x + DX[d] * from + DX[r] * a, py = y + DY[d] * from + DY[r] * a, qx = x + DX[d] * to + DX[r] * b, qy = y + DY[d] * to + DY[r] * b; c.fillRect(Math.min(px, qx), Math.min(py, qy), Math.abs(qx - px), Math.abs(qy - py)); };
  // First the pavements, then the roads on them. A one-way road leaves half of its width to the pavement.
  const E = 0.04;
  for (const wide of [1.42, 1.36, 1]) {
    c.fillStyle = wide > 1.4 ? 'rgba(38,49,63,.35)' : wide > 1 ? PAVE : ROAD;
    t.roads.forEach((r) => { const road = wide === 1; box(r.d, J - E, J + LEN + E, road && r.way === 1 ? 0 : -wide, road && r.way === -1 ? 0 : wide, r.a); });
    for (let n = 0; n < t.cols * t.rows; n++) {
      const b = bend(n), a = arms(n), x = nodeX(t, n), y = nodeY(t, n);
      if (b) { const cx = x + (DX[b[0]] + DX[b[1]]) * J, cy = y + (DY[b[0]] + DY[b[1]]) * J, s = Math.atan2(-(DY[b[0]] + DY[b[1]]), -(DX[b[0]] + DX[b[1]])); c.beginPath(); c.arc(cx, cy, J + wide, s - Math.PI / 4 - 0.02, s + Math.PI / 4 + 0.02); c.arc(cx, cy, Math.max(0.01, J - wide), s + Math.PI / 4 + 0.02, s - Math.PI / 4 - 0.02, true); c.closePath(); c.fill(); continue; }
      for (const d of a) box(d, -E, J + E, -wide, wide, n);
      if (wide === 1) for (const d of a) { const e = turned(d, 1); if (t.exits[n][e] < 0) continue; const sx = DX[d] + DX[e], sy = DY[d] + DY[e]; c.beginPath(); c.moveTo(x + sx, y + sy); c.lineTo(x + DX[d] * J + DX[e], y + DY[d] * J + DY[e]); c.quadraticCurveTo(x + sx * 1.04, y + sy * 1.04, x + DX[d] + DX[e] * J, y + DY[d] + DY[e] * J); c.closePath(); c.fill(); }
    }
  }
  // Roundabouts: a round place with an island that nobody drives over.
  for (let n = 0; n < t.cols * t.rows; n++) if (t.round[n]) {
    const x = nodeX(t, n), y = nodeY(t, n); dot(c, x, y, 2.02, 'rgba(38,49,63,.35)'); dot(c, x, y, 1.96, PAVE);
    c.fillStyle = ROAD; for (const d of arms(n)) box(d, 1.2, 2.1, -1, 1, n); dot(c, x, y, 1.6, ROAD); dot(c, x, y, ISLAND + 0.05, '#c9c1b1'); dot(c, x, y, ISLAND - 0.06, '#6fbb4c');
  }
  // The railway: gravel, sleepers and rails, and boards where the roads go over it.
  if (t.rail >= 0) {
    const x = (t.rail + 0.5) * L; c.fillStyle = '#b9ac97'; c.fillRect(x - 0.78, y0, 1.56, y1 - y0); c.fillStyle = '#7b5a41'; for (let y = Math.floor(y0); y < y1; y += 0.55) c.fillRect(x - 0.6, y, 1.2, 0.2);
    t.roads.forEach((r) => { if (r.rail) { const y = nodeY(t, r.a); c.fillStyle = '#7d6a58'; c.fillRect(x - 0.62, y - 1, 1.24, 2); } });
    for (const o of [-0.36, 0.36]) { c.fillStyle = '#4b525d'; c.fillRect(x + o - 0.07, y0, 0.14, y1 - y0); c.fillStyle = '#c3cad3'; c.fillRect(x + o - 0.03, y0, 0.05, y1 - y0); }
  }
  // Lines on the road.
  const along = (l: number, s: number, side: number, len: number, wide: number) => { const d = laneDir(t, l), n = t.roads[l >> 1], base = l & 1 ? n.b : n.a; box(d, J + s, J + s + len, side - wide / 2, side + wide / 2, base); };
  t.roads.forEach((r, i) => {
    c.fillStyle = WHITE;
    if (!r.way && !r.closed) for (let s = 0.25; s < LEN - 0.3; s += 0.7) if (!r.zebra && !r.rail || s + 0.4 < Z0 - 0.1 || s > Z1 + 0.05) along(i * 2, s, 0, 0.36, 0.07);
    if (r.zebra) for (let k = -0.86; k < 1; k += 0.43) along(i * 2, Z0, k, Z1 - Z0, 0.24);
    for (const l of [i * 2, i * 2 + 1]) {
      if (!open(t, l)) continue;
      const n = laneTo(t, l), k = t.control[n][laneDir(t, l)];
      c.fillStyle = WHITE;
      if (k === 'stop' || k === 'light') along(l, LINE + 0.02, 0.5, 0.2, 0.9);
      if (t.roads[l >> 1].rail) along(l, 1.82, 0.5, 0.16, 0.9);
      if (k === 'yield' || k === 'round') for (const o of [0.16, 0.5, 0.84]) along(l, LINE + 0.04, o, 0.16, 0.2);
      if (r.way) { const p = onLane(t, l, LEN * 0.62), a = p.a; c.save(); c.translate(p.x, p.y); c.rotate(a); c.beginPath(); for (const [x, y] of [[0, -0.6], [0.22, -0.15], [0.07, -0.15], [0.07, 0.6], [-0.07, 0.6], [-0.07, -0.15], [-0.22, -0.15]]) c.lineTo(x, y); c.closePath(); c.fill(); c.restore(); }
    }
  });
  // Road works on a closed road: a hole in the middle of it.
  t.roads.forEach((r, i) => { if (r.closed) { const p = onLane(t, i * 2, LEN / 2, 0); c.save(); c.translate(p.x, p.y); c.rotate(p.a); rect(c, -0.7, -0.75, 1.4, 1.5, 0.3, '#8b6a4b', 0.07); rect(c, -0.45, -0.5, 0.9, 1, 0.22, '#5d4431'); c.restore(); } });
  // A path from every house to its road.
  t.houses.forEach((h) => { const x = h.x * L + L / 2, y = h.y * L + L / 2 + 1; c.fillStyle = PAVE; if (h.side % 2) c.fillRect(h.side === 1 ? x : x - 2.7, y - 0.9 + 0.55, 2.7, 0.7); else c.fillRect(x - 0.35, h.side ? y : y - 3.7, 0.7, h.side ? 1.7 : 3.7); });
}

/** Everything that stands in the town and never moves, from the far end to the near one. */
function standing(c: C, t: Town, signs: Stand[]) {
  const things: { y: number; draw: () => void }[] = [], W = (t.cols - 1) * L, H = (t.rows - 1) * L, homes: Box[] = [];
  const plates: Box[] = signs.map((s) => ({ x0: s.x - SIGN, x1: s.x + SIGN, y0: s.y * TILT - SIGN_HIGH, y1: s.y * TILT }));
  t.houses.forEach((h, i) => {
    const x = h.x * L + L / 2, y = h.y * L + L / 2, foot = (y + HOUSE.front) * TILT; homes.push({ x0: x - 1.45, x1: x + 1.45, y0: foot - 3, y1: foot });
    things.push({ y: foot, draw: () => house(c, x, y, h.side, i, i === t.shop) });
  });
  // Trees and bushes where there is room: never in front of a road, a sign, a house or the railway.
  const spots: [number, number, boolean][] = [];
  for (let y = 0; y < t.rows - 1; y++) for (let x = 0; x < t.cols - 1; x++) for (const [a, b] of [[-1.95, -0.6], [1.95, -0.4], [-1.9, 1.3], [1.95, 1.5], [0.1, 0.5], [-0.8, 1.6], [1, 1.2], [-1, -0.5], [0.9, -0.6]]) spots.push([x * L + L / 2 + a, y * L + L / 2 + b, true]);
  for (let y = 0; y < t.rows - 1; y++) for (let x = 0; x < t.cols - 1; x++) for (const [a, b] of [[-0.6, -1.7], [0.9, -1.6], [-1.8, 2.2], [0, 2.35], [1.6, 2.3], [-2.1, 0.3], [2.1, 0.4]]) spots.push([x * L + L / 2 + a, y * L + L / 2 + b, false]);
  for (let k = -1.6; k < W + 2; k += 1.55) spots.push([k, -1.75 - (Math.abs(Math.round(k * 7)) % 3) * 0.28, true], [k + 0.7, H + 2.35, false]);
  for (let k = 1; k < H + 1; k += 1.9) spots.push([-2.1, k, true], [W + 2.15, k + 0.6, true]);
  const put: Box[] = [];
  spots.forEach(([x, y, big], i) => {
    if ((i * 11) % 7 === 0 || (t.rail >= 0 && Math.abs(x - (t.rail + 0.5) * L) < 1.35)) return;
    const f = y * TILT, b: Box = big ? { x0: x - 0.55, x1: x + 0.55, y0: f - TREE, y1: f + 0.05 } : { x0: x - 0.42, x1: x + 0.42, y0: f - 0.52, y1: f + 0.03 };
    if (plates.some((p) => touch(b, p, 0.06)) || homes.some((p) => touch(b, p)) || put.some((p) => touch(b, p, -0.12))) return;
    if (t.roads.some((r) => { const ax = nodeX(t, r.a), ay = nodeY(t, r.a), bx = nodeX(t, r.b), by = nodeY(t, r.b); return touch(b, { x0: ax - 1.4, x1: bx + 1.4, y0: (ay - 1.4) * TILT, y1: (by + 1.4) * TILT }); })) return;
    put.push(b); things.push({ y: f, draw: () => (big ? tree(c, x, f, i) : bush(c, x, f, i)) });
  });
  t.roads.forEach((r, i) => { if (r.closed) for (const s of [0.75, LEN - 0.75]) { const a = onLane(t, i * 2, s, -0.95), b = onLane(t, i * 2, s, 0.95); things.push({ y: Math.max(a.y, b.y) * TILT, draw: () => board(c, a.x, a.y, b.x, b.y, 0.4, 0.75) }); } });
  t.round.forEach((r, n) => { if (r) { const x = nodeX(t, n), y = nodeY(t, n) * TILT; things.push({ y, draw: () => bush(c, x, y + 0.12, n * 3) }); } });
  for (const s of signs) things.push({ y: s.y * TILT, draw: () => { post(c, s); if (s.id !== 'light') drawSign(c, s.id, s.x, s.y * TILT - HIGH, s.id === 'rail' ? 0.5 : SIGN, s.d, s.ways); } });
  things.sort((a, b) => a.y - b.y).forEach((x) => x.draw());
}
function post(c: C, s: Stand) { const y = s.y * TILT; shade(c, s.x + 0.1, y, 0.3, 0.1); rect(c, s.x - 0.055, y - HIGH, 0.11, HIGH, 0.03, '#8d97a5', 0.035); }

/** A car as slices one above the other: that way it stands up in whatever direction it is heading. */
function auto(c: C, t: Town, m: Car, colour: string, mine: boolean, blink: number, time: number) {
  const f = carAt(t, m, 0.2), b = carAt(t, m, CAR - 0.2), a = Math.atan2(f.y - b.y, f.x - b.x) + Math.PI / 2, h = CAR / 2, w = WIDE / 2, x = (f.x + b.x) / 2, y = ((f.y + b.y) / 2) * TILT;
  const at = (z: number, draw: () => void) => { c.save(); c.translate(x, y - z * UP); c.scale(1, TILT); c.rotate(a); draw(); c.restore(); };
  const slab = (z: number, i: number, front: number, back: number, r: number, fill: string, line = 0) => at(z, () => rect(c, -w + i, -h + front, (w - i) * 2, CAR - front - back, r, fill, line));
  if (m.siren) colour = '#fbfcfe';
  at(0, () => { c.fillStyle = 'rgba(20,25,35,.3)'; c.beginPath(); c.roundRect(-w - 0.05, -h - 0.03, WIDE + 0.16, CAR + 0.1, 0.2); c.fill(); });
  at(0.08, () => { c.fillStyle = '#1d2129'; for (const p of [-w - 0.04, w - 0.1]) for (const q of [-h + 0.18, h - 0.44]) { c.beginPath(); c.roundRect(p, q, 0.14, 0.27, 0.05); c.fill(); } });
  const tall = m.siren ? 0.92 : 0.72, body = 0.44;
  for (let z = 0.14; z < body; z += 0.05) slab(z, 0, 0, 0, 0.17, INK, 0.09);
  for (let z = 0.14; z < body; z += 0.05) slab(z, 0, 0, 0, 0.17, z > 0.2 && z < 0.3 && m.siren ? RED : colour); at(0.3, () => { c.fillStyle = 'rgba(0,0,0,.14)'; c.beginPath(); c.roundRect(-w, -h, WIDE, CAR, 0.17); c.fill(); });
  // Lamps in front and behind.
  at(0.33, () => { c.fillStyle = '#fff6c9'; for (const p of [-w + 0.05, w - 0.21]) c.fillRect(p, -h - 0.035, 0.16, 0.08); c.fillStyle = m.v < 0.1 ? '#ff3b30' : '#a02623'; for (const p of [-w + 0.05, w - 0.21]) c.fillRect(p, h - 0.045, 0.16, 0.08); });
  slab(body, 0, 0, 0, 0.17, colour); at(body, () => { c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.roundRect(-w + 0.08, -h + 0.05, WIDE - 0.16, 0.24, 0.09); c.fill(); });
  const front = m.siren ? 0.22 : 0.36, back = m.siren ? 0.02 : 0.13;
  for (let z = body; z < tall; z += 0.045) slab(z, 0.06, front, back, 0.12, INK, 0.05);
  for (let z = body; z < tall; z += 0.045) { const k = (z - body) * 0.25; slab(z, 0.06 + k * 0.5, front + k, back + k * 0.5, 0.12, m.siren && z > 0.62 ? colour : '#a9d8f5'); }
  slab(tall, 0.09, front + 0.1, back + 0.04, 0.11, colour, 0.045);
  if (m.siren) at(tall, () => { c.fillStyle = RED; c.fillRect(-0.055, -0.02, 0.11, 0.38); c.fillRect(-0.19, 0.115, 0.38, 0.11); });
  // The pizza lies on the roof in its box.
  if (mine) { for (const z of [tall, tall + 0.07]) at(z, () => rect(c, -0.26, -0.2, 0.52, 0.52, 0.05, '#fff', 0.05)); at(tall + 0.09, () => pizza(c, 0, 0.06, 0.2)); }
  if (blink && time % 0.7 < 0.4) at(0.34, () => { const p = blink === 1 ? w : -w; for (const q of [-h + 0.1, h - 0.1]) { dot(c, p, q, 0.13, '#ff9a1f'); dot(c, p, q, 0.24, 'rgba(255,160,40,.4)'); } });
  if (m.siren) at(tall + 0.1, () => { const one = m.blue && time % 0.5 < 0.25; for (const [p, lit] of [[-0.14, one], [0.14, m.blue && !one]] as const) { if (lit) dot(c, p, -0.18, 0.62, 'rgba(60,160,255,.32)'); dot(c, p, -0.18, 0.12, lit ? '#6cc4ff' : '#1f5fae', 0.04); } });
}

/** Somebody who crosses, upright, about as high as a sign. */
function person(c: C, t: Town, w: Walker, time: number) {
  const l = w.road * 2, p = walkerAt(t, w), d = laneDir(t, l), k = p.k, y0 = p.y * TILT;
  const face = w.state === 1 || w.state === 4 ? d : turned(d, w.side > 0 ? -1 : 1), step = w.state === 2 ? 0 : Math.sin(time * 9) * 0.11, look = w.look;
  c.save(); c.globalAlpha = w.state === 1 ? Math.min(1, k * 4) : w.state === 4 ? Math.min(1, (1 - k) * 4) : 1; c.translate(p.x, y0); shade(c, 0.06, 0, 0.27, 0.1); c.translate(0, -Math.abs(step) * 0.3);
  c.lineCap = 'round'; for (const m of [-1, 1]) { const o = face % 2 ? step * m * 1.5 : 0.09 * m, u = face % 2 ? 0 : step * m * 0.6; c.strokeStyle = INK; c.lineWidth = 0.15; c.beginPath(); c.moveTo(face % 2 ? 0 : 0.08 * m, -0.4); c.lineTo(o, -0.05 + u); c.stroke(); }
  c.strokeStyle = INK; c.lineWidth = 0.15; for (const m of [-1, 1]) { c.beginPath(); c.moveTo(0.15 * m, -0.66); c.lineTo(0.24 * m + (face % 2 ? step * m : 0), -0.42); c.stroke(); } c.strokeStyle = SKIN[look]; c.lineWidth = 0.08; for (const m of [-1, 1]) { c.beginPath(); c.moveTo(0.15 * m, -0.66); c.lineTo(0.24 * m + (face % 2 ? step * m : 0), -0.42); c.stroke(); }
  rect(c, -0.18, -0.76, 0.36, 0.44, 0.13, SHIRTS[look], 0.055); dot(c, 0, -0.93, 0.21, face === 0 ? HAIR[look] : SKIN[look], 0.055);
  if (face) { const o = face === 1 ? 0.07 : face === 3 ? -0.07 : 0; c.fillStyle = HAIR[look]; c.beginPath(); c.arc(0, -0.93, 0.19, Math.PI * 1.02, Math.PI * 1.98); c.fill(); c.fillStyle = INK; for (const m of [-0.065, 0.065]) { c.beginPath(); c.arc(o + m, -0.89, 0.026, 0, PI2); c.fill(); } }
  c.restore();
}
function walkerAt(t: Town, w: Walker) {
  const l = w.road * 2, mid = (Z0 + Z1) / 2, kerb = 1.22, k = w.state === 1 ? 1 - w.t / COMING : w.state === 3 ? 1 - w.t / CROSSING : w.state === 4 ? 1 - w.t / LEAVING : 0;
  const s = w.state === 1 ? mid - 1.5 * (1 - k) : w.state === 4 ? mid + 1.5 * k : mid, side = w.side * (w.state === 3 ? kerb - 2 * kerb * k : w.state === 4 ? -kerb : kerb), p = onLane(t, l, s, side); return { x: p.x, y: p.y, k };
}

/** One waggon of the train, `y` its near end on the map; the engine is red. */
const WAGGON = 2.7;
function waggon(c: C, x: number, y: number, engine: boolean, south: boolean) {
  const w = 0.56, high = 1.15, foot = y * TILT, top = foot - high * UP, far = top - WAGGON * TILT, f = engine ? '#d8453c' : '#3f7fd6';
  c.fillStyle = 'rgba(20,25,35,.3)'; c.fillRect(x - w, foot - WAGGON * TILT, w * 2 + 0.3, WAGGON * TILT + 0.05);
  rect(c, x - w, top, w * 2, high * UP - 0.08, 0.06, f, 0.08); c.fillStyle = '#22262e'; c.fillRect(x - w + 0.04, foot - 0.17, w * 2 - 0.08, 0.13);
  rect(c, x - w + 0.12, top + 0.12, w * 2 - 0.24, 0.27, 0.05, '#bfe4fb', 0.05); if (engine && south) for (const o of [-0.34, 0.34]) dot(c, x + o, foot - 0.28, 0.08, '#fff6c9', 0.03);
  rect(c, x - w, far, w * 2, WAGGON * TILT, 0.12, engine ? '#e8655b' : '#6ba1ea', 0.08); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x - w + 0.14, far + 0.14, 0.14, WAGGON * TILT - 0.28); for (const k of [0.25, 0.6]) rect(c, x - 0.16, far + WAGGON * TILT * k, 0.4, 0.24, 0.05, 'rgba(38,49,63,.35)');
}
/** The bar before the rails for one lane: `down` 1 lies across the lane, 0 is swung to the edge of the road (one that stands up would look closed from here). */
function bar(c: C, x: number, y: number, side: number, down: number) {
  const a = ((1 - down) * Math.PI) / 2, n = 5, len = 1.22, foot = y + side * 1.3; rect(c, x - 0.1, foot * TILT - 0.32, 0.2, 0.34, 0.05, '#59616f', 0.05);
  const at = (k: number) => [x - side * len * k * Math.sin(a), (foot - side * len * k * Math.cos(a)) * TILT - 0.24];
  c.lineCap = 'butt'; c.strokeStyle = INK; c.lineWidth = 0.2; let [p, q] = at(0), [u, v] = at(1.03); c.beginPath(); c.moveTo(p, q); c.lineTo(u, v); c.stroke();
  for (let i = 0; i < n; i++) { [p, q] = at(i / n); [u, v] = at((i + 1) / n); c.strokeStyle = i % 2 ? '#fff' : RED; c.lineWidth = 0.13; c.beginPath(); c.moveTo(p, q); c.lineTo(u, v); c.stroke(); }
}

const sideOf = (t: Town, from: number, to: number) => { const k = turned(laneDir(t, to), -laneDir(t, from)); return k === 1 ? 1 : k === 3 ? -1 : 0; };

export class PizzaView {
  private base: HTMLCanvasElement | null = null; private made = ''; private of: Town | null = null; private signs: Stand[] = [];
  private k = 1; private wide = 0; private high = 0; private x = 0; private y = 0; private down = 0; private last = 0;
  /** `dots`: how many pixels of the canvas make one of the page. */
  draw(c: C, g: Game, time: number, show: { way: boolean; sign?: SignId; dots: number }) {
    const cv = c.canvas, t = g.town, W = cv.width, H = cv.height, key = `${W}x${H}`, mapW = (t.cols - 1) * L + 2 * SIDE, mapH = (t.rows - 1) * L * TILT + BACK + FRONT, fresh = this.of !== t || this.made !== key;
    if (fresh) {
      this.of = t; this.made = key; this.k = Math.max(Math.min(W / mapW, H / mapH), LEAST * show.dots);
      this.wide = Math.max(W, Math.ceil(mapW * this.k)); this.high = Math.max(H, Math.ceil(mapH * this.k));
      const b = this.base ??= document.createElement('canvas'), k = this.k; b.width = this.wide; b.height = this.high; const bc = b.getContext('2d')!, ox = (this.wide - (t.cols - 1) * L * k) / 2, oy = (this.high - mapH * k) / 2 + BACK * k;
      bc.setTransform(k, 0, 0, k * TILT, ox, oy); ground(bc, t, -ox / k, -oy / k / TILT, (this.wide - ox) / k, (this.high - oy) / k / TILT);
      this.signs = signPlaces(t) ?? []; bc.setTransform(k, 0, 0, k, ox, oy); standing(bc, t, this.signs);
    }
    const k = this.k, ox = (this.wide - (t.cols - 1) * L * k) / 2, oy = (this.high - mapH * k) / 2 + BACK * k, me = g.me, over = g.phase === 'over', goal = goalOf(g), way = over ? [] : routeOf(g);
    // The picture follows the car and looks a little ahead of it, but never past the edge of the town.
    const car = carAt(t, me, CAR / 2), nose = carAt(t, me, 0), see = 3.4 * 2 / CAR, dt = Math.min(0.1, Math.max(0, time - this.last)); this.last = time;
    const to = (at: number, room: number, all: number) => Math.min(Math.max(0, at - room / 2), all - room), tx = to(ox + (car.x + (nose.x - car.x) * see) * k, W, this.wide), ty = to(oy + (car.y + (nose.y - car.y) * see) * TILT * k, H, this.high), by = fresh ? 1 : 1 - Math.exp(-dt * 2.6);
    this.x += (tx - this.x) * by; this.y += (ty - this.y) * by; const cx = Math.round(this.x), cy = Math.round(this.y);
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.base!, -cx, -cy);
    const flat = () => c.setTransform(k, 0, 0, k * TILT, ox - cx, oy - cy), up = () => c.setTransform(k, 0, 0, k, ox - cx, oy - cy);
    flat();
    if (!over) for (const l of [goal.road * 2, goal.road * 2 + 1]) if (open(t, l)) {
      const p = onLane(t, l, DOOR - CAR / 2); c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.strokeStyle = '#ffe14d'; c.lineWidth = 0.1; c.setLineDash([0.24, 0.16]); c.fillStyle = 'rgba(255,225,77,.28)'; c.beginPath(); c.roundRect(-0.43, -0.85, 0.86, 1.7, 0.15); c.fill(); c.stroke(); c.restore();
    }
    if (show.way && !over) this.dots(c, g, way, time);
    up();
    // What moves, the far things first.
    const things: { y: number; draw: () => void }[] = [], turn = choose(g);
    for (const w of g.walkers) if (w.state) things.push({ y: walkerAt(t, w).y, draw: () => person(c, t, w, time) });
    const near = (m: Car) => { const p = carAt(t, m, CAR / 2), x = ox - cx + p.x * k, y = oy - cy + p.y * TILT * k, e = k * 1.6; return x > -e && x < W + e && y > -e && y < H + e; };
    for (const m of g.cars) if (near(m)) things.push({ y: carAt(t, m, CAR / 2).y, draw: () => auto(c, t, m, PAINT[(m.id - 1) % PAINT.length], false, this.blink(g, m, m.next, 0.8), time) });
    things.push({ y: car.y, draw: () => auto(c, t, me, '#e5373f', true, this.blink(g, me, turn, 0.4), time) });
    const railX = (t.rail + 0.5) * L, train = g.train;
    if (train) {
      this.down += ((barred(g) && !(train.state === 1 && train.t > WARN - 0.5) ? 1 : 0) - this.down) * Math.min(1, dt * 3.5);
      t.roads.forEach((r) => { if (r.rail) { const y = nodeY(t, r.a); for (const s of [1, -1]) things.push({ y: y + s * (s > 0 ? 1.3 : 0.2), draw: () => bar(c, railX - s * 0.72, y, s, this.down) }); } });
      if (train.state === 2) for (let i = 0; i < 3; i++) { const near = train.way > 0 ? train.y - i * (TRAIN / 3) : train.y + i * (TRAIN / 3) + WAGGON; things.push({ y: near, draw: () => waggon(c, railX, near, i === 0, train.way > 0) }); }
    }
    things.sort((a, b) => a.y - b.y).forEach((x) => x.draw());
    for (const s of this.signs) {
      const y = s.y * TILT; if (s.id === 'light') trafficLight(c, s.x, y - SIGN_HIGH + 0.66, 0.62, lightOf(g, laneTo(t, s.lane), s.d).is);
      // Two red lamps under the cross blink while the train is coming.
      if (s.id === 'rail') for (const m of [0, 1]) { const lit = barred(g) && time % 0.8 < 0.4 === !m; if (lit) dot(c, s.x - 0.2 + m * 0.4, y - 0.22, 0.28, 'rgba(255,60,48,.35)'); dot(c, s.x - 0.2 + m * 0.4, y - 0.22, 0.14, lit ? '#ff3b30' : '#5a1d1b', 0.05); }
    }
    // The sign that counts for the player next has a ring around it.
    const lane = me.box ? me.next : me.lane, mark = this.signs.find((s) => s.id === show.sign && (s.id === 'noentry' || s.id === 'closed' ? s.lane === turn : s.lane === lane));
    if (mark && !over) { c.strokeStyle = '#ffe14d'; c.lineWidth = 0.14; c.beginPath(); c.arc(mark.x, mark.y * TILT - HIGH, SIGN + 0.18 + Math.sin(time * 5) * 0.05, 0, PI2); c.stroke(); }
    const middle = (i: number) => { const h = t.houses[i]; return [h.x * L + L / 2, (h.y * L + L / 2 + HOUSE.front) * TILT - 1.35]; };
    t.homes.forEach((h, i) => { if (i < g.home) { const [x, y] = middle(h); dot(c, x, y, 0.5, '#2fa35a', 0.08); c.strokeStyle = '#fff'; c.lineWidth = 0.15; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - 0.22, y + 0.02); c.lineTo(x - 0.05, y + 0.2); c.lineTo(x + 0.25, y - 0.17); c.stroke(); } });
    if (!over) { const [x, y] = middle(t.homes[g.home]); this.pin(c, x, y, time); this.arrow(c, ox + x * k - cx, oy + (y - 0.7) * k - cy, W, H, time); }
  }
  private blink(g: Game, m: Car, next: number, from: number) {
    const t = g.town; if (next < 0 || degree(t, laneTo(t, m.lane)) < 3) return 0;
    // Round a roundabout one shows only the way out: to the right, shortly before it.
    if (t.round[laneTo(t, m.lane)]) return m.box && m.s > overLen(t, m.lane, next) - 1.9 ? 1 : 0;
    return m.box || m.s > from ? sideOf(t, m.lane, next) : 0;
  }
  private pin(c: C, x: number, y: number, time: number) {
    const u = y - 0.72 - Math.abs(Math.sin(time * 3)) * 0.18; shade(c, x, y + 0.12, 0.22, 0.08);
    c.beginPath(); c.moveTo(x, u + 0.84); c.quadraticCurveTo(x - 0.17, u + 0.6, x - 0.5, u + 0.34); c.arc(x, u, 0.61, Math.PI * 0.81, Math.PI * 0.19); c.quadraticCurveTo(x + 0.17, u + 0.6, x, u + 0.84); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.09; c.stroke(); pizza(c, x, u, 0.43);
  }
  /** The house is outside the picture: a pizza at the edge with an arrow to it. */
  private arrow(c: C, x: number, y: number, W: number, H: number, time: number) {
    const r = this.k * 0.72, e = r * 1.55; if (x > r && x < W - r && y > r && y < H - r) return;
    const px = Math.min(W - e, Math.max(e, x)), py = Math.min(H - e, Math.max(e, y)), a = Math.atan2(y - py, x - px); c.setTransform(1, 0, 0, 1, px, py); c.scale(r, r); c.save(); c.rotate(a); const o = 0.08 * Math.sin(time * 5); shape(c, [0.86, -0.52, 1.42 + o, 0, 0.86, 0.52], '#ffe14d', 0.11); c.restore(); dot(c, 0, 0, 0.9, '#fff', 0.12); pizza(c, 0, 0, 0.68);
  }
  /** Yellow dots along the allowed way to the house. */
  private dots(c: C, g: Game, way: number[], time: number) {
    const t = g.town, m = g.me, list: { at: (s: number) => { x: number; y: number }; from: number; to: number }[] = [];
    const over = (a: number, b: number, from: number) => list.push({ from, to: overLen(t, a, b), at: (s) => { const n = laneTo(t, a), p = onTurn(laneDir(t, a), laneDir(t, b), s, t.round[n]); return { x: p.x + nodeX(t, n), y: p.y + nodeY(t, n) }; } });
    if (m.box) over(m.lane, m.next, m.s);
    way.forEach((l, i) => { const last = i === way.length - 1; list.push({ from: !m.box && !i ? m.s : 0, to: last ? DOOR - CAR / 2 : LEN, at: (s) => onLane(t, l, s) }); if (!last) over(l, way[i + 1], 0); });
    let d = 0.7 - ((time * 0.9) % 0.7) + 0.2; c.fillStyle = '#ffe14d'; c.strokeStyle = 'rgba(38,49,63,.7)'; c.lineWidth = 0.05;
    for (const p of list) { let s = p.from + d; for (; s < p.to; s += 0.7) { const q = p.at(s); c.beginPath(); c.arc(q.x, q.y, 0.12, 0, PI2); c.fill(); c.stroke(); } d = s - p.to; }
  }
}

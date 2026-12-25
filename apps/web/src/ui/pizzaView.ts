// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { COMING, CROSSING, CAR, DOOR, DX, DY, J, L, LEAVING, LEN, LINE, SIGN_BEFORE, SIGN_END, SIGN_START, WIDE, Z0, Z1, carAt, choose, degree, goalOf, laneDir, laneTo, lightOf, nodeX, nodeY, onLane, onTurn, open, routeOf, turnLen, turned, type Car, type Dir, type Game, type SignId, type Town, type Walker } from '../lib/games/pizza';
import { drawSign, trafficLight } from './roadSigns';

/** The picture of Pizza Driver: the town once on a canvas of its own, and everything that moves on top of it. */
type C = CanvasRenderingContext2D;
/** Free land around the outer roads, and how large the signs stand on the map. */
const M = 2.75, SIGN = 0.68, OFF = 1.95, PI2 = Math.PI * 2;
const INK = '#26313f', GRASS = '#93cf63', PAVE = '#e4ddcf', ROAD = '#5b6372', WHITE = '#fdfdfb';
const ROOFS = ['#e0704a', '#4f8fd6', '#8a6bd1', '#3fa58c', '#d3576f', '#c98a35', '#5877b8'];
const PAINT = ['#ffd23c', '#4aa3f0', '#58c26b', '#b679e0', '#ff9340', '#7fd6d0', '#f0f2f5'];
const SHIRTS = ['#e5484d', '#3f7fe0', '#f2a71b', '#37a36b'], HAIR = ['#4a2f1c', '#d9a441', '#22242b', '#a5512a'];

export const widthOf = (t: Town) => (t.cols - 1) * L + 2 * M, heightOf = (t: Town) => (t.rows - 1) * L + 2 * M;
const rect = (c: C, x: number, y: number, w: number, h: number, r: number, f: string, line = 0) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); } };
const dot = (c: C, x: number, y: number, r: number, f: string, line = 0) => { c.beginPath(); c.arc(x, y, r, 0, PI2); c.fillStyle = f; c.fill(); if (line) { c.strokeStyle = INK; c.lineWidth = line; c.stroke(); } };

interface Stand { id: SignId; x: number; y: number; d: Dir; ways?: Dir[]; r: number; lane: number }
/** Every sign that stands in the town; traffic lights too, although those are drawn anew all the time. */
function standing(t: Town): Stand[] {
  const out: Stand[] = [];
  const put = (id: SignId, lane: number, s: number, side: number, r = SIGN, ways?: Dir[]) => { const p = onLane(t, lane, s, side); out.push({ id, x: p.x, y: p.y, d: laneDir(t, lane), r, lane, ways }); };
  for (let l = 0; l < t.roads.length * 2; l++) {
    const r = t.roads[l >> 1], d = laneDir(t, l);
    // A one-way road is one lane wide; its signs stand on the wide pavement beside it.
    if (!open(t, l)) { put('noentry', l, 0.62, 0.62, 0.6); continue; }
    const n = laneTo(t, l), c = t.control[n][d];
    if (r.way) put('oneway', l, 1.05, -0.62, 0.6);
    if (r.slow) { put('slow', l, SIGN_START, OFF); put('slowend', l, SIGN_BEFORE, OFF); }
    if (r.zebra) put('zebra', l, Z0 - 0.35, OFF, 0.62);
    if (t.only[n][d]) put('only', l, SIGN_BEFORE - 0.05, OFF, SIGN, t.only[n][d]);
    if (c !== 'none') put(c, l, SIGN_END, OFF);
  }
  return out;
}

function tree(c: C, x: number, y: number, r: number, k: number) {
  c.fillStyle = 'rgba(30,60,30,.18)'; c.beginPath(); c.arc(x + 0.1, y + 0.14, r, 0, PI2); c.fill();
  const f = ['#4fa04a', '#5cb053', '#3f8f57'][k % 3];
  c.beginPath(); for (let i = 0; i < 7; i++) { const a = (i / 7) * PI2 + k; c.moveTo(x + Math.cos(a) * r * 0.55 + r * 0.5, y + Math.sin(a) * r * 0.55); c.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, 0, PI2); } c.strokeStyle = INK; c.lineWidth = 0.13; c.stroke(); c.fillStyle = f; c.fill(); c.beginPath(); c.arc(x, y, r * 0.6, 0, PI2); c.fill();
  c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.4, 0, PI2); c.fill();
}
/** A round pizza from above. */
export function pizza(c: C, x: number, y: number, r: number) {
  dot(c, x, y, r, '#d9973f', r * 0.12); dot(c, x, y, r * 0.8, '#ffd766');
  for (const [a, k] of [[0.3, 0.45], [1.7, 0.5], [2.9, 0.42], [4.1, 0.5], [5.3, 0.45]]) dot(c, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, r * 0.17, '#d23c30');
  c.fillStyle = '#3f9a4a'; for (const a of [1, 2.4, 3.6, 4.8, 6]) c.fillRect(x + Math.cos(a) * r * 0.25 - r * 0.05, y + Math.sin(a) * r * 0.25 - r * 0.05, r * 0.12, r * 0.12);
}
/** A house from above: a roof with four sides, the light from the top left; the path to its door. */
function house(c: C, x: number, y: number, side: Dir, colour: string, shop: boolean) {
  const h = 1.3, dx = DX[side], dy = DY[side];
  c.fillStyle = PAVE; c.fillRect(x + dx * 1.9 - (dx ? 1 : 0.4), y + dy * 1.9 - (dy ? 1 : 0.4), dx ? 2 : 0.8, dy ? 2 : 0.8);
  c.fillStyle = 'rgba(30,60,30,.2)'; c.fillRect(x - h + 0.14, y - h + 0.2, h * 2, h * 2);
  rect(c, x - h, y - h, h * 2, h * 2, 0.12, colour, 0.12);
  const tri = (a: number[], f: string) => { c.beginPath(); for (let i = 0; i < a.length; i += 2) c.lineTo(x + a[i], y + a[i + 1]); c.closePath(); c.fillStyle = f; c.fill(); };
  const e = h - 0.06, k = 0.34; tri([-e, -e, e, -e, k, 0, -k, 0], 'rgba(255,255,255,.26)'); tri([-e, -e, -k, 0, -e, e], 'rgba(255,255,255,.1)'); tri([e, -e, k, 0, e, e], 'rgba(0,0,0,.12)'); tri([-e, e, -k, 0, k, 0, e, e], 'rgba(0,0,0,.2)');
  c.strokeStyle = 'rgba(38,49,63,.55)'; c.lineWidth = 0.06; c.beginPath(); c.moveTo(x - k, y); c.lineTo(x + k, y); c.stroke();
  if (!shop) { rect(c, x + 0.5, y - 0.86, 0.36, 0.36, 0.05, '#b9a493', 0.07); return; }
  // The pizzeria: a striped awning over the door and its sign on the roof.
  const r = turned(side, 1); for (let i = -4; i < 4; i++) { c.fillStyle = i % 2 ? '#fff' : '#d9363e'; const a = i * 0.325, ax = x + dx * (h + 0.02) + DX[r] * a, ay = y + dy * (h + 0.02) + DY[r] * a, w = DX[r] * 0.325 || dx * 0.42, v = DY[r] * 0.325 || dy * 0.42; c.fillRect(ax, ay, w, v); }
  dot(c, x, y, 0.98, '#fff', 0.1); pizza(c, x, y, 0.8);
}

/** The town: grass, roads, lines, houses, trees and signs. */
function town(c: C, t: Town, x0: number, y0: number, x1: number, y1: number) {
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
  // Lines on the road.
  const along = (l: number, s: number, side: number, len: number, wide: number) => { const d = laneDir(t, l), n = t.roads[l >> 1], base = l & 1 ? n.b : n.a; box(d, J + s, J + s + len, side - wide / 2, side + wide / 2, base); };
  t.roads.forEach((r, i) => {
    c.fillStyle = WHITE;
    if (!r.way) for (let s = 0.25; s < LEN - 0.3; s += 0.7) if (!r.zebra || s + 0.4 < Z0 - 0.1 || s > Z1 + 0.05) along(i * 2, s, 0, 0.36, 0.07);
    if (r.zebra) for (let k = -0.86; k < 1; k += 0.43) along(i * 2, Z0, k, Z1 - Z0, 0.24);
    for (const l of [i * 2, i * 2 + 1]) {
      if (!open(t, l)) continue;
      const n = laneTo(t, l), k = t.control[n][laneDir(t, l)];
      c.fillStyle = WHITE;
      if (k === 'stop' || k === 'light') along(l, LINE + 0.02, 0.5, 0.2, 0.9);
      if (k === 'yield') for (const o of [0.16, 0.5, 0.84]) along(l, LINE + 0.04, o, 0.16, 0.2);
      if (r.way) { const p = onLane(t, l, LEN * 0.62), a = p.a; c.save(); c.translate(p.x, p.y); c.rotate(a); c.beginPath(); for (const [x, y] of [[0, -0.6], [0.22, -0.15], [0.07, -0.15], [0.07, 0.6], [-0.07, 0.6], [-0.07, -0.15], [-0.22, -0.15]]) c.lineTo(x, y); c.closePath(); c.fill(); c.restore(); }
    }
  });
  // Houses, trees where there is room for them, and the signs last, so that nothing ever covers one.
  const signs = standing(t), spots: [number, number][] = [];
  t.houses.forEach((h, i) => house(c, h.x * L + L / 2, h.y * L + L / 2, h.side, i === t.shop ? '#e9dcc3' : ROOFS[i % ROOFS.length], i === t.shop));
  for (let y = 0; y < t.rows - 1; y++) for (let x = 0; x < t.cols - 1; x++) for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, -2], [0, 2], [-2, 0], [2, 0], [-1, -2], [1, 2], [2, -1], [-2, 1]]) spots.push([x * L + L / 2 + a, y * L + L / 2 + b]);
  const W = (t.cols - 1) * L, H = (t.rows - 1) * L; for (let k = 1; k < W + 1; k += 1.7) spots.push([k, -2.15], [k + 0.6, H + 2.15]); for (let k = 0.4; k < H + 1; k += 1.7) spots.push([-2.15, k], [W + 2.15, k + 0.7]);
  const put: number[][] = [];
  spots.forEach(([x, y], i) => {
    const r = 0.42 + ((i * 7) % 5) * 0.05; if ((i * 11) % 4 === 0) return;
    if (signs.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + r + 0.12) || put.some((p) => Math.hypot(p[0] - x, p[1] - y) < p[2] + r + 0.05)) return;
    if (t.houses.some((h) => { const hx = h.x * L + L / 2 + DX[h.side] * 2, hy = h.y * L + L / 2 + DY[h.side] * 2; return Math.abs(hx - x) < 0.95 && Math.abs(hy - y) < 0.95; })) return;
    put.push([x, y, r]); tree(c, x, y, r, i);
  });
  for (const s of signs) if (s.id !== 'light') { if (!['major', 'oneway', 'zebra', 'yield', 'next'].includes(s.id)) dot(c, s.x + 0.06, s.y + 0.1, s.r * 0.96, 'rgba(30,50,30,.22)'); drawSign(c, s.id, s.x, s.y, s.r, s.d, s.ways); }
  return signs;
}

function auto(c: C, t: Town, m: Car, colour: string, mine: boolean, blink: number, time: number) {
  const f = carAt(t, m, 0.2), b = carAt(t, m, CAR - 0.2), a = Math.atan2(f.y - b.y, f.x - b.x) + Math.PI / 2, h = CAR / 2, w = WIDE / 2;
  c.save(); c.translate((f.x + b.x) / 2, (f.y + b.y) / 2); c.rotate(a);
  c.fillStyle = 'rgba(20,25,35,.28)'; c.beginPath(); c.roundRect(-w + 0.05, -h + 0.07, WIDE, CAR, 0.2); c.fill();
  c.fillStyle = '#23272f'; for (const x of [-w - 0.03, w - 0.09]) for (const y of [-h + 0.2, h - 0.42]) c.fillRect(x, y, 0.12, 0.24);
  rect(c, -w, -h, WIDE, CAR, 0.2, colour, 0.075);
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.roundRect(-w + 0.09, -h + 0.07, WIDE - 0.18, 0.12, 0.05); c.fill();
  rect(c, -w + 0.09, -h + 0.3, WIDE - 0.18, 0.2, 0.06, '#bfe4fb', 0.04); rect(c, -w + 0.11, h - 0.26, WIDE - 0.22, 0.13, 0.04, '#bfe4fb', 0.04);
  c.fillStyle = '#fff6c9'; c.fillRect(-w + 0.06, -h - 0.02, 0.14, 0.07); c.fillRect(w - 0.2, -h - 0.02, 0.14, 0.07);
  c.fillStyle = m.v < 0.1 ? '#ff3b30' : '#a02623'; c.fillRect(-w + 0.06, h - 0.05, 0.15, 0.07); c.fillRect(w - 0.21, h - 0.05, 0.15, 0.07);
  if (mine) { rect(c, -0.27, -0.13, 0.54, 0.52, 0.05, '#fff', 0.05); pizza(c, 0, 0.13, 0.2); }
  // The indicator says where a car is going to turn.
  if (blink && time % 0.7 < 0.4) { const x = blink === 1 ? w : -w; for (const y of [-h + 0.12, h - 0.12]) { dot(c, x, y, 0.13, '#ff9a1f'); dot(c, x, y, 0.22, 'rgba(255,160,40,.35)'); } }
  c.restore();
}

function person(c: C, t: Town, w: Walker, time: number) {
  if (!w.state) return;
  const l = w.road * 2, mid = (Z0 + Z1) / 2, kerb = 1.22, k = w.state === 1 ? 1 - w.t / COMING : w.state === 3 ? 1 - w.t / CROSSING : w.state === 4 ? 1 - w.t / LEAVING : 0;
  const s = w.state === 1 ? mid - 1.5 * (1 - k) : w.state === 4 ? mid + 1.5 * k : mid, side = w.side * (w.state === 3 ? kerb - 2 * kerb * k : w.state === 4 ? -kerb : kerb), p = onLane(t, l, s, side), d = laneDir(t, l);
  const face = w.state === 1 || w.state === 4 ? d : turned(d, w.side > 0 ? -1 : 1), walk = w.state === 2 ? 0 : Math.sin(time * 9) * 0.13;
  c.save(); c.globalAlpha = w.state === 1 ? Math.min(1, k * 4) : w.state === 4 ? Math.min(1, (1 - k) * 4) : 1; c.translate(p.x, p.y); c.rotate((face * Math.PI) / 2);
  c.fillStyle = 'rgba(20,25,35,.25)'; c.beginPath(); c.ellipse(0.05, 0.07, 0.33, 0.2, 0, 0, PI2); c.fill();
  c.fillStyle = '#2b3550'; for (const m of [-1, 1]) { c.beginPath(); c.ellipse(0.11 * m, -walk * m, 0.09, 0.16, 0, 0, PI2); c.fill(); }
  c.beginPath(); c.ellipse(0, 0, 0.32, 0.17, 0, 0, PI2); c.fillStyle = SHIRTS[w.look]; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.05; c.stroke();
  dot(c, 0, -0.02, 0.17, HAIR[w.look], 0.05); c.restore();
}

const sideOf = (t: Town, from: number, to: number) => { const k = turned(laneDir(t, to), -laneDir(t, from)); return k === 1 ? 1 : k === 3 ? -1 : 0; };

export class PizzaView {
  private base: HTMLCanvasElement | null = null; private made = ''; private of: Town | null = null; private signs: Stand[] = [];
  private k = 1; private x = 0; private y = 0;
  draw(c: C, g: Game, time: number, show: { way: boolean; sign?: SignId }) {
    const cv = c.canvas, t = g.town, W = cv.width, H = cv.height, key = `${W}x${H}`;
    if (this.of !== t || this.made !== key) {
      this.of = t; this.made = key; this.k = Math.min(W / widthOf(t), H / heightOf(t));
      this.x = (W - (t.cols - 1) * L * this.k) / 2; this.y = (H - (t.rows - 1) * L * this.k) / 2;
      const b = this.base ??= document.createElement('canvas'); b.width = W; b.height = H; const bc = b.getContext('2d')!;
      bc.setTransform(this.k, 0, 0, this.k, this.x, this.y); this.signs = town(bc, t, -this.x / this.k, -this.y / this.k, (W - this.x) / this.k, (H - this.y) / this.k);
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.base!, 0, 0); c.setTransform(this.k, 0, 0, this.k, this.x, this.y);
    const over = g.phase === 'over', goal = goalOf(g), way = over ? [] : routeOf(g);
    if (!over) for (const l of [goal.road * 2, goal.road * 2 + 1]) if (open(t, l)) {
      const p = onLane(t, l, DOOR - CAR / 2); c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.strokeStyle = '#ffe14d'; c.lineWidth = 0.1; c.setLineDash([0.24, 0.16]); c.fillStyle = 'rgba(255,225,77,.28)'; c.beginPath(); c.roundRect(-0.43, -0.85, 0.86, 1.7, 0.15); c.fill(); c.stroke(); c.restore();
    }
    if (show.way && !over) this.dots(c, g, way, time);
    for (const w of g.walkers) person(c, t, w, time);
    for (const m of g.cars) auto(c, t, m, PAINT[(m.id - 1) % PAINT.length], false, m.next >= 0 && degree(t, laneTo(t, m.lane)) > 2 && (m.box || m.s > 0.8) ? sideOf(t, m.lane, m.next) : 0, time);
    const me = g.me, to = choose(g); auto(c, t, me, '#e5373f', true, to >= 0 && degree(t, laneTo(t, me.lane)) > 2 && (me.box || me.s > 0.4) ? sideOf(t, me.lane, to) : 0, time);
    for (const s of this.signs) if (s.id === 'light') trafficLight(c, s.x, s.y, 0.72, lightOf(g, laneTo(t, s.lane), s.d).is);
    // The sign that counts for the player next has a ring around it.
    const lane = me.box ? me.next : me.lane, mark = this.signs.find((s) => s.id === show.sign && (s.id === 'noentry' ? s.lane === to : s.lane === lane));
    if (mark && !over) { c.strokeStyle = '#ffe14d'; c.lineWidth = 0.15; c.beginPath(); c.arc(mark.x, mark.y, mark.r + 0.22 + Math.sin(time * 5) * 0.05, 0, PI2); c.stroke(); }
    t.homes.forEach((h, i) => { const q = t.houses[h], x = q.x * L + L / 2, y = q.y * L + L / 2; if (i < g.home) { dot(c, x, y, 0.62, '#2fa35a', 0.09); c.strokeStyle = '#fff'; c.lineWidth = 0.17; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - 0.27, y + 0.02); c.lineTo(x - 0.06, y + 0.24); c.lineTo(x + 0.3, y - 0.2); c.stroke(); } });
    if (!over) this.pin(c, goal.x * L + L / 2, goal.y * L + L / 2, time);
  }
  private pin(c: C, x: number, y: number, time: number) {
    const u = y - 0.35 - Math.abs(Math.sin(time * 3)) * 0.35; c.fillStyle = 'rgba(20,25,35,.25)'; c.beginPath(); c.ellipse(x, y + 0.9, 0.34, 0.14, 0, 0, PI2); c.fill();
    c.beginPath(); c.moveTo(x, u + 1.2); c.quadraticCurveTo(x - 0.25, u + 0.85, x - 0.72, u + 0.48); c.arc(x, u, 0.87, Math.PI * 0.81, Math.PI * 0.19); c.quadraticCurveTo(x + 0.25, u + 0.85, x, u + 1.2); c.closePath(); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.11; c.stroke(); pizza(c, x, u, 0.6);
  }
  /** Yellow dots along the allowed way to the house. */
  private dots(c: C, g: Game, way: number[], time: number) {
    const t = g.town, m = g.me, list: { at: (s: number) => { x: number; y: number }; from: number; to: number }[] = [];
    const over = (a: number, b: number, from: number) => list.push({ from, to: turnLen(laneDir(t, a), laneDir(t, b)), at: (s) => { const p = onTurn(laneDir(t, a), laneDir(t, b), s), n = laneTo(t, a); return { x: p.x + nodeX(t, n), y: p.y + nodeY(t, n) }; } });
    if (m.box) over(m.lane, m.next, m.s);
    way.forEach((l, i) => { const last = i === way.length - 1; list.push({ from: !m.box && !i ? m.s : 0, to: last ? DOOR - CAR / 2 : LEN, at: (s) => onLane(t, l, s) }); if (!last) over(l, way[i + 1], 0); });
    let d = 0.7 - ((time * 0.9) % 0.7) + 0.2; c.fillStyle = '#ffe14d'; c.strokeStyle = 'rgba(38,49,63,.7)'; c.lineWidth = 0.05;
    for (const p of list) { let s = p.from + d; for (; s < p.to; s += 0.7) { const q = p.at(s); c.beginPath(); c.arc(q.x, q.y, 0.12, 0, PI2); c.fill(); c.stroke(); } d = s - p.to; }
  }
}

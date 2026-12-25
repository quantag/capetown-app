// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The picture of Trains: a green land seen from above, with towns, woods, table mountains, a river, the rails and the
 * trains. All of it is our own drawing, in the cartoon style of the other games and with the same colours in every
 * skin. On a tall field (a phone) the land is drawn mirrored over its diagonal: the first town stays in the top left
 * corner and the second one in the bottom right, but the land is 7 squares wide and 10 high. Everything here is
 * counted in squares; `turned` says whether the land lies that way.
 */
import { darker, lighter } from './paint';
import { DX, DY, ENGINE, CAR, H, ROCK, SWITCH, W, WATER, WOOD, along, at, lengthOf, nextFrom, openTown, segLen, waysOf, type Crash, type Game, type Train } from '../lib/games/trains';

type C = CanvasRenderingContext2D;
const INK = '#26313f';
/** Every town has its colour and its sign, and a train carries both of the town it is going to. */
export const TOWNS = [
  { name: 'Red', colour: '#e5484d', sign: 'ball' }, { name: 'Blue', colour: '#2f7de1', sign: 'square' }, { name: 'Yellow', colour: '#f2b21b', sign: 'star' },
  { name: 'Green', colour: '#1f9d6b', sign: 'triangle' }, { name: 'Purple', colour: '#8e5bd6', sign: 'diamond' }, { name: 'Orange', colour: '#ee7a2b', sign: 'cross' },
] as const;
/** A side as it is seen: turned land swaps north with west and east with south. */
export const seen = (side: number, turned: boolean) => (turned ? 3 - side : side);

function sign(c: C, kind: string, x: number, y: number, r: number) {
  c.beginPath();
  if (kind === 'ball') c.arc(x, y, r * 0.9, 0, Math.PI * 2);
  else if (kind === 'square') c.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  else if (kind === 'triangle') { c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.8); c.lineTo(x - r, y + r * 0.8); c.closePath(); }
  else if (kind === 'diamond') { c.moveTo(x, y - r * 1.1); c.lineTo(x + r * 0.9, y); c.lineTo(x, y + r * 1.1); c.lineTo(x - r * 0.9, y); c.closePath(); }
  else if (kind === 'cross') { const a = r * 0.36; c.rect(x - a, y - r, a * 2, r * 2); c.rect(x - r, y - a, r * 2, a * 2); }
  else { for (let i = 0; i < 10; i++) { const q = i % 2 ? r * 0.48 : r * 1.12, w = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(w) * q, y + Math.sin(w) * q); } c.closePath(); }
  c.fill();
}
/** The middle line of a way over the square with its corner at (x, y), between two seen sides. */
function line(c: C, x: number, y: number, a: number, b: number, off = 0) {
  const cx = x + 0.5, cy = y + 0.5;
  if ((a + b) % 2 === 0) { const nx = DY[a] * off, ny = DX[a] * off; c.moveTo(cx + DX[a] / 2 + nx, cy + DY[a] / 2 + ny); c.lineTo(cx + DX[b] / 2 + nx, cy + DY[b] / 2 + ny); return; }
  const kx = cx + (DX[a] + DX[b]) / 2, ky = cy + (DY[a] + DY[b]) / 2, r = 0.5 + off, w0 = Math.atan2(-DY[b], -DX[b]), w1 = Math.atan2(-DY[a], -DX[a]);
  let d = w1 - w0; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  c.moveTo(kx + Math.cos(w0) * r, ky + Math.sin(w0) * r); c.arc(kx, ky, r, w0, w0 + d, d < 0);
}
/** One way of rails: the bed, the sleepers, two rails. `layer` 0 is the bed, 1 what lies on it. */
function rails(c: C, x: number, y: number, a: number, b: number, layer: number) {
  c.lineCap = 'butt';
  if (layer === 0) {
    c.strokeStyle = '#8c7a5e'; c.lineWidth = 0.52; c.beginPath(); line(c, x, y, a, b); c.stroke();
    c.strokeStyle = '#d9c49a'; c.lineWidth = 0.46; c.beginPath(); line(c, x, y, a, b); c.stroke();
    return;
  }
  const len = (a + b) % 2 === 0 ? 1 : Math.PI / 4, n = len === 1 ? 5 : 4;
  c.strokeStyle = '#7a4d2c'; c.lineWidth = 0.38; c.setLineDash([len / n * 0.46, len / n * 0.54]); c.lineDashOffset = -len / n * 0.27; c.beginPath(); line(c, x, y, a, b); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0;
  for (const [w, colour] of [[0.085, INK], [0.042, '#dfe8f0']] as const) { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); line(c, x, y, a, b, 0.125); line(c, x, y, a, b, -0.125); c.stroke(); }
}
/** A whole piece on its square. */
export function piece(c: C, x: number, y: number, code: number, turned: boolean, bridge = false) {
  const ways = waysOf(code).map(([a, b]) => [seen(a, turned), seen(b, turned)] as const); if (!ways.length) return;
  if (bridge) {
    const [a, b] = ways[0], hor = a % 2 === 1; void b;
    c.save(); c.translate(x + 0.5, y + 0.5); if (!hor) c.rotate(Math.PI / 2);
    c.fillStyle = 'rgba(16,52,84,.35)'; c.fillRect(-0.5, 0.2, 1, 0.22);
    c.fillStyle = '#a86a3a'; c.fillRect(-0.52, -0.32, 1.04, 0.64); c.strokeStyle = '#7c4a24'; c.lineWidth = 0.025; c.beginPath(); for (let i = -4; i <= 4; i++) { c.moveTo(i * 0.115, -0.32); c.lineTo(i * 0.115, 0.32); } c.stroke();
    for (const s of [-1, 1]) { c.fillStyle = INK; c.fillRect(-0.54, s * 0.33 - 0.055, 1.08, 0.11); c.fillStyle = '#e4574a'; c.fillRect(-0.52, s * 0.33 - 0.03, 1.04, 0.06); }
    c.restore();
  } else for (const [a, b] of ways) rails(c, x, y, a, b, 0);
  if (code >= SWITCH) {
    const [on, off] = ways;
    c.globalAlpha *= 0.42; rails(c, x, y, off[0], off[1], 1); c.globalAlpha /= 0.42;
    rails(c, x, y, on[0], on[1], 1);
  } else for (const [a, b] of ways) rails(c, x, y, a, b, 1);
}
/** The arrow on a switch: from the stem along the way it is set to. */
export function arrow(c: C, x: number, y: number, code: number, turned: boolean, t: number, free: boolean) {
  const [a, b] = waysOf(code)[0].map((s) => seen(s, turned)), s = { x, y, a, b }, pts = Array.from({ length: 9 }, (_, i) => along(s, 0.16 + i * 0.075)), end = pts[8], tip = along(s, 0.95), w = Math.atan2(tip.y - end.y, tip.x - end.x);
  const draw = (grow: number, colour: string) => {
    c.strokeStyle = c.fillStyle = colour; c.lineWidth = 0.13 + grow; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke();
    c.beginPath(); c.moveTo(tip.x, tip.y); c.lineTo(end.x + Math.cos(w + 1.9) * 0.2, end.y + Math.sin(w + 1.9) * 0.2); c.lineTo(end.x + Math.cos(w - 1.9) * 0.2, end.y + Math.sin(w - 1.9) * 0.2); c.closePath(); c.lineWidth = grow; if (grow) c.stroke(); c.fill();
  };
  draw(0.075, INK); draw(0, free ? (t % 1.6 < 0.8 ? '#ffe04a' : '#ffd21f') : '#c9ced6');
}

function tree(c: C, x: number, y: number, s: number, dark: boolean) {
  const g = dark ? '#2e8b57' : '#46a35a';
  c.fillStyle = 'rgba(30,70,40,.28)'; c.beginPath(); c.ellipse(x + s * 0.12, y + s * 0.06, s * 0.42, s * 0.17, 0, 0, Math.PI * 2); c.fill();
  c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = 0.035;
  c.fillStyle = '#8a5a33'; c.beginPath(); c.rect(x - s * 0.07, y - s * 0.25, s * 0.14, s * 0.27); c.fill(); c.stroke();
  if (dark) for (let i = 0; i < 2; i++) { const b = y - s * (0.16 + i * 0.34), w = s * (0.36 - i * 0.08); c.beginPath(); c.moveTo(x, b - s * 0.6); c.lineTo(x + w, b); c.lineTo(x - w, b); c.closePath(); c.fillStyle = i ? lighter(g, 0.12) : g; c.fill(); c.stroke(); }
  else { c.beginPath(); c.arc(x, y - s * 0.55, s * 0.38, 0, Math.PI * 2); c.fillStyle = darker(g, 0.14); c.fill(); c.save(); c.clip(); c.beginPath(); c.arc(x - s * 0.07, y - s * 0.63, s * 0.36, 0, Math.PI * 2); c.fillStyle = g; c.fill(); c.fillStyle = lighter(g, 0.35); c.beginPath(); c.ellipse(x - s * 0.15, y - s * 0.74, s * 0.1, s * 0.06, -0.6, 0, Math.PI * 2); c.fill(); c.restore(); c.beginPath(); c.arc(x, y - s * 0.55, s * 0.38, 0, Math.PI * 2); c.stroke(); }
}
/** A small table mountain. */
function rock(c: C, x: number, y: number, k: number) {
  c.fillStyle = 'rgba(30,70,40,.28)'; c.beginPath(); c.ellipse(x + 0.04, y + 0.32, 0.46, 0.13, 0, 0, Math.PI * 2); c.fill();
  const p = k ? [[-0.44, 0.32], [-0.34, -0.08], [-0.22, -0.28], [0.2, -0.3], [0.3, -0.02], [0.45, 0.32]] : [[-0.45, 0.32], [-0.27, -0.12], [-0.2, -0.32], [0.26, -0.27], [0.36, 0], [0.43, 0.32]];
  const path = () => { c.beginPath(); p.forEach(([a, b], i) => (i ? c.lineTo(x + a, y + b) : c.moveTo(x + a, y + b))); c.closePath(); };
  path(); c.fillStyle = '#93a0b4'; c.fill(); c.save(); c.clip();
  c.fillStyle = '#7586a0'; c.beginPath(); c.moveTo(x + 0.06, y - 0.4); c.lineTo(x + 0.14, y + 0.4); c.lineTo(x + 0.6, y + 0.4); c.lineTo(x + 0.6, y - 0.4); c.closePath(); c.fill();
  c.fillStyle = '#6fbf63'; c.fillRect(x - 0.5, y - 0.35, 1, 0.13); c.restore();
  c.strokeStyle = '#5f6f8a'; c.lineWidth = 0.03; c.beginPath(); c.moveTo(x - 0.16, y - 0.1); c.lineTo(x - 0.2, y + 0.18); c.moveTo(x + 0.02, y - 0.05); c.lineTo(x - 0.02, y + 0.1); c.stroke();
  path(); c.strokeStyle = INK; c.lineWidth = 0.04; c.lineJoin = 'round'; c.stroke();
}
function house(c: C, x: number, y: number, s: number, roof: string) {
  c.strokeStyle = INK; c.lineWidth = 0.032; c.lineJoin = 'round';
  c.fillStyle = '#fff3d9'; c.beginPath(); c.rect(x - s * 0.38, y - s * 0.42, s * 0.76, s * 0.42); c.fill(); c.stroke();
  c.fillStyle = '#5b3a24'; c.fillRect(x - s * 0.26, y - s * 0.26, s * 0.18, s * 0.26); c.fillStyle = '#8fd3ff'; c.fillRect(x + s * 0.06, y - s * 0.3, s * 0.18, s * 0.15);
  c.beginPath(); c.moveTo(x - s * 0.52, y - s * 0.4); c.lineTo(x, y - s * 0.86); c.lineTo(x + s * 0.52, y - s * 0.4); c.closePath(); c.fillStyle = roof; c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(x - s * 0.34, y - s * 0.46); c.lineTo(x - s * 0.02, y - s * 0.75); c.lineTo(x - s * 0.02, y - s * 0.66); c.lineTo(x - s * 0.2, y - s * 0.46); c.closePath(); c.fill();
}

interface Puff { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; colour: string; star?: boolean }
interface Wreck { x: number; y: number; w: number; vx: number; vy: number; spin: number; age: number; engine: boolean; to: number; len: number }
export interface Show { plan?: Map<number, number>; hover?: { x: number; y: number; code: number; ok: boolean }; cursor?: { x: number; y: number }; danger: Set<number> }

export class TrainsView {
  private land?: HTMLCanvasElement; private landKey = ''; private bed?: HTMLCanvasElement; private bedKey = '';
  private puffs: Puff[] = []; private wrecks: Wreck[] = []; private smoke = 0; private shake = 0; t = 0;
  turned = false; private k = 1;

  clear() { this.puffs = []; this.wrecks = []; this.shake = 0; }
  /** A point of the land as it is seen. */
  private at<T extends { x: number; y: number }>(p: T) { return this.turned ? { x: p.y, y: p.x } : { x: p.x, y: p.y }; }
  /** The square of the land under a point of the canvas, given as shares of its width and height. */
  cell(px: number, py: number) { const a = Math.floor(px * (this.turned ? H : W)), b = Math.floor(py * (this.turned ? W : H)); return this.turned ? { x: b, y: a } : { x: a, y: b }; }
  /** The train under a point of the canvas, if there is one. */
  trainAt(g: Game, px: number, py: number): Train | undefined {
    const x = px * (this.turned ? H : W), y = py * (this.turned ? W : H); let best: Train | undefined, near = 0.42;
    for (const t of g.trains) for (let b = 0.1; b < lengthOf(t); b += 0.2) { const p = this.spot(t, b), d = Math.hypot(p.x - x, p.y - y); if (d < near) { near = d; best = t; } }
    return best;
  }
  /** Like spot() of the rules, but it goes on in a straight line inside a town, where the shed hides the train. */
  private spot(t: Train, back: number) {
    let i = t.segs.length - 1, d = t.d - back; const last = t.segs[i], len = segLen(last);
    if (d > len) { const p = along(last, 1), q = along(last, 0.9), n = Math.hypot(p.x - q.x, p.y - q.y) || 1; return this.at({ x: p.x + (p.x - q.x) / n * (d - len), y: p.y + (p.y - q.y) / n * (d - len) }); }
    while (d < 0 && i > 0) { i--; d += segLen(t.segs[i]); }
    if (d < 0) { const p = along(t.segs[0], 0), q = along(t.segs[0], 0.1), n = Math.hypot(p.x - q.x, p.y - q.y) || 1; return this.at({ x: p.x + (p.x - q.x) / n * -d, y: p.y + (p.y - q.y) / n * -d }); }
    return this.at(along(t.segs[i], d / segLen(t.segs[i])));
  }
  /** The parts of a train: the middle and the direction of the engine and of every wagon. */
  private parts(t: Train) {
    const out: { x: number; y: number; w: number; len: number }[] = []; let b = 0;
    for (let i = 0; i <= t.cars; i++) { const len = i ? CAR : ENGINE, p = this.spot(t, b + len * 0.14), q = this.spot(t, b + len * 0.86); out.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, w: Math.atan2(p.y - q.y, p.x - q.x), len }); b += len; }
    return out;
  }

  crashed(k: Crash) {
    const p = this.at(k); this.shake = 0.5;
    for (let i = 0; i < 26; i++) { const w = i * 2.4, v = 0.5 + (i % 5) * 0.35; this.puffs.push({ x: p.x, y: p.y, vx: Math.cos(w) * v, vy: Math.sin(w) * v, r: 0.13 + (i % 4) * 0.05, age: 0, life: 0.8 + (i % 3) * 0.3, colour: ['#fff', '#ffd23c', '#ff8a3c', '#c9ced6'][i % 4], star: i % 3 === 0 }); }
    for (const t of k.trains) this.parts(t).forEach((q, i) => { const w = Math.atan2(q.y - p.y, q.x - p.x) + (i % 2 ? 0.7 : -0.5); this.wrecks.push({ ...q, vx: Math.cos(w) * 0.9 / (1 + i), vy: Math.sin(w) * 0.9 / (1 + i), spin: (i % 2 ? 1 : -1) * 2.4 / (1 + i), age: 0, engine: i === 0, to: t.to }); });
  }
  cheer(town: number, g: Game) { const t = g.land.towns[town], p = this.at({ x: t.x + 0.5, y: t.y + 0.5 }); for (let i = 0; i < 12; i++) { const w = i * Math.PI / 6; this.puffs.push({ x: p.x, y: p.y, vx: Math.cos(w) * 0.9, vy: Math.sin(w) * 0.9 - 0.3, r: 0.1, age: 0, life: 0.8, colour: i % 2 ? '#fff' : TOWNS[town].colour, star: true }); } }
  tick(dt: number, g: Game, moving: boolean) {
    this.t += dt; this.shake = Math.max(0, this.shake - dt);
    for (const p of this.puffs) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 1.6; p.vy *= 1 - dt * 1.6; }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const w of this.wrecks) { w.age += dt; const s = Math.max(0, 1 - w.age * 1.4); w.x += w.vx * dt * s; w.y += w.vy * dt * s; w.w += w.spin * dt * s; }
    this.wrecks = this.wrecks.filter((w) => w.age < 2);
    this.smoke += dt;
    if (moving && this.smoke > 0.17) { this.smoke = 0; for (const t of g.trains) { if (t.held || t.lost) continue; const e = this.parts(t)[0]; if (this.puffs.length < 160) this.puffs.push({ x: e.x + Math.cos(e.w) * 0.2, y: e.y + Math.sin(e.w) * 0.2 - 0.12, vx: 0.05, vy: -0.32, r: 0.075, age: 0, life: 1.1, colour: '#fff' }); } }
  }

  private paintLand(g: Game, w: number, h: number) {
    const cv = this.land ??= document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d')!, X = this.turned ? H : W, Y = this.turned ? W : H;
    c.setTransform(this.k, 0, 0, this.k, 0, 0);
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) { c.fillStyle = (x + y) % 2 ? '#9ad468' : '#a4db70'; c.fillRect(x, y, 1.02, 1.02); }
    // A few tufts and flowers, always the same ones for the same land.
    let r = g.land.ground.reduce((a, v, i) => (a * 31 + v * (i + 7)) >>> 0, 7); const rnd = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 2 ** 32; };
    for (let i = 0; i < 46; i++) { const x = rnd() * X, y = rnd() * Y; if (i % 3) { c.strokeStyle = '#79b84e'; c.lineWidth = 0.028; c.lineCap = 'round'; c.beginPath(); for (const d of [-1, 0, 1]) { c.moveTo(x + d * 0.03, y); c.lineTo(x + d * 0.075, y - 0.1); } c.stroke(); } else { c.fillStyle = ['#fff', '#ffe36a', '#ffb3c7'][i % 9 / 3]; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.57) * 0.035, y + Math.sin(k * 1.57) * 0.035, 0.026, 0, 7); c.fill(); } } }
    // The river: one line through its squares, from edge to edge.
    const wet: { x: number; y: number }[] = []; let last = -1;
    for (let y = 0; y < H; y++) { const row = []; for (let x = 0; x < W; x++) if (g.land.ground[at(x, y)] === WATER) row.push(x); if (last >= 0 && row.length > 1 && Math.abs(row[row.length - 1] - last) < Math.abs(row[0] - last)) row.reverse(); for (const x of row) { wet.push(this.at({ x: x + 0.5, y: y + 0.5 })); last = x; } }
    if (wet.length) {
      const first = this.turned ? { x: -1, y: wet[0].y } : { x: wet[0].x, y: -1 }, e = wet[wet.length - 1], full = wet.length >= H && (this.turned ? e.x : e.y) > H - 1, pts = [first, ...wet, ...(full ? [this.turned ? { x: X + 1, y: e.y } : { x: e.x, y: Y + 1 }] : [])];
      const path = () => { c.beginPath(); c.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length - 1; i++) c.arcTo(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 0.45); c.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y); };
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (const [lw, col] of [[0.98, '#6da647'], [0.9, '#f0dca0'], [0.78, '#2f93cf'], [0.68, '#48b4ea']] as const) { c.lineWidth = lw; c.strokeStyle = col; path(); c.stroke(); }
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 0.035; c.setLineDash([0.22, 0.6]); path(); c.stroke(); c.setLineDash([]);
    }
    const order = g.land.ground.map((v, i) => ({ v, ...this.at({ x: i % W, y: Math.floor(i / W) }) })).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const o of order) {
      if (o.v === WOOD) { const k = rnd() < 0.5; tree(c, o.x + 0.3, o.y + 0.56, 0.52, k); tree(c, o.x + 0.72, o.y + 0.66, 0.56, !k); tree(c, o.x + 0.42, o.y + 0.94, 0.6, k); }
      else if (o.v === ROCK) rock(c, o.x + 0.5, o.y + 0.54, rnd() < 0.5 ? 1 : 0);
    }
  }
  private paintBed(g: Game, w: number, h: number) {
    const cv = this.bed ??= document.createElement('canvas'); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d')!; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.land.towns.forEach((t, i) => { if (!openTown(g, i)) return; const p = this.at(t), s = seen(t.gate, this.turned); c.save(); c.beginPath(); c.rect(p.x, p.y, 1, 1); c.clip(); for (const l of [0, 1]) rails(c, p.x, p.y, s, (s + 2) % 4, l); c.restore(); });
    g.track.forEach((code, i) => { if (!code) return; const p = this.at({ x: i % W, y: Math.floor(i / W) }); piece(c, p.x, p.y, code, this.turned, g.land.ground[i] === WATER); });
  }

  private town(c: C, g: Game, i: number) {
    const t = g.land.towns[i], p = this.at(t), x = p.x, y = p.y, s = seen(t.gate, this.turned), T = TOWNS[i];
    if (!openTown(g, i)) {
      // A building site: fence, a heap of planks and how long it takes until the town opens.
      c.fillStyle = '#d8bd86'; c.strokeStyle = INK; c.lineWidth = 0.035; c.beginPath(); c.roundRect(x + 0.06, y + 0.1, 0.88, 0.82, 0.1); c.fill(); c.stroke();
      c.strokeStyle = '#a86a3a'; c.lineWidth = 0.07; c.beginPath(); for (let k = 0; k < 3; k++) { c.moveTo(x + 0.2 + k * 0.05, y + 0.82 - k * 0.08); c.lineTo(x + 0.62 + k * 0.05, y + 0.82 - k * 0.08); } c.stroke();
      const left = Math.max(0, t.opens - Math.max(0, g.time)); this.plate(c, x + 0.5, y + 0.36, `${Math.floor(left / 60)}:${String(Math.ceil(left % 60) % 60).padStart(2, '0')}`, T.colour, T.sign);
      return;
    }
    // Two houses at the far side, and the shed the engines come out of.
    const bx = DX[s], by = DY[s], hx = x + 0.5 - bx * 0.2, hy = y + 0.5 - by * 0.2;
    if (bx) { house(c, hx - bx * 0.05, y + 0.38, 0.42, T.colour); } else { house(c, x + 0.2, hy + 0.12, 0.38, T.colour); house(c, x + 0.82, hy + 0.12, 0.38, T.colour); }
    c.save(); c.translate(x + 0.5 - bx * 0.13, y + 0.5 - by * 0.13); c.rotate(Math.atan2(by, bx));
    c.fillStyle = 'rgba(30,50,40,.25)'; c.fillRect(-0.34, -0.26, 0.72, 0.6);
    c.lineWidth = 0.04; c.strokeStyle = INK; c.lineJoin = 'round';
    c.fillStyle = darker(T.colour, 0.22); c.beginPath(); c.roundRect(-0.36, -0.31, 0.7, 0.62, 0.05); c.fill(); c.stroke();
    c.fillStyle = T.colour; c.fillRect(-0.34, -0.29, 0.66, 0.28); c.strokeStyle = 'rgba(20,20,40,.25)'; c.lineWidth = 0.02; c.beginPath(); for (let k = -2; k <= 3; k++) { c.moveTo(k * 0.11 - 0.03, -0.29); c.lineTo(k * 0.11 - 0.03, 0.29); } c.moveTo(-0.34, 0); c.lineTo(0.32, 0); c.stroke();
    c.fillStyle = INK; c.fillRect(0.31, -0.22, 0.06, 0.44);
    c.restore();
    if (bx) house(c, hx - bx * 0.05, y + 1.0, 0.4, T.colour); else c.lineWidth = 0;
    const mx = x + 0.5 - bx * 0.13, my = y + 0.5 - by * 0.13; c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 0.03; c.beginPath(); c.arc(mx, my, 0.17, 0, Math.PI * 2); c.fill(); c.stroke(); c.fillStyle = T.colour; sign(c, T.sign, mx, my, 0.1);
  }
  /** A small white plate with a sign and a word. */
  private plate(c: C, x: number, y: number, word: string, colour: string, kind: string) {
    c.font = '800 0.25px system-ui, sans-serif'; const w = c.measureText(word).width + 0.4;
    c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 0.03; c.beginPath(); c.roundRect(x - w / 2, y - 0.17, w, 0.34, 0.17); c.fill(); c.stroke();
    c.fillStyle = colour; sign(c, kind, x - w / 2 + 0.18, y, 0.095); c.fillStyle = INK; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(word, x - w / 2 + 0.32, y + 0.012);
  }
  /** What comes out of a town next: the colour it goes to and the seconds until then. */
  private soon(c: C, g: Game, i: number) {
    const d = nextFrom(g, i); if (!d || !openTown(g, i)) return; const left = d.at - g.time; if (left > 9 && g.time > 0) return;
    const t = g.land.towns[i], p = this.at(t), s = seen(t.gate, this.turned), T = TOWNS[d.to], X = this.turned ? H : W;
    const x = Math.min(X - 0.5, Math.max(0.5, p.x + 0.5 + DX[s] * 0.12)), y = p.y > 1 ? p.y - 0.14 : p.y + 1.16 - (DY[s] ? -0.0 : 0);
    this.plate(c, x + (DY[s] && p.y < 1 ? 0.95 : DY[s] ? -0.95 : 0), DY[s] ? p.y + 0.5 : y, left > 0 ? String(Math.ceil(left)) : '!', T.colour, T.sign);
  }

  private car(c: C, x: number, y: number, w: number, len: number, engine: boolean, to: number, n: number) {
    const T = TOWNS[to], l = len - 0.07, k = 0.38;
    c.save(); c.translate(x, y); c.fillStyle = 'rgba(20,40,30,.28)'; c.save(); c.translate(0.03, 0.06); c.rotate(w); c.beginPath(); c.roundRect(-l / 2, -k / 2, l, k, 0.07); c.fill(); c.restore();
    c.rotate(w); c.lineWidth = 0.035; c.strokeStyle = INK; c.lineJoin = 'round';
    if (engine) {
      c.fillStyle = '#3a4658'; c.beginPath(); c.roundRect(-l / 2, -k / 2, l, k, 0.06); c.fill(); c.stroke();
      c.fillStyle = '#e4574a'; c.beginPath(); c.moveTo(l / 2 - 0.06, -k * 0.46); c.lineTo(l / 2 + 0.05, -0.05); c.lineTo(l / 2 + 0.05, 0.05); c.lineTo(l / 2 - 0.06, k * 0.46); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = T.colour; c.beginPath(); c.roundRect(-l * 0.2, -0.135, l * 0.63, 0.27, 0.1); c.fill(); c.stroke(); c.fillStyle = lighter(T.colour, 0.45); c.fillRect(-l * 0.12, -0.095, l * 0.44, 0.05);
      c.fillStyle = '#ffd23c'; for (const q of [0.0, 0.13]) c.fillRect(q, -0.135, 0.03, 0.27);
      c.fillStyle = INK; c.beginPath(); c.arc(l * 0.28, 0, 0.085, 0, Math.PI * 2); c.fill(); c.fillStyle = '#6a778c'; c.beginPath(); c.arc(l * 0.28, 0, 0.045, 0, Math.PI * 2); c.fill();
      c.fillStyle = darker(T.colour, 0.2); c.beginPath(); c.roundRect(-l / 2 - 0.01, -k / 2 - 0.025, l * 0.38, k + 0.05, 0.05); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.save(); c.translate(-l * 0.31, 0); c.rotate(-w); sign(c, T.sign, 0, 0, 0.085); c.restore();
    } else {
      c.fillStyle = INK; c.fillRect(l / 2 - 0.02, -0.03, 0.11, 0.06);
      c.fillStyle = T.colour; c.beginPath(); c.roundRect(-l / 2, -k / 2, l, k, 0.07); c.fill(); c.stroke();
      if (n % 3 === 1) { c.fillStyle = lighter(T.colour, 0.72); c.beginPath(); c.roundRect(-l / 2 + 0.06, -k / 2 + 0.055, l - 0.12, k - 0.11, 0.05); c.fill(); c.fillStyle = darker(T.colour, 0.12); c.rotate(-w); sign(c, T.sign, 0, 0, 0.09); }
      else if (n % 3 === 2) { c.fillStyle = '#3b3f4a'; c.beginPath(); c.roundRect(-l / 2 + 0.06, -k / 2 + 0.055, l - 0.12, k - 0.11, 0.05); c.fill(); c.fillStyle = '#5a6070'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-0.15 + (i % 3) * 0.14, i < 3 ? -0.055 : 0.06, 0.06, 0, Math.PI * 2); c.fill(); } }
      else { c.fillStyle = '#c98a4b'; for (const q of [-0.09, 0.02, 0.1]) { c.beginPath(); c.roundRect(-l / 2 + 0.05, q - 0.045, l - 0.1, 0.085, 0.04); c.fill(); c.strokeStyle = '#7a4d2c'; c.lineWidth = 0.018; c.stroke(); } }
    }
    c.restore();
  }
  private bubble(c: C, x: number, y: number, colour: string, word: string, share = 0) {
    c.fillStyle = colour; c.strokeStyle = INK; c.lineWidth = 0.035; c.beginPath(); c.arc(x, y, 0.21, 0, Math.PI * 2); c.fill(); c.stroke();
    if (share > 0) { c.strokeStyle = '#2f7de1'; c.lineWidth = 0.06; c.beginPath(); c.arc(x, y, 0.165, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2); c.stroke(); }
    c.fillStyle = share > 0 ? INK : '#fff';
    if (word === '=') { c.fillRect(x - 0.07, y - 0.075, 0.05, 0.15); c.fillRect(x + 0.02, y - 0.075, 0.05, 0.15); }
    else { c.font = '900 0.3px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(word, x, y + 0.015); }
  }

  draw(c: C, g: Game, show: Show, hold: number) {
    const w = c.canvas.width, h = c.canvas.height; this.turned = h > w; this.k = w / (this.turned ? H : W);
    const key = `${g.seed}|${g.mode}|${w}|${h}`; if (key !== this.landKey) { this.landKey = key; this.paintLand(g, w, h); }
    const bk = `${key}|${g.track.join()}|${g.land.towns.filter((_, i) => openTown(g, i)).length}`; if (bk !== this.bedKey) { this.bedKey = bk; this.paintBed(g, w, h); }
    const q = this.shake > 0 ? this.shake * 0.12 : 0, ox = Math.sin(this.t * 70) * q, oy = Math.cos(this.t * 57) * q;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.land!, 0, 0);
    c.setTransform(this.k, 0, 0, this.k, ox * this.k, oy * this.k);
    if (show.plan) { c.globalAlpha = 0.34 + 0.1 * Math.sin(this.t * 3); for (const [i, code] of show.plan) { if (g.track[i] && (g.track[i] === code || g.track[i] >> 1 === code >> 1 && code >= SWITCH)) continue; const p = this.at({ x: i % W, y: Math.floor(i / W) }); for (const [a, b] of waysOf(code)) { c.lineCap = 'butt'; c.strokeStyle = '#1d4f8f'; c.lineWidth = 0.4; c.setLineDash([0.13, 0.12]); c.beginPath(); line(c, p.x, p.y, seen(a, this.turned), seen(b, this.turned)); c.stroke(); c.setLineDash([]); } } c.globalAlpha = 1; }
    c.setTransform(1, 0, 0, 1, ox * this.k, oy * this.k); c.drawImage(this.bed!, 0, 0); c.setTransform(this.k, 0, 0, this.k, ox * this.k, oy * this.k);
    for (const o of show.hover ? [show.hover] : []) {
      const p = this.at(o), ok = o.ok;
      c.fillStyle = ok ? 'rgba(255,255,255,.4)' : 'rgba(229,72,77,.42)'; c.beginPath(); c.roundRect(p.x + 0.03, p.y + 0.03, 0.94, 0.94, 0.12); c.fill();
      if (ok && o.code) { c.globalAlpha = 0.62; piece(c, p.x, p.y, o.code, this.turned, g.land.ground[at(o.x, o.y)] === WATER); c.globalAlpha = 1; }
    }
    const stood = new Set<number>(); for (const t of g.trains) for (const s of t.segs.slice(-4)) stood.add(at(s.x, s.y));
    g.track.forEach((code, i) => { if (code >= SWITCH) { const p = this.at({ x: i % W, y: Math.floor(i / W) }); arrow(c, p.x, p.y, code, this.turned, this.t, !stood.has(i)); } });
    for (const k of this.wrecks) { c.globalAlpha = Math.min(1, (2 - k.age) * 2); this.car(c, k.x, k.y, k.w, k.len, k.engine, k.to, 1); c.globalAlpha = 1; }
    for (const t of g.trains) { const ps = this.parts(t); for (let i = ps.length - 1; i >= 0; i--) this.car(c, ps[i].x, ps[i].y, ps[i].w, ps[i].len, i === 0, t.to, i); }
    // An engine that is about to leave looks out of its shed.
    g.land.towns.forEach((t, i) => { const d = nextFrom(g, i); if (!d || !openTown(g, i) || (g.time > 0 && d.at - g.time > 6) || g.trains.some((n) => n.segs[n.segs.length - 1].x === t.x && n.segs[n.segs.length - 1].y === t.y)) return; const p = this.at({ x: t.x + 0.5, y: t.y + 0.5 }), s = seen(t.gate, this.turned); this.car(c, p.x + DX[s] * 0.12, p.y + DY[s] * 0.12, Math.atan2(DY[s], DX[s]), ENGINE, true, d.to, 0); });
    g.land.towns.map((t, i) => ({ i, y: this.at(t).y })).sort((a, b) => a.y - b.y).forEach(({ i }) => this.town(c, g, i));
    for (const p of this.puffs) { const a = 1 - p.age / p.life; c.globalAlpha = Math.min(0.9, a * 1.2); c.fillStyle = p.colour; if (p.star) sign(c, 'star', p.x, p.y, p.r * (0.6 + a * 0.6)); else { c.beginPath(); c.arc(p.x, p.y, p.r * (1.6 - a * 0.6), 0, Math.PI * 2); c.fill(); } } c.globalAlpha = 1;
    g.land.towns.forEach((_, i) => this.soon(c, g, i));
    for (const t of g.trains) { const e = this.parts(t)[0], y = e.y < 0.6 ? e.y + 0.45 : e.y - 0.42; if (t.held) this.bubble(c, e.x, y, '#fff', '=', t.held / Math.max(1, hold)); else if (t.lost) this.bubble(c, e.x, y, '#ee7a2b', '?'); else if (show.danger.has(t.id) && this.t % 0.5 < 0.36) this.bubble(c, e.x, y, '#e02f3c', '!'); }
    if (show.cursor) { const p = this.at(show.cursor); c.strokeStyle = '#fff'; c.lineWidth = 0.07; c.beginPath(); c.roundRect(p.x + 0.04, p.y + 0.04, 0.92, 0.92, 0.12); c.stroke(); c.strokeStyle = INK; c.lineWidth = 0.025; c.stroke(); }
  }
}

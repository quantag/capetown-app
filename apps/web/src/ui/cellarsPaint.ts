// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The walls, floors, ceilings and the sky of Boom, painted by the program itself when the game opens. Every
 * picture is TS by TS points and repeats without a seam; one picture is one cell wide and one cell high. The
 * numbers of the pictures are in lib/games/cellarsLevels.ts. There is no chance in it: the "dice" throw the same
 * numbers every time, so the mine looks the same on every device.
 */
export const TS = 128, SKY_W = 1024, SKY_H = 256;
/** The painters draw in a picture of 64 by 64; it is painted at twice that. */
const PS = 64;
type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];

/** A list of pictures of which each is made when it is first asked for. */
export function late<T extends object>(make: { [K in keyof T]: () => T[K] }): T {
  const out = (Array.isArray(make) ? [] : {}) as T;
  for (const k of Object.keys(make) as (keyof T)[]) { let v: T[keyof T] | undefined; Object.defineProperty(out, k, { enumerable: true, configurable: true, get: () => (v ??= make[k]()) }); }
  return out;
}
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const css = (c: RGB, k = 1, a = 1) => `rgba(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0},${a})`;

/** Soft clouds of light and dark that repeat over the picture, 0 to 1. */
function clouds(r: () => number, w = TS, h = TS, first = 4): Float32Array {
  const out = new Float32Array(w * h); let sum = 0;
  for (let cells = first, amp = 1; cells <= 32; cells *= 2, amp *= 0.55) {
    const grid = Array.from({ length: cells * cells }, r); sum += amp;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x / w * cells, gy = y / h * cells, ix = Math.floor(gx), iy = Math.floor(gy);
      const s = (v: number) => v * v * (3 - 2 * v), ux = s(gx - ix), uy = s(gy - iy);
      const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)];
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * ux, low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * ux;
      out[y * w + x] += (top + (low - top) * uy) * amp;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/**
 * One picture: painted, then worked over point by point. Its own light and dark is taken as height and lit from the
 * upper left, so that joints, rivets and cracks stand out; clouds of dirt and a fine grain go over all of it.
 */
function picture(seed: number, paint: (x: Ctx, r: () => number) => void, dirt = 0.5, grain = 14, relief = 0.5): Uint32Array {
  const k = document.createElement('canvas'); k.width = k.height = TS;
  const x = k.getContext('2d', { willReadFrequently: true })!, r = dice(seed);
  x.scale(TS / PS, TS / PS); paint(x, r);
  const d = x.getImageData(0, 0, TS, TS).data, cl = clouds(r), fine = clouds(r, TS, TS, 16), high = new Float32Array(TS * TS), out = new Uint32Array(TS * TS);
  for (let i = 0; i < TS * TS; i++) high[i] = d[i * 4] * 0.35 + d[i * 4 + 1] * 0.45 + d[i * 4 + 2] * 0.2 + fine[i] * 46;
  for (let b = 0; b < TS; b++) for (let a = 0; a < TS; a++) {
    const i = b * TS + a, at = (u: number, v: number) => high[((b + v) & (TS - 1)) * TS + ((a + u) & (TS - 1))];
    const lit = (at(1, 0) - at(-1, 0)) * 0.8 + (at(0, 1) - at(0, -1)), m = (1 - dirt / 2 + (cl[i] - 0.5) * dirt * 2.2) * (1 + Math.max(-0.45, Math.min(0.6, lit / 110 * relief))), n = (r() - 0.5) * grain * 0.7;
    const q = (c: number) => Math.max(0, Math.min(255, d[i * 4 + c] * m + n)) | 0;
    out[i] = 0xff000000 | q(2) << 16 | q(1) << 8 | q(0);
  }
  return out;
}
const fill = (x: Ctx, c: RGB, k = 1) => { x.fillStyle = css(c, k); x.fillRect(0, 0, PS, PS); };
/** A block with a lit upper edge and a dark lower one; it goes on at the other side where it runs over the edge. */
function block(x: Ctx, bx: number, by: number, w: number, h: number, c: RGB, k: number) {
  for (const o of bx + w > PS ? [0, -PS] : [0]) {
    x.fillStyle = css(c, k); x.fillRect(bx + o, by, w, h);
    x.fillStyle = css(c, k * 1.35); x.fillRect(bx + o, by, w, 1); x.fillRect(bx + o, by, 1, h);
    x.fillStyle = css(c, k * 0.55); x.fillRect(bx + o, by + h - 1, w, 1); x.fillRect(bx + o + w - 1, by, 1, h);
  }
}
const rivets = (x: Ctx, at: [number, number][]) => { for (const [a, b] of at) { x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(a, b, 3, 3); x.fillStyle = 'rgba(255,255,255,0.4)'; x.fillRect(a, b, 2, 1); x.fillStyle = 'rgba(160,160,160,0.6)'; x.fillRect(a + 1, b + 1, 1, 1); } };
const drips = (x: Ctx, r: () => number, n: number, c: RGB, from: number, long: number) => { for (let i = 0; i < n; i++) { const a = Math.floor(r() * PS), l = long * (0.3 + r() * 0.7); for (let y = 0; y < l; y++) { x.fillStyle = css(c, 1, 0.75 * (1 - y / l)); x.fillRect(a, from + y, 1 + (r() < 0.5 ? 1 : 0), 1); } } };

const STONE: RGB = [118, 112, 104], BRICK: RGB = [128, 62, 46], IRON: RGB = [96, 100, 106], ROCK: RGB = [104, 84, 64], WOOD: RGB = [112, 76, 44], RUST: RGB = [116, 58, 24], BLOOD: RGB = [104, 10, 8];

const stone = (x: Ctx, r: () => number) => { fill(x, STONE, 0.3); for (let row = 0; row < 3; row++) { const h = row === 1 ? 22 : 21, y = [0, 21, 43][row]; let a = row * 13; for (const w of row === 1 ? [26, 38] : [34, 30]) { block(x, a % PS, y, w - 1, h - 1, STONE, 0.72 + r() * 0.35); a += w; } } };
const brick = (x: Ctx, r: () => number) => { fill(x, BRICK, 0.28); for (let row = 0; row < 8; row++) for (let n = 0; n < 4; n++) block(x, n * 16 + (row % 2) * 8, row * 8, 15, 7, BRICK, 0.7 + r() * 0.45); };
const plates = (x: Ctx, r: () => number) => { fill(x, IRON, 0.3); block(x, 0, 0, 32, 40, IRON, 0.85 + r() * 0.1); block(x, 32, 0, 32, 40, IRON, 0.75 + r() * 0.1); block(x, 0, 40, 64, 24, IRON, 0.65); rivets(x, [[3, 3], [26, 3], [35, 3], [58, 3], [3, 34], [26, 34], [35, 34], [58, 34], [4, 44], [20, 44], [40, 44], [57, 44], [4, 57], [57, 57]]); drips(x, r, 9, RUST, 38, 24); };
const rock = (x: Ctx, r: () => number) => {
  fill(x, ROCK, 0.6);
  for (let n = 0; n < 46; n++) {
    const a = r() * PS, b = r() * PS, s = 5 + r() * 9, k = 0.55 + r() * 0.6, pts = Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047 + r() * 0.6) * s, Math.sin(i * 1.047 + r() * 0.6) * s * 0.75]);
    for (const ox of [-PS, 0, PS]) for (const oy of [-PS, 0, PS]) for (const [shift, tone] of [[1.5, k * 0.45], [0, k]]) { x.fillStyle = css(ROCK, tone); x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(a + ox + px + shift, b + oy + py + shift) : x.moveTo(a + ox + px + shift, b + oy + py + shift))); x.fill(); }
  }
};
const boards = (x: Ctx, r: () => number) => { for (let n = 0; n < 4; n++) { const k = 0.7 + r() * 0.4; x.fillStyle = css(WOOD, k); x.fillRect(n * 16, 0, 16, PS); for (let l = 0; l < 5; l++) { x.fillStyle = css(WOOD, k * (r() < 0.5 ? 0.7 : 1.2), 0.7); x.fillRect(n * 16 + 2 + r() * 12, 0, 1, PS); } x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(n * 16, 0, 1, PS); } for (const y of [5, 56]) for (let n = 0; n < 4; n++) rivets(x, [[n * 16 + 7, y]]); };
/** A sliding door: ribbed plates, a dark seam, hazard stripes at the foot, and the colour of its key at both sides. */
const door = (key?: RGB) => (x: Ctx, r: () => number) => {
  fill(x, IRON, 0.7);
  for (let y = 0; y < 48; y += 12) block(x, 6, y, 52, 11, IRON, 0.7 + (y % 24 ? 0.12 : 0) + r() * 0.08);
  for (let n = -1; n < 9; n++) { x.fillStyle = n % 2 ? '#b8932a' : '#1a1814'; x.beginPath(); x.moveTo(n * 8, 62); x.lineTo(n * 8 + 8, 62); x.lineTo(n * 8 + 16, 50); x.lineTo(n * 8 + 8, 50); x.fill(); }
  x.fillStyle = '#101012'; x.fillRect(0, 62, PS, 2); x.fillRect(0, 48, PS, 2);
  for (const a of [0, 58]) { block(x, a, 0, 6, 62, key ?? IRON, key ? 1 : 0.5); if (key) for (let y = 6; y < 58; y += 10) { x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(a + 2, y, 2, 3); } }
  drips(x, r, 6, RUST, 10, 30);
};
const lever = (on: boolean) => (x: Ctx, r: () => number) => {
  plates(x, r); block(x, 18, 14, 28, 36, [70, 70, 74], 0.9); x.fillStyle = '#0c0c0e'; x.fillRect(28, 20, 8, 24);
  const c: RGB = on ? [60, 200, 80] : [220, 60, 40];
  x.fillStyle = '#9a9a9e'; if (on) x.fillRect(30, 32, 4, 10); else x.fillRect(30, 22, 4, 10);
  x.fillStyle = css(c); x.fillRect(27, on ? 40 : 18, 10, 6); x.fillStyle = css(c, 1.5); x.fillRect(28, on ? 41 : 19, 4, 2);
  x.fillStyle = css(c, 1.2); x.fillRect(21, 17, 4, 4);
};
/** All wall pictures, in the order of the numbers W_...; each is painted when it is first asked for. */
export function paintWalls(): Uint32Array[] {
  return late<Uint32Array[]>([
    () => picture(11, stone), () => picture(13, brick), () => picture(17, plates, 0.35, 8), () => picture(19, rock, 0.6), () => picture(23, boards), () => picture(29, door(), 0.3, 8),
    () => picture(31, door([200, 40, 32]), 0.3, 8), () => picture(37, door([44, 96, 214]), 0.3, 8), () => picture(41, door([220, 180, 30]), 0.3, 8),
    () => picture(43, lever(false), 0.2, 6), () => picture(43, lever(true), 0.2, 6),
    // The way out: a lift cage with a green lamp over it.
    () => picture(47, (x, r) => { plates(x, r); x.fillStyle = '#08090a'; x.fillRect(12, 14, 40, 50); for (let a = 14; a < 52; a += 6) { x.fillStyle = '#74787e'; x.fillRect(a, 14, 2, 50); } x.fillStyle = '#74787e'; x.fillRect(12, 36, 40, 3); x.fillStyle = '#0d2c12'; x.fillRect(16, 2, 32, 9); x.fillStyle = '#57f07a'; x.fillRect(29, 3, 6, 4); x.beginPath(); x.moveTo(26, 6); x.lineTo(38, 6); x.lineTo(32, 11); x.fill(); }, 0.2, 6),
    // A gate of heavy bars.
    () => picture(53, (x) => { fill(x, [14, 13, 13]); for (let a = 3; a < PS; a += 12) block(x, a, 0, 7, 64, [110, 88, 66], 0.8); for (const y of [10, 46]) { block(x, 0, y, 64, 8, IRON, 0.8); rivets(x, [[5, y + 2], [29, y + 2], [53, y + 2]]); } }, 0.4, 10),
    // A lamp behind a grille.
    () => picture(59, (x, r) => { stone(x, r); const g = x.createRadialGradient(32, 26, 2, 32, 26, 34); g.addColorStop(0, 'rgba(255,214,130,0.95)'); g.addColorStop(0.35, 'rgba(240,160,60,0.4)'); g.addColorStop(1, 'rgba(240,140,40,0)'); x.fillStyle = g; x.fillRect(0, 0, PS, PS); x.fillStyle = '#1a1814'; x.fillRect(21, 14, 22, 25); x.fillStyle = '#ffe9b0'; x.fillRect(23, 16, 18, 21); x.fillStyle = '#1a1814'; for (const a of [28, 35]) x.fillRect(a, 16, 2, 21); x.fillRect(23, 25, 18, 2); }, 0.2, 6),
    // Something bad happened at this wall.
    () => picture(61, (x, r) => { stone(x, r); for (let n = 0; n < 60; n++) { const a = r() * 6.28, d = r() * r() * 24; x.fillStyle = css(BLOOD, 0.7 + r() * 0.6, 0.8); x.beginPath(); x.arc(32 + Math.cos(a) * d, 24 + Math.sin(a) * d * 0.8, 1 + r() * 3.4, 0, 6.3); x.fill(); } drips(x, r, 10, BLOOD, 26, 36); }),
    () => picture(67, (x, r) => { fill(x, STONE, 0.35); for (const [a, w, k] of [[2, 14, 0.9], [20, 9, 0.75], [33, 18, 1], [55, 7, 0.7]]) for (let i = 0; i < w; i++) { x.fillStyle = css([112, 98, 84], k * (0.35 + Math.sin((i + 0.5) / w * Math.PI) * 0.85)); x.fillRect(a + i, 0, 1, PS); } for (const y of [12, 48]) { block(x, 0, y, 18, 6, IRON, 0.8); block(x, 31, y - 3, 22, 7, IRON, 0.9); } drips(x, r, 14, RUST, 16, 44); }, 0.4, 10),
    // The panel of a machine: dials, lamps, cables.
    () => picture(151, (x, r) => {
      fill(x, IRON, 0.35); block(x, 1, 1, 62, 13, IRON, 0.6); block(x, 1, 15, 38, 30, [52, 58, 60], 0.8); block(x, 41, 15, 22, 30, IRON, 0.55); block(x, 1, 47, 62, 16, IRON, 0.5);
      for (const [a, b] of [[11, 25], [28, 25]]) { x.fillStyle = '#0c0e0e'; x.beginPath(); x.arc(a, b, 7, 0, 6.3); x.fill(); x.fillStyle = '#c9c2a0'; x.beginPath(); x.arc(a, b, 5.5, 0, 6.3); x.fill(); x.strokeStyle = '#a0281c'; x.lineWidth = 1; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 3.5, b - 3 + a % 3); x.stroke(); }
      for (let n = 0; n < 5; n++) { x.fillStyle = ['#ff5a30', '#59e070', '#ffb52e', '#59e070', '#ff5a30'][n]; x.fillRect(6 + n * 7, 37, 3, 3); }
      for (let n = 0; n < 5; n++) { x.fillStyle = '#0b0c0d'; x.fillRect(44, 19 + n * 5, 16, 3); }
      for (let n = 0; n < 6; n++) { x.strokeStyle = css([[70, 30, 26], [30, 34, 38], [66, 58, 30]][n % 3] as RGB, 1); x.lineWidth = 2.2; x.beginPath(); x.moveTo(n * 10 + 4, 47); x.bezierCurveTo(n * 10 + r() * 14, 53, n * 10 + r() * 14, 57, n * 10 + 6, 64); x.stroke(); }
      rivets(x, [[4, 5], [57, 5], [30, 5]]); drips(x, r, 6, RUST, 12, 30);
    }, 0.4, 8),
    // Whoever built this wall had more bones than bricks.
    () => picture(157, (x, r) => {
      fill(x, [44, 34, 28], 0.6);
      for (let n = 0; n < 44; n++) { const a = r() * PS, b = r() * PS, w = r() * 3.14, l = 6 + r() * 7, k = 0.45 + r() * 0.4; for (const ox of [-PS, 0, PS]) for (const oy of [-PS, 0, PS]) { x.strokeStyle = css([170, 150, 116], k); x.lineCap = 'round'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(a + ox - Math.cos(w) * l, b + oy - Math.sin(w) * l); x.lineTo(a + ox + Math.cos(w) * l, b + oy + Math.sin(w) * l); x.stroke(); } }
      for (const [a, b, z] of [[13, 14, 7], [45, 11, 6.4], [30, 33, 7.4], [55, 40, 6.6], [10, 50, 6.8], [39, 56, 6.2]]) {
        x.fillStyle = 'rgba(0,0,0,0.6)'; x.beginPath(); x.arc(a + 1, b + 1.5, z + 1.4, 0, 6.3); x.fill(); x.fillStyle = css([190, 172, 136], 0.95); x.beginPath(); x.arc(a, b - 1, z, 0, 6.3); x.fill(); x.fillRect(a - z * 0.5, b + z * 0.4, z, z * 0.75);
        x.fillStyle = '#120c0a'; x.beginPath(); x.ellipse(a - z * 0.4, b, z * 0.27, z * 0.32, 0, 0, 6.3); x.ellipse(a + z * 0.4, b, z * 0.27, z * 0.32, 0, 0, 6.3); x.fill(); x.fillRect(a - 0.6, b + z * 0.42, 1.2, 1.6); for (let q = -2; q <= 2; q++) x.fillRect(a + q * z * 0.2, b + z * 0.8, 0.5, z * 0.35);
      }
    }, 0.6, 10),
    // Dark carved stone with a sun that has gone out.
    () => picture(163, (x, r) => {
      const c: RGB = [66, 82, 74]; fill(x, c, 0.3); block(x, 0, 0, 64, 8, c, 1.1); block(x, 0, 56, 64, 8, c, 0.9); block(x, 0, 9, 10, 46, c, 0.85); block(x, 54, 9, 10, 46, c, 0.8); block(x, 11, 9, 42, 46, c, 0.6);
      for (let n = 0; n < 12; n++) { const w = n * Math.PI / 6; x.strokeStyle = css(c, n % 2 ? 1.35 : 0.95); x.lineWidth = 2.4; x.beginPath(); x.moveTo(32 + Math.cos(w) * 11, 32 + Math.sin(w) * 11); x.lineTo(32 + Math.cos(w) * 19, 32 + Math.sin(w) * 19); x.stroke(); }
      x.fillStyle = css(c, 1.3); x.beginPath(); x.arc(32, 32, 10, 0, 6.3); x.fill(); x.fillStyle = css(c, 0.35); x.beginPath(); x.arc(32, 32, 7.4, 0, 6.3); x.fill(); for (const [a, b] of [[29, 30], [35, 30]]) { x.fillStyle = '#c22a18'; x.fillRect(a - 1, b, 2, 2); } x.fillStyle = css(c, 1); x.fillRect(28, 35, 8, 1);
      for (let n = 0; n < 5; n++) { let a = r() * PS, b = r() * PS; x.strokeStyle = 'rgba(0,0,0,0.7)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(a, b); for (let q = 0; q < 5; q++) { a += (r() - 0.5) * 9; b += r() * 6; x.lineTo(a, b); } x.stroke(); }
    }, 0.6, 9),
  ] as never);
}
/** All floor and ceiling pictures, in the order of the numbers F_... (the sky has a picture of its own). */
export function paintFlats(): Uint32Array[] {
  return late<Uint32Array[]>([
    () => picture(71, (x, r) => { fill(x, STONE, 0.3); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) block(x, a * 32, b * 32, 31, 31, STONE, 0.62 + r() * 0.2); }),
    () => picture(73, (x, r) => { fill(x, [98, 76, 52], 0.75); for (let n = 0; n < 70; n++) { x.fillStyle = css([98, 76, 52], 0.4 + r() * 0.9); x.fillRect(r() * PS, r() * PS, 1 + r() * 3, 1 + r() * 2); } }, 0.55, 16),
    () => picture(79, (x) => { fill(x, IRON, 0.62); for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) { x.fillStyle = css(IRON, 1.05); if ((a + b) % 2) x.fillRect(a * 8 + 1, b * 8 + 3, 5, 2); else x.fillRect(a * 8 + 3, b * 8 + 1, 2, 5); } x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, PS, 1); x.fillRect(0, 0, 1, PS); }, 0.5, 8),
    () => picture(83, (x, r) => { boards(x, r); x.fillStyle = css(WOOD, 0.35); x.fillRect(0, 0, PS, 5); }),
    () => picture(89, (x, r) => { fill(x, [52, 120, 24], 0.8); for (let n = 0; n < 40; n++) { x.fillStyle = css(r() < 0.5 ? [120, 210, 40] : [22, 66, 14], 1, 0.5); x.beginPath(); x.ellipse(r() * PS, r() * PS, 2 + r() * 6, 1 + r() * 3, 0, 0, 6.3); x.fill(); } }, 0.9, 6),
    () => picture(97, rock, 0.7),
    () => picture(101, (x, r) => { fill(x, [60, 56, 52], 0.4); for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) block(x, a * 16, b * 16, 15, 15, (a + b) % 2 ? [126, 116, 102] : [74, 50, 44], 0.7 + r() * 0.2); }),
    () => new Uint32Array(TS * TS).fill(0xff101418),
    // Molten slag under a broken crust.
    () => picture(107, (x, r) => { fill(x, [255, 148, 30], 1); for (let n = 0; n < 16; n++) { const a = r() * PS, b = r() * PS; for (const ox of [-PS, 0, PS]) for (const oy of [-PS, 0, PS]) { const g = x.createRadialGradient(a + ox, b + oy, 0, a + ox, b + oy, 9); g.addColorStop(0, 'rgba(255,236,120,0.8)'); g.addColorStop(1, 'rgba(255,150,30,0)'); x.fillStyle = g; x.fillRect(0, 0, PS, PS); } } for (let n = 0; n < 34; n++) { const a = r() * PS, b = r() * PS, z = 3 + r() * 6, pts = Array.from({ length: 7 }, (_, i) => [Math.cos(i * 0.9) * z * (0.6 + r() * 0.6), Math.sin(i * 0.9) * z * (0.6 + r() * 0.5)]); for (const ox of [-PS, 0, PS]) for (const oy of [-PS, 0, PS]) { x.fillStyle = css([92, 28, 14], 0.6 + r() * 0.5); x.beginPath(); pts.forEach(([u, v], i) => (i ? x.lineTo(a + ox + u, b + oy + v) : x.moveTo(a + ox + u, b + oy + v))); x.fill(); } } }, 0.3, 8, 0.3),
    // A lit panel in a ceiling, behind a grille.
    () => picture(109, (x) => { fill(x, IRON, 0.5); block(x, 4, 4, 56, 56, [255, 244, 214], 1); x.fillStyle = 'rgba(40,36,30,0.85)'; for (let n = 1; n < 4; n++) { x.fillRect(4 + n * 14 - 1, 4, 2, 56); x.fillRect(4, 4 + n * 14 - 1, 56, 2); } }, 0.15, 4, 0.2),
    // A grating to walk on.
    () => picture(113, (x) => { fill(x, [10, 10, 11]); for (let n = 0; n < 8; n++) { block(x, n * 8, 0, 3, 64, IRON, 0.75); block(x, 0, n * 8, 64, 2, IRON, 0.95); } block(x, 0, 0, 64, 3, IRON, 1.1); block(x, 0, 0, 3, 64, IRON, 1.1); }, 0.5, 8),
  ] as never);
}
/** The sky over the mine: the glow of fires behind the hills, smoke drawn out by the wind, and the winding towers of other pits. */
export function paintSky(): Uint32Array {
  const r = dice(131), cl = clouds(r, SKY_W, SKY_H, 4), wisps = clouds(r, SKY_W, SKY_H, 8), out = new Uint32Array(SKY_W * SKY_H);
  const hill = (x: number, k: number, rough: number) => { const a = x / SKY_W * Math.PI * 2; return (Math.sin(a * 2 + k) * 12 + Math.sin(a * 5 + k * 2) * 8 + Math.sin(a * 11 + k * 3) * 4 + Math.sin(a * 37 + k) * 1.6 + Math.sin(a * 83 + k * 5) * 1.2) * rough; };
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
  for (let y = 0; y < SKY_H; y++) for (let x = 0; x < SKY_W; x++) {
    const v = y / SKY_H, a = x / SKY_W * Math.PI * 2, glow = 0.55 + 0.45 * Math.max(0, Math.cos(a - 0.6)), smoke = Math.max(0, cl[y * SKY_W + x] * 0.75 + wisps[y * SKY_W + x] * 0.35 - 0.46) * 3.2;
    let c = mix(mix([16, 12, 26], [96, 30, 34], v * 1.5), [255, 128, 46], (v - 0.45) * 1.7 * glow);
    // Smoke is dark above and lit from below by what burns.
    c = mix(c, mix([14, 11, 18], [150, 62, 36], v * glow), smoke);
    const far = 206 + hill(x, 1, 1), near = 226 + hill(x, 4, 0.8);
    if (y > far) c = mix([74, 30, 30], [40, 18, 22], (y - far) / 26);
    if (y > near) c = mix([22, 13, 17], [12, 8, 12], (y - near) / 20);
    const n = (r() - 0.5) * 5, q = (u: number) => Math.max(0, Math.min(255, u + n)) | 0;
    out[y * SKY_W + x] = 0xff000000 | q(c[2]) << 16 | q(c[1]) << 8 | q(c[0]);
  }
  const dark = (x: number, y: number, c = 0xff120c14) => { x = Math.round(x); y = Math.round(y); if (y >= 0 && y < SKY_H) out[y * SKY_W + ((x + SKY_W) % SKY_W)] = c; };
  for (const [at, size] of [[140, 1.2], [470, 0.8], [800, 1]]) {
    const top = 240 - 96 * size;
    for (let y = top; y < 240; y++) { const w = 4 * size + (y - top) * 0.2; for (const o of [0, 1]) { dark(at - w + o, y); dark(at + w - o, y); } const part = ((y - top) / (16 * size)) % 1; dark(at - w + part * w * 2, y); dark(at + w - part * w * 2, y); if (part < 0.07) for (let x = -w; x < w; x++) dark(at + x, y); }
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) { const d = Math.hypot(x, y); if (Math.abs(d - 7.5) < 1 || (d < 7 && (Math.abs(x) < 0.6 || Math.abs(y) < 0.6))) dark(at + x * size, top + y * size); }
    for (let y = 0; y < 12; y++) for (let x = 8; x < 40; x++) dark(at + x * size, 238 - y * size); dark(at + 20, 232, 0xff3a90ff); dark(at + 21, 232, 0xff3a90ff); dark(at + 30, 232, 0xff3a90ff);
  }
  return out;
}

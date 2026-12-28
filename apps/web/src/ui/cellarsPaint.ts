// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The walls, floors, ceilings and the sky of Boom, painted by the program itself when the game opens. Every
 * picture is TS by TS points and repeats without a seam; one picture is one cell wide and one cell high. The
 * numbers of the pictures are in lib/games/cellarsLevels.ts. There is no chance in it: the "dice" throw the same
 * numbers every time, so the mine looks the same on every device.
 */
export const TS = 64, SKY_W = 512, SKY_H = 128;
type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];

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
function picture(seed: number, paint: (x: Ctx, r: () => number) => void, dirt = 0.5, grain = 14): Uint32Array {
  const k = document.createElement('canvas'); k.width = k.height = TS;
  const x = k.getContext('2d', { willReadFrequently: true })!, r = dice(seed);
  paint(x, r);
  const im = x.getImageData(0, 0, TS, TS), d = im.data, cl = clouds(r);
  for (let i = 0; i < TS * TS; i++) { const m = 1 - dirt / 2 + (cl[i] - 0.5) * dirt * 2.2, n = (r() - 0.5) * grain; for (let c = 0; c < 3; c++) d[i * 4 + c] = d[i * 4 + c] * m + n; }
  return new Uint32Array(d.buffer.slice(0));
}
const fill = (x: Ctx, c: RGB, k = 1) => { x.fillStyle = css(c, k); x.fillRect(0, 0, TS, TS); };
/** A block with a lit upper edge and a dark lower one; it goes on at the other side where it runs over the edge. */
function block(x: Ctx, bx: number, by: number, w: number, h: number, c: RGB, k: number) {
  for (const o of bx + w > TS ? [0, -TS] : [0]) {
    x.fillStyle = css(c, k); x.fillRect(bx + o, by, w, h);
    x.fillStyle = css(c, k * 1.35); x.fillRect(bx + o, by, w, 1); x.fillRect(bx + o, by, 1, h);
    x.fillStyle = css(c, k * 0.55); x.fillRect(bx + o, by + h - 1, w, 1); x.fillRect(bx + o + w - 1, by, 1, h);
  }
}
const rivets = (x: Ctx, at: [number, number][]) => { for (const [a, b] of at) { x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(a, b, 3, 3); x.fillStyle = 'rgba(255,255,255,0.4)'; x.fillRect(a, b, 2, 1); x.fillStyle = 'rgba(160,160,160,0.6)'; x.fillRect(a + 1, b + 1, 1, 1); } };
const drips = (x: Ctx, r: () => number, n: number, c: RGB, from: number, long: number) => { for (let i = 0; i < n; i++) { const a = Math.floor(r() * TS), l = long * (0.3 + r() * 0.7); for (let y = 0; y < l; y++) { x.fillStyle = css(c, 1, 0.75 * (1 - y / l)); x.fillRect(a, from + y, 1 + (r() < 0.5 ? 1 : 0), 1); } } };

const STONE: RGB = [118, 112, 104], BRICK: RGB = [128, 62, 46], IRON: RGB = [96, 100, 106], ROCK: RGB = [104, 84, 64], WOOD: RGB = [112, 76, 44], RUST: RGB = [116, 58, 24], BLOOD: RGB = [104, 10, 8];

const stone = (x: Ctx, r: () => number) => { fill(x, STONE, 0.3); for (let row = 0; row < 3; row++) { const h = row === 1 ? 22 : 21, y = [0, 21, 43][row]; let a = row * 13; for (const w of row === 1 ? [26, 38] : [34, 30]) { block(x, a % TS, y, w - 1, h - 1, STONE, 0.72 + r() * 0.35); a += w; } } };
const brick = (x: Ctx, r: () => number) => { fill(x, BRICK, 0.28); for (let row = 0; row < 8; row++) for (let n = 0; n < 4; n++) block(x, n * 16 + (row % 2) * 8, row * 8, 15, 7, BRICK, 0.7 + r() * 0.45); };
const plates = (x: Ctx, r: () => number) => { fill(x, IRON, 0.3); block(x, 0, 0, 32, 40, IRON, 0.85 + r() * 0.1); block(x, 32, 0, 32, 40, IRON, 0.75 + r() * 0.1); block(x, 0, 40, 64, 24, IRON, 0.65); rivets(x, [[3, 3], [26, 3], [35, 3], [58, 3], [3, 34], [26, 34], [35, 34], [58, 34], [4, 44], [20, 44], [40, 44], [57, 44], [4, 57], [57, 57]]); drips(x, r, 9, RUST, 38, 24); };
const rock = (x: Ctx, r: () => number) => {
  fill(x, ROCK, 0.6);
  for (let n = 0; n < 46; n++) {
    const a = r() * TS, b = r() * TS, s = 5 + r() * 9, k = 0.55 + r() * 0.6, pts = Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047 + r() * 0.6) * s, Math.sin(i * 1.047 + r() * 0.6) * s * 0.75]);
    for (const ox of [-TS, 0, TS]) for (const oy of [-TS, 0, TS]) for (const [shift, tone] of [[1.5, k * 0.45], [0, k]]) { x.fillStyle = css(ROCK, tone); x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(a + ox + px + shift, b + oy + py + shift) : x.moveTo(a + ox + px + shift, b + oy + py + shift))); x.fill(); }
  }
};
const boards = (x: Ctx, r: () => number) => { for (let n = 0; n < 4; n++) { const k = 0.7 + r() * 0.4; x.fillStyle = css(WOOD, k); x.fillRect(n * 16, 0, 16, TS); for (let l = 0; l < 5; l++) { x.fillStyle = css(WOOD, k * (r() < 0.5 ? 0.7 : 1.2), 0.7); x.fillRect(n * 16 + 2 + r() * 12, 0, 1, TS); } x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(n * 16, 0, 1, TS); } for (const y of [5, 56]) for (let n = 0; n < 4; n++) rivets(x, [[n * 16 + 7, y]]); };
/** A sliding door: ribbed plates, a dark seam, hazard stripes at the foot, and the colour of its key at both sides. */
const door = (key?: RGB) => (x: Ctx, r: () => number) => {
  fill(x, IRON, 0.7);
  for (let y = 0; y < 48; y += 12) block(x, 6, y, 52, 11, IRON, 0.7 + (y % 24 ? 0.12 : 0) + r() * 0.08);
  for (let n = -1; n < 9; n++) { x.fillStyle = n % 2 ? '#b8932a' : '#1a1814'; x.beginPath(); x.moveTo(n * 8, 62); x.lineTo(n * 8 + 8, 62); x.lineTo(n * 8 + 16, 50); x.lineTo(n * 8 + 8, 50); x.fill(); }
  x.fillStyle = '#101012'; x.fillRect(0, 62, TS, 2); x.fillRect(0, 48, TS, 2);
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
/** All wall pictures, in the order of the numbers W_... */
export function paintWalls(): Uint32Array[] {
  return [
    picture(11, stone), picture(13, brick), picture(17, plates, 0.35, 8), picture(19, rock, 0.6), picture(23, boards), picture(29, door(), 0.3, 8),
    picture(31, door([200, 40, 32]), 0.3, 8), picture(37, door([44, 96, 214]), 0.3, 8), picture(41, door([220, 180, 30]), 0.3, 8),
    picture(43, lever(false), 0.2, 6), picture(43, lever(true), 0.2, 6),
    // The way out: a lift cage with a green lamp over it.
    picture(47, (x, r) => { plates(x, r); x.fillStyle = '#08090a'; x.fillRect(12, 14, 40, 50); for (let a = 14; a < 52; a += 6) { x.fillStyle = '#74787e'; x.fillRect(a, 14, 2, 50); } x.fillStyle = '#74787e'; x.fillRect(12, 36, 40, 3); x.fillStyle = '#0d2c12'; x.fillRect(16, 2, 32, 9); x.fillStyle = '#57f07a'; x.fillRect(29, 3, 6, 4); x.beginPath(); x.moveTo(26, 6); x.lineTo(38, 6); x.lineTo(32, 11); x.fill(); }, 0.2, 6),
    // A gate of heavy bars.
    picture(53, (x) => { fill(x, [14, 13, 13]); for (let a = 3; a < TS; a += 12) block(x, a, 0, 7, 64, [110, 88, 66], 0.8); for (const y of [10, 46]) { block(x, 0, y, 64, 8, IRON, 0.8); rivets(x, [[5, y + 2], [29, y + 2], [53, y + 2]]); } }, 0.4, 10),
    // A lamp behind a grille.
    picture(59, (x, r) => { stone(x, r); const g = x.createRadialGradient(32, 26, 2, 32, 26, 34); g.addColorStop(0, 'rgba(255,214,130,0.95)'); g.addColorStop(0.35, 'rgba(240,160,60,0.4)'); g.addColorStop(1, 'rgba(240,140,40,0)'); x.fillStyle = g; x.fillRect(0, 0, TS, TS); x.fillStyle = '#1a1814'; x.fillRect(21, 14, 22, 25); x.fillStyle = '#ffe9b0'; x.fillRect(23, 16, 18, 21); x.fillStyle = '#1a1814'; for (const a of [28, 35]) x.fillRect(a, 16, 2, 21); x.fillRect(23, 25, 18, 2); }, 0.2, 6),
    // Something bad happened at this wall.
    picture(61, (x, r) => { stone(x, r); for (let n = 0; n < 60; n++) { const a = r() * 6.28, d = r() * r() * 24; x.fillStyle = css(BLOOD, 0.7 + r() * 0.6, 0.8); x.beginPath(); x.arc(32 + Math.cos(a) * d, 24 + Math.sin(a) * d * 0.8, 1 + r() * 3.4, 0, 6.3); x.fill(); } drips(x, r, 10, BLOOD, 26, 36); }),
    picture(67, (x, r) => { fill(x, STONE, 0.35); for (const [a, w, k] of [[2, 14, 0.9], [20, 9, 0.75], [33, 18, 1], [55, 7, 0.7]]) for (let i = 0; i < w; i++) { x.fillStyle = css([112, 98, 84], k * (0.35 + Math.sin((i + 0.5) / w * Math.PI) * 0.85)); x.fillRect(a + i, 0, 1, TS); } for (const y of [12, 48]) { block(x, 0, y, 18, 6, IRON, 0.8); block(x, 31, y - 3, 22, 7, IRON, 0.9); } drips(x, r, 14, RUST, 16, 44); }, 0.4, 10),
  ];
}
/** All floor and ceiling pictures, in the order of the numbers F_... (the sky has a picture of its own). */
export function paintFlats(): Uint32Array[] {
  return [
    picture(71, (x, r) => { fill(x, STONE, 0.3); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) block(x, a * 32, b * 32, 31, 31, STONE, 0.62 + r() * 0.2); }),
    picture(73, (x, r) => { fill(x, [98, 76, 52], 0.75); for (let n = 0; n < 70; n++) { x.fillStyle = css([98, 76, 52], 0.4 + r() * 0.9); x.fillRect(r() * TS, r() * TS, 1 + r() * 3, 1 + r() * 2); } }, 0.9, 20),
    picture(79, (x) => { fill(x, IRON, 0.62); for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) { x.fillStyle = css(IRON, 1.05); if ((a + b) % 2) x.fillRect(a * 8 + 1, b * 8 + 3, 5, 2); else x.fillRect(a * 8 + 3, b * 8 + 1, 2, 5); } x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, TS, 1); x.fillRect(0, 0, 1, TS); }, 0.5, 8),
    picture(83, (x, r) => { boards(x, r); x.fillStyle = css(WOOD, 0.35); x.fillRect(0, 0, TS, 5); }),
    picture(89, (x, r) => { fill(x, [52, 120, 24], 0.8); for (let n = 0; n < 40; n++) { x.fillStyle = css(r() < 0.5 ? [120, 210, 40] : [22, 66, 14], 1, 0.5); x.beginPath(); x.ellipse(r() * TS, r() * TS, 2 + r() * 6, 1 + r() * 3, 0, 0, 6.3); x.fill(); } }, 0.9, 6),
    picture(97, rock, 0.7),
    picture(101, (x, r) => { fill(x, [60, 56, 52], 0.4); for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) block(x, a * 16, b * 16, 15, 15, (a + b) % 2 ? [126, 116, 102] : [74, 50, 44], 0.7 + r() * 0.2); }),
    new Uint32Array(TS * TS).fill(0xff101418),
  ];
}
/** The sky over the mine: a red evening, smoke, and bare hills with the winding towers of other pits. */
export function paintSky(): Uint32Array {
  const r = dice(131), cl = clouds(r, SKY_W, SKY_H, 4), out = new Uint32Array(SKY_W * SKY_H);
  const hill = (x: number, k: number) => { const a = x / SKY_W * Math.PI * 2; return Math.sin(a * 2 + k) * 6 + Math.sin(a * 5 + k * 2) * 4 + Math.sin(a * 11 + k * 3) * 2; };
  for (let y = 0; y < SKY_H; y++) for (let x = 0; x < SKY_W; x++) {
    const v = y / SKY_H, c = Math.max(0, cl[y * SKY_W + x] - 0.38) * 2.2, grain = (r() - 0.5) * 6;
    let red = 34 + v * v * 170, green = 20 + v * v * 72, blue = 30 + v * 22;
    red = red * (1 - c * 0.55) + 20 * c; green = green * (1 - c * 0.6) + 14 * c; blue = blue * (1 - c * 0.5) + 16 * c;
    if (y > 104 + hill(x, 1)) { red = 54; green = 26; blue = 26; }
    if (y > 114 + hill(x, 4)) { red = 24; green = 14; blue = 16; }
    out[y * SKY_W + x] = 0xff000000 | (Math.max(0, blue + grain) & 255) << 16 | (Math.max(0, green + grain) & 255) << 8 | (Math.max(0, Math.min(255, red + grain)) & 255);
  }
  const dark = (x: number, y: number) => { if (y >= 0 && y < SKY_H) out[y * SKY_W + ((x + SKY_W) % SKY_W)] = 0xff140e16; };
  for (const at of [70, 232, 396]) for (let y = 74; y < 120; y++) { const w = 2 + (y - 74) * 0.2; dark(Math.round(at - w), y); dark(Math.round(at + w), y); if (y % 9 === 0) for (let x = -w; x < w; x++) dark(Math.round(at + x), y); if (y < 79) for (let x = -4; x <= 4; x++) if (Math.abs(Math.hypot(x, y - 76) - 3.4) < 0.9) dark(at + x, y); }
  return out;
}

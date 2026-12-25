// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The pixel pictures of Kingdoms, all painted by this code: a small painter without soft edges, and with it the
 * trees, mountains, castles, villages, soldiers and faces. The land itself is put together in kingdomsLand.ts.
 */
export type RGB = [number, number, number];
export const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const mixed = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const pack = (c: RGB) => ((255 << 24) | ((c[2] & 255) << 16) | ((c[1] & 255) << 8) | (c[0] & 255)) >>> 0;
const known = new Map<string, number>();
export const ink = (s: string): number => { let v = known.get(s); if (v === undefined) { v = pack(hex(s)); known.set(s, v); } return v; };
export const inkOf = pack;
/** The same random numbers every time, so that a picture looks the same on every visit. */
export function rand(seed: number) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const LINE = '#1c1a24';
export class Pix {
  px: Uint32Array;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint32Array(w * h); }
  set(x: number, y: number, c: string | number) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = typeof c === 'number' ? c : ink(c); }
  get(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : 0; }
  rect(x: number, y: number, w: number, h: number, c: string | number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  line(x0: number, y0: number, x1: number, y1: number, c: string | number, t = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) this.rect(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), t, t, c); }
  oval(cx: number, cy: number, rx: number, ry: number, c: string | number) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.set(x, y, c); }
  /** A filled shape; `shade` may give each pixel its own colour. */
  poly(p: number[], c: string | number | ((x: number, y: number) => string | number)) {
    const n = p.length / 2; let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { y0 = Math.min(y0, p[i * 2 + 1]); y1 = Math.max(y1, p[i * 2 + 1]); }
    for (let y = Math.floor(y0); y <= y1; y++) {
      const xs: number[] = [], v = y + 0.5;
      for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2, ya = p[a + 1], yb = p[b + 1]; if ((ya <= v) !== (yb <= v)) xs.push(p[a] + (v - ya) / (yb - ya) * (p[b] - p[a])); }
      xs.sort((q, r) => q - r);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, typeof c === 'function' ? c(x, y) : c);
    }
  }
  put(s: Pix, x: number, y: number, flip = false) { x = Math.round(x); y = Math.round(y); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const c = s.px[j * s.w + (flip ? s.w - 1 - i : i)]; if (c) this.set(x + i, y + j, c); } }
  /** A dark line around everything that is painted. */
  edge(c: string | number = LINE): this {
    const v = typeof c === 'number' ? c : ink(c), o = this.px.slice();
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!o[y * this.w + x] && ((x && o[y * this.w + x - 1]) || (x < this.w - 1 && o[y * this.w + x + 1]) || (y && o[(y - 1) * this.w + x]) || (y < this.h - 1 && o[(y + 1) * this.w + x]))) this.px[y * this.w + x] = v;
    return this;
  }
  canvas(): HTMLCanvasElement {
    const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(this.px.buffer as ArrayBuffer), this.w, this.h), 0, 0);
    return c;
  }
}

/** Light, middle, dark and very dark of each kingdom's colour; the last row is for the free castles. */
export const COAT: [string, string, string, string][] = [['#6fa8ff', '#2f6be0', '#1c3f9e', '#122868'], ['#ff7d78', '#d92a38', '#94142a', '#5c0c1e'], ['#ffe07a', '#f0ac1c', '#b8740c', '#74440a'], ['#c3b9a8', '#8d8173', '#5f554c', '#3d3631']];
const STONE = ['#d9d5c9', '#b3ada2', '#8b867f', '#625e5d', '#44414a'];

// Small signs on banners: a stag, a lion, a sun, and a plain cross for the free ones.
const SIGNS = [
  ['#...#..', '##.##..', '.###...', '..##...', '..####.', '..#####', '..#..#.', '..#..#.'],
  ['.##....', '####..#', '.###..#', '######.', '.#####.', '.#####.', '.#..##.', '##..##.'],
  ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...', '.......'],
  ['.......', '...#...', '...#...', '.#####.', '...#...', '...#...', '...#...', '.......'],
];
export function sign(p: Pix, o: number, x: number, y: number, c = '#fff6dc') { SIGNS[o].forEach((r, j) => [...r].forEach((q, i) => { if (q === '#') p.set(x + i, y + j, c); })); }

export function fir(seed: number): Pix {
  const r = rand(seed), w = 17 + Math.floor(r() * 4), h = 24 + Math.floor(r() * 6), p = new Pix(w + 2, h + 2), m = (w + 1) / 2;
  p.rect(m - 1, h - 3, 3, 4, '#5a3a22');
  const tiers = 4;
  for (let t = tiers - 1; t >= 0; t--) {
    const top = 1 + t * (h - 9) / tiers, bot = top + (h - 9) / tiers + 5, half = (w / 2) * (0.42 + 0.58 * (t + 1) / tiers);
    for (let y = Math.floor(top); y < bot; y++) {
      const k = (y - top) / (bot - top), hw = half * k + 0.6;
      for (let x = Math.floor(m - hw); x <= m + hw; x++) {
        if (k > 0.75 && (x * 7 + t * 3) % 4 === 0) continue;
        const s = (x - m) / (hw + 0.1) + (r() - 0.5) * 0.7 + (k - 0.5) * 0.7;
        p.set(x, y, s < -0.75 ? '#5fae3c' : s < -0.2 ? '#38862f' : s < 0.45 ? '#1f6330' : '#12432c');
      }
    }
  }
  return p.edge('#0c2a22');
}
export function peak(seed: number, w: number, h: number): Pix {
  const r = rand(seed), p = new Pix(w + 2, h + 2), top = w * (0.4 + r() * 0.2);
  // The outline climbs to the top and falls again, a little ragged; a ridge parts the lit side from the dark one.
  const line = Array.from({ length: w }, (_, x) => { const k = x < top ? x / top : (w - 1 - x) / (w - 1 - top); return h * (k ** 0.88) + (r() - 0.5) * 3; });
  let ridge = top; const jag = Array.from({ length: w }, () => r() * 6);
  for (let y = 0; y < h; y++) {
    ridge += (r() - 0.42) * 2.2;
    for (let x = 0; x < w; x++) {
      const up = h - y; if (up > line[x]) continue;
      const lit = x < ridge, deep = line[x] - up, high = up / h, crack = Math.sin(x * 0.75 + y * (lit ? 0.55 : -0.55) + seed) + (r() - 0.5) * 0.9;
      const snow = high > 0.5 + jag[x] * 0.03 + (crack > 0.55 ? 0.12 : 0) - (lit ? 0.04 : 0);
      p.set(x + 1, y + 1, snow ? (lit ? (crack > 0.75 ? '#c9dcf0' : '#f6fbff') : crack > 0.2 ? '#7f9cc6' : '#b4cbe6') : lit ? (crack > 0.5 ? '#8f8078' : crack < -0.6 ? '#c3b3a2' : '#a99a8c') : crack > 0.35 ? '#4b4350' : deep < 2 ? '#5d5560' : '#6b616a');
    }
  }
  return p.edge('#2c2a3c');
}
export function rock(seed: number, w = 18): Pix {
  const r = rand(seed), h = Math.round(w * 0.62), p = new Pix(w + 2, h + 2);
  for (const [cx, cy, rx, ry] of [[w * 0.36, h * 0.52, w * 0.34, h * 0.48], [w * 0.7, h * 0.66, w * 0.28, h * 0.34]]) for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const d = (Math.abs(x - cx) / rx) ** 1.7 + (Math.abs(y - cy) / ry) ** 1.7; if (d > 1 || y >= h) continue;
    const s = (x - cx) / rx * 0.6 + (y - cy) / ry + (r() - 0.5) * 0.5;
    p.set(x + 1, y + 1, s < -0.6 ? '#dcd8d0' : s < -0.05 ? '#b1aca8' : s < 0.5 ? '#85818a' : '#5b5968');
  }
  return p.edge('#33313f');
}

// ---- buildings ----
function wall(p: Pix, x: number, y: number, w: number, h: number, round: boolean, r: () => number) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = round ? i / (w - 1) : 0.42 + (r() - 0.5) * 0.12, row = (y + j) >> 2, joint = (y + j) % 4 === 3 || (x + i + (row % 2) * 4) % 8 === 0;
    const s = Math.min(3, Math.max(0, Math.floor(k * 3.4 + (r() - 0.5) * 0.5)));
    p.set(x + i, y + j, STONE[joint ? Math.min(4, s + 1) : s]);
  }
}
function teeth(p: Pix, x: number, y: number, w: number, r: () => number) { wall(p, x - 1, y + 3, w + 2, 3, true, r); for (let i = 0; i < w + 2; i += 5) wall(p, x - 1 + i, y, Math.min(3, w + 2 - i), 3, false, r); p.rect(x - 1, y + 6, w + 2, 1, STONE[4]); }
function cone(p: Pix, x: number, y: number, w: number, h: number, c: typeof COAT[number]) {
  const m = x + w / 2;
  for (let j = 0; j < h; j++) { const hw = (w / 2 + 2) * ((j + 1) / h) ** 0.9; for (let i = Math.floor(m - hw); i < m + hw; i++) { const k = (i - m) / hw; p.set(i, y + j, (j % 4 === 3 && (i + (j >> 2)) % 3) ? (k < 0 ? c[1] : c[3]) : k < -0.45 ? c[0] : k < 0.25 ? c[1] : c[2]); } }
  p.rect(x - 2, y + h, w + 4, 1, c[3]);
}
function flag(p: Pix, x: number, y: number, c: typeof COAT[number], n: number) {
  p.rect(x, y, 1, 13, '#f0d9a0');
  for (let i = 0; i < 12; i++) { const d = Math.round(Math.sin(i * 0.75 + n * 1.6) * 1.1), hh = i > 8 ? 6 - (i - 8) * 1.5 : 6; for (let j = 0; j < hh; j++) p.set(x + 1 + i, y + d + j + (i > 8 ? (i - 8) * 0.7 : 0), j < 2 ? c[0] : j < 4 ? c[1] : c[2]); }
}
const slit = (p: Pix, x: number, y: number) => { p.rect(x, y, 2, 5, '#2a2631'); p.set(x + 1, y + 5, STONE[0]); };
function gate(p: Pix, x: number, y: number, w: number, h: number) {
  p.poly([x - 1, y + h, x - 1, y + 4, x + w / 2, y - 2, x + w + 1, y + 4, x + w + 1, y + h], STONE[0]);
  p.poly([x, y + h, x, y + 5, x + w / 2, y, x + w, y + 5, x + w, y + h], (i, j) => ((i - x) % 3 === 1 || (j - y) % 4 === 2 ? '#a4703a' : '#4a2c18'));
}
function banner(p: Pix, x: number, y: number, o: number) {
  const c = COAT[o]; p.rect(x - 1, y - 1, 13, 1, '#e8c55a');
  p.poly([x, y, x + 11, y, x + 11, y + 15, x + 5.5, y + 19, x, y + 15], (i) => (i < x + 2 ? c[0] : i > x + 9 ? c[2] : c[1]));
  sign(p, o, x + 2, y + 4);
}
export const CASTLE_W = 88, CASTLE_H = 92;
/** A castle, three tiles wide. `n` is the picture of the waving flags. */
export function castle(o: number, home: boolean, n: number): Pix {
  const p = new Pix(CASTLE_W, CASTLE_H), r = rand(home ? 5 : 9), c = COAT[o], b = CASTLE_H - 4;
  const tower = (x: number, y: number, w: number, roof: number, f: boolean) => { wall(p, x, y, w, b - y, true, r); teeth(p, x, y - 3, w, r); if (roof) cone(p, x + 1, y - 3 - roof, w - 2, roof + 2, c); if (f) flag(p, x + w / 2, y - 14 - roof, c, n); slit(p, x + w / 2 - 1, y + 9); };
  if (home) {
    wall(p, 30, 46, 32, b - 46, false, r);
    tower(35, 34, 18, 18, false); flag(p, 44, 2, c, n);
    tower(56, 38, 11, 0, false);
    tower(12, 46, 15, 14, true); tower(61, 46, 15, 14, true);
    wall(p, 25, 62, 38, b - 62, false, r); for (let x = 25; x < 63; x += 6) wall(p, x, 59, 4, 3, false, r);
    wall(p, 4, 66, 10, b - 68, true, r); for (const x of [4, 9]) wall(p, x, 63, 3, 3, false, r);
    wall(p, 74, 66, 10, b - 68, true, r); for (const x of [74, 80]) wall(p, x, 63, 3, 3, false, r);
    gate(p, 38, b - 16, 12, 16); banner(p, 38, 52, o);
  } else {
    tower(36, 40, 16, o < 3 ? 14 : 0, o < 3);
    tower(18, 56, 13, o < 3 ? 10 : 0, false); tower(57, 56, 13, o < 3 ? 10 : 0, false);
    wall(p, 29, 66, 30, b - 66, false, r); for (let x = 29; x < 58; x += 6) wall(p, x, 63, 4, 3, false, r);
    gate(p, 39, b - 14, 10, 14); if (o < 3) banner(p, 38, 53, o); else slit(p, 43, 58);
  }
  // Bushes at the foot of the walls, some of them in flower.
  const s = rand(33), a = home ? 4 : 16, z = home ? 84 : 72;
  for (let x = a; x < z; x += 4) if (Math.abs(x - 44) > 9) { const y = b + 1 - Math.floor(s() * 3); p.oval(x, y, 3.4, 2.6, '#1f6330'); p.oval(x - 1, y - 1, 2, 1.4, '#4c9c37'); if (s() < 0.5) { p.set(x + 1, y - 1, '#ff9fc0'); p.set(x - 2, y, '#ffe27a'); } }
  return p.edge();
}
function cottage(p: Pix, x: number, y: number, w: number, r: () => number) {
  const h = 9; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p.set(x + i, y + 8 + j, i % 7 === 0 || j === 0 ? '#7a4d2a' : r() < 0.2 ? '#d8c49c' : '#efdfb8');
  p.rect(x + w / 2 - 2, y + 12, 4, 5, '#5a351c'); p.rect(x + 2, y + 11, 2, 2, '#4a6a8a');
  p.poly([x - 2, y + 9, x + 3, y, x + w - 3, y, x + w + 2, y + 9], (i, j) => (r() < 0.22 ? '#a06a24' : j < y + 3 ? '#f2cf74' : i % 3 ? '#dba844' : '#c48a30'));
}
export function village(seed: number, mill: boolean): Pix {
  const p = new Pix(60, 46), r = rand(seed);
  const gx = mill ? 4 : 33; // a small field of wheat
  for (let j = 0; j < 10; j++) for (let i = 0; i < 24; i++) p.set(gx + i - (j >> 1), 32 + j, j % 3 === 2 ? '#a8761e' : r() < 0.35 ? '#fff09a' : '#e9bd3e');
  if (mill) {
    p.poly([33, 38, 36, 16, 46, 16, 49, 38], (i, j) => (i < 38 ? '#f3e7c8' : i > 44 ? '#a8895a' : j % 5 ? '#dcc598' : '#c4a873'));
    p.poly([34, 17, 41, 8, 48, 17], '#a3542a'); p.rect(39, 31, 4, 7, '#5a351c');
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { p.line(40, 17, 40 + dx * 13, 17 + dy * 13, '#6b4322', 2); for (let k = 5; k < 13; k++) for (let q = 1; q < 5; q++) p.set(40 + dx * k + q * dy * -dx, 17 + dy * k + q * 0 + (q > 2 ? dy : 0), (k + q) % 3 ? '#f4ecd6' : '#b59a6a'); }
    cottage(p, 12, 14, 16, r);
  } else { cottage(p, 6, 12, 17, r); cottage(p, 28, 16, 17, r); p.rect(15, 7, 3, 6, '#8b867f'); }
  for (let i = 2; i < 24; i += 5) { p.rect(i + (mill ? 30 : 0), 38, 2, 5, '#9a6a3a'); p.rect(i + (mill ? 30 : 0), 39, 5, 1, '#b98450'); }
  return p.edge('#2a2018');
}
/** The little flag that tells whose village it is. */
export function pennant(o: number, n: number): Pix { const p = new Pix(16, 17); flag(p, 1, 2, COAT[o], n); p.rect(1, 12, 1, 4, '#f0d9a0'); return p.edge(); }
export function ruin(seed: number): Pix {
  const p = new Pix(50, 52), r = rand(seed);
  wall(p, 15, 10, 17, 36, true, r); wall(p, 14, 7, 4, 4, false, r); wall(p, 21, 6, 4, 5, false, r); wall(p, 28, 9, 5, 3, false, r);
  wall(p, 33, 28, 9, 18, true, r); wall(p, 5, 34, 9, 12, true, r); p.rect(35, 26, 3, 3, STONE[1]);
  p.poly([20, 46, 20, 37, 23.5, 33, 27, 37, 27, 46], '#241f2b'); slit(p, 22, 17);
  for (let k = 0; k < 70; k++) { const x = 15 + Math.floor(r() * 26), y = 12 + Math.floor(r() ** 0.7 * 34); if (p.get(x, y) && Math.sin(x * 0.9) + Math.sin(y * 0.4 + x) > 0.3) { p.set(x, y, '#3f8a33'); p.set(x, y + 1, '#1f6330'); p.set(x + 1, y, '#66b23e'); } }
  for (const [x, y] of [[2, 46], [40, 45], [30, 47], [12, 47]]) { p.oval(x + 3, y, 3.2, 2.2, STONE[2]); p.rect(x + 1, y - 2, 3, 1, STONE[0]); }
  return p.edge();
}
export function bridge(across: boolean): Pix {
  const p = new Pix(36, 34), r = rand(3);
  if (across) {
    wall(p, 2, 14, 32, 14, false, r); p.oval(18, 29, 8, 8, '#17407e'); p.rect(0, 30, 36, 4, 0);
    for (let y = 9; y < 18; y++) for (let x = 0; x < 36; x++) p.set(x, y, r() < 0.3 ? '#b98f55' : r() < 0.5 ? '#eccb8c' : '#d8b273');
    wall(p, 2, 6, 32, 3, false, r); wall(p, 2, 17, 32, 3, false, r); for (const x of [0, 30]) for (const y of [2, 13]) wall(p, x, y, 6, 8, true, r);
  } else {
    for (let y = 0; y < 34; y++) for (let x = 12; x < 25; x++) p.set(x, y, r() < 0.3 ? '#b98f55' : r() < 0.5 ? '#eccb8c' : '#d8b273');
    wall(p, 9, 2, 4, 30, true, r); wall(p, 24, 2, 4, 30, true, r); for (const x of [7, 23]) for (const y of [0, 25]) wall(p, x, y, 6, 8, true, r);
  }
  return p.edge('#2f2b38');
}
export function ship(): Pix {
  const p = new Pix(40, 42);
  p.rect(19, 4, 2, 28, '#6b4322'); p.rect(9, 12, 1, 18, '#6b4322');
  for (const [x, y, w, h] of [[12, 8, 17, 9], [10, 18, 21, 11], [4, 14, 10, 10]]) p.poly([x, y, x + w, y, x + w - 2, y + h / 2, x + w, y + h, x, y + h, x + 2, y + h / 2], (i) => (i < x + w * 0.35 ? '#fffdf2' : i < x + w * 0.75 ? '#e8dcbd' : '#bfae8a'));
  p.poly([2, 30, 38, 28, 33, 39, 8, 39], (_, y) => (y < 32 ? '#e0a050' : y % 3 ? '#9a5a28' : '#6e3c1a'));
  flag(p, 20, 1, COAT[0], 1);
  return p.edge();
}

// ---- soldiers ----
const SKIN = ['#ffd9b0', '#e6a878', '#b9744c'], STEEL = ['#f4f8ff', '#b9c4d6', '#7d899f', '#4d566b'];
export const MAN_W = 34, MAN_H = 36;
/** A soldier who looks to the right. `f` is the step of the walk, 0 or 1. */
export function man(k: 's' | 'a' | 'k' | 'r' | 'h', o: number, f = 0): Pix {
  const p = new Pix(MAN_W, MAN_H), c = COAT[o], b = 33;
  if (k === 'r' || k === 'h') {
    const coat = k === 'h' ? ['#ffffff', '#d5d9e4', '#9aa2b8'] : ['#c98a52', '#9a5f30', '#66391b'], l = f ? 2 : 0;
    // The horse: tail, legs, body, neck and head.
    p.line(5, 19, 3, 27, k === 'h' ? '#aab0c4' : '#3d2212', 2);
    for (const [x, d, s] of [[8, -l, 2], [12, l, 1], [21, -l, 2], [24, l, 1]]) { p.line(x, 24, x + d, b - 1, coat[s], 2); p.rect(x + d, b - 1, 3, 1, '#2a2230'); }
    p.oval(15.5, 21, 10, 4.6, coat[1]); p.oval(14, 19.5, 8, 2.4, coat[0]);
    p.poly([21, 21, 23, 11, 28, 9, 27, 18, 25, 23], coat[1]); p.poly([24, 8, 28, 7, 33, 13, 31, 16, 26, 14], coat[1]); p.line(24, 9, 28, 8, coat[0]); p.set(25, 6, coat[1]); p.set(29, 10, '#1c1a24'); p.rect(31, 14, 2, 1, coat[2]);
    p.line(22, 10, 21, 18, k === 'h' ? '#8d95ad' : '#3d2212', 2);
    // The cloth over its back, and the rider.
    p.poly([9, 17, 20, 17, 21, 26, 8, 26], (x, y) => (y > 24 ? '#ffe08a' : x < 11 ? c[0] : x > 17 ? c[2] : c[1])); sign(p, o, 11, 18);
    p.rect(12, 9, 7, 8, STEEL[1]); p.rect(12, 9, 2, 8, STEEL[0]); p.rect(17, 9, 2, 8, STEEL[2]); p.rect(14, 16, 4, 6, STEEL[2]);
    p.poly([11, 9, 13, 9, 11, 19, 6, 18], c[2]); p.line(11, 9, 7, 17, c[1], 2);
    p.rect(12, 2, 7, 7, STEEL[1]); p.rect(12, 2, 3, 6, STEEL[0]); p.rect(16, 4, 3, 2, '#22202c'); p.rect(13, 0, 4, 2, c[1]);
    if (k === 'h') {
      p.rect(10, 0, 1, 18, '#f0d9a0'); for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) if (i < 7 || Math.abs(j - 3.5) > i - 6.5) p.set(9 - i, 1 + j + (i > 3 && i < 7 ? 1 : 0), j < 2 ? c[0] : j < 6 ? c[1] : c[2]);
      p.rect(16, 4, 3, 4, SKIN[0]); p.set(17, 5, '#1c1a24'); p.rect(12, 1, 7, 2, '#ffd34d'); for (const x of [12, 15, 18]) p.set(x, 0, '#fff0a8');
    }
    else { p.line(20, 13, 32, 3, '#c79a5e'); p.rect(32, 2, 2, 2, STEEL[0]); }
    return p.edge();
  }
  const l = f ? 2 : 0, x = 11;
  p.rect(x + 2 - l, b - 6, 3, 7, '#4a3524'); p.rect(x + 7 + l, b - 6, 3, 7, '#3a2a20'); p.rect(x + 2 - l, b, 4, 1, '#241a18'); p.rect(x + 7 + l, b, 4, 1, '#241a18');
  if (k === 'a') {
    p.poly([x + 1, 16, x + 11, 16, x + 12, 28, x, 28], (i) => (i < x + 3 ? '#62b04a' : i > x + 8 ? '#246335' : '#3a8a3c')); p.rect(x, 22, 12, 2, c[1]); p.set(x + 6, 22, '#ffe08a');
    p.oval(x + 6, 11, 5.5, 6, '#3a8a3c'); p.oval(x + 5, 9, 3.5, 3.5, '#62b04a'); p.rect(x + 6, 9, 5, 5, SKIN[0]); p.rect(x + 6, 13, 4, 2, SKIN[1]); p.set(x + 9, 11, '#1c1a24'); p.set(x, 5, '#62b04a');
    p.line(x + 10, 18, x + 17, 18, SKIN[1], 2);
    for (let i = -10; i <= 10; i++) p.rect(x + 20 - Math.round((i * i) / 18), 18 + i, 2, 1, '#8a5a2c'); p.line(x + 14, 9, x + 14, 27, '#f3ecd8'); p.rect(x + 8, 18, 14, 1, '#d9d2bf'); p.rect(x + 22, 17, 1, 3, STEEL[0]);
    p.rect(x - 2, 14, 3, 9, '#8a5a2c'); p.rect(x - 2, 12, 1, 2, '#fff'); p.rect(x, 12, 1, 2, c[0]);
    return p.edge();
  }
  const big = k === 'k';
  p.rect(x + 1, 15, 10, 13, big ? STEEL[1] : c[1]); p.rect(x + 1, 15, 3, 13, big ? STEEL[0] : c[0]); p.rect(x + 9, 15, 2, 13, big ? STEEL[2] : c[2]);
  if (big) { p.rect(x + 3, 18, 7, 11, c[1]); p.rect(x + 3, 18, 2, 11, c[0]); p.rect(x - 1, 14, 4, 5, STEEL[0]); p.rect(x + 9, 14, 4, 5, STEEL[2]); }
  p.rect(x + 1, 23, 10, 2, '#5a351c'); p.set(x + 6, 23, '#ffe08a');
  p.rect(x + 1, 5, 10, 9, STEEL[1]); p.rect(x + 1, 5, 4, 8, STEEL[0]); p.rect(x + 3, 3, 6, 2, STEEL[1]);
  if (big) { p.rect(x + 5, 8, 6, 2, '#1c1a24'); p.rect(x + 7, 11, 1, 2, '#1c1a24'); p.rect(x + 9, 11, 1, 2, '#1c1a24'); p.poly([x - 1, 6, x + 1, 1, x + 8, 0, x + 7, 3, x + 2, 4], c[1]); p.rect(x + 1, 1, 5, 1, c[0]); }
  else { p.rect(x + 6, 8, 5, 5, SKIN[0]); p.rect(x + 6, 12, 5, 2, SKIN[1]); p.set(x + 9, 10, '#1c1a24'); p.rect(x, 7, 12, 1, STEEL[2]); }
  if (big) { p.line(x + 13, 21, x + 21, 5, STEEL[0], 2); p.line(x + 14, 21, x + 22, 6, STEEL[2]); p.line(x + 10, 18, x + 16, 23, '#e8c55a', 2); p.rect(x + 11, 21, 3, 3, SKIN[1]); }
  else { p.rect(x + 14, 3, 1, 30, '#a4703a'); p.rect(x + 15, 3, 1, 30, '#6b4322'); p.poly([x + 12.5, 5, x + 15, -1, x + 17.5, 5, x + 15, 8], STEEL[0]); p.rect(x + 15, 2, 2, 4, STEEL[2]); p.rect(x + 12, 19, 4, 3, SKIN[1]); }
  // The shield on the arm that is nearer to us.
  p.poly([x - 4, 17, x + 5, 17, x + 5, 25, x + 0.5, 30, x - 4, 25], (i) => (i < x - 2 ? c[0] : i > x + 3 ? c[2] : c[1])); p.rect(x - 4, 16, 9, 1, '#e8dcbd'); sign(p, o, x - 3, 18);
  return p.edge();
}

// ---- the face of a hero ----
export function portrait(o: number, who: number): Pix {
  const S = 72, p = new Pix(S, S), c = COAT[o], r = rand(o * 7 + who + 1), lady = (o === 0 && who === 1) || (o === 1 && who === 1) || (o === 2 && who !== 1);
  const HAIR = [['#c98a4a', '#8a5226', '#542c14'], ['#f0cf7a', '#c99a3c', '#8a6220'], ['#6a4a3c', '#3c2822', '#1f1518'], ['#e08a4a', '#b0502a', '#702c1a']][(o * 2 + who * 3) % 4];
  const back = hex(c[2]), glow = hex(c[0]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = Math.max(0, 1 - Math.hypot(x - 26, y - 24) / 52), t = Math.floor(k * 6 + ((x + y) & 1) * 0.5) / 6; p.set(x, y, pack(mixed(back, glow, t * 0.55))); }
  const hair = (x: number, y: number) => { const w = Math.sin(x * 0.55 + Math.sin(y * 0.22) * 2.4) + (r() - 0.5) * 0.4 - (x - 30) * 0.03; return HAIR[w > 0.35 ? 0 : w > -0.55 ? 1 : 2]; };
  // Hair behind the head.
  if (lady) p.poly([19, 24, 24, 10, 38, 5, 51, 11, 55, 26, 56, 44, 60, 58, 48, 62, 24, 62, 12, 57, 17, 42], hair);
  else p.poly([20, 24, 22, 12, 36, 6, 50, 12, 53, 26, 52, 38, 47, 44, 24, 42, 19, 34], hair);
  // Neck, cloak and the steel on the shoulders.
  p.poly([29, 40, 45, 40, 47, 56, 27, 56], (x, y) => (y < 47 ? SKIN[2] : x < 35 ? SKIN[1] : SKIN[2]));
  p.poly([2, 72, 6, 60, 20, 54, 30, 53, 37, 60, 45, 53, 56, 54, 67, 60, 71, 72], (x, y) => { const f = Math.sin(x * 0.42 + y * 0.12) + (r() - 0.5) * 0.3; return x < 24 ? STEEL[f > 0.3 ? 0 : f > -0.5 ? 1 : 2] : f > 0.45 ? c[0] : f > -0.5 ? c[1] : c[2]; });
  p.poly([25, 51, 31, 49, 38, 57, 45, 49, 51, 51, 46, 61, 38, 66, 29, 61], (x, y) => (y > 60 ? STEEL[2] : x < 36 ? STEEL[0] : STEEL[1]));
  for (const x of [8, 14, 20]) p.rect(x, 64 + (x % 3), 2, 2, '#e8c55a');
  p.oval(38, 63, 5, 5, '#8a5a10'); p.oval(37.5, 62.5, 4, 4, '#ffd34d'); sign(p, o, 35, 59, '#7a4a08');
  // The face, turned a little to the right.
  p.poly([24, 20, 30, 13, 44, 13, 49, 20, 49.500, 30, 47, 39, 41, 46, 36, 46.500, 29, 41, 25, 32], (x, y) => { const k = (x - 25) / 24 + (y - 26) / 60 + (((x + y) & 1) - 0.5) * 0.06; return k < 0.2 ? SKIN[1] : k < 0.86 ? SKIN[0] : SKIN[1]; });
  p.poly([24, 26, 27, 26, 30, 40, 36, 46, 30, 42, 26, 35], SKIN[1]); p.oval(24, 30, 2.4, 4, SKIN[1]); p.rect(23, 29, 2, 3, SKIN[2]);
  p.line(41, 26, 44, 34, SKIN[1], 1); p.rect(40, 34, 5, 1, SKIN[2]); p.rect(41, 35, 3, 1, SKIN[1]);
  for (const [x, w] of [[30, 7], [42, 6]] as [number, number][]) {
    p.rect(x, 25, w, 4, '#ffffff'); p.rect(x, 24, w, 1, '#2b1c1c'); p.rect(x + w - 1, 28, 1, 1, SKIN[1]); p.rect(x, 28, 1, 1, SKIN[1]);
    p.rect(x + 3, 25, 3, 4, ['#2f7fd0', '#4a8a4a', '#7a4a24'][o]); p.rect(x + 4, 26, 1, 2, '#14121c'); p.set(x + 4, 25, '#ffffff'); p.rect(x - 1, 20, w + 1, lady ? 1 : 2, HAIR[2]); p.rect(x + 1, 29, w - 2, 1, SKIN[1]);
  }
  if (lady) { p.rect(36, 39, 7, 1, '#b8434a'); p.rect(37, 40, 5, 1, '#e0686a'); p.rect(38, 38, 4, 1, '#d2555a'); p.oval(30, 35, 2.5, 1.5, '#f6b394'); p.oval(46, 34, 1.500, 1.5, '#f6b394'); }
  else { p.rect(36, 39, 8, 1, '#7a3a30'); p.rect(38, 40, 5, 1, '#c98468'); p.rect(38, 43, 4, 1, SKIN[1]); if ((o + who) % 2) p.poly([28, 38, 33, 41, 36, 41, 37, 42, 43, 42, 45, 40, 47, 36, 46, 43, 41, 49, 35, 49, 30, 44], hair); }
  // Hair over the forehead, and a crown for the one who wears it.
  if (lady) p.poly([20, 34, 21, 18, 28, 8, 40, 5, 50, 11, 54, 24, 52, 34, 49, 22, 42, 14, 33, 18, 27, 24, 25, 36, 22, 44, 17, 46], hair);
  else p.poly([21, 32, 20, 18, 26, 9, 37, 4, 48, 8, 53, 19, 51, 28, 48, 19, 43, 16, 40, 20, 36, 15, 32, 21, 29, 17, 27, 25, 25, 24, 25, 33], hair);
  if (o === 2 && !who) { p.poly([25, 13, 24, 3, 30, 8, 37, 0, 43, 8, 50, 3, 49, 14, 37, 10], (x, y) => (y < 5 ? '#fff0a8' : x % 5 ? '#ffd34d' : '#d9971c')); p.rect(36, 6, 3, 3, '#e0384a'); }
  return p;
}
/** The head of a soldier for the places of an army, in a small frame. */
export function bust(k: 's' | 'a' | 'k' | 'r' | 'h', o: number): Pix {
  const p = new Pix(24, 24), c = COAT[o], m = man(k, o), dx = k === 'r' ? 9 : k === 'h' ? 8 : 8, dy = k === 'a' ? 3 : k === 'r' ? 1 : 0;
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) p.set(x, y, pack(mixed(hex(c[3]), hex(c[2]), y / 30)));
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const v = m.get(x + dx, y + dy); if (v) p.set(x, y, v); }
  return p;
}
const ICONS: Record<string, [string[], Record<string, string>]> = {
  gold: [['....#####...', '...#yYYYo#..', '...#oyyyo#..', '..#######...', '.#yYYYo####.', '.#oyyyo#Yo#.', '.#######yo#.', '#yYYYo#yYYo#', '#oyyyo#oyyo#', '#ooooo#oooo#', '.##########.', '............'], { '#': '#5c3608', y: '#ffd34d', Y: '#fff2a8', o: '#d9931c' }],
  castle: [['#.##.##.#...', '#s##s##s#...', '#sssssss#...', '.#Ssssd#....', '.#Ssssd#....', '.#S##sd#....', '.#S##sd#....', '.#Ssssd#....', '#Sssssdd#...', '#Ss###sd#...', '#Ss###sd#...', '#########...'], { '#': '#2f2b38', s: '#c8c3b8', S: '#f0ede4', d: '#7d7880' }],
  army: [['#..........#', '##........##', '.w#......#w.', '..w#....#w..', '...w#..#w...', '....w##w....', '.....ww.....', '....w##w....', '.y.w#..#w.y.', '..yy....yy..', '.b.y....y.b.', 'b..........b'], { '#': '#8d99b0', w: '#f4f8ff', y: '#ffd34d', b: '#a4703a' }],
};
export function icon(name: 'gold' | 'castle' | 'army'): Pix { const [rows, pal] = ICONS[name], p = new Pix(12, 12); rows.forEach((r, y) => [...r].forEach((q, x) => { if (pal[q]) p.set(x, y, pal[q]); })); return p; }
export function crest(o: number): Pix { const p = new Pix(19, 22), c = COAT[o]; p.poly([1, 1, 18, 1, 18, 13, 9.5, 21, 1, 13], '#e8c55a'); p.poly([3, 3, 16, 3, 16, 12, 9.5, 18.5, 3, 12], (x) => (x < 6 ? c[0] : x > 13 ? c[2] : c[1])); sign(p, o, 6, 6); return p.edge(); }

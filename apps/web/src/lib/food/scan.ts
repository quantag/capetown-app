// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The reckoning around the models that read a receipt: a picture into the numbers they take, their answers into
 * boxes around lines of text and into letters. Nothing here needs a browser. It runs in ./readWorker.ts.
 */
export interface Picture { w: number; h: number; rgba: Uint8ClampedArray }
export interface Point { x: number; y: number }
/** A line of text on the photo: its corners from the upper left one, clockwise as the text is read. */
export type Quad = [Point, Point, Point, Point];
/** A line that was read. `x0`, `y0` is the middle of its left end, `x1`, `y1` of its right end, `h` its height. */
export interface Line { text: string; sure: number; x0: number; y0: number; x1: number; y1: number; h: number }

const LINE_H = 48, LINE_MIN = 320, LINE_MAX = 2400;
const MEAN = [0.485, 0.456, 0.406], DEV = [0.229, 0.224, 0.225];

/** The colours at a place between points, mixed of its four neighbours; outside the picture its edge goes on. */
function at(p: Picture, x: number, y: number, out: number[]): void {
  const cx = Math.min(p.w - 1, Math.max(0, x)), cy = Math.min(p.h - 1, Math.max(0, y));
  const x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(p.w - 1, x0 + 1), y1 = Math.min(p.h - 1, y0 + 1), fx = cx - x0, fy = cy - y0;
  const a = (y0 * p.w + x0) * 4, b = (y0 * p.w + x1) * 4, c = (y1 * p.w + x0) * 4, d = (y1 * p.w + x1) * 4;
  for (let k = 0; k < 3; k++) out[k] = (p.rgba[a + k] * (1 - fx) + p.rgba[b + k] * fx) * (1 - fy) + (p.rgba[c + k] * (1 - fx) + p.rgba[d + k] * fx) * fy;
}

/** The picture as the model that finds lines takes it: blue, green, red, each as a plane of its own. */
export function toFind(p: Picture): Float32Array {
  const n = p.w * p.h, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (p.rgba[i * 4 + 2 - c] / 255 - MEAN[c]) / DEV[c];
  return out;
}

/**
 * The boxes around the text, from the model's map of how likely each point is text. Points that touch are one line;
 * the box is the smallest one that holds them at any angle up to 45 degrees, and then a little larger, because the
 * model marks only the core of a line. `kx`, `ky` put them into the larger picture that is read.
 */
export function boxes(map: Float32Array, w: number, h: number, kx: number, ky: number): Quad[] {
  const seen = new Uint8Array(w * h), out: Quad[] = [], stack: number[] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] <= 0.3) continue;
    // The points of this line; of each row of points only the ends are kept, they are the outline that matters.
    const left = new Map<number, number>(), right = new Map<number, number>();
    let count = 0, total = 0;
    seen[start] = 1; stack.push(start);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      count++; total += map[i];
      if (!(left.get(y)! <= x)) left.set(y, x);
      if (!(right.get(y)! >= x)) right.set(y, x);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < map.length && !seen[j] && map[j] > 0.3) { seen[j] = 1; stack.push(j); }
    }
    if (count < 12 || total / count < 0.5) continue;
    const edge: Point[] = [];
    for (const [y, x] of left) edge.push({ x, y }, { x: right.get(y)! + 1, y });
    for (const [y, x] of left) edge.push({ x, y: y + 1 }, { x: right.get(y)! + 1, y: y + 1 });
    let best: { area: number; c: number; s: number; a0: number; a1: number; b0: number; b1: number } | undefined;
    for (let deg = -45; deg <= 45; deg++) {
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const q of edge) { const a = q.x * c + q.y * s, b = q.y * c - q.x * s; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
      const area = (a1 - a0) * (b1 - b0);
      // Nearly the same box at a smaller angle is the better one: a short word has no clear direction.
      if (!best || area < best.area * (Math.abs(deg) < Math.abs(Math.atan2(best.s, best.c) * 57.3) ? 1.01 : 0.99)) best = { area, c, s, a0, a1, b0, b1 };
    }
    const { c, s } = best!, grow = ((best!.a1 - best!.a0) * (best!.b1 - best!.b0) * 0.8) / (best!.a1 - best!.a0 + best!.b1 - best!.b0);
    const a0 = best!.a0 - grow, a1 = best!.a1 + grow, b0 = best!.b0 - grow, b1 = best!.b1 + grow;
    const point = (a: number, b: number): Point => ({ x: (a * c - b * s) * kx, y: (a * s + b * c) * ky });
    out.push([point(a0, b0), point(a1, b0), point(a1, b1), point(a0, b1)]);
  }
  return out;
}
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const widthOf = (q: Quad): number => far(q[0], q[1]);
export const heightOf = (q: Quad): number => far(q[0], q[3]);

/** One line cut out of the picture, straightened, as the model that reads takes it: 48 points high. */
export function toRead(p: Picture, q: Quad): { data: Float32Array; w: number } {
  const text = Math.min(LINE_MAX, Math.max(8, Math.round((widthOf(q) / Math.max(1, heightOf(q))) * LINE_H))), w = Math.max(LINE_MIN, text);
  const data = new Float32Array(3 * LINE_H * w), c = [0, 0, 0];
  const ux = (q[1].x - q[0].x) / text, uy = (q[1].y - q[0].y) / text, vx = (q[3].x - q[0].x) / LINE_H, vy = (q[3].y - q[0].y) / LINE_H;
  // A line much larger than 48 points is looked at in several places per point, or thin strokes would be missed.
  const n = Math.min(4, Math.max(1, Math.round(Math.hypot(vx, vy))));
  for (let y = 0; y < LINE_H; y++) for (let x = 0; x < text; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = x + (i + 0.5) / n, v = y + (j + 0.5) / n;
      at(p, q[0].x + u * ux + v * vx - 0.5, q[0].y + u * uy + v * vy - 0.5, c); r += c[0]; g += c[1]; b += c[2];
    }
    const k = y * w + x, z = 127.5 * n * n;
    data[k] = b / z - 1; data[LINE_H * w + k] = g / z - 1; data[2 * LINE_H * w + k] = r / z - 1;
  }
  return { data, w };
}

/** The model's answer as text: for each step the likeliest letter; the same one again is the same letter, number 0 is none. */
export function letters(probs: Float32Array, steps: number, kinds: number, alphabet: string[]): { text: string; sure: number } {
  let text = '', sum = 0, count = 0, last = 0;
  for (let t = 0; t < steps; t++) {
    let k = 0, best = -1;
    for (let j = 0; j < kinds; j++) if (probs[t * kinds + j] > best) { best = probs[t * kinds + j]; k = j; }
    if (k && k !== last) { text += alphabet[k] ?? ''; sum += best; count++; }
    last = k;
  }
  return { text: text.replace(/[\s\u3000]+/g, ' ').trim(), sure: count ? sum / count : 0 };
}
/** The file of letters: its first line stands for "none", and the blank is not in it. */
export const alphabetOf = (file: string): string[] => [...file.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' '];

/** The picture turned by quarter turns, clockwise. */
export function turn(p: Picture, quarters: 1 | 2 | 3): Picture {
  const [w, h] = quarters === 2 ? [p.w, p.h] : [p.h, p.w], from = new Uint32Array(p.rgba.buffer, p.rgba.byteOffset, p.w * p.h), to = new Uint32Array(w * h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const [nx, ny] = quarters === 1 ? [p.h - 1 - y, x] : quarters === 2 ? [p.w - 1 - x, p.h - 1 - y] : [y, p.w - 1 - x];
    to[ny * w + nx] = from[y * p.w + x];
  }
  return { w, h, rgba: new Uint8ClampedArray(to.buffer) };
}

/** The picture made smaller for the model that finds lines: each side a multiple of 32, the long one at most `side`. */
export function shrink(p: Picture, side: number): Picture {
  const k = Math.min(1, side / Math.max(p.w, p.h)), w = Math.max(32, Math.round((p.w * k) / 32) * 32), h = Math.max(32, Math.round((p.h * k) / 32) * 32);
  const rgba = new Uint8ClampedArray(w * h * 4), c = [0, 0, 0], n = Math.min(4, Math.max(1, Math.round(p.w / w)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { at(p, ((x + (i + 0.5) / n) * p.w) / w - 0.5, ((y + (j + 0.5) / n) * p.h) / h - 0.5, c); r += c[0]; g += c[1]; b += c[2]; }
    const o = (y * w + x) * 4, z = n * n;
    rgba[o] = r / z; rgba[o + 1] = g / z; rgba[o + 2] = b / z; rgba[o + 3] = 255;
  }
  return { w, h, rgba };
}

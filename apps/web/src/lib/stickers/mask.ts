// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What of a photo belongs to a sticker: one byte for every point, 255 stays and 0 goes. Pure work on numbers, tested
 * without a browser (test/stickers.test.ts).
 */
export interface Mask { w: number; h: number; a: Uint8ClampedArray }
export const fullMask = (w: number, h: number): Mask => ({ w, h, a: new Uint8ClampedArray(w * h).fill(255) });
export const copyMask = (m: Mask): Mask => ({ ...m, a: m.a.slice() });

export type ShapeKind = 'circle' | 'square' | 'heart' | 'star';
/** Where a shape lies on the photo: its middle and half its width, as parts of the photo's shorter side. */
export interface Shape { kind: ShapeKind; x: number; y: number; r: number }
/** Whether a point (-1..1 from the middle) is in a shape. */
function inside(kind: ShapeKind, x: number, y: number): boolean {
  if (kind === 'circle') return x * x + y * y <= 1;
  if (kind === 'square') { const c = 0.24, dx = Math.max(0, Math.abs(x) - (1 - c)), dy = Math.max(0, Math.abs(y) - (1 - c)); return dx * dx + dy * dy <= c * c; }
  if (kind === 'heart') { const u = x * 1.18, v = 0.2 - y * 1.16, k = u * u + v * v - 1; return k * k * k - u * u * v * v * v <= 0; }
  // A star of five points with a fat middle.
  const a = Math.atan2(x, -y), part = (2 * Math.PI) / 5, t = Math.abs(((a % part) + part + part / 2) % part - part / 2), out = 1, inn = 0.56;
  // The edge between a point (angle 0) and a notch (angle part/2), as a straight line.
  const x2 = inn * Math.sin(part / 2), y2 = inn * Math.cos(part / 2), d = Math.hypot(x, y), px = d * Math.sin(t), py = d * Math.cos(t);
  return (x2 - 0) * (py - out) - (y2 - out) * (px - 0) <= 0;
}
export function shapeMask(w: number, h: number, s: Shape): Mask {
  const m: Mask = { w, h, a: new Uint8ClampedArray(w * h) }, side = Math.min(w, h), r = Math.max(1, s.r * side), cx = s.x * w, cy = s.y * h;
  const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(h, Math.ceil(cy + r + 1)), x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(w, Math.ceil(cx + r + 1));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    // Four looks inside each point make the edge smooth.
    let n = 0;
    for (const dy of [0.25, 0.75]) for (const dx of [0.25, 0.75]) if (inside(s.kind, (x + dx - cx) / r, (y + dy - cy) / r)) n++;
    m.a[y * w + x] = (n * 255) / 4;
  }
  return m;
}

/** The mean of every point's neighbourhood, `r` points to each side; the same time for any r. */
function mean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const across = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let sum = 0, n = 0; const o = y * w;
    for (let x = 0; x < Math.min(r, w); x++) { sum += src[o + x]; n++; }
    for (let x = 0; x < w; x++) { if (x + r < w) { sum += src[o + x + r]; n++; } if (x - r - 1 >= 0) { sum -= src[o + x - r - 1]; n--; } across[o + x] = sum / n; }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let y = 0; y < Math.min(r, h); y++) { sum += across[y * w + x]; n++; }
    for (let y = 0; y < h; y++) { if (y + r < h) { sum += across[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { sum -= across[(y - r - 1) * w + x]; n--; } out[y * w + x] = sum / n; }
  }
  return out;
}

/** The model's answer (a square of `side` points) laid over a photo of w x h points. */
export function spread(raw: Float32Array, side: number, w: number, h: number): Float32Array {
  let lo = Infinity, hi = -Infinity;
  for (const v of raw) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  // Nothing stands out anywhere: the photo has no subject the model can see.
  const flat = !(hi - lo > 0.1) || hi < 0.3, span = hi - lo, out = new Float32Array(w * h);
  if (flat) return out;
  const at = (x: number, y: number) => { const v = raw[y * side + x]; return Number.isFinite(v) ? (v - lo) / span : 0; };
  for (let y = 0; y < h; y++) {
    const fy = Math.min(side - 1, Math.max(0, ((y + 0.5) * side) / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(side - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(side - 1, Math.max(0, ((x + 0.5) * side) / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(side - 1, x0 + 1), tx = fx - x0;
      out[y * w + x] = (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) + (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty;
    }
  }
  return out;
}

/**
 * The model sees the photo small, so its edge is soft and a little beside the real one. This pulls the edge to where
 * the photo itself changes (a guided filter over its brightness), makes it firm, and drops specks that stand apart.
 */
export function subjectMask(raw: Float32Array, side: number, rgba: Uint8ClampedArray, w: number, h: number): Mask {
  const p = spread(raw, side, w, h), n = w * h, g = new Float32Array(n), r = Math.max(2, Math.round(Math.max(w, h) / side) * 3), eps = 0.0008;
  for (let i = 0; i < n; i++) g[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114) / 255;
  const mul = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o; };
  const mg = mean(g, w, h, r), mp = mean(p, w, h, r), gg = mean(mul(g, g), w, h, r), gp = mean(mul(g, p), w, h, r), a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (gp[i] - mg[i] * mp[i]) / (gg[i] - mg[i] * mg[i] + eps); b[i] = mp[i] - a[i] * mg[i]; }
  const ma = mean(a, w, h, r), mb = mean(b, w, h, r), m: Mask = { w, h, a: new Uint8ClampedArray(n) };
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.max(0, (ma[i] * g[i] + mb[i] - 0.35) / 0.3)); m.a[i] = Math.round(v * v * (3 - 2 * v) * 255); }
  return withoutSpecks(m);
}

/** Takes away pieces that are small beside the largest one, and fills small holes. */
export function withoutSpecks(m: Mask, least = 0.03): Mask {
  const { w, h } = m, n = w * h, out = copyMask(m);
  for (const hole of [false, true]) {
    const seen = new Uint8Array(n), stack = new Int32Array(n), pieces: { from: number; size: number }[] = [], order = new Int32Array(n);
    let put = 0;
    const is = (i: number) => (out.a[i] >= 128) !== hole;
    for (let s = 0; s < n; s++) {
      if (seen[s] || !is(s)) continue;
      const from = put; let top = 0; stack[top++] = s; seen[s] = 1;
      while (top) {
        const i = stack[--top], x = i % w; order[put++] = i;
        if (x > 0 && !seen[i - 1] && is(i - 1)) { seen[i - 1] = 1; stack[top++] = i - 1; }
        if (x < w - 1 && !seen[i + 1] && is(i + 1)) { seen[i + 1] = 1; stack[top++] = i + 1; }
        if (i >= w && !seen[i - w] && is(i - w)) { seen[i - w] = 1; stack[top++] = i - w; }
        if (i < n - w && !seen[i + w] && is(i + w)) { seen[i + w] = 1; stack[top++] = i + w; }
      }
      pieces.push({ from, size: put - from });
    }
    const most = Math.max(0, ...pieces.map((p) => p.size));
    // A hole is judged by the whole picture: the space between an arm and a body is no small hole.
    const limit = hole ? n * 0.0006 : most * least;
    for (const p of pieces) if (p.size < limit) for (let k = p.from; k < p.from + p.size; k++) out.a[order[k]] = hole ? 255 : 0;
  }
  // The soft rim of a piece that is gone goes too: what has nothing solid beside it is dust.
  const solid = new Float32Array(n);
  for (let i = 0; i < n; i++) solid[i] = out.a[i] >= 128 ? 1 : 0;
  const near = mean(solid, w, h, 3);
  for (let i = 0; i < n; i++) if (out.a[i] && near[i] < 0.001) out.a[i] = 0;
  return out;
}

/** A round brush along a line, from one place to the next: keeps or takes away. Changes the mask. Places and radius in points. */
export function brush(m: Mask, x0: number, y0: number, x1: number, y1: number, r: number, keep: boolean): void {
  const { w, h, a } = m, dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy;
  const left = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)), right = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + r + 1)), top = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)), low = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
  for (let y = top; y <= low; y++) for (let x = left; x <= right; x++) {
    const px = x + 0.5 - x0, py = y + 0.5 - y0, t = len ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
    const v = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(px - t * dx, py - t * dy))) * 255, i = y * w + x;
    if (v) a[i] = keep ? Math.max(a[i], v) : Math.min(a[i], 255 - v);
  }
}

/** The smallest box around what stays, or null when nothing does. */
export function boxOf(m: Mask): { x: number; y: number; w: number; h: number } | null {
  let l = m.w, t = m.h, r = -1, b = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 40) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
  return r < l ? null : { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}

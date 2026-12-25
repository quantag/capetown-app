// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { KINDS, type Foe } from '../lib/games/rotors';
import { darker, lighter } from './paint';

/**
 * The solid things of Rotors: the tin army, what lies about its bases, the pad's hut and your helicopter. Every
 * thing is put together from a few convex parts (boxes, drums, tubes). A part knows its corners once and for all;
 * a frame only turns them, throws away the faces that look away, and paints the rest over one dark outline. So a
 * gun tower costs some thirty small fills, and far away its small parts are left out.
 */
export type V3 = [number, number, number];
export interface Camera { cx: number; cy: number; cz: number; fx: number; fy: number; f: number; mx: number; hy: number; px: number }
interface Face { i: number[]; c: string; n: V3 }
/** `fine`: how many pixels a unit must have for this part to be worth drawing. */
interface Part { v: V3[]; f: Face[]; m: V3; c: string; fine: number }
type Turn = (p: V3) => V3;

const TAU = Math.PI * 2;
const INK = '#1d222b', TIN = '#d14b40', TIN_DARK = '#9c332e', STEEL = '#76809a', STEEL_LIGHT = '#a9b2c6', STEEL_DARK = '#4b5265', TRACK = '#3a3e49', STONE = '#b3ada0', CREAM = '#efe2ba', HAZARD = '#f4c22f', WOOD = '#c08a4e', HELI = '#f6bd2e', HELI_DARK = '#d99a1c', GLASS = '#8fd6f2', CHAR = '#3a3638';

// ---- Building parts ----------------------------------------------------------------------------------------

function part(v: V3[], faces: number[][], colour: string | ((k: number, m: V3) => string), fine = 0): Part {
  const m: V3 = [0, 0, 0]; for (const p of v) { m[0] += p[0] / v.length; m[1] += p[1] / v.length; m[2] += p[2] / v.length; }
  const f = faces.map((i, k): Face => {
    const [a, b, d] = [v[i[0]], v[i[1]], v[i[2]]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
    const c: V3 = [0, 0, 0]; for (const q of i) { c[0] += v[q][0] / i.length; c[1] += v[q][1] / i.length; c[2] += v[q][2] / i.length; }
    // Every face is wound so that its normal looks out of the part.
    const out = n[0] * (c[0] - m[0]) + n[1] * (c[1] - m[1]) + n[2] * (c[2] - m[2]) >= 0;
    return { i: out ? i : [...i].reverse(), n: out ? n : [-n[0], -n[1], -n[2]], c: typeof colour === 'string' ? colour : colour(k, c) };
  });
  return { v, f, m, c: f[0].c, fine };
}
const BOX = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
/** A box round (x, y); its top may be smaller (`t`). */
const box = (x: number, y: number, hl: number, hw: number, z0: number, z1: number, c: string | ((k: number, m: V3) => string), fine = 0, t = 1): Part =>
  part([[x - hl, y - hw, z0], [x + hl, y - hw, z0], [x + hl, y + hw, z0], [x - hl, y + hw, z0], [x - hl * t, y - hw * t, z1], [x + hl * t, y - hw * t, z1], [x + hl * t, y + hw * t, z1], [x - hl * t, y + hw * t, z1]], BOX, c, fine);
/** A drum or a cone, standing at (x, y). */
function drum(x: number, y: number, r0: number, z0: number, r1: number, z1: number, n: number, c: string | ((k: number, m: V3) => string), fine = 0): Part {
  const v: V3[] = [], f: number[][] = [];
  for (const [r, z] of [[r0, z0], [r1, z1]]) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; v.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, j, n + j, n + i]); }
  f.push(Array.from({ length: n }, (_, i) => n + i));
  return part(v, f, c, fine);
}
/** A tube from one point to another. */
function tube(a: V3, b: V3, r0: number, r1: number, c: string, fine = 0, n = 6): Part {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), e = [d[0] / l, d[1] / l, d[2] / l];
  const s: V3 = Math.abs(e[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  let u = [e[1] * s[2] - e[2] * s[1], e[2] * s[0] - e[0] * s[2], e[0] * s[1] - e[1] * s[0]]; const ul = Math.hypot(...u); u = u.map((q) => q / ul);
  const w = [e[1] * u[2] - e[2] * u[1], e[2] * u[0] - e[0] * u[2], e[0] * u[1] - e[1] * u[0]], v: V3[] = [], f: number[][] = [];
  for (const [p, r] of [[a, r0], [b, r1]] as const) for (let i = 0; i < n; i++) { const t = i / n * TAU, x = Math.cos(t) * r, y = Math.sin(t) * r; v.push([p[0] + u[0] * x + w[0] * y, p[1] + u[1] * x + w[1] * y, p[2] + u[2] * x + w[2] * y]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, j, n + j, n + i]); }
  const ends = Array.from({ length: n }, (_, i) => i); f.push(ends, ends.map((i) => n + i));
  return part(v, f, c, fine);
}
/** A flat outline (x, z) given a width from y0 to y1. */
function slab(o: [number, number][], y0: number, y1: number, c: string | ((k: number, m: V3) => string), fine = 0): Part {
  const n = o.length, v: V3[] = [...o.map((p): V3 => [p[0], y0, p[1]]), ...o.map((p): V3 => [p[0], y1, p[1]])], f: number[][] = o.map((_, i) => [i, (i + 1) % n, n + (i + 1) % n, n + i]);
  const e = o.map((_, i) => i); f.push(e, e.map((i) => n + i));
  return part(v, f, c, fine);
}
/** An egg along x: rings of a given size, closed at both ends. */
function egg(cuts: [number, number, number, number][], n: number, c: (k: number, m: V3) => string): Part {
  const v: V3[] = [], f: number[][] = [];
  for (const [x, rw, rh, z] of cuts) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; v.push([x, Math.cos(a) * rw, z + Math.sin(a) * rh]); }
  for (let k = 0; k < cuts.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]); }
  const last = (cuts.length - 1) * n; f.push(Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => last + i));
  return part(v, f, c);
}
const stripes = (a: string, b: string) => (k: number) => (k % 2 ? a : b);

// The tin army ------------------------------------------------------------------------------------------------
const TOWER = [
  [drum(0, 0, 4.1, -0.6, 3.7, 1, 8, STONE)],
  [drum(0, 0, 2.7, 1, 2.2, 4.9, 8, STEEL), box(2.45, 0, 0.12, 0.65, 1, 2.8, STEEL_DARK, 3)],
  [drum(0, 0, 2.62, 3, 2.5, 3.8, 8, TIN)],
  [drum(0, 0, 2.6, 4.8, 3.3, 5.3, 10, STEEL_DARK), drum(0, 0, 3.4, 5.3, 3.4, 5.9, 12, stripes(HAZARD, '#2b2f3a'))],
];
const TURRET = [drum(0, 0, 2.2, 0, 1.9, 1.5, 10, TIN), drum(0, 0, 1.9, 1.5, 0.9, 2.3, 10, TIN_DARK), drum(-0.5, 0, 0.55, 2.2, 0.5, 2.6, 6, STEEL_LIGHT, 3)];
const TWIN = [-1.45, 1.45].flatMap((y) => [tube([0.9, y, 0], [4.4, y, 0], 0.4, 0.33, STEEL_LIGHT), tube([4.2, y, 0], [5.1, y, 0], 0.52, 0.52, STEEL_DARK, 2)]);
const EARS = [-1, 1].map((s) => box(-0.1, s * 2.15, 0.8, 0.35, 0.3, 1.4, STEEL_DARK, 2.4));

const TREAD: [number, number][] = [[-3.7, 1], [-2.9, 0], [2.7, 0], [3.8, 1.05], [3.3, 1.75], [-3.3, 1.75]];
const TANK_TRACKS = [slab(TREAD, -3, -1.75, TRACK), slab(TREAD, 1.75, 3, TRACK)];
const TANK_HULL = [
  [slab([[-3.2, 0.9], [3.1, 0.9], [3.9, 1.7], [2, 2.6], [-3.3, 2.6]], -1.8, 1.8, TIN)],
  [box(0, -2.4, 3.1, 0.75, 1.8, 2.05, TIN_DARK, 2), box(0, 2.4, 3.1, 0.75, 1.8, 2.05, TIN_DARK, 2), box(-2.3, 0, 0.7, 1.2, 2.6, 2.95, STEEL_DARK, 2.4), tube([-3.2, -1.2, 2.2], [-4, -1.2, 2.5], 0.28, 0.32, STEEL_DARK, 3), tube([-3.2, 1.2, 2.2], [-4, 1.2, 2.5], 0.28, 0.32, STEEL_DARK, 3)],
];
const TANK_TOP = [slab([[-2, 0], [1.7, 0], [1.9, 0.6], [1.1, 1.6], [-1.7, 1.6]], -1.6, 1.6, TIN), drum(-0.7, 0.55, 0.65, 1.6, 0.6, 1.95, 8, STEEL_DARK, 2)];
const TANK_GUN = [tube([1.4, 0, 0], [5, 0, 0], 0.42, 0.34, STEEL_LIGHT), tube([4.8, 0, 0], [5.8, 0, 0], 0.55, 0.55, STEEL_DARK, 2)];

const DRONE_ARMS = [[2.3, 2.3], [2.3, -2.3], [-2.3, 2.3], [-2.3, -2.3]] as const;
const DRONE = [
  [...DRONE_ARMS.map(([x, y]) => tube([x * 0.4, y * 0.4, 0], [x, y, 0.35], 0.22, 0.2, STEEL_DARK, 2)), ...[-1, 1].map((s) => tube([-1.2, s * 1, -1.5], [1.3, s * 1, -1.5], 0.14, 0.14, INK, 3))],
  [drum(0, 0, 1.2, -1, 1.9, -0.2, 10, STEEL_DARK), ...DRONE_ARMS.map(([x, y]) => drum(x, y, 0.42, 0, 0.36, 0.75, 6, STEEL_LIGHT, 2))],
  [drum(0, 0, 1.9, -0.2, 1.8, 0.5, 10, STEEL)],
  [drum(0, 0, 1.6, 0.5, 0.7, 1.35, 10, TIN)],
];
const DRONE_GUN = [tube([0.8, 0, -0.9], [2.8, 0, -1], 0.24, 0.2, STEEL_LIGHT, 2)];

const RADAR = [
  [box(0, 0, 4.2, 3.6, -0.6, 0.6, STONE)],
  [box(0, 0, 2.7, 2.2, 0.6, 3, TIN), box(-3.4, 1.6, 0.6, 1, 0.6, 1.7, STEEL, 2.4), box(-3.4, -1.7, 0.6, 0.8, 0.6, 1.4, WOOD, 2.4)],
  [box(0, 0, 3, 2.5, 3, 3.4, STEEL_DARK)],
  [box(0, 0, 1.2, 1.2, 3.4, 5.4, stripes(STEEL_LIGHT, STEEL), 0, 0.45)],
  [drum(0, 0, 0.75, 5.4, 0.75, 6, 8, STEEL_DARK)],
];
const RADAR_DOOR = [box(2.75, 0, 0.1, 0.6, 0.6, 2.4, STEEL_DARK, 3)];

const VAT = (x: number, y: number, r: number, h: number): Part[][] => [
  [drum(x, y, r + 0.25, -0.6, r + 0.25, 0.5, 12, STONE)],
  [drum(x, y, r, 0.5, r, h, 12, CREAM)],
  [drum(x, y, r + 0.06, h * 0.72, r + 0.06, h * 0.9, 12, TIN)],
  [drum(x, y, r + 0.12, h, r * 0.35, h + 0.9, 12, lighter(CREAM, 0.25)), drum(x, y, 0.3, h + 0.8, 0.3, h + 1.3, 6, STEEL_DARK, 3)],
];
const VATS: [number, number, number, number][] = [[-1.6, -2.7, 2.1, 5], [-1.6, 2.7, 2.1, 5], [2.7, 0, 1.65, 3.6]];
const DEPOT_VATS = VATS.map((v) => VAT(...v));
const DEPOT_MORE: { p: Part; x: number; y: number }[] = [
  { p: tube([2.7, -1.6, 1], [-0.6, -3.2, 1], 0.26, 0.26, STEEL_LIGHT, 2), x: 1, y: -2.6 }, { p: tube([2.7, 1.6, 1], [-0.6, 3.2, 1], 0.26, 0.26, STEEL_LIGHT, 2), x: 1, y: 2.6 },
  ...([[4.6, 3], [4.9, -2.9], [3.7, 3.9]] as const).map(([x, y], i) => ({ p: drum(x, y, 0.65, 0, 0.65, 1.5, 8, i === 1 ? HAZARD : TIN, 2), x, y })),
];

// What lies about --------------------------------------------------------------------------------------------
export type PropKind = 'tent' | 'crates' | 'drums' | 'flag' | 'bags' | 'hut' | 'sock' | 'lamp';
const TENT = [slab([[-2.6, 0], [2.6, 0], [0, 3]], -2.9, 2.9, '#8f9a58'), slab([[-1, 0], [1, 0], [0, 1.9]], 2.85, 2.98, '#3f4630', 2.4), slab([[-1, 0], [1, 0], [0, 1.9]], -2.98, -2.85, '#3f4630', 2.4)];
const CRATES = [[box(-1, 0, 0.95, 0.95, 0, 1.8, WOOD), box(1.1, 0.4, 0.95, 0.95, 0, 1.8, lighter(WOOD, 0.12)), box(0, 2.1, 0.8, 0.8, 0, 1.5, darker(WOOD, 0.1), 2)], [box(0, 0.1, 0.8, 0.8, 1.8, 3.3, lighter(WOOD, 0.06))]];
const DRUMS = [drum(-0.8, 0, 0.7, 0, 0.7, 1.7, 8, TIN), drum(0.8, 0.3, 0.7, 0, 0.7, 1.7, 8, STEEL), drum(0.1, 1.5, 0.7, 0, 0.7, 1.7, 8, HAZARD)];
const BAGS = [[-2, 0], [-0.7, 0.25], [0.7, 0.25], [2, 0]].map(([x, y]) => box(x, y, 0.66, 0.5, 0, 0.8, '#cdb27c', 0, 0.8)), BAGS_TOP = [[-1.3, 0.1], [0, 0.25], [1.3, 0.1]].map(([x, y]) => box(x, y, 0.66, 0.45, 0.8, 1.5, '#dcc38d', 0, 0.8));
const HUT = [
  [box(0, 0, 4.2, 3, 0, 3.6, '#e9ecef'), box(4.25, 0, 0.1, 2, 0, 3, STEEL_DARK, 2), box(4.32, 0, 0.1, 1.7, 0.3, 0.8, HAZARD, 3)],
  [slab([[-4.7, 3.4], [4.7, 3.4], [4.2, 4.2], [-4.2, 4.2]], -3.5, 3.5, HELI), slab([[-4.2, 4.2], [4.2, 4.2], [3.9, 5], [-3.9, 5]], -2, 2, HELI)],
];
const POLE = tube([0, 0, 0], [0, 0, 8], 0.2, 0.14, '#e6e9ee');
const LAMP = [drum(0, 0, 0.4, 0, 0.35, 0.7, 6, STEEL_DARK)];

// Your helicopter ----------------------------------------------------------------------------------------------
const FUSE = egg([[-2.1, 0.55, 0.6, 0.35], [-1.3, 1.15, 1.15, 0.15], [0, 1.55, 1.5, 0], [1.3, 1.45, 1.35, -0.05], [2.4, 0.95, 0.9, -0.2], [2.9, 0.4, 0.4, -0.3]], 12, (_, m) => (m[0] > 0.3 && m[2] > 0.1 ? GLASS : m[2] < -0.75 ? HELI_DARK : m[2] < -0.3 && m[2] > -0.75 ? '#fff' : HELI));
const BOOM = [tube([-1.7, 0, 0.5], [-5.6, 0, 0.95], 0.52, 0.26, HELI)], TAIL = [slab([[-6.1, 2.1], [-5.5, 2.1], [-4.9, 0.9], [-5.7, 0.7]], -0.08, 0.08, TIN), box(-5.1, 0, 0.36, 1.05, 0.9, 1.02, HELI_DARK)];
const SKIDS = [-1, 1].flatMap((s) => [tube([-1.7, s * 1.05, -1.65], [1.9, s * 1.05, -1.65], 0.11, 0.11, STEEL), tube([-0.8, s * 0.7, -1], [-0.9, s * 1.05, -1.65], 0.08, 0.08, STEEL_DARK), tube([1, s * 0.7, -1], [1.1, s * 1.05, -1.65], 0.08, 0.08, STEEL_DARK)]);
const WINGS = [-1, 1].map((s) => box(-0.1, s * 1.95, 0.55, 0.8, -0.3, -0.12, HELI_DARK)), PODS = [-1, 1].map((s) => tube([-1.1, s * 2.4, -0.6], [1.2, s * 2.4, -0.6], 0.42, 0.42, '#f1f2ee', 0, 8));
const MAST = [box(-0.3, 0, 0.95, 0.6, 1.2, 1.75, HELI_DARK, 0, 0.7), drum(0, 0, 0.18, 1.7, 0.18, 2.35, 6, STEEL_DARK)];

// ---- Painting ------------------------------------------------------------------------------------------------

export interface Models {
  begin(c: Camera): void;
  foe(f: Foe, i: number, now: number, at: { x: number; y: number; z: number }): void;
  wreck(f: Foe, i: number, now: number): void;
  prop(kind: PropKind, x: number, y: number, z: number, a: number, now: number, wind: number): void;
  heli(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, spin: number, rockets: number): void;
}

export function models(c: CanvasRenderingContext2D): Models {
  let k: Camera = { cx: 0, cy: 0, cz: 0, fx: 1, fy: 0, f: 1, mx: 0, hy: 0, px: 1 };
  const X = new Float32Array(96), Y = new Float32Array(96), shades = new Map<string, string[]>(), order: number[] = [];
  const list: { p: Part; t: Turn; yaw: number; d: number; layer: number }[] = [];
  /** A colour in eight steps of light, each worked out once. */
  const shade = (col: string, lit: number) => {
    let s = shades.get(col);
    if (!s) shades.set(col, s = Array.from({ length: 8 }, (_, i) => (i < 5 ? darker(col, (5 - i) * 0.095) : lighter(col, (i - 5) * 0.11))));
    return s[Math.max(0, Math.min(7, Math.round(4.2 + lit * 3.4)))];
  };
  const place = (x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0): Turn => {
    const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    return (p) => { const y1 = p[1] * cr - p[2] * sr, z1 = p[1] * sr + p[2] * cr, x2 = p[0] * cp - z1 * sp, z2 = p[0] * sp + z1 * cp; return [x + ca * x2 - sa * y1, y + sa * x2 + ca * y1, z + z2]; };
  };
  const proj = (p: V3) => { const ax = p[0] - k.cx, ay = p[1] - k.cy, d = ax * k.fx + ay * k.fy; return d < 1.4 ? null : { x: k.mx + (ay * k.fx - ax * k.fy) / d * k.f, y: k.hy + (k.cz - p[2]) / d * k.f, s: k.f / d, d }; };
  const paint = (p: Part, t: Turn, yaw: number, line: number, burnt: boolean) => {
    const n = p.v.length;
    for (let i = 0; i < n; i++) { const q = proj(t(p.v[i])); if (!q) return; X[i] = q.x; Y[i] = q.y; }
    // The outline: the hull of all corners, filled so that no gap shows between the faces, with the dark line round it.
    order.length = 0; for (let i = 0; i < n; i++) order.push(i);
    order.sort((a, b) => X[a] - X[b] || Y[a] - Y[b]);
    const hull: number[] = [], turn = (a: number, b: number, d: number) => (X[b] - X[a]) * (Y[d] - Y[a]) - (Y[b] - Y[a]) * (X[d] - X[a]);
    for (const i of order) { while (hull.length > 1 && turn(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) hull.pop(); hull.push(i); }
    const low = hull.length + 1;
    for (let q = n - 2; q >= 0; q--) { const i = order[q]; while (hull.length >= low && turn(hull[hull.length - 2], hull[hull.length - 1], i) <= 0) hull.pop(); hull.push(i); }
    c.beginPath(); hull.forEach((i, q) => { if (q) c.lineTo(X[i], Y[i]); else c.moveTo(X[i], Y[i]); }); c.closePath();
    c.lineWidth = line * 2; c.strokeStyle = INK; c.stroke(); c.fillStyle = burnt ? CHAR : shade(p.c, 0); c.fill();
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    for (const f of p.f) {
      const i = f.i; let area = 0;
      for (let q = 0; q < i.length; q++) { const a = i[q], b = i[(q + 1) % i.length]; area += X[a] * Y[b] - X[b] * Y[a]; }
      if (area <= 0) continue;
      // The sun stands over your left shoulder of the map, the same one that shades the hills.
      const lit = (f.n[0] * ca - f.n[1] * sa) * -0.5 + (f.n[0] * sa + f.n[1] * ca) * -0.35 + f.n[2] * 0.75;
      c.beginPath(); c.moveTo(X[i[0]], Y[i[0]]); for (let q = 1; q < i.length; q++) c.lineTo(X[i[q]], Y[i[q]]); c.closePath();
      c.fillStyle = shade(burnt ? CHAR : f.c, lit); c.fill();
    }
  };
  const put = (parts: Part[], t: Turn, yaw: number, layer = 0) => { for (const p of parts) { const m = t(p.m); list.push({ p, t, yaw, layer, d: (m[0] - k.cx) * k.fx + (m[1] - k.cy) * k.fy }); } };
  const flush = (s: number, burnt = false) => {
    list.sort((a, b) => a.layer - b.layer || b.d - a.d);
    const line = Math.max(k.px * 0.55, Math.min(k.px * 1.7, s * 0.13)), fine = s / k.px;
    for (const q of list) if (fine >= q.p.fine) paint(q.p, q.t, q.yaw, line, burnt);
    list.length = 0;
  };
  /** A flat thing on a wall: a window, a look-out slit, a sign. `o` is its outline (y, z) on the wall at x. Seen from behind it is not there. */
  const panel = (t: Turn, x: number, o: [number, number][], yaw: number, col: string, line = 0) => {
    const m = t([x, o[0][0], o[0][1]]), q = proj(m); if (!q || q.s < k.px * 2 || Math.cos(yaw) * (k.cx - m[0]) + Math.sin(yaw) * (k.cy - m[1]) < 0.1) return;
    c.beginPath(); for (let n = 0; n < o.length; n++) { const p = proj(t([x, o[n][0], o[n][1]])); if (!p) return; if (n) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); } c.closePath();
    if (line) { c.lineWidth = line * 2; c.strokeStyle = INK; c.stroke(); } c.fillStyle = col; c.fill();
  };
  const oblong = (y: number, z: number, w: number, h: number): [number, number][] => [[y - w, z - h], [y + w, z - h], [y + w, z + h], [y - w, z + h]];
  /** A lit window with a cross bar and a shine. */
  const pane = (t: Turn, x: number, y: number, z: number, w: number, h: number, yaw: number, line: number) => { panel(t, x, oblong(y, z, w, h), yaw, '#ffe08a', line); panel(t, x, [[y - w, z], [y - w, z + h], [y, z + h]], yaw, '#fff3c4'); panel(t, x, oblong(y, z, 0.07, h), yaw, INK); };
  const spark = (p: V3, size: number, on: number) => { const q = proj(p); if (!q) return; const r = q.s * size * on; c.beginPath(); for (let n = 0; n < 12; n++) { const a = n / 12 * TAU, l = n % 2 ? r * 0.5 : r; c.lineTo(q.x + Math.cos(a) * l, q.y + Math.sin(a) * l); } c.closePath(); c.fillStyle = '#ffd84a'; c.fill(); c.beginPath(); c.arc(q.x, q.y, r * 0.35, 0, TAU); c.fillStyle = '#fff'; c.fill(); };
  /** A cloth on a pole that the wind moves: a flag or a wind sock. */
  const cloth = (foot: V3, h: number, len: number, wide: number, wind: number, now: number, cols: string[], tip: number) => {
    const n = cols.length, top: { x: number; y: number }[] = [], low: { x: number; y: number }[] = []; let s = 0;
    for (let i = 0; i <= n; i++) { const u = i / n, g = Math.sin(now / 170 - u * 4 + foot[0]) * 0.35 * u, x = foot[0] + Math.cos(wind) * len * u - Math.sin(wind) * g, y = foot[1] + Math.sin(wind) * len * u + Math.cos(wind) * g, z = foot[2] + h - u * len * 0.12 + g * 0.6, w = wide * (1 - u * (1 - tip)); const a = proj([x, y, z]), b = proj([x, y, z - w]), e = tip < 1 ? (1 - tip) * u * wide / 2 : 0; if (!a || !b) return; s = a.s; top.push({ x: a.x, y: a.y + e * a.s }); low.push({ x: b.x, y: b.y + e * a.s }); }
    c.beginPath(); top.forEach((p, i) => { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); for (let i = n; i >= 0; i--) c.lineTo(low[i].x, low[i].y); c.closePath(); c.lineWidth = Math.max(k.px, s * 0.25); c.strokeStyle = INK; c.stroke();
    for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(top[i].x, top[i].y); c.lineTo(top[i + 1].x, top[i + 1].y); c.lineTo(low[i + 1].x, low[i + 1].y); c.lineTo(low[i].x, low[i].y); c.closePath(); c.fillStyle = cols[i]; c.fill(); }
  };
  const stick = (a: V3, b: V3, w: number, col = INK) => { const p = proj(a), q = proj(b); if (!p || !q) return; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.lineWidth = Math.max(k.px * 0.8, p.s * w); c.strokeStyle = col; c.stroke(); };
  const disc = (t: Turn, x: number, y: number, z: number, r: number, spin: number, line: number) => {
    const pts: { x: number; y: number }[] = []; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, p = proj(t([x + Math.cos(a) * r, y + Math.sin(a) * r, z])); if (!p) return; pts.push(p); }
    c.beginPath(); pts.forEach((p, i) => { if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); }); c.closePath(); c.fillStyle = 'rgba(255,255,255,.17)'; c.fill(); c.lineWidth = line; c.strokeStyle = 'rgba(255,255,255,.45)'; c.stroke();
    c.beginPath(); for (const a of [spin, spin + Math.PI / 2]) { const p = proj(t([x + Math.cos(a) * r, y + Math.sin(a) * r, z])), q = proj(t([x - Math.cos(a) * r, y - Math.sin(a) * r, z])); if (p && q) { c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); } } c.lineWidth = line * 1.8; c.strokeStyle = 'rgba(30,34,42,.55)'; c.stroke();
  };
  const shadow = (x: number, y: number, z: number, r: number) => { const p = proj([x, y, z]); if (!p) return; c.beginPath(); c.ellipse(p.x, p.y, p.s * r, p.s * r * Math.min(0.7, Math.max(0.12, (k.cz - z) / p.d)), 0, 0, TAU); c.fillStyle = 'rgba(12,22,14,.3)'; c.fill(); };
  /** The flat round front of something, as a ring of points: the dish of the radar, a wheel. */
  const round = (t: Turn, at: (a: number) => V3, n: number) => { c.beginPath(); for (let i = 0; i < n; i++) { const p = proj(t(at(i / n * TAU))); if (!p) return false; if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); } c.closePath(); return true; };

  const foe: Models['foe'] = (f, i, now, at) => {
    const q = proj([f.x, f.y, f.z]); if (!q) return;
    const s = q.s, near = s > k.px * 3, since = KINDS[f.kind].reload - f.cool, shot = f.n > i && since >= 0 && since < 0.22 ? 1 - since / 0.22 : 0;
    const line = Math.max(k.px * 0.7, Math.min(k.px * 1.8, s * 0.16));
    /** How far up the guns must point to look at you. */
    const pitch = (z: number) => (f.sees ? Math.max(-0.35, Math.min(0.8, Math.atan2(at.z - z, Math.hypot(at.x - f.x, at.y - f.y)))) : 0.12);
    if (f.kind === 'tower') {
      const base = Math.round(f.ph * 7) % 6, t = place(f.x, f.y, f.z, base), tz = f.z + 5.9, top = place(f.x, f.y, tz, f.a), gun = place(f.x - Math.cos(f.a) * shot * 0.9, f.y - Math.sin(f.a) * shot * 0.9, tz + 0.5, f.a, pitch(tz));
      // Sandbags round the foot: those behind the tower first, those in front last.
      const bags = near ? Array.from({ length: 11 }, (_, n) => { const a = n / 11 * TAU + base, x = f.x + Math.cos(a) * 4.7, y = f.y + Math.sin(a) * 4.7; return { p: proj([x, y, f.z + 0.35]), n }; }).filter((b) => b.p).sort((a, b) => b.p!.d - a.p!.d) : [];
      const sack = (b: (typeof bags)[number]) => { const p = b.p!; c.beginPath(); c.ellipse(p.x, p.y, p.s * 1.15, p.s * 0.62, 0, 0, TAU); c.fillStyle = b.n % 2 ? '#cdb27c' : '#dcc38d'; c.fill(); c.lineWidth = line; c.strokeStyle = INK; c.stroke(); };
      bags.filter((b) => b.p!.d >= q.d).forEach(sack);
      TOWER.forEach((l, n) => put(l, t, base, n)); flush(s);
      if (near) { // A ladder up the side.
        const a = base + 2.2, sx = Math.cos(a), sy = Math.sin(a); if (sx * (k.cx - f.x) + sy * (k.cy - f.y) > 0) { for (const d of [-0.45, 0.45]) stick([f.x + sx * 2.85 - sy * d, f.y + sy * 2.85 + sx * d, f.z + 0.6], [f.x + sx * 2.45 - sy * d, f.y + sy * 2.45 + sx * d, f.z + 5], 0.16); for (let n = 0; n < 6; n++) { const r = 2.83 - n * 0.07, z = f.z + 1 + n * 0.7; stick([f.x + sx * r - sy * 0.45, f.y + sy * r + sx * 0.45, z], [f.x + sx * r + sy * 0.45, f.y + sy * r - sx * 0.45, z], 0.13); } }
      }
      bags.filter((b) => b.p!.d < q.d).forEach(sack);
      stick(top([-1, 1, 2]), top([-1.3, 1.1, 5]), 0.12); cloth(top([-1.3, 1.1, 0]), 5, 1.9, 1.1, 0.7, now, [TIN, darker(TIN, 0.1), TIN], 0.15);
      put(TURRET, top, f.a, 1); put(EARS, top, f.a, 1); put(TWIN, gun, f.a, 1);
      // The guns are under the dome when they point away from you and over it when they point at you.
      const away = Math.cos(f.a) * k.fx + Math.sin(f.a) * k.fy > 0; for (const g of list) if (TWIN.includes(g.p)) g.layer = away ? 0 : 2;
      flush(s);
      // The look-out slit: dark while nobody is near, red when it has you in sight.
      panel(top, 2.08, oblong(0, 0.95, 0.85, 0.27), f.a, f.sees ? '#ff5a45' : '#2b2f3a', line); if (f.sees) panel(top, 2.09, oblong(0, 1.05, 0.65, 0.08), f.a, '#ffc2b0');
      if (shot) for (const y of [-1.45, 1.45]) spark(gun([5.6, y, 0]), 1.6, shot);
    } else if (f.kind === 'tank') {
      const go = f.vx || f.vy ? Math.atan2(f.vy, f.vx) : f.ph + Math.PI / 2, jolt = Math.sin(now / 55 + i) * 0.04, t = place(f.x, f.y, f.z + jolt, go), top = place(f.x - Math.cos(go) * 0.3, f.y - Math.sin(go) * 0.3, f.z + 2.6 + jolt, f.a), gun = place(f.x - Math.cos(f.a) * shot * 1.1, f.y - Math.sin(f.a) * shot * 1.1, f.z + 3.15 + jolt, f.a, pitch(f.z + 3.4));
      shadow(f.x + 0.8, f.y + 0.6, f.z + 0.1, 4.6);
      // The far track, the hull, then the near track with its wheels.
      const sideways = -Math.sin(go) * (k.cx - f.x) + Math.cos(go) * (k.cy - f.y) > 0 ? 1 : 0;
      put([TANK_TRACKS[1 - sideways]], t, go, 0); TANK_HULL.forEach((l, n) => put(l, t, go, 1 + n)); flush(s); put([TANK_TRACKS[sideways]], t, go); flush(s);
      if (near) {
        const y = sideways ? 3.02 : -3.02, roll = now / 260;
        for (let n = 0; n < 5; n++) { const wx = -2.5 + n * 1.25, r = 0.55; if (!round(t, (a) => [wx + Math.cos(a) * r, y, 0.75 + Math.sin(a) * r], 9)) break; c.fillStyle = STEEL_LIGHT; c.fill(); c.lineWidth = line * 0.8; c.strokeStyle = INK; c.stroke(); stick(t([wx + Math.cos(roll) * r * 0.6, y, 0.75 + Math.sin(roll) * r * 0.6]), t([wx - Math.cos(roll) * r * 0.6, y, 0.75 - Math.sin(roll) * r * 0.6]), 0.12); }
        for (let n = 0; n < 9; n++) { const u = ((n + now / 420) % 9) / 9 * 6.2 - 3.1; stick(t([-u, y, 1.75]), t([-u, y, 1.48]), 0.16, STEEL_LIGHT); }
        for (const e of [-1, 1]) for (let n = 0; n < 2; n++) { const u = (now / 900 + n / 2 + e * 0.2) % 1, p = proj(t([-4 - u * 2.4, e * 1.2, 2.6 + u * 1.8])); if (p) { c.beginPath(); c.arc(p.x, p.y, p.s * (0.25 + u * 0.55), 0, TAU); c.fillStyle = `rgba(90,88,92,${0.4 * (1 - u)})`; c.fill(); } }
      }
      const away = Math.cos(f.a) * k.fx + Math.sin(f.a) * k.fy > 0;
      put(TANK_TOP, top, f.a, 1); put(TANK_GUN, gun, f.a, away ? 0 : 2);
      stick(top([-1.4, -1.1, 1.4]), top([-1.9, -1.2, 4.6]), 0.1); flush(s);
      for (const y of [-1.05, 1.05]) panel(top, 1.72, oblong(y, 1.05, 0.36, 0.17), f.a, f.sees ? '#ff5a45' : '#2b2f3a', line * 0.8);
      for (const y of [-1.25, 1.25]) panel(t, 3.8, oblong(y, 1.6, 0.3, 0.24), go, '#fff0a8', line * 0.8);
      if (shot) spark(gun([6.4, 0, 0]), 2, shot);
    } else if (f.kind === 'drone') {
      const bob = Math.sin(now / 300 + i) * 0.3, lean = Math.max(-0.35, Math.min(0.35, (f.vx * Math.cos(f.a) + f.vy * Math.sin(f.a)) * -0.014)), t = place(f.x, f.y, f.z + bob, f.a, lean, Math.max(-0.3, Math.min(0.3, (f.vy * Math.cos(f.a) - f.vx * Math.sin(f.a)) * 0.012)));
      DRONE.forEach((l, n) => put(l, t, f.a, n)); put(DRONE_GUN, t, f.a, 1); flush(s);
      for (const [x, y] of DRONE_ARMS) disc(t, x, y, 0.95, 1.75, now / 28 + x, line * 0.7);
      const e = t([1.85, 0, -0.05]), p = proj(e), wide = (Math.cos(f.a) * (k.cx - e[0]) + Math.sin(f.a) * (k.cy - e[1])) / (Math.hypot(k.cx - e[0], k.cy - e[1]) || 1);
      if (p && wide > 0.2) { c.save(); c.translate(p.x, p.y); c.scale(Math.min(1, wide * 1.1), 1); const r = p.s * 0.72; c.beginPath(); c.arc(0, 0, r * 1.25, 0, TAU); c.fillStyle = f.sees ? HAZARD : STEEL_DARK; c.fill(); for (const [d, col] of [[1, '#1d2733'], [0.72, '#2f5d86'], [0.4, '#6fb4dd']] as const) { c.beginPath(); c.arc(0, 0, r * d, 0, TAU); c.fillStyle = col; c.fill(); } c.beginPath(); c.arc(-r * 0.36, -r * 0.4, r * 0.2, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.restore(); }
      const lamp = proj(t([0, 0, 1.6])); if (lamp) { const on = Math.sin(now / 140 + i) > 0; c.beginPath(); c.arc(lamp.x, lamp.y, Math.max(k.px, lamp.s * 0.3), 0, TAU); c.fillStyle = on ? '#ff5a45' : '#7a2620'; c.fill(); }
      if (shot) spark(t([3.4, 0, -1]), 1.4, shot);
    } else if (f.kind === 'radar') {
      const yaw = Math.round(f.ph * 5) % 6 + 0.4, t = place(f.x, f.y, f.z, yaw); RADAR.forEach((l, n) => put(l, t, yaw, n));
      for (const p of RADAR_DOOR) if (Math.cos(yaw) * (k.cx - f.x) + Math.sin(yaw) * (k.cy - f.y) > 0) put([p], t, yaw, 2);
      flush(s);
      for (const e of [1, -1]) { const a = yaw + e * Math.PI / 2, side = place(f.x, f.y, f.z, a); for (const y of [-1.35, 1.35]) pane(side, 2.23, y, 1.9, 0.62, 0.52, a, line); }
      { const a = yaw + Math.PI, back = place(f.x, f.y, f.z, a); pane(back, 2.73, 0, 1.9, 0.9, 0.52, a, line); }
      // The dish: a bowl that turns. From the front you look into it, from behind you see its ribs.
      const d = place(f.x, f.y, f.z + 7, f.a, 0.28), ring = (r: number, x: number) => (a: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r], m = d([1, 0, 0]), o = d([0, 0, 0]), front = (m[0] - o[0]) * (k.cx - o[0]) + (m[1] - o[1]) * (k.cy - o[1]) + (m[2] - o[2]) * (k.cz - o[2]) > 0;
      const ink = (w = 1) => { c.lineWidth = line * w; c.strokeStyle = INK; c.stroke(); };
      const ribs = (r0: number, x0: number, r1: number, x1: number, col: string) => { for (let n = 0; n < 8; n++) { const a = n / 8 * TAU; stick(d(ring(r0, x0)(a)), d(ring(r1, x1)(a)), 0.13, col); } };
      if (front) {
        if (round(d, ring(3.5, 1.1), 22)) { ink(2.2); c.fillStyle = '#f7f9fc'; c.fill(); }
        if (round(d, ring(2.7, 0.55), 20)) { c.fillStyle = '#dfe5ee'; c.fill(); } if (round(d, ring(1.6, 0.15), 16)) { c.fillStyle = '#c3ccda'; c.fill(); }
        ribs(1, 0, 3.4, 1.05, 'rgba(70,84,110,.35)');
        for (const a of [0.5, 2.6, 4.7]) stick(d(ring(2.6, 0.55)(a)), d([2.9, 0, 0]), 0.16);
        const p = proj(d([2.9, 0, 0])); if (p) { c.beginPath(); c.arc(p.x, p.y, Math.max(k.px, p.s * 0.6), 0, TAU); c.fillStyle = TIN; c.fill(); ink(); }
      } else {
        const p = proj(d([2.9, 0, 0])); if (p) { c.beginPath(); c.arc(p.x, p.y, Math.max(k.px, p.s * 0.6), 0, TAU); c.fillStyle = TIN; c.fill(); ink(); }
        if (round(d, ring(3.5, 1.1), 22)) { ink(2.2); c.fillStyle = '#b4bdcc'; c.fill(); } if (round(d, ring(2.4, 0.3), 18)) { c.fillStyle = '#98a3b6'; c.fill(); }
        ribs(0.8, -0.2, 3.4, 1.05, 'rgba(40,48,66,.55)'); if (round(d, ring(0.9, -0.35), 10)) { c.fillStyle = STEEL_DARK; c.fill(); ink(); }
      }
      const b = proj([f.x, f.y, f.z + 11]); if (b && near) { stick([f.x, f.y, f.z + 9.6], [f.x, f.y, f.z + 11], 0.12); const on = Math.sin(now / 200) > 0; c.beginPath(); c.arc(b.x, b.y, b.s * 0.32, 0, TAU); c.fillStyle = on ? '#ff5a45' : '#7a2620'; c.fill(); ink(0.7); }
    } else {
      const yaw = Math.round(f.ph * 5) % 6 + 0.3, t = place(f.x, f.y, f.z, yaw);
      const groups = [...VATS.map((v, n) => ({ at: t([v[0], v[1], 0]), go: () => { DEPOT_VATS[n].forEach((l, m) => put(l, t, yaw, m)); flush(s); const w = t([v[0], v[1], v[3] * 0.44]), look = Math.atan2(k.cy - w[1], k.cx - w[0]) + Math.sin(yaw + n) * 0.3, wall = place(w[0], w[1], w[2], look), r = v[2] * 0.46;
          // The sign for "this burns": a yellow diamond with a flame.
          if (near) { panel(wall, v[2] + 0.02, [[0, -r], [r, 0], [0, r], [-r, 0]], look, HAZARD, line); panel(wall, v[2] + 0.03, [[-0.3, -0.42], [0.3, -0.42], [0.42, -0.1], [0.2, 0.12], [0.08, 0.5], [-0.14, 0.2], [-0.24, 0.3], [-0.42, -0.1]].map(([y, z]): [number, number] => [y * r, z * r]), look, '#d8432f'); } } })),
        ...DEPOT_MORE.map((m) => ({ at: t([m.x, m.y, 0]), go: () => { put([m.p], t, yaw); flush(s); } }))];
      const far = (p: V3) => (p[0] - k.cx) * k.fx + (p[1] - k.cy) * k.fy;
      groups.sort((a, b) => far(b.at) - far(a.at)); for (const g of groups) g.go();
    }
  };

  const wreck: Models['wreck'] = (f, i, now) => {
    const q = proj([f.x, f.y, f.z]); if (!q) return; const s = q.s, dead = f.dead!, yaw = f.a, t = place(f.x, f.y, f.z, yaw, 0.12, 0.16);
    if (f.kind === 'tower') { put(TOWER[0], t, yaw, 0); put([drum(0, 0, 2.7, 1, 2.35, 2.6, 8, STEEL)], t, yaw, 1); put(TURRET.slice(0, 2), place(f.x + 3.4, f.y + 1.6, f.z + 1, yaw, 0.5, 0.8), yaw, 2); }
    else if (f.kind === 'tank') { put(TANK_TRACKS, t, yaw, 0); put(TANK_HULL[0], t, yaw, 1); put([TANK_TOP[0], TANK_GUN[0]], place(f.x + 0.6, f.y - 0.6, f.z + 2.3, yaw + 0.5, -0.22, 0.3), yaw + 0.5, 2); }
    else if (f.kind === 'drone') { put(DRONE.flat(), place(f.x, f.y, f.z + 1, yaw, 0.35, 0.5), yaw); }
    else if (f.kind === 'radar') { put(RADAR[0], t, yaw, 0); put([RADAR[1][0]], t, yaw, 1); }
    else { VATS.forEach((v, n) => put([drum(v[0], v[1], v[2] + 0.2, 0, v[2], v[3] * (0.28 + 0.14 * n), 10, CREAM)], t, yaw)); }
    flush(s, true);
    if (f.kind === 'radar') { const d = place(f.x + 3.4, f.y + 1, f.z + 1.4, yaw + 1, 1.1); if (round(d, (a) => [0, Math.cos(a) * 3, Math.sin(a) * 3], 16)) { c.lineWidth = Math.max(k.px, s * 0.25); c.strokeStyle = INK; c.stroke(); c.fillStyle = '#6d6a6c'; c.fill(); } }
    // Fire at first, then smoke that slowly gets thin.
    if (dead < 9) for (let n = 0; n < 4; n++) { const u = (now / 520 + n / 4) % 1, x = q.x + Math.sin(n * 2.4 + i) * s * 1.5, r = s * (1.1 - u * 0.8) * Math.min(1, (9 - dead) / 3); c.beginPath(); c.ellipse(x, q.y - s * (1.6 + u * 2.6), r * 0.75, r * 1.2, 0, 0, TAU); c.fillStyle = n % 2 ? 'rgba(255,196,60,.9)' : 'rgba(255,120,40,.85)'; c.fill(); }
    if (dead < 40) for (let n = 0; n < 4; n++) { const u = (now / 2800 + n / 4 + i * 0.37) % 1; c.fillStyle = `rgba(62,58,62,${0.5 * (1 - u) * Math.min(1, (40 - dead) / 6)})`; c.beginPath(); c.arc(q.x + (Math.sin(u * 5 + n) * 1.1 + u * 3) * s, q.y - s * (2.6 + u * 12), s * (1 + u * 2.7), 0, TAU); c.fill(); }
    // Bits that fly off in the first second.
    if (dead < 1.1) for (let n = 0; n < 9; n++) { const a = n * 0.7 + i, v = 7 + (n * 5) % 6, p = proj([f.x + Math.cos(a) * v * dead, f.y + Math.sin(a) * v * dead, f.z + 4 + (11 + n % 4) * dead - 15 * dead * dead]); if (!p) continue; const r = p.s * (0.4 + 0.12 * (n % 3)); c.save(); c.translate(p.x, p.y); c.rotate(dead * 9 + n); c.fillStyle = [TIN, STEEL, CREAM][n % 3]; c.fillRect(-r, -r * 0.6, r * 2, r * 1.2); c.lineWidth = Math.max(k.px * 0.6, r * 0.25); c.strokeStyle = INK; c.strokeRect(-r, -r * 0.6, r * 2, r * 1.2); c.restore(); }
  };

  const prop: Models['prop'] = (kind, x, y, z, a, now, wind) => {
    const q = proj([x, y, z]); if (!q) return; const s = q.s, t = place(x, y, z, a);
    if (kind === 'tent') put(TENT, t, a); else if (kind === 'crates') CRATES.forEach((l, n) => put(l, t, a, n)); else if (kind === 'drums') put(DRUMS, t, a); else if (kind === 'bags') { put(BAGS, t, a); put(BAGS_TOP, t, a, 1); } else if (kind === 'hut') HUT.forEach((l, n) => put(l, t, a, n)); else if (kind === 'lamp') put(LAMP, t, a); else put([POLE], t, a);
    flush(s);
    if (kind === 'flag') cloth([x, y, z], 7.9, 4, 2.4, wind, now, [TIN, '#fff', TIN, '#fff'].map((v, n) => (n % 2 ? darker(v, 0.08) : v)), 0.9);
    else if (kind === 'sock') cloth([x, y, z], 7.9, 4.2, 1.5, wind, now, [TIN, '#fff', TIN, '#fff', TIN], 0.45);
    else if (kind === 'lamp') { const p = proj([x, y, z + 1])!; const on = 0.55 + 0.45 * Math.sin(now / 320 + a * 2); if (p) { c.beginPath(); c.arc(p.x, p.y, Math.max(k.px, p.s * 0.95), 0, TAU); c.fillStyle = `rgba(120,240,140,${0.35 * on})`; c.fill(); c.beginPath(); c.arc(p.x, p.y, Math.max(k.px * 0.8, p.s * 0.42), 0, TAU); c.fillStyle = '#a7ffb6'; c.fill(); } }
    else if (kind === 'hut') { for (const e of [1, -1]) for (const w of [-1.9, 1.9]) pane(place(x, y, z, a + e * Math.PI / 2), 3.02, w, 2, 0.95, 0.7, a + e * Math.PI / 2, k.px * 1.2); }
  };

  const heli: Models['heli'] = (x, y, z, yaw, pitch, roll, spin, rockets) => {
    const q = proj([x, y, z]); if (!q) return; const s = q.s, t = place(x, y, z, yaw, pitch, roll), line = Math.max(k.px * 0.7, Math.min(k.px * 1.8, s * 0.13));
    put(SKIDS, t, yaw, 0); put(WINGS, t, yaw, 1); flush(s);
    put([FUSE], t, yaw, 0); put(MAST, t, yaw, 1); put(PODS, t, yaw, 2); flush(s);
    // The rockets that are left look out of the back of the pods.
    for (const e of [-1, 1]) { const ring = (r: number) => (a: number): V3 => [-1.12, e * 2.4 + Math.cos(a) * r, -0.6 + Math.sin(a) * r]; if (round(t, ring(0.24), 8)) { c.fillStyle = rockets > (e > 0 ? 1 : 0) ? TIN : STEEL_DARK; c.fill(); } }
    disc(t, 0, 0, 2.4, 5.2, spin, line); put(BOOM, t, yaw, 0); put(TAIL, t, yaw, 1); flush(s);
    const tail = place(...t([-5.9, 0.3, 1.5]), yaw, 0, Math.PI / 2 + roll); disc(tail, 0, 0, 0, 0.95, spin * 1.7, line * 0.7);
  };
  return { begin: (n) => { k = n; c.lineJoin = 'round'; c.lineCap = 'round'; }, foe, wreck, prop, heli };
}

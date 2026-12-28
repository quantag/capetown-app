// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BARREL, type DecorKind, type ItemKind } from '../lib/games/cellars';

/**
 * Everything that stands, lies, flies or is held in Boom. All of it is our own and is modelled here: a figure is
 * a heap of round limbs (a limb runs from one point to another and may get thinner on its way) and flat plates.
 * A small modeller lights them from the upper left, roughens the skin and darkens the folds where one part lies
 * behind another, and gives one flat picture per pose. That is done once, when the game opens.
 *
 * Lengths are in cells for what stands in the level and in points for the weapons in your hands. x goes to the
 * right, y up from the floor, z towards you.
 */
export interface Frame { w: number; h: number; /** How high the picture is in the level, in cells. */ tall: number; pix: Uint32Array }
type RGB = [number, number, number];
interface Look { /** Shines by itself: 0 to 1. */ glow?: number; /** How rough the surface is. */ rough?: number; /** How much it gleams. */ gleam?: number }
type Limb = Look & { kind: 'limb'; a: number[]; b: number[]; ra: number; rb: number; c: RGB };
type Plate = Look & { kind: 'plate'; p: number[][]; z: number; c: RGB };
type Part = Limb | Plate;
const limb = (a: number[], b: number[], ra: number, rb: number, c: RGB, o: Look = {}): Part => ({ kind: 'limb', a, b, ra, rb, c, ...o });
const ball = (x: number, y: number, z: number, r: number, c: RGB, o: Look = {}): Part => limb([x, y, z], [x, y, z], r, r, c, o);
const plate = (p: number[][], z: number, c: RGB, o: Look = {}): Part => ({ kind: 'plate', p, z, c, ...o });
const box = (x0: number, y0: number, x1: number, y1: number, z: number, c: RGB, o: Look = {}): Part => plate([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, c, o);

const speck = (x: number, y: number) => { let h = Math.imul(x + 374761, 668265263) ^ Math.imul(y + 1274126, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const soft = (x: number, y: number, s: number) => { const gx = x / s, gy = y / s, ix = Math.floor(gx), iy = Math.floor(gy), u = gx - ix, v = gy - iy, a = speck(ix, iy) + (speck(ix + 1, iy) - speck(ix, iy)) * u, b = speck(ix, iy + 1) + (speck(ix + 1, iy + 1) - speck(ix, iy + 1)) * u; return a + (b - a) * v; };

/** Makes the picture of a heap of parts. `unit` is how many points one length is; `floor` keeps y 0 as the lower edge. */
function model(parts: Part[], unit: number, floor = true): Frame {
  let x0 = 1e9, x1 = -1e9, y1 = -1e9, y0 = floor ? 0 : 1e9;
  for (const p of parts) for (const [x, y, r] of p.kind === 'limb' ? [[p.a[0], p.a[1], p.ra], [p.b[0], p.b[1], p.rb]] : p.p.map((q) => [q[0], q[1], 0])) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); if (!floor) y0 = Math.min(y0, y - r); }
  // The middle of the picture is where the figure stands.
  if (floor) { const half = Math.max(-x0, x1); x0 = -half; x1 = half; }
  const w = Math.max(2, Math.ceil((x1 - x0) * unit) + 2), h = Math.max(2, Math.ceil((y1 - y0) * unit) + 1);
  const deep = new Float32Array(w * h).fill(-1e9), rgb = new Float32Array(w * h * 3), glow = new Uint8Array(w * h);
  const set = (i: number, px: number, py: number, z: number, c: RGB, light: number, p: Look) => {
    if (z <= deep[i]) return;
    deep[i] = z; glow[i] = p.glow ? 1 : 0;
    const rough = p.rough ?? 0.35, n = 1 + (soft(px, py, 5) - 0.5) * rough * 1.3 + (speck(px, py) - 0.5) * rough * 0.5, k = p.glow ? 0.6 + light * 0.5 * p.glow : light * n;
    for (let q = 0; q < 3; q++) rgb[i * 3 + q] = c[q] * k;
  };
  for (const p of parts) {
    if (p.kind === 'limb') {
      const ax = (p.a[0] - x0) * unit, ay = (y1 - p.a[1]) * unit, bx = (p.b[0] - x0) * unit, by = (y1 - p.b[1]) * unit, ra = p.ra * unit, rb = p.rb * unit, lx = bx - ax, ly = by - ay, ll = lx * lx + ly * ly, most = Math.max(ra, rb);
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - most)); y < Math.min(h, Math.max(ay, by) + most + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - most)); x < Math.min(w, Math.max(ax, bx) + most + 1); x++) {
        const t = ll ? Math.max(0, Math.min(1, ((x + 0.5 - ax) * lx + (y + 0.5 - ay) * ly) / ll)) : 0, r = ra + (rb - ra) * t, ox = x + 0.5 - ax - lx * t, oy = y + 0.5 - ay - ly * t, d = Math.hypot(ox, oy);
        if (d >= r) continue;
        const nx = ox / r, ny = oy / r, nz = Math.sqrt(1 - nx * nx - ny * ny), sun = Math.max(0, -nx * 0.5 - ny * 0.62 + nz * 0.6);
        set(y * w + x, x, y, (p.a[2] + (p.b[2] - p.a[2]) * t) * unit + nz * r, p.c, 0.24 + sun * 0.85 + (p.gleam ?? 0) * sun ** 12 * 1.6, p);
      }
    } else {
      const q = p.p.map(([x, y]) => [(x - x0) * unit, (y1 - y) * unit]), ys = q.map((v) => v[1]), xs = q.map((v) => v[0]), up = Math.min(...ys), low = Math.max(...ys);
      for (let y = Math.max(0, Math.floor(up)); y < Math.min(h, low + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(w, Math.max(...xs) + 1); x++) {
        let inside = false;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y + 0.5) !== (q[j][1] > y + 0.5) && x + 0.5 < (q[j][0] - q[i][0]) * (y + 0.5 - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside;
        if (inside) set(y * w + x, x, y, p.z * unit, p.c, 0.95 - (y - up) / Math.max(1, low - up) * 0.35, p);
      }
    }
  }
  // Folds and edges: a point is darker the more of what is around it stands out over it, and dark at the outline.
  const pix = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (deep[i] < -1e8) continue;
    let k = 1;
    if (!glow[i]) for (const [ax, ay, much] of [[-1, 0, 0.12], [1, 0, 0.12], [0, -1, 0.14], [0, 1, 0.1], [-2, -2, 0.08], [2, -2, 0.08], [0, -3, 0.08]]) {
      const nx = x + ax, ny = y + ay, z = nx < 0 || ny < 0 || nx >= w || ny >= h ? -1e9 : deep[ny * w + nx];
      if (z < -1e8) k -= much * 0.8; else if (z - deep[i] > 2) k -= much;
    }
    const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * k / 6) * 6)) | 0;
    pix[i] = 0xff000000 | q(rgb[i * 3 + 2]) << 16 | q(rgb[i * 3 + 1]) << 8 | q(rgb[i * 3]);
  }
  return { w, h, tall: h / unit, pix };
}
/** Turns a figure about its feet and lays it down: `angle` in radians, `flat` how much it is pressed to the floor. */
function felled(parts: Part[], angle: number, flat: number): Part[] {
  const c = Math.cos(angle), s = Math.sin(angle), turn = (p: number[], r: number) => [p[0] * c + p[1] * s, Math.max(r * 0.55, (p[1] * c - p[0] * s) * flat + r * 0.55), ...p.slice(2)];
  const out = parts.map((p): Part => (p.kind === 'limb' ? { ...p, a: turn(p.a, p.ra), b: turn(p.b, p.rb) } : { ...p, p: p.p.map((q) => turn(q, 0)) }));
  const xs = out.flatMap((p) => (p.kind === 'limb' ? [p.a[0], p.b[0]] : p.p.map((q) => q[0]))), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  return out.map((p): Part => (p.kind === 'limb' ? { ...p, a: [p.a[0] - mid, ...p.a.slice(1)], b: [p.b[0] - mid, ...p.b.slice(1)] } : { ...p, p: p.p.map((q) => [q[0] - mid, q[1]]) }));
}

const GORE: RGB = [132, 14, 10], DARK: RGB = [20, 17, 17], BONE: RGB = [206, 192, 158], STEEL: RGB = [122, 126, 132], IRON: RGB = [74, 74, 78], FIRE: RGB = [255, 150, 40], HOT: RGB = [255, 232, 150];
const pool = (r: number): Part[] => [limb([-r, 0.02, -1], [r, 0.02, -1], 0.035, 0.035, GORE, { gleam: 0.4 }), limb([-r * 0.5, 0.045, -1], [r * 0.4, 0.045, -1], 0.04, 0.03, GORE, { gleam: 0.4 })];
const spray = (x: number, y: number, n: number, far: number): Part[] => Array.from({ length: n }, (_, i) => { const a = i * 2.4, d = far * (0.35 + speck(i, 7) * 0.65); return ball(x + Math.cos(a) * d, Math.max(0.03, y + Math.sin(a) * d), 0.4, 0.012 + speck(i, 3) * 0.022, GORE, { gleam: 0.5 }); });

interface Pose { /** Which foot is in front: -1 to 1. */ leg: number; /** 0 at ease, 1 aiming or lifting the arm, 2 the blow itself. */ act: number; hurt?: boolean }

/** A miner who did not stay buried: helmet, rags, a rivet gun. */
function husk({ leg, act, hurt }: Pose): Part[] {
  const skin: RGB = [128, 130, 98], coat: RGB = [82, 70, 54], trousers: RGB = [54, 54, 60], k = hurt ? 0.05 : 0, up = act ? 0.05 : 0;
  return [
    limb([-0.08, 0.36, 0], [-0.1, 0.19, 0.03 + leg * 0.05], 0.058, 0.045, trousers), limb([-0.1, 0.19, 0.03], [-0.1, 0.04 + Math.max(0, leg) * 0.05, leg * 0.04], 0.045, 0.034, trousers), limb([-0.1, 0.035 + Math.max(0, leg) * 0.05, 0.02], [-0.13, 0.03 + Math.max(0, leg) * 0.05, 0.1], 0.038, 0.032, DARK),
    limb([0.08, 0.36, 0], [0.1, 0.19, 0.03 - leg * 0.05], 0.058, 0.045, trousers), limb([0.1, 0.19, 0.03], [0.1, 0.04 + Math.max(0, -leg) * 0.05, -leg * 0.04], 0.045, 0.034, trousers), limb([0.1, 0.035 + Math.max(0, -leg) * 0.05, 0.02], [0.13, 0.03 + Math.max(0, -leg) * 0.05, 0.1], 0.038, 0.032, DARK),
    limb([0, 0.37, 0], [k, 0.55, 0], 0.105, 0.13, coat, { rough: 0.7 }), limb([-0.09, 0.33, 0.02], [-0.07, 0.42, 0.04], 0.04, 0.06, coat, { rough: 0.8 }), limb([0.06, 0.3, 0.02], [0.05, 0.42, 0.04], 0.03, 0.06, coat, { rough: 0.8 }),
    // The torn chest, with ribs.
    ball(0.04 + k, 0.5, 0.09, 0.055, GORE, { gleam: 0.5 }), ...[0.475, 0.5, 0.525].map((y) => limb([0 + k, y, 0.14], [0.08 + k, y + 0.008, 0.13], 0.008, 0.006, BONE)),
    limb([-0.13 + k, 0.57, 0], [-0.17, 0.44 + up, 0.09], 0.05, 0.04, coat, { rough: 0.7 }), limb([-0.17, 0.44 + up, 0.09], [-0.05, 0.43 + up, 0.2], 0.036, 0.03, skin),
    limb([0.13 + k, 0.57, 0], [0.18, 0.44 + up, 0.06], 0.05, 0.04, coat, { rough: 0.7 }), limb([0.18, 0.44 + up, 0.06], [0.08, 0.4 + up, 0.2], 0.036, 0.03, skin),
    // The rivet gun, level when it aims.
    ...(act ? [limb([0.05, 0.45, 0.2], [0.02, 0.47, 0.34], 0.036, 0.034, IRON, { gleam: 0.6 }), ball(0.02, 0.47, 0.37, 0.02, DARK), ...(act > 1 ? [ball(0.02, 0.47, 0.42, 0.075, FIRE, { glow: 1 }), ball(0.02, 0.47, 0.46, 0.045, HOT, { glow: 1.4 })] : [])] : [limb([0.12, 0.38, 0.22], [-0.12, 0.47, 0.24], 0.028, 0.022, IRON, { gleam: 0.6 }), limb([-0.12, 0.47, 0.24], [-0.19, 0.5, 0.24], 0.013, 0.013, STEEL, { gleam: 0.8 })]),
    limb([k, 0.6, 0.02], [k * 1.6, 0.65, 0.03], 0.045, 0.045, skin), limb([k * 2, 0.68, 0.04], [k * 2, 0.72, 0.03], 0.062, 0.075, skin, { rough: 0.6 }),
    ball(-0.028 + k * 2, 0.705, 0.1, 0.019, DARK), ball(0.028 + k * 2, 0.705, 0.1, 0.019, DARK), ball(-0.028 + k * 2, 0.704, 0.117, 0.006, [230, 220, 120], { glow: 1 }), ball(0.028 + k * 2, 0.704, 0.117, 0.006, [230, 220, 120], { glow: 1 }),
    ball(k * 2, 0.645, 0.085, 0.03, DARK), ...[-0.018, -0.006, 0.006, 0.018].map((x) => ball(x + k * 2, 0.66, 0.112, 0.006, BONE)),
    limb([-0.015 + k * 2, 0.755, 0.02], [0.015 + k * 2, 0.755, 0.02], 0.082, 0.08, [148, 112, 36], { gleam: 0.4 }), limb([-0.075 + k * 2, 0.728, 0.06], [0.075 + k * 2, 0.728, 0.06], 0.014, 0.014, [120, 88, 28]), ball(k * 2, 0.765, 0.1, 0.022, [190, 190, 170], { gleam: 1 }),
  ];
}
/** A pit dog without its skin, seen from the front: shoulders, a long jaw, too many teeth. */
function hound({ leg, act, hurt }: Pose): Part[] {
  const flesh: RGB = [142, 56, 46], sinew: RGB = [176, 104, 86], low = act ? -0.03 : 0, open = act > 1 ? 0.075 : act ? 0.05 : 0.025, k = hurt ? 0.05 : 0;
  const paw = (x: number, l: number, z: number) => [limb([x * 0.8, 0.3, z], [x * 1.12, 0.16, z + 0.03 + l * 0.05], 0.06, 0.035, flesh), limb([x * 1.12, 0.16, z + 0.03], [x, 0.035 + Math.max(0, l) * 0.06, z + 0.02], 0.032, 0.024, sinew), ...[-0.025, 0, 0.025].map((o) => limb([x + o, 0.025 + Math.max(0, l) * 0.06, z + 0.04], [x + o * 1.3, 0.012 + Math.max(0, l) * 0.06, z + 0.09], 0.015, 0.006, BONE))];
  return [
    limb([0, 0.36, -0.35], [0, 0.35, 0], 0.13, 0.155, flesh, { rough: 0.8 }), ...paw(-0.13, -leg, -0.3), ...paw(0.13, leg, -0.3), ...paw(-0.17, leg, 0.05), ...paw(0.17, -leg, 0.05),
    ball(-0.13, 0.37, 0.02, 0.085, sinew, { rough: 0.8 }), ball(0.13, 0.37, 0.02, 0.085, sinew, { rough: 0.8 }), ...[-2, -1, 0, 1, 2].map((n) => limb([n * 0.045, 0.49 - Math.abs(n) * 0.015, -0.12], [n * 0.055, 0.545 - Math.abs(n) * 0.02, -0.16], 0.014, 0.004, BONE)),
    limb([0, 0.4, 0.05], [k, 0.37 + low, 0.2], 0.09, 0.08, flesh), limb([k, 0.4 + low, 0.22], [k, 0.345 + low, 0.36], 0.085, 0.05, sinew, { rough: 0.7 }),
    limb([k - 0.05, 0.32 + low - open * 0.4, 0.22], [k, 0.28 + low - open, 0.35], 0.045, 0.036, flesh), ball(k, 0.31 + low - open * 0.45, 0.31, 0.045 + open * 0.2, [40, 6, 6]),
    ...[-0.045, -0.027, -0.009, 0.009, 0.027, 0.045].flatMap((x, n) => [limb([x + k, 0.318 + low, 0.4 - Math.abs(x)], [x + k, 0.283 + low - (n % 2 ? 0 : 0.012), 0.42 - Math.abs(x)], 0.009, 0.003, BONE), limb([x * 0.8 + k, 0.283 + low - open, 0.4 - Math.abs(x)], [x * 0.8 + k, 0.31 + low - open, 0.42 - Math.abs(x)], 0.008, 0.003, BONE)]),
    ball(-0.045 + k, 0.425 + low, 0.27, 0.02, DARK), ball(0.045 + k, 0.425 + low, 0.27, 0.02, DARK), ball(-0.045 + k, 0.425 + low, 0.288, 0.01, [255, 190, 40], { glow: 1.2 }), ball(0.045 + k, 0.425 + low, 0.288, 0.01, [255, 190, 40], { glow: 1.2 }),
    limb([-0.07 + k, 0.46 + low, 0.18], [-0.11 + k, 0.53 + low, 0.12], 0.025, 0.006, flesh), limb([0.07 + k, 0.46 + low, 0.18], [0.11 + k, 0.53 + low, 0.12], 0.025, 0.006, flesh),
  ];
}
/** A tall thing in burnt cloth with an iron cage for a head and a fire in it. It throws the fire. */
function warden({ leg, act, hurt }: Pose): Part[] {
  const cloth: RGB = [58, 44, 52], ash: RGB = [92, 84, 82], k = hurt ? -0.05 : 0, lift = act === 1 ? 0.24 : act > 1 ? 0.06 : 0;
  const hem = [-0.17, -0.1, -0.03, 0.04, 0.11, 0.17];
  return [
    ...hem.map((x, n) => limb([x * 0.45, 0.42, 0.02], [x + leg * 0.02 * (n % 2 ? 1 : -1), 0.05 + (n % 3) * 0.02, 0.05 - Math.abs(x) * 0.3], 0.07, 0.038, cloth, { rough: 0.8 })),
    limb([0, 0.42, 0], [k, 0.62, 0], 0.095, 0.12, cloth, { rough: 0.8 }), limb([-0.12 + k, 0.65, 0], [0.12 + k, 0.65, 0], 0.055, 0.055, cloth, { rough: 0.7 }), ...[0.5, 0.55, 0.6].map((y) => limb([-0.06 + k, y, 0.11], [0.06 + k, y, 0.11], 0.012, 0.012, IRON, { gleam: 0.7 })),
    limb([-0.15 + k, 0.64, 0], [-0.22, 0.48, 0.05], 0.042, 0.03, cloth), limb([-0.22, 0.48, 0.05], [-0.2, 0.33, 0.12], 0.025, 0.018, ash), ...[-0.02, 0, 0.02].map((o) => limb([-0.2 + o, 0.32, 0.12], [-0.2 + o * 1.6, 0.24, 0.14], 0.01, 0.004, ash)),
    limb([0.15 + k, 0.64, 0], [0.25, 0.52 + lift, 0.08], 0.042, 0.03, cloth), limb([0.25, 0.52 + lift, 0.08], [act > 1 ? 0.12 : 0.26, 0.4 + lift * 1.6, act > 1 ? 0.3 : 0.14], 0.025, 0.018, ash),
    ...(act === 1 ? [ball(0.26, 0.86, 0.16, 0.07, FIRE, { glow: 1 }), ball(0.26, 0.85, 0.2, 0.042, HOT, { glow: 1.3 })] : act > 1 ? [ball(0.12, 0.48, 0.34, 0.09, FIRE, { glow: 1 }), ball(0.12, 0.48, 0.4, 0.05, HOT, { glow: 1.3 })] : [-0.02, 0, 0.02].map((o) => limb([0.26 + o, 0.39, 0.14], [0.26 + o * 1.6, 0.31, 0.16], 0.01, 0.004, ash))),
    // The cage: fire inside, bars around it, a ring above and below.
    limb([k, 0.68, 0], [k, 0.72, 0], 0.035, 0.04, IRON), ball(k, 0.785, 0, 0.066, FIRE, { glow: 1 }), ball(k, 0.775, 0.045, 0.036, HOT, { glow: 1.3 }), ball(k - 0.022, 0.795, 0.075, 0.013, DARK), ball(k + 0.022, 0.795, 0.075, 0.013, DARK), limb([k - 0.018, 0.758, 0.076], [k + 0.018, 0.758, 0.076], 0.007, 0.007, DARK),
    ...[-0.075, -0.045, 0, 0.045, 0.075].map((x) => limb([k + x, 0.73, 0.09 - Math.abs(x) * 0.7], [k + x * 0.85, 0.85, 0.09 - Math.abs(x) * 0.7], 0.0085, 0.0085, IRON, { gleam: 0.8 })), limb([k - 0.075, 0.728, 0.05], [k + 0.075, 0.728, 0.05], 0.017, 0.017, IRON, { gleam: 0.8 }), limb([k - 0.062, 0.85, 0.04], [k + 0.062, 0.85, 0.04], 0.02, 0.02, IRON, { gleam: 0.8 }), limb([k, 0.86, 0], [k, 0.89, 0], 0.03, 0.012, IRON),
  ];
}
/** A mountain of sewn flesh in a leather apron, a cleaver in one hand and a hook for the other. */
function butcher({ leg, act, hurt }: Pose): Part[] {
  const fat: RGB = [176, 134, 118], hide: RGB = [84, 52, 36], k = hurt ? 0.05 : 0, hand = act === 1 ? [0.38, 0.86, 0.1] : act > 1 ? [0.14, 0.34, 0.36] : [0.42, 0.36, 0.16];
  const [hx, hy, hz] = hand, tip = act === 1 ? [0.12, 0.17] : act > 1 ? [-0.15, -0.15] : [0.02, -0.2];
  return [
    limb([-0.13, 0.3, 0], [-0.17, 0.06 + Math.max(0, leg) * 0.05, leg * 0.05], 0.11, 0.075, fat), limb([0.13, 0.3, 0], [0.17, 0.06 + Math.max(0, -leg) * 0.05, -leg * 0.05], 0.11, 0.075, fat), limb([-0.17, 0.045 + Math.max(0, leg) * 0.05, 0.03], [-0.2, 0.04 + Math.max(0, leg) * 0.05, 0.13], 0.06, 0.05, DARK), limb([0.17, 0.045 + Math.max(0, -leg) * 0.05, 0.03], [0.2, 0.04 + Math.max(0, -leg) * 0.05, 0.13], 0.06, 0.05, DARK),
    ball(0, 0.42, 0.02, 0.235, fat), limb([-0.14 + k, 0.66, 0], [0.14 + k, 0.66, 0], 0.165, 0.165, fat),
    // The apron and what is on it.
    limb([0, 0.27, 0.13], [k * 0.6, 0.5, 0.15], 0.15, 0.13, hide, { rough: 0.7 }), limb([-0.06 + k, 0.56, 0.13], [0.06 + k, 0.56, 0.13], 0.055, 0.055, hide, { rough: 0.7 }), ball(0.05, 0.42, 0.245, 0.05, GORE, { gleam: 0.5 }), ball(-0.04, 0.33, 0.24, 0.045, GORE, { gleam: 0.5 }), limb([0.05, 0.4, 0.27], [0.055, 0.28, 0.26], 0.018, 0.012, GORE, { gleam: 0.5 }),
    ...[-1, 0, 1].map((n) => limb([-0.13 + n * 0.035, 0.665, 0.165], [-0.115 + n * 0.035, 0.7, 0.165], 0.006, 0.006, DARK)), limb([-0.18, 0.68, 0.16], [-0.07, 0.685, 0.165], 0.006, 0.006, GORE),
    limb([-0.25 + k, 0.68, 0], [-0.37, 0.48, 0.05], 0.1, 0.075, fat), limb([-0.37, 0.48, 0.05], [-0.36, 0.33, 0.14], 0.07, 0.055, fat), limb([-0.36, 0.31, 0.15], [-0.36, 0.23, 0.17], 0.02, 0.016, STEEL, { gleam: 1 }), limb([-0.36, 0.23, 0.17], [-0.31, 0.17, 0.19], 0.016, 0.014, STEEL, { gleam: 1 }), limb([-0.31, 0.17, 0.19], [-0.26, 0.22, 0.2], 0.014, 0.004, STEEL, { gleam: 1 }),
    limb([0.25 + k, 0.7, 0], [(hx + 0.42) / 2, act === 1 ? 0.76 : 0.52, 0.06], 0.1, 0.075, fat), limb([(hx + 0.42) / 2, act === 1 ? 0.76 : 0.52, 0.06], [hx, hy, hz], 0.07, 0.055, fat), ball(hx, hy, hz + 0.03, 0.058, fat),
    limb([hx, hy, hz + 0.08], [hx + tip[0] * 0.4, hy + tip[1] * 0.4, hz + 0.09], 0.017, 0.017, hide), plate([[hx + tip[0] * 0.35 - tip[1] * 0.05, hy + tip[1] * 0.35 + tip[0] * 0.05], [hx + tip[0] * 1.6 - tip[1] * 0.05, hy + tip[1] * 1.6 + tip[0] * 0.05], [hx + tip[0] * 1.6 + tip[1] * 0.6, hy + tip[1] * 1.6 - tip[0] * 0.6], [hx + tip[0] * 0.35 + tip[1] * 0.55, hy + tip[1] * 0.35 - tip[0] * 0.55]], hz + 0.14, [164, 168, 172], { rough: 0.7 }),
    // A small head sunk between the shoulders; the mouth is sewn shut, the sack has one hole.
    limb([k * 1.6, 0.8, 0.07], [k * 1.6, 0.84, 0.05], 0.095, 0.085, [150, 128, 94], { rough: 0.9 }), ball(0.032 + k * 1.6, 0.845, 0.135, 0.024, DARK), ball(0.032 + k * 1.6, 0.845, 0.152, 0.011, [240, 60, 30], { glow: 1.3 }), limb([-0.05 + k * 1.6, 0.775, 0.15], [0.05 + k * 1.6, 0.775, 0.15], 0.007, 0.007, DARK), ...[-0.04, -0.015, 0.01, 0.035].map((x) => limb([x + k * 1.6, 0.76, 0.155], [x + 0.006 + k * 1.6, 0.792, 0.155], 0.005, 0.005, DARK)), limb([-0.08 + k, 0.735, 0.12], [0.08 + k, 0.735, 0.12], 0.018, 0.018, hide),
  ];
}
/** The boiler that heats the deepest hall got up one day: a grate for a belly, pistons for arms, chimneys on its back. */
function furnace({ leg, act, hurt }: Pose): Part[] {
  const iron: RGB = [78, 66, 60], rust: RGB = [122, 66, 38], g = act ? 1.25 : 0.95, k = hurt ? 0.03 : 0, arm = act ? 0.12 : 0;
  const foot = (x: number, l: number) => [limb([x * 0.7, 0.36, 0], [x * 1.05, 0.2, 0.06], 0.085, 0.07, iron, { gleam: 0.4 }), limb([x * 1.05, 0.2, 0.06], [x, 0.07 + Math.max(0, l) * 0.06, 0.03 + l * 0.05], 0.06, 0.06, rust), limb([x - 0.06, 0.045 + Math.max(0, l) * 0.06, 0.08], [x + 0.06, 0.045 + Math.max(0, l) * 0.06, 0.08], 0.05, 0.05, iron, { gleam: 0.4 })];
  return [
    ...foot(-0.24, leg), ...foot(0.24, -leg), limb([-0.14, 0.98, -0.2], [-0.17, 1.2, -0.22], 0.055, 0.05, rust), limb([0.15, 0.98, -0.2], [0.19, 1.14, -0.22], 0.055, 0.05, rust), limb([-0.17, 1.2, -0.22], [-0.17, 1.22, -0.22], 0.062, 0.062, iron), limb([0.19, 1.14, -0.22], [0.19, 1.16, -0.22], 0.062, 0.062, iron),
    limb([k, 0.5, 0], [k, 0.84, 0], 0.3, 0.29, iron, { gleam: 0.35, rough: 0.6 }), limb([-0.26 + k, 0.4, 0.12], [0.26 + k, 0.4, 0.12], 0.035, 0.035, rust), limb([-0.26 + k, 0.8, 0.12], [0.26 + k, 0.8, 0.12], 0.035, 0.035, rust), ...[-0.2, -0.1, 0, 0.1, 0.2].flatMap((x) => [ball(x + k, 0.8, 0.165, 0.012, STEEL, { gleam: 1 }), ball(x + k, 0.4, 0.165, 0.012, STEEL, { gleam: 1 })]),
    // The grate with the fire behind it: this is where it spits.
    ball(k, 0.58, 0.16, 0.17, DARK), ball(k, 0.56, 0.2, 0.145, [226, 84, 18], { glow: g }), ball(k, 0.54, 0.26, 0.105, FIRE, { glow: g }), ball(k, 0.52, 0.31, act > 1 ? 0.1 : 0.06, HOT, { glow: 1.3 }), ...(act > 1 ? [ball(k, 0.55, 0.42, 0.13, FIRE, { glow: 1.2 }), ball(k, 0.55, 0.48, 0.08, HOT, { glow: 1.4 })] : [-0.1, -0.05, 0, 0.05, 0.1].map((x) => limb([x + k, 0.44, 0.4 - Math.abs(x) * 0.6], [x + k, 0.71, 0.38 - Math.abs(x) * 0.6], 0.013, 0.013, DARK))),
    // The dome above it with two gauges that watch you.
    limb([-0.1 + k, 0.94, 0.2], [0.1 + k, 0.94, 0.2], 0.075, 0.075, iron, { gleam: 0.5 }), ...[-0.085, 0.085].flatMap((x) => [ball(x + k, 0.95, 0.27, 0.05, rust), ball(x + k, 0.95, 0.3, 0.036, [255, 90, 20], { glow: 1.2 }), limb([x + k, 0.95, 0.345], [x * 0.75 + k, 0.975, 0.345], 0.006, 0.004, DARK)]), limb([-0.16 + k, 1.035, 0.24], [-0.02 + k, 0.99, 0.3], 0.024, 0.02, iron), limb([0.16 + k, 1.035, 0.24], [0.02 + k, 0.99, 0.3], 0.024, 0.02, iron),
    ...[-1, 1].flatMap((s) => [ball(s * 0.33 + k, 0.82, 0, 0.095, rust), limb([s * 0.35 + k, 0.82, 0.02], [s * 0.47, 0.62 + arm, 0.08], 0.045, 0.045, STEEL, { gleam: 1 }), limb([s * 0.47, 0.62 + arm, 0.08], [s * 0.46, 0.42 + arm * 1.8, 0.18], 0.065, 0.075, iron, { gleam: 0.4 }), ...[-0.05, 0, 0.05].map((o) => limb([s * 0.46 + o, 0.36 + arm * 1.8, 0.2], [s * 0.45 + o * 1.3, 0.27 + arm * 1.8, 0.25], 0.024, 0.012, STEEL, { gleam: 0.8 }))]),
  ];
}

export interface MonsterSet { walk: Frame[]; aim: Frame; attack: Frame; pain: Frame; die: Frame[]; dead: Frame }
function monster(build: (p: Pose) => Part[], mid: number): MonsterSet {
  const unit = 92, at = (p: Pose, more: Part[] = []) => model([...build(p), ...more], unit);
  return {
    walk: [at({ leg: 1, act: 0 }), at({ leg: -1, act: 0 })], aim: at({ leg: 0, act: 1 }), attack: at({ leg: 0, act: 2 }), pain: at({ leg: 0.5, act: 0, hurt: true }, spray(0, mid, 9, 0.16)),
    die: [model([...felled(build({ leg: 0.5, act: 0, hurt: true }), 0.45, 0.9), ...spray(0, mid, 22, 0.28)], unit), model([...felled(build({ leg: 1, act: 0, hurt: true }), 1.05, 0.7), ...spray(0, mid * 0.5, 26, 0.36), ...pool(0.2)], unit)],
    dead: model([...felled(build({ leg: 1, act: 0, hurt: true }), 1.5, 0.45), ...pool(0.42)], unit),
  };
}
function barrel(): MonsterSet {
  const c: RGB = [98, 88, 44], one = model([...Array.from({ length: 23 }, (_, n) => { const x = (n - 11) / 11.5, k = 0.28 + Math.max(0, Math.sqrt(1 - x * x) * 0.75 - x * 0.35) + (n > 6 && n < 9 ? 0.25 : 0); return box(x * 0.185 - 0.009, 0.02, x * 0.185 + 0.009, 0.48, 0.05, [c[0] * k, c[1] * k, c[2] * k] as RGB, { rough: 0.6 }); }), ...[0.04, 0.2, 0.34, 0.47].map((y) => limb([-0.17, y, 0.09], [0.17, y, 0.09], 0.013, 0.013, IRON, { gleam: 0.7 })), limb([-0.13, 0.485, 0.02], [0.13, 0.485, 0.02], 0.02, 0.02, DARK), plate([[-0.075, 0.22], [0.075, 0.22], [0, 0.33]], 0.25, [226, 160, 30]), limb([0, 0.25, 0.26], [0, 0.29, 0.26], 0.009, 0.011, DARK)], 92);
  return { walk: [one, one], aim: one, attack: one, pain: one, die: [one, one], dead: one };
}

const GUNMETAL: RGB = [66, 68, 74], GLOVE: RGB = [78, 58, 42], SLEEVE: RGB = [58, 62, 54];
export interface WeaponSet { hold: HTMLCanvasElement; fire: HTMLCanvasElement }
/** A weapon as seen over it, in points; the lower edge lies on the lower edge of the picture. Always the same width, so that it does not jump. */
function held(parts: Part[], flash: { x: number; y: number; r: number } | null): HTMLCanvasElement {
  const all = [...parts, ...(flash ? [...Array.from({ length: 26 }, (_, i) => { const a = speck(i, 91) * 6.283, d = speck(i, 92) * flash.r, k = 1 - d / flash.r; return ball(flash.x + Math.cos(a) * d * 1.15, flash.y + Math.sin(a) * d, -40 + k * 20, flash.r * (0.18 + k * 0.42), k > 0.7 ? HOT : k > 0.35 ? FIRE : [220, 88, 24], { glow: 1.15, rough: 0.8 }); }), ...[0.2, 1.15, 2.0, 2.9, 4.0, 5.3].map((a, i) => limb([flash.x, flash.y, -46], [flash.x + Math.cos(a) * flash.r * (1.2 + speck(i, 95) * 0.8), flash.y + Math.sin(a) * flash.r * (1.1 + speck(i, 96) * 0.7), -46], flash.r * 0.34, 0.8, [236, 120, 34], { glow: 1 }))] : [])];
  const f = model(all, 1), k = document.createElement('canvas'); k.width = 170; k.height = f.h;
  const x = k.getContext('2d')!, one = document.createElement('canvas'); one.width = f.w; one.height = f.h;
  one.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(f.pix.buffer as ArrayBuffer), f.w, f.h), 0, 0);
  x.drawImage(one, Math.round(85 - f.w / 2), 0);
  return k;
}
/** A gloved fist around something at x, y. `s` is the side the arm comes from. */
const fist = (x: number, y: number, s: number): Part[] => [limb([x + s * 34, -14, 6], [x + s * 9, y - 8, 8], 17, 12, SLEEVE, { rough: 0.6 }), ball(x + s * 4, y - 2, 14, 12, GLOVE), ...[0, 1, 2, 3].map((n) => limb([x + s * 8, y + 5 - n * 5, 22], [x - s * 7, y + 4 - n * 5, 24], 4, 3.4, GLOVE)), limb([x + s * 6, y + 6, 20], [x - s * 2, y + 12, 20], 4, 3.2, GLOVE)];
function weapons(): WeaponSet[] {
  const bar = (up: boolean): Part[] => (up ? [...fist(20, 42, 1), limb([18, 46, 18], [-34, 78, -30], 4.5, 3.5, STEEL, { gleam: 1 }), limb([-34, 78, -30], [-42, 72, -32], 3.5, 2, STEEL, { gleam: 1 })] : [...fist(38, 28, 1), limb([38, 16, 18], [24, 84, 0], 4.8, 4, STEEL, { gleam: 1 }), limb([24, 84, 0], [14, 90, 0], 4, 2.2, STEEL, { gleam: 1 }), ball(25, 78, 1, 4.6, GORE)]);
  const pistol = (k: number): Part[] => [...fist(0, 22 - k * 0.4, 1), ...fist(-6, 17 - k * 0.4, -1), box(-8, 30 - k, 8, 52 - k, 30, GUNMETAL, { rough: 0.2 }), box(-6, 52 - k, 6, 58 - k, 28, [96, 98, 104], { rough: 0.2 }), box(-7, 32 - k, 7, 36 - k, 31, DARK), limb([-3, 45 - k, 31], [3, 45 - k, 31], 3, 3, [40, 40, 44]), box(-6, 58 - k, -3, 62 - k, 31, DARK), box(3, 58 - k, 6, 62 - k, 31, DARK), box(-1, 58 - k, 1, 61 - k, 20, [230, 220, 200])];
  const shotgun = (k: number): Part[] => [limb([-6, 6 - k, 10], [-4, 72 - k, -40], 7.5, 5, GUNMETAL, { gleam: 0.9, rough: 0.2 }), limb([8, 6 - k, 10], [5, 72 - k, -40], 7.5, 5, GUNMETAL, { gleam: 0.9, rough: 0.2 }), limb([1, 10 - k, 16], [0.5, 70 - k, -30], 2, 1.4, STEEL, { gleam: 1 }), limb([1, -6 - k, 4], [1, 34 - k, -14], 15, 12, [104, 62, 32], { rough: 0.6 }), ...fist(-14, 26 - k, -1), ...fist(20, 6 - k, 1), ball(0.5, 74 - k, -34, 2, [230, 220, 200])];
  const ripper = (k: number): Part[] => [limb([0, 0 - k, 0], [0, 40 - k, -10], 24, 19, GUNMETAL, { rough: 0.3, gleam: 0.4 }), ...[0, 1, 2, 3, 4, 5].map((n) => limb([Math.cos(n * 1.047 + k * 0.3) * 11, 40 - k + Math.sin(n * 1.047 + k * 0.3) * 8, 2], [Math.cos(n * 1.047 + k * 0.3) * 8, 66 - k + Math.sin(n * 1.047 + k * 0.3) * 6, -24 + Math.sin(n) * 4], 4.6, 3.8, STEEL, { gleam: 0.9 })), limb([-14, 42 - k, 12], [14, 42 - k, 12], 5, 5, IRON, { gleam: 0.7 }), limb([-12, 60 - k, -8], [12, 60 - k, -8], 3.4, 3.4, IRON, { gleam: 0.7 }), limb([24, 10 - k, 6], [40, 2 - k, 4], 9, 8, [146, 112, 40], { gleam: 0.6 }), ...fist(-24, 20 - k, -1)];
  const launcher = (k: number): Part[] => [limb([0, 0 - k, 0], [0, 58 - k, -20], 27, 21, [82, 88, 66], { rough: 0.4, gleam: 0.3 }), limb([0, 60 - k, -16], [0, 66 - k, -18], 24, 24, GUNMETAL, { gleam: 0.6 }), ball(0, 68 - k, -10, 17, DARK), ball(0, 66 - k, 4, 9, [150, 40, 28], { gleam: 0.8 }), limb([-20, 22 - k, 16], [20, 22 - k, 16], 4, 4, IRON, { gleam: 0.7 }), box(-3, 88 - k, 3, 97 - k, 0, IRON), ...fist(-28, 24 - k, -1), ...fist(30, 14 - k, 1)];
  return [
    { hold: held(bar(false), null), fire: held(bar(true), null) },
    { hold: held(pistol(0), null), fire: held(pistol(5), { x: 0, y: 66, r: 10 }) },
    { hold: held(shotgun(0), null), fire: held(shotgun(9), { x: 0, y: 70, r: 14 }) },
    { hold: held(ripper(0), null), fire: held(ripper(3), { x: 0, y: 69, r: 12 }) },
    { hold: held(launcher(30), null), fire: held(launcher(38), { x: 0, y: 50, r: 17 }) },
  ];
}

const keycard = (c: RGB): Frame => model([box(-0.075, 0.08, 0.075, 0.3, 0, c, { rough: 0.15 }), box(-0.055, 0.21, 0.055, 0.27, 0.01, [235, 232, 220], { rough: 0.1 }), box(-0.055, 0.115, 0.055, 0.135, 0.01, DARK), limb([-0.03, 0.31, 0], [0.03, 0.31, 0], 0.012, 0.012, STEEL, { gleam: 1 }), limb([-0.06, 0.01, -0.1], [0.06, 0.01, -0.1], 0.01, 0.01, DARK)], 120);
const bottle = (c: RGB, s: number): Part[] => [limb([0, 0.05 * s, 0], [0, 0.1 * s, 0], 0.05 * s, 0.05 * s, c, { gleam: 1, rough: 0.1 }), limb([0, 0.14 * s, 0], [0, 0.18 * s, 0], 0.022 * s, 0.022 * s, [190, 200, 200], { gleam: 1 }), ball(0, 0.2 * s, 0, 0.026 * s, [110, 76, 44])];
const round3 = (x: number, y: number, r: number, l: number, c: RGB): Part[] => [limb([x, y, 0], [x, y + l, 0], r, r, [190, 146, 54], { gleam: 1, rough: 0.1 }), limb([x, y + l, 0], [x, y + l + r * 1.4, 0], r * 0.95, r * 0.3, c, { gleam: 0.7, rough: 0.1 })];
const lying = (parts: Part[]): Frame => model(parts, 110);
function things(): Record<ItemKind, Frame> {
  return {
    red: keycard([206, 44, 36]), blue: keycard([52, 104, 222]), yellow: keycard([224, 184, 36]),
    med: lying([box(-0.15, 0.0, 0.15, 0.18, 0, [206, 200, 184], { rough: 0.25 }), box(-0.15, 0.18, 0.15, 0.205, 0.01, [150, 144, 130]), box(-0.02, 0.035, 0.02, 0.15, 0.02, [58, 150, 82]), box(-0.06, 0.073, 0.06, 0.112, 0.02, [58, 150, 82]), limb([-0.04, 0.215, 0], [0.04, 0.215, 0], 0.011, 0.011, IRON)]),
    vial: lying(bottle([70, 170, 200], 1)),
    armour: lying([limb([-0.07, 0.17, 0], [-0.06, 0.07, 0], 0.085, 0.07, [74, 104, 70], { gleam: 0.5 }), limb([0.07, 0.17, 0], [0.06, 0.07, 0], 0.085, 0.07, [74, 104, 70], { gleam: 0.5 }), ball(0, 0.27, 0.05, 0.05, DARK), limb([-0.12, 0.26, 0], [-0.15, 0.24, 0], 0.045, 0.035, [58, 82, 56]), limb([0.12, 0.26, 0], [0.15, 0.24, 0], 0.045, 0.035, [58, 82, 56]), limb([-0.1, 0.1, 0.08], [0.1, 0.1, 0.08], 0.012, 0.012, DARK)]),
    clip: lying([box(-0.05, 0, 0.05, 0.13, 0, GUNMETAL, { rough: 0.2 }), ...[-0.03, 0, 0.03].flatMap((x) => round3(x, 0.12, 0.013, 0.03, [170, 90, 50]))]),
    shells: lying([...[-0.09, -0.045, 0, 0.045, 0.09].flatMap((x): Part[] => [limb([x, 0.025, 0], [x, 0.05, 0], 0.021, 0.021, [190, 146, 54], { gleam: 1 }), limb([x, 0.06, 0], [x, 0.12, 0], 0.02, 0.02, [170, 36, 28], { gleam: 0.5 })])]),
    rockets: lying([-0.07, 0, 0.07].flatMap((x): Part[] => [limb([x, 0.04, 0], [x, 0.17, 0], 0.028, 0.028, [92, 98, 74], { gleam: 0.6 }), limb([x, 0.18, 0], [x, 0.235, 0], 0.028, 0.008, [160, 44, 30], { gleam: 0.7 })])),
    shotgun: lying([limb([-0.27, 0.07, 0], [0.02, 0.09, 0], 0.017, 0.017, GUNMETAL, { gleam: 1 }), limb([-0.27, 0.1, 0], [0.02, 0.115, 0], 0.017, 0.017, GUNMETAL, { gleam: 1 }), limb([0.02, 0.095, 0], [0.12, 0.09, 0], 0.035, 0.028, GUNMETAL), limb([0.12, 0.085, 0], [0.28, 0.05, 0], 0.026, 0.045, [122, 72, 36])]),
    ripper: lying([...[0.06, 0.09, 0.12].map((y) => limb([-0.27, y, 0], [-0.02, y, 0], 0.014, 0.014, STEEL, { gleam: 1 })), limb([-0.2, 0.05, 0.01], [-0.2, 0.13, 0.01], 0.014, 0.014, IRON), limb([0.0, 0.09, 0], [0.16, 0.09, 0], 0.062, 0.055, GUNMETAL, { gleam: 0.5 }), limb([0.18, 0.09, 0], [0.24, 0.05, 0], 0.03, 0.022, [110, 66, 34]), ball(0.07, 0.045, 0.03, 0.045, [146, 112, 40])]),
    launcher: lying([limb([-0.25, 0.1, 0], [0.16, 0.1, 0], 0.052, 0.052, [82, 88, 66], { gleam: 0.4 }), limb([-0.27, 0.1, 0], [-0.25, 0.1, 0], 0.062, 0.062, GUNMETAL), limb([0.18, 0.1, 0], [0.25, 0.1, 0], 0.035, 0.055, GUNMETAL), limb([0.0, 0.06, 0], [0.02, 0.015, 0], 0.018, 0.015, DARK)]),
    gold: lying([box(-0.09, 0, 0.0, 0.045, 0, [226, 176, 44], { rough: 0.2 }), box(0.005, 0, 0.095, 0.045, 0, [206, 156, 36], { rough: 0.2 }), box(-0.045, 0.047, 0.05, 0.092, 0.01, [250, 206, 76], { rough: 0.2 })]),
  };
}
function decor(): Record<DecorKind, Frame> {
  const bone = (a: number[], b: number[]): Part => limb([...a, 0], [...b, 0], 0.014, 0.014, BONE);
  return {
    lamp: model([limb([0, 0.03, 0], [0, 0.55, 0], 0.018, 0.018, IRON, { gleam: 0.6 }), limb([-0.07, 0.02, 0], [0.07, 0.02, 0], 0.02, 0.02, IRON), limb([0, 0.62, 0], [0, 0.68, 0], 0.055, 0.045, [255, 206, 110], { glow: 1.2 }), limb([-0.05, 0.56, 0.02], [0.05, 0.56, 0.02], 0.014, 0.014, IRON), limb([-0.045, 0.74, 0.02], [0.045, 0.74, 0.02], 0.018, 0.018, IRON), ...[-0.055, 0, 0.055].map((x) => limb([x, 0.56, 0.05], [x, 0.74, 0.05], 0.006, 0.006, DARK))], 92),
    bones: model([...pool(0.18), bone([-0.18, 0.03], [0.02, 0.06]), bone([-0.05, 0.02], [0.17, 0.05]), ...[0, 1, 2, 3].map((n) => limb([-0.06 + n * 0.035, 0.03, 0.02], [-0.08 + n * 0.04, 0.12, 0.02], 0.009, 0.007, BONE)), ball(0.13, 0.09, 0.05, 0.062, BONE), ball(0.107, 0.095, 0.105, 0.017, DARK), ball(0.15, 0.095, 0.105, 0.017, DARK), limb([0.11, 0.045, 0.08], [0.15, 0.045, 0.08], 0.018, 0.018, BONE)], 92),
    hang: model([...Array.from({ length: 11 }, (_, n) => ball((n % 2 ? 0.008 : -0.008), 0.18 + n * 0.04, 0, 0.018, IRON, { gleam: 0.8 })), limb([0, 0.16, 0], [0.03, 0.08, 0], 0.014, 0.013, STEEL, { gleam: 1 }), limb([0.03, 0.08, 0], [-0.02, 0.04, 0], 0.013, 0.012, STEEL, { gleam: 1 }), limb([-0.02, 0.04, 0], [-0.045, 0.09, 0], 0.012, 0.004, STEEL, { gleam: 1 }), ball(-0.02, 0.045, 0.01, 0.014, GORE)], 92),
    cart: model([ball(-0.17, 0.05, 0.1, 0.05, IRON, { gleam: 0.6 }), ball(0.17, 0.05, 0.1, 0.05, IRON, { gleam: 0.6 }), ball(-0.17, 0.05, 0.15, 0.018, DARK), ball(0.17, 0.05, 0.15, 0.018, DARK), plate([[-0.2, 0.09], [0.2, 0.09], [0.27, 0.34], [-0.27, 0.34]], 0.08, [116, 72, 44], { rough: 0.9 }), limb([-0.27, 0.34, 0.08], [0.27, 0.34, 0.08], 0.018, 0.018, IRON, { gleam: 0.6 }), ...[-0.17, -0.06, 0.05, 0.16].map((x, n) => ball(x, 0.35, 0, 0.07 + (n % 2) * 0.02, [42, 40, 44], { rough: 0.9, gleam: 0.4 }))], 92),
  };
}

export interface Figures { monsters: MonsterSet[]; items: Record<ItemKind, Frame>; decor: Record<DecorKind, Frame>; shots: Frame[][]; puffs: Frame[][]; weapons: WeaponSet[] }
let made: Figures | null = null;
/** Every picture of every figure, made once. */
export function figures(): Figures {
  if (made) return made;
  const monsters: MonsterSet[] = [monster(husk, 0.5), monster(hound, 0.32), monster(warden, 0.55), monster(butcher, 0.55), monster(furnace, 0.6)];
  monsters[BARREL] = barrel();
  // Fire is a heap of many small tongues with no order in it: hot in the middle, dark red at the rim.
  const fire = (r: number, n: number, seed: number, cool: number): Part[] => Array.from({ length: n }, (_, i) => {
    const a = speck(i, seed) * 6.283, d = Math.sqrt(speck(i, seed + 1)) * r, in0 = 1 - d / r, heat = in0 - cool + (speck(i, seed + 2) - 0.5) * 0.35, c: RGB = heat > 0.62 ? HOT : heat > 0.3 ? FIRE : heat > -0.05 ? [212, 78, 20] : heat > -0.35 ? [120, 38, 18] : [62, 54, 50];
    return ball(Math.cos(a) * d, Math.sin(a) * d * 0.9, in0 * r * 0.6, r * (0.16 + in0 * 0.2 + speck(i, seed + 3) * 0.1), c, { glow: heat > -0.05 ? 1.1 : 0, rough: 0.9 });
  });
  const flame = (r: number, n: number): Frame => model(fire(r * 1.15, 46, n * 9 + 3, 0.05), 92, false);
  const burst = (n: number): Frame => model(fire(0.2 + n * 0.11, 90, n * 11 + 40, [-0.35, 0.05, 0.5, 1.05][n]), 80, false);
  const bits = (c: RGB, n: number, wet: number): Frame => model(Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, d = (0.03 + n * 0.045) * (0.4 + speck(i, 5) * 0.8); return ball(Math.cos(a) * d, Math.sin(a) * d - n * n * 0.012, 0, 0.03 - n * 0.006, c, { gleam: wet, rough: 0.6 }); }), 92, false);
  made = {
    monsters, items: things(), decor: decor(), weapons: weapons(),
    shots: [[flame(0.09, 0), flame(0.09, 1)], [flame(0.13, 0), flame(0.13, 1)], [0, 1].map((n) => model([ball(0, 0, 0, 0.05, [92, 98, 74], { gleam: 0.8 }), ball(0, 0, -0.2, 0.08 + n * 0.02, FIRE, { glow: 1.1 }), ball(0, 0, 0.04, 0.026, DARK)], 92, false))],
    puffs: [[0, 1, 2].map((n) => bits([150, 142, 130], n, 0)), [0, 1, 2].map((n) => bits(GORE, n, 0.6)), [0, 1, 2, 3].map(burst)],
  };
  return made;
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { AIR, BASE, BED, CHUNK, DOOR_X, DOOR_Z, EMBER, GLASS, HIGH, LAMP, LANTERN, MUSHROOM, OPEN_X, SIZE, TORCH, WATER, cell, isDoor, isFull, isPlant, type World } from '../../lib/games/builder';
import { DOOR_TOP, skinOf } from './tiles';

/**
 * Turns a part of the world (16 by 16 cubes, all heights) into faces for the graphics chip: only the faces that can
 * be seen, with the light at each corner and a little shade where cubes meet. Eight bytes for a corner:
 * place x, z (in eighths) and y (in quarters) inside the part and the picture's number; light of the sky, light of lamps, shade, and which corner.
 */
const LAYER = SIZE * SIZE;
/** For each side: where it looks, its shade, and its four corners, going round so that the front is seen. */
const SIDES: { n: [number, number, number]; dark: number; tile: 0 | 1 | 2; c: [number, number, number][] }[] = [
  { n: [0, 1, 0], dark: 1, tile: 0, c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], dark: 0.58, tile: 2, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [1, 0, 0], dark: 0.82, tile: 1, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], dark: 0.76, tile: 1, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 0, 1], dark: 0.9, tile: 1, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], dark: 0.68, tile: 1, c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
/** For each side and corner: the three cells in front of the face that touch this corner. */
const ROUND = SIDES.map(({ n, c }) => c.map((p) => { const a = [0, 1, 2].filter((i) => !n[i]), d = p.map((v) => v * 2 - 1), at = (use: number[]) => [0, 1, 2].map((i) => n[i] + (use.includes(i) ? d[i] : 0)); return [at([a[0]]), at([a[1]]), at(a)]; }));
/** Bright by itself, whatever stands round it. */
const bright = (k: number) => k === LAMP || k === LANTERN || k === EMBER;
const SHADE = [0.55, 0.72, 0.87, 1];

let room = 4096, pos = new Uint8Array(room * 16), lit = new Uint8Array(room * 16), wat = new Uint8Array(4096 * 16);
const more = () => { room *= 2; const a = new Uint8Array(room * 16), b = new Uint8Array(room * 16); a.set(pos); b.set(lit); pos = a; lit = b; };

export interface Part { quads: number; pos: Uint8Array; lit: Uint8Array; water: Uint8Array; low: number; high: number }
export function partOf(w: World, cx: number, cz: number): Part {
  const { cells, sky, lamp } = w; let n = 0, nw = 0, low = HIGH, high = 0;
  const x0 = cx * CHUNK, z0 = cz * CHUNK, S = [0, 0, 0, 0], L = [0, 0, 0, 0], A = [0, 0, 0, 0];
  for (let y = 0; y < HIGH; y++) for (let z = z0; z < z0 + CHUNK; z++) for (let x = x0; x < x0 + CHUNK; x++) {
    const i = x + z * SIZE + y * LAYER, k = cells[i]; if (k === AIR) continue;
    if (k === WATER) {
      if (y + 1 >= HIGH || cells[i + LAYER] !== WATER) { if ((nw + 1) * 16 > wat.length) { const a = new Uint8Array(wat.length * 2); a.set(wat); wat = a; } if (cell(w, x, y + 1, z) === AIR || !isFull(cell(w, x, y + 1, z))) { for (let v = 0; v < 4; v++) { const p = SIDES[0].c[v], o = (nw * 4 + v) * 4; wat[o] = (x - x0 + p[0]) * 8; wat[o + 1] = (y + 1) * 4; wat[o + 2] = (z - z0 + p[2]) * 8; wat[o + 3] = y + 1 < HIGH ? Math.max(sky[i + LAYER], lamp[i + LAYER]) * 17 : 255; } nw++; } }
      continue;
    }
    if (isPlant(k)) {
      // Two pictures standing across each other, seen from both sides.
      if (n + 4 > room) more(); const t = skinOf[k][1], s = sky[i] * 17, l = k === TORCH || k === MUSHROOM ? 255 : lamp[i] * 17;
      for (const [ax, az, bx, bz] of [[0, 0, 1, 1], [1, 1, 0, 0], [1, 0, 0, 1], [0, 1, 1, 0]]) { for (let v = 0; v < 4; v++) { const o = (n * 4 + v) * 4, far = v === 1 || v === 2; pos[o] = (x - x0 + (far ? bx : ax)) * 8; pos[o + 1] = (y + (v > 1 ? 1 : 0)) * 4; pos[o + 2] = (z - z0 + (far ? bz : az)) * 8; pos[o + 3] = t; lit[o] = s; lit[o + 1] = l; lit[o + 2] = 245; lit[o + 3] = v; } n++; }
      low = Math.min(low, y); high = Math.max(high, y + 1); continue;
    }
    if (k === BED || isDoor(k)) {
      // Boxes that do not fill their cell: a door is thin, and an open one stands at the side.
      if (n + 6 > room) more(); let up = 0; if (k !== BED) while (y - up > 0 && cells[i - (up + 1) * LAYER] === k) up++;
      const [a0, a1, c0, c1, tall] = k === BED ? [0, 8, 0, 8, 2] : k === DOOR_X ? [0, 8, 3, 5, 4] : k === DOOR_Z ? [3, 5, 0, 8, 4] : k === OPEN_X ? [0, 2, 0, 8, 4] : [0, 8, 0, 2, 4], s = sky[i] * 17, l = lamp[i] * 17;
      for (let f = 0; f < 6; f++) { const { dark, tile, c } = SIDES[f]; for (let v = 0; v < 4; v++) { const o = (n * 4 + v) * 4, p = c[v]; pos[o] = (x - x0) * 8 + (p[0] ? a1 : a0); pos[o + 1] = y * 4 + (p[1] ? tall : 0); pos[o + 2] = (z - z0) * 8 + (p[2] ? c1 : c0); pos[o + 3] = up % 2 ? DOOR_TOP : skinOf[k][tile]; lit[o] = s; lit[o + 1] = l; lit[o + 2] = dark * 255; lit[o + 3] = v; } n++; }
      low = Math.min(low, y); high = Math.max(high, y + 1); continue;
    }
    for (let f = 0; f < 6; f++) {
      const { n: d, dark, tile, c } = SIDES[f], X = x + d[0], Y = y + d[1], Z = z + d[2];
      // Nobody ever sees the world from below or from outside under the sea.
      if (Y < 0 || X < 0 || Z < 0 || X >= SIZE || Z >= SIZE) continue;
      const front = cell(w, X, Y, Z); if (isFull(front) || (front === GLASS && k === GLASS) || (k === BASE && f === 1)) continue;
      const j = X + Z * SIZE + Y * LAYER, fs = Y < HIGH ? sky[j] : 15, fl = Y < HIGH ? lamp[j] : 0;
      for (let v = 0; v < 4; v++) {
        const q = ROUND[f][v]; let s = fs, l = fl, m = 1, shut = 0, both = 0;
        for (let e = 0; e < 3; e++) {
          const a = x + q[e][0], b = y + q[e][1], g = z + q[e][2], solid = isFull(cell(w, a, b, g));
          if (solid) { shut++; if (e < 2) both++; } else if (e === 2 && both === 2) { /* round the corner: not to be seen from here */ } else if (a >= 0 && g >= 0 && a < SIZE && g < SIZE && b >= 0 && b < HIGH) { const o = a + g * SIZE + b * LAYER; s += sky[o]; l += lamp[o]; m++; }
        }
        S[v] = s / m; L[v] = bright(k) ? 15 : l / m; A[v] = bright(k) ? 1 : SHADE[both === 2 ? 0 : 3 - shut];
      }
      if (n >= room) more();
      // The face is cut into two triangles along the line that keeps the shade even.
      const turn = A[0] + A[2] < A[1] + A[3] ? 1 : 0;
      for (let u = 0; u < 4; u++) { const v = (u + turn) & 3, o = (n * 4 + u) * 4, p = c[v]; pos[o] = (x - x0 + p[0]) * 8; pos[o + 1] = (y + p[1]) * 4; pos[o + 2] = (z - z0 + p[2]) * 8; pos[o + 3] = skinOf[k][tile]; lit[o] = S[v] * 17; lit[o + 1] = L[v] * 17; lit[o + 2] = A[v] * (bright(k) ? 1 : dark) * 255; lit[o + 3] = v; }
      n++; if (y < low) low = y; if (y + 1 > high) high = y + 1;
    }
  }
  return { quads: n, pos: pos.slice(0, n * 16), lit: lit.slice(0, n * 16), water: wat.slice(0, nw * 16), low, high };
}
/** A single cube round the middle, for the one in the hand. */
export function oneCube(k: number): { pos: Float32Array; tile: Uint8Array; lit: Uint8Array } {
  const flat = isPlant(k) || isDoor(k), sides = flat ? [SIDES[4], SIDES[5]] : SIDES, p: number[] = [], t: number[] = [], l: number[] = [];
  for (const s of sides) s.c.forEach((c, v) => { p.push(c[0] - 0.5, c[1] - 0.5, flat ? 0 : c[2] - 0.5); t.push(0, 0, 0, skinOf[k][s.tile]); l.push(255, bright(k) || k === TORCH ? 255 : 0, (flat ? 1 : s.dark) * 255, v); });
  return { pos: new Float32Array(p), tile: new Uint8Array(t), lit: new Uint8Array(l) };
}

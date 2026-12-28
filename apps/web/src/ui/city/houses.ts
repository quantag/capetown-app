// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, LatheGeometry, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { DOOR_H, DOOR_W, GROUND, PITCH, UPPER, into, type Building } from '../../lib/city/plan';
import { beam, box, leafy, type Stock } from './stock';

/**
 * The houses. Each folder of Apps has a house that shows what is in it: Games a timbered house with chess pieces and
 * dice, Development a brick works with cogwheels, Media a cinema, Music a hall with piano keys, Business a bank with
 * columns, and so on. A folder with no style of its own gets the timbered house in the next colours.
 */
interface Style {
  low: 'stones' | 'brick' | 'plaster'; lowTint: string;
  up: 'plaster' | 'brick' | 'stones'; upTint: string;
  /** Timber crossing the upper storey; its colour. */
  frame: 'cross' | 'posts' | null; wood: string;
  roof: 'hip' | 'slate' | 'flat' | 'thatch'; roofTint: string;
  shutter: string; board: string; flowers: boolean;
}
const TIMBERED: Style = { low: 'stones', lowTint: '#ffffff', up: 'plaster', upTint: '#ffffff', frame: 'cross', wood: '#6a4f3c', roof: 'hip', roofTint: '#ffffff', shutter: '#5e8076', board: '#ef7d22', flowers: true };
const STYLES: Record<string, Partial<Style>> = {
  games: {},
  productivity: { up: 'plaster', upTint: '#fff6e4', low: 'plaster', lowTint: '#e9c98f', frame: 'posts', wood: '#e8dcc6', roof: 'slate', roofTint: '#7f93aa', shutter: '#31557d', board: '#2f6fb2' },
  development: { low: 'brick', up: 'brick', frame: null, roof: 'flat', shutter: '#3a4a50', board: '#1f8f86', flowers: false },
  life: { low: 'stones', up: 'plaster', upTint: '#fff3d6', frame: 'cross', wood: '#94683f', roof: 'thatch', roofTint: '#e3bd6c', shutter: '#6f9a52', board: '#4f8f3c' },
  media: { low: 'plaster', lowTint: '#7c3040', up: 'plaster', upTint: '#a63d4c', frame: null, roof: 'flat', shutter: '#e9c46a', board: '#b02a4c', flowers: false },
  music: { low: 'plaster', lowTint: '#8d7cb8', up: 'plaster', upTint: '#e9ddf5', frame: 'posts', wood: '#6f5a98', roof: 'slate', roofTint: '#7c6aa8', shutter: '#5b4c86', board: '#7a4fc0' },
  business: { low: 'stones', lowTint: '#fff8ea', up: 'plaster', upTint: '#fdf6e6', frame: null, roof: 'slate', roofTint: '#86b3a0', shutter: '#8b7a55', board: '#8a6a1f' },
  vr: { low: 'plaster', lowTint: '#dfeaf0', up: 'plaster', upTint: '#f4fbff', frame: null, roof: 'flat', shutter: '#38c4d8', board: '#1892b8', flowers: false },
  tools: { low: 'stones', lowTint: '#d8d2c8', up: 'stones', upTint: '#d8d2c8', frame: 'posts', wood: '#54453a', roof: 'slate', roofTint: '#6b6763', shutter: '#a3512c', board: '#b0562a' },
};
const MORE: Partial<Style>[] = [{ upTint: '#ffe9cf', shutter: '#8a4a3a', board: '#b8443a' }, { upTint: '#e9f2e2', shutter: '#4f6f8a', board: '#3f7fae', roofTint: '#cdb7a6' }, { upTint: '#fbe3dc', shutter: '#6a5a8a', board: '#7a63c0' }];
export const styleOf = (id: string, i: number): Style => ({ ...TIMBERED, ...(STYLES[id] ?? MORE[i % MORE.length]) });

/** A roof with four slopes and a ridge over a rectangle `w` by `d`; its tiles run up the slope at their true size. */
export function hipRoof(w: number, d: number, high: number): BufferGeometry {
  const turned = d > w, L = turned ? d : w, S = turned ? w : d, a = L / 2, b = S / 2, r = Math.max(0, a - b * 0.95), T = 2.4;
  const pos: number[] = [], uv: number[] = [], long = Math.hypot(b, high) / T, short = Math.hypot(a - r, high) / T;
  const put = (p: number[][], t: number[][]) => { for (const [x, y, z] of p) { if (turned) pos.push(z, y, -x); else pos.push(x, y, z); } for (const q of t) uv.push(...q); };
  const A = [-a, 0, b], B = [a, 0, b], C = [a, 0, -b], D = [-a, 0, -b], P = [-r, high, 0], Q = [r, high, 0];
  put([A, B, Q, A, Q, P], [[-a / T, 0], [a / T, 0], [r / T, long], [-a / T, 0], [r / T, long], [-r / T, long]]);
  put([C, D, P, C, P, Q], [[-a / T, 0], [a / T, 0], [r / T, long], [-a / T, 0], [r / T, long], [-r / T, long]]);
  put([B, C, Q], [[-b / T, 0], [b / T, 0], [0, short]]); put([D, A, P], [[-b / T, 0], [b / T, 0], [0, short]]);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals();
  return g;
}
export const lathe = (pts: [number, number][], n = 20) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), n);

/** A cushion of flowers or leaves: three cards that cross each other. */
export function cushion(k: Stock, stuff: string, x: number, y: number, z: number, w: number, h: number, ry = 0, n = 3, colour = '#ffffff') {
  for (let i = 0; i < n; i++) k.add(stuff, leafy(w, h), colour, x, y, z, ry + i * Math.PI / n);
}
/** A clay pot with flowers. */
export function pot(k: Stock, x: number, z: number, s = 1, flower = 'geranium') {
  k.add('clay', lathe([[0.2, 0], [0.26, 0.05], [0.34, 0.5], [0.4, 0.52], [0.4, 0.6], [0.32, 0.6], [0.3, 0.52], [0.001, 0.5]], 14), '#c9b69c', x, 0, z, 0, 0, 0, s);
  cushion(k, flower, x, 0.95 * s, z, 1.15 * s, 0.95 * s, x);
}

/** A window on a wall that looks along +z: glass set back in a frame, bars, a sill, shutters, a box of flowers. */
function pane(k: Stock, s: Style, put: Put, x: number, y: number, w: number, h: number, box_: boolean, seed: number) {
  put('glass', new PlaneGeometry(w, h), seed % 5 === 0 ? '#ffd9a0' : '#ffffff', x, y, 0.03);
  for (const e of [-1, 1]) { put('paint', new BoxGeometry(0.1, h + 0.2, 0.16), '#f4ecdc', x + e * (w / 2 + 0.03), y, 0.08); put('paint', new BoxGeometry(w + 0.1, 0.1, 0.16), '#f4ecdc', x, y + e * (h / 2 + 0.03), 0.08); }
  put('paint', new BoxGeometry(0.06, h, 0.09), '#f4ecdc', x, y, 0.06); for (const e of h > 1.5 ? [-0.17, 0.17] : [0]) put('paint', new BoxGeometry(w, 0.05, 0.08), '#f4ecdc', x, y + e * h, 0.06);
  put('paint', new BoxGeometry(w + 0.5, 0.09, 0.3), '#d9cfbd', x, y - h / 2 - 0.1, 0.14);
  for (const e of [-1, 1]) {
    const sx = x + e * (w / 2 + 0.1 + w * 0.26); put('paint', new BoxGeometry(w * 0.48, h + 0.12, 0.06), s.shutter, sx, y, 0.07);
    const dark = new Color(s.shutter).multiplyScalar(0.68); for (let i = 0; i < 6; i++) put('paint', new BoxGeometry(w * 0.36, 0.05, 0.03), dark, sx, y - h * 0.4 + i * h * 0.16, 0.11);
  }
  if (box_ && s.flowers) {
    put('timber', beam(w + 0.5, 0.24, 0.26), '#c9a98a', x, y - h / 2 - 0.27, 0.3);
    for (let i = 0; i < 3; i++) { put('geranium', leafy(0.8, 0.66), '#ffffff', x + (i - 1) * w * 0.38, y - h / 2 - 0.05, 0.36, (i - 1) * 0.4); put('geranium', leafy(0.7, 0.55), '#e8e0e0', x + (i - 1) * w * 0.38 + 0.1, y - h / 2 - 0.02, 0.24, 1.2 + i); }
  }
}
type Put = (stuff: string, g: BufferGeometry, colour: string | Color, x: number, y: number, z: number, ry?: number, rx?: number, rz?: number) => void;

/** A lantern on a wall. */
function lantern(put: Put, x: number, y: number) {
  put('metal', new BoxGeometry(0.06, 0.06, 0.34), '#26241f', x, y + 0.34, 0.17); put('metal', new ConeGeometry(0.17, 0.16, 4).rotateY(Math.PI / 4), '#26241f', x, y + 0.27, 0.34);
  put('glow', new BoxGeometry(0.17, 0.3, 0.17), '#ffcf7a', x, y + 0.04, 0.34); put('metal', new BoxGeometry(0.2, 0.04, 0.2), '#26241f', x, y - 0.13, 0.34);
}

export interface Smoke { x: number; y: number; z: number }
/** What moves on a house: the hands of its clock, its cogwheels. */
export interface Moving { kind: 'hour' | 'minute' | 'cog'; x: number; y: number; z: number; a: number; r: number; way: number }

export function buildHouse(k: Stock, b: Building, i: number, light: boolean): { smoke: Smoke[]; moving: Moving[]; board: string; top: number } {
  const s = styleOf(b.folder.id, i), { w, d } = b, high = b.h - GROUND - UPPER, over = 0.22, W = w + over * 2, D = d + over * 2, eave = GROUND + UPPER + 0.12;
  const smoke: Smoke[] = [], moving: Moving[] = [];
  const world = (x: number, z: number): [number, number] => { const c = Math.cos(b.a), n = Math.sin(b.a); return [b.x + x * c + z * n, b.z - x * n + z * c]; };
  k.frame(b.x, 0, b.z, b.a);
  const add = k.add.bind(k);
  add(s.low, box(w, GROUND, d, s.low === 'brick' ? 2 : 2.8), s.lowTint, 0, GROUND / 2);
  add('stones', box(w + 0.24, 0.5, d + 0.24), '#b8b0a4', 0, 0.25);
  add(s.up, box(W, UPPER, D, s.up === 'brick' ? 2 : 3), s.upTint, 0, GROUND + UPPER / 2 + 0.1);
  const beams = s.frame ? 'timber' : 'plaster', beamTint = s.frame ? s.wood : new Color(s.upTint).lerp(new Color('#fff'), 0.35);
  // The beams between the storeys and under the eaves.
  for (const [y, h, g] of [[GROUND + 0.05, 0.36, 0.2], [eave - 0.12, 0.3, 0.14]]) {
    for (const e of [-1, 1]) { add(beams, beam(W + g * 2, h, 0.3), beamTint, 0, y, e * (D / 2 + g - 0.13)); add(beams, beam(0.3, h, D + g * 2), beamTint, e * (W / 2 + g - 0.13), y, 0); }
  }

  // ---------- the four walls ----------
  const walls: [number, number, number][] = [[0, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2], [Math.PI, w, d / 2]];
  walls.forEach(([ry, long, off], n) => {
    const c = Math.cos(ry), sn = Math.sin(ry);
    const putAt = (z0: number): Put => (stuff, g, colour, x, y, z, r = 0, rx = 0, rz = 0) => add(stuff, g, colour, x * c + (z + z0) * sn, y, -x * sn + (z + z0) * c, ry + r, rx, rz);
    const low = putAt(off), up = putAt(off + over);
    // Where the doors of this wall are, along it.
    const at = b.doors.map((q) => { const [lx, lz] = into(b, q.x, q.z), z = lx * sn + lz * c; return Math.abs(z - off) < 0.2 ? lx * c - lz * sn : null; }).filter((v): v is number => v !== null).sort((p, q) => p - q);
    // Joists show their ends under the storey above.
    if (s.frame === 'cross' && !light) for (let x = -long / 2 + 0.5; x < long / 2; x += 1.1) low('timber', beam(0.2, 0.2, 0.5), s.wood, x, GROUND - 0.2, 0.16);
    for (const x of at) {
      const stone = s.low === 'plaster' ? new Color(s.lowTint).lerp(new Color('#fff'), 0.45) : '#d8cbb4';
      for (const e of [-1, 1]) low('plaster', box(0.24, DOOR_H + 0.1, 0.34), stone, x + e * (DOOR_W / 2 + 0.1), DOOR_H / 2, 0.12);
      low('plaster', box(DOOR_W + 0.62, 0.3, 0.42), stone, x, DOOR_H + 0.1, 0.13);
      low('stones', box(DOOR_W + 0.7, 0.16, 0.95), '#c9c0b2', x, 0.08, 0.42);
    }
    // Between the doors: a lantern and a pot of flowers; where no door is, windows.
    const n1 = Math.max(1, Math.floor(long / PITCH));
    for (let q = 0; q <= n1; q++) {
      const x = (q - n1 / 2) * PITCH + (at.length && (at.length - n1) % 2 !== 0 ? 0 : PITCH / 2);
      if (Math.abs(x) > long / 2 - 1.5) continue;
      if (at.every((p) => Math.abs(p - x) > PITCH * 0.8)) pane(k, s, low, x, 2.45, 1.15, 1.75, true, q * 7 + n);
    }
    for (let q = 0; q <= at.length; q++) {
      if (!at.length) break;
      const x = q < at.length ? at[q] - PITCH / 2 : at[q - 1] + PITCH / 2; if (Math.abs(x) > long / 2 - 0.3) continue;
      if (Math.abs(x) < long / 2 - 0.4) lantern(low, x, 2.35);
      if (s.flowers || q % 2) { const px = x * c + (off + 0.62) * sn, pz = -x * sn + (off + 0.62) * c; pot(k, px, pz, 1, q % 2 ? 'geranium' : 'bush'); }
    }
    // Upstairs: posts, crossed timbers and windows by turns; the name board has the middle for itself.
    const L = long + over * 2, bays = Math.max(3, Math.round(L / 2.3)), bay = L / bays, y0 = GROUND + 0.28, y1 = eave - 0.27, mid = (y0 + y1) / 2, room = boardWidth(long) / 2 + 0.2;
    for (let q = 0; q <= bays; q++) if (s.frame) up('timber', beam(0.24, y1 - y0, 0.14), s.wood, Math.max(-L / 2 + 0.12, Math.min(L / 2 - 0.12, -L / 2 + q * bay)), mid, 0.05);
    for (let q = 0; q < bays; q++) {
      const x = -L / 2 + (q + 0.5) * bay; if (Math.abs(x) + bay / 2 < room) continue;
      const even = (q < bays / 2 ? q : bays - 1 - q) % 2 === (bays > 3 ? 1 : 0);
      if (even && Math.abs(x) - 0.75 > room - bay / 2) pane(k, s, up, x, mid + 0.08, 0.95, 1.45, true, q + n * 3 + i);
      else if (s.frame === 'cross') { const l = Math.hypot(bay, y1 - y0), r = Math.atan2(y1 - y0, bay); for (const e of [-1, 1]) up('timber', beam(l - 0.1, 0.19, 0.11), s.wood, x, mid, 0.035 + e * 0.012, 0, 0, e * r); }
    }
  });

  // ---------- the roof ----------
  let top = eave + high;
  if (s.roof === 'flat') {
    top = eave + 1;
    for (const e of [-1, 1]) { add(s.up, box(W + 0.5, 1, 0.35), s.upTint, 0, eave + 0.45, e * (D / 2 + 0.08)); add(s.up, box(0.35, 1, D + 0.5), s.upTint, e * (W / 2 + 0.08), eave + 0.45, 0); add('plaster', box(W + 0.8, 0.16, 0.55), '#e6ddcf', 0, eave + 0.98, e * (D / 2 + 0.08)); add('plaster', box(0.55, 0.16, D + 0.8), '#e6ddcf', e * (W / 2 + 0.08), eave + 0.98, 0); }
    add('plaster', box(W, 0.1, D), '#9a948a', 0, eave + 0.2);
  } else {
    const straw = s.roof === 'thatch', rw = W + 1.7, rd = D + 1.7, stuff = straw ? 'straw' : s.roof === 'slate' ? 'slate' : 'roof';
    add(stuff, hipRoof(rw, rd, high), s.roofTint, 0, eave, 0);
    add('timber', box(rw - 0.2, 0.12, rd - 0.2), '#a08a78', 0, eave - 0.03);
    const L = Math.max(rw, rd), S = Math.min(rw, rd), ridge = Math.max(0.4, 2 * (L / 2 - S / 2 * 0.95)), r = straw ? 0.34 : 0.17;
    const cap = (len: number) => new CylinderGeometry(r, r, len, 8, Math.max(1, Math.round(len / 0.5)));
    const tone = straw ? '#b98f4a' : s.roof === 'slate' ? new Color(s.roofTint).multiplyScalar(0.85) : new Color(s.roofTint).multiply(new Color('#b0583a'));
    if (rd > rw) add('clay', cap(ridge + 0.3).rotateX(Math.PI / 2), tone, 0, top + 0.02, 0); else add('clay', cap(ridge + 0.3).rotateZ(Math.PI / 2), tone, 0, top + 0.02, 0);
    for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      // The caps on the four slanting edges.
      const from = [ex * rw / 2, 0, ez * rd / 2], to = rd > rw ? [0, high, ez * ridge / 2] : [ex * ridge / 2, high, 0], v = [to[0] - from[0], to[1], to[2] - from[2]], len = Math.hypot(...v), flat = Math.hypot(v[0], v[2]);
      add('clay', cap(len).rotateX(Math.PI / 2), tone, (from[0] + to[0]) / 2, eave + high / 2 + 0.03, (from[2] + to[2]) / 2, Math.atan2(v[0], v[2]), -Math.atan2(high, flat));
    }
    for (const [cx, cz] of w > 24 ? [[-w * 0.27, d * 0.16], [w * 0.27, d * 0.16]] : [[w * 0.2, -d * 0.16]]) {
      const y = eave + high * 0.62, h = high * 0.62 + 1.1;
      add(s.low === 'brick' ? 'brick' : 'stones', box(1.1, h, 0.9, 2), '#d9c6ae', cx, y + h / 2 - 0.4, cz); add('stones', box(1.4, 0.18, 1.2), '#e2d8c6', cx, y + h - 0.35, cz);
      for (const e of [-0.25, 0.25]) add('clay', new CylinderGeometry(0.16, 0.2, 0.5, 10), '#b0623f', cx + e, y + h, cz);
      const [sx, sz] = world(cx, cz); smoke.push({ x: sx, y: y + h + 0.3, z: sz });
    }
  }
  theme(k, b, s, { W, D, eave, high, top, world, moving, smoke });
  return { smoke, moving, board: s.board, top };
}
/** How wide the board with the folder's name is on a wall of this length. */
export const boardWidth = (long: number) => Math.min(long - 3.4, 7.6);

interface Room { W: number; D: number; eave: number; high: number; top: number; world(x: number, z: number): [number, number]; moving: Moving[]; smoke: Smoke[] }
const pawn = (r: number): [number, number][] => [[0.001, 0], [r, 0], [r, 0.2 * r], [r * 0.84, 0.34 * r], [r * 0.52, 0.8 * r], [r * 0.34, 1.7 * r], [r * 0.62, 1.86 * r], [r * 0.34, 1.98 * r], [r * 0.5, 2.18 * r], [r * 0.58, 2.48 * r], [r * 0.5, 2.78 * r], [r * 0.26, 3.0 * r], [0.001, 3.05 * r]];
/** A die with its points. */
function die(k: Stock, x: number, y: number, z: number, s: number, ry: number, colour = '#fbf7ee', rx = 0, rz = 0) {
  k.add('paint', new BoxGeometry(s, s, s, 1, 1, 1), colour, x, y, z, ry, rx, rz);
  const spots: Record<number, [number, number][]> = { 1: [[0, 0]], 3: [[-1, -1], [0, 0], [1, 1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]] };
  if (rx || rz) return;
  for (const [n, a] of [[5, 0], [3, Math.PI / 2], [1, Math.PI], [3, -Math.PI / 2]] as const) for (const [u, v] of spots[n]) { const t = ry + a, ux = u * s * 0.27, o = s / 2 + 0.004; k.add('paint', new CylinderGeometry(s * 0.085, s * 0.085, 0.012, 12).rotateX(Math.PI / 2), '#23222a', x + ux * Math.cos(t) + o * Math.sin(t), y + v * s * 0.27, z - ux * Math.sin(t) + o * Math.cos(t), t); }
  for (const [u, v] of spots[5]) k.add('paint', new CylinderGeometry(s * 0.085, s * 0.085, 0.012, 12), '#23222a', x + u * s * 0.27, y + s / 2 + 0.004, z + v * s * 0.27);
}
/** A cogwheel in the x-y plane. */
export function cog(r: number, thick = 0.3): BufferGeometry[] {
  const parts: BufferGeometry[] = [new CylinderGeometry(r * 0.8, r * 0.8, thick, 28).rotateX(Math.PI / 2)], n = Math.round(r * 7) + 4;
  for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; parts.push(new BoxGeometry(r * 0.3, r * 1.25 * Math.PI / n, thick).translate(r * 0.88, 0, 0).rotateZ(a)); }
  parts.push(new CylinderGeometry(r * 0.24, r * 0.24, thick * 1.7, 16).rotateX(Math.PI / 2));
  return parts;
}
const note = (k: Stock, x: number, y: number, z: number, s: number, colour: string, ry = 0) => {
  const c = Math.cos(ry), n = Math.sin(ry), at = (u: number): [number, number] => [x + u * c, z - u * n];
  for (const u of [-0.55, 0.55]) { const [hx, hz] = at(u * s); k.add('paint', new SphereGeometry(0.34, 16, 12).scale(1.2, 0.85, 0.8), colour, hx, y, hz, ry, 0, 0, s); const [tx, tz] = at((u + 0.36) * s); k.add('paint', new CylinderGeometry(0.06, 0.06, 2, 8), colour, tx, y + s, tz, 0, 0, 0, s); }
  const [bx, bz] = at(0.36 * s); k.add('paint', new BoxGeometry(1.22, 0.32, 0.12), colour, bx, y + 1.92 * s, bz, ry, 0, 0, s);
};

/** What tells from afar what is inside. */
function theme(k: Stock, b: Building, s: Style, r: Room) {
  const add = k.add.bind(k), { W, D, eave, top, high } = r, f = D / 2, w = b.w, front = b.d / 2;
  const flag = (x: number, y: number, z: number, colour: string) => { add('metal', new CylinderGeometry(0.04, 0.05, 2.6, 6), '#8a8378', x, y + 1.3, z); add('sheet', new PlaneGeometry(1.3, 0.8, 4, 1), colour, x + 0.68, y + 2.15, z, 0.15); };
  switch (b.folder.id) {
    case 'games': {
      // Two rooks for corner towers, a king's pawn on either side of the way in, dice on the grass.
      for (const e of [-1, 1]) {
        const x = e * (w / 2 + 0.4), z = front + 0.3;
        add('stones', lathe([[1.75, 0], [1.75, 0.7], [1.5, 0.95], [1.42, eave - 0.6], [1.85, eave], [1.85, eave + 0.5]], 20), '#fff4e0', x, 0, z);
        add('stones', new CylinderGeometry(1.85, 1.85, 0.2, 20), '#d8ccb8', x, eave + 0.5, z);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add('stones', box(0.8, 0.8, 0.42), '#fff4e0', x + Math.sin(a) * 1.66, eave + 0.95, z + Math.cos(a) * 1.66, a); }
        flag(x, eave + 0.5, z, e < 0 ? '#e0483e' : '#3f7fd0');
        add('stones', box(1.8, 0.6, 1.8), '#cfc4b2', e * 5.2, 0.3, front + 4.2); add('paint', lathe(pawn(0.72), 24), e < 0 ? '#f6efe0' : '#2b2a33', e * 5.2, 0.6, front + 4.2);
      }
      die(k, -8.2, 0.65, front + 4.6, 1.3, 0.5); die(k, -9.8, 0.5, front + 3.8, 1, 1.1, '#e4574a'); die(k, 8.6, 0.6, front + 4.5, 1.2, -0.4, '#4a86d8');
      break;
    }
    case 'productivity': {
      // A town hall: the tower with a clock that tells the time, pencils at the corners.
      const y = top - high * 0.45, h = 5.4;
      add('plaster', box(3.4, h, 3.4), '#fff6e4', 0, y + h / 2, 0); for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add('stones', box(0.45, h, 0.45), '#efe2c8', ex * 1.65, y + h / 2, ez * 1.65);
      add('slate', hipRoof(4.6, 4.6, 3.4), s.roofTint, 0, y + h, 0); add('metal', new CylinderGeometry(0.05, 0.05, 1.6, 6), '#caa24a', 0, y + h + 4, 0); add('gold', new SphereGeometry(0.2, 12, 10), '#ffffff', 0, y + h + 4.2, 0);
      for (let q = 0; q < 4; q++) {
        const a = q * Math.PI / 2, x = Math.sin(a) * 1.72, z = Math.cos(a) * 1.72, cy = y + h - 1.6;
        add('paint', new CylinderGeometry(1.3, 1.3, 0.1, 32).rotateX(Math.PI / 2), '#fffdf4', x, cy, z, a); add('gold', new TorusGeometry(1.3, 0.1, 8, 32), '#ffffff', x + Math.sin(a) * 0.04, cy, z + Math.cos(a) * 0.04, a);
        for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6; add('paint', new BoxGeometry(0.07, i % 3 ? 0.16 : 0.3, 0.03).translate(0, 1.02, 0).rotateZ(t), '#2b3440', x + Math.sin(a) * 0.07, cy, z + Math.cos(a) * 0.07, a); }
        const [mx, mz] = r.world(x + Math.sin(a) * 0.1, z + Math.cos(a) * 0.1); for (const kind of ['hour', 'minute'] as const) r.moving.push({ kind, x: mx, y: cy, z: mz, a: b.a + a, r: 1.1, way: 1 });
      }
      ['#f0b429', '#e0483e'].forEach((c, i) => { const x = (i ? 1 : -1) * (w / 2 + 0.75), z = front + 0.7; add('paint', new CylinderGeometry(0.42, 0.42, 4.6, 6), c, x, 3.1, z); add('paint', new ConeGeometry(0.42, 0.9, 6).rotateX(Math.PI), '#f2d6a8', x, 0.42, z); add('paint', new ConeGeometry(0.15, 0.32, 6).rotateX(Math.PI), '#2b2a33', x, 0.14, z); add('metal', new CylinderGeometry(0.44, 0.44, 0.3, 12), '#c8c4ba', x, 5.5, z); add('paint', new CylinderGeometry(0.4, 0.42, 0.5, 12), '#f08a9a', x, 5.9, z); });
      break;
    }
    case 'development': {
      // A works: cogwheels that turn on the front, a saw-tooth roof with glass, a mast, and the sign of code.
      const n = Math.max(2, Math.round(W / 4.6)), t = W / n;
      for (let i = 0; i < n; i++) { const x = -W / 2 + (i + 0.5) * t, l = Math.hypot(t, 2.2), a = Math.atan2(2.2, t); add('metal', new BoxGeometry(l, 0.14, D - 0.8), '#6f777c', x, eave + 1.75, 0, 0, 0, a); add('glass', new PlaneGeometry(D - 1, 1.9), '#ffffff', x + t / 2 - 0.06, eave + 1.75, 0, Math.PI / 2); add('metal', new BoxGeometry(0.1, 2.1, D - 0.8), '#50585c', x + t / 2 - 0.15, eave + 1.75, 0); }
      const cogs: [number, number, number, number][] = [[W / 2 - 1.9, eave - 0.6, 1.7, 1], [W / 2 - 4.3, eave + 0.95, 1.15, -1.48]];
      for (const [x, y, rad, way] of cogs) { const [cx, cz] = r.world(x, f + 0.42); r.moving.push({ kind: 'cog', x: cx, y, z: cz, a: b.a, r: rad, way }); }
      add('metal', new CylinderGeometry(0.07, 0.16, 7, 8), '#8d9498', -W / 2 + 1.4, eave + 4.4, -D / 2 + 1.4); for (const q of [5.2, 6.2, 7.2]) add('metal', new BoxGeometry(1.6 - (q - 5) * 0.4, 0.06, 0.06), '#8d9498', -W / 2 + 1.4, eave + q, -D / 2 + 1.4, 0.5); add('glow', new SphereGeometry(0.16, 10, 8), '#ff5a48', -W / 2 + 1.4, eave + 8, -D / 2 + 1.4);
      // </>, on the parapet.
      const sign = (x: number, dir: number) => { for (const e of [-1, 1]) add('glow', new CapsuleGeometry(0.13, 1.0, 4, 8), '#7ff0dc', x, eave + 2.2 + e * 0.42, f + 0.2, 0, 0, dir * e * 0.85); };
      sign(-W / 2 + 2.4, 1); add('glow', new CapsuleGeometry(0.13, 1.7, 4, 8), '#7ff0dc', -W / 2 + 3.9, eave + 2.2, f + 0.2, 0, 0, -0.3); sign(-W / 2 + 5.4, -1);
      break;
    }
    case 'life': {
      // A cottage with ivy, sunflowers and beehives.
      for (let i = 0; i < 26; i++) { const e = i % 2 ? 1 : -1, y = 0.6 + (i % 13) * 0.55; add('bush', leafy(1.9, 1.7), '#b9d08a', e * (w / 2 - 0.4 - ((i * 37) % 10) * 0.12), y, front + 0.24 + (i % 3) * 0.05, 0, 0, i); add('bush', leafy(1.9, 1.7), '#b9d08a', e * (w / 2 + 0.28), y, front - 0.6 - ((i * 53) % 10) * 0.2, e * Math.PI / 2, 0, i); }
      for (let i = 0; i < 5; i++) { const x = -w / 2 - 1.2, z = front - 1.4 - i * 1.25, h = 1.9 + (i % 3) * 0.35; add('paint', new CylinderGeometry(0.035, 0.05, h, 6), '#5f8f3a', x, h / 2, z); add('paint', new CylinderGeometry(0.42, 0.42, 0.05, 14).rotateX(Math.PI / 2), '#f6b91f', x, h, z + 0.03, -0.5); add('paint', new CylinderGeometry(0.2, 0.2, 0.09, 12).rotateX(Math.PI / 2), '#5a3517', x, h, z + 0.04, -0.5); cushion(k, 'bush', x, 0.45, z, 0.9, 0.8, i, 2); }
      for (let i = 0; i < 2; i++) { const x = w / 2 + 1.6, z = front - 2.2 - i * 2; add('timber', beam(0.9, 0.1, 0.9), '#e0c8a8', x, 0.45, z); add('straw', lathe([[0.52, 0], [0.56, 0.3], [0.5, 0.65], [0.34, 0.95], [0.1, 1.12], [0.001, 1.14]], 14), '#ffdf9a', x, 0.5, z); add('paint', new CylinderGeometry(0.09, 0.09, 0.06, 10).rotateX(Math.PI / 2), '#2a1c10', x, 0.62, z + 0.54); }
      break;
    }
    case 'media': {
      // A cinema: a canopy with bulbs, a film camera on the roof with its two reels, and the beam it throws.
      add('paint', new BoxGeometry(W - 1, 0.5, 1.7), '#f3d27a', 0, GROUND + 0.42, f + 0.7); add('paint', new BoxGeometry(W - 1.3, 0.34, 0.06), '#7a1f34', 0, GROUND + 0.42, f + 1.57);
      const n = Math.round((W - 1) / 0.55); for (let i = 0; i <= n; i++) for (const y of [0.15, 0.69]) add('glow', new SphereGeometry(0.075, 8, 6), '#ffe9a8', -(W - 1) / 2 + i * (W - 1) / n, GROUND + y, f + 1.57);
      const y = eave + 2.3; add('metal', new BoxGeometry(2.6, 1.5, 1.2), '#33343c', 0, y, 0); add('metal', new CylinderGeometry(0.42, 0.6, 1.2, 18).rotateX(Math.PI / 2), '#20212a', 0, y, 1.1); add('glass', new CylinderGeometry(0.4, 0.4, 0.05, 18).rotateX(Math.PI / 2), '#ffffff', 0, y, 1.72);
      for (const [x, q, rad] of [[-0.75, 1.65, 1.05], [0.85, 1.45, 0.85]]) { add('metal', new TorusGeometry(rad, 0.13, 8, 28), '#c9ccd4', x, y + q, 0); add('metal', new CylinderGeometry(rad * 0.3, rad * 0.3, 0.36, 14).rotateX(Math.PI / 2), '#c9ccd4', x, y + q, 0); for (let i = 0; i < 5; i++) add('metal', new BoxGeometry(rad * 0.8, 0.16, 0.12).translate(rad * 0.55, 0, 0).rotateZ(i * 1.2566), '#c9ccd4', x, y + q, 0); }
      for (const e of [-0.8, 0, 0.8]) add('metal', new CylinderGeometry(0.06, 0.06, 1.9, 6), '#33343c', e, y - 1.5, e ? -0.4 : 0.5, 0, e ? 0.2 : -0.2, -e * 0.3);
      break;
    }
    case 'music': {
      // A hall: a keyboard for a canopy, notes on the roof, a gramophone by the door.
      const n = Math.round((W - 0.6) / 0.52), q = (W - 0.6) / n;
      for (let i = 0; i < n; i++) { const x = -(W - 0.6) / 2 + (i + 0.5) * q; add('paint', new BoxGeometry(q - 0.04, 0.2, 1.7), '#fdfaf2', x, GROUND + 0.02, f + 0.75, 0, 0.12); if ([0, 1, 3, 4, 5].includes(i % 7) && i < n - 1) add('paint', new BoxGeometry(q * 0.56, 0.22, 1.05), '#1d1b24', x + q / 2, GROUND + 0.2, f + 0.42, 0, 0.12); }
      note(k, -W * 0.27, top - high * 0.1, f * 0.4, 1.15, '#e8b13c', 0); note(k, W * 0.27, top - high * 0.02, f * 0.4, 0.95, '#d8568f', 0.2);
      const gx = w / 2 + 1.1, gz = front + 0.4; add('timber', box(0.9, 0.8, 0.9), '#e0b48a', gx, 0.4, gz); add('gold', lathe([[0.05, 0], [0.09, 0.4], [0.2, 0.9], [0.5, 1.35], [0.98, 1.6]], 20), '#ffffff', gx, 0.9, gz, -0.3, 0.9);
      break;
    }
    case 'business': {
      // A bank: columns before the front, a gable over them, a gold coin.
      const n = Math.max(1, b.doors.length), gap = PITCH, h = eave - 0.5, half = Math.min(w / 2 - 0.5, (Math.floor((w - 1) / gap)) * gap / 2), z = front + 0.95;
      for (let x = -half; x <= half + 0.01; x += gap) { if (b.doors.some((q) => Math.abs(into(b, q.x, q.z)[0] - x) < 1.5 && into(b, q.x, q.z)[1] > front - 0.2)) continue; add('stones', box(1, 0.35, 1), '#fff6e2', x, 0.17, z); add('plaster', lathe([[0.42, 0], [0.42, 0.12], [0.35, 0.2], [0.3, h - 0.5], [0.42, h - 0.3], [0.46, h - 0.2]], 18), '#fffaf0', x, 0.35, z); add('plaster', box(1, 0.2, 1), '#fffaf0', x, h + 0.22, z); }
      add('plaster', box(half * 2 + 1.4, 0.6, 1.5), '#fffaf0', 0, eave + 0.1, front + 0.75);
      const g = new CylinderGeometry(1, 1, 1.5, 3, 1).rotateX(Math.PI / 2), gw = half + 0.75; g.rotateZ(Math.PI); add('plaster', g, '#fff4dc', 0, eave + 0.4 + 0.85, front + 0.75, 0, 0, 0, gw / 0.866, 1.7 / 1.5 * 1.0, 1);
      add('gold', new CylinderGeometry(0.62, 0.62, 0.14, 28).rotateX(Math.PI / 2), '#ffffff', 0, eave + 1.05, front + 1.55); add('gold', new TorusGeometry(0.46, 0.05, 6, 24), '#fff0b8', 0, eave + 1.05, front + 1.63); void n;
      break;
    }
    case 'vr': {
      // Tomorrow's house: a glass dome, lines of light, and the headset itself on the roof.
      add('dome', new SphereGeometry(Math.min(W, D) * 0.42, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), '#8fe8f6', 0, eave + 0.2, -D * 0.02);
      for (let i = 0; i < 8; i++) add('metal', new TorusGeometry(Math.min(W, D) * 0.422, 0.05, 6, 24, Math.PI), '#e6f2f6', 0, eave + 0.2, -D * 0.02, i * Math.PI / 8);
      for (const y of [GROUND + 0.05, eave + 0.5]) add('glow', new BoxGeometry(W + 0.3, 0.12, 0.1), '#5fe6ff', 0, y, f + (y > GROUND + 1 ? 0.3 : 0.28));
      const y = eave + 1.9, z = f - 0.2; add('paint', new CapsuleGeometry(0.75, 1.9, 8, 20).rotateZ(Math.PI / 2).scale(1, 1, 0.8), '#f7fbfd', 0, y, z); add('metal', new CapsuleGeometry(0.62, 1.8, 8, 20).rotateZ(Math.PI / 2).scale(1, 1, 0.5), '#1b2230', 0, y, z + 0.42); for (const e of [-0.6, 0.6]) add('glow', new CylinderGeometry(0.26, 0.26, 0.06, 20).rotateX(Math.PI / 2), '#66e0ff', e, y, z + 0.74); add('paint', new TorusGeometry(1.75, 0.16, 8, 28, Math.PI).rotateX(-Math.PI / 2), '#cfd8de', 0, y, z - 0.1);
      break;
    }
    case 'tools': {
      // A smithy: a hammer and a spanner crossed over the front, an anvil and a glowing forge beside it.
      const y = top - high * 0.12, z = f + 0.2, tool = (e: number, parts: [BufferGeometry, string, string][]) => { for (const [g, stuff, c] of parts) add(stuff, g.rotateZ(e * 0.75), c, 0, y, z); };
      tool(1, [[new CylinderGeometry(0.13, 0.16, 4.2, 10), 'timber', '#ffd9a8'], [new BoxGeometry(1.7, 0.72, 0.62).translate(0, 2.1, 0), 'metal', '#79828c']]);
      tool(-1, [[new BoxGeometry(0.36, 3.6, 0.2), 'metal', '#c3342c'], [new TorusGeometry(0.5, 0.2, 8, 20, Math.PI * 1.5).rotateZ(-Math.PI * 1.25 + Math.PI).translate(0, 2.2, 0), 'metal', '#c3342c'], [new TorusGeometry(0.36, 0.16, 8, 20).translate(0, -2.1, 0), 'metal', '#c3342c']]);
      const x = w / 2 + 1.7, q = front - 0.6; add('timber', new CylinderGeometry(0.45, 0.5, 0.7, 12), '#c9a27c', x, 0.35, q); add('metal', new BoxGeometry(0.42, 0.28, 0.4), '#4a5058', x, 0.84, q); add('metal', new BoxGeometry(1.1, 0.26, 0.42), '#5a626b', x, 1.1, q); add('metal', new ConeGeometry(0.21, 0.6, 12).rotateZ(-Math.PI / 2), '#5a626b', x + 0.85, 1.1, q);
      add('stones', box(1.6, 1, 1.3), '#a89c8c', x, 0.5, q - 2.4); add('glow', new BoxGeometry(1.1, 0.12, 0.8), '#ff7a2a', x, 1.04, q - 2.4); const [sx, sz] = r.world(x, q - 2.4); r.smoke.push({ x: sx, y: 1.4, z: sz });
      break;
    }
    default: flag(0, top, 0, s.board);
  }
}


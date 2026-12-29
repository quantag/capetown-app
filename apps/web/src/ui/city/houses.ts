// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { DOOR_H, DOOR_W, GROUND, PITCH, UPPER, into, type Building } from '../../lib/city/plan';
import { beam, box, leafy, type Stock } from './stock';

/**
 * The houses. Each folder of Apps has a house whose outline alone tells from afar what is in it: Games a palace of
 * toys, Productivity a factory, Office an office block, AI a laboratory under a ball of nodes, Development a hall of
 * servers, Life a cottage, Media a cinema, Music a hall with a grand piano for its roof, Business a bank, VR a headset
 * as large as a storey, Tools a carpenter's box. What they share makes them one village: the ground floor with its
 * doors, the name board, lanterns and pots, the same stone and plaster. Everything stands within the walls of the
 * plan, or in the two metres beside them where no door is. A folder with no style of its own gets the timbered house
 * in the next colours.
 */
interface Style {
  low: 'stones' | 'brick' | 'plaster'; lowTint: string;
  up: 'plaster' | 'brick' | 'stones' | 'timber'; upTint: string;
  /** Timber crossing the upper storey; its colour. */
  frame: 'cross' | 'posts' | null; wood: string;
  roof: 'hip' | 'slate' | 'flat' | 'thatch'; roofTint: string;
  /** The windows: a cottage's with shutters, an office's glass from corner to corner, a factory's with many bars, racks of servers, portholes, coloured fields, film posters, tall arches. */
  win: 'cottage' | 'band' | 'steel' | 'rack' | 'port' | 'field' | 'poster' | 'arch';
  shutter: string; board: string; flowers: boolean;
}
const TIMBERED: Style = { low: 'stones', lowTint: '#ffffff', up: 'plaster', upTint: '#ffffff', frame: 'cross', wood: '#6a4f3c', roof: 'hip', roofTint: '#ffffff', win: 'cottage', shutter: '#5e8076', board: '#ef7d22', flowers: true };
const STYLES: Record<string, Partial<Style>> = {
  games: { low: 'stones', lowTint: '#fff2da', up: 'plaster', upTint: '#3d6fd6', frame: null, roof: 'flat', win: 'field', shutter: '#ffffff', board: '#ef7d22' },
  productivity: { low: 'brick', up: 'brick', frame: null, roof: 'flat', win: 'steel', shutter: '#38444c', board: '#2f6fb2' },
  office: { low: 'plaster', lowTint: '#f2dcc0', up: 'plaster', upTint: '#ffffff', frame: null, roof: 'flat', win: 'band', shutter: '#cfd6dc', board: '#c2571f' },
  ai: { low: 'plaster', lowTint: '#e4e0f2', up: 'plaster', upTint: '#fbfaff', frame: null, roof: 'flat', win: 'port', shutter: '#8f7be6', board: '#6d4fd0' },
  development: { low: 'plaster', lowTint: '#5d6a74', up: 'plaster', upTint: '#36424c', frame: null, roof: 'flat', win: 'rack', shutter: '#20282e', board: '#1f8f86', flowers: false },
  life: { low: 'stones', up: 'plaster', upTint: '#fff3d6', frame: 'cross', wood: '#94683f', roof: 'thatch', roofTint: '#e3bd6c', shutter: '#6f9a52', board: '#4f8f3c' },
  media: { low: 'plaster', lowTint: '#7c3040', up: 'plaster', upTint: '#a63d4c', frame: null, roof: 'flat', win: 'poster', shutter: '#e9c46a', board: '#b02a4c', flowers: false },
  music: { low: 'plaster', lowTint: '#8d7cb8', up: 'plaster', upTint: '#e9ddf5', frame: null, roof: 'flat', win: 'arch', shutter: '#d8b45a', board: '#7a4fc0' },
  business: { low: 'stones', lowTint: '#fff8ea', up: 'plaster', upTint: '#fdf6e6', frame: null, roof: 'flat', win: 'arch', shutter: '#b99a55', board: '#8a6a1f' },
  vr: { low: 'plaster', lowTint: '#dfeaf0', up: 'plaster', upTint: '#f4fbff', frame: null, roof: 'flat', win: 'port', shutter: '#38c4d8', board: '#1892b8', flowers: false },
  tools: { low: 'stones', lowTint: '#d8d2c8', up: 'timber', upTint: '#d99a66', frame: 'posts', wood: '#8a5a38', roof: 'flat', win: 'cottage', shutter: '#a3512c', board: '#b0562a' },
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
const FIELDS = ['#e4483c', '#f2b52c', '#35a866', '#8a55cf', '#ef7d22', '#22a3c4'], LEDS = ['#5dffb0', '#58d8ff', '#ffc24d'];
/** One field of an upper storey, `w` wide and `h` high, in a style other than the cottage's. The name board hangs a hand before it. */
function field(k: Stock, s: Style, put: Put, x: number, y: number, w: number, h: number, seed: number) {
  void k; const bar = s.shutter, lit = seed % 5 === 0 ? '#ffd9a0' : seed % 3 === 0 ? '#d4e6f2' : '#ffffff';
  switch (s.win) {
    case 'band': put('glass', new PlaneGeometry(w, h * 0.72), lit, x, y, 0.03); put('metal', new BoxGeometry(0.09, h * 0.72, 0.12), bar, x + w / 2, y, 0.05); break;
    case 'steel': {
      const W = w * 0.78, H = h * 0.86; put('glass', new PlaneGeometry(W, H), lit, x, y, 0.03);
      for (let i = 0; i <= 3; i++) put('metal', new BoxGeometry(0.07, H, 0.1), bar, x + (i / 3 - 0.5) * W, y, 0.05); for (let i = 0; i <= 3; i++) put('metal', new BoxGeometry(W, 0.07, 0.1), bar, x, y + (i / 3 - 0.5) * H, 0.05);
      put('stones', box(W + 0.3, 0.16, 0.22), '#d8ccb8', x, y - H / 2 - 0.08, 0.06); break;
    }
    case 'rack': {
      const W = w * 0.86, H = h * 0.94; put('metal', new BoxGeometry(W, H, 0.12), bar, x, y, 0.04);
      for (let i = 0; i < 6; i++) { const q = y + ((i + 0.5) / 6 - 0.5) * H * 0.94; put('metal', new BoxGeometry(W * 0.92, H * 0.12, 0.04), '#4b5862', x, q, 0.12); for (let j = 0; j < 3; j++) if ((seed * 7 + i * 5 + j * 3) % 4) put('glow', new BoxGeometry(0.1, 0.07, 0.03), LEDS[(seed + i * 2 + j) % 3], x + W * (0.12 + j * 0.12), q, 0.15); put('glow', new BoxGeometry(W * 0.3, 0.035, 0.03), '#2f8f9c', x - W * 0.24, q, 0.15); }
      break;
    }
    case 'port': if (seed % 2) break; put('glass', new CircleGeometry(0.72, 24), lit, x, y, 0.05); put('metal', new TorusGeometry(0.76, 0.1, 8, 24), bar, x, y, 0.06); break;
    case 'field': {
      put('paint', new BoxGeometry(w * 0.94, h * 0.96, 0.1), FIELDS[seed % 6], x, y, 0.02);
      const r = Math.min(w, h) * 0.27, z = 0.1;
      if (seed % 4 === 0) for (const e of [0, 1]) put('paint', new BoxGeometry(e ? r * 0.66 : r * 2, e ? r * 2 : r * 0.66, 0.08), '#fffaf0', x, y, z);
      else if (seed % 4 === 1) put('paint', new CylinderGeometry(r, r, 0.08, 24).rotateX(Math.PI / 2), '#fffaf0', x, y, z);
      else if (seed % 4 === 2) put('paint', new BoxGeometry(r * 1.5, r * 1.5, 0.08).rotateZ(Math.PI / 4), '#fffaf0', x, y, z);
      else { put('glass', new PlaneGeometry(w * 0.62, h * 0.66), lit, x, y, 0.09); put('paint', new BoxGeometry(0.08, h * 0.66, 0.06), '#fffaf0', x, y, 0.1); put('paint', new BoxGeometry(w * 0.62, 0.08, 0.06), '#fffaf0', x, y, 0.1); }
      break;
    }
    case 'poster': {
      if (seed % 2) break; const W = Math.min(1.5, w * 0.8), H = h * 0.88, c = FIELDS[(seed * 5 + 3) % 6];
      put('gold', new BoxGeometry(W + 0.16, H + 0.16, 0.1), '#ffffff', x, y, 0.02); put('paint', new BoxGeometry(W, H, 0.06), '#1f2333', x, y, 0.07); put('paint', new CylinderGeometry(W * 0.3, W * 0.3, 0.05, 20).rotateX(Math.PI / 2), c, x, y + H * 0.14, 0.1); for (const e of [0, 1]) put('paint', new BoxGeometry(W * (0.7 - e * 0.25), 0.1, 0.05), '#fff3d8', x, y - H * (0.28 + e * 0.1), 0.1); break;
    }
    case 'arch': {
      if (seed % 2) break; const W = 1, H = h * 0.6, q = y - h * 0.14;
      put('glass', new PlaneGeometry(W, H), lit, x, q, 0.04); put('glass', new CircleGeometry(W / 2, 16, 0, Math.PI), lit, x, q + H / 2, 0.04); put('paint', new TorusGeometry(W / 2 + 0.04, 0.08, 6, 16, Math.PI), bar, x, q + H / 2, 0.06);
      for (const e of [-1, 0, 1]) put('paint', new BoxGeometry(e ? 0.13 : 0.05, H, 0.13), bar, x + e * (W / 2 + 0.04), q, 0.05); put('paint', new BoxGeometry(W + 0.5, 0.12, 0.26), bar, x, q - H / 2 - 0.05, 0.08);
    }
  }
}
/** A large plain window of the ground floor. */
function shop(s: Style, put: Put, x: number, y: number, w: number, h: number, seed: number) {
  const c = s.win === 'field' ? '#fffaf0' : s.shutter, stuff = s.win === 'field' ? 'paint' : 'metal'; put('glass', new PlaneGeometry(w, h), seed % 4 === 0 ? '#ffd9a0' : '#ffffff', x, y, 0.03);
  for (const e of [-1, 1]) { put(stuff, new BoxGeometry(0.12, h + 0.24, 0.16), c, x + e * (w / 2 + 0.03), y, 0.08); put(stuff, new BoxGeometry(w + 0.12, 0.12, 0.16), c, x, y + e * (h / 2 + 0.05), 0.08); } put(stuff, new BoxGeometry(0.07, h, 0.1), c, x, y, 0.06);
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
      if (at.every((p) => Math.abs(p - x) > PITCH * 0.8)) { if (s.win === 'cottage') pane(k, s, low, x, 2.45, 1.15, 1.75, true, q * 7 + n); else shop(s, low, x, 2.4, 2.1, 1.9, q * 7 + n); }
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
      const x = -L / 2 + (q + 0.5) * bay;
      // Glass from corner to corner goes on behind the board; a sign half hidden by it would look like a mistake.
      if (s.win !== 'cottage') { if (s.win === 'band' || Math.abs(x) - bay / 2 > room - 0.3) field(k, s, up, x, mid, bay, y1 - y0, (q < bays / 2 ? q : bays - 1 - q) + (s.win === 'field' ? n * 2 : 0)); continue; }
      if (Math.abs(x) + bay / 2 < room) continue;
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
  theme(k, b, s, { W, D, eave, top, world, moving, smoke }, light);
  return { smoke, moving, board: s.board, top };
}
/** How wide the board with the folder's name is on a wall of this length. */
export const boardWidth = (long: number) => Math.min(long - 3.4, 7.6);

interface Room { W: number; D: number; eave: number; top: number; world(x: number, z: number): [number, number]; moving: Moving[]; smoke: Smoke[] }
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

/** Puts things into a frame of their own, so that a gamepad or a headset can be built lying flat and then be tilted as one. */
const framed = (k: Stock, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, size = 1): Put => (stuff, g, colour, px, py, pz, qy = 0, qx = 0, qz = 0) => {
  if (qz) g.rotateZ(qz); if (qx) g.rotateX(qx); if (qy) g.rotateY(qy);
  k.add(stuff, g.translate(px, py, pz), colour, x, y, z, ry, rx, rz, size);
};
const disc = (r: number, thick: number, n = 24) => new CylinderGeometry(r, r, thick, n).rotateX(Math.PI / 2);
/** A flat outline, seen from above, given height. Its points are (x, z). */
const slab = (outline: [number, number][], high: number) => { const s = new Shape(); outline.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); return new ExtrudeGeometry(s, { depth: high, bevelEnabled: false }).rotateX(-Math.PI / 2); };
/** The office's floors above its ground floor and the first one, and how high each is. */
const FLOORS = 4, FLOOR = 2.9;
/** Up to which height a house fills the ground it stands on: the camera keeps out of it. */
export const solidTo = (b: Building): number => { const eave = GROUND + UPPER; return b.folder.id === 'office' ? eave + FLOORS * FLOOR + 1 : eave + (b.h - eave) * 0.5; };

/** What tells from afar what is inside: the part of each house that stands above the eaves, and what stands about it. */
function theme(k: Stock, b: Building, s: Style, r: Room, light: boolean) {
  const add = k.add.bind(k), { W, D, eave, top } = r, f = D / 2, w = b.w, front = b.d / 2, roof = eave + 0.25;
  const flag = (x: number, y: number, z: number, colour: string) => { add('metal', new CylinderGeometry(0.04, 0.05, 2.6, 6), '#8a8378', x, y + 1.3, z); add('sheet', new PlaneGeometry(1.3, 0.8, 4, 1), colour, x + 0.68, y + 2.15, z, 0.15); };
  /** On a stack or a chimney smoke begins here. */
  const smokes = (x: number, y: number, z: number) => { const [sx, sz] = r.world(x, z); r.smoke.push({ x: sx, y, z: sz }); };
  switch (b.folder.id) {
    case 'games': {
      // A palace of toys: rooks for its corners, battlements of coloured bricks, and on the roof a gamepad, falling blocks, dice and chessmen.
      const tower = (x: number, z: number, colour: string, flagged: string) => {
        const h = eave + 2.6; add('stones', lathe([[2.1, 0], [2.1, 0.8], [1.8, 1.1], [1.7, h - 1.2], [2.25, h - 0.4], [2.25, h + 0.2]], 20), '#fff4e0', x, 0, z); add('paint', new CylinderGeometry(1.79, 1.79, 0.5, 20), colour, x, GROUND + 0.1, z); add('paint', new CylinderGeometry(1.77, 1.77, 0.5, 20), colour, x, eave - 0.2, z);
        add('stones', new CylinderGeometry(2.25, 2.25, 0.2, 20), '#d8ccb8', x, h + 0.15, z); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; add('stones', box(0.95, 0.95, 0.48), '#fff4e0', x + Math.sin(a) * 2.03, h + 0.65, z + Math.cos(a) * 2.03, a); }
        add('paint', new ConeGeometry(1.75, 3.4, 20), colour, x, h + 1.9, z); flag(x, h + 3.4, z, flagged);
      };
      tower(-w / 2 - 0.4, front + 0.3, '#e4483c', '#f2b52c'); tower(w / 2 + 0.4, front + 0.3, '#35a866', '#e4483c'); tower(-w / 2 - 0.4, -front - 0.3, '#f2b52c', '#35a866'); tower(w / 2 + 0.4, -front - 0.3, '#8a55cf', '#22a3c4');
      // Bricks of every colour along the edge of the roof.
      const row = (long: number, put: (u: number, c: string) => void) => { const n = Math.round(long / 2.6); for (let i = 0; i < n; i++) put((i + 0.5) / n * long - long / 2, FIELDS[i % 6]); };
      row(W - 3, (u, c) => { for (const e of [-1, 1]) add('paint', new BoxGeometry(1.35, 1, 0.75), c, u, eave + 1.5, e * (f + 0.08)); }); row(D - 3, (u, c) => { for (const e of [-1, 1]) add('paint', new BoxGeometry(0.75, 1, 1.35), c, e * (W / 2 + 0.08), eave + 1.5, u); });
      // The gamepad over the way in, tilted to whoever comes from the square.
      const u = Math.min(1, W / 34), pad = framed(k, 0, eave + 4.6 * u, f - 4.4 * u, 0, 1.02, 0, 1.35 * u);
      pad('paint', new CapsuleGeometry(2.1, 5, 8, 20).rotateZ(Math.PI / 2).scale(1, 0.36, 1), '#f6f3ee', 0, 0, 0); for (const e of [-1, 1]) pad('paint', new CapsuleGeometry(1.15, 2.4, 8, 16).rotateX(Math.PI / 2).scale(1, 0.62, 1), '#e9e4dc', e * 3.4, -0.05, 1.7, e * 0.32);
      for (const e of [0, 1]) pad('paint', new BoxGeometry(e ? 0.62 : 1.9, 0.3, e ? 1.9 : 0.62), '#2b2f3a', -3, 0.78, -0.35);
      ([[0, -0.85, 0], [0.85, 0, 1], [0, 0.85, 2], [-0.85, 0, 5]] as const).forEach(([x, z, c]) => pad('paint', new CylinderGeometry(0.42, 0.46, 0.34, 18), FIELDS[c], 3 + x, 0.8, -0.35 + z));
      for (const e of [-1, 1]) { pad('paint', new CylinderGeometry(0.8, 0.9, 0.3, 20), '#3a3f4c', e * 1.35, 0.72, 0.95); pad('paint', new SphereGeometry(0.62, 16, 10).scale(1, 0.6, 1), '#222630', e * 1.35, 1.15, 0.95); pad('paint', new BoxGeometry(0.6, 0.16, 0.24), '#8b90a0', e * 0.6, 0.78, -0.9); }
      for (const e of [-1, 1]) add('metal', new CylinderGeometry(0.16, 0.2, 5 * u, 8), '#6d7480', e * 2.6 * u, eave + 2.4 * u, f - 5.6 * u, 0, -0.2);
      // Falling blocks on the left, one of them still in the air.
      const c = 1.75 * u, bx = -W * 0.36, piece = (at: [number, number][], colour: string, x: number, y: number) => { for (const [i, j] of at) add('paint', new BoxGeometry(c * 0.95, c * 0.95, c * 0.95), colour, bx + (x + i) * c, roof + (y + j + 0.5) * c, f - 4.2 * u); };
      piece([[0, 0], [1, 0], [2, 0], [1, 1]], FIELDS[3], -1, 0); piece([[0, 0], [1, 0], [0, 1], [1, 1]], FIELDS[1], 2, 0); piece([[0, 0], [0, 1], [0, 2], [1, 0]], FIELDS[4], -3, 0); piece([[0, 0], [1, 0], [1, 1], [2, 1]], FIELDS[2], 1, 2); piece([[0, 0], [0, 1], [0, 2], [0, 3]], FIELDS[5], -1, 3.2);
      // Two great dice and two chessmen on the right.
      const dx = W * 0.27; die(k, dx, roof + 2 * u, f - 4.6 * u, 4 * u, 0.5, '#e4483c'); die(k, dx + 4.6 * u, roof + 1.3 * u, f - 3 * u, 2.6 * u, -0.35);
      add('paint', lathe(pawn(1.75 * u), 24), '#f6efe0', dx + 9.6 * u, roof, f - 5 * u); add('paint', lathe(pawn(2.1 * u), 24), '#2b2a33', dx + 7.4 * u, roof, f - 9.5 * u);
      // On the grass before it: a pawn on either side of the way in, and dice.
      for (const e of [-1, 1]) { add('stones', box(1.8, 0.6, 1.8), '#cfc4b2', e * 5.2, 0.3, front + 4.2); add('paint', lathe(pawn(0.72), 24), e < 0 ? '#f6efe0' : '#2b2a33', e * 5.2, 0.6, front + 4.2); }
      die(k, -8.2, 0.65, front + 4.6, 1.3, 0.5); die(k, -9.8, 0.5, front + 3.8, 1, 1.1, '#e4574a'); die(k, 8.6, 0.6, front + 4.5, 1.2, -0.4, '#4a86d8');
      break;
    }
    case 'productivity': {
      // A factory: a saw-tooth roof of glass, two high chimneys that smoke, a gable with a clock that tells the time, cogwheels that turn, a tank with its pipes.
      const n = Math.max(3, Math.round(W / 4.6)), t = W / n, up = 2.5;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + (i + 0.5) * t, l = Math.hypot(t, up), a = Math.atan2(up, t), side = new Shape(); side.moveTo(-t / 2, 0); side.lineTo(t / 2, 0); side.lineTo(t / 2, up); side.closePath();
        add('metal', new BoxGeometry(l, 0.16, D - 0.6), '#7d868c', x, eave + 0.9 + up / 2, 0, 0, 0, a); add('glass', new PlaneGeometry(D - 1, up * 0.8), i % 2 ? '#ffe2b0' : '#ffffff', x + t / 2 + 0.03, eave + 0.95 + up / 2, 0, Math.PI / 2); add('metal', new BoxGeometry(0.1, up, D - 0.8), '#50585c', x + t / 2 - 0.06, eave + 0.9 + up / 2, 0);
        for (const e of [-1, 1]) add('brick', new ExtrudeGeometry(side, { depth: 0.3, bevelEnabled: false }), '#ffffff', x, eave + 0.9, e * (f - 0.45) - 0.15);
      }
      for (const [i, x] of [-W * 0.3, -W * 0.3 + 3.4].entries()) {
        const h = 17.5 - i * 2.6, z = -f + 1.7, y0 = eave, q = (y: number) => 1.02 - (y - y0) / (h - y0) * 0.34;
        add('brick', new CylinderGeometry(0.68, 1.02, h - y0, 18, 1), '#e9b8a2', x, (h + y0) / 2, z); for (const y of [h - 0.7, h - 2.5]) add('paint', new CylinderGeometry(q(y + 0.45) + 0.04, q(y - 0.45) + 0.04, 0.9, 18), '#f7f1e6', x, y, z); add('stones', new CylinderGeometry(0.86, 0.8, 0.35, 18), '#d8ccb8', x, h + 0.1, z); add('metal', new CylinderGeometry(0.6, 0.6, 0.1, 16), '#23211f', x, h + 0.25, z);
        smokes(x, h + 0.5, z); smokes(x, h + 1.7, z);
      }
      // The gable with the clock over the name.
      const g = new Shape(); g.moveTo(-3, 0); g.lineTo(3, 0); g.lineTo(3, 2.6); g.lineTo(0, 4.5); g.lineTo(-3, 2.6); g.closePath(); const cy = eave + 2.5, cz = f + 0.42;
      add('brick', new ExtrudeGeometry(g, { depth: 0.7, bevelEnabled: false }), '#ffffff', 0, eave, f - 0.4); for (const e of [-1, 1]) add('stones', box(Math.hypot(3.3, 2.1), 0.24, 0.95), '#e2d8c6', e * 1.55, eave + 3.66, f - 0.05, 0, 0, -e * Math.atan2(1.9, 3));
      add('paint', disc(1.3, 0.1, 32), '#fffdf4', 0, cy, cz - 0.08); add('gold', new TorusGeometry(1.3, 0.12, 8, 32), '#ffffff', 0, cy, cz - 0.04);
      for (let i = 0; i < 12; i++) add('paint', new BoxGeometry(0.07, i % 3 ? 0.16 : 0.3, 0.03).translate(0, 1.02, 0).rotateZ(i * Math.PI / 6), '#2b3440', 0, cy, cz);
      const [mx, mz] = r.world(0, cz + 0.04); for (const kind of ['hour', 'minute'] as const) r.moving.push({ kind, x: mx, y: cy, z: mz, a: b.a, r: 1.1, way: 1 });
      for (const [x, y, rad, way] of [[W / 2 - 1.5, eave + 1.3, 1.35, 1], [W / 2 - 3.55, eave + 0.45, 0.95, -1.45]]) { const [cx, z] = r.world(x, f + 0.42); r.moving.push({ kind: 'cog', x: cx, y, z, a: b.a, r: rad, way }); }
      // The tank at the back corner, and a pipe from it into the wall.
      const x = w / 2 + 1.35, z = -front + 1.3; add('metal', new CylinderGeometry(0.95, 0.95, 5.6, 20), '#c5ccd0', x, 3.6, z); add('metal', new SphereGeometry(0.95, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), '#d5dbde', x, 6.4, z); for (const y of [1.6, 3.6, 5.6]) add('metal', new TorusGeometry(0.97, 0.05, 6, 24).rotateX(Math.PI / 2), '#8d969b', x, y, z); for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add('metal', new CylinderGeometry(0.08, 0.08, 1, 6), '#6d767b', x + ex * 0.6, 0.45, z + ez * 0.6);
      add('paint', new CylinderGeometry(0.17, 0.17, 2, 10), '#e08a2c', x, 7.6, z); add('paint', new CylinderGeometry(0.17, 0.17, 1.6, 10).rotateZ(Math.PI / 2), '#e08a2c', x - 0.7, 8.5, z); add('paint', new SphereGeometry(0.19, 10, 8), '#e08a2c', x, 8.5, z);
      for (const [px, py, q] of [[-w / 2 - 1.2, 0.45, 0.9], [-w / 2 - 1.3, 1.25, 0.7]]) add('timber', box(q, q, q, 1.2), '#e0b98a', px, py, -front + 1.3, 0.2);
      break;
    }
    case 'office': {
      // An office block: glass from floor to floor, bright bands between, on its roof the plant and a chart, in front a screen with a slide.
      const tw = W - 1.5, td = D - 1.5, all = FLOORS * FLOOR, y0 = eave + 0.2, end = y0 + all;
      add('glass', new BoxGeometry(tw, all, td), '#ffffff', 0, y0 + all / 2, 0);
      for (let i = 1; i <= FLOORS; i++) add('plaster', box(tw + 0.4, 0.85, td + 0.4), '#fdf9f2', 0, y0 + i * FLOOR - 0.42, 0);
      const fins = (long: number, off: number, ry: number) => { const n = Math.round(long / 1.55), c = Math.cos(ry), sn = Math.sin(ry); for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * long; add('metal', new BoxGeometry(0.12, all, 0.24), '#c4ccd2', x * c + off * sn, y0 + all / 2, -x * sn + off * c, ry); if (i < n) for (let q = 0; q < FLOORS; q++) if ((i * 7 + q * 5 + (ry ? 3 : 0)) % 6 === 0) { const m = x + long / n / 2, o = off - 0.08; add('glass', new PlaneGeometry(long / n - 0.1, FLOOR - 0.85), '#ffd9a0', m * c + o * sn, y0 + q * FLOOR + (FLOOR - 0.85) / 2, -m * sn + o * c, ry); } } };
      fins(tw, td / 2 + 0.1, 0); fins(tw, td / 2 + 0.1, Math.PI); fins(td, tw / 2 + 0.1, Math.PI / 2); fins(td, tw / 2 + 0.1, -Math.PI / 2);
      // An orange corner from the ground floor to the roof, as offices like to have one.
      add('paint', new BoxGeometry(1.5, all + 1.8, 1.5), '#d9622b', -tw / 2 + 0.35, y0 + all / 2 + 0.9, td / 2 - 0.35);
      add('metal', new BoxGeometry(2.4, 1.1, 1.7), '#aab3b9', -1.6, end + 0.55, -1.8); add('metal', new CylinderGeometry(0.55, 0.55, 0.12, 16), '#5b646b', -1.6, end + 1.15, -1.8); add('metal', new CylinderGeometry(0.05, 0.08, 4, 6), '#8d9498', tw / 2 - 1.2, end + 2, -td / 2 + 1.2); add('glow', new SphereGeometry(0.13, 8, 6), '#ff5a48', tw / 2 - 1.2, end + 4.05, -td / 2 + 1.2);
      // The chart: columns that grow.
      ['#2b8a57', '#38a169', '#e0a526', '#2f62b8'].forEach((c, i) => { const t = 1 + i * 0.75; add('paint', new BoxGeometry(1, t, 0.8), c, tw / 2 - 5.3 + i * 1.4, end + t / 2, td / 2 - 0.9); });
      // The canopy over the doors.
      add('metal', new BoxGeometry(Math.min(W - 1, 11), 0.16, 1.5), '#5b6672', 0, GROUND + 0.22, f + 0.75);
      const sx = w / 2 + 1.5, on = framed(k, sx, 0, front + 1.4, -0.35); for (const e of [-1, 1]) on('metal', new CylinderGeometry(0.06, 0.06, 1.6, 8), '#59626b', e * 0.6, 0.8, 0, 0, 0, e * 0.16);
      on('metal', new BoxGeometry(3, 1.9, 0.1), '#39424c', 0, 2.3, 0); on('paint', new BoxGeometry(2.8, 1.7, 0.05), '#fffdf8', 0, 2.3, 0.07); on('paint', new BoxGeometry(2.8, 0.38, 0.05), '#d9622b', 0, 2.95, 0.1); for (let i = 0; i < 3; i++) on('paint', new BoxGeometry(1.25 - i * 0.2, 0.11, 0.05), '#7c8794', -0.55, 2.5 - i * 0.3, 0.1);
      on('paint', disc(0.48, 0.05), '#2f62b8', 0.75, 2.15, 0.1); on('paint', new CylinderGeometry(0.49, 0.49, 0.07, 14, 1, false, 0, 2.1).rotateX(Math.PI / 2), '#e0a526', 0.75, 2.15, 0.11);
      break;
    }
    case 'ai': {
      // A laboratory: over its roof floats a ball of nodes, each joined with its neighbours, with a light inside.
      const R = Math.min(W, D) * 0.36, cy = eave + 1.5 + R, ball = new IcosahedronGeometry(R, 1), p = ball.getAttribute('position'), nodes: Vector3[] = [];
      for (let i = 0; i < p.count; i++) { const v = new Vector3().fromBufferAttribute(p, i); if (nodes.every((o) => o.distanceTo(v) > 0.01)) nodes.push(v); }
      ball.dispose(); const near = R * 0.64, up = new Vector3(0, 1, 0), dir = new Vector3();
      nodes.forEach((v, i) => { add('glow', new SphereGeometry(0.2, 10, 8), i % 3 ? '#c9b6ff' : '#7ff0dc', v.x, cy + v.y, v.z); nodes.forEach((o, j) => { const l = v.distanceTo(o); if (j <= i || l > near) return; const g = new CylinderGeometry(0.055, 0.055, l, 5, 1, true).rotateX(Math.PI / 2); dir.copy(o).sub(v).normalize(); add('metal', g, '#e9e4fb', (v.x + o.x) / 2, cy + (v.y + o.y) / 2, (v.z + o.z) / 2, Math.atan2(dir.x, dir.z), -Math.asin(Math.max(-1, Math.min(1, dir.dot(up))))); }); });
      add('dome', new SphereGeometry(R * 0.93, 28, 18), '#b9a4ff', 0, cy, 0); add('glow', new IcosahedronGeometry(R * 0.3, 1), '#e8deff', 0, cy, 0); for (let i = 0; i < nodes.length; i += 4) { const v = nodes[i]; add('glow', new CylinderGeometry(0.03, 0.03, R * 0.66, 4).rotateX(Math.PI / 2), '#a98cf5', v.x * 0.62, cy + v.y * 0.62, v.z * 0.62, Math.atan2(v.x, v.z), -Math.asin(v.y / R)); }
      add('plaster', lathe([[R * 0.95, 0], [R * 0.95, 0.5], [R * 0.6, 1.1], [R * 0.6, 1.6]], 28), '#f4f1ff', 0, roof, 0); add('metal', new TorusGeometry(R * 0.62, 0.12, 8, 28).rotateX(Math.PI / 2), '#8f7be6', 0, roof + 1.6, 0);
      add('glow', new BoxGeometry(W + 0.3, 0.12, 0.1), '#b49cff', 0, eave + 0.5, f + 0.3); add('glow', new BoxGeometry(W - 0.4, 0.1, 0.08), '#7ff0dc', 0, GROUND + 0.05, f + 0.24);
      // Flasks by the wall.
      for (const [x, z, q, c] of [[w / 2 + 1.1, front - 0.9, 1.35, '#7ff0dc'], [w / 2 + 1.3, front - 2.7, 1, '#b49cff']] as const) { add('dome', lathe([[0.001, 0], [0.62, 0.02], [0.7, 0.3], [0.2, 1.1], [0.2, 1.6], [0.28, 1.66]], 18), '#dff6ff', x, 0, z, 0, 0, 0, q); add('glow', lathe([[0.001, 0.05], [0.58, 0.07], [0.64, 0.28], [0.44, 0.62], [0.001, 0.62]], 18), c, x, 0, z, 0, 0, 0, q); }
      break;
    }
    case 'development': {
      // A hall of servers: cabinets as high as houses on its roof, their lamps at work, between them the sign of code, a dish and a mast.
      const cab = (x: number, z: number, cw: number, h: number, seed: number) => {
        add('metal', new BoxGeometry(cw, h, 4), '#2a333a', x, roof + h / 2, z); add('metal', new BoxGeometry(cw + 0.2, 0.2, 4.2), '#8b979f', x, roof + h, z); const n = Math.round(h / 0.85), wide = cw - 0.5;
        for (const e of [1, -1]) for (let i = 0; i < n; i++) { const y = roof + (i + 0.5) * h / n; add('metal', new BoxGeometry(wide, h / n * 0.72, 0.1), '#4b5862', x, y, z + e * 2.03); add('glow', new BoxGeometry(wide * 0.42, 0.07, 0.05), '#37b6c6', x - wide * 0.2, y, z + e * 2.09); for (let j = 0; j < 4; j++) if ((seed + i * 5 + j * 3) % 4) add('glow', new BoxGeometry(0.2, 0.2, 0.05), LEDS[(seed + i + j * 2) % 3], x + wide * (0.12 + j * 0.105), y, z + e * 2.09); }
      };
      cab(-W / 2 + 2.6, 0.6, 3.4, 6.4, 1); cab(-W / 2 + 6.5, -0.6, 3.4, 4.6, 2); cab(W / 2 - 2.6, 0.2, 3.4, 5.4, 5);
      // </> in a frame above the name.
      const at = framed(k, W * 0.06, eave + 3.1, f - 1.2); at('metal', new BoxGeometry(6.4, 3.4, 0.25), '#141b20', 0, 0, 0); for (const e of [-1, 1]) { at('metal', new BoxGeometry(6.6, 0.14, 0.4), '#8b979f', 0, e * 1.7, 0); at('metal', new BoxGeometry(0.14, 3.4, 0.4), '#8b979f', e * 3.25, 0, 0); at('metal', new CylinderGeometry(0.1, 0.1, 1.4, 6), '#6f7a82', e * 2.4, -2.1, -0.1); }
      for (const [x, dir] of [[-1.9, -1], [1.9, 1]]) for (const e of [-1, 1]) at('glow', new CapsuleGeometry(0.14, 1.05, 4, 8), '#7ff0dc', x, e * 0.45, 0.2, 0, 0, dir * e * 0.85); at('glow', new CapsuleGeometry(0.14, 1.8, 4, 8), '#7ff0dc', 0, 0, 0.2, 0, 0, -0.3);
      const dx = W / 2 - 6.6, dish = framed(k, dx, roof + 2.5, -1.6, 0.5, -0.75); dish('plaster', lathe([[0.001, 0], [0.8, 0.12], [1.5, 0.45], [1.95, 0.9], [1.9, 0.95], [1.4, 0.55], [0.7, 0.2], [0.001, 0.1]], 22).rotateX(Math.PI / 2), '#f4f6f7', 0, 0, 0); dish('metal', new CylinderGeometry(0.05, 0.05, 1.5, 6).rotateX(Math.PI / 2), '#8d9498', 0, 0, 0.8); dish('metal', new SphereGeometry(0.17, 10, 8), '#c3342c', 0, 0, 1.55); add('metal', new CylinderGeometry(0.16, 0.3, 2.4, 10), '#7b858c', dx, roof + 1.2, -1.7);
      const mx = -W / 2 + 9.6, mz = -f + 1.4; add('metal', new CylinderGeometry(0.07, 0.16, 8.5, 8), '#8d9498', mx, roof + 4.2, mz); for (const q of [5.6, 6.7, 7.8]) add('metal', new BoxGeometry(1.8 - (q - 5) * 0.4, 0.07, 0.07), '#8d9498', mx, roof + q, mz, 0.5); add('glow', new SphereGeometry(0.17, 10, 8), '#ff5a48', mx, roof + 8.6, mz);
      break;
    }
    case 'life': {
      // A cottage with a window in its straw, ivy, sunflowers, beehives and a picket fence.
      for (let i = 0; i < 26; i++) { const e = i % 2 ? 1 : -1, y = 0.6 + (i % 13) * 0.55; add('bush', leafy(1.9, 1.7), '#b9d08a', e * (w / 2 - 0.4 - ((i * 37) % 10) * 0.12), y, front + 0.24 + (i % 3) * 0.05, 0, 0, i); add('bush', leafy(1.9, 1.7), '#b9d08a', e * (w / 2 + 0.28), y, front - 0.6 - ((i * 53) % 10) * 0.2, e * Math.PI / 2, 0, i); }
      for (let i = 0; i < 5; i++) { const x = -w / 2 - 1.2, z = front - 1.4 - i * 1.25, h = 1.9 + (i % 3) * 0.35; add('paint', new CylinderGeometry(0.035, 0.05, h, 6), '#5f8f3a', x, h / 2, z); add('paint', disc(0.42, 0.05, 14), '#f6b91f', x, h, z + 0.03, -0.5); add('paint', disc(0.2, 0.09, 12), '#5a3517', x, h, z + 0.04, -0.5); cushion(k, 'bush', x, 0.45, z, 0.9, 0.8, i, 2); }
      for (let i = 0; i < 2; i++) { const x = w / 2 + 1.6, z = front - 2.2 - i * 2; add('timber', beam(0.9, 0.1, 0.9), '#e0c8a8', x, 0.45, z); add('straw', lathe([[0.52, 0], [0.56, 0.3], [0.5, 0.65], [0.34, 0.95], [0.1, 1.12], [0.001, 1.14]], 14), '#ffdf9a', x, 0.5, z); add('paint', disc(0.09, 0.06, 10), '#2a1c10', x, 0.62, z + 0.54); }
      const y = eave + 0.7, z = f - 0.9, g = new Shape(); g.moveTo(-1.25, 0); g.lineTo(1.25, 0); g.lineTo(1.25, 1.2); g.lineTo(0, 2.3); g.lineTo(-1.25, 1.2); g.closePath();
      add('plaster', new ExtrudeGeometry(g, { depth: 0.9, bevelEnabled: false }), '#fff3d6', 0, y, z); add('glass', new PlaneGeometry(1.1, 1), '#ffd9a0', 0, y + 0.85, z + 0.93); for (const e of [-1, 1]) { add('straw', new BoxGeometry(2.1, 0.32, 2.6), '#e3bd6c', e * 0.86, y + 1.82, z - 0.1, 0, 0, -e * 0.72); add('paint', new BoxGeometry(0.34, 1.05, 0.06), s.shutter, e * 0.78, y + 0.85, z + 0.94); }
      for (const e of [-1, 1]) { for (let i = 0; i < 6; i++) add('paint', new BoxGeometry(0.16, 1.05, 0.06), '#fffaf0', e * (w / 2 + 0.3 + i * 0.36), 0.52, front + 0.9); for (const q of [0.35, 0.78]) add('paint', new BoxGeometry(2.1, 0.09, 0.05), '#fffaf0', e * (w / 2 + 1.2), q, front + 0.86); }
      break;
    }
    case 'media': {
      // A cinema: a canopy with bulbs, a clapperboard as high as two storeys, and the two reels of a projector behind it.
      add('paint', new BoxGeometry(W - 1, 0.5, 1.7), '#f3d27a', 0, GROUND + 0.42, f + 0.7); add('paint', new BoxGeometry(W - 1.3, 0.34, 0.06), '#7a1f34', 0, GROUND + 0.42, f + 1.57);
      const n = Math.round((W - 1) / 0.55); for (let i = 0; i <= n; i++) for (const y of [0.15, 0.69]) add('glow', new SphereGeometry(0.075, 8, 6), '#ffe9a8', -(W - 1) / 2 + i * (W - 1) / n, GROUND + y, f + 1.57);
      const on = framed(k, 0, eave + 1.1, f - 1.4, 0, -0.08), stripes = (put: Put) => { put('paint', new BoxGeometry(8, 0.95, 0.42), '#f7f3ea', 4, 0, 0); for (let i = 0; i < 5; i++) put('paint', new ExtrudeGeometry((() => { const q = new Shape(); q.moveTo(-0.55, -0.48); q.lineTo(0.25, -0.48); q.lineTo(0.6, 0.48); q.lineTo(-0.2, 0.48); q.closePath(); return q; })(), { depth: 0.46, bevelEnabled: false }), '#1d1f27', 0.7 + i * 1.62, 0, -0.23); };
      on('paint', new BoxGeometry(8, 4.4, 0.4), '#23262f', 0, 2.2, 0); for (const y of [1.3, 2.6]) on('paint', new BoxGeometry(7.4, 0.07, 0.05), '#f7f3ea', 0, y, 0.22); for (const x of [-1.2, 1.2]) on('paint', new BoxGeometry(0.07, 1.25, 0.05), '#f7f3ea', x, 0.65, 0.22);
      on('gold', new CylinderGeometry(0.95, 0.95, 0.12, 3).rotateX(Math.PI / 2).rotateZ(Math.PI), '#ffffff', 0, 3.45, 0.24, 0, 0, -Math.PI / 2);
      stripes(framed(k, -4, eave + 6, f - 1.5, 0, -0.08)); stripes(framed(k, -4, eave + 7.05, f - 1.55, 0, -0.08, 0.33)); add('metal', disc(0.34, 0.6, 16), '#c9ccd4', -3.7, eave + 6.5, f - 1.5);
      for (const [x, y, rad] of [[-W / 2 + 2.4, 2.6, 2], [W / 2 - 2.3, 2.3, 1.7]]) { const q = framed(k, x, eave + y, -1.6); q('metal', new TorusGeometry(rad, 0.2, 8, 30), '#c9ccd4', 0, 0, 0); q('metal', disc(rad * 0.3, 0.5, 14), '#c9ccd4', 0, 0, 0); q('paint', disc(rad * 0.72, 0.22, 24), '#3a2a2e', 0, 0, 0); for (let i = 0; i < 5; i++) q('metal', new BoxGeometry(rad * 0.8, 0.26, 0.3).translate(rad * 0.55, 0, 0), '#c9ccd4', 0, 0, 0, 0, 0, i * 1.2566); }
      break;
    }
    case 'music': {
      // A concert hall: a grand piano with its lid open for a roof, a keyboard for a canopy, notes in the air, a gramophone by the door.
      const n = Math.round((W - 0.6) / 0.52), q = (W - 0.6) / n;
      for (let i = 0; i < n; i++) { const x = -(W - 0.6) / 2 + (i + 0.5) * q; add('paint', new BoxGeometry(q - 0.04, 0.2, 1.7), '#fdfaf2', x, GROUND + 0.02, f + 0.75, 0, 0.12); if ([0, 1, 3, 4, 5].includes(i % 7) && i < n - 1) add('paint', new BoxGeometry(q * 0.56, 0.22, 1.05), '#1d1b24', x + q / 2, GROUND + 0.2, f + 0.42, 0, 0.12); }
      const a = Math.min(W * 0.43, 6.6), z1 = f - 1.9, z0 = -f + 0.6, deep = z1 - z0, y = eave + 1.5, bend: [number, number][] = [[-a, z1], [a, z1]];
      // The long strings lie on the left; on the right the case bends in.
      for (let i = 0; i <= 14; i++) { const t = i / 14, e = t * t * (3 - 2 * t); bend.push([a - e * a * 1.05, z1 - deep * (0.2 + 0.68 * t)]); } for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; bend.push([-a * 0.05 - Math.sin(t) * a * 0.5, z0 + deep * 0.12 * Math.cos(t)]); } bend.push([-a, z0]);
      add('paint', slab(bend, 1.5), '#17151d', 0, y, 0); add('gold', slab(bend.map(([x, z]): [number, number] => [x * 0.93 - a * 0.03, z1 - 0.5 + (z - z1) * 0.92]), 0.06), '#ffffff', 0, y + 1.5, 0); for (let i = 0; i < 9; i++) add('metal', new BoxGeometry(0.05, 0.05, deep * (0.82 - i * 0.055)), '#f4e7c4', -a * 0.82 + i * a * 0.17, y + 1.62, z1 - 0.7 - deep * (0.41 - i * 0.0275));
      add('paint', new BoxGeometry(a * 2, 0.75, 1.7), '#17151d', 0, y + 0.35, z1 + 0.85); const keys = 21, kw = a * 1.86 / keys; for (let i = 0; i < keys; i++) { const x = (i - keys / 2 + 0.5) * kw; add('paint', new BoxGeometry(kw - 0.05, 0.16, 1.35), '#fdfaf2', x, y + 0.8, z1 + 0.95); if ([0, 1, 3, 4, 5].includes(i % 7) && i < keys - 1) add('paint', new BoxGeometry(kw * 0.55, 0.2, 0.8), '#1d1b24', x + kw / 2, y + 0.94, z1 + 0.66); }
      for (const [x, z] of [[-a + 0.7, z1 + 0.6], [a - 0.7, z1 + 0.6], [-a * 0.6, z0 + 1]]) add('paint', new CylinderGeometry(0.3, 0.2, 1.5, 10), '#17151d', x, y - 0.6, z);
      // The lid turns about the long left side.
      add('paint', slab(bend.map(([x, z]): [number, number] => [x + a, z]), 0.16), '#211d2b', -a, y + 1.6, 0, 0, 0, 0.66); add('metal', new CylinderGeometry(0.07, 0.07, a * 0.95, 6), '#d8b45a', a * 0.32, y + 1.5 + a * 0.44, z1 - deep * 0.25, 0, 0, 0.12);
      note(k, a + 0.4, y + 4.6, 0, 1.1, '#e8b13c', 0); note(k, a - 1.6, y + 7.2, -1, 0.85, '#d8568f', 0.2);
      const gx = w / 2 + 1.1, gz = front + 0.4; add('timber', box(0.9, 0.8, 0.9), '#e0b48a', gx, 0.4, gz); add('gold', lathe([[0.05, 0], [0.09, 0.4], [0.2, 0.9], [0.5, 1.35], [0.98, 1.6]], 20), '#ffffff', gx, 0.9, gz, -0.3, 0.9);
      break;
    }
    case 'business': {
      // A bank: columns before the front, a gable with a gold coin, a green dome over the hall, and coins in piles.
      const gap = PITCH, h = eave - 0.5, half = Math.min(w / 2 - 0.5, (Math.floor((w - 1) / gap)) * gap / 2), z = front + 0.95;
      for (let x = -half; x <= half + 0.01; x += gap / 2) { if (b.doors.some((q) => Math.abs(into(b, q.x, q.z)[0] - x) < 1.5 && into(b, q.x, q.z)[1] > front - 0.2) || Math.abs(x) < boardWidth(w) / 2 && Math.abs(x) > 0.1) continue; add('stones', box(1, 0.35, 1), '#fff6e2', x, 0.17, z); add('plaster', lathe([[0.42, 0], [0.42, 0.12], [0.35, 0.2], [0.3, h - 0.5], [0.42, h - 0.3], [0.46, h - 0.2]], 18), '#fffaf0', x, 0.35, z); add('plaster', box(1, 0.2, 1), '#fffaf0', x, h + 0.22, z); }
      const gw = half + 1, g = new Shape(); g.moveTo(-gw, 0); g.lineTo(gw, 0); g.lineTo(0, 2.9); g.closePath(); add('plaster', box(gw * 2, 0.6, 1.8), '#fffaf0', 0, eave + 0.1, front + 0.7);
      add('plaster', new ExtrudeGeometry(g, { depth: 1.5, bevelEnabled: false }), '#fff4dc', 0, eave + 0.4, front - 0.1); for (const e of [-1, 1]) add('plaster', box(Math.hypot(gw, 2.9) + 0.3, 0.26, 1.9), '#fffaf0', e * gw / 2, eave + 1.95, front + 0.65, 0, 0, -e * Math.atan2(2.9, gw));
      add('gold', disc(0.85, 0.16, 28), '#ffffff', 0, eave + 1.5, front + 1.45); add('gold', new TorusGeometry(0.64, 0.06, 6, 24), '#fff0b8', 0, eave + 1.5, front + 1.54);
      const R = Math.min(W, D) * 0.31, y = eave + 2.6, dz = -0.8; add('plaster', new CylinderGeometry(R, R, 2.6, 28), '#fdf6e6', 0, eave + 1.4, dz); add('plaster', new CylinderGeometry(R + 0.3, R + 0.3, 0.3, 28), '#fffaf0', 0, y, dz); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.26; add('glass', new PlaneGeometry(0.7, 1.2), i % 3 ? '#ffffff' : '#ffd9a0', Math.sin(a) * (R + 0.03), eave + 1.7, dz + Math.cos(a) * (R + 0.03), a); }
      add('paint', new SphereGeometry(R, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#6fae98', 0, y + 0.1, dz); for (let i = 0; i < 6; i++) add('paint', new TorusGeometry(R + 0.02, 0.07, 6, 24, Math.PI), '#588f7d', 0, y + 0.1, dz, i * Math.PI / 6); add('plaster', new CylinderGeometry(0.55, 0.6, 1, 12), '#fffaf0', 0, y + R + 0.5, dz); add('gold', new ConeGeometry(0.7, 1.1, 12), '#ffffff', 0, y + R + 1.5, dz);
      for (const [x, q, n] of [[w / 2 + 1.1, front - 0.7, 7], [w / 2 + 1.35, front - 2, 4], [-w / 2 - 1.1, front - 0.8, 5]]) for (let i = 0; i < n; i++) add('gold', new CylinderGeometry(0.55, 0.55, 0.17, 22), i % 2 ? '#fff0b8' : '#ffffff', x + (i * 7 % 3 - 1) * 0.05, 0.1 + i * 0.19, q + (i * 5 % 3 - 1) * 0.05);
      break;
    }
    case 'vr': {
      // Tomorrow's house: the headset itself, as large as a storey, with rings of light about it and its two hand controls.
      const u = Math.min(1.25, W / 13), y = eave + 3.1 * u, on = framed(k, 0, y, 0.4, 0, 0, 0, u);
      // Its front from before: rounded, with room for a nose.
      const face = (m: number) => { const q = new Shape(), a = 3.8 - m, h = 1.95 - m, c = 1.35 - m * 0.6, n = 0.95 + m * 0.4; q.moveTo(-a + c, -h); q.lineTo(-n, -h); q.quadraticCurveTo(0, -h + 1.9, n, -h); q.lineTo(a - c, -h); q.quadraticCurveTo(a, -h, a, -h + c); q.lineTo(a, h - c); q.quadraticCurveTo(a, h, a - c, h); q.lineTo(-a + c, h); q.quadraticCurveTo(-a, h, -a, h - c); q.lineTo(-a, -h + c); q.quadraticCurveTo(-a, -h, -a + c, -h); return q; };
      on('paint', new ExtrudeGeometry(face(0.3), { depth: 2.6, bevelSize: 0.3, bevelThickness: 0.35, bevelSegments: 3, curveSegments: 8 }), '#f7fbfd', 0, 0, 0.4); on('metal', new ExtrudeGeometry(face(0.62), { depth: 0.2, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 2, curveSegments: 8 }), '#141a26', 0, 0, 3.2);
      for (const e of [-1, 1]) { for (const v of [0.75, -0.75]) { on('metal', new TorusGeometry(0.34, 0.07, 6, 20), '#5b6b7c', e * 2.5, v, 3.58); on('glow', disc(0.22, 0.1, 18), '#66e0ff', e * 2.5, v, 3.56); } on('paint', new BoxGeometry(0.4, 1.15, 4.2), '#cfd8de', e * 3.9, 0, -1.3, -e * 0.12); on('paint', new CylinderGeometry(0.95, 0.95, 0.3, 24).rotateZ(Math.PI / 2), '#38c4d8', e * 4.15, 0, -1.2); }
      on('paint', new TorusGeometry(3.7, 0.36, 10, 30, Math.PI).rotateX(-Math.PI / 2).scale(1, 1.7, 0.45), '#cfd8de', 0, 0, -3); on('paint', new TorusGeometry(3.1, 0.24, 8, 26, Math.PI).scale(0.3, 1, 1).rotateY(Math.PI / 2), '#e6eef2', 0, 0.1, -1.6);
      add('metal', new CylinderGeometry(1.1, 1.8, 1.2 * u, 24), '#b8c6ce', 0, eave + 0.6 * u, 1.2);
      for (const [q, t] of [[5.6, 0.28], [6.3, -0.2]]) add('glow', new TorusGeometry(q * u, 0.07, 6, light ? 40 : 64).rotateX(Math.PI / 2), '#5fe6ff', 0, y, 0, 0, t, t * 0.6);
      for (const h of [GROUND + 0.05, eave + 0.5]) add('glow', new BoxGeometry(W + 0.3, 0.12, 0.1), '#5fe6ff', 0, h, f + (h > GROUND + 1 ? 0.3 : 0.28));
      for (const e of [-1, 1]) { const q = framed(k, e * (w / 2 + 1.1), 1.2, front - 0.6, -e * 0.3, 0.3); q('paint', new CapsuleGeometry(0.3, 1.2, 6, 14), '#f7fbfd', 0, 0, 0); q('paint', new TorusGeometry(0.62, 0.09, 8, 24), '#cfd8de', 0, 1.25, 0.1, 0, 0.9); q('glow', new SphereGeometry(0.14, 10, 8), '#66e0ff', 0, 0.8, 0.3); add('metal', new CylinderGeometry(0.4, 0.5, 0.4, 16), '#9fb0ba', e * (w / 2 + 1.1), 0.2, front - 0.75); }
      break;
    }
    case 'tools': {
      // A carpenter's box: its two ends and the bar one carries it by, and out of it look a hammer, a saw, a spanner and a screwdriver. Beside it an anvil and a forge.
      const end = new Shape(); end.moveTo(-f, 0); end.lineTo(f, 0); end.lineTo(f, 0.9); end.lineTo(0.95, 5.3); end.lineTo(-0.95, 5.3); end.lineTo(-f, 0.9); end.closePath();
      for (const e of [-1, 1]) { add('timber', new ExtrudeGeometry(end, { depth: 0.45, bevelEnabled: false }).rotateY(Math.PI / 2), '#c98a58', e * (W / 2 + 0.05) - 0.22, eave, 0); add('metal', new CylinderGeometry(0.62, 0.62, 0.7, 18).rotateZ(Math.PI / 2), '#79828c', e * (W / 2 + 0.05), eave + 4.6, 0); }
      add('timber', new CylinderGeometry(0.36, 0.36, W + 0.6, 14).rotateZ(Math.PI / 2), '#f0c79a', 0, eave + 4.6, 0); for (const e of [-1, 1]) add('metal', box(W + 0.55, 0.3, 0.12), '#79828c', 0, eave + 1.12, e * (f + 0.3));
      const stand = (x: number, z: number, lean: number) => framed(k, x, eave, z, 0, 0, lean);
      { const q = stand(-W * 0.33, 2.1, 0.16); q('timber', new CylinderGeometry(0.28, 0.33, 7.4, 12), '#ffd9a8', 0, 3.7, 0); q('metal', new BoxGeometry(2.1, 1.3, 1.25), '#5f6973', 0.15, 7.6, 0); q('metal', new CylinderGeometry(0.8, 0.8, 0.8, 16).rotateZ(Math.PI / 2), '#79828c', 1.55, 7.6, 0); q('metal', new ConeGeometry(0.62, 2, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.8), '#5f6973', -1.85, 7.6, 0); }
      { const q = stand(-W * 0.06, -2.2, -0.08); q('metal', new BoxGeometry(0.95, 6.4, 0.4), '#c3342c', 0, 3.2, 0); q('metal', new TorusGeometry(1.1, 0.42, 8, 22, Math.PI * 1.5), '#c3342c', 0, 7.3, 0, 0, 0, Math.PI * 0.75); }
      { const q = stand(W * 0.16, 2, 0.05), blade = new Shape(); blade.moveTo(-0.9, 0); blade.lineTo(-0.45, 6.6); blade.lineTo(0.35, 6.6); for (let i = 0; i < 16; i++) { const y = 6.6 - i * 0.41, x = 0.35 + (6.6 - y) / 6.6 * 0.55; blade.lineTo(x + 0.28, y - 0.1); blade.lineTo(x + 0.04, y - 0.41); } blade.closePath(); q('metal', new ExtrudeGeometry(blade, { depth: 0.12, bevelEnabled: false }), '#cfd6db', 0, 0, 0); }
      { const q = stand(W * 0.36, 0.9, -0.2); q('metal', new CylinderGeometry(0.17, 0.17, 4, 10), '#c5ccd2', 0, 2, 0); q('paint', new CapsuleGeometry(0.58, 1.9, 6, 14), '#f2b52c', 0, 5.4, 0); q('paint', new CylinderGeometry(0.4, 0.4, 0.5, 14), '#2b2a33', 0, 4, 0); }
      const x = w / 2 + 1.7, q = front - 0.6; add('timber', new CylinderGeometry(0.45, 0.5, 0.7, 12), '#c9a27c', x, 0.35, q); add('metal', new BoxGeometry(0.42, 0.28, 0.4), '#4a5058', x, 0.84, q); add('metal', new BoxGeometry(1.1, 0.26, 0.42), '#5a626b', x, 1.1, q); add('metal', new ConeGeometry(0.21, 0.6, 12).rotateZ(-Math.PI / 2), '#5a626b', x + 0.85, 1.1, q);
      add('stones', box(1.6, 1, 1.3), '#a89c8c', x, 0.5, q - 2.4); add('glow', new BoxGeometry(1.1, 0.12, 0.8), '#ff7a2a', x, 1.04, q - 2.4); smokes(x, 1.4, q - 2.4);
      break;
    }
    default: flag(0, top, 0, s.board);
  }
}

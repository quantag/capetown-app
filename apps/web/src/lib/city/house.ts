// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * A house somebody built on the kind planet: a list of ready pieces on a plot of 14 by 14 metres, each in a cell of
 * one metre. No text and no picture is ever part of it. This file is the list of the pieces, how a house is written
 * down (three bytes a piece) and the rules of building; the picture is ui/city/pieces.ts, the planet lib/city/kind.ts.
 *
 * A piece's bytes: cell (11 bits), kind (7), turn (2), colour (4). The server checks the same (apps/server/src/
 * houses.ts), and whatever arrives is checked here again before it is drawn.
 *
 * KINDS NEVER CHANGE THEIR PLACE IN THE LIST: a house keeps their numbers. New ones go to the end, and the number of
 * kinds in the server's houses.ts goes up with them.
 */
export const SIDE = 14, LEVELS = 9, CELLS = SIDE * SIDE * LEVELS, ALL_CELLS = CELLS + SIDE * SIDE, MAX_PIECES = 1200, MAX_HEAVY = 40;

export type Group = 'walls' | 'roof' | 'home' | 'garden' | 'floor';
export interface Kind {
  id: string; name: string; group: Group;
  /** Which colour it has at first (a number of COLOURS), and whether another can be chosen. */
  colour: number; plain?: true;
  /** What of it stops a walker: all of the cell, or nothing. */
  solid: boolean;
  /** Fills its cell so that nothing is seen through it. */
  full?: true;
  /** Costs much to draw: only so many in one house. */
  heavy?: true;
  /** Takes a second cell: the one above, or the one ahead of it (before turning: +z), or the one at its right (+x). */
  also?: 'up' | 'ahead' | 'right';
}
const k = (id: string, name: string, group: Group, colour: number, solid: boolean, more: Partial<Kind> = {}): Kind => ({ id, name, group, colour, solid, ...more });
export const KINDS: Kind[] = [
  k('plaster', 'Plaster', 'walls', 0, true, { full: true }), k('timber', 'Timber frame', 'walls', 0, true, { full: true }), k('brick', 'Brick', 'walls', 4, true, { full: true }), k('stone', 'Stone', 'walls', 13, true, { full: true }), k('plank', 'Planks', 'walls', 11, true, { full: true }), k('glass', 'Glass', 'walls', 8, true),
  k('window', 'Window', 'walls', 0, true), k('door', 'Door', 'walls', 10, false, { also: 'up' }), k('arch', 'Arch', 'walls', 0, false), k('post', 'Post', 'walls', 11, true), k('fence', 'Fence', 'walls', 0, true), k('slab', 'Half block', 'walls', 13, true),
  k('slope', 'Roof', 'roof', 4, true), k('ridge', 'Ridge', 'roof', 4, true), k('corner', 'Roof corner', 'roof', 4, true), k('tip', 'Pointed top', 'roof', 4, true), k('chimney', 'Chimney', 'roof', 4, true),
  k('bed', 'Bed', 'home', 6, true, { also: 'ahead' }), k('table', 'Table', 'home', 11, true), k('chair', 'Chair', 'home', 11, true), k('sofa', 'Sofa', 'home', 7, true, { also: 'right' }), k('shelf', 'Books', 'home', 11, true), k('chest', 'Chest', 'home', 10, true), k('stove', 'Stove', 'home', 15, true), k('fire', 'Fireplace', 'home', 13, true, { heavy: true }), k('lamp', 'Lamp', 'home', 2, false, { heavy: true }), k('plant', 'Pot plant', 'home', 4, true), k('bath', 'Bath', 'home', 0, true, { also: 'ahead' }), k('easel', 'Picture', 'home', 8, true), k('cat', 'Cat', 'home', 3, true),
  k('tree', 'Tree', 'garden', 9, true, { heavy: true, also: 'up' }), k('blossom', 'Blossom tree', 'garden', 6, true, { heavy: true, also: 'up' }), k('fir', 'Fir', 'garden', 9, true, { heavy: true, also: 'up' }), k('bush', 'Bush', 'garden', 9, true), k('flowers', 'Flowers', 'garden', 6, false), k('sunflower', 'Sunflower', 'garden', 2, false, { also: 'up' }), k('mushroom', 'Mushroom', 'garden', 4, true), k('lantern', 'Lantern', 'garden', 2, true, { heavy: true, also: 'up' }), k('bench', 'Bench', 'garden', 11, true, { also: 'right' }), k('swing', 'Birdhouse', 'garden', 7, true, { also: 'up' }), k('barrel', 'Barrel', 'garden', 11, true), k('snowman', 'Snowman', 'garden', 0, true, { also: 'up' }),
  k('boards', 'Boards', 'floor', 11, false), k('tiles', 'Tiles', 'floor', 0, false), k('setts', 'Paving', 'floor', 13, false), k('rug', 'Rug', 'floor', 7, false), k('water', 'Water', 'floor', 8, true, { plain: true }), k('bed-soil', 'Flower bed', 'floor', 6, false),
];
/** Sixteen colours that go well together. */
export const COLOURS: [name: string, hex: string][] = [
  ['White', '#fffaf0'], ['Cream', '#f6dfae'], ['Yellow', '#f8c33f'], ['Orange', '#ee8d3c'], ['Red', '#cf4b3c'], ['Berry', '#a93a66'], ['Pink', '#f59ab8'], ['Lilac', '#a48be0'],
  ['Sky', '#7cc4ec'], ['Green', '#6fb04c'], ['Teal', '#2e8f8b'], ['Wood', '#b47a47'], ['Dark wood', '#6a4630'], ['Stone', '#b9b4aa'], ['Blue', '#3b62b8'], ['Slate', '#4b5563'],
];
export const kindNo = (id: string) => KINDS.findIndex((q) => q.id === id);

export interface Piece { c: number; k: number; t: number; p: number }
export type House = Map<number, Piece>;
export const isFloor = (kind: number) => KINDS[kind]?.group === 'floor';
export const cellOf = (x: number, y: number, z: number) => x + z * SIDE + y * SIDE * SIDE;
export const floorCell = (x: number, z: number) => CELLS + x + z * SIDE;
export const placeOf = (c: number): [x: number, y: number, z: number] => { const f = c >= CELLS, i = f ? c - CELLS : c; return [i % SIDE, f ? 0 : Math.floor(i / (SIDE * SIDE)), Math.floor(i / SIDE) % SIDE]; };
export const inside = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < SIDE && y < LEVELS && z < SIDE;
/** The four ways a piece can face: turn 0 looks to +z, then +x, -z, -x. */
export const AHEAD: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** The second cell a piece takes, or null when it takes none or that cell is off the plot. `undefined`: off the plot. */
export function second(q: Piece): number | null | undefined {
  const also = KINDS[q.k].also; if (!also) return null;
  const [x, y, z] = placeOf(q.c), [ax, az] = also === 'ahead' ? AHEAD[q.t] : also === 'right' ? AHEAD[(q.t + 1) % 4] : [0, 0], n: [number, number, number] = [x + ax, y + (also === 'up' ? 1 : 0), z + az];
  return inside(...n) ? cellOf(...n) : undefined;
}
/** Every cell that is taken, with the piece that takes it. */
export function taken(h: House): Map<number, Piece> {
  const out = new Map(h); for (const q of h.values()) { const s = second(q); if (s != null && !out.has(s)) out.set(s, q); } return out;
}
export const heavyIn = (h: House) => { let n = 0; for (const q of h.values()) if (KINDS[q.k].heavy) n++; return n; };
/** Why this piece can't be put there, or '' when it can. */
export function refuses(h: House, q: Piece, all = taken(h)): string {
  if (h.size >= MAX_PIECES) return `A house has ${MAX_PIECES} pieces at most.`;
  if (KINDS[q.k].heavy && heavyIn(h) >= MAX_HEAVY) return `${MAX_HEAVY} trees, lamps and fires are enough for one house.`;
  if (all.has(q.c)) return 'Something stands there.';
  const s = second(q); if (s === undefined) return KINDS[q.k].also === 'up' ? 'That is too high.' : 'That is over the edge of your plot.';
  if (s !== null && all.has(s)) return 'It needs more room.';
  return '';
}

const SLOPE = kindNo('slope'), CORNER = kindNo('corner');
/**
 * Many pieces with two presses: from the cell of the first to the cell above or below whose corner the second was,
 * all on the first one's level. A straight row; or the four sides of a room, each piece looking outwards; of a floor
 * the whole of it. Slopes of a roof meet in its corners. Where something stands already it stays, and of a full house
 * only as much is laid as it still holds.
 */
export function lay(h: House, from: Piece, to: Piece): Piece[] {
  const [ax, y, az] = placeOf(from.c), [bx, , bz] = placeOf(to.c), x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz), floor = isFloor(from.k), room = !floor && x1 > x0 && z1 > z0;
  const now: House = new Map(h), all = taken(now), out: Piece[] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (room && x > x0 && x < x1 && z > z0 && z < z1) continue;
    const q: Piece = { ...from, c: floor ? floorCell(x, z) : cellOf(x, y, z) };
    if (room) { q.t = z === z1 ? 0 : z === z0 ? 2 : x === x1 ? 1 : 3; if (q.k === SLOPE && (x === x0 || x === x1) && (z === z0 || z === z1)) { q.k = CORNER; q.t = z === z1 ? (x === x1 ? 0 : 3) : x === x1 ? 1 : 2; } }
    if (refuses(now, q, all)) continue;
    now.set(q.c, q); all.set(q.c, q); const s = second(q); if (s != null) all.set(s, q); out.push(q);
  }
  return out;
}

/** A house in bytes: its pieces in the order of their cells. */
export function writeHouse(h: House): Uint8Array {
  const l = [...h.values()].sort((a, b) => a.c - b.c), out = new Uint8Array(l.length * 3);
  l.forEach((q, i) => { const v = q.c * 8192 + q.k * 64 + q.t * 16 + q.p; out[i * 3] = v >> 16; out[i * 3 + 1] = (v >> 8) & 255; out[i * 3 + 2] = v & 255; });
  return out;
}
/** What arrives is believed only as far as it is a house: anything that is none of its pieces is left out. */
export function readHouse(raw: Uint8Array): House {
  const h: House = new Map(); let heavy = 0;
  for (let i = 0; i + 2 < raw.length && h.size < MAX_PIECES; i += 3) {
    const v = raw[i] * 65536 + raw[i + 1] * 256 + raw[i + 2], q: Piece = { c: Math.floor(v / 8192), k: (v >> 6) & 127, t: (v >> 4) & 3, p: v & 15 };
    if (q.c >= ALL_CELLS || q.k >= KINDS.length || h.has(q.c) || isFloor(q.k) !== q.c >= CELLS || (KINDS[q.k].heavy && ++heavy > MAX_HEAVY)) continue;
    h.set(q.c, q);
  }
  return h;
}
export const toText = (h: House) => btoa(String.fromCharCode(...writeHouse(h)));
export const fromText = (s: string): House => { try { return readHouse(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); } catch { return new Map(); } };

/** Looks along a line through the plot (in its own metres) and gives the first piece it meets below `top` levels, and the free cell before it. */
export function lookAt(all: Map<number, Piece>, o: [number, number, number], d: [number, number, number], top = LEVELS): { hit: Piece | null; free: [number, number, number] | null; ground: [number, number] | null; far: number } | null {
  let t = 0; const end = [SIDE, LEVELS, SIDE];
  // To where the line comes into the plot's box.
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < 0 || o[i] > end[i]) return null; continue; }
    let a = -o[i] / d[i], b = (end[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a]; t = Math.max(t, a); t1 = Math.min(t1, b);
  }
  if (t >= t1) return null;
  t += 1e-6; const at = [0, 1, 2].map((i) => Math.floor(o[i] + d[i] * t)), step = d.map(Math.sign), next = d.map((v, i) => (v ? ((at[i] + (v > 0 ? 1 : 0)) - o[i]) / v : Infinity)), add = d.map((v) => (v ? Math.abs(1 / v) : Infinity));
  let before: [number, number, number] | null = null;
  while (inside(at[0], at[1], at[2])) {
    const here: [number, number, number] = [at[0], at[1], at[2]];
    if (here[1] < top) { const hit = all.get(cellOf(...here)); if (hit) return { hit, free: before, ground: null, far: t }; before = here; }
    const i = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    t = next[i]; next[i] += add[i]; at[i] += step[i];
    if (at[1] < 0) return { hit: all.get(floorCell(here[0], here[2])) ?? null, free: here, ground: [here[0], here[2]], far: t };
  }
  return null;
}

// ---------- ready houses to begin with ----------
class Plan {
  h: House = new Map();
  put(id: string, x: number, y: number, z: number, t = 0, p?: number) { const n = kindNo(id), c = isFloor(n) ? floorCell(x, z) : cellOf(x, y, z); this.h.set(c, { c, k: n, t, p: p ?? KINDS[n].colour }); return this; }
  drop(x: number, y: number, z: number) { this.h.delete(cellOf(x, y, z)); return this; }
  floor(id: string, x0: number, z0: number, x1: number, z1: number, p?: number) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.put(id, x, 0, z, 0, p); return this; }
  walls(id: string, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, p?: number) { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || z === z0 || z === z1) this.put(id, x, y, z, 0, p); return this; }
  /** A roof whose ridge runs along x, over the walls and one cell beyond them at the front and the back. */
  roof(x0: number, z0: number, x1: number, z1: number, y: number, p: number, gable: string, gp: number) {
    for (let i = 0; z0 + i <= z1 - i; i++) for (let x = x0; x <= x1; x++) {
      const a = z0 + i, b = z1 - i;
      if (a === b) this.put('ridge', x, y + i, a, 1, p); else { this.put('slope', x, y + i, a, 2, p).put('slope', x, y + i, b, 0, p); }
      if (x === x0 || x === x1) for (let z = a + 1; z < b; z++) this.put(gable, x, y + i, z, 0, gp);
    }
    return this;
  }
}
/** Three houses that are ready to be lived in, and changed; each begins with a garden at the front (+z). */
export const STARTS: { id: string; name: string; make: () => House }[] = [
  { id: 'empty', name: 'Empty lawn', make: () => new Map() },
  { id: 'cottage', name: 'Cottage', make: () => {
    const q = new Plan().floor('boards', 3, 3, 10, 8).walls('timber', 3, 3, 10, 8, 0, 2, 1);
    q.drop(6, 0, 8).drop(6, 1, 8).put('door', 6, 0, 8, 0, 10); for (const x of [4, 8, 9]) q.put('window', x, 1, 8, 0, 1); for (const x of [5, 8]) q.put('window', x, 1, 3, 2, 1); q.put('window', 10, 1, 5, 1, 1).put('window', 3, 1, 6, 3, 1);
    q.roof(2, 2, 11, 9, 3, 4, 'timber', 1); for (const x of [2, 11]) for (const y of [3, 4, 5]) for (let z = 3; z < 9; z++) { const c = cellOf(x, y, z), g = q.h.get(c); if (g && KINDS[g.k].id === 'timber') q.h.delete(c); }
    for (const x of [3, 10]) for (let i = 0; i < 3; i++) for (let z = 3 + i; z <= 8 - i; z++) if (!q.h.has(cellOf(x, 3 + i, z))) q.put('timber', x, 3 + i, z, 0, 1);
    q.put('bed', 4, 0, 4, 0, 6).put('shelf', 6, 0, 4, 0).put('fire', 8, 0, 4, 0).put('table', 9, 0, 6).put('chair', 8, 0, 6, 1).put('lamp', 4, 0, 7).put('rug', 6, 0, 6, 0, 7).put('rug', 7, 0, 6, 0, 7).put('cat', 7, 0, 5, 0, 3);
    q.floor('setts', 6, 9, 6, 13); for (const [x, z] of [[4, 9], [5, 9], [8, 9], [9, 9]]) q.put('flowers', x, 0, z, 0, x % 2 ? 6 : 2);
    q.put('tree', 11, 0, 11, 0).put('blossom', 2, 0, 11, 0).put('bench', 8, 0, 11, 2).put('lantern', 5, 0, 12).put('bush', 12, 0, 8);
    for (let x = 0; x < 14; x++) if (x !== 6) q.put('fence', x, 0, 13); return q.h;
  } },
  { id: 'tower', name: 'Tower', make: () => {
    const q = new Plan().floor('tiles', 4, 4, 8, 8, 1).walls('stone', 4, 4, 8, 8, 0, 3).walls('plaster', 4, 4, 8, 8, 4, 5, 6);
    q.drop(6, 0, 8).drop(6, 1, 8).put('door', 6, 0, 8, 0, 5); q.put('window', 6, 4, 8, 0, 6).put('window', 6, 4, 4, 2, 6).put('window', 4, 4, 6, 3, 6).put('window', 8, 4, 6, 1, 6).put('window', 6, 2, 8, 0, 13);
    for (let i = 0; i < 2; i++) { const a = 4 + i, b = 8 - i, y = 6 + i; for (let n = a + 1; n < b; n++) q.put('slope', n, y, a, 2, 5).put('slope', n, y, b, 0, 5).put('slope', a, y, n, 3, 5).put('slope', b, y, n, 1, 5); q.put('corner', b, y, b, 0, 5).put('corner', b, y, a, 1, 5).put('corner', a, y, a, 2, 5).put('corner', a, y, b, 3, 5); } q.put('tip', 6, 8, 6, 0, 5);
    q.put('sofa', 5, 0, 5, 0, 5).put('shelf', 7, 0, 5, 0).put('lamp', 5, 0, 7).put('rug', 6, 0, 6, 0, 5); q.floor('setts', 6, 9, 6, 13);
    for (const [x, z, p] of [[4, 10, 6], [5, 11, 2], [8, 10, 7], [9, 11, 6], [3, 11, 7]]) q.put('flowers', x, 0, z, 0, p); q.put('fir', 11, 0, 5).put('fir', 12, 0, 8).put('fir', 2, 0, 3).put('mushroom', 10, 0, 10).put('lantern', 7, 0, 12).put('lantern', 5, 0, 12).put('sunflower', 9, 0, 9); return q.h;
  } },
];

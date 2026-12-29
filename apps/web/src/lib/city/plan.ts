// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { INFO_URL } from '../site';

/**
 * The plan of the city of apps: one building per folder of Apps, one door per game or tool. In the middle is a square
 * with the gate and a fountain; the first folder stands at its far side, the others along small winding streets that
 * leave it, and beside one of them lies a lake. Everything here follows from the list of folders alone, so a new
 * folder is a new building on the next free place at a street, and a new app a new door, with nobody drawing anything. Plain numbers and no picture: the picture is
 * ui/city/view.ts. Lengths are metres; x goes right and z towards the viewer, as in the picture.
 */
export interface CityApp {
  id: string;
  name: string;
  /** Where the door leads: an address of this site, or a site of its own (`out`). */
  path: string;
  out?: boolean;
  /** A game or a tool; the gate is neither. */
  kind?: 'game' | 'tool';
  colour: string;
}
export interface CityFolder { id: string; name: string; apps: CityApp[] }

export interface Door {
  app: CityApp;
  /** The middle of the door on the wall. */
  x: number; z: number;
  /** The way the door looks, out of the building: (sin a, cos a). */
  a: number;
  /** Where somebody stands who is at this door. */
  sx: number; sz: number;
}
export interface Building {
  folder: CityFolder;
  x: number; z: number;
  /** Turned so that its front, local +z, looks at the street. */
  a: number;
  /** How wide its front is and how deep it goes, and its height to the ridge of the roof (the walls end at GROUND + UPPER). */
  w: number; d: number; h: number;
  doors: Door[];
}
export interface City {
  buildings: Building[];
  /** The gate in the middle of the square: the way to the messenger. */
  gate: Door;
  /** The notice board at the square, where one reads what this world is. */
  info: Door;
  /** The portals to other places (PORTALS), hidden far from the square. Neither the map nor Places tells where. */
  portals: Door[];
  /** The streets, each a line of points a metre or so apart, from the square outwards. */
  streets: [number, number][][];
  lake: { x: number; z: number; r: number };
  /** How far one can walk. */
  edge: number;
  /** Where a visitor arrives, and which way they look: through the gate at the first building (a yaw, as `Door.a` is for somebody at that door). */
  start: { x: number; z: number; a: number };
  /** What stands about and has to be walked round: lanterns, benches, trees, bushes, the fountain, a cart. */
  things: Thing[];
}
export interface Thing { kind: 'lamp' | 'bench' | 'tree' | 'bush' | 'fountain' | 'cart'; x: number; z: number; /** How much room it takes, and which way it is turned. */ r: number; a: number }

/** From one door to the next along a wall; a door's own width and height; a storey; the ground floor's height. */
export const PITCH = 4.4, DOOR_W = 2.3, DOOR_H = 3.1, STOREY = 3.3, GROUND = 4.6;
/** The storey under the roof, and how far from the middle the lanterns of the square stand. */
export const UPPER = 3, LAMPS = 13.5;
/** Where the fountain stands on the square. */
export const FOUNTAIN: [number, number] = [-7.4, -4.6];
/** How far in front of its door one stands, and from how far a door counts as reached. */
export const STAND = 1.9, REACH = 2.4;
/** The room a walker takes, and the gate's two posts. */
export const BODY = 0.45, POST = 3.3, POST_R = 0.8;
/** Half a street's width, from its middle to the houses' fronts, the room between houses, and the square's radius. */
export const STREET = 3, SQUARE = 17;
const FRONT = 5.4, GAP = 5;

/** How many doors the front, each side and the back of a house get. A small house has none at its back. */
const share = (n: number): [front: number, side: number, back: number] => {
  const side = n < 4 ? 0 : n < 8 ? 1 : Math.max(2, Math.round(n / 5)), rest = Math.max(0, n - 2 * side), front = rest <= 6 ? rest : Math.ceil(rest / 2);
  return [front, side, rest - front];
};
/** A point of a building's own frame in the city. */
export const out = (b: { x: number; z: number; a: number }, lx: number, lz: number): [number, number] => {
  const c = Math.cos(b.a), s = Math.sin(b.a);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
};
/** A point of the city in a building's own frame. */
export const into = (b: { x: number; z: number; a: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dz = z - b.z;
  return [dx * c - dz * s, dx * s + dz * c];
};

/** How far a point is from the walls of a building, 0 inside. */
export const fromHouse = (b: { x: number; z: number; a: number; w: number; d: number }, x: number, z: number): number => {
  const [lx, lz] = into(b, x, z);
  return Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(lz) - b.d / 2));
};

/** The doors of one building: the front first, then the two sides, the back last; each wall's doors around its middle. */
function doorsOf(b: Omit<Building, 'doors'>): Door[] {
  const [front, flank, back] = share(b.folder.apps.length);
  // front, right, left, back: the outward normal of each wall in the building's frame, and its doors.
  const walls: [number, number, number][] = [[0, 1, front], [1, 0, flank], [-1, 0, flank], [0, -1, back]];
  const doors: Door[] = [];
  let i = 0;
  for (const [nx, nz, count] of walls) for (let k = 0; k < count; k++, i++) {
    const along = (k - (count - 1) / 2) * PITCH, h = nz ? b.d / 2 : b.w / 2;
    // Along the wall from left to right as seen from outside.
    const lx = nx * h + (nz ? nz * along : 0), lz = nz * h - (nx ? nx * along : 0);
    const [x, z] = out(b, lx, lz), [sx, sz] = out(b, lx + nx * STAND, lz + nz * STAND);
    doors.push({ app: b.folder.apps[i], x, z, a: b.a + Math.atan2(nx, nz), sx, sz });
  }
  return doors;
}

/** How far in front of a portal one stands, and how high the middle of its ring is. */
export const STAND_PORTAL = 3.4, RING_Y = 2.2;
/** Where one comes out of a portal: far enough that the camera behind one is not inside it. */
export const OUT_PORTAL = 8.2;
/**
 * The portals and the number each place has in the packet of where somebody is (lib/city/people.ts; 0 is the village).
 * What lies behind them: ui/city/worlds.ts. A portal with `later` has its place kept free and is not there yet.
 */
export const PORTALS: { app: CityApp; world: 1 | 2; later?: true }[] = [
  { app: { id: 'portal', name: 'Another planet', path: '', colour: '#9a6bff' }, world: 1 },
  { app: { id: 'kind', name: 'A kind planet', path: '', colour: '#5fd08a' }, world: 2 },
];
export const worldOf = (id: string): 0 | 1 | 2 => PORTALS.find((p) => p.app.id === id)?.world ?? 0;
/** Where the notice board's button leads: to how everything is protected. */
export const INFO_APP: CityApp = { id: 'info', name: 'Info point', path: `${INFO_URL}/specification/`, out: true, colour: '#e0a24a' };
/** How far in front of the notice board one stands. */
export const STAND_INFO = 2.8;
export const GATE_APP: CityApp = { id: 'messenger', name: 'Messenger', path: '/messenger/', colour: '#ff9d4a' };

/** The bends of the streets that leave the square, and on which sides of each houses may stand (1: to the right of somebody walking out). */
const WAYS: { by: [number, number][]; sides: number[] }[] = [
  { by: [[-13, -4], [-26, -9], [-44, -8], [-64, -18], [-92, -20]], sides: [1, -1] },
  { by: [[13, -4], [27, -8], [45, -4], [66, -12], [94, -10]], sides: [-1, 1] },
  { by: [[-10, 10], [-20, 20], [-36, 26], [-54, 40], [-82, 48]], sides: [1, -1] },
  { by: [[9, 11], [15, 24], [16, 42], [26, 62], [28, 92]], sides: [1] },
];
const LAKE = { x: 40, z: 40, r: 15 };

/** A smooth line through the bends, with a point about every metre, that goes on straight for `more` metres. */
function winding(by: [number, number][], more: number): [number, number][] {
  const n = by.length, [p, q] = [by[n - 2], by[n - 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  let line: [number, number][] = [...by, [q[0] + (q[0] - p[0]) / l * more, q[1] + (q[1] - p[1]) / l * more]];
  // Each corner is cut off, and the new corners again.
  for (let k = 0; k < 4; k++) line = line.flatMap((a, i): [number, number][] => { const b = line[i + 1]; if (!b) return [a]; const c: [number, number] = [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], d: [number, number] = [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]; return i === 0 ? [a, c, d] : [c, d]; });
  const out: [number, number][] = [line[0]];
  let left = 1;
  for (let i = 1; i < line.length; i++) {
    let [ax, az] = line[i - 1]; const [bx, bz] = line[i];
    for (let d = Math.hypot(bx - ax, bz - az); d >= left; d = Math.hypot(bx - ax, bz - az)) { ax += (bx - ax) / d * left; az += (bz - az) / d * left; out.push([ax, az]); left = 1; }
    left -= Math.hypot(bx - ax, bz - az);
  }
  return out;
}

/** The city for these folders. A folder with nothing in it gets no building. */
export function plan(folders: CityFolder[]): City {
  const full = folders.filter((f) => f.apps.length > 0);
  type Lot = Omit<Building, 'doors'>;
  const lot = (folder: CityFolder): Lot => { const [front, flank, back] = share(folder.apps.length), w = Math.max(13, Math.max(front, back) * PITCH + 3), d = Math.max(11, flank * PITCH + 3); return { folder, x: 0, z: 0, a: 0, w, d, h: GROUND + UPPER + Math.min(8, 2.8 + Math.min(w, d) * 0.19) }; };
  // Streets as long as all houses could need; what nobody lives at is cut off afterwards.
  const need = full.reduce((sum, f) => { const b = lot(f); return sum + Math.max(b.w, b.d) + GAP; }, 0) / 2;
  const lines = WAYS.map((s) => winding(s.by, need)), lots: Lot[] = [], reach = lines.map(() => 0);
  /** The outline of a house, a point every two metres or so. */
  const outline = (b: Lot): [number, number][] => { const n = Math.ceil(b.w / 2), m = Math.ceil(b.d / 2), p: [number, number][] = []; for (let i = 0; i <= n; i++) for (const s of [-1, 1]) p.push(out(b, (i / n - 0.5) * b.w, s * b.d / 2)); for (let i = 1; i < m; i++) for (const s of [-1, 1]) p.push(out(b, s * b.w / 2, (i / m - 0.5) * b.d)); return p; };
  const fits = (b: Lot) => {
    if (fromHouse(b, 0, 0) < SQUARE + 3 || fromHouse(b, LAKE.x, LAKE.z) < LAKE.r + 5) return false;
    if (lines.some((l) => l.some(([x, z]) => fromHouse(b, x, z) < FRONT - 0.7))) return false;
    const rim = outline(b);
    return lots.every((o) => rim.every(([x, z]) => fromHouse(o, x, z) >= GAP) && outline(o).every(([x, z]) => fromHouse(b, x, z) >= GAP));
  };
  full.forEach((folder, i) => {
    const b = lot(folder);
    // The first folder stands straight ahead of somebody who arrives.
    if (i === 0) { b.z = -(SQUARE + 7 + b.d / 2); lots.push(b); return; }
    // Every other one on the place nearest to the square that is still free, at whichever street.
    for (let t = 1; ; t++) {
      if (t >= Math.max(...lines.map((l) => l.length)) - 1) throw new Error('No place left at the streets.');
      for (let s = 0; s < lines.length; s++) for (const side of WAYS[s].sides) {
        const p = lines[s][t], q = lines[s][t + 1]; if (!p || !q) continue;
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l * side, nz = (q[0] - p[0]) / l * side;
        b.x = p[0] + nx * (FRONT + b.d / 2); b.z = p[1] + nz * (FRONT + b.d / 2); b.a = Math.atan2(-nx, -nz);
        if (fits(b)) { reach[s] = Math.max(reach[s], t + b.w / 2); lots.push(b); return; }
      }
    }
  });
  const buildings = lots.map((b): Building => ({ ...b, doors: doorsOf(b) }));
  const streets = lines.map((l, i) => l.slice(0, Math.min(l.length, Math.ceil(Math.max(i === 3 ? 58 : 34, reach[i] + 7)))));
  if (lots.length) streets.unshift(Array.from({ length: Math.ceil(SQUARE - 3) }, (_, i): [number, number] => [0, -10 - i]));
  const far = Math.max(LAKE.r + Math.hypot(LAKE.x, LAKE.z), ...buildings.flatMap((b) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => Math.hypot(...out(b, sx * b.w / 2, sz * b.d / 2)))));
  const gate: Door = { app: GATE_APP, x: 0, z: 0, a: 0, sx: 0, sz: 2.6 };
  const city: City = { buildings, gate, streets, lake: LAKE, edge: far + 10, start: { x: 0, z: 9, a: 0 }, things: [], portals: [], info: gate };
  city.info = infoOf(city);
  const spots = hidden(city);
  city.things = thingsOf(city, spots);
  city.portals = spots.filter((_, i) => !PORTALS[i].later);
  return city;
}

/** How far a point is from the middle of the nearest street. */
export const fromStreet = (c: City, x: number, z: number): number => { let d2 = Infinity; for (const l of c.streets) for (const [px, pz] of l) d2 = Math.min(d2, (px - x) ** 2 + (pz - z) ** 2); return Math.sqrt(d2); };

/** The nearest free place at the square for the notice board, rather ahead of somebody who arrives than behind them, and not before any house. It looks at the square. */
function infoOf(c: City): Door {
  for (let r = SQUARE + 3.5; ; r += 1.5) for (let i = 0; i < 48; i++) {
    const a = Math.PI - (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 24, x = Math.sin(a) * r, z = Math.cos(a) * r, face = a + Math.PI;
    const sx = x + Math.sin(face) * STAND_INFO, sz = z + Math.cos(face) * STAND_INFO, open = (px: number, pz: number, room: number) => Math.hypot(px - c.lake.x, pz - c.lake.z) > c.lake.r + room && c.buildings.every((b) => fromHouse(b, px, pz) > room && b.doors.every((d) => Math.hypot(d.sx - px, d.sz - pz) > room + 1.5));
    if (fromStreet(c, x, z) > STREET + 2.6 && open(x, z, 7) && open(sx, sz, 1)) return { app: INFO_APP, x, z, a: face, sx, sz };
  }
}

/** Whether a house stands between two points. */
export const covered = (c: City, ax: number, az: number, bx: number, bz: number): boolean => c.buildings.some((b) => {
  const [px, pz] = into(b, ax, az), [qx, qz] = into(b, bx, bz); let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[px, qx - px, b.w / 2], [pz, qz - pz, b.d / 2]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return false; continue; } const u = (-h - p) / d, v = (h - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
  return t0 < t1;
});
/**
 * Where the portals stand: one has to look for them. Far from the square, off the streets, and where as little as
 * possible of the square and the streets has a view of them, best behind a house; and far from each other. One place for each of PORTALS.
 */
function hidden(c: City): Door[] {
  const eyes: [number, number][] = [[0, 9], [0, 0], [12, 0], [-12, 0], [0, -12], ...c.streets.flatMap((l) => l.filter((_, i) => i % 9 === 4))];
  const open = (x: number, z: number, room: number) => Math.hypot(x, z) < c.edge - 2 - room && Math.hypot(x - c.lake.x, z - c.lake.z) > c.lake.r + room && fromStreet(c, x, z) > STREET + room && c.buildings.every((b) => fromHouse(b, x, z) > room && b.doors.every((d) => Math.hypot(d.sx - x, d.sz - z) > room + 2));
  const found: (Door & { seen: number; far: number })[] = [];
  for (let r = c.edge - 7; r > SQUARE + 4; r -= 3) for (let i = 0, n = Math.ceil(r / 1.6); i < n; i++) {
    const w = i / n * Math.PI * 2, x = Math.sin(w) * r, z = Math.cos(w) * r; if (!open(x, z, 3.4)) continue;
    // Along the rim or looking out, so that its light does not shine into the village; and with room to come out of it.
    for (const turn of [Math.PI / 2, -Math.PI / 2, 0.6, -0.6, Math.PI]) {
      const a = w + turn, at = (d: number): [number, number] => [x + Math.sin(a) * d, z + Math.cos(a) * d], [sx, sz] = at(STAND_PORTAL);
      if (!open(sx, sz, 1.2) || !open(...at(OUT_PORTAL), 1.2)) continue;
      found.push({ app: GATE_APP, x, z, a, sx, sz, seen: eyes.filter(([ex, ez]) => !covered(c, ex, ez, x, z)).length / eyes.length, far: r }); break;
    }
  }
  const spots: Door[] = [];
  for (const { app } of PORTALS) {
    const apart = (d: Door) => Math.min(60, ...spots.map((s) => Math.hypot(s.x - d.x, s.z - d.z)));
    const worth = (d: (typeof found)[number]) => apart(d) / 20 - d.seen * 4 + d.far / c.edge, best = found.reduce((p, q) => (worth(q) > worth(p) ? q : p));
    spots.push({ app, x: best.x, z: best.z, a: best.a, sx: best.sx, sz: best.sz });
  }
  return spots;
}

/**
 * What stands about. A thing is put only where it is in nobody's way: off the paths from the square to the houses,
 * away from every door and from where one arrives, clear of the walls and of the other things.
 */
function thingsOf(c: City, portals: Door[]): Thing[] {
  const things: Thing[] = [];
  const free = (x: number, z: number, r: number, wall = 1.4) => {
    if (Math.hypot(x, z) > c.edge - r - 1 || Math.hypot(x, z) < POST + POST_R + r + 2.2) return false;
    if (Math.abs(x) < 2.6 + r && Math.abs(z) < LAMPS + 2) return false;
    if (Math.hypot(x - c.lake.x, z - c.lake.z) < c.lake.r + r + 0.6 || fromStreet(c, x, z) < STREET + r + 0.4) return false;
    if (Math.hypot(x - c.info.x, z - c.info.z) < r + 3 || Math.hypot(x - c.info.sx, z - c.info.sz) < r + 3) return false;
    if (portals.some((p) => Math.hypot(x - p.x, z - p.z) < r + 3.4 || [STAND_PORTAL, OUT_PORTAL].some((d) => Math.hypot(x - p.x - Math.sin(p.a) * d, z - p.z - Math.cos(p.a) * d) < r + 2.6))) return false;
    for (const b of c.buildings) {
      if (fromHouse(b, x, z) < r + wall) return false;
      for (const d of b.doors) if (Math.hypot(d.sx - x, d.sz - z) < r + 2.6) return false;
    }
    return things.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r + 1.2);
  };
  const put = (kind: Thing['kind'], x: number, z: number, r: number, a: number, must = false) => { if (must || free(x, z, r)) { things.push({ kind, x, z, r, a }); return true; } return false; };
  const [fx, fz] = FOUNTAIN; put('fountain', fx, fz, 2.5, 0, true);
  // Lanterns round the square, off the mouths of the streets, and along the streets on alternate sides.
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; put('lamp', Math.sin(a) * LAMPS, Math.cos(a) * LAMPS, 0.22, a); }
  c.streets.slice(c.buildings.length ? 1 : 0).forEach((l) => { for (let i = 10, k = 0; i < l.length - 1; i += 13, k++) { const [x, z] = l[i], [qx, qz] = l[i + 1], s = k % 2 ? 1 : -1; put('lamp', x - (qz - z) * s * (STREET + 0.75), z + (qx - x) * s * (STREET + 0.75), 0.22, 0); } });
  for (let i = 0, got = 0; i < 16 && got < 1; i++) { const a = 1.9 + i * 0.39; if (put('cart', Math.sin(a) * 9.6, Math.cos(a) * 9.6, 1.5, a + 1.2)) got++; }
  // Benches at the square's rim, and at the lake, looking at the water.
  for (let i = 0, got = 0; i < 24 && got < 5; i++) { const a = 0.26 + i * Math.PI / 12; if (put('bench', Math.sin(a) * (LAMPS + 1.2), Math.cos(a) * (LAMPS + 1.2), 0.95, a + Math.PI)) got++; }
  for (let i = 0; i < 6; i++) { const a = -2.3 + i * 0.5, r = c.lake.r + 2.2; put('bench', c.lake.x + Math.sin(a) * r, c.lake.z + Math.cos(a) * r, 0.95, a + Math.PI); }
  // Trees on both sides of the way to the first house, then wherever there is room on the grass, and bushes between them.
  for (const s of [-1, 1]) for (const [x, z] of [[6.4, -20.5], [11.5, -18.2], [17, -17], [15.5, -22]]) put('tree', x * s, z, 0.75, x * 2.1 + s);
  for (const s of [-1, 1]) for (const [x, z] of [[8.8, -17.2], [20.5, -14.5]]) put('bush', x * s, z, 0.9, x + s);
  let trees = 0;
  for (let i = 0; i < 900 && trees < 84; i++) { const a = i * 2.39996, r = Math.sqrt(i / 900) * (c.edge - 2), x = Math.sin(a) * r, z = Math.cos(a) * r; if (Math.hypot(x, z) > LAMPS + 4 && free(x, z, 3.1, 1.2)) { things.push({ kind: 'tree', x, z, r: 0.75, a: i * 1.3 }); trees++; } }
  for (let i = 0; i < 400; i++) { const a = i * 2.39996 + 1, r = Math.sqrt(i / 400) * (c.edge - 2); if (i % 3 === 0 && r > LAMPS + 3) put('bush', Math.sin(a) * r, Math.cos(a) * r, 0.9, i); }
  return things;
}

export const allDoors = (c: City): Door[] => [...c.buildings.flatMap((b) => b.doors), c.gate, c.info, ...c.portals];
/** The door of an app, or the gate. Not a portal: nobody is led there. */
export const doorOf = (c: City, id: string): Door | undefined => allDoors(c).find((d) => d.app.id === id && !c.portals.includes(d));

/** The door somebody at (x, z) has reached, if any: the nearest one within REACH of where one stands for it. */
export function doorAt(c: City, x: number, z: number): Door | null {
  let best: Door | null = null, d2 = REACH * REACH;
  for (const d of allDoors(c)) { const q = (d.sx - x) ** 2 + (d.sz - z) ** 2; if (q < d2) { d2 = q; best = d; } }
  // The gate is reached from either side.
  if (!best && Math.hypot(x, z) < POST + 0.4) best = c.gate;
  return best;
}

/** Where somebody is, in words: by the nearest house, on the square or at the lake. Never at which door: that would tell the whole room which app somebody has open. */
export function nearestTo(c: City, x: number, z: number): string {
  if (Math.hypot(x - c.gate.sx, z - c.gate.sz) < REACH) return 'at the gate';
  if (Math.hypot(x - c.info.sx, z - c.info.sz) < REACH) return 'at the info point';
  if (Math.hypot(x, z) < SQUARE) return 'on the square';
  if (Math.hypot(x - c.lake.x, z - c.lake.z) < c.lake.r + 7) return 'at the lake';
  let best: Building | null = null, d = Infinity;
  for (const b of c.buildings) { const q = fromHouse(b, x, z); if (q < d) { d = q; best = b; } }
  return best && d < 25 ? `near ${best.folder.name}` : 'on the meadow';
}

/** Where a walker who wants to be at (x, z) can be: out of the walls, round the gate's posts, inside the city. */
export function settle(c: City, x: number, z: number): [number, number] {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of c.buildings) {
      const [lx, lz] = into(b, x, z), hw = b.w / 2 + BODY, hd = b.d / 2 + BODY;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
      // Out through the nearest wall.
      const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
      [x, z] = px < pz ? out(b, Math.sign(lx || 1) * hw, lz) : out(b, lx, Math.sign(lz || 1) * hd);
    }
    for (const px of [-POST, POST]) {
      const dx = x - px, d = Math.hypot(dx, z), r = POST_R + BODY;
      if (d < r) { const k = r / (d || 1); x = px + (dx || 0.01) * k; z = (z || 0.01) * k; }
    }
  }
  for (const p of c.portals) for (const s of [-1, 1]) { const px = p.x + Math.cos(p.a) * 2.25 * s, pz = p.z - Math.sin(p.a) * 2.25 * s, dz = z - pz, dx = x - px || (dz ? 0 : 0.01), d = Math.hypot(dx, dz), r = 0.55 + BODY * 0.6; if (d < r) { x = px + dx * r / d; z = pz + dz * r / d; } }
  for (const s of [-1.1, 0, 1.1]) { const px = c.info.x + Math.cos(c.info.a) * s, pz = c.info.z - Math.sin(c.info.a) * s, dz = z - pz, dx = x - px || (dz ? 0 : 0.01), d = Math.hypot(dx, dz), r = 0.4 + BODY * 0.6; if (d < r) { x = px + dx * r / d; z = pz + dz * r / d; } }
  // Round what stands about: pushed out and a little sideways, so that walking straight at a tree leads past it.
  for (const t of c.things) {
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), r = t.r + BODY * 0.6;
    if (d < r) { const k = r / (d || 1), cs = Math.cos(0.05), sn = Math.sin(0.05), ux = (dx || 0.01) * k, uz = dz * k; x = t.x + ux * cs - uz * sn; z = t.z + ux * sn + uz * cs; }
  }
  { const dx = x - c.lake.x, dz = z - c.lake.z, d = Math.hypot(dx, dz), r = c.lake.r + BODY; if (d < r) { x = c.lake.x + (dx || 0.01) * r / (d || 1); z = c.lake.z + dz * r / (d || 1); } }
  const d = Math.hypot(x, z);
  if (d > c.edge) { x *= c.edge / d; z *= c.edge / d; }
  return [x, z];
}

/** How far a point is from the stretch between two others. */
const fromLine = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

/** Does the straight way from p to q pass through a building or the lake (grown by `pad`)? */
function blocked(c: City, p: [number, number], q: [number, number], pad: number): boolean {
  if (fromLine(c.lake.x, c.lake.z, p[0], p[1], q[0], q[1]) < c.lake.r + pad) return true;
  for (const b of c.buildings) {
    const [ax, az] = into(b, p[0], p[1]), [bx, bz] = into(b, q[0], q[1]);
    let t0 = 0, t1 = 1;
    const clip = (from: number, d: number, h: number) => {
      if (Math.abs(d) < 1e-9) return Math.abs(from) < h;
      let u = (-h - from) / d, v = (h - from) / d;
      if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      return t0 < t1;
    };
    if (clip(ax, bx - ax, b.w / 2 + pad) && clip(az, bz - az, b.d / 2 + pad)) return true;
  }
  return false;
}

/**
 * A way on foot from one place to another: the places to pass in turn, the last one being `to`. It goes round the
 * corners of the buildings in between, the shortest way there is. Both ends must be outside the walls.
 */
export function route(c: City, from: [number, number], to: [number, number]): [number, number][] {
  const PAD = BODY + 0.15, ROUND = BODY + 0.9;
  if (!blocked(c, from, to, PAD)) return [to];
  const nodes: [number, number][] = [from, to];
  for (const b of c.buildings) for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) nodes.push(out(b, sx * (b.w / 2 + ROUND), sz * (b.d / 2 + ROUND)));
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = (c.lake.r + ROUND) / Math.cos(Math.PI / 12); nodes.push([c.lake.x + Math.sin(a) * r, c.lake.z + Math.cos(a) * r]); }
  const n = nodes.length, dist = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity || u === 1) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v]) continue;
      const d = dist[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]);
      if (d < dist[v] && !blocked(c, nodes[u], nodes[v], PAD)) { dist[v] = d; prev[v] = u; }
    }
  }
  if (prev[1] < 0) return [to];
  const way: [number, number][] = [];
  for (let i = 1; i > 0; i = prev[i]) way.unshift(nodes[i]);
  return way;
}

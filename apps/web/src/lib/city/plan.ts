// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The plan of the city of apps: one building per folder of Apps, one door per game or tool, around a square with
 * the gate in its middle. Everything here follows from the list of folders alone, so a new folder is a new building
 * and a new app is a new door with nobody drawing anything. Plain numbers and no picture: the picture is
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
  /** Turned so that its front, local +z, looks at the square. */
  a: number;
  /** Its square footprint's side, and its height to the ridge of the roof (the walls end at GROUND + UPPER). */
  s: number; h: number;
  doors: Door[];
}
export interface City {
  buildings: Building[];
  /** The gate in the middle of the square: the way to the messenger. */
  gate: Door;
  /** How far from the middle the buildings stand, and how far one can walk. */
  ring: number; edge: number;
  /** Where a visitor arrives, and which way they look: through the gate at the first building (a yaw, as `Door.a` is for somebody at that door). */
  start: { x: number; z: number; a: number };
  /** What stands about and has to be walked round: lanterns, benches, trees, the well, a cart. */
  things: Thing[];
}
export interface Thing { kind: 'lamp' | 'bench' | 'tree' | 'well' | 'cart'; x: number; z: number; /** How much room it takes, and which way it is turned. */ r: number; a: number }

/** From one door to the next along a wall; a door's own width and height; a storey; the ground floor's height. */
export const PITCH = 4.4, DOOR_W = 2.3, DOOR_H = 3.1, STOREY = 3.3, GROUND = 4.6;
/** The storey under the roof, and how far from the middle the lanterns of the square stand. */
export const UPPER = 3, LAMPS = 13.5;
/** How far in front of its door one stands, and from how far a door counts as reached. */
export const STAND = 1.9, REACH = 2.4;
/** The room a walker takes, and the gate's two posts. */
export const BODY = 0.45, POST = 3.3, POST_R = 0.8;
const GAP = 13, SQUARE = 17;

const side = (n: number) => Math.max(15, Math.ceil(n / 4) * PITCH + 4.4);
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

/** The doors of one building: the front first, then the two sides, the back last; each wall's doors around its middle. */
function doorsOf(b: Omit<Building, 'doors'>): Door[] {
  const n = b.folder.apps.length, each = Math.floor(n / 4), extra = n % 4;
  // front, right, left, back: the outward normal of each wall in the building's frame.
  const walls: [number, number][] = [[0, 1], [1, 0], [-1, 0], [0, -1]];
  const doors: Door[] = [];
  let i = 0;
  walls.forEach(([nx, nz], w) => {
    const count = each + (w < extra ? 1 : 0);
    for (let k = 0; k < count; k++, i++) {
      const along = (k - (count - 1) / 2) * PITCH, h = b.s / 2;
      // Along the wall from left to right as seen from outside.
      const lx = nx * h + (nz ? -nz * along : 0), lz = nz * h + (nx ? nx * along : 0);
      const [x, z] = out(b, lx, lz), [sx, sz] = out(b, lx + nx * STAND, lz + nz * STAND);
      doors.push({ app: b.folder.apps[i], x, z, a: b.a + Math.atan2(nx, nz), sx, sz });
    }
  });
  return doors;
}

export const GATE_APP: CityApp = { id: 'messenger', name: 'Messenger', path: '/messenger/', colour: '#ff9d4a' };

/** The city for these folders. A folder with nothing in it gets no building. */
export function plan(folders: CityFolder[]): City {
  const full = folders.filter((f) => f.apps.length > 0), sides = full.map((f) => side(f.apps.length));
  const widest = Math.max(15, ...sides);
  // The smallest ring on which the buildings stand side by side with a street between them.
  const half = (s: number, r: number) => Math.atan((s / 2 + GAP / 2) / (r - s / 2));
  let ring = widest / 2 + SQUARE;
  while (sides.reduce((sum, s) => sum + 2 * half(s, ring), 0) > 2 * Math.PI) ring += 1;
  const spare = (2 * Math.PI - sides.reduce((sum, s) => sum + 2 * half(s, ring), 0)) / Math.max(1, full.length);
  // The first folder stands straight ahead of somebody who arrives, the others follow clockwise.
  let at = Math.PI - half(sides[0] ?? 0, ring) - spare / 2;
  const buildings = full.map((folder, i): Building => {
    const s = sides[i], w = half(s, ring);
    at += w + spare / 2;
    const b = { folder, x: ring * Math.sin(at), z: ring * Math.cos(at), a: at + Math.PI, s, h: GROUND + UPPER + Math.min(8.5, 2.6 + s * 0.17) };
    at += w + spare / 2;
    return { ...b, doors: doorsOf(b) };
  });
  const gate: Door = { app: GATE_APP, x: 0, z: 0, a: 0, sx: 0, sz: 2.6 };
  const city: City = { buildings, gate, ring, edge: Math.hypot(ring + widest / 2, widest / 2) + 12, start: { x: 0, z: 9, a: 0 }, things: [] };
  city.things = thingsOf(city);
  return city;
}

/** How far a point is from the stretch between two others. */
const fromLine = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
/**
 * What stands about. A thing is put only where it is in nobody's way: off the paths from the square to the houses,
 * away from every door and from where one arrives, clear of the walls and of the other things.
 */
function thingsOf(c: City): Thing[] {
  const things: Thing[] = [];
  const free = (x: number, z: number, r: number) => {
    if (Math.hypot(x, z) > c.edge - r - 1 || Math.hypot(x, z) < POST + POST_R + r + 2.5) return false;
    if (Math.abs(x) < 2.6 + r && Math.abs(z) < LAMPS + 2) return false;
    for (const b of c.buildings) {
      const [lx, lz] = into(b, x, z), h = b.s / 2 + r + 1.1;
      if (Math.abs(lx) < h && Math.abs(lz) < h) return false;
      if (fromLine(x, z, 0, 0, b.x, b.z) < r + 3.3) return false;
      for (const d of b.doors) if (Math.hypot(d.sx - x, d.sz - z) < r + 3.4) return false;
    }
    return things.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r + 1.4);
  };
  const put = (kind: Thing['kind'], x: number, z: number, r: number, a: number, must = false) => { if (must || free(x, z, r)) { things.push({ kind, x, z, r, a }); return true; } return false; };
  // The lanterns round the square stand where they always stood.
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; put('lamp', Math.sin(a) * LAMPS, Math.cos(a) * LAMPS, 0.22, a, true); }
  // A well and a cart on the square, benches at its rim.
  for (let i = 0, got = 0; i < 16 && got < 1; i++) { const a = Math.PI * 0.75 + i * 0.39; if (put('well', Math.sin(a) * 8.6, Math.cos(a) * 8.6, 1.25, a)) got++; }
  for (let i = 0, got = 0; i < 16 && got < 1; i++) { const a = -Math.PI * 0.7 - i * 0.39; if (put('cart', Math.sin(a) * 9.4, Math.cos(a) * 9.4, 1.5, a + 1.2)) got++; }
  for (let i = 0, got = 0; i < 24 && got < 5; i++) { const a = 0.26 + i * Math.PI / 12; if (put('bench', Math.sin(a) * (LAMPS + 1.2), Math.cos(a) * (LAMPS + 1.2), 0.95, a + Math.PI)) got++; }
  // Trees between the houses and out towards the fence.
  const n = c.buildings.length;
  for (let i = 0; i < n; i++) {
    const p = c.buildings[i], q = c.buildings[(i + 1) % n];
    let a = Math.atan2(p.x, p.z), to = Math.atan2(q.x, q.z);
    if (n === 1) to = a + Math.PI * 2; else if (to > a) to -= Math.PI * 2;
    for (const f of [0.5, 0.3, 0.7]) for (let r = LAMPS + 6; r < c.edge - 2; r += 6.5) { const at = a + (to - a) * f + Math.sin(r * 1.7 + i) * 0.03; put('tree', Math.sin(at) * r, Math.cos(at) * r, 0.75, r * 2.1 + i); }
  }
  for (let i = 0; i < 40; i++) { const a = i * 2.39996, r = c.edge - 3.2 - (i % 3) * 2.2; put('tree', Math.sin(a) * r, Math.cos(a) * r, 0.75, i * 1.3); }
  return things;
}

export const allDoors = (c: City): Door[] => [...c.buildings.flatMap((b) => b.doors), c.gate];
export const doorOf = (c: City, id: string): Door | undefined => allDoors(c).find((d) => d.app.id === id);

/** The door somebody at (x, z) has reached, if any: the nearest one within REACH of where one stands for it. */
export function doorAt(c: City, x: number, z: number): Door | null {
  let best: Door | null = null, d2 = REACH * REACH;
  for (const d of allDoors(c)) { const q = (d.sx - x) ** 2 + (d.sz - z) ** 2; if (q < d2) { d2 = q; best = d; } }
  // The gate is reached from either side.
  if (!best && Math.hypot(x, z) < POST + 0.4) best = c.gate;
  return best;
}

/** Where a walker who wants to be at (x, z) can be: out of the walls, round the gate's posts, inside the city. */
export function settle(c: City, x: number, z: number): [number, number] {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of c.buildings) {
      const [lx, lz] = into(b, x, z), h = b.s / 2 + BODY;
      if (Math.abs(lx) >= h || Math.abs(lz) >= h) continue;
      // Out through the nearest wall.
      const px = h - Math.abs(lx), pz = h - Math.abs(lz);
      [x, z] = px < pz ? out(b, Math.sign(lx || 1) * h, lz) : out(b, lx, Math.sign(lz || 1) * h);
    }
    for (const px of [-POST, POST]) {
      const dx = x - px, d = Math.hypot(dx, z), r = POST_R + BODY;
      if (d < r) { const k = r / (d || 1); x = px + (dx || 0.01) * k; z = (z || 0.01) * k; }
    }
  }
  // Round what stands about: pushed out and a little sideways, so that walking straight at a tree leads past it.
  for (const t of c.things) {
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz), r = t.r + BODY * 0.6;
    if (d < r) { const k = r / (d || 1), cs = Math.cos(0.05), sn = Math.sin(0.05), ux = (dx || 0.01) * k, uz = dz * k; x = t.x + ux * cs - uz * sn; z = t.z + ux * sn + uz * cs; }
  }
  const d = Math.hypot(x, z);
  if (d > c.edge) { x *= c.edge / d; z *= c.edge / d; }
  return [x, z];
}

/** Does the straight way from p to q pass through a building (grown by `pad`)? */
function blocked(c: City, p: [number, number], q: [number, number], pad: number): boolean {
  for (const b of c.buildings) {
    const [ax, az] = into(b, p[0], p[1]), [bx, bz] = into(b, q[0], q[1]), h = b.s / 2 + pad;
    let t0 = 0, t1 = 1;
    const clip = (from: number, d: number) => {
      if (Math.abs(d) < 1e-9) return Math.abs(from) < h;
      let u = (-h - from) / d, v = (h - from) / d;
      if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      return t0 < t1;
    };
    if (clip(ax, bx - ax) && clip(az, bz - az)) return true;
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
  for (const b of c.buildings) { const h = b.s / 2 + ROUND; for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) nodes.push(out(b, sx * h, sz * h)); }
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

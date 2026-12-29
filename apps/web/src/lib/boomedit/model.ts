// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Level, SectorDef } from '../games/cellarsLevels';

/**
 * A map of Boom while it is being drawn in BoomEditor. It is the same as a level of the game (lib/games/cellarsLevels.ts:
 * a plan of signs, a legend of floors, a list of things), so every level can be opened here and every map can be played.
 * Only the things are a list of their own here. A map is never changed in place: each function gives a new one, which
 * makes a step back nothing more than the map from before.
 *
 * The floors that are made here get signs from FIRST_SIGN up, which the game never uses for anything of its own.
 */
export interface Thing { k: string; x: number; y: number }
export interface BoomMap extends Omit<Level, 'things' | 'air'> { id: string; at: number; things: Thing[]; air?: [number, number, number] }
export interface MapInfo { id: string; name: string; at: number }
export type Floor = Required<SectorDef>;

export const SIDE_MIN = 5, SIDE_MAX = 64, NAME_MAX = 40, THINGS_MAX = 400, FLOORS_MAX = 250, PAR_MIN = 10, PAR_MAX = 3600;
export const F_MIN = -4, F_MAX = 4, C_MAX = 6;
const FIRST_SIGN = 0xc0;

/** The signs of the plan that are no floor, with what they are called. */
export const WALL_SIGNS: [string, string][] = [['#', 'Usual wall'], ['B', 'Brick'], ['M', 'Metal'], ['R', 'Rock'], ['W', 'Wood'], ['A', 'Lamp'], ['K', 'Stained'], ['I', 'Pipes'], ['C', 'Machine'], ['H', 'Bones'], ['N', 'Carved'], ['/', 'Slanted']];
export const DOOR_SIGNS: [string, string][] = [['D', 'Door'], ['r', 'Red door'], ['b', 'Blue door'], ['y', 'Yellow door'], ['S', 'Secret door'], ['G', 'Gate'], ['T', 'Gate switch'], ['E', 'Lift'], ['X', 'Way out'], ['(', 'Red ambush'], [')', 'Blue ambush'], ['&', 'Yellow ambush']];
export const NOT_FLOOR = new Set([...WALL_SIGNS, ...DOOR_SIGNS].map((s) => s[0]));
export const isWall = (s: string) => WALL_SIGNS.some((w) => w[0] === s);
/** What can stand on a floor, by the signs of the game. */
export const FOES: [string, string][] = [['z', 'Husk'], ['d', 'Hound'], ['w', 'Warden'], ['s', 'Shrike'], ['m', 'Foreman'], ['u', 'Butcher'], ['F', 'Furnace'], ['O', 'Barrel']];
export const ITEMS: [string, string][] = [['r', 'Red key'], ['b', 'Blue key'], ['y', 'Yellow key'], ['h', 'Medical kit'], ['v', 'Vial'], ['a', 'Armour'], ['c', 'Bullets'], ['x', 'Shells'], ['o', 'Rockets'], ['2', 'Shotgun'], ['3', 'Ripper'], ['4', 'Launcher'], ['g', 'Gold']];
export const DECOR: [string, string][] = [['l', 'Lamp'], ['k', 'Bones'], ['n', 'Chain'], ['t', 'Mine cart']];
export const START: [string, string] = ['P', 'Start'];
const THING_NAMES = new Map([START, ...FOES, ...ITEMS, ...DECOR]);
export const thingName = (k: string) => THING_NAMES.get(k) ?? '';
export const isFoe = (k: string) => k !== 'O' && FOES.some((f) => f[0] === k);

/** The pictures by their numbers in the game: of walls (for the steps of a floor) and of floors and ceilings. */
export const WALL_PICS = ['Stone', 'Brick', 'Metal', 'Rock', 'Wood', 'Door', 'Red door', 'Blue door', 'Yellow door', 'Switch', 'Switch, thrown', 'Way out', 'Gate', 'Lamp', 'Stained', 'Pipes', 'Machine', 'Bones', 'Carved'];
/** Doors and switches make no sense as the side of a step. */
export const STEP_PICS = [0, 1, 2, 3, 4, 13, 14, 15, 16, 17, 18];
export const FLAT_PICS = ['Stone', 'Dirt', 'Metal', 'Wood', 'Acid', 'Rock', 'Tiles', 'Open sky', 'Lava', 'Light panel', 'Grate'];
export const SKY = 7, ACID = 4, LAVA = 8;

/** Floors to begin with. What is left out is the map's own. */
export const PRESETS: [string, SectorDef][] = [
  ['Room', { f: 0, c: 1.2, l: 9 }], ['Dark corridor', { f: 0, c: 1, l: 4 }], ['Hall', { f: 0, c: 2, l: 11 }], ['Outdoors', { f: 0, c: 2.8, l: 13, ft: 1, ct: SKY, wt: 3 }],
  ['Ledge', { f: 0.6, c: 2, l: 10 }], ['Pit', { f: -0.8, c: 1.2, l: 6 }], ['Acid', { f: -0.2, c: 1.4, l: 11, ft: ACID, hurt: 5 }], ['Lava', { f: -0.2, c: 1.6, l: 12, ft: LAVA, hurt: 8 }], ['Broken light', { f: 0, c: 1.2, l: 8, flick: 1 } as SectorDef],
];

const round = (v: number, step = 0.05) => Math.round(Math.round(v / step) * step * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const width = (m: BoomMap) => m.plan[0].length;
export const height = (m: BoomMap) => m.plan.length;
export const signAt = (m: BoomMap, x: number, y: number) => m.plan[y]?.[x] ?? '#';
/** A floor with everything named: what its legend leaves out is the map's own. */
export const whole = (m: BoomMap, d: SectorDef | undefined): Floor => ({ f: 0, c: 1, l: 9, ft: m.floor, ct: m.roof, wt: m.wall, hurt: 0, flick: 0, ...(d ?? {}) }) as Floor;
export const floorAt = (m: BoomMap, x: number, y: number): Floor | null => { const s = signAt(m, x, y); return NOT_FLOOR.has(s) ? null : whole(m, Object.hasOwn(m.legend, s) ? m.legend[s] : undefined); };
const FIELDS: (keyof Floor)[] = ['f', 'c', 'l', 'ft', 'ct', 'wt', 'hurt', 'flick' as keyof Floor];
export const sameFloor = (a: Floor, b: Floor) => FIELDS.every((k) => a[k] === b[k]);
/** A floor inside the limits: at least so much room between floor and ceiling that you can stand in it. */
export const soundFloor = (d: Floor): Floor => { const f = round(clamp(d.f, F_MIN, F_MAX)); return { ...d, f, c: round(clamp(d.c, f + 0.7, C_MAX)), l: Math.round(clamp(d.l, 0, 15)), hurt: Math.round(clamp(d.hurt, 0, 50)) }; };

export const emptyMap = (name: string, w = 24, h = 18): BoomMap => {
  const plan = Array.from({ length: h }, () => '#'.repeat(w));
  let m: BoomMap = { id: crypto.randomUUID(), at: Date.now(), name, par: 180, face: 0, wall: 0, floor: 0, roof: 0, legend: {}, plan, things: [] };
  const cells: number[] = [];
  for (let y = 2; y < 7; y++) for (let x = 2; x < 8; x++) cells.push(y * w + x);
  m = paintFloor(m, cells, whole(m, PRESETS[0][1]));
  return putThing(paint(m, [4 * w + 8], 'X'), 'P', 3, 4);
};
/** A level of the game as a map of one's own. */
export const fromLevel = (l: Level, name = l.name): BoomMap => ({ ...structuredClone(l), id: crypto.randomUUID(), at: Date.now(), name, things: readThings(l.things) }) as BoomMap;
const readThings = (text: string): Thing[] => text.split(' ').flatMap((t) => { const p = /^(\S)(\d{1,3}),(\d{1,3})$/.exec(t); return p ? [{ k: p[1], x: Number(p[2]), y: Number(p[3]) }] : []; });
/** The map as the game reads it, without floors nothing stands for any more. */
export function toLevel(m: BoomMap): Level {
  const { id, at, things, ...l } = tidy(m); void id; void at;
  return { ...l, things: things.map((t) => `${t.k}${t.x},${t.y}`).join(' ') } as Level;
}
export function tidy(m: BoomMap): BoomMap {
  const used = new Set(m.plan.join('')); used.add('E');
  return { ...m, legend: Object.fromEntries(Object.entries(m.legend).filter(([k]) => used.has(k))) };
}

/** What may stand at the edge of a map: it is closed all around. */
const closes = (s: string) => (isWall(s) && s !== '/') || s === 'X' || s === 'T';
/** Puts one sign into cells; at the edge only what closes the map. What stood where a wall or a door comes is gone; the start stays, so that it is never lost unseen. */
export function paint(m: BoomMap, cells: Iterable<number>, sign: string): BoomMap {
  const w = width(m), h = height(m), rows = new Map<number, string[]>();
  for (const i of cells) {
    const y = Math.floor(i / w), x = i % w;
    if (i < 0 || y >= h || m.plan[y][x] === sign || (!closes(sign) && (!x || !y || x === w - 1 || y === h - 1))) continue;
    let r = rows.get(y); if (!r) rows.set(y, (r = [...m.plan[y]]));
    r[x] = sign;
  }
  if (!rows.size) return m;
  const plan = m.plan.map((r, y) => rows.get(y)?.join('') ?? r);
  const things = NOT_FLOOR.has(sign) && sign !== 'E' ? m.things.filter((t) => t.k === 'P' || plan[t.y][t.x] !== sign || m.plan[t.y][t.x] === sign) : m.things;
  return { ...m, plan, things: things.length === m.things.length ? m.things : things };
}
/** Puts a floor into cells, under the sign it has already or a new one. */
export function paintFloor(m: BoomMap, cells: Iterable<number>, d: Floor): BoomMap {
  const v = soundFloor(d);
  for (const s of new Set(m.plan.join(''))) if (!NOT_FLOOR.has(s) && sameFloor(whole(m, m.legend[s]), v)) return paint(m, cells, s);
  let n = tidy(m);
  if (Object.keys(n.legend).length >= FLOORS_MAX) throw new Error('This map has too many different floors. Use some of them twice.');
  let c = FIRST_SIGN; while (n.legend[String.fromCharCode(c)]) c++;
  const s = String.fromCharCode(c);
  n = { ...n, legend: { ...n.legend, [s]: v } };
  const out = paint(n, cells, s);
  return out === n ? m : out;
}
/** One thing in a cell; there is one start only. */
export function putThing(m: BoomMap, k: string, x: number, y: number): BoomMap {
  const s = signAt(m, x, y);
  if (NOT_FLOOR.has(s) && s !== 'E') return m;
  if (m.things.some((t) => t.k === k && t.x === x && t.y === y)) return m;
  const rest = m.things.filter((t) => !(t.x === x && t.y === y) && !(k === 'P' && t.k === 'P'));
  // The start is moved, never lost: something else cannot take its place.
  if (k !== 'P' && !rest.some((t) => t.k === 'P') && m.things.some((t) => t.k === 'P')) return m;
  if (rest.length >= THINGS_MAX) throw new Error(`A map holds up to ${THINGS_MAX} things.`);
  return { ...m, things: [...rest, { k, x, y }] };
}
export const thingAt = (m: BoomMap, x: number, y: number) => m.things.filter((t) => t.x === x && t.y === y).pop();
export const takeThing = (m: BoomMap, x: number, y: number): BoomMap => { const things = m.things.filter((t) => t.k === 'P' || t.x !== x || t.y !== y); return things.length === m.things.length ? m : { ...m, things }; };
export function moveThing(m: BoomMap, from: Thing, x: number, y: number): BoomMap {
  if (from.x === x && from.y === y) return m;
  const had = thingAt(m, x, y), s = signAt(m, x, y);
  if ((NOT_FLOOR.has(s) && s !== 'E') || had?.k === 'P') return m;
  return { ...m, things: m.things.filter((t) => t !== had).map((t) => (t === from ? { ...t, x, y } : t)) };
}

/** The cells of a rectangle between two corners. */
export const box = (m: BoomMap, x0: number, y0: number, x1: number, y1: number): number[] => { const out: number[] = []; for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(height(m) - 1, Math.max(y0, y1)); y++) for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(width(m) - 1, Math.max(x0, x1)); x++) out.push(y * width(m) + x); return out; };
/** The cells on the straight way between two cells, so that a quick hand leaves no gaps. */
export function line(m: BoomMap, x0: number, y0: number, x1: number, y1: number): number[] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), out: number[] = [];
  for (let i = 0; i <= n; i++) { const x = Math.round(x0 + ((x1 - x0) * i) / (n || 1)), y = Math.round(y0 + ((y1 - y0) * i) / (n || 1)); if (x >= 0 && y >= 0 && x < width(m) && y < height(m)) out.push(y * width(m) + x); }
  return out;
}
/** All cells of the same sign that hang together with this one. */
export function patch(m: BoomMap, x: number, y: number): number[] {
  const w = width(m), all = m.plan.join(''), from = y * w + x, sign = all[from];
  if (sign === undefined) return [];
  const seen = new Set([from]);
  for (const i of seen) for (const j of [i - w, i + w, ...(i % w ? [i - 1] : []), ...(i % w < w - 1 ? [i + 1] : [])]) if (all[j] === sign) seen.add(j);
  return [...seen];
}
/** How high one step of a staircase may be. The game takes 0.27; a little less is left for sure. */
export const STEP = 0.25;
/**
 * A staircase over a rectangle, along its longer side, or along the shorter one if only that joins two floors: from the floor just before it to the floor just behind it. The
 * light and the pictures are those of `d`, and there is as much room over each step as over the lower end.
 */
export function stairs(m: BoomMap, x0: number, y0: number, x1: number, y1: number, d: Floor): BoomMap {
  const sx = Math.sign(x1 - x0) || 1, sy = Math.sign(y1 - y0) || 1, mx = Math.floor((x0 + x1) / 2), my = Math.floor((y0 + y1) / 2), long = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  const ends = (flat: boolean) => (flat ? [floorAt(m, x0 - sx, my), floorAt(m, x1 + sx, my)] : [floorAt(m, mx, y0 - sy), floorAt(m, mx, y1 + sy)]);
  const joins = (flat: boolean) => { const [a, b] = ends(flat); return !!a && !!b && a.f !== b.f; };
  const flat = joins(long) || !joins(!long) ? long : !long, n = (flat ? Math.abs(x1 - x0) : Math.abs(y1 - y0)) + 1, [a, b] = ends(flat);
  if (!a || !b) throw new Error('Stairs join two floors: begin right beside one and end right beside the other.');
  const rise = b.f - a.f;
  if (!rise) throw new Error('Both floors are at the same height, so there is nothing to climb.');
  const need = Math.ceil(Math.abs(rise) / STEP - 1e-9) - 1;
  if (n < need) throw new Error(`Too steep: these stairs need to be ${need} cells long.`);
  let out = m;
  for (let i = 0; i < n; i++) {
    const f = round(a.f + (rise * (i + 1)) / (n + 1)), at = (flat ? x0 : y0) + i * (flat ? sx : sy);
    out = paintFloor(out, flat ? box(m, at, y0, at, y1) : box(m, x0, at, x1, at), { ...d, f, c: Math.max(a.c, b.c, f + 1), hurt: 0 });
  }
  return out;
}
/** Another size: cells are added or cut off at the right and at the bottom, and the new edge is closed. */
export function resized(m: BoomMap, w: number, h: number): BoomMap {
  w = Math.round(clamp(w, SIDE_MIN, SIDE_MAX)); h = Math.round(clamp(h, SIDE_MIN, SIDE_MAX));
  if (w === width(m) && h === height(m)) return m;
  const plan = Array.from({ length: h }, (_, y) => [...(m.plan[y] ?? '').slice(0, w).padEnd(w, '#')].map((s, x) => ((!x || !y || x === w - 1 || y === h - 1) && !closes(s) ? '#' : s)).join(''));
  return { ...m, plan, things: m.things.filter((t) => t.x < w && t.y < h && (t.k === 'P' || !NOT_FLOOR.has(plan[t.y][t.x]) || plan[t.y][t.x] === 'E')) };
}
/** Everything moved by some cells, for more room at the left or at the top. What would leave the map stops it. */
export function shifted(m: BoomMap, dx: number, dy: number): BoomMap {
  const w = width(m), h = height(m);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!isWall(m.plan[y][x]) && (closes(m.plan[y][x]) ? x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h : x + dx < 1 || x + dx >= w - 1 || y + dy < 1 || y + dy >= h - 1)) throw new Error('There is no more room on that side. Make the map larger first.');
  const plan = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => m.plan[y - dy]?.[x - dx] ?? '#').join(''));
  return { ...m, plan, things: m.things.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy })) };
}

// ---------- from outside ----------
const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const int = (v: unknown, a: number, b: number): v is number => num(v, a, b) && Number.isInteger(v);
const LIMITS: Record<string, (v: unknown) => boolean> = {
  f: (v) => num(v, F_MIN, F_MAX), c: (v) => num(v, F_MIN, C_MAX), l: (v) => int(v, 0, 15), hurt: (v) => num(v, 0, 50), flick: (v) => v === 0 || v === 1,
  ft: (v) => int(v, 0, FLAT_PICS.length - 1), ct: (v) => int(v, 0, FLAT_PICS.length - 1), wt: (v) => int(v, 0, WALL_PICS.length - 1),
};
/** A name in one line, with nothing in it that a screen would not show. */
export const cleanName = (x: unknown): string => (typeof x === 'string' ? x.replace(/[\p{C}\u2028\u2029]/gu, '').trim().slice(0, NAME_MAX).trim() : '');
/** One visible sign that is a single unit of text, so that a row is as long as it has cells. */
const isSign = (s: string) => s.length === 1 && /^[^\p{C}\p{Z}\p{M}]$/u.test(s);
/**
 * A map from a file, a link or another device, checked and rebuilt piece by piece; null: not one. It can still be a map
 * nobody could finish: that is for the game's own check to say (levelFaults), because an unfinished map is kept too.
 */
export function mapFrom(x: unknown): BoomMap | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const { plan, legend, things, air } = o;
  if (!Array.isArray(plan) || !int(plan.length, SIDE_MIN, SIDE_MAX) || !plan.every((r) => typeof r === 'string' && r.length === plan[0].length && int(r.length, SIDE_MIN, SIDE_MAX))) return null;
  if (![...new Set((plan as string[]).join('').split(''))].every(isSign)) return null;
  if (!int(o.wall, 0, WALL_PICS.length - 1) || !int(o.floor, 0, FLAT_PICS.length - 1) || !int(o.roof, 0, FLAT_PICS.length - 1)) return null;
  if (!legend || typeof legend !== 'object' || Array.isArray(legend)) return null;
  const floors = Object.entries(legend as Record<string, unknown>);
  if (floors.length > FLOORS_MAX + 1) return null;
  const clean: Record<string, SectorDef> = {};
  for (const [s, d] of floors) {
    if (!isSign(s) || (NOT_FLOOR.has(s) && s !== 'E') || !d || typeof d !== 'object') return null;
    const v: Record<string, unknown> = {};
    for (const [k, ok] of Object.entries(LIMITS)) { const n = (d as Record<string, unknown>)[k]; if (n === undefined) continue; if (!ok(n)) return null; v[k] = n; }
    // A floor with no room over it would be a wall that looks like none.
    if (((v.c as number) ?? 1) - ((v.f as number) ?? 0) < 0.05) return null;
    clean[s] = v as SectorDef;
  }
  const w = plan[0].length, h = plan.length, seen = new Set<string>();
  const list = typeof things === 'string' ? (things.length <= THINGS_MAX * 9 ? readThings(things) : null) : Array.isArray(things) && things.length <= THINGS_MAX ? things : null;
  if (!list || list.length > THINGS_MAX) return null;
  const put: Thing[] = [];
  for (const t of list as Partial<Thing>[]) {
    if (!t || typeof t.k !== 'string' || !THING_NAMES.has(t.k) || !int(t.x, 0, w - 1) || !int(t.y, 0, h - 1)) return null;
    const key = t.k === 'P' ? 'P' : `${t.k}${t.x},${t.y}`;
    if (!seen.has(key)) { seen.add(key); put.push({ k: t.k, x: t.x, y: t.y }); }
  }
  if (air !== undefined && !(Array.isArray(air) && air.length === 3 && air.every((v) => num(v, 0.4, 1.6)))) return null;
  const id = typeof o.id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(o.id) ? o.id : crypto.randomUUID();
  return {
    id, at: int(o.at, 1, 1e14) ? o.at : Date.now(), name: cleanName(o.name) || 'Map', par: int(o.par, PAR_MIN, PAR_MAX) ? o.par : 180, face: num(o.face, -7, 7) ? o.face : 0,
    wall: o.wall, floor: o.floor, roof: o.roof, legend: clean, plan: (plan as string[]).slice(), things: put, ...(air ? { air: [...(air as number[])] as [number, number, number] } : {}),
  };
}

// ---------- files ----------
export const FILE_END = '.boommap', FILE_MAX = 200_000, OPENS = `${FILE_END},.json,application/json`;
export const fileName = (m: BoomMap) => `${m.name.replace(/[\\/:*?"<>|\p{C}]/gu, ' ').trim() || 'Map'}${FILE_END}`;
export const asText = (m: BoomMap) => JSON.stringify({ boom: 1, ...toLevel(m) }, null, 1);
export const asFile = (m: BoomMap) => new File([asText(m)], fileName(m), { type: 'application/json' });
export async function openFile(f: Blob): Promise<BoomMap> {
  if (f.size > FILE_MAX) throw new Error('This file is too large for a map.');
  let x: unknown; try { x = JSON.parse(await f.text()); } catch { throw new Error('This file is not a map of Boom.'); }
  if (x && typeof x === 'object') { delete (x as any).id; delete (x as any).at; }
  const m = mapFrom(x);
  if (!m) throw new Error('This file is not a map of Boom.');
  return m;
}

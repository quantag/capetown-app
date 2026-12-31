// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { reachable } from '../games/cellars';
import type { Level } from '../games/cellarsLevels';
import { walked } from './check';
import { ACID, C_MAX, FLOORS_MAX, F_MAX, F_MIN, LAVA, NAME_MAX, SIDE_MAX, SIDE_MIN, SKY, THINGS_MAX, cleanName, mapFrom, type BoomMap, type Floor, type Thing } from './model';

/**
 * Maps from .wad files, the old container of first-person shooters: a list of named pieces ("lumps"), among them maps
 * made of free lines between points, with sectors (a floor, a ceiling, a light) on their sides. A map of Boom is a grid
 * of cells, so such a map is laid under a grid and every cell becomes what most of it is. Heights, light, doors, keys,
 * lifts, the way out, the start, monsters and items are carried over to what Boom has; the pictures and the creatures
 * are always our own, nothing is read from the file but the map itself.
 *
 * The file comes from a stranger. Nothing here trusts a number in it: every place and length is checked against the
 * file's size, every index against its list, and the amount of work is bounded by LINES_MAX and the grid of 64 by 64
 * cells. What comes out goes through mapFrom like every other map from outside.
 */
export const WAD_END = '.wad', WAD_MAX = 64 * 1024 * 1024, MAPS_SHOWN = 200;
const STEPS_MAX = 4_000_000, WORK_MS = 10_000;
const LUMPS_MAX = 100_000, LUMP_MAX = 4 * 1024 * 1024, LINES_MAX = 65_535, K = 4;
/** Units of the file for one cell, tried from the finest. The first is the grid most such maps were drawn on. */
const CELLS = [64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512, 640, 768, 1024, 1280];
/** Units for one cell of height: 96 makes their highest step (24) ours (0.25). Flatter ones save stairs in a coarse grid. */
const RISES = [96, 128, 160, 192], STEP_SRC = 24, STEP_OURS = 0.27, ROOM = 96;

export interface WadEntry { /** The name of the map in the file. */ name: string; /** Where its pieces lie: [place, length] by name. */ lumps: Record<string, [number, number]> }
export interface WadNotes { w: number; h: number; /** Units of the file for one cell. */ cell: number; foes: number; items: number; decor: number; /** Things Boom has nothing for. */ unknown: number; /** Things that found no free cell, or came after the 400th. */ crowded: number; teleports: number; /** Lines that move something we do not move. */ machines: number; start: boolean; exit: boolean; /** Different floors were made alike to fit the map. */ merged: boolean; /** Lifts and passages put in where the map could not be walked on our grid. */ lifts: number; passages: number; /** Items that lie where nobody gets. */ lost: number }
export interface WadParts { things: DataView; lines: DataView; sides: DataView; verts: DataView; sectors: DataView }

export const PARTS_OF = ['things', 'lines', 'sides', 'verts', 'sectors'] as const;
const PARTS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SECTORS'] as const;
const text = (v: DataView, at: number, n = 8) => { let s = ''; for (let i = 0; i < n; i++) { const c = v.getUint8(at + i); if (!c) break; s += String.fromCharCode(c); } return s.toUpperCase(); };
const piece = async (f: Blob, at: number, n: number) => new DataView(await f.slice(at, at + n).arrayBuffer());

/** Is this such a file? Told by its first four bytes, never by its name. */
export async function isWad(f: Blob): Promise<boolean> {
  if (f.size < 12) return false;
  const v = await piece(f, 0, 4), s = text(v, 0, 4);
  return s === 'IWAD' || s === 'PWAD';
}
/** The maps of a file that can be read. `other`: maps in newer forms that cannot. */
export async function wadMaps(f: Blob): Promise<{ maps: WadEntry[]; other: number }> {
  if (f.size > WAD_MAX) throw new Error('This file is too large: up to 64 MB can be read.');
  if (!(await isWad(f))) throw new Error('This is not a .wad file.');
  const head = await piece(f, 0, 12), n = head.getInt32(4, true), at = head.getInt32(8, true);
  if (n < 1 || n > LUMPS_MAX || at < 12 || at + n * 16 > f.size) throw new Error('This .wad file is damaged.');
  const dir = await piece(f, at, n * 16), names: string[] = [];
  for (let i = 0; i < n; i++) names.push(text(dir, i * 16 + 8));
  const maps: WadEntry[] = []; let other = 0;
  for (let i = 0; i + 1 < n; i++) {
    if (names[i + 1] === 'TEXTMAP') { other++; continue; }
    if (names[i + 1] !== 'THINGS') continue;
    const lumps: WadEntry['lumps'] = {}; let newer = false;
    // The pieces of a map follow its name, at most eleven of them.
    for (let j = i + 1; j < Math.min(n, i + 13) && !(j > i + 1 && names[j + 1] === 'THINGS'); j++) {
      if (names[j] === 'BEHAVIOR') newer = true;
      const p = dir.getInt32(j * 16, true), len = dir.getInt32(j * 16 + 4, true);
      if ((PARTS as readonly string[]).includes(names[j]) && !lumps[names[j]] && p >= 12 && len >= 0 && len <= LUMP_MAX && p + len <= f.size) lumps[names[j]] = [p, len];
    }
    if (newer) other++; else if (PARTS.every((k) => lumps[k]) && maps.length < MAPS_SHOWN) maps.push({ name: names[i].replace(/[^A-Z0-9_\-]/g, '').slice(0, 8) || 'MAP', lumps });
  }
  return { maps, other };
}
/** One map of the file as a map of Boom. `title`: the name of the file, for the name of the map. */
export async function wadMap(f: Blob, e: WadEntry, title = ''): Promise<{ map: BoomMap; notes: WadNotes }> {
  const get = (k: string) => { const [at, n] = e.lumps[k]; if (at < 0 || n < 0 || n > LUMP_MAX || at + n > f.size) throw new Error('This .wad file is damaged.'); return piece(f, at, n); };
  const parts: WadParts = { things: await get('THINGS'), lines: await get('LINEDEFS'), sides: await get('SIDEDEFS'), verts: await get('VERTEXES'), sectors: await get('SECTORS') };
  const base = cleanName(title.replace(/\.[^.]*$/, '')).slice(0, NAME_MAX - e.name.length - 1).trim(), name = cleanName(base && base.toUpperCase() !== e.name ? `${base} ${e.name}` : e.name) || 'Map';
  if (typeof Worker === 'undefined') return convert(parts, name);
  // Beside the page, and ended after some seconds: a file made to keep the work busy costs that and no more, and the app does not stand still.
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./wadWorker.ts', import.meta.url), { type: 'module' }), end = (f: () => void) => { clearTimeout(clock); w.terminate(); f(); };
    const clock = setTimeout(() => end(() => fail(new Error('This map of the .wad file takes too long to read.'))), WORK_MS);
    w.onmessage = (m: MessageEvent<{ map?: unknown; notes?: WadNotes; bad?: string }>) => end(() => { const map = m.data.map ? mapFrom(m.data.map) : null; if (map && m.data.notes) done({ map, notes: m.data.notes }); else fail(new Error(m.data.bad || 'This map of the .wad file cannot be read.')); });
    w.onerror = () => end(() => fail(new Error('This map of the .wad file cannot be read.')));
    const bufs = PARTS_OF.map((k) => parts[k].buffer as ArrayBuffer);
    w.postMessage({ bufs, name }, bufs);
  });
}

// ---------- what their numbers mean ----------
// Doors opened by hand, by what they want; doors and lifts opened from elsewhere, by the tag of their sector.
const DOOR_OWN: Record<number, string> = { 1: 'D', 31: 'D', 117: 'D', 118: 'D', 26: 'b', 32: 'b', 27: 'y', 34: 'y', 28: 'r', 33: 'r' };
const DOOR_FAR: Record<number, string> = { 99: 'b', 133: 'b', 134: 'r', 135: 'r', 136: 'y', 137: 'y' };
const DOORS_FAR = new Set([2, 3, 4, 16, 29, 42, 46, 50, 61, 63, 75, 76, 86, 90, 103, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 175, 196]);
const LIFTS = new Set([10, 21, 62, 88, 120, 121, 122, 123]), EXITS = [11, 52, 197, 51, 124, 198], TELEPORTS = new Set([39, 97, 125, 126]), QUIET = new Set([0, 48, 85]);
/** What burns on a floor, and how much. */
const HURT: Record<number, number> = { 7: 3, 5: 5, 16: 8, 4: 8, 11: 8 }, FLICKER = new Set([1, 2, 3, 4, 8, 12, 13, 17]);
const many = (sign: string, ...types: number[]) => types.map((t) => [t, sign] as [number, string]);
/** Their things by number, as the nearest of ours. The order of the groups is who gets a place first. */
const GROUPS: [number, string][][] = [
  many('P', 1), [...many('b', 5, 40), ...many('y', 6, 39), ...many('r', 13, 38)], [...many('2', 2001, 82), ...many('3', 2002, 2004), ...many('4', 2003, 2006)],
  [...many('z', 3004, 9, 84), ...many('m', 3001), ...many('w', 65, 66, 68, 64), ...many('d', 3002, 58), ...many('s', 3006, 3005, 71), ...many('u', 69, 3003, 67), ...many('F', 16, 7)],
  [...many('h', 2012, 2013, 83), ...many('v', 2011), ...many('a', 2018, 2019)], [...many('c', 2007, 2048, 2047, 17, 8), ...many('x', 2008, 2049), ...many('o', 2010, 2046)],
  [...many('g', 2014, 2015, 2022, 2023, 2024, 2025, 2026, 2045), ...many('O', 2035)],
  [...many('l', 2028, 85, 86, 34, 35, 44, 45, 46, 55, 56, 57, 70), ...many('k', 10, 12, 15, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 79, 80, 81), ...many('n', 49, 50, 51, 52, 53, 59, 60, 61, 62, 63, 73, 74, 75, 76, 77, 78)],
];
const KIND = new Map<number, [string, number]>(GROUPS.flatMap((g, n) => g.map(([t, s]) => [t, [s, n]] as [number, [string, number]])));
/** Things that mean nothing in a game for one: other players, places to arrive at, and what a boss needs. */
const NOBODY = new Set([2, 3, 4, 11, 14, 87, 88, 89, 0]);
const TALL: Record<string, number> = { z: 0.82, d: 0.55, w: 0.9, u: 0.95, F: 1.25, m: 0.9, s: 0.95, O: 0.5 };
/** Their pictures by name, as the nearest of ours: of walls (and their signs in the plan), of floors and ceilings. */
const WALLS: [RegExp, number][] = [[/PIPE|TEKGREN|TEKBRON/, 15], [/BRI[CK]|BRONZE|CEMENT|BRWIND/, 1], [/SKIN|SKSP|SK_|SKUL|BONE|SP_FACE|SP_DUDE|SP_HOT|FLESH|SLOPPY/, 17], [/MARB|GST|MODWALL|WOODMET|EXITSTON/, 18],
  [/NUK|SLAD|SEWER|BLOD|FALL|SLIME|VINE|MOSS/, 14], [/COMP|TEK|STAR|SPACE|CONS/, 16], [/ROCK|ASH|ZIMMER|STONE[4-7]|CRACKLE|FIRE/, 3], [/WOOD|PANEL|PANCASE|PANBOOK|CRAT/, 4], [/METAL|SHAWN|SILVER|STEEL|SUPPORT|PLAT|LITE|GRAY|ICKWALL|DOOR/, 2]];
const WALL_SIGN: Record<number, string> = { 0: '#', 1: 'B', 2: 'M', 3: 'R', 4: 'W', 14: 'K', 15: 'I', 16: 'C', 17: 'H', 18: 'N' };
const FLATS: [RegExp, number][] = [[/^F_SKY/, SKY], [/NUKAGE|SLIME/, ACID], [/LAVA|FIRE/, LAVA], [/WOOD|CRATOP|FLAT5_[12]/, 3], [/GRASS|DIRT|RROCK1[6-9]|RROCK20|MFLR|FLAT10|FLAT5_[78]/, 1], [/ROCK|ASH|FLOOR6|FLAT5_[345]|SFLR/, 5],
  [/LITE|CEIL1_[23]|FLOOR1_7|CEIL3_[46]|CEIL4_3/, 9], [/GRATE|GATE|FLOOR5_[34]/, 10], [/FLOOR[45]|TILE|DEM1|FLAT1[4-9]|CONS|COMP|FLAT[34]$|FLOOR0_[123]|BLOOD|FWATER/, 6], [/METAL|CEIL|FLAT2[0-3]|SHAWN|STEP|FLOOR[37]|FLAT1/, 2]];
const pic = (list: [RegExp, number][], name: string) => list.find(([r]) => r.test(name))?.[1] ?? 0;

const r05 = (v: number, step = 0.05) => Math.round(Math.round(v / step) * step * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The work itself, on the five pieces of a map. */
export function convert(p: WadParts, name: string): { map: BoomMap; notes: WadNotes } {
  const bad = () => new Error('This map of the .wad file cannot be read.');
  const nv = Math.floor(p.verts.byteLength / 4), nl = Math.floor(p.lines.byteLength / 14), nsd = Math.floor(p.sides.byteLength / 30), ns = Math.floor(p.sectors.byteLength / 26), nt = Math.floor(p.things.byteLength / 10);
  if (!nv || !nl || !nsd || !ns || nl > LINES_MAX || nv > 65_536 || nsd > 65_536 || ns > 65_536) throw bad();
  // Sectors.
  const S = Array.from({ length: ns }, (_, i) => { const a = i * 26, v = p.sectors; return { f: v.getInt16(a, true), c: v.getInt16(a + 2, true), ft: text(v, a + 4), ct: text(v, a + 12), l: v.getInt16(a + 20, true), kind: v.getInt16(a + 22, true) & 31, tag: v.getInt16(a + 24, true), door: '', lift: false, wall: new Map<number, number>() }; });
  const sideSector = (i: number) => { if (i === 0xffff || i >= nsd) return -1; const s = p.sides.getUint16(i * 30 + 28, true); return s < ns ? s : -1; };
  // Lines: only those between two points that are there. `a` is the sector at the right of the way from 1 to 2, `b` at the left.
  interface Line { x1: number; y1: number; x2: number; y2: number; a: number; b: number; kind: number; tag: number; secret: boolean }
  const L: Line[] = [];
  let x0 = Infinity, x9 = -Infinity, y0 = Infinity, y9 = -Infinity;
  for (let i = 0; i < nl; i++) {
    const at = i * 14, v = p.lines, v1 = v.getUint16(at, true), v2 = v.getUint16(at + 2, true);
    if (v1 >= nv || v2 >= nv) continue;
    const l: Line = { x1: p.verts.getInt16(v1 * 4, true), y1: p.verts.getInt16(v1 * 4 + 2, true), x2: p.verts.getInt16(v2 * 4, true), y2: p.verts.getInt16(v2 * 4 + 2, true), a: sideSector(v.getUint16(at + 10, true)), b: sideSector(v.getUint16(at + 12, true)), kind: v.getUint16(at + 6, true), tag: v.getUint16(at + 8, true), secret: !!(v.getUint16(at + 4, true) & 32) };
    if (l.a < 0 && l.b < 0) continue;
    L.push(l); x0 = Math.min(x0, l.x1, l.x2); x9 = Math.max(x9, l.x1, l.x2); y0 = Math.min(y0, l.y1, l.y2); y9 = Math.max(y9, l.y1, l.y2);
    // The pictures on a wall of a sector, by the length of the wall.
    for (const [side, s] of [[v.getUint16(at + 10, true), l.a], [v.getUint16(at + 12, true), l.b]]) if (s >= 0) { const n = text(p.sides, side * 30 + 20), k = pic(WALLS, n === '-' || !n ? text(p.sides, side * 30 + 12) : n); S[s].wall.set(k, (S[s].wall.get(k) ?? 0) + Math.hypot(l.x2 - l.x1, l.y2 - l.y1)); }
  }
  if (!L.length) throw bad();
  // Which sectors touch through a line with two sides, and what the lines make of a sector.
  const links: Set<number>[] = S.map(() => new Set());
  const notes: WadNotes = { w: 0, h: 0, cell: 0, foes: 0, items: 0, decor: 0, unknown: 0, crowded: 0, teleports: 0, machines: 0, start: false, exit: false, merged: false, lifts: 0, passages: 0, lost: 0 };
  // The sectors of a tag from a table made once, and a tag told one thing only once: many lines may name the same tag.
  const byTag = new Map<number, typeof S>(); for (const s of S) if (s.tag) { const l = byTag.get(s.tag); if (l) l.push(s); else byTag.set(s.tag, [s]); }
  const told = new Set<string>(), tagged = (tag: number, what: string) => { if (!tag || told.has(`${what}${tag}`)) return []; told.add(`${what}${tag}`); return byTag.get(tag) ?? []; };
  for (const l of L) {
    if (l.a >= 0 && l.b >= 0 && l.a !== l.b) { links[l.a].add(l.b); links[l.b].add(l.a); }
    if (DOOR_OWN[l.kind]) { if (l.b >= 0) S[l.b].door = S[l.b].door && S[l.b].door !== 'D' && S[l.b].door !== 'S' ? S[l.b].door : DOOR_OWN[l.kind] === 'D' && l.secret ? 'S' : DOOR_OWN[l.kind]; }
    else if (DOOR_FAR[l.kind]) for (const s of tagged(l.tag, DOOR_FAR[l.kind])) s.door = DOOR_FAR[l.kind];
    else if (DOORS_FAR.has(l.kind)) for (const s of tagged(l.tag, 'D')) s.door ||= 'D';
    else if (LIFTS.has(l.kind)) for (const s of tagged(l.tag, 'E')) s.lift = true;
    else if (TELEPORTS.has(l.kind)) notes.teleports++;
    else if (!EXITS.includes(l.kind) && !QUIET.has(l.kind)) notes.machines++;
  }
  // A door is what is shut; a sector that only may be shut later stays the floor it is. What is shut with no word why is a door too.
  for (const s of S) { if (s.c > s.f) s.door = ''; else { s.door ||= 'D'; s.lift = false; } }

  // The grid: the finest that holds the whole map, with a wall all around.
  const gx = Math.floor(x0 / 64) * 64, gy = Math.ceil(y9 / 64) * 64, room = SIDE_MAX - 2;
  const cell = CELLS.find((c) => (x9 - gx) / c <= room && (gy - y0) / c <= room) ?? Math.ceil(Math.max(x9 - gx, gy - y0, 1) / room);
  const w = clamp(Math.ceil((x9 - gx) / cell) + 2, SIDE_MIN, SIDE_MAX), h = clamp(Math.ceil((gy - y0) / cell) + 2, SIDE_MIN, SIDE_MAX), n = w * h;
  notes.w = w; notes.h = h; notes.cell = cell;
  const cellOf = (x: number, y: number) => { const cx = Math.floor((x - gx) / cell) + 1, cy = Math.floor((gy - y) / cell) + 1; return cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1 ? -1 : cy * w + cx; };
  // Sixteen points in every cell, row by row: a point lies in the sector that the nearest line to its right shows it.
  const got = new Int32Array(n * K * K).fill(-1), there: Set<number>[] = Array.from({ length: n }, () => new Set());
  const cross: { x: number; s: number }[] = [];
  for (let cy = 1; cy < h - 1; cy++) for (let j = 0; j < K; j++) {
    const y = gy - (cy - 1 + (j + 0.5) / K) * cell - 0.37;
    cross.length = 0;
    for (const l of L) if ((l.y1 <= y) !== (l.y2 <= y)) cross.push({ x: l.x1 + ((y - l.y1) * (l.x2 - l.x1)) / (l.y2 - l.y1), s: l.y2 > l.y1 ? l.b : l.a });
    cross.sort((a, b) => a.x - b.x);
    let q = 0;
    for (let cx = 1; cx < w - 1; cx++) for (let i = 0; i < K; i++) {
      const x = gx + (cx - 1 + (i + 0.5) / K) * cell + 0.29;
      while (q < cross.length && cross[q].x <= x) q++;
      const s = q < cross.length ? cross[q].s : -1;
      got[(cy * w + cx) * K * K + j * K + i] = s; if (s >= 0) there[cy * w + cx].add(s);
    }
  }
  // Thin sectors (a door, a step) may lie between the points: every line tells the cells it runs through who is at its sides.
  for (const l of L) {
    const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1) || 1, steps = Math.min(4096, Math.ceil(len / (cell / K)) + 1), nx = (l.y2 - l.y1) / len, ny = -(l.x2 - l.x1) / len;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps, x = l.x1 + (l.x2 - l.x1) * t, y = l.y1 + (l.y2 - l.y1) * t;
      if (l.a >= 0) { const c = cellOf(x + nx, y + ny); if (c >= 0) there[c].add(l.a); }
      if (l.b >= 0) { const c = cellOf(x - nx, y - ny); if (c >= 0) there[c].add(l.b); }
    }
  }
  // What a cell is: a door where a door is, else what most of its points are, and a wall if less than a quarter of it is room.
  const WALL = -1, sec = new Int32Array(n).fill(WALL), cover = new Uint8Array(n), sign: string[] = new Array(n).fill('#');
  const count = new Map<number, number>();
  for (let c = 0; c < n; c++) {
    count.clear(); let all = 0;
    for (let i = 0; i < K * K; i++) { const s = got[c * K * K + i]; if (s >= 0) { all++; count.set(s, (count.get(s) ?? 0) + 1); } }
    cover[c] = all;
    const doors = [...there[c]].filter((s) => S[s].door);
    if (doors.length) { const s = doors.sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0))[0]; sec[c] = s; sign[c] = S[s].door; continue; }
    if (all < K) continue;
    let best = -1, most = 0; for (const [s, k] of count) if (k > most) { most = k; best = s; }
    sec[c] = best; sign[c] = S[best].lift ? 'E' : '.';
  }
  const floor = (c: number) => sign[c] === '.', sides = (c: number) => [c >= w ? c - w : -1, c % w < w - 1 ? c + 1 : -1, c + w < n ? c + w : -1, c % w ? c - 1 : -1].filter((d) => d >= 0);
  /** Is there a way from one sector to another through the sectors that are in these two cells? `walk`: one that feet can take. */
  let steps = 0;
  const way = (a: number, b: number, from: number, to: number, walk: boolean) => {
    if (from === to) return true;
    const seen = new Set([from]), near = new Set([...there[a], ...there[b]]);
    // Only the sectors of these two cells are asked, never all a sector touches; and the whole map gets so many steps and no more.
    for (const s of seen) for (const t of near) {
      if (++steps > STEPS_MAX) throw bad();
      if (seen.has(t) || !links[s].has(t) || (walk && !S[t].door && !S[s].door && S[t].f - S[s].f > STEP_SRC)) continue;
      if (t === to) return true;
      seen.add(t);
    }
    return false;
  };
  // Two rooms with a thin wall between them must not grow together: one of the two cells becomes the wall, the one its room misses less.
  // It is the cell with less room in it, where the wall really is; only a cell of a narrow passage is spared, for the passage would be cut.
  const friends = (c: number) => sides(c).filter((d) => sec[d] >= 0 && (sec[d] === sec[c] || links[sec[c]].has(sec[d])));
  const narrow = (c: number) => { const f = friends(c); return f.length < 2 || (f.length === 2 && Math.abs(f[0] - f[1]) !== w - 1 && Math.abs(f[0] - f[1]) !== w + 1); };
  const walled: number[] = [];
  for (let c = 0; c < n; c++) for (const d of [c + 1, c + w]) {
    if (d >= n || !floor(c) || !floor(d) || way(c, d, sec[c], sec[d], false)) continue;
    const less = cover[c] !== cover[d] ? (cover[c] < cover[d] ? c : d) : friends(c).length > friends(d).length ? c : d, other = less === c ? d : c;
    walled.push(narrow(less) && !narrow(other) ? other : less);
  }
  for (const c of walled) { sign[c] = '#'; sec[c] = WALL; }
  // A door or a lift needs a floor beside it; inside a thick door or a wide lift there is none, and it is floor itself.
  for (let c = 0; c < n; c++) if (sign[c] !== '#' && !floor(c) && !sides(c).some(floor)) sign[c] = sides(c).some((d) => sign[d] !== '#') ? ':' : '#';
  for (let c = 0; c < n; c++) if (sign[c] === ':') sign[c] = '.'; else if (sign[c] === '#') sec[c] = WALL;

  // Things, before the heights: the floor under the start is height 0.
  const T: { k: string; group: number; c: number; face: number }[] = [];
  for (let i = 0; i < nt; i++) {
    const at = i * 10, v = p.things, type = v.getInt16(at + 6, true), flags = v.getInt16(at + 8, true), kind = KIND.get(type);
    if (NOBODY.has(type) || (type !== 1 && (!(flags & 2) || flags & 16))) continue;
    if (!kind) { notes.unknown++; continue; }
    T.push({ k: kind[0], group: kind[1], c: cellOf(v.getInt16(at, true), v.getInt16(at + 2, true)), face: v.getInt16(at + 4, true) });
  }
  T.sort((a, b) => a.group - b.group);
  /** The nearest floor cell to a cell, within some steps; -1: none. */
  const nearest = (c: number, far: number, ok: (d: number) => boolean) => {
    if (c < 0) return -1;
    const cx = c % w, cy = Math.floor(c / w); let best = -1, at = Infinity;
    for (let y = Math.max(1, cy - far); y <= Math.min(h - 2, cy + far); y++) for (let x = Math.max(1, cx - far); x <= Math.min(w - 2, cx + far); x++) { const d = y * w + x, len = (x - cx) ** 2 + (y - cy) ** 2; if (len < at && ok(d)) { at = len; best = d; } }
    return best;
  };
  const start = T.find((t) => t.k === 'P'), startAt = start ? nearest(start.c, 3, floor) : -1;

  // Heights. How flat the map is made is tried: what feet could climb there should be climbed here, and what stopped them should stop them.
  const pairs: [number, number, boolean][] = [];
  for (let c = 0; c < n; c++) for (const d of [c + 1, c + w]) if (d < n && floor(c) && floor(d) && sec[c] !== sec[d]) { pairs.push([c, d, way(c, d, sec[c], sec[d], true)], [d, c, way(d, c, sec[d], sec[c], true)]); }
  const zero = startAt >= 0 ? S[sec[startAt]].f : S[[...sec].filter((s) => s >= 0).sort((a, b) => S[a].f - S[b].f)[Math.floor(sec.filter((s) => s >= 0).length / 2)] ?? 0].f;
  let rise = RISES[0], least = Infinity;
  for (const r of RISES) { let cost = 0; for (const [a, b, can] of pairs) { const up = r05((S[sec[b]].f - zero) / r) - r05((S[sec[a]].f - zero) / r) <= STEP_OURS; if (can !== up) cost += can ? 4 : 1; } if (cost < least) { least = cost; rise = r; } }
  const used = [...new Set([...sec].filter((s, c) => s >= 0 && floor(c)))], lows = used.map((s) => (S[s].f - zero) / rise), lo = Math.min(0, ...lows), hi = Math.max(0, ...lows);
  // Too deep or too high for Boom: moved as a whole if that is enough, else cut off at the ends.
  const lift = hi > F_MAX ? Math.max(F_MAX - hi, Math.min(0, F_MIN - lo)) : lo < F_MIN ? Math.min(F_MIN - lo, Math.max(0, F_MAX - hi)) : 0;
  const defs = (step: number): Map<number, Floor> => new Map(used.map((i) => {
    const s = S[i], f = clamp(r05((s.f - zero) / rise + lift, 0.05 * step), F_MIN, F_MAX), ct = pic(FLATS, s.ct), ft = pic(FLATS, s.ft);
    const c = clamp(r05(f + Math.max(ct === SKY ? 2 : 0.7, (s.c - s.f) / ROOM), 0.05 * step), f + 0.7, C_MAX);
    const wall = [...s.wall].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    return [i, { f, c, l: clamp(Math.round(s.l / 17 / step) * step, 2, 15), ft: ft === SKY || ft === 9 ? 0 : ft, ct, wt: wall, hurt: HURT[s.kind] ?? 0, flick: FLICKER.has(s.kind) ? 1 : 0 }];
  }));
  // A map of Boom has up to 250 kinds of floor. More than that: heights and light in coarser steps, until it fits.
  let kinds = defs(1), signs = new Map<string, string>(); const legend: Record<string, Floor> = {};
  const key = (d: Floor) => `${d.f} ${d.c} ${d.l} ${d.ft} ${d.ct} ${d.wt} ${d.hurt} ${d.flick}`;
  for (let step = 1; new Set([...kinds.values()].map(key)).size > FLOORS_MAX && step < 64; notes.merged = true) kinds = defs((step *= 2));
  for (const d of kinds.values()) if (!signs.has(key(d)) && signs.size < FLOORS_MAX) { const s = String.fromCharCode(0xc0 + signs.size); signs.set(key(d), s); legend[s] = d; }
  const first = [...signs.values()][0];
  if (!first) throw new Error('This map of the .wad file has no room in it.');
  // The walls show the picture of the room beside them.
  const plan: string[] = [];
  for (let y = 0; y < h; y++) { let row = ''; for (let x = 0; x < w; x++) { const c = y * w + x; row += floor(c) ? signs.get(key(kinds.get(sec[c])!)) ?? first : sign[c] !== '#' ? sign[c] : WALL_SIGN[sides(c).filter(floor).map((d) => kinds.get(sec[d])!.wt)[0] ?? 0] ?? '#'; } plan.push(row); }
  // The way out: one, in the wall nearest to the first line that ends the level.
  const out = EXITS.map((k) => L.find((l) => l.kind === k)).find(Boolean);
  if (out) {
    // Behind the line, where its switch hangs; the edge of the map may hold it too.
    const len = Math.hypot(out.x2 - out.x1, out.y2 - out.y1) || 1, bx = (out.x1 + out.x2) / 2 - ((out.y2 - out.y1) / len) * (out.b < 0 ? cell / 2 : 0), by = (out.y1 + out.y2) / 2 + ((out.x2 - out.x1) / len) * (out.b < 0 ? cell / 2 : 0);
    const cx = clamp(Math.floor((bx - gx) / cell) + 1, 0, w - 1), cy = clamp(Math.floor((gy - by) / cell) + 1, 0, h - 1); let c = -1, at = 50;
    for (let d = 0; d < n; d++) { const far = (d % w - cx) ** 2 + (Math.floor(d / w) - cy) ** 2; if (far < at && sign[d] === '#' && sides(d).some(floor)) { at = far; c = d; } }
    if (c >= 0) { plan[Math.floor(c / w)] = plan[Math.floor(c / w)].slice(0, c % w) + 'X' + plan[Math.floor(c / w)].slice((c % w) + 1); notes.exit = true; }
  }
  // The things, the important ones first, one in a cell.
  const things: Thing[] = [], taken = new Set<number>();
  const height = (c: number) => { const d = kinds.get(sec[c])!; return d.c - d.f; };
  for (const t of T) {
    if (t.k === 'P' && things.some((o) => o.k === 'P')) continue;
    const need = TALL[t.k] ?? 0, free = (d: number) => floor(d) && !taken.has(d) && height(d) >= need + 0.02;
    let c = t.k === 'P' ? startAt : nearest(t.c, t.group < 4 ? 2 : 1, free), k = t.k;
    // The largest of ours under a low ceiling: the next smaller one stands there.
    if (c < 0 && k === 'F') { k = 'u'; c = nearest(t.c, 2, (d) => floor(d) && !taken.has(d) && height(d) >= TALL.u + 0.02); }
    if (c < 0 || things.length >= THINGS_MAX) { notes.crowded++; continue; }
    taken.add(c); things.push({ k, x: c % w, y: Math.floor(c / w) });
    if (k === 'P') notes.start = true; else if (t.group === 3) notes.foes++; else if (t.group === 7) notes.decor++; else notes.items++;
  }
  // They count angles to the left from east, in degrees; we to the right, in radians.
  const turn = start ? (((-start.face * Math.PI) / 180 + Math.PI * 3) % (Math.PI * 2)) - Math.PI : 0;
  let floors = 0; for (let c = 0; c < n; c++) if (floor(c)) floors++;
  const level: Level = { name, par: clamp(Math.round(floors / 60) * 10 + notes.foes * 2, 60, 1800), face: Number.isFinite(turn) ? turn : 0, wall: 0, floor: 0, roof: 0, legend, plan, things: '' };
  const kept = notes.start ? mend(level, things, notes) : things;
  const map = mapFrom({ ...level, things: kept });
  if (!map) throw bad();
  return { map, notes };
}

const WAYS = 60, WALL_COST = 6;
/**
 * Makes a map that came out of the grid one that can be walked to its end. Stairs may have become too steep for cells,
 * and what carried people there (a floor that sinks at a switch, a teleporter) is not carried over. So the level is
 * walked as a player would, with the game's own rules; while a key or the way out is not reached, the cheapest way to
 * the nearest of them is opened: a step that is too high becomes a lift, a wall in the way becomes floor. A door whose
 * key is not found yet stays shut for this, so no key is made needless. At the end, items nobody gets to are taken out.
 */
function mend(level: Level, things: Thing[], notes: WadNotes): Thing[] {
  const w = level.plan[0].length, h = level.plan.length, n = w * h, cells = level.plan.join('').split(''), legend = level.legend;
  const isFloor = (s: string) => Object.hasOwn(legend, s), text = () => things.map((t) => `${t.k}${t.x},${t.y}`).join(' ');
  const rows = () => Array.from({ length: h }, (_, y) => cells.slice(y * w, y * w + w).join(''));
  const sides = (c: number) => [c - w, c + 1, c + w, c - 1], inside = (c: number) => c % w > 0 && c % w < w - 1 && c >= w && c < n - w;
  const KEY: Record<string, 'red' | 'blue' | 'yellow'> = { r: 'red', b: 'blue', y: 'yellow' };
  const exit = cells.indexOf('X'), isDoor = (s: string) => s === 'D' || s === 'S' || !!KEY[s];
  /** The sign of a floor like this one, a new one if there is none yet and still room for one. */
  const signOf = (d: Floor): string | null => {
    for (const [s, o] of Object.entries(legend)) if (s !== 'E' && o.f === d.f && o.c === d.c && o.l === d.l && o.ft === d.ft && o.ct === d.ct && o.wt === d.wt && o.hurt === d.hurt && o.flick === d.flick) return s;
    const all = Object.keys(legend); if (all.length >= FLOORS_MAX) return null;
    let c = 0xc0; while (Object.hasOwn(legend, String.fromCharCode(c))) c++;
    legend[String.fromCharCode(c)] = d; return String.fromCharCode(c);
  };
  try {
    // A door of Boom stands on the lowest floor beside it and is as high as a person and a bit: the floors at its sides
    // must be nearly level, with room over them, or nobody gets through. Where they are not, there is a step before the door.
    for (let c = 0; c < n; c++) if (isDoor(cells[c])) {
      const near = sides(c).filter((d) => d >= 0 && d < n && isFloor(cells[d])), lo = Math.min(...near.map((d) => legend[cells[d]].f!));
      for (const d of near) { const o = legend[cells[d]] as Floor; if (o.f > lo + 0.25 || o.c < lo + 0.95) { const s = signOf({ ...o, f: Math.min(o.f, r05(lo + 0.25)), c: Math.max(o.c, r05(lo + 0.95)) }); if (s) cells[d] = s; } }
    }
    const forced = new Map<number, number>();
    for (let round = 0; round < WAYS; round++) {
      const { g, open } = walked({ ...level, plan: rows(), things: text() });
      const goal = new Uint8Array(n); let goals = 0;
      for (const t of things) if (KEY[t.k] && !g.keys[KEY[t.k]] && !open[t.y * w + t.x]) { goal[t.y * w + t.x] = 1; goals++; }
      if (exit >= 0 && !sides(exit).some((c) => c >= 0 && c < n && open[c])) for (const c of sides(exit)) if (c >= 0 && c < n && inside(c) && (isFloor(cells[c]) || cells[c] === 'E')) { goal[c] = 1; goals++; }
      // Then the monsters: what waited for them to be let out is not there, so a way leads to them.
      if (!goals) for (const t of things) if ('zdwuFms'.includes(t.k) && !open[t.y * w + t.x]) { goal[t.y * w + t.x] = 1; goals++; }
      if (!goals) break;
      // The cheapest way from where one gets to the nearest of them.
      const cost = (i: number, j: number) => {
        const s = cells[j];
        if (!inside(j) || s === 'X' || s === 'T' || s === '(' || s === ')' || s === '&' || s === 'G' || (KEY[s] && !g.keys[KEY[s]])) return Infinity;
        if (s === 'E' || s === 'D' || s === 'S' || KEY[s]) return 0;
        if (!isFloor(s)) return WALL_COST;
        const a = legend[cells[i]], b = legend[s];
        return !a || !isFloor(cells[i]) || (b.f! - a.f! <= STEP_OURS - 0.01 && b.c! - Math.max(a.f!, b.f!) >= 0.64) ? 0 : 1;
      };
      const far = new Float64Array(n).fill(Infinity), back = new Int32Array(n).fill(-1), heap: number[] = [];
      const push = (c: number) => { heap.push(c); for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (far[heap[up]] <= far[heap[i]]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
      const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = i; const l = i * 2 + 1, r = l + 1; if (l < heap.length && far[heap[l]] < far[heap[k]]) k = l; if (r < heap.length && far[heap[r]] < far[heap[k]]) k = r; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
      for (let c = 0; c < n; c++) if (open[c]) { far[c] = 0; push(c); }
      let at = -1; const done = new Uint8Array(n);
      while (heap.length) {
        const c = pop(); if (done[c]) continue; done[c] = 1;
        if (goal[c]) { at = c; break; }
        for (const d of sides(c)) { if (d < 0 || d >= n || done[d]) continue; const v = far[c] + cost(c, d); if (v < far[d]) { far[d] = v; back[d] = c; push(d); } }
      }
      if (at < 0) break;
      const path: number[] = []; for (let c = at; c >= 0; c = back[c]) path.unshift(c);
      // Along the way: a wall becomes the floor one came from, a step too high becomes a lift.
      let last = isFloor(cells[path[0]]) ? cells[path[0]] : sides(path[0]).map((c) => cells[c]).find(isFloor) ?? Object.keys(legend)[0], changed = 0;
      for (let i = 1; i < path.length; i++) {
        const c = path[i], v = cost(path[i - 1], c);
        if (v === WALL_COST) { cells[c] = last; notes.passages++; changed++; } else if (v === 1) { cells[c] = 'E'; notes.lifts++; changed++; }
        if (isFloor(cells[c])) last = cells[c];
      }
      // The way looked free and the game says it is not (a door too low, a ceiling in the way): the first cell one does not get to gives way.
      if (!changed) {
        const k = path.findIndex((d) => !open[d]), c = path[k], times = forced.get(c) ?? 0;
        if (k < 0 || times > 5) break;
        forced.set(c, times + 1);
        // The second time, a door or a lift before it gives way too: level ground from where one stands.
        const ground = path.slice(0, k).reverse().map((d) => cells[d]).find(isFloor) ?? last;
        if (times) { cells[c] = ground; if (k > 0 && !isFloor(cells[path[k - 1]])) cells[path[k - 1]] = ground; notes.passages++; } else if (cells[c] === 'E' || !isFloor(cells[c])) { cells[c] = ground; notes.passages++; } else { cells[c] = 'E'; notes.lifts++; }
      }
    }
    // A lift or a door needs a floor beside it: one that has lost it is floor itself.
    for (let c = 0; c < n; c++) if ((cells[c] === 'E' || isDoor(cells[c])) && !sides(c).some((d) => isFloor(cells[d]))) cells[c] = Object.keys(legend)[0];
    level.plan = rows();
    const { g, from } = walked({ ...level, things: text() }), all = reachable(g, from, true);
    const room = (t: Thing) => g.ce[t.y * w + t.x] - g.fl[t.y * w + t.x] >= (TALL[t.k] ?? 0) + 0.01;
    const kept = things.filter((t) => t.k === 'P' || !room(t) ? t.k === 'P' : all[t.y * w + t.x] || (!!KEY[t.k] && !g.keys[KEY[t.k]]) || 'zdwuFOms'.includes(t.k) || 'lknt'.includes(t.k));
    notes.lost = things.length - kept.length;
    return kept;
  } catch { level.plan = rows(); return things; }
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What the devices of an island in Builder say to each other (lib/builderSession.ts), without the network: how it is
 * written, and how it is read. Everything that arrives is checked here, number by number; a packet with anything out
 * of range is thrown away whole.
 *
 * One device plays the island: its owner's. A guest's device says where its own player is and what it would like to do
 * (Ask), and the owner's device says what happened (Word, and the packets of numbers below). The first byte of a
 * packet tells what it is: '{' is a word or an ask, a small number one of the packets.
 */
import { BAG, BOAT, BOX, CELLS, CHART, HIGH, LAST, LYING, MOBS, NAMES, OUT, RECIPES, SIZE, SLOTS, STACK, lasts, type Bag, type Happened, type Kind, type Pose } from './builder';

export const KINDS = Object.keys(MOBS) as Kind[];
/** The island as it goes to a guest: at most so many bytes, in pieces of this size, so many asked for at a time. */
export const WHOLE_MAX = 2_000_000, PIECE = 1000, AHEAD = 6, MOST = 1100;
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const int = (v: unknown, a: number, b: number): v is number => Number.isInteger(v) && (v as number) >= a && (v as number) <= b;
const real = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const IDENT = /^[\w-]{1,60}:[\w-]{1,60}$/, USER = /^[\w-]{1,60}$/;

// ---- What a guest asks.
export type Place = ['b' | 'c', number];
type Dir = [number, number, number];
/** Where the player is, with every wish: the owner's device looks along the line from there. */
export type At = [number, number, number, number, number, number];
export type Ask =
  | { k: 'hello' } | { k: 'want'; p: number } | { k: 'from'; n: number } | { k: 'ready' }
  | { k: 'use'; at: At; d: Dir; f: 0 | 1 } | { k: 'dig'; at: At; d: Dir; i: number } | { k: 'hit'; at: At; d: Dir; m: number } | { k: 'lift'; at: At; b: number }
  | { k: 'fell'; n: number } | { k: 'wake' } | { k: 'shut' }
  | { k: 'shift'; a: Place; b: Place; n: number } | { k: 'send'; a: Place } | { k: 'all' } | { k: 'throw'; at: At; a: Place; n: number } | { k: 'make'; r: string } | { k: 'pick'; s: number; c: number };
const isAt = (v: unknown): v is At => Array.isArray(v) && v.length === 6 && real(v[0], -OUT - 3, SIZE + OUT + 3) && real(v[1], -4, HIGH + 40) && real(v[2], -OUT - 3, SIZE + OUT + 3) && real(v[3], -1e4, 1e4) && real(v[4], -1.6, 1.6) && int(v[5], 0, SLOTS - 1);
const isDir = (v: unknown): v is Dir => Array.isArray(v) && v.length === 3 && v.every((x) => real(x, -1.001, 1.001)) && Math.abs(Math.hypot(...(v as Dir)) - 1) < 0.02;
const isPlace = (v: unknown): v is Place => Array.isArray(v) && v.length === 2 && ((v[0] === 'b' && int(v[1], 0, 255)) || (v[0] === 'c' && int(v[1], 0, 255)));
const ASKS: Record<Ask['k'], (m: Record<string, unknown>) => boolean> = {
  hello: () => true, ready: () => true, wake: () => true, shut: () => true, all: () => true,
  want: (m) => int(m.p, 0, WHOLE_MAX / PIECE), from: (m) => int(m.n, 0, 1e7), fell: (m) => int(m.n, 1, 13),
  use: (m) => isAt(m.at) && isDir(m.d) && (m.f === 0 || m.f === 1), dig: (m) => isAt(m.at) && isDir(m.d) && int(m.i, 0, CELLS - 1), hit: (m) => isAt(m.at) && isDir(m.d) && int(m.m, 0, 1e9), lift: (m) => isAt(m.at) && int(m.b, 0, 1e9),
  shift: (m) => isPlace(m.a) && isPlace(m.b) && int(m.n, 1, STACK), send: (m) => isPlace(m.a), throw: (m) => isAt(m.at) && isPlace(m.a) && int(m.n, 1, STACK), make: (m) => RECIPES.some((r) => r.id === m.r), pick: (m) => int(m.s, 0, SLOTS - 1) && (int(m.c, 0, LAST) || m.c === BOAT),
};

// ---- What the owner's device tells.
/** The colours of the players, by their number: the owner is 0. */
export const MANY = 4;
export interface Here { n: number; id: string }
export interface You { hp: number; food: number; safe: number; phase: 0 | 1; boat: number; bag: Bag; /** Only when the player is put somewhere. */ at?: [number, number, number]; h?: number }
export type Word =
  | { k: 'wait' } | { k: 'no'; why: 'full' | 'no' | 'out' } | { k: 'bye' } | { k: 'still' }
  | { k: 'in'; n: number; v: 1 | 2; seed: number; isle: [number, number]; mode: 'adventure' | 'free'; time: number; day: number; size: number; sum: string; told: number }
  | { k: 'who'; l: Here[]; build: boolean; chests: boolean } | { k: 'out'; u: string[] }
  | { k: 'you'; y: You } | { k: 'box'; i: number; b: Bag } | { k: 'hap'; o: Happened } | { k: 'seen'; o: Happened };
const flat = (b: Bag) => b.map((s) => (s ? (s.w ? [s.k, s.n, s.w] : [s.k, s.n]) : 0));
/** A bag, or nothing if any place in it is not as it should be. */
function bagFrom(v: unknown, most: number): Bag | undefined {
  if (!Array.isArray(v) || !v.length || v.length > most) return undefined; const out: Bag = [];
  for (const s of v) {
    if (s === 0) { out.push(null); continue; }
    if (!Array.isArray(s) || !NAMES[s[0] as number] || !int(s[1], 1, STACK)) return undefined; const last = lasts(s[0] as number);
    if (last ? !int(s[2], 1, last) || s.length !== 3 : s.length !== 2) return undefined;
    out.push(last ? { k: s[0] as number, n: s[1], w: s[2] as number } : { k: s[0] as number, n: s[1] });
  }
  return out;
}
/** The lines a guest may be shown: only our own, by their number. */
export const SAYS = ['One can only sleep at night', 'The night passes when the owner of the island goes to bed', 'This is your home now', 'This chest belongs to the owner of the island', 'Guests may only look round here just now', 'Seeds want grass or earth', 'Mushrooms want earth or grass', 'A boat wants the water of the sea', 'There is no room for a boat', 'That is enough boats for one island', 'No pebbles. Make some out of stone', 'Bare hands only break stone to dust. Make a wooden pick', 'Hot! Do not stand on embers'];
const FLAGS = ['hard', 'tap', 'hurt', 'hit', 'squeak', 'dawn', 'slept', 'king', 'out', 'heal', 'ate', 'hungry', 'door', 'shot', 'spat', 'aboard'] as const;
/** What happened, as it travels: short, and only what a guest's device shows or plays. */
function hapTo(o: Happened) {
  const says = o.says ? SAYS.indexOf(o.says) : -1;
  return { f: FLAGS.reduce((n, f, i) => n | (o[f] ? 1 << i : 0), 0), ...(o.dug ? { dug: o.dug } : {}), ...(o.put ? { put: o.put } : {}), ...(o.at ? { at: o.at } : {}), ...(o.gift ? { gift: o.gift } : {}), ...(o.got ? { got: o.got } : {}), ...(o.broke ? { broke: o.broke } : {}), ...(says >= 0 ? { s: says } : {}), ...(o.open ? { open: o.open } : {}), ...(o.open === 'chest' ? { chest: o.chest } : {}), ...(o.popped ? { pop: o.popped.slice(0, 6).map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(p.z * 10) / 10, KINDS.indexOf(p.kind)]) } : {}) };
}
function hapFrom(v: unknown): Happened | undefined {
  if (!v || typeof v !== 'object') return undefined; const m = v as Record<string, unknown>, o: Happened = {}; if (!int(m.f, 0, 2 ** FLAGS.length - 1)) return undefined;
  FLAGS.forEach((f, i) => { if ((m.f as number) & (1 << i)) o[f] = true; });
  for (const q of ['dug', 'put', 'gift', 'got', 'broke'] as const) if (m[q] !== undefined) { if (!int(m[q], 1, 99) || (!NAMES[m[q] as number] && !int(m[q], 1, LAST))) return undefined; o[q] = m[q] as number; }
  if (m.at !== undefined) { if (!Array.isArray(m.at) || m.at.length !== 3 || !m.at.every((x) => int(x, -OUT - 9, SIZE + OUT + 9))) return undefined; o.at = m.at as [number, number, number]; }
  if (m.s !== undefined) { if (!int(m.s, 0, SAYS.length - 1)) return undefined; o.says = SAYS[m.s]; }
  if (m.open !== undefined) { if (m.open !== 'chest' && m.open !== 'make') return undefined; o.open = m.open; if (m.open === 'chest') { if (!int(m.chest, 0, CELLS - 1)) return undefined; o.chest = m.chest; } }
  if (m.pop !== undefined) { if (!Array.isArray(m.pop) || m.pop.length > 6) return undefined; o.popped = []; for (const p of m.pop) { if (!Array.isArray(p) || p.length !== 4 || !real(p[0], -OUT, SIZE + OUT) || !real(p[1], -9, 99) || !real(p[2], -OUT, SIZE + OUT) || !int(p[3], 0, KINDS.length - 1)) return undefined; o.popped.push({ x: p[0], y: p[1], z: p[2], kind: KINDS[p[3]] }); } }
  return o;
}
export const pack = (m: Ask | Word): Uint8Array => enc.encode(JSON.stringify(m.k === 'you' ? { ...m, y: { ...m.y, bag: flat(m.y.bag) } } : m.k === 'box' ? { ...m, b: flat(m.b) } : m.k === 'hap' || m.k === 'seen' ? { k: m.k, o: hapTo(m.o) } : m));
function read(b: Uint8Array): Record<string, unknown> | undefined { if (b[0] !== 123) return undefined; try { const m = JSON.parse(dec.decode(b)); return m && typeof m === 'object' && typeof m.k === 'string' ? m : undefined; } catch { return undefined; } }
export function askFrom(b: Uint8Array): Ask | undefined { const m = read(b); return m && Object.hasOwn(ASKS, m.k as string) && ASKS[m.k as Ask['k']](m) ? (m as unknown as Ask) : undefined; }
export function wordFrom(b: Uint8Array): Word | undefined {
  const m = read(b); if (!m) return undefined;
  switch (m.k) {
    case 'wait': case 'bye': case 'still': return { k: m.k };
    case 'no': return m.why === 'full' || m.why === 'no' || m.why === 'out' ? { k: 'no', why: m.why } : undefined;
    case 'in': return int(m.n, 1, MANY - 1) && (m.v === 1 || m.v === 2) && int(m.seed, 0, 2 ** 31) && Array.isArray(m.isle) && m.isle.length === 2 && m.isle.every((x) => int(x, -CHART, CHART)) && (m.mode === 'adventure' || m.mode === 'free') && real(m.time, 0, 1) && int(m.day, 1, 1e7) && int(m.size, 0, WHOLE_MAX) && typeof m.sum === 'string' && /^[0-9a-f]{64}$/.test(m.sum) && int(m.told, 0, 1e7) ? (m as unknown as Word) : undefined;
    case 'who': {
      if (!Array.isArray(m.l) || !m.l.length || m.l.length > MANY || typeof m.build !== 'boolean' || typeof m.chests !== 'boolean') return undefined; const l = m.l as Here[];
      return l.every((h) => h && int(h.n, 0, MANY - 1) && typeof h.id === 'string' && IDENT.test(h.id)) && new Set(l.map((h) => h.n)).size === l.length && new Set(l.map((h) => h.id)).size === l.length ? { k: 'who', l: l.map(({ n, id }) => ({ n, id })), build: m.build, chests: m.chests } : undefined;
    }
    case 'out': return Array.isArray(m.u) && m.u.length <= 20 && m.u.every((x) => typeof x === 'string' && USER.test(x)) ? { k: 'out', u: m.u as string[] } : undefined;
    case 'you': {
      const y = m.y as Record<string, unknown> | undefined, bag = bagFrom(y?.bag, BAG * 2); if (!y || !bag || bag.length < SLOTS) return undefined;
      if (!int(y.hp, 0, 16) || !real(y.food, 0, 16) || !real(y.safe, 0, 5) || (y.phase !== 0 && y.phase !== 1) || !int(y.boat, 0, 1e9)) return undefined;
      if (y.at !== undefined && !(Array.isArray(y.at) && y.at.length === 3 && real(y.at[0], -OUT - 2, SIZE + OUT + 2) && real(y.at[1], 0, HIGH + 20) && real(y.at[2], -OUT - 2, SIZE + OUT + 2) && real(y.h, -1e4, 1e4))) return undefined;
      return { k: 'you', y: { hp: y.hp, food: y.food, safe: y.safe, phase: y.phase, boat: y.boat, bag, ...(y.at ? { at: y.at as [number, number, number], h: y.h as number } : {}) } };
    }
    case 'box': { const b = bagFrom(m.b, BOX * 4); return b && int(m.i, 0, CELLS - 1) ? { k: 'box', i: m.i, b } : undefined; }
    case 'hap': case 'seen': { const o = hapFrom(m.o); return o && { k: m.k, o }; }
  }
  return undefined;
}

// ---- Packets of numbers. Places are written in 64ths of a cube.
export const POSE = 1, STATE = 2, LIES = 3, CUT = 4, CUBES = 5;
const F = 64, turn = (h: number) => Math.round(((h / (2 * Math.PI)) % 1 + 1) % 1 * 256) & 255, unturn = (b: number) => b / 256 * 2 * Math.PI;
class Out { b = new Uint8Array(MOST); v = new DataView(this.b.buffer); n = 0; u8(x: number) { this.b[this.n++] = x; } u16(x: number) { this.v.setUint16(this.n, x); this.n += 2; } i16(x: number) { this.v.setInt16(this.n, Math.max(-32768, Math.min(32767, Math.round(x)))); this.n += 2; } u32(x: number) { this.v.setUint32(this.n, x); this.n += 4; } f32(x: number) { this.v.setFloat32(this.n, x); this.n += 4; } place(x: number, y: number, z: number) { this.i16(x * F); this.i16(y * F); this.i16(z * F); } done() { return this.b.slice(0, this.n); } }
class In { v: DataView; n = 0; constructor(readonly b: Uint8Array) { this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); } u8() { return this.v.getUint8(this.n++); } u16() { this.n += 2; return this.v.getUint16(this.n - 2); } i16() { this.n += 2; return this.v.getInt16(this.n - 2); } u32() { this.n += 4; return this.v.getUint32(this.n - 4); } f32() { this.n += 4; return this.v.getFloat32(this.n - 4); } place(): [number, number, number] { return [this.i16() / F, this.i16() / F, this.i16() / F]; } end() { return this.n === this.b.length; } }
const spot = ([x, y, z]: number[]) => x >= -OUT - 3 && x <= SIZE + OUT + 3 && z >= -OUT - 3 && z <= SIZE + OUT + 3 && y >= -8 && y <= HIGH + 48;

export function packPose(p: Pose): Uint8Array { const o = new Out(); o.u8(POSE); for (const v of [p.x, p.y, p.z, p.yaw, p.pitch, p.h]) o.f32(v); o.u8((p.fly ? 1 : 0) | (p.ground ? 2 : 0) | (p.boat ? 4 : 0)); o.u8(p.slot); return o.done(); }
export function poseFrom(b: Uint8Array): Pose | undefined {
  if (b.length !== 27 || b[0] !== POSE) return undefined; const i = new In(b); i.u8(); const [x, y, z, yaw, pitch, h] = [0, 0, 0, 0, 0, 0].map(() => i.f32()), f = i.u8(), slot = i.u8();
  return [x, y, z, yaw, pitch, h].every(Number.isFinite) && spot([x, y, z]) && Math.abs(yaw) <= 1e4 && Math.abs(h) <= 1e4 && Math.abs(pitch) <= 1.6 && f < 8 && slot < SLOTS ? { x, y, z, yaw, pitch, h, fly: !!(f & 1), ground: !!(f & 2), boat: !!(f & 4), slot } : undefined;
}
/** Somebody on the island, as the others see them. */
export interface Seen { n: number; x: number; y: number; z: number; yaw: number; pitch: number; fly: boolean; boat: boolean; out: boolean; hurt: boolean; digs: boolean; hold: number }
export interface SeenMob { id: number; kind: Kind; x: number; y: number; z: number; h: number; walk: boolean; awake: boolean; gift: boolean; hurt: boolean; ground: boolean; hp: number }
/** The state of the island, many times a second: it may get lost. `told`: how many changes of cubes there were until now. */
export interface State { time: number; day: number; told: number; folk: Seen[]; mobs: SeenMob[]; boats: { id: number; x: number; z: number; h: number }[]; shots: { x: number; y: number; z: number; mine: boolean }[] }
const MOB_MAX = 58, BOAT_MAX = 12, SHOT_MAX = 10;
export function packState(s: State): Uint8Array {
  const o = new Out(); o.u8(STATE); o.f32(s.time); o.u32(s.day); o.u32(s.told);
  o.u8(s.folk.length); for (const p of s.folk) { o.u8(p.n); o.place(p.x, p.y, p.z); o.u8(turn(p.yaw)); o.u8(Math.round((p.pitch + 1.6) * 79)); o.u8([p.fly, p.boat, p.out, p.hurt, p.digs].reduce((n, f, i) => n | (f ? 1 << i : 0), 0)); o.u8(p.hold); }
  const mobs = s.mobs.slice(0, MOB_MAX), boats = s.boats.slice(0, BOAT_MAX), shots = s.shots.slice(0, SHOT_MAX);
  o.u8(boats.length); for (const b of boats) { o.u32(b.id); o.i16(b.x * F); o.i16(b.z * F); o.u8(turn(b.h)); }
  o.u8(shots.length); for (const q of shots) { o.place(q.x, q.y, q.z); o.u8(q.mine ? 1 : 0); }
  o.u8(mobs.length); for (const m of mobs) { o.u32(m.id); o.u8(KINDS.indexOf(m.kind)); o.place(m.x, m.y, m.z); o.u8(turn(m.h)); o.u8([m.walk, m.awake, m.gift, m.hurt, m.ground].reduce((n, f, i) => n | (f ? 1 << i : 0), 0)); o.u8(Math.max(0, Math.min(255, Math.ceil(m.hp)))); }
  return o.done();
}
export function stateFrom(b: Uint8Array): State | undefined {
  if (b[0] !== STATE || b.length > MOST) return undefined;
  try {
    const i = new In(b); i.u8(); const s: State = { time: i.f32(), day: i.u32(), told: i.u32(), folk: [], mobs: [], boats: [], shots: [] }; if (!real(s.time, 0, 1) || s.day < 1 || s.day > 1e7 || s.told > 1e7) return undefined;
    const bits = (n: number, f: number) => { if (f >= 1 << n) throw new Error('flags'); return Array.from({ length: n }, (_, q) => !!(f & (1 << q))); }, there = () => { const p = i.place(); if (!spot(p)) throw new Error('place'); return p; };
    let n = i.u8(); if (n > MANY) return undefined; while (n--) { const who = i.u8(), [x, y, z] = there(), yaw = unturn(i.u8()), pitch = i.u8() / 79 - 1.6, [fly, boat, out, hurt, digs] = bits(5, i.u8()), hold = i.u8(); if (who >= MANY || s.folk.some((p) => p.n === who) || (hold && !NAMES[hold])) return undefined; s.folk.push({ n: who, x, y, z, yaw, pitch, fly, boat, out, hurt, digs, hold }); }
    n = i.u8(); if (n > BOAT_MAX) return undefined; while (n--) { const id = i.u32(), x = i.i16() / F, z = i.i16() / F, h = unturn(i.u8()); if (!spot([x, 0, z])) return undefined; s.boats.push({ id, x, z, h }); }
    n = i.u8(); if (n > SHOT_MAX) return undefined; while (n--) { const x = i.i16() / F, y = i.i16() / F, z = i.i16() / F, mine = i.u8(); if (mine > 1) return undefined; s.shots.push({ x, y, z, mine: !!mine }); }
    n = i.u8(); if (n > MOB_MAX) return undefined; while (n--) { const id = i.u32(), kind = KINDS[i.u8()], [x, y, z] = there(), h = unturn(i.u8()), [walk, awake, gift, hurt, ground] = bits(5, i.u8()), hp = i.u8(); if (!kind) return undefined; s.mobs.push({ id, kind, x, y, z, h, walk, awake, gift, hurt, ground, hp }); }
    return i.end() ? s : undefined;
  } catch { return undefined; }
}
/** What lies on the ground. */
export interface Lying { id: number; k: number; n: number; x: number; y: number; z: number }
export function packLies(l: Lying[]): Uint8Array { const o = new Out(); o.u8(LIES); l = l.slice(-LYING); o.u8(l.length); for (const d of l) { o.u32(d.id); o.u8(d.k); o.u8(Math.min(255, d.n)); o.place(d.x, d.y, d.z); } return o.done(); }
export function liesFrom(b: Uint8Array): Lying[] | undefined {
  if (b[0] !== LIES || b.length < 2 || b[1] > LYING || b.length !== 2 + b[1] * 12) return undefined; const i = new In(b), l: Lying[] = []; i.n = 2;
  for (let n = b[1]; n > 0; n--) { const id = i.u32(), k = i.u8(), many = i.u8(), [x, y, z] = i.place(); if (!NAMES[k] || !many || !spot([x, y, z])) return undefined; l.push({ id, k, n: many, x, y, z }); }
  return l;
}
/** Changes of cubes, `from` the so-many-th on, each as place * 256 + kind. */
export const PER_PACK = 250;
export function packCubes(from: number, l: number[]): Uint8Array { const o = new Out(); o.u8(CUBES); o.u32(from); for (const v of l) o.u32(v); return o.done(); }
export function cubesFrom(b: Uint8Array): { from: number; l: number[] } | undefined {
  if (b[0] !== CUBES || b.length < 9 || (b.length - 5) % 4 || (b.length - 5) / 4 > PER_PACK) return undefined; const i = new In(b); i.u8(); const from = i.u32(), l: number[] = []; if (from > 1e7) return undefined;
  while (!i.end()) { const v = i.u32(); if (Math.floor(v / 256) >= CELLS || v % 256 > LAST) return undefined; l.push(v); } return { from, l };
}
/** One piece of the island. */
export function packCut(p: number, d: Uint8Array): Uint8Array { const o = new Out(); o.u8(CUT); o.u16(p); o.b.set(d, 3); o.n += d.length; return o.done(); }
export const cutFrom = (b: Uint8Array): { p: number; d: Uint8Array } | undefined => (b[0] === CUT && b.length > 3 && b.length <= 3 + PIECE ? { p: b[1] * 256 + b[2], d: b.slice(3) } : undefined);

/** Everything that was changed on the island, in few bytes: for each cube how far it is from the last one, and its kind. */
export function wholeOf(edits: Map<number, number>): Uint8Array {
  const l = [...edits].sort((a, b) => a[0] - b[0]), b = new Uint8Array(l.length * 5); let n = 0, last = -1;
  for (const [i, k] of l) { let d = i - last - 1; last = i; while (d > 127) { b[n++] = 128 | (d & 127); d >>>= 7; } b[n++] = d; b[n++] = k; }
  return b.slice(0, n);
}
export function wholeFrom(b: Uint8Array): Map<number, number> | undefined {
  const out = new Map<number, number>(); let n = 0, last = -1;
  while (n < b.length) { let d = 0, s = 0, q: number; do { if (n >= b.length || s > 21) return undefined; q = b[n++]; d += (q & 127) * 2 ** s; s += 7; } while (q & 128); if (n >= b.length) return undefined; const k = b[n++]; last += d + 1; if (last >= CELLS || k > LAST) return undefined; out.set(last, k); }
  return out;
}

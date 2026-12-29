// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { CARS, isTrack, type TrackId } from './buggies';
import { LAST } from './volley';

/**
 * A race between people (Buggies, up to four, each on their own device). The card is an ordinary encrypted
 * message in a chat with one person or a group; it carries only the race's id and the track. Who joins meets in
 * a room of the call server, where every packet is encrypted by the app itself (lib/raceLink.ts). This file is
 * the part without a network: what a card and a result may hold, and how the small packets are written and read.
 * Everything that arrives is checked here, number by number, before the game sees it.
 */
export interface RaceRow {
  /** The user who drove the car; empty for a car of the computer. */
  u: string;
  /** Which of the four cars (its colour). */
  c: number;
  /** The race time in hundredths of a second; 0 for a car that did not finish. */
  t: number;
  /** At a table: this player left before the end. */
  x?: 1;
}
/** A battle of Ahoy (lib/games/ahoyNet.ts) travels on the same kind of card: it is the track that is a sea. An app that does not know it shows the message's text. */
export const SEA = 'ahoy';
/** And so does a match of Bomber (lib/games/bomberNet.ts). */
export const MAZE = 'bomber';
/** A volleyball match (lib/games/volleyNet.ts) does too: two people, and `t` in its result is the points of each. */
export const BEACH = 'volley';
/** A table of Preferans for exactly three (lib/games/preferansTable.ts), by the size of the pools. `t` in its result is what each has won or lost, in whists. */
export const TABLES = ['preferans-6', 'preferans-10', 'preferans-20'] as const;
export type TableTrack = (typeof TABLES)[number];
export const isTable = (x: unknown): x is TableTrack => TABLES.includes(x as TableTrack);
export const poolOf = (t: TableTrack): number => Number(t.slice(10));
/** Somebody's island in Builder, open to others while its owner plays (lib/games/builderNet.ts). It has no result. */
export const ISLE = 'isle';
export type RaceTrack = TrackId | typeof SEA | typeof MAZE | typeof BEACH | typeof ISLE | TableTrack;
export const isRaceTrack = (x: unknown): x is RaceTrack => x === SEA || x === MAZE || x === BEACH || x === ISLE || isTable(x) || isTrack(x);
/** The games whose card is joined, not a board: which one a track belongs to, and the track a new one starts with. */
export type LiveGame = 'buggies' | 'ahoy' | 'bomber' | 'volley';
/** A table of Preferans is joined from the same card, but needs three: it has no invitation link and no waiting room. */
export type CardGame = LiveGame | 'preferans' | 'builder';
export const isLive = (g: unknown): g is LiveGame => g === 'buggies' || g === 'ahoy' || g === 'bomber' || g === 'volley';
export const liveGame = (t: RaceTrack): CardGame => (t === SEA ? 'ahoy' : t === MAZE ? 'bomber' : t === BEACH ? 'volley' : isTable(t) ? 'preferans' : t === ISLE ? 'builder' : 'buggies');
export const liveTrack = (g: LiveGame, track: TrackId = 'meadow'): RaceTrack => (g === 'ahoy' ? SEA : g === 'bomber' ? MAZE : g === 'volley' ? BEACH : track);
export interface Race {
  id: string; track: RaceTrack; res?: RaceRow[]; by?: string;
  /** At a table: the keys the devices ("user:device") have announced for this match, each in a message of its own (see lib/preferansSession.ts). */
  seats?: Record<string, string>;
  /** An island: the one device ("user:device") on which it is played. */
  host?: string;
}
/** A card can be joined this long after it was sent. */
export const RACE_OPEN_MS = 30 * 60_000;
/** A table may stand for two days: a long match can be put aside and taken up again on the same devices. */
export const TABLE_OPEN_MS = 48 * 3600_000;
export const openMs = (t: RaceTrack): number => (isTable(t) ? TABLE_OPEN_MS : RACE_OPEN_MS);
export const T_MAX = 360_000;

export const newRaceId = (): string => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
export function raceFrom(x: unknown): Race | undefined {
  const r = x as { id?: unknown; track?: unknown; host?: unknown } | undefined;
  if (!r || typeof r.id !== 'string' || !/^[0-9a-f]{16}$/.test(r.id) || !isRaceTrack(r.track)) return undefined;
  if (r.track !== ISLE) return { id: r.id, track: r.track };
  return typeof r.host === 'string' && /^[\w-]{1,60}:[\w-]{1,60}$/.test(r.host) ? { id: r.id, track: r.track, host: r.host } : undefined;
}
/**
 * The result of a race as it came over the chat: the cars from first to last. Taken only when it is whole: every
 * car once, drivers who are members of the chat and each of them once, the sender among the drivers, times in
 * range, and nobody who finished listed behind somebody who did not.
 */
export function rowsFrom(x: unknown, members: string[], sender: string): RaceRow[] | undefined {
  if (!Array.isArray(x) || x.length !== CARS) return undefined;
  const rows: RaceRow[] = [], cars = new Set<number>(), users = new Set<string>();
  let open = false;
  for (const r of x as { u?: unknown; c?: unknown; t?: unknown }[]) {
    if (!r || typeof r.u !== 'string' || typeof r.c !== 'number' || typeof r.t !== 'number') return undefined;
    if (!Number.isInteger(r.c) || r.c < 0 || r.c >= CARS || cars.has(r.c)) return undefined;
    if (!Number.isInteger(r.t) || r.t < 0 || r.t > T_MAX) return undefined;
    if (r.u && (!members.includes(r.u) || users.has(r.u))) return undefined;
    if (r.t === 0) open = true; else if (open) return undefined;
    cars.add(r.c); if (r.u) users.add(r.u);
    rows.push({ u: r.u, c: r.c, t: r.t });
  }
  for (let i = 1; i < rows.length; i++) if (rows[i].t && rows[i].t < rows[i - 1].t) return undefined;
  return users.has(sender) ? rows : undefined;
}

/** The result of a volleyball match: the winner first, both of them members of the chat, the sender one of them, and the points. */
export function matchRowsFrom(x: unknown, members: string[], sender: string): RaceRow[] | undefined {
  if (!Array.isArray(x) || x.length !== 2) return undefined;
  const [a, b] = x as { u?: unknown; c?: unknown; t?: unknown }[], ok = (r: typeof a) => !!r && typeof r.u === 'string' && members.includes(r.u) && (r.c === 0 || r.c === 1) && Number.isInteger(r.t) && (r.t as number) >= 0 && (r.t as number) <= LAST;
  if (!ok(a) || !ok(b) || a.u === b.u || a.c === b.c || (a.u !== sender && b.u !== sender)) return undefined;
  return [a, b].map((r) => ({ u: r.u as string, c: r.c as number, t: r.t as number }));
}

/** The result of a table: three members of the chat, the sender one of them, from the most to the least; what one wins the others lose. */
export function tableRowsFrom(x: unknown, members: string[], sender: string): RaceRow[] | undefined {
  if (!Array.isArray(x) || x.length !== 3) return undefined;
  const rows: RaceRow[] = [];
  for (const r of x as { u?: unknown; c?: unknown; t?: unknown; x?: unknown }[]) {
    if (!r || typeof r.u !== 'string' || !members.includes(r.u) || rows.some((o) => o.u === r.u || o.c === r.c)) return undefined;
    if (r.c !== 0 && r.c !== 1 && r.c !== 2) return undefined;
    if (!Number.isInteger(r.t) || Math.abs(r.t as number) > 100_000) return undefined;
    rows.push({ u: r.u, c: r.c, t: r.t as number, ...(r.x === 1 ? { x: 1 as const } : {}) });
  }
  if (rows[0].t < rows[1].t || rows[1].t < rows[2].t || rows.reduce((n, r) => n + r.t, 0) !== 0) return undefined;
  return rows.some((r) => r.u === sender) ? rows : undefined;
}
/** Which of the checks above belongs to a card. */
export const raceResultFrom = (t: RaceTrack): typeof rowsFrom => (t === ISLE ? () => undefined : t === BEACH ? matchRowsFrom : isTable(t) ? tableRowsFrom : rowsFrom);

/** What a device tells about a car it drives, about fifteen times a second. */
export interface CarState { i: number; x: number; y: number; h: number; vx: number; vy: number; steer: number; gas: number; prog: number; done: number }
const PER = 1 + 9 * 4;
export const MAX_PACKET = 512;
/** At a table the pieces of a shuffled deck are longer, and so are those of an island. */
export const MAX_PIECE = 1100;
export function packState(cars: CarState[]): Uint8Array {
  const b = new Uint8Array(1 + cars.length * PER), v = new DataView(b.buffer);
  b[0] = cars.length;
  cars.forEach((c, n) => { const o = 1 + n * PER; b[o] = c.i; [c.x, c.y, c.h, c.vx, c.vy, c.steer, c.gas, c.prog, c.done].forEach((f, q) => v.setFloat32(o + 1 + q * 4, f)); });
  return b;
}
const within = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
export function unpackState(b: Uint8Array): CarState[] | undefined {
  if (b.length < 1 || b[0] < 1 || b[0] > CARS || b.length !== 1 + b[0] * PER) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out: CarState[] = [], seen = new Set<number>();
  for (let n = 0; n < b[0]; n++) {
    const o = 1 + n * PER, f = (q: number) => v.getFloat32(o + 1 + q * 4);
    const c: CarState = { i: b[o], x: f(0), y: f(1), h: f(2), vx: f(3), vy: f(4), steer: f(5), gas: f(6), prog: f(7), done: f(8) };
    if (c.i >= CARS || seen.has(c.i)) return undefined;
    if (!within(c.x, -500, 6000) || !within(c.y, -500, 6000) || !within(c.h, -7, 7) || !within(c.vx, -900, 900) || !within(c.vy, -900, 900)) return undefined;
    if (!within(c.steer, -1, 1) || !within(c.gas, -1, 1) || !within(c.prog, -40, 4000) || !(c.done === -1 || within(c.done, 5, T_MAX / 100))) return undefined;
    seen.add(c.i); out.push(c);
  }
  return out;
}

/** The start, sent once by whoever starts the race: who drives which car ("" is the computer) and how they stand behind the line. */
export interface StartMsg { k: 'start'; slots: string[]; grid: number[] }
const enc = new TextEncoder(), dec = new TextDecoder();
/** Said by every device when it comes and when somebody else comes: since when it has been waiting (its own clock). The earliest is first at the line. */
export interface HelloMsg { k: 'hello'; at: number }
export const packMsg = (m: StartMsg | HelloMsg): Uint8Array => enc.encode(JSON.stringify(m));
export function unpackMsg(b: Uint8Array): StartMsg | HelloMsg | undefined {
  let m: { k?: unknown; slots?: unknown; grid?: unknown; at?: unknown };
  try { m = JSON.parse(dec.decode(b)); } catch { return undefined; }
  if (m && m.k === 'hello') return typeof m.at === 'number' && Number.isFinite(m.at) && m.at > 1.6e12 && m.at < 1e13 ? { k: 'hello', at: m.at } : undefined;
  if (!m || m.k !== 'start' || !Array.isArray(m.slots) || !Array.isArray(m.grid) || m.slots.length !== CARS || m.grid.length !== CARS) return undefined;
  const slots = m.slots as unknown[], grid = m.grid as unknown[];
  if (!slots.every((s) => typeof s === 'string' && s.length <= 120)) return undefined;
  const named = slots.filter((s) => s !== '');
  if (!named.length || new Set(named).size !== named.length) return undefined;
  if (!grid.every((g) => Number.isInteger(g) && (g as number) >= 0 && (g as number) < CARS) || new Set(grid).size !== CARS) return undefined;
  return { k: 'start', slots: slots as string[], grid: grid as number[] };
}

/**
 * The room of a game: what the people who are in one game together say to each other while it lasts. A line of
 * chat, or the word that somebody went on voice (or off it). Nothing of it is kept: it lives in the open game
 * windows and is gone when they close.
 */
export interface SayMsg { k: 'say'; text: string }
export interface VoiceMsg { k: 'voice'; on: boolean }
export type RoomMsg = SayMsg | VoiceMsg;
export const SAY_MAX = 160;
/** A line as it may be shown: no control characters, no line breaks, not empty, not longer than SAY_MAX. */
export function sayText(x: unknown): string | undefined {
  if (typeof x !== 'string' || x.length > SAY_MAX * 4) return undefined;
  // eslint-disable-next-line no-control-regex
  const t = [...x.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, SAY_MAX).join('');
  return t || undefined;
}
export const packRoom = (m: RoomMsg): Uint8Array => enc.encode(JSON.stringify(m));
export function unpackRoom(b: Uint8Array): RoomMsg | undefined {
  let m: { k?: unknown; text?: unknown; on?: unknown };
  try { m = JSON.parse(dec.decode(b)); } catch { return undefined; }
  if (!m || typeof m !== 'object') return undefined;
  if (m.k === 'voice') return typeof m.on === 'boolean' ? { k: 'voice', on: m.on } : undefined;
  if (m.k !== 'say') return undefined;
  const text = sayText(m.text);
  return text ? { k: 'say', text } : undefined;
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { CELLS, CLOSE_S, CLOSE_STEP, H, MAX_BOMBS, MAX_REACH, MAX_ROUNDS, MAX_SHOES, MINERS, ROCK, SHIELD, W, WINS, type Game, type Miner } from './bomber';

/**
 * A match of Bomber between people, the part without a network: how the small packets between the devices are
 * written and read. Everything that arrives is checked here, number by number, before the game sees it.
 *
 * State (about fifteen times a second, may get lost): the miners this device works out, and, from the device that
 * keeps the match, the round with its seed, the time, the wins and the field. Words (arrive for sure): a charge laid,
 * a find taken, a miner knocked out, a round decided, the next round.
 */
export interface MinerState { i: number; x: number; y: number; dir: 0 | 1 | 2 | 3; moving: boolean; alive: boolean; shield: boolean; bombs: number; reach: number; shoes: number; safe: number }
export interface World { round: number; seed: number; t: number; total: number; won: boolean; wins: number[]; cells: Uint8Array }
export interface State { miners: MinerState[]; world?: World }
export interface BombMsg { k: 'bomb'; n: number; by: number; x: number; y: number; r: number; t: number }
export interface GotMsg { k: 'got'; n: number; i: number; x: number; y: number }
export interface OutMsg { k: 'out'; n: number; i: number; by: number }
/** Round `n` has a winner (or none, -1), after `total` seconds of the match. */
export interface WonMsg { k: 'won'; n: number; w: number; total: number }
export interface RoundMsg { k: 'round'; n: number; seed: number }
export type BomberMsg = BombMsg | GotMsg | OutMsg | WonMsg | RoundMsg;

/** The longest round and match, in seconds, with room for clocks that differ. */
export const T_LIMIT = CLOSE_S + (W - 2) * (H - 2) * CLOSE_STEP + 10, TOTAL_LIMIT = T_LIMIT * MAX_ROUNDS;
const PER = 14, HALF = (CELLS + 1) >> 1, WORLD = 1 + 4 + 4 + 4 + 1 + MINERS + HALF;
const within = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const whole = (v: unknown, a: number, b: number): v is number => Number.isInteger(v) && within(v, a, b);

export const minerState = (m: Miner, i: number): MinerState => ({ i, x: m.x, y: m.y, dir: m.dir, moving: m.moving, alive: m.alive, shield: m.shield, bombs: m.bombs, reach: m.reach, shoes: m.shoes, safe: m.safe });
export function packMatch(miners: MinerState[], g?: Game): Uint8Array {
  const b = new Uint8Array(2 + miners.length * PER + (g ? WORLD : 0)), v = new DataView(b.buffer);
  b[0] = miners.length; b[1] = g ? 1 : 0;
  let o = 2;
  for (const m of miners) {
    b[o] = m.i; b[o + 1] = m.dir | (m.moving ? 4 : 0) | (m.alive ? 8 : 0) | (m.shield ? 16 : 0);
    v.setFloat32(o + 2, m.x); v.setFloat32(o + 6, m.y); b[o + 10] = m.bombs; b[o + 11] = m.reach; b[o + 12] = m.shoes; b[o + 13] = Math.min(255, Math.round(m.safe * 50));
    o += PER;
  }
  if (g) {
    b[o] = g.round; v.setUint32(o + 1, g.seed); v.setFloat32(o + 5, g.t); v.setFloat32(o + 9, g.total); b[o + 13] = g.phase === 'won' ? 1 : 0; o += 14;
    for (const w of g.wins) b[o++] = w;
    for (let n = 0; n < CELLS; n += 2) b[o++] = g.cells[n] | ((g.cells[n + 1] ?? 0) << 4);
  }
  return b;
}
export function unpackMatch(b: Uint8Array): State | undefined {
  if (b.length < 2 || b[0] > MINERS || b[1] > 1 || b[0] + b[1] < 1 || b.length !== 2 + b[0] * PER + (b[1] ? WORLD : 0)) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), miners: MinerState[] = [], seen = new Set<number>();
  let o = 2;
  for (let n = 0; n < b[0]; n++, o += PER) {
    const f = b[o + 1], m: MinerState = { i: b[o], x: v.getFloat32(o + 2), y: v.getFloat32(o + 6), dir: (f & 3) as 0, moving: !!(f & 4), alive: !!(f & 8), shield: !!(f & 16), bombs: b[o + 10], reach: b[o + 11], shoes: b[o + 12], safe: b[o + 13] / 50 };
    if (m.i >= MINERS || seen.has(m.i) || f > 31 || !within(m.x, 1, W - 2) || !within(m.y, 1, H - 2) || !whole(m.bombs, 1, MAX_BOMBS) || !whole(m.reach, 1, MAX_REACH) || m.shoes > MAX_SHOES || m.safe > 2) return undefined;
    seen.add(m.i); miners.push(m);
  }
  if (!b[1]) return { miners };
  const world: World = { round: b[o], seed: v.getUint32(o + 1), t: v.getFloat32(o + 5), total: v.getFloat32(o + 9), won: b[o + 13] === 1, wins: [], cells: new Uint8Array(CELLS) };
  if (!whole(world.round, 1, MAX_ROUNDS) || !within(world.t, -10, T_LIMIT) || !within(world.total, 0, TOTAL_LIMIT) || b[o + 13] > 1) return undefined;
  o += 14;
  for (let n = 0; n < MINERS; n++) { const w = b[o++]; if (w > WINS) return undefined; world.wins.push(w); }
  for (let n = 0; n < CELLS; n += 2) { const q = b[o++]; if ((q & 15) > SHIELD || q >> 4 > SHIELD) return undefined; world.cells[n] = q & 15; if (n + 1 < CELLS) world.cells[n + 1] = q >> 4; }
  // The outer wall never opens: a field with a hole in it would let the miners walk out.
  for (let n = 0; n < CELLS; n++) { const x = n % W, y = Math.floor(n / W); if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && world.cells[n] !== ROCK) return undefined; }
  return { miners, world };
}
const enc = new TextEncoder(), dec = new TextDecoder();
export const packWord = (m: BomberMsg): Uint8Array => enc.encode(JSON.stringify(m));
export function unpackWord(b: Uint8Array): BomberMsg | undefined {
  let m: Record<string, unknown>;
  try { m = JSON.parse(dec.decode(b)); } catch { return undefined; }
  if (!m || typeof m !== 'object' || !whole(m.n, 1, MAX_ROUNDS)) return undefined;
  const n = m.n, who = (v: unknown, a = 0): v is number => whole(v, a, MINERS - 1), spot = whole(m.x, 1, W - 2) && whole(m.y, 1, H - 2);
  if (m.k === 'bomb') return who(m.by) && spot && whole(m.r, 1, MAX_REACH) && within(m.t, 0, T_LIMIT) ? { k: 'bomb', n, by: m.by, x: m.x as number, y: m.y as number, r: m.r, t: m.t } : undefined;
  if (m.k === 'got') return who(m.i) && spot ? { k: 'got', n, i: m.i, x: m.x as number, y: m.y as number } : undefined;
  if (m.k === 'out') return who(m.i) && who(m.by, -1) ? { k: 'out', n, i: m.i, by: m.by } : undefined;
  if (m.k === 'won') return who(m.w, -1) && within(m.total, 0, TOTAL_LIMIT) ? { k: 'won', n, w: m.w, total: m.total } : undefined;
  if (m.k === 'round') return whole(m.seed, 0, 0xffffffff) ? { k: 'round', n, seed: m.seed } : undefined;
  return undefined;
}

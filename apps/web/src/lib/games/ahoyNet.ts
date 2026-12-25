// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { GUN_RANGE, ISLE, SEA, SHIPS, gunAt, newPorts, type Game, type Port, type Ship } from './ahoy';

/**
 * A battle of Ahoy between people, the part without a network: how the small packets between the devices are
 * written and read. Everything that arrives is checked here, number by number, before the game sees it.
 *
 * State (about fifteen times a second, may get lost): the ships this device works out, and, from the device that
 * keeps the battle, the harbours and the time. Words (arrive for sure): a shot, a ship that went down, the end.
 */
export interface ShipState { i: number; x: number; y: number; h: number; v: number; turn: number; charge: number; back: number; safe: number; hp: number; alive: boolean; out: boolean; holding: boolean; spare: boolean }
export interface PortState { owner: number; taker: number; prog: number }
export interface State { ships: ShipState[]; world?: { t: number; ports: PortState[] } }
export interface ShotMsg { k: 'shot'; by: number; x: number; y: number; h: number; c: number }
export interface SunkMsg { k: 'sunk'; i: number; by: number }
export interface EndMsg { k: 'end'; winner: number; t: number }
/** The cannon of harbour `n` fires at a place on the water. */
export interface GunMsg { k: 'gun'; n: number; x: number; y: number }
export type BattleMsg = GunMsg | ShotMsg | SunkMsg | EndMsg;

/** The longest battle, in seconds, with room for clocks that differ. */
export const T_LIMIT = 600;
const PER = 2 + 8 * 4, WORLD = 4 + SHIPS * 6;
const CANNONS = newPorts().map(gunAt);
const within = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const place = (v: unknown, a = 0): v is number => Number.isInteger(v) && within(v, a, SHIPS - 1);

export const shipState = (s: Ship, i: number): ShipState => ({ i, x: s.x, y: s.y, h: s.h, v: s.v, turn: s.turn, charge: s.charge, back: Math.max(0, s.back), safe: s.safe, hp: s.hp, alive: s.alive, out: s.out, holding: s.holding, spare: s.spare });
export function packBattle(ships: ShipState[], world?: { t: number; ports: Port[] }): Uint8Array {
  const b = new Uint8Array(2 + ships.length * PER + (world ? WORLD : 0)), v = new DataView(b.buffer);
  b[0] = ships.length; b[1] = world ? 1 : 0;
  let o = 2;
  for (const s of ships) {
    b[o] = s.i; b[o + 1] = s.hp | (s.alive ? 4 : 0) | (s.out ? 8 : 0) | (s.holding ? 16 : 0) | (s.spare ? 32 : 0);
    [s.x, s.y, s.h, s.v, s.turn, s.charge, s.back, s.safe].forEach((f, q) => v.setFloat32(o + 2 + q * 4, f));
    o += PER;
  }
  if (world) { v.setFloat32(o, world.t); o += 4; for (const p of world.ports) { b[o] = p.owner; b[o + 1] = p.taker + 1; v.setFloat32(o + 2, p.prog); o += 6; } }
  return b;
}
export function unpackBattle(b: Uint8Array): State | undefined {
  if (b.length < 2 || b[0] < 1 || b[0] > SHIPS || b[1] > 1 || b.length !== 2 + b[0] * PER + (b[1] ? WORLD : 0)) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), ships: ShipState[] = [], seen = new Set<number>();
  let o = 2;
  for (let n = 0; n < b[0]; n++, o += PER) {
    const f = (q: number) => v.getFloat32(o + 2 + q * 4), m = b[o + 1];
    const s: ShipState = { i: b[o], x: f(0), y: f(1), h: f(2), v: f(3), turn: f(4), charge: f(5), back: f(6), safe: f(7), hp: m & 3, alive: !!(m & 4), out: !!(m & 8), holding: !!(m & 16), spare: !!(m & 32) };
    if (s.i >= SHIPS || seen.has(s.i) || m > 63 || (s.alive && (s.out || s.hp < 1)) || (!s.alive && s.hp > 0)) return undefined;
    if (!within(s.x, -SEA - 5, SEA + 5) || !within(s.y, -SEA - 5, SEA + 5) || !within(s.h, -7, 7) || !within(s.v, -5, 80) || !within(s.turn, -1.01, 1.01) || !within(s.charge, 0, 1) || !within(s.back, 0, 20) || !within(s.safe, 0, 20)) return undefined;
    seen.add(s.i); ships.push(s);
  }
  if (!b[1]) return { ships };
  const t = v.getFloat32(o), ports: PortState[] = []; o += 4;
  if (!within(t, 0, T_LIMIT)) return undefined;
  for (let n = 0; n < SHIPS; n++, o += 6) { const p = { owner: b[o], taker: b[o + 1] - 1, prog: v.getFloat32(o + 2) }; if (p.owner >= SHIPS || p.taker >= SHIPS || !within(p.prog, 0, 1)) return undefined; ports.push(p); }
  return { ships, world: { t, ports } };
}
const enc = new TextEncoder(), dec = new TextDecoder();
export const packWord = (m: BattleMsg): Uint8Array => enc.encode(JSON.stringify(m));
export function unpackWord(b: Uint8Array): BattleMsg | undefined {
  let m: Record<string, unknown>;
  try { m = JSON.parse(dec.decode(b)); } catch { return undefined; }
  if (!m || typeof m !== 'object') return undefined;
  if (m.k === 'shot') return place(m.by) && within(m.x, -SEA - ISLE, SEA + ISLE) && within(m.y, -SEA - ISLE, SEA + ISLE) && within(m.h, -7, 7) && within(m.c, 0, 1) ? { k: 'shot', by: m.by, x: m.x, y: m.y, h: m.h, c: m.c } : undefined;
  if (m.k === 'gun') return place(m.n) && within(m.x, -SEA - ISLE, SEA + ISLE) && within(m.y, -SEA - ISLE, SEA + ISLE) && Math.hypot(m.x - CANNONS[m.n].x, m.y - CANNONS[m.n].y) < GUN_RANGE + 70 ? { k: 'gun', n: m.n, x: m.x, y: m.y } : undefined;
  if (m.k === 'sunk') return place(m.i) && place(m.by, -1) && m.i !== m.by ? { k: 'sunk', i: m.i, by: m.by } : undefined;
  if (m.k === 'end') return place(m.winner) && within(m.t, 0, T_LIMIT) ? { k: 'end', winner: m.winner, t: m.t } : undefined;
  return undefined;
}
/** From first to last: the winner, then by harbours and by ships sunk. */
export function standings(g: Game): number[] {
  const ports = (i: number) => g.ports.filter((p) => p.owner === i).length;
  return g.ships.map((_, i) => i).sort((a, b) => (b === g.winner ? 1 : 0) - (a === g.winner ? 1 : 0) || ports(b) - ports(a) || g.ships[b].sunk - g.ships[a].sunk || a - b);
}

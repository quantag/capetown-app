// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { H, MAX_ANGLE, MIN_ANGLE, MIN_POWER, R, TEAM, W, WALK, WEAPONS, gameFrom, newGame, numbers, type Game as Battle, type Kept, type WeaponId } from './salvo';

/**
 * Salvo between the two people of a chat, each at their own device (the card and the moves travel like those of
 * Chess, see lib/games/index.ts). The hill comes from the card, so both get the same one. A move is one turn:
 * where the fighter stood when it fired, the aim, the weapon, and what the shot did (where everybody ended up,
 * with how much health, and the hole). The device that fires works the shot out and says what happened; the
 * other device shows the same shot and then takes over what it was told.
 *
 * Why the outcome travels: a shot is worked out with numbers that two different devices may round differently in
 * the last digit, and a battle must not drift apart over that. So this is a game among two people who chose to
 * play each other, like the challenges: a move is checked for what no shot can do (health never grows, the dead
 * stay out, health falls only next to the hole of the shot and by no more than the weapon does, nobody walks
 * further than a turn allows, no crusher without one left), not replayed and compared.
 */
export interface NetState {
  land: number;
  /** Team, x, y, health (0: out). */
  units: [0 | 1, number, number, number][];
  craters: number[];
  /** Moves made so far. */
  n: number;
  team: 0 | 1; who: number; last: [number, number]; ammo: [number, number];
  /** 0 or 1: that team won; -1: nobody is left. */
  winner?: 0 | 1 | -1;
}
export interface NetMove { a: number; p: number; w: WeaponId; x: number; y: number; units: [number, number, number][]; crater?: [number, number] }
export const NET_MOVE_MAX = 400;
/** How much further from the hole than the blast reaches a fighter may stand and still be hurt by it: room for rounding and for a fighter that the firing device saw a step away. */
const NEAR = 14;

/** The number a battle's hill and winds are made from: both devices read it off the same card. */
export function netSeed(g: { white: string; prev?: string; t?: number }): number {
  let h = 0x811c9dc5;
  for (const ch of `${g.white}|${g.prev ?? ''}|${g.t ?? 0}`) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
const draw = (seed: number, turn: number) => numbers((seed ^ Math.imul(turn + 1, 0x9e3779b1)) >>> 0)();
/** The wind of turn `turn` (1 is the first). */
export const windFor = (seed: number, turn: number) => Math.round((draw(seed, turn - 1) * 2 - 1) * 10) / 10;
/** What the rules of lib/games/salvo.ts ask for a random number: here only the wind of the next turn. */
export const netRnd = (seed: number, g: () => Battle | null) => () => draw(seed, g()?.turn ?? 0);

const starts = new Map<number, NetState>();
export function netStart(seed: number): NetState {
  let s = starts.get(seed);
  if (!s) {
    const g = newGame('two', numbers(seed));
    s = { land: g.land, units: g.units.map((u) => [u.team, u.x, u.y, u.hp]), craters: [], n: 0, team: 0, who: g.who, last: [g.last[0], g.last[1]], ammo: [g.ammo[0], g.ammo[1]] };
    if (starts.size > 20) starts.clear();
    starts.set(seed, s);
  }
  return s;
}
const one = (v: number) => Math.round(v * 10) / 10;
/** A move as it travels: "angle power weapon x y|x,y,health;… for all six|x,y of the hole (if there is one)". */
export function netText(m: NetMove): string {
  return `${m.a.toFixed(4)} ${m.p.toFixed(4)} ${m.w} ${one(m.x)} ${one(m.y)}|${m.units.map((u) => `${one(u[0])},${one(u[1])},${u[2]}`).join(';')}|${m.crater ? `${one(m.crater[0])},${one(m.crater[1])}` : ''}`;
}
const nums = (t: string, sep: string, n: number): number[] | null => {
  const parts = t.split(sep);
  if (parts.length !== n || !parts.every((x) => /^-?\d{1,4}(\.\d{1,4})?$/.test(x))) return null;
  return parts.map(Number);
};
export function netParse(text: unknown): NetMove | null {
  if (typeof text !== 'string' || text.length > NET_MOVE_MAX) return null;
  const part = text.split('|');
  if (part.length !== 3) return null;
  const head = nums(part[0], ' ', 5), us = part[1].split(';').map((u) => nums(u, ',', 3)), hole = part[2] ? nums(part[2], ',', 2) : undefined;
  if (!head || us.length !== TEAM * 2 || us.some((u) => !u) || hole === null) return null;
  if (head[2] !== 0 && head[2] !== 1 && head[2] !== 2) return null;
  return { a: head[0], p: head[1], w: head[2], x: head[3], y: head[4], units: us as [number, number, number][], ...(hole ? { crater: [hole[0], hole[1]] as [number, number] } : {}) };
}
/** The battle after this move, or null when no turn of this battle can look like that. */
export function netApply(s: NetState, m: NetMove): NetState | null {
  if (s.winner !== undefined) return null;
  const me = s.units[s.who];
  if (!(m.a >= MIN_ANGLE && m.a <= MAX_ANGLE && m.p >= MIN_POWER && m.p <= 1) || (m.w === 2 && !s.ammo[s.team])) return null;
  if (Math.abs(m.x - me[1]) > WALK + 3 || m.x < R || m.x > W - R || m.y < -300 || m.y > H) return null;
  const units: NetState['units'] = [];
  for (let i = 0; i < s.units.length; i++) {
    const [team, , , hp] = s.units[i], [x, y, now] = m.units[i];
    if (!Number.isInteger(now) || now < 0 || now > hp || x < 0 || x > W || y < -300 || y > H + 60) return null;
    // Health falls only next to the hole of this shot (the blast, or the ground gone from under the feet), and by
    // no more than the weapon does unless the fighter is out (the water). The one exception needs no hole: the
    // fighter whose turn it is may walk off the land into the water.
    if (now < hp && !(i === s.who && now === 0)) {
      const px = i === s.who ? m.x : s.units[i][1], py = i === s.who ? m.y : s.units[i][2];
      if (!m.crater || Math.hypot(px - m.crater[0], py - m.crater[1]) > WEAPONS[m.w].r + R + NEAR || (now > 0 && hp - now > WEAPONS[m.w].dmg)) return null;
    }
    units.push([team, x, y, now]);
  }
  if (m.crater && (m.crater[0] < -100 || m.crater[0] > W + 100 || m.crater[1] < -300 || m.crater[1] > H + 100)) return null;
  const craters = m.crater ? [...s.craters, m.crater[0], m.crater[1], WEAPONS[m.w].r] : s.craters;
  const ammo: [number, number] = [s.ammo[0], s.ammo[1]];
  if (m.w === 2) ammo[s.team]--;
  const left = (t: number) => units.some((u) => u[0] === t && u[3] > 0);
  const next: NetState = { land: s.land, units, craters, n: s.n + 1, team: s.team, who: s.who, last: [s.last[0], s.last[1]], ammo };
  if (!left(0) || !left(1)) { next.winner = left(0) ? 0 : left(1) ? 1 : -1; return next; }
  next.team = (1 - s.team) as 0 | 1;
  let i = next.last[next.team];
  do i = (i + 1) % units.length; while (units[i][0] !== next.team || units[i][3] <= 0);
  next.who = next.last[next.team] = i;
  return next;
}
/** Every position of a battle: before the first move, after it, and so on. Moves that do not fit end the list. */
let memo: { seed: number; moves: string[]; all: NetState[] } | null = null;
export function netStates(seed: number, moves: string[]): NetState[] {
  if (memo && memo.seed === seed && memo.moves.length <= moves.length && memo.moves.every((t, i) => t === moves[i]) && memo.all.length === memo.moves.length + 1) {
    if (memo.moves.length === moves.length) return memo.all;
  } else memo = { seed, moves: [], all: [netStart(seed)] };
  const all = [...memo.all];
  for (let i = all.length - 1; i < moves.length; i++) {
    const m = netParse(moves[i]), s = m && netApply(all[i], m);
    if (!s) break;
    all.push(s);
  }
  if (all.length === moves.length + 1) memo = { seed, moves: [...moves], all };
  return all;
}
export function netNow(seed: number, moves: string[]): NetState { const all = netStates(seed, moves); return all[all.length - 1]; }
export function netLegal(seed: number, moves: string[], text: string): boolean {
  const all = netStates(seed, moves), m = netParse(text);
  return all.length === moves.length + 1 && !!m && !!netApply(all[all.length - 1], m);
}

/** The battle as the rules play it, from a position: the hill rebuilt, the wind of that turn, `seat` played here. */
export function battleOf(seed: number, s: NetState, seat: 0 | 1): Battle | undefined {
  const k: Kept = { mode: 'two', land: s.land, craters: s.craters, units: s.units.map((u) => [u[0], Math.min(W - R, Math.max(R, u[1])), Math.min(H, u[2]), u[3]]), turn: s.n + 1, team: s.team, who: s.who, last: s.last, wind: windFor(seed, s.n + 1), walk: WALK, angle: [Math.PI / 4, Math.PI * 3 / 4], power: [0.55, 0.55], weapon: [0, 0], ammo: s.ammo, dealt: 0 };
  const g = gameFrom(k, s.winner !== undefined);
  if (!g) return undefined;
  g.seat = seat;
  if (s.winner !== undefined) { g.phase = 'over'; g.winner = s.winner; }
  return g;
}
/** The move that a battle `after` the shot stands for: `at` is the firing fighter where it stood, `fired` its aim, `had` the holes before. */
export function netMoveOf(after: Battle, at: { x: number; y: number }, fired: [number, number, WeaponId], had: number): NetMove {
  const c = after.craters;
  return { a: fired[0], p: fired[1], w: fired[2], x: at.x, y: at.y, units: after.units.map((u) => [u.x, Math.min(H + 60, u.y), u.dead ? 0 : u.hp]), ...(c.length > had ? { crater: [c[had], c[had + 1]] as [number, number] } : {}) };
}

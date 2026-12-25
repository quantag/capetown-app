// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { GROUND, LAST, TOUCHES, W, type Ball, type Game, type Side } from './volley';

/**
 * Volleyball between two people, the part without a network: how the small packets between the two devices are
 * written and read. Everything that arrives is checked here, number by number, before the game sees it.
 *
 * State (about twenty times a second, may get lost): where the sender's player is and, from the device that works out
 * the ball, the ball. Words (arrive for sure, in order): a touch, the ball handed over at the net, a point, the end.
 * `n` counts the hand-overs and points: a word or a ball with another number than the expected one is old.
 */
export interface BallState { b: Ball; side: Side; touches: number; rally: boolean }
export interface VolleyState { n: number; x: number; y: number; vx: number; vy: number; air: boolean; ball?: BallState }
const N_MAX = 5000, PLAYER = 3 + 16, FULL = PLAYER + 24;
const within = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
const whole = (v: unknown, a: number, b: number): v is number => within(v, a, b) && Number.isInteger(v);
const goodBall = (b: Ball) => within(b.x, 0, W) && within(b.y, -900, GROUND + 5) && within(b.vx, -900, 900) && within(b.vy, -1200, 1200) && within(b.a, -1e5, 1e5) && within(b.va, -80, 80);

export function packVolley(g: Game, n: number): Uint8Array {
  const p = g.players[g.me], full = g.keeps && g.stage !== 'rest', b = new Uint8Array(full ? FULL : PLAYER), v = new DataView(b.buffer);
  b[0] = (p.air ? 1 : 0) | (full ? 2 : 0) | (g.stage === 'rally' ? 4 : 0) | (g.touch.side << 3) | (Math.min(TOUCHES + 1, g.touch.n) << 4);
  v.setUint16(1, n);
  [p.x, p.y, p.vx, p.vy, ...(full ? [g.ball.x, g.ball.y, g.ball.vx, g.ball.vy, g.ball.a, g.ball.va] : [])].forEach((f, i) => v.setFloat32(3 + i * 4, f));
  return b;
}
export function unpackVolley(b: Uint8Array): VolleyState | undefined {
  if (b.length !== PLAYER && b.length !== FULL) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), f = (i: number) => v.getFloat32(3 + i * 4), full = !!(b[0] & 2);
  if (full !== (b.length === FULL)) return undefined;
  const s: VolleyState = { n: v.getUint16(1), x: f(0), y: f(1), vx: f(2), vy: f(3), air: !!(b[0] & 1) };
  if (s.n > N_MAX || !within(s.x, 0, W) || !within(s.y, 0, GROUND) || !within(s.vx, -400, 400) || !within(s.vy, -900, 900)) return undefined;
  if (full) {
    const ball: Ball = { x: f(4), y: f(5), vx: f(6), vy: f(7), a: f(8), va: f(9) }, touches = b[0] >> 4;
    if (!goodBall(ball) || touches > TOUCHES + 1) return undefined;
    s.ball = { b: ball, side: ((b[0] >> 3) & 1) as Side, touches, rally: !!(b[0] & 4) };
  }
  return s;
}

/** dive: the sender's player leaps to a side and falls; an older app does not know the word and sees only a quick slide.
 * hit: somebody touched the ball. pass: the ball is over the net and yours to work out. point and end say it all. */
export type VolleyMsg =
  | { k: 'hit'; n: number; by: Side; touches: number; b: Ball }
  | { k: 'pass'; n: number; b: Ball }
  | { k: 'point'; n: number; to: Side; why: 'sand' | 'touches'; score: [number, number] }
  | { k: 'dive'; dir: number }
  | { k: 'end'; winner: Side };
const enc = new TextEncoder(), dec = new TextDecoder();
export const packVolleyWord = (m: VolleyMsg): Uint8Array => enc.encode(JSON.stringify(m));
const ballFrom = (x: unknown): Ball | undefined => {
  const q = x as Ball | null; if (!q || typeof q !== 'object') return undefined;
  const b: Ball = { x: q.x, y: q.y, vx: q.vx, vy: q.vy, a: q.a, va: q.va };
  return goodBall(b) ? b : undefined;
};
export function unpackVolleyWord(data: Uint8Array): VolleyMsg | undefined {
  let m: Record<string, unknown> | null;
  try { m = JSON.parse(dec.decode(data)); } catch { return undefined; }
  if (!m || typeof m !== 'object') return undefined;
  const side = (x: unknown): x is Side => x === 0 || x === 1;
  if (m.k === 'end') return side(m.winner) ? { k: 'end', winner: m.winner } : undefined;
  if (m.k === 'dive') return m.dir === 1 || m.dir === -1 ? { k: 'dive', dir: m.dir } : undefined;
  if (!whole(m.n, 0, N_MAX)) return undefined;
  if (m.k === 'point') {
    const s = m.score as unknown[];
    if (!side(m.to) || (m.why !== 'sand' && m.why !== 'touches') || !Array.isArray(s) || s.length !== 2 || !s.every((v) => whole(v, 0, LAST)) || s[m.to] === 0) return undefined;
    return { k: 'point', n: m.n, to: m.to, why: m.why, score: [s[0] as number, s[1] as number] };
  }
  const b = ballFrom(m.b); if (!b) return undefined;
  if (m.k === 'pass') return { k: 'pass', n: m.n, b };
  return m.k === 'hit' && side(m.by) && whole(m.touches, 1, TOUCHES + 1) ? { k: 'hit', n: m.n, by: m.by, touches: m.touches, b } : undefined;
}

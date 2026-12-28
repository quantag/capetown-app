// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Volleyball on the beach, one against one. The rules, with no picture and no network, so they run anywhere.
 *
 * The court is seen from the side: W by H points, y grows downwards, the net stands in the middle. A player is a
 * circle that runs and jumps on its own half; whoever the ball touches sends it off along the line between the two
 * middles, always at about the same speed, so where the ball meets the head decides where it goes. At most TOUCHES
 * touches on one side; the ball may bounce off the net and off the two edges of the picture. When it falls into the
 * sand the other side gets the point and serves. WIN points win, with two more than the other side, or LAST points.
 */
export const W = 400, H = 300, GROUND = 249, MID = W / 2;
/** The net: half its width, and how high the middle of its round top is. */
export const NET_R = 6, NET_TOP = 157;
export const BALL_R = 18, BODY_R = 26;
/** The middle of the body over the sole of the feet. */
export const BODY_UP = 35;
export const WIN = 11, LAST = 15, TOUCHES = 3;
const RUN = 172, JUMP = 455, FALL = 1500, BALL_FALL = 560, HIT = 418;
/** The least time between two touches that count, in seconds. */
const TOUCH_GAP = 0.22;
/** The rest after a point, and how long the ball waits for the server before it falls by itself. */
export const REST_S = 1.7, SERVE_S = 8;
/** A dive: how fast and how high the leap to the side is, and how long the player lies in the sand after it. */
const DIVE = 330, DIVE_UP = 240, LIE_S = 0.5;
const SERVE_Y = 122, STEP = 1 / 60;

export type Side = 0 | 1;
export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: { id: Level; name: string }[] = [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }];
export const isLevel = (x: unknown): x is Level => LEVELS.some((l) => l.id === x);
export const COLOURS = ['#22cdb4', '#ff9a1f'];

/** me: moved by this device's hands. bot: the computer. net: another device tells where it is. */
export type Kind = 'me' | 'bot' | 'net';
export interface Input { dir: number; jump: boolean; /** Leap to this side and fall: -1, 1, or 0 for no. */ dive?: number }
export interface Player { kind: Kind; x: number; y: number; vx: number; vy: number; air: boolean; /** The side of a dive, from the leap until the player stands again, else 0; and how long they have lain. */ dive: number; lain: number }
export interface Ball { x: number; y: number; vx: number; vy: number; /** Which way up it is, and how fast it turns. */ a: number; va: number }
export interface Bot { think: number; aim: number; jump: boolean; off: number; goal: number; leap: boolean; dig?: boolean }
export interface Game {
  phase: 'ready' | 'play' | 'over';
  /** serve: the ball hangs over the server. rally: it flies. rest: a point was made. */
  stage: 'serve' | 'rally' | 'rest';
  me: Side; level: Level;
  players: [Player, Player];
  ball: Ball;
  score: [number, number];
  server: Side;
  /** Touches in a row on one side. */
  touch: { side: Side; n: number };
  /** Seconds in this stage, since the last touch, and of the whole match. */
  since: number; gap: number; t: number;
  winner: Side | -1;
  /** In a match between two devices: does this one work out the ball? Alone it always does. */
  keeps: boolean;
  bot: Bot;
}
/** What happened in a step, for sounds, words and the picture. */
export interface Happened { hit?: { by: Side; x: number; y: number }; net?: boolean; wall?: boolean; jump?: Side[]; land?: Side[]; dive?: Side[]; sand?: boolean; point?: { to: Side; why: 'sand' | 'touches' }; serve?: Side; over?: boolean }

const home = (s: Side) => (s ? W * 0.75 : W * 0.25);
const player = (kind: Kind, s: Side): Player => ({ kind, x: home(s), y: GROUND, vx: 0, vy: 0, air: false, dive: 0, lain: 0 });
const hung = (s: Side): Ball => ({ x: home(s), y: SERVE_Y, vx: 0, vy: 0, a: 0, va: 0 });

export function newGame(level: Level = 'easy', kinds: [Kind, Kind] = ['me', 'bot'], me: Side = 0): Game {
  return { phase: 'ready', stage: 'serve', me, level, players: [player(kinds[0], 0), player(kinds[1], 1)], ball: hung(0), score: [0, 0], server: 0, touch: { side: 0, n: 0 }, since: 0, gap: 9, t: 0, winner: -1, keeps: true, bot: { think: 0, aim: home(1), jump: false, off: 0, goal: 100, leap: false } };
}
export function begin(g: Game) { if (g.phase === 'ready') { g.phase = 'play'; g.since = 0; } }

/** Who has won with this score, or -1. */
export function wonBy([a, b]: readonly [number, number]): Side | -1 {
  const top = Math.max(a, b);
  return top >= LAST || (top >= WIN && Math.abs(a - b) >= 2) ? (a > b ? 0 : 1) : -1;
}
/** A point: the ball is dead, and either the match is over or that side serves next. */
export function givePoint(g: Game, to: Side, why: 'sand' | 'touches', out: Happened) {
  g.score[to]++; g.server = to; g.stage = 'rest'; g.since = 0; out.point = { to, why };
  const w = wonBy(g.score);
  if (w !== -1) finish(g, w, out);
}
export function finish(g: Game, winner: Side, out: Happened) { if (g.phase === 'over') return; g.phase = 'over'; g.winner = winner; out.over = true; }
export function serve(g: Game, out: Happened) { g.stage = 'serve'; g.since = 0; g.gap = 9; g.ball = hung(g.server); g.touch = { side: g.server, n: 0 }; out.serve = g.server; }

/** The least and the greatest x a player can stand at. */
export const reach = (s: Side): [number, number] => (s ? [MID + NET_R + BODY_R + 2, W - BODY_R + 4] : [BODY_R - 4, MID - NET_R - BODY_R - 2]);
function movePlayer(p: Player, s: Side, dt: number, out: Happened) {
  const [lo, hi] = reach(s);
  p.x = Math.max(lo, Math.min(hi, p.x + p.vx * dt));
  if (p.dive && !p.air) { p.vx *= 0.84; p.lain += dt; if (p.lain >= LIE_S) { p.dive = 0; p.vx = 0; } }
  if (!p.air) return;
  p.vy += FALL * dt; p.y += p.vy * dt;
  if (p.y >= GROUND) { p.y = GROUND; p.vy = 0; p.air = false; (out.land ??= []).push(s); }
}
/** Leaps to the side `dir`; nothing can be changed until the player stands again. */
export function dive(p: Player, s: Side, dir: number, out: Happened) {
  if (p.dive) return;
  p.dive = dir < 0 ? -1 : 1; p.lain = 0; p.air = true; p.vx = p.dive * DIVE; p.vy = -DIVE_UP; (out.dive ??= []).push(s);
}
function steer(p: Player, s: Side, i: Input, out: Happened) {
  if (p.dive) return;
  if (i.dive && !p.air) { dive(p, s, i.dive, out); return; }
  p.vx = Math.max(-1, Math.min(1, i.dir)) * RUN;
  if (i.jump && !p.air) { p.air = true; p.vy = -JUMP; (out.jump ??= []).push(s); }
}

/** The ball flies on, and bounces off the edges and the net. */
function fly(b: Ball, dt: number, out: Happened) {
  b.vy += BALL_FALL * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
  if (b.x < BALL_R && b.vx < 0) { b.x = BALL_R; b.vx = -b.vx * 0.92; b.va = -b.va; out.wall = true; }
  if (b.x > W - BALL_R && b.vx > 0) { b.x = W - BALL_R; b.vx = -b.vx * 0.92; b.va = -b.va; out.wall = true; }
  const dx = b.x - MID, near = BALL_R + NET_R;
  if (Math.abs(dx) >= near) return;
  if (b.y >= NET_TOP) {
    // The side of the post: back to where it came from.
    const s = dx === 0 ? (b.vx > 0 ? -1 : 1) : Math.sign(dx);
    b.x = MID + s * near; if (b.vx * s < 0) { b.vx = -b.vx * 0.72; out.net = true; }
    return;
  }
  const dy = b.y - NET_TOP, d = Math.hypot(dx, dy);
  if (d >= near) return;
  // The round top.
  const nx = d ? dx / d : 0, ny = d ? dy / d : -1, v = b.vx * nx + b.vy * ny;
  b.x = MID + nx * near; b.y = NET_TOP + ny * near;
  // A ball that comes down exactly on the top must not dance there for ever.
  if (v < 0) { b.vx -= 1.75 * v * nx; b.vy -= 1.75 * v * ny; if (Math.abs(b.vx) < 25) b.vx += b.vx < 0 ? -25 : 25; out.net = true; }
}
/**
 * What makes a match against the computer kinder: how fast its clock runs, how much wider the player's touch is, how
 * much of the direction is set right for the player (0 to 1), and whether a ring in the sand shows where the ball
 * comes down. Between two people nobody has any of it.
 */
const AID: Record<Level, { pace: number; wide: number; steer: number; ring: boolean }> = {
  easy: { pace: 0.78, wide: 9, steer: 0.75, ring: true },
  medium: { pace: 0.88, wide: 7, steer: 0.65, ring: true },
  hard: { pace: 1, wide: 0, steer: 0, ring: false },
};
const alone = (g: Game) => g.players[1 - g.me].kind === 'bot';
/** Seconds of the match for one second of the clock on the wall. */
export const pace = (g: Game) => (alone(g) ? AID[g.level].pace : 1);

/** Does the player touch the ball? Then it flies off along the line between the two middles. */
function meet(g: Game, s: Side): boolean {
  const p = g.players[s], b = g.ball, aid = p.kind === 'me' && alone(g) ? AID[g.level] : AID.hard;
  // The way that a good player would send it: up and forward, and over the net with the last touch.
  const to = s ? -1 : 1, last = (g.touch.side === s ? g.touch.n : 0) >= TOUCHES - 1, away = Math.abs(p.x - MID);
  const good = Math.min(0.62, (last || away < 100 ? away + 85 : away - 40) / FAR / (BALL_R + BODY_R));
  if (p.dive) {
    // Stretched out, from the feet to the hands. The ball always goes up from there, so that there is time to stand up.
    const feet = p.x - p.dive * 10, hands = p.x + p.dive * 28, x = Math.max(Math.min(feet, hands), Math.min(Math.max(feet, hands), b.x));
    if (Math.hypot(b.x - x, b.y - (p.y - 16)) >= BALL_R + 15 + aid.wide) return false;
    const lean = last ? good : Math.min(0.24, good);
    b.vx = lean * to * HIT; b.vy = -Math.sqrt(1 - lean * lean) * HIT; b.va = b.vx / 26;
    return true;
  }
  const dx = b.x - p.x, dy = b.y - (p.y - BODY_UP), d = Math.hypot(dx, dy) || 1, r = BALL_R + BODY_R + aid.wide;
  if (d >= r) return false;
  let nx = dx / d, ny = dy / d;
  if (aid.steer) {
    const mine = nx * to, lean = mine + (good - mine) * (last ? Math.max(aid.steer, 0.6) : aid.steer);
    nx = lean * to; ny = -Math.sqrt(1 - lean * lean);
  }
  b.x = p.x + nx * r; b.y = p.y - BODY_UP + ny * r;
  // A jump into the ball makes it faster, a run takes it along a little.
  const v = HIT * (p.vy < -60 ? 1.24 : 1);
  b.vx = nx * v + p.vx * 0.22; b.vy = ny * v; b.va = b.vx / 26;
  return true;
}

export function step(g: Game, input: Input, rnd: () => number, out: Happened) {
  const dt = STEP;
  if (g.phase === 'ready') return;
  g.since += dt; g.gap += dt; if (g.phase === 'play') g.t += dt;
  g.players.forEach((p, i) => {
    const s = i as Side;
    if (p.kind !== 'net') steer(p, s, g.phase === 'over' ? { dir: 0, jump: g.winner === s } : p.kind === 'me' ? input : think(g, s, rnd), out);
    movePlayer(p, s, dt, out);
  });
  const b = g.ball;
  if (g.phase === 'play' && g.stage === 'serve') {
    // Whoever does not come for the ball in time gets it on the head.
    if (g.keeps && g.since > SERVE_S) { g.stage = 'rally'; g.since = 0; }
    if (g.keeps && meet(g, g.server)) { g.stage = 'rally'; g.since = 0; touched(g, g.server, out); }
    return;
  }
  fly(b, dt, out);
  if (g.phase === 'over' || g.stage === 'rest') {
    // The dead ball rolls out in the sand.
    if (b.y > GROUND - BALL_R + 6) { b.y = GROUND - BALL_R + 6; if (b.vy > 60) { b.vy = -b.vy * 0.42; out.sand = true; } else b.vy = 0; b.vx *= 0.9; b.va = b.vx / BALL_R; }
    if (g.phase === 'play' && g.since >= REST_S) serve(g, out);
    return;
  }
  if (!g.keeps) { if (b.y > GROUND - BALL_R + 6) { b.y = GROUND - BALL_R + 6; b.vy = 0; b.vx = 0; } return; }
  const half: Side = b.x < MID ? 0 : 1;
  if (half !== g.touch.side && Math.abs(b.x - MID) > 4) g.touch = { side: half, n: 0 };
  for (const s of [half, (1 - half) as Side]) if (meet(g, s)) { touched(g, s, out); break; }
  if (g.stage === 'rally' && b.y >= GROUND - BALL_R + 6) { out.sand = true; givePoint(g, (1 - half) as Side, 'sand', out); }
}
function touched(g: Game, s: Side, out: Happened) {
  if (g.gap < TOUCH_GAP && g.touch.side === s) return;
  g.touch = g.touch.side === s ? { side: s, n: g.touch.n + 1 } : { side: s, n: 1 };
  g.gap = 0; out.hit = { by: s, x: g.ball.x, y: g.ball.y };
  if (g.touch.n > TOUCHES) givePoint(g, (1 - s) as Side, 'touches', out);
}
/** Moves the game on by `time` seconds in even steps; returns what is left over. */
export function run(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number {
  while (time >= STEP) { step(g, input, rnd, out); time -= STEP; }
  return time;
}

/** Where the ball will be when it has come down to `level`: a copy of it flies ahead. */
export function foresee(b0: Ball, level: number): { x: number; t: number; vx: number } {
  const b = { ...b0 }, no: Happened = {};
  for (let n = 0; n < 240; n++) { fly(b, STEP, no); if (b.vy > 0 && b.y >= level) return { x: b.x, t: n * STEP, vx: b.vx }; }
  return { x: b.x, t: 4, vx: 0 };
}
/**
 * How the computer plays: how often it looks, how far off it stands (one mistake for each ball that comes, not a new
 * one with every look), how fast it runs, how often it jumps into the ball, how well it finds the free
 * sand, and how often it dives for a ball that it cannot reach on its feet.
 */
const SKILL: Record<Level, { look: number; miss: number; run: number; jump: number; wit: number; dive: number }> = {
  easy: { look: 0.42, miss: 38, run: 0.52, jump: 0, wit: 0, dive: 0 },
  medium: { look: 0.26, miss: 30, run: 0.7, jump: 0.2, wit: 0.25, dive: 0.15 },
  hard: { look: 0.1, miss: 19, run: 1, jump: 0.8, wit: 0.9, dive: 0.6 },
};
/** How high the ball is when it meets the head of a player who stands, and of one at the top of a jump. */
const STAND_Y = GROUND - BODY_UP - (BALL_R + BODY_R) * 0.95, LEAP_Y = STAND_Y - 60;
/** How far a ball flies for each point that the player stands behind it. */
const FAR = 13.8;
/** Where the ring in the sand lies: under the ball that comes down to the player, if this level shows it. */
export function ringAt(g: Game): number | undefined {
  if (g.phase !== 'play' || g.stage !== 'rally' || !alone(g) || !AID[g.level].ring) return undefined;
  const { x } = foresee(g.ball, STAND_Y);
  return (g.me ? x > MID : x < MID) ? x : undefined;
}
/** The computer at side `s`. It also plays for the player in the tests. */
export function think(g: Game, s: Side, rnd: () => number, level: Level = g.level): Input {
  const k = SKILL[level], b = g.ball, p = g.players[s], q = g.bot, to = s ? -1 : 1;
  q.think -= STEP;
  if (g.stage === 'rest') { q.aim = home(s); q.jump = false; }
  else if (g.stage === 'serve') {
    if (g.server !== s) { q.aim = home(s); q.jump = false; }
    else {
      // A little behind the ball, a moment's pause, then up.
      if (g.since < 0.1) q.off = 9 + rnd() * 11;
      q.aim = b.x - to * q.off; q.jump = g.since > 0.9 && Math.abs(p.x - q.aim) < 4;
    }
  } else {
    // Somebody touched the ball: a new flight, a new mistake, a new plan.
    if (g.gap < STEP * 1.5) {
      // On Easy it gets careless when it is ahead, so that a beginner stays in the match.
      const ahead = level === 'easy' ? Math.max(0, Math.min(4, g.score[s] - g.score[1 - s])) * 0.2 : 0;
      q.off = (rnd() + rnd() + rnd() - 1.5) * 2 * k.miss * (1 + ahead) * (0.25 + Math.min(1.1, Math.abs(b.vx) / 230)); q.leap = rnd() < k.jump; q.dig = rnd() < k.dive;
      const foe = Math.abs(g.players[1 - s].x - MID);
      q.goal = rnd() < k.wit ? (foe > 95 ? 45 + rnd() * 20 : 165) : 60 + rnd() * 80;
    }
    if (q.think <= 0) {
      q.think = k.look * (0.7 + rnd() * 0.6); q.jump = false;
      const f = foresee(b, STAND_Y), here = s ? f.x > MID - 6 : f.x < MID + 6;
      if (!here) q.aim = home(s);
      else {
        const n = g.touch.side === s ? g.touch.n : 0, far = Math.abs(f.x - MID), high = foresee(b, LEAP_Y);
        // From far behind the ball is first set up near the net; from there, or with the last touch, it goes over.
        const set = n === 0 && far > 100;
        const lean = Math.min(29, (set ? far - 62 : far + Math.max(q.goal, n >= TOUCHES - 1 ? 90 : 0)) / FAR);
        q.aim = f.x - to * lean + q.off;
        // A ball that is high near the net is smashed over it.
        if (q.leap && !set && Math.abs(high.x - MID) < 95 && high.t > 0.2) { q.aim = high.x - to * 25 + q.off; if (high.t < 0.33 && b.vy > -60) { q.jump = true; q.think = 0.3; } else q.think = Math.min(q.think, 0.06); }
      }
    }
  }
  if (q.dig && g.stage === 'rally' && !p.air && !p.dive) {
    const f = foresee(b, GROUND - 34), need = Math.abs(f.x - p.x);
    if ((s ? f.x > MID : f.x < MID) && f.t > 0.1 && f.t < 0.32 && need > k.run * RUN * f.t + 38 && need < DIVE * f.t + 40) return { dir: 0, jump: false, dive: Math.sign(f.x - p.x) };
  }
  const d = q.aim - p.x;
  return { dir: Math.abs(d) < 2 ? 0 : Math.max(-1, Math.min(1, d / 6)) * (g.stage === 'rally' ? k.run : 0.8), jump: q.jump };
}

/** The score of a match against the computer, for the hall of fame: a win, how clear and how fast; else ten for each point. */
export const SCORE_MAX = 1400;
export function scoreOf(g: Game): number {
  const mine = g.score[g.me], theirs = g.score[1 - g.me];
  return g.winner === g.me ? 500 + 50 * (mine - theirs) + Math.max(0, Math.round(350 - g.t)) : 10 * mine;
}
/** How the match looks: pixel art, or a painted beach with two sportswomen, offered to players of 18 and over only. */
export type Look = 'classic' | 'beach';
export const LOOKS: { id: Look; name: string }[] = [{ id: 'classic', name: 'Classic' }, { id: 'beach', name: 'Beach' }];
export interface Kept { level: Level; look: Look; best: Record<Level, number>; wins: Record<Level, number> }
/** What is kept on this device, looked at before it is used. */
export function keptFrom(x: unknown): Kept {
  const k = x as { level?: unknown; look?: unknown; best?: Record<string, unknown>; wins?: Record<string, unknown> } | null | undefined;
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
  const all = (r: Record<string, unknown> | undefined, max: number) => Object.fromEntries(LEVELS.map((l) => [l.id, num(r?.[l.id], max)])) as Record<Level, number>;
  return { level: isLevel(k?.level) ? k.level : 'easy', look: k?.look === 'beach' ? 'beach' : 'classic', best: all(k?.best, SCORE_MAX), wins: all(k?.wins, 1e6) };
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Bricks: CapeTown's own ball-and-bar game for one player. A ball flies around a field, a bar at the bottom keeps
 * it in play, and every brick the ball hits breaks. A level is done when no breakable brick is left. The rules,
 * the levels and the numbers here are our own. Everything runs and stays on this device: the running game and
 * the best score are kept in the encrypted local store, nothing is sent anywhere.
 *
 * The field is W by H units; the screen scales it. Time is in seconds.
 */
export const W = 320, H = 460;
export const COLS = 10, ROWS = 12;
export const BW = W / COLS, BH = 15, TOP = 36;
export const R = 5;
/** The bar: its top edge, its height, and its two widths (plain and with the "wide" bonus). */
export const PY = 412, PH = 9, PW = 60, PW_WIDE = 92;
export const LIVES = 3, MAX_LIVES = 5, MAX_BALLS = 9;
/** One step of the game. Small enough that the ball never moves more than half its own radius. */
export const STEP = 1 / 200;
const DROP_W = 24, DROP_H = 12, DROP_SPEED = 105;

/**
 * A cell: 0 empty, 1 to 6 a plain brick (the number is its colour), 7 a hard brick, 8 a hard brick hit once,
 * 9 a block that never breaks, 10 a prize brick (it always drops the "gun" bonus).
 */
export const HARD = 7, CRACKED = 8, SOLID = 9, PRIZE = 10;
export type Bonus = 'wide' | 'multi' | 'slow' | 'life' | 'gun';
/** With the "gun" bonus the bar shoots by itself: for GUN_TIME seconds, two shots every GUN_EVERY seconds. */
export const GUN_TIME = 8, GUN_EVERY = 0.3, SHOT_SPEED = 430, SHOT_H = 8;
/** A shot from the bar; x, y is its tip. */
export interface Shot { x: number; y: number }
export interface Ball { x: number; y: number; vx: number; vy: number }
export interface Drop { x: number; y: number; kind: Bonus }
/** 'ready': the ball lies on the bar and waits; 'play': it flies; 'over': no life left. */
export type Phase = 'ready' | 'play' | 'over';
export interface Game {
  level: number; score: number; lives: number; phase: Phase;
  cells: number[]; left: number;
  px: number; balls: Ball[]; drops: Drop[];
  /** Seconds the bonus still lasts. */
  wide: number; slow: number; gun: number;
  /** The shots in the air, and the seconds until the bar shoots again. */
  shots: Shot[]; cool: number;
  /** Times the bar returned the ball in this life (the ball gets a little faster with them). */
  hits: number;
  /** Seconds since the ball last broke something or met the bar. */
  idle: number;
}
/** What one step or a run of steps did. */
/** What a step did. `bar`, `wall` and `knock` (a hit that broke nothing) are only there for the sounds. */
export interface Happened { broke: number; lost: boolean; cleared: boolean; over: boolean; caught?: Bonus; bar?: boolean; wall?: boolean; knock?: boolean; shot?: boolean }

// Our own levels. '.' empty, a to f plain bricks, H hard (two hits), X a block that never breaks, P a prize brick.
const LEVELS: string[][] = [
  ['', '.aaaaaaaa.', '..bbPbbb..', '...cccc...', '....dd....'],
  ['a.a.a.a.a.', '.b.b.b.b.b', 'c.c.P.c.c.', '.d.d.d.d.d', 'e.e.e.e.e.', '.f.f.f.f.f'],
  ['HHHHHHHHHH', 'aaaPaaPaaa', '', 'bbbbbbbbbb', 'cccccccccc'],
  ['aa..bb..cc', 'aP..bb..Pc', 'aa..bb..cc', '..dd..ee..', '..dd..ee..', '..dd..ee..'],
  ['', 'ffffPfffff', 'eeeeeeeeee', '.X..XX..X.', 'ddPdddddPd', 'cccccccccc'],
  ['....aa....', '...abba...', '..abccba..', '.PbcHHcbP.', '..abccba..', '...abba...', '....aa....'],
  ['HHHHHHHHHH', 'H........H', 'H.eeeeee.H', 'H.ePddPe.H', 'H.eeeeee.H', 'H........H'],
  ['a....f....', 'ba...ef...', 'cPa..dPf..', 'dcba.cdef.', 'edcbabcdef', 'XX......XX'],
  ['cccccccccc', 'cHHHccHHHc', 'cHPHccHPHc', 'cHHHccHHHc', 'cccccccccc', '.X.X..X.X.'],
  ['HaHaHaHaHa', 'bbPbbbbPbb', 'XccccccccX', 'dddddddddd', 'eHeHeHeHeH', 'ffffPfffff', 'X.X....X.X'],
];
export const LEVEL_COUNT = LEVELS.length;

/** The bricks of a level. After the last layout they come round again (the ball is faster then). */
export function levelCells(level: number): number[] {
  const rows = LEVELS[(level - 1) % LEVELS.length], out = Array<number>(COLS * ROWS).fill(0);
  rows.forEach((row, r) => { for (let c = 0; c < row.length && c < COLS; c++) { const ch = row[c]; out[r * COLS + c] = ch === 'H' ? HARD : ch === 'X' ? SOLID : ch === 'P' ? PRIZE : ch === '.' ? 0 : ch.charCodeAt(0) - 96; } });
  return out;
}
const breakable = (cells: number[]) => cells.reduce((n, v) => n + ((v >= 1 && v <= CRACKED) || v === PRIZE ? 1 : 0), 0);
export const barWidth = (g: Game) => (g.wide > 0 ? PW_WIDE : PW);
/** How fast the ball flies now: faster with every level and, a little, with every few returns of the bar. */
export function ballSpeed(g: Game): number {
  const base = Math.min(460, (285 + 14 * (g.level - 1)) * (1 + Math.min(0.3, 0.03 * Math.floor(g.hits / 6))));
  return g.slow > 0 ? base * 0.7 : base;
}

function rest(g: Game) { g.balls = [{ x: g.px, y: PY - R, vx: 0, vy: 0 }]; g.drops = []; g.shots = []; g.wide = 0; g.slow = 0; g.gun = 0; g.cool = 0; g.hits = 0; g.idle = 0; }
export function startLevel(g: Game, level: number, cells: number[] = levelCells(level)) {
  g.level = level; g.cells = cells; g.left = breakable(cells); g.phase = 'ready'; g.px = W / 2; rest(g);
}
export function newGame(): Game {
  const g: Game = { level: 1, score: 0, lives: LIVES, phase: 'ready', cells: [], left: 0, px: W / 2, balls: [], drops: [], shots: [], wide: 0, slow: 0, gun: 0, cool: 0, hits: 0, idle: 0 };
  startLevel(g, 1);
  return g;
}

/** Puts the middle of the bar at x (kept inside the field). A waiting ball rides on the bar. */
export function setBar(g: Game, x: number) {
  const half = barWidth(g) / 2;
  g.px = Math.max(half, Math.min(W - half, Number.isFinite(x) ? x : g.px));
  if (g.phase === 'ready' && g.balls[0]) g.balls[0].x = g.px;
}

/** Sends the waiting ball off, up and a little to one side (never straight up). */
export function launch(g: Game, rnd: () => number = Math.random) {
  if (g.phase !== 'ready' || !g.balls[0]) return;
  const a = (0.14 + rnd() * 0.3) * (rnd() < 0.5 ? -1 : 1), s = ballSpeed(g);
  g.balls[0].vx = s * Math.sin(a); g.balls[0].vy = -s * Math.cos(a);
  g.phase = 'play'; g.idle = 0;
}

function pickBonus(g: Game, rnd: () => number): Bonus {
  const x = rnd();
  if (x < 0.1) return g.lives < MAX_LIVES ? 'life' : 'wide';
  return x < 0.4 ? 'wide' : x < 0.72 ? 'multi' : 'slow';
}
function take(g: Game, kind: Bonus) {
  g.score += 50;
  if (kind === 'wide') { g.wide = 15; setBar(g, g.px); }
  else if (kind === 'slow') g.slow = 10;
  else if (kind === 'gun') { g.gun = GUN_TIME; g.cool = 0; }
  else if (kind === 'life') g.lives = Math.min(MAX_LIVES, g.lives + 1);
  else for (const b of [...g.balls]) for (const turn of [-0.4, 0.4]) {
    if (g.balls.length >= MAX_BALLS) break;
    const c = Math.cos(turn), s = Math.sin(turn);
    g.balls.push({ x: b.x, y: b.y, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c });
  }
}

/** Keeps a ball at the wanted speed and away from a nearly flat flight, which would take for ever. */
function trim(b: Ball, speed: number) {
  let len = Math.hypot(b.vx, b.vy);
  if (!len) { b.vx = 0; b.vy = -speed; return; }
  const min = 0.22 * len;
  if (Math.abs(b.vy) < min) { b.vy = (b.vy < 0 ? -1 : 1) * min; b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(len * len - min * min); }
  len = Math.hypot(b.vx, b.vy);
  b.vx *= speed / len; b.vy *= speed / len;
}

/** The ball against the bricks: the brick it is deepest in turns it round and takes the hit. */
function hitBricks(g: Game, b: Ball, rnd: () => number, out: Happened) {
  const c0 = Math.max(0, Math.floor((b.x - R) / BW)), c1 = Math.min(COLS - 1, Math.floor((b.x + R) / BW));
  const r0 = Math.max(0, Math.floor((b.y - R - TOP) / BH)), r1 = Math.min(ROWS - 1, Math.floor((b.y + R - TOP) / BH));
  let at = -1, bestD = R * R, nx = 0, ny = 0;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (!g.cells[r * COLS + c]) continue;
    const x0 = c * BW, y0 = TOP + r * BH;
    const dx = b.x - Math.max(x0, Math.min(b.x, x0 + BW)), dy = b.y - Math.max(y0, Math.min(b.y, y0 + BH));
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; at = r * COLS + c; nx = dx; ny = dy; }
  }
  if (at < 0) return;
  if (nx === 0 && ny === 0) {
    // The middle of the ball is inside the brick: send it back the way it came.
    const x0 = (at % COLS) * BW, y0 = TOP + Math.floor(at / COLS) * BH;
    const toSide = Math.min(b.x - x0, x0 + BW - b.x), toEdge = Math.min(b.y - y0, y0 + BH - b.y);
    if (toSide < toEdge) { nx = b.vx > 0 ? -1 : 1; } else { ny = b.vy > 0 ? -1 : 1; }
  }
  if (Math.abs(nx) > Math.abs(ny)) { b.vx = Math.abs(b.vx) * (nx > 0 ? 1 : -1); } else { b.vy = Math.abs(b.vy) * (ny > 0 ? 1 : -1); }
  hurt(g, at, rnd, out);
}

/**
 * A brick is hit, by the ball or by a shot: a block only sounds, a hard brick cracks first, anything else breaks.
 * A prize brick always drops the gun; other bricks drop a bonus now and then.
 */
function hurt(g: Game, at: number, rnd: () => number, out: Happened) {
  const v = g.cells[at];
  if (v === SOLID) { out.knock = true; return; }
  g.idle = 0;
  if (v === HARD) { g.cells[at] = CRACKED; g.score += 5; out.knock = true; return; }
  g.cells[at] = 0; g.left--; out.broke++;
  g.score += v === CRACKED ? 20 : 10;
  const x = (at % COLS) * BW + BW / 2, y = TOP + Math.floor(at / COLS) * BH + BH / 2;
  if (v === PRIZE) { if (g.left > 0) g.drops.push({ x, y, kind: 'gun' }); }
  else if (g.left > 0 && rnd() < 0.14) g.drops.push({ x, y, kind: pickBonus(g, rnd) });
}

/** One step of STEP seconds. Does nothing unless the ball is flying. */
export function step(g: Game, rnd: () => number = Math.random, out: Happened = { broke: 0, lost: false, cleared: false, over: false }): Happened {
  if (g.phase !== 'play') return out;
  const dt = STEP;
  if (g.wide > 0) { g.wide = Math.max(0, g.wide - dt); if (!g.wide) setBar(g, g.px); }
  if (g.slow > 0) g.slow = Math.max(0, g.slow - dt);
  g.idle += dt;
  const speed = ballSpeed(g), half = barWidth(g) / 2;
  // A ball that has met nothing but walls and blocks for a long while is turned a little, so it cannot circle for ever.
  const nudge = g.idle > 12;
  if (nudge) g.idle = 0;
  for (let i = g.balls.length - 1; i >= 0; i--) {
    const b = g.balls[i];
    if (nudge) { const a = (rnd() - 0.5) * 0.5, c = Math.cos(a), s = Math.sin(a), vx = b.vx; b.vx = vx * c - b.vy * s; b.vy = vx * s + b.vy * c; }
    trim(b, speed);
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); out.wall = true; } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); out.wall = true; }
    if (b.y < R) { b.y = R; b.vy = Math.abs(b.vy); out.wall = true; }
    hitBricks(g, b, rnd, out);
    // The bar: where the ball lands on it decides the angle it leaves at.
    if (b.vy > 0 && b.y + R >= PY && b.y - R <= PY + PH && b.x >= g.px - half - R && b.x <= g.px + half + R && b.y <= PY + PH / 2) {
      const t = Math.max(-1, Math.min(1, (b.x - g.px) / half)), a = t * 1.05;
      b.vx = speed * Math.sin(a); b.vy = -speed * Math.cos(a); b.y = PY - R;
      g.hits++; g.idle = 0; out.bar = true;
    }
    if (b.y - R > H) g.balls.splice(i, 1);
  }
  // The gun: while it lasts the bar sends two shots up from its ends. A shot stops at the first brick it meets.
  if (g.gun > 0) {
    g.gun = Math.max(0, g.gun - dt); g.cool -= dt;
    if (g.cool <= 0) { g.cool = GUN_EVERY; g.shots.push({ x: g.px - half + 6, y: PY }, { x: g.px + half - 6, y: PY }); out.shot = true; }
  }
  for (let i = g.shots.length - 1; i >= 0; i--) {
    const sh = g.shots[i];
    sh.y -= SHOT_SPEED * dt;
    const r = Math.floor((sh.y - TOP) / BH), at = r * COLS + Math.max(0, Math.min(COLS - 1, Math.floor(sh.x / BW)));
    if (r >= 0 && r < ROWS && sh.y >= TOP && g.cells[at]) { g.shots.splice(i, 1); hurt(g, at, rnd, out); }
    else if (sh.y < 0) g.shots.splice(i, 1);
  }
  for (let i = g.drops.length - 1; i >= 0; i--) {
    const d = g.drops[i];
    d.y += DROP_SPEED * dt;
    if (d.y + DROP_H / 2 >= PY && d.y - DROP_H / 2 <= PY + PH && Math.abs(d.x - g.px) <= half + DROP_W / 2) { g.drops.splice(i, 1); take(g, d.kind); out.caught = d.kind; }
    else if (d.y - DROP_H > H) g.drops.splice(i, 1);
  }
  if (g.left <= 0) {
    g.score += 100; out.cleared = true;
    startLevel(g, g.level + 1);
  } else if (!g.balls.length) {
    g.lives--; out.lost = true;
    rest(g); setBar(g, g.px);
    if (g.lives <= 0) { g.phase = 'over'; g.balls = []; out.over = true; } else g.phase = 'ready';
  }
  return out;
}

/** Runs the game for `seconds` (in whole steps; what is left over is returned for the next call). */
export function run(g: Game, seconds: number, rnd: () => number = Math.random, out: Happened = { broke: 0, lost: false, cleared: false, over: false }): number {
  while (seconds >= STEP && g.phase === 'play') { step(g, rnd, out); seconds -= STEP; }
  return g.phase === 'play' ? seconds : 0;
}

export const DROP = { w: DROP_W, h: DROP_H };

// ---- kept on this device ----
/** What is stored: the best score, and the running game as plain numbers (the ball starts from the bar again). */
interface Kept { best: number; game?: { level: number; score: number; lives: number; cells: number[] } }
const KEY = 'bricks';
const whole = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
/** Stored data is read like anything from outside: a game that is not a real one is dropped. */
export function gameFrom(k: { level?: unknown; score?: unknown; lives?: unknown; cells?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.level, 1, 9999) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, Number.MAX_SAFE_INTEGER)) return undefined;
  const c = k.cells;
  if (!Array.isArray(c) || c.length !== COLS * ROWS || !c.every((v) => whole(v, 0, PRIZE)) || !breakable(c)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives;
  startLevel(g, k.level, [...c]);
  return g;
}
export interface BricksState { best: number; game?: Game }
export async function loadBricks(): Promise<BricksState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function saveBricks(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && (g.score > 0 || g.level > 1 || g.lives !== LIVES)) k.game = { level: g.level, score: g.score, lives: g.lives, cells: [...g.cells] };
  await secureSet(KEY, k);
}

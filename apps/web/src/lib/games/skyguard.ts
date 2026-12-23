// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Sky Guard: CapeTown's own sky defence game for one player. A tower stands in the middle of the ground and
 * turns its barrel. Airships cross the sky and let drifters down under canopies; a drifter that lands walks to
 * the tower and takes one of its lives. From the third wave on, fast darts throw a weight at the tower. Hits in
 * the air charge the Pulse, which clears the ground once. A wave is done when the sky and the ground are empty.
 * The rules and the numbers here are our own. Everything runs and stays on this device: the best score and the
 * running game are kept in the encrypted local store, nothing is sent anywhere.
 *
 * The field is W by H units; the screen scales it. Time is in seconds, angles in radians from straight up
 * (to the right is positive).
 */
export const W = 320, H = 460;
/** Where the ground begins, and the point the barrel turns around. */
export const GROUND = 428, TX = W / 2, TY = 402;
export const BARREL = 24, MAX_ANGLE = 1.36;
export const LIVES = 4, MAX_LIVES = 6;
/** One step of the game. Small enough that a shot never jumps over anything. */
export const STEP = 1 / 120;
export const SHOT = { speed: 430, r: 2.5, gap: 0.17, max: 7 };
export const SHIP = { w: 20, h: 8, rows: [46, 82, 118] };
export const DRIFTER = { r: 5.5, top: 16, canopy: 10 };
export const DART = { w: 12, h: 5, y: 158 };
export const WEIGHT = { r: 5, speed: 118 };
/** Air hits that fill the Pulse. */
export const CHARGE = 10;
/** Half the width of the tower's foot: a walker that gets this near has arrived. */
export const FOOT = 15;

export interface Shot { x: number; y: number; vx: number; vy: number }
export interface Ship { x: number; y: number; dir: 1 | -1; colour: number; drop: number }
/** `cut`: the canopy was shot off and it falls. `vy` is its speed down. */
export interface Drifter { x: number; y: number; vy: number; cut: boolean; colour: number }
export interface Walker { x: number }
export interface Dart { x: number; dir: 1 | -1; thrown: boolean; at: number }
export interface Weight { x: number; y: number; vx: number; vy: number }
/** 'ready': the wave waits for a tap; 'play': it runs; 'over': no life left. */
export type Phase = 'ready' | 'play' | 'over';
export interface Game {
  wave: number; score: number; lives: number; phase: Phase;
  angle: number; trigger: boolean; cool: number;
  shots: Shot[]; ships: Ship[]; drifters: Drifter[]; walkers: Walker[]; darts: Dart[]; weights: Weight[];
  /** Still to come in this wave, and seconds until the next one comes. */
  shipsLeft: number; dartsLeft: number; nextShip: number; nextDart: number;
  charge: number;
  /** Shots fired and shots that hit in this wave (for the bonus at its end). */
  fired: number; hit: number;
  /** Seconds the Pulse is still shown. */
  flash: number;
  /** The game as it was when this wave began: this is what is kept. */
  mark: { score: number; lives: number; charge: number };
}
/** What one step or a run of steps did. */
export interface Happened { hits: number; lost: boolean; cleared: boolean; over: boolean; bonus?: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** The numbers of a wave: how many come, how fast, how often. */
export function waveOf(n: number) {
  return {
    ships: Math.min(24, 5 + 2 * n),
    darts: n >= 3 ? Math.min(6, n - 2) : 0,
    atOnce: Math.min(4, 1 + Math.ceil(n / 2)),
    shipSpeed: Math.min(128, 50 + 6 * n),
    fall: Math.min(58, 32 + 2 * n),
    walk: Math.min(30, 15 + n),
    shipGap: Math.max(1.1, 3.1 - 0.18 * n),
    dropGap: Math.max(1.0, 2.5 - 0.1 * n),
  };
}

export function startWave(g: Game, n: number): void {
  const w = waveOf(n);
  g.wave = n; g.phase = 'ready'; g.trigger = false; g.cool = 0; g.flash = 0;
  g.shots = []; g.ships = []; g.drifters = []; g.walkers = []; g.darts = []; g.weights = [];
  g.shipsLeft = w.ships; g.dartsLeft = w.darts; g.nextShip = 0.4; g.nextDart = 6;
  g.fired = 0; g.hit = 0;
  g.mark = { score: g.score, lives: g.lives, charge: g.charge };
}
export function newGame(): Game {
  const g: Game = {
    wave: 1, score: 0, lives: LIVES, phase: 'ready', angle: 0, trigger: false, cool: 0,
    shots: [], ships: [], drifters: [], walkers: [], darts: [], weights: [],
    shipsLeft: 0, dartsLeft: 0, nextShip: 0, nextDart: 0, charge: 0, fired: 0, hit: 0, flash: 0,
    mark: { score: 0, lives: LIVES, charge: 0 },
  };
  startWave(g, 1);
  return g;
}
/** Starts the waiting wave. */
export function begin(g: Game): void { if (g.phase === 'ready') g.phase = 'play'; }
export function setAngle(g: Game, a: number): void { if (Number.isFinite(a)) g.angle = clamp(a, -MAX_ANGLE, MAX_ANGLE); }
/** Turns the barrel towards a point of the field. A point below the barrel's reach turns it as far as it goes. */
export function aimAt(g: Game, x: number, y: number): void {
  const dx = x - TX, dy = TY - y;
  setAngle(g, dy <= 0 ? (dx < 0 ? -MAX_ANGLE : MAX_ANGLE) : Math.atan2(dx, dy));
}
export const tip = (g: Game) => ({ x: TX + Math.sin(g.angle) * BARREL, y: TY - Math.cos(g.angle) * BARREL });
/** One shot, if the barrel is ready for it. */
export function fire(g: Game): boolean {
  if (g.phase !== 'play' || g.cool > 0 || g.shots.length >= SHOT.max) return false;
  const t = tip(g), s = Math.sin(g.angle), c = Math.cos(g.angle);
  g.shots.push({ x: t.x, y: t.y, vx: s * SHOT.speed, vy: -c * SHOT.speed });
  g.cool = SHOT.gap; g.fired++;
  return true;
}
/** The Pulse: clears every walker off the ground. It must be full, and there must be someone to clear. */
export function pulse(g: Game): boolean {
  if (g.phase !== 'play' || g.charge < CHARGE || !g.walkers.length) return false;
  g.score += 3 * g.walkers.length;
  g.walkers = []; g.charge = 0; g.flash = 0.45;
  return true;
}

const near = (ax: number, ay: number, bx: number, by: number, r: number) => (ax - bx) ** 2 + (ay - by) ** 2 <= r * r;
function loseLife(g: Game, out: Happened): void {
  g.lives--; out.lost = true;
  if (g.lives <= 0) { g.lives = 0; g.phase = 'over'; g.trigger = false; out.over = true; }
}

/** Moves the game on by one STEP. `rnd` gives the numbers of chance (0 to 1). */
export function step(g: Game, rnd: () => number = Math.random, out: Happened = { hits: 0, lost: false, cleared: false, over: false }): Happened {
  if (g.phase !== 'play') return out;
  const dt = STEP, w = waveOf(g.wave);
  g.cool = Math.max(0, g.cool - dt); g.flash = Math.max(0, g.flash - dt);
  if (g.trigger) fire(g);

  // New airships and darts come in from a side.
  g.nextShip -= dt;
  if (g.shipsLeft > 0 && g.nextShip <= 0 && g.ships.length < w.atOnce) {
    const dir = rnd() < 0.5 ? 1 : -1;
    g.ships.push({ x: dir > 0 ? -SHIP.w : W + SHIP.w, y: SHIP.rows[Math.floor(rnd() * SHIP.rows.length) % SHIP.rows.length], dir, colour: Math.floor(rnd() * 6) % 6, drop: 0.5 + rnd() * w.dropGap });
    g.shipsLeft--; g.nextShip = w.shipGap * (0.7 + rnd() * 0.6);
  }
  g.nextDart -= dt;
  if (g.dartsLeft > 0 && g.nextDart <= 0 && !g.darts.length) {
    const dir = rnd() < 0.5 ? 1 : -1;
    g.darts.push({ x: dir > 0 ? -DART.w : W + DART.w, dir, thrown: false, at: 60 + rnd() * 50 });
    g.dartsLeft--; g.nextDart = 5 + rnd() * 4;
  }

  for (let i = g.ships.length - 1; i >= 0; i--) {
    const s = g.ships[i];
    s.x += s.dir * w.shipSpeed * dt; s.drop -= dt;
    // Nothing is let down over the tower itself or at the very edge.
    if (s.drop <= 0 && s.x > 16 && s.x < W - 16 && Math.abs(s.x - TX) > 30) {
      g.drifters.push({ x: s.x, y: s.y + SHIP.h + DRIFTER.top, vy: w.fall, cut: false, colour: s.colour });
      s.drop = w.dropGap * (0.6 + rnd() * 0.8);
    }
    if ((s.dir > 0 && s.x > W + SHIP.w) || (s.dir < 0 && s.x < -SHIP.w)) g.ships.splice(i, 1);
  }
  for (let i = g.darts.length - 1; i >= 0; i--) {
    const d = g.darts[i];
    d.x += d.dir * 165 * dt;
    // The weight is thrown before the dart reaches the tower, straight at it.
    if (!d.thrown && (TX - d.x) * d.dir <= d.at && (TX - d.x) * d.dir > 0) {
      const dx = TX - d.x, dy = TY - 6 - DART.y, len = Math.hypot(dx, dy);
      g.weights.push({ x: d.x, y: DART.y + DART.h, vx: dx / len * WEIGHT.speed, vy: dy / len * WEIGHT.speed });
      d.thrown = true;
    }
    if ((d.dir > 0 && d.x > W + DART.w) || (d.dir < 0 && d.x < -DART.w)) g.darts.splice(i, 1);
  }
  for (let i = g.drifters.length - 1; i >= 0; i--) {
    const d = g.drifters[i];
    if (d.cut) d.vy += 420 * dt;
    d.y += d.vy * dt;
    if (d.y + DRIFTER.r >= GROUND) { g.drifters.splice(i, 1); if (!d.cut) g.walkers.push({ x: d.x }); }
  }
  for (let i = g.walkers.length - 1; i >= 0; i--) {
    const k = g.walkers[i];
    k.x += Math.sign(TX - k.x) * w.walk * dt;
    if (Math.abs(k.x - TX) <= FOOT) { g.walkers.splice(i, 1); loseLife(g, out); }
  }
  for (let i = g.weights.length - 1; i >= 0; i--) {
    const k = g.weights[i];
    k.x += k.vx * dt; k.y += k.vy * dt;
    if (near(k.x, k.y, TX, TY - 6, 12) || k.y >= GROUND) { g.weights.splice(i, 1); if (k.y < GROUND) loseLife(g, out); }
  }

  for (let i = g.shots.length - 1; i >= 0; i--) {
    const s = g.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.x < -4 || s.x > W + 4 || s.y < -4 || s.y > GROUND) { g.shots.splice(i, 1); continue; }
    let points = 0;
    const wi = g.weights.findIndex((k) => near(s.x, s.y, k.x, k.y, WEIGHT.r + SHOT.r));
    if (wi >= 0) { g.weights.splice(wi, 1); points = 20; }
    if (!points) {
      const di = g.drifters.findIndex((d) => near(s.x, s.y, d.x, d.y, DRIFTER.r + SHOT.r));
      if (di >= 0) { g.drifters.splice(di, 1); points = 8; }
    }
    if (!points) {
      const d = g.drifters.find((k) => !k.cut && near(s.x, s.y, k.x, k.y - DRIFTER.top, DRIFTER.canopy + SHOT.r) && s.y <= k.y - DRIFTER.top + 3);
      if (d) { d.cut = true; points = 5; }
    }
    if (!points) {
      const ti = g.darts.findIndex((d) => Math.abs(s.x - d.x) <= DART.w + SHOT.r && Math.abs(s.y - DART.y) <= DART.h + SHOT.r);
      if (ti >= 0) { g.darts.splice(ti, 1); points = 15; }
    }
    if (!points) {
      const si = g.ships.findIndex((k) => Math.abs(s.x - k.x) <= SHIP.w + SHOT.r && Math.abs(s.y - k.y) <= SHIP.h + SHOT.r);
      if (si >= 0) { g.ships.splice(si, 1); points = 10; }
    }
    if (points) { g.shots.splice(i, 1); g.score += points; g.hit++; out.hits++; g.charge = Math.min(CHARGE, g.charge + 1); }
  }

  if (g.phase === 'play' && !g.shipsLeft && !g.dartsLeft && !g.ships.length && !g.darts.length && !g.drifters.length && !g.walkers.length && !g.weights.length) {
    // The wave is done: points for it and for good aim, and one life back.
    const bonus = 50 + Math.round(50 * (g.fired ? Math.min(1, g.hit / g.fired) : 0));
    g.score += bonus; out.bonus = bonus; out.cleared = true;
    g.lives = Math.min(MAX_LIVES, g.lives + 1);
    startWave(g, g.wave + 1);
  }
  return out;
}

/** Runs the game for `seconds` (in whole steps; what is left over is returned for the next call). */
export function run(g: Game, seconds: number, rnd: () => number = Math.random, out: Happened = { hits: 0, lost: false, cleared: false, over: false }): number {
  while (seconds >= STEP && g.phase === 'play') { step(g, rnd, out); seconds -= STEP; }
  return g.phase === 'play' ? seconds : 0;
}

// ---- kept on this device ----
/** What is stored: the best score, and the running game as it was when its wave began. */
interface Kept { best: number; game?: { wave: number; score: number; lives: number; charge: number } }
const KEY = 'skyguard';
const whole = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
/** Stored data is read like anything from outside: a game that is not a real one is dropped. */
export function gameFrom(k: { wave?: unknown; score?: unknown; lives?: unknown; charge?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.wave, 1, 9999) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, Number.MAX_SAFE_INTEGER) || !whole(k.charge, 0, CHARGE)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives; g.charge = k.charge;
  startWave(g, k.wave);
  return g;
}
export interface SkyGuardState { best: number; game?: Game }
export async function loadSkyGuard(): Promise<SkyGuardState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, Number.MAX_SAFE_INTEGER) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one whose first wave is not done yet, is not kept. A running wave starts again from its beginning. */
export async function saveSkyGuard(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && g.wave > 1) k.game = { wave: g.wave, score: g.mark.score, lives: g.mark.lives, charge: g.mark.charge };
  await secureSet(KEY, k);
}

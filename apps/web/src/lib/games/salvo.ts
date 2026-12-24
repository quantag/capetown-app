// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Salvo, a turn-based artillery battle. Two teams of three oddballs (goofy little creatures of our own) stand
 * on a hill above the water and take turns: walk a little, aim, choose the power, fire. Every blast takes a
 * bite out of the hill and throws whoever is near; who falls into the water is out. The team that still has
 * somebody standing wins. One player against the computer (three strengths), or two players at one device.
 *
 * Everything here is our own: the rules, the numbers, the land (made from a number by `heights`) and the
 * computer's play. The game moves in fixed steps of DT, so the same shot on the same land always ends the same
 * way; the computer's choices and the wind come from one `rnd`, which a challenge feeds from its seed.
 */
export const W = 600, H = 440, WATER = H - 20, R = 8, DT = 1 / 120;
export const GRAV = 420, VMAX = 520, WINDACC = 110, WALK = 110, SPEED = 46, TEAM = 3, HP = 100;
export const MIN_POWER = 0.12, MIN_ANGLE = -0.35, MAX_ANGLE = Math.PI + 0.35;
export type Mode = 'easy' | 'medium' | 'hard' | 'two';
export const MODES: { id: Mode; name: string }[] = [{ id: 'easy', name: 'Easy' }, { id: 'medium', name: 'Medium' }, { id: 'hard', name: 'Hard' }, { id: 'two', name: 'Two players' }];
export const isMode = (m: unknown): m is Mode => MODES.some((x) => x.id === m);
/** The rocket bends with the wind and bursts where it lands. The bomb bounces and bursts after three seconds. The crusher is a heavy rocket; each team has two. */
export const WEAPONS = [
  { name: 'Rocket', r: 30, dmg: 45, wind: 1, fuse: 0, ammo: 0 },
  { name: 'Bomb', r: 34, dmg: 55, wind: 0, fuse: 3, ammo: 0 },
  { name: 'Crusher', r: 50, dmg: 75, wind: 0.5, fuse: 0, ammo: 2 },
] as const;
export type WeaponId = 0 | 1 | 2;

export interface Unit { team: 0 | 1; x: number; y: number; vx: number; vy: number; hp: number; air: boolean; dead: boolean }
export interface Shot { x: number; y: number; vx: number; vy: number; w: WeaponId; t: number; by: number }
export type Phase = 'aim' | 'fly' | 'settle' | 'over';
export interface Game {
  mode: Mode;
  /** Played with somebody over the network (mode 'two'): the one team that is played at this device. The other team's shots come in from outside. */
  seat?: 0 | 1;
  /** The number the land was made from, and every hole blown into it since (x, y, radius, one after the other). */
  land: number; craters: number[];
  /** Which cells are ground (1), W by H; made from `land` and `craters`. `top` is the first outline, for drawing. */
  mask: Uint8Array; top: Int16Array;
  units: Unit[];
  /** Turns begun so far, whose turn it is, which unit acts, and the unit each team used last. */
  turn: number; team: 0 | 1; who: number; last: [number, number];
  /** -1 (hard to the left) to 1 (hard to the right). */
  wind: number;
  phase: Phase;
  /** What each team aimed last: the angle (0 is right, π/2 straight up, π left), the power (0 to 1), the weapon, crushers left. */
  angle: [number, number]; power: [number, number]; weapon: [WeaponId, WeaponId]; ammo: [number, number];
  /** How far the acting unit may still walk this turn. */
  walk: number;
  shot?: Shot;
  /** The shot of this turn, once it is fired: a game put away after that plays the same shot again. */
  fired?: [number, number, WeaponId];
  /** The game as it stood when that shot was fired: what is put away until the turn is over. */
  kept?: Kept;
  wait: number;
  /** 0 or 1: that team won; -1: nobody is left. */
  winner?: 0 | 1 | -1;
  /** Harm team 0 has done to team 1 (for the score). */
  dealt: number;
  /** The computer's turn: what it is doing and what it decided. */
  ai: { stage: 0 | 1 | 2 | 3; t: number; walked: boolean; dir: number; left: number; a: number; p: number; w: WeaponId };
  /** Only for the picture: blasts and splashes that fade, and the numbers that float up from a hit. */
  fx: { x: number; y: number; r: number; t: number; water?: boolean }[];
  pops: { x: number; y: number; n: number; t: number; team: 0 | 1 }[];
}
export interface Happened { fired?: boolean; boom?: boolean; bounce?: boolean; hurt?: boolean; died?: number; splash?: boolean; turn?: boolean; over?: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** A small generator of our own for the land, so that one number always gives one hill. */
export function numbers(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The outline of the hill: for every x the first row that is ground. A few waves of different length laid over each other. */
export function heights(land: number): Int16Array {
  const r = numbers(land), top = new Int16Array(W);
  const waves = [[0.7 + r() * 0.9, 62 + r() * 26], [2 + r() * 1.6, 26 + r() * 16], [4.5 + r() * 3, 9 + r() * 8], [9 + r() * 6, 3 + r() * 4]].map(([f, amp]) => ({ f, amp, ph: r() * Math.PI * 2 }));
  const mid = 236 + r() * 30;
  for (let x = 0; x < W; x++) {
    let y = mid;
    for (const w of waves) y += Math.sin(x / W * Math.PI * 2 * w.f + w.ph) * w.amp;
    top[x] = Math.round(clamp(y, 118, WATER - 44));
  }
  return top;
}
function carve(mask: Uint8Array, x: number, y: number, r: number) {
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(H - 1, Math.ceil(y + r));
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) if ((xx + 0.5 - x) ** 2 + (yy + 0.5 - y) ** 2 <= r * r) mask[yy * W + xx] = 0;
}
function build(land: number, craters: number[]): { mask: Uint8Array; top: Int16Array } {
  const top = heights(land), mask = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) for (let y = top[x]; y < H; y++) mask[y * W + x] = 1;
  for (let i = 0; i + 2 < craters.length; i += 3) carve(mask, craters[i], craters[i + 1], craters[i + 2]);
  return { mask, top };
}
export const solid = (g: Pick<Game, 'mask'>, x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y); return xi >= 0 && xi < W && yi >= 0 && yi < H && g.mask[yi * W + xi] === 1; };

const fresh = (): Game['ai'] => ({ stage: 0, t: 0, walked: false, dir: 0, left: 0, a: 0, p: 0, w: 0 });
export function newGame(mode: Mode, rnd: () => number = Math.random): Game {
  const land = Math.floor(rnd() * 0x7fffffff), { mask, top } = build(land, []);
  // Six places across the hill, the teams in turn, so that nobody starts in a camp of their own.
  const first = rnd() < 0.5 ? 0 : 1, units: Unit[] = [];
  for (let i = 0; i < TEAM * 2; i++) {
    const x = Math.round(34 + i * 92 + rnd() * 44);
    units.push({ team: ((i + first) % 2) as 0 | 1, x, y: top[x] - R, vx: 0, vy: 0, hp: HP, air: false, dead: false });
  }
  const g: Game = { mode, land, craters: [], mask, top, units, turn: 0, team: 1, who: 0, last: [-1, -1], wind: 0, phase: 'settle', angle: [Math.PI / 4, Math.PI * 3 / 4], power: [0.55, 0.55], weapon: [0, 0], ammo: [WEAPONS[2].ammo, WEAPONS[2].ammo], walk: 0, wait: 0, dealt: 0, ai: fresh(), fx: [], pops: [] };
  nextTurn(g, rnd, {});
  return g;
}
export const alive = (g: Game, team: 0 | 1) => g.units.filter((u) => u.team === team && !u.dead);
export const teamHp = (g: Game, team: 0 | 1) => alive(g, team).reduce((s, u) => s + u.hp, 0);
/** Whether a person plays the turn that is on now. */
export const human = (g: Game) => g.phase === 'aim' && (g.mode === 'two' ? g.seat === undefined || g.seat === g.team : g.team === 0);
/** The result against the computer: the harm done, and for a win 300 more, what is left of the team, and something for a short game. */
export function scoreOf(g: Game): number {
  const won = g.phase === 'over' && g.winner === 0;
  return Math.min(SCORE_MAX, g.dealt + (won ? 300 + teamHp(g, 0) + Math.max(0, 200 - 10 * Math.ceil(g.turn / 2)) : 0));
}
export const SCORE_MAX = TEAM * HP * 2 + 500;

/** The next turn: the other team (when it has anybody), its next unit in the row, a new wind. Or the end. */
function nextTurn(g: Game, rnd: () => number, out: Happened) {
  const a = alive(g, 0).length, b = alive(g, 1).length;
  g.shot = undefined; g.fired = undefined; g.kept = undefined;
  if (!a || !b) { g.phase = 'over'; g.winner = a ? 0 : b ? 1 : -1; out.over = true; return; }
  g.team = (1 - g.team) as 0 | 1;
  let i = g.last[g.team];
  do i = (i + 1) % g.units.length; while (g.units[i].team !== g.team || g.units[i].dead);
  g.who = g.last[g.team] = i;
  g.wind = Math.round((rnd() * 2 - 1) * 10) / 10;
  g.walk = WALK; g.turn++; g.phase = 'aim'; g.ai = fresh();
  if (g.weapon[g.team] === 2 && !g.ammo[g.team]) g.weapon[g.team] = 0;
  out.turn = true;
}

export function setAim(g: Game, a: number, p: number): void {
  if (g.phase !== 'aim' || !Number.isFinite(a) || !Number.isFinite(p)) return;
  g.angle[g.team] = clamp(a, MIN_ANGLE, MAX_ANGLE); g.power[g.team] = clamp(p, MIN_POWER, 1);
}
export function setWeapon(g: Game, w: WeaponId): boolean {
  if (g.phase !== 'aim' || !WEAPONS[w] || (w === 2 && !g.ammo[g.team])) return false;
  g.weapon[g.team] = w; return true;
}
/** One step of walking for the acting unit: up a low step, down a low one, or off an edge. False when it cannot go. */
export function walk(g: Game, dir: number, dt: number): boolean {
  const u = g.units[g.who];
  if (g.phase !== 'aim' || !dir || u.dead || u.air || g.walk <= 0) return false;
  const d = Math.sign(dir), dx = Math.min(g.walk, SPEED * dt), nx = u.x + d * dx;
  if (nx < R + 2 || nx > W - R - 2) return false;
  for (let up = 0; up <= 5; up++) {
    const ny = u.y - up;
    if (solid(g, nx, ny + R) || solid(g, nx, ny) || solid(g, nx + d * R * 0.7, ny - 2)) continue;
    u.x = nx; u.y = ny; g.walk -= dx;
    let down = 0;
    while (down < 7 && !solid(g, u.x, u.y + R + 1)) { u.y++; down++; }
    if (down === 7) { u.y -= 7; u.air = true; u.vx = d * SPEED * 0.6; u.vy = 0; }
    if ((d > 0) !== (Math.cos(g.angle[g.team]) >= 0)) g.angle[g.team] = Math.PI - g.angle[g.team];
    return true;
  }
  return false;
}
function muzzle(g: Game, a: number, p: number, w: WeaponId): Shot {
  const u = g.units[g.who], v = clamp(p, MIN_POWER, 1) * VMAX;
  return { x: u.x + Math.cos(a) * (R + 5), y: u.y - 2 - Math.sin(a) * (R + 5), vx: Math.cos(a) * v, vy: -Math.sin(a) * v, w, t: 0, by: g.who };
}
/** Fire what the acting team has aimed. */
export function fire(g: Game, out: Happened = {}): boolean {
  const u = g.units[g.who], t = g.team;
  if (g.phase !== 'aim' || u.dead || u.air) return false;
  const w = g.weapon[t] === 2 && !g.ammo[t] ? 0 : g.weapon[t];
  if (w === 2) g.ammo[t]--;
  g.shot = muzzle(g, g.angle[t], g.power[t], w);
  g.fired = [g.angle[t], g.power[t], w];
  g.kept = snap(g);
  g.phase = 'fly'; out.fired = true;
  return true;
}

const FLY = 0, BOOM = 1, GONE = 2, BOUNCE = 3;
/** Moves a shot on by `h` seconds. The same code flies the real shot and the ones the computer tries in its head. */
function advance(g: Game, s: Shot, h: number): number {
  const w = WEAPONS[s.w];
  s.t += h;
  s.vx += g.wind * WINDACC * w.wind * h; s.vy += GRAV * h;
  const ox = s.x, oy = s.y;
  s.x += s.vx * h; s.y += s.vy * h;
  if (w.fuse && s.t >= w.fuse) return BOOM;
  if (s.x < -80 || s.x > W + 80 || s.y > WATER + 3) return GONE;
  if (!w.fuse) for (let i = 0; i < g.units.length; i++) { const u = g.units[i]; if (!u.dead && (i !== s.by || s.t > 0.3) && (u.x - s.x) ** 2 + (u.y - s.y) ** 2 < (R + 2) ** 2) return BOOM; }
  if (!solid(g, s.x, s.y)) return FLY;
  if (!w.fuse) { s.x = ox; s.y = oy; return BOOM; }
  const hx = solid(g, s.x, oy), hy = solid(g, ox, s.y), fast = Math.hypot(s.vx, s.vy) > 80;
  s.x = ox; s.y = oy;
  if (hx || !hy) s.vx = -s.vx * 0.45;
  if (hy || !hx) { s.vy = -s.vy * 0.45; s.vx *= 0.8; }
  return fast ? BOUNCE : FLY;
}
/** What a blast of this weapon does to a unit whose middle is `d` away from it. */
export function harm(d: number, w: WeaponId): number {
  const reach = WEAPONS[w].r + R;
  return d >= reach ? 0 : Math.max(1, Math.round(WEAPONS[w].dmg * Math.min(1, 1.25 * (1 - d / reach))));
}
function explode(g: Game, x: number, y: number, w: WeaponId, out: Happened) {
  const r = WEAPONS[w].r, by = g.units[g.shot?.by ?? g.who]?.team;
  carve(g.mask, x, y, r); g.craters.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, r);
  g.fx.push({ x, y, r, t: 0 });
  for (const u of g.units) {
    if (u.dead) continue;
    const dx = u.x - x, dy = u.y - y, d = Math.hypot(dx, dy), n = harm(d, w);
    if (!n) continue;
    const took = Math.min(u.hp, n), k = 1 - d / (r + R);
    if (by === 0 && u.team === 1) g.dealt += took;
    u.hp -= took; out.hurt = true;
    g.pops.push({ x: u.x, y: u.y - R - 6, n: took, t: 0, team: u.team });
    if (u.hp <= 0) { u.dead = true; out.died = (out.died ?? 0) + 1; g.fx.push({ x: u.x, y: u.y, r: 13, t: 0 }); continue; }
    const push = 120 + 190 * k;
    u.vx += (d > 0.5 ? dx / d : 0) * push; u.vy += (d > 0.5 ? dy / d : -1) * push - 70 * k; u.air = true;
  }
  out.boom = true;
}
/** Units that have no ground under them fall, and those a blast threw fly until they land. Into the water is out. */
function moveUnits(g: Game, out: Happened) {
  for (const u of g.units) {
    if (u.dead) continue;
    if (!u.air) { if (!solid(g, u.x, u.y + R + 1)) { u.air = true; u.vx = 0; u.vy = 0; } else continue; }
    u.vy += GRAV * DT;
    let nx = u.x + u.vx * DT; const ny = u.y + u.vy * DT;
    if (nx < R || nx > W - R) { nx = clamp(nx, R, W - R); u.vx = 0; }
    if (u.vx && solid(g, nx + Math.sign(u.vx) * R, u.y)) { nx = u.x; u.vx = -u.vx * 0.3; }
    if (u.vy < 0 && solid(g, nx, ny - R)) { u.vy = 0; u.x = nx; continue; }
    u.x = nx; u.y = ny;
    if (u.vy >= 0 && solid(g, u.x, u.y + R)) {
      let lift = 0;
      while (lift < 12 && solid(g, u.x, u.y + R)) { u.y--; lift++; }
      u.y = Math.round(u.y); u.air = false; u.vx = 0; u.vy = 0;
    } else if (u.y > WATER - 2) {
      u.dead = true; u.hp = 0; out.splash = true; out.died = (out.died ?? 0) + 1;
      g.fx.push({ x: u.x, y: WATER, r: 16, t: 0, water: true });
    }
  }
}

// ---- the computer ----
/** Where a shot with this aim would burst, or undefined when it flies away. Nothing in the game changes. */
function land(g: Game, a: number, p: number, w: WeaponId): { x: number; y: number } | undefined {
  const s = muzzle(g, a, p, w);
  for (let i = 0; i < 9 / DT * 2; i++) { const c = advance(g, s, DT / 2); if (c === BOOM) return s; if (c === GONE) return undefined; }
  return undefined;
}
function rate(g: Game, at: { x: number; y: number } | undefined, w: WeaponId): number {
  if (!at) return -9;
  const me = g.units[g.who]; let sum = 0, near = 1e9;
  for (const u of g.units) {
    if (u.dead) continue;
    const d = Math.hypot(u.x - at.x, u.y - at.y), n = Math.min(u.hp, harm(d, w));
    if (u.team !== me.team) { near = Math.min(near, d); sum += n + (n >= u.hp ? 25 : 0); }
    else sum -= n * (u === me ? 1.8 : 1.5) + (n >= u.hp ? 40 : 0);
  }
  return sum !== 0 ? sum : -near / 100;
}
/** The best shot the acting unit has from where it stands. Easy knows only the rocket. */
export function bestShot(g: Game): { a: number; p: number; w: WeaponId; score: number } {
  let best = { a: Math.PI / 2, p: 0.5, w: 0 as WeaponId, score: -1e9 };
  const look = (w: WeaponId, need: number) => {
    let top = { a: 0, p: 0, w, score: -1e9 };
    for (let i = 0; i <= 44; i++) for (let j = 0; j <= 16; j++) {
      const a = 0.12 + i * (Math.PI - 0.24) / 44, p = 0.2 + j * 0.05, sc = rate(g, land(g, a, p, w), w);
      if (sc > top.score) top = { a, p, w, score: sc };
    }
    if (top.score > best.score + need) best = top;
  };
  look(0, 0);
  if (g.mode !== 'easy') { look(1, 4); if (g.ammo[g.team]) look(2, 22); }
  return best;
}
const MISS: Record<Mode, [number, number]> = { easy: [0.34, 0.24], medium: [0.13, 0.09], hard: [0.035, 0.025], two: [0, 0] };
function think(g: Game, rnd: () => number, out: Happened) {
  const ai = g.ai, u = g.units[g.who];
  if (u.air) return;
  ai.t += DT;
  if (ai.stage === 0) {
    if (ai.t < 0.7) return;
    const b = bestShot(g);
    // Nothing to hit from here: go towards the nearest of the others first, once.
    if (b.score <= 0 && !ai.walked && g.walk > 10) {
      let to = u.x, far = 1e9;
      for (const o of g.units) if (!o.dead && o.team !== u.team && Math.abs(o.x - u.x) < far) { far = Math.abs(o.x - u.x); to = o.x; }
      ai.walked = true; ai.stage = 1; ai.dir = Math.sign(to - u.x) || 1; ai.left = Math.min(70, Math.max(0, far - 60)); ai.t = 0;
      return;
    }
    const [ea, ep] = MISS[g.mode];
    ai.a = clamp(b.a + (rnd() - 0.5) * ea, 0.05, Math.PI - 0.05); ai.p = clamp(b.p + (rnd() - 0.5) * ep, 0.15, 1); ai.w = b.w;
    setWeapon(g, ai.w); ai.stage = 2; ai.t = 0;
  } else if (ai.stage === 1) {
    const x = u.x;
    if (ai.left > 0 && walk(g, ai.dir, DT)) ai.left -= Math.abs(u.x - x); else { ai.stage = 0; ai.t = 0.4; }
  } else if (ai.stage === 2) {
    const t = g.team, da = ai.a - g.angle[t], dp = ai.p - g.power[t];
    g.angle[t] += clamp(da, -2.4 * DT, 2.4 * DT); g.power[t] += clamp(dp, -1.1 * DT, 1.1 * DT);
    if (Math.abs(da) < 1e-3 && Math.abs(dp) < 1e-3) { g.angle[t] = ai.a; g.power[t] = ai.p; ai.stage = 3; ai.t = 0; }
  } else if (ai.t > 0.3) fire(g, out);
}

/** One step of DT. */
export function step(g: Game, rnd: () => number = Math.random, out: Happened = {}): Happened {
  for (const f of g.fx) f.t += DT;
  for (const p of g.pops) p.t += DT;
  if (g.fx.length && g.fx[0].t > 0.6) g.fx.shift();
  if (g.pops.length && g.pops[0].t > 1.3) g.pops.shift();
  moveUnits(g, out);
  if (g.phase === 'aim') {
    if (g.units[g.who].dead) { g.phase = 'settle'; g.wait = 0.6; }
    else if (g.mode !== 'two' && !human(g)) think(g, rnd, out);
  } else if (g.phase === 'fly' && g.shot) {
    const s = g.shot;
    for (let i = 0; i < 2 && g.phase === 'fly'; i++) {
      const c = advance(g, s, DT / 2);
      if (c === BOUNCE) out.bounce = true;
      else if (c === BOOM) { explode(g, s.x, s.y, s.w, out); g.shot = undefined; g.phase = 'settle'; g.wait = 0.9; }
      else if (c === GONE) { if (s.y > WATER && s.x > 0 && s.x < W) { out.splash = true; g.fx.push({ x: s.x, y: WATER, r: 10, t: 0, water: true }); } g.shot = undefined; g.phase = 'settle'; g.wait = 0.6; }
    }
  } else if (g.phase === 'settle') {
    if (g.units.some((u) => !u.dead && u.air)) g.wait = Math.max(g.wait, 0.35);
    else if ((g.wait -= DT) <= 0) nextTurn(g, rnd, out);
  }
  return out;
}
/** Moves the game on by `seconds` in whole steps; what is left over comes back, for the next call. */
export function run(g: Game, seconds: number, rnd: () => number = Math.random, out: Happened = {}): number {
  let left = seconds;
  while (left >= DT) { step(g, rnd, out); left -= DT; }
  return left;
}
/** A copy of a game that shares nothing with it, to try something out on. */
export function cloneGame(g: Game): Game {
  return { ...g, craters: [...g.craters], mask: g.mask.slice(), units: g.units.map((u) => ({ ...u })), last: [...g.last], angle: [...g.angle], power: [...g.power], weapon: [...g.weapon], ammo: [...g.ammo], shot: g.shot && { ...g.shot }, ai: { ...g.ai }, fx: [], pops: [], kept: undefined };
}
/** Plays a fired shot to its end at once: until the next turn begins or the game is over. */
export function settle(g: Game, rnd: () => number): void {
  for (let i = 0; i < 60 / DT && (g.phase === 'fly' || g.phase === 'settle'); i++) step(g, rnd);
}
/** The first stretch of the way the aimed shot will take, for the dots in front of the barrel. */
export function preview(g: Game, n = 9, every = 0.055): { x: number; y: number }[] {
  const t = g.team, s = muzzle(g, g.angle[t], g.power[t], g.weapon[t]), pts: { x: number; y: number }[] = [];
  const wind = g.wind; g.wind = 0;
  for (let i = 0; i < n; i++) { let c = FLY; for (let k = 0; k < every / (DT / 2) && c === FLY; k++) c = advance(g, s, DT / 2); if (c !== FLY) break; pts.push({ x: s.x, y: s.y }); }
  g.wind = wind;
  return pts;
}

// ---- kept on this device ----
/** A game as it is put away: plain numbers. Flying things are not kept; a shot that was fired is played again. */
export interface Kept { mode: Mode; land: number; craters: number[]; units: [number, number, number, number][]; turn: number; team: number; who: number; last: number[]; wind: number; walk: number; angle: number[]; power: number[]; weapon: number[]; ammo: number[]; dealt: number; fired?: number[] }
export function keptOf(g: Game): Kept | undefined {
  return g.phase === 'aim' ? snap(g) : g.phase === 'over' ? undefined : g.kept;
}
function snap(g: Game): Kept {
  return { mode: g.mode, land: g.land, craters: [...g.craters], units: g.units.map((u) => [u.team, Math.round(u.x * 10) / 10, Math.round(u.y * 10) / 10, u.dead ? 0 : u.hp]), turn: g.turn, team: g.team, who: g.who, last: [...g.last], wind: g.wind, walk: Math.round(g.walk), angle: [...g.angle], power: [...g.power], weapon: [...g.weapon], ammo: [...g.ammo], dealt: g.dealt, fired: g.fired ? [...g.fired] : undefined };
}
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const pair = (v: unknown, lo: number, hi: number, whole = false): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((x) => num(x, lo, hi) && (!whole || Number.isInteger(x)));
/** Reads a game that was put away; anything that is not a game of ours gives undefined. */
export function gameFrom(k: unknown, ended = false): Game | undefined {
  const s = k as Partial<Kept> | undefined;
  if (!s || typeof s !== 'object' || !isMode(s.mode) || !num(s.land, 0, 0x7fffffff) || !Number.isInteger(s.land)) return undefined;
  if (!Array.isArray(s.craters) || s.craters.length % 3 || s.craters.length > 3 * 400 || !s.craters.every((v, i) => num(v, i % 3 === 2 ? 1 : -100, i % 3 === 2 ? 60 : W + 100))) return undefined;
  if (!Array.isArray(s.units) || s.units.length !== TEAM * 2) return undefined;
  const units: Unit[] = [];
  for (const u of s.units) {
    if (!Array.isArray(u) || u.length !== 4 || (u[0] !== 0 && u[0] !== 1) || !num(u[1], R, W - R) || !num(u[2], -200, H) || !num(u[3], 0, HP) || !Number.isInteger(u[3])) return undefined;
    units.push({ team: u[0], x: u[1], y: u[2], vx: 0, vy: 0, hp: u[3], air: false, dead: u[3] === 0 });
  }
  if (units.filter((u) => u.team === 0).length !== TEAM) return undefined;
  if (!num(s.turn, 1, 10_000) || (s.team !== 0 && s.team !== 1) || !num(s.who, 0, units.length - 1) || !Number.isInteger(s.who) || units[s.who].team !== s.team || (units[s.who].dead && !ended)) return undefined;
  if (!pair(s.last, -1, units.length - 1, true) || !num(s.wind, -1, 1) || !num(s.walk, 0, WALK) || !pair(s.angle, MIN_ANGLE, MAX_ANGLE) || !pair(s.power, MIN_POWER, 1) || !pair(s.weapon, 0, 2, true) || !pair(s.ammo, 0, WEAPONS[2].ammo, true) || !num(s.dealt, 0, TEAM * HP)) return undefined;
  if (!ended && (!units.some((u) => u.team === 0 && !u.dead) || !units.some((u) => u.team === 1 && !u.dead))) return undefined;
  const g: Game = { mode: s.mode, land: s.land, craters: [...s.craters], ...build(s.land, s.craters), units, turn: Math.round(s.turn), team: s.team, who: s.who, last: [s.last[0], s.last[1]], wind: s.wind, phase: 'aim', angle: [s.angle[0], s.angle[1]], power: [s.power[0], s.power[1]], weapon: [s.weapon[0] as WeaponId, s.weapon[1] as WeaponId], ammo: [s.ammo[0], s.ammo[1]], walk: s.walk, wait: 0, dealt: Math.round(s.dealt), ai: fresh(), fx: [], pops: [] };
  const f = s.fired;
  if (f !== undefined) {
    if (!Array.isArray(f) || f.length !== 3 || !num(f[0], MIN_ANGLE, MAX_ANGLE) || !num(f[1], MIN_POWER, 1) || (f[2] !== 0 && f[2] !== 1 && f[2] !== 2)) return undefined;
    g.shot = muzzle(g, f[0], f[1], f[2]); g.fired = [f[0], f[1], f[2]]; g.phase = 'fly';
  }
  return g;
}
const KEY = 'salvo';
export type Bests = Partial<Record<Mode, number>>;
export interface SalvoState { best: Bests; mode: Mode; game?: Game }
export async function loadSalvo(): Promise<SalvoState> {
  const k = await secureGet<{ best?: unknown; mode?: unknown; game?: unknown }>(KEY).catch(() => undefined);
  const best: Bests = {};
  if (k?.best && typeof k.best === 'object') for (const m of MODES) { const v = (k.best as Record<string, unknown>)[m.id]; if (m.id !== 'two' && num(v, 0, SCORE_MAX) && Number.isInteger(v)) best[m.id] = v; }
  return { best, mode: isMode(k?.mode) ? k.mode : 'medium', game: gameFrom(k?.game) };
}
export async function saveSalvo(best: Bests, mode: Mode, kept: Kept | undefined): Promise<void> {
  await secureSet(KEY, { best, mode, game: kept });
}

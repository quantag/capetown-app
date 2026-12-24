// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Rotors, the helicopter game for one player: the rules, with no picture and no browser in them.
 *
 * An island of 1024 x 1024 units, made from a number, so everybody gets the same five islands. You fly a small
 * helicopter from your pad, knock out the marked targets (radar dishes and fuel stores) of the tin army that
 * guards them with gun towers, tanks and drones, and land on the pad again. Hills hide you: a gun that cannot
 * see you does not shoot. Time runs in fixed steps and nothing is left to chance once the island is made, so the
 * same hands give the same flight.
 *
 * Angles: 0 looks along +x, a growing angle turns to the right as the pilot sees it (y grows to the right of x).
 */
export const N = 1024;
const M = N - 1;
/** One step of a height byte, in units. */
export const HS = 0.3;
export const STEP = 1 / 60;
export const MAX_LIVES = 3;
export const ARMOUR = 100;
export const ROCKETS = 8;
/** How far above the ground the skids stay. */
export const CLEAR = 2.2;
export const CEILING = 105;
const EDGE = 70;
export const LOCK_RANGE = 150;
const LOCK_CONE = 0.21;
export const PAD_R = 11;
export const SCORE_MAX = 100_000;

export type Kind = 'tower' | 'tank' | 'drone' | 'radar' | 'depot';
interface Sort { hp: number; r: number; tall: number; points: number; range: number; reload: number; speed: number; harm: number; lead: number }
export const KINDS: Record<Kind, Sort> = {
  tower: { hp: 14, r: 4.2, tall: 7, points: 100, range: 185, reload: 2.1, speed: 72, harm: 12, lead: 1 },
  tank: { hp: 12, r: 4.2, tall: 4, points: 150, range: 150, reload: 2.7, speed: 64, harm: 9, lead: 0.9 },
  drone: { hp: 5, r: 3.6, tall: 3, points: 120, range: 110, reload: 1.6, speed: 80, harm: 6, lead: 0.8 },
  radar: { hp: 24, r: 4.6, tall: 9, points: 300, range: 0, reload: 0, speed: 0, harm: 0, lead: 0 },
  depot: { hp: 28, r: 5.4, tall: 5, points: 300, range: 0, reload: 0, speed: 0, harm: 0, lead: 0 },
};
export interface Level { name: string; seed: number; goals: Kind[]; towers: number; tanks: number; drones: number; par: number }
export const LEVELS: Level[] = [
  { name: 'First flight', seed: 11, goals: ['radar', 'radar'], towers: 2, tanks: 0, drones: 0, par: 90 },
  { name: 'The fuel stores', seed: 23, goals: ['depot', 'depot', 'radar'], towers: 4, tanks: 2, drones: 0, par: 150 },
  { name: 'Drone hills', seed: 37, goals: ['radar', 'radar', 'depot'], towers: 4, tanks: 2, drones: 3, par: 170 },
  { name: 'Coast guns', seed: 41, goals: ['radar', 'depot', 'radar', 'depot'], towers: 7, tanks: 3, drones: 3, par: 190 },
  { name: 'The stronghold', seed: 59, goals: ['depot', 'radar', 'depot', 'radar', 'depot'], towers: 9, tanks: 4, drones: 5, par: 230 },
];

export interface Land { h: Uint8Array; pad: { x: number; y: number; z: number }; spots: { kind: Kind; x: number; y: number; goal: boolean; base: number }[] }
export interface Foe {
  kind: Kind; x: number; y: number; z: number; hp: number; goal: boolean;
  /** Where it looks (towers, tanks, drones). */
  a: number; cool: number; hx: number; hy: number; ph: number;
  /** Shots fired so far. */
  n: number;
  vx: number; vy: number;
  /** Seconds since it was knocked out; undefined while it stands. */
  dead?: number;
  /** It has the helicopter in sight right now. */
  sees: boolean;
}
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; kind: 'bullet' | 'rocket' | 'shell'; aim: number; harm: number }
export interface Boom { x: number; y: number; z: number; t: number; size: number }
export interface Input { fwd: number; turn: number; side: number; lift: number; gun: boolean; rocket: boolean }
export const idle = (): Input => ({ fwd: 0, turn: 0, side: 0, lift: 0, gun: false, rocket: false });
export interface Heli { x: number; y: number; z: number; h: number; vx: number; vy: number; vz: number; vh: number }
export interface Game {
  level: number; phase: 'ready' | 'play' | 'over'; won: boolean; lives: number;
  score: number;
  /** The score this level began with: a lost helicopter starts the level again with it. */
  from: number;
  t: number; land: Land; heli: Heli; armour: number; rockets: number;
  foes: Foe[]; shots: Shot[]; booms: Boom[];
  /** Index of the foe the weapons are locked on, or -1. */
  lock: number;
  left: number; landed: boolean; gunCool: number; rocketCool: number; fill: number; tick: number; fired: number;
  input: Input;
}
export interface Happened { shot?: boolean; rocket?: boolean; empty?: boolean; hit?: number; boom?: number; goal?: boolean; home?: boolean; hurt?: number; lost?: boolean; over?: boolean; cleared?: boolean; bonus?: number; landed?: boolean; full?: boolean }
export const nothing = (): Happened => ({});

// ---- The island -------------------------------------------------------------------------------------------

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lands = new Map<number, Land>();

/** The ground under a point, in units above the sea (0 on the sea). */
export function ground(l: Land, x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, h = l.h;
  const r0 = (yi & M) * N, r1 = ((yi + 1) & M) * N, x0 = xi & M, x1 = (xi + 1) & M;
  const a = h[r0 + x0], b = h[r0 + x1], c = h[r1 + x0], d = h[r1 + x1];
  return (a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy) * HS;
}
/** Whether nothing of the island stands between two points. */
export function clear(l: Land, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5));
  for (let i = 1; i < n; i++) { const t = i / n; if (ground(l, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) > z0 + (z1 - z0) * t) return false; }
  return true;
}

function level(l: Land, cx: number, cy: number, r: number, least = 1.5) {
  let sum = 0, n = 0;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) { sum += l.h[((cy + y) & M) * N + ((cx + x) & M)]; n++; }
  const to = Math.max(least / HS, sum / n), out = r * 1.9;
  for (let y = -Math.ceil(out); y <= out; y++) for (let x = -Math.ceil(out); x <= out; x++) {
    const d = Math.hypot(x, y); if (d > out) continue;
    const i = ((cy + y) & M) * N + ((cx + x) & M), k = d <= r ? 1 : 1 - (d - r) / (out - r), s = k * k * (3 - 2 * k);
    l.h[i] = Math.round(l.h[i] + (to - l.h[i]) * s);
  }
  return to * HS;
}

/** Makes the island of a level: the heights, the pad, and where everything of the tin army stands. Kept, so a level is made once. */
export function landOf(lv: number): Land {
  const have = lands.get(lv); if (have) return have;
  const L = LEVELS[lv - 1], h = new Uint8Array(N * N), sum = new Float32Array(N * N);
  const rnd = rng(L.seed * 7919 + 13);
  let total = 0;
  for (let o = 0, cell = 256, amp = 1; o < 6; o++, cell /= 2, amp *= 0.5) {
    const n = N / cell + 1, lat = new Float32Array(n * n);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    total += amp;
    for (let y = 0; y < N; y++) {
      const gy = Math.floor(y / cell), ty = (y - gy * cell) / cell, sy = ty * ty * (3 - 2 * ty), r0 = gy * n, r1 = r0 + n, row = y * N;
      for (let x = 0; x < N; x++) {
        const gx = Math.floor(x / cell), tx = (x - gx * cell) / cell, sx = tx * tx * (3 - 2 * tx);
        const a = lat[r0 + gx], b = lat[r0 + gx + 1], c = lat[r1 + gx], d = lat[r1 + gx + 1];
        const top = a + (b - a) * sx;
        sum[row + x] += (top + (c + (d - c) * sx - top) * sy) * amp;
      }
    }
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x - N / 2) / (N / 2), dy = (y - N / 2) / (N / 2), d2 = dx * dx + dy * dy;
    const v = sum[y * N + x] / total - 0.2 - 0.9 * Math.pow(d2, 1.25);
    h[y * N + x] = v <= 0 ? 0 : Math.min(255, Math.round(Math.pow(v, 1.2) * 170 / HS));
  }
  const l: Land = { h, pad: { x: N / 2, y: N / 2, z: 2 }, spots: [] };
  // A place to stand: land, not too high, and nearly level all round.
  const fits = (x: number, y: number, r: number, steep: number) => {
    const c = ground(l, x, y); if (c < 1.2 || c > 36) return false;
    for (let k = 0; k < 8; k++) { const g = ground(l, x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r); if (g < 0.9 || Math.abs(g - c) > steep) return false; }
    return true;
  };
  const far = (x: number, y: number, from: { x: number; y: number }[], least: number) => from.every((p) => Math.hypot(p.x - x, p.y - y) >= least);
  // The search is patient: first only gentle ground will do, then steeper, and last the distances give way a little.
  const find = (ok: (x: number, y: number, ease: number) => boolean, r: number): { x: number; y: number } => {
    for (let round = 0; ; round++) for (let i = 0; i < 400; i++) { const x = Math.round(130 + rnd() * (N - 260)), y = Math.round(130 + rnd() * (N - 260)); if (fits(x, y, r, Math.min(20, 5 + round * 3)) && ok(x, y, Math.max(0.35, 1 - Math.max(0, round - 5) * 0.08))) return { x, y }; }
  };
  const pad = find(() => true, 14);
  l.pad = { ...pad, z: level(l, pad.x, pad.y, 15) };
  const bases: { x: number; y: number }[] = [];
  L.goals.forEach((kind, b) => {
    const p = find((x, y, ease) => { const d = Math.hypot(x - pad.x, y - pad.y); return d > 210 * ease && d < 520 / ease && far(x, y, bases, 140 * ease); }, 10);
    bases.push(p); level(l, p.x, p.y, 9);
    l.spots.push({ kind, x: p.x, y: p.y, goal: true, base: b });
  });
  const guards: Kind[] = [...Array<Kind>(L.towers).fill('tower'), ...Array<Kind>(L.tanks).fill('tank'), ...Array<Kind>(L.drones).fill('drone')];
  const taken: { x: number; y: number }[] = [...bases];
  guards.forEach((kind, i) => {
    const b = i % bases.length, c = bases[b];
    let at = { x: c.x + 30, y: c.y };
    for (let n = 0, a = rnd() * 6.283; n < 40; n++, a += 2.4) {
      const r = 24 + rnd() * 24, x = Math.round(c.x + Math.cos(a) * r), y = Math.round(c.y + Math.sin(a) * r);
      if (ground(l, x, y) > 0.9 && far(x, y, taken, 13)) { at = { x, y }; if (fits(x, y, 5, 8)) break; }
    }
    taken.push(at);
    if (kind !== 'drone') level(l, at.x, at.y, 4, 1.2);
    l.spots.push({ kind, x: at.x, y: at.y, goal: false, base: b });
  });
  lands.set(lv, l);
  return l;
}

// ---- A game ------------------------------------------------------------------------------------------------

function setLevel(g: Game) {
  const l = landOf(g.level);
  g.land = l; g.t = 0; g.armour = ARMOUR; g.rockets = ROCKETS; g.shots = []; g.booms = []; g.lock = -1; g.landed = true; g.gunCool = 0; g.rocketCool = 0; g.fill = 0; g.tick = 0;
  // The helicopter stands on the pad and looks at the nearest target.
  const first = l.spots[0];
  g.heli = { x: l.pad.x, y: l.pad.y, z: l.pad.z + CLEAR, h: Math.atan2(first.y - l.pad.y, first.x - l.pad.x), vx: 0, vy: 0, vz: 0, vh: 0 };
  g.foes = l.spots.map((s, i) => {
    const gz = ground(l, s.x, s.y), k = KINDS[s.kind];
    return { kind: s.kind, x: s.x, y: s.y, z: s.kind === 'drone' ? gz + 18 : gz, hp: k.hp, goal: s.goal, a: Math.atan2(l.pad.y - s.y, l.pad.x - s.x), cool: 1 + (i % 4) * 0.4, hx: s.x, hy: s.y, ph: i * 1.7, n: i, vx: 0, vy: 0, sees: false };
  });
  g.left = g.foes.filter((f) => f.goal).length;
  g.input = idle();
}
export function newGame(lv = 1, score = 0, lives = MAX_LIVES): Game {
  const g = { level: lv, phase: 'ready', won: false, lives, score, from: score, fired: 0 } as Game;
  setLevel(g);
  return g;
}
/** The level leaves its waiting state: the first key or touch. */
export function begin(g: Game) { if (g.phase === 'ready') g.phase = 'play'; }
export function setInput(g: Game, i: Input) { g.input = i; }
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const standing = (f: Foe) => f.dead === undefined;
/** The top of a foe, where shots at it are aimed. */
const heart = (f: Foe) => f.z + (f.kind === 'drone' ? 0 : KINDS[f.kind].tall * 0.55);

function harm(g: Game, i: number, by: number, out: Happened) {
  const f = g.foes[i]; if (!standing(f)) return;
  f.hp -= by; out.hit = (out.hit ?? 0) + 1;
  if (f.hp > 0) return;
  f.dead = 0; f.sees = false;
  g.score = Math.min(SCORE_MAX, g.score + KINDS[f.kind].points); out.boom = (out.boom ?? 0) + 1;
  g.booms.push({ x: f.x, y: f.y, z: heart(f), t: 0, size: f.goal ? 16 : 10 });
  if (f.kind === 'drone') f.z = ground(g.land, f.x, f.y);
  if (f.goal) { g.left--; out.goal = true; if (g.left === 0) out.home = true; }
  if (g.lock === i) g.lock = -1;
}

function pickLock(g: Game) {
  const h = g.heli; let best = -1, score = 1e9;
  g.foes.forEach((f, i) => {
    if (!standing(f)) return;
    const d = Math.hypot(f.x - h.x, f.y - h.y); if (d > LOCK_RANGE * (i === g.lock ? 1.1 : 1) || d < 3) return;
    const off = Math.abs(turnTo(h.h, Math.atan2(f.y - h.y, f.x - h.x)));
    if (off > (i === g.lock ? LOCK_CONE * 1.5 : LOCK_CONE)) return;
    if (!clear(g.land, h.x, h.y, h.z, f.x, f.y, heart(f) + 1)) return;
    const s = off * 400 + d - (i === g.lock ? 60 : 0) - (f.goal ? 0 : 15);
    if (s < score) { score = s; best = i; }
  });
  g.lock = best;
}

/** One step of 1/60 s. */
export function step(g: Game, out: Happened = {}) {
  if (g.phase !== 'play') return;
  const dt = STEP, l = g.land, h = g.heli, inp = g.input;
  g.t += dt; g.tick++;
  // The helicopter: it leans into what is asked of it, so nothing changes at once.
  const k = (rate: number) => Math.min(1, rate * dt);
  h.vh += (Math.max(-1, Math.min(1, inp.turn)) * 1.75 - h.vh) * k(6); h.h += h.vh * dt;
  const f = Math.max(-1, Math.min(1, inp.fwd)), s = Math.max(-1, Math.min(1, inp.side)), c = Math.cos(h.h), sn = Math.sin(h.h);
  const fv = f * (f > 0 ? 38 : 17), sv = s * 19;
  h.vx += (c * fv - sn * sv - h.vx) * k(1.9); h.vy += (sn * fv + c * sv - h.vy) * k(1.9);
  h.vz += (Math.max(-1, Math.min(1, inp.lift)) * 14 - h.vz) * k(4.5);
  h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
  if (h.x < EDGE) { h.x = EDGE; h.vx = 0; } else if (h.x > N - EDGE) { h.x = N - EDGE; h.vx = 0; }
  if (h.y < EDGE) { h.y = EDGE; h.vy = 0; } else if (h.y > N - EDGE) { h.y = N - EDGE; h.vy = 0; }
  const floor = ground(l, h.x, h.y) + CLEAR;
  if (h.z < floor) { h.z = floor; if (h.vz < 0) h.vz = 0; }
  if (h.z > CEILING) { h.z = CEILING; if (h.vz > 0) h.vz = 0; }
  // On the pad: standing low over it mends the armour and loads rockets.
  const onPad = Math.hypot(h.x - l.pad.x, h.y - l.pad.y) < PAD_R && h.z - l.pad.z < CLEAR + 1.3 && Math.hypot(h.vx, h.vy) < 7;
  if (onPad && !g.landed) out.landed = true;
  g.landed = onPad;
  if (onPad) {
    const was = g.armour < ARMOUR || g.rockets < ROCKETS;
    g.armour = Math.min(ARMOUR, g.armour + 22 * dt);
    g.fill += dt; if (g.fill >= 0.25) { g.fill = 0; if (g.rockets < ROCKETS) g.rockets++; }
    if (was && g.armour >= ARMOUR && g.rockets >= ROCKETS) out.full = true;
    if (g.left === 0) return clearLevel(g, out);
  }
  if (g.tick % 5 === 0) pickLock(g);
  else if (g.lock >= 0 && !standing(g.foes[g.lock])) g.lock = -1;
  // Your weapons.
  g.gunCool = Math.max(0, g.gunCool - dt); g.rocketCool = Math.max(0, g.rocketCool - dt);
  const tg = g.lock >= 0 ? g.foes[g.lock] : undefined;
  if (inp.gun && g.gunCool === 0 && !onPad) {
    g.gunCool = 0.15; g.fired++; out.shot = true;
    let dx: number, dy: number, dz: number;
    if (tg) { const t = Math.hypot(tg.x - h.x, tg.y - h.y) / 240; dx = tg.x + tg.vx * t - h.x; dy = tg.y + tg.vy * t - h.y; dz = heart(tg) - (h.z - 0.8); }
    else { dx = c * 90; dy = sn * 90; dz = Math.min(8, ground(l, h.x + dx, h.y + dy) + 1 - (h.z - 0.8)); }
    const d = Math.hypot(dx, dy, dz) || 1, side = g.fired % 2 ? 1 : -1;
    g.shots.push({ x: h.x + c * 2 - sn * side, y: h.y + sn * 2 + c * side, z: h.z - 0.8, vx: dx / d * 240, vy: dy / d * 240, vz: dz / d * 240, life: 0.7, kind: 'bullet', aim: -1, harm: 1 });
  }
  if (inp.rocket && g.rocketCool === 0 && !onPad) {
    g.rocketCool = 0.5;
    if (g.rockets <= 0) out.empty = true;
    else {
      g.rockets--; g.fired++; out.rocket = true;
      const side = g.rockets % 2 ? 2.2 : -2.2;
      g.shots.push({ x: h.x - sn * side, y: h.y + c * side, z: h.z - 1, vx: c * 80 + h.vx, vy: sn * 80 + h.vy, vz: tg ? 0 : -6, life: 2.8, kind: 'rocket', aim: g.lock, harm: 10 });
    }
  }
  // The tin army.
  for (let i = 0; i < g.foes.length; i++) {
    const e = g.foes[i], kd = KINDS[e.kind];
    if (!standing(e)) { e.dead! += dt; continue; }
    if (e.kind === 'radar') { e.a += dt * 1.6; continue; }
    if (e.kind === 'depot') continue;
    const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy);
    if (e.kind === 'tank') {
      // A tank drives a round about its base.
      e.ph += dt * 0.2;
      const nx = e.hx + Math.cos(e.ph) * 9, ny = e.hy + Math.sin(e.ph) * 9;
      if (ground(l, nx, ny) > 0.6) { e.vx = (nx - e.x) / dt; e.vy = (ny - e.y) / dt; e.x = nx; e.y = ny; e.z = ground(l, nx, ny); } else { e.vx = e.vy = 0; }
    } else if (e.kind === 'drone') {
      let tx: number, ty: number, tz: number;
      if (d < 210) { const want = 48, a = Math.atan2(-dy, -dx) + 0.5; tx = h.x + Math.cos(a) * want; ty = h.y + Math.sin(a) * want; tz = h.z + 6; }
      else { e.ph += dt * 0.5; tx = e.hx + Math.cos(e.ph) * 30; ty = e.hy + Math.sin(e.ph) * 30; tz = 0; }
      const ex = tx - e.x, ey = ty - e.y, ed = Math.hypot(ex, ey) || 1, sp = Math.min(25, ed * 1.5);
      e.vx += (ex / ed * sp - e.vx) * k(2); e.vy += (ey / ed * sp - e.vy) * k(2);
      e.x += e.vx * dt; e.y += e.vy * dt;
      const low = ground(l, e.x, e.y) + 12; tz = Math.max(tz, low);
      e.z += Math.max(-9 * dt, Math.min(9 * dt, tz - e.z)); if (e.z < low - 6) e.z = low - 6;
    }
    const top = e.z + (e.kind === 'drone' ? 0 : kd.tall);
    e.sees = d < kd.range && clear(l, e.x, e.y, top, h.x, h.y, h.z);
    if (!e.sees) { e.cool = Math.max(e.cool, 0.9); continue; }
    e.a += Math.max(-3 * dt, Math.min(3 * dt, turnTo(e.a, Math.atan2(dy, dx))));
    e.cool -= dt;
    if (e.cool > 0) continue;
    e.cool = kd.reload; e.n++;
    // Every gun leads its target a little differently from shot to shot, so that neither flying straight nor one steady swerve is safe.
    const t = d / kd.speed * kd.lead * [1, 0.55, 0.8][e.n % 3], ax = h.x + h.vx * t - e.x, ay = h.y + h.vy * t - e.y, az = h.z + h.vz * t - top, ad = Math.hypot(ax, ay, az) || 1;
    g.shots.push({ x: e.x, y: e.y, z: top, vx: ax / ad * kd.speed, vy: ay / ad * kd.speed, vz: az / ad * kd.speed, life: kd.range / kd.speed + 1.2, kind: 'shell', aim: -1, harm: kd.harm });
  }
  // Everything that flies.
  for (let i = g.shots.length - 1; i >= 0; i--) {
    const b = g.shots[i]; let gone = false, burst = false;
    if (b.kind === 'rocket') {
      const t = b.aim >= 0 && standing(g.foes[b.aim]) ? g.foes[b.aim] : undefined;
      let sp = Math.min(125, Math.hypot(b.vx, b.vy, b.vz) + 90 * dt);
      if (t) { const dx = t.x - b.x, dy = t.y - b.y, dz = heart(t) - b.z, d = Math.hypot(dx, dy, dz) || 1, pull = 330 * dt; b.vx += dx / d * pull; b.vy += dy / d * pull; b.vz += dz / d * pull; }
      const v = Math.hypot(b.vx, b.vy, b.vz) || 1; sp = Math.max(sp, 80); b.vx *= sp / v; b.vy *= sp / v; b.vz *= sp / v;
    }
    // A fast shot is moved in two halves, so that it cannot jump through what it should hit.
    for (let part = 0; part < 2 && !gone; part++) {
      b.x += b.vx * dt / 2; b.y += b.vy * dt / 2; b.z += b.vz * dt / 2;
      if (b.z <= ground(l, b.x, b.y)) { gone = true; burst = b.kind !== 'bullet'; break; }
      if (b.kind === 'shell') {
        if (Math.hypot(b.x - h.x, b.y - h.y, b.z - h.z) < 3.6) { gone = true; g.armour -= b.harm; out.hurt = (out.hurt ?? 0) + b.harm; g.booms.push({ x: b.x, y: b.y, z: b.z, t: 0, size: 3 }); }
      } else for (let j = 0; j < g.foes.length; j++) {
        const e = g.foes[j]; if (!standing(e)) continue;
        const kd = KINDS[e.kind], lo = e.kind === 'drone' ? e.z - 2.5 : e.z - 0.5, hi = e.kind === 'drone' ? e.z + 2.5 : e.z + kd.tall + 1.5;
        if (b.z < lo || b.z > hi || Math.hypot(b.x - e.x, b.y - e.y) > kd.r) continue;
        gone = true;
        if (b.kind === 'bullet') { harm(g, j, b.harm, out); g.booms.push({ x: b.x, y: b.y, z: b.z, t: 0, size: 1.6 }); } else burst = true;
        break;
      }
    }
    b.life -= dt;
    if (!gone && b.life <= 0) { gone = true; burst = b.kind === 'rocket'; }
    if (burst && b.kind === 'rocket') {
      g.booms.push({ x: b.x, y: b.y, z: b.z, t: 0, size: 8 });
      for (let j = 0; j < g.foes.length; j++) { const e = g.foes[j]; if (!standing(e)) continue; const d = Math.hypot(e.x - b.x, e.y - b.y, heart(e) - b.z); if (d < KINDS[e.kind].r + 1.5) harm(g, j, b.harm, out); else if (d < 11) harm(g, j, 4, out); }
    } else if (burst) g.booms.push({ x: b.x, y: b.y, z: b.z, t: 0, size: 2.4 });
    if (gone) g.shots.splice(i, 1);
  }
  for (let i = g.booms.length - 1; i >= 0; i--) { g.booms[i].t += dt; if (g.booms[i].t > 1.1) g.booms.splice(i, 1); }
  if (g.armour <= 0) {
    g.armour = 0; g.lives--; out.lost = true;
    if (g.lives <= 0) { g.phase = 'over'; out.over = true; return; }
    // The next helicopter starts the level again, with the score the level began with.
    g.score = g.from; setLevel(g); g.phase = 'ready';
  }
}
function clearLevel(g: Game, out: Happened) {
  const bonus = 500 + 5 * Math.max(0, Math.round(LEVELS[g.level - 1].par - g.t)) + Math.round(g.armour) * 2;
  g.score = Math.min(SCORE_MAX, g.score + bonus); out.cleared = true; out.bonus = bonus;
  if (g.level >= LEVELS.length) { g.score = Math.min(SCORE_MAX, g.score + 400 * g.lives); g.won = true; g.phase = 'over'; out.over = true; return; }
  g.level++; g.from = g.score; setLevel(g); g.phase = 'ready';
}
/** Moves the game on by the time that passed, in whole steps; what is left over comes back. */
export function run(g: Game, time: number, out: Happened = {}): number {
  let n = 0;
  while (time >= STEP && n < 6) { step(g, out); time -= STEP; n++; if (out.lost || out.cleared || out.over) return 0; }
  return n === 6 ? 0 : time;
}

/**
 * A computer pilot, for the tests and for tuning: it flies to the nearest thing that still stands, circles it
 * and shoots, goes home when the armour is low, and lands when all is done. It plays by the same rules.
 */
export function pilot(g: Game): Input {
  const h = g.heli, l = g.land, inp = idle();
  const home = g.left === 0 || g.armour < 45 || (g.landed && (g.armour < ARMOUR || g.rockets < ROCKETS) && g.t > 1);
  let tx = l.pad.x, ty = l.pad.y, foe: Foe | undefined;
  if (!home) {
    let best = 1e9;
    // First what shoots near the nearest target, then the target itself.
    const goal = g.foes.filter((f) => standing(f) && f.goal).sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
    for (const f of g.foes) { if (!standing(f)) continue; const d = Math.hypot(f.x - h.x, f.y - h.y), near = goal ? Math.hypot(f.x - goal.x, f.y - goal.y) : 0; const s = d + (f.goal ? 60 : 0) + (near > 90 && f.kind !== 'drone' ? 500 : 0) - (f.kind === 'drone' && d < 150 ? 200 : 0); if (s < best) { best = s; foe = f; } }
    if (foe) { tx = foe.x; ty = foe.y; }
  }
  const d = Math.hypot(tx - h.x, ty - h.y), off = turnTo(h.h, Math.atan2(ty - h.y, tx - h.x));
  inp.turn = Math.max(-1, Math.min(1, off * 3));
  if (foe) {
    const keep = foe.kind === 'drone' ? 70 : 100;
    inp.fwd = Math.abs(off) > 0.9 ? 0 : d > keep + 25 ? 1 : d < keep - 20 ? -1 : 0;
    inp.side = d < 190 ? (Math.floor(g.t / 2.2) % 2 ? 1 : -1) : 0;
    const want = Math.max(ground(l, h.x, h.y), heart(foe)) + 16;
    inp.lift = Math.max(-1, Math.min(1, (want - h.z) * 0.3));
    // In reach but with a hill in the way: up and nearer, until it comes into sight.
    if (g.lock < 0 && d < LOCK_RANGE) { inp.lift = 0.8; inp.fwd = d > 40 ? 0.6 : 0; }
    inp.gun = g.lock >= 0;
    inp.rocket = g.lock >= 0 && g.foes[g.lock].hp >= 8;
  } else {
    const sp = Math.hypot(h.vx, h.vy);
    inp.fwd = Math.abs(off) > 0.9 && d > 12 ? 0 : d > 60 ? 1 : d > 6 ? (sp > d * 0.45 ? -0.4 : 0.35) : (sp > 3 ? -0.3 : 0);
    const want = d < 14 ? l.pad.z : Math.max(ground(l, h.x, h.y), l.pad.z) + 18;
    inp.lift = Math.max(-1, Math.min(1, (want - h.z) * 0.3));
    if (d < 6) inp.turn = 0;
  }
  return inp;
}

// ---- What is kept on the device ----------------------------------------------------------------------------

const KEY = 'rotors';
export interface Kept { level: number; score: number; lives: number }
/** A game is kept as the level it stands in, with the score and the helicopters it began that level with. */
export const kept = (g: Game): Kept | undefined => (g.phase === 'over' ? undefined : { level: g.level, score: g.from, lives: g.lives });
export function gameFrom(k: unknown): Game | undefined {
  const x = k as Partial<Kept> | undefined;
  if (!x || !Number.isInteger(x.level) || x.level! < 1 || x.level! > LEVELS.length || !Number.isInteger(x.score) || x.score! < 0 || x.score! > SCORE_MAX || !Number.isInteger(x.lives) || x.lives! < 1 || x.lives! > MAX_LIVES) return undefined;
  return newGame(x.level, x.score, x.lives);
}
export async function loadRotors(): Promise<{ best: number; game?: Game }> {
  const k = await secureGet<{ best?: unknown; game?: unknown }>(KEY).catch(() => undefined);
  const best = typeof k?.best === 'number' && Number.isInteger(k.best) && k.best > 0 && k.best <= SCORE_MAX ? k.best : 0;
  return { best, game: gameFrom(k?.game) };
}
export const saveRotors = (best: number, g: Game) => secureSet(KEY, { best, game: kept(g) });

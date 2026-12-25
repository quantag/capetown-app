// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Buggies, a race of four toy cars. The cars drive like radio-controlled toys: left and right turn the car as
 * the car itself sees it, the gas pushes it forward, and they may shove each other off the line. Three laps
 * round a track that is fenced with old tyres, so nobody can leave it or cut a corner. One player against three
 * cars of the computer; the same rules carry a race between people, where every device drives its own car.
 *
 * Everything here is our own: the tracks (a closed curve through a few points), the numbers and the computer's
 * driving. The race moves in fixed steps of DT. Nothing here touches the screen or the store, so the same code
 * runs in a test without a page.
 */
export const DT = 1 / 60, LAPS = 3, CARS = 4;
/** A car is a disc of this radius for bumps; the road reaches ROAD to each side of its middle line, the tyres stand at EDGE. */
export const R = 12, ROAD = 48, EDGE = 68;
export const ACC = 310, TOP = 265, BRAKE = 620, BACK = 110, GRIP = 6.5, TURN = 2.9, ROUGH = 1.9;
/** The count before the start, in seconds. */
export const COUNT = 3;

export type TrackId = 'meadow' | 'orchard' | 'pond';
export const TRACKS: { id: TrackId; name: string; pts: number[] }[] = [
  { id: 'meadow', name: 'Meadow', pts: [300, 250, 700, 180, 1100, 250, 1300, 500, 1100, 760, 700, 700, 400, 820, 180, 560] },
  { id: 'orchard', name: 'Orchard', pts: [250, 300, 550, 180, 850, 300, 1070, 190, 1350, 320, 1390, 640, 1150, 840, 900, 650, 650, 810, 350, 870, 170, 600] },
  { id: 'pond', name: 'Pond', pts: [200, 260, 600, 160, 900, 280, 1250, 170, 1480, 420, 1300, 680, 1000, 570, 800, 730, 880, 930, 1110, 980, 1140, 1130, 900, 1190, 480, 1120, 300, 910, 380, 700, 190, 480] },
];
/** The points above are a sketch; the track is this many times larger. */
const SCALE = 1.5;
export const isTrack = (x: unknown): x is TrackId => TRACKS.some((t) => t.id === x);

/** A track, measured: `n` points along its middle line, the same distance `step` apart, each with its direction and how sharply the road bends there. */
export interface Track {
  id: TrackId; name: string; n: number; step: number;
  x: Float32Array; y: Float32Array; tx: Float32Array; ty: Float32Array;
  /** The bend at each point, as an angle per unit of way (positive: to the right on the screen). */
  k: Float32Array;
  /** The box the whole fenced track lies in. */
  x0: number; y0: number; x1: number; y1: number;
}
const built = new Map<TrackId, Track>();
export function track(id: TrackId): Track {
  const have = built.get(id); if (have) return have;
  const spec = TRACKS.find((t) => t.id === id)!, m = spec.pts.length / 2;
  const P = (i: number) => { const j = ((i % m) + m) % m; return [spec.pts[j * 2] * SCALE, spec.pts[j * 2 + 1] * SCALE]; };
  // A smooth closed curve through the points (Catmull-Rom), first drawn finely, then cut into equal steps.
  const fine: number[] = [];
  for (let i = 0; i < m; i++) {
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      for (const q of [0, 1]) fine.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3));
    }
  }
  const fn = fine.length / 2, at: number[] = [0];
  for (let i = 0; i < fn; i++) { const j = (i + 1) % fn; at.push(at[i] + Math.hypot(fine[j * 2] - fine[i * 2], fine[j * 2 + 1] - fine[i * 2 + 1])); }
  const total = at[fn], n = Math.round(total / 10), step = total / n;
  const x = new Float32Array(n), y = new Float32Array(n), tx = new Float32Array(n), ty = new Float32Array(n), k = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const want = i * step;
    while (at[j + 1] < want) j++;
    const f = (want - at[j]) / (at[j + 1] - at[j] || 1), a = j % fn, b = (j + 1) % fn;
    x[i] = fine[a * 2] + (fine[b * 2] - fine[a * 2]) * f; y[i] = fine[a * 2 + 1] + (fine[b * 2 + 1] - fine[a * 2 + 1]) * f;
  }
  for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n, dx = x[b] - x[a], dy = y[b] - y[a], l = Math.hypot(dx, dy) || 1; tx[i] = dx / l; ty[i] = dy / l; }
  for (let i = 0; i < n; i++) { const a = (i + n - 2) % n, b = (i + 2) % n; k[i] = Math.asin(Math.max(-1, Math.min(1, tx[a] * ty[b] - ty[a] * tx[b]))) / (4 * step); }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, x[i]); y0 = Math.min(y0, y[i]); x1 = Math.max(x1, x[i]); y1 = Math.max(y1, y[i]); }
  const t: Track = { id, name: spec.name, n, step, x, y, tx, ty, k, x0: x0 - EDGE, y0: y0 - EDGE, x1: x1 + EDGE, y1: y1 + EDGE };
  built.set(id, t);
  return t;
}

/** Who drives a car: this device's player, the computer, or another device (its place is told, not worked out here). */
export type Kind = 'me' | 'bot' | 'net';
export interface Car {
  x: number; y: number; h: number; vx: number; vy: number;
  /** The wheel, -1 (left) to 1 (right), as it follows the hand; and the gas of the last step, for the picture. */
  steer: number; gas: number;
  kind: Kind;
  /** Where on the track: the nearest point of the middle line, how far to its right, and the way driven in points (it starts below zero, behind the line). */
  idx: number; lat: number; prog: number;
  /** The nearest point counted on through the laps (the whole part of `prog`). */
  u: number;
  /** The race time at which it crossed the line after the last lap. */
  done?: number;
  /** For the computer: how good it is, the side of the road it likes, and how long it has been stuck or backing out. */
  skill: number; lane: number; stuck: number; back: number;
  /** Counts down after a bump, for the picture. */
  bump: number;
  /** Off the road, on the rough edge. */
  rough: boolean;
  /** A slip of the computer's car: it runs at another car (`at`) or off the road (`at` -1) for `slip` more seconds. */
  slip: number; at: number;
  /** Spinning like a top for so many more seconds, and which way; `calm` is the time in which it cannot spin again. */
  spin: number; turn: number; calm: number;
}
export interface Input { steer: number; gas: number }
export interface Game {
  track: TrackId; phase: 'count' | 'race' | 'over';
  /** Seconds: until the start while counting, since the start after it. */
  count: number; t: number;
  cars: Car[];
  /** This device's car. */
  me: number;
  /** Seconds the player has been driving against the track's direction. */
  wrong: number;
  /** A race between people. */
  net?: boolean;
  /** How well the computer drives. */
  level: Level;
  /** The cars from first to last, as they stood when the player finished (set once, at the end). */
  result?: number[];
}
export interface Happened { beep?: number; go?: boolean; bump?: number; wall?: number; lap?: number; done?: boolean }

const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * How well the computer's three cars drive. A skill scales the engine and the speed taken through a bend. `wait` is how
 * much of it a car gives up when it is ahead of the best person, `chase` what it gains behind them. `slips` is how often
 * a second a car does something silly (runs at another car of the computer or off the road), and a knock harder than
 * `knock` sends it spinning. The player's own car never spins.
 */
export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: { id: Level; name: string; skills: number[]; wait: number; chase: number; slips: number; knock: number; worth: number }[] = [
  { id: 'easy', name: 'Easy', skills: [0.6, 0.55, 0.5], wait: 0.28, chase: 0.05, slips: 0.12, knock: 45, worth: 0.25 },
  { id: 'medium', name: 'Medium', skills: [0.84, 0.79, 0.74], wait: 0.25, chase: 0.04, slips: 0.05, knock: 90, worth: 0.6 },
  { id: 'hard', name: 'Hard', skills: [0.9, 0.86, 0.81], wait: 0.12, chase: 0.035, slips: 0, knock: Infinity, worth: 1 },
];
export const isLevel = (x: unknown): x is Level => LEVELS.some((l) => l.id === x);
export const levelOf = (id: Level) => LEVELS.find((l) => l.id === id)!;
const SPIN = 1.1;
/**
 * A new race on a track. `kinds` says who drives each of the four cars (by default the player and three cars of
 * the computer); the cars stand two by two behind the line in the order `grid` (by default the player last).
 */
export function newGame(id: TrackId, rnd: () => number = Math.random, kinds: Kind[] = ['me', 'bot', 'bot', 'bot'], grid: number[] = [3, 0, 1, 2], level: Level = 'easy'): Game {
  const tr = track(id), cars: Car[] = [], { skills } = levelOf(level);
  let bots = 0;
  for (let i = 0; i < CARS; i++) {
    const slot = grid[i], back = 3 + Math.floor(slot / 2) * 4 + (slot % 2) * 2, j = tr.n - back, lat = slot % 2 ? 22 : -22;
    cars.push({
      x: tr.x[j] - tr.ty[j] * lat, y: tr.y[j] + tr.tx[j] * lat, h: Math.atan2(tr.ty[j], tr.tx[j]), vx: 0, vy: 0, steer: 0, gas: 0, kind: kinds[i],
      idx: j, lat, prog: -back, u: -back, skill: kinds[i] === 'bot' ? skills[bots++ % skills.length] + (rnd() - 0.5) * 0.02 : 1, lane: (rnd() - 0.5) * 40, stuck: 0, back: 0, bump: 0, rough: false, slip: 0, at: -1, spin: 0, turn: 1, calm: 0,
    });
  }
  return { track: id, phase: 'count', count: COUNT, t: 0, cars, me: Math.max(0, kinds.indexOf('me')), wrong: 0, level };
}

/** Find the car on the track again after it moved: the nearest point close to where it was. Counts the way driven. */
export function locate(tr: Track, c: Car): void {
  let best = c.idx, bd = Infinity;
  for (let o = -5; o <= 8; o++) { const j = (c.idx + o + tr.n) % tr.n, d = (c.x - tr.x[j]) ** 2 + (c.y - tr.y[j]) ** 2; if (d < bd) { bd = d; best = j; } }
  let d = best - c.idx; if (d > tr.n / 2) d -= tr.n; else if (d < -tr.n / 2) d += tr.n;
  const dx = c.x - tr.x[best], dy = c.y - tr.y[best], along = dx * tr.tx[best] + dy * tr.ty[best];
  c.u += d;
  c.prog = c.u + clamp(along / tr.step, -0.5, 0.5);
  c.idx = best;
  c.lat = tr.tx[best] * dy - tr.ty[best] * dx;
}
/** Laps finished so far (0 before the first crossing of the line that counts), and the place of a car, 1 to 4. */
export const lapOf = (tr: Track, c: Car) => clamp(Math.floor(c.prog / tr.n) + 1, 1, LAPS);
export function order(g: Game): number[] {
  if (g.result) return g.result;
  return g.cars.map((_, i) => i).sort((a, b) => { const A = g.cars[a], B = g.cars[b]; if (A.done !== undefined || B.done !== undefined) return (A.done ?? Infinity) - (B.done ?? Infinity); return B.prog - A.prog; });
}
export const placeOf = (g: Game, i: number) => order(g).indexOf(i) + 1;

/** The wheel for a thumb stick: the stick shows where on the ground the car should go, and the wheel turns the car that way. */
export const toward = (c: Car, way: number) => clamp(wrap(way - c.h) * 2.4, -1, 1);

/** What the computer does with a car this step. */
export function drive(g: Game, tr: Track, c: Car, rnd: () => number): Input {
  const fx = Math.cos(c.h), fy = Math.sin(c.h), vf = c.vx * fx + c.vy * fy;
  if (c.back > 0) { c.back -= DT; return { steer: c.lat > 0 ? 1 : -1, gas: -1 }; }
  if (Math.abs(vf) < 18) { c.stuck += DT; if (c.stuck > 1.1) { c.stuck = 0; c.back = 0.65; } } else c.stuck = 0;
  const lv = levelOf(g.level), bot = c.kind === 'bot' && c.done === undefined;
  // The best person still driving: the computer's cars wait for them and chase them, so that the race stays together.
  let front = -Infinity;
  if (bot) for (const o of g.cars) if (o.kind !== 'bot' && o.done === undefined) front = Math.max(front, o.prog);
  if (bot && lv.slips > 0) {
    if (c.slip > 0) {
      c.slip -= DT;
      const o = c.at >= 0 ? g.cars[c.at] : undefined;
      if (o) { if (o.spin > 0 || Math.hypot(o.x - c.x, o.y - c.y) > 170) c.slip = 0; return { steer: clamp(wrap(Math.atan2(o.y + o.vy * 0.15 - c.y, o.x + o.vx * 0.15 - c.x) - c.h) * 3, -1, 1), gas: 0.9 }; }
      const q = (c.idx + 6) % tr.n, out = c.turn * (EDGE + 20);
      return { steer: clamp(wrap(Math.atan2(tr.y[q] + tr.tx[q] * out - c.y, tr.x[q] - tr.ty[q] * out - c.x) - c.h) * 2.6, -1, 1), gas: 0.8 };
    }
    // Cars in front of the best person slip more often than those behind.
    if (g.t > 3 && c.calm <= 0 && rnd() < lv.slips * (c.prog > front ? 1.4 : 0.6) * DT) {
      c.turn = rnd() < 0.5 ? -1 : 1; c.at = -1; c.slip = 1.3;
      let near = 110;
      g.cars.forEach((o, i) => { const d = Math.hypot(o.x - c.x, o.y - c.y); if (o !== c && o.kind === 'bot' && o.spin <= 0 && d < near) { near = d; c.at = i; } });
    }
  }
  // It likes one side of the road, and changes its mind now and then.
  if (rnd() < 0.004) c.lane = (rnd() - 0.5) * 56;
  const look = 4 + Math.floor(Math.max(0, vf) / 45), j = (c.idx + look) % tr.n;
  // Through a bend it moves to the inner side.
  const lane = clamp(c.lane + clamp(tr.k[j] * 2600, -22, 22), -30, 30);
  const ax = tr.x[j] - tr.ty[j] * lane, ay = tr.y[j] + tr.tx[j] * lane;
  const steer = clamp(wrap(Math.atan2(ay - c.y, ax - c.x) - c.h) * 2.6, -1, 1);
  // The speed it may have now, so that it can still slow down for every bend ahead.
  const lead = bot && front > -Infinity ? clamp((front - c.prog) / 130, -lv.wait, lv.chase) : 0;
  const skill = (c.done !== undefined ? 0.5 : c.skill) + lead;
  let may = TOP * 2;
  for (let s = 1; s <= 34; s++) { const q = (c.idx + s) % tr.n, bend = Math.abs(tr.k[q]); if (bend < 0.0012) continue; const v = 1.62 * skill / bend; may = Math.min(may, Math.sqrt(v * v + 2 * BRAKE * 0.55 * s * tr.step)); }
  return { steer, gas: vf < may ? skill : vf > may + 30 ? -1 : 0 };
}

/** A car of the computer loses its hold and spins; anybody else's keeps its line. */
function whirl(c: Car, rnd: () => number): void {
  if (c.kind !== 'bot' || c.done !== undefined || c.calm > 0) return;
  c.spin = SPIN; c.calm = SPIN + 2.5; c.slip = 0; c.turn = rnd() < 0.5 ? -1 : 1;
}

/** One step of the race. `input` is the player's hand; the cars of other devices only roll on as last told. */
export function step(g: Game, input: Input, rnd: () => number, out: Happened): void {
  const tr = track(g.track);
  if (g.phase === 'count') {
    const was = Math.ceil(g.count); g.count -= DT;
    if (g.count <= 0) { g.phase = 'race'; g.t = 0; out.go = true; } else if (Math.ceil(g.count) < was) out.beep = Math.ceil(g.count);
    for (const c of g.cars) if (c.kind === 'me') c.steer += (clamp(input.steer, -1, 1) - c.steer) * Math.min(1, 10 * DT);
    return;
  }
  g.t += DT;
  for (const c of g.cars) {
    if (c.bump > 0) c.bump = Math.max(0, c.bump - DT);
    if (c.calm > 0) c.calm -= DT;
    if (c.spin > 0) {
      // Two whole turns on the spot it slides over, so that it looks along the road again at the end.
      c.spin = Math.max(0, c.spin - DT); c.h = wrap(c.h + c.turn * Math.PI * 4 / SPIN * DT); c.gas = 0; c.steer = c.turn; c.stuck = 0;
      const slow = Math.exp(-2.2 * DT); c.vx *= slow; c.vy *= slow; c.x += c.vx * DT; c.y += c.vy * DT;
      continue;
    }
    if (c.kind === 'net') { c.x += c.vx * DT; c.y += c.vy * DT; locate(tr, c); continue; }
    const inp = c.kind === 'bot' || c.done !== undefined ? drive(g, tr, c, rnd) : input;
    const gas = clamp(inp.gas, -1, 1);
    c.steer += (clamp(inp.steer, -1, 1) - c.steer) * Math.min(1, 10 * DT); c.gas = gas;
    const fx = Math.cos(c.h), fy = Math.sin(c.h);
    let vf = c.vx * fx + c.vy * fy, vl = -c.vx * fy + c.vy * fx;
    c.rough = Math.abs(c.lat) > ROAD - 3;
    const drag = c.rough ? ROUGH : ACC / TOP;
    if (gas > 0) vf += gas * ACC * DT;
    else if (gas < 0) vf = vf > 0 ? Math.max(0, vf + gas * BRAKE * DT) : vf + gas * ACC * 0.6 * DT;
    vf -= vf * drag * DT;
    if (gas === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 40 * DT);
    if (vf < -BACK) vf = -BACK;
    vl *= Math.exp(-GRIP * DT);
    c.h = wrap(c.h + c.steer * TURN * DT * clamp(vf / 90, -1, 1));
    const nx = Math.cos(c.h), ny = Math.sin(c.h);
    c.vx = nx * vf - ny * vl; c.vy = ny * vf + nx * vl;
    c.x += c.vx * DT; c.y += c.vy * DT;
  }
  // Cars shove each other: two discs that overlap are moved apart and trade their speed along the line between them.
  for (let i = 0; i < CARS; i++) for (let j = i + 1; j < CARS; j++) {
    const a = g.cars[i], b = g.cars[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= R * 2 || d < 1e-6) continue;
    const ma = a.kind !== 'net', mb = b.kind !== 'net'; if (!ma && !mb) continue;
    const ux = dx / d, uy = dy / d, over = R * 2 - d, share = ma && mb ? 0.5 : 1;
    if (ma) { a.x -= ux * over * share; a.y -= uy * over * share; }
    if (mb) { b.x += ux * over * share; b.y += uy * over * share; }
    const rel = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
    if (rel <= 0) continue;
    const p = rel * 0.85;
    if (ma) { a.vx -= ux * p; a.vy -= uy * p; }
    if (mb) { b.vx += ux * p; b.vy += uy * p; }
    if (rel > levelOf(g.level).knock) { whirl(a, rnd); whirl(b, rnd); }
    if (rel > 25) { a.bump = b.bump = 0.4; if (i === g.me || j === g.me) out.bump = Math.max(out.bump ?? 0, rel); }
  }
  // The fence of tyres: a car that reaches it is put back, bounces a little and is turned along the road.
  const lim = EDGE - R;
  for (let i = 0; i < CARS; i++) {
    const c = g.cars[i]; if (c.kind === 'net') continue;
    const before = c.prog;
    locate(tr, c);
    if (Math.abs(c.lat) > lim) {
      const s = Math.sign(c.lat), j = c.idx, nx = -tr.ty[j] * s, ny = tr.tx[j] * s, deep = Math.abs(c.lat) - lim;
      c.x -= nx * deep; c.y -= ny * deep; c.lat = s * lim;
      const vn = c.vx * nx + c.vy * ny;
      if (vn > 0) {
        c.vx -= nx * vn * 1.35; c.vy -= ny * vn * 1.35;
        const along = c.vx * tr.tx[j] + c.vy * tr.ty[j], want = Math.atan2(tr.ty[j], tr.tx[j]) + (along < 0 ? Math.PI : 0);
        c.h = wrap(c.h + wrap(want - c.h) * Math.min(1, 5 * DT + vn / 600));
        if (vn > 40 && c.slip > 0) whirl(c, rnd);
        if (vn > 40) { c.vx *= 0.9; c.vy *= 0.9; c.bump = Math.max(c.bump, 0.25); if (i === g.me) out.wall = Math.max(out.wall ?? 0, vn); }
      }
    }
    if (c.done === undefined && c.prog >= LAPS * tr.n) {
      // The exact moment of crossing, between this step and the one before.
      c.done = g.t - DT * (c.prog - LAPS * tr.n) / Math.max(1e-6, c.prog - before);
      if (i === g.me) { out.done = true; g.phase = 'over'; g.result = order(g); }
    } else if (i === g.me && c.done === undefined && Math.floor(c.prog / tr.n) > Math.floor(before / tr.n) && c.prog > 0) out.lap = lapOf(tr, c);
  }
  const me = g.cars[g.me];
  if (me && me.kind === 'me' && me.done === undefined) {
    const j = me.idx, along = me.vx * tr.tx[j] + me.vy * tr.ty[j];
    g.wrong = along < -30 && Math.cos(me.h) * tr.tx[j] + Math.sin(me.h) * tr.ty[j] < -0.3 ? g.wrong + DT : 0;
  } else g.wrong = 0;
}
/** Move the race on by `time` seconds in whole steps; what is left over comes back, for the next call. */
export function run(g: Game, time: number, input: Input, rnd: () => number, out: Happened): number {
  let n = 0;
  while (time >= DT && n++ < 6) { step(g, input, rnd, out); time -= DT; }
  return n > 6 ? 0 : time;
}

/** The player's race time in hundredths of a second, and the points it brings: the faster and the further in front, the more, and a place against better drivers is worth more. */
export const SCORE_MAX = 2400;
export const PLACE_BONUS = [400, 200, 80, 0];
export const hundredths = (seconds: number) => Math.max(1, Math.round(seconds * 100));
export function scoreOf(seconds: number, place: number, level: Level = 'hard'): number {
  return clamp(Math.round((200 - seconds) * 10), 0, 2000) + Math.round((PLACE_BONUS[place - 1] ?? 0) * levelOf(level).worth);
}
/** A race time as 1:07.42. */
export function clock(seconds: number, digits: 1 | 2 = 2): string {
  const u = digits === 2 ? 100 : 10, n = Math.max(0, Math.floor(seconds * u + 1e-6)), m = Math.floor(n / (60 * u)), s = Math.floor(n / u) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(n % u).padStart(digits, '0')}`;
}
/** The names of the four cars' colours; the computer's cars are called by them. */
export const NAMES = ['Tomato', 'Blueberry', 'Banana', 'Kiwi'];
export const COLOURS = ['#e8483f', '#3f8ee8', '#f2c230', '#4fb95a'];

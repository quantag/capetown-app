// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Ahoy, the battle of four little pirate ships. The rules, with no picture and no network, so they run anywhere.
 *
 * A round sea with four harbours, one for each pirate: an island with a house and a flag in the pirate's colour.
 * Every ship has one gun that fires straight ahead; the longer the fuse is held, the further the ball flies. Three
 * hits sink a ship. A sunk pirate comes back in a harbour that is still theirs; one who has no harbour left gets one spare
 * ship and is out after that; and late in the battle, in the storm, nobody comes back. Sail into somebody else's harbour and stay a moment, and it becomes yours, unless its owner is in it.
 * Every harbour has a cannon on its island that fires by itself at strangers who come near, for whoever owns the
 * harbour now; a ball that hits it silences it for a while. Whoever holds all four harbours wins; so does the last pirate afloat.
 *
 * A ship is 'me' (the hands at this device), 'bot' (the computer steers it here) or 'net' (another device works it
 * out and says where it is; here it only sails on as last told and is never hurt or moved by this device).
 */
export const SHIPS = 4;
export const STEP = 1 / 60;
export const NAMES = ['Tomato', 'Blueberry', 'Banana', 'Kiwi'];
export const COLOURS = ['#e8483f', '#3f8ee8', '#f2c230', '#4fb95a'];
/** The sea is a disc of this radius; the islands stand on a ring inside it. */
export const SEA = 640;
const PORT_RING = 430;
export const ISLE = 56;
/** The harbour is a circle of water in front of the island, towards the middle of the sea. */
export const HARBOUR = 48;
export const HULL = 9;
export const HP = 3;
export const CRUISE = 36, FULL = 56, SLOW = 7;
const TURN = 1.55;
/** The gun: seconds to the longest shot, how far the shortest and the longest fly, seconds until it is loaded again. */
export const CHARGE_S = 1.15, RANGE_MIN = 45, RANGE_MAX = 285, RELOAD = 0.75;
/** Seconds in a harbour until it is taken, until a sunk ship is back, and for which a ship that is back cannot be hit. */
export const TAKE_S = 4, BACK_S = 6, SAFE_S = 3;
/** After this many seconds a storm comes up: from then on a ship that sinks stays down, so every battle ends. */
export const STORM_S = 270;
/** And after this many it is over: whoever holds most harbours wins, then whoever sank most. */
export const END_S = 420;
/** Seconds in a harbour of one's own that mend one hit. */
export const MEND_S = 4;
/** The cannon of a harbour: how far it reaches, seconds between shots, until the first one at somebody who comes in, and for which its ball flies; how near a ball must come to silence it, and for how long. */
export const GUN_RANGE = 125, GUN_EVERY = 4, GUN_FIRST = 1.2, GUN_T = 1.4, GUN_HIT = 17, GUN_QUIET = 12;
export const SCORE_MAX = 4900;
/** How well the three pirates of the computer aim and decide. */
export const SKILLS = [0.6, 0.45, 0.3];

export type Kind = 'me' | 'bot' | 'net';
export interface Rock { x: number; y: number; r: number; palm?: boolean }
/** What stands in the sea besides the harbours: an islet in the middle and four rocks. The same for everybody. */
export const ROCKS: Rock[] = [
  { x: 0, y: 0, r: 30, palm: true },
  ...[0, 1, 2, 3].map((k) => ({ x: Math.cos(k * Math.PI / 2) * 300, y: Math.sin(k * Math.PI / 2) * 300, r: 17 })),
];

export interface Ship {
  x: number; y: number;
  /** Where the bow points, and how fast the ship sails. */
  h: number; v: number;
  /** The rudder as it stands now, -1..1 (it follows the hand with a little delay). */
  turn: number;
  hp: number;
  kind: Kind;
  skill: number;
  /** Afloat. A ship that is not is on its way down, and comes back after `back` seconds unless it is `out`. */
  alive: boolean; out: boolean; back: number;
  /** One new ship for a pirate who has no harbour left: so nobody is out at the first bad moment. */
  spare: boolean;
  /** Seconds for which it cannot be hit (just back). */
  safe: number;
  /** The fuse: 0..1 while it is held. */
  charge: number; holding: boolean; reload: number;
  /** Ships sunk and harbours taken by this pirate. */
  sunk: number; taken: number;
  /** For the picture: seconds since it was hit, since it fired, since it went down. */
  hurt: number; fired: number; down: number;
  mend: number;
  /** What the computer has in mind for this ship. */
  bot: { port: number; re: number; want: number; foe: number; away: number; hunt: boolean };
}
/** `gun`: the harbour whose cannon fired it; `by` is then who owned that harbour. */
export interface Ball { gun?: number; by: number; x: number; y: number; z: number; vx: number; vy: number; t: number; T: number; top: number }
export interface Port {
  /** The island, the middle of the harbour, and the direction from the middle of the sea to the island. */
  x: number; y: number; hx: number; hy: number; a: number;
  owner: number;
  /** Who is taking it, and how far that is, 0..1. */
  taker: number; prog: number;
  /** Its cannon: seconds until it fires, for which it is still silenced, since it fired, and where it points. */
  load: number; quiet: number; fired: number; aim: number;
}
export interface GunShot { n: number; x: number; y: number }
/** Things that are only seen: a splash, a hit, the smoke of a shot. */
export interface Fx { kind: 'splash' | 'hit' | 'smoke' | 'thud'; x: number; y: number; z: number; t: number }
export interface Game {
  ships: Ship[]; balls: Ball[]; ports: Port[]; fx: Fx[];
  t: number;
  phase: 'ready' | 'play' | 'over';
  /** Who won; -1 while nobody has (also when the player of a game alone is out). */
  winner: number;
  me: number;
  /** Whose ship the picture follows when my own is out for good. */
  watch?: number;
  /** A game between devices; `keeper` is the one device that decides about the harbours and the end. */
  net?: boolean; keeper?: boolean;
}
export interface Input { turn: number; sail: number; fire: boolean }
export interface Shot { by: number; x: number; y: number; h: number; c: number }
export interface Happened {
  shot?: Shot[]; gun?: GunShot[]; silenced?: { port: number; by: number }[]; splash?: boolean; hit?: number[]; thud?: boolean; bump?: boolean;
  storm?: boolean; sunk?: { i: number; by: number }[]; took?: { port: number; by: number; from: number }[];
  back?: number[]; mended?: number[]; over?: boolean;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** The angle `a` brought into -π..π. */
export const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
export const rangeOf = (c: number) => RANGE_MIN + (RANGE_MAX - RANGE_MIN) * clamp(c, 0, 1);
const flightOf = (c: number) => 0.55 + 0.95 * clamp(c, 0, 1);

export function newPorts(): Port[] {
  return Array.from({ length: SHIPS }, (_, i) => {
    const a = Math.PI / 4 + i * Math.PI / 2, cx = Math.cos(a), cy = Math.sin(a), hr = PORT_RING - ISLE - HARBOUR + 10;
    return { x: cx * PORT_RING, y: cy * PORT_RING, hx: cx * hr, hy: cy * hr, a, owner: i, taker: -1, prog: 0, load: GUN_FIRST, quiet: 0, fired: 9, aim: a + Math.PI };
  });
}
function place(s: Ship, p: Port) { s.x = p.hx; s.y = p.hy; s.h = wrap(p.a + Math.PI); s.v = 0; s.turn = 0; }
export function newGame(kinds: Kind[] = ['me', 'bot', 'bot', 'bot'], me = 0): Game {
  const ports = newPorts();
  let bots = 0;
  const ships = kinds.map((kind, i): Ship => {
    const s: Ship = { x: 0, y: 0, h: 0, v: 0, turn: 0, hp: HP, kind, skill: kind === 'bot' ? SKILLS[bots++ % SKILLS.length] : 1, alive: true, out: false, back: 0, spare: true, safe: 0, charge: 0, holding: false, reload: 0, sunk: 0, taken: 0, hurt: 9, fired: 9, down: 0, mend: 0, bot: { port: -1, re: 0, want: -1, foe: -1, away: 0, hunt: false } };
    place(s, ports[i]);
    return s;
  });
  return { ships, balls: [], ports, fx: [], t: 0, phase: 'ready', winner: -1, me };
}
export const begin = (g: Game) => { if (g.phase === 'ready') g.phase = 'play'; };
export const portsOf = (g: Game, i: number) => g.ports.filter((p) => p.owner === i).length;
/** Points of a game alone: for winning, for winning fast, and for what was sunk and taken on the way. */
export function scoreOf(g: Game): number {
  const s = g.ships[g.me];
  const v = g.winner === g.me ? 1000 + Math.round(5 * Math.max(0, 480 - g.t)) + 150 * Math.min(10, s.sunk) : 100 * Math.min(8, s.sunk) + 100 * Math.min(8, s.taken);
  return clamp(v, 0, SCORE_MAX);
}

/** A ball leaves the gun of ship `by` (also called for the shots other devices tell about). */
export function addBall(g: Game, sh: Shot) {
  const c = clamp(sh.c, 0, 1), T = flightOf(c), r = rangeOf(c);
  g.balls.push({ by: sh.by, x: sh.x, y: sh.y, z: 5, vx: Math.cos(sh.h) * r / T, vy: Math.sin(sh.h) * r / T, t: 0, T, top: 4 + 26 * c });
  g.fx.push({ kind: 'smoke', x: sh.x, y: sh.y, z: 5, t: 0 });
  const s = g.ships[sh.by]; if (s) s.fired = 0;
}
/** Where the cannon of a harbour stands: on the beach that looks at the harbour, beside the pier. */
export const gunAt = (p: Port) => ({ x: p.x - Math.cos(p.a) * (ISLE - 15) + Math.sin(p.a) * 23, y: p.y - Math.sin(p.a) * (ISLE - 15) - Math.cos(p.a) * 23 });
/** The cannon of harbour `n` fires at a place on the water. */
export function addGunBall(g: Game, m: GunShot) {
  const p = g.ports[m.n], q = gunAt(p);
  g.balls.push({ gun: m.n, by: p.owner, x: q.x, y: q.y, z: 5, vx: (m.x - q.x) / GUN_T, vy: (m.y - q.y) / GUN_T, t: 0, T: GUN_T, top: 24 });
  g.fx.push({ kind: 'smoke', x: q.x, y: q.y, z: 14, t: 0 });
  p.fired = 0; p.load = GUN_EVERY; p.aim = Math.atan2(m.y - q.y, m.x - q.x);
}
/** The cannons: each fires at the nearest stranger in reach. It aims at where the ship is heading, not too well: who keeps moving gets by. */
function guns(g: Game, rnd: () => number, out: Happened) {
  g.ports.forEach((p, n) => {
    p.fired += STEP; p.quiet = Math.max(0, p.quiet - STEP);
    const q = gunAt(p); let foe: Ship | undefined, fd = GUN_RANGE;
    g.ships.forEach((s, i) => { const d = Math.hypot(s.x - q.x, s.y - q.y); if (i !== p.owner && s.alive && s.safe <= 0 && d < fd) { fd = d; foe = s; } });
    if (!foe || p.quiet > 0) { p.load = Math.max(p.load - STEP, GUN_FIRST); return; }
    const f: Ship = foe, to = Math.atan2(f.y - q.y, f.x - q.x); p.aim = wrap(p.aim + wrap(to - p.aim) * Math.min(1, 5 * STEP));
    p.load -= STEP;
    if (p.load > 0 || (g.net && !g.keeper)) return;
    const m = { n, x: f.x + Math.cos(f.h) * f.v * GUN_T * 0.6 + (rnd() - 0.5) * 18, y: f.y + Math.sin(f.h) * f.v * GUN_T * 0.6 + (rnd() - 0.5) * 18 };
    addGunBall(g, m); (out.gun ??= []).push(m);
  });
}
function fire(g: Game, i: number, out: Happened) {
  const s = g.ships[i], sh: Shot = { by: i, x: s.x + Math.cos(s.h) * (HULL + 4), y: s.y + Math.sin(s.h) * (HULL + 4), h: s.h, c: s.charge };
  addBall(g, sh);
  (out.shot ??= []).push(sh);
  s.holding = false; s.charge = 0; s.reload = RELOAD;
}
/** Where a ball fired now by ship `s` with the fuse at `c` would come down. */
export const landing = (s: Ship, c: number) => { const r = rangeOf(c) + HULL + 4; return { x: s.x + Math.cos(s.h) * r, y: s.y + Math.sin(s.h) * r }; };

/** Ship `i` goes down, sunk by `by` (-1: nobody's shot). With a harbour left it comes back, else it is out. */
export function sink(g: Game, i: number, by: number, out: Happened) {
  const s = g.ships[i]; if (!s.alive) return;
  s.alive = false; s.hp = 0; s.down = 0; s.charge = 0; s.holding = false; s.v = 0; s.back = BACK_S;
  if (by >= 0 && by !== i && g.ships[by]) g.ships[by].sunk++;
  if (g.t >= STORM_S || (portsOf(g, i) === 0 && !s.spare)) s.out = true;
  (out.sunk ??= []).push({ i, by });
}
function comeBack(g: Game, i: number, out: Happened) {
  const s = g.ships[i], mine = g.ports.filter((p) => p.owner === i);
  // Home if it is still mine, else the harbour of mine that is furthest from any other ship.
  const far = (p: Port) => Math.min(...g.ships.map((o, j) => (j !== i && o.alive ? Math.hypot(o.x - p.hx, o.y - p.hy) : 1e9)));
  const p: Port | undefined = mine.find((q) => q === g.ports[i]) ?? mine.sort((a, b) => far(b) - far(a))[0];
  // With no harbour left the spare ship starts out at sea, before what used to be home.
  if (!p) { if (!s.spare) { s.out = true; return; } s.spare = false; place(s, g.ports[i]); s.x *= 0.62; s.y *= 0.62; } else place(s, p);
  s.alive = true; s.hp = HP; s.safe = SAFE_S; s.reload = 0; s.hurt = 9; s.fired = 9; s.mend = 0; s.bot.re = 0; s.bot.want = -1;
  (out.back ??= []).push(i);
}

function control(g: Game, i: number, inp: Input, out: Happened) {
  const s = g.ships[i], sail = clamp(inp.sail, -1, 1);
  const want = sail > 0 ? CRUISE + (FULL - CRUISE) * sail : CRUISE + (CRUISE - SLOW) * sail;
  s.v += (want - s.v) * Math.min(1, 1.6 * STEP);
  s.turn += (clamp(inp.turn, -1, 1) - s.turn) * Math.min(1, 7 * STEP);
  s.h = wrap(s.h + s.turn * TURN * (0.5 + 0.5 * s.v / FULL) * STEP);
  s.x += Math.cos(s.h) * s.v * STEP; s.y += Math.sin(s.h) * s.v * STEP;
  s.reload = Math.max(0, s.reload - STEP);
  if (inp.fire && s.reload <= 0) { s.holding = true; s.charge = Math.min(1, s.charge + STEP / CHARGE_S); }
  else if (s.holding) fire(g, i, out);
  // Land and the edge of the sea push a ship back and take its speed.
  const push = (cx: number, cy: number, r: number) => {
    const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy);
    if (d >= r + HULL || d === 0) return;
    s.x = cx + dx / d * (r + HULL); s.y = cy + dy / d * (r + HULL);
    if (s.v > SLOW * 1.5) { s.v *= 0.94; if (s.v > CRUISE * 0.8) out.bump = true; }
  };
  for (const p of g.ports) push(p.x, p.y, ISLE);
  for (const r of ROCKS) push(r.x, r.y, r.r);
  const far = Math.hypot(s.x, s.y);
  if (far > SEA) { s.x *= SEA / far; s.y *= SEA / far; }
  // In a harbour of one's own the ship is mended.
  const home = g.ports.find((p) => p.owner === i && Math.hypot(s.x - p.hx, s.y - p.hy) < HARBOUR);
  if (home && s.hp < HP) { s.mend += STEP; if (s.mend >= MEND_S) { s.mend = 0; s.hp++; (out.mended ??= []).push(i); } } else s.mend = 0;
}

/** The moment that passed: every ship, every ball, the harbours, and whether somebody has won. */
export function step(g: Game, input: Input, rnd: () => number, out: Happened = {}) {
  if (g.phase !== 'play') return;
  if (g.t < STORM_S && g.t + STEP >= STORM_S) out.storm = true;
  g.t += STEP;
  g.ships.forEach((s, i) => {
    s.hurt += STEP; s.fired += STEP;
    if (!s.alive) {
      s.down += STEP;
      if (s.kind !== 'net' && !s.out) { s.back -= STEP; if (s.back <= 0) comeBack(g, i, out); }
      return;
    }
    s.safe = Math.max(0, s.safe - STEP);
    if (s.kind === 'net') { s.x += Math.cos(s.h) * s.v * STEP; s.y += Math.sin(s.h) * s.v * STEP; if (s.holding) s.charge = Math.min(1, s.charge + STEP / CHARGE_S); return; }
    control(g, i, s.kind === 'me' ? input : think(g, i, rnd), out);
  });
  // Two ships cannot be in one place: they push each other apart (a ship of another device moves only there).
  for (let i = 0; i < g.ships.length; i++) for (let j = i + 1; j < g.ships.length; j++) {
    const a = g.ships[i], b = g.ships[j]; if (!a.alive || !b.alive) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= HULL * 2 || d === 0) continue;
    const over = HULL * 2 - d, ma = a.kind === 'net' ? 0 : b.kind === 'net' ? 1 : 0.5, mb = b.kind === 'net' ? 0 : a.kind === 'net' ? 1 : 0.5;
    a.x -= dx / d * over * ma; a.y -= dy / d * over * ma; b.x += dx / d * over * mb; b.y += dy / d * over * mb;
  }
  guns(g, rnd, out);
  for (let n = g.balls.length - 1; n >= 0; n--) {
    const b = g.balls[n];
    // A cannon's ball belongs to whoever has the harbour now, so it never hurts the pirate who has just taken it.
    if (b.gun !== undefined) b.by = g.ports[b.gun].owner;
    b.t += STEP; b.x += b.vx * STEP; b.y += b.vy * STEP;
    const u = b.t / b.T; b.z = 5 * (1 - u) + b.top * 4 * u * (1 - u);
    let gone = false;
    for (let j = 0; j < g.ships.length && !gone; j++) {
      const s = g.ships[j];
      if (j === b.by || !s.alive || b.z > 10 || Math.hypot(s.x - b.x, s.y - b.y) > HULL + 3.5) continue;
      gone = true;
      g.fx.push({ kind: 'hit', x: b.x, y: b.y, z: 4, t: 0 });
      // Whether a ship of another device was hurt is that device's word.
      if (s.kind === 'net' || s.safe > 0) continue;
      s.hp--; s.hurt = 0; (out.hit ??= []).push(j);
      if (s.hp <= 0) sink(g, j, b.by, out);
    }
    if (!gone && b.gun === undefined && b.z < 18) g.ports.forEach((p, k) => {
      const q = gunAt(p); if (gone || p.owner === b.by || Math.hypot(q.x - b.x, q.y - b.y) > GUN_HIT) return;
      gone = true; if (p.quiet <= 0) (out.silenced ??= []).push({ port: k, by: b.by }); p.quiet = GUN_QUIET; g.fx.push({ kind: 'hit', x: q.x, y: q.y, z: 12, t: 0 }); out.thud = true;
    });
    if (!gone && b.gun === undefined && b.z < 16 && (g.ports.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < ISLE - 2) || ROCKS.some((r) => Math.hypot(r.x - b.x, r.y - b.y) < r.r - 1))) { gone = true; g.fx.push({ kind: 'thud', x: b.x, y: b.y, z: 2, t: 0 }); out.thud = true; }
    if (!gone && u >= 1) { gone = true; g.fx.push({ kind: 'splash', x: b.x, y: b.y, z: 0, t: 0 }); out.splash = true; }
    if (gone) g.balls.splice(n, 1);
  }
  for (let n = g.fx.length - 1; n >= 0; n--) { g.fx[n].t += STEP; if (g.fx[n].t > 0.9) g.fx.splice(n, 1); }
  if (g.net && !g.keeper) return;
  harbours(g, out);
}

/** Who stands in which harbour, what is taken, and whether the game is over. In a game between devices one device does this. */
export function harbours(g: Game, out: Happened) {
  for (let n = 0; n < g.ports.length; n++) {
    const p = g.ports[n], inside: number[] = [];
    g.ships.forEach((s, i) => { if (s.alive && Math.hypot(s.x - p.hx, s.y - p.hy) < HARBOUR) inside.push(i); });
    const others = inside.filter((i) => i !== p.owner);
    if (others.length && !inside.includes(p.owner)) {
      const taker = others.includes(p.taker) ? p.taker : others[0];
      if (taker !== p.taker) { p.taker = taker; p.prog = 0; }
      p.prog += STEP / TAKE_S;
      if (p.prog >= 1) { const from = p.owner; p.owner = taker; p.taker = -1; p.prog = 0; g.ships[taker].taken++; (out.took ??= []).push({ port: n, by: taker, from }); }
    } else if (!others.length && p.prog > 0) { p.prog = Math.max(0, p.prog - STEP / TAKE_S); if (p.prog === 0) p.taker = -1; }
  }
  const first = g.ports[0].owner, afloat = g.ships.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);
  if (g.ports.every((p) => p.owner === first)) end(g, first, out);
  else if (afloat.length === 1) end(g, afloat[0], out);
  else if (!g.net && g.ships[g.me].out) end(g, -1, out);
  else if (g.t >= END_S || !afloat.length) end(g, (afloat.length ? afloat : g.ships.map((_, i) => i)).sort((a, b) => portsOf(g, b) - portsOf(g, a) || g.ships[b].sunk - g.ships[a].sunk || a - b)[0], out);
}
export function end(g: Game, winner: number, out: Happened) { if (g.phase === 'over') return; g.phase = 'over'; g.winner = winner; out.over = true; }

/** Runs the game on by `secs` in whole steps; returns the rest that did not fill a step. */
export function run(g: Game, secs: number, input: Input, rnd: () => number, out: Happened): number {
  let n = 0;
  while (secs >= STEP && n++ < 6) { step(g, input, rnd, out); secs -= STEP; }
  return n > 6 ? 0 : secs;
}

/**
 * The computer at the helm of ship `i`. It sails for the nearest harbour that is not its own, hurries home when
 * somebody is taking one of its own nearby, turns its gun on a ship that comes close, and keeps clear of land.
 */
export function think(g: Game, i: number, rnd: () => number): Input {
  const s = g.ships[i], b = s.bot;
  b.re -= STEP; b.away -= STEP;
  const hd = (p: Port) => Math.hypot(p.hx - s.x, p.hy - s.y);
  if (b.re <= 0 || b.port < 0 || (g.ports[b.port].owner === i && g.ports[b.port].prog === 0)) {
    b.re = 1.2 + rnd() * 0.8;
    const mine = g.ports.findIndex((p) => p.owner === i && p.prog > 0 && hd(p) < 380);
    if (mine >= 0) b.port = mine;
    else {
      let best = -1, bd = 1e9;
      g.ports.forEach((p, n) => {
        if (p.owner === i) return;
        const o = g.ships[p.owner], guarded = o.alive && Math.hypot(o.x - p.hx, o.y - p.hy) < 140 ? 160 : 0;
        const d = hd(p) + guarded + (n === b.port ? -90 : 0) + rnd() * 60;
        if (d < bd) { bd = d; best = n; }
      });
      b.port = best;
    }
    // The nearest ship worth a shot.
    // With one other pirate left (or late in the game) it goes looking for it, else both would
    // only sail round taking each other's empty harbours.
    b.foe = -1; b.hunt = g.t > 240 || g.ships.filter((o, j) => j !== i && !o.out).length === 1;
    let fd = b.hunt ? 1e9 : RANGE_MAX + 40;
    g.ships.forEach((o, j) => { if (j === i || !o.alive) return; const d = Math.hypot(o.x - s.x, o.y - s.y); if (d < fd) { fd = d; b.foe = j; } });
  }
  const goal = b.port >= 0 ? g.ports[b.port] : undefined;
  let tx = goal ? goal.hx : 0, ty = goal ? goal.hy : 0, sail = 1, fireAt = -1;
  const inGoal = !!goal && hd(goal) < HARBOUR - 12;
  const foe = b.foe >= 0 && g.ships[b.foe].alive ? g.ships[b.foe] : undefined;
  if (foe) {
    const d = Math.hypot(foe.x - s.x, foe.y - s.y), T = flightOf((d - RANGE_MIN) / (RANGE_MAX - RANGE_MIN));
    // Aim where the other ship will be when the ball comes down.
    const lx = foe.x + Math.cos(foe.h) * foe.v * T * 0.9, ly = foe.y + Math.sin(foe.h) * foe.v * T * 0.9;
    const ld = Math.hypot(lx - s.x, ly - s.y), off = wrap(Math.atan2(ly - s.y, lx - s.x) - s.h);
    const near = b.hunt || d < 150 + 90 * s.skill || (goal ? d < hd(goal) * 0.8 : true);
    // It fights unless it is busy taking a harbour that nobody defends.
    const taking = !!goal && goal.owner !== i && inGoal && !(Math.hypot(foe.x - goal.hx, foe.y - goal.hy) < HARBOUR + 30);
    // Too close to bring the gun round: sail on for a moment, then come about.
    if (d < 34 && b.away <= 0 && Math.abs(off) > 0.5) b.away = 2.2 + rnd();
    if (near && !taking && foe.safe <= 0.5 && b.away <= 0) { tx = lx; ty = ly; }
    if (Math.abs(off) < 0.07 + (1 - s.skill) * 0.09 && ld > HULL + 6 && ld < RANGE_MAX + 15 && foe.safe <= 0.3) fireAt = ld;
  }
  if (inGoal && goal!.owner !== i) sail = -1;
  // Keep clear of land that lies on the way.
  const gx = tx - s.x, gy = ty - s.y, gd = Math.hypot(gx, gy) || 1;
  const avoid = (cx: number, cy: number, r: number) => {
    const ox = cx - s.x, oy = cy - s.y, along = (ox * gx + oy * gy) / gd;
    if (along < 0 || along > gd) return;
    const side = (ox * gy - oy * gx) / gd, room = r + HULL + 14;
    if (Math.abs(side) > room) return;
    // Pass on the side the course already leans to.
    const k = side >= 0 ? 1 : -1;
    tx = cx + (-gy / gd) * k * (room + 10); ty = cy + (gx / gd) * k * (room + 10);
  };
  for (const r of ROCKS) avoid(r.x, r.y, r.r);
  for (const p of g.ports) if (!(goal === p)) avoid(p.x, p.y, ISLE);
  const turn = clamp(wrap(Math.atan2(ty - s.y, tx - s.x) - s.h) * 2.2, -1, 1);
  if (Math.abs(turn) > 0.9 && sail > 0) sail = 0.2;
  // The gun: hold the fuse for as long as the distance asks, give or take what this pirate's eye is off by.
  let fire = false;
  if (s.holding) fire = s.charge < b.want;
  else if (fireAt > 0 && g.t > 6 && s.reload <= 0 && rnd() < 0.05 + 0.12 * s.skill) {
    b.want = clamp((fireAt - RANGE_MIN - HULL - 4) / (RANGE_MAX - RANGE_MIN) + (rnd() - 0.5) * (1 - s.skill) * 0.34, 0.02, 1);
    fire = true;
  }
  return { turn, sail, fire };
}
/** The computer at the player's helm, for tests and for tuning. */
export const pilot = (g: Game, rnd: () => number): Input => { const s = g.ships[g.me]; if (!s.alive) return { turn: 0, sail: 0, fire: false }; const k = s.skill; s.skill = 0.75; const r = think(g, g.me, rnd); s.skill = k; return r; };

/** What a kept record may hold: the best score and the games won. */
export function keptFrom(x: unknown): { best: number; wins: number } {
  const k = x as { best?: unknown; wins?: unknown } | null | undefined, ok = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
  return { best: k && ok(k.best, SCORE_MAX) ? k.best : 0, wins: k && ok(k.wins, 1e6) ? k.wins : 0 };
}

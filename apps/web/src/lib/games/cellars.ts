// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { LEVELS, type Level, type SectorDef } from './cellarsLevels';

/**
 * Boom, our own first-person shooter for one player (the code keeps the id "cellars" of the small game it grew
 * out of). You go down through an abandoned mine: find the keys, throw the switches, shoot what crawls there
 * and reach the way out of every level. Engine, monsters, weapons, levels and pictures are all our own.
 *
 * A level is a grid of cells. Every cell has a floor and a ceiling of its own height, so there are steps,
 * ledges, pits, windows, lifts that ride between two heights, doors that slide up and open sky. A cell whose
 * ceiling is not above its floor is a wall. Lengths and heights are in cells, times in seconds, angles in
 * radians (0 looks east, and a growing angle turns to the right).
 *
 * Nothing here asks the clock or the device for chance: the little chance there is (how hard a hit lands, how
 * the pellets spread) comes from a counter kept in the game, so the same keys at the same moments give the
 * same game on every device and a challenge needs no seed.
 */
export const STEP = 1 / 60;
export const LIVES = 3, MAX_LIVES = 3, HEALTH = 100, ARMOUR = 100;

/** What a cell is. */
export const OPEN = 0, WALL = 1, DOOR = 2, LIFT = 3, SWITCH = 4, EXIT = 5;
export * from './cellarsLevels';
import { F_GRATE, F_METAL, W_BONES, W_BRICK, W_CARVED, W_DOOR, W_DOOR_BLUE, W_DOOR_RED, W_DOOR_YELLOW, W_EXIT, W_GATE, W_LAMP, W_METAL, W_PANEL, W_PIPES, W_ROCK, W_STAINED, W_SWITCH, W_SWITCH_ON, W_WOOD } from './cellarsLevels';

/** The player: half its width, its height, how high a step it takes without a jump, where its eyes are. */
export const R = 0.24, TALL = 0.62, STEP_UP = 0.27, EYE = 0.5;
const WALK = 3.6, TURN = 2.6, GRAVITY = 14;
/** How far beside a monster a shot still counts, as an angle. It makes aiming with a thumb fair. */
const AIM = 0.07;

/** The weapons. `ammo` is the kind it eats (-1: none), `use` how much per shot. */
export const BAR = 0, PISTOL = 1, SHOTGUN = 2, RIPPER = 3, LAUNCHER = 4;
export const BULLETS = 0, SHELLS = 1, ROCKETS = 2;
export const AMMO_MAX = [200, 50, 20];
export const WEAPONS = [
  { name: 'Iron bar', ammo: -1, use: 0, every: 0.45, pellets: 0, spread: 0, dmg: [14, 24] },
  { name: 'Pistol', ammo: BULLETS, use: 1, every: 0.36, pellets: 1, spread: 0.012, dmg: [9, 15] },
  { name: 'Shotgun', ammo: SHELLS, use: 1, every: 0.9, pellets: 7, spread: 0.1, dmg: [6, 11] },
  { name: 'Ripper', ammo: BULLETS, use: 1, every: 0.11, pellets: 1, spread: 0.035, dmg: [8, 13] },
  { name: 'Launcher', ammo: ROCKETS, use: 1, every: 0.85, pellets: 0, spread: 0, dmg: [70, 100] },
];

/** The monsters. Husks shoot, foremen fire a spread of nails, hounds bite, shrikes fly and spit, wardens throw fire, butchers hit hard, the furnace is the last of them. A barrel is no monster, but it stands, takes hits and blows up. */
export const HUSK = 0, HOUND = 1, WARDEN = 2, BUTCHER = 3, FURNACE = 4, BARREL = 5, FOREMAN = 6, SHRIKE = 7;
export const KINDS = [
  { name: 'husk', r: 0.27, tall: 0.82, hp: 30, speed: 1.3, far: true, dmg: [3, 9], every: 1.7, wind: 0.45, pain: 0.7, pts: 100 },
  { name: 'hound', r: 0.3, tall: 0.55, hp: 40, speed: 3.1, far: false, dmg: [6, 12], every: 0.7, wind: 0.25, pain: 0.6, pts: 150 },
  { name: 'warden', r: 0.3, tall: 0.9, hp: 70, speed: 1.5, far: true, dmg: [10, 18], every: 1.9, wind: 0.5, pain: 0.4, pts: 250 },
  { name: 'butcher', r: 0.4, tall: 0.95, hp: 220, speed: 1.9, far: false, dmg: [18, 30], every: 1.0, wind: 0.4, pain: 0.2, pts: 500 },
  { name: 'furnace', r: 0.5, tall: 1.25, hp: 900, speed: 1.1, far: true, dmg: [14, 22], every: 2.3, wind: 0.7, pain: 0.04, pts: 2000 },
  { name: 'barrel', r: 0.22, tall: 0.5, hp: 15, speed: 0, far: false, dmg: [0, 0], every: 9, wind: 9, pain: 0, pts: 0 },
  { name: 'foreman', r: 0.3, tall: 0.9, hp: 60, speed: 1.2, far: true, dmg: [3, 7], every: 2.1, wind: 0.55, pain: 0.5, pts: 200 },
  { name: 'shrike', r: 0.27, tall: 0.5, hp: 45, speed: 2.0, far: true, dmg: [7, 13], every: 2.2, wind: 0.45, pain: 0.6, pts: 200 },
];
/** What a monster is doing. A dead one stays where it fell. */
export const ASLEEP = 0, CHASE = 1, ATTACK = 2, PAIN = 3, DYING = 4, DEAD = 5;
/** How high over the floor a shrike flies. */
export const HOVER = 0.42;
const SIGHT = 14, HEAR = 14, REACH = 0.75, DIE = 0.55;
export const POINTS = { gold: 25, secret: 100, level: 500, second: 5, life: 300 };

export type ItemKind = 'red' | 'blue' | 'yellow' | 'med' | 'vial' | 'armour' | 'clip' | 'shells' | 'rockets' | 'shotgun' | 'ripper' | 'launcher' | 'gold';
export type DecorKind = 'lamp' | 'bones' | 'hang' | 'cart';
export interface Monster { kind: number; x: number; y: number; z: number; hp: number; state: number; /** Time left in this state. */ t: number; /** Time to its next attack. */ wait: number; fired: boolean; /** Lit for a moment after a hit. */ hurt: number; /** How far it has walked, for its legs. */ walked: number }
export interface Item { kind: ItemKind; x: number; y: number; taken: boolean }
export interface Decor { kind: DecorKind; x: number; y: number }
/** Something that flies: fire from a warden (0), the furnace's (1), a rocket of yours (2), a shrike's spit (3). */
export interface Shot { kind: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; dmg: number; mine: boolean }
/** Something seen for a moment: dust from a wall (0), blood (1), a blast (2). */
export interface Puff { kind: number; x: number; y: number; z: number; t: number }
/** A door (its ceiling moves) or a lift (its floor moves). `pos` runs from 0, shut or up, to 1, open or down. */
export interface Mover { cell: number; lift: boolean; lo: number; hi: number; pos: number; dir: number; wait: number; key: '' | 'red' | 'blue' | 'yellow'; secret: boolean; /** A wall that opens when this key is taken, with company behind it. */ trap: '' | 'red' | 'blue' | 'yellow'; gate: boolean; stays: boolean; group: number }
export interface Begun { score: number; armour: number; has: number; ammo: number[]; weapon: number }
export interface Game {
  level: number; /** A map of somebody's own, played alone in place of our levels. */ own?: Level; w: number; h: number;
  /** Per cell: what it is, floor and ceiling height, light (0 to 15), the three pictures, and what its floor costs per second. */
  kind: Uint8Array; fl: Float32Array; ce: Float32Array; light: Uint8Array; wt: Uint8Array; ft: Uint8Array; ct: Uint8Array; burn: Uint8Array;
  /** A cell cut by a slanted wall: which corner is solid (1 north-west, 2 north-east, 3 south-east, 4 south-west), and whether its light flickers. */
  diag: Uint8Array; flick: Uint8Array;
  /** The colour of the light. */ air: number[];
  movers: Mover[]; moverAt: Int16Array; switched: boolean;
  x: number; y: number; z: number; vz: number; a: number; /** The height the eyes follow, so that a step is not a jolt. */ view: number;
  health: number; armour: number; lives: number; score: number; begun: Begun;
  /** Weapons owned, as bits, the one in the hand, and the one asked for next. */
  has: number; weapon: number; want: number; ammo: number[];
  keys: { red: boolean; blue: boolean; yellow: boolean };
  time: number; left: number; kills: number; foes: number; secrets: number; hidden: number; gold: number; treasure: number;
  phase: 'ready' | 'play' | 'over'; won: boolean;
  monsters: Monster[]; items: Item[]; decor: Decor[]; shots: Shot[]; puffs: Puff[];
  /** Time to the next shot, how long the last one still shows, how long the last hurt still shows, how far you have walked, time on a burning floor. */
  cool: number; flash: number; hit: number; walked: number; burnt: number;
  /** What the player holds: forward and back, sideways, turning (each -1 to 1), the trigger, and a turn made by dragging. */
  move: number; strafe: number; turn: number; fire: boolean; swing: number;
  /** Steps to the player from every cell, for monsters that do not see you, and the cell it was counted from. */
  field: Int16Array; fieldAt: number;
  seed: number;
}
export interface Happened { /** The weapon that went off, plus one. */ shot: number; empty: boolean; struck: boolean; killed: number; blast: boolean; woke: boolean; growl: number; hurt: boolean; key: boolean; door: boolean; locked: string; lift: boolean; sw: boolean; secret: boolean; item: boolean; weapon: boolean; gold: number; lost: boolean; cleared: boolean; over: boolean; bonus: number }
export const nothing = (): Happened => ({ shot: 0, empty: false, struck: false, killed: 0, blast: false, woke: false, growl: 0, hurt: false, key: false, door: false, locked: '', lift: false, sw: false, secret: false, item: false, weapon: false, gold: 0, lost: false, cleared: false, over: false, bonus: 0 });

export const WALLS: Record<string, number> = { B: W_BRICK, M: W_METAL, R: W_ROCK, W: W_WOOD, A: W_LAMP, K: W_STAINED, I: W_PIPES, C: W_PANEL, H: W_BONES, N: W_CARVED };
export const DOORS: Record<string, Mover['key']> = { D: '', r: 'red', b: 'blue', y: 'yellow', S: '', G: '', '(': '', ')': '', '&': '' };
const TRAPS: Record<string, Mover['trap']> = { '(': 'red', ')': 'blue', '&': 'yellow' };
export const ITEMS: Record<string, ItemKind> = { r: 'red', b: 'blue', y: 'yellow', h: 'med', v: 'vial', a: 'armour', c: 'clip', x: 'shells', o: 'rockets', '2': 'shotgun', '3': 'ripper', '4': 'launcher', g: 'gold' };
export const FOES: Record<string, number> = { z: HUSK, d: HOUND, w: WARDEN, u: BUTCHER, F: FURNACE, O: BARREL, m: FOREMAN, s: SHRIKE };
export const DECOR: Record<string, DecorKind> = { l: 'lamp', k: 'bones', n: 'hang', t: 'cart' };

/** Chance without a die: the next number between 0 and 1 from the game's own counter. */
export function rnd(g: Game): number { g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0; return g.seed / 4294967296; }
const between = (g: Game, r: number[]) => r[0] + rnd(g) * (r[1] - r[0]);

/**
 * A level as cells, with what stands in it. In the plan `#` is the level's own wall and B M R W A K I other
 * walls; D is a door, r b y doors that want a key, S a door that looks like a wall, G a gate that only the
 * switch T opens, E a lift, X the switch that ends the level. Every other sign is a kind of floor from the
 * level's legend. The second drawing, of the same size, says what stands where.
 */
export function levelCells(level: number | Level) {
  const L: Level = typeof level === 'number' ? LEVELS[level - 1] : level, rows = L.plan, h = rows.length, w = Math.max(...rows.map((r) => r.length)), n = w * h;
  const kind = new Uint8Array(n), fl = new Float32Array(n), ce = new Float32Array(n), light = new Uint8Array(n), wt = new Uint8Array(n), ft = new Uint8Array(n), ct = new Uint8Array(n), burn = new Uint8Array(n), diag = new Uint8Array(n), flick = new Uint8Array(n);
  const sector = (ch: string): Required<SectorDef> => ({ f: 0, c: 1, l: 9, ft: L.floor, ct: L.roof, wt: L.wall, hurt: 0, flick: 0, ...(L.legend[ch] ?? {}) });
  const sign = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? '#' : rows[y][x] ?? '#');
  const special = (ch: string) => ch === '#' || ch in WALLS || ch in DOORS || ch === 'E' || ch === 'T' || ch === 'X' || ch === '/';
  const around = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ax, ay]) => sign(x + ax, y + ay)).filter((c) => !special(c)).map(sector);
  const movers: Mover[] = [], moverAt = new Int16Array(n).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = sign(x, y), i = y * w + x;
    if (ch === '#' || ch in WALLS || ch === 'T' || ch === 'X') {
      kind[i] = ch === 'T' ? SWITCH : ch === 'X' ? EXIT : WALL; wt[i] = ch === 'T' ? W_SWITCH : ch === 'X' ? W_EXIT : ch === '#' ? L.wall : WALLS[ch];
      light[i] = 9; continue;
    }
    const near = around(x, y);
    if (ch === '/') {
      // A slanted wall: the corner between two walls is filled, the rest is floor like that of its neighbours.
      const shut = (ax: number, ay: number) => { const c = sign(x + ax, y + ay); return c === '#' || c in WALLS || c === 'T' || c === 'X'; };
      const north = shut(0, -1), west = shut(-1, 0), s = near[0] ?? sector('.');
      diag[i] = north ? (west ? 1 : 2) : west ? 4 : 3;
      const beside = sign(x, north ? y - 1 : y + 1);
      kind[i] = OPEN; fl[i] = s.f; ce[i] = s.c; light[i] = s.l; ft[i] = s.ft; ct[i] = s.ct; wt[i] = WALLS[beside] ?? L.wall; burn[i] = s.hurt; flick[i] = s.flick; continue;
    }
    if (ch in DOORS) {
      // A door stands on the lowest floor beside it and opens a little lower than the lowest ceiling there.
      const f = near.length ? Math.min(...near.map((s) => s.f)) : 0, top = Math.min(f + 0.92, near.length ? Math.min(...near.map((s) => s.c)) : 1);
      const s = near[0] ?? sector('.');
      kind[i] = DOOR; fl[i] = f; ce[i] = f; light[i] = s.l; ft[i] = s.ft; ct[i] = F_METAL;
      wt[i] = ch === 'S' || ch in TRAPS ? WALLS[[sign(x, y - 1), sign(x - 1, y)].find((c) => c in WALLS) ?? ''] ?? L.wall : ch === 'G' ? W_GATE : ch === 'r' ? W_DOOR_RED : ch === 'b' ? W_DOOR_BLUE : ch === 'y' ? W_DOOR_YELLOW : W_DOOR;
      moverAt[i] = movers.length;
      movers.push({ cell: i, lift: false, lo: f, hi: top, pos: 0, dir: 0, wait: 0, key: DOORS[ch], secret: ch === 'S', trap: TRAPS[ch] ?? '', gate: ch === 'G', stays: ch !== 'D', group: movers.length });
      continue;
    }
    if (ch === 'E') {
      // A lift rides between the highest and the lowest floor beside it, and waits at the top.
      const own = L.legend.E, s = sector('E'), fs = near.map((q) => q.f), hi = own?.f ?? Math.max(...fs), lo = Math.min(...fs);
      kind[i] = LIFT; fl[i] = hi; ce[i] = own?.c ?? Math.max(...near.map((q) => q.c)); light[i] = s.l; ft[i] = F_METAL; ct[i] = s.ct; wt[i] = W_METAL;
      moverAt[i] = movers.length;
      movers.push({ cell: i, lift: true, lo, hi, pos: 0, dir: 0, wait: 0, key: '', secret: false, trap: '', gate: false, stays: false, group: -1 });
      continue;
    }
    const s = sector(ch);
    kind[i] = OPEN; fl[i] = s.f; ce[i] = s.c; light[i] = s.l; ft[i] = s.ft; ct[i] = s.ct; wt[i] = s.wt; burn[i] = s.hurt; flick[i] = s.flick;
  }
  // Lift cells that touch ride together.
  for (const m of movers) {
    if (!m.lift || m.group >= 0) continue;
    const queue = [m]; m.group = m.cell;
    for (let q = 0; q < queue.length; q++) for (const j of [queue[q].cell - w, queue[q].cell + 1, queue[q].cell + w, queue[q].cell - 1]) {
      const o = j >= 0 && j < n ? movers[moverAt[j]] : undefined;
      if (o && o.lift && o.group < 0) { o.group = m.cell; queue.push(o); }
    }
    const lo = Math.min(...queue.map((o) => o.lo)), hi = Math.max(...queue.map((o) => o.hi));
    for (const o of queue) { o.lo = lo; o.hi = hi; fl[o.cell] = hi; }
  }
  const monsters: { kind: number; x: number; y: number }[] = [], items: { kind: ItemKind; x: number; y: number }[] = [], decor: Decor[] = [];
  let start = { x: 1.5, y: 1.5 };
  for (const token of L.things.split(' ')) {
    const ch = token[0], [x, y] = token.slice(1).split(',').map(Number), at = { x: x + 0.5, y: y + 0.5 };
    if (ch === 'P') start = at; else if (ch in FOES) monsters.push({ kind: FOES[ch], ...at }); else if (ch in ITEMS) items.push({ kind: ITEMS[ch], ...at }); else if (ch in DECOR) decor.push({ kind: DECOR[ch], ...at });
  }
  return { w, h, kind, fl, ce, light, wt, ft, ct, burn, diag, flick, movers, moverAt, start, monsters, items, decor };
}
const inside = (g: Game, cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < g.w && cy < g.h;
/** Whether a cell is closed from floor to ceiling. Everything outside the level is. */
export const solidAt = (g: Game, cx: number, cy: number) => !inside(g, cx, cy) || g.ce[cy * g.w + cx] - g.fl[cy * g.w + cx] < 0.01;
/** The floor under a place. */
export const floorAt = (g: Game, x: number, y: number) => { const cx = Math.floor(x), cy = Math.floor(y); return inside(g, cx, cy) ? g.fl[cy * g.w + cx] : 0; };

/** The map a game is in. */
export const mapOf = (g: Game, level = g.level): Level => g.own ?? LEVELS[level - 1];
export function startLevel(g: Game, level: number) {
  const l = levelCells(g.own ?? level);
  g.level = level; g.w = l.w; g.h = l.h;
  g.kind = l.kind; g.fl = l.fl; g.ce = l.ce; g.light = l.light; g.wt = l.wt; g.ft = l.ft; g.ct = l.ct; g.burn = l.burn; g.diag = l.diag; g.flick = l.flick; g.air = mapOf(g, level).air ?? [1, 1, 1];
  g.movers = l.movers; g.moverAt = l.moverAt; g.switched = false;
  g.x = l.start.x; g.y = l.start.y; g.z = floorAt(g, g.x, g.y); g.vz = 0; g.view = g.z; g.a = mapOf(g, level).face;
  g.health = HEALTH; g.keys = { red: false, blue: false, yellow: false }; g.time = 0;
  g.monsters = l.monsters.map((m) => ({ ...m, z: floorAt(g, m.x, m.y) + (m.kind === SHRIKE ? HOVER : 0), hp: KINDS[m.kind].hp, state: ASLEEP, t: 0, wait: 0.6, fired: false, hurt: 0, walked: 0 }));
  g.items = l.items.map((i) => ({ ...i, taken: false }));
  g.decor = l.decor; g.shots = []; g.puffs = [];
  g.foes = g.monsters.filter((m) => m.kind !== BARREL).length; g.left = g.foes; g.kills = 0;
  g.hidden = g.movers.filter((m) => m.secret).length; g.secrets = 0;
  g.treasure = g.items.filter((i) => i.kind === 'gold').length; g.gold = 0;
  g.cool = 0; g.flash = 0; g.hit = 0; g.walked = 0; g.burnt = 0;
  g.move = 0; g.strafe = 0; g.turn = 0; g.fire = false; g.swing = 0;
  g.field = new Int16Array(l.w * l.h); g.fieldAt = -1;
  g.seed = level * 7919;
  g.begun = { score: g.score, armour: g.armour, has: g.has, ammo: g.ammo.slice(), weapon: g.weapon };
  g.want = g.weapon;
  g.phase = 'ready';
}
export function newGame(): Game {
  const g = { score: 0, lives: LIVES, won: false, armour: 0, has: (1 << BAR) | (1 << PISTOL), weapon: PISTOL, ammo: [50, 0, 0] } as Game;
  startLevel(g, 1);
  return g;
}
/** A game that has one map only, for example one made in the editor. Ask levelFaults first whether it can be played. */
export function customGame(level: Level): Game {
  const g = { score: 0, lives: LIVES, won: false, armour: 0, has: (1 << BAR) | (1 << PISTOL), weapon: PISTOL, ammo: [50, 0, 0], own: level } as Game;
  startLevel(g, 1);
  return g;
}
const unit = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v || 0);
/** What the player holds right now. */
export function setInput(g: Game, move: number, strafe: number, turn: number, fire: boolean) { g.move = unit(move); g.strafe = unit(strafe); g.turn = unit(turn); g.fire = fire; }
/** A turn made by dragging over the picture; it is taken with the next step. */
export function turnBy(g: Game, angle: number) { if (Number.isFinite(angle)) g.swing += Math.max(-1, Math.min(1, angle)); }
/** Takes another weapon into the hand, if you own it. `next` walks through the ones you own. */
export function choose(g: Game, weapon: number | 'next') {
  if (weapon === 'next') { for (let n = 1; n <= WEAPONS.length; n++) { const w = (g.want + n) % WEAPONS.length; if (g.has & (1 << w)) { g.want = w; return; } } return; }
  if (Number.isInteger(weapon) && weapon >= 0 && weapon < WEAPONS.length && g.has & (1 << weapon)) g.want = weapon;
}
/** A level (or a new life) waits until the player does something. */
export function begin(g: Game) { if (g.phase === 'ready') g.phase = 'play'; }

/** How far inside the open part of a slanted cell a point lies (below 0: in the wall); u and v count from the cell's north-west corner. */
export const openness = (d: number, u: number, v: number) => (d === 1 ? u + v - 1 : d === 2 ? v - u : d === 3 ? 1 - u - v : u - v);
/** Where a look from (u, v) along (dx, dy) meets the slanted wall of a cell it entered at `from`; 1e30 if it does not. */
export function slant(d: number, u: number, v: number, dx: number, dy: number, from: number): number {
  const a = openness(d, u, v), b = openness(d, u + dx, v + dy) - a;
  if (a + b * from < -1e-6) return from;
  return b < 0 ? Math.max(from, -a / b) : 1e30;
}
/**
 * Flies from a place along a direction (dx, dy of length one on the plan, dz the climb per cell) until a wall,
 * a floor or a ceiling is in the way, and returns how far that was; `far` if nothing was.
 */
export function trace(g: Game, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number {
  let cx = Math.floor(x), cy = Math.floor(y);
  if (!inside(g, cx, cy)) return 0;
  const ddx = dx === 0 ? 1e30 : Math.abs(1 / dx), ddy = dy === 0 ? 1e30 : Math.abs(1 / dy);
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let tx = dx < 0 ? (x - cx) * ddx : (cx + 1 - x) * ddx, ty = dy < 0 ? (y - cy) * ddy : (cy + 1 - y) * ddy;
  let was = 0;
  for (let n = 0; n < 400; n++) {
    const i = cy * g.w + cx, t = Math.min(tx, ty), cut = g.diag[i] ? slant(g.diag[i], x - cx, y - cy, dx, dy, was) : 1e30, end = Math.min(t, far, cut), zt = z + dz * end;
    // Inside this cell: does it meet the floor or the ceiling before it leaves?
    if (zt < g.fl[i]) return dz < 0 ? Math.max(0, (g.fl[i] - z) / dz) : end;
    if (zt > g.ce[i]) return dz > 0 ? Math.max(0, (g.ce[i] - z) / dz) : end;
    if (end >= far) return far;
    if (cut <= t) return cut;
    was = t;
    if (tx < ty) { tx += ddx; cx += sx; } else { ty += ddy; cy += sy; }
    if (!inside(g, cx, cy)) return t;
    const j = cy * g.w + cx;
    if (zt < g.fl[j] || zt > g.ce[j]) return t;
  }
  return far;
}
/** Whether one point can be seen from another: nothing of the level in between. */
export function sees(g: Game, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  return trace(g, x0, y0, z0, dx / d, dy / d, (z1 - z0) / d, d) >= d - 1e-6;
}

/** What blocked the last move: the cell of a door, lift or switch that was run into, or -1. */
let bumped = -1;
/** Whether it was a slanted wall, along which a body slides. */
let slanted = false;
/** Whether a body of half width r and height `tall`, standing at height z, has room at a place; returns the floor it would stand on, or NaN. */
function room(g: Game, x: number, y: number, r: number, z: number, tall: number, up: number, down: number): number {
  let top = -1e9, low = 1e9, first = -1;
  for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
    if (!inside(g, cx, cy)) return NaN;
    const i = cy * g.w + cx, f = g.fl[i], c = g.ce[i];
    if (g.kind[i] !== OPEN && (c - f < tall || f - z > up) && first < 0) first = i;
    if (c - f < 0.01) { bumped = first; return NaN; }
    const d = g.diag[i];
    if (d) {
      const q = r * 0.75, u = Math.max(0, Math.min(1, x - cx + (d === 1 || d === 4 ? -q : q))), v = Math.max(0, Math.min(1, y - cy + (d < 3 ? -q : q)));
      if (openness(d, u, v) < 0) { slanted = true; return NaN; }
    }
    if (f > top) top = f;
    if (c < low) low = c;
  }
  if (top - z > up || z - top > down || low - Math.max(top, z) < tall) { bumped = first; return NaN; }
  return top;
}
/** The floor a body of half width r stands on: the highest under it. */
function standsOn(g: Game, x: number, y: number, r: number): number {
  let top = -1e9;
  for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) if (inside(g, cx, cy) && g.ce[cy * g.w + cx] - g.fl[cy * g.w + cx] >= 0.01 && g.fl[cy * g.w + cx] > top) top = g.fl[cy * g.w + cx];
  return top < -1e8 ? NaN : top;
}
/** Moves a body, sideways and lengthways on their own, so that it slides along a wall. */
function shift(g: Game, b: { x: number; y: number; z: number }, dx: number, dy: number, r: number, tall: number, up: number, down: number) {
  bumped = -1;
  const free = (ax: number, ay: number) => !Number.isNaN(room(g, b.x + ax, b.y + ay, r, b.z, tall, up, down)), go = (ax: number, ay: number) => { b.x += ax; b.y += ay; };
  for (const [ax, ay] of [[dx, 0], [0, dy]]) {
    if (!ax && !ay) continue;
    slanted = false;
    if (free(ax, ay)) { go(ax, ay); continue; }
    if (!slanted) continue;
    // Along the slant: half of the way ahead, half of it to the side that is free.
    const h = (ax || ay) / 2, hit = bumped;
    for (const o of [h, -h]) { const sx = ax ? h : o, sy = ax ? o : h; if (free(sx, sy)) { go(sx, sy); break; } }
    bumped = hit;
  }
}
/** Whether a monster may walk from one cell into the next. Slanted cells are too narrow, unless you stand in one. */
const walkable = (g: Game, i: number, j: number) => {
  if (g.diag[j] && j !== g.fieldAt) return false;
  if (g.ce[j] - g.fl[j] < 0.01) { const m = g.movers[g.moverAt[j]]; return !!m && !m.lift && !m.key && !m.secret && !m.trap && !m.gate && Math.abs(m.lo - g.fl[i]) <= 0.3; }
  return Math.abs(g.fl[j] - g.fl[i]) <= 0.3 && g.ce[j] - g.fl[j] >= 0.6;
};
/** Counts, for every cell a monster can walk, the steps to the player's cell. */
function flow(g: Game) {
  const f = g.field, w = g.w, from = Math.floor(g.y) * w + Math.floor(g.x);
  f.fill(-1); g.fieldAt = from;
  const queue = [from]; f[from] = 0;
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n];
    for (const j of [i - w, i + 1, i + w, i - 1]) if (j >= 0 && j < f.length && f[j] < 0 && walkable(g, j, i) && (g.ce[i] - g.fl[i] >= 0.01 || walkable(g, i, j))) { f[j] = f[i] + 1; queue.push(j); }
  }
}

function harm(g: Game, cost: number, what: Happened) {
  cost = Math.max(1, Math.round(cost));
  if (g.armour > 0) { const a = Math.min(g.armour, Math.ceil(cost / 3)); g.armour -= a; cost -= a; }
  g.health -= cost; g.hit = 0.35; what.hurt = true;
  if (g.health > 0) return;
  g.health = 0; g.lives--; what.lost = true;
  if (g.lives <= 0) { g.lives = 0; g.phase = 'over'; what.over = true; return; }
  // The level starts again as it was, with what you carried into it.
  const b = g.begun;
  g.score = b.score; g.armour = b.armour; g.has = b.has; g.ammo = b.ammo.slice(); g.weapon = b.weapon;
  if (g.ammo[BULLETS] < 30) g.ammo[BULLETS] = 30;
  startLevel(g, g.level);
}
function clear(g: Game, what: Happened) {
  const bonus = POINTS.level + Math.max(0, mapOf(g).par - Math.floor(g.time)) * POINTS.second;
  g.score += bonus; what.cleared = true; what.bonus = bonus;
  if (g.own || g.level >= LEVELS.length) { g.score += g.lives * POINTS.life; g.won = true; g.phase = 'over'; what.over = true; return; }
  startLevel(g, g.level + 1);
}
const puff = (g: Game, kind: number, x: number, y: number, z: number) => { if (g.puffs.length < 40) g.puffs.push({ kind, x, y, z, t: kind === 2 ? 0.45 : 0.3 }); };
/** A blast: everything near it that it can reach is hurt, the less the farther away. */
function blast(g: Game, x: number, y: number, z: number, reach: number, dmg: number, what: Happened) {
  what.blast = true; puff(g, 2, x, y, z);
  for (const m of g.monsters) {
    if (m.state >= DYING) continue;
    const d = Math.hypot(m.x - x, m.y - y);
    if (d < reach + KINDS[m.kind].r && sees(g, x, y, z, m.x, m.y, m.z + KINDS[m.kind].tall / 2)) strike(g, m, dmg * (1 - Math.max(0, d - KINDS[m.kind].r) / reach), what);
  }
  const d = Math.hypot(g.x - x, g.y - y);
  if (d < reach && g.phase === 'play' && !what.lost && sees(g, x, y, z, g.x, g.y, g.z + EYE)) harm(g, dmg * 0.5 * (1 - d / reach), what);
}
/** A hit on a monster or a barrel. */
function strike(g: Game, m: Monster, dmg: number, what: Happened) {
  if (m.state >= DYING) return;
  const k = KINDS[m.kind];
  m.hp -= dmg; m.hurt = 0.12; what.struck = true;
  if (m.hp > 0) {
    if (m.kind === BARREL) return;
    if (m.state === ASLEEP) { m.state = CHASE; what.woke = true; }
    if (rnd(g) < k.pain) { m.state = PAIN; m.t = 0.22; }
    return;
  }
  m.state = DYING; m.t = DIE;
  if (m.kind === BARREL) { blast(g, m.x, m.y, m.z + 0.3, 1.9, 70, what); return; }
  g.left--; g.kills++; g.score += k.pts; what.killed++;
  // Those with a gun drop what they had left.
  if (m.kind === FOREMAN) g.items.push({ kind: 'shells', x: m.x, y: m.y, taken: false });
  if (m.kind === HUSK) g.items.push({ kind: 'clip', x: m.x, y: m.y, taken: false });
}
const near = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** Starts a door, a lift, a switch or the way out. */
function work(g: Game, cell: number, player: boolean, what: Happened) {
  const k = g.kind[cell];
  if (k === SWITCH) {
    if (!player || g.switched) return;
    g.switched = true; g.wt[cell] = W_SWITCH_ON; what.sw = true;
    for (const m of g.movers) if (m.gate) m.dir = 1;
    return;
  }
  if (k === EXIT) { if (player) clear(g, what); return; }
  const m = g.movers[g.moverAt[cell]];
  if (!m) return;
  if (m.lift) {
    if (!player || m.pos > 0 || m.dir) return;
    for (const o of g.movers) if (o.lift && o.group === m.group) o.dir = 1;
    what.lift = true; return;
  }
  if (m.gate || m.trap || m.pos >= 1 || m.dir > 0) return;
  if (!player && (m.key || m.secret)) return;
  if (m.key && !g.keys[m.key]) { what.locked = m.key; return; }
  if (m.secret && m.pos === 0 && m.dir === 0) { g.secrets++; g.score += POINTS.secret; what.secret = true; }
  m.dir = 1; what.door = true;
}
/** The walls that wait for a key slide away, and what stood behind them is awake. */
function ambush(g: Game, key: Mover['key'], what: Happened) {
  const seen = new Set<number>(), queue: number[] = [];
  for (const m of g.movers) if (m.trap === key && m.pos === 0) { m.dir = 1; what.woke = true; queue.push(m.cell); seen.add(m.cell); }
  // Only the room behind counts, not the hall in front of it: that one can be reached on foot already.
  for (let q = 0; q < queue.length; q++) for (const j of [queue[q] - g.w, queue[q] + 1, queue[q] + g.w, queue[q] - 1]) if (j >= 0 && j < g.kind.length && !seen.has(j) && g.field[j] < 0 && g.ce[j] - g.fl[j] >= 0.01) { seen.add(j); queue.push(j); }
  for (const m of g.monsters) if (m.state === ASLEEP && m.kind !== BARREL && seen.has(Math.floor(m.y) * g.w + Math.floor(m.x))) m.state = CHASE;
}
/** Whether anybody stands in a cell (a door does not come down on them). */
const taken = (g: Game, cell: number) => {
  const cx = cell % g.w, cy = Math.floor(cell / g.w), on = (x: number, y: number, r: number) => x + r > cx && x - r < cx + 1 && y + r > cy && y - r < cy + 1;
  return on(g.x, g.y, R) || g.monsters.some((m) => m.state < DYING && on(m.x, m.y, KINDS[m.kind].r));
};
function ride(g: Game) {
  for (const m of g.movers) {
    if (m.dir) {
      const was = m.pos;
      if (m.dir < 0 && !m.lift && taken(g, m.cell)) m.dir = 1;
      m.pos += m.dir * STEP / (m.lift ? Math.max(0.3, (m.hi - m.lo) / 1.6) : 0.7);
      if (m.pos >= 1) { m.pos = 1; m.dir = 0; m.wait = m.lift ? 3 : 4; } else if (m.pos <= 0) { m.pos = 0; m.dir = 0; }
      if (m.lift) g.fl[m.cell] = m.hi - m.pos * (m.hi - m.lo); else g.ce[m.cell] = m.lo + m.pos * (m.hi - m.lo);
      if ((was < 0.7) !== (m.pos < 0.7) || m.lift) g.fieldAt = -1;
    } else if (m.pos >= 1 && !m.stays) { m.wait -= STEP; if (m.wait <= 0 && (m.lift || !taken(g, m.cell))) m.dir = -1; }
    else if (m.lift && m.pos <= 0) {
      // A lift at the top goes down a moment after you have stepped on it.
      if (Math.floor(g.y) * g.w + Math.floor(g.x) === m.cell && g.z <= g.fl[m.cell] + 0.01) { m.wait += STEP; if (m.wait > 0.5) { for (const o of g.movers) if (o.lift && o.group === m.group) { o.dir = 1; o.wait = 0; } } } else m.wait = 0;
    }
  }
}

/** The one in front of the barrel: the nearest monster the shot can reach, and how steeply it has to climb or fall to it. */
function aim(g: Game, reach: number): { m?: Monster; rise: number } {
  let best: Monster | undefined, bd = reach, rise = 0;
  const eye = g.z + EYE;
  for (const m of g.monsters) {
    if (m.state >= DYING) continue;
    const k = KINDS[m.kind], dx = m.x - g.x, dy = m.y - g.y, d = Math.hypot(dx, dy);
    if (d >= bd) continue;
    if (d > 0.05 && Math.abs(near(Math.atan2(dy, dx) - g.a)) > Math.atan2(k.r, d) + AIM) continue;
    const mid = m.z + k.tall * 0.6;
    if (sees(g, g.x, g.y, eye, m.x, m.y, mid)) { best = m; bd = d; rise = (mid - eye) / Math.max(0.05, d); }
  }
  return { m: best, rise };
}
function shoot(g: Game, what: Happened) {
  let w = WEAPONS[g.weapon];
  if (w.ammo >= 0 && g.ammo[w.ammo] < w.use) {
    // Empty: the best weapon that still has something in it comes into the hand.
    what.empty = true;
    for (let n = WEAPONS.length - 1; n >= 0; n--) { const o = WEAPONS[n]; if (g.has & (1 << n) && (o.ammo < 0 || g.ammo[o.ammo] >= o.use)) { g.weapon = g.want = n; break; } }
    g.cool = 0.3; return;
  }
  w = WEAPONS[g.weapon];
  if (w.ammo >= 0) g.ammo[w.ammo] -= w.use;
  g.cool = w.every; g.flash = 0.1; what.shot = g.weapon + 1;
  const eye = g.z + EYE, t = aim(g, g.weapon === BAR ? 0.95 : 40);
  if (g.weapon === BAR) { if (t.m) { strike(g, t.m, between(g, w.dmg), what); puff(g, 1, t.m.x, t.m.y, t.m.z + KINDS[t.m.kind].tall * 0.6); } return; }
  // The noise wakes what can hear it.
  for (const m of g.monsters) if (m.state === ASLEEP && m.kind !== BARREL) { const i = Math.floor(m.y) * g.w + Math.floor(m.x); if (g.field[i] >= 0 && g.field[i] <= HEAR) { m.state = CHASE; what.woke = true; } }
  if (g.weapon === LAUNCHER) {
    const c = Math.cos(g.a), s = Math.sin(g.a);
    g.shots.push({ kind: 2, x: g.x + c * 0.3, y: g.y + s * 0.3, z: eye - 0.08, dx: c * 11, dy: s * 11, dz: t.rise * 11, dmg: between(g, w.dmg), mine: true });
    return;
  }
  for (let p = 0; p < w.pellets; p++) {
    const a = g.a + (rnd(g) - 0.5) * 2 * w.spread, dx = Math.cos(a), dy = Math.sin(a), dz = t.rise + (rnd(g) - 0.5) * w.spread;
    let hit: Monster | undefined, at = trace(g, g.x, g.y, eye, dx, dy, dz, 40);
    for (const m of g.monsters) {
      if (m.state >= DYING) continue;
      const k = KINDS[m.kind], rx = m.x - g.x, ry = m.y - g.y, along = rx * dx + ry * dy;
      if (along <= 0 || along >= at || Math.abs(rx * dy - ry * dx) > k.r) continue;
      const z = eye + dz * along;
      if (z >= m.z - 0.05 && z <= m.z + k.tall + 0.05) { hit = m; at = along; }
    }
    const back = Math.max(0, at - 0.06);
    if (hit) { puff(g, hit.kind === BARREL ? 0 : 1, g.x + dx * back, g.y + dy * back, eye + dz * back); strike(g, hit, between(g, w.dmg), what); }
    else puff(g, 0, g.x + dx * back, g.y + dy * back, eye + dz * back);
  }
}

/** One step of STEP seconds. */
export function step(g: Game, what: Happened) {
  if (g.phase !== 'play') return;
  const level = g.level;
  g.time += STEP;
  g.flash = Math.max(0, g.flash - STEP); g.hit = Math.max(0, g.hit - STEP); g.cool = Math.max(0, g.cool - STEP);
  for (let n = g.puffs.length - 1; n >= 0; n--) if ((g.puffs[n].t -= STEP) <= 0) g.puffs.splice(n, 1);
  ride(g);

  // Turning and walking.
  g.a = near(g.a + g.turn * TURN * STEP + g.swing); g.swing = 0;
  const c = Math.cos(g.a), s = Math.sin(g.a);
  let mx = c * g.move - s * g.strafe, my = s * g.move + c * g.strafe;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  let ran = -1;
  if (len > 0) {
    const x0 = g.x, y0 = g.y;
    shift(g, g, mx * WALK * STEP, my * WALK * STEP, R, TALL, STEP_UP, 99);
    ran = bumped;
    // Nobody walks through a monster that is on its feet.
    for (const m of g.monsters) { if (m.state >= DYING) continue; const k = KINDS[m.kind], d = Math.hypot(m.x - g.x, m.y - g.y), was = Math.hypot(m.x - x0, m.y - y0); if (d < k.r + R && d < was && Math.abs(m.z - g.z) < k.tall) { g.x = x0; g.y = y0; break; } }
    g.walked += Math.hypot(g.x - x0, g.y - y0);
  }
  if (ran >= 0) { work(g, ran, true, what); if (what.cleared) return; }
  // The floor under the feet: up a step at once, down by falling.
  const ground = standsOn(g, g.x, g.y, R);
  if (!Number.isNaN(ground)) {
    if (g.z <= ground) { g.z = ground; g.vz = 0; } else { g.vz -= GRAVITY * STEP; g.z += g.vz * STEP; if (g.z <= ground) { g.z = ground; g.vz = 0; } }
  }
  g.view += (g.z - g.view) * Math.min(1, STEP * 14);
  const under = Math.floor(g.y) * g.w + Math.floor(g.x);
  if (g.burn[under] && g.z <= g.fl[under] + 0.01) { g.burnt += STEP; if (g.burnt >= 0.6) { g.burnt = 0; harm(g, g.burn[under], what); if (what.lost) return; } } else g.burnt = 0;
  if (g.fieldAt !== under) flow(g);

  // The weapon in the hand.
  if (g.want !== g.weapon && g.cool <= 0) { g.weapon = g.want; g.cool = 0.25; }
  if (g.fire && g.cool <= 0) { shoot(g, what); if (what.lost) return; }

  // The monsters.
  const eye = g.z + EYE;
  for (let n = 0; n < g.monsters.length; n++) {
    const m = g.monsters[n];
    if (m.state === DEAD || m.kind === BARREL && m.state !== DYING) continue;
    m.hurt = Math.max(0, m.hurt - STEP);
    if (m.state === DYING) { if (m.kind === SHRIKE) m.z = Math.max(floorAt(g, m.x, m.y), m.z - STEP * 1.6); m.t -= STEP; if (m.t <= 0) { m.state = DEAD; if (m.kind !== BARREL) m.z = floorAt(g, m.x, m.y); } continue; }
    const k = KINDS[m.kind], dx = g.x - m.x, dy = g.y - m.y, d = Math.hypot(dx, dy), head = m.z + k.tall * 0.8;
    const seen = d < SIGHT && sees(g, m.x, m.y, head, g.x, g.y, eye);
    if (m.state === ASLEEP) { if (seen && d < 11) { m.state = CHASE; what.woke = true; what.growl = m.kind + 1; } else continue; }
    if (m.state === PAIN) { m.t -= STEP; if (m.t <= 0) m.state = CHASE; continue; }
    const ux = dx / (d || 1), uy = dy / (d || 1);
    if (m.state === ATTACK) {
      m.t -= STEP;
      if (!m.fired && m.t <= k.wind * 0.4) {
        m.fired = true;
        if (!k.far || d <= REACH + k.r) { if (d <= REACH + k.r + 0.25 && Math.abs(g.z - m.z) < 0.8) { harm(g, between(g, k.far ? [6, 12] : k.dmg), what); if (what.lost) return; } }
        else if (m.kind === HUSK || m.kind === FOREMAN) { what.growl = -1; let cost = 0; if (seen) for (let n = m.kind === FOREMAN ? 4 : 1; n > 0; n--) if (rnd(g) < Math.max(m.kind === FOREMAN ? 0.05 : 0.2, 0.8 - d * (m.kind === FOREMAN ? 0.085 : 0.055))) cost += between(g, k.dmg); if (cost) { harm(g, cost, what); if (what.lost) return; } }
        else if (seen) {
          const sp = m.kind === FURNACE ? 6.5 : 5.2, z0 = m.z + k.tall * 0.65, rise = (eye - 0.1 - z0) / Math.max(0.3, d);
          for (const off of m.kind === FURNACE ? [-0.16, 0, 0.16] : [0]) { const a = Math.atan2(uy, ux) + off; g.shots.push({ kind: m.kind === FURNACE ? 1 : m.kind === SHRIKE ? 3 : 0, x: m.x + ux * k.r, y: m.y + uy * k.r, z: z0, dx: Math.cos(a) * sp, dy: Math.sin(a) * sp, dz: rise * sp, dmg: between(g, k.dmg), mine: false }); }
        }
      }
      if (m.t <= 0) { m.state = CHASE; m.wait = k.every * (0.7 + rnd(g) * 0.6); }
      continue;
    }
    // On its way: straight to you when it sees you, otherwise from cell to cell the shortest way.
    m.wait -= STEP;
    const close = d <= REACH + k.r && Math.abs(g.z - m.z) < 0.8;
    if (m.wait <= 0 && (close || (k.far && seen))) { m.state = ATTACK; m.t = k.wind; m.fired = false; continue; }
    let tx = 0, ty = 0, go = !close;
    const i = Math.floor(m.y) * g.w + Math.floor(m.x);
    const flies = m.kind === SHRIKE;
    if (flies && seen) { const side = Math.sin(g.time * 1.7 + n); tx = d > 3 ? ux - uy * side : -uy * side; ty = d > 3 ? uy + ux * side : ux * side; }
    else if (seen && Math.abs(g.z - m.z) < 0.35 && d < 4) { tx = ux; ty = uy; }
    else {
      const here = g.field[i];
      let to = -1, least = here;
      if (here > 0) for (const j of [i - g.w, i + 1, i + g.w, i - 1]) if (g.field[j] >= 0 && g.field[j] < least) { least = g.field[j]; to = j; }
      if (to >= 0) { const ax = (to % g.w) + 0.5 - m.x, ay = Math.floor(to / g.w) + 0.5 - m.y, al = Math.hypot(ax, ay) || 1; tx = ax / al; ty = ay / al; if (g.kind[to] === DOOR && g.ce[to] - g.fl[to] < 0.6) work(g, to, false, what); }
      else if (seen && here !== 0) { tx = ux; ty = uy; } else go = false;
    }
    if (go) {
      const x0 = m.x, y0 = m.y;
      shift(g, m, tx * k.speed * STEP, ty * k.speed * STEP, k.r, Math.min(k.tall, 0.6), flies ? 9 : 0.3, flies ? 9 : 0.3);
      if (Math.hypot(m.x - g.x, m.y - g.y) < k.r + R) { m.x = x0; m.y = y0; }
      m.walked += Math.hypot(m.x - x0, m.y - y0);
      const f = standsOn(g, m.x, m.y, k.r); if (!Number.isNaN(f) && !flies) m.z = f;
    }
    if (flies) { const f = standsOn(g, m.x, m.y, k.r); if (!Number.isNaN(f)) m.z += (f + HOVER + Math.sin(g.time * 3 + n) * 0.06 - m.z) * Math.min(1, STEP * 5); }
    // Two monsters do not stand in one place.
    for (let o = 0; o < n; o++) {
      const b = g.monsters[o];
      if (b.state >= DYING) continue;
      const ox = m.x - b.x, oy = m.y - b.y, od = Math.hypot(ox, oy), min = k.r + KINDS[b.kind].r;
      if (od < min && od > 1e-6) shift(g, m, ox / od * (min - od), oy / od * (min - od), k.r, Math.min(k.tall, 0.6), 0.3, 0.3);
    }
  }
  // A lift carries what stands on it; a barrel or a sleeper stays on its floor.
  for (const m of g.monsters) if (m.state !== DEAD || m.z !== floorAt(g, m.x, m.y)) { const f = floorAt(g, m.x, m.y); if (g.kind[Math.floor(m.y) * g.w + Math.floor(m.x)] === LIFT && m.kind !== SHRIKE) m.z = f; }

  // What flies.
  for (let n = g.shots.length - 1; n >= 0; n--) {
    const p = g.shots[n];
    p.x += p.dx * STEP; p.y += p.dy * STEP; p.z += p.dz * STEP;
    const cx = Math.floor(p.x), cy = Math.floor(p.y), i = cy * g.w + cx;
    let end = !inside(g, cx, cy) || p.z < g.fl[i] || p.z > g.ce[i];
    if (!end && !p.mine && Math.hypot(p.x - g.x, p.y - g.y) < R + 0.12 && p.z > g.z - 0.1 && p.z < g.z + TALL + 0.15) { g.shots.splice(n, 1); puff(g, 2, p.x, p.y, p.z); harm(g, p.dmg, what); if (what.lost) return; continue; }
    if (!end && p.mine) for (const m of g.monsters) if (m.state < DYING && Math.hypot(p.x - m.x, p.y - m.y) < KINDS[m.kind].r + 0.08 && p.z > m.z - 0.1 && p.z < m.z + KINDS[m.kind].tall + 0.1) { end = true; break; }
    if (!end) continue;
    g.shots.splice(n, 1);
    const bx = p.x - p.dx * STEP, by = p.y - p.dy * STEP, bz = p.z - p.dz * STEP;
    if (p.mine) { blast(g, bx, by, bz, 1.7, p.dmg, what); if (what.lost) return; } else puff(g, 2, bx, by, bz);
  }

  // What lies on the floor.
  for (const i of g.items) {
    if (i.taken || Math.hypot(i.x - g.x, i.y - g.y) > 0.5 || Math.abs(floorAt(g, i.x, i.y) - g.z) > 0.6) continue;
    const add = (kind: number, n: number) => { if (g.ammo[kind] >= AMMO_MAX[kind]) return false; g.ammo[kind] = Math.min(AMMO_MAX[kind], g.ammo[kind] + n); return true; };
    const gun = (w: number, kind: number, n: number) => { const fresh = !(g.has & (1 << w)); if (!fresh && !add(kind, n)) return false; if (fresh) { add(kind, n); g.has |= 1 << w; g.want = w; what.weapon = true; } return true; };
    let got = false;
    if (i.kind === 'red' || i.kind === 'blue' || i.kind === 'yellow') { g.keys[i.kind] = true; what.key = true; ambush(g, i.kind, what); g.fieldAt = -1; i.taken = true; continue; }
    else if (i.kind === 'gold') { g.gold++; g.score += POINTS.gold; what.gold++; i.taken = true; continue; }
    else if (i.kind === 'med') { if (g.health < HEALTH) { g.health = Math.min(HEALTH, g.health + 25); got = true; } }
    else if (i.kind === 'vial') { if (g.health < HEALTH) { g.health = Math.min(HEALTH, g.health + 10); got = true; } }
    else if (i.kind === 'armour') { if (g.armour < ARMOUR) { g.armour = Math.min(ARMOUR, g.armour + 50); got = true; } }
    else if (i.kind === 'clip') got = add(BULLETS, 15);
    else if (i.kind === 'shells') got = add(SHELLS, 8);
    else if (i.kind === 'rockets') got = add(ROCKETS, 3);
    else if (i.kind === 'shotgun') got = gun(SHOTGUN, SHELLS, 8);
    else if (i.kind === 'ripper') got = gun(RIPPER, BULLETS, 40);
    else if (i.kind === 'launcher') got = gun(LAUNCHER, ROCKETS, 4);
    if (got) { i.taken = true; what.item = true; }
  }
  if (g.level !== level) return;
}
/** Plays `time` seconds; returns what is left over for the next call. Stops when a life is lost or a level is done. */
export function run(g: Game, time: number, what: Happened): number {
  while (time >= STEP && g.phase === 'play') { step(g, what); time -= STEP; if (what.lost || what.cleared) return 0; }
  return g.phase === 'play' ? time : 0;
}

// What is kept on the device: the level you are in and what you carried into it.
const KEY = 'cellars';
export interface KeptGame { level: number; score: number; lives: number; armour?: number; has?: number; ammo?: number[]; weapon?: number }
interface Kept { best: number; game?: KeptGame }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export const kept = (g: Game): KeptGame => ({ level: g.level, score: g.begun.score, lives: g.lives, armour: g.begun.armour, has: g.begun.has, ammo: g.begun.ammo.slice(), weapon: g.begun.weapon });
export function gameFrom(k: { [K in keyof KeptGame]?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.level, 1, LEVELS.length) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, 1_000_000)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives;
  // A game kept by the older, smaller version of this game has none of the rest; it goes on with a pistol.
  if (whole(k.armour, 0, ARMOUR)) g.armour = k.armour;
  if (whole(k.has, 0, 31)) g.has = k.has | (1 << BAR) | (1 << PISTOL);
  if (Array.isArray(k.ammo) && k.ammo.length === 3 && k.ammo.every((v, n) => whole(v, 0, AMMO_MAX[n]))) g.ammo = (k.ammo as number[]).slice();
  if (whole(k.weapon, 0, WEAPONS.length - 1) && g.has & (1 << k.weapon)) g.weapon = k.weapon;
  startLevel(g, k.level);
  return g;
}
export interface CellarsState { best: number; game?: Game }
export async function loadCellars(): Promise<CellarsState> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined);
  return { best: whole(k?.best, 0, 1_000_000) ? k.best : 0, game: gameFrom(k?.game) };
}
/** A game that is over, or one in which nothing has happened yet, is not kept. */
export async function saveCellars(best: number, g: Game | undefined): Promise<void> {
  const k: Kept = { best };
  if (g && g.phase !== 'over' && (g.level > 1 || g.lives !== LIVES)) k.game = kept(g);
  await secureSet(KEY, k);
}

/** The greatest size of a map, in cells along one side, and the most that may stand in it. */
export const MAP_MAX = 64, THINGS_MAX = 400;
/** The cells that can be reached on foot from a cell. `all` counts every door as open; else only those that want no key and no switch. */
export function reachable(g: Game, from: number, all: boolean): Uint8Array {
  const out = new Uint8Array(g.kind.length), queue = [from]; out[from] = 1;
  const height = (i: number, high: boolean) => { const m = g.movers[g.moverAt[i]]; return !m ? g.fl[i] : m.lift ? (high ? m.hi : m.lo) : m.lo; };
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % g.w;
    for (const j of [i - g.w, x + 1 < g.w ? i + 1 : -1, i + g.w, x > 0 ? i - 1 : -1]) {
      if (j < 0 || j >= out.length || out[j] || g.kind[j] === WALL || g.kind[j] === SWITCH || g.kind[j] === EXIT || g.diag[j]) continue;
      const m = g.movers[g.moverAt[j]], low = height(j, false), high = height(i, true);
      if (m && !m.lift && !all && (m.key || m.gate || m.trap)) continue;
      // Under a door there must be room for you, also with one foot still on the higher floor beside it.
      const from = g.movers[g.moverAt[i]], door = m && !m.lift ? m : from && !from.lift ? from : undefined;
      if (door && door.hi - Math.max(low, height(i, false)) < TALL) continue;
      if (low - high > STEP_UP || (!m && g.ce[j] - Math.max(g.fl[j], height(i, false)) < TALL)) continue;
      out[j] = 1; queue.push(j);
    }
  }
  return out;
}
export interface Fault { text: string; x?: number; y?: number }
/**
 * What is wrong with a map, in words for the person who drew it. `x` and `y` name the cell, where there is one.
 * An empty list means it can be played to its end.
 */
export function levelFaults(L: Level): Fault[] {
  const out: Fault[] = [], one = (text: string, x?: number, y?: number): Fault[] => [{ text, x, y }], say = (text: string, x?: number, y?: number) => { out.push({ text, x, y }); }, num = (v: unknown, min: number, max: number) => typeof v === 'number' && v >= min && v <= max;
  if (!L || !Array.isArray(L.plan) || !L.plan.length || !L.plan.every((r) => typeof r === 'string') || typeof L.things !== 'string' || !L.legend || typeof L.legend !== 'object') return one('This is not a map.');
  const h = L.plan.length, w = L.plan[0].length;
  if (w < 3 || h < 3 || w > MAP_MAX || h > MAP_MAX) return one(`A map is 3 to ${MAP_MAX} cells wide and high.`);
  if (L.plan.some((r) => r.length !== w)) return one('The rows are not equally long.');
  if (!(num(L.wall, 0, W_CARVED) && num(L.floor, 0, F_GRATE) && num(L.roof, 0, F_GRATE) && [L.wall, L.floor, L.roof].every(Number.isInteger)) || !num(L.par, 0, 3600) || !num(L.face, -7, 7)) return one('The settings of the map are not right.');
  if (L.air !== undefined && !(Array.isArray(L.air) && L.air.length === 3 && L.air.every((v) => num(v, 0.2, 2)))) return one('The tint of the light is not right.');
  const pictures = (s: SectorDef) => (['ft', 'ct', 'wt'] as const).every((k) => s[k] === undefined || (Number.isInteger(s[k]) && num(s[k], 0, k === 'wt' ? W_CARVED : F_GRATE)));
  for (const s of Object.values(L.legend)) if (!s || typeof s !== 'object' || Object.values(s).some((v) => !num(v, -8, 64)) || !pictures(s) || !num(s.l ?? 0, 0, 15) || (s.f ?? 0) >= (s.c ?? 1)) return one('A kind of floor is not right.');
  if ([...L.plan[0], ...L.plan[h - 1], ...L.plan.map((r) => r[0]), ...L.plan.map((r) => r[w - 1])].some((c) => c !== '#' && !(c in WALLS) && c !== 'X' && c !== 'T')) say('The edge of the map must be wall all around.');
  const tokens = L.things.split(' ').filter(Boolean);
  if (tokens.length > THINGS_MAX) return one('Too many things stand in the map.');
  for (const t of tokens) {
    const at = /^(.)(\d+),(\d+)$/.exec(t);
    if (!at || !(at[1] === 'P' || at[1] in FOES || at[1] in ITEMS || at[1] in DECOR) || Number(at[2]) >= w || Number(at[3]) >= h) return one(`"${t.slice(0, 12)}" is not a thing in this map.`);
  }
  if (tokens.filter((t) => t[0] === 'P').length !== 1) return one('The map needs one place to start.');
  const g = customGame(L), cell = (o: { x: number; y: number }) => Math.floor(o.y) * g.w + Math.floor(o.x), at = (o: { x: number; y: number }) => `${Math.floor(o.x)},${Math.floor(o.y)}`;
  if (g.kind[cell(g)] !== OPEN || g.diag[cell(g)]) return one('You start inside a wall.');
  const free = (i: number) => (g.kind[i] === OPEN || g.kind[i] === LIFT) && !g.diag[i];
  for (const o of g.monsters) { if (!free(cell(o))) say(`The ${KINDS[o.kind].name} at ${at(o)} does not stand on a floor.`, Math.floor(o.x), Math.floor(o.y)); else if (g.ce[cell(o)] - g.fl[cell(o)] < KINDS[o.kind].tall) say(`The ${KINDS[o.kind].name} at ${at(o)} has no room to stand.`, Math.floor(o.x), Math.floor(o.y)); }
  for (const o of [...g.items, ...g.decor]) if (!free(cell(o))) say(`"${o.kind}" at ${at(o)} does not lie on a floor.`, Math.floor(o.x), Math.floor(o.y));
  for (let i = 0; i < g.diag.length; i++) if (g.diag[i]) {
    const d = g.diag[i], x = i % g.w, y = Math.floor(i / g.w), wall = (j: number) => g.kind[j] === WALL || g.kind[j] === SWITCH || g.kind[j] === EXIT;
    if (!wall(d < 3 ? i - g.w : i + g.w) || !wall(d === 1 || d === 4 ? i - 1 : i + 1)) say(`The slanted wall at ${x},${y} needs walls on two sides that meet.`, x, y);
  }
  const open = reachable(g, cell(g), true), exits = [...g.kind.keys()].filter((i) => g.kind[i] === EXIT), beside = (i: number) => [i - g.w, i % g.w < g.w - 1 ? i + 1 : -1, i + g.w, i % g.w ? i - 1 : -1].some((j) => j >= 0 && open[j]);
  if (exits.length !== 1) say('The map needs one way out.'); else if (!beside(exits[0])) say('The way out cannot be reached.', exits[0] % g.w, Math.floor(exits[0] / g.w));
  for (const o of g.items) if (free(cell(o)) && !open[cell(o)]) say(`"${o.kind}" at ${at(o)} cannot be reached.`, Math.floor(o.x), Math.floor(o.y));
  for (const key of ['red', 'blue', 'yellow'] as const) if (g.movers.some((m) => m.key === key) && !g.items.some((o) => o.kind === key)) say(`There is a ${key} door but no ${key} key.`);
  if (g.movers.some((m) => m.gate) && ![...g.kind.keys()].some((i) => g.kind[i] === SWITCH && beside(i))) say('There is a gate but no switch that can be reached.');
  return out;
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Cellars, our own small first-person game for one player. You walk through the cellars under an old house
 * with a spark wand: find the key, open the door, reach the way down. Slimes live there. A spark or two pops
 * one; nothing here bleeds. Four levels, all drawn by us.
 *
 * A level is a grid of cells seen from the inside. Everything here is plain numbers with no chance in it: the
 * same keys at the same moments give the same game on every device, so a challenge needs no seed. Lengths are
 * in cells, times in seconds, angles in radians (0 looks east, and a growing angle turns to the right).
 */
export const STEP = 1 / 60;
export const LIVES = 3, MAX_LIVES = 3, HEALTH = 100;
export const EMPTY = 0, STONE = 1, BRICK = 2, DOOR = 3;
export const SLIME = 0, SPITTER = 1, BRUTE = 2;
export const POINTS = { pop: [50, 100, 200], gem: 25, level: 200, second: 5, life: 300 };
/** The player: half its width, walking speed, turning speed with the keys, time between two sparks. */
export const R = 0.25;
const WALK = 3.2, TURN = 2.5, RELOAD = 0.3;
/** How far beside a monster a spark still counts, as an angle. It makes aiming with a thumb fair. */
const AIM = 0.06;
/** What a heart gives back. */
export const HEART = 30;
/** The monsters, by kind: half width, sparks it takes, speed, what a touch (or a spit) costs, time between two of them. */
export const KINDS = [
  { r: 0.3, hp: 2, speed: 1.5, cost: 8, every: 0.9 },
  { r: 0.3, hp: 3, speed: 1.1, cost: 10, every: 2.1 },
  { r: 0.42, hp: 6, speed: 1.9, cost: 18, every: 1.1 },
];
/** A monster sleeps until it sees you this near; awake it sees this far. It touches from REACH; a spitter keeps KEEP away. */
const WAKE = 7, SIGHT = 10, REACH = 0.62, KEEP = 4.5, WINDUP = 0.35, SPIT = 4.5;

export interface Level { name: string; /** Seconds within which every second saved brings points. */ par: number; /** Where you look at the start. */ face: number; rows: string[] }
// The levels. # stone wall, B brick wall, D the locked door, S start, G the way down, k key, h heart, o gem,
// s slime, p spitter, b brute. The way down is always behind the door, and the key always in front of it.
export const LEVELS: Level[] = [
  { name: 'Under the stairs', par: 60, face: 0.46, rows: [
    '################',
    '#S   #    o    #',
    '#    #  s      #',
    '#       ####   #',
    '#    #  #k     #',
    '######  #   s  #',
    '#o      ####D###',
    '#   s      #   #',
    '#          # G #',
    '#    h     #   #',
    '################',
  ] },
  { name: 'Long corridor', par: 90, face: 0, rows: [
    '####################',
    '#S     #     p    o#',
    '#      #  ####  ####',
    '#    s #  #k #     #',
    '#      #  #  #  s  #',
    '###  ###  #     #  #',
    '#         ####### ##',
    '#  ####      s     #',
    '#  #o h#  BBBBBBDBBB',
    '#  #   #  B        B',
    '#     p#  B  s   G B',
    '#  #####  B        B',
    '####################',
  ] },
  { name: 'Brick halls', par: 120, face: Math.PI / 2, rows: [
    '######################',
    '#S  #      o#        #',
    '#   #  s    #  p   k #',
    '#   #       #        #',
    '#           ###  #####',
    '#   #  ##        #o  #',
    '#####  ##   s    #   #',
    '#  h#        ##  D   #',
    '#   #  b     ##  #   #',
    '#   ####  ########   #',
    '#      s      #    p #',
    '#   #         #  BBBBB',
    '#   #   p     #      #',
    '#o  #         #  b G #',
    '######################',
  ] },
  { name: 'The deep', par: 150, face: 0, rows: [
    '########################',
    '#S    #   s      #o   h#',
    '#     #          #     #',
    '#     #  BBBB    #  b  #',
    '#        B  B          #',
    '#     #  B kB    #######',
    '### ###  B  B    #     #',
    '#     #  B  BB       p #',
    '#  s  #        s #     #',
    '#     ####  ######  ####',
    '#  p     #  #o         #',
    '#        #  #   ##  s  #',
    '####  ####  #   ##     #',
    '#o           p      ##D#',
    '#   s    ####    b  #G #',
    '#h       #o         #  #',
    '########################',
  ] },
];

export interface Monster { kind: number; x: number; y: number; hp: number; awake: boolean; /** Time to its next touch or spit. */ wait: number; /** Lit for a moment after a spark. */ hurt: number; /** Popping: counts down, then it is gone. */ dying: number; dead: boolean }
export interface Item { kind: 'key' | 'heart' | 'gem'; x: number; y: number; taken: boolean }
export interface Spit { x: number; y: number; dx: number; dy: number }
export interface Game {
  level: number; w: number; h: number; cells: number[];
  x: number; y: number; a: number;
  health: number; lives: number; score: number; /** The score this level began with. */ startScore: number;
  key: boolean; time: number; left: number;
  phase: 'ready' | 'play' | 'over'; won: boolean;
  monsters: Monster[]; items: Item[]; spits: Spit[]; exit: { x: number; y: number };
  /** Time to the next spark, how long the last one still shows, how long the last hurt still shows, how far you have walked. */
  cool: number; flash: number; hit: number; walked: number;
  /** What the player holds: forward and back, sideways, turning (each -1 to 1), the spark, and a turn made by dragging. */
  move: number; strafe: number; turn: number; fire: boolean; swing: number;
  /** Steps to the player from every cell, for monsters that do not see you, and the cell it was counted from. */
  field: Int16Array; fieldAt: number;
}
export interface Happened { shot: boolean; struck: boolean; popped: number; hurt: boolean; key: boolean; door: boolean; locked: boolean; heart: boolean; gems: number; lost: boolean; cleared: boolean; over: boolean; bonus: number }
export const nothing = (): Happened => ({ shot: false, struck: false, popped: 0, hurt: false, key: false, door: false, locked: false, heart: false, gems: 0, lost: false, cleared: false, over: false, bonus: 0 });

/** A level as cells, with what stands in it. */
export function levelCells(level: number) {
  const rows = LEVELS[level - 1].rows, h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = new Array<number>(w * h).fill(EMPTY);
  const monsters: { kind: number; x: number; y: number }[] = [], items: { kind: Item['kind']; x: number; y: number }[] = [];
  let start = { x: 1.5, y: 1.5 }, exit = { x: 1.5, y: 1.5 };
  rows.forEach((row, y) => { for (let x = 0; x < w; x++) {
    const ch = row[x] ?? '#', at = { x: x + 0.5, y: y + 0.5 };
    if (ch === '#') cells[y * w + x] = STONE; else if (ch === 'B') cells[y * w + x] = BRICK; else if (ch === 'D') cells[y * w + x] = DOOR;
    else if (ch === 'S') start = at; else if (ch === 'G') exit = at;
    else if (ch === 'k') items.push({ kind: 'key', ...at }); else if (ch === 'h') items.push({ kind: 'heart', ...at }); else if (ch === 'o') items.push({ kind: 'gem', ...at });
    else if (ch === 's') monsters.push({ kind: SLIME, ...at }); else if (ch === 'p') monsters.push({ kind: SPITTER, ...at }); else if (ch === 'b') monsters.push({ kind: BRUTE, ...at });
  } });
  return { w, h, cells, start, exit, monsters, items };
}
/** Whether a cell is a wall or a shut door. Everything outside the level is wall. */
export const solidAt = (g: Game, c: number, r: number) => c < 0 || c >= g.w || r < 0 || r >= g.h || g.cells[r * g.w + c] !== EMPTY;

export function startLevel(g: Game, level: number) {
  const l = levelCells(level);
  g.level = level; g.w = l.w; g.h = l.h; g.cells = l.cells;
  g.x = l.start.x; g.y = l.start.y; g.a = LEVELS[level - 1].face;
  g.health = HEALTH; g.key = false; g.time = 0;
  g.monsters = l.monsters.map((m) => ({ ...m, hp: KINDS[m.kind].hp, awake: false, wait: WINDUP, hurt: 0, dying: 0, dead: false }));
  g.items = l.items.map((i) => ({ ...i, taken: false }));
  g.spits = []; g.exit = l.exit; g.left = g.monsters.length;
  g.cool = 0; g.flash = 0; g.hit = 0; g.walked = 0;
  g.move = 0; g.strafe = 0; g.turn = 0; g.fire = false; g.swing = 0;
  g.field = new Int16Array(l.w * l.h); g.fieldAt = -1;
  g.startScore = g.score;
  g.phase = 'ready';
}
export function newGame(): Game {
  const g = { score: 0, lives: LIVES, won: false } as Game;
  startLevel(g, 1);
  return g;
}
const unit = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v || 0);
/** What the player holds right now. */
export function setInput(g: Game, move: number, strafe: number, turn: number, fire: boolean) { g.move = unit(move); g.strafe = unit(strafe); g.turn = unit(turn); g.fire = fire; }
/** A turn made by dragging over the picture; it is taken with the next step. */
export function turnBy(g: Game, angle: number) { if (Number.isFinite(angle)) g.swing += Math.max(-1, Math.min(1, angle)); }
/** A level (or a new life) waits until the player does something. */
export function begin(g: Game) { if (g.phase === 'ready') g.phase = 'play'; }

export interface Hit { dist: number; /** 0: the wall runs north to south, 1: east to west. */ side: number; cell: number; /** Where across the wall, 0 to 1. */ u: number; kind: number }
export const hit = (): Hit => ({ dist: 0, side: 0, cell: 0, u: 0, kind: STONE });
/**
 * Looks from a place along (dx, dy) to the first wall. The distance is counted in lengths of (dx, dy), so for
 * the picture, where every column has its own direction, it is the distance straight ahead and walls stay flat.
 */
export function cast(g: Game, x: number, y: number, dx: number, dy: number, out: Hit): Hit {
  let cx = Math.floor(x), cy = Math.floor(y);
  const ddx = dx === 0 ? 1e30 : Math.abs(1 / dx), ddy = dy === 0 ? 1e30 : Math.abs(1 / dy);
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let tx = dx < 0 ? (x - cx) * ddx : (cx + 1 - x) * ddx, ty = dy < 0 ? (y - cy) * ddy : (cy + 1 - y) * ddy, side = 0;
  for (let n = 0; n < 200; n++) {
    if (tx < ty) { tx += ddx; cx += sx; side = 0; } else { ty += ddy; cy += sy; side = 1; }
    if (cx < 0 || cx >= g.w || cy < 0 || cy >= g.h) break;
    const kind = g.cells[cy * g.w + cx];
    if (kind !== EMPTY) {
      const dist = side === 0 ? tx - ddx : ty - ddy, at = side === 0 ? y + dist * dy : x + dist * dx;
      out.dist = dist; out.side = side; out.cell = cy * g.w + cx; out.u = at - Math.floor(at); out.kind = kind;
      return out;
    }
  }
  out.dist = 1e9; out.side = 0; out.cell = -1; out.u = 0; out.kind = STONE;
  return out;
}
const look = hit();
/** Whether one place can be seen from another: no wall in between. */
export function sees(g: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  return cast(g, x0, y0, dx / d, dy / d, look).dist >= d;
}

/** Moves a round body, sideways and lengthways on their own, so that it slides along a wall. Returns the cell of a door it ran into, or -1. */
function shift(g: Game, b: { x: number; y: number }, dx: number, dy: number, r: number): number {
  let door = -1;
  const blocked = (x: number, y: number) => {
    let any = false;
    for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) if (solidAt(g, cx, cy)) { any = true; if (cx >= 0 && cx < g.w && cy >= 0 && cy < g.h && g.cells[cy * g.w + cx] === DOOR) door = cy * g.w + cx; }
    return any;
  };
  if (dx && !blocked(b.x + dx, b.y)) b.x += dx;
  if (dy && !blocked(b.x, b.y + dy)) b.y += dy;
  return door;
}
/** Counts, for every open cell, the steps to the player's cell. */
function flow(g: Game) {
  const f = g.field, w = g.w, from = Math.floor(g.y) * w + Math.floor(g.x);
  f.fill(-1); g.fieldAt = from;
  const queue = [from]; f[from] = 0;
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n];
    for (const j of [i - w, i + 1, i + w, i - 1]) if (j >= 0 && j < f.length && f[j] < 0 && g.cells[j] === EMPTY) { f[j] = f[i] + 1; queue.push(j); }
  }
}
function harm(g: Game, cost: number, what: Happened) {
  g.health -= cost; g.hit = 0.35; what.hurt = true;
  if (g.health > 0) return;
  g.health = 0; g.lives--; what.lost = true;
  if (g.lives <= 0) { g.lives = 0; g.phase = 'over'; what.over = true; return; }
  // The level starts again as it was, with the score it began with.
  g.score = g.startScore; startLevel(g, g.level);
}
function clear(g: Game, what: Happened) {
  const bonus = POINTS.level + Math.max(0, LEVELS[g.level - 1].par - Math.floor(g.time)) * POINTS.second;
  g.score += bonus; what.cleared = true; what.bonus = bonus;
  if (g.level >= LEVELS.length) { g.score += g.lives * POINTS.life; g.won = true; g.phase = 'over'; what.over = true; return; }
  startLevel(g, g.level + 1);
}
/** A spark hits a monster. */
function strike(g: Game, m: Monster, what: Happened) {
  m.hp--; m.hurt = 0.15; m.awake = true; what.struck = true;
  if (m.hp > 0) return;
  m.dying = 0.4; g.left--; g.score += POINTS.pop[m.kind]; what.popped++;
}
const near = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** One step of STEP seconds. */
export function step(g: Game, what: Happened) {
  if (g.phase !== 'play') return;
  g.time += STEP;
  g.flash = Math.max(0, g.flash - STEP); g.hit = Math.max(0, g.hit - STEP); g.cool = Math.max(0, g.cool - STEP);

  // Turning and walking.
  g.a = near(g.a + g.turn * TURN * STEP + g.swing); g.swing = 0;
  const c = Math.cos(g.a), s = Math.sin(g.a);
  let mx = c * g.move - s * g.strafe, my = s * g.move + c * g.strafe;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  if (len > 0) {
    const x0 = g.x, y0 = g.y, door = shift(g, g, mx * WALK * STEP, my * WALK * STEP, R);
    g.walked += Math.hypot(g.x - x0, g.y - y0);
    if (door >= 0) { if (g.key) { g.cells[door] = EMPTY; g.fieldAt = -1; what.door = true; } else what.locked = true; }
  }
  if (g.fieldAt !== Math.floor(g.y) * g.w + Math.floor(g.x)) flow(g);

  // The spark: it reaches the nearest monster in front of you that no wall hides.
  if (g.fire && g.cool <= 0) {
    g.cool = RELOAD; g.flash = 0.12; what.shot = true;
    let best: Monster | undefined, bd = 1e9;
    for (const m of g.monsters) {
      if (m.dead || m.dying > 0) continue;
      const dx = m.x - g.x, dy = m.y - g.y, d = Math.hypot(dx, dy);
      if (d >= bd) continue;
      if (d > 0.05 && Math.abs(near(Math.atan2(dy, dx) - g.a)) > Math.atan2(KINDS[m.kind].r, d) + AIM) continue;
      if (sees(g, g.x, g.y, m.x, m.y)) { best = m; bd = d; }
    }
    if (best) strike(g, best, what);
  }

  // The monsters.
  for (let n = 0; n < g.monsters.length; n++) {
    const m = g.monsters[n];
    if (m.dead) continue;
    if (m.dying > 0) { m.dying -= STEP; if (m.dying <= 0) m.dead = true; continue; }
    m.hurt = Math.max(0, m.hurt - STEP);
    const k = KINDS[m.kind], dx = g.x - m.x, dy = g.y - m.y, d = Math.hypot(dx, dy);
    const seen = d < SIGHT && sees(g, m.x, m.y, g.x, g.y);
    if (!m.awake) { if (seen && d < WAKE) m.awake = true; else continue; }
    // Where it wants to go: straight to you when it sees you, otherwise from cell to cell the shortest way.
    let tx = 0, ty = 0, go = true;
    if (seen) { tx = dx / (d || 1); ty = dy / (d || 1); go = m.kind === SPITTER ? d > KEEP : d > REACH; }
    else {
      const i = Math.floor(m.y) * g.w + Math.floor(m.x), here = g.field[i];
      let to = -1, least = here;
      if (here > 0) for (const j of [i - g.w, i + 1, i + g.w, i - 1]) if (g.field[j] >= 0 && g.field[j] < least) { least = g.field[j]; to = j; }
      if (to < 0) go = false; else { const ax = (to % g.w) + 0.5 - m.x, ay = Math.floor(to / g.w) + 0.5 - m.y, al = Math.hypot(ax, ay) || 1; tx = ax / al; ty = ay / al; }
    }
    if (go) shift(g, m, tx * k.speed * STEP, ty * k.speed * STEP, k.r);
    // Two monsters do not stand in one place.
    for (let o = 0; o < n; o++) {
      const b = g.monsters[o];
      if (b.dead || b.dying > 0) continue;
      const ox = m.x - b.x, oy = m.y - b.y, od = Math.hypot(ox, oy), min = k.r + KINDS[b.kind].r;
      if (od < min && od > 1e-6) shift(g, m, ox / od * (min - od), oy / od * (min - od), k.r);
    }
    // What it does to you.
    if (m.kind === SPITTER) {
      if (!seen) { m.wait = Math.max(m.wait, WINDUP); continue; }
      m.wait -= STEP;
      if (m.wait <= 0) { m.wait = k.every; g.spits.push({ x: m.x + tx * 0.3, y: m.y + ty * 0.3, dx: tx * SPIT, dy: ty * SPIT }); }
    } else if (d <= REACH + 0.08) {
      m.wait -= STEP;
      if (m.wait <= 0) { m.wait = k.every; harm(g, k.cost, what); if (what.lost) return; }
    } else m.wait = Math.max(m.wait, WINDUP);
  }
  // What the spitters sent on its way.
  for (let n = g.spits.length - 1; n >= 0; n--) {
    const p = g.spits[n];
    p.x += p.dx * STEP; p.y += p.dy * STEP;
    if (solidAt(g, Math.floor(p.x), Math.floor(p.y))) { g.spits.splice(n, 1); continue; }
    if (Math.hypot(p.x - g.x, p.y - g.y) < 0.32) { g.spits.splice(n, 1); harm(g, KINDS[SPITTER].cost, what); if (what.lost) return; }
  }

  // What lies on the floor.
  for (const i of g.items) {
    if (i.taken || Math.hypot(i.x - g.x, i.y - g.y) > 0.5) continue;
    if (i.kind === 'key') { i.taken = true; g.key = true; what.key = true; }
    else if (i.kind === 'gem') { i.taken = true; g.score += POINTS.gem; what.gems++; }
    else if (g.health < HEALTH) { i.taken = true; g.health = Math.min(HEALTH, g.health + HEART); what.heart = true; }
  }
  if (Math.hypot(g.exit.x - g.x, g.exit.y - g.y) < 0.5) clear(g, what);
}
/** Plays `time` seconds; returns what is left over for the next call. Stops when a life is lost or a level is done. */
export function run(g: Game, time: number, what: Happened): number {
  while (time >= STEP && g.phase === 'play') { step(g, what); time -= STEP; if (what.lost || what.cleared) return 0; }
  return g.phase === 'play' ? time : 0;
}

// What is kept on the device: the level you are in, the score you entered it with, and your lives.
const KEY = 'cellars';
export interface KeptGame { level: number; score: number; lives: number }
interface Kept { best: number; game?: KeptGame }
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export const kept = (g: Game): KeptGame => ({ level: g.level, score: g.startScore, lives: g.lives });
export function gameFrom(k: { level?: unknown; score?: unknown; lives?: unknown } | undefined): Game | undefined {
  if (!k || !whole(k.level, 1, LEVELS.length) || !whole(k.lives, 1, MAX_LIVES) || !whole(k.score, 0, 1_000_000)) return undefined;
  const g = newGame();
  g.score = k.score; g.lives = k.lives;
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

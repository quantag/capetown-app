// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { DIRS, H, W, at, inside, makeLand, type Land, type Ground } from './kingdomsMap';

/**
 * Kingdoms, a strategy game in turns: three kingdoms, twelve castles, one land. A castle brings gold and trains
 * soldiers, armies of up to eight march over the map, a hero leads them, and whoever holds the last castle has won.
 * The rules, the computer's two kingdoms and what is kept on the device; the picture is in ui/kingdomsView.ts.
 */
export type Kind = 's' | 'a' | 'k' | 'r' | 'h';
export interface KindSpec { name: string; many: string; str: number; moves: number; cost: number; days: number; keep: number; note: string }
export const KINDS: Record<Kind, KindSpec> = {
  s: { name: 'Spearman', many: 'spearmen', str: 3, moves: 12, cost: 20, days: 1, keep: 1, note: 'cheap and quick to train' },
  a: { name: 'Archer', many: 'archers', str: 3, moves: 12, cost: 30, days: 1, keep: 1, note: '+3 behind castle walls' },
  k: { name: 'Knight', many: 'knights', str: 6, moves: 10, cost: 60, days: 2, keep: 2, note: 'strong but slow' },
  r: { name: 'Rider', many: 'riders', str: 5, moves: 20, cost: 75, days: 2, keep: 2, note: 'fast, +1 in the open' },
  h: { name: 'Hero', many: 'heroes', str: 6, moves: 16, cost: 150, days: 0, keep: 0, note: 'makes the whole army stronger' },
};
export const TRAIN: Kind[] = ['s', 'a', 'k', 'r'];
export const FULL = 8;
/** The kingdoms: 0 is the player. 3 stands for the free castles, which only defend themselves. */
export const REALMS = ['Stag', 'Lion', 'Sun', 'Free'];
export const HEROES = [['Sir Alden', 'Lady Maren', 'Sir Corwin'], ['Duke Varro', 'Lady Ysolt', 'Sir Brannoc'], ['Queen Saffira', 'Sir Aurel', 'Lady Imbra']];
export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];
const RICH: Record<Level, number> = { easy: 0.7, medium: 1, hard: 1.35 };
const DARE: Record<Level, number> = { easy: 0.75, medium: 0.62, hard: 0.58 };
export const HOME_GOLD = 40, VILLAGE_GOLD = 8, LOOT = 30, SCORE_MAX = 2000, MAX_DAY = 9999;

export interface Unit { k: Kind; /** moves left today */ m: number; /** a hero: name, foes beaten, banners found */ n?: string; xp?: number; relic?: number }
export interface Army { id: number; o: number; x: number; y: number; u: Unit[]; /** where it goes on tomorrow */ to?: [number, number] }
export interface Castle { x: number; y: number; o: number; name: string; gold: number; home: boolean; make: Kind | ''; left: number }
export interface Site { k: 'village' | 'ruin'; x: number; y: number; o: number; done: boolean }
export interface Game {
  land: Land; level: Level; day: number; turn: number; gold: number[]; alive: boolean[]; heroes: number[];
  castles: Castle[]; sites: Site[]; armies: Army[]; next: number; dice: number; end: '' | 'won' | 'lost';
}

const NAMES = ['Redford', 'Oakhold', 'Greywatch', 'Thornby', 'Millgate', 'Ravenmoor', 'Eastmark', 'Birchwall', 'Stonehill', 'Wolfden', 'Larkspur', 'Hartwell', 'Amberton', 'Foxhaven', 'Kingsley', 'Marrow Keep', 'Windham', 'Elmstead'];
const HOME_NAMES = ['Stagholm', 'Lionsgate', 'Sunspire'];

/** The dice of a game are part of it, so closing and opening it again does not throw them anew. */
export function roll(g: { dice: number }): number {
  g.dice = (g.dice + 0x6d2b79f5) | 0;
  let t = Math.imul(g.dice ^ (g.dice >>> 15), 1 | g.dice);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const unit = (k: Kind): Unit => ({ k, m: KINDS[k].moves });
export function newHero(g: Game, o: number): Unit { const n = HEROES[o][g.heroes[o] % HEROES[o].length]; g.heroes[o]++; return { ...unit('h'), n, xp: 0, relic: 0 }; }

export function newGame(level: Level, seed: number): Game {
  const d = { dice: seed | 0 }, rnd = () => roll(d), m = makeLand(rnd), names = [...NAMES];
  const g: Game = { land: m.land, level, day: 1, turn: 0, gold: [100, 100, 100], alive: [true, true, true], heroes: [0, 0, 0], castles: [], sites: [], armies: [], next: 1, dice: 0, end: '' };
  m.homes.forEach((c, o) => {
    g.castles.push({ ...c, o, name: HOME_NAMES[o], gold: HOME_GOLD, home: true, make: 's', left: 1 });
    g.armies.push({ id: g.next++, o, x: c.x, y: c.y, u: order([unit('s'), unit('s'), unit('a'), unit('k'), newHero(g, o)]) });
  });
  for (const c of m.free) {
    const name = names.splice(Math.floor(rnd() * names.length), 1)[0], gold = 18 + 2 * Math.floor(rnd() * 6);
    g.castles.push({ ...c, o: 3, name, gold, home: false, make: '', left: 0 });
    const guard: Kind[] = gold >= 26 ? ['s', 's', 'a'] : gold >= 22 ? ['s', 'a'] : ['s', 's'];
    g.armies.push({ id: g.next++, o: 3, x: c.x, y: c.y, u: guard.map(unit) });
  }
  for (const v of m.villages) g.sites.push({ k: 'village', ...v, o: 3, done: false });
  for (const v of m.ruins) g.sites.push({ k: 'ruin', ...v, o: 3, done: false });
  g.dice = d.dice;
  return g;
}

export const ground = (g: Game, x: number, y: number) => g.land.ground[at(x, y)] as Ground;
export const isRoad = (g: Game, x: number, y: number) => g.land.road[at(x, y)] === '1';
export const armyAt = (g: Game, x: number, y: number) => g.armies.find((a) => a.x === x && a.y === y);
export const castleAt = (g: Game, x: number, y: number) => g.castles.find((c) => c.x === x && c.y === y);
export const siteAt = (g: Game, x: number, y: number) => g.sites.find((c) => c.x === x && c.y === y);
/** The castle whose walls or gate cover a tile. */
export const castleOn = (g: Game, x: number, y: number) => g.castles.find((c) => Math.abs(c.x - x) <= 1 && (c.y === y || c.y - 1 === y));
export const heroOf = (u: Unit[]) => u.find((x) => x.k === 'h');
export const command = (h?: Unit) => (h ? 1 + ((h.xp ?? 0) >= 6 ? 1 : 0) + ((h.xp ?? 0) >= 18 ? 1 : 0) + (h.relic ?? 0) : 0);
/** Weakest first: that is the order they fight in, and the hero comes last. */
const RANK: Record<Kind, number> = { s: 0, a: 1, r: 2, k: 3, h: 4 };
export function order(u: Unit[]): Unit[] { return u.sort((a, b) => RANK[a.k] - RANK[b.k] || a.m - b.m); }
export const movesOf = (u: Unit[]) => (u.length ? Math.min(...u.map((x) => x.m)) : 0);

/** What a step onto a tile costs, 0 when nobody can go there. */
export function stepCost(g: Game, x: number, y: number): number {
  if (!inside(x, y)) return 0;
  if (isRoad(g, x, y)) return 1;
  const t = ground(g, x, y);
  return t === '.' ? 2 : t === 'f' || t === 'h' ? 3 : 0;
}
export interface Field { cost: number[]; from: number[] }
/** The cheapest ways from a tile to every other one for kingdom `o`. Foes close the way; a tile with a foe, or a foreign castle, can only be the end of it. */
export function field(g: Game, o: number, x: number, y: number): Field {
  const cost: number[] = Array(W * H).fill(Infinity), from: number[] = Array(W * H).fill(-1), shut = new Uint8Array(W * H);
  for (const a of g.armies) if (a.o !== o) shut[at(a.x, a.y)] = 1;
  for (const c of g.castles) if (c.o !== o) shut[at(c.x, c.y)] = 1;
  // Steps cost 1, 2 or 3, so buckets by cost do the work of a sorted queue.
  const start = at(x, y), rows: number[][] = [[start]]; cost[start] = 0;
  for (let c = 0; c < rows.length; c++) for (const i of rows[c] ?? []) {
    if (cost[i] !== c || (shut[i] && i !== start)) continue;
    const a = i % W, b = (i - a) / W;
    for (const [dx, dy] of DIRS) {
      const s = stepCost(g, a + dx, b + dy); if (!s) continue;
      const j = at(a + dx, b + dy);
      if (c + s < cost[j]) { cost[j] = c + s; from[j] = i; (rows[c + s] ??= []).push(j); }
    }
  }
  return { cost, from };
}
export interface Step { x: number; y: number; /** the moves used up to here */ c: number }
export function pathTo(f: Field, x: number, y: number): Step[] {
  const out: Step[] = [];
  if (!inside(x, y) || f.cost[at(x, y)] === Infinity) return out;
  for (let i = at(x, y); f.from[i] >= 0; i = f.from[i]) out.unshift({ x: i % W, y: Math.floor(i / W), c: f.cost[i] });
  return out;
}

// ---- fighting ----
export interface Shelter { walls: number; cover: number }
/** What helps the defenders where they stand. */
export function shelter(g: Game, x: number, y: number): Shelter {
  const c = castleAt(g, x, y), t = ground(g, x, y);
  return { walls: c ? (c.home ? 2 : 1) : 0, cover: !c && !isRoad(g, x, y) && (t === 'f' || t === 'h') ? 1 : 0 };
}
export function strength(u: Unit, lead: number, s: Shelter, defends: boolean): number {
  let v = KINDS[u.k].str + lead;
  if (defends) v += s.walls + s.cover + (u.k === 'a' && s.walls ? 2 : 0);
  if (u.k === 'r' && !s.walls && !s.cover) v++;
  return v;
}
/** One blow after another: the first of each side stand against each other, and who is hit twice is out. */
export interface Blow { /** who was hit: 0 the attackers, 1 the defenders */ side: 0 | 1; out: boolean }
export function fight(att: Unit[], def: Unit[], s: Shelter, rnd: () => number): { blows: Blow[]; a: number; d: number } {
  const la = command(heroOf(att)), ld = command(heroOf(def)), blows: Blow[] = [];
  let i = 0, j = 0, hi = 2, hj = 2;
  while (i < att.length && j < def.length) {
    const p = strength(att[i], la, s, false) ** 2, q = strength(def[j], ld, s, true) ** 2;
    if (rnd() < p / (p + q)) { hj--; blows.push({ side: 1, out: !hj }); if (!hj) { j++; hj = 2; } }
    else { hi--; blows.push({ side: 0, out: !hi }); if (!hi) { i++; hi = 2; } }
  }
  return { blows, a: att.length - i, d: def.length - j };
}
/** How likely the attackers win, from many tries with dice of their own. */
export function odds(att: Unit[], def: Unit[], s: Shelter, tries = 240): number {
  if (!def.length) return 1;
  if (!att.length) return 0;
  const d = { dice: 7 }; let n = 0;
  const a = order([...att]), b = order([...def]);
  for (let i = 0; i < tries; i++) if (fight(a, b, s, () => roll(d)).a) n++;
  return n / tries;
}

// ---- what happens on a march ----
export interface Battle { x: number; y: number; att: Unit[]; def: Unit[]; oa: number; od: number; blows: Blow[]; won: boolean; castle?: string }
export interface March { o: number; id: number; way: Step[]; from: [number, number]; units: Unit[]; battle?: Battle; castle?: Castle; was?: number; villages: number; find?: string; fallen?: number }

/**
 * Sends the units `pick` (places in the army) along `way` as far as their moves last. A foe at the very end of the
 * way is attacked. Returns what happened, or undefined when not one step was possible.
 */
export function march(g: Game, id: number, pick: number[], way: Step[]): March | undefined {
  const a = g.armies.find((x) => x.id === id); if (!a || !way.length || g.end) return undefined;
  const units = pick.filter((i, k) => a.u[i] && pick.indexOf(i) === k).map((i) => a.u[i]); if (!units.length) return undefined;
  const mp = movesOf(units), last = way[way.length - 1];
  const foe = armyAt(g, last.x, last.y), hold = castleAt(g, last.x, last.y);
  const hostile = (!!foe && foe.o !== a.o) || (!!hold && hold.o !== a.o);
  let n = 0; while (n < way.length && way[n].c <= mp) n++;
  const strike = hostile && n === way.length;
  if (strike) n--;
  // An army cannot rest where the two together would be more than eight.
  const room = (s: Step) => { const b = armyAt(g, s.x, s.y); return !b || b === a || (b.o === a.o && b.u.length + units.length <= FULL); };
  let stop = n;
  while (stop > 0 && !(room(way[stop - 1]) || (strike && stop === n))) stop--;
  if (!stop && !strike) return undefined;
  const out: March = { o: a.o, id: a.id, way: way.slice(0, stop), from: [a.x, a.y], units: [...units], villages: 0 };
  const hero = heroOf(units);
  // They leave together; the rest stays behind.
  const rest = a.u.filter((x) => !units.includes(x));
  let me: Army;
  if (rest.length) { a.u = rest; a.to = undefined; me = { id: g.next++, o: a.o, x: a.x, y: a.y, u: units }; g.armies.push(me); out.id = me.id; } else me = a;
  me.to = undefined;
  // Who already stands where this march ends: the two become one army there.
  const end = strike || !stop ? undefined : armyAt(g, way[stop - 1].x, way[stop - 1].y);
  const visit = (x: number, y: number) => {
    const s = siteAt(g, x, y); if (!s) return;
    if (s.k === 'village' && s.o !== me.o) { s.o = me.o; out.villages++; }
    if (s.k === 'ruin' && !s.done && hero && units.includes(hero)) { s.done = true; out.find = search(g, me, hero, FULL - units.length - (end && end !== a && end.o === a.o ? end.u.length : 0)); }
  };
  const settle = (x: number, y: number) => {
    const b = g.armies.find((q) => q !== me && q.x === x && q.y === y);
    me.x = x; me.y = y;
    if (b && b.o === me.o) { b.u = order([...b.u, ...me.u]); g.armies = g.armies.filter((q) => q !== me); out.id = b.id; me = b; }
  };
  const spend = (c: number) => { for (const u of units) u.m = Math.max(0, u.m - c); };
  for (const s of out.way) visit(s.x, s.y);
  let used = stop ? way[stop - 1].c : 0;
  if (!strike) { spend(used); settle(stop ? way[stop - 1].x : a.x, stop ? way[stop - 1].y : a.y); order(me.u); return out; }
  used = last.c; spend(used);
  if (foe && foe.o !== me.o) {
    order(me.u); order(foe.u);
    const s = shelter(g, last.x, last.y), r = fight(me.u, foe.u, s, () => roll(g));
    out.battle = { x: last.x, y: last.y, att: [...me.u], def: [...foe.u], oa: me.o, od: foe.o, blows: r.blows, won: r.a > 0, castle: hold?.name };
    const h1 = heroOf(me.u), h2 = heroOf(foe.u);
    if (h1) h1.xp = Math.min(99, (h1.xp ?? 0) + out.battle.def.length - r.d);
    if (h2) h2.xp = Math.min(99, (h2.xp ?? 0) + out.battle.att.length - r.a);
    me.u = me.u.slice(me.u.length - r.a); foe.u = foe.u.slice(foe.u.length - r.d);
    if (!r.a) { g.armies = g.armies.filter((q) => q !== me); return out; }
    g.armies = g.armies.filter((q) => q !== foe);
  }
  // The place is theirs.
  me.x = last.x; me.y = last.y; out.way = way;
  visit(last.x, last.y);
  if (hold && hold.o !== me.o) {
    out.castle = hold; out.was = hold.o; hold.o = me.o; hold.make = me.o === 0 ? 's' : hold.make || 's'; hold.left = KINDS[hold.make as Kind].days;
    g.gold[me.o] += LOOT;
    if (out.was < 3 && !g.castles.some((c) => c.o === out.was)) { fall(g, out.was); out.fallen = out.was; }
  }
  return out;
}
/** A kingdom without a castle is gone: its armies go home and its villages are free. */
function fall(g: Game, o: number) {
  g.alive[o] = false; g.armies = g.armies.filter((a) => a.o !== o);
  for (const s of g.sites) if (s.o === o) s.o = 3;
  if (o === 0) g.end = 'lost'; else if (!g.alive[1] && !g.alive[2]) g.end = 'won';
}
function search(g: Game, a: Army, h: Unit, room: number): string {
  const r = roll(g);
  if (r < 0.34 && room >= 2) { a.u.push({ ...unit('k'), m: 0 }, { ...unit('k'), m: 0 }); return 'Two old knights lived in the ruins. They join you!'; }
  if (r < 0.67 && !h.relic) { h.relic = 1; return 'An old battle banner! The army of this hero is stronger from now on.'; }
  const n = 80 + 10 * Math.floor(roll(g) * 9); g.gold[a.o] += n;
  return `A chest with ${n} gold!`;
}

// ---- days ----
const rate = (g: Game, o: number) => (o === 0 ? 1 : RICH[g.level]);
export const income = (g: Game, o: number) => Math.round((g.castles.reduce((n, c) => n + (c.o === o ? c.gold : 0), 0) + g.sites.reduce((n, s) => n + (s.k === 'village' && s.o === o ? VILLAGE_GOLD : 0), 0)) * rate(g, o));
export const upkeep = (g: Game, o: number) => g.armies.reduce((n, a) => n + (a.o === o ? a.u.reduce((m, u) => m + KINDS[u.k].keep, 0) : 0), 0);
export const heroAlive = (g: Game, o: number) => g.armies.some((a) => a.o === o && !!heroOf(a.u));
export function setMake(c: Castle, k: Kind | '') { if (c.make === k) return; c.make = k; c.left = k ? KINDS[k].days : 0; }
/** A soldier who is ready joins the garrison and is paid on that day. */
function train(g: Game, c: Castle) {
  if (!c.make) return;
  if (c.left > 0) c.left--;
  if (c.left > 0) return;
  const s = KINDS[c.make]; let a = armyAt(g, c.x, c.y);
  if (g.gold[c.o] < s.cost || (a && a.u.length >= FULL)) return;
  if (!a) { a = { id: g.next++, o: c.o, x: c.x, y: c.y, u: [] }; g.armies.push(a); }
  g.gold[c.o] -= s.cost; a.u.push(unit(c.make)); order(a.u); c.left = s.days;
}
/** The next kingdom's morning: gold comes in, soldiers are paid and trained, everybody is rested. */
export function nextTurn(g: Game) {
  if (g.end) return;
  do { g.turn = (g.turn + 1) % 3; if (!g.turn) g.day = Math.min(MAX_DAY, g.day + 1); } while (!g.alive[g.turn]);
  const o = g.turn;
  if (g.day > 1) g.gold[o] = Math.max(0, g.gold[o] + income(g, o) - upkeep(g, o));
  for (const a of g.armies) if (a.o === o) for (const u of a.u) u.m = KINDS[u.k].moves;
  if (g.day > 1) for (const c of g.castles) if (c.o === o) train(g, c);
}
export function canHire(g: Game, c: Castle): '' | 'alive' | 'gold' | 'room' {
  if (heroAlive(g, c.o)) return 'alive';
  if (g.gold[c.o] < KINDS.h.cost) return 'gold';
  return (armyAt(g, c.x, c.y)?.u.length ?? 0) >= FULL ? 'room' : '';
}
export function hire(g: Game, c: Castle): boolean {
  if (canHire(g, c)) return false;
  let a = armyAt(g, c.x, c.y);
  if (!a) { a = { id: g.next++, o: c.o, x: c.x, y: c.y, u: [] }; g.armies.push(a); }
  g.gold[c.o] -= KINDS.h.cost; a.u.push(newHero(g, c.o)); order(a.u); return true;
}
/** Points for a won game: the fewer days, the more. */
export const score = (g: Game) => (g.end === 'won' ? Math.max(100, SCORE_MAX - 25 * (g.day - 1)) : 0);

// ---- the computer ----
const might = (u: Unit[]) => u.reduce((n, x) => n + KINDS[x.k].str + (x.k === 'h' ? 4 : 0), 0);
/** Plays the turn of kingdom `o` march by march; after each one the window can show it. */
export function* think(g: Game, o: number): Generator<March> {
  const rnd = () => roll(g), dare = DARE[g.level];
  const mine = () => g.castles.filter((c) => c.o === o);
  // How much strength of foes can be at this castle within a day or two.
  const threat = (c: Castle) => {
    const f = field(g, o, c.x, c.y);
    let n = 0;
    for (const a of g.armies) if (a.o !== o && a.o < 3) { let d = Infinity; for (const [dx, dy] of DIRS) if (inside(a.x + dx, a.y + dy)) d = Math.min(d, f.cost[at(a.x + dx, a.y + dy)]); if (d <= 15) n = Math.max(n, might(a.u)); }
    return n;
  };
  const free = income(g, o) - upkeep(g, o);
  let soldiers = g.armies.reduce((n, a) => n + (a.o === o ? a.u.length : 0), 0);
  const danger = new Map<Castle, number>();
  for (const c of mine()) {
    const t = threat(c); danger.set(c, t);
    const guard = armyAt(g, c.x, c.y), weak = !guard || guard.u.length < 2;
    let k: Kind | '' = t && weak ? 'a' : free < 8 && g.gold[o] < 150 ? (weak ? 's' : '') : g.gold[o] > 130 || free > 40 ? (rnd() < 0.6 ? 'k' : 'r') : rnd() < 0.3 ? 'a' : 's';
    if (soldiers > 6 + 5 * mine().length) k = weak ? 's' : '';
    // What is nearly ready is not given up for something else.
    if (!c.make || (c.left >= KINDS[c.make].days && k !== c.make)) setMake(c, k);
    if (!canHire(g, c)) { hire(g, c); soldiers++; }
  }
  const todo = g.armies.filter((a) => a.o === o).sort((a, b) => might(b.u) - might(a.u)).map((a) => a.id);
  for (const first of todo) {
    let id = first;
    for (let turn = 0; turn < 4 && !g.end; turn++) {
      const a = g.armies.find((x) => x.id === id && x.o === o); if (!a) break;
      const home = castleAt(g, a.x, a.y);
      let keep = 0;
      if (home) { const t = danger.get(home) ?? 0; keep = t ? 0 : 1; if (t) { let s = 0; for (const u of a.u) { if (s >= t * 0.55) break; s += KINDS[u.k].str + 2; keep++; } } if (home.home) keep = Math.max(keep, 2); if (g.level === 'easy') keep = Math.max(keep, 2); }
      // The slowest stay at home first; a hero goes along whenever anybody does.
      const pick = a.u.map((_, i) => i).filter((i) => a.u[i].m > 0).slice(Math.min(keep, a.u.length));
      const go = pick.map((i) => a.u[i]); if (!go.length) break;
      const f = field(g, o, a.x, a.y), mp = movesOf(go), day = Math.max(8, Math.min(...go.map((u) => KINDS[u.k].moves)));
      const far = (x: number, y: number) => { const c = f.cost[at(x, y)]; return c <= mp ? 0 : 1 + (c - mp) / day; };
      let best: { x: number; y: number; v: number; go: number[] } | undefined;
      const offer = (x: number, y: number, v: number, who = pick) => { if (f.cost[at(x, y)] < Infinity && v > (best?.v ?? 0)) best = { x, y, v, go: who }; };
      for (const c of g.castles) if (c.o !== o) {
        const t = far(c.x, c.y); if (t > 6) continue;
        const p = odds(go, armyAt(g, c.x, c.y)?.u ?? [], shelter(g, c.x, c.y), 60); if (p < dare) continue;
        offer(c.x, c.y, (c.o === 3 ? 11 : c.home ? 17 : 14) * (c.o === 0 && g.level === 'easy' ? 0.6 : 1) * p * p / (1 + t));
      }
      for (const s of g.sites) {
        const t = far(s.x, s.y);
        if (s.k === 'village' && s.o !== o && !armyAt(g, s.x, s.y)) { const one = go.length > 2 ? [pick[0]] : pick; if (go.length < 3 || t === 0) offer(s.x, s.y, (go.length > 2 ? 6 : 5) / (1 + t), one); }
        if (s.k === 'ruin' && !s.done && heroOf(go) && !armyAt(g, s.x, s.y)) offer(s.x, s.y, 7 / (1 + t));
      }
      for (const b of g.armies) if (b.o !== o && b.o < 3 && !castleAt(g, b.x, b.y) && far(b.x, b.y) <= 1) {
        const p = odds(go, b.u, shelter(g, b.x, b.y), 60); if (p > dare + 0.08) offer(b.x, b.y, (4 + b.u.length) * p * p * (b.o === 0 && g.level === 'easy' ? 0.6 : 1));
      }
      if (!best) {
        // Not strong enough alone: meet the others in the castle that is closest to somebody else's.
        let to: Castle | undefined, near = Infinity;
        for (const c of mine()) {
          const b = armyAt(g, c.x, c.y); if (b && b !== a && b.u.length + go.length > FULL) continue;
          const d = Math.min(...g.castles.filter((q) => q.o !== o).map((q) => Math.hypot(q.x - c.x, q.y - c.y))) + f.cost[at(c.x, c.y)] / 24 - (danger.get(c) ? 3 : 0) - (b && heroOf(b.u) ? 2 : 0);
          if (d < near) { near = d; to = c; }
        }
        if (!to || to === home) break;
        best = { x: to.x, y: to.y, v: 0, go: pick };
      }
      const r = march(g, id, best.go, pathTo(f, best.x, best.y));
      if (!r) break;
      yield r;
      // After sending one man to a village the others go on from where they are.
      if (best.go !== pick && g.armies.some((x) => x.id === id)) continue;
      id = r.id;
    }
    if (g.end) return;
  }
}

// ---- kept on this device ----
export interface Kept { level: Level; game?: Game; best: Partial<Record<Level, number>>; won: number }
const KEY = 'kingdoms';
const whole = (x: unknown, a: number, b: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= a && x <= b;
/** Stored data is read like anything from outside: a game that does not hold together is dropped. */
export function gameFrom(x: unknown): Game | undefined {
  try {
    const g = structuredClone(x) as Game, L = g.land, n = W * H, spot = (p: { x: number; y: number }) => whole(p.x, 0, W - 1) && whole(p.y, 0, H - 1);
    if (typeof L.ground !== 'string' || L.ground.length !== n || !/^[.fhm~r#]+$/.test(L.ground) || typeof L.road !== 'string' || L.road.length !== n || !/^[01]+$/.test(L.road)) return undefined;
    if (!Array.isArray(L.river) || L.river.length > 200 || !L.river.every((p) => whole(p[0], 0, W - 1) && whole(p[1], 0, H - 1))) return undefined;
    if (!LEVELS.includes(g.level) || !whole(g.day, 1, MAX_DAY) || !whole(g.turn, 0, 2) || !whole(g.next, 1, 1e9) || !Number.isInteger(g.dice) || !['', 'won', 'lost'].includes(g.end)) return undefined;
    for (const l of [g.gold, g.alive, g.heroes]) if (!Array.isArray(l) || l.length !== 3) return undefined;
    if (!g.gold.every((v) => whole(v, 0, 1e7)) || !g.heroes.every((v) => whole(v, 0, 1e6)) || !g.alive.every((v) => typeof v === 'boolean')) return undefined;
    if (g.castles.length !== 12 || !g.castles.every((c) => spot(c) && whole(c.o, 0, 3) && whole(c.gold, 0, 99) && typeof c.name === 'string' && c.name.length < 24 && (c.make === '' || TRAIN.includes(c.make)) && whole(c.left, 0, 9))) return undefined;
    if (g.sites.length > 20 || !g.sites.every((s) => spot(s) && (s.k === 'village' || s.k === 'ruin') && whole(s.o, 0, 3))) return undefined;
    const seen = new Set<number>(), ids = new Set<number>();
    for (const a of g.armies) {
      if (!spot(a) || !whole(a.o, 0, 3) || !whole(a.id, 0, 1e9) || seen.has(at(a.x, a.y)) || ids.has(a.id) || !a.u.length || a.u.length > FULL) return undefined;
      if (a.to && !(whole(a.to[0], 0, W - 1) && whole(a.to[1], 0, H - 1))) return undefined;
      seen.add(at(a.x, a.y)); ids.add(a.id);
      for (const u of a.u) if (!Object.hasOwn(KINDS, u.k) || !whole(u.m, 0, KINDS[u.k].moves) || (u.k === 'h' && (typeof u.n !== 'string' || u.n.length > 24 || !whole(u.xp, 0, 99) || !whole(u.relic, 0, 1)))) return undefined;
    }
    return g;
  } catch { return undefined; }
}
export async function loadKingdoms(): Promise<Kept> {
  const k = await secureGet<Partial<Kept>>(KEY).catch(() => undefined), best: Kept['best'] = {};
  for (const l of LEVELS) if (whole(k?.best?.[l], 1, SCORE_MAX)) best[l] = k!.best![l];
  return { level: LEVELS.includes(k?.level as Level) ? k!.level! : 'easy', game: k?.game ? gameFrom(k.game) : undefined, best, won: whole(k?.won, 0, 1e6) ? k!.won! : 0 };
}
export const saveKingdoms = (k: Kept) => secureSet(KEY, k);

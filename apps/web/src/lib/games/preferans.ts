// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';

/**
 * Preferans for three, the traditional Russian card game, with the Sochi way of keeping the score. 32 cards, ten to
 * each player and two in the talon. The rules here follow Dmitry Lesnoy's "Russian Preferans":
 * - The first hand (left of the dealer) speaks first and leads the first trick. It may also hold a bid of another
 *   player at the same height; the others have to go higher. Misère is only possible as somebody's first word, and
 *   only nine or more tricks go over it.
 * - Against 6 the whisters owe four tricks, against 7 two, against 8, 9 and 10 one. Each of two whisters answers
 *   for half of it, and from 8 on the second one for the whole. After a pass the other defender may leave for half
 *   the whist on 6 and 7, and then the first one may still take the whist back.
 * - Sochi: whists are fully responsible, only whisters write for tricks, and every defender is paid for each trick
 *   the declarer is short. All-pass costs one point on the hill for each trick; no trick at all is one in the pool.
 *
 * Everything is a pure function of the deck and of what the players did, kept as a list of short words (`acts`).
 * Seats are 0, 1 and 2, clockwise.
 */
export type Seat = 0 | 1 | 2;
/** A card is suit * 8 + rank. Suits in the order of the bidding: spades, clubs, diamonds, hearts. Rank 0 is the seven, 7 the ace. */
export const suitOf = (c: number) => c >> 3;
export const rankOf = (c: number) => c & 7;
export const SUIT_SIGN = ['♠', '♣', '♦', '♥', 'NT'];
export const SUIT_NAMES = ['spades', 'clubs', 'diamonds', 'hearts', 'no trumps'];
export const RANK_SIGN = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_NAMES = ['seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
export const cardName = (c: number) => `${RANK_NAMES[rankOf(c)]} of ${SUIT_NAMES[suitOf(c)]}`;
export const NT = 4;

/** Bids are numbers that grow: 0 to 14 are 6♠ to 8NT, 15 is misère, 16 to 25 are 9♠ to 10NT. -1 is a pass. */
export const PASS = -1, MISERE = 15, TOP_BID = 25;
export const levelOf = (b: number) => (b < MISERE ? 6 + Math.floor(b / 5) : 9 + Math.floor((b - 16) / 5));
export const trumpOf = (b: number) => (b === MISERE ? NT : b < MISERE ? b % 5 : (b - 16) % 5);
export const bidOf = (level: number, suit: number) => (level < 9 ? (level - 6) * 5 + suit : 16 + (level - 9) * 5 + suit);
export const bidText = (b: number) => (b === PASS ? 'Pass' : b === MISERE ? 'Misère' : `${levelOf(b)}${SUIT_SIGN[trumpOf(b)]}`);
/** What a contract is worth in the pool; the same for each trick short, and for each trick of a whister. */
export const worth = (b: number) => (b === MISERE ? 10 : (levelOf(b) - 5) * 2);
/** How many tricks the defenders owe when they whist. */
export const owed = (b: number) => ({ 6: 4, 7: 2 })[levelOf(b)] ?? 1;

export type Phase = 'bid' | 'drop' | 'game' | 'whist' | 'how' | 'play' | 'done';
export type Say = 'w' | 'p' | 'h';
export interface Trick { lead: Seat; suit: number; cards: { s: Seat; c: number }[]; winner?: Seat }
export interface Sheet {
  pool: number[];
  hill: number[];
  /** whist[a][b]: what player a has written against player b. */
  whist: number[][];
}
/** One entry on the sheet after a deal. */
export interface Note { s: Seat; kind: 'pool' | 'hill' | 'whist'; n: number; to?: Seat }
export interface Deal {
  deck: number[];
  dealer: Seat;
  first: Seat;
  hands: number[][];
  talon: number[];
  /** The two cards the declarer put away. */
  dropped: number[];
  phase: Phase;
  turn: Seat;
  /** Every word of the auction, in order. */
  words: { s: Seat; b: number }[];
  high: number;
  declarer?: Seat;
  /** The contract, once it is named; undefined in an all-pass. */
  contract?: number;
  says: { s: Seat; v: Say }[];
  whisters: Seat[];
  /** The two cards put away were not seen here, so the declarer's hand still holds them and cannot be judged. */
  blind?: boolean;
  /** The defenders' cards lie open. */
  open: boolean;
  tricks: Trick[];
  taken: number[];
  /** What the deal has put on the sheet. */
  notes: Note[];
}
export interface Game { size: number; base: Sheet; sheet: Sheet; no: number; deal: Deal; acts: string[]; over: boolean }

export const SIZES = [6, 10, 20];
export const next = (s: number) => ((s + 1) % 3) as Seat;
export const emptySheet = (): Sheet => ({ pool: [0, 0, 0], hill: [0, 0, 0], whist: [[0, 0, 0], [0, 0, 0], [0, 0, 0]] });
const copySheet = (s: Sheet): Sheet => ({ pool: [...s.pool], hill: [...s.hill], whist: s.whist.map((r) => [...r]) });
export const deviceRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
export function shuffled(rng: () => number): number[] {
  const d = Array.from({ length: 32 }, (_, i) => i);
  for (let i = 31; i > 0; i--) { const j = Math.min(i, Math.floor(rng() * (i + 1))); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
/** Two cards at a time from the first hand on; the talon is laid aside after the first round. */
function dealt(deck: number[], dealer: Seat): Deal {
  const first = next(dealer), hands: number[][] = [[], [], []], d = [...deck], talon: number[] = [];
  for (let round = 0; round < 5; round++) {
    for (let k = 0; k < 3; k++) hands[(first + k) % 3].push(...d.splice(0, 2));
    if (round === 0) talon.push(...d.splice(0, 2));
  }
  return { ...dealOf(hands, talon, dealer), deck: [...deck] };
}
/**
 * At a table over the network (preferansTable.ts) a card this device may not see stands in a hand as HIDDEN plus its
 * place in the deck. What a hidden hand plays cannot be judged at once; the table plays the deal again at its end.
 */
export const HIDDEN = 100;
const veiled = (h: number[]) => h.some((c) => c >= HIDDEN);
/** A deal whose cards have been given out already. */
export function dealOf(hands: number[][], talon: number[], dealer: Seat): Deal {
  const first = next(dealer);
  return { deck: [], dealer, first, hands: hands.map((h) => [...h]), talon: [...talon], dropped: [], phase: 'bid', turn: first, words: [], high: PASS, says: [], whisters: [], open: false, tricks: [], taken: [0, 0, 0], notes: [] };
}
export function newGame(size: number, rng: () => number): Game {
  const dealer = Math.min(2, Math.floor(rng() * 3)) as Seat;
  return { size, base: emptySheet(), sheet: emptySheet(), no: 1, deal: dealt(shuffled(rng), dealer), acts: [], over: false };
}
/** The next deal of the same match; the deal goes round. */
export function nextDeal(g: Game, rng: () => number): void {
  if (g.deal.phase !== 'done' || g.over) return;
  g.base = copySheet(g.sheet); g.no++; g.acts = []; g.deal = dealt(shuffled(rng), next(g.deal.dealer));
}

const passed = (d: Deal, s: number) => d.words.some((w) => w.s === s && w.b === PASS);
/** The bids open to the player whose turn it is, PASS first. */
export function bids(d: Deal): number[] {
  if (d.phase !== 'bid') return [];
  const s = d.turn, mine = d.words.filter((w) => w.s === s), out = [PASS];
  // Who has said misère can only leave it when somebody went over it.
  if (mine.some((w) => w.b === MISERE)) return out;
  const from = d.high === PASS ? 0 : s === d.first && d.high !== MISERE ? d.high : d.high + 1;
  for (let b = from; b <= TOP_BID; b++) if (b !== MISERE || !mine.length) out.push(b);
  return out;
}
/** The contracts the declarer may name after the talon. */
export const contracts = (d: Deal): number[] => (d.phase === 'game' ? Array.from({ length: TOP_BID + 1 - d.high }, (_, i) => d.high + i).filter((b) => b !== MISERE) : []);
export function says(d: Deal): Say[] {
  if (d.phase !== 'whist') return [];
  const half = d.says.length === 1 && d.says[0].v === 'p' && levelOf(d.contract!) <= 7;
  return half ? ['w', 'h', 'p'] : ['w', 'p'];
}
/** The suit that has to be followed now, or undefined when the player leads. In an all-pass the talon leads the first two tricks. */
export function ledSuit(d: Deal): number | undefined {
  const t = d.tricks[d.tricks.length - 1];
  if (t && t.winner === undefined) return t.suit;
  return d.contract === undefined && d.tricks.length < 2 ? suitOf(d.talon[d.tricks.length]) : undefined;
}
/** The cards of player `s` that may be played now. */
export function playable(d: Deal, s: Seat = d.turn): number[] {
  if (d.phase !== 'play' || d.turn !== s) return [];
  const h = d.hands[s], led = ledSuit(d);
  if (veiled(h) || (d.blind && s === d.declarer)) return [...h];
  if (led === undefined) return [...h];
  const same = h.filter((c) => suitOf(c) === led);
  if (same.length) return same;
  const trump = d.contract === undefined ? NT : trumpOf(d.contract), tr = h.filter((c) => suitOf(c) === trump);
  return tr.length ? tr : [...h];
}
/** Who decides for the cards of `s`: with open cards the only whister plays for both defenders. */
export const hand = (d: Deal, s: Seat): Seat => (d.open && d.contract !== MISERE && s !== d.declarer && d.whisters.length === 1 ? d.whisters[0] : s);
export function trickWinner(t: Trick, trump: number): Seat {
  let best = -1, w = t.cards[0].s;
  for (const { s, c } of t.cards) { const v = suitOf(c) === trump ? 100 + rankOf(c) : suitOf(c) === t.suit ? rankOf(c) : -1; if (v > best) { best = v; w = s; } }
  return w;
}

// ---- the sheet ----
/**
 * Writes `n` points into the pool of `s`. A pool holds only `size`: what is over helps the other pool that is
 * fullest without being full, for ten whists a point, and once all are full it comes off the player's own hill.
 */
function toPool(g: Game, s: Seat, n: number, notes: Note[]): void {
  const sh = g.sheet, own = Math.min(n, Math.max(0, g.size - sh.pool[s]));
  if (own) { sh.pool[s] += own; notes.push({ s, kind: 'pool', n: own }); n -= own; }
  while (n > 0) {
    const others = [next(s), next(next(s))].filter((o) => sh.pool[o] < g.size).sort((a, b) => sh.pool[b] - sh.pool[a]);
    if (!others.length) break;
    const o = others[0], k = Math.min(n, g.size - sh.pool[o]);
    sh.pool[o] += k; n -= k;
    notes.push({ s: o, kind: 'pool', n: k });
    toWhist(g, s, o, k * 10, notes);
  }
  if (n > 0) {
    const off = Math.min(n, sh.hill[s]);
    if (off) { sh.hill[s] -= off; notes.push({ s, kind: 'hill', n: -off }); }
    // An empty hill cannot go down, so the others go up by the same: only the difference counts.
    if (n > off) for (const o of [next(s), next(next(s))]) toHill(g, o, n - off, notes);
  }
}
function toHill(g: Game, s: Seat, n: number, notes: Note[]): void { if (n > 0) { g.sheet.hill[s] += n; notes.push({ s, kind: 'hill', n }); } }
function toWhist(g: Game, s: Seat, to: Seat, n: number, notes: Note[]): void { if (n > 0) { g.sheet.whist[s][to] += n; notes.push({ s, kind: 'whist', n, to }); } }

function finish(g: Game): void {
  const d = g.deal, notes: Note[] = [], b = d.contract;
  d.phase = 'done';
  if (b === undefined) {
    // All-pass: everybody for himself.
    for (let k = 0; k < 3; k++) { const s = ((d.first + k) % 3) as Seat; toHill(g, s, d.taken[s], notes); }
    for (let k = 0; k < 3; k++) { const s = ((d.first + k) % 3) as Seat; if (!d.taken[s]) toPool(g, s, 1, notes); }
  } else {
    const p = d.declarer!, v = worth(b), defs = [next(p), next(next(p))];
    if (b === MISERE) { if (d.taken[p]) toHill(g, p, d.taken[p] * v, notes); else toPool(g, p, v, notes); }
    else if (!d.whisters.length) {
      toPool(g, p, v, notes);
      const half = d.says.find((x) => x.v === 'h');
      if (half) toWhist(g, half.s, p, (owed(b) / 2) * v, notes);
    } else {
      const short = levelOf(b) - d.taken[p];
      if (short > 0) toHill(g, p, short * v, notes);
      // With open cards the whister plays for both, so the tricks of both are his; so they are with closed ones,
      // because a passing defender writes nothing for tricks (the "greedy" whist of Sochi).
      const all = d.taken[defs[0]] + d.taken[defs[1]];
      for (const s of defs) {
        const mine = d.whisters.length === 2 ? d.taken[s] : d.whisters[0] === s ? all : 0;
        toWhist(g, s, p, (mine + Math.max(0, short)) * v, notes);
      }
      let miss = owed(b) - all;
      if (miss > 0) {
        if (d.whisters.length === 1) toHill(g, d.whisters[0], miss * v, notes);
        else if (levelOf(b) >= 8) toHill(g, d.whisters[1], miss * v, notes);
        else for (const s of d.whisters) { const k = Math.min(miss, Math.max(0, owed(b) / 2 - d.taken[s])); toHill(g, s, k * v, notes); miss -= k; }
      }
      if (short <= 0) toPool(g, p, v, notes);
    }
  }
  d.notes = notes;
  g.over = g.sheet.pool.every((x) => x >= g.size);
}
/**
 * What everybody has won or lost, in whists; the three add up to nothing. A point on the hill or in the pool is
 * worth ten whists, shared by the three players. Thirds are rounded so that the sum stays nought.
 */
export function totals(sh: Sheet): number[] {
  const mid = (a: number[]) => a.reduce((x, y) => x + y, 0) / 3, h = mid(sh.hill), p = mid(sh.pool);
  const raw = [0, 1, 2].map((s) => (h - sh.hill[s]) * 10 + (sh.pool[s] - p) * 10 + sh.whist[s].reduce((x, y) => x + y, 0) - sh.whist.reduce((x, r) => x + r[s], 0));
  const out = raw.map((x) => Math.round(x));
  const off = out[0] + out[1] + out[2];
  if (off) { const i = [0, 1, 2].sort((a, b) => Math.sign(off) * (out[b] - raw[b] - out[a] + raw[a]))[0]; out[i] -= off; }
  return out.map((x) => x || 0);
}

// ---- moves ----
/** Words: b<bid>, d<card>.<card> (d? when they were not seen), g<contract>, w<w|p|h>, o<0|1> (closed or open), c<card>. Returns false when the rules do not allow it. */
export function act(g: Game, a: string): boolean {
  if (!step(g, a)) return false;
  g.acts.push(a);
  return true;
}
function play(d: Deal): void {
  d.phase = 'play'; d.turn = d.first;
}
function step(g: Game, a: string): boolean {
  const d = g.deal, k = a[0], arg = a.slice(1), n = Number(arg);
  if (k === 'b' && d.phase === 'bid') {
    if (!bids(d).includes(n)) return false;
    d.words.push({ s: d.turn, b: n });
    if (n !== PASS) { d.high = n; d.declarer = d.turn; }
    const left = [0, 1, 2].filter((s) => !passed(d, s)) as Seat[];
    if (!left.length) { play(d); return true; }
    if (left.length === 1 && d.high !== PASS) {
      d.turn = d.declarer = left[0]; d.phase = 'drop';
      d.hands[d.turn].push(...d.talon);
      return true;
    }
    do d.turn = next(d.turn); while (passed(d, d.turn));
    return true;
  }
  if (k === 'd' && d.phase === 'drop') {
    const h = d.hands[d.turn], unseen = arg === '?', two = unseen ? [] : arg.split('.').map(Number);
    // Somebody else put two cards away and nobody saw which: their hand keeps twelve places, two of them never played.
    if (unseen ? !veiled(h) : two.length !== 2 || two[0] === two[1] || !two.every((c) => h.includes(c))) return false;
    d.blind = unseen || undefined; d.dropped = two; d.hands[d.turn] = h.filter((c) => !two.includes(c));
    if (d.high === MISERE) { d.contract = MISERE; play(d); } else d.phase = 'game';
    return true;
  }
  if (k === 'g' && d.phase === 'game') {
    if (!contracts(d).includes(n)) return false;
    d.contract = n; d.phase = 'whist'; d.turn = next(d.turn);
    return true;
  }
  if (k === 'w' && d.phase === 'whist') {
    const v = arg as Say;
    if (!says(d).includes(v)) return false;
    d.says.push({ s: d.turn, v });
    if (v === 'w') d.whisters.push(d.turn);
    const p = d.declarer!, a1 = next(p), a2 = next(a1);
    if (d.says.length === 1) { d.turn = a2; return true; }
    if (d.says.length === 2 && v === 'h') { d.turn = a1; return true; }
    if (!d.whisters.length) finish(g);
    else if (d.whisters.length === 1) { d.phase = 'how'; d.turn = d.whisters[0]; } else play(d);
    return true;
  }
  if (k === 'o' && d.phase === 'how') {
    if (arg !== '0' && arg !== '1') return false;
    d.open = arg === '1'; play(d);
    return true;
  }
  if (k === 'c' && d.phase === 'play') {
    if (!/^\d+$/.test(arg) || !playable(d).includes(n)) return false;
    const s = d.turn, led = ledSuit(d);
    let t = d.tricks[d.tricks.length - 1];
    if (!t || t.winner !== undefined) { t = { lead: s, suit: led ?? suitOf(n), cards: [] }; d.tricks.push(t); }
    t.cards.push({ s, c: n });
    d.hands[s] = d.hands[s].filter((c) => c !== n);
    // On a misère the defenders lay their cards open, but only after the declarer has led, when the lead is his.
    if (d.contract === MISERE && !d.open && s === d.declarer) d.open = true;
    if (t.cards.length < 3) { d.turn = next(s); return true; }
    t.winner = trickWinner(t, d.contract === undefined ? NT : trumpOf(d.contract));
    d.taken[t.winner]++;
    // The first hand leads the first three tricks of an all-pass, whoever took the first two.
    d.turn = d.contract === undefined && d.tricks.length < 3 ? d.first : t.winner;
    if (d.tricks.length === 10) finish(g);
    return true;
  }
  return false;
}
/** Whether the defenders' cards can be seen by everybody. */
export const shown = (d: Deal): boolean => d.open || (d.contract === MISERE && d.phase === 'play' && d.first !== d.declarer);

// ---- kept on this device ----
export interface PreferansState { size: number; game?: Game; best: Record<number, number | undefined>; won: number; played: number; /** How often the player asked for advice in this match. */ hints: number }
const KEY = 'preferans';
export const keptFrom = (g: Game) => ({ size: g.size, base: g.base, no: g.no, deck: g.deal.deck, dealer: g.deal.dealer, acts: g.acts });
const count = (x: unknown, max = 1e6): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max;
const three = (x: unknown): x is number[] => Array.isArray(x) && x.length === 3 && x.every((n) => count(n));
/** Stored data is read like anything from outside: the deal is played again by the rules, and what they do not allow is dropped. */
export function gameFrom(x: unknown): Game | undefined {
  const k = x as Partial<ReturnType<typeof keptFrom>> | undefined, b = k?.base;
  if (!k || !SIZES.includes(k.size as number) || !count(k.no) || !count(k.dealer, 2) || !b || !three(b.pool) || !three(b.hill) || !Array.isArray(b.whist) || b.whist.length !== 3 || !b.whist.every(three)) return undefined;
  if (b.pool.some((n) => n > k.size!) || b.pool.every((n) => n >= k.size!) || b.whist.some((r, i) => r[i] !== 0)) return undefined;
  if (!Array.isArray(k.deck) || k.deck.length !== 32 || new Set(k.deck).size !== 32 || !k.deck.every((c) => count(c, 31))) return undefined;
  if (!Array.isArray(k.acts) || k.acts.length > 80 || !k.acts.every((a) => typeof a === 'string')) return undefined;
  const g: Game = { size: k.size!, base: copySheet(b), sheet: copySheet(b), no: k.no, deal: dealt(k.deck, k.dealer as Seat), acts: [], over: false };
  for (const a of k.acts) if (!act(g, a)) return undefined;
  return g;
}
export async function loadPreferans(): Promise<PreferansState> {
  const k = await secureGet<{ size?: unknown; game?: unknown; best?: Record<string, unknown>; won?: unknown; played?: unknown; hints?: unknown }>(KEY).catch(() => undefined);
  const g = gameFrom(k?.game), st: PreferansState = { size: SIZES.includes(k?.size as number) ? (k!.size as number) : 10, best: {}, won: count(k?.won) ? k.won : 0, played: count(k?.played) ? k.played : 0, hints: count(k?.hints) ? k.hints : 0 };
  if (g && !g.over) st.game = g;
  for (const n of SIZES) { const b = k?.best?.[n]; if (count(b)) st.best[n] = b; }
  return st;
}
export const savePreferans = (st: PreferansState): Promise<void> => secureSet(KEY, { size: st.size, game: st.game && !st.game.over ? keptFrom(st.game) : undefined, best: st.best, won: st.won, played: st.played, hints: st.hints });

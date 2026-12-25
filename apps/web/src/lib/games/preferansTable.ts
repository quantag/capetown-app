// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { HIDDEN, SIZES, act, dealOf, emptySheet, hand, next, shown, type Game, type Seat, type Sheet } from './preferans';
import * as H from './hiddenDeal';
import type { Bytes } from './hiddenDeal';

/**
 * One player's side of a table of Preferans between three devices. Nobody deals: the cards are shuffled and opened by
 * all three together (lib/games/hiddenDeal.ts). This file is the order in which that happens. It knows no network and
 * no storage; both are given to it, so three of them can play in a test.
 *
 * Everything is written into logs, which go forward in steps. In each step certain players owe one message each; the
 * next step begins when all of them are there. A message is signed by its player and names the hash of everything in
 * its log before it, so whoever tells the two others different stories is found at the next step at the latest.
 * The logs: the start (who sits here, who deals first); for each deal the mixing of the cards; for each deal the play.
 * The log of the play begins with the hash of the last play and of the mixing, final deck included. All three sign
 * that before any share of a card leaves a device, and again before the talon opens and before a score counts.
 *
 * A device never answers a request for a share. Which card is due, and to whom, follows from its own log only.
 */
const RULES = 'preferans sochi 1';
const START = 0, MIX = 1, PLAY = 2;
const ALL = [0, 1, 2], HAND = 10, TALON = 30, AHEAD = 3, EARLY = 12;
export const MAX_MESSAGE = 48_000;
export interface SeatKey { user: string; device: string; pub: Bytes }
export type Why = 'over' | 'left' | 'gone' | 'cheat' | 'broken' | 'copy' | 'stopped';
export interface End { why: Why; seat?: Seat }
/** The heavy part, done in a worker by the app. */
export interface Work {
  shuffle(ctx: Bytes, input: Bytes | null, pubs: Bytes[], sec: H.ShuffleSecret): Promise<Bytes>;
  checkShuffle(ctx: Bytes, input: Bytes | null, pubs: Bytes[], said: Bytes, commits: Bytes[], nonces: Bytes[], ans: Bytes): Promise<boolean>;
  shares(ctx: Bytes, key: H.KeyPart, deckId: Bytes, deck: Bytes, places: number[]): Promise<Bytes[]>;
  checkShares(ctx: Bytes, deckId: Bytes, deck: Bytes, list: { pub: Bytes; at: number; share: Bytes }[]): Promise<boolean>;
}
/** The decks read last: every card played asks for the same one again. */
const decks: { b: Bytes; d: H.Deck }[] = [];
function deckFrom(b: Bytes | null): H.Deck {
  if (!b) return H.openDeck();
  const have = decks.find((x) => H.same(x.b, b)); if (have) return have.d;
  const d = H.deckIn(b); decks.unshift({ b, d }); decks.length = Math.min(decks.length, 4);
  return d;
}
let common: { pubs: Bytes[]; X: ReturnType<typeof H.joinKeys> } | undefined;
const commonKey = (pubs: Bytes[]) => { if (!common || !common.pubs.every((p, i) => H.same(p, pubs[i]))) common = { pubs, X: H.warm(H.joinKeys(pubs)) }; return common.X; };
const fine = (f: () => void): boolean => { try { f(); return true; } catch (e) { if (e instanceof H.Bad) return false; throw e; } };
export const plainWork: Work = {
  shuffle: async (ctx, input, pubs, sec) => H.shuffle(ctx, deckFrom(input), commonKey(pubs), sec),
  checkShuffle: async (ctx, input, pubs, said, commits, nonces, ans) => fine(() => { const d = deckFrom(input); H.checkShuffle(ctx, d, said, H.challenge(ctx, d, said, commits, nonces), ans, commonKey(pubs)); }),
  shares: async (ctx, key, id, deck, places) => { const d = deckFrom(deck); return places.map((p) => H.makeShare(ctx, key, id, p, d[p])); },
  checkShares: async (ctx, id, deck, list) => fine(() => { const d = deckFrom(deck); for (const { pub, at, share } of list) H.checkShare(ctx, pub, id, at, d[at], share); }),
};

interface Raw { ch: number; deal: number; step: number; seat: Seat; prev: Bytes; body: Bytes; all: Bytes }
const HEAD = 1 + 4 + 2 + 1 + 32 + 64;
function read(all: Bytes): Raw | undefined {
  if (all.length < HEAD || all.length > MAX_MESSAGE) return undefined;
  const v = new DataView(all.buffer, all.byteOffset, all.byteLength), ch = all[0], seat = all[7];
  if (ch > PLAY || seat > 2) return undefined;
  return { ch, deal: v.getUint32(1), step: v.getUint16(5), seat: seat as Seat, prev: all.slice(8, 40), body: all.slice(HEAD), all };
}
type Kind = 'sign' | 'draw' | 'commit' | 'keys' | 'mix' | 'throw' | 'prove' | 'agree' | 'hands' | 'sure' | 'talon' | 'lay' | 'move' | 'drop' | 'close';
interface Plan { kind: Kind; seats: number[] }
interface Log { ch: number; deal: number; head: Bytes; /** The heads of the steps gone by. */ heads: Bytes[]; step: number; /** How many steps this device had checked and taken in before a restart. */ sure: number; got: Map<number, Raw>; past: Map<number, Raw>[]; ahead: Map<string, Raw>; ran: boolean; again: boolean; done: boolean }
interface Mix { deal: number; key: H.KeyPart; salt: Bytes; nonce: Bytes; sec: H.ShuffleSecret; log: Log; commits: Bytes[]; pubs: Bytes[]; said: Bytes[]; nonces: Bytes[]; deck?: Bytes; id?: Bytes }
interface Play { deal: number; log: Log; game: Game; dealt: boolean; talon: number; agreed: boolean; laid: boolean; dropShown: boolean; closed: boolean; shares: Map<number, Bytes[]>; cardAt: Map<number, number>; open: Set<number>; moves: { seat: number; word: string }[]; drop?: { two: number[]; nonce: Bytes }; dropHash?: Bytes; tries: number[] }
interface Note { kind: number; seat: Seat; about: number; all: Bytes }
const LEAVE = 1, STOP = 2, GONE = 3, NOTE = 9;

const b64 = (b: Bytes) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const un64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const twoPlaces = (p: number[], nonce: Bytes, ctx: Bytes) => H.hash32('put away', ctx, Uint8Array.from(p), nonce);
class Cheat extends Error { constructor(public seat: Seat, what: string) { super(what); } }
class Stop extends Error { constructor(public why: Why) { super(why); } }

export interface TableInput { card: string; size: number; salt: Bytes; seats: SeatKey[]; me: Seat; keys: H.MatchKeys }
export interface TableHooks {
  send(m: Bytes): void;
  /** Is waited for before anything is sent. */
  save(state: unknown): Promise<void>;
  change(): void;
  mixing?: Work; playing?: Work;
}
export interface Have { l: [number, number, number, number][]; n: number }

export class PreferansTable {
  readonly id: Bytes;
  readonly me: Seat;
  readonly size: number;
  /** The deal being played; undefined while the first cards are mixed. */
  play?: Play;
  /** The deal before it, checked and written into the sheet by all three. */
  last?: Game;
  end?: End;
  dealer: Seat = 0;
  sheet: Sheet = emptySheet();
  /** This player wants the next deal. */
  ready = true;
  private start: Log;
  private draw = { n: H.random(32), commits: [] as Bytes[] };
  private mixes = new Map<number, Mix>();
  private before: Bytes = new Uint8Array(32);
  private no = 0;
  private old: Raw[] = [];
  private early: Raw[] = [];
  private notes = new Map<string, Note>();
  private pending?: { step: number; word: string };
  private saving: Promise<void> = Promise.resolve();
  private queued?: Promise<void>;
  /** After a restart nothing new is said before both others have told what they have: an old copy must not speak twice. */
  private quiet = new Set<number>();
  private restoring = false;
  private closed = false;
  /** Why it ended, in words for a developer. */
  reason = '';

  constructor(private q: TableInput, private on: TableHooks) {
    if (q.seats.length !== 3 || !SIZES.includes(q.size)) throw new H.Bad('table');
    this.me = q.me; this.size = q.size;
    this.id = H.hash32('match', RULES, q.card, q.size, q.salt, ...q.seats.flatMap((s, i) => [i, s.user, s.device, s.pub]));
    this.start = this.log(START, 0, H.hash32('log', this.id, 'start'));
  }
  /** Begins, or goes on after `restore`. */
  go() { if (this.play?.dealt) this.newMix(this.play.deal + 1); this.pumpAll(); }
  close() { this.closed = true; }

  private log(ch: number, deal: number, head: Bytes): Log { return { ch, deal, head, heads: [], step: 0, sure: 0, got: new Map(), past: [], ahead: new Map(), ran: false, again: false, done: false }; }
  private logs(): Log[] { return [this.start, ...(this.play ? [this.play.log] : []), ...[...this.mixes.values()].map((m) => m.log)]; }
  private pumpAll() { for (const l of this.logs()) void this.pump(l); }
  private change() { if (!this.restoring) this.on.change(); }

  // ---- what is owed ----
  private plan(l: Log): Plan | null {
    if (l.ch === START) return l.step === 0 ? { kind: 'sign', seats: ALL } : l.step === 1 ? { kind: 'draw', seats: ALL } : null;
    if (l.ch === MIX) return l.step === 0 ? { kind: 'commit', seats: ALL } : l.step === 1 ? { kind: 'keys', seats: ALL } : l.step < 5 ? { kind: 'mix', seats: [l.step - 2] } : l.step === 5 ? { kind: 'throw', seats: ALL } : l.step === 6 ? { kind: 'prove', seats: ALL } : null;
    const p = this.play!, d = p.game.deal;
    if (l.step === 0) return { kind: 'agree', seats: ALL };
    if (l.step === 1) return { kind: 'hands', seats: ALL };
    if (this.talonDue(p) > p.talon) return { kind: p.agreed ? 'talon' : 'sure', seats: ALL };
    if (d.phase === 'done') return d.declarer !== undefined && d.tricks.length && !p.dropShown ? { kind: 'drop', seats: [d.declarer] } : p.closed ? null : { kind: 'close', seats: ALL };
    if (d.contract !== undefined && shown(d) && !p.laid) return { kind: 'lay', seats: ALL.filter((s) => s !== d.declarer) };
    return { kind: 'move', seats: [hand(d, d.turn)] };
  }
  /** How many cards of the talon must lie open now. In an all-pass its cards lead the first two tricks, and each opens when its trick begins. */
  private talonDue(p: Play): number {
    const d = p.game.deal;
    if (d.phase === 'bid') return 0;
    return d.contract === undefined && d.phase === 'play' ? Math.min(2, d.tricks.filter((t) => t.winner !== undefined).length + 1) : 2;
  }

  // ---- the machine ----
  private async pump(l: Log): Promise<void> {
    if (l.ran) { l.again = true; return; }
    l.ran = true;
    try {
      do {
        l.again = false;
        while (!this.end && !this.closed) {
          const plan = this.plan(l);
          if (!plan) { if (!l.done) { l.done = true; await this.finished(l); } break; }
          if (plan.seats.includes(this.me) && !l.got.has(this.me) && !this.quiet.size) {
            const body = await this.make(l, plan.kind);
            if (this.end || this.closed) return;
            if (body) await this.emit(l, body);
          }
          for (const s of plan.seats) { const k = `${l.step}:${s}`, r = l.ahead.get(k); if (r) { l.ahead.delete(k); this.place(l, r); } }
          if (!plan.seats.every((s) => l.got.has(s))) break;
          const got = l.got;
          await this.apply(l, plan.kind, (s) => got.get(s)!.body);
          if (this.closed) return;
          l.heads.push(l.head);
          l.head = H.hash32('step', l.head, l.step, ...plan.seats.map((s) => got.get(s)!.body));
          l.past.push(got); l.got = new Map(); l.step++;
          for (const k of l.ahead.keys()) if (Number(k.split(':')[0]) < l.step) l.ahead.delete(k);
          this.pending = l.ch === PLAY ? undefined : this.pending;
          this.change();
          if (!this.restoring) void this.save();
        }
        // A finished log is never looked at again: the deal it belongs to is gone by now.
      } while (l.again && !l.done && !this.end && !this.closed);
    } catch (e) { this.fail(e); } finally { l.ran = false; this.change(); }
  }
  private fail(e: unknown) {
    if (this.end || this.closed) return;
    this.reason = e instanceof Error ? e.message : String(e);
    if (e instanceof Cheat) this.over({ why: 'cheat', seat: e.seat }); else this.over({ why: e instanceof Stop ? e.why : 'broken' });
    void this.note(STOP, 0);
  }
  private over(end: End) { if (this.end) return; this.end = end; this.mixes.clear(); void this.save(); this.on.change(); }
  private signWhat(ch: number, deal: number, step: number, seat: number, prev: Bytes, body: Bytes) { return H.digest('message', this.id, ch, deal, step, seat, prev, body); }
  private async emit(l: Log, body: Bytes) {
    const h = new Uint8Array(8), v = new DataView(h.buffer); h[0] = l.ch; v.setUint32(1, l.deal); v.setUint16(5, l.step); h[7] = this.me;
    const all = H.cat(h, l.head, H.signed(this.q.keys, this.signWhat(l.ch, l.deal, l.step, this.me, l.head, body)), body);
    l.got.set(this.me, read(all)!);
    // Kept first, sent after: what was said once is never made again.
    await this.save();
    if (!this.closed) this.on.send(all);
  }
  private find(ch: number, deal: number): Log | undefined { return ch === START ? this.start : ch === MIX ? this.mixes.get(deal)?.log : this.play?.deal === deal ? this.play.log : undefined; }
  /** A message from the network; who carried it does not matter, only who signed it. */
  take(all: Bytes): void {
    if (this.closed) return;
    if (all[0] === NOTE) { this.takeNote(all); return; }
    const r = read(all);
    if (!r || this.end || !H.signatureOk(this.q.seats[r.seat].pub, this.signWhat(r.ch, r.deal, r.step, r.seat, r.prev, r.body), all.slice(40, 104))) return;
    const l = this.find(r.ch, r.deal);
    try {
      if (!l) {
        // For a deal that has not begun here yet.
        if (r.deal > this.no && r.deal <= this.no + 2 && r.step < 2 && this.early.length < EARLY && !this.early.some((e) => H.same(e.all, all))) this.early.push(r);
        return;
      }
      if (this.place(l, r)) void this.pump(l);
    } catch (e) { this.fail(e); }
  }
  /** Puts a message where it belongs. True when it is new. */
  private place(l: Log, r: Raw): boolean {
    const known = r.step < l.step ? l.past[r.step]?.get(r.seat) : r.step === l.step ? l.got.get(r.seat) : l.ahead.get(`${r.step}:${r.seat}`);
    if (known) { if (!H.same(known.body, r.body) || !H.same(known.prev, r.prev)) { if (r.seat === this.me) throw new Stop('copy'); throw new Cheat(r.seat, 'two messages for one step'); } return false; }
    // Something this device has said and does not remember: it goes on from an old copy.
    if (r.seat === this.me) throw new Stop('copy');
    // After another story than the one told here it may be honest: somebody told two, and it cannot be said who.
    if (r.step < l.step) { if (!H.same(r.prev, l.heads[r.step])) throw new Stop('broken'); throw new Cheat(r.seat, 'spoke out of turn'); }
    if (r.step > l.step) { if (r.step > l.step + AHEAD) return false; l.ahead.set(`${r.step}:${r.seat}`, r); return false; }
    if (!H.same(r.prev, l.head)) throw new Stop('broken');
    // While the step before is still being worked on, the plan is not known yet.
    const plan = this.plan(l);
    if (!plan) return false;
    if (!plan.seats.includes(r.seat)) throw new Cheat(r.seat, 'spoke out of turn');
    l.got.set(r.seat, r);
    return true;
  }

  // ---- what this device says ----
  private dealCtx(deal: number) { return H.hash32('deal', this.id, deal); }
  private keyCtx(deal: number, seat: number) { return H.hash32('seat', this.dealCtx(deal), seat); }
  private boxCtx(deal: number, from: number, to: number) { return H.hash32('box', this.dealCtx(deal), 1, from, to); }
  private mixCommit(deal: number, seat: number, pub: Bytes, proof: Bytes, salt: Bytes) { return H.hash32('key commit', this.keyCtx(deal, seat), pub, proof, salt); }
  private async make(l: Log, kind: Kind): Promise<Bytes | undefined> {
    const none = new Uint8Array(0);
    if (kind === 'sign') return H.hash32('draw', this.id, this.me, this.draw.n);
    if (kind === 'draw') return this.draw.n;
    if (l.ch === MIX) {
      const m = this.mixes.get(l.deal)!, k = m.key;
      if (kind === 'commit') return H.cat(this.mixCommit(m.deal, this.me, k.pub, k.proof, m.salt), H.hash32('throw', this.keyCtx(m.deal, this.me), m.nonce));
      if (kind === 'keys') return H.cat(k.pub, k.proof, m.salt);
      if (kind === 'mix') return this.mixing.shuffle(this.keyCtx(m.deal, this.me), this.input(m, this.me), m.pubs, m.sec);
      if (kind === 'throw') return m.nonce;
      const ctx = this.keyCtx(m.deal, this.me);
      return H.answer(m.sec, H.challenge(ctx, deckFrom(this.input(m, this.me)), m.said[this.me], m.commits, m.nonces));
    }
    const p = this.play!, m = this.mixes.get(p.deal)!;
    const mine = (places: number[]) => this.playing.shares(this.dealCtx(p.deal), m.key, m.id!, m.deck!, places);
    switch (kind) {
      case 'agree': return this.ready ? none : undefined;
      case 'sure': case 'close': return none;
      case 'hands': {
        const out: Bytes[] = [];
        for (const s of ALL) if (s !== this.me) out.push(await H.sealTo(this.q.keys, this.q.seats[s].pub, this.boxCtx(p.deal, this.me, s), H.cat(...await mine(this.places(s)))));
        return H.cat(...out);
      }
      case 'talon': { const from = p.talon, n = this.talonDue(p) - from; return H.cat(...await mine(Array.from({ length: n }, (_, i) => TALON + from + i))); }
      case 'lay': { const out: Bytes[] = []; for (const at of this.left(p, this.me)) out.push(await this.three(p, at)); return H.cat(...out); }
      case 'drop': return H.cat(Uint8Array.from(p.drop!.two), p.drop!.nonce);
      case 'move': {
        const w = this.pending?.step === l.step ? this.pending.word : undefined; if (!w) return undefined;
        const c = w.charCodeAt(0), n = Number(w.slice(1));
        if (w[0] === 'b') return Uint8Array.of(c, n + 1);
        if (w[0] === 'w') return Uint8Array.of(c, w.charCodeAt(1));
        if (w[0] === 'd') {
          const two = w.slice(1).split('.').map((x) => this.placeOf(p, Number(x))).sort((a, b) => a - b);
          p.drop = { two, nonce: H.random(32) };
          return H.cat(Uint8Array.of(c), twoPlaces(two, p.drop.nonce, this.dealCtx(p.deal)));
        }
        if (w[0] === 'c') { const at = this.placeOf(p, n); return p.open.has(at) ? Uint8Array.of(c, at) : H.cat(Uint8Array.of(c, at), await this.three(p, at)); }
        return Uint8Array.of(c, n);
      }
    }
    return undefined;
  }
  private get mixing() { return this.on.mixing ?? plainWork; }
  private get playing() { return this.on.playing ?? plainWork; }
  private input(m: Mix, seat: number): Bytes | null { return seat ? m.said[seat - 1].slice(0, H.DECK_BYTES) : null; }
  private places(s: number) { return Array.from({ length: HAND }, (_, i) => s * HAND + i); }
  private placeOf(p: Play, card: number): number { for (const [at, c] of p.cardAt) if (c === card) return at; throw new Error('no such card here'); }
  /** The places of a defender's hand that nobody has seen yet, in order. */
  private left(p: Play, s: number) { return this.places(s).filter((at) => !p.open.has(at)); }
  /** All three shares of a card of this player, in the order of the seats. */
  private async three(p: Play, at: number): Promise<Bytes> {
    const m = this.mixes.get(p.deal)!, [own] = await this.playing.shares(this.dealCtx(p.deal), m.key, m.id!, m.deck!, [at]), theirs = p.shares.get(at)!;
    return H.cat(...ALL.map((s) => (s === this.me ? own : theirs[s])));
  }

  // ---- what a full step means ----
  private async apply(l: Log, kind: Kind, of: (s: number) => Bytes): Promise<void> {
    // A kept step was checked only if it had been taken in: a full step is stored first and checked after.
    const check = !this.restoring || l.step >= l.sure, size = (s: number, n: number) => { if (of(s).length !== n) throw new Cheat(s as Seat, `length of ${kind}`); };
    if (kind === 'sign') { for (const s of ALL) size(s, 32); this.draw.commits = ALL.map((s) => of(s)); return; }
    if (kind === 'draw') {
      for (const s of ALL) { size(s, 32); if (!H.same(this.draw.commits[s], H.hash32('draw', this.id, s, of(s)))) throw new Cheat(s as Seat, 'draw'); }
      this.dealer = (H.digest('dealer', this.id, ...ALL.map((s) => of(s))).reduce((n, b) => (n * 256 + b) % 3, 0)) as Seat;
      return;
    }
    if (l.ch === MIX) return this.applyMix(this.mixes.get(l.deal)!, kind, of, size, check);
    const p = this.play!, m = this.mixes.get(p.deal)!, d = p.game.deal, ctx = this.dealCtx(p.deal), S = H.SHARE_BYTES;
    const good = async (list: { seat: number; at: number; share: Bytes }[]) => !check || this.playing.checkShares(ctx, m.id!, m.deck!, list.map((x) => ({ pub: m.pubs[x.seat], at: x.at, share: x.share })));
    const parts = (b: Bytes) => Array.from({ length: b.length / S }, (_, i) => b.slice(i * S, i * S + S));
    const deck = () => deckFrom(m.deck!);
    switch (kind) {
      case 'agree': case 'sure': case 'close':
        for (const s of ALL) size(s, 0);
        if (kind === 'sure') p.agreed = true;
        if (kind === 'close') p.closed = true;
        return;
      case 'hands': {
        const box = HAND * S + 28;
        for (const s of ALL) size(s, 2 * box);
        const got = new Map<number, Bytes[]>();
        for (const s of ALL) if (s !== this.me) {
          const n = ALL.filter((x) => x !== s).indexOf(this.me);
          // Only this device can see what is wrong in here, so it names nobody: either side could be lying.
          let list: Bytes[]; try { list = parts(await H.unseal(this.q.keys, this.q.seats[s].pub, this.boxCtx(p.deal, s, this.me), of(s).slice(n * box, n * box + box))); } catch { throw new Stop('broken'); }
          if (list.length !== HAND || !await good(this.places(this.me).map((at, i) => ({ seat: s, at, share: list[i] })))) throw new Stop('broken');
          this.places(this.me).forEach((at, i) => { const a = got.get(at) ?? []; a[s] = list[i]; got.set(at, a); });
        }
        const own = await this.playing.shares(ctx, m.key, m.id!, m.deck!, this.places(this.me)), cards = deck();
        this.places(this.me).forEach((at, i) => { const a = got.get(at)!; p.cardAt.set(at, H.openCard(cards[at], ALL.map((s) => (s === this.me ? own[i] : a[s])))); });
        p.shares = got;
        p.game.deal = dealOf(ALL.map((s) => this.places(s).map((at) => p.cardAt.get(at) ?? HIDDEN + at)), [HIDDEN + TALON, HIDDEN + TALON + 1], this.dealer);
        p.dealt = true;
        // The cards of the next deal are mixed while this one is played.
        this.newMix(p.deal + 1);
        return;
      }
      case 'talon': {
        const from = p.talon, n = this.talonDue(p) - from, cards = deck();
        for (const s of ALL) { size(s, n * S); if (s !== this.me && !await good(parts(of(s)).map((share, i) => ({ seat: s, at: TALON + from + i, share })))) throw new Cheat(s as Seat, 'share of the talon'); }
        for (let i = 0; i < n; i++) this.reveal(p, TALON + from + i, H.openCard(cards[TALON + from + i], ALL.map((s) => parts(of(s))[i])));
        p.talon += n; p.agreed = false;
        return;
      }
      case 'lay': {
        const cards = deck();
        for (const s of ALL) if (s !== d.declarer) {
          const at = this.left(p, s); size(s, at.length * 3 * S);
          const list = parts(of(s));
          if (s !== this.me && !await good(list.map((share, i) => ({ seat: i % 3, at: at[Math.floor(i / 3)], share })))) throw new Cheat(s as Seat, 'share of a hand');
          at.forEach((a, i) => this.reveal(p, a, H.openCard(cards[a], list.slice(i * 3, i * 3 + 3))));
        }
        p.laid = true;
        return;
      }
      case 'drop': {
        const s = d.declarer!, b = of(s); size(s, 34);
        const two = [b[0], b[1]], own = [...this.places(s), TALON, TALON + 1], played = new Set(p.tries);
        if (two[0] >= two[1] || !two.every((x) => own.includes(x) && !played.has(x)) || !H.same(p.dropHash!, twoPlaces(two, b.slice(2), ctx))) throw new Cheat(s, 'cards put away');
        this.replay(p, two);
        p.dropShown = true;
        return;
      }
      case 'move': return this.applyMove(p, hand(d, d.turn), of(hand(d, d.turn)), good, deck);
    }
  }
  private async applyMix(m: Mix, kind: Kind, of: (s: number) => Bytes, size: (s: number, n: number) => void, check: boolean): Promise<void> {
    if (kind === 'commit') { for (const s of ALL) size(s, 64); m.commits = ALL.map((s) => of(s)); return; }
    if (kind === 'keys') {
      for (const s of ALL) {
        size(s, 128);
        const b = of(s), pub = b.slice(0, 32), proof = b.slice(32, 96);
        if (!H.same(m.commits[s].slice(0, 32), this.mixCommit(m.deal, s, pub, proof, b.slice(96)))) throw new Cheat(s as Seat, 'key commit');
        if (check && !fine(() => H.checkKey(this.keyCtx(m.deal, s), pub, proof))) throw new Cheat(s as Seat, 'key proof');
      }
      m.pubs = ALL.map((s) => of(s).slice(0, 32));
      return;
    }
    if (kind === 'mix') { const s = m.log.step - 2; size(s, H.SHUFFLE_BYTES); if (check && !fine(() => H.deckOfShuffle(of(s)))) throw new Cheat(s as Seat, 'deck'); m.said[s] = of(s); return; }
    if (kind === 'throw') {
      for (const s of ALL) { size(s, 32); if (!H.same(m.commits[s].slice(32), H.hash32('throw', this.keyCtx(m.deal, s), of(s)))) throw new Cheat(s as Seat, 'nonce'); }
      m.nonces = ALL.map((s) => of(s));
      return;
    }
    if (check) for (const s of ALL) if (s !== this.me && !await this.mixing.checkShuffle(this.keyCtx(m.deal, s), this.input(m, s), m.pubs, m.said[s], m.commits, m.nonces, of(s))) throw new Cheat(s as Seat, 'shuffle proof');
    m.deck = this.input(m, 3)!; m.id = H.hash32('final deck', this.dealCtx(m.deal), m.deck);
  }
  private async applyMove(p: Play, s: Seat, b: Bytes, good: (l: { seat: number; at: number; share: Bytes }[]) => Promise<boolean>, deck: () => H.Deck): Promise<void> {
    const d = p.game.deal, k = String.fromCharCode(b[0] ?? 0), S = H.SHARE_BYTES, no = (what: string): never => { throw new Cheat(s, what); };
    let word = '';
    if (k === 'd') {
      if (b.length !== 33 || d.phase !== 'drop') no('move');
      p.dropHash = b.slice(1);
      word = s === this.me ? `d${p.drop!.two.map((x) => p.cardAt.get(x)).join('.')}` : 'd?';
    } else if (k === 'c') {
      const at = b[1], open = p.open.has(at);
      if (d.phase !== 'play' || b.length !== (open ? 2 : 2 + 3 * S) || p.tries.includes(at) || at > TALON + 1) no('move');
      let card = p.cardAt.get(at);
      if (!open) {
        const list = ALL.map((x) => b.slice(2 + x * S, 2 + x * S + S));
        if (!d.hands[d.turn].includes(card ?? HIDDEN + at)) no('not a card of this hand');
        if (s !== this.me && !await good(list.map((share, seat) => ({ seat, at, share })))) no('share of a card');
        card = H.openCard(deck()[at], list);
        this.reveal(p, at, card);
      }
      p.tries.push(at); word = `c${card}`;
    } else {
      if (b.length !== 2) no('move');
      word = k === 'b' ? `b${b[1] - 1}` : k === 'w' ? `w${String.fromCharCode(b[1])}` : k === 'g' || k === 'o' ? `${k}${b[1]}` : '';
    }
    if (!word || !act(p.game, word)) no(`against the rules: ${word}`);
    p.moves.push({ seat: s, word });
    // An all-pass has no cards put away to wait for: everything is known now.
    if (d.phase === 'done' && d.contract === undefined) this.replay(p);
  }
  private reveal(p: Play, at: number, card: number) {
    for (const [a, c] of p.cardAt) if (c === card && a !== at) throw new Stop('broken');
    p.cardAt.set(at, card); p.open.add(at);
    const d = p.game.deal, put = (h: number[]) => h.map((c) => (c === HIDDEN + at ? card : c));
    d.hands = d.hands.map(put); d.talon = put(d.talon);
  }
  /** At the end of a deal in which cards were played all of them are known: it is played again, with every hand open, and nothing may be against the rules. */
  private replay(p: Play, two?: number[]) {
    const all = new Map(p.cardAt), seen = new Set(all.values()), rest = Array.from({ length: H.CARDS }, (_, c) => c).filter((c) => !seen.has(c));
    // Only the cards put away can still be unknown here, and it does not matter which of them lay where.
    for (const at of two ?? []) if (!all.has(at)) all.set(at, rest.pop()!);
    const g: Game = { ...p.game, sheet: structuredClone(p.game.base), acts: [], over: false, deal: dealOf(ALL.map((s) => this.places(s).map((at) => all.get(at)!)), [all.get(TALON)!, all.get(TALON + 1)!], p.game.deal.dealer) };
    if (all.size !== H.CARDS) throw new Stop('broken');
    for (const { seat, word } of p.moves) if (!act(g, word[0] === 'd' ? `d${two!.map((at) => all.get(at)).join('.')}` : word)) throw new Cheat(seat as Seat, `against the rules: ${word}`);
    if (g.deal.phase !== 'done') throw new Stop('broken');
    p.game = g;
  }

  // ---- from one log to the next ----
  private newMix(deal: number) {
    if (this.mixes.has(deal) || this.restoring) return;
    this.addMix({ deal, key: H.makeKey(this.keyCtx(deal, this.me)), salt: H.random(32), nonce: H.random(32), sec: H.newShuffle() });
  }
  private addMix(s: Pick<Mix, 'deal' | 'key' | 'salt' | 'nonce' | 'sec'>) {
    const m: Mix = { ...s, log: this.log(MIX, s.deal, H.hash32('log', this.id, 'mix', s.deal)), commits: [], pubs: [], said: [], nonces: [] };
    this.mixes.set(s.deal, m); if (!this.restoring) { this.feed(m.log); void this.pump(m.log); }
  }
  private feed(l: Log) {
    const mine = this.early.filter((r) => r.ch === l.ch && r.deal === l.deal); this.early = this.early.filter((r) => !mine.includes(r));
    for (const r of mine) this.place(l, r);
  }
  private async finished(l: Log) {
    if (this.restoring) return;
    if (l.ch === START) { if (!this.no && !this.play) { this.before = l.head; this.newMix(1); } return; }
    if (l.ch === MIX) { this.tryPlay(); return; }
    const p = this.play!;
    this.sheet = p.game.sheet; this.last = p.game; this.ready = false;
    this.before = l.head; this.no = p.deal; this.dealer = next(p.game.deal.dealer);
    this.old = l.past.flatMap((s) => [...s.values()]);
    // The secrets of a deal end with it.
    this.mixes.delete(p.deal); this.play = undefined;
    if (p.game.over) { this.over({ why: 'over' }); return; }
    this.tryPlay(); this.change(); await this.save();
  }
  private tryPlay() {
    const deal = this.no + 1, m = this.mixes.get(deal);
    if (this.play || !m?.id || !m.log.done) return;
    this.play = this.newPlay(deal, m); this.feed(this.play.log); void this.pump(this.play.log);
  }
  private newPlay(deal: number, m: Mix): Play {
    const head = H.hash32('log', this.id, 'play', deal, this.before, m.log.head, m.id!), places = ALL.map((s) => this.places(s).map((at) => HIDDEN + at));
    return { deal, log: this.log(PLAY, deal, head), game: { size: this.size, base: structuredClone(this.sheet), sheet: structuredClone(this.sheet), no: deal, deal: dealOf(places, [HIDDEN + TALON, HIDDEN + TALON + 1], this.dealer), acts: [], over: false }, dealt: false, talon: 0, agreed: false, laid: false, dropShown: false, closed: false, shares: new Map(), cardAt: new Map(), open: new Set(), moves: [], tries: [] };
  }

  // ---- for the player ----
  /** The deal on the table: the one being played, or the last one until this player asks for the next. */
  view(): Game | undefined { return this.play?.dealt ? this.play.game : this.last; }
  /** Whether the deal in view has been checked and signed by all three. */
  settled(): boolean { return !this.play?.dealt && !!this.last; }
  /** Who has already asked for the next deal. */
  readySeats(): number[] { return this.play && !this.play.dealt ? [...this.play.log.got.keys(), ...(this.play.log.step ? ALL : [])] : []; }
  /** Whether all three have signed who sits here. */
  begun(): boolean { return this.start.step > 0; }
  /** Whom the table waits for: a move, or something their device has to do. */
  waiting(): number[] { const l = this.play?.log ?? this.logs().find((x) => !x.done), p = l && this.plan(l); return l && p ? p.seats.filter((s) => !l.got.has(s)) : []; }
  /** Whether this player has to decide something. */
  mine(): boolean { const p = this.play; if (!p || this.end || this.pending) return false; const q = this.plan(p.log); return q?.kind === 'move' && q.seats[0] === this.me && !p.log.got.has(this.me) && !p.log.ran; }
  /** Cards still being mixed: how far, out of 7 steps. */
  mixed(): number { const m = this.mixes.get(this.no + 1); return m ? m.log.step : 0; }
  next() { if (this.ready) return; this.ready = true; if (this.play) void this.pump(this.play.log); this.change(); }
  /** A move in the words of the rules, with cards. False when it is not allowed now. */
  say(word: string): boolean {
    const p = this.play; if (!p || !this.mine()) return false;
    const g = structuredClone(p.game);
    if (/^d\?/.test(word) || !act(g, word)) return false;
    this.pending = { step: p.log.step, word };
    void this.pump(p.log);
    return true;
  }

  // ---- leaving and catching up ----
  private noteWhat(kind: number, seat: number, about: number) { return H.digest('note', this.id, kind, seat, about); }
  private async note(kind: number, about: number) {
    const all = H.cat(Uint8Array.of(NOTE, kind, this.me, about), H.signed(this.q.keys, this.noteWhat(kind, this.me, about)));
    this.notes.set(`${kind}:${this.me}`, { kind, seat: this.me, about, all });
    await this.save(); if (!this.closed) this.on.send(all);
  }
  private takeNote(all: Bytes) {
    if (all.length !== 68) return;
    const [, kind, seat, about] = all;
    if (kind < LEAVE || kind > GONE || seat > 2 || about > 2 || this.notes.has(`${kind}:${seat}`) || !H.signatureOk(this.q.seats[seat].pub, this.noteWhat(kind, seat, about), all.slice(4))) return;
    this.notes.set(`${kind}:${seat}`, { kind, seat: seat as Seat, about, all });
    if (this.end) return;
    if (kind === LEAVE) this.over({ why: 'left', seat: seat as Seat }); else if (kind === STOP) this.over({ why: 'stopped' }); else this.checkGone();
    this.on.change();
  }
  private checkGone() {
    for (const s of ALL) if (ALL.every((o) => o === s || this.notes.get(`${GONE}:${o}`)?.about === s)) this.over({ why: 'gone', seat: s as Seat });
  }
  /** This player gives the match up. */
  async leave() { if (this.end) return; this.over({ why: 'left', seat: this.me }); await this.note(LEAVE, 0); }
  /** This player wants to end the match because `seat` stays away; it ends when the other one who is here wants it too. */
  async without(seat: Seat) { if (this.end || seat === this.me) return; await this.note(GONE, seat); this.checkGone(); this.change(); }
  /** Who wants to end the match without `seat`. */
  wants(seat: Seat): number[] { return ALL.filter((o) => this.notes.get(`${GONE}:${o}`)?.about === seat); }
  /** Somebody left the chat or lost their device: nobody can go on. */
  drop(seat: Seat) { this.over({ why: 'gone', seat }); }

  /** What this device has; the others send what is missing. */
  have(): Have { return { l: this.logs().map((l) => [l.ch, l.deal, l.step, [...l.got.keys()].reduce((n, s) => n | (1 << s), 0)]), n: this.notes.size }; }
  /** Somebody told what they have: sends what they miss. */
  heard(seat: Seat, h: Have, send: (m: Bytes) => void) {
    if (this.restoring) return;
    const was = this.quiet.size;
    for (const n of this.notes.values()) if (h.n < this.notes.size) send(n.all);
    for (const [ch, deal, step, mask] of h.l) {
      const l = this.find(ch, deal), all = l ? [...l.past.slice(step, step + 3).flatMap((g) => [...g.values()]), ...l.got.values()] : ch === PLAY ? this.old.filter((r) => r.deal === deal) : [];
      for (const r of all) if (r.step >= step && r.step < step + 3 && !(r.step === step && mask & (1 << r.seat))) send(r.all);
    }
    // They hold a word of this device that it does not remember: it goes on from an old copy and must not speak again.
    if (seat !== this.me && !this.end) for (const [ch, deal, step, mask] of h.l) {
      const l = this.find(ch, deal);
      if (l && !l.ran && !l.got.has(this.me) && (step === l.step ? mask & (1 << this.me) : step > l.step && this.plan(l)?.seats.includes(this.me))) { this.fail(new Stop('copy')); return; }
    }
    if (seat !== this.me && this.quiet.delete(seat) && was && !this.quiet.size) setTimeout(() => this.pumpAll(), 1500);
  }

  // ---- kept on the device ----
  private save(): Promise<void> {
    if (this.closed) return Promise.resolve();
    // One that has not begun yet will write what is true when it begins, so it serves everybody who asks until then.
    this.queued ??= this.saving.catch(() => {}).then(() => { this.queued = undefined; return this.on.save(this.state()); });
    return (this.saving = this.queued);
  }
  state(): unknown {
    const raws = (l: Log) => [...l.past.flatMap((g) => [...g.values()]), ...l.got.values()].map((r) => b64(r.all)), p = this.play, over = !!this.end;
    return {
      v: 1, draw: b64(this.draw.n), start: raws(this.start), sure: this.start.step, before: b64(this.before), no: this.no, dealer: this.dealer, sheet: this.sheet, ready: this.ready, end: this.end, reason: this.reason, last: this.last,
      old: this.old.map((r) => b64(r.all)), notes: [...this.notes.values()].map((n) => b64(n.all)),
      mixes: over ? [] : [...this.mixes.values()].map((m) => ({ deal: m.deal, x: m.key.x.toString(16), pub: b64(m.key.pub), proof: b64(m.key.proof), salt: b64(m.salt), nonce: b64(m.nonce), seed: b64(m.sec.seed), rounds: m.sec.rounds.map(b64), raws: raws(m.log), sure: m.log.step })),
      play: over || !p ? undefined : { raws: raws(p.log), sure: p.log.step, drop: p.drop && { two: p.drop.two, nonce: b64(p.drop.nonce) } },
    };
  }
  /** Takes up a match again from what `save` was given. It speaks only when both others have said what they have. */
  async restore(x: unknown): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const k = x as any; if (k?.v !== 1) throw new H.Bad('kept match');
    this.restoring = true;
    for (const s of ALL) if (s !== this.me) this.quiet.add(s);
    try {
      const put = async (l: Log, list: string[], sure: unknown) => {
        l.sure = typeof sure === 'number' ? sure : 0;
        for (const s of list) { const r = read(un64(s))!; if (r.step === l.step) l.got.set(r.seat, r); await this.pump(l); } };
      this.draw.n = un64(k.draw); await put(this.start, k.start, k.sure);
      this.before = un64(k.before); this.no = k.no; this.dealer = k.dealer; this.sheet = k.sheet; this.ready = k.ready; this.last = k.last; this.reason = k.reason;
      this.old = k.old.map((s: string) => read(un64(s))!);
      for (const n of k.notes) { const all = un64(n); this.notes.set(`${all[1]}:${all[2]}`, { kind: all[1], seat: all[2] as Seat, about: all[3], all }); }
      this.end = k.end;
      if (this.end) return;
      for (const m of k.mixes) { this.addMix({ deal: m.deal, key: { x: BigInt(`0x${m.x}`), pub: un64(m.pub), proof: un64(m.proof) }, salt: un64(m.salt), nonce: un64(m.nonce), sec: { seed: un64(m.seed), rounds: m.rounds.map(un64) } }); await put(this.mixes.get(m.deal)!.log, m.raws, m.sure); }
      const m = this.mixes.get(this.no + 1);
      if (k.play && m?.id) {
        this.play = this.newPlay(this.no + 1, m);
        if (k.play.drop) this.play.drop = { two: k.play.drop.two, nonce: un64(k.play.drop.nonce) };
        await put(this.play.log, k.play.raws, k.play.sure);
      }
    } finally { this.restoring = false; for (const l of this.logs()) l.done = false; }
  }
}

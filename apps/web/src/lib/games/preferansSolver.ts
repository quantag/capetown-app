// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How many tricks one player of three takes when all cards are known and everybody plays their best: `hero` for or
 * against taking tricks, the other two together against that. Used by the computer players on deals they imagine
 * (preferansAi.ts), never on the real cards.
 *
 * A search over whole tricks with bounds kept in a table. Positions are the same when the cards that are left have
 * the same owners in the same order, whatever their ranks are, which makes the table several times smaller.
 */
const NT = 4;
/** PEXT[mask << 8 | bits]: the bits that lie on the mask, moved together. */
const PEXT = new Uint8Array(65536);
const COUNT = new Uint8Array(256), TRI = new Int32Array(256), POW3 = new Int32Array(9);
for (let i = 0, p = 1; i < 9; i++, p *= 3) POW3[i] = p;
for (let m = 0; m < 256; m++) {
  for (let i = 0; i < 8; i++) if (m >> i & 1) { COUNT[m]++; TRI[m] += POW3[i]; }
  for (let b = 0; b < 256; b++) { let out = 0, k = 0; for (let i = 0; i < 8; i++) if (m >> i & 1) { if (b >> i & 1) out |= 1 << k; k++; } PEXT[m << 8 | b] = out; }
}
const BITS = 17, SIZE = 1 << BITS;

export class Solver {
  private k0 = new Int32Array(SIZE);
  private k1 = new Int32Array(SIZE);
  /** Low bound in the lower half byte, high bound in the upper one; -1 for an empty place. */
  private val = new Int16Array(SIZE).fill(-1);
  private h = new Int32Array(3);
  private moves = Array.from({ length: 30 }, () => new Int32Array(10));
  nodes = 0;
  /**
   * A solver answers one kind of question (trump, hero, talon) for any number of deals; its table serves them all.
   * `led`: the suits the talon leads in an all-pass, by the number of cards each player still holds (10 and 9);
   * those tricks are led by `first`, and so is the one after them.
   */
  constructor(private trump: number, private hero: number, private wants: boolean, private first = 0, private led: Record<number, number> = {}) {}
  /** The cards worth trying: of cards next to each other in one hand only one. */
  private card(p: number, led: number, seen: number, at: number): number {
    const own = this.h[p], out = this.moves[at];
    let from = own;
    if (led >= 0) {
      from = own & (255 << (led * 8));
      if (!from && this.trump !== NT) from = own & (255 << (this.trump * 8));
      if (!from) from = own;
    }
    const others = this.h[(p + 1) % 3] | this.h[(p + 2) % 3] | seen;
    let n = 0;
    for (let s = 0; s < 4; s++) {
      const mine = from >>> (s * 8) & 255; if (!mine) continue;
      const x = others >>> (s * 8) & 255;
      let run = false;
      for (let r = 7; r >= 0; r--) {
        if (mine >> r & 1) { if (!run) out[n++] = s * 8 + r; run = true; } else if (x >> r & 1) run = false;
      }
    }
    return n;
  }
  /** Tricks the hero still takes; `lead` leads next. */
  private trick(lead: number, alpha: number, beta: number, depth: number): number {
    const h = this.h, a = h[0], b = h[1], c = h[2];
    const left = COUNT[a & 255] + COUNT[a >>> 8 & 255] + COUNT[a >>> 16 & 255] + COUNT[a >>> 24];
    if (!left) return 0;
    if (alpha < 0) alpha = 0; if (beta > left) beta = left;
    if (alpha >= beta) return alpha;
    this.nodes++;
    let k0 = 0, k1 = 0;
    for (let s = 0; s < 4; s++) {
      const x = a >>> (s * 8) & 255, y = b >>> (s * 8) & 255, all = x | y | (c >>> (s * 8) & 255);
      const v = POW3[COUNT[all]] + TRI[PEXT[all << 8 | x]] + 2 * TRI[PEXT[all << 8 | y]];
      if (s < 2) k0 = k0 << 15 | v; else k1 = k1 << 15 | v;
    }
    k0 = k0 << 2 | lead;
    let i = Math.imul(k0 ^ Math.imul(k1, 0x9e3779b1), 0x85ebca6b); i = (i ^ i >>> 15) & (SIZE - 1);
    if (this.val[i] >= 0 && this.k0[i] === k0 && this.k1[i] === k1) {
      const lo = this.val[i] & 15, hi = this.val[i] >> 4;
      if (lo >= beta || lo === hi) return lo;
      if (hi <= alpha) return hi;
      if (lo > alpha) alpha = lo; if (hi < beta) beta = hi;
    }
    const forced = this.led[left], v = this.put(lead, 0, forced ?? -1, forced ?? -1, 0, -1, -1, alpha, beta, depth, left);
    let lo = 0, hi = left;
    if (this.val[i] >= 0 && this.k0[i] === k0 && this.k1[i] === k1) { lo = this.val[i] & 15; hi = this.val[i] >> 4; }
    if (v > alpha && v > lo) lo = v; if (v < beta && v < hi) hi = v;
    if (hi < lo) hi = lo;
    this.k0[i] = k0; this.k1[i] = k1; this.val[i] = lo | hi << 4;
    return v;
  }
  /** Player `p` plays card number `n` of a trick. `best`: the strongest card so far, `who` played it. */
  private put(p: number, n: number, led: number, suit: number, seen: number, best: number, who: number, alpha: number, beta: number, depth: number, left: number): number {
    const at = depth * 3 + n, cnt = this.card(p, led, seen, at), list = this.moves[at], trump = this.trump;
    const max = p === this.hero ? this.wants : !this.wants;
    let res = max ? -1 : 99;
    // Order: a leader starts high; the others with what takes the trick when they want it, else with their lowest.
    const wantsTrick = p === this.hero ? this.wants : (who === this.hero || who < 0) === this.wants;
    if (cnt > 1) this.order(list, cnt, led, best, wantsTrick, n);
    for (let k = 0; k < cnt; k++) {
      const c = list[k], s = c >> 3;
      const beats = best < 0 ? (n === 0 && led < 0) || s === suit || s === trump : s === best >> 3 ? c > best : s === trump;
      const nb = beats ? c : best, nw = beats ? p : who, ns = suit < 0 ? s : suit;
      this.h[p] &= ~(1 << c);
      let v: number;
      if (n < 2) v = this.put((p + 1) % 3, n + 1, led < 0 ? s : led, ns, seen | 1 << c, nb, nw, alpha, beta, depth, left);
      else {
        const got = nw === this.hero ? 1 : 0, lead = this.led[left] !== undefined ? this.first : nw;
        v = got + this.trick(lead, alpha - got, beta - got, depth + 1);
      }
      this.h[p] |= 1 << c;
      if (max) { if (v > res) res = v; if (res > alpha) alpha = res; } else { if (v < res) res = v; if (res < beta) beta = res; }
      if (alpha >= beta) break;
    }
    return res;
  }
  private order(list: Int32Array, n: number, led: number, best: number, wants: boolean, pos: number) {
    const trump = this.trump, key = (c: number) => {
      const s = c >> 3, r = c & 7;
      if (pos === 0 && led < 0) return wants ? r : -r;
      const beats = best < 0 ? s === led || s === trump : s === best >> 3 ? c > best : s === trump;
      if (wants) return beats ? 20 - r : -r - (s === trump ? 10 : 0);
      return beats ? -20 - r : r;
    };
    for (let i = 1; i < n; i++) { const c = list[i], k = key(c); let j = i - 1; while (j >= 0 && key(list[j]) < k) { list[j + 1] = list[j]; j--; } list[j + 1] = c; }
  }
  /** `hands`: bit masks of the cards; `trick`: the cards that already lie in the current trick, in order. */
  solve(hands: number[], turn: number, trick: number[] = [], suit = -1): number {
    for (let i = 0; i < 3; i++) this.h[i] = hands[i] | 0;
    const count = (x: number) => COUNT[x & 255] + COUNT[x >>> 8 & 255] + COUNT[x >>> 16 & 255] + COUNT[x >>> 24];
    const left = count(hands[turn]);
    if (!trick.length) return this.trick(turn, 0, left, 0);
    let best = -1, who = -1, seen = 0;
    trick.forEach((c, i) => {
      const p = (turn + 3 - trick.length + i) % 3, s = c >> 3;
      if (best < 0 ? s === suit || s === this.trump : s === best >> 3 ? c > best : s === this.trump) { best = c; who = p; }
      seen |= 1 << c;
    });
    return this.put(turn, trick.length, suit, suit, seen, best, who, 0, left, 0, left);
  }
}

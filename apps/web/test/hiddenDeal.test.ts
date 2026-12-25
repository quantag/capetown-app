// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import vector from './hiddenDeal.vector.json';
import * as H from '../src/lib/games/hiddenDeal';

const ctx = H.hash32('test', 'match', 1);
const rig = () => {
  const keys = [0, 1, 2].map((s) => H.makeKey(H.hash32('test', ctx, s))), X = H.warm(H.joinKeys(keys.map((k) => k.pub)));
  return { keys, X };
};
const commits = [0, 1, 2].map(() => H.random(32)), nonces = [0, 1, 2].map(() => H.random(32));
const flip = (b: Uint8Array, i: number) => { const c = b.slice(); c[i] ^= 1; return c; };

describe('hidden deal', () => {
  const { keys, X } = rig();
  let deck = H.openDeck();
  const said: Uint8Array[] = [], inputs: H.Deck[] = [], secs: H.ShuffleSecret[] = [];
  for (let s = 0; s < 3; s++) { inputs.push(deck); secs.push(H.newShuffle()); said.push(H.shuffle(ctx, deck, X, secs[s])); deck = H.deckOfShuffle(said[s]); }
  const id = H.hash32('deck', H.deckOut(deck));

  it('three shuffles are proven and all 32 cards open, once each', () => {
    for (let s = 0; s < 3; s++) { const bits = H.challenge(ctx, inputs[s], said[s], commits, nonces); H.checkShuffle(ctx, inputs[s], said[s], bits, H.answer(secs[s], bits), X); }
    const cards = deck.map((c, p) => { const sh = keys.map((k) => H.makeShare(ctx, k, id, p, c)); sh.forEach((x, i) => H.checkShare(ctx, keys[i].pub, id, p, c, x)); return H.openCard(c, sh); });
    expect([...cards].sort((a, b) => a - b)).toEqual(Array.from({ length: 32 }, (_, i) => i));
    expect(cards).not.toEqual(Array.from({ length: 32 }, (_, i) => i));
  });
  it('two shares do not open a card', () => {
    const sh = [0, 1].map((i) => H.makeShare(ctx, keys[i], id, 3, deck[3]));
    expect(() => H.openCard(deck[3], sh)).toThrow();
    const none = H.cat(H.random(0), new Uint8Array(32), new Uint8Array(64));
    expect(() => H.openCard(deck[3], [...sh, none])).toThrow();
  });
  it('a share fits only its own card, seat, deck and deal', () => {
    const s = H.makeShare(ctx, keys[0], id, 3, deck[3]), bad = (f: () => void) => expect(f).toThrow(H.Bad);
    H.checkShare(ctx, keys[0].pub, id, 3, deck[3], s);
    bad(() => H.checkShare(ctx, keys[1].pub, id, 3, deck[3], s));
    bad(() => H.checkShare(ctx, keys[0].pub, id, 4, deck[4], s));
    bad(() => H.checkShare(ctx, keys[0].pub, id, 4, deck[3], s));
    bad(() => H.checkShare(ctx, keys[0].pub, H.random(32), 3, deck[3], s));
    bad(() => H.checkShare(H.random(32), keys[0].pub, id, 3, deck[3], s));
    for (const i of [0, 31, 32, 63, 64, 95]) bad(() => H.checkShare(ctx, keys[0].pub, id, 3, deck[3], flip(s, i)));
    bad(() => H.checkShare(ctx, keys[0].pub, id, 3, deck[3], s.slice(1)));
  });
  it('a key without its secret is refused', () => {
    const c = H.hash32('k'), k = H.makeKey(c); H.checkKey(c, k.pub, k.proof);
    expect(() => H.checkKey(H.hash32('other'), k.pub, k.proof)).toThrow(H.Bad);
    expect(() => H.checkKey(c, keys[0].pub, k.proof)).toThrow(H.Bad);
    expect(() => H.checkKey(c, k.pub, flip(k.proof, 40))).toThrow(H.Bad);
  });
  it('points and numbers have one writing, and the neutral point is refused', () => {
    const zero = new Uint8Array(32), all = new Uint8Array(32).fill(255), d = H.deckOut(deck);
    for (const b of [zero, all]) { expect(() => H.joinKeys([b, keys[1].pub, keys[2].pub])).toThrow(H.Bad); const x = d.slice(); x.set(b, 64); expect(() => H.deckIn(x)).toThrow(H.Bad); }
    expect(() => H.deckIn(d.slice(1))).toThrow(H.Bad);
    // The order of the group itself, written as a number: the smallest one that is too large.
    const l = Uint8Array.from('edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010'.match(/../g)!.map((h) => parseInt(h, 16)));
    const s = H.makeShare(ctx, keys[0], id, 0, deck[0]); s.set(l, 64);
    expect(() => H.checkShare(ctx, keys[0].pub, id, 0, deck[0], s)).toThrow('number too large');
  });
  it('a false deck does not pass, whichever way it was made', () => {
    // A card doubled in the output; the rounds are honest.
    const out = H.deckIn(said[0].slice(0, H.DECK_BYTES)); out[5] = out[6];
    const forged = H.cat(H.deckOut(out), said[0].slice(H.DECK_BYTES)), bits = H.challenge(ctx, inputs[0], forged, commits, nonces);
    expect(() => H.checkShuffle(ctx, inputs[0], forged, bits, H.answer(secs[0], bits), X)).toThrow(H.Bad);
    // The output changed after the nonces were opened: the challenge is another one.
    expect(bits).not.toEqual(H.challenge(ctx, inputs[0], said[0], commits, nonces));
    const right = H.challenge(ctx, inputs[0], said[0], commits, nonces), ans = H.answer(secs[0], right);
    for (const i of [0, 40, ans.length - 1]) expect(() => H.checkShuffle(ctx, inputs[0], said[0], right, flip(ans, i), X)).toThrow(H.Bad);
    // An order with a card twice.
    const k = right.indexOf(true), o = right.slice(0, k).reduce((n, b) => n + (b ? 32 + 1024 : 32), 0), twice = ans.slice(); twice[o] = twice[o + 1];
    expect(() => H.checkShuffle(ctx, inputs[0], said[0], right, twice, X)).toThrow('not an order');
    // For another deal.
    expect(() => H.checkShuffle(H.random(32), inputs[0], said[0], right, ans, X)).toThrow(H.Bad);
  });
  it('orders are even: every card is equally often at every place', () => {
    const N = 6400, at = Array.from({ length: 32 }, () => new Array(32).fill(0));
    for (let i = 0; i < N; i++) H.mixFrom(H.random(32)).perm.forEach((c, p) => at[c][p]++);
    // Chi-square with 31 * 31 = 961 degrees of freedom: 5 standard deviations are about 220.
    const e = N / 32, chi = at.flat().reduce((n, x) => n + (x - e) ** 2 / e, 0);
    expect(chi).toBeGreaterThan(740); expect(chi).toBeLessThan(1182);
  }, 60_000);
  it('a sealed part opens for its receiver only, and in its place only', async () => {
    const [a, b, c] = [0, 1, 2].map(H.newMatchKeys), box = await H.sealTo(a, H.matchPub(b), ctx, H.random(960));
    expect((await H.unseal(b, H.matchPub(a), ctx, box)).length).toBe(960);
    await expect(H.unseal(c, H.matchPub(a), ctx, box)).rejects.toThrow(H.Bad);
    await expect(H.unseal(b, H.matchPub(c), ctx, box)).rejects.toThrow(H.Bad);
    await expect(H.unseal(b, H.matchPub(a), H.hash32('x'), box)).rejects.toThrow(H.Bad);
    await expect(H.unseal(b, H.cat(new Uint8Array(64)), ctx, box)).rejects.toThrow(H.Bad);
  });
  it('the fixed example still holds (hiddenDeal.check.py checks the same one with code of its own)', () => {
    const un = (x: string) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0)), c = un(vector.ctx), pubs = vector.pubs.map(un), said2 = un(vector.said), start = H.openDeck(), Y = H.joinKeys(pubs);
    pubs.forEach((p, i) => H.checkKey(c, p, un(vector.proofs[i])));
    H.checkShuffle(c, start, said2, H.challenge(c, start, said2, vector.commits.map(un), vector.nonces.map(un)), un(vector.answer), Y);
    const d = H.deckOfShuffle(said2)[vector.at], shares = vector.shares.map(un);
    shares.forEach((x, i) => H.checkShare(c, pubs[i], un(vector.deckId), vector.at, d, x));
    expect(H.openCard(d, shares)).toBe(vector.card);
  });
});

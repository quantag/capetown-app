// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import * as H from '../src/lib/games/hiddenDeal';
import { HIDDEN, act, bids, contracts, dealOf, ledSuit, playable, says, suitOf, type Game } from '../src/lib/games/preferans';
import { PreferansTable, plainWork, type SeatKey, type TableHooks, type TableInput, type Work } from '../src/lib/games/preferansTable';

/** Shuffles are proven for real in some tests; the others skip only the proof of the shuffle, which takes most of the time. */
const quick: Work = { ...plainWork, checkShuffle: async () => true, shuffle: async (ctx, input, pubs, sec) => { const X = H.joinKeys(pubs), d = input ? H.deckIn(input) : H.openDeck(), m = H.mixFrom(sec.seed); void ctx; return H.cat(H.deckOut(m.perm.map((p, i) => ({ a: d[p].a.add(H.G.multiply(m.r[i])), b: d[p].b.add(X.multiply(m.r[i])) }))), new Uint8Array(40 * 32)); } };
const tick = () => new Promise((r) => setTimeout(r, 0));

interface Rig { t: PreferansTable[]; kept: string[]; sent: Uint8Array[][]; on: (i: number) => TableHooks; q: TableInput[]; /** May change, drop or double what goes from one to another. */ way: (from: number, to: number, m: Uint8Array) => Uint8Array | null; settle: () => Promise<void> }
function rig(work: Work = quick, size = 6): Rig {
  const keys = [0, 1, 2].map(H.newMatchKeys), seats: SeatKey[] = keys.map((k, i) => ({ user: `u${i}`, device: `d${i}`, pub: H.matchPub(k) })), salt = H.random(16);
  const r: Rig = { t: [], kept: [], sent: [[], [], []], way: (_f, _t, m) => m, q: keys.map((k, i) => ({ card: 'card', size, salt, seats, me: i as 0, keys: k })),
    on: (i) => ({ mixing: work, playing: work, change: () => {}, save: async (s) => { r.kept[i] = JSON.stringify(s); }, send: (m) => { r.sent[i].push(m); for (const j of [0, 1, 2]) if (j !== i) { const x = r.way(i, j, m); if (x) queueMicrotask(() => r.t[j]?.take(x.slice())); } } }),
    settle: async () => { let calm = 0, was = ''; while (calm < 12) { await tick(); const now = r.t.map((t) => JSON.stringify(t.have())).join() + r.t.map((t) => t.mine()).join(); if (now === was && r.t.every((t) => !busy(t))) calm++; else { calm = 0; was = now; } } } };
  r.t = r.q.map((q, i) => new PreferansTable(q, r.on(i)));
  return r;
}
const busy = (t: PreferansTable) => (t as unknown as { logs(): { ran: boolean }[] }).logs().some((l) => l.ran);
/** Any move the rules allow, by chance; low bids so that all kinds of deals come up. */
function choose(g: Game, me: number): string {
  const d = g.deal, any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  if (d.phase === 'bid') { const b = bids(d); return `b${Math.random() < 0.6 ? -1 : any(b.slice(0, 4).concat(b.includes(15) ? [15] : []))}`; }
  if (d.phase === 'drop') { const h = [...d.hands[me]]; const a = h.splice(Math.floor(Math.random() * h.length), 1)[0]; return `d${a}.${any(h)}`; }
  if (d.phase === 'game') return `g${any(contracts(d).slice(0, 6))}`;
  if (d.phase === 'whist') return `w${any(says(d))}`;
  if (d.phase === 'how') return `o${any([0, 1])}`;
  return `c${any(playable(d))}`;
}
async function playOn(r: Rig, till: () => boolean, max = 4000, look?: () => void) {
  for (let n = 0; n < max && !till(); n++) {
    await tick(); look?.();
    for (const t of r.t) { if (t.settled() && !t.end) t.next(); if (t.mine()) expect(t.say(choose(t.view()!, t.me))).toBe(true); }
  }
}


/** Opens the insides of a table for the tests that play a changed app. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const guts = (t: PreferansTable) => t as any;
const headOf = (m: Uint8Array) => ({ ch: m[0], deal: new DataView(m.buffer, m.byteOffset).getUint32(1), step: new DataView(m.buffer, m.byteOffset).getUint16(5), seat: m[7] });
/** The same message with another body, signed properly by its player. */
const forge = (t: PreferansTable, m: Uint8Array, body: Uint8Array) => { const h = headOf(m), prev = m.slice(8, 40); return H.cat(m.slice(0, 40), H.signed(guts(t).q.keys, guts(t).signWhat(h.ch, h.deal, h.step, h.seat, prev, body)), body); };
const bodyOf = (m: Uint8Array) => m.slice(104);
/** Lets everybody tell what they have, as the app does every two seconds. */
const sync = (r: Rig) => r.t.forEach((a, i) => { const h = a.have(); r.t.forEach((b, j) => { if (i !== j) b.heard(i as 0, h, (m) => { const x = r.way(j, i, m); if (x) queueMicrotask(() => r.t[i].take(x)); }); }); });
/** Nobody has ever said two things in one step. */
function oneStory(r: Rig) { r.sent.forEach((list) => { const by = new Map<string, Uint8Array>(); for (const m of list) if (m[0] <= 2) { const h = headOf(m), k = `${h.ch}.${h.deal}.${h.step}`, was = by.get(k); if (was && !H.same(was, m)) throw new Error(`two stories at ${k}`); by.set(k, m); } }); }
const dealt = (r: Rig) => r.t.every((t) => t.play?.dealt);
const ends = (r: Rig) => r.t.map((t) => t.end);

describe('a table of three', () => {
  it('plays deals of every kind: all see the same score, and nobody holds a card they may not know', async () => {
    const kinds = new Set<string>(), all = ['all-pass', 'misère', 'open', 'closed'], r = rig(quick, 20); r.t.forEach((t) => t.go());
    const look = () => r.t.forEach((t, i) => {
      const p = t.play; if (!p?.dealt) return;
      const d = p.game.deal;
      for (const s of [0, 1, 2]) if (s !== i && !p.laid) for (const c of d.hands[s]) if (c < HIDDEN && !d.talon.includes(c)) throw new Error(`seat ${i} sees ${c} of ${s}`);
      if (d.phase === 'bid' && d.talon.some((c) => c < HIDDEN)) throw new Error('talon seen');
      if (d.contract === undefined && d.phase === 'play' && !d.tricks.length && d.talon[1] < HIDDEN) throw new Error('second card of the talon seen early');
      kinds.add(d.contract === undefined ? d.phase === 'play' ? 'all-pass' : d.phase : d.contract === 15 ? 'misère' : d.open ? 'open' : d.whisters.length ? 'closed' : 'none');
    });
    await playOn(r, () => r.t.some((t) => t.end) || (r.t[0].play?.deal ?? 0) > 6 && all.every((k) => kinds.has(k)), 1e6, look);
    expect(ends(r)).toEqual([undefined, undefined, undefined]);
    await playOn(r, () => r.t.every((t) => t.last!.no === r.t[0].last!.no), 200);
    for (const t of r.t) { expect(t.sheet).toEqual(r.t[0].sheet); expect(t.last!.sheet).toEqual(r.t[0].last!.sheet); }
    expect([...kinds]).toEqual(expect.arrayContaining(all)); oneStory(r);
  }, 300_000);

  it('a match ends when the pools are full, with real shuffle proofs', async () => {
    const r = rig(plainWork, 6);
    for (const t of r.t) t.sheet = { ...t.sheet, pool: [6, 6, 5] };
    r.t.forEach((t) => t.go());
    await playOn(r, () => r.t.every((t) => t.end), 1e6);
    expect(ends(r)).toEqual(Array(3).fill({ why: 'over' })); expect(r.t[1].sheet).toEqual(r.t[0].sheet); oneStory(r);
  }, 300_000);

  it('lost, doubled and late messages are made good; a stranger who throws in noise changes nothing', async () => {
    const r = rig(); let n = 0;
    r.way = (_f, to, m) => { if (++n % 5 === 0) return null; if (n % 7 === 0) { const x = m.slice(); setTimeout(() => r.t[to].take(x), 30); } if (n % 6 === 0) { const x = m.slice(); x[n % x.length] ^= 4; r.t[to].take(x); r.t[to].take(H.random(300)); } return m; };
    r.t.forEach((t) => t.go());
    await playOn(r, () => r.t.every((t) => (t.last?.no ?? 0) >= 2) || r.t.some((t) => t.end), 1e6, () => { if (Math.random() < 0.1) sync(r); });
    expect(ends(r), r.t.map((t) => t.reason).join()).toEqual([undefined, undefined, undefined]); oneStory(r);
  }, 120_000);

  it('a deal that ends on a slow device before the next cards are mixed does not end the match', async () => {
    // The others' last words come while this device is still storing its own, and there is no next deal yet.
    const r = rig(); let held = true;
    r.way = (_f, _t, m) => (held && m[0] === 1 && headOf(m).deal > 1 ? null : m);
    r.t.forEach((t, i) => { const on = r.on(i); guts(t).on = { ...on, save: async (x: unknown) => { await on.save(x); await new Promise((ok) => setTimeout(ok, 3)); } }; });
    r.t.forEach((t) => t.go());
    await playOn(r, () => r.t.every((t) => t.last?.no === 1) || r.t.some((t) => t.end), 1e6);
    await r.settle();
    expect(ends(r), r.t.map((t) => t.reason).join()).toEqual([undefined, undefined, undefined]);
    held = false;
    await playOn(r, () => r.t.every((t) => t.last?.no === 2) || r.t.some((t) => t.end), 1e6, () => { if (Math.random() < 0.05) sync(r); });
    expect(ends(r), r.t.map((t) => t.reason).join()).toEqual([undefined, undefined, undefined]); oneStory(r);
  }, 120_000);

  it('goes on after a restart at any moment, and never says anything twice in two ways', async () => {
    const r = rig(); r.t.forEach((t) => t.go());
    let starts = 0;
    await playOn(r, () => r.t.every((t) => (t.last?.no ?? 0) >= 3) || r.t.some((t) => t.end), 1e6, () => {
      if (Math.random() < 0.15 && starts < 30 && r.kept.every(Boolean)) {
        const i = Math.floor(Math.random() * 3); starts++;
        r.t[i].close(); const t = r.t[i] = new PreferansTable(r.q[i], r.on(i)), hold = t.take.bind(t); let ready = false;
        t.take = (m) => { if (ready) hold(m); };
        void t.restore(JSON.parse(r.kept[i])).then(() => { ready = true; t.go(); });
      }
      if (Math.random() < 0.05) sync(r);
    });
    expect(ends(r), r.t.map((t) => t.reason).join()).toEqual([undefined, undefined, undefined]); expect(starts).toBeGreaterThan(5); oneStory(r);
  }, 240_000);

  it('an old copy of the match does not speak again', async () => {
    const r = rig(); r.t.forEach((t) => t.go());
    await playOn(r, () => dealt(r)); const old = r.kept[1];
    await playOn(r, () => (r.t[0].play?.game.acts.length ?? 0) >= 3 || !!r.t[0].last, 1e6);
    await r.settle(); r.t[1].close(); const said = r.sent[1].length;
    const t = r.t[1] = new PreferansTable(r.q[1], r.on(1)); await t.restore(JSON.parse(old)); t.go();
    for (let i = 0; i < 40 && !t.end; i++) { sync(r); await tick(); }
    expect(t.end).toEqual({ why: 'copy' });
    expect(r.sent[1].slice(said).every((m) => m[0] === 9)).toBe(true); oneStory(r);
  }, 60_000);

  it('two different final decks for the two others: no share leaves a device', async () => {
    const r = rig(plainWork); r.t.forEach((t) => t.go());
    const other = H.newShuffle();
    r.way = (from, to, m) => {
      const h = headOf(m); if (from !== 2 || to !== 1 || h.ch !== 1 || h.seat !== 2) return m;
      const mix = guts(r.t[2]).mixes.get(h.deal), ctx = guts(r.t[2]).keyCtx(h.deal, 2), X = H.joinKeys(mix.pubs), input = H.deckIn(mix.said[1].slice(0, H.DECK_BYTES));
      if (h.step === 4) return forge(r.t[2], m, H.shuffle(ctx, input, X, other));
      return m;
    };
    for (let i = 0; i < 3000 && !r.t.every((t) => t.end); i++) await tick();
    expect(r.t[1].end).toBeTruthy(); expect(r.t[0].end).toBeTruthy();
    expect(r.sent.flat().some((m) => m[0] === 2)).toBe(false);
  }, 60_000);

  it('the last call of the auction told in two ways: the talon stays shut', async () => {
    const r = rig(); r.t.forEach((t) => t.go());
    let done = false;
    r.way = (from, to, m) => {
      const h = headOf(m), p = r.t[from].play; if (done || m[0] !== 2 || h.step < 2 || h.seat !== from || !p || to !== [0, 1, 2].filter((x) => x !== from)[1]) return m;
      if (p.game.deal.words.length !== 2 || p.game.deal.high === -1) return m;
      done = true; return forge(r.t[from], m, Uint8Array.of(98, p.game.deal.high + 2));
    };
    // One bids, the two others pass; the third one tells one of them something else.
    for (let i = 0; i < 4000 && !r.t.some((t) => t.end); i++) { await tick(); for (const t of r.t) if (t.mine()) { const g = t.view()!; t.say(g.deal.words.length ? 'b-1' : 'b0'); } }
    for (let i = 0; i < 50; i++) await tick();
    expect(done).toBe(true); expect(r.t.filter((t) => t.end).length).toBeGreaterThan(1);
    expect(r.t.every((t) => !t.play?.open.size)).toBe(true);
    expect(r.sent.flat().some((m) => m[0] === 2 && headOf(m).step > 2 && bodyOf(m).length === 2 * H.SHARE_BYTES)).toBe(false);
  }, 60_000);

  it('wrong shares: a hand names nobody, the talon and a card name the seat', async () => {
    const spoil = (b: Uint8Array, at: number) => { const x = b.slice(); x[at] ^= 1; return x; };
    // A sealed share.
    let r = rig(); r.t.forEach((t) => t.go());
    { const q = r; q.way = (from, to, m) => (from === 0 && to === 1 && m[0] === 2 && headOf(m).step === 1 ? forge(q.t[0], m, spoil(bodyOf(m), 100)) : m); }
    for (let i = 0; i < 2000 && !r.t[1].end; i++) await tick();
    expect(r.t[1].end).toEqual({ why: 'broken' });
    // The talon.
    r = rig(); r.t.forEach((t) => t.go());
    { const q = r; q.way = (from, _to, m) => (from === 0 && m[0] === 2 && bodyOf(m).length % H.SHARE_BYTES === 0 && bodyOf(m).length && bodyOf(m).length <= 2 * H.SHARE_BYTES ? forge(q.t[0], m, spoil(bodyOf(m), 5)) : m); }
    await playOn(r, () => !!r.t[1].end && !!r.t[2].end, 4000);
    expect(r.t[1].end).toEqual({ why: 'cheat', seat: 0 }); expect(r.t[2].end).toEqual({ why: 'cheat', seat: 0 });
    // A card: the shares of another place.
    r = rig(); r.t.forEach((t) => t.go());
    { const q = r; q.way = (from, _to, m) => { const b = bodyOf(m); if (from !== 0 || m[0] !== 2 || b[0] !== 99 || b.length < 100) return m; const x = b.slice(); x[1] = x[1] === 9 ? 8 : x[1] + 1; return forge(q.t[0], m, x); }; }
    await playOn(r, () => !!r.t[1].end && !!r.t[2].end, 40_000);
    expect(r.t[1].end).toEqual({ why: 'cheat', seat: 0 });
  }, 120_000);

  it('a revoke and a false word about the cards put away end the match and name the seat, with no score', async () => {
    for (const kind of ['revoke', 'put away']) {
      for (;;) {
        const r = rig(); r.t.forEach((t) => t.go()); let did = false;
        for (let i = 0; i < 1e5 && !r.t[1].end && !r.t[1].last; i++) {
          await tick();
          for (const t of r.t) if (t.mine()) {
            const g = t.view()!, d = g.deal, p = t.play!;
            if (d.phase === 'bid') { t.say(d.words.some((w) => w.s === t.me) || (kind === 'put away' ? t.me !== 0 : true) ? 'b-1' : d.high < 20 ? 'b20' : 'b-1'); continue; }
            if (d.phase === 'whist') { t.say('ww'); continue; }
            if (d.phase === 'how') { t.say('o0'); continue; }
            if (kind === 'revoke' && t.me === 0 && d.phase === 'play' && !did) {
              const led = ledSuit(d), h = d.hands[0], bad = led !== undefined && h.some((c) => suitOf(c) === led) ? h.find((c) => suitOf(c) !== led) : undefined;
              if (bad !== undefined) { d.hands[0].push(HIDDEN + 99); did = true; t.say(`c${bad}`); continue; }
            }
            const w = choose(g, t.me).replace(/^c1(99)$/, 'c0'); t.say(kind === 'revoke' && d.phase === 'play' && t.me === 0 && did ? `c${d.hands[0].filter((c) => c < HIDDEN)[0]}` : w);
            if (kind === 'put away' && t.me === 0 && d.phase === 'play' && !did && p.drop) { const free = [...Array(10).keys()].filter((a) => !p.drop!.two.includes(a)); p.drop = { ...p.drop, two: [free[0], free[1]] }; did = true; }
          }
        }
        if (!did) continue;
        expect(r.t[1].end, r.t[1].reason).toEqual({ why: 'cheat', seat: 0 }); expect(r.t[2].end).toEqual({ why: 'cheat', seat: 0 });
        expect(r.t[1].sheet.pool).toEqual([0, 0, 0]); expect(r.t[1].sheet.hill).toEqual([0, 0, 0]);
        break;
      }
    }
  }, 240_000);

  it('a restart while a proof is being checked does not make it true', async () => {
    const r = rig(plainWork); let kept = '', hang = true;
    const slow: Work = { ...plainWork, checkShuffle: async (...a) => { if (hang) { kept ||= r.kept[0]; return new Promise(() => {}); } return plainWork.checkShuffle(...a); } }, on = r.on;
    r.on = (i) => (i === 0 ? { ...on(0), mixing: slow } : on(i)); r.t[0] = new PreferansTable(r.q[0], r.on(0));
    // The others' proofs reach this device before it gives its own, so the full step is stored at once.
    const make = guts(r.t[0]).make.bind(r.t[0]);
    guts(r.t[0]).make = async (l: { got: Map<number, unknown> }, k: string) => { if (k === 'prove') while (l.got.size < 2) await tick(); return make(l, k); };
    r.way = (from, _to, m) => { const h = headOf(m); return from === 2 && h.ch === 1 && h.step === 6 ? forge(r.t[2], m, new Uint8Array(bodyOf(m).length)) : m; };
    r.t.forEach((t) => t.go());
    for (let i = 0; i < 1e5 && !kept; i++) await tick();
    hang = false; r.t[0].close(); const t = r.t[0] = new PreferansTable(r.q[0], r.on(0)); await t.restore(JSON.parse(kept));
    expect(t.end).toEqual({ why: 'cheat', seat: 2 }); expect(guts(t).mixes.get(1)?.id).toBeUndefined();
  }, 120_000);

  it('the last to a trick shows two cards: no honest player is named', async () => {
    const M = 2; let found = false;
    for (let g = 0; g < 60 && !found; g++) {
      const r = rig(); r.t.forEach((t) => t.go());
      for (let n = 0; n < 4000 && !found && !r.t.some((t) => t.end || (t.last?.no ?? 0) >= 2); n++) {
        await tick();
        for (const t of r.t) {
          if (t.settled() && !t.end) t.next();
          if (!t.mine() || found) continue;
          const v = t.view()!, d = v.deal, trick = d.tricks.at(-1);
          if (t.me === M && d.phase === 'play' && !d.open && d.contract !== 15 && d.hands[M].length > 3 && trick && trick.winner === undefined && trick.cards.length === 2) {
            // One card that wins the trick and one that loses it.
            const out = playable(d).map((c) => { const x = structuredClone(v); act(x, `c${c}`); return { c, turn: x.deal.turn }; }), a = out.find((o) => o.turn === M), b = out.find((o) => o.turn !== M);
            if (a && b) {
              await r.settle(); const p = t.play!, at = guts(t).placeOf(p, b.c), step = p.log.step;
              if (t.mine() && !p.open.has(at)) {
                found = true; const Z = b.turn, Y = 3 - M - Z, body = H.cat(Uint8Array.of(99, at), await guts(t).three(p, at));
                r.way = (f, to, m) => { const h = headOf(m); return f !== M || to !== Z || h.ch !== 2 ? m : h.step === step ? forge(t, m, body) : null; };
                t.say(`c${a.c}`); await r.settle(); t.say(`c${playable(t.view()!.deal)[0]}`); await r.settle();
                const z = r.t[Z]; expect(z.mine()).toBe(true); z.say(`c${playable(z.view()!.deal)[0]}`); await r.settle();
                expect(r.t[Y].end).toBeTruthy(); expect(r.t[Y].end!.seat).not.toBe(Z); expect(z.end?.seat).not.toBe(Y);
                continue;
              }
            }
          }
          if (!found && t.mine()) t.say(choose(t.view()!, t.me));
        }
      }
    }
    expect(found).toBe(true);
  }, 240_000);

  it('another version, other seats, another match: nobody goes on', async () => {
    const r = rig(), q = { ...r.q[1], card: 'another card' }; r.t[1] = new PreferansTable(q, r.on(1)); r.t.forEach((t) => t.go());
    for (let i = 0; i < 200; i++) await tick();
    expect(r.t.every((t) => !t.play && t.have().l.length === 1 && t.have().l[0][2] === 0)).toBe(true);
  });

  it('leaving ends it at once, and without somebody it ends when both others want it', async () => {
    const r = rig(); r.t.forEach((t) => t.go()); await playOn(r, () => dealt(r));
    await r.t[0].without(2); for (let i = 0; i < 5; i++) await tick();
    expect(ends(r)).toEqual([undefined, undefined, undefined]); expect(r.t[1].wants(2)).toEqual([0]);
    await r.t[1].without(2); for (let i = 0; i < 5; i++) await tick();
    expect(r.t[0].end).toEqual({ why: 'gone', seat: 2 }); expect(r.t[1].end).toEqual({ why: 'gone', seat: 2 });
    const l = rig(); l.t.forEach((t) => t.go()); await playOn(l, () => dealt(l)); await l.t[2].leave(); for (let i = 0; i < 5; i++) await tick();
    expect(ends(l)).toEqual(Array(3).fill({ why: 'left', seat: 2 }));
  }, 60_000);

  it('a hidden hand can be played by the rules, and the open replay judges it', () => {
    const d = dealOf([[HIDDEN, HIDDEN + 1], [1, 2], [3, 4]], [5, 6], 2); d.phase = 'play'; d.turn = 0;
    expect(playable(d)).toEqual([HIDDEN, HIDDEN + 1]);
    const g = { size: 6, deal: d, acts: [] } as unknown as Game; expect(act(g, 'c7')).toBe(false);
  });
});

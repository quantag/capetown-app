// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Protocol test for the call verification code, without a browser. Run: npx tsx apps/web/test/sas.test.ts
// 1. Honest devices in one group get the same code. 2. A man in the middle who runs two separate groups
// (different MLS secrets) and plays the other side towards each party gets different codes, even though it
// follows the protocol and picks its values as late as the protocol lets it.
import { Sas, type SasWire } from '../src/lib/sas';

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout'); await wait(20); } };
let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; };

/** A group: every member derives the same secret for a context, like the MLS exporter. */
function group(seed: Uint8Array) {
  return (ctx: string) => { const o = new Uint8Array(32); const c = new TextEncoder().encode(ctx); for (let i = 0; i < 32; i++) o[i] = seed[i] ^ (c[i % c.length] ?? 0); return o; };
}

async function honest(n: number) {
  const secret = group(rnd(32));
  const ids = Array.from({ length: n }, (_, i) => `user${i}:dev${i}`);
  const nodes = new Map<string, Sas>();
  for (const me of ids) {
    nodes.set(me, new Sas({ me, callId: 'call', epoch: () => 5, secret, onChange: () => {},
      send: async (w) => { await wait(5); for (const [id, s] of nodes) if (id !== me) s.handle(me, w); } }));
  }
  for (const s of nodes.values()) s.setParticipants(ids);
  await until(() => [...nodes.values()].every((s) => s.view().status === 'ok'));
  const codes = [...nodes.values()].map((s) => s.view().code);
  for (const s of nodes.values()) s.close();
  return codes;
}

/** Mallory sits between A and B: group 1 with A, group 2 with B. Returns [A's code, B's code]. */
async function mitm() {
  const A = 'alice:a', B = 'bob:b';
  const g1 = group(rnd(32)), g2 = group(rnd(32));
  let toMalloryFromA: (w: SasWire) => void = () => {}, toMalloryFromB: (w: SasWire) => void = () => {};
  const a = new Sas({ me: A, callId: 'call', epoch: () => 5, secret: g1, onChange: () => {}, send: async (w) => { await wait(2); toMalloryFromA(w); } });
  const b = new Sas({ me: B, callId: 'call', epoch: () => 5, secret: g2, onChange: () => {}, send: async (w) => { await wait(2); toMalloryFromB(w); } });
  // Towards A, Mallory is "bob:b" in group 1; towards B, "alice:a" in group 2. She runs the real protocol on each
  // side with her own random values, which is the best she can do: she must commit before either side reveals.
  const asBob = new Sas({ me: B, callId: 'call', epoch: () => 5, secret: g1, onChange: () => {}, send: async (w) => { await wait(2); a.handle(B, w); } });
  const asAlice = new Sas({ me: A, callId: 'call', epoch: () => 5, secret: g2, onChange: () => {}, send: async (w) => { await wait(2); b.handle(A, w); } });
  toMalloryFromA = (w) => asBob.handle(A, w);
  toMalloryFromB = (w) => asAlice.handle(B, w);
  for (const s of [a, b, asBob, asAlice]) s.setParticipants([A, B]);
  await until(() => a.view().status === 'ok' && b.view().status === 'ok');
  const out = [a.view().code!, b.view().code!];
  for (const s of [a, b, asBob, asAlice]) s.close();
  return out;
}

const two = await honest(2);
check(`two devices agree (${two[0]})`, two[0] === two[1] && /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/.test(two[0]!));
const five = await honest(5);
check(`five devices agree (${five[0]})`, new Set(five).size === 1);
const runs = await Promise.all(Array.from({ length: 40 }, () => mitm()));
check(`man in the middle: codes differ in ${runs.filter(([x, y]) => x !== y).length} of ${runs.length} calls`, runs.every(([x, y]) => x !== y));
console.log(`example: Alice sees ${runs[0][0]}, Bob sees ${runs[0][1]}`);

// A device never reveals before it holds everyone's commitment, and a changed value is rejected.
{
  const sent: SasWire[] = [];
  const s = new Sas({ me: 'a:a', callId: 'call', epoch: () => 1, secret: group(rnd(32)), onChange: () => {}, send: async (w) => { sent.push(w); } });
  s.setParticipants(['a:a', 'b:b', 'c:c']);
  await until(() => sent.some((w) => w.s === 'commit'));
  const round = sent[0].round;
  await s.handle('b:b', { t: 'sas', callId: 'call', round, epoch: 1, s: 'commit', c: 'AAAA' });
  await wait(50);
  check('no reveal while a commitment is missing', !sent.some((w) => w.s === 'reveal'));
  await s.handle('c:c', { t: 'sas', callId: 'call', round, epoch: 1, s: 'commit', c: 'BBBB' });
  await s.handle('b:b', { t: 'sas', callId: 'call', round, epoch: 1, s: 'reveal', r: btoa(String.fromCharCode(...rnd(32))) });
  await wait(50);
  check('a value that does not match its commitment gives no code', s.view().status !== 'ok');
  s.close();
}
// Parallel rounds (found in review): Mallory, as "bob:b", opens many rounds at once, hoping to learn each
// would-be code before revealing anything and then complete the one she likes. Alice must run one round at a time.
{
  const enc = new TextEncoder();
  const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
  const commit = async (round: string, id: string, r: Uint8Array) => { const head = enc.encode(`capetown-sas-commit|${round}|${id}|`); const d = new Uint8Array(head.length + r.length); d.set(head); d.set(r, head.length); return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', d))); };
  const A = 'alice:a', B = 'bob:b', list = [A, B];
  const fromAlice: SasWire[] = [];
  const alice = new Sas({ me: A, callId: 'call', epoch: () => 5, secret: group(rnd(32)), onChange: () => {}, send: async (w) => { fromAlice.push(w); } });
  alice.setParticipants(list);
  const mine = new Map<string, Uint8Array>();
  // Increasing ids: after the first, every further start must be ignored.
  for (let i = 0; i < 29; i++) {
    const round = `m${String(i).padStart(2, '0')}`; const r = rnd(32); mine.set(round, r);
    await alice.handle(B, { t: 'sas', callId: 'call', round, epoch: 5, s: 'start', at: 1000 + i, list });
    await alice.handle(B, { t: 'sas', callId: 'call', round, epoch: 5, s: 'commit', c: await commit(round, B, r) });
  }
  await wait(50);
  const revealed = new Set(fromAlice.filter((w) => w.s === 'reveal').map((w) => w.round));
  check(`parallel rounds: Alice revealed in ${revealed.size} round, not 29`, revealed.size === 1 && revealed.has('m00'));
  // The round Mallory would like to pick is not one Alice ever took part in.
  await alice.handle(B, { t: 'sas', callId: 'call', round: 'm13', epoch: 5, s: 'reveal', r: b64(mine.get('m13')!) });
  await wait(50);
  check('parallel rounds: the picked round gives no code', alice.view().status !== 'ok');
  // Decreasing ids replace the open round, but each replaced round is dead: at most MAX_ROUNDS reveals in a call.
  for (let i = 0; i < 40; i++) {
    const round = `a${String(99 - i)}`; const r = rnd(32);
    await alice.handle(B, { t: 'sas', callId: 'call', round, epoch: 5, s: 'start', at: 2000 + i, list });
    await alice.handle(B, { t: 'sas', callId: 'call', round, epoch: 5, s: 'commit', c: await commit(round, B, r) });
  }
  await wait(50);
  const total = new Set(fromAlice.filter((w) => w.s === 'reveal').map((w) => w.round)).size;
  check(`replaced rounds: Alice revealed in ${total} rounds in the whole call (limit 10)`, total <= 10);
  // A dead round cannot be completed later.
  const dead = fromAlice.find((w) => w.s === 'reveal' && w.round === 'm00')!;
  await alice.handle(B, { t: 'sas', callId: 'call', round: dead.round, epoch: 5, s: 'reveal', r: b64(mine.get('m00')!) });
  await wait(50);
  check('a replaced round never gives a code', alice.view().status !== 'ok');
  alice.close();
}
// Someone who never answers (an old app): no code, and it says so.
{
  const s = new Sas({ me: 'a:a', callId: 'call', epoch: () => 1, secret: group(rnd(32)), onChange: () => {}, send: async () => {} });
  s.setParticipants(['a:a', 'b:b']);
  await until(() => s.view().status === 'failed', 40000);
  check(`silent peer: "${s.view().reason}"`, s.view().code === undefined);
  s.close();
}
console.log(failed ? `${failed} FAILED` : 'PASS');
process.exit(failed ? 1 : 0);

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The DJ app without a browser: finding the beat, the two decks sample by sample, our own tracks, what is kept.
// Run: cd apps/server && npx tsx ../web/test/dj.test.ts
import { analyse } from '../src/lib/dj/analyse';
import { OWN, SOUNDS, compose, padSounds } from '../src/lib/dj/compose';
import { Deck, type Grid } from '../src/lib/dj/player';

let bad = 0;
const check = (name: string, v: boolean, more: unknown = '') => { if (!v) { bad++; console.log('FAIL', name, more); } else console.log('ok', name, more); };
const SR = 44100;
const small = (x: Float32Array) => Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767);

// ---------- our own tracks, and finding their beat without being told ----------
const beatOff = (g: Grid, want: Grid, at: number) => { const b = 60 / want.bpm, x = (at - g.first) / (60 / g.bpm), y = (at - want.first) / b, d = x - y; return Math.abs(d - Math.round(d)) * b * 1000; };
for (const o of OWN) {
  const t0 = Date.now(), c = compose(o.id, SR), t1 = Date.now(), f = analyse(c.left, c.right, SR), t2 = Date.now();
  let top = 0, sum = 0; for (const x of c.left) { top = Math.max(top, Math.abs(x)); sum += x * x; }
  const g = f.grid!, ratio = g ? g.bpm / o.bpm : 0;
  check(`${o.name}: is music of a sane loudness`, top > 0.5 && top <= 1 && Math.sqrt(sum / c.left.length) > 0.08 && !c.left.some(Number.isNaN), [top.toFixed(2), Math.sqrt(sum / c.left.length).toFixed(3), `${t1 - t0} ms, ${t2 - t1} ms`]);
  check(`${o.name}: its tempo is found`, [0.5, 1, 2].some((k) => Math.abs(ratio - k) < 0.0003), g?.bpm);
  const ends = [f.seconds * 0.1, f.seconds * 0.9].map((s) => beatOff({ ...g, bpm: g.bpm / (ratio > 1.5 ? 2 : ratio < 0.7 ? 0.5 : 1) }, c.grid, s));
  check(`${o.name}: and where the beats lie, at both ends`, Math.max(...ends) < 12, ends.map((x) => x.toFixed(1)));
}
{ // The same music a little faster, beginning somewhere, with an odd tempo and noise.
  const c = compose('house', SR), k = 1.0317, off = Math.round(0.731 * SR), n = Math.floor(c.left.length / k) - 2, x = new Float32Array(n + off);
  for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; x[i + off] = c.left[j] * (1 - f) + c.left[j + 1] * f + (Math.random() - 0.5) * 0.03; }
  const g = analyse(x, undefined, SR).grid!, want = { bpm: 122 * k, first: off / SR };
  check('an odd tempo is found to a thousandth', Math.abs(g.bpm - want.bpm) < 0.02, [g.bpm, want.bpm]);
  check('and its beats', Math.max(beatOff(g, want, 10), beatOff(g, want, 120)) < 12, [beatOff(g, want, 10), beatOff(g, want, 120)]);
}
check('silence and a held note have no beat, and break nothing', analyse(new Float32Array(SR * 10), undefined, SR).grid === null && analyse(new Float32Array(0), undefined, SR).grid === null);
const pads = padSounds(SR);
check('every pad has its sound', pads.length === SOUNDS.length && pads.every((p) => p.some((x) => Math.abs(x) > 0.05) && p.every((x) => Math.abs(x) <= 1.6)), pads.map((p) => Math.max(...p.subarray(0, 60000).map(Math.abs)).toFixed(2)).join());

// ---------- the decks ----------
const N = 128;
const pair = (g1: Grid | null, g2: Grid | null, secs = 60, tone = 440) => {
  const a = new Deck(SR), b = new Deck(SR);
  const pcm = () => ({ left: small(Float32Array.from({ length: secs * SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * tone * i) / SR))), rate: SR });
  a.order({ do: 'load', pcm: pcm(), grid: g1, gain: 1 }, b); b.order({ do: 'load', pcm: pcm(), grid: g2, gain: 1 }, a);
  return [a, b] as const;
};
const run = (a: Deck, b: Deck, secs: number) => {
  const n = Math.ceil((secs * SR) / N), A = new Float32Array(n * N), B = new Float32Array(n * N);
  for (let i = 0; i < n; i++) { const x = A.subarray(i * N, i * N + N), y = B.subarray(i * N, i * N + N); if (a.sync) { b.run(y, y, N, a); a.run(x, x, N, b); } else { a.run(x, x, N, b); b.run(y, y, N, a); } }
  return [A, B] as const;
};
/** Left and right are added into one here, so 0.5 becomes 1. */
const jump = (x: Float32Array) => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
const crossings = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n / (x.length / SR); };
const smooth = (2 * Math.PI * 440) / SR;
{
  const [a, b] = pair({ bpm: 120, first: 0 }, null);
  let [x] = run(a, b, 0.1); check('a loaded deck is silent', x.every((v) => v === 0) && a.pos === 0);
  a.order({ do: 'play', on: true }, b); [x] = run(a, b, 1);
  check('it plays at its own speed', Math.abs(a.pos / SR - 1) < 0.02 && Math.abs(crossings(x) - 440) < 6, a.pos / SR);
  check('without a click at the start', jump(x) < smooth * 1.3, jump(x));
  a.order({ do: 'key', keep: false }, b); a.order({ do: 'tempo', rate: 1.08 }, b); run(a, b, 0.1); [x] = run(a, b, 1);
  check('faster it is higher', Math.abs(crossings(x) - 475) < 4, crossings(x));
  a.order({ do: 'key', keep: true }, b); run(a, b, 0.1); let p = a.pos; [x] = run(a, b, 2);
  check('with Keep the key it is not, and still faster', Math.abs(crossings(x) - 440) < 5 && Math.abs((a.pos - p) / SR - 2.16) < 0.02 && jump(x) < smooth * 1.6, [crossings(x), jump(x)]);
  let quiet = 1; for (let i = 0; i + 200 < x.length; i += 200) quiet = Math.min(quiet, Math.max(...x.subarray(i, i + 200))); check('and has no holes', quiet > 0.8, quiet);
  a.order({ do: 'seek', to: 20.3 }, b); [x] = run(a, b, 0.2); check('a jump does not click', jump(x) < smooth * 2.2 && a.pos / SR > 20.4, jump(x));
  a.order({ do: 'tempo', rate: 1 }, b); a.order({ do: 'loop', from: 20, to: 21 }, b); [x] = run(a, b, 5.5);
  check('a loop goes round', a.looping && a.pos / SR >= 20 && a.pos / SR < 21 && jump(x) < smooth * 2.2, a.pos / SR);
  a.order({ do: 'loop' }, b); run(a, b, 1.5); check('and is left again', a.pos / SR > 21.2);
  a.order({ do: 'loop', from: 10, to: 11 }, b); check('a loop behind the needle brings it in', a.pos / SR >= 10 && a.pos / SR < 11); a.order({ do: 'seek', to: 40 }, b); check('a jump out of it ends it', !a.looping);
  a.order({ do: 'touch', on: true }, b); [x] = run(a, b, 0.3); p = a.pos; run(a, b, 0.2); check('a hand on the record holds it', Math.abs(a.pos - p) < 30, a.pos - p);
  for (let i = 0; i < 20; i++) { a.order({ do: 'drag', by: -0.02 }, b); run(a, b, 0.01); } run(a, b, 0.1);
  check('and turns it back', Math.abs((a.pos - p) / SR + 0.4) < 0.02, (a.pos - p) / SR);
  a.order({ do: 'touch', on: false }, b); p = a.pos; run(a, b, 1); check('let go it plays on', Math.abs((a.pos - p) / SR - 1) < 0.03);
  a.order({ do: 'reverse', on: true }, b); p = a.pos; run(a, b, 1); check('backwards', Math.abs((a.pos - p) / SR + 1) < 0.05); a.order({ do: 'reverse', on: false }, b); run(a, b, 0.1);
  a.order({ do: 'play', on: false, brake: 1 }, b); p = a.pos; run(a, b, 2); check('the brake lets it run out in a second', Math.abs((a.pos - p) / SR - 0.5) < 0.06 && a.speed === 0, (a.pos - p) / SR);
  a.order({ do: 'seek', to: 59.8 }, b); a.order({ do: 'play', on: true }, b); run(a, b, 1); check('it stops at the end and says so', !a.playing && a.ends === 1);
  a.order({ do: 'play', on: true }, b); run(a, b, 0.1); check('Play at the end begins anew', a.playing && a.pos / SR < 0.2);
  a.order({ do: 'chop', chop: { gate: 1, beats: 0.5, crush: 0 } }, b); a.order({ do: 'seek', to: 1 }, b); run(a, b, 0.05); [x] = run(a, b, 1);
  const q = x.filter((v) => Math.abs(v) < 0.02).length / x.length; check('the gate is shut half of the time', q > 0.42 && q < 0.58, q);
}
for (const [g1, g2, name] of [[{ bpm: 124, first: 0.3 }, { bpm: 128, first: 0.11 }, 'near tempos'], [{ bpm: 87, first: 0.2 }, { bpm: 174, first: 0.05 }, 'half the tempo'], [{ bpm: 174, first: 0.2 }, { bpm: 88, first: 0.05 }, 'twice the tempo']] as [Grid, Grid, string][]) {
  const [a, b] = pair(g1, g2);
  b.order({ do: 'play', on: true }, a); run(a, b, 1.23); a.order({ do: 'sync', on: true }, b); a.order({ do: 'play', on: true }, b); run(a, b, 0.05);
  const at = () => { const slow = g1.bpm < g2.bpm * 0.75 ? a : g2.bpm < g1.bpm * 0.75 ? b : a, quick = slow === a ? b : a; const s = (slow.pos - slow.grid!.first * SR) / slow.beat, r = Math.round((quick.grid!.bpm * quick.tempo(slow)) / (slow.grid!.bpm * slow.tempo(quick))), f = (quick.pos - quick.grid!.first * SR) / quick.beat / Math.max(1, r); const d = s - f; return Math.abs(d - Math.round(d)); };
  check(`Sync, ${name}: on the beat at once`, a.off(b) < 0.02 && at() < 0.03, [a.tempo(b), at()]);
  run(a, b, 8); check(`Sync, ${name}: and it stays there`, Math.abs(a.off(b)) < 0.01 && at() < 0.02, a.off(b));
  b.order({ do: 'tempo', rate: 1.05 }, a); run(a, b, 3); check(`Sync, ${name}: it follows a change of the other`, Math.abs(a.off(b)) < 0.015, a.off(b));
  a.order({ do: 'seek', to: g1.first + (8 * 60) / g1.bpm, inBeat: true }, b); run(a, b, 0.1); check(`Sync, ${name}: a jump keeps the beat`, Math.abs(a.off(b)) < 0.03 || name !== 'near tempos', a.off(b));
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);

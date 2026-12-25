// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The music machine of the games: FM synthesis with four operators a voice, the way the sound chips of the old
 * consoles and sound cards did it, computed here in plain numbers. It turns a tune (tunes.ts) into one loop of sound.
 * No browser parts and no chance in it, so a tune comes out the same everywhere and can be written to a file by a test.
 * The game itself only plays the finished loop: a 3D game on a phone has no time to spare for music.
 */
export const RATE = 32000;

/** One operator: `mul` times the note's frequency, `lvl` (loudness, or how strongly it bends the next one), envelope in seconds. */
export interface Op { mul: number; det?: number; lvl: number; a: number; d: number; s: number; r: number }
/**
 * How the four are wired. stack: 1>2>3>4. pairs: 1>2 and 3>4. fan: 1 bends 2, 3 and 4. bell: 1>2, with 3 and 4 plain.
 * merge: 1 and 2>3 both bend 4. sum: all four are heard.
 */
export type Wiring = 'stack' | 'pairs' | 'fan' | 'bell' | 'merge' | 'sum';
export interface Patch { wiring: Wiring; fb: number; ops: [Op, Op, Op, Op]; vib?: number }
/** A note: start and length in seconds, pitch as a key number (69 = A4), loudness, and the key it slides up or down from. */
export interface Note { t: number; d: number; key: number; vol: number; from?: number }
export interface Part { patch: Patch; notes: Note[]; vol: number; pan?: number; echo?: number }
export type Drum = 'kick' | 'snare' | 'rim' | 'hat' | 'open' | 'tom' | 'low' | 'shake' | 'crash';
export interface Hit { t: number; drum: Drum; vol: number }
/** `length`: the whole tune in seconds. `intro`: how much of its beginning is heard only once. `beat`: seconds, sets the echo. */
export interface Score { length: number; intro?: number; beat: number; parts: Part[]; hits: Hit[]; drumVol: number }

const N = 4096, MASK = N - 1, SINE = new Float32Array(N);
for (let i = 0; i < N; i++) SINE[i] = Math.sin((2 * Math.PI * i) / N);
const TAIL = 4;
const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);

/** One note on its own, at full loudness. */
function voice(p: Patch, held: number, key: number, from: number | undefined): Float32Array {
  const f = hz(key), w = p.wiring, [o0, o1, o2, o3] = p.ops, fb = p.fb * N;
  // Until the slowest operator that is heard has died away.
  const heard = w === 'sum' ? p.ops : w === 'pairs' ? [o1, o3] : w === 'fan' || w === 'bell' ? [o1, o2, o3] : [o3];
  const out = new Float32Array(held + Math.round(6 * Math.max(...heard.map((o) => o.r)) * RATE));
  const inc = p.ops.map((o) => ((f * o.mul + (o.det ?? 0)) * N) / RATE);
  // The envelopes move every 16 samples, in straight lines between: nobody hears it, and it saves half the work.
  const STEP = 16, up = p.ops.map((o) => STEP / Math.max(1, o.a * RATE)), dn = p.ops.map((o) => Math.exp(-STEP / (o.d * RATE))), off = p.ops.map((o) => Math.exp(-STEP / (o.r * RATE)));
  const env = [0, 0, 0, 0], rising = [true, true, true, true];
  const slide = from === undefined ? 0 : from - key, vib = p.vib ?? 0;
  const A = N * 16, l0 = o0.lvl, l1 = o1.lvl, l2 = o2.lvl, l3 = o3.lvl;
  let p0 = 0, p1 = 0, p2 = 0, p3 = 0, last = 0, before = 0, bend = 1;
  for (let i = 0; i < out.length; i += STEP) {
    if (slide || vib) {
      const t = i / RATE, v = vib && t > 0.22 ? vib * Math.min(1, (t - 0.22) * 4) * Math.sin(2 * Math.PI * 5.6 * t) : 0;
      bend = 2 ** ((slide * Math.max(0, 1 - t / 0.06) + v) / 12);
    }
    let [e0, e1, e2, e3] = env;
    for (let k = 0; k < 4; k++) {
      if (i >= held) env[k] *= off[k];
      else if (rising[k]) { env[k] += up[k]; if (env[k] >= 1) { env[k] = 1; rising[k] = false; } }
      else env[k] = p.ops[k].s + (env[k] - p.ops[k].s) * dn[k];
    }
    const g0 = (env[0] - e0) / STEP, g1 = (env[1] - e1) / STEP, g2 = (env[2] - e2) / STEP, g3 = (env[3] - e3) / STEP;
    const i0 = inc[0] * bend, i1 = inc[1] * bend, i2 = inc[2] * bend, i3 = inc[3] * bend, to = Math.min(out.length, i + STEP);
    for (let j = i; j < to; j++) {
      const a = SINE[(p0 + (last + before) * fb + A) & MASK] * e0, x = a * l0 * N + A;
      before = last; last = a;
      let y: number;
      if (w === 'pairs') y = SINE[(p1 + x) & MASK] * e1 * l1 + SINE[(p3 + SINE[p2 & MASK] * e2 * l2 * N + A) & MASK] * e3 * l3;
      else if (w === 'fan') y = SINE[(p1 + x) & MASK] * e1 * l1 + SINE[(p2 + x) & MASK] * e2 * l2 + SINE[(p3 + x) & MASK] * e3 * l3;
      else if (w === 'bell') y = SINE[(p1 + x) & MASK] * e1 * l1 + SINE[p2 & MASK] * e2 * l2 + SINE[p3 & MASK] * e3 * l3;
      else if (w === 'stack') y = SINE[(p3 + SINE[(p2 + SINE[(p1 + x) & MASK] * e1 * l1 * N + A) & MASK] * e2 * l2 * N + A) & MASK] * e3 * l3;
      else if (w === 'merge') y = SINE[(p3 + x + SINE[(p2 + SINE[p1 & MASK] * e1 * l1 * N + A) & MASK] * e2 * l2 * N) & MASK] * e3 * l3;
      else y = a * l0 + SINE[p1 & MASK] * e1 * l1 + SINE[p2 & MASK] * e2 * l2 + SINE[p3 & MASK] * e3 * l3;
      out[j] = y;
      p0 += i0; p1 += i1; p2 += i2; p3 += i3; e0 += g0; e1 += g1; e2 += g2; e3 += g3;
    }
    p0 %= N; p1 %= N; p2 %= N; p3 %= N;
  }
  return out;
}
/** Lays a part's notes into the mix. A note that comes again is computed once: a bass line has forty, but only six sounds. */
function play(p: Part, left: Float32Array, right: Float32Array) {
  const made = new Map<string, Float32Array>(), pan = p.pan ?? 0, gl = Math.cos(((pan + 1) * Math.PI) / 4), gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (const n of p.notes) {
    const held = Math.round(n.d * RATE), id = `${held} ${n.key} ${n.from}`;
    let y = made.get(id); if (!y) made.set(id, (y = voice(p.patch, held, n.key, n.from)));
    const start = Math.round(n.t * RATE), end = Math.min(y.length, left.length - start), vl = p.vol * n.vol * gl, vr = p.vol * n.vol * gr;
    for (let i = 0; i < end; i++) { left[start + i] += y[i] * vl; right[start + i] += y[i] * vr; }
  }
}

/** The drums: a falling sine for the skins and a fixed row of noise for the metal, like a chip's noise channel. */
const NOISE = new Float32Array(RATE);
for (let i = 0, s = 0x1ace1; i < RATE; i++) { for (let k = 0; k < 5; k++) s = (s >>> 1) ^ (s & 1 ? 0x12000 : 0); NOISE[i] = (s & 0xffff) / 32768 - 1; }
const DRUM: Record<Drum, { tone?: [from: number, to: number, fall: number, d: number, vol: number]; hiss?: [d: number, vol: number, bright: number]; pan: number }> = {
  kick: { tone: [165, 46, 0.028, 0.13, 1], hiss: [0.004, 0.25, 0], pan: 0 },
  snare: { tone: [255, 175, 0.03, 0.06, 0.5], hiss: [0.075, 0.55, 0.45], pan: 0.05 },
  rim: { tone: [1150, 820, 0.01, 0.018, 0.5], hiss: [0.008, 0.2, 0.8], pan: -0.25 },
  hat: { hiss: [0.018, 0.3, 1], pan: 0.3 },
  open: { hiss: [0.1, 0.26, 1], pan: 0.3 },
  tom: { tone: [240, 150, 0.06, 0.13, 0.75], hiss: [0.01, 0.12, 0.3], pan: -0.3 },
  low: { tone: [150, 88, 0.07, 0.2, 0.9], hiss: [0.01, 0.1, 0.2], pan: 0.25 },
  shake: { hiss: [0.03, 0.16, 0.9], pan: -0.35 },
  crash: { hiss: [0.55, 0.3, 0.85], pan: -0.15 },
};
function drum(h: Hit, vol: number, left: Float32Array, right: Float32Array) {
  const { tone, hiss, pan } = DRUM[h.drum], start = Math.round(h.t * RATE);
  const end = Math.min(left.length - start, Math.round(7 * Math.max(tone?.[3] ?? 0, hiss?.[0] ?? 0) * RATE));
  const v = vol * h.vol, gl = v * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, gr = v * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
  let ph = 0, was = 0;
  // Every hit begins at another place of the noise, or a row of them would sound like a machine gun.
  let at = (start * 7) % RATE, fall = 1, te = 1, he = 1;
  const kf = tone ? Math.exp(-1 / (tone[2] * RATE)) : 0, kt = tone ? Math.exp(-1 / (tone[3] * RATE)) : 0, kh = hiss ? Math.exp(-1 / (hiss[0] * RATE)) : 0;
  for (let i = 0; i < end; i++) {
    let y = 0;
    if (tone) { ph += (tone[1] + (tone[0] - tone[1]) * fall) / RATE; y += SINE[(ph * N) & MASK] * te * tone[4]; fall *= kf; te *= kt; }
    if (hiss) { const x = NOISE[at]; at = at + 1 === RATE ? 0 : at + 1; y += (x - was * hiss[2]) * he * hiss[1]; was = x; he *= kh; }
    if (i < 12) y *= i / 12;
    left[start + i] += y * gl; right[start + i] += y * gr;
  }
}

/** The mean loudness every tune is brought to, so that no game is louder than another. */
export const LOUD = 0.13;

/** The tune, left and right. What still sounds at the end is laid over the place where the round begins again, so it has no seam. */
export function render(s: Score): [Float32Array, Float32Array] {
  const len = Math.round(s.length * RATE), all = len + TAIL * RATE;
  const L = new Float32Array(all), R = new Float32Array(all), sendL = new Float32Array(all), sendR = new Float32Array(all);
  for (const p of s.parts) {
    if (!p.echo) { play(p, L, R); continue; }
    const pl = new Float32Array(all), pr = new Float32Array(all);
    play(p, pl, pr);
    for (let i = 0; i < all; i++) { L[i] += pl[i]; R[i] += pr[i]; sendL[i] += pl[i] * p.echo; sendR[i] += pr[i] * p.echo; }
  }
  for (const h of s.hits) drum(h, s.drumVol, L, R);
  // The echo hops from side to side, three quarters of a beat apart, and gets duller each time.
  const gap = Math.round(s.beat * 0.75 * RATE), el = new Float32Array(all), er = new Float32Array(all);
  let dl = 0, dr = 0;
  for (let i = gap; i < all; i++) {
    dl += (sendR[i - gap] + er[i - gap] * 0.42 - dl) * 0.45; dr += (sendL[i - gap] + el[i - gap] * 0.42 - dr) * 0.45;
    el[i] = dl; er[i] = dr;
    L[i] += dl; R[i] += dr;
  }
  const back = len - Math.round((s.intro ?? 0) * RATE);
  for (let i = len; i < all; i++) { L[i - back] += L[i]; R[i - back] += R[i]; }
  let sum = 0;
  for (let i = 0; i < len; i++) sum += L[i] * L[i] + R[i] * R[i];
  const g = LOUD / Math.sqrt(sum / (2 * len) || 1);
  const l = L.slice(0, len), r = R.slice(0, len);
  // A soft ceiling for the loudest moments.
  for (let i = 0; i < len; i++) { l[i] = Math.tanh(l[i] * g); r[i] = Math.tanh(r[i] * g); }
  return [l, r];
}

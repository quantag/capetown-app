// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Grid } from './player';

/**
 * Our own tracks to mix with, and the sounds of the pads. Nothing is downloaded: a track is computed on the device from
 * the notes below, in a worker, in a second or two. All of them are in A minor or C major and their neighbours, so any
 * two go together, and each begins and ends with bare drums, which is where a DJ blends one into the next.
 */
export interface OwnTrack { id: string; name: string; bpm: number; bars: number }
export const OWN: OwnTrack[] = [
  { id: 'house', name: 'House', bpm: 122, bars: 72 },
  { id: 'disco', name: 'Disco', bpm: 118, bars: 72 },
  { id: 'techno', name: 'Techno', bpm: 130, bars: 72 },
  { id: 'dnb', name: 'Drum and bass', bpm: 174, bars: 96 },
];
export const SOUNDS = ['Horn', 'Siren', 'Laser', 'Riser', 'Drop', 'Clap', 'Cowbell', 'Crash'] as const;

const hz = (k: number) => 440 * 2 ** ((k - 69) / 12);
const TAU = Math.PI * 2;
/** A row of chance numbers that is the same every time. */
const dice = (seed: number) => () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x40000000 - 1; };
type Buf = Float32Array<ArrayBuffer>;
const make = (sr: number, secs: number, f: (t: number, i: number) => number): Buf => { const b = new Float32Array(Math.ceil(sr * secs)); for (let i = 0; i < b.length; i++) b[i] = f(i / sr, i); const e = Math.min(b.length, Math.round(sr * 0.004)); for (let i = 0; i < e; i++) b[b.length - 1 - i] *= i / e; return b; };

// ---------- drums ----------
function drums(sr: number) {
  const falling = (from: number, to: number, fall: number, d: number, click: number, r = dice(7)) => { let p = 0; return make(sr, d * 5, (t) => { p += (to + (from - to) * Math.exp(-t / fall)) / sr; return Math.tanh((Math.sin(TAU * p) * Math.exp(-t / d) + r() * click * Math.exp(-t / 0.002)) * 1.4); }); };
  /** Noise with the low part taken away. */
  const hiss = (d: number, cut: number, seed: number, more?: (t: number) => number) => { const r = dice(seed), k = 1 - Math.exp((-TAU * cut) / sr); let l = 0, m = 0; return make(sr, d * 6, (t) => { l += (r() - l) * k; const x = r() - l; m += (x - m) * k; return (x - m) * 0.6 * Math.exp(-t / d) * (more ? more(t) : 1); }); };
  let p1 = 0, p2 = 0; const sn = dice(31), hk = 1 - Math.exp((-TAU * 900) / sr); let sl = 0;
  return {
    kick: falling(210, 47, 0.024, 0.15, 0.25), hard: falling(290, 45, 0.02, 0.17, 0.45), thump: falling(200, 56, 0.02, 0.085, 0.4),
    // Several hands, not quite together.
    clap: (() => { const r = dice(5), k = 1 - Math.exp((-TAU * 800) / sr), k2 = 1 - Math.exp((-TAU * 3400) / sr); let l = 0, h = 0; return make(sr, 0.42, (t) => { l += (r() - l) * k; h += (r() - l - h) * k2; let e = Math.exp(-Math.max(0, t - 0.03) / 0.07) * (t >= 0.03 ? 1 : 0); for (const s of [0, 0.011, 0.021]) if (t >= s) e += Math.exp(-(t - s) / 0.004); return h * e * 0.95; }); })(),
    snare: make(sr, 0.4, (t) => { p1 += (185 + 90 * Math.exp(-t / 0.02)) / sr; p2 += 330 / sr; const x = sn(); sl += (x - sl) * hk; return Math.tanh(Math.sin(TAU * p1) * 0.7 * Math.exp(-t / 0.06) + Math.sin(TAU * p2) * 0.3 * Math.exp(-t / 0.035) + (x - sl) * 0.75 * Math.exp(-t / 0.085)); }),
    hat: hiss(0.022, 6500, 3), open: hiss(0.12, 6000, 11), shake: hiss(0.035, 4500, 17, (t) => Math.min(1, t / 0.012)), ride: hiss(0.16, 7500, 23), crash: hiss(0.75, 3800, 29),
    rim: make(sr, 0.09, (t) => (Math.sin(TAU * 1720 * t) + Math.sin(TAU * 1130 * t)) * 0.4 * Math.exp(-t / 0.012)),
  };
}
type Kit = ReturnType<typeof drums>;

// ---------- instruments ----------
interface Tone { wave: 'saw' | 'square' | 'sine'; /** Voices beside each other and how far apart, in cents. */ wide?: [number, number]; cut: number; /** How far the filter opens on the stroke, and for how long. */ env: number; fall: number; res?: number; a: number; d: number; s: number; r: number; sub?: number; drive?: number }
/** One note, through a filter with resonance that opens and closes. */
function note(sr: number, k: number, held: number, o: Tone, vol: number, side = 0): Buf {
  const f = hz(k), [m, cents] = o.wide ?? [1, 0], ph = Array.from({ length: m }, (_, i) => (i * 0.37 + side * 0.21) % 1);
  const inc = ph.map((_, i) => (f * 2 ** (((m > 1 ? (i / (m - 1)) * 2 - 1 : 0) * cents + side * 3) / 1200)) / sr);
  let lo = 0, ba = 0, sp = 0, w = 0, e = 0, up = 0; const q = 1 / (o.res ?? 0.8), dr = o.drive ?? 0, level = 1 / Math.sqrt(m);
  const loud = (t: number) => (t < o.a ? t / o.a : t < held ? o.s + (1 - o.s) * Math.exp(-(t - o.a) / o.d) : (o.s + (1 - o.s) * Math.exp(-(held - o.a) / o.d)) * Math.exp(-(t - held) / o.r));
  // The corner of a saw rounded off, or high notes would whistle.
  const c = (u: number, d: number) => (u < d ? 2 * (u / d) - (u / d) ** 2 - 1 : u > 1 - d ? ((u - 1) / d) ** 2 + 2 * ((u - 1) / d) + 1 : 0);
  return make(sr, held + o.r * 5, (t, n) => {
    // The filter and the loudness move every 16 samples, in straight lines between: nobody hears it, and it is much quicker.
    if (n % 16 === 0) { w = 2 * Math.sin(Math.PI * Math.min(0.16, (o.cut + o.env * Math.exp(-t / o.fall)) / sr)); e = loud(t); up = (loud(t + 16 / sr) - e) / 16; }
    let x = 0;
    for (let i = 0; i < m; i++) {
      const p = ph[i], d = inc[i];
      if (o.wave === 'sine') x += Math.sin(TAU * p);
      else { const saw = 2 * p - 1 - c(p, d); if (o.wave === 'saw') x += saw; else { const p5 = p < 0.5 ? p + 0.5 : p - 0.5; x += saw - (2 * p5 - 1 - c(p5, d)); } }
      ph[i] = p + d >= 1 ? p + d - 1 : p + d;
    }
    x *= level;
    if (o.sub) { sp += f / 2 / sr; x += o.sub * Math.sin(TAU * sp); }
    lo += w * ba; ba += w * (x - lo - q * ba); e += up;
    const y = lo * e * vol;
    return dr ? Math.tanh(y * (1 + dr * 4)) / (1 + dr) : y;
  });
}

// ---------- the desk ----------
class Loop {
  readonly L: Buf; readonly R: Buf;
  /** Notes that were computed already: a bass line has forty, but only six sounds. */
  readonly made = new Map<string, Buf>();
  sound(k: number, held: number, o: Tone, vol: number, side = 0): Buf {
    const id = [k, held.toFixed(4), side, o.cut, o.env].join('/'); let b = this.made.get(id);
    if (!b) this.made.set(id, (b = note(this.sr, k, held, o, vol, side)));
    return b;
  }
  constructor(readonly sr: number, readonly bpm: number, readonly bars: number) { const n = Math.round((bars * 240 * sr) / bpm); this.L = new Float32Array(n); this.R = new Float32Array(n); }
  /** Puts a sound at step `s` (sixteenths). What sounds past the end is laid over the beginning: the loop has no seam. */
  put(b: Buf, s: number, vol = 1, pan = 0, b2 = b) {
    const n = this.L.length, at = Math.round((s * 15 * this.sr) / this.bpm), l = vol * Math.min(1, 1 - pan), r = vol * Math.min(1, 1 + pan);
    for (let i = 0, j = at % n; i < b.length; i++) { this.L[j] += b[i] * l; this.R[j] += (b2[i] ?? 0) * r; if (++j === n) j = 0; }
  }
  /** x full, o softer, i light, one letter a sixteenth, repeated over the loop. */
  hits(b: Buf, row: string, vol: number, pan = 0) { const p = row.replace(/\s/g, ''); for (let s = 0; s < this.bars * 16; s++) { const c = p[s % p.length]; if (c !== '.') this.put(b, s, vol * (c === 'x' ? 1 : c === 'o' ? 0.6 : 0.33), pan); } return this; }
  /** An echo that hops from side to side, `steps` sixteenths apart. */
  echo(steps: number, back: number, vol: number) {
    const n = this.L.length, g = Math.round((steps * 15 * this.sr) / this.bpm), l = this.L.slice(), r = this.R.slice(); let x = 0, y = 0;
    for (let k = 1, v = vol; v > 0.02 && k < 12; k++, v *= back) { const a = k % 2 ? r : l, b = k % 2 ? l : r, soft = 0.55 / Math.sqrt(k); for (let i = 0, j = (g * k) % n; i < n; i++) { x += (a[i] - x) * soft; y += (b[i] - y) * soft; this.L[j] += x * v; this.R[j] += y * v; if (++j === n) j = 0; } }
    return this;
  }
}
/** A row of notes: "A1 . A1 - C2 .", "-" holds. */
const KEY: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const keyOf = (s: string) => KEY[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12 * (Number(s[s.length - 1]) + 1);
function line(l: Loop, rows: string[], o: Tone | ((step: number) => Tone), vol: number, pan = 0) {
  const x = rows.join(' ').trim().split(/\s+/), sec = 15 / l.bpm;
  if (x.length !== l.bars * 16) throw new Error(`${x.length} steps for ${l.bars} bars`);
  x.forEach((c, s) => {
    if (c === '.' || c === '-') return;
    let n = 1; while (x[s + n] === '-') n++;
    const t = typeof o === 'function' ? o(s) : o, held = n * sec * 0.92;
    l.put(l.sound(keyOf(c), held, t, vol), s, 1, pan);
  });
  return l;
}
/** A chord for each part of the loop, struck in a rhythm. */
function chords(l: Loop, names: number[][], rhythm: string, o: Tone, vol: number) {
  const r = rhythm.replace(/\s/g, ''), each = (l.bars * 16) / names.length, sec = 15 / l.bpm;
  for (let s = 0; s < l.bars * 16; s++) {
    if (r[s % r.length] !== 'x') continue;
    let n = 1; while (r[(s + n) % r.length] === '-' && (s + n) % each) n++;
    for (const k of names[Math.floor(s / each)]) l.put(l.sound(k, n * sec * 0.9, o, vol, -1), s, 1, 0, l.sound(k, n * sec * 0.9, o, vol, 1));
  }
  return l;
}

interface Part { loop: Loop; /** Makes room for the bass drum. */ duck?: number }
/** What plays when: the first letter of each part, eight bars a word. `>` before a word: a riser leads into the next one. */
interface Plan { parts: Record<string, Part>; plan: string; kick: string }
const Am7 = [57, 60, 64, 67], Fmaj = [53, 57, 60, 64], Cmaj = [55, 60, 64, 71], G6 = [55, 59, 62, 64], Dm7 = [53, 57, 60, 62], Em7 = [55, 59, 62, 64];

const PLANS: Record<string, (sr: number, bpm: number, d: Kit) => Plan> = {
  house: (sr, bpm, d) => {
    const L = (n: number) => new Loop(sr, bpm, n);
    const bass: Tone = { wave: 'saw', cut: 180, env: 900, fall: 0.07, res: 1.3, a: 0.003, d: 0.2, s: 0.5, r: 0.03, sub: 0.6 };
    return { kick: 'K', plan: 'KH KHCB KHCBS >HSP KHCBSA KHCBSA >SPA KHCBSA KHB', parts: {
      K: { loop: L(1).hits(d.kick, 'x...x...x...x...', 0.8) },
      H: { loop: L(1).hits(d.open, '..x...x...x...x.', 0.32, 0.12).hits(d.shake, 'oixioixioixioixi', 0.2, -0.3) },
      C: { loop: L(2).hits(d.clap, '....x.......x... ....x.......x..o', 0.5).hits(d.rim, '...x......x..... ...x.....x....x.', 0.16, 0.35) },
      B: { duck: 0.55, loop: line(L(4), ['A1 . . A1 . . A2 . . A1 . . G1 . A1 .', 'F1 . . F1 . . F2 . . F1 . . E1 . F1 .', 'C2 . . C2 . . C2 . . G1 . . B1 . C2 .', 'G1 . . G1 . . G2 . . G1 . . G1 . G#1 .'], bass, 0.42) },
      S: { duck: 0.5, loop: chords(L(4), [Am7, Fmaj, Cmaj, G6], '..x..x....x..x..', { wave: 'saw', wide: [2, 9], cut: 500, env: 2600, fall: 0.09, res: 1.2, a: 0.003, d: 0.12, s: 0.2, r: 0.07 }, 0.09).echo(3, 0.45, 0.35) },
      P: { duck: 0.6, loop: chords(L(4), [Am7, Fmaj, Cmaj, G6], 'x---------------', { wave: 'saw', wide: [3, 14], cut: 750, env: 0, fall: 1, a: 0.35, d: 1, s: 0.9, r: 0.3 }, 0.055) },
      A: { duck: 0.3, loop: line(L(4), ['E5 . . C5 . . A4 . . . C5 . E5 . G5 .', 'F5 . . C5 . . A4 . . . C5 . A5 . G5 .', 'E5 . . D5 . . C5 . . . G4 . C5 . D5 .', 'D5 . . B4 . . G4 . . . B4 . D5 . . .'], { wave: 'square', cut: 1400, env: 2500, fall: 0.06, a: 0.002, d: 0.14, s: 0.1, r: 0.08 }, 0.1, 0.1).echo(3, 0.5, 0.5) },
    } };
  },
  disco: (sr, bpm, d) => {
    const L = (n: number) => new Loop(sr, bpm, n);
    const row = (a: string, b: string, n: string) => `${a} . ${b} . ${a} . ${b} . ${a} . ${b} . ${a} . ${b} ${n}`;
    return { kick: 'K', plan: 'KH KHCB KHCBG KHCBGS >HGS KHCBGSL KHCBGSL KHCBG KHB', parts: {
      K: { loop: L(1).hits(d.thump, 'x...x...x...x...', 0.85) },
      H: { loop: L(1).hits(d.hat, 'xio.xio.xio.xio.', 0.3, 0.15).hits(d.open, '..x...x...x...x.', 0.26, 0.15) },
      C: { loop: L(2).hits(d.snare, '....x.......x... ....x.......x.io', 0.42).hits(d.clap, '....x.......x...', 0.22) },
      B: { duck: 0.2, loop: line(L(4), [row('D2', 'D3', 'E2'), row('G1', 'G2', 'B1'), row('C2', 'C3', 'B1'), row('A1', 'A2', 'C2')], { wave: 'saw', cut: 260, env: 1500, fall: 0.05, res: 1.1, a: 0.002, d: 0.13, s: 0.35, r: 0.025, sub: 0.35 }, 0.34) },
      G: { loop: chords(L(4), [Dm7.map((k) => k + 12), G6.map((k) => k + 12), Cmaj.map((k) => k + 12), Am7.map((k) => k + 12)], '..x..xx...x.x.x.', { wave: 'saw', cut: 1300, env: 3500, fall: 0.03, res: 2, a: 0.001, d: 0.035, s: 0.02, r: 0.02 }, 0.13).echo(3, 0.3, 0.2) },
      S: { duck: 0.25, loop: chords(L(4), [Dm7, G6, Cmaj, Am7].map((c) => c.map((k) => k + 12)), 'x---------------', { wave: 'saw', wide: [3, 12], cut: 2400, env: 0, fall: 1, a: 0.12, d: 1, s: 0.85, r: 0.15 }, 0.032) },
      L: { loop: line(L(4), ['A4 - . C5 - . D5 - - - . . F5 . E5 .', 'D5 - . B4 - . G4 - - - . . . . B4 .', 'C5 - . E5 - . G5 - - - . . E5 . D5 .', 'C5 - . A4 - . E5 - - - . . . . . .'], { wave: 'square', wide: [2, 8], cut: 1800, env: 1500, fall: 0.2, a: 0.01, d: 0.3, s: 0.6, r: 0.06 }, 0.09, -0.1).echo(4, 0.4, 0.35) },
    } };
  },
  techno: (sr, bpm, d) => {
    const L = (n: number) => new Loop(sr, bpm, n);
    // The filter of the acid line opens and closes over four bars.
    const acid = (s: number): Tone => ({ wave: 'saw', cut: 260 + 420 * (1 - Math.cos((TAU * s) / 64)), env: s % 3 ? 1100 : 2600, fall: 0.06, res: 5, a: 0.002, d: 0.12, s: 0.25, r: 0.02, drive: 0.5 });
    return { kick: 'K', plan: 'KH KHR KHRT KHRTC >TZH KHRTCZ KHRTCZ KHRZ KH', parts: {
      K: { loop: L(1).hits(d.hard, 'x...x...x...x...', 0.8) },
      H: { loop: L(1).hits(d.hat, 'i.xii.xii.xii.xi', 0.32, 0.2).hits(d.open, '..x...x...x...x.', 0.24) },
      R: { duck: 0.85, loop: line(L(1), ['. . A1 A1 . . A1 A1 . . A1 A1 . . A1 G1'], { wave: 'saw', cut: 150, env: 250, fall: 0.08, a: 0.003, d: 0.2, s: 0.6, r: 0.03, sub: 0.7 }, 0.42) },
      T: { duck: 0.35, loop: line(L(4), ['A2 A2 . A3 A2 . C3 . A2 A2 . G2 A2 . E3 D3', 'A2 A2 . A3 A2 . C3 . A2 A2 . G2 A2 . D3 C3', 'A2 A2 . A3 A2 . C3 . A2 A2 . G2 E3 . G3 E3', 'A2 A2 . A3 A2 . D3 . C3 C3 . A2 G2 . E2 G2'], acid, 0.17).echo(3, 0.35, 0.25) },
      C: { loop: L(2).hits(d.clap, '....x.......x...', 0.42).hits(d.rim, '..x..x....x..... ..x..x....x..x..', 0.2, -0.3).hits(d.ride, 'x.x.x.x.x.x.x.x.', 0.12, 0.3) },
      Z: { duck: 0.5, loop: chords(L(4), [[57, 64, 69], [57, 65, 69]], 'x..x..x.........', { wave: 'saw', wide: [3, 16], cut: 600, env: 2200, fall: 0.12, res: 1.5, a: 0.003, d: 0.16, s: 0.15, r: 0.12 }, 0.08).echo(3, 0.6, 0.6) },
    } };
  },
  dnb: (sr, bpm, d) => {
    const L = (n: number) => new Loop(sr, bpm, n);
    return { kick: 'K', plan: 'KH KHN >KHNP PN >PNA KHNBA KHNBA KHNBPA >PA KHNBA KHNBPA KHN', parts: {
      K: { loop: L(2).hits(d.thump, 'x.........x..... x.........x..x..', 0.9) },
      H: { loop: L(2).hits(d.hat, 'x.o.x.oix.o.x.oi', 0.26, 0.15).hits(d.ride, 'x...x...x...x...', 0.1, -0.2).hits(d.shake, '.i.i.i.i.i.i.i.i', 0.16, -0.3) },
      N: { loop: L(2).hits(d.snare, '....x.......x... ....x..i.i..x..i', 0.62) },
      B: { duck: 0.5, loop: line(L(4), ['E1 - - - - - . . . . E1 - - . G1 -', 'E1 - - - - - . . . . B1 - A1 - G1 -', 'C2 - - - - - . . . . C2 - - . B1 -', 'A1 - - - - - . . . . G1 - - - F#1 -'], { wave: 'saw', wide: [2, 22], cut: 200, env: 300, fall: 0.3, res: 1.6, a: 0.005, d: 0.4, s: 0.8, r: 0.04, sub: 0.9, drive: 0.4 }, 0.38) },
      P: { duck: 0.25, loop: chords(L(8), [Em7, [52, 55, 59, 64], [52, 55, 60, 64], [54, 57, 62, 66]], 'x--------------- ----------------', { wave: 'saw', wide: [3, 13], cut: 1100, env: 0, fall: 1, a: 0.4, d: 1, s: 0.9, r: 0.4 }, 0.055) },
      A: { loop: line(L(4), ['B4 . . E5 . . G5 . . . F#5 . E5 . . .', 'B4 . . D5 . . E5 . . . . . . . . .', 'G4 . . C5 . . E5 . . . D5 . C5 . . .', 'A4 . . D5 . . F#5 . . . E5 . D5 . . .'], { wave: 'sine', wide: [2, 6], cut: 6000, env: 0, fall: 1, a: 0.002, d: 0.22, s: 0.05, r: 0.15 }, 0.17).echo(6, 0.55, 0.6) },
    } };
  },
};

export function compose(id: string, sr: number): { left: Buf; right: Buf; grid: Grid } {
  const own = OWN.find((o) => o.id === id); if (!own) throw new Error('no such track');
  const kit = drums(sr), { parts, plan, kick } = PLANS[id](sr, own.bpm, kit), words = plan.split(' '), bar = (240 * sr) / own.bpm, n = Math.round(words.length * 8 * bar);
  if (words.length * 8 !== own.bars) throw new Error(`${id}: ${words.length * 8} bars`);
  const L = new Float32Array(n + sr * 2), R = new Float32Array(n + sr * 2);
  // Makes room for each stroke of the bass drum, and swells back until the next one.
  const beat = bar / 4, dip = new Float32Array(Math.ceil(beat) + 1); for (let i = 0; i < dip.length; i++) dip[i] = Math.max(0, 1 - i / (beat * 0.75)) ** 1.5;
  words.forEach((w, k) => {
    const from = Math.round(k * 8 * bar), to = Math.round((k + 1) * 8 * bar), hasKick = w.includes(kick);
    for (const c of w.replace('>', '')) {
      const p = parts[c], a = p.loop.L, b = p.loop.R, m = a.length, duck = hasKick ? p.duck ?? 0 : 0;
      // The last bar before a change drops the bass drum: the ear hears that something is coming.
      const end = c === kick && k < words.length - 1 ? to - Math.round(bar) : to;
      for (let i = from; i < end; i++) { const j = (i - from) % m, g = duck ? 1 - duck * dip[Math.floor((i - from) % beat)] : 1; L[i] += a[j] * g; R[i] += b[j] * g; }
    }
    if (k && !w.startsWith('>')) for (let i = 0; i < kit.crash.length && from + i < L.length; i++) { L[from + i] += kit.crash[i] * 0.2; R[from + i] += kit.crash[Math.max(0, i - 200)] * 0.2; }
    if (w.startsWith('>')) { const rise = riser(sr, (8 * bar) / sr), at = to - rise.length; for (let i = 0; i < rise.length; i++) { L[at + i] += rise[i] * 0.16; R[at + i] += rise[Math.max(0, i - 300)] * 0.16; } }
  });
  let top = 0; for (let i = 0; i < L.length; i++) { L[i] = Math.tanh(L[i] * 0.95); R[i] = Math.tanh(R[i] * 0.95); top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); }
  return { left: L, right: R, grid: { bpm: own.bpm, first: 0 } };
}

const riser = (sr: number, secs: number): Buf => { const r = dice(41); let lo = 0, ba = 0; return make(sr, secs, (t) => { const u = t / secs, w = 2 * Math.sin(Math.PI * Math.min(0.16, (300 * 2 ** (u * 4.7)) / sr)); lo += w * ba; ba += w * (r() - lo - 0.5 * ba); return ba * 0.55 * u ** 1.6; }); };

/** The sounds of the pads, in the order of SOUNDS. */
export function padSounds(sr: number): Buf[] {
  const kit = drums(sr); let p = 0, q = 0, z = 0;
  const horn: Tone = { wave: 'saw', wide: [3, 18], cut: 2600, env: 1500, fall: 0.05, res: 1.4, a: 0.012, d: 0.3, s: 0.9, r: 0.05, drive: 0.5 };
  const blow = new Loop(sr, 120, 1); for (const [s, d] of [[0, 0.1], [1.3, 0.1], [2.6, 0.1], [4, 0.75]]) for (const k of [70, 74]) blow.put(note(sr, k, d, horn, 0.2), s);
  return [
    blow.L.slice(0, Math.round(sr * 1.6)),
    make(sr, 2.4, (t) => { p += (720 + 420 * Math.sin(TAU * 2.1 * t)) / sr; return (Math.sin(TAU * p) + 0.3 * Math.sin(TAU * 3 * p)) * 0.34 * Math.min(1, t * 60) * Math.min(1, (2.4 - t) * 4); }),
    make(sr, 0.45, (t) => { q += (140 + 3200 * Math.exp(-t / 0.07)) / sr; return (((q % 1) * 2 - 1) * 0.35 + Math.sin(TAU * q) * 0.35) * Math.exp(-t / 0.16); }),
    riser(sr, 4),
    make(sr, 2.6, (t) => { z += (38 + 90 * Math.exp(-t / 0.5)) / sr; return Math.tanh(Math.sin(TAU * z) * 1.6) * 0.75 * Math.exp(-t / 0.9); }),
    kit.clap,
    make(sr, 0.5, (t) => (Math.sign(Math.sin(TAU * 562 * t)) + Math.sign(Math.sin(TAU * 845 * t))) * 0.2 * (Math.exp(-t / 0.02) + 0.5 * Math.exp(-t / 0.12))),
    kit.crash,
  ];
}

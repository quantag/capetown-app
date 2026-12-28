// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Which note sounds: the pitch of a short piece of sound from the microphone. Plain numbers in and out, so that it is
 * tested without a browser (test/tuner.test.ts).
 *
 * The way is the one of McLeod and Wyvill ("A smarter way to find pitch", 2005): the piece is laid over a copy of
 * itself that is shifted more and more; where the two fit again, one period of the string has passed. Of the places
 * that fit, the first good one is taken and not the best one: a string has strong overtones, and the best fit is often
 * two or three periods away, which would name the note an octave too low.
 */
export interface Heard {
  /** Hertz. */
  hz: number;
  /** How well the sound repeats, 0..1. A plucked string is above 0.9, speech and noise below. */
  clear: number;
  /** Loudness of the piece, 0..1. */
  level: number;
}

/** Quieter than this is the room, not an instrument. */
export const QUIET = 0.008;
/** Less regular than this is not taken for a note. */
export const CLEAR = 0.86;
/** Of the places that fit, the first one that is this near to the best. */
const FIRST = 0.9;

/**
 * The pitch of `x` (samples at `rate` per second), looked for between `low` and `high` hertz. Null when there is no
 * clear note: silence, noise, or a note outside of the range. `x` should hold at least two and a half periods of `low`.
 */
export function pitch(x: Float32Array, rate: number, low = 60, high = 2200): Heard | null {
  const n = x.length;
  let sum = 0, mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  for (let i = 0; i < n; i++) { const v = x[i] - mean; sum += v * v; }
  const level = Math.sqrt(sum / n);
  if (!(level >= QUIET)) return null;
  // Looked for from far above `high` too: a note up there would otherwise be taken for a low one that it fits into several times.
  const from = Math.max(2, Math.floor(rate / Math.max(high, 6000))), to = Math.min(n >> 1, Math.ceil(rate / low) + 1);
  if (to <= from + 1) return null;
  // d[t]: how well the piece fits itself shifted by t, -1..1.
  const d = new Float32Array(to + 1);
  let m = 2 * sum;
  for (let t = 1; t <= to; t++) {
    const a = x[t - 1] - mean, b = x[n - t] - mean;
    m -= a * a + b * b;
    let r = 0;
    for (let i = 0, e = n - t; i < e; i++) r += (x[i] - mean) * (x[i + t] - mean);
    d[t] = m > 0 ? (2 * r) / m : 0;
  }
  // The top of every hill above zero, after the first fall below it (with no shift the piece always fits itself).
  const tops: number[] = [];
  let t = 1;
  while (t < to && d[t] > 0) t++;
  let best = -1;
  for (; t < to; t++) {
    if (d[t] <= 0) { if (best >= from) tops.push(best); best = -1; continue; }
    if (d[t] > d[t - 1] && d[t] >= d[t + 1] && (best < 0 || d[t] > d[best])) best = t;
  }
  if (best >= from) tops.push(best);
  if (!tops.length) return null;
  let top = 0;
  for (const p of tops) top = Math.max(top, d[p]);
  if (top < CLEAR) return null;
  const at = tops.find((p) => d[p] >= FIRST * top)!;
  // Between the samples: the top of the curve through the place and its two neighbours.
  const a = d[at - 1], b = d[at], c = d[at + 1], bend = a - 2 * b + c, off = bend < 0 ? (0.5 * (a - c)) / bend : 0;
  const period = at + Math.max(-1, Math.min(1, off));
  const hz = rate / period;
  if (!(hz >= low * 0.97 && hz <= high * 1.03)) return null;
  return { hz, clear: Math.min(1, b - (bend < 0 ? (0.25 * (a - c) * off) : 0)), level: Math.min(1, level) };
}

/** The middle one of the last readings, in cents around `ref`: one wrong reading in a row moves nothing. */
export function steady(list: number[]): number {
  const s = [...list].sort((p, q) => p - q), k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

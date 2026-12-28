// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Grid } from './player';

/**
 * Looks through a track once: how loud it is, its picture, and where its beats lie. Plain numbers, in a worker
 * (work.ts). The beat is found for music with a steady tempo, as dance music has; a band that gets faster and slower
 * gets one middle tempo, and the person can correct both the tempo and the place of the first beat by hand.
 */
/** Columns of the picture in a second. */
export const COLS = 150;
/** The picture: for every column how strong the low, middle and high notes are, 0 to 255. */
export interface Wave { low: Uint8Array; mid: Uint8Array; high: Uint8Array }
export interface Found { wave: Wave; /** Makes tracks about equally loud. */ gain: number; grid: Grid | null; seconds: number }

const LOUD = 0.17;

export function analyse(left: Float32Array, right: Float32Array | undefined, sr: number, known?: Grid): Found {
  const n = left.length, seconds = n / sr, cols = Math.max(1, Math.ceil(seconds * COLS)), per = sr / COLS;
  const low = new Uint8Array(cols), mid = new Uint8Array(cols), high = new Uint8Array(cols);
  const eL = new Float32Array(cols), eM = new Float32Array(cols), eH = new Float32Array(cols);
  const k1 = 1 - Math.exp((-2 * Math.PI * 160) / sr), k2 = 1 - Math.exp((-2 * Math.PI * 2600) / sr);
  let a = 0, b = 0, c = 0, d = 0, sum = 0, heard = 0;
  for (let q = 0, i = 0; q < cols; q++) {
    const end = Math.min(n, Math.round((q + 1) * per)), from = i;
    let pl = 0, pm = 0, ph = 0, sl = 0, sm = 0, sh = 0, all = 0;
    for (; i < end; i++) {
      const x = right ? (left[i] + right[i]) * 0.5 : left[i];
      a += (x - a) * k1; b += (a - b) * k1; c += (x - c) * k2; d += (c - d) * k2;
      const lo = b, hi = x - d, me = d - b;
      const u = Math.abs(lo), v = Math.abs(me), w = Math.abs(hi);
      if (u > pl) pl = u; if (v > pm) pm = v; if (w > ph) ph = w;
      sl += lo * lo; sm += me * me; sh += hi * hi; all += x * x;
    }
    const m = Math.max(1, i - from);
    low[q] = Math.min(255, pl * 300); mid[q] = Math.min(255, pm * 300); high[q] = Math.min(255, ph * 300);
    eL[q] = sl / m; eM[q] = sm / m; eH[q] = sh / m;
    // Silence and quiet passages do not count for the loudness.
    if (all / m > 0.0004) { sum += all / m; heard++; }
  }
  const rms = Math.sqrt(sum / Math.max(1, heard));
  return { wave: { low, mid, high }, gain: rms > 0 ? Math.max(0.35, Math.min(2.5, LOUD / rms)) : 1, seconds, grid: known ?? beats(eL, eM, eH) };
}

/** How much louder each column begins than the one before, above what is usual around it. */
function rises(e: Float32Array): Float32Array {
  const n = e.length, out = new Float32Array(n), W = Math.round(COLS * 0.25);
  let top = 1e-9; for (const x of e) if (x > top) top = x;
  let last = 0;
  for (let i = 0; i < n; i++) { const x = Math.log1p((e[i] / top) * 1000); out[i] = Math.max(0, x - last); last = x; }
  // The middle of the neighbours taken off: what is left are the strokes.
  const soft = new Float32Array(n); let run = 0;
  for (let i = 0; i < n + W; i++) { if (i < n) run += out[i]; if (i - 2 * W - 1 >= 0) run -= out[i - 2 * W - 1]; if (i - W >= 0 && i - W < n) soft[i - W] = run / (2 * W + 1); }
  for (let i = 0; i < n; i++) out[i] = Math.max(0, out[i] - soft[i]);
  return out;
}

export const BPM_MIN = 60, BPM_MAX = 200;
function beats(eL: Float32Array, eM: Float32Array, eH: Float32Array): Grid | null {
  const n = eL.length;
  if (n < COLS * 6) return null;
  const rl = rises(eL), rm = rises(eM), rh = rises(eH), o = new Float32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) { o[i] = rl[i] * 1.3 + rm[i] + rh[i] * 0.7; total += o[i]; }
  if (total < n * 0.005) return null;

  // First roughly: at which distance does the row of strokes look most like itself?
  const lagMax = Math.ceil((60 / BPM_MIN) * COLS) * 4 + 4, ac = new Float32Array(lagMax + 1), stride = n > COLS * 240 ? 2 : 1;
  for (let lag = 20; lag <= lagMax && lag < n; lag++) { let s = 0; for (let i = 0; i + lag < n; i += stride) s += o[i] * o[i + lag]; ac[lag] = s / (n - lag); }
  const at = (x: number) => { const i = Math.floor(x), f = x - i; return i + 1 <= lagMax ? ac[i] * (1 - f) + ac[i + 1] * f : 0; };
  let best = 0, bpm = 120;
  for (let t = BPM_MIN; t <= BPM_MAX; t += 0.25) {
    const lag = (60 / t) * COLS;
    const s = (at(lag) + 0.7 * at(lag * 2) + 0.8 * at(lag * 4)) * Math.exp(-0.5 * (Math.log2(t / 124) / 0.55) ** 2);
    if (s > best) { best = s; bpm = t; }
  }
  if (!best) return null;

  // Then finely: over the whole track, how well do the strokes fall on a beat of exactly this tempo?
  const pull = (t: number) => {
    let s = 0;
    for (const [h, w] of [[1, 1], [2, 0.6], [4, 0.4]]) {
      const turn = (2 * Math.PI * h * t) / 60 / COLS, cr = Math.cos(turn), sr = Math.sin(turn);
      let c = 1, q = 0, re = 0, im = 0;
      for (let i = 0; i < n; i++) { re += o[i] * c; im += o[i] * q; const x = c * cr - q * sr; q = c * sr + q * cr; c = x; }
      s += w * Math.hypot(re, im);
    }
    return s;
  };
  const search = (mid: number, span: number, step: number) => { let top = -1, is = mid; for (let t = mid - span; t <= mid + span + 1e-9; t += step) { const s = pull(t); if (s > top) { top = s; is = t; } } return { top, is }; };
  const wide = 60 / (n / COLS);
  let f = search(bpm, 1.6, Math.min(0.1, wide / 4)); f = search(f.is, wide / 4, wide / 40); f = search(f.is, wide / 40, wide / 400);
  bpm = f.is;
  // Nearly all dance music has a whole number of beats a minute: taken when it fits as well.
  const whole = Math.round(bpm); if (Math.abs(whole - bpm) < 0.08 && pull(whole) > f.top * 0.985) bpm = whole;

  // Where the beat lies: the loudness of the whole track laid over one beat. Where it leaps up, a stroke begins.
  const top = (e: Float32Array) => { let t = 1e-9; for (const x of e) if (x > t) t = x; return t; }, tl = top(eL), tm = top(eM);
  const hl = eL.map((x) => Math.sqrt(x / tl)), hm = eM.map((x) => Math.sqrt(x / tm));
  const BINS = 96, beat = (60 / bpm) * COLS, sum = new Float32Array(BINS), many = new Float32Array(BINS), strokes = new Float32Array(BINS);
  for (let i = 0; i < n; i++) { const k = Math.floor((((i + 0.5) / beat) % 1) * BINS) % BINS; sum[k] += hl[i] + hm[i]; many[k]++; strokes[k] += rl[i] + rm[i] + rh[i] * 0.3; }
  const ring = (k: number) => (k + 2 * BINS) % BINS, loud = (k: number) => sum[ring(k)] / Math.max(1, many[ring(k)]);
  const W = 5, leap = Array.from({ length: BINS }, (_, k) => { let x = 0; for (let j = 0; j < W; j++) x += loud(k + j) - loud(k - 1 - j); return Math.max(0, x / W); });
  const most = Math.max(...leap), HALF = BINS / 2;
  if (!(most > 0)) return null;
  // A beat and the middle between two are looked at together: drum and bass has its drum and its snare there. Of the
  // two the stronger is the beat, which is not mistaken for a single loud stroke beside the rhythm.
  let bin = 0, best2 = -1;
  for (let k = 0; k < HALF; k++) { const x = leap[k], y = leap[k + HALF], s = Math.sqrt(Math.max(x, most * 0.04) * Math.max(y, most * 0.04)) + 0.02 * Math.max(x, y); if (s > best2) { best2 = s; bin = x >= y ? k : k + HALF; } }
  const weak = leap[ring(bin + HALF)];
  // To the very stroke: the middle of the strokes near that place.
  let near = bin, peak = -1; for (let k = -5; k <= 5; k++) { const s = strokes[ring(bin + k)]; if (s > peak) { peak = s; near = bin + k; } }
  let w = 0, m = 0; for (let k = -3; k <= 3; k++) { w += strokes[ring(near + k)]; m += strokes[ring(near + k)] * k; }
  let phase = (((near + 0.5 + (w ? m / w : 0)) / BINS) * beat + beat) % beat, step = beat;
  // A slow beat that is as strong in its middle is a fast one: drum and bass is counted at 174, not at 87.
  if (bpm < 92 && weak > leap[bin] * 0.5) { bpm *= 2; step = beat / 2; phase %= step; }
  // Which of four beats is the first of the bar: the one with the strongest strokes.
  const four = [0, 0, 0, 0];
  for (let k = 0, x = phase; x < n - 2; x += step, k++) { const i = Math.round(x); let s = 0; for (let j = 0; j < 4; j++) s += (hl[i + j] ?? 0) * 2 + (hm[i + j] ?? 0) - (hl[i - 2 - j] ?? 0) * 2 - (hm[i - 2 - j] ?? 0); four[k % 4] += s; }
  const one = four.indexOf(Math.max(...four));
  // A stroke is seen in the column in which it begins; on average it began half a column before its middle.
  return { bpm: Math.round(bpm * 1000) / 1000, first: Math.max(0, (phase + one * step - 0.5) / COLS) };
}

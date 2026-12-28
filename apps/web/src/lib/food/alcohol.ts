// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ageOf, type Me } from './body';

/**
 * A rough estimate of the alcohol in the blood after drinks, in grams per litre (per mille).
 *
 * It is Widmark's reckoning (1932): the alcohol spreads through the water of the body and the liver takes away a
 * fixed amount each hour. The body's water comes from Watson's formula (1980) when height and age are known, else
 * from Widmark's shares of the body weight (0.68 for men, 0.55 for women). A drink is taken to reach the blood
 * evenly over 45 minutes.
 *
 * People differ a lot from this: by food in the stomach, the liver, the kind of drink, medicines. So three courses
 * are reckoned: a middle one (0.15 g/l taken away each hour, a tenth of the alcohol never reaching the blood), a low
 * one (0.20 and a fifth) and a high one (0.10 and nothing lost). What the tool shows as "until when" is the high
 * one: it errs to the careful side. Nothing here measures anything; it can never say that somebody may drive.
 */
export interface Sip { t: number; grams: number }
export interface Course {
  /** Per mille now: the middle estimate and the span around it. */
  now: number; low: number; high: number;
  /** When the high course is at nothing again, in ms; undefined when it already is. */
  clear?: number;
  /** When the high course falls under `limit` for the last time; undefined when it is under it and stays. */
  under?: number;
  /** The highest point of the middle course and when. */
  top: number; topAt: number;
  /** The middle and the high course, a point every ten minutes from the first drink until clear. */
  line: { t: number; mid: number; high: number }[];
}
const SOAK_MS = 45 * 60_000, STEP_MS = 60_000, AHEAD_MS = 48 * 3_600_000;

/** Litres of water in the body. */
export function water(me: Me, now = new Date()): number {
  const kg = me.kg ?? (me.sex === 'f' ? 65 : 80), age = ageOf(me, now);
  if (me.cm && me.sex === 'm' && age !== undefined) return 2.447 - 0.09516 * age + 0.1074 * me.cm + 0.3362 * kg;
  if (me.cm && me.sex === 'f') return -2.097 + 0.1069 * me.cm + 0.2466 * kg;
  // Widmark's share of the weight, as water: blood is about 80.6% water and a litre of it weighs 1.055 kg.
  return ((me.sex === 'm' ? 0.68 : me.sex === 'f' ? 0.55 : 0.6) * kg * 0.806) / 1.055;
}

function run(sips: Sip[], litres: number, kept: number, perHour: number, from: number, until: number): Float64Array {
  const n = Math.ceil((until - from) / STEP_MS) + 1, out = new Float64Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) {
    const t = from + i * STEP_MS;
    for (const s of sips) if (t > s.t && t <= s.t + SOAK_MS) c += (s.grams * kept * 0.806) / litres / (SOAK_MS / STEP_MS);
    c = Math.max(0, c - perHour / 60);
    out[i] = c;
  }
  return out;
}

/** The course of the alcohol from these drinks, seen at `at`. Null: no alcohol was drunk. */
export function course(sips: Sip[], me: Me, at: number, limit?: number): Course | null {
  const list = sips.filter((s) => s.grams > 0 && Number.isFinite(s.t) && s.t <= at + SOAK_MS).sort((a, b) => a.t - b.t);
  if (!list.length) return null;
  const from = list[0].t, until = Math.max(at, list[list.length - 1].t) + AHEAD_MS, litres = water(me, new Date(at));
  const mid = run(list, litres, 0.9, 0.15, from, until), low = run(list, litres, 0.8, 0.2, from, until), high = run(list, litres, 1, 0.1, from, until);
  const i = Math.min(mid.length - 1, Math.max(0, Math.round((at - from) / STEP_MS)));
  // The last minute at which the high course is still above a level, seen from the end.
  const lastOver = (level: number): number | undefined => { for (let k = high.length - 1; k >= i; k--) if (high[k] > level) return from + (k + 1) * STEP_MS; return undefined; };
  let top = 0, topAt = from;
  mid.forEach((c, k) => { if (c > top) { top = c; topAt = from + k * STEP_MS; } });
  const clear = lastOver(0.005), end = Math.min(mid.length - 1, Math.round(((clear ?? at) - from) / STEP_MS) + 10), line: Course['line'] = [];
  for (let k = 0; k <= end; k += 10) line.push({ t: from + k * STEP_MS, mid: mid[k], high: high[k] });
  return { now: mid[i], low: low[i], high: high[i], ...(clear ? { clear } : {}), ...(limit !== undefined && lastOver(limit) ? { under: lastOver(limit) } : {}), top, topAt, line };
}

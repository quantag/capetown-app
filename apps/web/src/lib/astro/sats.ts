// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ecfToLookAngles, eciToEcf, gstime, jday, json2satrec, propagate, shadowFraction, sunPos } from 'satellite.js';
import { STATIONS, type Sat } from './orbits';
import type { Where } from './sky';

/**
 * Satellites that the eye can see: where they are over a place, and when they pass. Their orbits come from our server
 * (which has them from CelesTrak); the place is never sent, the passes are worked out on the device (satellite.js, MIT).
 */
export { isOrbits, isSat, nameOf, SATS_MAX, STATIONS, type Orbits, type Sat } from './orbits';

type Rec = ReturnType<typeof json2satrec>;
const recs = new WeakMap<Sat, Rec | null>();
function rec(s: Sat): Rec | null {
  let r = recs.get(s);
  if (r === undefined) {
    try {
      r = json2satrec({ OBJECT_NAME: s.name, OBJECT_ID: '', EPOCH: s.epoch, MEAN_MOTION: s.mm, ECCENTRICITY: s.ecc, INCLINATION: s.inc, RA_OF_ASC_NODE: s.node, ARG_OF_PERICENTER: s.peri, MEAN_ANOMALY: s.anom, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U', NORAD_CAT_ID: s.id, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 0, BSTAR: s.bstar, MEAN_MOTION_DOT: s.dot, MEAN_MOTION_DDOT: s.ddot } as any);
      if ((r as any).error) r = null;
    } catch { r = null; }
    recs.set(s, r);
  }
  return r;
}
/** Days since the orbit was measured. After two weeks a low satellite can be minutes away from where this says. */
export const ageDays = (s: Sat, t: number): number => (t - Date.parse(`${s.epoch}Z`)) / 86_400_000;

const R = Math.PI / 180;
export interface Look { alt: number; az: number; /** km from the place. */ range: number; /** The Sun shines on it. */ lit: boolean; /** km over the ground. */ height: number }
/** Where a satellite is over a place. Null: its orbit cannot be worked out for that time. */
export function look(s: Sat, w: Where, t: number): Look | null {
  const r = rec(s);
  if (!r) return null;
  const date = new Date(t), pv = propagate(r, date);
  if (!pv || !pv.position || typeof pv.position !== 'object') return null;
  const p = pv.position, g = gstime(date);
  if (!Number.isFinite(p.x + p.y + p.z)) return null;
  const a = ecfToLookAngles({ latitude: w.lat * R, longitude: w.lon * R, height: 0 }, eciToEcf(p, g));
  const sun = sunPos(jday(date)).rsun;
  return { alt: a.elevation / R, az: ((a.azimuth / R) + 360) % 360, range: a.rangeSat, lit: shadowFraction(sun, p) < 0.5, height: Math.hypot(p.x, p.y, p.z) - 6371 };
}

export interface Pass {
  sat: Sat;
  /** When it can first be seen, when it stands highest, when it is last seen. */ start: number; top: number; end: number;
  startAz: number; topAz: number; endAz: number; topAlt: number;
  /** It fades into the Earth's shadow before it sets, or comes out of it after it rose. */ fades: boolean; appears: boolean;
}
const STEP = 20_000, MIN_ALT = 10;
/**
 * The passes of one satellite that the eye can see from a place: it stands 10 degrees or more over the horizon, the Sun
 * shines on it, and the sky is dark enough (`sunAlt` gives the Sun's altitude; darker than -6 counts).
 */
export function passes(s: Sat, w: Where, from: number, days: number, sunAlt: (t: number) => number, minTop = 20): Pass[] {
  const out: Pass[] = [], until = from + days * 86_400_000;
  let run: { t: number; l: Look }[] = [], dark = false, darkAt = -Infinity;
  const close = () => {
    if (run.length >= 2) {
      let top = run[0];
      for (const x of run) if (x.l.alt > top.l.alt) top = x;
      if (top.l.alt >= minTop) out.push({ sat: s, start: run[0].t, top: top.t, end: run[run.length - 1].t, startAz: run[0].l.az, topAz: top.l.az, endAz: run[run.length - 1].l.az, topAlt: top.l.alt, appears: run[0].l.alt > MIN_ALT + 3, fades: run[run.length - 1].l.alt > MIN_ALT + 3 });
    }
    run = [];
  };
  for (let t = from; t < until; t += STEP) {
    const l = look(s, w, t);
    if (!l) { close(); continue; }
    // Far under the horizon it cannot come up within the next minutes: step on faster.
    if (l.alt < -25) { close(); t += 4 * STEP; continue; }
    if (l.alt < MIN_ALT || !l.lit) { close(); continue; }
    // The Sun moves slowly: asked once in five minutes.
    if (t - darkAt >= 300_000) { dark = sunAlt(t) < -6; darkAt = t; }
    if (!dark) { close(); continue; }
    run.push({ t, l });
  }
  close();
  return out;
}
/** How bright a pass looks: the stations as bright as the brightest stars, the rest fainter. In words, because nobody publishes sizes. */
export const shine = (p: Pass): string => (STATIONS[p.sat.id] && p.sat.id !== 20580 ? (p.topAlt >= 40 ? 'Very bright' : 'Bright') : p.topAlt >= 50 ? 'Easy to see' : 'Faint');

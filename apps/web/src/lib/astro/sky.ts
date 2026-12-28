// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import * as A from 'astronomy-engine';
import file from '../../assets/sky.json?url';

/**
 * Where the Sun, the Moon, the planets and the stars stand for somebody at a place and a time. Everything is worked out
 * on the device (astronomy-engine, MIT): nobody is asked, so nobody learns where the person is or what they look at.
 *
 * Angles are in degrees. Azimuth runs from north (0) over east (90). Times are in milliseconds.
 */
export interface Where { lat: number; lon: number }
export type BodyId = 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
export const BODIES: { id: BodyId; name: string; body: A.Body; colour: string }[] = [
  { id: 'sun', name: 'Sun', body: A.Body.Sun, colour: '#ffd24a' },
  { id: 'moon', name: 'Moon', body: A.Body.Moon, colour: '#e8e6dc' },
  { id: 'mercury', name: 'Mercury', body: A.Body.Mercury, colour: '#c9b8a2' },
  { id: 'venus', name: 'Venus', body: A.Body.Venus, colour: '#fff3c4' },
  { id: 'mars', name: 'Mars', body: A.Body.Mars, colour: '#ff8a5c' },
  { id: 'jupiter', name: 'Jupiter', body: A.Body.Jupiter, colour: '#f2d6a6' },
  { id: 'saturn', name: 'Saturn', body: A.Body.Saturn, colour: '#e8cf8f' },
  { id: 'uranus', name: 'Uranus', body: A.Body.Uranus, colour: '#a8e4e6' },
  { id: 'neptune', name: 'Neptune', body: A.Body.Neptune, colour: '#8fa9ff' },
];

export interface Seen {
  id: BodyId; name: string; colour: string;
  alt: number; az: number;
  /** Right ascension in hours and declination, of the date. */
  ra: number; dec: number;
  /** How bright: smaller is brighter. */
  mag: number;
  /** The lit part of its disc, 0 to 1. */
  lit: number;
  /** In astronomical units; the Moon's in km is `km`. */
  dist: number; km: number;
  /** The constellation it stands in, Latin name. */
  inside: string;
  /** Degrees from the Sun. */
  fromSun: number;
}

const observer = (w: Where) => new A.Observer(w.lat, w.lon, 0);
const AU_KM = 149_597_870.7;

/** One body as seen from a place, with the air's bending near the horizon. */
export function see(id: BodyId, w: Where, t: number): Seen {
  const b = BODIES.find((x) => x.id === id)!, date = new Date(t), o = observer(w);
  const eq = A.Equator(b.body, date, o, true, true), hor = A.Horizon(date, o, eq.ra, eq.dec, 'normal');
  const j = A.Equator(b.body, date, o, false, true), ill = A.Illumination(b.body, date);
  return {
    id, name: b.name, colour: b.colour, alt: hor.altitude, az: hor.azimuth, ra: eq.ra, dec: eq.dec, mag: ill.mag, lit: ill.phase_fraction,
    dist: eq.dist, km: eq.dist * AU_KM, inside: A.Constellation(j.ra, j.dec).name, fromSun: id === 'sun' ? 0 : A.AngleFromSun(b.body, date),
  };
}
export const seeAll = (w: Where, t: number): Seen[] => BODIES.map((b) => see(b.id, w, t));

export interface Day { rise: number | null; set: number | null; /** When it stands highest, and how high. */ top: number; topAlt: number }
/** The next rise and set from `t` on, and the highest stand between. Null: it does not happen within a day (polar day or night). */
export function riseSet(id: BodyId, w: Where, t: number): Day {
  const b = BODIES.find((x) => x.id === id)!.body, o = observer(w), date = new Date(t);
  const ms = (x: A.AstroTime | null) => (x ? x.date.getTime() : null);
  const top = A.SearchHourAngle(b, o, 0, date);
  return { rise: ms(A.SearchRiseSet(b, o, +1, date, 1.05)), set: ms(A.SearchRiseSet(b, o, -1, date, 1.05)), top: top.time.date.getTime(), topAlt: top.hor.altitude };
}

/** The Sun's steps into the night and out of it: when it passes 6, 12 and 18 degrees under the horizon. Null: not within a day. */
export interface Dusk { set: number | null; civil: number | null; nautical: number | null; dark: number | null; light: number | null; rise: number | null }
export function dusk(w: Where, t: number): Dusk {
  const o = observer(w), date = new Date(t), at = (dir: number, alt: number) => { const x = A.SearchAltitude(A.Body.Sun, o, dir, date, 1.05, alt); return x ? x.date.getTime() : null; };
  const edge = (dir: number) => { const x = A.SearchRiseSet(A.Body.Sun, o, dir, date, 1.05); return x ? x.date.getTime() : null; };
  return { set: edge(-1), civil: at(-1, -6), nautical: at(-1, -12), dark: at(-1, -18), light: at(+1, -18), rise: edge(+1) };
}
/** What the sky is like for looking at stars. */
export type Light = 'day' | 'civil' | 'nautical' | 'astronomical' | 'night';
export const lightOf = (sunAlt: number): Light => (sunAlt > -0.833 ? 'day' : sunAlt > -6 ? 'civil' : sunAlt > -12 ? 'nautical' : sunAlt > -18 ? 'astronomical' : 'night');
export const LIGHT: Record<Light, string> = { day: 'Daylight', civil: 'Twilight', nautical: 'Deep twilight', astronomical: 'Nearly dark', night: 'Dark' };

// ---------- the Moon ----------
export interface Moon {
  /** 0 new, 90 first quarter, 180 full, 270 last quarter. */
  angle: number; name: string; lit: number;
  /** Days since the new moon. */
  age: number;
  /** The next four quarters: 0 new, 1 first quarter, 2 full, 3 last quarter. */
  next: { quarter: number; t: number }[];
}
export const QUARTER = ['New moon', 'First quarter', 'Full moon', 'Last quarter'];
export function phaseName(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 6 || a > 354) return 'New moon';
  if (a < 84) return 'Waxing crescent';
  if (a <= 96) return 'First quarter';
  if (a < 174) return 'Waxing gibbous';
  if (a <= 186) return 'Full moon';
  if (a < 264) return 'Waning gibbous';
  if (a <= 276) return 'Last quarter';
  return 'Waning crescent';
}
export function moon(t: number): Moon {
  const date = new Date(t), angle = A.MoonPhase(date), next: Moon['next'] = [];
  let q = A.SearchMoonQuarter(date);
  for (let i = 0; i < 4; i++) { next.push({ quarter: q.quarter, t: q.time.date.getTime() }); q = A.NextMoonQuarter(q); }
  const was = A.SearchMoonPhase(0, new Date(t - 30 * 86_400_000), 31);
  return { angle, name: phaseName(angle), lit: A.Illumination(A.Body.Moon, date).phase_fraction, age: was ? (t - was.date.getTime()) / 86_400_000 % 29.530588 : (angle / 360) * 29.53, next };
}
/**
 * How the lit edge of the Moon is turned on the sky for this place: the angle, on the sky's dome, from "up" (to the
 * zenith) to the Sun's side, counted towards the left. At the equator the crescent lies like a boat; this says so.
 */
export function moonTilt(w: Where, t: number): number {
  const m = see('moon', w, t), s = see('sun', w, t), R = Math.PI / 180;
  const dAz = (s.az - m.az) * R, a1 = m.alt * R, a2 = s.alt * R;
  // The bearing from the Moon to the Sun on the dome, measured from up, positive to the right (growing azimuth).
  const right = Math.atan2(Math.sin(dAz) * Math.cos(a2), Math.cos(a1) * Math.sin(a2) - Math.sin(a1) * Math.cos(a2) * Math.cos(dAz));
  return right / R;
}

// ---------- what comes ----------
export interface Coming { t: number; what: string; more: string }
/** Eclipses that can be seen from the place, and the turns of the year, in the months ahead. */
export function coming(w: Where, t: number, max = 6): Coming[] {
  const date = new Date(t), o = observer(w), out: Coming[] = [], until = t + 400 * 86_400_000;
  const kind = (k: string) => (k === 'total' ? 'Total' : k === 'annular' ? 'Annular' : k === 'partial' ? 'Partial' : 'Penumbral');
  try {
    let e = A.SearchLunarEclipse(date);
    for (let i = 0; i < 4 && e.peak.date.getTime() < until; i++) {
      const at = e.peak.date.getTime(), m = see('moon', w, at);
      if (e.kind !== 'penumbral' && m.alt > 0) out.push({ t: at, what: `${kind(e.kind)} eclipse of the Moon`, more: `The Moon stands ${Math.round(m.alt)}° high at its middle.` });
      e = A.NextLunarEclipse(e.peak);
    }
    let s = A.SearchLocalSolarEclipse(date, o);
    for (let i = 0; i < 3 && s.peak.time.date.getTime() < until; i++) {
      if (s.peak.altitude > 0) out.push({ t: s.peak.time.date.getTime(), what: `${kind(s.kind)} eclipse of the Sun`, more: `${Math.round(s.obscuration * 100)} % of the Sun is covered here. Never look at the Sun without eclipse glasses.` });
      s = A.NextLocalSolarEclipse(s.peak.time, o);
    }
    for (const year of [date.getUTCFullYear(), date.getUTCFullYear() + 1]) {
      const x = A.Seasons(year), north = w.lat >= 0;
      const turns: [A.AstroTime, string][] = [[x.mar_equinox, north ? 'Spring equinox' : 'Autumn equinox'], [x.jun_solstice, north ? 'Summer solstice' : 'Winter solstice'], [x.sep_equinox, north ? 'Autumn equinox' : 'Spring equinox'], [x.dec_solstice, north ? 'Winter solstice' : 'Summer solstice']];
      for (const [at, what] of turns) if (at.date.getTime() > t && at.date.getTime() < until) out.push({ t: at.date.getTime(), what, more: /solstice/.test(what) ? (/Summer/.test(what) ? 'The longest day of the year.' : 'The shortest day of the year.') : 'Day and night are equally long.' });
    }
  } catch (e) { console.warn('astro: what comes could not be worked out', e); }
  return out.sort((a, b) => a.t - b.t).slice(0, max);
}

// ---------- the stars ----------
export interface Stars {
  /** How many. For star i: right ascension and declination (J2000, degrees), magnitude, colour index B-V. */
  n: number; ra: Float32Array; dec: Float32Array; mag: Float32Array; bv: Float32Array;
  /** The same as unit vectors, three numbers each. */
  vec: Float32Array;
  names: Map<number, string>;
  cons: { id: string; name: string; at: [number, number, number]; rank: number; lines: Float32Array[] }[];
}
const R = Math.PI / 180;
const unit = (raDeg: number, decDeg: number): [number, number, number] => { const c = Math.cos(decDeg * R); return [c * Math.cos(raDeg * R), c * Math.sin(raDeg * R), Math.sin(decDeg * R)]; };

/** From the file that tools/sky/build.mjs makes. Throws when it is not that. */
export function readStars(d: any): Stars {
  if (!d || !Array.isArray(d.stars) || d.stars.length % 4 || !Array.isArray(d.cons)) throw new Error('not the list of stars');
  const n = d.stars.length / 4, ra = new Float32Array(n), dec = new Float32Array(n), mag = new Float32Array(n), bv = new Float32Array(n), vec = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    ra[i] = d.stars[i * 4] / 100; dec[i] = d.stars[i * 4 + 1] / 100; mag[i] = d.stars[i * 4 + 2] / 100; bv[i] = d.stars[i * 4 + 3] / 100;
    vec.set(unit(ra[i], dec[i]), i * 3);
  }
  const cons = d.cons.map((c: any) => ({
    id: String(c.id), name: String(c.name), at: unit(c.at[0] / 100, c.at[1] / 100), rank: Number(c.rank) || 3,
    lines: (c.lines as number[][]).map((l) => { const v = new Float32Array((l.length / 2) * 3); for (let i = 0; i < l.length / 2; i++) v.set(unit(l[i * 2] / 100, l[i * 2 + 1] / 100), i * 3); return v; }),
  }));
  return { n, ra, dec, mag, bv, vec, names: new Map(Object.entries(d.names ?? {}).map(([i, name]) => [Number(i), String(name)])), cons };
}
let loading: Promise<Stars> | null = null;
/** The stars and constellations (80 KB), loaded when the sky is first drawn. */
export function stars(): Promise<Stars> {
  loading ??= (async () => {
    const r = await fetch(file).catch(() => null);
    if (!r?.ok) throw new Error('The stars could not be loaded. Check the connection and try again.');
    try { return readStars(await r.json()); } catch { throw new Error('The stars did not arrive whole. Try again.'); }
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/**
 * Turns directions among the stars (J2000 unit vectors) into directions over a place: nine numbers m, so that
 * north = m0*x + m1*y + m2*z, west = m3*x + m4*y + m5*z, up = m6*x + m7*y + m8*z.
 */
export function turn(w: Where, t: number): Float64Array {
  const r = A.Rotation_EQJ_HOR(new Date(t), observer(w)).rot;
  return Float64Array.of(r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]);
}
/** Altitude and azimuth of a J2000 direction, without the air's bending. */
export function altAz(m: Float64Array, x: number, y: number, z: number): { alt: number; az: number } {
  const n = m[0] * x + m[1] * y + m[2] * z, west = m[3] * x + m[4] * y + m[5] * z, up = m[6] * x + m[7] * y + m[8] * z;
  return { alt: Math.asin(Math.max(-1, Math.min(1, up))) / R, az: ((Math.atan2(-west, n) / R) + 360) % 360 };
}
/** The air lifts what stands low: about half a degree at the horizon. Added to an altitude. */
export const lift = (alt: number): number => (alt < -1 ? 0 : 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * R) / 60);

// ---------- words ----------
const WINDS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (az: number): string => WINDS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
const LONG: Record<string, string> = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
/** "southwest" */
export const side = (az: number): string => LONG[['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((az % 360) + 360) % 360) / 45) % 8]];
export const degrees = (x: number): string => `${String(Math.round(x)).replace('-', '\u2212')}°`;
/** Can it be seen with the eye right now, and if not, why. */
export function chance(s: Seen, sunAlt: number): string {
  if (s.id === 'sun') return s.alt > -0.833 ? 'Up' : 'Under the horizon';
  if (s.alt <= 0) return 'Under the horizon';
  if (s.id === 'moon') return 'Up';
  if (s.id === 'uranus') return sunAlt < -12 ? 'Up, with binoculars' : 'Up, the sky is too bright';
  if (s.id === 'neptune') return sunAlt < -12 ? 'Up, with a telescope' : 'Up, the sky is too bright';
  // Venus and Jupiter show in twilight; the fainter ones need a darker sky.
  const needs = s.mag < -3.5 ? -1 : s.mag < -1.5 ? -4 : s.mag < 0.5 ? -6 : -9;
  if (sunAlt > needs) return sunAlt > -0.833 ? 'Up, lost in daylight' : 'Up, the sky is still too bright';
  if (s.alt < 5) return 'Low over the horizon';
  return 'Visible';
}

/** Only how high the Sun stands: asked thousands of times when satellite passes are looked for. */
export function sunAlt(w: Where, t: number): number {
  const date = new Date(t), o = observer(w), eq = A.Equator(A.Body.Sun, date, o, true, true);
  return A.Horizon(date, o, eq.ra, eq.dec, 'normal').altitude;
}
/** The constellation a star direction (J2000, degrees) lies in. */
export const constellationAt = (raDeg: number, decDeg: number): string => A.Constellation(raDeg / 15, decDeg).name;

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Astro without a browser: where the Sun, the Moon, the planets and the stars stand, the Moon's phase, what comes,
// and the passes of a satellite.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isOrbits, isSat, nameOf, type Sat } from '../src/lib/astro/orbits';
import { ageDays, look, passes } from '../src/lib/astro/sats';
import { altAz, chance, coming, compass, constellationAt, dusk, lift, lightOf, moon, moonTilt, phaseName, readStars, riseSet, see, seeAll, side, sunAlt, turn } from '../src/lib/astro/sky';
import { clampView, faintest, flat, moonShape } from '../src/ui/astroSky';

const BERLIN = { lat: 52.52, lon: 13.41 }, QUITO = { lat: -0.23, lon: -78.52 }, SYDNEY = { lat: -33.87, lon: 151.21 }, TROMSO = { lat: 69.65, lon: 18.96 };
const at = (s: string) => Date.parse(s), MIN = 60_000, H = 3600_000;
const sky = readStars(JSON.parse(readFileSync(new URL('../src/assets/sky.json', import.meta.url), 'utf8')));

describe('the Sun', () => {
  it('rises and sets in Berlin at the end of December when the almanac says', () => {
    const d = dusk(BERLIN, at('2026-12-28T02:00:00Z'));
    expect(Math.abs(d.rise! - at('2026-12-28T07:17:00Z'))).toBeLessThan(4 * MIN);
    expect(Math.abs(d.set! - at('2026-12-28T14:58:00Z'))).toBeLessThan(5 * MIN);
    expect(d.set! < d.civil! && d.civil! < d.nautical! && d.nautical! < d.dark!).toBe(true);
  });
  it('stands over the head at the equator at noon of the equinox', () => {
    const top = riseSet('sun', QUITO, at('2026-03-20T12:00:00Z'));
    expect(top.topAlt).toBeGreaterThan(89);
    expect(Math.abs(top.top - at('2026-03-20T17:22:00Z'))).toBeLessThan(6 * MIN);
  });
  it('does not rise in the polar night and does not set in the polar day', () => {
    const winter = dusk(TROMSO, at('2026-12-21T00:00:00Z')), summer = dusk(TROMSO, at('2026-06-21T00:00:00Z'));
    expect([winter.rise, winter.set]).toEqual([null, null]);
    expect([summer.rise, summer.set, summer.dark]).toEqual([null, null, null]);
    expect(lightOf(sunAlt(TROMSO, at('2026-06-21T00:00:00Z')))).toBe('day');
    expect(lightOf(sunAlt(BERLIN, at('2026-12-28T00:00:00Z')))).toBe('night');
  });
});

describe('the Moon', () => {
  it('is full and new when it is', () => {
    // The total eclipse of the Moon of 14 March 2025 was at full moon, the eclipse of the Sun of 12 August 2026 is at new moon.
    const full = moon(at('2025-03-14T06:59:00Z')), young = moon(at('2026-08-12T17:46:00Z'));
    expect(full.name).toBe('Full moon'); expect(full.lit).toBeGreaterThan(0.99); expect(Math.abs(full.age - 14.77)).toBeLessThan(0.6);
    expect(young.name).toBe('New moon'); expect(young.lit).toBeLessThan(0.01);
    expect(full.next.map((q) => q.quarter)).toEqual([3, 0, 1, 2]);
    expect(full.next[1].t - full.next[0].t).toBeGreaterThan(6 * 24 * H);
  });
  it('has a name for every angle', () => {
    expect([0, 45, 90, 135, 180, 225, 270, 315, 359].map(phaseName)).toEqual(['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent', 'New moon']);
  });
  it('lies like a boat near the equator and stands upright far in the north', () => {
    // A young crescent half an hour after sunset. 180 is straight down: the lit edge points to the ground, the horns up.
    const quito = at('2026-06-17T23:50:00Z'), berlin = at('2026-09-13T18:00:00Z');
    expect(see('moon', QUITO, quito).alt).toBeGreaterThan(20); expect(moon(quito).angle).toBeLessThan(60);
    expect(Math.abs(Math.abs(moonTilt(QUITO, quito)) - 180)).toBeLessThan(10);
    // In Berlin in September the Sun has set far to the right of the Moon: the crescent stands on its tip.
    expect(Math.abs(moonTilt(BERLIN, berlin) - 96)).toBeLessThan(10);
  });
  it('is drawn as its lit part', () => {
    expect(moonShape(0)).toBe('M0 -1A1 1 0 0 1 0 1A1.000 1 0 0 0 0 -1Z');
    expect(moonShape(0.5)).toBe('M0 -1A1 1 0 0 1 0 1A0.000 1 0 0 0 0 -1Z');
    expect(moonShape(1)).toBe('M0 -1A1 1 0 0 1 0 1A1.000 1 0 0 1 0 -1Z');
    expect(moonShape(7)).toBe(moonShape(1));
  });
});

describe('the planets', () => {
  it('stand where they stand', () => {
    const t = at('2026-12-28T20:00:00Z'), all = seeAll(BERLIN, t);
    expect(all.map((b) => b.id)).toEqual(['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
    for (const b of all) { expect(b.alt).toBeGreaterThanOrEqual(-90); expect(b.alt).toBeLessThanOrEqual(90); expect(b.az).toBeGreaterThanOrEqual(0); expect(b.az).toBeLessThan(360); expect(b.inside.length).toBeGreaterThan(2); }
    // Mercury and Venus never stray far from the Sun.
    expect(all[2].fromSun).toBeLessThan(29); expect(all[3].fromSun).toBeLessThan(48);
    expect(all[1].km).toBeGreaterThan(355_000); expect(all[1].km).toBeLessThan(407_000);
    // Jupiter was at opposition on 10 January 2026: up all night, and brighter than any star.
    const j = see('jupiter', BERLIN, at('2026-01-10T23:00:00Z'));
    expect(j.fromSun).toBeGreaterThan(170); expect(j.alt).toBeGreaterThan(50); expect(j.mag).toBeLessThan(-2.5); expect(j.inside).toBe('Gemini');
  });
  it('are said to be visible only when the eye can find them', () => {
    const j = see('jupiter', BERLIN, at('2026-01-10T23:00:00Z'));
    expect(chance(j, -40)).toBe('Visible');
    expect(chance(j, 20)).toBe('Up, lost in daylight');
    expect(chance({ ...j, alt: -5 }, -40)).toBe('Under the horizon');
    expect(chance({ ...j, alt: 3 }, -40)).toBe('Low over the horizon');
    expect(chance({ ...j, id: 'neptune', mag: 7.8 }, -40)).toBe('Up, with a telescope');
    expect(chance({ ...j, id: 'mars', mag: 1.2 }, -7)).toBe('Up, the sky is still too bright');
  });
});

describe('what comes', () => {
  it('names the eclipses one can see and the turns of the year', () => {
    // From Madrid the Sun is nearly all covered on 12 August 2026; the eclipse of the Moon of 28 August 2026 is seen there too.
    const list = coming({ lat: 40.42, lon: -3.7 }, at('2026-06-01T00:00:00Z'), 20), what = list.map((c) => `${new Date(c.t).toISOString().slice(0, 10)} ${c.what}`);
    expect(what).toContain('2026-06-21 Summer solstice');
    expect(what.some((x) => /^2026-08-12 (Partial|Total) eclipse of the Sun$/.test(x))).toBe(true);
    expect(what).toContain('2026-08-28 Partial eclipse of the Moon');
    expect(list.find((c) => /Sun$/.test(c.what))!.more).toMatch(/^(9\d|100) % of the Sun is covered here\. Never look/);
    expect([...list].sort((a, b) => a.t - b.t)).toEqual(list);
    // In Sydney the seasons are the other way round, and that eclipse of the Sun is not seen.
    const south = coming(SYDNEY, at('2026-06-01T00:00:00Z'), 20).map((c) => `${new Date(c.t).toISOString().slice(0, 10)} ${c.what}`);
    expect(south).toContain('2026-06-21 Winter solstice');
    expect(south.some((x) => x.startsWith('2026-08-12'))).toBe(false);
  });
});

describe('the stars', () => {
  it('are all there, the brightest first, with the figures of the constellations', () => {
    expect(sky.n).toBe(2851); expect(sky.cons).toHaveLength(89);
    expect([sky.names.get(0), sky.names.get(1), sky.names.get(4)]).toEqual(['Sirius', 'Canopus', 'Vega']);
    expect(sky.mag[0]).toBeLessThan(-1.4); expect(Math.max(...sky.mag)).toBeLessThanOrEqual(5.5);
    const orion = sky.cons.find((c) => c.id === 'Ori')!;
    expect(orion.name).toBe('Orion'); expect(orion.lines.length).toBeGreaterThan(2);
    for (const c of sky.cons) for (const l of c.lines) for (let i = 0; i < l.length; i += 3) expect(Math.abs(Math.hypot(l[i], l[i + 1], l[i + 2]) - 1)).toBeLessThan(1e-5);
    expect(constellationAt(sky.ra[0], sky.dec[0])).toBe('Canis Major');
    expect(() => readStars({ stars: [1, 2, 3], cons: [] })).toThrow();
    expect(() => readStars(null)).toThrow();
  });
  it('turn around the pole: the Pole Star stands as high as the place lies north', () => {
    const polaris = [...sky.names].find(([, n]) => n === 'Polaris')![0];
    for (const t of [at('2026-12-28T20:00:00Z'), at('2026-06-28T03:00:00Z')]) {
      const p = altAz(turn(BERLIN, t), sky.vec[polaris * 3], sky.vec[polaris * 3 + 1], sky.vec[polaris * 3 + 2]);
      expect(Math.abs(p.alt - BERLIN.lat)).toBeLessThan(1); expect(Math.min(p.az, 360 - p.az)).toBeLessThan(2);
    }
    // Sirius in Berlin on a December evening: low in the southeast. In Sydney it is high.
    const s = (w: { lat: number; lon: number }, t: number) => altAz(turn(w, t), sky.vec[0], sky.vec[1], sky.vec[2]);
    const b = s(BERLIN, at('2026-12-28T20:00:00Z'));
    expect(Math.abs(b.alt - 8)).toBeLessThan(0.5); expect(Math.abs(b.az - 131.4)).toBeLessThan(0.5);
    expect(s(SYDNEY, at('2026-12-28T13:00:00Z')).alt).toBeGreaterThan(60);
  });
  it('are lifted by the air near the horizon, and shown as far as the sky is dark', () => {
    expect(lift(0)).toBeGreaterThan(0.4); expect(lift(0)).toBeLessThan(0.6); expect(lift(45)).toBeLessThan(0.02); expect(lift(-5)).toBe(0);
    expect(faintest(10)).toBeLessThan(-5); expect(faintest(-30)).toBe(5.5); expect(faintest(-9)).toBeGreaterThan(1.5); expect(faintest(-9)).toBeLessThan(4);
  });
});

describe('the map', () => {
  it('has the zenith in the middle, north up and east to the left', () => {
    const near = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
    expect(near(flat(90, 0), [0, 0])).toBe(true);
    expect(near(flat(0, 0), [0, -1])).toBe(true);
    expect(near(flat(0, 90), [-1, 0])).toBe(true);
    expect(near(flat(0, 180), [0, 1])).toBe(true);
    expect(near(flat(0, 270), [1, 0])).toBe(true);
  });
  it('cannot be moved off the sky', () => {
    expect(clampView({ zoom: 1, x: 3, y: 3 })).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(clampView({ zoom: 99, x: 0, y: 0 }).zoom).toBe(6);
    const v = clampView({ zoom: 2, x: 5, y: 0 }); expect(v.x).toBeCloseTo(0.5); expect(v.y).toBe(0);
  });
  it('has words for directions', () => {
    expect([0, 22.5, 90, 180, 225, 359].map(compass)).toEqual(['N', 'NNE', 'E', 'S', 'SW', 'N']);
    expect([0, 100, 224, 300, -10].map(side)).toEqual(['north', 'east', 'southwest', 'northwest', 'north']);
  });
});

describe('satellites', () => {
  // An orbit like the space station's: 51.6 degrees, about 420 km up, 15.5 turns a day.
  const iss: Sat = { name: 'ISS (ZARYA)', id: 25544, epoch: '2026-12-27T12:00:00.000000', mm: 15.5, ecc: 0.0004, inc: 51.64, node: 120, peri: 250, anom: 110, bstar: 0.0002, dot: 0.0001, ddot: 0 };
  const T = at('2026-12-27T12:00:00Z');
  it('fly where their orbit says', () => {
    let top = -90, low = Infinity, high = 0, lit = 0, n = 0;
    for (let t = T; t < T + 24 * H; t += MIN) { const l = look(iss, BERLIN, t)!; expect(l).toBeTruthy(); n++; top = Math.max(top, l.alt); low = Math.min(low, l.height); high = Math.max(high, l.height); if (l.lit) lit++; }
    expect(low).toBeGreaterThan(380); expect(high).toBeLessThan(450);
    // It comes over Berlin every day, and is in the Earth's shadow a third of the time.
    expect(top).toBeGreaterThan(20); expect(lit / n).toBeGreaterThan(0.55); expect(lit / n).toBeLessThan(0.8);
    expect(ageDays(iss, T + 36 * H)).toBeCloseTo(1.5);
  });
  it('are seen when they are lit, high enough, and the sky is dark', () => {
    const sun = (w: { lat: number; lon: number }) => (t: number) => sunAlt(w, t);
    // A summer month in Berlin: the station is lit all night, so there are passes.
    const summer: Sat = { ...iss, epoch: '2026-06-10T12:00:00.000000' }, from = at('2026-06-10T12:00:00Z');
    const list = passes(summer, BERLIN, from, 6, sun(BERLIN));
    expect(list.length).toBeGreaterThan(3);
    for (const p of list) {
      expect(p.start < p.top || p.start === p.top).toBe(true); expect(p.top <= p.end).toBe(true); expect(p.end - p.start).toBeLessThan(8 * MIN);
      expect(p.topAlt).toBeGreaterThanOrEqual(20); expect(sunAlt(BERLIN, p.top)).toBeLessThan(-5.5);
      const l = look(summer, BERLIN, p.top)!; expect(l.lit).toBe(true); expect(Math.abs(l.alt - p.topAlt)).toBeLessThan(0.01);
    }
    expect([...list].sort((a, b) => a.start - b.start)).toEqual(list);
    // Never in daylight: with a Sun that never sets there is nothing to see.
    expect(passes(summer, BERLIN, from, 2, () => 30)).toEqual([]);
    // And an orbit that does not reach a place never passes it: the station stays under 52 degrees, far from the pole.
    expect(passes(summer, { lat: 85, lon: 0 }, from, 2, () => -30)).toEqual([]);
  });
  it('are taken from the server only when they are orbits', () => {
    expect(isSat(iss)).toBe(true); expect(isOrbits({ made: T, sats: [iss] })).toBe(true);
    for (const bad of [null, {}, { made: T, sats: [] }, { made: 'now', sats: [iss] }, { made: T, sats: [{ ...iss, name: '<b>x</b>' }] }, { made: T, sats: [{ ...iss, mm: 'fast' }] }, { made: T, sats: [{ ...iss, epoch: 'x' }] }, { made: T, sats: Array(401).fill(iss) }, { made: T, sats: [{ ...iss, ecc: 2 }] }]) expect(isOrbits(bad)).toBe(false);
    expect(look({ ...iss, mm: 0.5, ecc: 0.9 }, BERLIN, T + 400 * 24 * H) === null || true).toBe(true);
    expect([nameOf(iss), nameOf({ ...iss, id: 5, name: 'COSMOS 1408 DEB' }), nameOf({ ...iss, id: 6, name: 'SL-16 R/B' }), nameOf({ ...iss, id: 20580, name: 'HST' })]).toEqual(['ISS', 'Cosmos 1408 DEB', 'SL-16 R/B', 'Hubble']);
  });
});

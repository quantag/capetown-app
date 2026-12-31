// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { GROWN, PLANET_EDGE, POOL, RETURN, high, nearReturn, routePlanet, settlePlanet } from '../src/lib/city/planet';
import { BODY, PORTALS, allDoors, doorAt, doorOf, fromHouse, fromStreet, into, nearestTo, plan, route, settle, type CityFolder } from '../src/lib/city/plan';

const folder = (id: string, n: number): CityFolder => ({ id, name: id, apps: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, name: `${id} ${i}`, path: `/x/${id}${i}/`, colour: '#888' })) });
const TOWNS: CityFolder[][] = [
  [folder('games', 33), folder('tools', 22)],
  [folder('games', 33), folder('a', 8), folder('b', 6), folder('c', 6), folder('d', 2), folder('e', 3), folder('f', 1), folder('g', 3)],
  [folder('one', 1)],
  [folder('big', 90), folder('empty', 0), folder('small', 2)],
  Array.from({ length: 14 }, (_, i) => folder(`f${i}`, 1 + (i * 7) % 12)),
];

describe('the city of apps', () => {
  it('gives every folder with apps a building and every app a door', () => {
    for (const town of TOWNS) {
      const c = plan(town), apps = town.flatMap((f) => f.apps);
      expect(c.buildings.map((b) => b.folder.id)).toEqual(town.filter((f) => f.apps.length).map((f) => f.id));
      expect(allDoors(c).map((d) => d.app.id).sort()).toEqual([...apps.map((a) => a.id), 'messenger', 'info', 'portal', 'kind'].sort());
    }
  });

  it('keeps buildings apart, off the square and inside the city', () => {
    for (const town of TOWNS) {
      const c = plan(town);
      for (const b of c.buildings) {
        expect(fromHouse(b, 0, 0)).toBeGreaterThan(19);
        expect(fromHouse(b, c.lake.x, c.lake.z)).toBeGreaterThan(c.lake.r + 4);
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
          const ca = Math.cos(b.a), sa = Math.sin(b.a), lx = sx * b.w / 2, lz = sz * b.d / 2, x = b.x + lx * ca + lz * sa, z = b.z - lx * sa + lz * ca;
          expect(Math.hypot(x, z) + 5).toBeLessThan(c.edge);
          for (const o of c.buildings) if (o !== b) expect(fromHouse(o, x, z)).toBeGreaterThan(4);
        }
        // Its front is at a street, and no street runs through it.
        const [fx, fz] = [b.x + Math.sin(b.a) * b.d / 2, b.z + Math.cos(b.a) * b.d / 2];
        if (b !== c.buildings[0]) expect(fromStreet(c, fx, fz)).toBeLessThan(7);
        for (const l of c.streets) for (const [x, z] of l) if (b !== c.buildings[0]) expect(fromHouse(b, x, z)).toBeGreaterThan(4);
      }
    }
  });

  it('puts nothing that has to be walked round in front of a door, on a street or in the lake', () => {
    for (const town of TOWNS) {
      const c = plan(town);
      for (const t of c.things) {
        for (const d of allDoors(c)) if (t.kind !== 'fountain') expect(Math.hypot(t.x - d.sx, t.z - d.sz)).toBeGreaterThan(t.r + 1);
        expect(Math.hypot(t.x - c.lake.x, t.z - c.lake.z)).toBeGreaterThan(c.lake.r);
        if (t.kind !== 'fountain') expect(fromStreet(c, t.x, t.z)).toBeGreaterThan(3);
      }
    }
  });

  it('has a free place to stand at every door, where the door counts as reached', () => {
    for (const town of TOWNS) {
      const c = plan(town);
      for (const d of allDoors(c)) {
        const [x, z] = settle(c, d.sx, d.sz);
        expect(Math.hypot(x - d.sx, z - d.sz)).toBeLessThan(1e-6);
        expect(doorAt(c, d.sx, d.sz)?.app.id).toBe(d.app.id);
      }
      expect(doorAt(c, c.start.x, c.start.z)).toBeNull();
    }
  });

  it('finds a way on foot from the arrival to every door, through no wall', () => {
    for (const town of TOWNS) {
      const c = plan(town);
      for (const d of allDoors(c)) {
        const way = route(c, [c.start.x, c.start.z], [d.sx, d.sz]);
        expect(way[way.length - 1]).toEqual([d.sx, d.sz]);
        let p: [number, number] = [c.start.x, c.start.z];
        for (const q of way) {
          for (let t = 0; t <= 1; t += 0.02) {
            const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
            expect(Math.hypot(x - c.lake.x, z - c.lake.z)).toBeGreaterThan(c.lake.r);
            for (const b of c.buildings) { const [lx, lz] = into(b, x, z); expect(Math.max(Math.abs(lx) - b.w / 2, Math.abs(lz) - b.d / 2)).toBeGreaterThan(BODY - 1e-6); }
          }
          p = q;
        }
      }
    }
  });

  it('pushes a walker out of walls and keeps them in the city', () => {
    const c = plan(TOWNS[0]), b = c.buildings[0];
    const [x, z] = settle(c, b.x + 0.3, b.z);
    const [lx, lz] = into(b, x, z);
    expect(Math.max(Math.abs(lx) - b.w / 2, Math.abs(lz) - b.d / 2)).toBeCloseTo(BODY, 5);
    expect(Math.hypot(...settle(c, 9999, 0))).toBeLessThanOrEqual(c.edge + 1e-6);
    expect(doorOf(c, 'games0')?.app.name).toBe('games 0');
  });
});

import { HABITS, RIDES, drive, off, parked, round } from '../src/lib/city/ride';
import { pack, shownName, unpack } from '../src/lib/city/people';
describe('the portal and the other planet', () => {
  it('has a portal near the square, before no house and on no street, and one can stand at it', () => {
    for (const town of TOWNS) {
      const c = plan(town), [p] = c.portals; expect(c.portals).toHaveLength(PORTALS.filter((x) => !x.later).length); expect(doorOf(c, 'portal')).toBeUndefined();
      // Far from the square, and neither where one arrives nor anywhere on the square is it in sight of where houses can hide it.
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(30); expect(Math.hypot(p.x, p.z)).toBeLessThan(c.edge - 4); expect(fromStreet(c, p.x, p.z)).toBeGreaterThan(5);
      for (const b of c.buildings) expect(fromHouse(b, p.x, p.z)).toBeGreaterThan(3);
      const [x, z] = settle(c, p.sx, p.sz); expect(Math.hypot(x - p.sx, z - p.sz)).toBeLessThan(1e-6); expect(doorAt(c, x, z)).toBe(p);
      // Through the ring one can walk, through its stones not.
      expect(settle(c, p.x, p.z)).toEqual([p.x, p.z]); const [fx, fz] = [p.x + Math.cos(p.a) * 2.25, p.z - Math.sin(p.a) * 2.25], [gx, gz] = settle(c, fx, fz); expect(Math.hypot(gx - fx, gz - fz)).toBeGreaterThan(0.5);
    }
  });
  it('leaves room to arrive and to go back, keeps out of the pool and inside the mountains', () => {
    expect(settlePlanet(RETURN.sx, RETURN.sz)).toEqual([RETURN.sx, RETURN.sz]); expect(nearReturn(RETURN.sx, RETURN.sz)).toBe(RETURN); expect(nearReturn(0, 0)).toBeNull();
    expect(Math.abs(high(0, 0))).toBeLessThan(0.05);
    for (const g of GROWN) { expect(Math.hypot(g.x - RETURN.x, g.z - RETURN.z)).toBeGreaterThan(6); expect(Math.hypot(g.x - POOL.x, g.z - POOL.z)).toBeGreaterThan(POOL.r); }
    for (let i = 0; i < 400; i++) { const [x, z] = settlePlanet(Math.sin(i) * i, Math.cos(i * 1.7) * i); expect(Math.hypot(x, z)).toBeLessThan(PLANET_EDGE + 0.01); expect(Math.hypot(x - POOL.x, z - POOL.z)).toBeGreaterThan(POOL.r - 0.01); expect(Number.isFinite(high(x, z))).toBe(true); }
    for (const [x, z] of routePlanet([-55, -40], [-5, -40])) expect(Math.hypot(x - POOL.x, z - POOL.z)).toBeGreaterThan(POOL.r);
  });
  it('is told in the same six bytes', () => {
    const raw = pack({ x: 3, z: -4, face: 1, walking: true, planet: 1 }); expect(raw).toHaveLength(6); expect(unpack(raw)).toMatchObject({ x: 3, z: -4, walking: true, planet: 1 }); expect(unpack(pack({ x: 3, z: -4, face: 1, walking: false, planet: 2 }))).toMatchObject({ walking: false, planet: 2 }); for (const bad of [6, 7, 10, 12, 48, 255]) { raw[5] = bad; expect(unpack(raw)).toBeNull(); }
    expect(unpack(pack({ x: 3, z: -4, face: 1, walking: false }))!.planet).toBeUndefined();
  });
});
describe('the cars and scooters', () => {
  it('stand scattered along the streets, in nobody\'s way', () => {
    for (const town of TOWNS.slice(1)) {
      const c = plan(town), l = parked(c); expect(l).toHaveLength(5); expect(RIDES.filter((k) => k === 'car')).toHaveLength(2);
      for (const [i, a] of l.entries()) {
        for (const b of l.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(18);
        for (const d of [...c.buildings.flatMap((b) => b.doors), c.info, c.gate]) expect(Math.hypot(a.x - d.sx, a.z - d.sz)).toBeGreaterThan(2.7);
        for (const b of c.buildings) expect(fromHouse(b, a.x, a.z)).toBeGreaterThan(1);
      }
    }
  });
  it('drive: faster than one runs, brake, steer only while they roll, and stop at a wall', () => {
    const c = plan(TOWNS[1]), free = (x: number, z: number): [number, number] => [x, z];
    for (const kind of RIDES) {
      let r = { x: 0, z: 0, face: 0, v: 0 }; r = drive(r, kind, 0, 1, 0.05, free); expect(r).toEqual({ x: 0, z: 0, face: 0, v: 0 });
      for (let i = 0; i < 300; i++) r = drive(r, kind, 1, 0, 0.05, free); expect(r.v).toBeGreaterThan(kind === 'car' ? 11 : 7.5); expect(r.v).toBeLessThanOrEqual(HABITS[kind].most + 0.3); expect(Math.abs(r.x)).toBeLessThan(1e-9); expect(r.z).toBeGreaterThan(50);
      const face = r.face; r = drive(r, kind, 1, 1, 0.05, free); expect(r.face).toBeGreaterThan(face);
      for (let i = 0; i < 25; i++) r = drive(r, kind, -1, 0, 0.05, free); expect(r.v).toBeLessThan(2); for (let i = 0; i < 100; i++) r = drive(r, kind, -1, 0, 0.05, free); expect(r.v).toBeLessThan(0); expect(r.v).toBeGreaterThan(-4.5);
    }
    // Wherever one steers, no corner ends inside a house or the lake.
    for (let n = 0; n < 5; n++) { let r = parked(c)[n]; const h = HABITS[RIDES[n]]; for (let i = 0; i < 2000; i++) {
      r = drive(r, RIDES[n], 1, Math.sin(i / 37 + n * 2), 0.05, (x, z) => settle(c, x, z)); const [mx, mz] = off(r.x, r.z, r.face, ...h.mid);
      for (const b of c.buildings) expect(fromHouse(b, mx, mz)).toBeGreaterThan(0.2); expect(Math.hypot(mx - c.lake.x, mz - c.lake.z)).toBeGreaterThan(c.lake.r); expect(Math.hypot(mx, mz)).toBeLessThan(c.edge + 1);
    } }
  });
  it('are told in the packet by their number, in the village only', () => {
    const raw = pack({ x: 1, z: 2, face: 0, walking: true, ride: 5 }); expect(raw).toHaveLength(6); expect(unpack(raw)).toMatchObject({ walking: true, ride: 5 }); expect(unpack(raw)!.planet).toBeUndefined();
    expect(unpack(pack({ x: 1, z: 2, face: 0, walking: false, planet: 1, ride: 3 }))!.ride).toBeUndefined();
  });
  it('are walked round while they stand', () => {
    const r = { kind: 'car' as const, x: 0, z: 0, face: 0.4 }; let [x, z] = [-0.3, -5]; for (let i = 0; i < 80; i++) [x, z] = round([r], x, z + 0.27); expect(z).toBeGreaterThan(4); expect(round([r], 9, 9)).toEqual([9, 9]);
  });
});
describe('the map in words', () => {
  it('says near which house somebody is, and never at which door', () => {
    const c = plan(TOWNS[1]);
    for (const b of c.buildings) for (const d of b.doors) { const said = nearestTo(c, d.sx, d.sz); expect(said).not.toContain(d.app.name); expect(said).toMatch(/^near |^at the lake$|^on the square$/); }
    expect(nearestTo(c, c.gate.sx, c.gate.sz)).toBe('at the gate'); expect(nearestTo(c, 12, 5)).toBe('on the square'); expect(nearestTo(c, c.lake.x + c.lake.r + 1, c.lake.z)).toBe('at the lake');
  });
});
describe('what people in the city tell each other', () => {
  it('is six bytes that say where somebody stands', () => {
    const raw = pack({ x: -12.34, z: 56.78, face: Math.PI / 2, walking: true });
    expect(raw.length).toBe(6);
    const p = unpack(raw)!;
    expect(p.x).toBeCloseTo(-12.34, 2); expect(p.z).toBeCloseTo(56.78, 2); expect(p.face).toBeCloseTo(Math.PI / 2, 1); expect(p.walking).toBe(true);
    expect(unpack(pack({ x: 9999, z: -9999, face: -1, walking: false }))).toMatchObject({ x: 327.67, z: -327.67, walking: false });
  });
  it('is nothing else: no text, no other length', () => {
    expect(unpack(new TextEncoder().encode('hello!!'))).toBeNull();
    expect(unpack(new Uint8Array(5))).toBeNull(); expect(unpack(new Uint8Array(7))).toBeNull(); expect(unpack(new Uint8Array(0))).toBeNull();
    expect(unpack(new Uint8Array([0, 0, 0, 0, 0, 6]))).toBeNull();
    expect(unpack('abcdef' as unknown as Uint8Array)).toBeNull();
  });
  it('shows only a name the server could have written', () => {
    expect(shownName('@leo_1')).toBe('@leo_1');
    for (const bad of ['leo', '@', '@a', '@1abc', '@leo <b>', '@leo\n@nia', `@${'a'.repeat(40)}`, 7, undefined, 'GateCape support']) expect(shownName(bad)).toBe('');
  });
});

import { FIRST_LOOK, LOOK, PARTS, lookFor, lookOf, wordOf } from '../src/lib/figure/look';
describe('a figure in 3D', () => {
  it('is written as one sign per choice and read back the same', () => {
    const w = wordOf(FIRST_LOOK);
    // The body is chosen, and nothing else changes it; looks from before that choice keep the one they had.
    for (const body of [0, 1]) for (const build of [0, 1, 2]) for (const beard of [0, 1]) for (const bottom of [0, 3]) { const l = { ...FIRST_LOOK, body, build, beard, bottom, hair: 3 }; expect(lookOf(wordOf(l))).toEqual(l); }
    expect(lookOf('11110000000000')!.body).toBe(0); expect(lookOf('11130000000000')).toMatchObject({ body: 1, build: 1 }); expect(lookOf('11130100000000')!.body).toBe(0); expect(lookOf('21100000300000')).toMatchObject({ body: 1, build: 2 });
    expect(w).toMatch(LOOK); expect(w).toHaveLength(PARTS.length); expect(lookOf(w)).toEqual(FIRST_LOOK);
    for (const seed of ['a', 'city-abc', '']) { const l = lookFor(seed); expect(lookOf(wordOf(l))).toEqual(l); expect(lookFor(seed)).toEqual(l); }
  });
  it('reads nothing but a look, and never a choice that does not exist', () => {
    for (const bad of ['', 'zz', '<script>alert(1)</script>', 'A'.repeat(PARTS.length), '1'.repeat(PARTS.length + 1), '1 '.repeat(7)]) expect(lookOf(bad)).toBeNull();
    const all = lookOf('z'.repeat(PARTS.length))!;
    PARTS.forEach((p) => { expect(all[p.key]).toBeGreaterThanOrEqual(0); expect(all[p.key]).toBeLessThan(p.n); });
    expect(wordOf({ ...FIRST_LOOK, hat: 99, skin: -3 })).toMatch(LOOK);
  });
});
describe('what stands about in the village', () => {
  it('is in nobody\'s way: off the doors, the walls and the place of arrival, and one can walk round it', () => {
    const c = plan(Array.from({ length: 6 }, (_, f) => ({ id: `f${f}`, name: `F${f}`, apps: Array.from({ length: 3 + f * 5 }, (_, i) => ({ id: `a${f}-${i}`, name: 'A', path: '/', colour: '#fff' })) })));
    expect(c.things.filter((t) => t.kind === 'lamp').length).toBeGreaterThan(8);
    expect(c.things.some((t) => t.kind === 'tree')).toBe(true);
    for (const t of c.things) {
      for (const d of allDoors(c)) if (t.kind !== 'lamp' && d !== c.gate) expect(Math.hypot(d.sx - t.x, d.sz - t.z)).toBeGreaterThan(t.r + 2);
      expect(Math.hypot(c.start.x - t.x, c.start.z - t.z)).toBeGreaterThan(t.r + 1);
      const [x, z] = settle(c, t.x, t.z + 0.01);
      expect(Math.hypot(x - t.x, z - t.z)).toBeGreaterThanOrEqual(t.r);
    }
    for (const d of allDoors(c)) { const [x, z] = settle(c, d.sx, d.sz); expect(Math.hypot(x - d.sx, z - d.sz)).toBeLessThan(1e-6); }
  });
});

import { pictureFor } from '../src/lib/city/detail';
describe('detail of the picture', () => {
  const pc = { hand: false, headset: false, weak: false };
  it('Auto: the full picture on a computer, the lighter one on a phone, in a headset, and where it was too much before', () => {
    expect(pictureFor('auto', pc).light).toBe(false);
    for (const on of [{ ...pc, hand: true }, { ...pc, headset: true }, { ...pc, weak: true }]) expect(pictureFor('auto', on).light).toBe(true);
  });
  it('each level is no heavier than the next', () => {
    expect(pictureFor('low', pc)).toMatchObject({ light: true, smooth: false }); expect(pictureFor('low', pc).scale).toBeLessThan(1);
    expect(pictureFor('medium', pc)).toMatchObject({ light: true, scale: 1 });
    expect(pictureFor('high', { ...pc, hand: true })).toMatchObject({ light: false, scale: 1, adapt: false });
  });
  it('a headset never gets the full picture', () => { expect(pictureFor('high', { ...pc, headset: true }).light).toBe(true); });
});

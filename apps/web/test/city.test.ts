// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { BODY, allDoors, doorAt, doorOf, fromHouse, fromStreet, into, plan, route, settle, type CityFolder } from '../src/lib/city/plan';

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
      expect(allDoors(c).map((d) => d.app.id).sort()).toEqual([...apps.map((a) => a.id), 'messenger'].sort());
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

import { pack, shownName, unpack } from '../src/lib/city/people';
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
    expect(unpack(new Uint8Array([0, 0, 0, 0, 0, 2]))).toBeNull();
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

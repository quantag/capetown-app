// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { ALL_CELLS, CELLS, KINDS, LEVELS, MAX_HEAVY, SIDE, STARTS, cellOf, floorCell, fromText, heavyIn, isFloor, kindNo, lay, lookAt, placeOf, readHouse, refuses, second, taken, toText, writeHouse, type House } from '../src/lib/city/house';
import { HALF, KIND_EDGE, KIND_GROWN, KIND_RETURN, PLOTS, SLIM, fromPlot, kindHigh, plotAt, plots, routeKind, settleKind, toPlot } from '../src/lib/city/kind';

const free = () => false;
describe('a house', () => {
  it('fits its bytes: cells, kinds, turns and colours', () => { expect(ALL_CELLS).toBeLessThanOrEqual(2048); expect(KINDS.length).toBeLessThanOrEqual(128); expect(new Set(KINDS.map((k) => k.id)).size).toBe(KINDS.length); });
  it('comes back from its bytes as it was, for every ready house', () => {
    for (const s of STARTS) { const h = s.make(), back = fromText(toText(h)); expect(back.size).toBe(h.size); for (const [c, q] of h) expect(back.get(c)).toEqual(q); expect(heavyIn(h)).toBeLessThan(MAX_HEAVY / 2); }
  });
  it('ready houses obey the rules of building: nothing is put over something else or off the plot', () => {
    for (const s of STARTS) { const h: House = new Map(); for (const q of [...s.make().values()].sort((a, b) => a.c - b.c)) { expect(`${s.id} ${KINDS[q.k].id} ${placeOf(q.c)} ${refuses(h, q)}`).toMatch(/ $/); h.set(q.c, q); } }
  });
  it('leaves out what is no piece', () => {
    expect(readHouse(new Uint8Array([255, 255, 255, 1, 2])).size).toBe(0);
    const twice = writeHouse(new Map([[5, { c: 5, k: 0, t: 0, p: 0 }]])); expect(readHouse(new Uint8Array([...twice, ...twice])).size).toBe(1);
    expect(readHouse(writeHouse(new Map([[5, { c: 5, k: kindNo('boards'), t: 0, p: 0 }]]))).size).toBe(0);
    expect(fromText('%%%').size).toBe(0);
  });
  it('a long piece needs its second cell', () => {
    const bed = { c: cellOf(3, 0, SIDE - 1), k: kindNo('bed'), t: 0, p: 0 }; expect(second(bed)).toBeUndefined(); expect(refuses(new Map(), bed)).not.toBe('');
    expect(second({ ...bed, t: 2 })).toBe(cellOf(3, 0, SIDE - 2)); expect(refuses(new Map(), { c: cellOf(0, LEVELS - 1, 0), k: kindNo('door'), t: 0, p: 0 })).not.toBe('');
  });
  it('a line meets the ground, then what stands on it, and says where the next piece goes', () => {
    const h: House = new Map(), down = lookAt(taken(h), [3.5, 20, 4.5], [0, -1, 0])!; expect(down.ground).toEqual([3, 4]); expect(down.free).toEqual([3, 0, 4]);
    h.set(cellOf(3, 0, 4), { c: cellOf(3, 0, 4), k: 0, t: 0, p: 0 }); const on = lookAt(taken(h), [3.5, 20, 4.5], [0, -1, 0])!; expect(on.hit?.c).toBe(cellOf(3, 0, 4)); expect(on.free).toEqual([3, 1, 4]);
    const side = lookAt(taken(h), [3.5, 0.5, 30], [0, 0, -1])!; expect(side.free).toEqual([3, 0, 5]); expect(lookAt(taken(h), [50, 5, 50], [1, 0, 0])).toBeNull();
    for (let c = 0; c < ALL_CELLS; c += 7) { const [x, y, z] = placeOf(c); expect(c >= CELLS ? floorCell(x, z) : cellOf(x, y, z)).toBe(c); }
  });
});
describe('the kind planet', () => {
  it('has its plots apart from each other, level, within a packet\'s reach, and they never move', () => {
    expect(plots.length).toBe(PLOTS); expect(KIND_EDGE).toBeLessThan(320);
    for (const p of plots) { for (const o of plots) if (o !== p) expect(Math.max(Math.abs(o.x - p.x), Math.abs(o.z - p.z))).toBeGreaterThanOrEqual(SIDE + 6); for (const [i, j] of [[-7, -7], [7, 7], [0, 0], [-7, 7]]) expect(Math.abs(kindHigh(p.x + i, p.z + j))).toBeLessThan(0.02); }
    expect(plots.slice(0, 4).map((p) => [p.x, p.z, p.q])).toMatchInlineSnapshot(`
      [
        [
          22,
          25,
          2,
        ],
        [
          -34,
          -3,
          1,
        ],
        [
          27,
          -21,
          3,
        ],
        [
          -6,
          34,
          2,
        ],
      ]
    `);
    expect(plots.reduce((s, p) => (s * 31 + p.x * 7 + p.z * 13 + p.q) % 1000003, 7)).toMatchInlineSnapshot(`221445`);
  });
  it('turns places of a plot into places of the meadow and back', () => { for (const p of plots.slice(0, 20)) { const [x, z] = fromPlot(p, 3.5, 9.25), [a, b] = toPlot(p, x, z); expect(a).toBeCloseTo(3.5); expect(b).toBeCloseTo(9.25); expect(plotAt(x, z)).toBe(p); const f = fromPlot(p, HALF, SIDE); expect(Math.hypot(...f)).toBeLessThan(Math.hypot(p.x, p.z)); } });
  it('keeps plots, the way in and the pond free of what grows', () => { expect(KIND_GROWN.length).toBeGreaterThan(150); for (const g of KIND_GROWN) { expect(plotAt(g.x, g.z, g.r)).toBeNull(); expect(Math.hypot(g.x - KIND_RETURN.x, g.z - KIND_RETURN.z)).toBeGreaterThan(5); } });
  it('one walks in at the door, not through a wall, and finds the way round', () => {
    const p = plots[3], all = taken(STARTS[0].make()), blocked = (q: typeof p, x: number, z: number) => q === p && [0, 1].some((y) => { const k = x >= 0 && z >= 0 && x < SIDE && z < SIDE && all.get(cellOf(x, y, z)); return !!k && KINDS[k.k].solid; });
    const bedside = fromPlot(p, 5.5, 5.5), way = routeKind([0, 0], bedside, blocked); let at: [number, number] = [0, 0], steps = 0;
    for (const w of way) while (Math.hypot(w[0] - at[0], w[1] - at[1]) > 0.15 && steps++ < 4000) { const d = Math.hypot(w[0] - at[0], w[1] - at[1]); at = settleKind(at[0] + (w[0] - at[0]) / d * 0.1, at[1] + (w[1] - at[1]) / d * 0.1, blocked); const [lx, lz] = toPlot(p, ...at); expect(blocked(p, Math.floor(lx), Math.floor(lz))).toBe(false); }
    expect(Math.hypot(at[0] - bedside[0], at[1] - bedside[1])).toBeLessThan(0.3);
    const wall = settleKind(...fromPlot(p, 3.5, 5.5), blocked), [lx, lz] = toPlot(p, ...wall); expect(blocked(p, Math.floor(lx), Math.floor(lz))).toBe(false);
    expect(settleKind(500, 0, free)[0]).toBeLessThanOrEqual(KIND_EDGE + 0.01); expect(SLIM * 2).toBeLessThan(1);
  });
});
void isFloor;

describe('laying many pieces with two presses', () => {
  const at = (x: number, y: number, z: number, id = 'timber') => ({ c: cellOf(x, y, z), k: kindNo(id), t: 0, p: 1 });
  it('makes a row, a room that looks outwards, a whole floor and the corners of a roof', () => {
    expect(lay(new Map(), at(2, 0, 3), at(6, 0, 3))).toHaveLength(5);
    const room = lay(new Map(), at(8, 1, 9), at(3, 0, 3)); expect(room).toHaveLength(2 * 6 + 2 * 5); expect(room.every((q) => placeOf(q.c)[1] === 1)).toBe(true);
    expect(room.find((q) => q.c === cellOf(5, 1, 9))!.t).toBe(0); expect(room.find((q) => q.c === cellOf(5, 1, 3))!.t).toBe(2);
    const f = { c: floorCell(1, 1), k: kindNo('boards'), t: 0, p: 1 }; expect(lay(new Map(), f, { ...f, c: floorCell(4, 5) })).toHaveLength(20);
    const roof = lay(new Map(), at(2, 3, 2, 'slope'), at(6, 3, 6, 'slope')); expect(roof.filter((q) => KINDS[q.k].id === 'corner').map((q) => q.t).sort()).toEqual([0, 1, 2, 3]);
  });
  it('leaves what stands there, and never lays more than a house holds', () => {
    const h: House = new Map([[cellOf(4, 0, 3), at(4, 0, 3, 'door')]]); expect(lay(h, at(2, 0, 3), at(6, 0, 3)).map((q) => placeOf(q.c)[0])).toEqual([2, 3, 5, 6]);
    expect(lay(new Map(), at(0, 0, 0, 'tree'), at(13, 0, 13, 'tree')).length).toBeLessThanOrEqual(MAX_HEAVY);
  });
});

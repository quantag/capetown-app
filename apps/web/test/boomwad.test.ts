// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Maps from .wad files without a browser: a small file is made here (rooms, a door, a key door, stairs, a way out),
// read, and must come out as a map of Boom that can be played to its end. Then files with nonsense in them.
// Run: cd apps/server && npx tsx ../web/test/boomwad.test.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { mapFaults } from '../src/lib/boomedit/check';
import { floorAt, signAt, type BoomMap } from '../src/lib/boomedit/model';
import { convert, isWad, wadMap, wadMaps, type WadParts } from '../src/lib/boomedit/wad';

let bad = 0;
const check = (name: string, v: boolean, more: unknown = '') => { if (!v) { bad++; console.log('FAIL', name, more); } };

// ---------- a file made by hand ----------
interface Sec { f: number; c: number; ft?: string; ct?: string; l?: number; kind?: number; tag?: number }
interface Ln { p: [number, number, number, number]; a: number; b?: number; kind?: number; tag?: number; flags?: number }
interface Th { x: number; y: number; type: number; face?: number; flags?: number }
const name8 = (v: DataView, at: number, s: string) => { for (let i = 0; i < 8; i++) v.setUint8(at + i, i < s.length ? s.charCodeAt(i) : 0); };
function parts(S: Sec[], L: Ln[], T: Th[]): Record<string, Uint8Array> {
  const pts: string[] = [], pt = (x: number, y: number) => { const k = `${x},${y}`; let i = pts.indexOf(k); if (i < 0) { i = pts.length; pts.push(k); } return i; };
  const lines = new DataView(new ArrayBuffer(L.length * 14)), sideList: number[] = [];
  L.forEach((l, i) => {
    const side = (s: number | undefined) => (s === undefined ? 0xffff : sideList.push(s) - 1);
    lines.setUint16(i * 14, pt(l.p[0], l.p[1]), true); lines.setUint16(i * 14 + 2, pt(l.p[2], l.p[3]), true); lines.setUint16(i * 14 + 4, l.flags ?? (l.b === undefined ? 1 : 4), true);
    lines.setUint16(i * 14 + 6, l.kind ?? 0, true); lines.setUint16(i * 14 + 8, l.tag ?? 0, true); lines.setUint16(i * 14 + 10, side(l.a), true); lines.setUint16(i * 14 + 12, side(l.b), true);
  });
  const sides = new DataView(new ArrayBuffer(sideList.length * 30));
  sideList.forEach((s, i) => { name8(sides, i * 30 + 4, '-'); name8(sides, i * 30 + 12, '-'); name8(sides, i * 30 + 20, 'BRICK1'); sides.setUint16(i * 30 + 28, s, true); });
  const verts = new DataView(new ArrayBuffer(pts.length * 4));
  pts.forEach((k, i) => { const [x, y] = k.split(',').map(Number); verts.setInt16(i * 4, x, true); verts.setInt16(i * 4 + 2, y, true); });
  const sectors = new DataView(new ArrayBuffer(S.length * 26));
  S.forEach((s, i) => { sectors.setInt16(i * 26, s.f, true); sectors.setInt16(i * 26 + 2, s.c, true); name8(sectors, i * 26 + 4, s.ft ?? 'FLOOR4_8'); name8(sectors, i * 26 + 12, s.ct ?? 'CEIL3_5'); sectors.setInt16(i * 26 + 20, s.l ?? 160, true); sectors.setInt16(i * 26 + 22, s.kind ?? 0, true); sectors.setInt16(i * 26 + 24, s.tag ?? 0, true); });
  const things = new DataView(new ArrayBuffer(T.length * 10));
  T.forEach((t, i) => { things.setInt16(i * 10, t.x, true); things.setInt16(i * 10 + 2, t.y, true); things.setInt16(i * 10 + 4, t.face ?? 0, true); things.setInt16(i * 10 + 6, t.type, true); things.setInt16(i * 10 + 8, t.flags ?? 7, true); });
  const u = (v: DataView) => new Uint8Array(v.buffer);
  return { THINGS: u(things), LINEDEFS: u(lines), SIDEDEFS: u(sides), VERTEXES: u(verts), SECTORS: u(sectors) };
}
const views = (p: Record<string, Uint8Array>): WadParts => { const v = (k: string) => new DataView(p[k].buffer, p[k].byteOffset, p[k].byteLength); return { things: v('THINGS'), lines: v('LINEDEFS'), sides: v('SIDEDEFS'), verts: v('VERTEXES'), sectors: v('SECTORS') }; };
/** A whole file: each map is a name with nothing in it and its pieces behind it. */
function wad(maps: [string, Record<string, Uint8Array>][], kind = 'PWAD'): Blob {
  const lumps: [string, Uint8Array][] = maps.flatMap(([n, p]) => [[n, new Uint8Array(0)] as [string, Uint8Array], ...Object.entries(p)]);
  const size = 12 + lumps.reduce((n, l) => n + l[1].length, 0), out = new Uint8Array(size + lumps.length * 16), v = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = kind.charCodeAt(i);
  v.setInt32(4, lumps.length, true); v.setInt32(8, size, true);
  let at = 12; lumps.forEach(([n, b], i) => { out.set(b, at); v.setInt32(size + i * 16, at, true); v.setInt32(size + i * 16 + 4, b.length, true); name8(v, size + i * 16 + 8, n); at += b.length; });
  return new Blob([out]);
}

// Room A (the start) with a door east to room B, stairs from B up to room C (the red key), a red door north of A to room E (the way out).
const A = 0, D = 1, B = 2, C = 7, RED = 8, E = 9;
const SECTORS: Sec[] = [{ f: 0, c: 128 }, { f: 0, c: 0 }, { f: 0, c: 128, l: 255 }, { f: 16, c: 192 }, { f: 32, c: 192 }, { f: 48, c: 192 }, { f: 64, c: 192 }, { f: 80, c: 208, ft: 'NUKAGE1', kind: 7, ct: 'F_SKY1' }, { f: 0, c: 0 }, { f: 0, c: 128 }];
const LINES: Ln[] = [
  { p: [0, 0, 0, 256], a: A }, { p: [0, 256, 64, 256], a: A }, { p: [64, 256, 128, 256], a: A, b: RED, kind: 28 }, { p: [128, 256, 256, 256], a: A },
  { p: [256, 256, 256, 128], a: A }, { p: [256, 128, 256, 64], a: A, b: D, kind: 1 }, { p: [256, 64, 256, 0], a: A }, { p: [256, 0, 0, 0], a: A },
  { p: [256, 128, 272, 128], a: D }, { p: [272, 64, 256, 64], a: D }, { p: [272, 64, 272, 128], a: B, b: D, kind: 1 },
  { p: [272, 0, 272, 64], a: B }, { p: [272, 128, 272, 256], a: B }, { p: [272, 256, 528, 256], a: B }, { p: [528, 256, 528, 128], a: B }, { p: [528, 128, 528, 64], a: B, b: 3 }, { p: [528, 64, 528, 0], a: B }, { p: [528, 0, 272, 0], a: B },
  ...[0, 1, 2, 3].flatMap((i): Ln[] => { const x = 528 + 32 * i; return [{ p: [x, 128, x + 32, 128], a: 3 + i }, { p: [x + 32, 64, x, 64], a: 3 + i }, { p: [x + 32, 128, x + 32, 64], a: 3 + i, b: i < 3 ? 4 + i : C }]; }),
  { p: [656, 0, 656, 64], a: C }, { p: [656, 128, 656, 256], a: C }, { p: [656, 256, 912, 256], a: C }, { p: [912, 256, 912, 0], a: C }, { p: [912, 0, 656, 0], a: C },
  { p: [64, 256, 64, 272], a: RED }, { p: [128, 272, 128, 256], a: RED }, { p: [128, 272, 64, 272], a: E, b: RED, kind: 28 },
  { p: [256, 272, 128, 272], a: E }, { p: [64, 272, 0, 272], a: E }, { p: [0, 272, 0, 512], a: E }, { p: [0, 512, 64, 512], a: E }, { p: [64, 512, 128, 512], a: E, kind: 11 }, { p: [128, 512, 256, 512], a: E }, { p: [256, 512, 256, 272], a: E },
];
const THINGS: Th[] = [{ x: 96, y: 96, type: 1, face: 90 }, { x: 400, y: 160, type: 3001 }, { x: 800, y: 160, type: 13 }, { x: 400, y: 32, type: 2001 }, { x: 160, y: 400, type: 3004 }, { x: 420, y: 160, type: 9999 }, { x: 32, y: 32, type: 3004, flags: 1 }, { x: 32, y: 32, type: 2, flags: 7 }];
const made = parts(SECTORS, LINES, THINGS), { map, notes } = convert(views(made), 'Trial');
const show = (m: BoomMap) => `\n${m.plan.map((r) => r.replace(/[\u00c0-\u02ff]/g, (c) => String.fromCharCode(97 + ((c.charCodeAt(0) - 0xc0) % 26)))).join('\n')}\n${JSON.stringify(m.things)} ${JSON.stringify(notes)}`;
const find = (m: BoomMap, s: string) => m.plan.flatMap((r, y) => [...r].flatMap((c, x) => (c === s ? [[x, y]] : [])));
const thing = (k: string) => map.things.filter((t) => t.k === k);

check('the map is as large as its rooms, with a wall around', map.plan[0].length === 17 && map.plan.length === 10 && notes.cell === 64, show(map));
check('you start in the first room, looking up the plan', thing('P').length === 1 && thing('P')[0].x === 2 && thing('P')[0].y === 7 && Math.abs(map.face + Math.PI / 2) < 1e-9, [thing('P'), map.face]);
check('the door between two rooms is one door', find(map, 'D').length === 1 && find(map, 'D')[0].join() === '5,7', find(map, 'D'));
check('the thin wall beside the door is a wall: the rooms did not grow together', [5, 6, 8].every((y) => !floorAt(map, 5, y)) && !!floorAt(map, 4, 6) && !!floorAt(map, 6, 6), show(map));
check('the door that wants the red key is a red door', find(map, 'r').length === 1 && find(map, 'r')[0].join() === '2,4', find(map, 'r'));
check('the way out is one, in the wall of the last room', find(map, 'X').length === 1 && find(map, 'X')[0].join() === '2,0' && notes.exit, find(map, 'X'));
check('the red key lies up the stairs', thing('r').length === 1 && (floorAt(map, thing('r')[0].x, thing('r')[0].y)?.f ?? 0) > 0.5, thing('r'));
const stairs = [8, 9, 10, 11].map((x) => floorAt(map, x, 7)?.f ?? NaN);
check('every step of the stairs can be climbed', stairs.every((f, i) => i === 0 || (f - stairs[i - 1] > 0 && f - stairs[i - 1] <= 0.27)) && stairs[0] <= 0.27, stairs);
check('acid is acid and burns, under the open sky', floorAt(map, 13, 6)?.ft === 4 && floorAt(map, 13, 6)?.hurt === 3 && floorAt(map, 13, 6)?.ct === 7, floorAt(map, 13, 6));
check('light is carried over', floorAt(map, 7, 6)?.l === 15 && floorAt(map, 2, 6)?.l === 9, [floorAt(map, 7, 6)?.l, floorAt(map, 2, 6)?.l]);
check('the walls show the nearest of our pictures', signAt(map, 1, 9) === '#' ? false : signAt(map, 2, 9) === 'B', signAt(map, 2, 9));
check('monsters and weapons became ours', thing('m').length === 1 && thing('z').length === 1 && thing('2').length === 1 && notes.foes === 2 && notes.items === 2, map.things);
check('what Boom has nothing for is counted, what is for other players or other skills is left out silently', notes.unknown === 1 && map.things.length === 5, notes);
check('the map can be played to its end as it came', mapFaults(map).length === 0, [mapFaults(map), show(map)]);

// A lift between a low and a high room, opened from elsewhere; a door opened by a switch; a sector that is shut with no word why.
{
  const S2: Sec[] = [{ f: 0, c: 128 }, { f: 128, c: 256, tag: 5 }, { f: 128, c: 256 }, { f: 0, c: 0, tag: 6 }, { f: 0, c: 128 }];
  const L2: Ln[] = [
    { p: [0, 128, 128, 128], a: 0 }, { p: [128, 128, 128, 0], a: 0, b: 1, kind: 62, tag: 5 }, { p: [128, 0, 0, 0], a: 0, kind: 63, tag: 6 }, { p: [0, 0, 0, 128], a: 0, b: 3 },
    { p: [128, 128, 192, 128], a: 1 }, { p: [192, 0, 128, 0], a: 1 }, { p: [192, 128, 192, 0], a: 1, b: 2 },
    { p: [192, 128, 320, 128], a: 2 }, { p: [320, 128, 320, 0], a: 2, kind: 11 }, { p: [320, 0, 192, 0], a: 2 },
    { p: [-64, 128, 0, 128], a: 3 }, { p: [0, 0, -64, 0], a: 3 }, { p: [-64, 128, -64, 0], a: 4, b: 3 },
    { p: [-192, 128, -64, 128], a: 4 }, { p: [-64, 0, -192, 0], a: 4 }, { p: [-192, 0, -192, 128], a: 4 },
  ];
  const r = convert(views(parts(S2, L2, [{ x: 32, y: 96, type: 1 }, { x: -100, y: 30, type: 16 }])), 'Lift');
  check('a lift is a lift', find(r.map, 'E').map((c) => c.join()).join(' ') === '6,1 6,2', show(r.map));
  check('a door opened from elsewhere is a door one can open', find(r.map, 'D').map((c) => c.join()).join(' ') === '3,1 3,2', show(r.map));
  check('and that map is played too', mapFaults(r.map).length === 0, [mapFaults(r.map), show(r.map)]);
  check('the largest monster stands where it has room', r.map.things.some((t) => t.k === 'F' || t.k === 'u'), r.map.things);
}

// ---------- the file around the map ----------
const file = wad([['E1M1', made], ['MAP02', made], ['NEWER', { ...made, BEHAVIOR: new Uint8Array(4) }]]);
const run = async () => {
  // The same file lies beside this test for the test in the browser (e2e/boomedit.mjs); WRITE=1 makes it anew.
  const kept = new URL('./fixtures/trial.wad', import.meta.url);
  if (process.env.WRITE) writeFileSync(kept, new Uint8Array(await file.arrayBuffer()));
  check('the file for the test in the browser is this one', Buffer.from(await file.arrayBuffer()).equals(readFileSync(kept)));
  check('a .wad file is known by its first bytes', (await isWad(file)) && !(await isWad(new Blob(['{"plan":[]}']))) && !(await isWad(new Blob(['PW']))));
  const list = await wadMaps(file);
  check('its maps are listed, those in a newer form counted', list.maps.map((m) => m.name).join() === 'E1M1,MAP02' && list.other === 1, list);
  const one = await wadMap(file, list.maps[1], 'My  levels.WAD');
  check('a map of the file comes out the same, named after file and map', one.map.name === 'My  levels MAP02' && one.map.plan.join() === map.plan.join(), one.map.name);
  const fails = async (f: Blob) => wadMaps(f).then(() => '', (e) => (e as Error).message);
  const bytes = new Uint8Array(await file.arrayBuffer()), with32 = (at: number, v: number) => { const b = bytes.slice(); new DataView(b.buffer).setInt32(at, v, true); return new Blob([b]); };
  check('a list of pieces outside the file is refused', (await fails(with32(8, bytes.length))).includes('damaged') && (await fails(with32(8, -5))).includes('damaged') && (await fails(with32(4, 2_000_000))).includes('damaged') && (await fails(with32(4, -1))).includes('damaged'));
  check('a file that is no .wad is refused', (await fails(new Blob(['x'.repeat(100)]))).includes('not a .wad'));
  // A piece that points outside the file is not taken for a piece: the map is not listed.
  const dir = new DataView(bytes.buffer).getInt32(8, true);
  check('a piece outside the file is no piece', (await wadMaps(with32(dir + 16, bytes.length - 2))).maps.length === 1 && (await wadMaps(with32(dir + 16 + 4, -9))).maps.length === 1);

  // ---------- nonsense ----------
  // Every number of the map replaced by chance, thousands of times: it is a map of Boom or a plain refusal, and never takes long.
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let maps = 0, refused = 0, slow = 0, wrong = '';
  for (let n = 0; n < 1500; n++) {
    const p: Record<string, Uint8Array> = {};
    for (const [k, b] of Object.entries(made)) { const c = b.slice(0, n % 7 === 0 ? Math.floor(rnd() * b.length) : b.length); const hits = 1 + Math.floor(rnd() * (n % 3 ? 4 : 60)); for (let i = 0; i < hits && c.length; i++) c[Math.floor(rnd() * c.length)] = Math.floor(rnd() * 256); p[k] = c; }
    const t = Date.now();
    try { const r = convert(views(p), 'x'); maps++; mapFaults(r.map); if (r.map.plan.length > 64 || r.map.plan[0].length > 64 || r.map.things.length > 400) wrong = 'too large'; } catch (e) { refused++; if (!(e instanceof Error) || !/\.wad/.test(e.message)) wrong = String((e as Error).stack); }
    if (Date.now() - t > 1500) slow++;
  }
  check('nonsense in a map gives a map or a refusal', !wrong && maps > 100 && !slow, [wrong, maps, refused, slow]);
  // The largest map the form allows, all lines across the whole plane.
  { const big = 65535, lines = new Uint8Array(big * 14), v = new DataView(lines.buffer); for (let i = 0; i < big; i++) { v.setUint16(i * 14, i % 4, true); v.setUint16(i * 14 + 2, (i + 1) % 4, true); v.setUint16(i * 14 + 10, 0, true); v.setUint16(i * 14 + 12, 0xffff, true); }
    const verts = new Uint8Array(16), w = new DataView(verts.buffer); [[-32768, -32768], [-32768, 32767], [32767, 32767], [32767, -32768]].forEach(([x, y], i) => { w.setInt16(i * 4, x, true); w.setInt16(i * 4 + 2, y, true); });
    const t = Date.now(), r = convert(views({ ...made, LINEDEFS: lines, VERTEXES: verts }), 'big');
    check('the largest map there can be is read in a moment', Date.now() - t < 4000 && r.map.plan.length <= 64, Date.now() - t); }
  // Two shapes made to keep the work busy, each inside every limit of the form (found by the security read).
  { const dv = (n: number) => new DataView(new ArrayBuffer(n)), timed = (p: WadParts) => { const t = Date.now(); try { convert(p, 'x'); } catch (e) { if (!/\.wad/.test((e as Error).message)) return 1e9; } return Date.now() - t; };
    // All sectors under one tag, and every line a door that names it.
    { const NS = 65536, NL = 65535, verts = dv(16), sectors = dv(NS * 26), sides = dv(60), lines = dv(NL * 14), things = dv(10);
      [[0, 0], [2000, 0], [2000, 2000], [0, 2000]].forEach(([x, y], i) => { verts.setInt16(i * 4, x, true); verts.setInt16(i * 4 + 2, y, true); });
      for (let i = 0; i < NS; i++) { sectors.setInt16(i * 26 + 2, 128, true); sectors.setInt16(i * 26 + 20, 160, true); sectors.setInt16(i * 26 + 24, 1, true); }
      sides.setUint16(28, 0, true); sides.setUint16(58, 1, true);
      for (let i = 0; i < NL; i++) { const a = i * 14; lines.setUint16(a, i % 4, true); lines.setUint16(a + 2, (i + 1) % 4, true); lines.setUint16(a + 6, 2, true); lines.setUint16(a + 8, 1, true); lines.setUint16(a + 10, 0, true); lines.setUint16(a + 12, 0xffff, true); }
      things.setInt16(0, 1000, true); things.setInt16(2, 1000, true); things.setInt16(6, 1, true);
      const ms = timed({ things, lines, sides, verts, sectors }); check('one tag on all sectors and all lines is read in a moment', ms < 4000, ms); }
    // One sector that touches 60,000 others, and every cell a sector of its own beside it.
    { const G = 62, C = 64, NS = 65536, vs: number[][] = [], ls: number[][] = [], V = (x: number, y: number) => vs.push([x, y]) - 1; let sec = 1;
      for (let y = 0; y < G && vs.length < 60000; y++) for (let x = 0; x < G; x++) { const s = sec++, a = V(x * C + 2, -(y * C + 2)), b = V(x * C + C - 2, -(y * C + 2)), c = V(x * C + C - 2, -(y * C + C - 2)), d = V(x * C + 2, -(y * C + C - 2)); ls.push([a, b, s, 0], [b, c, s, 0], [c, d, s, 0], [d, a, s, 0]); }
      const e1 = V(10, -10), e2 = V(11, -10); while (ls.length < 65535 && sec < NS) ls.push([e1, e2, sec++, 0]);
      const verts = dv(vs.length * 4), sectors = dv(NS * 26), sides = dv(NS * 30), lines = dv(ls.length * 14), things = dv(10);
      vs.forEach(([x, y], i) => { verts.setInt16(i * 4, x, true); verts.setInt16(i * 4 + 2, y, true); });
      for (let i = 0; i < NS; i++) { sectors.setInt16(i * 26, (i * 40) % 2000, true); sectors.setInt16(i * 26 + 2, 3000, true); sectors.setInt16(i * 26 + 20, 160, true); sides.setUint16(i * 30 + 28, i, true); }
      ls.forEach(([a, b, r, l], i) => { const o = i * 14; lines.setUint16(o, a, true); lines.setUint16(o + 2, b, true); lines.setUint16(o + 10, r, true); lines.setUint16(o + 12, l, true); });
      things.setInt16(0, 32, true); things.setInt16(2, -32, true); things.setInt16(6, 1, true);
      const ms = timed({ things, lines, sides, verts, sectors }); check('a sector that touches all others is read in a moment or refused', ms < 6000, ms); } }
  console.log(bad ? `${bad} FAILED` : 'All checks passed.');
};
void run();

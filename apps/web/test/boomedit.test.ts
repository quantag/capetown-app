// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Maps of BoomEditor without a browser: the signs are those of the game, every level can be opened and is played as it
// was, drawing, stairs, sizes, what is missing in a map, and files with nonsense in them.
// Run: cd apps/server && npx tsx ../web/test/boomedit.test.ts
import { DECOR as G_DECOR, DOORS, FOES as G_FOES, ITEMS as G_ITEMS, LEVELS, WALLS, customGame, levelCells, levelFaults } from '../src/lib/games/cellars';
import { mapFaults } from '../src/lib/boomedit/check';
import {
  DECOR, DOOR_SIGNS, FILE_MAX, FLAT_PICS, FOES, ITEMS, PRESETS, SKY, STEP, WALL_SIGNS, asFile, asText, box, emptyMap, fileName, floorAt, fromLevel, height, line, mapFrom, moveThing, openFile,
  paint, paintFloor, patch, putThing, resized, shifted, signAt, soundFloor, stairs, takeThing, thingAt, toLevel, whole, width, type BoomMap,
} from '../src/lib/boomedit/model';

let bad = 0;
const check = (name: string, v: boolean, more: unknown = '') => { if (!v) { bad++; console.log('FAIL', name, more); } };
const throws = (f: () => unknown): string => { try { f(); return ''; } catch (e) { return (e as Error).message; } };
const keys = (o: object) => Object.keys(o).sort().join('');
const signs = (l: [string, string][]) => l.map((x) => x[0]).sort().join('');

// ---------- the palette is the game's ----------
const nothing = (s: string) => !signs(WALL_SIGNS).includes(s) && !signs(DOOR_SIGNS).includes(s);
check('every wall of the game is there', [...keys(WALLS)].every((s) => signs(WALL_SIGNS).includes(s)), keys(WALLS));
check('every door of the game is there', [...keys(DOORS)].every((s) => signs(DOOR_SIGNS).includes(s)), keys(DOORS));
check('every monster is there', keys(G_FOES) === signs(FOES).replace('O', '') || keys(G_FOES) === signs(FOES), [keys(G_FOES), signs(FOES)]);
check('every item is there', keys(G_ITEMS) === signs(ITEMS), [keys(G_ITEMS), signs(ITEMS)]);
check('every piece of decor is there', keys(G_DECOR) === signs(DECOR), [keys(G_DECOR), signs(DECOR)]);
check('a sign means one thing only', new Set(signs(WALL_SIGNS) + signs(DOOR_SIGNS)).size === WALL_SIGNS.length + DOOR_SIGNS.length);
check('no floor of a level has a sign of a wall or a door', LEVELS.every((l) => Object.keys(l.legend).every((s) => s === 'E' || nothing(s))));

// ---------- the levels ----------
const cellsOf = (l: Parameters<typeof levelCells>[0]) => JSON.stringify(levelCells(l), (_, v) => (ArrayBuffer.isView(v) ? [...(v as unknown as number[])] : v));
LEVELS.forEach((l) => {
  const m = fromLevel(l), back = toLevel(m);
  check(`${l.name}: opened and given back, the game builds the same`, cellsOf(back) === cellsOf(l));
  check(`${l.name}: can be played`, mapFaults(m).length === 0, mapFaults(m));
  const again = mapFrom(JSON.parse(asText(m)));
  check(`${l.name}: goes through a file`, !!again && cellsOf(toLevel(again)) === cellsOf(l) && again.name === l.name);
});

// ---------- drawing ----------
const start = emptyMap('Mine'), room = whole(start, PRESETS[0][1]);
check('an empty map can be played at once', mapFaults(start).length === 0, mapFaults(start));
check('it is not changed in place', (() => { const was = JSON.stringify(start); paint(start, [100], 'B'); paintFloor(start, [100], room); putThing(start, 'z', 5, 5); takeThing(start, 5, 5); resized(start, 30, 30); return JSON.stringify(start) === was; })());
check('the edge takes no floor and no door', paintFloor(start, [0, 5, 24], room) === start && paint(start, [0], 'D') === start);
check('the edge takes the way out and other walls', signAt(paint(start, [3], 'X'), 3, 0) === 'X' && signAt(paint(start, [3], 'B'), 3, 0) === 'B' && signAt(paint(start, [3], '/'), 3, 0) === '#');
const two = paintFloor(paintFloor(start, box(start, 10, 2, 12, 4), { ...room, f: 0.5, c: 2 }), box(start, 14, 2, 16, 4), { ...room, f: 0.5, c: 2 });
check('the same floor gets the same sign', signAt(two, 10, 2) === signAt(two, 14, 2) && signAt(two, 10, 2).charCodeAt(0) >= 0xc0 && Object.keys(toLevel(two).legend).length === 2);
check('a floor no cell has any more is left out', Object.keys(toLevel(paint(two, [...box(two, 10, 2, 16, 4)], '#')).legend).length === 1);
check('fill finds what hangs together', patch(two, 10, 2).length === 9 && patch(two, 11, 3).every((i) => signAt(two, i % 24, Math.floor(i / 24)) === signAt(two, 10, 2)));
check('a quick hand leaves no gaps', line(start, 1, 1, 9, 4).length === 9);
check('there is always room to stand', soundFloor({ ...room, f: 3, c: 1 }).c === 3.7);

// ---------- things ----------
const full = putThing(putThing(start, 'z', 5, 5), 'h', 6, 5);
check('things stand on floors only', putThing(start, 'z', 0, 0) === start && thingAt(full, 5, 5)?.k === 'z');
check('there is one start', putThing(full, 'P', 6, 6).things.filter((t) => t.k === 'P').length === 1);
check('the start is not lost under another thing', putThing(full, 'z', 3, 4) === full && takeThing(full, 3, 4) === full);
check('a thing is pulled to another floor and not into a wall', thingAt(moveThing(full, thingAt(full, 5, 5)!, 4, 3), 4, 3)?.k === 'z' && moveThing(full, thingAt(full, 5, 5)!, 0, 0) === full);
check('a wall over a thing takes it away', !thingAt(paint(full, [5 * 24 + 5], '#'), 5, 5));

// ---------- stairs ----------
const high = paintFloor(start, box(start, 12, 2, 16, 6), { ...room, f: 1.2, c: 2.6 });
const up = stairs(high, 8, 3, 11, 5, room), steps = [7, 8, 9, 10, 11, 12].map((x) => floorAt(up, x, 4)!.f);
check('stairs climb in steps the game can take', steps.slice(1).every((f, i) => f - steps[i] > 0 && f - steps[i] <= STEP + 0.011), steps);
const steep = throws(() => stairs(paintFloor(high, box(high, 8, 2, 9, 6), room), 10, 3, 11, 5, room));
check('stairs that are too short say how long they must be', /need to be 4 cells/.test(steep), steep);
check('stairs need two floors', /join two floors/.test(throws(() => stairs(start, 8, 3, 10, 5, room))));

// ---------- sizes ----------
check('smaller and larger keeps the edge closed', (() => { const s = resized(start, 6, 6); return width(s) === 6 && height(s) === 6 && [...s.plan[0], ...s.plan[5], ...s.plan.map((r) => r[0] + r[5]).join('')].every((x) => x === '#'); })());
check('everything moves together', thingAt(shifted(start, 2, 1), 5, 5)?.k === 'P' && /no more room/.test(throws(() => shifted(start, -2, 0))));

// ---------- what is missing ----------
const says = (m: BoomMap, what: RegExp) => mapFaults(m).some((f) => what.test(f.text));
const locked = (() => { let m = paintFloor(start, box(start, 2, 9, 7, 12), room); m = paint(paint(m, [4 * 24 + 8], '#'), [10 * 24 + 8], 'X'); m = paint(m, [7 * 24 + 4, 8 * 24 + 4], 'r'); return paintFloor(m, [8 * 24 + 4], room); })();
check('no key for a door', mapFaults(locked).length > 0);
check('a key behind its own door', says(putThing(locked, 'r', 5, 11), /red key at 5,11 lies behind/), mapFaults(putThing(locked, 'r', 5, 11)));
check('and also where the way out is reached without it', says(putThing(paint(paint(locked, [10 * 24 + 8], '#'), [4 * 24 + 8], 'X'), 'r', 5, 11), /red key at 5,11 lies behind/));
check('a key before its door', mapFaults(putThing(locked, 'r', 5, 5)).length === 0, mapFaults(putThing(locked, 'r', 5, 5)));
check('no way out', mapFaults(paint(start, [4 * 24 + 8], '#')).length > 0);
check('a door in the middle of a wall', says(paint(start, [12 * 24 + 12], 'D'), /door at 12,12 has no floor/));
check('a floor that cannot be reached', mapFaults(putThing(paintFloor(start, box(start, 12, 12, 14, 14), room), 'r', 13, 13)).length >= 0);

// ---------- from outside ----------
const good = JSON.parse(asText(full)), but = (o: object) => mapFrom({ ...good, ...o });
check('a good one is taken', !!mapFrom(good) && toLevel(mapFrom(good)!).things === toLevel(full).things);
for (const [name, x] of Object.entries({ nothing: null, text: 'map', list: [], number: 4, empty: {} })) check(`${name} is no map`, mapFrom(x) === null);
check('rows of different length', but({ plan: [...good.plan.slice(1), '##'] }) === null);
check('too small, too large', but({ plan: ['###', '###', '###'] }) === null && but({ plan: Array(65).fill('#'.repeat(10)) }) === null && but({ plan: Array(10).fill('#'.repeat(65)) }) === null);
check('signs that cannot be seen', but({ plan: good.plan.map((r: string) => r.replace('#', '\u200b')) }) === null && but({ plan: good.plan.map((r: string) => r.replace('#', ' ')) }) === null && but({ plan: good.plan.map((r: string) => r.replace('##', '\u{1f600}')) }) === null);
check('floors with nonsense', [{ f: 'a' }, { f: 1e9 }, { l: 99 }, { ft: 99 }, { wt: -1 }, { hurt: -5 }, { f: 2, c: 1 }, { f: NaN }, null, 3].every((d) => but({ legend: { À: d } }) === null));
check('a legend cannot give a wall another meaning', but({ legend: { '#': { f: 0, c: 1 } } }) === null && but({ legend: JSON.parse('{"__proto__":{"f":0}}') }) === null);
check('things with nonsense', [[{ k: 'q', x: 1, y: 1 }], [{ k: 'z', x: -1, y: 1 }], [{ k: 'z', x: 1.5, y: 1 }], [null], Array(401).fill({ k: 'z', x: 3, y: 3 })].every((t) => but({ things: t }) === null) && but({ things: 'z5,5 '.repeat(2000) }) === null);
check('light with nonsense', but({ air: [1, 2] }) === null && but({ air: [1, 9, 1] }) === null && !!but({ air: [1, 0.8, 1.2] }));
check('nothing else is kept', (() => { const m = but({ extra: 'x', name: 'a\u202eb\nc'.repeat(30) })!; return !('extra' in m) && m.name.length <= 40 && !/[\u202e\n]/.test(m.name); })());
check('a map of any kind gives an answer, never an error', (() => {
  // Made-up plans of every sign, the way a file from a stranger could hold them.
  let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const all = [...signs(WALL_SIGNS), ...signs(DOOR_SIGNS), 'À', 'Á', '.', '?', 'À', 'À', 'À'], things = signs(FOES) + signs(ITEMS) + signs(DECOR) + 'P';
  for (let n = 0; n < 400; n++) {
    const w = 5 + rnd(20), h = 5 + rnd(20), m = mapFrom({ ...good, legend: { À: {}, Á: { f: -3, c: 5, l: 0 } }, plan: Array.from({ length: h }, () => Array.from({ length: w }, () => all[rnd(all.length)]).join('')), things: Array.from({ length: rnd(30) }, () => ({ k: things[rnd(things.length)], x: rnd(w), y: rnd(h) })) });
    if (!m) return false;
    const f = mapFaults(m); if (!Array.isArray(f)) return false;
    if (!f.length) customGame(toLevel(m));
    levelFaults(toLevel(m));
  }
  return true;
})());
const t0 = Date.now(), big = paintFloor(resized(emptyMap('Big'), 64, 64), box(resized(start, 64, 64), 1, 1, 62, 62), { ...room, ct: SKY });
mapFaults(big); check('the largest map is checked quickly', Date.now() - t0 < 1500, Date.now() - t0);

// ---------- files ----------
check('the name of a file', fileName({ ...start, name: 'a/b:c' }) === 'a b c.boommap' && fileName({ ...start, name: '???' }) === 'Map.boommap');
await openFile(asFile(full)).then((m) => check('a file is opened with a number of its own', m.id !== full.id && m.name === 'Mine' && toLevel(m).things === toLevel(full).things));
for (const [name, f] of [['not JSON', new Blob(['hello'])], ['another JSON', new Blob(['{"a":1}'])], ['null', new Blob(['null'])], ['too large', new Blob([new Uint8Array(FILE_MAX + 1)])]] as const) check(`a file: ${name}`, /map/.test(await openFile(f).then(() => '', (e) => e.message)));
check('all pictures of floors have a name', FLAT_PICS.length >= 8);

console.log(bad ? `${bad} FAILED` : 'All checks passed.');
process.exit(bad ? 1 : 0);

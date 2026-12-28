// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Food tool without a browser: the table, finding a food by what is typed, reading amounts, what a day needs,
// the advice, the alcohol estimate and the limits. Run from apps/server: npx tsx ../web/test/food.test.ts
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { course, water } from '../src/lib/food/alcohol';
import { advise, needs, salt, sum } from '../src/lib/food/body';
import { find, words, type Food } from '../src/lib/food/find';
import { LIMITS, limitOf } from '../src/lib/food/limits';
import { N, N_COUNT } from '../src/lib/food/n';
import { FIRST } from '../src/lib/food/words';

// The store asks the browser's storage, which is not here; only its checks are used.
registerHooks({ resolve: (spec, ctx, next) => (spec === '../storage' ? { url: 'data:text/javascript,export const secureGet=async()=>undefined,secureSet=async()=>{}', shortCircuit: true } : next(spec, ctx)) });
const { tableOf, perMl, strength } = await import('../src/lib/food/table');
const { guess } = await import('../src/lib/food/parse');
const { clean, cleanMe, dayOf, isDay } = await import('../src/lib/food/store');

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };

// The table
const t = tableOf(JSON.parse(readFileSync(new URL('../src/assets/food.json', import.meta.url), 'utf8'))), foods = t.foods;
const named = (name: string): Food => foods.find((f) => f.name === name)!;
is('the table is whole', [foods.length > 5000, foods.every((f) => f.n.length === N_COUNT && f.usual > 0), foods.filter((f) => f.drink).length > 400], [true, true, true]);
is('no food has more of something than it weighs', foods.filter((f) => f.n[N.protein] + f.n[N.fat] + f.n[N.carbs] + f.n[N.alcohol] > 103 || f.n[N.sugar] > f.n[N.carbs] + 1 || f.n[N.sat] > f.n[N.fat] + 1).map((f) => f.name), []);
is('every usual food of a plain word is in the table', FIRST.filter(([, name]) => !named(name)).map(([w]) => w), []);
is('what cannot be a table', [() => tableOf(null), () => tableOf({ foods: [['x', 0, [1], [], 100]] })].map((f) => { try { f(); return 'taken'; } catch { return 'refused'; } }), ['refused', 'refused']);
is('dishes of the photo model lead to foods', [Object.keys(t.dishes).length > 200, Object.keys(t.near).length > 300, Object.values(t.dishes).every((i) => !!foods[i])], [true, true, true]);
is('a beer and a vodka by their strength', [strength(named('Beer')), strength(named('Vodka')), strength(named('Wine, red'))].map((x) => Math.round(x)), [5, 40, 14]);
is('a millilitre of a drink', [perMl(named('Beer')) > 1 && perMl(named('Beer')) < 1.03, perMl(named('Bread'))], [true, 1]);

// Finding
const top = (q: string) => find(foods, q, 1)[0]?.name;
for (const [q, want] of [
  ['egg', 'Egg, whole, boiled or poached'], ['Eggs', 'Egg, whole, boiled or poached'], ['fried eggs', 'Egg, whole, fried'], ['apple', 'Apple, raw'], ['banana', 'Banana, raw'], ['salmon', 'Fish, salmon, baked or broiled'],
  ['white bread', 'Bread, white'], ['toast', 'Bread, white, toasted'], ['chips', 'Potato, french fries'], ['crisps', 'Potato chips, plain'], ['coke', 'Soft drink, cola'], ['greek salad', 'Greek Salad, no dressing'], ['chicken soup', 'Soup, chicken'],
  ['beer', 'Beer'], ['red wine', 'Wine, red'], ['whisky', 'Whiskey'], ['espresso', 'Coffee, espresso'], ['kefir', 'Kefir'],
  ['борщ', 'Soup, borscht'], ['Борща', 'Soup, borscht'], ['гречка', 'Buckwheat groats'], ['яйца', 'Egg, whole, boiled or poached'], ['красное вино', 'Wine, red'], ['пиво', 'Beer'], ['горілка', 'Vodka'], ['куриный суп', 'Soup, chicken'], ['жареная картошка', 'Potato, home fries'],
  ['Bier', 'Beer'], ['Brötchen', 'Roll, white, soft'], ['Käse', 'Cheese'], ['Rotwein', 'Wine, red'], ['Kartoffeln', 'Potato, boiled'],
]) is(`"${q}"`, top(q), want);
is('nonsense, signs and nothing find nothing', [find(foods, 'qqzzxw').length, find(foods, '||').length, find(foods, '').length, find(foods, 'and with the').length], [0, 0, 0, 0]);
is('while typing, the beginning of a word is enough', find(foods, 'bana', 3, true)[0]?.name, 'Banana, raw');
is('words without endings and accents', [words('Tomatoes, berries & Crème brûlée'), words('2 Eier')], [['tomato', 'berry', 'creme', 'brulee'], ['2', 'egg']]);

// Reading a meal
const read = (s: string) => guess(foods, s).map((g) => `${g.food?.name ?? `? ${g.text}`} ${Math.round(g.grams)}`);
is('a meal in one line', read('2 eggs, toast with butter, 200 g chicken and 0.5 l beer'), ['Egg, whole, boiled or poached 100', 'Bread, white, toasted 25', 'Butter 5', 'Chicken, baked, broiled, or roasted 200', 'Beer 508']);
is('what goes with a drink is a little', read('coffee with milk and sugar'), ['Coffee, brewed 203', 'Milk 31', 'Sugar 8']);
is('a dish the table has stays one', read('cheese sandwich'), ['Cheese sandwich 102']);
is('measures', [read('3 slices of pizza')[0], read('a glass of red wine')[0], read('330ml cola')[0], read('1,5 l water')[0], read('half a banana')[0], read('2 x espresso')[0], read('1/2 pizza')[0]],
  ['Pizza, cheese, from restaurant or fast food, medium crust 357', 'Wine, red 152', 'Soft drink, cola 347', 'Water 1522', 'Banana, raw 63', 'Coffee, espresso 61', 'Pizza, cheese, from restaurant or fast food, medium crust 119']);
is('in Russian', read('борщ, 2 куска хлеба и 100 г водки'), ['Soup, borscht 245', 'Bread 56', 'Vodka 100']);
is('in German', read('2 Brötchen mit Käse, 1 Tasse Kaffee'), ['Roll, white, soft 86', 'Cheese 9', 'Coffee, brewed 203']);
is('what the table does not have, and an amount with no food', [read('kvass'), read('200 g'), read(' , ; ')], [['? kvass 0'], [], []]);
is('a long line of signs does not hang', (() => { const s = performance.now(); guess(foods, 'a '.repeat(200) + ', '.repeat(200)); return performance.now() - s < 2000; })(), true);

// What a day needs
const man = { sex: 'm' as const, kg: 80, cm: 180, born: 1986, move: 2 as const }, at = new Date('2026-12-28T12:00:00');
is('energy by Mifflin and St Jeor', [needs(man, at).kcal, needs({ sex: 'f', kg: 60, cm: 165, born: 1996, move: 1 }, at).kcal, needs({}, at).kcal, needs({}, at).own], [2380, 1580, 2000, false]);
is('the values of the day', (({ protein, fatMin, fatMax, satMax, sugarMax, water }) => [protein, fatMin, fatMax, satMax, sugarMax, water])(needs(man, at)), [66, 53, 93, 26, 107, 2500]);
is('adding up, and salt from sodium', [sum([{ n: [1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, { n: [10, 20, 0, 0, 0, 0, 0, 0, 0, 0, 5] }]).slice(0, 2), salt(2000)], [[11, 22], 5]);
const day = (o: Partial<Record<keyof typeof N, number>>) => { const n = new Array(N_COUNT).fill(0); for (const [k, v] of Object.entries(o)) n[N[k as keyof typeof N]] = v; return n; };
const about = (n: number[], late: boolean) => advise(n, needs(man, at), late).map((a) => `${a.way} ${a.about}`);
is('too much is said at once', about(day({ kcal: 1500, sugar: 130, fat: 50, sat: 30, sodium: 2600, protein: 60, caffeine: 450 }), false), ['high sugar', 'high sat', 'high salt', 'high caffeine']);
is('too little only when the day is nearly done', [about(day({ kcal: 900, fat: 30, protein: 20, fibre: 5, water: 600 }), false), about(day({ kcal: 900, fat: 30, protein: 20, fibre: 5, water: 600 }), true)], [[], ['low energy', 'low protein', 'low fibre', 'low water']]);
is('too little fat for the energy eaten', about(day({ kcal: 2000, fat: 30, protein: 80, fibre: 30, water: 2600 }), true), ['low fat']);
is('a day in balance, and an empty one', [about(day({ kcal: 2400, fat: 80, sat: 20, sugar: 60, protein: 90, fibre: 30, water: 2600, sodium: 1500 }), true), about(day({}), false)], [['good all'], []]);
is('alcohol is named', about(day({ kcal: 2300, fat: 80, protein: 90, fibre: 30, water: 2600, alcohol: 40 }), true), ['high alcohol']);

// Alcohol
const T = at.getTime(), H = 3_600_000;
is('water of the body, by Watson and by Widmark', [Math.round(water(man, at)), Math.round(water({ sex: 'f', kg: 60, cm: 165, born: 1996 }, at)), Math.round(water({ sex: 'm', kg: 80 }, at)), Math.round(water({}, at))], [45, 30, 42, 37]);
const two = course([{ t: T, grams: 20 }, { t: T + 0.5 * H, grams: 20 }], man, T + 1.5 * H, 0.5)!;
is('two beers, an hour and a half on', [two.now > 0.35 && two.now < 0.6, two.low < two.now && two.now < two.high, two.high > 0.5 && !!two.under, two.clear! > T + 6 * H && two.clear! < T + 9 * H], [true, true, true, true]);
is('the highest point is before the end of the taking in', [two.top >= two.now, two.topAt > T && two.topAt <= T + 1.5 * H], [true, true]);
const later = course([{ t: T, grams: 20 }, { t: T + 0.5 * H, grams: 20 }], man, T + 12 * H, 0.5)!;
is('hours later nothing is left, and nothing is said about a limit', [later.now, later.high, later.clear, later.under], [0, 0, undefined, undefined]);
is('a small person has more of the same drink', course([{ t: T, grams: 20 }], { sex: 'f', kg: 55, cm: 160, born: 2000 }, T + H)!.now > course([{ t: T, grams: 20 }], man, T + H)!.now, true);
is('zero as a limit: over it as long as any is left', (() => { const c = course([{ t: T, grams: 10 }], man, T + H, 0)!; return [!!c.under, Math.abs(c.under! - c.clear!) < 10 * 60_000]; })(), [true, true]);
is('no drink, a drink still to come, numbers that are none', [course([], man, T), course([{ t: T + 5 * H, grams: 20 }], man, T), course([{ t: NaN, grams: 20 }, { t: T, grams: 0 }], man, T)], [null, null, null]);
is('the line starts with the first drink and ends at nothing', [two.line[0].t, two.line[0].mid, two.line[two.line.length - 1].high < 0.02], [T, 0, true]);

// Limits
is('limits of some countries', ['DE', 'UA', 'PL', 'CZ', 'GB', 'US', 'XX'].map((c) => limitOf(c)?.usual), [0.5, 0.2, 0.2, 0, 0.8, 0.8, undefined]);
is('new drivers', [limitOf('DE')!.fresh, limitOf('AT')!.fresh, limitOf('PL')!.fresh], [0, 0.1, undefined]);
is('the list is sane and in order', [LIMITS.every((l) => /^[A-Z]{2}$/.test(l.code) && l.usual >= 0 && l.usual <= 0.8 && (l.fresh === undefined || l.fresh < l.usual)), new Set(LIMITS.map((l) => l.code)).size === LIMITS.length, [...LIMITS].sort((a, b) => a.name.localeCompare(b.name)).map((l) => l.code).join() === LIMITS.map((l) => l.code).join()], [true, true, true]);

// What is kept
const id = '11111111-2222-4333-8444-555555555555', e = { id, v: T, day: '2026-12-28', t: T, name: 'Beer', g: 507, ml: 500, drink: true, n: named('Beer').n.map((x) => x * 5.07), f: named('Beer').i };
is('an entry is taken as it is', clean(e)?.name, 'Beer');
is('what is no entry', [{ ...e, id: 'x' }, { ...e, day: '2026-13-01' }, { ...e, g: 0 }, { ...e, g: 1e9 }, { ...e, n: [1, 2] }, { ...e, n: e.n.map(() => -1) }, { ...e, n: e.n.map(() => NaN) }, { ...e, name: '' }, { ...e, name: 'a\u0000b' }, { ...e, name: 'x'.repeat(500) }, { ...e, t: 'now' }, null].map((x) => clean(x)), new Array(12).fill(null));
is('days', [isDay('2026-12-28'), isDay('2026-2-3'), isDay('2026-00-10'), dayOf(new Date('2026-03-05T23:59:00').getTime())], [true, false, false, '2026-03-05']);
is('the details are checked one by one', cleanMe({ sex: 'x', kg: 80, cm: 5, born: 1986.5, move: 9, country: 'DE', fresh: 1, more: 'x' }), { kg: 80, country: 'DE' });

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);

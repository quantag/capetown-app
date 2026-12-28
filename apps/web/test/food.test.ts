// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The Food tool without a browser: the table, finding a food by what is typed, reading amounts, what a day needs,
// the advice, the alcohol estimate and the limits. Run from apps/server: npx tsx ../web/test/food.test.ts
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { course, water } from '../src/lib/food/alcohol';
import { advise, needs, salt, sum } from '../src/lib/food/body';
import { apart, find, words, type Food } from '../src/lib/food/find';
import { LIMITS, limitOf } from '../src/lib/food/limits';
import { N, N_COUNT } from '../src/lib/food/n';
import { FIRST } from '../src/lib/food/words';

// The store asks the browser's storage, which is not here; only its checks are used.
registerHooks({ resolve: (spec, ctx, next) => (spec === '../storage' ? { url: 'data:text/javascript,export const secureGet=async()=>undefined,secureSet=async()=>{}', shortCircuit: true } : next(spec, ctx)) });
const { tableOf, perMl, strength } = await import('../src/lib/food/table');
const { guess } = await import('../src/lib/food/parse');
const { eatenAt, receiptOf, printedAt, rowsOf } = await import('../src/lib/food/receipt');
const { CHAINS } = await import('../src/lib/food/chains');
const { boxes, letters, turn, alphabetOf } = await import('../src/lib/food/scan');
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

// Misspelled words
for (const [q, want] of [
  ['Capuchino', 'Coffee, Cappuccino'], ['expresso', 'Coffee, espresso'], ['brocoli', 'Broccoli, raw'], ['spagetti', 'Pasta, cooked'], ['chiken', 'Chicken, baked, broiled, or roasted'], ['Brötchn', 'Roll, white, soft'], ['jogurt', 'Yogurt, plain'], ['капучіно', 'Coffee, Cappuccino'], ['сосіска', 'Hot dog'],
]) is(`misspelled: "${q}"`, top(q), want);
is('how far words are apart', [apart('capuchino', 'cappuccino', 2), apart('abc', 'acb', 2), apart('milk', 'silk', 1), apart('tea', 'steak', 1)], [2, 1, 1, 2]);

// The menu of a chain
const mc = foods.filter((f) => f.chain === "McDonald's");
is('every item of a chain has its food in the table', mc.length, Object.values(CHAINS).flat().length);
is('the numbers of a portion are those that are published', ['Big Morning Farmer', 'Mini Pancakes', 'Big Mac', 'Pommes Frites'].map((x) => { const f = mc.find((y) => y.name === `${x} (McDonald's)`)!; return [N.kcal, N.protein, N.carbs, N.fat].map((k) => Math.round((f.n[k] * f.usual) / 100)); }), [[534, 26, 38, 30], [183, 3, 19, 10], [545, 27, 42, 29], [329, 4, 41, 16]]);
is('no item has more in it than it weighs, and its parts give its energy', mc.filter((f) => { const [kcal, p, fat, sat, c, sugar] = f.n; const by = 4 * p + 4 * c + 9 * fat; return p + fat + c > 100 || sat > fat + 0.1 || sugar > c + 0.1 || (kcal > 5 && Math.abs(by - kcal) > 0.15 * kcal + 3); }).map((f) => [f.name, f.n.slice(0, 5)]), []);
for (const [q, want] of [['Big Mac', 'Big Mac'], ['mcchicken', 'McChicken'], ["McDonald's cheeseburger", 'Cheeseburger'], ['mcdonalds pommes', 'Pommes Frites'], ['big morning farmer', 'Big Morning Farmer'], ['McFlurry', 'McFlurry Original'], ['mcnuggets', 'Chicken McNuggets']]) is(`"${q}" is the chain's`, top(q), `${want} (McDonald's)`);
is('without its name a plain word is the plain food', ['cappuccino', 'cheeseburger', 'ketchup', 'cola', 'pommes'].map(top), ['Coffee, Cappuccino', 'Cheeseburger', 'Ketchup', 'Soft drink, cola', 'Potato, french fries']);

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

// Receipts: rows as they are read off a photo, the price at the right
const lines = (text: string, slope = 0) => text.trim().split('\n').flatMap((r, i) => r.split('|').map((x, at) => ({ text: x.trim(), at })).filter((x) => x.text).map((x) => { const x0 = x.at ? 500 : 0, x1 = x0 + x.text.length * 11; return { text: x.text, sure: 0.9, x0, x1, y0: i * 30 + x0 * slope, y1: i * 30 + x1 * slope, h: 22 }; }));
const bill = (text: string, slope = 0) => { const r = receiptOf(foods, lines(text, slope)); return r && { shop: r.shop, items: r.items.map((i) => `${i.count} ${i.text}: ${i.food?.name ?? '?'} ${Math.round(i.grams)}`) }; };
const BREAKFAST = `#DRD 31 -KS. 27|28-12-2026 10:22:48
ANZ ARTIKEL|GESAMT
1 Cappuccino Regular|1P 0.00
1 Big Morning Farner|4.49
1 6 Mini Pancakas|1.99
1 Schokosauce
INNEN TOTAL|6.48
St.Nr./UStIONr. DE000000000
INCL. MwSt 19.00%|C.00`;
is('a breakfast at McDonald\'s, with the reader\'s mistakes', bill(BREAKFAST), { shop: false, items: ["1 Cappuccino Regular: Cappuccino (McDonald's) 150", "1 Big Morning Farner: Big Morning Farmer (McDonald's) 194", "1 6 Mini Pancakas: Mini Pancakes (McDonald's) 60", '1 Schokosauce: Chocolate syrup 40'] });
is('the same, lying askew', bill(BREAKFAST, 0.12), bill(BREAKFAST));
is('a menu stands for its parts', bill(`McDonald's
12.12.26 13:05
1 Big Mac McMenü|10.99
1 Big Mac
1 Pommes groß
1 Cola 0,4
1 20 Chicken McNuggets|9.99
2 Cheeseburger|5.18
Total|26.16`)?.items, ["1 Big Mac: Big Mac (McDonald's) 236", "1 Pommes groß: Pommes Frites (McDonald's) 160", "1 Cola 0,4: Coca-Cola (McDonald's) 400", "1 20 Chicken McNuggets: Chicken McNuggets (McDonald's) 340", "2 Cheeseburger: Cheeseburger (McDonald's) 228"]);
is('a German supermarket: the count below, the deposit and the payment left out', bill(`MARKT
|EUR
BIO H-MILCH 3,5%|1,15 B
GOUDA JUNG|2,49 B
APFELSCHORLE|1,58 B
2 Stk x 0,79
PFAND 0,25 EURO|0,50 A*
BANANEN|1,02 B
0,864 kg x 1,18 EUR/kg
VOLLKORNBROT|1,99 B
KIRSCHSAFT|1,29 A
SUMME|EUR 9,02
Geg. EC-Cash|EUR 9,02`), { shop: true, items: ['1 BIO H-MILCH 3,5%: Milk 206', '1 GOUDA JUNG: Cheese, Gouda or Edam 21', '2 APFELSCHORLE: Fruit juice drink 210', '1 BANANEN: Banana, raw 126', '1 VOLLKORNBROT: Bread, whole wheat 36', '1 KIRSCHSAFT: Fruit juice 210'] });
is('a Ukrainian one: the count above, letters that look Latin', bill(`2 X 45.90
Молоко 2,5%|91.80 А
Хліб пшеничний|32.50 А
0.512 X 189.00
Сир твердий|96.77 А
Пакет|5.00 А
CYMA|226.07`), { shop: true, items: ['2 Молоко 2,5%: Milk 206', '1 Хліб пшеничний: Bread 28', '1 Сир твердий: Cheese 21'] });
is('a restaurant', bill(`Tisch 12  Rechnung 331
2 x Pizza Margherita à 9,50|19,00
3 Pils 0,5l|14,70
1 Wiener Schnitzel
ohne Zitrone
1 Espresso|2,80
Summe|55,90
Bar|60,00`)?.items.filter((x) => !/Schnitzel/.test(x)), ['2 Pizza Margherita: Pizza, cheese, from restaurant or fast food, medium crust 476', '3 Pils 0,5l: Beer 1523', '1 Espresso: Coffee, espresso 30']);
is('a page of long lines costs no time', (() => { const t = performance.now(); bill(Array.from({ length: 200 }, (_, i) => `${i} ${'abcdefgh '.repeat(33)}|1.00`).join('\n')); return performance.now() - t < 2000; })(), true);
is('text that is no receipt', [bill('Best before 12.2027\nKeep cool\nMade in Italy'), bill('Lunch menu|\nSoup'), receiptOf(foods, [])], [null, null, null]);
const moment = (...r: string[]) => { const p = printedAt(r); return p && [dayOf(p.at), new Date(p.at).getHours(), p.timed]; };
is('the date on it', [moment('28-12-2026 10:22:48'), moment('Datum: 27.12.2026', 'Uhrzeit: 18:33:10 Uhr'), moment('12/24/2026 8:15 AM'), moment('2026-12-05'), moment('Tel. 030 123', '99.99.2026')], [['2026-12-28', 10, true], ['2026-12-27', 18, true], ['2026-12-24', 8, true], ['2026-12-05', 12, false], null]);
{
  const now = new Date('2026-12-28T12:00:00').getTime(), h = 3_600_000, when = (ago: number, more = {}) => eatenAt({ shop: false, at: now - ago, timed: true, ...more }, now);
  is('a meal was eaten when its receipt was printed; a shop, a day with no hour, an old or a coming date say nothing', [when(2 * h), when(30 * h), when(-0.5 * h), when(-30 * h), when(100 * 24 * h), when(2 * h, { shop: true }), when(2 * h, { timed: false })], [now - 2 * h, now - 30 * h, now, undefined, undefined, undefined, undefined]);
}
is('no lines, no rows', rowsOf([]), []);

// The reckoning around the models
const map = new Float32Array(64 * 32); for (let y = 10; y < 16; y++) for (let x = 8; x < 50; x++) map[y * 64 + x] = 0.9;
const quad = boxes(map, 64, 32, 2, 2);
is('a line of text gets a box a little larger than it', [quad.length, quad[0][0].x < 16 && quad[0][0].x > 4, quad[0][2].x > 100 && quad[0][2].x < 112, quad[0][2].y > 32 && quad[0][2].y < 42], [1, true, true, true]);
is('letters: repeated ones once, none between them', letters(Float32Array.from([0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), 5, 3, ['', 'a', 'b']), { text: 'aab', sure: 1 });
is('the list of letters', alphabetOf('none\nx\r\ny\n'), ['none', 'x', 'y', ' ']);
is('a picture turned', [1, 2, 3].map((q) => { const t = turn({ w: 2, h: 1, rgba: new Uint8ClampedArray([1, 0, 0, 255, 2, 0, 0, 255]) }, q as 1); return [t.w, t.h, t.rgba[0], t.rgba[4]]; }), [[1, 2, 1, 2], [2, 1, 2, 1], [1, 2, 2, 1]]);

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

// Meals, and the date of a photo
{
  const { mealsOf, moved } = await import('../src/lib/food/meals'), { takenIn } = await import('../src/lib/food/taken');
  const at = (hm: string, day = '2026-12-28') => new Date(`${day}T${hm}:00`).getTime(), en = (hm: string, kcal: number, drink = false, day = '2026-12-28') => ({ id: `${day}${hm}${kcal}`, v: 1, day, t: at(hm, day), name: 'x', g: 100, ...(drink ? { drink: true as const } : {}), n: [kcal, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
  const day = [en('13:10', 500), en('08:00', 300), en('08:30', 100, true), en('08:50', 250), en('10:00', 5, true), en('19:00', 150), en('23:30', 400), en('08:10', 300, false, '2026-12-27')];
  is('meals: what lies within 45 minutes of its start is one', mealsOf(day).map((m) => `${m.day.slice(8)} ${new Date(m.t).getHours()} ${m.name} ${m.list.length} ${m.kcal}`), ['27 8 Breakfast 1 300', '28 8 Breakfast 2 400', '28 8 Snack 1 250', '28 10 Drinks 1 5', '28 13 Lunch 1 500', '28 19 Snack 1 150', '28 23 Snack 1 400']);
  const m = mealsOf(day)[1];
  is('a meal is moved with its distances, and never into the next day', [moved(m, '2026-12-20', at('12:00', '2026-12-20')), moved(m, '2026-12-20', at('23:50', '2026-12-20'))].map((l) => l.map((x) => `${x.day} ${new Date(x.t).toTimeString().slice(0, 5)}`)), [['2026-12-20 12:00', '2026-12-20 12:30'], ['2026-12-20 23:50', '2026-12-20 23:59']]);
  const now = at('12:00'), exif = (date: string, o: { little?: boolean; before?: string; tag?: number; note?: string } = {}) => {
    const b = Buffer.alloc(100), l = o.little ?? false, w = (v: number, p: number, n: 2 | 4) => (n === 2 ? (l ? b.writeUInt16LE(v, p) : b.writeUInt16BE(v, p)) : l ? b.writeUInt32LE(v, p) : b.writeUInt32BE(v, p));
    b.write(l ? 'II*\0' : 'MM\0*', 0, 'latin1'); w(8, 4, 4); w(1, 8, 2); w(0x8769, 10, 2); w(4, 12, 2); w(1, 14, 4); w(26, 18, 4);
    w(o.note ? 2 : 1, 26, 2); w(o.tag ?? 0x9003, 28, 2); w(2, 30, 2); w(20, 32, 4); w(60, 36, 4); b.write(date, 60, 'latin1');
    if (o.note) { w(0x9286, 40, 2); w(7, 42, 2); w(o.note.length, 44, 4); w(80, 48, 4); b.write(o.note, 80, 'latin1'); }
    return new Uint8Array(Buffer.concat([Buffer.from('\xff\xd8 II* MM ' + (o.before ?? 'Exif\0\0'), 'latin1'), b]));
  };
  const got = (x: Uint8Array) => { const t = takenIn(x, now); return t === undefined ? null : `${dayOf(t)} ${new Date(t).toTimeString().slice(0, 8)}`; };
  is('the date of a photo: both byte orders, and in a PNG and a WebP', [got(exif('2026:12:27 19:42:10')), got(exif('2026:12:27 19:42:10', { little: true })), got(exif('2026:12:27 19:42:10', { before: 'eXIf' })), got(exif('2026:12:27 19:42:10', { before: 'EXIF\0\0\0\0' })), got(exif('2026:12:27 19:42:10', { tag: 0x9004 }))], new Array(5).fill('2026-12-27 19:42:10'));
  is('no date: another tag, zeros, a day to come, a screenshot, no Exif, a file cut off', [got(exif('2026:12:27 19:42:10', { tag: 0x9010 })), got(exif('0000:00:00 00:00:00')), got(exif('2026:12:30 10:00:00')), got(exif('2026:12:27 19:42:10', { note: 'ASCII\0\0\0Screenshot' })), got(new Uint8Array(5000).fill(0x49)), got(exif('2026:12:27 19:42:10').slice(0, 60)), got(new Uint8Array(0))], new Array(7).fill(null));
}

// What is kept
const id = '11111111-2222-4333-8444-555555555555', e = { id, v: T, day: '2026-12-28', t: T, name: 'Beer', g: 507, ml: 500, drink: true, n: named('Beer').n.map((x) => x * 5.07), f: named('Beer').i };
is('an entry is taken as it is', clean(e)?.name, 'Beer');
is('what is no entry', [{ ...e, id: 'x' }, { ...e, day: '2026-13-01' }, { ...e, g: 0 }, { ...e, g: 1e9 }, { ...e, n: [1, 2] }, { ...e, n: e.n.map(() => -1) }, { ...e, n: e.n.map(() => NaN) }, { ...e, name: '' }, { ...e, name: 'a\u0000b' }, { ...e, name: 'x'.repeat(500) }, { ...e, t: 'now' }, null].map((x) => clean(x)), new Array(12).fill(null));
is('days', [isDay('2026-12-28'), isDay('2026-2-3'), isDay('2026-00-10'), dayOf(new Date('2026-03-05T23:59:00').getTime())], [true, false, false, '2026-03-05']);
is('the details are checked one by one', cleanMe({ sex: 'x', kg: 80, cm: 5, born: 1986.5, move: 9, country: 'DE', fresh: 1, more: 'x' }), { kg: 80, country: 'DE' });

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);

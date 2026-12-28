// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Food } from './find';
import { N, N_COUNT } from './n';

/**
 * The menus of chains, by the names on their boards and receipts: so far McDonald's in Germany.
 *
 * What a chain publishes for a portion is taken as it is: energy, protein, carbohydrates and fat for every item, and
 * for many also saturated fat, sugar and salt (`more`). What it does not say (fibre, water, caffeine and the rest) is
 * reckoned from the nearest food of the table (`like`), in proportion to the fat, the carbohydrates or the energy.
 * A weight of 0 is not published either: it follows from the energy, by the same food, and so do the millilitres of
 * the hot drinks.
 *
 * McDonald's: numbers for Germany as published on mcdonalds.com/de, read between October and December 2026 from
 * copies of its list that agree with each other; its own site does not answer programs. Weights, and `more`, from a
 * list of September 2026. Recipes change: CHAINS_READ is shown in the window.
 */
export const CHAINS_READ = 'December 2026';
/** Portion's name, grams (millilitres of a drink), kcal, protein, carbohydrates, fat. */
type Size = [string, number, number, number, number, number];
interface Item { name: string; like: string; sizes: Size[]; more?: { sat?: number; sugar?: number; salt?: number }; also?: string }
const one = (name: string, like: string, g: number, kcal: number, protein: number, carbs: number, fat: number, more?: Item['more'], also?: string): Item => ({ name, like, sizes: [['1 item', g, kcal, protein, carbs, fat]], more, also });

const EGG_MUFFIN = 'Egg sandwich on English muffin', WRAP = 'Sandwich wrap', FILLET = 'Chicken fillet sandwich, fried, from fast food';
/** A weight that is not published. */
const UNSAID = 0;
export const CHAINS: Record<string, Item[]> = {
  "McDonald's": [
    // Burgers
    one('Hamburger', 'Hamburger (McDonalds)', 107, 259, 13, 29, 9.5, { sat: 3.7, sugar: 6.8, salt: 1.1 }),
    one('Cheeseburger', 'Cheeseburger (McDonalds)', 114, 307, 16, 30, 13, { sat: 6, sugar: 7.2, salt: 1.7 }),
    one('Double Cheeseburger', 'Double cheeseburger (McDonalds)', 169, 460, 27, 31, 25, { sat: 11, sugar: 7.7, salt: 2.4 }, 'doppel'),
    one('McDouble Chili Cheese', 'McDouble (McDonalds)', UNSAID, 435, 26, 28, 24),
    one('Big Mac', 'Big Mac (McDonalds)', 236, 545, 27, 42, 29, { sat: 10, sugar: 8.8, salt: 2.3 }),
    one('Hamburger Royal Cheese', 'Quarter Pounder with cheese (McDonalds)', 200, 549, 33, 38, 29, { sat: 13, sugar: 8.1, salt: 2.7 }, 'Käse royale'),
    one('Hamburger Royal TS', 'Quarter Pounder with cheese (McDonalds)', 232, 536, 30, 36, 29, { sat: 11, sugar: 9.2, salt: 2.3 }, 'royale'),
    one('Double Hamburger Royal Cheese', 'Quarter Pounder with cheese (McDonalds)', UNSAID, 800, 54, 38, 48, undefined, 'Käse doppel'),
    one('Double Hamburger Royal TS', 'Quarter Pounder with cheese (McDonalds)', UNSAID, 835, 54, 37, 52, undefined, 'doppel'),
    one('Double Beef Classic', 'Double cheeseburger (McDonalds)', UNSAID, 497, 23, 37, 28),
    one('Big Tasty Bacon', 'Quarter Pounder with cheese (McDonalds)', 340, 912, 49, 51, 57, { sat: 20, sugar: 11, salt: 3.8 }),
    one('McRib', 'Barbecue pork sandwich, on white bun', 208, 489, 25, 46, 22, { sat: 6.8, sugar: 12, salt: 2.1 }),
    one('Chickenburger', FILLET, 128, 293, 11, 34, 8.7, { sat: 1.5, sugar: 7.8, salt: 1.6 }, 'chicken burger'),
    one('Double Chickenburger', FILLET, UNSAID, 410, 17, 34, 16, undefined, 'chicken burger doppel'),
    one('McChicken', FILLET, 204, 451, 18, 49, 20, { sat: 2.5, sugar: 6.4, salt: 1.9 }, 'classic'),
    one('McCrispy', FILLET, 222, 525, 24, 58, 21, { sat: 3.1, sugar: 9.8, salt: 2.4 }),
    one('Filet-o-Fish', 'Fish sandwich, fried, from fast food', 138, 393, 17, 40, 18, { sat: 3.7, sugar: 5.1, salt: 1.4 }, 'fish fisch classic'),
    one('McPlant', 'Veggie burger, on bun, with cheese', 215, 422, 21, 39, 20, { sat: 6.5, sugar: 9.8, salt: 2.4 }),
    one('McVeggie TS', 'Veggie burger, on bun', UNSAID, 449, 20, 50, 17),
    one('McWrap Veggie Honig-Senf', WRAP, UNSAID, 487, 20, 52, 20, undefined, 'honey mustard'),
    // Chicken in pieces
    { name: 'Chicken McNuggets', like: 'Chicken nuggets, from fast food', also: 'nuggets', more: { sat: 1.7, sugar: 0.6, salt: 1.1 }, sizes: [['6 pieces', 102, 267, 16, 18, 14], ['1 McNugget', 17, 0, 0, 0, 0], ['4 pieces', 68, 0, 0, 0, 0], ['9 pieces', 153, 0, 0, 0, 0], ['20 pieces', 340, 0, 0, 0, 0]] },
    { name: 'McPlant Nuggets', like: 'Chicken nuggets, from fast food', sizes: [['6 pieces', 102, 284, 13, 21, 16], ['1 McPlant Nugget', 17, 0, 0, 0, 0], ['9 pieces', 153, 0, 0, 0, 0], ['20 pieces', 340, 0, 0, 0, 0]] },
    // Breakfast
    one('Big Morning Farmer', 'Egg sandwich on English muffin, with bacon', 194, 534, 26, 38, 30),
    one('Big Morning Chicken', FILLET, UNSAID, 469, 19, 37, 22),
    one('Big Morning Egg', EGG_MUFFIN, UNSAID, 453, 21, 37, 24),
    { name: 'Mini Pancakes', like: 'Pancakes, plain, fast food / restaurant', sizes: [['6 pieces', 60, 183, 3.4, 19, 10], ['1 pancake', 10, 0, 0, 0, 0], ['12 pieces', 120, 0, 0, 0, 0]] },
    one('McGriddles Pancakes', 'Pancakes, plain, fast food / restaurant', UNSAID, 335, 4.7, 45, 15),
    one('McMuffin Egg', EGG_MUFFIN, UNSAID, 273, 16, 26, 12, undefined, 'ei'),
    one('McMuffin Bacon & Egg', 'Egg sandwich on English muffin, with bacon', UNSAID, 297, 17, 26, 13, undefined, 'ei'),
    one('McMuffin Sausage & Egg', 'Egg sandwich on English muffin, with sausage', UNSAID, 417, 25, 26, 23, undefined, 'ei'),
    one('McMuffin Fresh Chicken', FILLET, UNSAID, 355, 15, 37, 16),
    one('McToast Bacon & Cheese', 'Egg sandwich on English muffin, with bacon', UNSAID, 279, 13, 27, 13, undefined, 'käse'),
    one('McWrap Rührei Cheese', WRAP, UNSAID, 487, 22, 38, 27, undefined, 'scrambled egg käse'),
    one('McWrap Rührei Bacon', WRAP, UNSAID, 565, 27, 39, 33, undefined, 'scrambled egg'),
    one('Buttercroissant', 'Croissant', UNSAID, 335, 6.1, 39, 17, undefined, 'butter croissant'),
    // Beside it
    { name: 'Pommes Frites', like: 'Potato, french fries, fast food', also: 'french fries', more: { sat: 1.6, sugar: 0.4, salt: 0.7 }, sizes: [['1 medium', 114, 329, 3.9, 41, 16], ['1 small', 80, 0, 0, 0, 0], ['1 large', 160, 0, 0, 0, 0]] },
    one('Big Chicken Salad', 'Chicken or turkey garden salad, chicken and/or turkey, other vegetables excluding tomato and carrots, no dressing', UNSAID, 280, 14, 19, 15, undefined, 'salat'),
    one('Big Veggie Salad', 'Greek Salad, no dressing', UNSAID, 191, 13, 16, 6.9, undefined, 'salat'),
    // Sauces
    one('Barbecue Sauce', 'Barbecue sauce', 25, 48, 0.2, 11, 0.3, undefined, 'bbq barbecuesauce'),
    one('Senf Sauce', 'Honey mustard dip', 25, 59, 0.6, 6.4, 3.3, undefined, 'mustard senfsauce'),
    one('Süßsauer Sauce', 'Sweet and sour sauce', 25, 49, 0.1, 11, 0.3, undefined, 'sweet sour süßsauersauce'),
    one('Curry Sauce', 'Sweet and sour sauce', 25, 47, 0.3, 10, 0.4, undefined, 'currysauce'),
    one('Sweet Chili Sauce', 'Sweet and sour sauce', UNSAID, 67, 0.2, 16, 0),
    one('Ketchup', 'Ketchup', 20, 28, 0.4, 6.4, 0.1),
    one('Mayonnaise', 'Mayonnaise, regular', 20, 141, 0.2, 0.4, 15, undefined, 'mayo'),
    one('Sour Cream-Schnittlauch Dip', 'Mayonnaise, regular', 25, 112, 0.3, 0.5, 12, undefined, 'sourcream'),
    // Sweet
    one('McSundae Original', 'Ice cream, soft serve, vanilla', UNSAID, 155, 4, 25, 4.1, { sugar: 23 }, 'sundae eis'),
    one('McSundae Schoko-Sauce', 'Ice cream sundae, hot fudge topping', UNSAID, 285, 5.5, 46, 8.4, undefined, 'chocolate schoko sundae eis'),
    one('McSundae Karamell-Sauce', 'Ice cream sundae, caramel topping', UNSAID, 286, 4.7, 53, 6.1, undefined, 'caramel sundae eis'),
    one('McFlurry Original', 'Ice cream, soft serve, vanilla', UNSAID, 197, 4.8, 33, 5.2, { sugar: 30 }, 'eis'),
    one('McFlurry Oreo', 'Soft serve, blended with candy or cookies, from fast food', 185, 377, 7.8, 54, 14, { sugar: 44, salt: 0.6 }, 'eis'),
    one('Apfeltasche', 'Turnover, fruit', 80, 228, 2.3, 28, 12, { sugar: 9.8, salt: 0.4 }, 'heiße apple pie'),
    { name: 'Milchshake Vanille', like: 'Milk shake, fast food, flavors other than chocolate', also: 'milk shake vanilla vanillegeschmack', more: { sugar: 52 }, sizes: [['400 ml', 400, 313, 8.1, 57, 5.9]] },
    { name: 'Milchshake Erdbeer', like: 'Milk shake, fast food, flavors other than chocolate', also: 'milk shake strawberry erdbeergeschmack', more: { sugar: 53 }, sizes: [['400 ml', 400, 316, 8.1, 58, 5.9]] },
    { name: 'Milchshake Schoko', like: 'Milk shake, fast food, chocolate', also: 'milk shake chocolate schokogeschmack', more: { sugar: 64, salt: 0.6 }, sizes: [['400 ml', 400, 415, 11, 71, 9.2]] },
    { name: 'Iced Coffee Shake Choc', like: 'Milk shake, fast food, chocolate', sizes: [['400 ml', 400, 485, 9.5, 76, 15]], more: { sugar: 68 } },
    one('Triple Choc Cookie', 'Cookie, chocolate chip', UNSAID, 383, 4.2, 46, 19),
    one('N.Y. Style Cheesecake', 'Cheesecake, plain', UNSAID, 469, 8, 42, 30, undefined, 'käsekuchen new york'),
    one('Choc-Nut Brownie', 'Cookie, brownie', UNSAID, 275, 3.5, 27, 17),
    // Drinks
    { name: 'Cappuccino', like: 'Coffee, Cappuccino', sizes: [['1 small (150 ml)', 150, 41, 2.2, 3.1, 2.2], ['1 grande (300 ml)', 300, 0, 0, 0, 0]] },
    { name: 'Latte Macchiato', like: 'Coffee, Latte', also: 'latte', sizes: [['1 grande (300 ml)', 300, 110, 5.7, 8.1, 6]] },
    { name: 'Kakao', like: 'Hot chocolate / cocoa', also: 'heißes kakaogetränk cocoa hot chocolate', sizes: [['1 grande (400 ml)', 400, 378, 14, 45, 14]] },
    { name: 'Coca-Cola', like: 'Soft drink, cola', also: 'cola classic', more: { sugar: 50 }, sizes: [['500 ml', 500, 200, 0, 50, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
    { name: 'Coca-Cola Zero Sugar', like: 'Soft drink, cola, diet', also: 'cola diet', sizes: [['500 ml', 500, 1, 0, 0.1, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
    { name: 'Fanta', like: 'Soft drink, fruit flavored, caffeine free', more: { sugar: 44 }, sizes: [['500 ml', 500, 185, 0, 45, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
    { name: 'Sprite', like: 'Soft drink, fruit flavored, caffeine free', more: { sugar: 38 }, sizes: [['500 ml', 500, 159, 0, 38, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
    { name: 'Lift Apfelschorle', like: 'Apple juice, 100%', also: 'apple juice water', sizes: [['500 ml', 500, 128, 0, 31, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
    { name: 'Lipton Ice Tea Peach', like: 'Tea, iced, brewed, black, pre-sweetened with sugar', also: 'eistee pfirsich iced', sizes: [['500 ml', 500, 95, 0, 22, 0], ['400 ml', 400, 0, 0, 0, 0], ['250 ml', 250, 0, 0, 0, 0]] },
  ],
};

/**
 * The menus as foods, to be put after those of the table. Of a list of sizes the first is the usual one and has the
 * numbers; the others are the same thing, more or less of it.
 */
export function chainFoods(table: Food[]): Food[] {
  const out: Food[] = [], by = new Map(table.map((f) => [f.name, f]));
  for (const [chain, items] of Object.entries(CHAINS)) for (const x of items) {
    const like = by.get(x.like), [, size, kcal, protein, carbs, fat] = x.sizes[0];
    if (!like) continue;
    const drink = like.drink, weight = size || Math.round((kcal / like.n[N.kcal]) * 100), k = 100 / weight;
    const part = (of: number, now: number) => (like.n[of] > 0 ? now / like.n[of] : 0);
    const byEnergy = part(N.kcal, kcal * k), n = new Array<number>(N_COUNT).fill(0), more = x.more ?? {};
    n[N.kcal] = kcal * k; n[N.protein] = protein * k; n[N.carbs] = carbs * k; n[N.fat] = fat * k;
    n[N.sat] = more.sat !== undefined ? more.sat * k : Math.min(fat * k, like.n[N.sat] * part(N.fat, fat * k));
    n[N.sugar] = more.sugar !== undefined ? more.sugar * k : Math.min(carbs * k, like.n[N.sugar] * part(N.carbs, carbs * k));
    n[N.fibre] = Math.min(carbs * k, like.n[N.fibre] * part(N.carbs, carbs * k));
    // 1 g of salt holds 0.4 g of sodium.
    n[N.sodium] = more.salt !== undefined ? more.salt * 400 * k : like.n[N.sodium] * (byEnergy || 1);
    n[N.caffeine] = like.n[N.caffeine];
    n[N.water] = Math.max(0, 100 - n[N.protein] - n[N.fat] - n[N.carbs] - n[N.sodium] / 400);
    out.push({ i: table.length + out.length, name: `${x.name} (${chain})`, chain, drink, n: n.map((v) => Math.round(v * 100) / 100), portions: x.sizes.map(([words, g]) => [words, g || weight] as [string, number]), usual: weight, ...(x.also ? { also: x.also } : {}) });
  }
  return out;
}

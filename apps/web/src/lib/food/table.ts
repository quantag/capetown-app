// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { chainFoods } from './chains';
import type { Food } from './find';
import { N, N_COUNT } from './n';

/**
 * The food table of the Food tool: about five thousand foods, dishes and drinks as they are eaten, with what 100 g
 * hold and their usual portions. It is the USDA's Food and Nutrient Database for Dietary Studies (public domain),
 * made into one file by tools/food/build.mts. It is fetched when the tool is first used and stays on the device's
 * side: what somebody eats is looked up here, never on a server.
 */
export interface Table {
  foods: Food[];
  /** The dishes of the photo model (by their number in its list) that are foods of the table. */
  dishes: Record<number, number>;
  /** For other dishes: the nearest kind of food. */
  near: Record<number, number>;
}
const isRow = (r: any): boolean => Array.isArray(r) && typeof r[0] === 'string' && Array.isArray(r[2]) && r[2].length === N_COUNT && r[2].every((x: unknown) => typeof x === 'number' && x >= 0) && Array.isArray(r[3]) && r[4] > 0;
export function tableOf(x: any): Table {
  if (!x || !Array.isArray(x.foods) || !x.foods.every(isRow)) throw new Error('The food table cannot be read.');
  const foods: Food[] = x.foods.map((r: any, i: number) => ({ i, name: r[0], drink: !!r[1], n: r[2], portions: r[3], usual: r[4] }));
  const links = (o: any): Record<number, number> => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => Number.isInteger(+k) && Number.isInteger(v) && foods[v as number]) as [string, number][]);
  const dishes = links(x.dishes), near = links(x.near);
  // The menus of chains come after the table, so its foods keep their places.
  return { foods: [...foods, ...chainFoods(foods)], dishes, near };
}
let got: Promise<Table> | null = null;
export const table = (): Promise<Table> => (got ??= fetch(new URL('../../assets/food.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(tableOf).catch(() => { got = null; throw new Error('The food table could not be loaded. Check the connection and try again.'); }));

/** What one millilitre of a drink weighs, in grams: from its own portions, which the table gives in millilitres and grams. */
export function perMl(f: Food): number {
  if (!f.drink) return 1;
  for (const [words, g] of f.portions) {
    const ml = /\((\d+) ml\)/.exec(words) ?? /^(\d+) ml$/.exec(words), l = /(\d\.\d+) l\b/.exec(words);
    if (ml) return g / +ml[1];
    if (l) return g / (+l[1] * 1000);
  }
  return 1;
}
/** The strength of a drink in per cent by volume, as bottles say it. Alcohol weighs 0.789 g per ml. */
export const strength = (f: Food): number => Math.round((f.n[N.alcohol] * perMl(f)) / 0.789 * 10) / 10;

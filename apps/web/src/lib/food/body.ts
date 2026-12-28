// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { N } from './n';

/**
 * What a day should hold for one person, and what today's food says against it.
 *
 * The numbers are the public reference values for healthy adults, not advice for an illness or a diet:
 * - energy: resting need by Mifflin and St Jeor (1990), times a factor for how much somebody moves;
 * - protein at least 0.83 g per kg of body weight, fat 20 to 35% of the energy, fibre at least 25 g, water from food
 *   and drinks 2.0 l for women and 2.5 l for men, caffeine up to 400 mg: European Food Safety Authority (EFSA);
 * - saturated fat under 10% of the energy, salt under 5 g: World Health Organization (WHO);
 * - sugars of all kinds: 90 g with 2000 kcal, the reference intake of EU Regulation 1169/2011. The table knows
 *   sugars as a whole, not which of them were added.
 * Somebody who gave no details gets the numbers of the reference adult with 2000 kcal.
 */
export interface Me {
  sex?: 'm' | 'f'; kg?: number; cm?: number;
  /** The year of birth. */
  born?: number;
  /** 1 mostly sitting, 2 some movement, 3 active, 4 very active. */
  move?: 1 | 2 | 3 | 4;
  /** The country whose driving limit is shown, by its two letters. */
  country?: string;
  /** A new driver: the lower limit of the country counts. */
  fresh?: boolean;
}
const MOVE = [1.2, 1.375, 1.55, 1.725];
export const ageOf = (me: Me, now = new Date()): number | undefined => (me.born ? now.getFullYear() - me.born : undefined);
export const known = (me: Me): boolean => !!(me.sex && me.kg && me.cm && me.born);

export interface Needs { kcal: number; protein: number; fatMin: number; fatMax: number; satMax: number; sugarMax: number; fibre: number; saltMax: number; water: number; caffeineMax: number; own: boolean }
export function needs(me: Me, now = new Date()): Needs {
  const own = known(me);
  const rest = own ? 10 * me.kg! + 6.25 * me.cm! - 5 * ageOf(me, now)! + (me.sex === 'm' ? 5 : -161) : 0;
  const kcal = own ? Math.max(1200, Math.round((rest * MOVE[(me.move ?? 2) - 1]) / 10) * 10) : 2000;
  return {
    kcal, own,
    protein: Math.round(me.kg ? 0.83 * me.kg : 50),
    fatMin: Math.round((kcal * 0.2) / 9), fatMax: Math.round((kcal * 0.35) / 9), satMax: Math.round((kcal * 0.1) / 9),
    sugarMax: Math.round((kcal * 0.18) / 4), fibre: 25, saltMax: 5,
    water: me.sex === 'f' ? 2000 : me.sex === 'm' ? 2500 : 2250, caffeineMax: 400,
  };
}

/** What was eaten and drunk, added up: the nutrients in the order of N, already for the amounts taken. */
export const sum = (list: { n: number[] }[]): number[] => { const all = new Array(11).fill(0); for (const e of list) e.n.forEach((x, i) => { all[i] += x; }); return all; };
/** Salt in grams from sodium in milligrams. */
export const salt = (sodiumMg: number): number => (sodiumMg * 2.5) / 1000;

export interface Advice { about: string; way: 'high' | 'low' | 'good'; words: string }
/**
 * What the day's food says. Too much of something is said as soon as it is too much. Too little is said only when
 * the day is nearly done (`late`, or a day that is over): at noon everybody is short of everything. How the food is
 * made up (little fat, much sugar for the energy eaten) is said once enough was eaten to judge it.
 */
export function advise(total: number[], need: Needs, late: boolean): Advice[] {
  const out: Advice[] = [], kcal = total[N.kcal], g = (x: number) => `${Math.round(x)} g`;
  const share = (grams: number, per: number) => (kcal > 0 ? (grams * per) / kcal : 0), enough = kcal >= Math.min(800, need.kcal * 0.4);
  if (kcal > need.kcal * 1.1) out.push({ about: 'energy', way: 'high', words: `More energy than you need in a day: ${Math.round(kcal)} of about ${need.kcal} kcal.` });
  else if (late && kcal > 0 && kcal < need.kcal * 0.75) out.push({ about: 'energy', way: 'low', words: `Little energy for a whole day: ${Math.round(kcal)} of about ${need.kcal} kcal.` });
  if (total[N.sugar] > need.sugarMax) out.push({ about: 'sugar', way: 'high', words: `Too much sugar: ${g(total[N.sugar])}, the day's reference is ${g(need.sugarMax)}. Sweet drinks and sweets count most.` });
  else if (enough && share(total[N.sugar], 4) > 0.25) out.push({ about: 'sugar', way: 'high', words: `A lot of what you ate is sugar: ${Math.round(share(total[N.sugar], 4) * 100)}% of the energy so far.` });
  if (total[N.sat] > need.satMax) out.push({ about: 'sat', way: 'high', words: `Too much saturated fat: ${g(total[N.sat])}, at most ${g(need.satMax)} is advised. It comes from fatty meat, butter, cheese and pastry.` });
  if (total[N.fat] > need.fatMax * 1.1) out.push({ about: 'fat', way: 'high', words: `Too much fat: ${g(total[N.fat])}, the upper end for you is about ${g(need.fatMax)}.` });
  else if (enough && share(total[N.fat], 9) < 0.2 && (late || kcal >= need.kcal * 0.6)) out.push({ about: 'fat', way: 'low', words: `Too little fat: ${g(total[N.fat])} is ${Math.round(share(total[N.fat], 9) * 100)}% of your energy, 20 to 35% is the healthy range. Nuts, oil or fish would add some.` });
  if (salt(total[N.sodium]) > need.saltMax) out.push({ about: 'salt', way: 'high', words: `Too much salt: ${salt(total[N.sodium]).toFixed(1)} g, under ${need.saltMax} g a day is advised. Bread, cheese, sausage and ready meals carry most of it.` });
  if (total[N.caffeine] > need.caffeineMax) out.push({ about: 'caffeine', way: 'high', words: `A lot of caffeine: ${Math.round(total[N.caffeine])} mg, up to ${need.caffeineMax} mg a day is seen as safe for adults.` });
  if (total[N.alcohol] >= 20) out.push({ about: 'alcohol', way: 'high', words: `${g(total[N.alcohol])} of alcohol, about ${Math.round(total[N.alcohol] / 10)} standard drinks. It also carries ${Math.round(total[N.alcohol] * 7)} kcal.` });
  if (late && kcal > 0) {
    if (total[N.protein] < need.protein * 0.8) out.push({ about: 'protein', way: 'low', words: `Too little protein: ${g(total[N.protein])} of about ${g(need.protein)}. Meat, fish, eggs, dairy, beans and lentils have it.` });
    if (total[N.fibre] < need.fibre * 0.7) out.push({ about: 'fibre', way: 'low', words: `Too little fibre: ${g(total[N.fibre])} of ${g(need.fibre)}. Vegetables, fruit, whole grain bread and beans have it.` });
  }
  if (late && total[N.water] < need.water * 0.7) out.push({ about: 'water', way: 'low', words: `Too little to drink: about ${(total[N.water] / 1000).toFixed(1)} l of water from food and drinks, ${(need.water / 1000).toFixed(1)} l is the reference.` });
  if (!out.length && kcal > 0 && (late || kcal >= need.kcal * 0.6)) out.push({ about: 'all', way: 'good', words: late ? 'A balanced day: nothing was too much or too little.' : 'In balance so far.' });
  return out;
}

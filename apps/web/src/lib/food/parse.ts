// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { find, fit, fold, ready, spelled, words, type Food } from './find';
import { perMl } from './table';

/**
 * Reading what somebody typed about a meal: "2 eggs, toast with butter, 200 g chicken and 0.5 l beer". The text is
 * cut into its foods, each with an amount if one is said, and each is looked up in the table (./find.ts). The result
 * is a guess that the person sees and can change: the food, and its weight in grams.
 *
 * Amounts are understood in grams, kilograms, millilitres, litres, and in the usual measures of a kitchen (a cup, a
 * glass, a slice, a spoon, a bottle), in English, German, Russian and Ukrainian.
 */
export interface Guess {
  /** The part of the text this is about. */
  text: string;
  /** The food of the table, or null when nothing fits: then the person gives the numbers. */
  food: Food | null;
  /** Other foods it could be. */
  others: Food[];
  grams: number;
}

type Unit = { g: number } | { ml: number } | { of: string };
const UNITS: [RegExp, Unit][] = [
  [/^(g|gr|gram|grams|gramm|г|гр|грам\p{L}*)$/u, { g: 1 }], [/^(kg|kilo|кг|кило\p{L}*|кіло\p{L}*)$/u, { g: 1000 }], [/^(oz|ounce|ounces)$/, { g: 28.35 }], [/^(lb|lbs|pound|pounds)$/, { g: 453.6 }],
  [/^(ml|мл)$/, { ml: 1 }], [/^(cl)$/, { ml: 10 }], [/^(dl)$/, { ml: 100 }], [/^(l|liter|liters|litre|litres|л|литр\p{L}*|літр\p{L}*)$/u, { ml: 1000 }], [/^(pint|pints)$/, { ml: 500 }],
  [/^(cup|cups|tasse|tassen|чашк\p{L}*|чашеч\p{L}*)$/u, { of: 'cup' }], [/^(glass|glasses|glas|glaser|стакан\p{L}*|склянк\p{L}*|бокал\p{L}*|келих\p{L}*)$/u, { of: 'glass' }], [/^(mug|mugs|becher|кружк\p{L}*|кухл\p{L}*|кухол\p{L}*)$/u, { of: 'mug' }],
  [/^(slice|slices|scheibe|scheiben|ломтик\p{L}*|кусоч\p{L}*|скибк\p{L}*|скибочк\p{L}*)$/u, { of: 'slice' }], [/^(piece|pieces|pc|pcs|stuck|шт|штук\p{L}*|кус\p{L}*|шмат\p{L}*)$/u, { of: 'piece' }],
  [/^(tbsp|tablespoon|tablespoons|el|essloffel|ложк\p{L}*)$/u, { of: 'tablespoon' }], [/^(tsp|teaspoon|teaspoons|tl|teeloffel)$/, { of: 'teaspoon' }],
  [/^(bottle|bottles|flasche|flaschen|бутылк\p{L}*|бутылоч\p{L}*|пляшк\p{L}*)$/u, { of: 'bottle' }], [/^(can|cans|dose|dosen|банк\p{L}*|баноч\p{L}*)$/u, { of: 'can' }], [/^(shot|shots|рюмк\p{L}*|стопк\p{L}*|чарк\p{L}*)$/u, { of: 'shot' }],
  [/^(bowl|bowls|plate|plates|teller|schussel|тарелк\p{L}*|тарілк\p{L}*|миск\p{L}*|порци\p{L}*|порці\p{L}*|portion|portions|serving|servings)$/u, { of: 'bowl' }],
];
/** What a measure holds when the food has no portion of that name: grams, or millilitres for a drink. */
const HOLDS: Record<string, number> = { cup: 240, glass: 200, mug: 300, slice: 30, tablespoon: 15, teaspoon: 5, bottle: 500, can: 330, shot: 40 };
const COUNTS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, couple: 2,
  ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, halbe: 0.5, halber: 0.5, halbes: 0.5,
  один: 1, одна: 1, одно: 1, одну: 1, два: 2, две: 2, дві: 2, три: 3, четыре: 4, чотири: 4, пять: 5, 'п\'ять': 5, пол: 0.5, пів: 0.5, полтора: 1.5, півтора: 1.5, пара: 2, пару: 2,
};
const JOINS = /\s+(?:and|und|plus|и|та|і|й|then|also)\s+|\s*[+;\n]\s*|\s*,\s+|,$/u;
const WITH = /\s+(?:with|mit|с|со|з|із|зі)\s+/u;

function amount(text: string): { count?: number; unit?: Unit; name: string } {
  const parts = text.trim().split(/\s+/);
  let count: number | undefined, unit: Unit | undefined;
  // "200g", "0.5l": a number with its measure stuck to it.
  const stuck = /^(\d+(?:\.\d+)?)(\p{L}+)$/u.exec(parts[0] ?? '');
  if (stuck) parts.splice(0, 1, stuck[1], stuck[2]);
  const first = fold(parts[0] ?? '');
  const share = /^(\d+)\/(\d+)$/.exec(first);
  if (/^\d+(\.\d+)?$/.test(first)) { count = +first; parts.shift(); } else if (share && +share[2]) { count = +share[1] / +share[2]; parts.shift(); } else if (parts.length > 1 && first in COUNTS) { count = COUNTS[first]; parts.shift(); }
  if (count !== undefined && /^[x×х]$/i.test(parts[0] ?? '')) parts.shift();
  const word = fold(parts[0] ?? '').replace(/\.$/, '');
  // "200 g" and nothing after it is no food.
  if (count !== undefined && parts.length === 1 && UNITS.some(([re]) => re.test(word))) return { count, name: '' };
  // A measure counts as one only with something after it.
  const u = parts.length > 1 ? UNITS.find(([re]) => re.test(word))?.[1] : undefined;
  if (u && (count !== undefined || 'of' in u)) { unit = u; parts.shift(); if (/^(of|von)$/i.test(parts[0] ?? '') && parts.length > 1) parts.shift(); }
  return { count, unit, name: parts.join(' ') };
}

/** The weight of an amount of a food, in grams. */
export function weigh(f: Food, count: number | undefined, unit: Unit | undefined, typed = ''): number {
  const n = count ?? 1;
  if (unit && 'g' in unit) return n * unit.g;
  if (unit && 'ml' in unit) return n * unit.ml * perMl(f);
  if (unit) {
    // A slice of a pizza or a cake is what the table calls a piece of it.
    const named = unit.of === 'piece' ? undefined : f.portions.find(([w]) => new RegExp(`\\b${unit.of}`, 'i').test(w)) ?? (unit.of === 'bowl' ? f.portions.find(([w]) => /\bcup\b/i.test(w)) : unit.of === 'slice' ? f.portions.find(([w]) => /^1 piece/i.test(w)) : undefined);
    if (named) return n * named[1] * (unit.of === 'bowl' ? 1.3 : 1);
    if (unit.of === 'piece' || unit.of === 'bowl') return n * (unit.of === 'bowl' ? Math.max(f.usual, f.drink ? 0 : 250) : one(f, typed));
    return n * HOLDS[unit.of] * (f.drink ? perMl(f) : 1);
  }
  return count === undefined ? f.usual : n * one(f, typed);
}
/** One of a food that is counted: "1 egg", "1 banana", "1 medium", "1 sandwich". Otherwise its usual amount. */
function one(f: Food, typed: string): number {
  if (f.drink) return f.usual;
  const q = new Set(words(typed)), head = ready(f).head!;
  const whole = f.portions.find(([w]) => { const p = words(w.replace(/^1 /, '')); return /^1 /.test(w) && p.length > 0 && p.every((x) => q.has(x) || head.includes(x)); })
    ?? f.portions.find(([w]) => /^1 (medium|regular|item|whole)/i.test(w));
  return whole ? whole[1] : f.usual;
}

function look(table: Food[], text: string): { food: Food | null; others: Food[]; sure: boolean } {
  const list = find(table, text, 8), food = list[0] ?? null, q = words(spelled(table, text));
  // Sure: every word that was typed is in the name, and the name is not about much else.
  const sure = !!food && q.every((w) => fit([w], food) > 0) && (() => { const all = ready(food).all!; let hit = 0; for (const w of all) if (q.some((x) => w === x || (x.length >= 4 && w.startsWith(x)))) hit++; return hit / all.size >= 0.75; })();
  return { food, others: list.slice(1), sure };
}

/** What was eaten and drunk, as far as the table knows it. */
export function guess(table: Food[], typed: string): Guess[] {
  const out: Guess[] = [];
  for (const piece of typed.replace(/(\d),(\d)/g, '$1.$2').split(JOINS).map((x) => x.trim()).filter(Boolean)) {
    const a = amount(piece);
    if (!a.name) continue;
    const whole = look(table, a.name), sides = a.name.split(WITH);
    // "Toast with butter" is two foods unless the table has that very dish ("cheese sandwich", "chicken with rice").
    if (sides.length > 1 && !whole.sure) {
      const main = look(table, sides[0]);
      if (main.food) {
        out.push({ text: sides[0], food: main.food, others: main.others, grams: weigh(main.food, a.count, a.unit, sides[0]) });
        for (const side of sides.slice(1)) { const s = amount(side), x = look(table, s.name); out.push({ text: s.name, food: x.food, others: x.others, grams: x.food ? (s.count !== undefined || s.unit ? weigh(x.food, s.count, s.unit, s.name) : little(x.food)) : 0 }); }
        continue;
      }
    }
    out.push({ text: a.name, food: whole.food, others: whole.others, grams: whole.food ? weigh(whole.food, a.count, a.unit, a.name) : 0 });
  }
  return out;
}
/** What goes with something else is a little of it, where it is a thing one takes little of: milk in coffee, butter on toast. */
const little = (f: Food): number => (f.drink ? 30 * perMl(f) : f.usual > 30 ? f.usual : Math.min(f.usual, ...f.portions.map((p) => p[1]).filter((g) => g >= 4)));

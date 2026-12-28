// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { FIRST, STEMS, WORDS } from './words';

export { N, N_COUNT } from './n';

/**
 * Finding a food in the table by what somebody typed. The table's names are the ones of the USDA's survey
 * ("Egg, whole, boiled or poached"), people write "boiled eggs": so words are compared one by one, without their
 * endings, and the first part of a name (what the food is) counts more than the rest (how it was made).
 *
 * This file knows nothing of the table's file or the browser: the tool that builds the table uses it too.
 */
export interface Food {
  /** Its place in the table: what a diary entry remembers of it. */
  i: number;
  name: string;
  drink: boolean;
  /** Per 100 g: kcal, then grams of protein, fat, saturated fat, carbohydrates, sugars, fibre, mg of sodium, g of alcohol, g of water, mg of caffeine. */
  n: number[];
  /** Usual amounts with their weight in grams. */
  portions: [string, number][];
  /** The amount taken when none is said, in grams. */
  usual: number;
  /** Made by ready(): the words of the name, those of its first and its second part, and how plain the name is. */
  all?: Set<string>; head?: string[]; next?: string[]; plain?: number;
}

const SKIP = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'or', 'in', 'on', 'as', 'to', 'from', 'for', 'some', 'my', 'nfs', 'ns', 'type', 'style', 'any', 'ate', 'had', 'i']);
/** Small letters without accents: "Käse" is "kase", "crème" is "creme". Cyrillic letters stay whole, "й" is no "и" with an accent. */
export const fold = (s: string): string => s.toLowerCase().normalize('NFC').replace(/ß/g, 'ss').replace(/ё/g, 'е').replace(/[^\u0400-\u04ff]+/g, (part) => part.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
/** A word without its plural ending: "tomatoes" and "tomato", "berries" and "berry" are the same word here. */
export const stem = (w: string): string => (w.length <= 3 ? w : w.replace(/ies$/, 'y').replace(/(ch|sh|ss|x|z|o)es$/, '$1').replace(/([^su])s$/, '$1'));

/**
 * What was typed, in the table's own words: other languages and everyday names become the names the table has
 * ("борщ" and "Borschtsch" are borscht, "chips" in a British mouth are French fries). Words of the Cyrillic
 * languages are known by their beginning, since their endings change.
 */
let byWord: Map<string, string> | undefined;
export function plain(text: string): string {
  let s = ` ${fold(text).replace(/[^\p{L}\p{N}%]+/gu, ' ')} `;
  s = s.replace(/[\u0400-\u04ff]+/g, (w) => { for (let n = Math.min(w.length, 12); n >= 2; n--) { const to = STEMS[w.slice(0, n)]; if (to) return to; } return w; });
  // Each word is put into the table's words once, the longest name first: "potato chips" stay chips, "chips" alone are fries.
  const typed = s.trim().split(/\s+/), out: string[] = [];
  byWord ??= new Map(WORDS);
  for (let i = 0; i < typed.length;) {
    let n = Math.min(3, typed.length - i), to: string | undefined;
    for (; n > 0 && (to = byWord.get(typed.slice(i, i + n).join(' '))) === undefined; n--);
    out.push(to ?? typed[i]); i += n || 1;
  }
  return out.join(' ');
}
export const words = (text: string): string[] => (plain(text).match(/[a-z0-9]+/g) ?? []).map(stem).filter((w) => !SKIP.has(w));
/** The words of a name of the table, as they are: nothing is translated. */
const own = (text: string): string[] => (fold(text).match(/[a-z0-9]+/g) ?? []).map(stem).filter((w) => !SKIP.has(w));

/** Words that say that a food is the ordinary one of its kind. */
const USUAL = new Set(['raw', 'whole', 'cooked', 'plain', 'boiled', 'fresh', 'regular', 'brewed']);
export function ready(f: Food): Food {
  if (f.all) return f;
  const parts = f.name.split(/[,(]/);
  f.head = own(parts[0]); f.next = own(parts[1] ?? ''); f.all = new Set(own(f.name));
  // A name with few words is the plain food: "Milk", not "Milk, evaporated, canned, reduced fat".
  let odd = 0, usual = 0;
  for (const w of f.all) if (USUAL.has(w)) usual++; else odd++;
  f.plain = -0.12 * odd + 0.2 * usual - 0.1 * (parts.length - 1) - (/baby food|infant|toddler|formula/i.test(f.name) ? 3 : 0);
  return f;
}

/** How well a food fits the typed words; below zero: not at all. `open`: the last word is still being typed. */
export function fit(q: string[], f: Food, open = false): number {
  ready(f);
  let got = 0, missed = 0;
  const hit = new Set<string>();
  q.forEach((w, at) => {
    // What the food is stands first ("Egg, ..."), or second after its kind ("Fish, salmon, ...").
    if (f.head!.includes(w)) { got += 3; hit.add(w); return; }
    if (f.next!.includes(w)) { got += 2.4; hit.add(w); return; }
    if (f.all!.has(w)) { got += 1.5; hit.add(w); return; }
    if ((open && at === q.length - 1 && w.length >= 2) || w.length >= 4) {
      const x = f.head!.find((x) => x.startsWith(w)) ?? f.next!.find((x) => x.startsWith(w));
      if (x) { got += 2; hit.add(x); return; }
      for (const x of f.all!) if (x.startsWith(w)) { got += 1; hit.add(x); return; }
    }
    missed++;
  });
  if (!got) return -1;
  // The more of the name was typed, the better: "apple" is the apple, not the pie.
  return got - 2.5 * missed + 1.5 * (hit.size / f.all!.size) + f.plain!;
}

let first: Map<string, string> | undefined;
/** The foods that fit best, the best first. */
export function find(table: Food[], text: string, max = 12, open = false): Food[] {
  const q = words(text);
  if (!q.length) return [];
  const got: [number, Food][] = [];
  for (const f of table) { const s = fit(q, f, open); if (s > 0.5 + (q.length - 1) * 0.4) got.push([s, f]); }
  const list = got.sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length).slice(0, max).map((x) => x[1]);
  // A plain word has its usual food, which comes first.
  first ??= new Map(FIRST.map(([typed, name]) => [words(typed).join(' '), name]));
  const name = first.get(q.join(' ')), usual = name ? table.find((f) => f.name === name) : undefined;
  return usual ? [usual, ...list.filter((f) => f !== usual)].slice(0, max) : list;
}

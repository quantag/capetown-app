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
  /** From the menu of a chain (./chains.ts), with the chain's own numbers. */
  chain?: string;
  /** More words that mean it, besides its name. */
  also?: string;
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
/** "McDonald's" is written "McDonalds" as often: both are one word here. */
const bare = (s: string): string => s.replace(/['\u2019`\u00b4](?=s\b)/g, '');
function cyrillic(w: string): string | undefined {
  for (let n = Math.min(w.length, 12); n >= 2; n--) { const to = STEMS[w.slice(0, n)]; if (to) return to; }
  return undefined;
}
export function plain(text: string): string {
  let s = ` ${bare(fold(text)).replace(/[^\p{L}\p{N}%]+/gu, ' ')} `;
  s = s.replace(/[\u0400-\u04ff]+/g, (w) => cyrillic(w) ?? w);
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
const own = (text: string): string[] => (bare(fold(text)).match(/[a-z0-9]+/g) ?? []).map(stem).filter((w) => !SKIP.has(w));

/** Words that say that a food is the ordinary one of its kind. */
const USUAL = new Set(['raw', 'whole', 'cooked', 'plain', 'boiled', 'fresh', 'regular', 'brewed']);
export function ready(f: Food): Food {
  if (f.all) return f;
  const parts = f.name.split(/[,(]/);
  f.head = own(parts[0]); f.next = own(parts[1] ?? ''); f.all = new Set(own(`${f.name} ${f.also ?? ''}`));
  if (f.also) f.next.push(...own(f.also));
  // A name with few words is the plain food: "Milk", not "Milk, evaporated, canned, reduced fat".
  let odd = 0, usual = 0;
  for (const w of f.also ? own(f.name) : f.all) if (USUAL.has(w)) usual++; else odd++;
  // "Cappuccino" alone is any cappuccino; a chain's comes by its own name ("Big Mac") or with the chain's.
  // The table has some American items of McDonald's: the chain's own menu here goes before them.
  f.plain = -0.12 * odd + 0.2 * usual - 0.1 * (parts.length - 1) - (/baby food|infant|toddler|formula/i.test(f.name) ? 3 : 0) - (f.chain ? 1.2 : /\(McDonalds\)$/.test(f.name) ? 1.8 : 0);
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

/** Every word that means something here: those of the table's names, and the everyday ones of ./words.ts. */
const known = new WeakMap<Food[], { all: Set<string>; list: string[] }>();
function vocabulary(table: Food[]): { all: Set<string>; list: string[] } {
  let v = known.get(table);
  if (!v) {
    const all = new Set<string>();
    for (const f of table) for (const w of bare(fold(`${f.name} ${f.also ?? ''}`)).match(/[a-z]{3,}/g) ?? []) { all.add(w); all.add(stem(w)); }
    for (const [typed] of WORDS) for (const w of typed.split(' ')) all.add(w);
    known.set(table, v = { all, list: [...all] });
  }
  return v;
}
/** How many letters must be changed, added, left out or swapped to make one word of the other; more than `max` is just "too many". */
export function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let older: number[] = [], old = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
      if (row[j] < low) low = row[j];
    }
    if (low > max) return max + 1;
    older = old; old = row;
  }
  return old[b.length];
}
/** Is this a word of the table or one that leads to it? With `open`, the beginning of one is enough. */
export function knows(table: Food[], word: string, open = false): boolean {
  const w = bare(fold(word));
  if (/[\u0400-\u04ff]/.test(w)) return !!cyrillic(w);
  const v = vocabulary(table);
  return !/[a-z]{3}/.test(w) || v.all.has(w) || v.all.has(stem(w)) || (open && v.list.some((x) => x.startsWith(w)));
}
/**
 * The same text with its misspelled words put right: "capuchino" is cappuccino. Only a word that means nothing here is
 * changed, and only into one that is close: one letter off for a short word, two for a longer one. The first letter
 * is right as a rule, so a word that begins the same goes first. `strict` is for the names on receipts, which are
 * full of brands and short forms: there only longer words are put right, and by less.
 */
export function spelled(table: Food[], text: string, open = false, strict = false): string {
  const parts = bare(fold(text)).split(/([^\p{L}\p{N}%]+)/u), last = parts.length - 1;
  return parts.map((w, at) => {
    if (w.length < (strict ? 6 : 4) || /\d/.test(w) || knows(table, w, open && at === last)) return w;
    const max = w.length >= (strict ? 10 : 7) ? 2 : 1;
    let best = w, score = max + 1;
    if (/[\u0400-\u04ff]/.test(w)) {
      // Known by their beginnings: the beginning of the word is compared, and an ending may follow.
      for (const s of Object.keys(STEMS)) {
        if (s.length < (strict ? 6 : 4)) continue;
        const allowed = s.length >= 7 ? 2 : 1;
        for (const n of [s.length, s.length - 1, s.length + 1]) { const d = apart(w.slice(0, n), s, allowed); if (d <= allowed && d + (s[0] === w[0] ? 0 : 0.5) - s.length / 100 < score) { score = d + (s[0] === w[0] ? 0 : 0.5) - s.length / 100; best = s; } }
      }
    } else for (const x of vocabulary(table).list) {
      if (x.length < 4) continue;
      const d = apart(w, x, max);
      if (d <= max && d + (x[0] === w[0] ? 0 : 0.5) < score) { score = d + (x[0] === w[0] ? 0 : 0.5); best = x; }
    }
    return best;
  }).join('');
}

let first: Map<string, string> | undefined;
/** The foods that fit best, the best first. */
export function find(table: Food[], text: string, max = 12, open = false, strict = false): Food[] {
  const right = spelled(table, text, open, strict);
  // Words that mean nothing here are put right first; when that finds nothing, the text as it was typed counts.
  const asTyped = search(table, text, max, open);
  if (right === bare(fold(text))) return asTyped;
  const put = search(table, right, max, open);
  return put.length ? put : asTyped;
}
function search(table: Food[], text: string, max: number, open: boolean): Food[] {
  const q = words(text);
  if (!q.length) return [];
  // A menu is written in the language of its country: there the words count also as they were typed.
  const got: [number, Food][] = [], raw = own(text), other = raw.join(' ') !== q.join(' ') && raw.length > 0;
  for (const f of table) { const s = f.chain && other ? Math.max(fit(q, f, open), fit(raw, f, open)) : fit(q, f, open); if (s > 0.5 + (q.length - 1) * 0.4) got.push([s, f]); }
  const list = got.sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length).slice(0, max).map((x) => x[1]);
  // A plain word has its usual food, which comes first.
  first ??= new Map(FIRST.map(([typed, name]) => [words(typed).join(' '), name]));
  const name = first.get(q.join(' ')), usual = name ? table.find((f) => f.name === name) : undefined;
  return usual ? [usual, ...list.filter((f) => f !== usual)].slice(0, max) : list;
}

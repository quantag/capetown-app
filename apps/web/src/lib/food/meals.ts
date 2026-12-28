// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { N } from './n';
import type { Entry } from './store';

/** What was eaten and drunk together: entries of one day whose times lie within this long of the first one. */
export const TOGETHER = 45 * 60_000;
/** Less than this is a snack, whatever the hour. */
const SNACK = 200;
export interface Meal { id: string; day: string; t: number; name: string; list: Entry[]; kcal: number }

const HOURS: [string, number, number][] = [['Breakfast', 4, 11], ['Lunch', 11, 16], ['Dinner', 17, 23]];

/** The meals of some days, the earliest first. In each part of the day the largest meal has its name, others are snacks. */
export function mealsOf(entries: Entry[]): Meal[] {
  const out: Meal[] = [];
  for (const e of [...entries].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.t - b.t))) {
    const last = out[out.length - 1];
    if (last && last.day === e.day && e.t - last.t <= TOGETHER) { last.list.push(e); last.kcal += e.n[N.kcal]; }
    else out.push({ id: e.id, day: e.day, t: e.t, name: '', list: [e], kcal: e.n[N.kcal] });
  }
  for (const m of out) {
    const h = new Date(m.t).getHours(), part = HOURS.find(([, from, to]) => h >= from && h < to);
    const rivals = part ? out.filter((o) => { const x = new Date(o.t).getHours(); return o.day === m.day && x >= part[1] && x < part[2] && o.list.some((e) => !e.drink); }) : [];
    m.name = m.list.every((e) => e.drink) ? 'Drinks' : part && m.kcal >= SNACK && rivals.every((o) => o === m || o.kcal < m.kcal || (o.kcal === m.kcal && o.t > m.t)) ? part[0] : 'Snack';
  }
  return out;
}

/** The entries of a meal at another time or on another day. They keep their distance, but none slips into the next day. */
export function moved(m: Meal, day: string, t: number): Entry[] {
  const end = new Date(`${day}T23:59:00`).getTime();
  return m.list.map((e) => ({ ...e, day, t: Math.min(Math.max(t, end), t + (e.t - m.t)) }));
}

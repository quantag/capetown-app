// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { staffCall } from '../moderation';

/** How many people were in the village in each hour (apps/server/src/city.ts): two numbers, nobody by name. Hours with nobody are not sent. */
export interface Hour { at: number; guests: number; users: number }
export interface Village { hours: Hour[]; now: { guests: number; users: number } }
export const village = (days: number) => staffCall(() => api<Village>('GET', `/mod/admin/village?days=${days}`));

const HOUR = 3_600_000, of = (h: Hour) => h.guests + h.users;
/** Every one of the last 24 hours, also the empty ones. */
export function lastDay(hours: Hour[], now = Date.now()): Hour[] {
  const known = new Map(hours.map((h) => [h.at, h])), first = Math.floor(now / HOUR) * HOUR - 23 * HOUR;
  return Array.from({ length: 24 }, (_, i) => known.get(first + i * HOUR) ?? { at: first + i * HOUR, guests: 0, users: 0 });
}
/** The fullest hour of every day, by this device's clock. */
export function fullest(hours: Hour[], days: number, now = Date.now()): Hour[] {
  const day = (t: number) => new Date(t).toDateString(), best = new Map<string, Hour>();
  for (const h of hours) { const had = best.get(day(h.at)); if (!had || of(h) > of(had)) best.set(day(h.at), h); }
  return Array.from({ length: days }, (_, i) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - i)); return best.get(d.toDateString()) ?? { at: d.getTime(), guests: 0, users: 0 }; });
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { dateTime } from '../time';
import { staffCall } from '../moderation';
import type { UseDay } from '../appUse';

/** The tab People of Analytics (it was the Admin app; admin only): what the server's admin.ts answers. Reading only. */
export interface Sums { accounts: number; new7: number; new30: number; suspended: number; active1: number; active7: number; active30: number; devices: number }
export interface Person { id: string; name: string; username: string | null; role: 'user' | 'moderator' | 'admin'; official: boolean; suspended: boolean; joined: string | null; seen: string | null; devices: number; ms: number | null; opens: number | null; apps: number | null; lastAt: string | null; lastApp: string | null }
export interface People { at: number; days: number; appUse: boolean; screenTime: boolean; sums: Sums; people: Person[] }
export interface AppRow { app: string; opens: number; people: number; lastAt: string | null }
export interface AppsState { at: number; days: number; appUse: boolean; plays: Record<string, number>; apps: AppRow[] }
export interface UseRow { id: string; name: string; username: string | null; app: string; opens: number; days: number; lastAt: string | null }
export interface Use { at: number; days: number; appUse: boolean; rows: UseRow[] }

/** The first call may ask for the passkey; `quiet` never does. */
const read = <T>(path: string, quiet: boolean) => (quiet ? api<T>('GET', path) : staffCall(() => api<T>('GET', path)));
export const people = (days: number, quiet = false) => read<People>(`/mod/admin/people?days=${days}`, quiet);
export const apps = (days: number, quiet = false) => read<AppsState>(`/mod/admin/apps?days=${days}`, quiet);
export const use = (days: number, by: { user?: string; app?: string } = {}, quiet = false) =>
  read<Use>(`/mod/admin/use?days=${days}${by.user ? `&user=${by.user}` : ''}${by.app ? `&app=${encodeURIComponent(by.app)}` : ''}`, quiet);

export { appName } from './names';

/** App use by person, in the Analytics app: who opened what, and how many switched it off. `last` is a day. */
export interface Used { id: string; name: string; username: string | null; opens: number; here: number; last: string; top: string[] }
export interface UsedBy { off: number; people: Used[] }
export const usedBy = (days: number) => read<UsedBy>(`/mod/admin/people-use?days=${days}`, false);
export const usedDays = (days: number, user: string) => read<{ days: UseDay[] }>(`/mod/admin/people-use?days=${days}&user=${user}`, false);

/** The server cuts a time to its day (in UTC) where only the day is kept. */
const dayAlone = (iso: string) => iso.endsWith('T00:00:00.000Z');
/** When an app was opened last: the time, or the day alone. */
export const lastUse = (iso: string | null): string => (!iso ? '' : dayAlone(iso) ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : dateTime(iso));
export const agoUse = (iso: string | null, now: number): string => {
  if (!iso || !dayAlone(iso)) return ago(iso, now);
  const d = Math.floor(now / 86_400_000) - Math.floor(Date.parse(iso) / 86_400_000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : ago(iso, now);
};

/** "just now", "12 min ago", "5 h ago", "yesterday", "3 days ago", then the date. */
export function ago(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const ms = now - Date.parse(iso), m = Math.floor(ms / 60_000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { staffCall } from '../moderation';
import { appName } from '../admin/admin';

/** The Analytics app (Apps, Tools, for the admin only): what the server's visits.ts answers, and its words for people. Reading only. */
export type Who = 'new' | 'members' | 'all';
export type Dim = 'source' | 'campaign' | 'landing' | 'country' | 'device' | 'lang';
export interface Group { name: string; visits: number; played: number; signup: number; further: number }
export type Step = [kind: string, name: string];
export interface Visit { id: string; day: string; source: string; campaign: string; country: string; lang: string; device: string; long: number; member: boolean; played: boolean; signup: boolean; steps: Step[] }
export interface Visits {
  on: true; at: number; days: number; who: Who;
  /** False while app use is on: a visit then ends with the sign-in. */
  members: boolean;
  sums: { visits: number; visitors: number; further: number; opened: number; played: number; login: number; signup: number; long: number };
  /** Active in the last five minutes, everybody. */
  now: number;
  before: { visits: number; visitors: number; signup: number } | null;
  pages: { name: string; visits: number }[];
  perDay: { day: string; visits: number; signup: number }[];
  groups: Record<Dim, Group[]>;
  last: { kind: string; name: string; visits: number }[];
  apps: { app: string; opened: number; played: number }[];
  /** Opened and played by people with an account: times, tied to no visit. */
  used: { app: string; opened: number; played: number }[];
  accounts: { made: number; chat: number; old: number; back: number };
  recent: Visit[];
}
export interface Only { by: Dim; is: string }
export const visits = (days: number, who: Who, only: Only | null) =>
  staffCall(() => api<Visits | { on: false; days: number }>('GET', `/mod/admin/visits?days=${days}&who=${who}${only ? `&by=${only.by}&is=${encodeURIComponent(only.is)}` : ''}`));

const intl = (type: 'region' | 'language', code: string) => { try { return new Intl.DisplayNames(['en'], { type }).of(code) ?? code; } catch { return code; } };
const PAGES: Record<string, string> = { '/': 'Home page', '@app': 'Messenger', '@invite': 'An invitation link', '@profile': 'Somebody\u2019s profile', '@listing': 'A listing in the Market', '/profiles/': 'Somebody\u2019s profile', '/market/': 'The Market', other: 'Another page' };
/** A group's name as people read it. */
export function groupName(dim: Dim, name: string): string {
  if (!name) return dim === 'campaign' ? 'No campaign' : 'Not known';
  if (dim === 'country') return intl('region', name);
  if (dim === 'lang') return intl('language', name);
  if (dim === 'landing') return PAGES[name] ?? name;
  return name;
}
/** What somebody did, in words: ['play', 'g:mines'] gives "Played Mines". */
export function stepName(kind: string, name: string, tools: Record<string, string>): string {
  const app = name.includes(':') ? appName(name, tools).name : 'another app';
  switch (kind) {
    case 'page': return PAGES[name] ?? name;
    case 'open': return `Opened ${app}`;
    case 'play': return `Played ${app}`;
    case 'ask': return `Was asked to sign in${name ? ` (${app})` : ''}`;
    case 'login': return 'Saw the sign-in';
    case 'signin': return 'Signed in';
    case 'signup': return 'Made an account';
    case 'install': return 'Installed the app';
    default: return kind;
  }
}
/** The server's bands of a visit's length. */
export const LONG = ['Under 10 s', '10 s to 1 min', '1 to 5 min', '5 to 30 min', 'Over 30 min'];
/** "+20% on the 7 days before", or nothing when there is nothing to compare with. */
export const change = (n: number, before: number | undefined): string => (before ? `${n >= before ? '+' : '\u2212'}${Math.round((100 * Math.abs(n - before)) / before)}%` : '');
export const share = (n: number, of: number): string => (of ? `${n && 100 * n < of ? '<1' : Math.round((100 * n) / of)}%` : '');

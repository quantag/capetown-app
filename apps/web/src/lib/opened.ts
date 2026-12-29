// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ownKey } from './accounts';

/**
 * Which games ('g:chess') and tools ('t:sheet') were ever opened here, so that the village (ui/City.tsx) tells at a door
 * what is behind it only to somebody who has not been there. A plain list of names in the browser's own store. With an
 * account the person's devices share it, encrypted like every setting (lib/tools/kept.ts), and signing out takes it
 * away; for a visitor of the public pages it stays in this browser. Nobody else is told of it. One browser can hold
 * several accounts (lib/accounts.ts): each has a list of its own, and nothing passes from one to the other.
 */
/** The name under which the list travels, the same for every account, and the place where this account's list stands. */
export const OPENED = 'capetown.opened';
const OPENED_KEY = ownKey(OPENED);
/** What the list may be, also when it comes from another device. */
export const OPENED_OK = /^[a-z0-9: -]{1,3000}$/;
/** Stands in the list once the openings from before it existed were asked for. */
const ASKED = 'asked';

const list = (k: string): string[] => { try { return (localStorage.getItem(k) ?? '').split(' ').filter(Boolean); } catch { return []; } };
function add(names: string[]) {
  const here = list(OPENED_KEY), fresh = names.filter((n) => !here.includes(n));
  if (fresh.length) try { localStorage.setItem(OPENED_KEY, [...here, ...new Set(fresh)].sort().join(' ')); } catch { /* not kept then */ }
}
export type OpenedKind = 'g' | 't';
export const markOpened = (kind: OpenedKind, id: string): void => add([`${kind}:${id}`]);
/** A game whose rules were read (ui/Rules.tsx) was opened too, before this list existed. */
export const wasOpened = (kind: OpenedKind, id: string): boolean => list(OPENED_KEY).includes(`${kind}:${id}`) || (kind === 'g' && list('capetown.rules').includes(id));
/**
 * Once for an account: what its own record of app use still knows (`ask`; null: not to be had yet), so that nobody is told
 * about an app they use every day. `same`: the account that asked is still the one signed in when the answer comes.
 */
export async function openedBefore(ask: () => Promise<string[] | null>, same: () => boolean): Promise<void> {
  if (list(OPENED_KEY).includes(ASKED)) return;
  const got = await ask();
  if (got && same()) add([ASKED, ...got.filter((n) => /^[gt]:[a-z0-9-]{1,40}$/.test(n))]);
}
/** The beginning of a description, whole sentences, for a small piece of paper. */
export function brief(text: string, most = 170): string {
  const parts = text.split(/(?<=[.!?]) (?=[A-Z])/); let out = parts[0];
  for (const p of parts.slice(1)) { if (out.length + 1 + p.length > most) break; out += ` ${p}`; }
  return out;
}

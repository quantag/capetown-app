// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The page of every game and tool on the information site (addresses: lib/addresses.ts) describes the app in full
 * (what it is, pictures, how to start, a specification, questions), for a visitor and for search engines, and opens it
 * only at the press of Play or Try. The page is ui/AppPage.tsx; the build writes the same page into the HTML file of
 * the address (vite.config.ts), so the two cannot drift apart. Plain data only: Node loads it too. It is fetched with the
 * public pages and is no part of the messenger.
 *
 * A NEW GAME OR TOOL: its name, kind, lead and `how` come from lib/gamesSite.ts or lib/toolsSite.ts, as for its card.
 * The rest is an entry in ./games.ts or ./tools.ts, and pictures made by tools/app-shots/shoot.mjs. Without an entry the page
 * still stands, with what the lists know (e2e/app-pages.mjs then says what is missing).
 * Every sentence must be true today: numbers come from the code, and the wording rules of lib/site.ts hold.
 */
import { siteGame } from '../gamesSite';
import { siteTool } from '../toolsSite';
import { GAME_PAGES } from './games';
import { TOOL_PAGES_MORE } from './tools';
import { SHOT_SIZES } from './shots';
import type { AppKind } from './hash';

export interface Shot { src: string; alt: string; w?: number; h?: number }
export interface AppWords {
  /** The detailed description: parts with a heading of their own. */
  about: { title: string; text: string }[];
  /** What it can do, one sentence each. A tool made for an account has them in lib/toolsSite.ts already. */
  points?: string[];
  /** How to start, one step each. */
  steps: string[];
  /** The specification: what, and how it is. Rows that hold for every app are added by `specOf`. */
  spec: [what: string, how: string][];
  faq: { q: string; a: string }[];
}
export * from './hash';

export const wordsOf = (kind: AppKind, id: string): AppWords | undefined => (kind === 'game' ? GAME_PAGES : TOOL_PAGES_MORE)[id];

const sized = (s: { src: string; alt: string }): Shot => { const z = SHOT_SIZES[s.src.replace('/shots/', '')]; return z ? { ...s, w: z[0], h: z[1] } : s; };
/** The pictures of the page: the app on a computer, those the list names, the app on a phone. */
export function shotsOf(kind: AppKind, id: string): Shot[] {
  const name = (kind === 'game' ? siteGame(id) : siteTool(id))?.name ?? id, has = (f: string) => f in SHOT_SIZES;
  const own = kind === 'tool' ? siteTool(id)?.account?.shots ?? [] : [];
  return [
    ...(has(`${id}-wide.webp`) ? [{ src: `/shots/${id}-wide.webp`, alt: `${name} on a computer` }] : []),
    ...(has(`${id}-more.webp`) ? [{ src: `/shots/${id}-more.webp`, alt: `${name}, another view` }] : []),
    ...own,
    ...(has(`${id}-hand.webp`) ? [{ src: `/shots/${id}-hand.webp`, alt: `${name} on a phone` }] : []),
  ].map(sized);
}

export function specOf(kind: AppKind, id: string): [string, string][] {
  const words = wordsOf(kind, id)?.spec ?? [], named = new Set(words.map(([k]) => k)), account = kind === 'tool' && !!siteTool(id)?.account;
  const all: [string, string][] = [
    ['Works in', 'A current web browser on Windows, macOS, Linux, Android, iPhone and iPad. Nothing to install'],
    ['Account', kind === 'game' ? 'A free GateCape account adds challenges, friends and the halls of fame' : account ? 'A free GateCape account keeps your work and opens the whole app' : 'With a free GateCape account it is among your apps, on all your devices'],
    ['Language', 'English'],
    ['Price', 'Free, with no ads'],
  ];
  return [...words, ...all.filter(([k]) => !named.has(k))];
}

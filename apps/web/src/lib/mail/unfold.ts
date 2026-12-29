// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet, secureWritten } from '../storage';

/**
 * Which folders are open in the tree of a mailbox, by the id of the mailbox. The names of a person's folders are
 * private, so this is in the encrypted store, and goes to their other devices from there (lib/tools/kept.ts).
 */
const NAME = 'mailtree', MOST = 500;
type Kept = Record<string, string[]>;
const all = async (): Promise<Kept> => { const k = await secureGet<Kept>(NAME).catch(() => undefined); return k && typeof k === 'object' && !Array.isArray(k) ? k : {}; };
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 1000).slice(0, MOST) : []);

export const unfolded = async (mailbox: string): Promise<string[]> => { const k = await all(); return Object.hasOwn(k, mailbox) ? list(k[mailbox]) : []; };
let last: Promise<unknown> = Promise.resolve();
export const keepUnfolded = (mailbox: string, keys: string[]): Promise<void> => {
  const p = last.then(async () => { const k = await all(); if (keys.length) k[mailbox] = keys.slice(-MOST); else delete k[mailbox]; await secureSet(NAME, k); });
  last = p.catch(() => {});
  return p;
};
/** Called when it was written, also by what came from another device. */
export const onUnfolded = (f: () => void): (() => void) => { const g = (name: string) => { if (name === NAME) f(); }; secureWritten.add(g); return () => { secureWritten.delete(g); }; };

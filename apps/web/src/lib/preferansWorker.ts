// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { plainWork, type Work } from './games/preferansTable';

/** The arithmetic of the hidden cards beside the page (lib/games/hiddenDeal.ts), so that the table does not stand still while a deck is shuffled. */
self.onmessage = async (e: MessageEvent<{ n: number; what: keyof Work; args: unknown[] }>) => {
  const { n, what, args } = e.data;
  try { self.postMessage({ n, ok: await (plainWork[what] as (...a: unknown[]) => Promise<unknown>)(...args) }); } catch (err) { self.postMessage({ n, bad: err instanceof Error ? err.message : String(err) }); }
};

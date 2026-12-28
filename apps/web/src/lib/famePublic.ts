// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from './apiUrl';

/**
 * The public halls of fame as anyone may read them (GET /fame/public): per table ("game/level") the first ten
 * names and numbers of the people who agreed to be on the web. The question says nothing about who asks.
 */
export type PublicTables = Record<string, { name: string; v: number }[]>;
let kept: { at: number; tables: PublicTables } | null = null;
export const keptTables = () => kept?.tables ?? null;
export async function publicTables(): Promise<PublicTables> {
  if (kept && Date.now() - kept.at < 30_000) return kept.tables;
  const r = await fetch(`${API_URL}/fame/public`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(r.status === 429 ? 'Too many requests. Please wait a moment and open the page again.' : 'The tables cannot be read right now. Please try again in a moment.');
  const tables = ((await r.json()) as { tables?: PublicTables }).tables ?? {};
  kept = { at: Date.now(), tables };
  return tables;
}

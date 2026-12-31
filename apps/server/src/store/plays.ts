// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// How often each game was played, by everybody together: one number per game. Not who, not when.
import { pool } from '../db.js';

/** The number of every game that was ever counted. A game nobody played is not in it. */
export async function all(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const r of (await pool.query<{ game: string; n: string }>('SELECT game, n FROM game_plays')).rows) out[r.game] = Number(r.n);
  return out;
}

/**
 * One more play of a game; gives back the new number. Two at the same moment are both counted. A call whose answer
 * was lost and that is made again counts twice: the number is a rough one by its nature (plays.ts says why).
 */
export async function count(game: string): Promise<number> {
  const r = await pool.query<{ n: string }>('INSERT INTO game_plays (game, n) VALUES ($1, 1) ON CONFLICT (game) DO UPDATE SET n = game_plays.n + 1 RETURNING n', [game]);
  return Number(r.rows[0]!.n);
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from './db.js';
import { FAME_GAMES } from './fame.js';

/**
 * How often each game was played, by everybody together: one number per game and nothing else. Every game window
 * shows it. Nobody signs in for it (the public games pages count too), and an app that is signed in does not say
 * so either: it sends the game's name and no token. No row says who played or when.
 *
 * The number is what the apps report, so it can be pushed up on purpose; the limit per address (ratelimit.ts)
 * keeps that slow.
 */
/** Every game with a hall of fame, and those that have none (Pizza Driver is for children). */
const GAMES = [...Object.keys(FAME_GAMES), 'pizza'];
const KEPT_MS = 5000;
let kept: { at: number; body: string } | null = null;

export function playsRoutes(app: FastifyInstance) {
  app.get('/plays', async (_req, reply) => {
    if (!kept || Date.now() - kept.at > KEPT_MS) {
      const plays: Record<string, number> = {};
      for (const id of GAMES) plays[id] = 0;
      for (const r of (await pool.query('SELECT game, n FROM game_plays')).rows) if (Object.hasOwn(plays, r.game)) plays[r.game] = Number(r.n);
      kept = { at: Date.now(), body: JSON.stringify({ plays }) };
    }
    return reply.header('content-type', 'application/json; charset=utf-8').header('cache-control', 'no-store').send(kept.body);
  });

  // One game began. The answer is the new number.
  app.post('/plays', async (req, reply) => {
    const { game } = z.object({ game: z.string().max(16) }).parse(req.body);
    if (!GAMES.includes(game)) return reply.code(400).send({ error: 'no such game' });
    const r = await pool.query('INSERT INTO game_plays (game, n) VALUES ($1, 1) ON CONFLICT (game) DO UPDATE SET n = game_plays.n + 1 RETURNING n', [game]);
    kept = null;
    return { n: Number(r.rows[0].n) };
  });
}

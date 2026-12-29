// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { pool, tx } from './db.js';
import { notOfficial } from './official.js';

/**
 * GateCape's own coins. A won game gives one, a place among the first ten of a hall of fame a little chest, and some
 * lie on the planet behind the portal of the village.
 *
 * The rules, agreed with the audit (review of 2026-12-29). Changing one of the first two is a new read, and a question
 * of law, since many players are children:
 * - Coins are never sold, never paid out and never pass from one account to another.
 * - They buy no advantage in a game that counts for a hall.
 * - Only this server gives them. It cannot check what it is told, though: wins and results are what the player's own
 *   app reports; a find tells it at which of the ten places somebody is, and no time is kept. The limits per day are the protection.
 * - What a chest holds is fixed and told beforehand. Nothing here is drawn by lot.
 * - Others see a step ("50+"), not the number, and as it was when the day began: places in the halls are public and
 *   chests are of a known size, so the number would tell whose hall name that is. The exact number is the owner's own
 *   switch. The step counts what was earned, so that buying something does not show.
 * - Kept are sums and the last day, no times and no list of events. Leaving the halls erases which tables have paid;
 *   one sum stays (`fame_before`), and after joining again the halls pay only what goes beyond it.
 * - Order of locks: the hall's table first (fame.ts), then the account in `users`, then the row in `coins`.
 */
export const WIN = 1, WINS_A_GAME = 3, WINS_A_DAY = 20;
export const CHEST = 20, CHESTS_A_DAY = 3;
export const SPOTS = 10;
/** The games that can be won (the web app's lib/coins.ts says when each of them is). */
const GAMES = new Set(['chess', 'checkers', 'reversi', 'doubles', 'mines', 'bricks', 'sudoku', 'maze', 'blocks', 'claim', 'skyguard', 'fives', 'solitaire', 'python', 'rooftops', 'cellars', 'crates', 'penguins', 'salvo', 'buggies', 'rotors', 'pit', 'ahoy', 'coconuts', 'homeguard', 'hanoi', 'bomber', 'volley', 'kingdoms', 'empires', 'preferans', 'trains', 'builder', 'pizza', 'fashion']);

const today = () => new Date().toISOString().slice(0, 10);
interface Row { n: number; earned: number; before: number; day: string; found: number; wins: Record<string, string[]>; chests: number; fame_before: number }

/** This account's row, locked, and turned to today. */
async function open(c: PoolClient, user: string): Promise<Row> {
  const day = today();
  // The account first: the new row below needs it too, and somebody holding it may be waiting for that row.
  await c.query('SELECT 1 FROM users WHERE id=$1 FOR KEY SHARE', [user]);
  await c.query('INSERT INTO coins (user_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user, day]);
  const r = (await c.query(`SELECT n, earned, before, to_char(day, 'YYYY-MM-DD') AS day, found, wins, chests, fame_before FROM coins WHERE user_id=$1 FOR UPDATE`, [user])).rows[0] as Row;
  if (r.day !== day) {
    await c.query(`UPDATE coins SET before=earned, n_before=n, day=$2, found=0, wins='{}', chests=0 WHERE user_id=$1`, [user, day]);
    Object.assign(r, { before: r.earned, day, found: 0, wins: {}, chests: 0 });
  }
  return r;
}
const add = (c: PoolClient, user: string, n: number) => c.query('UPDATE coins SET n=n+$2, earned=earned+$2 WHERE user_id=$1', [user, n]);

/**
 * This account stands at `place` (1 to 10) of a table of the halls: a chest, when it never stood there that high. Called
 * inside the transaction that holds the table's lock. Returns the coins given.
 */
export async function chestFor(c: PoolClient, user: string, game: string, opt: string, place: number, official = false): Promise<number> {
  if (official || place < 1 || place > 10) return 0;
  const r = await open(c, user);
  const had = (await c.query('SELECT place FROM coins_fame WHERE user_id=$1 AND game=$2 AND opt=$3', [user, game, opt])).rows[0]?.place as number | undefined;
  if ((had !== undefined && had <= place) || r.chests >= CHESTS_A_DAY) return 0;
  // What the halls paid before the account left them is not paid again.
  const old = Math.min(CHEST, r.fame_before), pay = CHEST - old;
  await c.query(
    `INSERT INTO coins_fame (user_id, game, opt, place, paid) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, game, opt) DO UPDATE SET place=EXCLUDED.place, paid=coins_fame.paid+EXCLUDED.paid`, [user, game, opt, place, CHEST]);
  await c.query('UPDATE coins SET fame_before=fame_before-$2, chests=chests+$3 WHERE user_id=$1', [user, old, pay > 0 ? 1 : 0]);
  if (pay) await add(c, user, pay);
  return pay;
}

/** Once for an account: the places it had before there were coins, a chest for each table, whatever the day's limit. */
async function oldPlaces(user: string, places: Places): Promise<void> {
  await tx(async (c) => {
    // Nobody leaves the halls while this writes down their tables.
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR SHARE', [user]);
    await open(c, user);
    if (!(await c.query('UPDATE coins SET halls_seen=true WHERE user_id=$1 AND NOT halls_seen', [user])).rowCount) return;
    for (const p of await places(c, user)) {
      const r = await c.query('INSERT INTO coins_fame (user_id, game, opt, place, paid) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [user, p.game, p.opt, p.place, CHEST]);
      if (r.rowCount) await add(c, user, CHEST);
    }
  });
}
/** Where an account stands among the first ten of the halls: its best place in each table (fame.ts). */
export type Places = (c: PoolClient, user: string) => Promise<{ game: string; opt: string; place: number }[]>;

/** Leaving the halls: which tables paid is forgotten, how much in all is not. The coins stay. */
export async function forgetHalls(c: PoolClient, user: string): Promise<void> {
  await c.query('SELECT 1 FROM coins WHERE user_id=$1 FOR UPDATE', [user]);
  const sum = (await c.query('WITH gone AS (DELETE FROM coins_fame WHERE user_id=$1 RETURNING paid) SELECT COALESCE(sum(paid), 0)::int AS n FROM gone', [user])).rows[0].n as number;
  if (sum) await c.query('UPDATE coins SET fame_before=fame_before+$2 WHERE user_id=$1', [user, sum]);
}
/** Taken out of the halls by staff: what the halls paid goes too, as far as it is still there. Returns how much went.
 * `before` and `n_before` stay: others see it fall the next day, not in the minute a name leaves the halls. */
export async function takeBackHalls(c: PoolClient, user: string): Promise<number> {
  await forgetHalls(c, user);
  const r = (await c.query('SELECT n, fame_before FROM coins WHERE user_id=$1', [user])).rows[0] as Row | undefined;
  if (!r?.fame_before) return 0;
  await c.query('UPDATE coins SET n=GREATEST(0, n-fame_before), earned=GREATEST(0, earned-fame_before), fame_before=0 WHERE user_id=$1', [user]);
  return Math.min(r.n, r.fame_before);
}

const STEPS = [10_000, 5000, 2500, 1000, 500, 250, 100, 50, 10];
/** The step others see; '' below the first one. */
export const stepOf = (earned: number): string => { const s = STEPS.find((x) => earned >= x); return s ? `${s}+` : ''; };
/** What others may read of somebody's coins, for a profile that is public and listed (the caller looks at that): a step, or the number itself
 * if its owner wants that. Both as the day began: a number that moves would tell the minute of every win. */
export async function coinsShown(user: string, exact: boolean): Promise<{ coins?: string }> {
  const r = (await pool.query(`SELECT CASE WHEN day=$2 THEN n_before ELSE n END AS n, CASE WHEN day=$2 THEN before ELSE earned END AS seen FROM coins WHERE user_id=$1`, [user, today()])).rows[0];
  const coins = !r ? '' : exact ? (r.n > 0 ? String(r.n) : '') : stepOf(r.seen);
  return coins ? { coins } : {};
}

export function coinRoutes(app: FastifyInstance, places: Places) {
  const pre = [requireDevice, notOfficial];
  // Neither our log nor Apache's (deploy/apache) has a line for these: a row of finds would tell how long somebody walked.
  const quiet = { preHandler: pre, logLevel: 'silent' as const };
  const me = (req: FastifyRequest) => req.session!.userId;

  app.get('/me/coins', quiet, async (req) => {
    if (!(await pool.query('SELECT 1 FROM coins WHERE user_id=$1 AND halls_seen', [me(req)])).rowCount) await oldPlaces(me(req), places);
    const r = (await pool.query(`SELECT n, CASE WHEN day=$2 THEN found ELSE 0 END AS found FROM coins WHERE user_id=$1`, [me(req), today()])).rows[0];
    return { n: r?.n ?? 0, day: today(), found: r?.found ?? 0, spots: SPOTS, win: WIN, chest: CHEST };
  });

  // One of today's coins on the planet. The same ones lie there for everybody, and everybody finds their own.
  app.post('/me/coins/find', quiet, async (req, reply) => {
    const { day, spot } = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), spot: z.number().int().min(0).max(SPOTS - 1) }).parse(req.body);
    return tx(async (c) => {
      const r = await open(c, me(req));
      // Midnight passed while somebody walked: the app asks for the new day.
      if (day !== r.day) { reply.code(409); return { error: 'A new day has begun.', code: 'new_day' }; }
      if (r.found & (1 << spot)) return { n: r.n, got: 0 };
      await c.query('UPDATE coins SET found=found|$2 WHERE user_id=$1', [me(req), 1 << spot]);
      await add(c, me(req), 1);
      return { n: r.n + 1, got: 1 };
    });
  });

  // A game I won. `ref` is a random mark of that game, so that sending it twice counts once.
  app.post('/me/coins/win', quiet, async (req, reply) => {
    const { game, ref } = z.object({ game: z.string().max(16), ref: z.string().regex(/^[0-9a-f]{16}$/) }).parse(req.body);
    if (!GAMES.has(game)) return reply.code(400).send({ error: 'no such game' });
    return tx(async (c) => {
      const r = await open(c, me(req)), all = Object.values(r.wins).flat(), here = r.wins[game] ?? [];
      if (all.includes(ref) || here.length >= WINS_A_GAME || all.length >= WINS_A_DAY) return { n: r.n, got: 0 };
      await c.query('UPDATE coins SET wins=$2 WHERE user_id=$1', [me(req), JSON.stringify({ ...r.wins, [game]: [...here, ref] })]);
      await add(c, me(req), WIN);
      return { n: r.n + WIN, got: WIN };
    });
  });
}

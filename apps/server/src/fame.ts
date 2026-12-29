// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { settledAccount } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { pool, tx } from './db.js';
import { requireDevice } from './auth.js';
import { chestFor, forgetHalls, takeBackHalls } from './coins.js';
import { activeRole, logAction, staff } from './mod.js';
import { reservedUsername } from './official.js';

/**
 * Halls of fame: one table of the best results per game, across everyone who chose to be in it.
 *
 * Nobody is in a hall unless they joined, and joining is a choice made in the app with a name picked for this
 * purpose (it need not be the profile's name). Until then the app sends no result and the server holds none.
 * Leaving erases the name and every result. What is kept: the hall name, and per game the best number. Results
 * are what the player's own app reports; the server only refuses numbers the game cannot produce.
 *
 * The lists carry hall names and numbers only: no account id, no @username, no photo, and not when a result
 * was made (that would tell everyone when a person was in the app). Staff get the ids as
 * well, so that a name that breaks the rules can be taken out.
 */

/** 'score' and 'wins': the higher number is better. 'time': seconds, the lower the better. */
/**
 * `runs`: every finished game that stands among the first ten of its table gets a row of its own, so one player
 * can hold several (table fame_runs). Without it there is one row per player: a number that adds up (games won,
 * levels solved), kept in fame_scores.
 */
interface Spec { mode: 'score' | 'time' | 'wins'; opts: string[]; max: number; runs?: boolean }
const SCORE = 100_000_000;
export const FAME_GAMES: Record<string, Spec> = {
  chess: { mode: 'wins', opts: [''], max: 0 },
  checkers: { mode: 'wins', opts: [''], max: 0 },
  reversi: { mode: 'wins', opts: [''], max: 0 },
  doubles: { mode: 'score', opts: ['4', '5'], max: SCORE, runs: true },
  mines: { mode: 'time', opts: ['small', 'medium', 'large'], max: 5999, runs: true },
  bricks: { mode: 'score', opts: [''], max: SCORE, runs: true },
  sudoku: { mode: 'time', opts: ['easy', 'medium', 'hard'], max: 359_999, runs: true },
  maze: { mode: 'score', opts: [''], max: SCORE, runs: true },
  blocks: { mode: 'score', opts: [''], max: SCORE, runs: true },
  claim: { mode: 'score', opts: [''], max: SCORE, runs: true },
  skyguard: { mode: 'score', opts: [''], max: SCORE, runs: true },
  fives: { mode: 'score', opts: [''], max: SCORE, runs: true },
  solitaire: { mode: 'time', opts: ['1', '3'], max: 359_999, runs: true },
  python: { mode: 'score', opts: [''], max: 100_000, runs: true },
  rooftops: { mode: 'score', opts: [''], max: 100_000, runs: true },
  cellars: { mode: 'score', opts: [''], max: 100_000, runs: true },
  // Crates counts the levels solved.
  crates: { mode: 'score', opts: [''], max: 500 },
  // Penguins counts the penguins brought home in all levels together (lib/games/penguins.ts, ALL).
  penguins: { mode: 'score', opts: [''], max: 110 },
  // Fashion: the points of a show with three themes (lib/games/fashion.ts, SHOW_MAX).
  fashion: { mode: 'score', opts: [''], max: 345, runs: true },
  // Salvo: the harm done, and more for a win (lib/games/salvo.ts, SCORE_MAX).
  salvo: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 1100, runs: true },
  // Buggies: points for the race time and the place (lib/games/buggies.ts, SCORE_MAX).
  buggies: { mode: 'score', opts: ['meadow', 'orchard', 'pond'], max: 2400, runs: true },
  // Rotors: targets, guards, and what is left of time and armour (lib/games/rotors.ts, SCORE_MAX).
  rotors: { mode: 'score', opts: [''], max: 100_000, runs: true },
  pit: { mode: 'score', opts: [''], max: SCORE, runs: true },
  // Ahoy: a win and how fast it came, ships sunk and harbours taken (lib/games/ahoy.ts, SCORE_MAX).
  ahoy: { mode: 'score', opts: [''], max: 4900, runs: true },
  // Coconuts: every coconut caught is a point, with three or four palms (lib/games/coconuts.ts, SCORE_MAX).
  coconuts: { mode: 'score', opts: ['3', '4'], max: 100_000, runs: true },
  homeguard: { mode: 'score', opts: [''], max: 500_000, runs: true },
  // Hanoi: the seconds a tower of 4 to 8 discs took (lib/games/hanoi.ts, MAX_SECS).
  hanoi: { mode: 'time', opts: ['4', '5', '6', '7', '8'], max: 5999, runs: true },
  // Bomber: rounds won, miners knocked out, crates broken (lib/games/bomber.ts, SCORE_MAX).
  bomber: { mode: 'score', opts: [''], max: 500_000, runs: true },
  // Volley: a win, how clear and how fast it was (lib/games/volley.ts, SCORE_MAX).
  volley: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 1400, runs: true },
  // Kingdoms: points for a won land, the fewer days the more (lib/games/kingdoms.ts, SCORE_MAX).
  kingdoms: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 2000, runs: true },
  // Empires: points for a won land, the sooner the more (lib/games/empires.ts, SCORE_MAX).
  empires: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 3600, runs: true },
  // Preferans: whists won in a match against the computer, by the size of the pool (lib/games/preferans.ts).
  preferans: { mode: 'score', opts: ['6', '10', '20'], max: 5000, runs: true },
  // Trains: the seconds until the last heart is gone (lib/games/trains.ts, SCORE_MAX).
  trains: { mode: 'score', opts: ['easy', 'medium', 'hard'], max: 100_000, runs: true },
  // Builder: nights, goals, crystals and monsters until somebody is knocked out (lib/games/builder.ts, SCORE_MAX).
  builder: { mode: 'score', opts: [''], max: 1_000_000, runs: true },
};
const TOP = 50;
/** A hall of single games shows this many rows, and a game enters only when it stands among them. */
const RUNS_TOP = 10;
/** Rows kept beyond the ones shown, so that the table stays full when somebody leaves; and games one account may enter in a day. */
const RUNS_KEPT = 30, RUNS_PER_DAY = 300;
/** Wins one account may report in a day (a win is one finished game against another person). */
const WINS_PER_DAY = 40;

/** Whose rows a table shows. */
const SHOWN = `u.fame_name IS NOT NULL AND NOT u.fame_removed AND NOT COALESCE(u.suspended_until > now(), false)`;

const NAME = z.string()
  .transform((x) => x.normalize('NFKC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202f\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2).max(24).regex(/^[^@<>]+$/, 'no @, < or >'));
const Where = z.object({ game: z.string().max(16), opt: z.string().max(8).default('') });
function spec(game: string, opt: string): Spec | undefined {
  const s = Object.hasOwn(FAME_GAMES, game) ? FAME_GAMES[game] : undefined;
  return s && s.opts.includes(opt) ? s : undefined;
}

/**
 * The public web page of the halls (/games/fame/ on the site) reads this with no account. It is every table at
 * once: per table the first PUBLIC_TOP rows of the people who agreed to be on the web, each a name and a number
 * and nothing else. One answer for everybody, built at most once in PUBLIC_MS, so a crowd of readers costs the
 * database nothing; a person who leaves or hides is off the server's answer at once (it is thrown away then), and off every browser's copy within half a minute.
 */
const PUBLIC_TOP = 10, PUBLIC_MS = 30_000;
let publicAt = 0, publicBody = '', publicBusy: Promise<string> | null = null, publicEdit = 0;
/** Somebody joined, left, hid or was removed: the kept answer goes, and one being built now is not kept either. */
const publicChanged = () => { publicEdit++; publicAt = 0; };
async function publicTables(): Promise<string> {
  if (publicBody && Date.now() - publicAt < PUBLIC_MS) return publicBody;
  publicBusy ??= (async () => {
   for (;;) {
    const started = Date.now(), edit = publicEdit;
    const tables: Record<string, { name: string; v: number }[]> = {};
    for (const [game, sp] of Object.entries(FAME_GAMES)) for (const opt of sp.opts) tables[`${game}/${opt}`] = [];
    for (const [table, tie] of [['fame_runs', 'f.id'], ['fame_scores', 'f.user_id']] as const) {
      const games = Object.entries(FAME_GAMES).filter(([, sp]) => !!sp.runs === (table === 'fame_runs'));
      const { rows } = await pool.query(
        `SELECT game, opt, name, v FROM (
           SELECT f.game, f.opt, u.fame_name AS name, f.v, g.time,
                  row_number() OVER (PARTITION BY f.game, f.opt ORDER BY CASE WHEN g.time THEN f.v ELSE -f.v END, f.at, ${tie}) AS n
             FROM ${table} f JOIN users u ON u.id = f.user_id
             JOIN unnest($1::text[], $2::boolean[]) AS g(game, time) ON g.game = f.game
            WHERE ${SHOWN} AND u.fame_public) t
          WHERE n <= ${PUBLIC_TOP} ORDER BY game, opt, n`,
        [games.map(([k]) => k), games.map(([, sp]) => sp.mode === 'time')]);
      for (const r of rows) tables[`${r.game}/${r.opt}`]?.push({ name: r.name, v: Number(r.v) });
    }
    const body = JSON.stringify({ tables });
    // Changed while it was read: these rows may still hold the person who just left. Read again.
    if (edit !== publicEdit) continue;
    publicBody = body; publicAt = started;
    return body;
   }
  })().finally(() => { publicBusy = null; });
  return publicBusy;
}

/** One table at a time, so that two results that arrive together are ranked one after the other. Always the first lock. */
const lockTable = (c: PoolClient, game: string, opt: string) => c.query('SELECT pg_advisory_xact_lock(740119, hashtext($1))', [`${game}/${opt}`]);
/** Where this account's row stands in a table with one row per player. */
async function scorePlace(c: PoolClient, sp: Spec, user: string, game: string, opt: string): Promise<number> {
  return (await c.query(
    `SELECT 1 + count(*)::int AS place FROM fame_scores g JOIN users u ON u.id = g.user_id, fame_scores f
      WHERE f.user_id=$1 AND f.game=$2 AND f.opt=$3 AND g.game=f.game AND g.opt=f.opt AND g.user_id<>f.user_id AND ${SHOWN}
        AND (g.v ${sp.mode === 'time' ? '<' : '>'} f.v OR (g.v = f.v AND g.at < f.at))`, [user, game, opt])).rows[0].place;
}

/** The best place this account has now in every table where it stands among the first ten (for coins.ts). */
export async function placesOf(c: PoolClient, user: string): Promise<{ game: string; opt: string; place: number }[]> {
  const out: { game: string; opt: string; place: number }[] = [];
  for (const [table, tie] of [['fame_runs', 'f.id'], ['fame_scores', 'f.user_id']] as const) {
    const games = Object.entries(FAME_GAMES).filter(([, sp]) => !!sp.runs === (table === 'fame_runs'));
    out.push(...(await c.query(
      `SELECT game, opt, min(n)::int AS place FROM (
         SELECT f.user_id, f.game, f.opt, row_number() OVER (PARTITION BY f.game, f.opt ORDER BY CASE WHEN g.time THEN f.v ELSE -f.v END, f.at, ${tie}) AS n
           FROM ${table} f JOIN users u ON u.id = f.user_id JOIN unnest($1::text[], $2::boolean[]) AS g(game, time) ON g.game = f.game WHERE ${SHOWN}) t
        WHERE user_id=$3 AND n <= 10 GROUP BY game, opt`, [games.map(([k]) => k), games.map(([, sp]) => sp.mode === 'time'), user])).rows);
  }
  return out;
}

export function fameRoutes(app: FastifyInstance) {
  // Every hall, for the public web page. No account, no parameters.
  app.get('/fame/public', async (_req, reply) => reply.header('content-type', 'application/json; charset=utf-8').header('cache-control', `public, max-age=${PUBLIC_MS / 1000}`).send(await publicTables()));

  // Am I in the halls, and under which name.
  app.get('/fame/me', { preHandler: requireDevice }, async (req) => {
    const r = (await pool.query('SELECT fame_name, fame_removed, fame_public FROM users WHERE id=$1', [req.session!.userId])).rows[0];
    return { name: r?.fame_name ?? null, removed: !!r?.fame_removed, web: !!r?.fame_name && !!r?.fame_public };
  });

  // Join, or change the name. `web` (an app that told the person that the tables are on the public web page) also
  // puts the rows there; without it that choice stays as it was, and it is off for a new name.
  app.post('/fame/me', { preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const { name, web } = z.object({ name: NAME, web: z.boolean().optional() }).parse(req.body);
    const s = req.session!;
    if (!s.official && reservedUsername(name)) return reply.code(400).send({ error: 'This name is reserved. Please choose another.' });
    const me = (await pool.query('SELECT fame_removed FROM users WHERE id=$1', [s.userId])).rows[0];
    if (me?.fame_removed) return reply.code(403).send({ error: 'A moderator took this account out of the halls of fame.' });
    // One name, one person (ignoring case), so nobody can pass for somebody else in a table.
    // Nor may anybody sit in a table under another account's @username.
    const taken = await pool.query('SELECT 1 FROM users WHERE (lower(fame_name)=lower($1) OR lower(username)=lower($1)) AND id<>$2', [name, s.userId]);
    if (taken.rowCount) return reply.code(409).send({ error: 'Somebody else is in the hall under this name. Please choose another.' });
    try {
      await pool.query('UPDATE users SET fame_name=$2, fame_public = COALESCE($3, fame_public) WHERE id=$1', [s.userId, name, web ?? null]);
    } catch (e: any) {
      if (e?.code === '23505') return reply.code(409).send({ error: 'Somebody else is in the hall under this name. Please choose another.' });
      throw e;
    }
    publicChanged();
    return { name, web: !!(await pool.query('SELECT fame_public FROM users WHERE id=$1', [s.userId])).rows[0]?.fame_public };
  });

  // Show my rows on the public web page, or take them off it.
  app.post('/fame/web', { preHandler: [requireDevice, settledAccount] }, async (req, reply) => {
    const { on } = z.object({ on: z.boolean() }).parse(req.body);
    const r = await pool.query('UPDATE users SET fame_public=$2 WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed', [req.session!.userId, on]);
    if (!r.rowCount) return reply.code(409).send({ error: 'not in the hall of fame', code: 'not_joined' });
    publicChanged();
    return { web: on };
  });

  // Leave: the name and every result go.
  app.delete('/fame/me', { preHandler: requireDevice }, async (req) => {
    const me = req.session!.userId;
    await tx(async (c) => {
      await c.query('UPDATE users SET fame_name=NULL, fame_public=false WHERE id=$1', [me]);
      await c.query('DELETE FROM fame_scores WHERE user_id=$1', [me]);
      await c.query('DELETE FROM fame_runs WHERE user_id=$1', [me]);
      await c.query('DELETE FROM fame_wins WHERE user_id=$1', [me]);
      await forgetHalls(c, me);
    });
    publicChanged();
    return { name: null };
  });

  // My best result in a one-player game. Kept only when it beats what is there.
  app.post('/fame/score', { preHandler: requireDevice }, async (req, reply) => {
    const { game, opt, v } = Where.extend({ v: z.number().int() }).parse(req.body);
    const sp = spec(game, opt);
    if (!sp || sp.mode === 'wins' || v < 1 || v > sp.max) return reply.code(400).send({ error: 'not a result of this game' });
    // A hall of single games takes finished games (/fame/run), not a best so far. An app from before that still
    // sends its best here while a game runs; taking that would fill the table with one game's steps.
    if (sp.runs) return { ok: true, kept: false };
    const me = req.session!.userId;
    return tx(async (c) => {
      await lockTable(c, game, opt);
      // Held until the end, so that nobody leaves the halls between the result and what it pays.
      if (!(await c.query('SELECT 1 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed FOR SHARE', [me])).rowCount) { reply.code(409); return { error: 'not in the hall of fame', code: 'not_joined' }; }
      const r = await c.query(
        `INSERT INTO fame_scores (user_id, game, opt, v)
         SELECT id, $2, $3, $4 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed
         ON CONFLICT (user_id, game, opt) DO UPDATE SET v=EXCLUDED.v, at=now()
           WHERE ${sp.mode === 'time' ? 'EXCLUDED.v < fame_scores.v' : 'EXCLUDED.v > fame_scores.v'}`,
        [me, game, opt, v]);
      const coins = r.rowCount ? await chestFor(c, me, game, opt, await scorePlace(c, sp, me, game, opt), req.session!.official) : 0;
      return { ok: true, kept: !!r.rowCount, coins };
    });
  });

  // A finished game. It gets a row if it stands among the first RUNS_TOP of its table; the answer says so and
  // gives the place. `ref` is a random mark of this one game from the app, so that sending it twice counts once.
  app.post('/fame/run', { preHandler: requireDevice }, async (req, reply) => {
    const { game, opt, v, ref } = Where.extend({ v: z.number().int(), ref: z.string().regex(/^[0-9a-f]{16,32}$/) }).parse(req.body);
    const sp = spec(game, opt);
    if (!sp || !sp.runs || v < 1 || v > sp.max) return reply.code(400).send({ error: 'not a result of this game' });
    const me = req.session!.userId;
    const cmp = sp.mode === 'time' ? '<' : '>', order = sp.mode === 'time' ? 'ASC' : 'DESC';
    return tx(async (c) => {
      await lockTable(c, game, opt);
      const u = (await c.query('SELECT 1 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed FOR SHARE', [me])).rowCount;
      if (!u) { reply.code(409); return { error: 'not in the hall of fame', code: 'not_joined' }; }
      const had = (await c.query('SELECT id FROM fame_runs WHERE user_id=$1 AND ref=$2', [me, ref])).rows[0];
      const place = async (id: string) => (await c.query(
        `SELECT 1 + count(*)::int AS place FROM fame_runs g JOIN users u ON u.id = g.user_id, fame_runs f
          WHERE f.id=$1 AND g.game=f.game AND g.opt=f.opt AND ${SHOWN} AND (g.v ${cmp} f.v OR (g.v = f.v AND (g.at, g.id) < (f.at, f.id)))`, [id])).rows[0].place as number;
      if (had) return { ok: true, kept: true, place: await place(had.id) };
      const today = (await c.query(`SELECT count(*)::int AS n FROM fame_runs WHERE user_id=$1 AND at > now() - interval '1 day'`, [me])).rows[0].n;
      if (today >= RUNS_PER_DAY) { reply.code(429); return { error: 'Enough games for one day.' }; }
      // Where would it stand? Equal results stand behind the earlier ones.
      const ahead = (await c.query(
        `SELECT count(*)::int AS n FROM fame_runs g JOIN users u ON u.id = g.user_id WHERE g.game=$1 AND g.opt=$2 AND ${SHOWN} AND g.v ${cmp}= $3`, [game, opt, v])).rows[0].n;
      if (ahead >= RUNS_TOP) return { ok: true, kept: false };
      const id = (await c.query('INSERT INTO fame_runs (user_id, game, opt, v, ref) VALUES ($1,$2,$3,$4,$5) RETURNING id', [me, game, opt, v, ref])).rows[0].id;
      // What fell far out of the table goes.
      await c.query(
        `DELETE FROM fame_runs WHERE id IN (SELECT id FROM fame_runs WHERE game=$1 AND opt=$2 ORDER BY v ${order}, at, id OFFSET ${RUNS_KEPT})`, [game, opt]);
      return { ok: true, kept: true, place: ahead + 1, coins: await chestFor(c, me, game, opt, ahead + 1, req.session!.official) };
    });
  });

  // A game for two that I won. `ref` names the game (a hash made by the app) so that each one counts once,
  // whichever of my devices reports it.
  app.post('/fame/win', { preHandler: requireDevice }, async (req, reply) => {
    const { game, ref } = z.object({ game: z.string().max(16), ref: z.string().regex(/^[0-9a-f]{32}$/) }).parse(req.body);
    const sp = spec(game, '');
    if (!sp || sp.mode !== 'wins') return reply.code(400).send({ error: 'not a game for two' });
    const me = req.session!.userId;
    return tx(async (c) => {
      await lockTable(c, game, '');
      const u = (await c.query('SELECT 1 FROM users WHERE id=$1 AND fame_name IS NOT NULL AND NOT fame_removed FOR UPDATE', [me])).rowCount;
      if (!u) { reply.code(409); return { error: 'not in the hall of fame', code: 'not_joined' }; }
      const today = (await c.query(`SELECT count(*)::int AS n FROM fame_wins WHERE user_id=$1 AND at > now() - interval '1 day'`, [me])).rows[0].n;
      if (today >= WINS_PER_DAY) { reply.code(429); return { error: 'Enough wins for one day. The rest count tomorrow.' }; }
      const ins = await c.query('INSERT INTO fame_wins (user_id, game, ref) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [me, game, Buffer.from(ref, 'hex')]);
      if (ins.rowCount) await c.query(
        `INSERT INTO fame_scores (user_id, game, opt, v) VALUES ($1,$2,'',1)
         ON CONFLICT (user_id, game, opt) DO UPDATE SET v=fame_scores.v+1, at=now()`, [me, game]);
      const coins = ins.rowCount ? await chestFor(c, me, game, '', await scorePlace(c, sp, me, game, ''), req.session!.official) : 0;
      return { ok: true, kept: !!ins.rowCount, coins };
    });
  });

  // One hall: the best TOP, and where I stand.
  app.get('/fame/top', { preHandler: requireDevice }, async (req, reply) => {
    const { game, opt } = Where.parse(req.query);
    const sp = spec(game, opt);
    if (!sp) return reply.code(400).send({ error: 'no such game' });
    const me = req.session!.userId;
    const staff = (await activeRole(me)) !== 'user';
    const order = sp.mode === 'time' ? 'ASC' : 'DESC';
    if (sp.runs) {
      // Single games: the first RUNS_TOP rows; a player can have several. `mine` is my best row, if it is among them.
      const { rows } = await pool.query(
        `SELECT u.fame_name AS name, f.v, f.user_id = $3 AS me${staff ? ', f.user_id AS id' : ''}
           FROM fame_runs f JOIN users u ON u.id = f.user_id
          WHERE f.game=$1 AND f.opt=$2 AND ${SHOWN}
          ORDER BY f.v ${order}, f.at, f.id LIMIT ${RUNS_TOP}`, [game, opt, me]);
      const at = rows.findIndex((r) => r.me);
      return { rows, mine: at < 0 ? null : { v: rows[at].v, place: at + 1 }, total: rows.length, staff, runs: true };
    }
    const shown = `u.fame_name IS NOT NULL AND NOT u.fame_removed AND NOT COALESCE(u.suspended_until > now(), false)`;
    const { rows } = await pool.query(
      `SELECT u.fame_name AS name, f.v, f.user_id = $3 AS me${staff ? ', f.user_id AS id' : ''}
         FROM fame_scores f JOIN users u ON u.id = f.user_id
        WHERE f.game=$1 AND f.opt=$2 AND ${shown}
        ORDER BY f.v ${order}, f.at, f.user_id LIMIT ${TOP}`, [game, opt, me]);
    const mine = (await pool.query(
      `SELECT f.v, (SELECT count(*)::int FROM fame_scores g JOIN users u ON u.id = g.user_id
                     WHERE g.game=f.game AND g.opt=f.opt AND ${shown} AND (g.v ${sp.mode === 'time' ? '<' : '>'} f.v OR (g.v = f.v AND g.at < f.at))) + 1 AS place
         FROM fame_scores f WHERE f.user_id=$3 AND f.game=$1 AND f.opt=$2`, [game, opt, me])).rows[0];
    const total = (await pool.query(`SELECT count(*)::int AS n FROM fame_scores f JOIN users u ON u.id = f.user_id WHERE f.game=$1 AND f.opt=$2 AND ${shown}`, [game, opt])).rows[0].n;
    return { rows, mine: mine ? { v: mine.v, place: mine.place } : null, total, staff };
  });

  // Staff: take a person out of the halls (a name that breaks the rules, results that cannot be). Their name and
  // results go and they cannot join again. Written to the staff log.
  // Like every staff action it needs the passkey, used in the last few minutes.
  app.post('/fame/remove', { preHandler: [requireDevice, staff('moderator')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.body);
    const me = req.session!.userId;
    await tx(async (c) => {
      const r = await c.query('UPDATE users SET fame_name=NULL, fame_public=false, fame_removed=true WHERE id=$1 AND fame_name IS NOT NULL RETURNING id', [id]);
      if (!r.rowCount) return;
      await c.query('DELETE FROM fame_scores WHERE user_id=$1', [id]);
      await c.query('DELETE FROM fame_runs WHERE user_id=$1', [id]);
      await c.query('DELETE FROM fame_wins WHERE user_id=$1', [id]);
      const coins = await takeBackHalls(c, id);
      await logAction(c, me, 'fame-remove', id, coins ? `${coins} coins taken back` : '');
    });
    publicChanged();
    return { ok: true };
  });
}

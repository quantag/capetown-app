// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { pool } from './db.js';
import { isOnline, notify } from './hub.js';
import { notOfficial } from './official.js';
import { SHOWS_SQL } from './profiles.js';
import { locked, tableAll, tableDrop, tableGet, tablePut } from './shared.js';

/**
 * Finding somebody to play with. A person who pressed "Look for a player" in a game sits in that game's waiting
 * room; everybody who opens the game sees who sits there and can pick one of them.
 *
 * Nobody is here unless they pressed that button, on a device that is connected right now. The app says again
 * every few seconds that it is still looking; a seat that falls silent is gone after SEAT_MS. Nothing is written to
 * the database or the log: the rooms live in the shared store (shared.ts), the same for every API node, and are
 * empty after that store restarts; the apps then take their seats again by themselves.
 *
 * What others see of a seat: the name, the photo if the profile is public and shows it to everyone, the game, and
 * since when. Not the account's id: that would let anybody collect the ids of everyone who ever waited, and an id is
 * enough to write to somebody. The two ids are told only to the two people, once one has picked the other. `tag`
 * lets an app that already knows somebody's id (a person I blocked) recognise the seat, and nobody else.
 *
 * The server only introduces the two. The chat and the game in it are made by the app of the one who waited, end-to-
 * end encrypted as always; its device looks first whether the other one is blocked there, and may refuse.
 */
const GAMES: Record<string, string[]> = {
  chess: [''], checkers: [''], reversi: [''], salvo: [''], ahoy: [''], bomber: [''], volley: [''], buggies: ['meadow', 'orchard', 'pond'],
};
const SEAT_MS = 75_000;
/** The one who waited must have answered by then, or the seat is given up. */
const ANSWER_MS = 45_000;
const SHOWN = 50;

interface Seat {
  id: string; game: string; opt: string;
  user: string; device: string; name: string; picture: string;
  since: number; beat: number;
  by?: { user: string; device: string; at: number };
  /** People this seat has said no to: they do not see it any more. */
  refused: string[];
}
/**
 * One seat per account, kept under the account's id. Everything that changes a seat happens one at a time for all
 * rooms and all nodes (`inRoom`): the rooms are small and a step takes a millisecond or two, and so two people can
 * never get the same seat. Reading who waits does not wait for anybody.
 */
const ROOM = 'seats', IDLE_MS = 10 * 60_000;
const inRoom = <T>(fn: () => Promise<T>) => locked('seek', fn);
const seatOf = (user: string) => tableGet<Seat>(ROOM, user);
const put = (s: Seat) => tablePut(ROOM, s.user, s, IDLE_MS);
const remove = (user: string) => tableDrop(ROOM, user);
const stale = (s: Seat, now: number) => (s.by ? now - s.by.at > ANSWER_MS : now - s.beat > SEAT_MS);

/** Lets go of the seats that fell silent. Every node does this now and then; under the lock, so each seat goes once. */
async function tidy(now = Date.now()): Promise<void> {
  for (const [d, o] of online) if (now - o.at > 60_000) online.delete(d);
  if (!(await tableAll<Seat>(ROOM)).some((s) => stale(s, now))) return;
  await inRoom(async () => {
    for (const s of await tableAll<Seat>(ROOM)) {
      if (!stale(s, now)) continue;
      await remove(s.user);
      if (s.by) notify(s.by.device, { t: 'seek-no', seat: s.id });
    }
  });
}
setInterval(() => { tidy().catch(() => {}); }, 10_000).unref();

/** For the browser tests only (DEV_LOGIN): an empty room. */
export function resetSeats(): Promise<void> { return tableDrop(ROOM); }

/** Has `b` just picked `a`, who still waits for the game to start? Then the two may have a new chat (POST /conversations). */
export const justMet = async (a: string, b: string): Promise<boolean> => {
  const s = await seatOf(a);
  return !!s?.by && s.by.user === b && !stale(s, Date.now());
};

/** Whether a device is connected, asked at most every ONLINE_MS for each: everybody who looks at a room asks this. */
const ONLINE_MS = 2000;
const online = new Map<string, { at: number; v: Promise<boolean> }>();
function connected(device: string): Promise<boolean> {
  const now = Date.now(), had = online.get(device);
  if (had && now - had.at < ONLINE_MS) return had.v;
  const v = isOnline(device).catch(() => false);
  online.set(device, { at: now, v });
  return v;
}

const Where = z.object({ game: z.string().max(16), opt: z.string().max(16).default('') })
  .refine((w) => Object.hasOwn(GAMES, w.game) && GAMES[w.game].includes(w.opt), 'unknown game');
const Id = z.object({ id: z.string().uuid() });

export function seekRoutes(app: FastifyInstance) {
  const pre = { preHandler: [requireDevice, notOfficial] };

  /** Takes a seat, or says that I am still in it. `by`: somebody picked me (also sent as an event, which can get lost). */
  app.post('/seek', pre, async (req) => {
    const { game, opt } = Where.parse(req.body);
    // The seat this device believes it has. Without it the person has just pressed the button.
    const { seat: known } = z.object({ seat: z.string().uuid().optional() }).parse(req.body);
    const { userId, deviceId } = req.session!;
    /** What my seat says to this device, or nothing if a new seat is to be made. */
    const answer = async (): Promise<{ id: string | null; by?: string } | null> => {
      const now = Date.now();
      let had = await seatOf(userId);
      if (had && stale(had, now)) had = null;
      if (had && (had.by || (had.device === deviceId && had.game === game && had.opt === opt))) {
        await put({ ...had, beat: now });
        return had.device === deviceId ? { id: had.id, by: had.by?.user } : { id: null };
      }
      // Another device of mine sat down after this one: it keeps the seat, and this one stops asking.
      if (had && known && had.device !== deviceId) return { id: null };
      return null;
    };
    const first = await inRoom(answer);
    if (first) return first;
    const { rows } = await pool.query(
      // A name or photo the owner took off their page (profiles.ts) is not shown to the strangers in this room either.
      // A private profile is named here: the window says who will see the name before its owner sits down.
      `SELECT CASE WHEN NOT ${SHOWS_SQL('name')} THEN COALESCE('@' || u.username, 'GateCape user')
                   WHEN u.name = u.email OR u.name LIKE '%@%' THEN 'GateCape user' ELSE u.name END AS name,
              CASE WHEN NOT u.public OR NOT ${SHOWS_SQL('photo')} OR coalesce(u.privacy->>'photo','everyone')<>'everyone' THEN ''
                   ELSE COALESCE(u.public_avatar, CASE WHEN u.custom_avatar THEN '' ELSE u.picture END) END AS picture
         FROM users u WHERE u.id=$1`, [userId]);
    return inRoom(async () => {
      // Somebody may have picked the old seat while the name was read, or another request of mine made the seat.
      const again = await answer();
      if (again) return again;
      const now = Date.now();
      const seat: Seat = { id: randomUUID(), game, opt, user: userId, device: deviceId!, name: rows[0]?.name ?? 'GateCape user', picture: rows[0]?.picture ?? '', since: now, beat: now, refused: [] };
      await put(seat);
      return { id: seat.id };
    });
  });

  /**
   * I stop looking. After somebody picked me: `ok` says the game is on its way to them; without it I say no, they are
   * told that it did not work out, and the seat is free again for the others.
   */
  app.post('/seek/done', pre, async (req) => {
    const { id, ok } = z.object({ id: z.string().uuid(), ok: z.boolean().default(false) }).parse(req.body);
    return inRoom(async () => {
      const s = await seatOf(req.session!.userId);
      if (!s || s.id !== id || s.device !== req.session!.deviceId) return { ok: true };
      if (s.by && !ok) {
        notify(s.by.device, { t: 'seek-no', seat: s.id });
        await put({ ...s, refused: [...s.refused, s.by.user].slice(-200), by: undefined, beat: Date.now() });
      } else await remove(s.user);
      return { ok: true };
    });
  });

  /** With a game: who waits there. Without: how many wait in each game. */
  app.get('/seek', pre, async (req) => {
    const { game } = z.object({ game: z.string().max(16).optional() }).parse(req.query);
    const me = req.session!.userId;
    const now = Date.now();
    const open: Seat[] = [];
    for (const s of await tableAll<Seat>(ROOM)) {
      if (s.user === me || s.by || stale(s, now) || s.refused.includes(me) || (game !== undefined && s.game !== game)) continue;
      if (await connected(s.device)) open.push(s);
    }
    if (game === undefined) {
      const counts: Record<string, number> = {};
      for (const s of open) counts[s.game] = (counts[s.game] ?? 0) + 1;
      return { counts };
    }
    return {
      seats: open.sort((a, b) => a.since - b.since).slice(0, SHOWN).map((s) => ({
        id: s.id, opt: s.opt, name: s.name, picture: s.picture, waited: Math.max(0, Math.round((now - s.since) / 1000)),
        tag: createHash('sha256').update(`${s.id}:${s.user}`).digest('base64url'),
      })),
    };
  });

  /** I want to play with the person in this seat. Only one can have a seat, and whoever picks gives up their own. */
  app.post('/seek/:id/take', pre, async (req, reply) => {
    const { id } = Id.parse(req.params);
    const { userId, deviceId } = req.session!;
    const gone = () => reply.code(409).send({ error: 'They are not waiting any more. Choose somebody else.' });
    const find = async () => (await tableAll<Seat>(ROOM)).filter((x) => !stale(x, Date.now()));
    // Asked before the lock, so that nobody waits for an answer about a connection while holding it.
    const wanted = (await find()).find((x) => x.id === id);
    if (!wanted || wanted.user === userId || wanted.by || wanted.refused.includes(userId)) return gone();
    const there = await isOnline(wanted.device);
    return inRoom(async () => {
      const all = await find();
      const s = all.find((x) => x.id === id);
      if (!s || s.user === userId || s.by || s.refused.includes(userId)) return gone();
      if (!there) { await remove(s.user); return gone(); }
      const mine = all.find((x) => x.user === userId);
      if (mine?.by) return reply.code(409).send({ error: 'Somebody has just picked you. Your game is starting.' });
      // One at a time: a seat I picked before and that has not answered yet is let go.
      if (all.some((x) => x.by?.user === userId)) return reply.code(409).send({ error: 'Your last choice has not answered yet. Wait a moment.' });
      if (mine) await remove(userId);
      await put({ ...s, by: { user: userId, device: deviceId!, at: Date.now() } });
      notify(s.device, { t: 'seek-picked', seat: s.id, by: userId });
      return { user: s.user, name: s.name };
    });
  });
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { rooms } from './calls.js';
import { config } from './config.js';
import { pool } from './db.js';
import { locked, tableAll, tableDrop, tablePut } from './shared.js';

/**
 * The city of apps, where signed-in people see each other walk (the web app's ui/City.tsx and lib/city/meet.ts).
 * What this server does for it is hand out passes to rooms of the call server; the places people stand at travel
 * through that room as small data packets and never reach this API or the database.
 *
 * The rules, agreed with the audit:
 * - A pass is for one city room and nothing else: data only, no microphone, no camera, no change of one's own name
 *   or details. City rooms are named "city.<n>"; a call's room begins with its chat's id, so neither kind of pass
 *   opens the other kind of room. It is short-lived like a call's pass.
 * - Who somebody is: the pass carries a random id made for this one pass, so a figure cannot be followed from visit
 *   to visit, and no account id reaches other people. The name in the pass, signed here, is "@username" for a
 *   profile that is public and listed in Browse, and empty for everybody else. A suspended account gets no pass
 *   (requireDevice).
 * - Two people of whom one blocked the other are never put into the same room. The server does not hold block
 *   lists; it knows the direct chats somebody keeps quiet (quiet_chats: today exactly the chats with a blocked
 *   person) and reads the pairs from them.
 * - "Walk unseen": a pass that cannot send, hidden from the others in the room.
 * - A seat lasts a few minutes and the app renews it while the city is open. Whoever is in a room without a seat is
 *   put out of it when the next person is seated there, so nobody stays behind unseen by this list.
 * - One figure per account: a new pass ends the account's earlier seat.
 */
export interface Seat { id: string; u: string; room: number; until: number }

export const ROOM_MAX = Number(process.env.CITY_ROOM_MAX ?? 60), ROOMS = 40, SEAT_MS = 5 * 60_000;
const TABLE = 'city', roomName = (n: number) => `city.${n}`, identity = (id: string) => `city-${id}`;

/** The first room with a free place in which nobody sits whom this person must not meet; 0 when there is none. */
export function roomFor(seats: Seat[], avoid: Set<string>, max = ROOM_MAX, rooms = ROOMS): number {
  for (let n = 1; n <= rooms; n++) {
    const here = seats.filter((s) => s.room === n);
    if (here.length < max && !here.some((s) => avoid.has(s.u))) return n;
  }
  return 0;
}

/** The people this account must not meet: whoever it blocked, and whoever blocked it (see above). */
async function apart(user: string): Promise<Set<string>> {
  const { rows } = await pool.query(
    `SELECT cd.user_id AS u FROM quiet_chats q JOIN conversations c ON c.id = q.conversation_id AND c.kind = 'direct'
       JOIN conversation_devices cd ON cd.conversation_id = c.id WHERE q.user_id = $1 AND cd.user_id <> $1
     UNION
     SELECT q.user_id AS u FROM quiet_chats q JOIN conversations c ON c.id = q.conversation_id AND c.kind = 'direct'
       JOIN conversation_devices cd ON cd.conversation_id = c.id WHERE cd.user_id = $1 AND q.user_id <> $1`, [user]);
  return new Set(rows.map((r) => r.u as string));
}

/** Out of the room: a seat that ended, or somebody who never had one. The call server may be away; then the pass's own end does it. */
const putOut = (room: number, who: string) => rooms().removeParticipant(roomName(room), who).catch(() => {});

/**
 * Whoever is in that room with no seat leaves it now. A pass outlives its seat by some minutes, so an app that was
 * changed could step back into a room its user was moved out of: this runs with every pass and every "stay" of the
 * room, under the city's lock (a seat is written before its pass is given, so nobody new is put out).
 */
async function sweep(room: number, live: Seat[]) {
  const seated = new Set(live.filter((s) => s.room === room).map((s) => identity(s.id)));
  try { for (const p of await rooms().listParticipants(roomName(room))) if (!seated.has(p.identity)) void putOut(room, p.identity); } catch { /* no such room yet, or no call server */ }
}

export function cityRoutes(app: FastifyInstance) {
  app.post('/city/pass', { preHandler: requireDevice }, async (req, reply) => {
    const { unseen } = z.object({ unseen: z.boolean().default(false) }).parse(req.body ?? {});
    const me = req.session!.userId;
    const who = (await pool.query(`SELECT username FROM users WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [me])).rows[0];
    const name = who ? `@${who.username}` : '';
    const avoid = await apart(me);
    const seat = await locked('city', async (): Promise<Seat | null> => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE);
      for (const s of all) if (s.until <= now || s.u === me) { await tableDrop(TABLE, s.id); if (s.u === me) void putOut(s.room, identity(s.id)); }
      const live = all.filter((s) => s.until > now && s.u !== me), room = roomFor(live, avoid);
      if (!room) return null;
      await sweep(room, live);
      const mine: Seat = { id: randomBytes(12).toString('base64url'), u: me, room, until: now + SEAT_MS };
      await tablePut(TABLE, mine.id, mine, SEAT_MS * 2);
      return mine;
    });
    if (!seat) return reply.code(503).send({ error: 'The city is full right now. Please try again in a moment.' });
    const at = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: identity(seat.id), name, ttl: config.callTokenSeconds });
    at.addGrant({ room: roomName(seat.room), roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: !unseen, canUpdateOwnMetadata: false, hidden: unseen });
    return { url: config.livekit.url, token: await at.toJwt(), seat: seat.id, name, unseen, stayMs: Math.floor(SEAT_MS / 2) };
  });

  // The city is still open on that device: the seat lasts on. `gone`: it ended meanwhile, ask for a new pass.
  app.post('/city/stay', { preHandler: requireDevice }, async (req) => {
    const { seat } = z.object({ seat: z.string().regex(/^[A-Za-z0-9_-]{16}$/) }).parse(req.body);
    const me = req.session!.userId;
    const kept = await locked('city', async () => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE), s = all.find((x) => x.id === seat && x.u === me);
      if (!s || s.until <= now) return false;
      await tablePut(TABLE, s.id, { ...s, until: now + SEAT_MS }, SEAT_MS * 2);
      await sweep(s.room, all.filter((x) => x.until > now));
      return true;
    });
    if (!kept) return { gone: true };
    return { ok: true };
  });

  app.post('/city/leave', { preHandler: requireDevice }, async (req) => {
    const { seat } = z.object({ seat: z.string().regex(/^[A-Za-z0-9_-]{16}$/) }).parse(req.body);
    const s = (await tableAll<Seat>(TABLE)).find((x) => x.id === seat && x.u === req.session!.userId);
    if (s) { await tableDrop(TABLE, s.id); void putOut(s.room, identity(s.id)); }
    return { ok: true };
  });
}

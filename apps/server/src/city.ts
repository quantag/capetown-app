// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress } from './caller.js';
import { rooms } from './calls.js';
import { config } from './config.js';
import { pool } from './db.js';
import { activeRole } from './mod.js';
import { locked, tableAll, tableDrop, tableGet, tablePut, take } from './shared.js';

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
 *
 * An administrator who can be seen sees everybody who walks (one who walks unseen sees what anybody sees):
 * - The administrator's passes carry the mark "aura", signed here, and the others draw a light around that figure.
 * - Besides their own room they get a pass to every other room somebody is in. It can be seen like the first one, and
 *   takes no place there. It has no name where somebody sits who blocked them, or whom they blocked.
 * - "Ghosts": visitors of the information site, who have no account here, tell where they walk (POST /city/ghost).
 *   What is kept is a number made up here, the six bytes of a place and the kind, for some seconds, in the shared
 *   store; no address and no account beside it, and no line in the log. Only administrators get it, and the raw id
 *   is not in their answer, because whoever has it could move that figure.
 * - The same way, marked as a shadow, comes the place of somebody who hid from the others. It is sent without the
 *   session and without the seat, so that it stands beside no account.
 */
export interface Seat {
  id: string; u: string; room: number; until: number;
  /** Walks unseen. */
  unseen?: true;
  /** An administrator's seat, given while they were one. */
  admin?: true;
  /** An administrator's pass to a further room: takes no place there. `named`: it shows their name. */
  extra?: true; named?: true;
}

export const ROOM_MAX = Number(process.env.CITY_ROOM_MAX ?? 60), ROOMS = 40, SEAT_MS = 5 * 60_000;
const TABLE = 'city', roomName = (n: number) => `city.${n}`, identity = (id: string) => `city-${id}`;

/** The first room with a free place in which nobody sits whom this person must not meet; 0 when there is none. */
export function roomFor(seats: Seat[], avoid: Set<string>, max = ROOM_MAX, rooms = ROOMS): number {
  for (let n = 1; n <= rooms; n++) {
    const here = seats.filter((s) => s.room === n);
    // A pass to a further room counts only where it shows a name: without one nobody is met there.
    if (here.filter((s) => !s.extra).length < max && !here.some((s) => avoid.has(s.u) && (!s.extra || s.named))) return n;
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

/** The rooms somebody sits in where this administrator does not, at most `EXTRA` in all. */
const EXTRA = 12;
export function roomsToJoin(seats: Seat[], me: string, most = EXTRA): number[] {
  const mine = new Set(seats.filter((s) => s.u === me).map((s) => s.room));
  const taken = [...new Set(seats.filter((s) => !s.extra && s.u !== me).map((s) => s.room))].sort((a, b) => a - b);
  return taken.filter((n) => !mine.has(n)).slice(0, Math.max(0, most - seats.filter((s) => s.u === me && s.extra).length));
}

// ---------- ghosts and shadows ----------
interface Ghost { id: string; /** Made up here, for the administrator's view. */ n: number; /** The six bytes, base64. */ p: string; shadow: boolean; until: number }
const GHOSTS = 'city-ghosts', GHOST_MS = 25_000, GHOSTS_MAX = 200, NEW_A_MINUTE = 40;
/** An id made by the page for one visit, a place of exactly six bytes, and "s" for a shadow. Null for anything else. */
export function ghostOf(body: unknown): { id: string; p: string; shadow: boolean } | null {
  const m = typeof body === 'string' ? /^([A-Za-z0-9_-]{16})\.([A-Za-z0-9+/]{8})(\.s)?$/.exec(body) : null;
  if (!m || Buffer.from(m[2], 'base64')[5] > 1) return null;
  return { id: m[1], p: m[2], shadow: !!m[3] };
}
async function keepGhost(g: NonNullable<ReturnType<typeof ghostOf>>, ip: string) {
  const now = Date.now(), had = await tableGet<Ghost>(GHOSTS, g.id);
  if (!had || had.until <= now) {
    // Somebody new: so many in a minute from one address (a school or a phone network shares one), and so many in all.
    const from = createHash('sha256').update(callerAddress(ip)).digest('base64url').slice(0, 22);
    if (!(await take(`city-ghost:${from}`, NEW_A_MINUTE, 60_000))) return;
    if ((await tableAll<Ghost>(GHOSTS)).filter((x) => x.until > now).length >= GHOSTS_MAX) return;
  }
  // Who went is taken out also while others walk on.
  if (await take('city-ghosts-sweep', 1, 10_000)) for (const x of await tableAll<Ghost>(GHOSTS)) if (x.until <= now) await tableDrop(GHOSTS, x.id);
  await tablePut(GHOSTS, g.id, { ...g, n: had && had.until > now ? had.n : randomInt(1, 2 ** 40), until: now + GHOST_MS } satisfies Ghost, GHOST_MS);
}

/** A pass to a room, for data alone. */
async function passFor(seat: Seat, name: string) {
  const at = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: identity(seat.id), name, ttl: config.callTokenSeconds, ...(seat.admin ? { metadata: 'aura' } : {}) });
  at.addGrant({ room: roomName(seat.room), roomJoin: true, canPublish: false, canSubscribe: true, canPublishData: !seat.unseen, canUpdateOwnMetadata: false, hidden: !!seat.unseen });
  return { seat: seat.id, token: await at.toJwt() };
}
const nameOf = async (me: string): Promise<string> => {
  const who = (await pool.query(`SELECT username FROM users WHERE id=$1 AND public AND username IS NOT NULL AND NOT unlisted`, [me])).rows[0];
  return who ? `@${who.username}` : '';
};
const SEAT_ID = z.object({ seat: z.string().regex(/^[A-Za-z0-9_-]{16}$/) });

export function cityRoutes(app: FastifyInstance) {
  app.post('/city/pass', { preHandler: requireDevice }, async (req, reply) => {
    const { unseen } = z.object({ unseen: z.boolean().default(false) }).parse(req.body ?? {});
    const me = req.session!.userId;
    const name = await nameOf(me), admin = !unseen && (await activeRole(me)) === 'admin';
    const avoid = await apart(me);
    const seat = await locked('city', async (): Promise<Seat | null> => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE);
      for (const s of all) if (s.until <= now || s.u === me) { await tableDrop(TABLE, s.id); if (s.u === me) void putOut(s.room, identity(s.id)); }
      const live = all.filter((s) => s.until > now && s.u !== me), room = roomFor(live, avoid);
      if (!room) return null;
      await sweep(room, live);
      const mine: Seat = { id: randomBytes(12).toString('base64url'), u: me, room, until: now + SEAT_MS, ...(unseen ? { unseen: true } : {}), ...(admin ? { admin: true } : {}) };
      await tablePut(TABLE, mine.id, mine, SEAT_MS * 2);
      return mine;
    });
    if (!seat) return reply.code(503).send({ error: 'The city is full right now. Please try again in a moment.' });
    return { url: config.livekit.url, token: (await passFor(seat, name)).token, seat: seat.id, name, unseen, ...(admin ? { admin: true } : {}), stayMs: Math.floor(SEAT_MS / 2) };
  });

  // An administrator's passes to the rooms they are not in yet.
  app.post('/city/rooms', { preHandler: requireDevice }, async (req, reply) => {
    const { seat } = SEAT_ID.parse(req.body), me = req.session!.userId;
    if ((await activeRole(me)) !== 'admin') return reply.code(403).send({ error: 'For administrators.' });
    const name = await nameOf(me), avoid = await apart(me);
    const made = await locked('city', async () => {
      const now = Date.now(), live = (await tableAll<Seat>(TABLE)).filter((s) => s.until > now), out: Seat[] = [];
      if (!live.some((s) => s.id === seat && s.u === me && s.admin)) return out;
      for (const room of roomsToJoin(live, me)) {
        const named = !!name && !live.some((s) => s.room === room && avoid.has(s.u));
        const s: Seat = { id: randomBytes(12).toString('base64url'), u: me, room, until: now + SEAT_MS, admin: true, extra: true, ...(named ? { named: true } : {}) };
        await tablePut(TABLE, s.id, s, SEAT_MS * 2); out.push(s);
      }
      return out;
    });
    return { rooms: await Promise.all(made.map((s) => passFor(s, s.named ? name : ''))) };
  });

  // Where the people are who are in no room. Every time: is this an administrator, and one who can be seen?
  app.get('/city/ghosts', { preHandler: requireDevice }, async (req, reply) => {
    const me = req.session!.userId;
    if ((await activeRole(me)) !== 'admin') return reply.code(403).send({ error: 'For administrators.' });
    reply.header('cache-control', 'no-store');
    const now = Date.now(), live = (await tableAll<Seat>(TABLE)).filter((s) => s.until > now);
    if (!live.some((s) => s.u === me && s.admin)) return { ghosts: [], unseen: 0, more: false };
    // In the order of the made-up numbers, which says nothing about who came when.
    const ghosts = (await tableAll<Ghost>(GHOSTS)).filter((g) => g.until > now).sort((a, b) => a.n - b.n).map((g) => ({ n: g.n, p: g.p, ...(g.shadow ? { shadow: true } : {}) }));
    return { ghosts, unseen: live.filter((s) => s.unseen).length, more: roomsToJoin(live, me).length > 0 };
  });

  // Asked once by the information site's village before it tells anything: does this server take it?
  app.get('/city/open', async () => ({ ghosts: true }));
  const ours = new Set([...config.corsOrigins, ...config.infoOrigins]);
  // Plain text, so that a page of another site needs no leave to send it, and cannot read the answer, which is
  // always the same. Not logged: a line for each would show how long an address walked.
  app.post('/city/ghost', { logLevel: 'silent', bodyLimit: 64 }, async (req) => {
    const g = ghostOf(req.body);
    // Any page of the web can send such a thing: only what our own pages send is taken.
    if (g && ours.has(req.headers.origin ?? '')) await keepGhost(g, req.ip);
    return { ok: true };
  });

  // The city is still open on that device: the seat lasts on. `gone`: it ended meanwhile, ask for a new pass.
  app.post('/city/stay', { preHandler: requireDevice }, async (req) => {
    const { seat } = SEAT_ID.parse(req.body);
    const me = req.session!.userId, role = await activeRole(me);
    const kept = await locked('city', async () => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE), mine = all.filter((x) => x.u === me), s = mine.find((x) => x.id === seat);
      if (!s || s.until <= now) return false;
      // No longer an administrator: every pass of that time ends, and the app asks for an ordinary one.
      if (s.admin && role !== 'admin') { for (const x of mine) { await tableDrop(TABLE, x.id); void putOut(x.room, identity(x.id)); } return false; }
      // The further rooms last as long as the first, and no longer than somebody else is in them.
      for (const x of mine) {
        if (x.extra && !all.some((o) => o.room === x.room && o.u !== me && !o.extra && o.until > now)) { await tableDrop(TABLE, x.id); void putOut(x.room, identity(x.id)); continue; }
        await tablePut(TABLE, x.id, { ...x, until: now + SEAT_MS }, SEAT_MS * 2);
      }
      await sweep(s.room, all.filter((x) => x.until > now));
      return true;
    });
    if (!kept) return { gone: true };
    return { ok: true };
  });

  app.post('/city/leave', { preHandler: requireDevice }, async (req) => {
    const { seat } = SEAT_ID.parse(req.body);
    const mine = (await tableAll<Seat>(TABLE)).filter((x) => x.u === req.session!.userId);
    // The seat of this visit takes the further rooms with it; an old one that is gone takes nothing.
    if (mine.some((x) => x.id === seat)) for (const x of mine) if (x.id === seat || x.extra) { await tableDrop(TABLE, x.id); void putOut(x.room, identity(x.id)); }
    return { ok: true };
  });
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { requireDevice } from './auth.js';
import { callerAddress, callerNet } from './caller.js';
import { rooms } from './calls.js';
import { config } from './config.js';
import { pool } from './db.js';
import { NOTE_MAX, REPORTS, REPORT_TEXTS, activeRole, reportsLeft, staff } from './mod.js';
import { figureOf } from './profiles.js';
import { dropValues, getJson, locked, setJson, tableAll, tableDrop, tableGet, tablePut, take } from './shared.js';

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
 *
 * Guests (POST /city/guest, from the pages of the information site, after the visitor said yes to being seen): a pass
 * like the others', with a name made up here, "Guest-12345", and the mark "guest". Agreed with the audit:
 * - Everybody in a room reads the id of a seat. An account is asked for its session besides; a guest shows a second
 *   random value that only they were given, and the seat keeps its hash.
 * - Guests sit only with accounts whose app said that their person agreed to be seen by visitors (`open`), and take at
 *   most a third of a room. So many passes from one address and one network, and so many guests in all.
 * - What stands for the address is a code made with a key of the day, in the shared store alone.
 * - Three settled accounts that report the guests of one address on one day: no guest pass for it until midnight (UTC).
 * - Not in any log: with the times it would show how long an address walked.
 *
 * Talking to somebody one meets (lib/city/talk.ts of the web app) passes through the room, encrypted between the two
 * devices; this server has no part in it but the report and the block, which name a seat because a figure may show
 * no name. Whom a seat belonged to is remembered for half an hour for that, and is told to nobody but the moderators.
 */
export interface Seat {
  id: string; u: string; room: number; until: number;
  /** Walks unseen. */
  unseen?: true;
  /** An administrator's seat, given while they were one. */
  admin?: true;
  /** An administrator's pass to a further room: takes no place there. `named`: it shows their name. */
  extra?: true; named?: true;
  /** This person agreed that visitors with no account see them, too. */
  open?: true;
  /** A visitor with no account. `key`: the hash of what they show for it; `from`, `net`: codes for their address and network. `visit`: which visit it is, for the count. */
  guest?: { key: string; from: string; net: string; visit: string };
}

export const ROOM_MAX = Number(process.env.CITY_ROOM_MAX ?? 60), ROOMS = 40, SEAT_MS = 5 * 60_000;
const TABLE = 'city', roomName = (n: number) => `city.${n}`, identity = (id: string) => `city-${id}`;

/**
 * The room for somebody: with a free place, and nobody in it whom this person must not meet. The one with the most people,
 * so that they do meet; 0 when there is none. An account whose person did not agree to be seen by guests, and guests, never
 * share a room.
 */
export function roomFor(seats: Seat[], avoid: Set<string>, max = ROOM_MAX, rooms = ROOMS, as: 'open' | 'closed' | 'guest' = 'closed'): number {
  let best = 0, most = -Infinity;
  for (let n = 1; n <= rooms; n++) {
    const here = seats.filter((s) => s.room === n), sit = here.filter((s) => !s.extra), guests = sit.filter((s) => s.guest).length;
    // A pass to a further room counts only where it shows a name: without one nobody is met there.
    if (sit.length >= max || here.some((s) => avoid.has(s.u) && (!s.extra || s.named))) continue;
    if (as === 'closed' && guests) continue;
    if (as === 'guest' && (guests >= Math.floor(max / 3) || here.some((s) => !s.guest && !s.unseen && !s.open && (!s.extra || s.named)))) continue;
    // Whoever agreed goes where the others who did already are, so that these and the guests come together. Whoever was not
    // asked yet stays out of there while there is another room: one of them would send every new guest to a room apart.
    const agreed = sit.length > 0 && here.every((s) => s.guest || s.open || s.unseen || s.extra);
    const worth = sit.length + (agreed ? (as === 'open' ? max : as === 'closed' ? -max : 0) : 0);
    if (worth > most) { best = n; most = worth; }
  }
  return best;
}

/** For the browser tests only (POST /dev/reset-limits): whoever reported guests today, and the addresses shut for it, are forgotten. */
export async function resetCity(): Promise<void> { await dropValues('city:said:'); await dropValues('city:shut:'); }

/** The people this account must not meet: whoever it blocked, and whoever blocked it (see above). */
async function apart(user: string): Promise<Set<string>> {
  const { rows } = await pool.query(
    `SELECT cd.user_id AS u FROM quiet_chats q JOIN conversations c ON c.id = q.conversation_id AND c.kind = 'direct'
       JOIN conversation_devices cd ON cd.conversation_id = c.id WHERE q.user_id = $1 AND cd.user_id <> $1
     UNION
     SELECT q.user_id AS u FROM quiet_chats q JOIN conversations c ON c.id = q.conversation_id AND c.kind = 'direct'
       JOIN conversation_devices cd ON cd.conversation_id = c.id WHERE cd.user_id = $1 AND q.user_id <> $1
     UNION SELECT other AS u FROM city_blocks WHERE user_id = $1 UNION SELECT user_id AS u FROM city_blocks WHERE other = $1`, [user]);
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

/** An account's seats end now: it was suspended, or it goes to another room. */
export async function leaveCity(user: string): Promise<void> {
  for (const s of await tableAll<Seat>(TABLE)) if (s.u === user) { await tableDrop(TABLE, s.id); void putOut(s.room, identity(s.id)); }
}

/** The rooms somebody sits in where this administrator does not, at most `EXTRA` in all. */
const EXTRA = 12;
export function roomsToJoin(seats: Seat[], me: string, most = EXTRA): number[] {
  const mine = new Set(seats.filter((s) => s.u === me).map((s) => s.room));
  const taken = [...new Set(seats.filter((s) => !s.extra && s.u !== me).map((s) => s.room))].sort((a, b) => a - b);
  return taken.filter((n) => !mine.has(n)).slice(0, Math.max(0, most - seats.filter((s) => s.u === me && s.extra).length));
}

// ---------- ghosts and shadows ----------
interface Ghost { /** The hour in which this visit was counted. */ h?: number; id: string; /** Made up here, for the administrator's view. */ n: number; /** The six bytes, base64. */ p: string; shadow: boolean; until: number }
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
    if (!(await take(`city-ghost:${await dayCode(callerAddress(ip))}`, NEW_A_MINUTE, 60_000))) return;
    if ((await tableAll<Ghost>(GHOSTS)).filter((x) => x.until > now).length >= GHOSTS_MAX) return;
  }
  // Who went is taken out also while others walk on.
  if (await take('city-ghosts-sweep', 1, 10_000)) for (const x of await tableAll<Ghost>(GHOSTS)) if (x.until <= now) await tableDrop(GHOSTS, x.id);
  const h = hourOf(now); if (!g.shadow && had?.h !== h) await countHere('guests', g.id);
  await tablePut(GHOSTS, g.id, { ...g, h, n: had && had.until > now ? had.n : randomInt(1, 2 ** 40), until: now + GHOST_MS } satisfies Ghost, GHOST_MS);
}

// ---------- guests, and the count of people ----------
/** A code for an address or an account that nobody can turn back, made with a key of this day (UTC) that is in the shared store alone. */
const DAY = 86_400_000, leftToday = () => DAY - (Date.now() % DAY);
let dayKey: { day: number; v: string } | null = null;
async function dayCode(what: string): Promise<string> {
  const day = Math.floor(Date.now() / DAY);
  if (dayKey?.day !== day) dayKey = { day, v: await locked('city-key', async () => {
    const had = await getJson<string>(`city:key:${day}`); if (had) return had;
    const made = randomBytes(32).toString('base64url'); await setJson(`city:key:${day}`, made, leftToday()); return made;
  }) };
  return createHmac('sha256', dayKey.v).update(what).digest('base64url').slice(0, 22);
}
/**
 * How many people were in the village in an hour: two numbers, visitors and accounts, for the administrator's Analytics.
 * Who was counted already is known for that hour by a code in the shared store; the table holds the sums alone.
 */
const HOUR = 3_600_000, hourOf = (t: number) => Math.floor(t / HOUR);
export const HOURS_KEPT_DAYS = 90;
async function countHere(kind: 'guests' | 'users', who: string): Promise<void> {
  const h = hourOf(Date.now());
  try {
    if (!(await take(`city-hour:${h}:${kind}:${await dayCode(who)}`, 1, HOUR))) return;
    await pool.query(`INSERT INTO city_hours (hour, ${kind}) VALUES (to_timestamp($1), 1) ON CONFLICT (hour) DO UPDATE SET ${kind} = city_hours.${kind} + 1`, [h * 3600]);
  } catch { /* a number too low, and nobody is kept from walking */ }
}
/** Whose seat it was, for a report or a block soon after. */
interface Was { room: number; u?: string; from?: string }
const WAS_MS = 30 * 60_000, remember = (s: Seat) => setJson(`city:was:${s.id}`, { room: s.room, ...(s.guest ? { from: s.guest.from } : { u: s.u }) } satisfies Was, WAS_MS);

const GUESTS_MAX = 200, GUEST = { passes: 20, passesNet: 60, seats: 10, seatsNet: 30, looks: 200 }, TEN_MIN = 600_000, SHUT_AT = 3;
const hashed = (key: string) => createHash('sha256').update(key).digest('base64url');
/** "<seat>.<key>", and for a look ".@name". */
export function guestLine(body: unknown): { seat: string; key: string; name: string } | null {
  const m = typeof body === 'string' ? /^([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{32})(?:\.@([A-Za-z][A-Za-z0-9_]{2,31}))?$/.exec(body) : null;
  return m && { seat: m[1], key: m[2], name: m[3] ?? '' };
}
async function guestSeat(body: unknown): Promise<{ s: Seat; name: string } | null> {
  const g = guestLine(body), s = g && await tableGet<Seat>(TABLE, g.seat);
  if (!g || !s?.guest || s.until <= Date.now()) return null;
  const a = Buffer.from(hashed(g.key)), b = Buffer.from(s.guest.key);
  return a.length === b.length && timingSafeEqual(a, b) ? { s, name: g.name } : null;
}

/** The call server's own limit is for calls and lower than this village's rooms. Whoever comes first makes the room. */
const makeRoom = (n: number) => rooms().createRoom({ name: roomName(n), maxParticipants: ROOM_MAX + 40, emptyTimeout: 60 }).catch(() => { /* the pass makes it then */ });
/** A pass to a room, for data alone. */
async function passFor(seat: Seat, name: string) {
  const at = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: identity(seat.id), name, ttl: config.callTokenSeconds, ...(seat.guest ? { metadata: 'guest' } : seat.admin ? { metadata: 'aura' } : {}) });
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
    const { unseen, open } = z.object({ unseen: z.boolean().default(false), open: z.boolean().default(false) }).parse(req.body ?? {});
    const me = req.session!.userId;
    const name = await nameOf(me), admin = !unseen && (await activeRole(me)) === 'admin';
    const avoid = await apart(me);
    const seat = await locked('city', async (): Promise<Seat | null> => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE);
      for (const s of all) if (s.until <= now || s.u === me) { await tableDrop(TABLE, s.id); if (s.u === me) void putOut(s.room, identity(s.id)); }
      const live = all.filter((s) => s.until > now && s.u !== me), room = roomFor(live, avoid, ROOM_MAX, ROOMS, open || unseen ? 'open' : 'closed');
      if (!room) return null;
      await sweep(room, live);
      const mine: Seat = { id: randomBytes(12).toString('base64url'), u: me, room, until: now + SEAT_MS, ...(unseen ? { unseen: true } : {}), ...(open ? { open: true } : {}), ...(admin ? { admin: true } : {}) };
      await tablePut(TABLE, mine.id, mine, SEAT_MS * 2);
      return mine;
    });
    if (!seat) return reply.code(503).send({ error: 'The city is full right now. Please try again in a moment.' });
    await Promise.all([makeRoom(seat.room), remember(seat), countHere('users', me)]);
    return { url: config.livekit.url, token: (await passFor(seat, name)).token, seat: seat.id, name, unseen, ...(admin ? { admin: true } : {}), stayMs: Math.floor(SEAT_MS / 2) };
  });

  // An administrator's passes to the rooms they are not in yet.
  app.post('/city/rooms', { preHandler: requireDevice }, async (req, reply) => {
    const { seat } = SEAT_ID.parse(req.body), me = req.session!.userId;
    if ((await activeRole(me)) !== 'admin') return reply.code(403).send({ error: 'For administrators.' });
    const name = await nameOf(me), avoid = await apart(me);
    const made = await locked('city', async () => {
      const now = Date.now(), live = (await tableAll<Seat>(TABLE)).filter((s) => s.until > now), out: Seat[] = [];
      const first = live.find((s) => s.id === seat && s.u === me && s.admin); if (!first) return out;
      for (const room of roomsToJoin(live, me)) {
        const named = !!name && !live.some((s) => s.room === room && (avoid.has(s.u) || (s.guest && !first.open)));
        const s: Seat = { id: randomBytes(12).toString('base64url'), u: me, room, until: now + SEAT_MS, admin: true, extra: true, ...(first.open ? { open: true } : {}), ...(named ? { named: true } : {}) };
        await tablePut(TABLE, s.id, s, SEAT_MS * 2); await remember(s); out.push(s);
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
  app.get('/city/open', async () => ({ ghosts: true, guests: true }));
  const ours = new Set([...config.corsOrigins, ...config.infoOrigins]);
  // Plain text, so that a page of another site needs no leave to send it, and cannot read the answer, which is
  // always the same. Not logged: a line for each would show how long an address walked.
  app.post('/city/ghost', { logLevel: 'silent', bodyLimit: 64 }, async (req) => {
    const g = ghostOf(req.body);
    // Any page of the web can send such a thing: only what our own pages send is taken.
    if (g && ours.has(req.headers.origin ?? '')) await keepGhost(g, req.ip);
    return { ok: true };
  });

  // ---------- guests ----------
  // Like the places above: plain text, only from our own pages, and in no log. The information site may read these answers (app.ts).
  const quiet = { logLevel: 'silent', bodyLimit: 128 } as const, fromUs = (o: string | undefined) => ours.has(o ?? '');
  app.post('/city/guest', quiet, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (!fromUs(req.headers.origin) || typeof req.body !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(req.body)) return reply.code(400).send({ error: 'bad request' });
    const visit = req.body, wide = callerNet(req.ip), from = await dayCode(callerAddress(req.ip)), net = wide ? await dayCode(wide) : from, full = { full: true };
    if (await getJson(`city:shut:${from}`)) return full;
    if (!(await take(`city-guest:${from}`, GUEST.passes, TEN_MIN)) || !(await take(`city-guest-net:${net}`, GUEST.passesNet, TEN_MIN))) return full;
    const key = randomBytes(24).toString('base64url');
    const seat = await locked('city', async (): Promise<Seat | null> => {
      const now = Date.now(), all = await tableAll<Seat>(TABLE), live = all.filter((s) => s.until > now), guests = live.filter((s) => s.guest);
      for (const s of all) if (s.until <= now) await tableDrop(TABLE, s.id);
      if (guests.length >= GUESTS_MAX || guests.filter((s) => s.guest!.from === from).length >= GUEST.seats || guests.filter((s) => s.guest!.net === net).length >= GUEST.seatsNet) return null;
      const room = roomFor(live, new Set(), ROOM_MAX, ROOMS, 'guest'); if (!room) return null;
      await sweep(room, live);
      const id = randomBytes(12).toString('base64url'), mine: Seat = { id, u: `guest:${id}`, room, until: now + SEAT_MS, guest: { key: hashed(key), from, net, visit } };
      await tablePut(TABLE, id, mine, SEAT_MS * 2); return mine;
    });
    if (!seat) return full;
    const name = `Guest-${String(randomInt(0, 100_000)).padStart(5, '0')}`;
    await Promise.all([makeRoom(seat.room), remember(seat), countHere('guests', visit), tableDrop(GHOSTS, visit)]);
    return { url: config.livekit.url, token: (await passFor(seat, name)).token, seat: seat.id, key, name, stayMs: Math.floor(SEAT_MS / 2) };
  });
  app.post('/city/guest/stay', quiet, async (req) => {
    // The key is looked at first, so that made-up requests keep nobody waiting, and once more inside.
    if (!fromUs(req.headers.origin) || !await guestSeat(req.body)) return { gone: true };
    return locked('city', async () => {
      const g = await guestSeat(req.body); if (!g) return { gone: true };
      const mine = { ...g.s, until: Date.now() + SEAT_MS }; await tablePut(TABLE, mine.id, mine, SEAT_MS * 2);
      await Promise.all([remember(mine), countHere('guests', g.s.guest!.visit)]);
      return { ok: true };
    });
  });
  app.post('/city/guest/leave', quiet, async (req) => {
    const g = await guestSeat(req.body); if (g) { await tableDrop(TABLE, g.s.id); void putOut(g.s.room, identity(g.s.id)); }
    return { ok: true };
  });
  // The 3D person of somebody in the same room who shows their name there. Not their photo.
  app.post('/city/guest/look', quiet, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const g = fromUs(req.headers.origin) ? await guestSeat(req.body) : null, none = { figure: '' };
    if (!g?.name || !(await take(`city-guest-look:${g.s.guest!.from}`, GUEST.looks, TEN_MIN))) return none;
    const who = await figureOf(g.name); if (!who) return none;
    return (await tableAll<Seat>(TABLE)).some((s) => s.u === who.id && s.room === g.s.room && !s.unseen && (!s.extra || s.named)) ? { figure: who.figure } : none;
  });

  // ---------- a report, a block ----------
  // About a figure, by its seat, because it may show no name. The one who asks learns nothing about whose it was.
  const met = async (me: string, seat: string): Promise<Was | null> => {
    const was = await getJson<Was>(`city:was:${seat}`); if (!was || was.u === me) return null;
    return (await tableAll<Seat>(TABLE)).some((s) => s.u === me && s.room === was.room) ? was : null;
  };
  app.post('/city/report', { preHandler: requireDevice }, async (req, reply) => {
    const body = REPORTS.extend({ seat: SEAT_ID.shape.seat, evidence: REPORT_TEXTS.optional() }).parse(req.body), me = req.session!.userId;
    const was = await met(me, body.seat); if (!was) return reply.code(404).send({ error: 'That was too long ago.' });
    if (was.u) {
      const left = await reportsLeft(me, was.u, !!req.session!.fresh);
      if (left === 'none') return reply.code(429).send({ error: 'You have sent many reports today. Please try again tomorrow.' });
      if (left === 'some') await pool.query('INSERT INTO reports (target, reporter, reason, note, evidence) VALUES ($1,$2,$3,$4,$5)', [was.u, me, body.reason, `In GateCape Village. ${body.note ?? ''}`.trim().slice(0, NOTE_MAX), body.evidence?.length ? JSON.stringify(body.evidence) : null]);
      return { ok: true };
    }
    // A guest: nobody is behind it whom a moderator could reach. An account of its first days is thanked, and does not count.
    if (!req.session!.fresh && was.from) await locked('city-shut', async () => {
      const key = `city:said:${was.from}`, who = await dayCode(me), said = await getJson<string[]>(key) ?? [];
      if (said.includes(who)) return;
      said.push(who); await setJson(key, said, leftToday());
      if (said.length < SHUT_AT) return;
      await setJson(`city:shut:${was.from}`, true, leftToday());
      for (const s of await tableAll<Seat>(TABLE)) if (s.guest?.from === was.from) { await tableDrop(TABLE, s.id); void putOut(s.room, identity(s.id)); }
    });
    return { ok: true };
  });
  app.post('/city/block', { preHandler: requireDevice }, async (req, reply) => {
    const { seat } = SEAT_ID.parse(req.body), me = req.session!.userId;
    const was = await met(me, seat); if (!was?.u) return reply.code(404).send({ error: 'That was too long ago.' });
    if (!(await take(`city-block:${me}`, 30, DAY))) return reply.code(429).send({ error: 'Many people were blocked today. Please try again tomorrow.' });
    await pool.query('INSERT INTO city_blocks (user_id, other) VALUES ($1,$2) ON CONFLICT DO NOTHING', [me, was.u]);
    // I go to another room; the app asks for a new pass by itself.
    await leaveCity(me);
    return { ok: true };
  });
  app.get('/city/blocks', { preHandler: requireDevice }, async (req) => ({ n: (await pool.query('SELECT count(*)::int AS n FROM city_blocks WHERE user_id=$1', [req.session!.userId])).rows[0].n }));
  app.post('/city/blocks/clear', { preHandler: requireDevice }, async (req) => { await pool.query('DELETE FROM city_blocks WHERE user_id=$1', [req.session!.userId]); return { ok: true }; });

  // The administrator's Analytics: two numbers for each hour, and how many are there now.
  app.get('/mod/admin/village', { preHandler: [requireDevice, staff('admin')] }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(HOURS_KEPT_DAYS).default(7) }).parse(req.query), now = Date.now();
    const hours = (await pool.query(`SELECT extract(epoch FROM hour)::bigint AS at, guests, users FROM city_hours WHERE hour > now() - make_interval(days => $1) ORDER BY hour`, [days])).rows.map((r) => ({ at: Number(r.at) * 1000, guests: r.guests as number, users: r.users as number }));
    const live = (await tableAll<Seat>(TABLE)).filter((s) => s.until > now && !s.extra), ghosts = (await tableAll<Ghost>(GHOSTS)).filter((g) => g.until > now && !g.shadow);
    return { hours, now: { guests: live.filter((s) => s.guest).length + ghosts.length, users: live.filter((s) => !s.guest).length } };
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
        await tablePut(TABLE, x.id, { ...x, until: now + SEAT_MS }, SEAT_MS * 2); await remember(x);
      }
      await sweep(s.room, all.filter((x) => x.until > now));
      return true;
    });
    if (!kept) return { gone: true };
    await countHere('users', me);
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

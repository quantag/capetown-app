// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { share } from './newcomer.js';
import type { FastifyInstance } from 'fastify';
import { connect, isIP, type Socket } from 'node:net';
import { sessionFromToken } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { listen } from './hub.js';
import { activeRole } from './mod.js';
import { takeLine as takeCounts } from './lines.js';
import { dropValues, take } from './shared.js';
import { HOST, OwnAddresses, addresses, barred, lineMark, ownNames } from './ssh.js';

/**
 * The line of the Tester (Apps, Tools): requests to a person's own web services, with checks on the answers. A page
 * cannot call a service of another origin, so this passes the bytes between the two, as mail.ts does for Mail. The
 * encryption (TLS) runs in the browser (crates/tls-wasm) and the service's certificate is checked there; HTTP is
 * written and read there too. So nothing of a request is seen here: no path, no header, no token, no body, no answer.
 * What is kept, for 14 days, is which account opened a line, when, and a sealed mark of the address and port
 * (tester_lines; cli.ts, tester-who), for the day somebody complains about what came from this server's address.
 *
 * After its first record this is an encrypted line to any HTTPS service, and what goes over it cannot be looked at.
 * So what it may be used for is held by who, where and how much:
 *  - only accounts, on an approved device: every account with TESTER_RELAY=all, else only admins;
 *  - only encrypted: the first bytes of the app must be the first record of a TLS handshake. Nothing passes in the
 *    clear, so the line is of no use for talking plainly to whatever listens at a port;
 *  - only port 443 and ports from 1024 up: none of mail, SSH, DNS and the like;
 *  - only public addresses, every address of a name checked, and this server's own addresses only for admins, as in
 *    ssh.ts. The line goes to the address that was checked;
 *  - one request a line: a line lives a minute at most, ends after half a minute of silence, and carries 1 MB to the
 *    service and 8 MB back;
 *  - numbers per account (lines a minute and a day, different services a day, bytes a day), wider ones per caller
 *    address, one per target address for all accounts together, and one for the whole line a day. Guessing passwords
 *    at somebody's login from this server's address is what the small numbers per account are for;
 *  - signing out, removing the device, a suspension or the end of the role ends the line.
 * The counts are kept through shared.ts, so they hold over all nodes; only the sockets open on this node are counted here.
 *
 * The Calendar uses the same line for calendars of other services (subscriptions by address, CalDAV), as a kind of
 * its own (KINDS below): its own address (/calendar-line), switch (CALENDAR_RELAY), counts and record
 * (calendar_lines), so that neither tool can use up the other's day, and port 443 alone.
 *
 * MultiAI uses it for AI services that a person names themselves (/ai-line, AI_RELAY, ai_lines). A model may think for
 * minutes before its first word and then write for minutes, so a line of this kind lives and may be silent longer, and
 * carries a little more up (a question with the text of files). In return an account reaches fewer services with it.
 *
 * Mail uses it for the pictures of a letter that lie at other sites, when the person asks for them (/picture-line,
 * PICTURE_RELAY, picture_lines), port 443 alone. A letter can have dozens, each a line of its own, from sites that
 * change with every sender: so more lines and more places, but next to nothing up. That is still room for guessing at
 * a sign-in, so the whole day of an account is no more than the reading of some twenty letters. The address comes from
 * the letter, so from a stranger: nobody's line of this kind reaches this server itself, an admin's neither.
 *
 * Git (Apps, Development) is a kind too: /git-line, GIT_RELAY, git_lines, port 443 alone. A clone or a push is one
 * large answer or request, so its lines may be larger and live longer; for that, there are fewer of them at once and
 * fewer different servers a day.
 */
const FIRST_FRAME_MAX = 1024;
const AUTH_MS = 10_000, CONNECT_MS = 12_000, CHECK_MS = 30_000;
const MIN = 60_000, DAY = 24 * 3_600_000;
interface Limits { minute: number; day: number; /** Different services (host and port) a day. */ places: number; bytes: number; open: number; /** Bytes to the services a day, where they are counted apart: a large way out of here that nobody can look into would serve for guessing passwords. */ out?: number }
const ANYBODY: Limits = { minute: 20, day: 500, places: 10, bytes: 50 * 1024 ** 2, open: 4 };
const ADMIN: Limits = { minute: 180, day: 6000, places: 90, bytes: 600 * 1024 ** 2, open: 12 };
/** Several accounts behind one address (an office) together. */
const ONE_ADDRESS: Limits = { minute: 60, day: 2000, places: 40, bytes: 200 * 1024 ** 2, open: 12 };
/** All accounts together towards one address of a service, a minute. */
const TARGET_PER_MIN = 120;
/** The whole line, a day, over all nodes. */
const ALL_PER_DAY = 50_000;
const WAITING_PER_ADDRESS = 12, ALL_OPEN = 300;
const MB = 1024 ** 2, GB = 1024 ** 3;
/** What one kind of line may carry: per account, for an admin, per caller address, and each line by itself. */
interface Room { anybody: Limits; admin: Limits; address: Limits; /** The whole line, bytes a day. */ allBytes: number; sent: number; got: number; quietMs: number; lifeMs: number; /** The pieces a day's bytes are taken in, where a line usually carries far less than the usual ones. */ slab?: number; outSlab?: number }
const SMALL: Room = { anybody: ANYBODY, admin: ADMIN, address: ONE_ADDRESS, allBytes: 10 * GB, sent: MB, got: 8 * MB, quietMs: 30_000, lifeMs: 60_000 };
const PACKS: Room = {
  anybody: { minute: 30, day: 600, places: 6, bytes: 500 * MB, open: 3, out: 100 * MB },
  admin: { minute: 180, day: 6000, places: 90, bytes: 3 * GB, open: 12, out: GB },
  address: { minute: 60, day: 2000, places: 20, bytes: 1536 * MB, open: 9, out: 300 * MB },
  allBytes: 20 * GB, sent: 60 * MB, got: 110 * MB, quietMs: 60_000, lifeMs: 10 * MIN,
};
const LOOKS: Room = {
  ...SMALL,
  anybody: { minute: 90, day: 900, places: 60, bytes: 150 * MB, open: 6, out: 4 * MB },
  address: { minute: 180, day: 3000, places: 200, bytes: 500 * MB, open: 12, out: 12 * MB },
  sent: 32 * 1024, slab: 64 * 1024, outSlab: 4 * 1024,
};
const ANSWERS: Room = { ...SMALL, anybody: { ...ANYBODY, places: 5 }, sent: 2 * MB, quietMs: 3 * MIN, lifeMs: 10 * MIN };
/** Bytes of a day's budget are taken in pieces of this size, not with every frame. */
const SLAB = 256 * 1024, OUT_SLAB = 32 * 1024;
const HIGH = 1024 * 1024;

/** The first record of a TLS handshake that begins with the client's hello. Nothing else opens the gate. */
export const tlsHello = (b: Buffer): boolean => b.length >= 6 && b[0] === 0x16 && b[1] === 0x03 && b[2] <= 0x03 && b[5] === 0x01;
export const testerPort = (port: unknown): port is number => typeof port === 'number' && Number.isInteger(port) && (port === 443 || (port >= 1024 && port <= 65535));

/** One use of the line. `name` begins every count of it, so the kinds share none. */
export interface Kind { name: string; path: string; relay: () => 'admin' | 'all' | 'off'; port: (p: unknown) => p is number; table: 'tester_lines' | 'calendar_lines' | 'git_lines' | 'ai_lines' | 'picture_lines'; room: Room; /** Somebody else names the address (the sender of a letter): then an admin's line does not reach this server either. */ strangers?: true }
/** Port 443 alone. The browser tests play a calendar's site on this machine, at whatever port is free: only with the switch that lets a line reach this machine at all (SSH_RELAY_PRIVATE, never in production). */
export const calendarPort = (port: unknown): port is number => port === 443 || (config.sshRelayPrivate && testerPort(port));
export const TESTER: Kind = { name: 'tester', path: '/tester', relay: () => config.testerRelay, port: testerPort, table: 'tester_lines', room: SMALL };
export const CALENDAR: Kind = { name: 'calendar', path: '/calendar-line', relay: () => config.calendarRelay, port: calendarPort, table: 'calendar_lines', room: SMALL };
/** Port 443 alone, as the Calendar's. */
export const GIT: Kind = { name: 'git', path: '/git-line', relay: () => config.gitRelay, port: calendarPort, table: 'git_lines', room: PACKS };
/** The Tester's ports: a service of a person's own can stand at any. */
export const AI: Kind = { name: 'ai', path: '/ai-line', relay: () => config.aiRelay, port: testerPort, table: 'ai_lines', room: ANSWERS };
/** Port 443 alone, as the Calendar's. */
export const PICTURES: Kind = { name: 'pictures', path: '/picture-line', relay: () => config.pictureRelay, port: calendarPort, table: 'picture_lines', room: LOOKS, strangers: true };
const KINDS = [TESTER, CALENDAR, GIT, AI, PICTURES];

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };

/** Takes a place in every count a new line of this kind needs (lines.ts). Null: taken, else the word for what is used up. */
export const takeLine = (who: [string, Limits][], to: string, kind: Kind = TESTER) => takeCounts(kind.name, who, to, ALL_PER_DAY);

/** For the browser tests only (POST /dev/reset-limits): the different services of the day are forgotten; the counts go with resetCounters. */
export const resetTesterLimits = async (): Promise<void> => { for (const k of KINDS) await dropValues(`${k.name}-places:`); };

export async function tester(app: FastifyInstance) {
  const kinds = KINDS.filter((k) => k.relay() !== 'off');
  if (!kinds.length) return;
  const own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  const lookOwn = async (): Promise<void> => {
    await own.look().catch(() => {});
    setTimeout(() => void lookOwn(), own.known ? 3_600_000 : 60_000).unref();
  };
  await lookOwn();

  for (const kind of kinds) app.get(kind.path, { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip), n = kind.name, room = kind.room, key = (k: string) => `${n}:${k}`;
    let far: Socket | null = null, unlisten: (() => void) | null = null, held: string[] = [], busy = false, over = false, counted = true, ready = false, tls = false;
    let check: NodeJS.Timeout | undefined, quiet: NodeJS.Timeout | undefined, life: NodeJS.Timeout | undefined;
    let sent = 0, got = 0;
    /** Adds to what was moved today; false when that is too much. */
    let mayCarry: (n: number, out?: boolean) => Promise<boolean> = async () => true;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);

    /** Ends the line; `why` is a word the app has a sentence for. */
    const end = (why: string) => {
      if (over) return;
      over = true;
      clearTimeout(timer); clearInterval(check); clearTimeout(quiet); clearTimeout(life);
      if (counted) { counted = false; bump(waiting, key(ip), -1); }
      for (const k of held) bump(open, k, -1);
      try { unlisten?.(); } catch { /* nothing to undo */ }
      far?.destroy();
      try { socket.close(4000, why); } catch { try { socket.terminate(); } catch { /* gone */ } }
    };
    const moved = () => { clearTimeout(quiet); quiet = setTimeout(() => end('quiet'), room.quietMs); };

    bump(waiting, key(ip), 1);
    socket.on('error', () => end('protocol'));
    socket.on('close', () => end('closed'));
    if ((waiting.get(key(ip)) ?? 0) > WAITING_PER_ADDRESS) return end('busy');

    const begin = async (raw: Buffer) => {
      let m: { token?: unknown; host?: unknown; port?: unknown };
      try { m = JSON.parse(raw.toString('utf8')); } catch { return end('protocol'); }
      if (typeof m !== 'object' || m === null) return end('protocol');
      const { token, host, port } = m;
      if (typeof token !== 'string' || token.length < 16 || token.length > 256) return end('unauthorized');
      /** The account and its limits, if it may use this at this moment; else the word for why not. */
      const allowed = async () => {
        const s = await sessionFromToken(token);
        if (!s?.deviceId || s.bare || s.linked || s.suspended) return 'unauthorized';
        const { rows } = await pool.query('SELECT cert IS NOT NULL AS ok FROM devices WHERE id=$1', [s.deviceId]);
        if (!rows[0]?.ok) return 'unauthorized';
        const max = (await activeRole(s.userId)) === 'admin' ? room.admin : kind.relay() === 'all' ? room.anybody : null;
        if (!max) return 'admins';
        // The numbers of lines are made smaller in takeLine; the bytes here.
        return { userId: s.userId, deviceId: s.deviceId, max: s.fresh && max !== room.admin ? { ...max, bytes: share(true, max.bytes), ...(max.out ? { out: share(true, max.out) } : {}) } : max };
      };
      const s = await allowed();
      if (typeof s === 'string') return end(s);
      if (typeof host !== 'string' || !(isIP(host) || HOST.test(host))) return end('address');
      if (!kind.port(port)) return end('port');
      if (over) return;
      const admin = s.max === room.admin, to = `${host.toLowerCase().replace(/\.$/, '')}:${port}`;
      const who: [string, Limits][] = [[s.userId, s.max], ...(admin ? [] : [[`ip:${ip}`, room.address] as [string, Limits]])];
      if (who.some(([k, max]) => (open.get(key(k)) ?? 0) >= max.open) || (open.get(key('all')) ?? 0) >= ALL_OPEN) return end('busy');
      held = [...who.map(([k]) => key(k)), key('all')];
      for (const k of held) bump(open, k, 1);
      if (counted) { counted = false; bump(waiting, key(ip), -1); }
      clearTimeout(timer);
      life = setTimeout(() => end('long'), room.lifeMs);

      const found = await addresses(host);
      if (over) return;
      if (!found.length) return end('name');
      // Every address is checked, not only the one that is used: a name that leads inside as well is not a public one.
      const no = config.sshRelayPrivate ? null : barred(found, admin && !kind.strangers, own.known);
      if (no) return end(no);
      const dest = found.find((a) => isIP(a) === 4) ?? found[0];

      const full = await takeLine(who, to, kind);
      if (over) return;
      if (full) { req.log.warn({ user: s.userId, why: full, kind: n }, 'line refused: too many'); return end(full); }
      if (!(await take(`${n}-to:${dest}`, TARGET_PER_MIN, MIN))) { req.log.warn({ user: s.userId, kind: n }, 'line refused: many lines to one address'); return end('crowded'); }
      if (over) return;
      // A day's bytes, for each who counts and for the whole line, taken in pieces.
      let left = 0, leftOut = 0;
      mayCarry = async (n, out) => {
        if (out && who.some(([, max]) => max.out)) {
          if (n > leftOut) {
            const piece = Math.max(room.outSlab ?? OUT_SLAB, n);
            for (const [k, max] of who) if (max.out && !(await take(`${kind.name}-o:${k}`, max.out, DAY, piece))) return false;
            leftOut += piece;
          }
          leftOut -= n;
        }
        if (n <= left) { left -= n; return true; }
        const piece = Math.max(room.slab ?? SLAB, n);
        for (const [k, max] of who) if (!(await take(`${n}-b:${k}`, max.bytes, DAY, piece))) return false;
        if (!(await take(`${n}-b:all`, room.allBytes, DAY, piece))) return false;
        left += piece - n;
        return true;
      };
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (typeof ok === 'string') end(ok); }).catch(() => { /* asked again soon */ }); }, CHECK_MS);
      await pool.query(`INSERT INTO ${kind.table} (user_id, target) VALUES ($1,$2)`, [s.userId, lineMark(dest, port)]);
      if (over) return;

      const f = (far = connect({ host: dest, port, noDelay: true }));
      const late = setTimeout(() => end('unreachable'), CONNECT_MS);
      f.on('connect', () => { clearTimeout(late); ready = true; moved(); socket.send('{"t":"open"}'); });
      f.on('error', () => end(ready ? 'closed' : 'unreachable'));
      f.on('close', () => { clearTimeout(late); end(ready ? 'closed' : 'unreachable'); });
      let passing: Promise<void> = Promise.resolve();
      f.on('data', (b: Buffer) => {
        if (over) return;
        moved();
        if ((got += b.length) > room.got) return end('large');
        // In order, and the service waits while the day's count is asked and while the browser is slower than it.
        f.pause();
        passing = passing.then(async () => {
          if (over) return;
          if (!(await mayCarry(b.length))) return end('much');
          if (over) return;
          socket.send(b, () => { if (!over && socket.bufferedAmount < HIGH / 2) f.resume(); });
          if (socket.bufferedAmount <= HIGH) f.resume();
        }).catch(() => end('error'));
      });
      f.on('drain', () => socket.resume());
    };

    let upward: Promise<void> = Promise.resolve();
    socket.on('message', (raw: unknown, isBinary: boolean) => {
      if (over) return;
      const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer);
      if (!busy) {
        busy = true;
        if (isBinary || b.length > FIRST_FRAME_MAX) return end('protocol');
        begin(b).catch((e) => { req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'line failed'); end('error'); });
        return;
      }
      // Bytes for the service, once it is there. The app waits for "open" too.
      if (!isBinary || !ready || !far) return end('protocol');
      if (!tls) { if (!tlsHello(b)) return end('protocol'); tls = true; }
      moved();
      if ((sent += b.length) > room.sent) return end('large');
      upward = upward.then(async () => {
        if (over || !far) return;
        if (!(await mayCarry(b.length, true))) return end('much');
        if (over) return;
        if (!far.write(b)) socket.pause();
      }).catch(() => end('error'));
    });
  });
}

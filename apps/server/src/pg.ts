// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { connect, isIP, type Socket } from 'node:net';
import { sessionFromToken } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { listen } from './hub.js';
import { activeRole } from './mod.js';
import { dropValues, getJson, giveBack, setJson, take } from './shared.js';
import { HOST, OwnAddresses, addresses, barred, lineMark, ownNames } from './ssh.js';
import { tlsHello } from './tester.js';

/**
 * The line of DB (Apps, Tools), the client for PostgreSQL databases. A page cannot open a connection to a database, so
 * this passes the bytes between the two, as ssh.ts does for the SSH client. PostgreSQL's protocol is spoken in the
 * browser (apps/web/src/lib/db), inside TLS that begins and ends there (crates/tls-wasm): the database's certificate is
 * checked there, and nothing of a sign-in, a statement or a row is seen here. What is kept, for 14 days, is which
 * account opened a line, when, and a sealed mark of the address and port (db_lines; cli.ts, db-who), for the day
 * somebody complains about what came from this server's address.
 *
 * (This file is not db.ts: that one is GateCape's own database, which this line must never reach.)
 *
 * After the encryption stands, what goes over the line cannot be looked at. So it is held by who, where and how much:
 *  - only accounts, on an approved device: every account with DB_RELAY=all, else only admins;
 *  - only PostgreSQL, and only encrypted. The app's first bytes must be exactly PostgreSQL's request for encryption
 *    (SSLRequest, 8 bytes). The far end must answer with the one byte 'S' and nothing more; that byte is not passed on,
 *    the app is told in words. Then only the first record of a TLS handshake opens the gate. A database that answers
 *    'N', anything that is no PostgreSQL, and anything that speaks before its turn ends the line: nothing that was sent
 *    in the clear can reach the app as if it had come inside the encryption. A database without TLS is reached through
 *    an SSH tunnel instead (the SSH client's line);
 *  - only ports from 1024 up: none of mail, SSH, web and the like;
 *  - only public addresses, every address of a name checked, the line going to the address that was checked, and this
 *    server's own addresses only for admins, as in ssh.ts. A name with no dot in it (how the containers beside this
 *    one are called) is no address here for anybody but an admin. GateCape's own database is at a private address and
 *    so out of reach twice;
 *  - few new lines a minute and a day and few different databases a day per account, wider per caller address, one
 *    number per target address for all accounts together, and one for all lines: this is a place to guess database
 *    passwords from, and the small numbers are what makes that slow;
 *  - a line ends after ten minutes with nothing moving (the app asks the database for a sign of life while its window
 *    is open), after twelve hours for who is no admin, and when the account's bytes of a day are used up;
 *  - signing out, removing the device, a suspension or the end of the role ends the line.
 * The counts are kept through shared.ts, so they hold over all nodes; only the sockets open on this node are counted here.
 */
const FIRST_FRAME_MAX = 1024;
const AUTH_MS = 10_000, CONNECT_MS = 12_000, ANSWER_MS = 12_000, CHECK_MS = 60_000, QUIET_MS = 10 * 60_000, LIFE_MS = 12 * 3_600_000;
const MIN = 60_000, DAY = 24 * 3_600_000;
interface Limits { open: number; minute: number; day: number; /** Different databases (host and port) a day. */ places: number; bytes: number }
const ANYBODY: Limits = { open: 6, minute: 8, day: 120, places: 10, bytes: 2 * 1024 ** 3 };
const ADMIN: Limits = { open: 20, minute: 30, day: 2000, places: 200, bytes: 50 * 1024 ** 3 };
/** Several accounts behind one address (an office) together. */
const ONE_ADDRESS: Limits = { open: 18, minute: 20, day: 400, places: 30, bytes: 6 * 1024 ** 3 };
/** All accounts that are no admins together towards one address of a database, a minute. */
const TARGET_PER_MIN = 12;
/** New lines to one address in a day, over all accounts that are no admins: a ceiling on guessing a password of somebody's database. */
const TARGET_PER_DAY = 600;
/** The whole line, a day, over all nodes. */
const ALL_PER_DAY = 20_000;
const WAITING_PER_ADDRESS = 10, ALL_OPEN = 200;
/** Bytes of a day's budget are taken in pieces of this size, not with every frame. */
const SLAB = 1024 * 1024;
const HIGH = 1024 * 1024;

/** PostgreSQL's request for encryption: a length of 8 and the number 80877103. Nothing else may be the app's first bytes. */
export const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);
export const sslRequest = (b: Buffer): boolean => b.length === 8 && b.equals(SSL_REQUEST);
/** What the far end said to that request. Only the one byte 'S' goes on. */
export const sslAnswer = (b: Buffer): 'yes' | 'no-tls' | 'not-db' => (b.length === 1 && b[0] === 0x53 ? 'yes' : b.length === 1 && b[0] === 0x4e ? 'no-tls' : 'not-db');
export const dbPort = (port: unknown): port is number => typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65535;
/** A name that leads somewhere on the internet has a dot in it. "postgres", "db", "redis" are the machines beside this one. */
export const dbHost = (host: unknown): host is string => typeof host === 'string' && (isIP(host) !== 0 || (HOST.test(host) && host.replace(/\.$/, '').includes('.')));

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };
const today = () => Math.floor(Date.now() / DAY);

/**
 * Takes a place in every count a new line needs. Null: taken. Else the word for what is used up; what was taken
 * before it is given back.
 */
export async function takeDbLine(who: [string, Limits][], to: string): Promise<'busy' | 'day' | 'places' | null> {
  const took: string[] = [];
  const back = async (why: 'busy' | 'day' | 'places') => { await Promise.all(took.map((k) => giveBack(k).catch(() => {}))); return why; };
  for (const [k, max] of who) {
    // The different databases first: a refusal there must not use up the day's lines.
    const key = `db-places:${k}:${today()}`, seen = (await getJson<string[]>(key)) ?? [];
    if (!seen.includes(to)) { if (seen.length >= max.places) return back('places'); await setJson(key, [...seen, to], DAY); }
    if (!(await take(`db-m:${k}`, max.minute, MIN))) return back('busy');
    took.push(`db-m:${k}`);
    if (!(await take(`db-d:${k}`, max.day, DAY))) return back('day');
    took.push(`db-d:${k}`);
  }
  if (!(await take('db-all', ALL_PER_DAY, DAY))) return back('busy');
  return null;
}
export const DB_LIMITS = { ANYBODY, ADMIN, ONE_ADDRESS };

/** For the browser tests only (POST /dev/reset-limits): the different databases of the day are forgotten; the counts go with resetCounters. */
export const resetDbLimits = async (): Promise<void> => { await dropValues('db-places:'); };

export async function pg(app: FastifyInstance) {
  if (config.dbRelay === 'off') return;
  const own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  const lookOwn = async (): Promise<void> => {
    await own.look().catch(() => {});
    setTimeout(() => void lookOwn(), own.known ? 3_600_000 : 60_000).unref();
  };
  await lookOwn();

  app.get('/pg', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let far: Socket | null = null, unlisten: (() => void) | null = null, held: string[] = [], busy = false, over = false, counted = true;
    /**
     * Where the line stands: 'wait' (no far end yet), 'ask' (the app's request for encryption is awaited), 'answer'
     * (the far end's one byte is awaited), 'hello' (the app's first TLS record is awaited), 'open'.
     */
    let at: 'wait' | 'ask' | 'answer' | 'hello' | 'open' = 'wait';
    let check: NodeJS.Timeout | undefined, quiet: NodeJS.Timeout | undefined, life: NodeJS.Timeout | undefined, late: NodeJS.Timeout | undefined;
    /** Adds to what was moved today; false when that is too much. */
    let mayCarry: (n: number) => Promise<boolean> = async () => true;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);

    /** Ends the line; `why` is a word the app has a sentence for. */
    const end = (why: string) => {
      if (over) return;
      over = true;
      clearTimeout(timer); clearInterval(check); clearTimeout(quiet); clearTimeout(life); clearTimeout(late);
      if (counted) { counted = false; bump(waiting, ip, -1); }
      for (const k of held) bump(open, k, -1);
      try { unlisten?.(); } catch { /* nothing to undo */ }
      far?.destroy();
      try { socket.close(4000, why); } catch { try { socket.terminate(); } catch { /* gone */ } }
    };
    const moved = () => { clearTimeout(quiet); quiet = setTimeout(() => end('quiet'), QUIET_MS); };

    bump(waiting, ip, 1);
    socket.on('error', () => end('protocol'));
    socket.on('close', () => end('closed'));
    if ((waiting.get(ip) ?? 0) > WAITING_PER_ADDRESS) return end('busy');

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
        const max = (await activeRole(s.userId)) === 'admin' ? ADMIN : config.dbRelay === 'all' ? ANYBODY : null;
        return max ? { userId: s.userId, deviceId: s.deviceId, max } : 'admins';
      };
      const s = await allowed();
      if (typeof s === 'string') return end(s);
      const admin = s.max === ADMIN;
      if (typeof host !== 'string' || !(admin || config.sshRelayPrivate ? isIP(host) || HOST.test(host) : dbHost(host))) return end('address');
      if (!dbPort(port)) return end('port');
      if (over) return;
      const to = `${host.toLowerCase().replace(/\.$/, '')}:${port}`;
      const who: [string, Limits][] = [[s.userId, s.max], ...(admin ? [] : [[`ip:${ip}`, ONE_ADDRESS] as [string, Limits]])];
      if (who.some(([k, max]) => (open.get(k) ?? 0) >= max.open) || (open.get('all') ?? 0) >= ALL_OPEN) return end('busy');
      held = [...who.map(([k]) => k), 'all'];
      for (const k of held) bump(open, k, 1);
      if (counted) { counted = false; bump(waiting, ip, -1); }
      clearTimeout(timer);
      if (!admin) life = setTimeout(() => end('long'), LIFE_MS);

      const found = await addresses(host);
      if (over) return;
      if (!found.length) return end('name');
      // Every address is checked, not only the one that is used: a name that leads inside as well is not a public one.
      const no = config.sshRelayPrivate ? null : barred(found, admin, own.known);
      if (no) return end(no);
      const dest = found.find((a) => isIP(a) === 4) ?? found[0];

      const full = await takeDbLine(who, to);
      if (over) return;
      if (full) { req.log.warn({ user: s.userId, why: full }, 'db line refused: too many'); return end(full); }
      if (!admin && !(await take(`db-to:${dest}`, TARGET_PER_MIN, MIN))) { req.log.warn({ user: s.userId }, 'db line refused: many lines to one address'); return end('crowded'); }
      if (!admin && !(await take(`db-to-d:${dest}`, TARGET_PER_DAY, DAY))) { req.log.warn({ user: s.userId }, 'db line refused: many lines to one address today'); return end('crowded'); }
      if (over) return;
      // A day's bytes, for each who counts, taken in pieces.
      let left = 0;
      mayCarry = async (n) => {
        if (n <= left) { left -= n; return true; }
        const piece = Math.max(SLAB, n);
        for (const [k, max] of who) if (!(await take(`db-b:${k}`, max.bytes, DAY, piece))) return false;
        left += piece - n;
        return true;
      };
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (typeof ok === 'string') end(ok); }).catch(() => { /* asked again in a minute */ }); }, CHECK_MS);
      await pool.query('INSERT INTO db_lines (user_id, target) VALUES ($1,$2)', [s.userId, lineMark(dest, port)]);
      if (over) return;

      const f = (far = connect({ host: dest, port, noDelay: true, keepAlive: true }));
      late = setTimeout(() => end('unreachable'), CONNECT_MS);
      f.on('connect', () => { clearTimeout(late); at = 'ask'; moved(); socket.send('{"t":"open"}'); });
      f.on('error', () => end(at === 'wait' ? 'unreachable' : at === 'open' ? 'closed' : 'not-db'));
      f.on('close', () => { clearTimeout(late); end(at === 'wait' ? 'unreachable' : at === 'open' ? 'closed' : 'not-db'); });
      let passing: Promise<void> = Promise.resolve();
      f.on('data', (b: Buffer) => {
        if (over) return;
        if (at === 'answer') {
          // The one byte, alone. It is not passed on: the app hears "tls" from here and starts its handshake.
          const is = sslAnswer(b);
          if (is !== 'yes') return end(is);
          clearTimeout(late);
          at = 'hello'; moved();
          socket.send('{"t":"tls"}');
          return;
        }
        // The far end spoke before its turn: whatever it is, it does not go to the app.
        if (at !== 'open') return end('not-db');
        moved();
        // In order, and the database waits while the day's count is asked and while the browser is slower than it.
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
        begin(b).catch((e) => { req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'db line failed'); end('error'); });
        return;
      }
      if (!isBinary || !far) return end('protocol');
      if (at === 'ask') {
        // The request for encryption, exactly, in one piece. Its answer must come soon.
        if (!sslRequest(b)) return end('protocol');
        at = 'answer';
        late = setTimeout(() => end('not-db'), ANSWER_MS);
        far.write(b);
        return;
      }
      if (at === 'hello') { if (!tlsHello(b)) return end('protocol'); at = 'open'; }
      // Before "open" and "tls" were said, the app has nothing to send.
      if (at !== 'open') return end('protocol');
      moved();
      upward = upward.then(async () => {
        if (over || !far) return;
        if (!(await mayCarry(b.length))) return end('much');
        if (over) return;
        if (!far.write(b)) socket.pause();
      }).catch(() => end('error'));
    });
  });
}

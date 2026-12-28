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
import { HOST, OwnAddresses, addresses, barred, lineMark, ownNames } from './ssh.js';

/**
 * The line of the Mail tool (Apps, Tools). A browser cannot open a connection to a mail server, so this passes the bytes
 * between the two, as ssh.ts does for the SSH client. The encryption (TLS) runs in the browser (crates/tls-wasm), and
 * the mail server's certificate is checked there: the password of the mailbox and the letters are never seen here.
 * What is kept, for 14 days, is which account opened a line, when, and a sealed mark of the mail server's address and
 * port (mail_lines; cli.ts, mail-who), for the day somebody complains about what came from this server's address.
 *
 * Something that connects to any address on request can be turned against others, so:
 *  - only accounts, on an approved device: every account with MAIL_RELAY=all, else only admins;
 *  - only the ports of mail programs: 993 and 143 (IMAP), 995 and 110 (POP3), 465 and 587 (sending, with a sign-in).
 *    Never 25, where mail servers talk to each other and nobody signs in;
 *  - only encrypted: until the app starts TLS, nothing of it passes but the few words that ask a mail server to start it
 *    (`before`). At 993, 995 and 465 not even those. So the app cannot send a password in the clear by mistake, and
 *    the line is of no use for talking plainly to whatever listens at such a port. (What follows the first record of
 *    a TLS handshake is not looked into: somebody with a program of their own could send that record and then go on
 *    in the clear. A mail server would have to play along, and they would reach nothing that TLS would not reach.);
 *  - only public addresses, and this server's own addresses only for admins, as in ssh.ts;
 *  - limits on connections at once, a minute and a day, on different servers a day, on what is carried, and tighter
 *    ones on sending. Per account and, wider, per address of the caller.
 *  - a line for sending carries one letter: it ends after five minutes or 40 MB, so one line is no mailing;
 *  - lines to a mailbox that end within seconds, one after another, are what guessing passwords looks like (this
 *    server cannot see the answer of the mail server). After two dozen of them in ten minutes the account's next ones each wait.
 *  - signing out, removing the device, a suspension or the end of the role ends the line.
 */
const FIRST_FRAME_MAX = 1024;
const AUTH_MS = 10_000, CONNECT_MS = 12_000, CHECK_MS = 60_000;
/** The app asks the mail server for a sign of life every two minutes. */
const QUIET_MS = 5 * 60_000;
const WAITING_PER_ADDRESS = 12;
/** Ports where TLS starts with the first byte, and those where the mail server speaks first and TLS is asked for. */
const TLS_PORTS = [993, 995, 465], START_PORTS = [143, 110, 587], SENDING = [465, 587];
interface Limits { open: number; minute: number; day: number; /** Different servers a day. */ places: number }
/** A mail program opens a line per mailbox and one for each letter it sends. */
const ANYBODY: Limits = { open: 6, minute: 20, day: 600, places: 16 }, ADMIN: Limits = { open: 12, minute: 40, day: 3000, places: 100 };
/** Several accounts behind one address (a family, an office) together. */
const ONE_ADDRESS: Limits = { open: 24, minute: 40, day: 2000, places: 40 };
/** Lines for sending, a day and for one account: a person's letters, not a mailing. */
const SENDING_PER_DAY = 150;
/** All lines together; many people share the mail servers of the big providers, so there is no limit per target. */
const ALL_OPEN = 400;
/** Bytes a day for one account, and of those towards a server that sends. */
const BYTES_PER_DAY = 2 * 1024 ** 3, SENT_PER_DAY = 300 * 1024 ** 2;
/** One line for sending: a letter with its files (the app takes 20 MB of files, a third more when written out). */
const SENT_PER_LINE = 40 * 1024 ** 2, SENDING_MS = 5 * 60_000;
/**
 * A line to a mailbox that lived this short and brought this little is "quick": a refused sign-in looks so, and so do
 * a test of the settings and a short POP3 visit. QUICK_MANY of them in QUICK_MS, and each further line to a mailbox
 * starts SLOW_MS after the one before; those that would wait longer than SLOW_WAIT_MS are refused.
 */
const QUICK_LIFE_MS = 8_000, QUICK_BYTES = 16 * 1024, QUICK_MANY = 24, QUICK_MS = 10 * 60_000, SLOW_MS = 10_000, SLOW_WAIT_MS = 30_000;
const HIGH = 1024 * 1024;
const DAY = 24 * 3_600_000;

/** What a mail program says before the encryption starts. One command in a frame, and nothing else unencrypted. */
const BEFORE = /^(?:EHLO [A-Za-z0-9.\-[\]:]{1,255}|STARTTLS|[A-Za-z0-9]{1,16} (?:CAPABILITY|STARTTLS)|CAPA|STLS)\r\n$/i;
/**
 * A frame of the app before TLS has begun: 'tls' is the first record of a TLS handshake (from then on everything
 * passes: it is encrypted), 'plain' one of the commands above, 'no' anything else.
 */
export function before(b: Buffer): 'tls' | 'plain' | 'no' {
  if (b.length >= 6 && b[0] === 0x16 && b[1] === 0x03 && b[2] <= 0x03 && b[5] === 0x01) return 'tls';
  return b.length <= 300 && BEFORE.test(b.toString('latin1')) ? 'plain' : 'no';
}
export const mailPort = (port: unknown): port is number => typeof port === 'number' && (TLS_PORTS.includes(port) || START_PORTS.includes(port));

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };
const carried = new Map<string, number>();
const started = new Map<string, { at: number; to: string }[]>();
function fits(who: string, to: string, max: Limits, now: number): boolean {
  const list = (started.get(who) ?? []).filter((x) => now - x.at < DAY);
  const places = new Set(list.map((x) => x.to)).add(to);
  return (open.get(who) ?? 0) < max.open && list.length < max.day && places.size <= max.places && list.filter((x) => now - x.at < 60_000).length < max.minute;
}
function count(who: string, to: string, now: number): void {
  started.set(who, [...(started.get(who) ?? []).filter((x) => now - x.at < DAY), { at: now, to }]);
}
const quick = new Map<string, number[]>(), slowNext = new Map<string, number>();
/** How long the account's next line to a mailbox has to wait, in ms; -1 when that is too long. Takes its turn. */
export function slowed(who: string, now: number): number {
  const list = (quick.get(who) ?? []).filter((at) => now - at < QUICK_MS);
  if (list.length) quick.set(who, list); else quick.delete(who);
  if (list.length < QUICK_MANY) { slowNext.delete(who); return 0; }
  const at = Math.max(now, slowNext.get(who) ?? 0);
  if (at - now > SLOW_WAIT_MS) return -1;
  slowNext.set(who, at + SLOW_MS);
  return at - now;
}
/** A line to a mailbox has ended: `life` ms after the mail server was reached, with `got` bytes from it. */
export function ended(who: string, life: number, got: number, now: number): void {
  if (life < QUICK_LIFE_MS && got < QUICK_BYTES) quick.set(who, [...(quick.get(who) ?? []).filter((at) => now - at < QUICK_MS), now]);
}
/** For the browser tests only, as resetRateLimits. */
export const resetMailLimits = (): void => { started.clear(); carried.clear(); quick.clear(); slowNext.clear(); };

export async function mail(app: FastifyInstance) {
  if (config.mailRelay === 'off') return;
  setInterval(() => { const now = Date.now(); for (const [k, l] of started) if (!l.some((x) => now - x.at < DAY)) started.delete(k); }, 3_600_000).unref();
  setInterval(() => carried.clear(), DAY).unref();
  setInterval(() => { const now = Date.now(); for (const [k, l] of quick) if (!l.some((at) => now - at < QUICK_MS)) { quick.delete(k); slowNext.delete(k); } }, QUICK_MS).unref();
  const own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  const lookOwn = async (): Promise<void> => {
    await own.look().catch(() => {});
    setTimeout(() => void lookOwn(), own.known ? 3_600_000 : 60_000).unref();
  };
  await lookOwn();

  app.get('/mail', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let far: Socket | null = null, unlisten: (() => void) | null = null, held: string[] = [], busy = false, over = false, counted = true, ready = false, tls = false, plainOk = false;
    /** Adds to what the account has moved today; false when that is too much. */
    let mayCarry = (_n: number, _out: boolean): boolean => true;
    let check: NodeJS.Timeout | undefined, quiet: NodeJS.Timeout | undefined, life: NodeJS.Timeout | undefined;
    /** For the count of quick lines: whose line to a mailbox this is, since when the mail server is there, what it sent. */
    let reader: string | null = null, since = 0, got = 0, sentHere = 0, sendingLine = false;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);

    /** Ends the line; `why` is a word the app has a sentence for. */
    const end = (why: string) => {
      if (over) return;
      over = true;
      clearTimeout(timer); clearInterval(check); clearTimeout(quiet); clearTimeout(life);
      if (reader && since) ended(reader, Date.now() - since, got, Date.now());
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
        const max = (await activeRole(s.userId)) === 'admin' ? ADMIN : config.mailRelay === 'all' ? ANYBODY : null;
        return max ? { userId: s.userId, deviceId: s.deviceId, max } : 'admins';
      };
      const s = await allowed();
      if (typeof s === 'string') return end(s);
      if (typeof host !== 'string' || !(isIP(host) || HOST.test(host))) return end('address');
      // The tests play the mail servers themselves, at ports of their own (never in production, see config.ts).
      const played = config.sshRelayPrivate && typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65535;
      if (!mailPort(port) && !played) return end('port');
      if (over) return;
      plainOk = START_PORTS.includes(port) || !mailPort(port);
      const sending = SENDING.includes(port as number);
      const now = Date.now(), to = `${host.toLowerCase().replace(/\.$/, '')}:${port}`;
      const who: [string, Limits][] = [[s.userId, s.max], ...(s.max === ADMIN ? [] : [[`ip:${ip}`, ONE_ADDRESS] as [string, Limits]])];
      const sent = `sent:${s.userId}`;
      if (!who.every(([k, max]) => fits(k, to, max, now)) || (open.get('all') ?? 0) >= ALL_OPEN
        || (sending && (started.get(sent) ?? []).filter((x) => now - x.at < DAY).length >= SENDING_PER_DAY)) {
        req.log.warn({ user: s.userId }, 'mail line refused: too many');
        return end('busy');
      }
      const wait = sending ? 0 : slowed(s.userId, now);
      if (wait < 0) { req.log.warn({ user: s.userId }, 'mail line refused: many quick lines'); return end('busy'); }
      sendingLine = sending;
      held = [...who.map(([k]) => k), 'all'];
      mayCarry = (n, out) => {
        const all = (carried.get(s.userId) ?? 0) + n; carried.set(s.userId, all);
        if (!out || !sending) return all <= BYTES_PER_DAY;
        const away = (carried.get(sent) ?? 0) + n; carried.set(sent, away);
        return all <= BYTES_PER_DAY && away <= SENT_PER_DAY;
      };
      for (const [k] of who) count(k, to, now);
      if (sending) count(sent, to, now);
      for (const k of held) bump(open, k, 1);
      if (counted) { counted = false; bump(waiting, ip, -1); }
      clearTimeout(timer);
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (typeof ok === 'string') end(ok); }).catch(() => { /* asked again in a minute */ }); }, CHECK_MS);

      const found = await addresses(host);
      if (over) return;
      if (!found.length) return end('name');
      // Every address is checked, not only the one that is used: a name that leads inside as well is not a public one.
      const no = config.sshRelayPrivate ? null : barred(found, s.max === ADMIN, own.known);
      if (no) return end(no);
      const dest = found.find((a) => isIP(a) === 4) ?? found[0];
      await pool.query('INSERT INTO mail_lines (user_id, target) VALUES ($1,$2)', [s.userId, lineMark(dest, port)]);
      if (over) return;

      if (wait > 0) { await new Promise((r) => setTimeout(r, wait)); if (over) return; }
      const f = (far = connect({ host: dest, port, noDelay: true, keepAlive: true }));
      const late = setTimeout(() => end('unreachable'), CONNECT_MS);
      f.on('connect', () => {
        clearTimeout(late); ready = true; moved(); socket.send('{"t":"open"}');
        if (sending) life = setTimeout(() => end('long'), SENDING_MS);
        else { reader = s.userId; since = Date.now(); }
      });
      f.on('error', () => end(ready ? 'closed' : 'unreachable'));
      f.on('close', () => { clearTimeout(late); end(ready ? 'closed' : 'unreachable'); });
      f.on('data', (b: Buffer) => {
        if (over) return;
        moved(); got += b.length;
        if (!mayCarry(b.length, false)) return end('much');
        // A browser that is slower than the mail server: that server waits.
        socket.send(b, () => { if (f.isPaused() && socket.bufferedAmount < HIGH / 2) f.resume(); });
        if (socket.bufferedAmount > HIGH) f.pause();
      });
      f.on('drain', () => socket.resume());
    };

    socket.on('message', (raw: unknown, isBinary: boolean) => {
      if (over) return;
      const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer);
      if (!busy) {
        busy = true;
        if (isBinary || b.length > FIRST_FRAME_MAX) return end('protocol');
        begin(b).catch((e) => { req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'mail line failed'); end('error'); });
        return;
      }
      // Bytes for the mail server, once it is there. The app waits for "open" too.
      if (!isBinary || !ready || !far) return end('protocol');
      if (!tls) {
        const is = before(b);
        if (is === 'no' || (is === 'plain' && !plainOk)) return end('protocol');
        if (is === 'tls') tls = true;
      }
      moved();
      if (sendingLine && (sentHere += b.length) > SENT_PER_LINE) return end('large');
      if (!mayCarry(b.length, true)) return end('much');
      if (!far.write(b)) socket.pause();
    });
  });
}

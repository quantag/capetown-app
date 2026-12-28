// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { BlockList, connect, isIP, type Socket } from 'node:net';
import { sessionFromToken } from './auth.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { pool } from './db.js';
import { listen } from './hub.js';
import { activeRole } from './mod.js';

/**
 * The line of the SSH client (Apps, Tools). A browser cannot open a connection to an SSH server, so this passes the
 * bytes between the two. SSH itself runs in the browser (crates/ssh-wasm): what goes through here is encrypted for the
 * server at the other end, and that server's key is checked in the browser. Passwords, keys and what is typed are never
 * seen here. What is kept, for 14 days, is which account opened a line, when, and a sealed mark of the address (ssh_lines):
 * when somebody complains about an address, the account can be found (cli.ts, ssh-who), but there is no list to read of
 * who has which servers.
 *
 * Something that connects to any address on request can be turned against others, so:
 *  - only accounts, on an approved device: every account with SSH_RELAY=all, else only admins (a role given on this
 *    server, which counts only with a passkey);
 *  - only public addresses: nothing on this machine, in its container network or behind it. The name is looked up once
 *    and the connection goes to the address that was checked;
 *  - at this server's own addresses only its SSH port for everybody (SSH_OWN_PORTS, closed while that is not set),
 *    with small numbers of its own; every other port there only for admins: an attempt from here comes from inside,
 *    past the firewall, and would reach what the firewall hides from outside;
 *  - only SSH servers: the other end speaks first, and until it has said "SSH-" not a byte of the caller is passed on.
 *    A database or a web server at that port gets nothing;
 *  - few connections at once, few new ones a minute and a day, and to few different servers a day, so it is no tool for
 *    trying passwords or searching the net. Counted per account and, wider, per address of the caller, and least of
 *    all for admins. Accounts are free, so there is also a limit per target over all accounts,
 *    counted by its address and not its name, and one for all lines together. Who runs into a limit is logged (the
 *    account, not where to), so that it can be suspended;
 *  - signing out, removing the device, a suspension or the end of the role ends the line.
 */
const FIRST_FRAME_MAX = 1024;
const AUTH_MS = 10_000, CONNECT_MS = 12_000, HELLO_MS = 12_000, CHECK_MS = 60_000;
/** An SSH server may say a few lines before its version. */
const HELLO_MAX = 8 * 1024;
/** The app asks the far end for a sign of life every 30 s. A line where nothing moves for this long is dead. */
const QUIET_MS = 5 * 60_000;
const WAITING_PER_ADDRESS = 10;
interface Limits { open: number; minute: number; day: number; /** Different servers a day. */ places: number }
const ADMIN: Limits = { open: 10, minute: 20, day: 1000, places: 200 }, ANYBODY: Limits = { open: 3, minute: 8, day: 60, places: 10 };
/** Several accounts behind one address (a family, an office) together. */
const ONE_ADDRESS: Limits = { open: 12, minute: 20, day: 200, places: 30 };
/** One target, and all lines together, over everybody but the admins. */
const ONE_TARGET: Limits = { open: 60, minute: 10, day: 100, places: 1 }, ALL_OPEN = 60;
/**
 * One account at this server's own SSH port. Its SSH server sees all of these as coming from one address, so what it
 * does against guessing (a ban after some wrong passwords) would hit everybody at once: the numbers stay small.
 */
const OWN_PORT: Limits = { open: 2, minute: 2, day: 30, places: 1 };
/** And all accounts that are no admins together there. */
const OWN_PORT_ALL: Limits = { open: 20, minute: 6, day: 30, places: 1 };
/** Bytes a day for one account: enough for terminals, and no free way out for everything else. */
const BYTES_PER_DAY = 2 * 1024 ** 3;
/** How much may wait for a slow browser before the far end is told to pause. */
const HIGH = 1024 * 1024;

const nowhere = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) nowhere.addSubnet(net, bits, 'ipv4');
// Of IPv6 only 2000::/3 is public; in it, the ranges that carry an IPv4 address inside (Teredo, 6to4) and the examples.
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) nowhere.addSubnet(net, bits, 'ipv6');
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');

/** Whether an address is one on the open internet. */
export function publicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return !nowhere.check(ip, 'ipv4');
  return v === 6 && !ip.includes('%') && global6.check(ip, 'ipv6') && !nowhere.check(ip, 'ipv6');
}

/** Whether the first bytes of the far end are those of an SSH server: 'more' means it cannot be told yet. */
export function sshHello(b: Buffer): 'yes' | 'no' | 'more' {
  const text = b.toString('latin1');
  for (let at = 0; ;) {
    const rest = text.slice(at);
    if (rest.startsWith('SSH-')) return 'yes';
    const end = rest.indexOf('\n');
    if (end < 0) return text.length > HELLO_MAX ? 'no' : 'more';
    at += end + 1;
  }
}

/** One way of writing for one address. */
export const plain = (ip: string): string => (isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname.slice(1, -1) : ip);

/**
 * The addresses of a name. Asked of the name servers directly and with an end: dns.lookup would wait in the few threads
 * that the rest of the server needs too, and it would read this machine's own list of hosts.
 */
export async function addresses(host: string): Promise<string[]> {
  return (await ask(host)).found;
}

/** `sure`: every question got an answer, be it "no such address". A name server that is silent or fails leaves it false. */
export interface Answer { found: string[]; sure: boolean }
async function ask(host: string): Promise<Answer> {
  if (isIP(host)) return { found: [plain(host)], sure: true };
  const r = new Resolver({ timeout: 3000, tries: 1 });
  let sure = true;
  const none = (e: NodeJS.ErrnoException): string[] => { if (e.code !== 'ENODATA' && e.code !== 'ENOTFOUND') sure = false; return []; };
  const [four, six] = await Promise.all([r.resolve4(host).catch(none), r.resolve6(host).catch(none)]);
  return { found: [...four, ...six.map(plain)], sure };
}

/**
 * Where this server itself is reached: its names and the addresses it is told. Addresses are only ever added, so an hour
 * in which a name server fails opens nothing. Until every name has been answered for once, `known` is null.
 */
export class OwnAddresses {
  private all: Set<string>;
  private open: Set<string>;
  constructor(private names: string[], told: string[], private asking: (host: string) => Promise<Answer> = ask) {
    this.all = new Set(told.map(plain));
    this.open = new Set(names);
  }
  async look(): Promise<void> {
    await Promise.all(this.names.map(async (n) => {
      const a = await this.asking(n);
      for (const x of a.found) this.all.add(x);
      if (a.sure) this.open.delete(n);
    }));
  }
  /** Names that no name server has answered for yet. */
  get missing(): string[] { return [...this.open]; }
  get known(): ReadonlySet<string> | null { return this.open.size || !this.all.size ? null : this.all; }
}
/**
 * Why these addresses are not connected to; null when they may be. `own`: this server's own addresses, null while they
 * are not known, and then nobody but an admin gets through. The reasons are told apart so that the app can say what to do.
 * `ownPort`: the port asked for is one that is open to everybody at the own addresses too (only the SSH client has such).
 */
export function barred(found: string[], admin: boolean, own: ReadonlySet<string> | null, ownPort = false): 'private' | 'own' | 'not-yet' | null {
  if (!found.every(publicAddress)) return 'private';
  if (admin) return null;
  if (!own) return 'not-yet';
  return !ownPort && found.some((a) => own.has(a)) ? 'own' : null;
}
/** This machine's own name for itself is left out: it is no public address, and some name servers never answer for it. */
export const ownNames = (): string[] => [...new Set([config.publicUrl, config.livekit.url, ...config.infoOrigins, ...config.corsOrigins].filter((u) => URL.canParse(u)).map((u) => new URL(u).hostname.replace(/^\[|\]$/g, '')))].filter((n) => n && n !== 'localhost');

export const LINES_DAYS = 14;
/** The sealed mark of an address. The key is not in the database, so a copy of that alone does not give the addresses away. */
export const lineMark = (ip: string, port: number): Buffer =>
  createHmac('sha256', createHmac('sha256', config.livekit.apiSecret).update('capetown ssh lines').digest()).update(`${plain(ip)} ${port}`).digest();

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };
const DAY = 24 * 3_600_000;
const carried = new Map<string, number>();
const started = new Map<string, { at: number; to: string }[]>();
/** Whether one more connection fits the limits. Counted with `count` once everything has said yes. */
function fits(who: string, to: string, max: Limits, now: number): boolean {
  const list = (started.get(who) ?? []).filter((x) => now - x.at < DAY);
  const places = new Set(list.map((x) => x.to)).add(to);
  return (open.get(who) ?? 0) < max.open && list.length < max.day && places.size <= max.places && list.filter((x) => now - x.at < 60_000).length < max.minute;
}
/** For the browser tests only, as resetRateLimits. */
export const resetSshLimits = (): void => { started.clear(); carried.clear(); };
function count(who: string, to: string, now: number): void {
  started.set(who, [...(started.get(who) ?? []).filter((x) => now - x.at < DAY), { at: now, to }]);
}

export const HOST = /^(?=.{1,253}$)[a-z0-9_]([a-z0-9_-]{0,62})(\.[a-z0-9_]([a-z0-9_-]{0,62}))*\.?$/i;

export async function ssh(app: FastifyInstance) {
  if (config.sshRelay === 'off') return;
  setInterval(() => { const now = Date.now(); for (const [k, l] of started) if (!l.some((x) => now - x.at < DAY)) started.delete(k); }, 3_600_000).unref();

  setInterval(() => carried.clear(), DAY).unref();
  const own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  // Every hour, and every minute as long as something is not known.
  const lookOwn = async (): Promise<void> => {
    await own.look().catch(() => {});
    if (!own.known) app.log.warn({ names: own.missing }, 'ssh: own addresses not known yet, only admins can connect');
    setTimeout(() => void lookOwn(), own.known ? 3_600_000 : 60_000).unref();
  };
  await lookOwn();

  app.get('/ssh', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let far: Socket | null = null, unlisten: (() => void) | null = null, held: string[] = [], busy = false, ended = false, counted = true, ready = false, greeted = false;
    /** Adds to what the account has moved today; false when that is too much. Admins have no such limit. */
    let mayCarry = (_n: number): boolean => true;
    let check: NodeJS.Timeout | undefined, quiet: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);

    /** Ends the line; `why` is a word the app has a sentence for. */
    const end = (why: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer); clearInterval(check); clearTimeout(quiet);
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
      /** The account and its limits, if it may use this at this moment. */
      const allowed = async () => {
        const s = await sessionFromToken(token);
        if (!s?.deviceId || s.bare || s.linked || s.suspended) return null;
        const { rows } = await pool.query('SELECT cert IS NOT NULL AS ok FROM devices WHERE id=$1', [s.deviceId]);
        if (!rows[0]?.ok) return null;
        const max = (await activeRole(s.userId)) === 'admin' ? ADMIN : config.sshRelay === 'all' ? ANYBODY : null;
        return max && { userId: s.userId, deviceId: s.deviceId, max };
      };
      const s = await allowed();
      if (!s) return end('unauthorized');
      if (typeof host !== 'string' || !(isIP(host) || HOST.test(host)) || !Number.isInteger(port) || (port as number) < 1 || (port as number) > 65535) return end('address');
      if (ended) return;
      const now = Date.now(), to = `${host.toLowerCase().replace(/\.$/, '')}:${port as number}`;
      const who: [string, Limits][] = s.max === ADMIN ? [[s.userId, ADMIN]] : [[s.userId, s.max], [`ip:${ip}`, ONE_ADDRESS]];
      if (!who.every(([k, max]) => fits(k, to, max, now))) {
        req.log.warn({ user: s.userId }, 'ssh line refused: too many');
        return end('busy');
      }
      held = who.map(([k]) => k);
      if (s.max !== ADMIN) mayCarry = (n) => { const all = (carried.get(s.userId) ?? 0) + n; carried.set(s.userId, all); return all <= BYTES_PER_DAY; };
      for (const k of held) { count(k, to, now); bump(open, k, 1); }
      if (counted) { counted = false; bump(waiting, ip, -1); }
      clearTimeout(timer);
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (!ok) end('unauthorized'); }).catch(() => { /* asked again in a minute */ }); }, CHECK_MS);

      const admin = s.max === ADMIN;
      let shut: string | undefined;
      const found = await addresses(host);
      if (ended) return;
      if (!found.length) return end('name');
      // Every address is checked, not only the one that is used: a name that leads inside as well is not a public one.
      const no = config.sshRelayPrivate ? null : barred(found, admin, own.known, config.sshOwnPorts.includes(port as number));
      if (no) return end(no);
      const dest = found.find((a) => isIP(a) === 4) ?? found[0];
      if (!admin) {
        if (own.known && found.some((a) => own.known!.has(a))) {
          const mine = `own:${s.userId}`, t = Date.now();
          if (!fits(mine, 'own', OWN_PORT, t) || !fits('own', 'own', OWN_PORT_ALL, t)) {
            req.log.warn({ user: s.userId }, 'ssh line refused: too many to this server itself');
            return end('own-busy');
          }
          for (const k of [mine, 'own']) { count(k, 'own', t); held.push(k); bump(open, k, 1); }
          // Its SSH server sees one address for everybody here and may shut it out after wrong passwords of anybody.
          shut = 'own-shut';
        }
        const target = `to:${dest}`;
        if (!fits(target, dest, ONE_TARGET, Date.now()) || (open.get('all') ?? 0) >= ALL_OPEN) {
          req.log.warn({ user: s.userId }, 'ssh line refused: too many to one target or in all');
          return end('busy');
        }
        count(target, dest, Date.now());
        for (const k of [target, 'all']) { held.push(k); bump(open, k, 1); }
      }
      await pool.query('INSERT INTO ssh_lines (user_id, target) VALUES ($1,$2)', [s.userId, lineMark(dest, port as number)]);
      if (ended) return;

      const f = (far = connect({ host: dest, port: port as number, noDelay: true, keepAlive: true }));
      let hello: Buffer | null = Buffer.alloc(0);
      let late = setTimeout(() => end(shut ?? 'unreachable'), CONNECT_MS);
      f.on('connect', () => { clearTimeout(late); late = setTimeout(() => end('not-ssh'), HELLO_MS); moved(); });
      f.on('error', () => end(ready ? 'closed' : shut ?? 'unreachable'));
      f.on('close', () => { clearTimeout(late); end(ready ? 'closed' : 'not-ssh'); });
      const pass = (b: Buffer) => {
        moved();
        if (!mayCarry(b.length)) return end('much');
        // A browser that is slower than the server at the other end: that server waits.
        socket.send(b, () => { if (f.isPaused() && socket.bufferedAmount < HIGH / 2) f.resume(); });
        if (socket.bufferedAmount > HIGH) f.pause();
      };
      f.on('data', (b: Buffer) => {
        if (ended) return;
        if (!hello) return pass(b);
        hello = Buffer.concat([hello, b]);
        const is = sshHello(hello);
        if (is === 'no') return end('not-ssh');
        if (is === 'more') return;
        const all = hello;
        hello = null; ready = true;
        clearTimeout(late);
        socket.send('{"t":"open"}');
        pass(all);
      });
      f.on('drain', () => socket.resume());
    };

    socket.on('message', (raw: unknown, isBinary: boolean) => {
      if (ended) return;
      const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer);
      if (!busy) {
        busy = true;
        if (isBinary || b.length > FIRST_FRAME_MAX) return end('protocol');
        begin(b).catch((e) => { req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'ssh line failed'); end('error'); });
        return;
      }
      // Bytes for the far end, only once it has shown that it is an SSH server. The app waits for "open" too.
      if (!isBinary || !ready || !far) return end('protocol');
      // The app's own greeting comes first and in one piece.
      if (!greeted && !b.toString('latin1', 0, 8).startsWith('SSH-2.0-')) return end('protocol');
      greeted = true;
      moved();
      if (!mayCarry(b.length)) return end('much');
      if (!far.write(b)) socket.pause();
    });
  });
}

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
import { addresses, barred, HOST, lineMark, OwnAddresses, ownNames } from './ssh.js';

/**
 * The line to a person's own OpenVPN server, for the SSH client in Apps, Tools: a server that is reachable only inside
 * a VPN. The OpenVPN client runs in the browser (crates/vpn-wasm) with a small network stack of its own, and the SSH
 * session runs inside its tunnel. This passes the packets between the browser and the VPN server, over TCP. The
 * profile, its keys, a user name and password, and everything in the tunnel are never seen here: the browser checks
 * the VPN server's certificate against the authority of the profile, so this relay in the middle cannot read or
 * change what passes. What is kept, for 14 days, is which account opened a line, when, and a sealed mark of the
 * VPN server's address (vpn_lines; cli.ts, vpn-who).
 *
 * The gate is that of the SSH line (ssh.ts): accounts on an approved device (every account with VPN_RELAY=all, else
 * admins), public addresses only, this server's own addresses only for admins, an end when the device is signed out,
 * removed or suspended.
 *
 * Unlike SSH, here the caller speaks first. So:
 *  - the first thing passed on is exactly one packet, at most 1100 bytes, that begins as OpenVPN's first packet of a
 *    client does (opcode 7 or 10), and then nothing until the far end has answered with a packet that begins as a
 *    server's answer does (opcode 8), within 10 s. A web or mail server at that port never gives that answer;
 *  - a line that ends before that answer counts several times against the limits, so this is no tool to try ports;
 *  - after it, in both directions, only whole packets that begin with one of OpenVPN's opcodes pass, of a size a VPN
 *    packet can have;
 *  - never to the ports of mail servers.
 * What that filter is and is not: it keeps this relay from talking to a server that never asked for OpenVPN. It does
 * not stop two parties who agree, since anything can be dressed in those opcodes. The real limits are therefore the
 * gate, the caps below and the kept mark: few lines at a time, a line ends after some hours or when nothing moves,
 * and each account may move only so many bytes a day. They are set by environment and start low, because the use is
 * terminals behind a VPN and this server carries other things too.
 *
 * The counters live in this process, as those of the SSH and Mail lines do: with several nodes each counts for itself.
 */
const FIRST_FRAME_MAX = 1024, RESET_MAX = 1100, PACKET_MAX = 1700;
const AUTH_MS = 10_000, CONNECT_MS = 12_000, ANSWER_MS = 10_000, CHECK_MS = 60_000;
/** An OpenVPN client sends a sign of life at least every minute. A line where nothing moves for this long is dead. */
const QUIET_MS = 3 * 60_000;
const WAITING_PER_ADDRESS = 10;
/** A line that ended before the far end answered as an OpenVPN server counts this many times. */
const NO_ANSWER_COUNTS = 4;
interface Limits { open: number; minute: number; day: number; /** Different VPN servers a day. */ places: number }
const ADMIN: Limits = { open: 6, minute: 20, day: 500, places: 50 };
const anybody = (): Limits => ({ open: config.vpnLines, minute: 6, day: 60, places: 5 });
const ONE_ADDRESS: Limits = { open: 8, minute: 12, day: 150, places: 15 };
const ONE_TARGET: Limits = { open: 40, minute: 10, day: 200, places: 1 }, ALL_OPEN = 40;
const HIGH = 1024 * 1024;
/** Mail is not sent or fetched through this. */
const NEVER = new Set([25, 110, 143, 465, 587, 993, 995]);

/** The opcodes of OpenVPN packets: the first five bits of a packet. */
const OPCODES = new Set([3, 4, 5, 6, 7, 8, 9, 10, 11]);
/** Whether these bytes are exactly one packet, with its length before it, that begins with one of these opcodes. */
export function onePacket(b: Buffer, opcodes: number[], max: number): boolean {
  return b.length >= 3 && b.length - 2 <= max && b.readUInt16BE(0) === b.length - 2 && opcodes.includes(b[2] >> 3);
}
/**
 * Follows a stream of packets, each with its length in two bytes before it, as it comes in pieces of any size, and says
 * whether every packet so far begins with an OpenVPN opcode and has a size a VPN packet can have. Keeps no packet.
 */
export class Packets {
  /** Bytes of the present packet still to come, whether its first byte is among them, and the first byte of a length that is half read (or -1). */
  private left = 0;
  private fresh = false;
  private head = -1;
  take(b: Buffer): boolean {
    for (let at = 0; at < b.length;) {
      if (this.left > 0) {
        if (this.fresh) { if (!OPCODES.has(b[at] >> 3)) return false; this.fresh = false; }
        const n = Math.min(this.left, b.length - at);
        at += n; this.left -= n;
        continue;
      }
      if (this.head < 0) { this.head = b[at++]; continue; }
      const len = (this.head << 8) | b[at++];
      this.head = -1;
      if (len < 1 || len > PACKET_MAX) return false;
      this.left = len; this.fresh = true;
    }
    return true;
  }
}

const open = new Map<string, number>(), waiting = new Map<string, number>();
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };
const DAY = 24 * 3_600_000;
const carried = new Map<string, number>();
const started = new Map<string, { at: number; to: string }[]>();
function fits(who: string, to: string, max: Limits, now: number): boolean {
  const list = (started.get(who) ?? []).filter((x) => now - x.at < DAY);
  const places = new Set(list.map((x) => x.to)).add(to);
  return (open.get(who) ?? 0) < max.open && list.length < max.day && places.size <= max.places && list.filter((x) => now - x.at < 60_000).length < max.minute;
}
function count(who: string, to: string, now: number, times = 1): void {
  started.set(who, [...(started.get(who) ?? []).filter((x) => now - x.at < DAY), ...Array.from({ length: times }, () => ({ at: now, to }))]);
}
/** For the browser tests only. */
export const resetVpnLimits = (): void => { started.clear(); carried.clear(); };

export async function vpn(app: FastifyInstance) {
  if (config.vpnRelay === 'off') return;
  setInterval(() => { const now = Date.now(); for (const [k, l] of started) if (!l.some((x) => now - x.at < DAY)) started.delete(k); }, 3_600_000).unref();
  setInterval(() => carried.clear(), DAY).unref();
  const own = new OwnAddresses(ownNames(), config.sshOwnAddresses);
  const lookOwn = async (): Promise<void> => {
    await own.look().catch(() => {});
    setTimeout(() => void lookOwn(), own.known ? 3_600_000 : 60_000).unref();
  };
  await lookOwn();

  app.get('/vpn', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let far: Socket | null = null, unlisten: (() => void) | null = null, held: string[] = [], busy = false, ended = false, counted = true;
    /** 'reset': the far end is connected and the caller's first packet is awaited; 'answer': it went out; 'open': the far end answered as an OpenVPN server. */
    let state: 'begin' | 'reset' | 'answer' | 'open' = 'begin';
    let mayCarry = (_n: number): boolean => true;
    let noAnswer: (() => void) | null = null;
    let check: NodeJS.Timeout | undefined, quiet: NodeJS.Timeout | undefined, late: NodeJS.Timeout | undefined, whole: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => end('timeout'), AUTH_MS);
    const out = new Packets(), back = new Packets();

    const end = (why: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer); clearInterval(check); clearTimeout(quiet); clearTimeout(late); clearTimeout(whole);
      if (counted) { counted = false; bump(waiting, ip, -1); }
      for (const k of held) bump(open, k, -1);
      // The far end was reached and never answered as an OpenVPN server: that was a try at a port.
      if (state === 'reset' || state === 'answer') noAnswer?.();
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
      const allowed = async () => {
        const s = await sessionFromToken(token);
        if (!s?.deviceId || s.bare || s.linked || s.suspended) return null;
        const { rows } = await pool.query('SELECT cert IS NOT NULL AS ok FROM devices WHERE id=$1', [s.deviceId]);
        if (!rows[0]?.ok) return null;
        const admin = (await activeRole(s.userId)) === 'admin';
        return admin || config.vpnRelay === 'all' ? { userId: s.userId, deviceId: s.deviceId, admin, max: admin ? ADMIN : anybody() } : 'admins' as const;
      };
      const s = await allowed();
      if (!s) return end('unauthorized');
      if (s === 'admins') return end('admins');
      if (typeof host !== 'string' || !(isIP(host) || HOST.test(host)) || !Number.isInteger(port) || (port as number) < 1 || (port as number) > 65535) return end('address');
      if (NEVER.has(port as number)) return end('port');
      if (ended) return;
      const now = Date.now(), to = `${host.toLowerCase().replace(/\.$/, '')}:${port as number}`;
      const who: [string, Limits][] = s.admin ? [[s.userId, ADMIN]] : [[s.userId, s.max], [`ip:${ip}`, ONE_ADDRESS]];
      if (!who.every(([k, max]) => fits(k, to, max, now))) {
        req.log.warn({ user: s.userId }, 'vpn line refused: too many');
        return end('busy');
      }
      held = who.map(([k]) => k);
      if (!s.admin) mayCarry = (n) => { const all = (carried.get(s.userId) ?? 0) + n; carried.set(s.userId, all); return all <= config.vpnBytesPerDay; };
      if (!mayCarry(0)) { held = []; return end('much'); }
      for (const k of held) { count(k, to, now); bump(open, k, 1); }
      noAnswer = () => { for (const [k] of who) count(k, to, Date.now(), NO_ANSWER_COUNTS - 1); };
      if (counted) { counted = false; bump(waiting, ip, -1); }
      clearTimeout(timer);
      unlisten = listen(s.deviceId, (e) => { if (e.t === 'revoked' || e.t === 'suspended') end('unauthorized'); });
      check = setInterval(() => { allowed().then((ok) => { if (!ok || ok === 'admins') end('unauthorized'); }).catch(() => { /* asked again in a minute */ }); }, CHECK_MS);

      const found = await addresses(host);
      if (ended) return;
      if (!found.length) return end('name');
      const no = config.sshRelayPrivate ? null : barred(found, s.admin, own.known);
      if (no) return end(no);
      const dest = found.find((a) => isIP(a) === 4) ?? found[0];
      if (!s.admin) {
        const target = `to:${dest}:${port as number}`;
        if (!fits(target, dest, ONE_TARGET, Date.now()) || (open.get('all') ?? 0) >= ALL_OPEN) {
          req.log.warn({ user: s.userId }, 'vpn line refused: too many to one target or in all');
          return end('busy');
        }
        count(target, dest, Date.now());
        for (const k of [target, 'all']) { held.push(k); bump(open, k, 1); }
      }
      await pool.query('INSERT INTO vpn_lines (user_id, target) VALUES ($1,$2)', [s.userId, lineMark(dest, port as number)]);
      if (ended) return;

      const f = (far = connect({ host: dest, port: port as number, noDelay: true, keepAlive: true }));
      late = setTimeout(() => end('unreachable'), CONNECT_MS);
      let first: Buffer | null = Buffer.alloc(0), bytes = 0;
      f.on('connect', () => {
        clearTimeout(late); moved();
        state = 'reset';
        // The caller has this long to send its one packet and get the answer.
        late = setTimeout(() => end('not-vpn'), ANSWER_MS);
        whole = setTimeout(() => end('long'), config.vpnHours * 3_600_000);
        socket.send('{"t":"open"}');
      });
      f.on('error', () => end(state === 'open' ? 'closed' : state === 'begin' ? 'unreachable' : 'not-vpn'));
      f.on('close', () => { req.log.info({ user: s.userId, bytes }, 'vpn line ended'); end(state === 'open' ? 'closed' : 'not-vpn'); });
      const pass = (b: Buffer) => {
        moved();
        bytes += b.length;
        if (!mayCarry(b.length)) return end('much');
        socket.send(b, () => { if (f.isPaused() && socket.bufferedAmount < HIGH / 2) f.resume(); });
        if (socket.bufferedAmount > HIGH) f.pause();
      };
      f.on('data', (b: Buffer) => {
        if (ended) return;
        if (!back.take(b)) return end(state === 'open' ? 'protocol' : 'not-vpn');
        if (state === 'open') return pass(b);
        // Nothing before the caller's packet, and then first of all a server's answer to it (opcode 8).
        if (state !== 'answer' || !first) return end('not-vpn');
        first = Buffer.concat([first, b]);
        if (first.length < 3) return;
        if (first[2] >> 3 !== 8) return end('not-vpn');
        const all = first;
        first = null; state = 'open';
        clearTimeout(late);
        socket.send('{"t":"vpn"}');
        pass(all);
      });
      f.on('drain', () => socket.resume());
      mayPass = (b: Buffer) => { bytes += b.length; return mayCarry(b.length); };
    };
    let mayPass = (_b: Buffer): boolean => true;

    socket.on('message', (raw: unknown, isBinary: boolean) => {
      if (ended) return;
      const b = Buffer.isBuffer(raw) ? raw : Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer);
      if (!busy) {
        busy = true;
        if (isBinary || b.length > FIRST_FRAME_MAX) return end('protocol');
        begin(b).catch((e) => { req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'vpn line failed'); end('error'); });
        return;
      }
      if (!isBinary || !far || state === 'begin') return end('protocol');
      if (state === 'reset') {
        // Exactly one packet, as an OpenVPN client begins (opcode 7, or 10 with a key of its own).
        if (!onePacket(b, [7, 10], RESET_MAX) || !out.take(b)) return end('protocol');
        state = 'answer';
      } else if (state === 'answer') return end('protocol'); // nothing more before the far end has answered
      else if (!out.take(b)) return end('protocol');
      moved();
      if (!mayPass(b)) return end('much');
      if (!far.write(b)) socket.pause();
    });
  });
}

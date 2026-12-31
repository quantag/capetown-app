// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { sessionFromToken } from './auth.js';
import { markGone, listen, markSeen } from './hub.js';
import { pool } from './db.js';
import { callerAddress } from './caller.js';
import { config } from './config.js';
import { countSockets } from './node.js';
import { giveBack, take } from './shared.js';
import { beat, goodTz } from './screentime.js';

/**
 * WebSocket: the client authenticates with its session token in the first frame,
 * then receives wake-up events ({t:'inbox'} etc.) and pulls ciphertext over REST.
 *
 * Everything a client sends here is hostile until proven otherwise, and this endpoint is reachable without
 * signing in. Rules:
 *  - a frame must be a JSON object with a known `t`; anything else closes that one connection;
 *  - nothing thrown while handling a frame may leave the handler: it closes that connection and is logged;
 *  - before sign-in: one small frame, ten seconds, and a limit of open connections per address;
 *  - after sign-in: only pings, at a sane rate.
 */
const AUTH_FRAME_MAX = 512;       // bytes; a token is far shorter
const FRAME_MAX = 256;            // bytes, after sign-in (a ping)
const FRAMES_PER_MINUTE = 120;    // after sign-in; the app pings a few times a minute
const UNAUTH_PER_ADDRESS = 20;    // open connections of one address that have not signed in yet
const PER_ADDRESS = 200;          // open connections of one address in all, on one node
/** A connection has ten seconds to sign in; the shared count of those that have not starts again after this long. */
const UNAUTH_WINDOW_MS = 15_000;
const unauth = new Map<string, number>(), open = new Map<string, number>();
let sockets = 0;
countSockets(() => sockets);
const bump = (m: Map<string, number>, k: string, d: number) => { const n = (m.get(k) ?? 0) + d; if (n > 0) m.set(k, n); else m.delete(k); };

export async function ws(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, (socket, req) => {
    const ip = callerAddress(req.ip);
    let unlisten: (() => void) | null = null;
    let deviceId: string | null = null;
    let userId = '';
    let inUse = false, tz = 0; // what this connection last said about the app being in use (screentime.ts)
    let token = '';
    let checkedAt = 0;
    let counted = true;       // still counted as "not signed in" for its address
    // The same count over all API nodes (shared.ts), so that more nodes do not mean more such connections for one
    // address. A connection is in it from its start until it signs in or closes; the count forgets by itself what
    // a node that stopped could not take back.
    let everywhere: 'asking' | 'in' | 'out' = 'asking';
    const leaveCount = () => { if (everywhere === 'in') giveBack(`ws-unauth:${ip}`).catch(() => {}); everywhere = 'out'; };
    let busy = false;         // the sign-in frame is being checked
    let windowStart = Date.now(), frames = 0;
    const shut = (code: number, why: string) => { try { socket.close(code, why); } catch { try { socket.terminate(); } catch { /* gone */ } } };
    const send = (o: object) => { try { if (socket.readyState === 1) socket.send(JSON.stringify(o)); } catch { /* gone */ } };

    bump(open, ip, 1); bump(unauth, ip, 1); sockets++;
    if ((unauth.get(ip) ?? 0) > UNAUTH_PER_ADDRESS || (open.get(ip) ?? 0) > PER_ADDRESS) shut(1013, 'too many connections');
    else take(`ws-unauth:${ip}`, UNAUTH_PER_ADDRESS, UNAUTH_WINDOW_MS).then((ok) => {
      if (!ok) { everywhere = 'out'; return shut(1013, 'too many connections'); }
      // Signed in or closed while this was asked: it is not counted any more.
      if (everywhere === 'out') giveBack(`ws-unauth:${ip}`).catch(() => {}); else everywhere = 'in';
    }, () => {});
    const timer = setTimeout(() => shut(4001, 'auth timeout'), 10_000);

    // A protocol error on the socket (bad frame, too large) must not become an uncaught 'error' event.
    socket.on('error', () => shut(1002, 'protocol error'));

    const handle = async (raw: unknown, isBinary: boolean) => {
      const size = Buffer.isBuffer(raw) ? raw.length : Array.isArray(raw) ? raw.reduce((n, b) => n + b.length, 0) : raw instanceof ArrayBuffer ? raw.byteLength : Infinity;
      if (isBinary || size > (deviceId ? FRAME_MAX : AUTH_FRAME_MAX)) return shut(4000, 'bad frame');
      let msg: unknown;
      try {
        msg = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : Buffer.concat(raw as Buffer[]).toString('utf8'));
      } catch {
        return shut(4000, 'bad json');
      }
      if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) return shut(4000, 'bad frame');
      const t = (msg as { t?: unknown }).t;
      if (!deviceId) {
        // The one frame allowed before sign-in.
        const tok = (msg as { token?: unknown }).token;
        if (busy || t !== 'auth' || typeof tok !== 'string' || tok.length < 16 || tok.length > 256) return shut(4001, 'unauthorized');
        busy = true;
        const s = await sessionFromToken(tok);
        if (!s?.deviceId || s.bare || s.linked) return shut(4001, 'unauthorized');
        if (s.suspended) return shut(4004, 'suspended');
        if (socket.readyState !== 1) return;
        clearTimeout(timer);
        deviceId = s.deviceId;
        userId = s.userId;
        token = tok;
        checkedAt = Date.now();
        if (counted) { counted = false; bump(unauth, ip, -1); leaveCount(); }
        markSeen(deviceId);
        await pool.query('UPDATE devices SET last_seen=now() WHERE id=$1', [deviceId]);
        // A revoked device is disconnected at once (the event comes through Redis from any instance).
        unlisten = listen(deviceId, (event) => (event.t === 'revoked' ? shut(4003, 'revoked') : event.t === 'suspended' ? shut(4004, 'suspended') : send(event)));
        send({ t: 'ready' });
        send({ t: 'inbox' });
        return;
      }
      const now = Date.now();
      if (now - windowStart > 60_000) { windowStart = now; frames = 0; }
      if (++frames > FRAMES_PER_MINUTE) return shut(1008, 'too many frames');
      if (t !== 'ping') return shut(4000, 'bad frame');
      // Re-check the session now and then, so sign-out, expiry and revocation also end the socket.
      if (now - checkedAt > 60_000) {
        checkedAt = now;
        const again = await sessionFromToken(token);
        if (!again) return shut(4001, 'unauthorized');
        if (again.suspended) return shut(4004, 'suspended');
      }
      markSeen(deviceId);
      // Screen time. A window that was not in use and still is not has nothing to say: another one of the same device may be.
      const on = config.screenTime && (msg as { on?: unknown }).on === true;
      if (on || inUse) {
        tz = goodTz((msg as { tz?: unknown }).tz);
        beat(userId, deviceId, on, tz);
        inUse = on;
      }
      send({ t: 'pong' });
    };

    socket.on('message', (raw: unknown, isBinary: boolean) => {
      // Whatever goes wrong with one frame ends this one connection, never the process.
      handle(raw, isBinary).catch((e) => {
        // "Not now" after the database came back from a copy, or before it did (auth.ts): no fault and no log line.
        // 4005 tells the app that it is the first of the two, and it then comes back rarely.
        if (e?.code === 'RESTORED') return shut(4005, 'restored');
        if (e?.code === 'EMPTY_DATABASE') return shut(1013, 'not now');
        req.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'websocket frame failed; connection closed');
        shut(1011, 'error');
      });
    });
    socket.on('close', () => {
      clearTimeout(timer);
      bump(open, ip, -1); sockets--;
      if (counted) { counted = false; bump(unauth, ip, -1); }
      leaveCount();
      if (deviceId && inUse) { inUse = false; beat(userId, deviceId, false, tz); }
      // "Last seen" is the moment the device went away.
      if (deviceId) pool.query('UPDATE devices SET last_seen=now() WHERE id=$1', [deviceId]).catch(() => {});
      try { unlisten?.(); } catch { /* nothing to undo */ }
      // Without this the device counted as online for a minute after closing the app, and a message in that
      // minute was never pushed.
      if (deviceId) { try { markGone(deviceId); } catch { /* redis away */ } }
    });
  });
}

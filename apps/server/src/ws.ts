// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FastifyInstance } from 'fastify';
import { sessionFromToken } from './auth.js';
import { markGone, listen, markSeen } from './hub.js';
import { pool } from './db.js';

/**
 * WebSocket: the client authenticates with its session token in the first frame,
 * then receives wake-up events ({t:'inbox'} etc.) and pulls ciphertext over REST.
 */
export async function ws(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, (socket) => {
    let unlisten: (() => void) | null = null;
    let deviceId: string | null = null;
    let token = '';
    let checkedAt = 0;
    const timer = setTimeout(() => socket.close(4001, 'auth timeout'), 10_000);

    socket.on('message', async (raw: Buffer) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return socket.close(4000, 'bad json');
      }
      if (msg.t === 'auth' && !deviceId) {
        const s = await sessionFromToken(msg.token);
        if (!s?.deviceId || s.bare || s.linked) return socket.close(4001, 'unauthorized');
        if (s.suspended) return socket.close(4004, 'suspended');
        clearTimeout(timer);
        deviceId = s.deviceId;
        token = msg.token;
        checkedAt = Date.now();
        markSeen(deviceId);
        await pool.query('UPDATE devices SET last_seen=now() WHERE id=$1', [deviceId]);
        // A revoked device is disconnected at once (the event comes through Redis from any instance).
        unlisten = listen(deviceId, (event) => (event.t === 'revoked' ? socket.close(4003, 'revoked') : event.t === 'suspended' ? socket.close(4004, 'suspended') : socket.send(JSON.stringify(event))));
        socket.send(JSON.stringify({ t: 'ready' }));
        socket.send(JSON.stringify({ t: 'inbox' }));
      } else if (msg.t === 'ping' && deviceId) {
        // Re-check the session now and then, so sign-out, expiry and revocation also end the socket.
        if (Date.now() - checkedAt > 60_000) {
          checkedAt = Date.now();
          const again = await sessionFromToken(token);
          if (!again) return socket.close(4001, 'unauthorized');
          if (again.suspended) return socket.close(4004, 'suspended');
        }
        markSeen(deviceId);
        socket.send(JSON.stringify({ t: 'pong' }));
      }
    });
    socket.on('close', () => {
      clearTimeout(timer);
      // "Last seen" is the moment the device went away.
      if (deviceId) pool.query('UPDATE devices SET last_seen=now() WHERE id=$1', [deviceId]).catch(() => {});
      unlisten?.();
      // Without this the device counted as online for a minute after closing the app, and a message in that
      // minute was never pushed.
      if (deviceId) markGone(deviceId);
    });
  });
}

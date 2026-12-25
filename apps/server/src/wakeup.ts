// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';

/**
 * Which closed apps a message wakes by push. The server cannot read a message, so the sender's app says what kind
 * of attention it deserves, and every word it can say only makes the server push less than it would by itself:
 *
 *  - nothing said: a message for people. It wakes the closed devices of everybody else in the chat, and never the
 *    sender's own other devices: what I do on my computer is no news for my phone.
 *  - `soft`: something that matters only while nobody is looking, such as a move in a game. It wakes a person's
 *    closed devices only if none of that person's devices is connected. Whoever sits at the app on the computer
 *    sees the move there and the phone in the pocket stays silent.
 *  - `own`: this one is meant for the sender's own devices too (taking a call over on the phone).
 *  - `quiet` (decided before this is called): wakes nobody.
 */
/**
 * How often one account may ring one person's phone, over all chats and devices: past that its calls arrive as plain
 * notices. A ring lights up the whole phone before the app there has seen who calls, so it must not be a tool for
 * bothering people. (Who may ring at all: ringable in api.ts.)
 */
const RINGS = 10, RING_WINDOW_MS = 60 * 60_000;
const rings = new Map<string, number[]>();
export function mayRing(from: string, to: string, now = Date.now()): boolean {
  if (rings.size > 10_000) for (const [k, l] of rings) if (now - l[l.length - 1]! > RING_WINDOW_MS) rings.delete(k);
  const key = `${from} ${to}`;
  const list = (rings.get(key) ?? []).filter((t) => now - t < RING_WINDOW_MS);
  if (list.length >= RINGS) { rings.set(key, list); return false; }
  list.push(now); rings.set(key, list);
  return true;
}

/**
 * The id a call has on one phone's call screen. Every device gets another one, or Apple, which passes it on, could
 * tell for certain which phones are in the same group. The app makes the same (lib/nativeApp.ts in apps/web).
 */
export function phoneCallId(callId: string, deviceId: string): string {
  const h = createHash('sha256').update(`capetown call ${callId} ${deviceId}`).digest().subarray(0, 16);
  h[6] = (h[6]! & 0x0f) | 0x80; h[8] = (h[8]! & 0x3f) | 0x80;
  return h.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export interface WakeTarget { device: string; user: string }
export function devicesToPush(targets: WakeTarget[], o: { sender: string; own?: boolean; soft?: boolean; usersOnline?: ReadonlySet<string> }): string[] {
  return targets
    .filter((t) => (o.own || t.user !== o.sender) && !(o.soft && o.usersOnline?.has(t.user)))
    .map((t) => t.device);
}

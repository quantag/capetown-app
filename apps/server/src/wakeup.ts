// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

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
export interface WakeTarget { device: string; user: string }
export function devicesToPush(targets: WakeTarget[], o: { sender: string; own?: boolean; soft?: boolean; usersOnline?: ReadonlySet<string> }): string[] {
  return targets
    .filter((t) => (o.own || t.user !== o.sender) && !(o.soft && o.usersOnline?.has(t.user)))
    .map((t) => t.device);
}

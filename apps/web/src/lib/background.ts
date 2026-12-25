// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { activeSlot, rememberUnread, type BackgroundCall } from './accounts';
import { engine, unreadOf } from './engine';

const RING_MS = 45_000;

/**
 * Runs an account that is not the open one, inside a hidden frame of the app: it stays connected, so its
 * messages are received and decrypted into its own database, its unread count stays current and its calls can
 * ring. It has its own keys, database and connection, exactly as if it were open in another tab. The frame only
 * tells the open app two things: the unread count (through the accounts list) and a ringing call.
 */
export async function runBackground() {
  // One runner per account on this device: wait while a window (or another frame) has it open.
  if (navigator.locks) {
    await new Promise<void>((go) => {
      navigator.locks
        .request(`capetown-run-${activeSlot}`, () => { go(); return new Promise(() => {}); })
        .catch(() => location.reload()); // a window opened this account: start over and wait
    });
  }
  await engine.init();
  if (!engine.session?.approved || !engine.me) return;
  // Reminders of this account's scheduled calls (a notification that names the account).
  engine.onSchedReminder(() => {});
  let lastCall = '';
  const report = () => {
    let unread = 0;
    let ringing = null as BackgroundCall | null;
    for (const c of engine.conversations.values()) {
      if (c.hidden || c.left) continue;
      if (!c.archived) unread += unreadOf(c);
      const a = c.activeCall;
      if (a && a.from !== engine.me!.id && Date.now() - a.at < RING_MS) {
        ringing = { slot: activeSlot, convId: c.id, callId: a.callId, video: a.video, mode: a.mode, from: engine.nameOf(a.from), group: c.kind === 'group' ? c.title : undefined, phoneId: engine.phoneCallId(a.callId) };
      }
    }
    rememberUnread(unread);
    const key = ringing ? ringing.callId : '';
    if (key !== lastCall) {
      lastCall = key;
      window.parent.postMessage({ t: 'capetown-bg', slot: activeSlot, call: ringing }, location.origin);
    }
  };
  engine.subscribe(report);
  setInterval(report, 5000); // a ring ends by time, without any event
  report();
}

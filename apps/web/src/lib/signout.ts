// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from './api';

/**
 * Signing out with no connection. Here everything is wiped at once, but the server still has the device and its push
 * address, and a phone would go on ringing for that account. So the removal is remembered and sent as soon as the
 * server can be reached. What is kept for it is the session that is being ended; it opens no messages, and it is
 * dropped after the server has answered, whatever the answer, or after 30 days, when it is worthless.
 */
const KEY = 'capetown.signout', MAX_AGE = 30 * 86_400_000;
interface Owed { device: string; token: string; at: number }

const read = (): Owed[] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
function write(l: Owed[]) { try { if (l.length) localStorage.setItem(KEY, JSON.stringify(l)); else localStorage.removeItem(KEY); } catch { /* private mode */ } }

export function signOutLater(device: string, token: string) { write([...read().filter((x) => x.device !== device), { device, token, at: Date.now() }].slice(-10)); }

let running = false;
async function send() {
  if (running) return;
  running = true;
  try {
    for (const x of read()) {
      if (Date.now() - x.at < MAX_AGE) {
        const r = await fetch(`${API_URL}/devices/${encodeURIComponent(x.device)}`, { method: 'DELETE', headers: { authorization: `Bearer ${x.token}` } }).catch(() => null);
        if (!r || r.status >= 500 || r.status === 429) return;
      }
      write(read().filter((y) => y.device !== x.device));
    }
  } finally { running = false; }
}

/** At the start of the page, and whenever the connection comes back. */
export function finishSignOuts() {
  void send();
  addEventListener('online', () => void send());
}

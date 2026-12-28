// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest } from './guest';
import { engine } from './host';

/**
 * App use: tells the server that this account opened a game ('g') or a tool ('t'). The admin reads it in the Admin
 * app: who uses what and when (the server's admin.ts). Only where the server asks for it (its APP_USE switch); never
 * on the public pages, where there is no account. What is sent is the app's name and nothing of what is done in it.
 *
 * The games' windows are also on the public pages, which load nothing of the account's side: so lib/api is fetched
 * here only when there is something to send (in the messenger it is long there).
 */
const AGAIN_MS = 30_000;
const told = new Map<string, number>();
export function appOpened(kind: 'g' | 't', id: string): void {
  try {
    if (isGuest() || !engine?.config?.appUse) return;
    const app = `${kind}:${id}`, now = Date.now();
    // A window that is drawn twice, or closed and opened again at once, is one opening.
    if (now - (told.get(app) ?? 0) < AGAIN_MS) return;
    told.set(app, now);
    import('./api').then(({ api }) => api('POST', '/me/app-use', { app })).catch(() => { /* not noted then */ });
  } catch { /* never in the way of opening an app */ }
}

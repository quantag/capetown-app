// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Engine } from './engine';
import { guestMode, needAccount } from './guest';
import { setEngine } from './host';

/**
 * The stand-in for the account on the public pages (see lib/host.ts and lib/guest.ts). It knows no person, no chat and
 * no other device, so a tool's window finds its lists empty. Whatever is not named here would need an account: it asks
 * for the sign-in and fails. Nothing of the messenger may be imported here.
 */
const known: Record<string, unknown> = {
  version: 0, subscribe: () => () => {}, // A window may ask who "I" am to tell my things from other people's: nobody else is here.
  me: { id: 'guest', name: '' }, role: 'user',
  // What the server allows: here everything looks allowed, and the server is never reached (lib/guest.ts).
  config: { mail: 'all', ssh: 'all', vpn: 'all', checks: 'all', tester: 'all', disk: true, calendarLine: true, gitLine: 'all', diskPack: true },
  conversations: new Map(), contacts: new Map(), blocked: new Set(), games: [], duels: [],
  nameOf: () => 'Somebody', avatarOf: () => undefined, iconOf: () => undefined, isOwnPhoto: () => false, isContact: () => false, canForwardTo: () => false, statusOf: () => undefined,
  scheduledCalls: () => [], givenTasks: async () => [], refreshPresence: async () => {},
  // The tools' own stores work in the browser as they are; here they hold drafts.
  tasksStore: () => import('./tasks/store'),
  // Asking one's other devices: there are none.
  askTasks: async () => {}, askCalendar: async () => {}, askVault: async () => {}, otherDeviceCount: () => 0, otherDevices: async () => [],
};
const guest = new Proxy(known, {
  get(t, k) {
    if (typeof k !== 'string' || k in t) return t[k as string];
    return () => Promise.reject(needAccount());
  },
}) as unknown as Engine;

/** Called once by the public pages, before a tool can open. */
export function guestHost(): void { guestMode(); setEngine(guest); }

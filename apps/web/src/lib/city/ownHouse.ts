// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError } from '../api';
import { isLocked } from '../applock';
import { engine } from '../engine';
import { REASONS } from '../moderation';
import type { Keeper } from './houses';

/** My own house on the kind planet, and what I may do about the others': only in the messenger. */
export const keeper: Keeper = {
  mine: () => api('GET', '/me/house'),
  take: (plot, showName) => api('POST', '/me/house', { plot, showName }),
  save: async (v, body) => {
    try { return await api<{ v: number }>('PUT', '/me/house', { v, body }); }
    catch (e) { if (e instanceof ApiError && e.status === 409 && e.body?.code === 'changed') return { changed: { v: e.body.v, body: e.body.body } }; throw e; }
  },
  name: async (show) => { await api('POST', '/me/house/name', { show }); },
  leave: async () => { await api('DELETE', '/me/house'); },
  report: async (plot, v, reason) => { await api('POST', '/reports', { house: { plot, v }, reason }); },
  reasons: REASONS, locked: isLocked,
  blocked: (name) => { const who = name.slice(1).toLowerCase(); for (const id of engine.blocked) if (engine.contacts.get(id)?.username?.toLowerCase() === who) return true; return false; },
};

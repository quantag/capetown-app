// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { titleOf, type Kept, type Watched } from './store';

/**
 * A server that reports by itself: for alerts about a machine that GateCape's server cannot look at, behind a VPN or
 * a firewall. The person turns it on for one server and gets an address; a line in that machine's cron calls it
 * every minute, and GateCape's server tells the person's devices when the calls stop (apps/server/src/beat.ts).
 * The server keeps the label of the entry for that, and the time of the last call; no address of the machine.
 * Which servers report is asked of the server each time, as with the watches.
 */
export interface Beat { id: string; name: string; lastAt: number | null; down: boolean; since: number | null }
export interface Beats { max: number; silentS: number; list: Map<string, Beat> }

/** Turns it on, or makes a new address in place of the old one. The address comes back this once. */
export const beatOn = async (w: Watched): Promise<string> => (await api<{ url: string }>('PUT', `/probe/beats/${w.id}`, { name: titleOf(w).slice(0, 60), fresh: true })).url;
export const beatOff = (id: string): Promise<unknown> => api('DELETE', `/probe/beats/${id}`);
/** The line for the machine's cron. Nothing is sent but the call; -f makes a wrong address fail loudly. */
export const cronLine = (url: string): string => `* * * * * curl -fsS -m 10 -o /dev/null ${url}`;

/** What the server has for this account, in line with the list here: one of a removed entry ends, a new label follows. */
export async function beats(k: Kept): Promise<Beats> {
  const r = await api<{ max: number; silentS: number; beats: Beat[] }>('GET', '/probe/beats');
  const list = new Map<string, Beat>();
  for (const b of r.beats) {
    const w = k.list.find((x) => x.id === b.id);
    if (!w) { if (k.gone[b.id]) await beatOff(b.id).catch(() => {}); else list.set(b.id, b); continue; }
    const name = titleOf(w).slice(0, 60);
    if (name !== b.name) await api('PUT', `/probe/beats/${b.id}`, { name }).catch(() => {});
    list.set(b.id, { ...b, name });
  }
  return { max: r.max, silentS: r.silentS, list };
}

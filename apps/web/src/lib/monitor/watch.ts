// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';
import { asked } from './check';
import { wantOf, type Kept, type Want, type Watched } from './store';

/**
 * Alerts while the app is closed. For that, and only for a site or server where the person turns it on, GateCape's
 * server keeps the address and checks it around the clock (apps/server/src/watch.ts). Which ones are watched is
 * asked of the server each time, so it is the same on all of the person's devices and nothing here can say "watched"
 * for something the server does not watch.
 */
export interface Watch { id: string; kind: 'web' | 'ssh' | 'api'; url?: string; want?: Want; host?: string; port?: number; down: boolean; since: number | null; why: string | null; checkedAt: number | null }
export interface Watches { max: number; list: Map<string, Watch> }

const body = asked;
const same = (w: Watched, s: Watch) => w.kind === s.kind && (w.kind === 'ssh' ? w.host === s.host && w.port === s.port : w.url === s.url && (w.kind !== 'api' || JSON.stringify(w.want) === JSON.stringify(wantOf(s.want))));
export const watchOn = (w: Watched): Promise<unknown> => api('PUT', `/probe/watches/${w.id}`, body(w));
export const watchOff = (id: string): Promise<unknown> => api('DELETE', `/probe/watches/${id}`);

/**
 * What the server watches for this account, brought in line with the list here: a watch of something that was
 * removed (here or on another device) ends, and one whose address was changed follows it. A watch that this device
 * does not know yet (its list has not arrived) is left alone.
 */
export async function watches(k: Kept): Promise<Watches> {
  const r = await api<{ max: number; watches: Watch[] }>('GET', '/probe/watches');
  const list = new Map<string, Watch>();
  for (const s of r.watches) {
    const w = k.list.find((x) => x.id === s.id);
    if (!w) { if (k.gone[s.id]) await watchOff(s.id).catch(() => {}); else list.set(s.id, s); continue; }
    if (!same(w, s)) { await watchOn(w).catch(() => {}); list.set(s.id, { ...s, down: false, since: null, why: null, checkedAt: null }); continue; }
    list.set(s.id, s);
  }
  return { max: r.max, list };
}

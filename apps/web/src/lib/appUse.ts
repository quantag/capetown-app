// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isGuest } from './guest';
import { engine } from './host';
import { markOpened } from './opened';
import { visit } from './visit';

/**
 * App use: tells the server that this account opened a game ('g') or a tool ('t'), and for how long it was in front.
 * The admin reads it by name (Analytics, People; the server's appuse.ts). Only where the server asks for it (its
 * APP_USE switch), and not for somebody who switched it off (Settings, Privacy and Security, App Use). A browser that asks
 * not to be tracked sends nothing unless it was switched on there. The Privacy page tells it, not the app. Never on the public pages, where there is no account. What is sent is the app's name and
 * nothing of what is done in it.
 *
 * The games' windows are also on the public pages, which load nothing of the account's side: so lib/api is fetched
 * here only when there is something to send (in the messenger it is long there).
 *
 * The same opening is a step of the visit (lib/visit.ts), on the public pages too; that one names no account.
 */
const AGAIN_MS = 30_000, LOOK_MS = 10_000, CHOICE_MS = 600_000;
/** Where a band of the server's ends, in minutes (appuse.ts, BANDS). */
const BANDS = [1, 5, 15, 30, 60];

export interface UseDay { day: string; opens: { app: string; at: string; long: number }[]; sums: { app: string; opens: number }[] }
const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => (await import('./api')).api<T>(method, path, body);

/** With nothing chosen it is on, except where the browser asks not to be tracked. */
export const useOn = (choice: boolean | null): boolean => choice ?? !(navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
let known: { user: string; at: number; choice: boolean | null } | null = null;
/** Whether to tell. Another device may have changed the switch, so it is read again after a while; the server obeys it anyway. */
export async function mayTell(): Promise<boolean> {
  const user = engine?.session?.user.id ?? '';
  if (known?.user !== user || Date.now() - known.at >= CHOICE_MS) known = { user, at: Date.now(), choice: (await call<{ choice: boolean | null }>('GET', '/me/app-use/choice')).choice };
  return useOn(known.choice);
}
export async function chooseUse(yes: boolean): Promise<void> {
  await call('PUT', '/me/app-use/choice', { yes });
  known = { user: engine?.session?.user.id ?? '', at: Date.now(), choice: yes };
  (await import('./favoritesTold')).forgetTold();
}
/** Every app this account's own record still names. Null: the server has not said yet whether it keeps one. */
export const usedApps = async (): Promise<string[] | null> => (!engine?.config ? null : engine.config.appUse ? (await myUse()).days.flatMap((d) => [...d.opens, ...d.sums].map((o) => o.app)) : []);
export const myUse = () => call<{ choice: boolean | null; days: UseDay[] }>('GET', '/me/app-use');

/** One opening: how long it was in front so far, and the number the server gave it (none where only the day is kept). */
interface Run { at: number; ms: number; band: number; n: Promise<number | null> }
const runs = new Map<string, Run>();

const note = async (app: string, several: boolean): Promise<number | null> =>
  ((await mayTell()) ? (await call<{ n: number | null }>('POST', '/me/app-use', { app, several })).n : null);

/** Says that an app was opened; what comes back is called when it closes. `several`: it is played with other people. */
export function appOpened(kind: 'g' | 't', id: string, several = false): () => void {
  const nothing = () => {};
  markOpened(kind, id);
  try {
    const app = `${kind}:${id}`, key = `${app} ${several}`, now = Date.now();
    let run = runs.get(key);
    // A window that is drawn twice, or closed and opened again at once, is one opening.
    if (!run || now - run.at >= AGAIN_MS) {
      visit('open', app);
      const sent = !isGuest() && !!engine?.config?.appUse;
      run = { at: now, ms: 0, band: 0, n: sent ? note(app, several).catch(() => null) : Promise.resolve(null) };
      runs.set(key, run);
    }
    if (isGuest() || !engine?.config?.appUse) return nothing;
    const r = run;
    let last = now;
    const look = async () => {
      const t = Date.now();
      // A device that slept in between was not in use; a hidden window is not in front.
      if (document.visibilityState === 'visible') r.ms += Math.min(t - last, 2 * LOOK_MS);
      last = t;
      const band = BANDS.filter((m) => r.ms >= m * 60_000).length;
      if (band <= r.band) return;
      r.band = band;
      const n = await r.n;
      if (n !== null) await call('POST', '/me/app-use/long', { app, n, long: band }).catch(() => { /* the next band tells it */ });
    };
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => { clearInterval(timer); void look(); };
  } catch { return nothing; /* never in the way of opening an app */ }
}

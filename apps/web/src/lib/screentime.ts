// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isBackground } from './accounts';
import { api } from './api';
import { staffCall } from './moderation';
import { inCallNow } from './update';

/**
 * Screen time: is the app in front of the person and in use right now? It is when its window can be seen and there
 * was a touch, a key or a pointer move in the last minutes, or a call is running. A window left open on a desk
 * is not in use. The answer goes along with the ping to the server, which adds up the time (its screentime.ts).
 */
const IDLE_MS = 3 * 60_000;
let lastInput = Date.now();
let tell: (() => void) | null = null;
let said = false;

export const inUse = (): boolean => !isBackground && document.visibilityState === 'visible' && (Date.now() - lastInput < IDLE_MS || inCallNow());

/** The ping. An older server only reads `t`. */
export function pingFrame(): string {
  said = inUse();
  return JSON.stringify({ t: 'ping', on: said, tz: new Date().getTimezoneOffset() });
}

/** The open connection's way to send a ping at once, when use starts or stops between two pings. */
export function onUseChange(send: (() => void) | null): void { tell = send; }

let lastTold = 0;
function changed() {
  // Not more than one a second, however fast someone switches windows; the regular ping corrects the rest.
  if (inUse() === said || Date.now() - lastTold < 1000) return;
  lastTold = Date.now();
  tell?.();
}

if (!isBackground) {
  const input = () => { lastInput = Date.now(); if (!said) changed(); };
  for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, input, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lastInput = Date.now(); changed(); });
  window.addEventListener('pagehide', changed);
}

export interface MyScreenTime { today: string; days: { day: string; ms: number }[] }
export interface PersonScreenTime { id: string; name: string; username: string | null; ms: number; days: number }
const tz = () => new Date().getTimezoneOffset();
export const myScreenTime = () => api<MyScreenTime>('GET', `/me/screentime?tz=${tz()}`);
export const allScreenTime = (days: number) => staffCall(() => api<PersonScreenTime[]>('GET', `/mod/screentime?days=${days}&tz=${tz()}`));

/** "2 h 5 min", "12 min", "under 1 min", "0 min". */
export function duration(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return ms > 0 ? 'under 1 min' : '0 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
/** The dates of the last `n` days, newest first, counted back from `today` (YYYY-MM-DD). */
export const lastDays = (today: string, n: number): string[] => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${today}T12:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10));

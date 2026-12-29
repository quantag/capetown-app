// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Which tools in Apps fill the whole browser window (ui/Full.tsx). One list for all tools, by their ids, kept in the
 * browser's own store; it goes to the person's other devices like the other choices of the app (lib/tools/kept.ts).
 */
export const FULL = 'capetown.full';
export const FULL_OK = /^(?=.{1,400}$)[a-z]+(?: [a-z]+)*$/;

const CHANGED = 'capetown-full';
const list = (): string[] => { try { const v = localStorage.getItem(FULL); return v && FULL_OK.test(v) ? v.split(' ') : []; } catch { return []; } };
export const isFull = (app: string): boolean => list().includes(app);
/** Puts in force what another device chose, or what `setFull` made. */
export function putFull(v: string | null): void {
  try { if (v) localStorage.setItem(FULL, v); else localStorage.removeItem(FULL); } catch { /* not kept then */ }
  window.dispatchEvent(new Event(CHANGED));
}
export const setFull = (app: string, on: boolean): void => putFull([...new Set([...list().filter((x) => x !== app), ...(on ? [app] : [])])].sort().join(' ') || null);
export const onFull = (f: () => void): (() => void) => { window.addEventListener(CHANGED, f); return () => window.removeEventListener(CHANGED, f); };

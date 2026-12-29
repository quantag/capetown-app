// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How wide the person made the folders and the list of letters in Mail, in pixels; 0 is the usual width. Kept like
 * the other choices of the app and the same on all devices (lib/tools/kept.ts). A narrower window limits them
 * (ui/mail.css), what is kept stays as it was chosen.
 */
export const COLS = 'capetown.mailcols';
export const COLS_OK = /^\d{1,4} \d{1,4}$/;
export type Cols = [folders: number, letters: number];

const CHANGED = 'capetown-mailcols';
export const readCols = (): Cols => { try { const v = localStorage.getItem(COLS); if (v && COLS_OK.test(v)) return v.split(' ').map(Number) as Cols; } catch { /* the usual ones */ } return [0, 0]; };
/** Puts in force what was drawn here or came from another device. */
export function putCols(v: string | null): void {
  try { if (v && v !== '0 0') localStorage.setItem(COLS, v); else localStorage.removeItem(COLS); } catch { /* not kept then */ }
  window.dispatchEvent(new Event(CHANGED));
}
export const onCols = (f: () => void): (() => void) => { window.addEventListener(CHANGED, f); return () => window.removeEventListener(CHANGED, f); };

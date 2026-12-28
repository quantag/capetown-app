// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How the reader shows a book: the size of the letters, their kind, the colours of the page, the room between the
 * lines and at the edges, and whether the book is turned page by page or scrolled. One choice for all books, kept in
 * the browser's own store under LOOK_KEY; lib/tools/kept.ts carries it to the person's other devices.
 */
export interface Look {
  /** Per cent of the usual size. */
  size: number;
  /** 'book': the letters the book asks for. */
  font: 'serif' | 'sans' | 'book';
  /** 'auto': light or dark as the app is. */
  theme: 'auto' | 'light' | 'sepia' | 'dark';
  /** Room between the lines and at the edges: 0 little, 1 usual, 2 much. */
  lines: 0 | 1 | 2; edges: 0 | 1 | 2;
  flow: 'pages' | 'scroll';
}
export const LOOK_KEY = 'capetown.ebook.look';
export const SIZES = [70, 80, 90, 100, 110, 125, 140, 160, 180, 210, 250];
export const DEFAULT: Look = { size: 110, font: 'serif', theme: 'auto', lines: 1, edges: 1, flow: 'pages' };
const one = <T,>(v: unknown, of: readonly T[], d: T): T => (of.includes(v as T) ? (v as T) : d);

export function lookFrom(x: any): Look {
  if (!x || typeof x !== 'object') return { ...DEFAULT };
  return { size: one(x.size, SIZES, DEFAULT.size), font: one(x.font, ['serif', 'sans', 'book'] as const, DEFAULT.font), theme: one(x.theme, ['auto', 'light', 'sepia', 'dark'] as const, DEFAULT.theme), lines: one(x.lines, [0, 1, 2] as const, 1), edges: one(x.edges, [0, 1, 2] as const, 1), flow: one(x.flow, ['pages', 'scroll'] as const, 'pages') };
}
export function readLook(): Look { try { return lookFrom(JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null')); } catch { return { ...DEFAULT }; } }
export function writeLook(l: Look): void { try { localStorage.setItem(LOOK_KEY, JSON.stringify(lookFrom(l))); } catch { /* it holds until the window closes */ } }

export const PAPER = {
  light: { bg: '#ffffff', fg: '#1d2126', link: '#1c63b8', soft: '#6b7480' },
  sepia: { bg: '#f6eedb', fg: '#4a3b2a', link: '#8a4b12', soft: '#8c7b63' },
  dark: { bg: '#14181d', fg: '#c9d0d8', link: '#7fb4ec', soft: '#7d8894' },
} as const;
export const paperOf = (l: Look, appDark: boolean) => PAPER[l.theme === 'auto' ? (appDark ? 'dark' : 'light') : l.theme];

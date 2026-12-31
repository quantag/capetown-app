// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How much of the village this device draws. The choice belongs to the machine, not to the person: a slow computer
 * must not make the picture on a fast one plain. So it stays in this browser, for every account and for visitors
 * alike, and is the one setting of the village that is not carried to the other devices (lib/tools/kept.ts).
 */
export type Detail = 'auto' | 'low' | 'medium' | 'high';
export const DETAILS: [Detail, string, string][] = [
  ['auto', 'Auto', 'Measures how fast this device draws and shows less when it cannot keep up'],
  ['low', 'Low', 'The plainest picture, for a slow computer'],
  ['medium', 'Medium', 'A lighter picture, drawn sharp'],
  ['high', 'High', 'Everything, for a fast computer'],
];
const KEY = 'capetown.city.detail', WEAK = 'capetown.city.weak';
export function detail(): Detail { try { const v = localStorage.getItem(KEY); return DETAILS.some(([d]) => d === v) ? v as Detail : 'auto'; } catch { return 'auto'; } }
export function setDetail(d: Detail): void { try { if (d === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, d); localStorage.removeItem(WEAK); } catch { /* holds for this visit then */ } }
/** Auto found once that this device cannot keep up with the full picture: it begins with the lighter one from then on. Choosing a level, Auto too, forgets it. */
export function weak(): boolean { try { return localStorage.getItem(WEAK) === '1'; } catch { return false; } }
export function setWeak(): void { try { localStorage.setItem(WEAK, '1'); } catch { /* found again next time */ } }

export interface Picture {
  /** The lighter picture: plainer light and surfaces, fewer trees, stones and blades, smaller shadows. */
  light: boolean;
  /** The share of the screen's own pixels that is painted at most. */
  scale: number;
  /** Edges are smoothed. */
  smooth: boolean;
  /** Fewer pixels, and then less of a place, while the device cannot keep up. */
  adapt: boolean;
}
/**
 * `small`: a phone, a tablet or a headset, which draw the lighter picture unless High is chosen (in a headset always:
 * a picture that stutters there makes people unwell). `weak`: what Auto found here before.
 */
export function pictureFor(d: Detail, on: { hand: boolean; headset: boolean; weak: boolean }): Picture {
  if (d === 'low') return { light: true, scale: 0.6, smooth: false, adapt: true };
  if (d === 'medium') return { light: true, scale: 1, smooth: !on.hand, adapt: true };
  if (d === 'high') return { light: on.headset, scale: 1, smooth: !on.hand, adapt: false };
  return { light: on.hand || on.headset || on.weak, scale: 1, smooth: !on.hand, adapt: true };
}

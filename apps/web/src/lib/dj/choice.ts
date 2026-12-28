// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { BPM_MAX, BPM_MIN } from './analyse';
import { isId, sound } from '../tools/changed';
import type { Grid } from './player';

/**
 * What the DJ app remembers: how the desk is set up, and for each track what the person made of it, its beat and its
 * cue points. Of the track itself only a fingerprint is kept, never the name or the sound: opened again from a
 * file, it is known again.
 */
export interface Choice {
  /** Keep the key when the tempo changes. */ key: boolean;
  /** Cues and loops go to the nearest beat. */ snap: boolean;
  /** How far the tempo slider goes, in percent. */ range: 8 | 16 | 50;
  /** The crossfader cuts at the ends, for scratching, instead of blending. */ sharp: boolean;
  /** Headphones by a splitter cable: the mix on the left, what is listened to beforehand on the right. */ split: boolean;
  v?: number;
}
export const first = (): Choice => ({ key: true, snap: true, range: 16, sharp: false, split: false });
export const clean = (x: any): Choice => ({
  key: x?.key !== false, snap: x?.snap !== false, range: x?.range === 8 || x?.range === 50 ? x.range : 16, sharp: x?.sharp === true, split: x?.split === true, ...(sound(x?.v) ? { v: x.v } : {}),
});

export const CUES = 8, TRACKS_MAX = 300, SECONDS_MAX = 15 * 60;
/** `cues`: places in seconds, null where there is none. `cue`: where the Cue button goes. */
export interface Marks { cue: number; cues: (number | null)[]; /** Only when the person corrected what was found. */ grid?: Grid }
export interface Kept extends Marks { id: string; v?: number }
export const none = (): Marks => ({ cue: 0, cues: Array(CUES).fill(null) });
const place = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= SECONDS_MAX;
const ms = (x: number) => Math.round(x * 10000) / 10000;
export function cleanMarks(x: any): Marks {
  const g = x?.grid, cues = Array.isArray(x?.cues) ? x.cues : [];
  return {
    cue: place(x?.cue) ? ms(x.cue) : 0,
    cues: Array.from({ length: CUES }, (_, i) => (place(cues[i]) ? ms(cues[i]) : null)),
    ...(typeof g?.bpm === 'number' && g.bpm >= BPM_MIN / 2 && g.bpm <= BPM_MAX * 2 && place(g.first) ? { grid: { bpm: ms(g.bpm), first: ms(g.first) } } : {}),
  };
}
export const empty = (m: Marks) => !m.cue && !m.grid && m.cues.every((c) => c === null);
export const cleanKept = (id: unknown, x: any): Kept | null => (isId(id) ? { id, ...cleanMarks(x) } : null);

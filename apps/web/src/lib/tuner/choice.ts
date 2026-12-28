// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { sound } from '../tools/changed';
import { A4_MAX, A4_MIN, A4_USUAL, INSTRUMENTS } from './notes';

/**
 * What the Tuner remembers: the instrument, the tuning chosen for each instrument, the pitch of A and whether the
 * strings may be played as notes. Nothing that the microphone hears is ever kept or sent anywhere.
 */
export interface Choice { instrument: string; tunings: Record<string, string>; a4: number; sound: boolean; v?: number }
export const first = (): Choice => ({ instrument: INSTRUMENTS[0].id, tunings: {}, a4: A4_USUAL, sound: true });

/** Only what this version knows: another device may be older or newer, or the store damaged. */
export function clean(x: any): Choice {
  const d = first(), tunings: Record<string, string> = {};
  for (const i of INSTRUMENTS) { const t = x?.tunings?.[i.id]; if (typeof t === 'string' && t !== i.tunings[0].id && i.tunings.some((k) => k.id === t)) tunings[i.id] = t; }
  const a4 = Number.isInteger(x?.a4) && x.a4 >= A4_MIN && x.a4 <= A4_MAX ? x.a4 : d.a4;
  return { instrument: INSTRUMENTS.some((i) => i.id === x?.instrument) ? x.instrument : d.instrument, tunings, a4, sound: x?.sound !== false, ...(sound(x?.v) ? { v: x.v } : {}) };
}

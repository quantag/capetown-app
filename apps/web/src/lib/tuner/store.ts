// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import { clean, type Choice } from './choice';

/** The Tuner's choices, encrypted on this device and the same on all of a person's devices (lib/tools/sync.ts). */
const chosen = ({ v: _, ...c }: Choice) => c;
export const read = async (): Promise<Choice> => clean(await secureGet<any>('tuner').catch(() => undefined));
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
export const write = (c: Choice): Promise<void> => turn(async () => {
  const old = await read();
  if (JSON.stringify(chosen(old)) === JSON.stringify(chosen(clean(c)))) return;
  await secureSet('tuner', { ...chosen(clean(c)), v: Math.max(Date.now(), (old.v ?? 0) + 1) });
  touched();
});
export const tunerItems = (): Promise<ToolItem[]> => turn(async () => { const c = await read(); return c.v ? [{ k: 'tuner', id: 'tuner', v: c.v, d: chosen(c) }] : []; });
/** The choices of another device of mine, if they are newer than those here. */
export const takeTuner = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'tuner' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await read();
  if (!i || i.v <= (old.v ?? 0)) return false;
  await secureSet('tuner', { ...chosen(clean(i.d)), v: i.v });
  arrived();
  return true;
});

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, sound, touched, type ToolItem } from '../tools/changed';
import { CODECS } from './text';
import { format, type Kind, type Options, type Quality, type Size } from './formats';

/**
 * What the Convert tool remembers: the formats and options chosen last, the same on all of a person's devices
 * (lib/tools/sync.ts). No file, no name of a file and no text is ever kept: those are gone when the window closes.
 */
export interface Choice extends Options { to: Record<Kind, string>; codec: string; v?: number }
export const first = (): Choice => ({ to: { image: 'jpg', video: 'mp4', audio: 'mp3' }, quality: 'normal', size: 0, mute: false, codec: 'base64' });

const QUALITY: Quality[] = ['high', 'normal', 'small'], SIZES: Size[] = [0, 1080, 720, 480];
/** Only what this version knows: another device may be older or newer, or the store damaged. */
function clean(x: any): Choice {
  const d = first(), to = { ...d.to };
  for (const k of ['image', 'video', 'audio'] as const) { const f = format(String(x?.to?.[k] ?? '')); if (f && (f.kind === k || (k === 'video' && f.kind === 'audio'))) to[k] = f.id; }
  return { to, quality: QUALITY.includes(x?.quality) ? x.quality : d.quality, size: SIZES.includes(x?.size) ? x.size : d.size, mute: x?.mute === true, codec: CODECS.some((c) => c.id === x?.codec) ? x.codec : d.codec, ...(sound(x?.v) ? { v: x.v } : {}) };
}
const chosen = ({ v: _, ...c }: Choice) => c;
export const read = async (): Promise<Choice> => clean(await secureGet<any>('convert').catch(() => undefined));
let line: Promise<unknown> = Promise.resolve();
const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f, f); line = p.catch(() => {}); return p; };
export const write = (c: Choice): Promise<void> => turn(async () => {
  const old = await read();
  if (JSON.stringify(chosen(old)) === JSON.stringify(chosen(c))) return;
  await secureSet('convert', { ...chosen(clean(c)), v: Math.max(Date.now(), (old.v ?? 0) + 1) });
  touched();
});
export const convertItems = (): Promise<ToolItem[]> => turn(async () => { const c = await read(); return c.v ? [{ k: 'convert', id: 'convert', v: c.v, d: chosen(c) }] : []; });
/** The choices of another device of mine, if they are newer than those here. */
export const takeConvert = (items: ToolItem[]): Promise<boolean> => turn(async () => {
  const i = items.filter((x) => x.k === 'convert' && sound(x.v) && x.d && typeof x.d === 'object').sort((a, b) => b.v - a.v)[0], old = await read();
  if (!i || i.v <= (old.v ?? 0)) return false;
  await secureSet('convert', { ...chosen(clean(i.d)), v: i.v });
  arrived();
  return true;
});

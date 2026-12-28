// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { secureGet, secureSet } from '../storage';
import { arrived, isId, itemsOf, merge, stamp, text, touched, type ToolItem } from '../tools/changed';
import { MAX_LINE } from './parse';

/**
 * What the Math tool keeps, encrypted on this device: the worksheets, each a name and the lines that were typed. The
 * answers are not kept; they are worked out again when a worksheet is opened. The worksheets go to the person's other
 * devices (lib/tools/sync.ts). There is nothing secret in them and nothing that runs by itself: a line is mathematics
 * that this device works out, never a program.
 */
export interface Sheet { id: string; v?: number; name: string; lines: string[]; /** When it was last changed, for which one opens first. */ at: number }
export interface Kept { sheets: Sheet[]; gone: Record<string, number> }
export const SHEETS_MAX = 40, LINES_MAX = 300, SHEET_CHARS = 60_000;
const NAME = 'math';
export const newId = () => crypto.randomUUID();

/** A worksheet from storage or from another device: only what is sound is taken. */
export function readSheet(id: unknown, d: any): Sheet | null {
  if (!isId(id) || !d || typeof d !== 'object' || !text(d.name, 80, 1) || !Array.isArray(d.lines)) return null;
  const lines: string[] = [];
  let chars = 0;
  for (const l of d.lines.slice(0, LINES_MAX)) { if (!text(l, MAX_LINE, 1) || (chars += l.length) > SHEET_CHARS) break; lines.push(l); }
  return { id, name: d.name, lines, at: Number.isFinite(d.at) && d.at > 0 ? Math.floor(d.at) : 0 };
}
const pub = (s: Sheet) => ({ name: s.name, lines: s.lines, at: s.at });

export async function read(): Promise<Kept> {
  const x = await secureGet<any>(NAME).catch(() => undefined), k: Kept = { sheets: [], gone: {} };
  if (!x || typeof x !== 'object') return k;
  const ids = new Set<string>();
  for (const s of Array.isArray(x.sheets) ? x.sheets.slice(0, SHEETS_MAX) : []) { const r = readSheet(s?.id, s); if (r && !ids.has(r.id)) { ids.add(r.id); if (Number.isInteger(s.v) && s.v > 0) r.v = s.v; k.sheets.push(r); } }
  for (const [id, v] of Object.entries(x.gone && typeof x.gone === 'object' ? x.gone : {})) if (isId(id) && typeof v === 'number') k.gone[id] = v;
  return k;
}
let last: Promise<unknown> = Promise.resolve();
function alter(f: (k: Kept) => boolean | void): Promise<Kept> {
  let told = false;
  const run = async () => { const k = await read(); told = f(k) === true; await secureSet(NAME, k); return k; };
  const next = last.then(() => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('gatecape-math', run) as Promise<Kept> : run()));
  last = next.catch(() => {});
  return next.then((k) => { if (told) touched(); return k; });
}
/** Changes the worksheets, one change after the other. What changed goes to the other devices. */
export const change = (f: (k: Kept) => void): Promise<Kept> => alter((k) => {
  const was = structuredClone(k.sheets);
  f(k);
  k.sheets = k.sheets.slice(0, SHEETS_MAX);
  return stamp(was, k.sheets, k.gone, pub);
});

export const mathItems = async (): Promise<ToolItem[]> => { const k = await read(); return itemsOf('math.sheet', k.sheets, k.gone, pub); };
/** Worksheets of another device of mine; the newest version of each wins. True: something changed. */
export async function takeMath(items: ToolItem[]): Promise<boolean> {
  const mine = items.filter((i) => i.k === 'math.sheet');
  if (!mine.length) return false;
  let changed = false;
  await alter((k) => { const r = merge(k.sheets, k.gone, mine, SHEETS_MAX, (id, d) => readSheet(id, d)); k.sheets = r.list; changed = r.changed; });
  if (changed) arrived();
  return changed;
}

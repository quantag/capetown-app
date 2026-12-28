// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The settings of the tools (the servers of the SSH client, the mailboxes of Mail, the towns of Weather) are the same on
 * all of a person's devices. A tool's store says here that something changed; lib/tools/sync.ts gathers it and the
 * messenger sends it to the person's other devices. This file knows no tool, so every store can use it.
 */
/** One thing a tool keeps: a server, a mailbox. The newest version wins; a deleted one leaves its id and version behind. */
/** For a document (./docs.ts) also `w`, the version it was made from; one with no `d` only says that it exists. */
export interface ToolItem { k: string; id: string; v: number; gone?: true; d?: unknown; w?: number }

/** Something changed on this device. */
export const toolsChanged = new Set<() => void>();
/** Something came from another device: an open window reads its list again. */
export const toolsArrived = new Set<() => void>();
/** A document (./docs.ts) changed on this device and was then left alone for a while. */
export const docsChanged = new Set<() => void>();
export const touched = () => { for (const f of [...toolsChanged]) try { f(); } catch (e) { console.warn(e); } };
export const arrived = () => { for (const f of [...toolsArrived]) try { f(); } catch (e) { console.warn(e); } };
export const onToolsArrived = (f: () => void) => { toolsArrived.add(f); return () => { toolsArrived.delete(f); }; };

const DAY = 86_400_000, GONE_MS = 400 * DAY;
/** A version from far in the future (a device with a wrong clock) is not taken: nothing later could beat it. */
export const sound = (v: unknown, now = Date.now()): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= now + DAY;
export const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
/** A text of a list: a string of a sane length with no control characters. */
export const text = (x: unknown, max: number, min = 0): x is string => typeof x === 'string' && x.length >= min && x.length <= max && !/[\x00-\x1f\x7f]/.test(x);

type Kept = { id: string; v?: number };
/**
 * After a change on this device: what is new or different gets a newer version, what is no longer there leaves its id.
 * `pub` is the part of a thing that the other devices get; a change outside of it (a password sealed on this device)
 * is no change for them. True: there is something to tell.
 */
export function stamp<T extends Kept>(was: T[], now: T[], gone: Record<string, number>, pub: (x: T) => unknown, at = Date.now()): boolean {
  const old = new Map(was.map((x) => [x.id, x]));
  let told = false;
  for (const x of now) {
    const o = old.get(x.id); old.delete(x.id);
    if (o && JSON.stringify(pub(o)) === JSON.stringify(pub(x))) { if (o.v !== undefined) x.v = o.v; continue; }
    x.v = Math.max(at, (o?.v ?? gone[x.id] ?? 0) + 1); delete gone[x.id]; told = true;
  }
  for (const o of old.values()) { gone[o.id] = Math.max(at, (o.v ?? 0) + 1); told = true; }
  for (const [id, v] of Object.entries(gone)) if (v < at - GONE_MS) delete gone[id];
  return told;
}
/** What a list tells the other devices. A thing from before versions counts as version 1. */
export const itemsOf = <T extends Kept>(k: string, list: T[], gone: Record<string, number>, pub: (x: T) => unknown): ToolItem[] => [
  ...list.map((x) => ({ k, id: x.id, v: x.v ?? 1, d: pub(x) })),
  ...Object.entries(gone).map(([id, v]) => ({ k, id, v, gone: true as const })),
];
/**
 * Takes what another device says about a list. `read` checks a thing and makes it as it is kept here (null: not taken),
 * with what this device alone knows of the one that was here before. True: the list changed.
 */
export function merge<T extends Kept>(list: T[], gone: Record<string, number>, items: ToolItem[], max: number, read: (id: string, d: unknown, had: T | undefined) => T | null): { list: T[]; changed: boolean } {
  let changed = false;
  for (const i of items) {
    if (!isId(i.id) || !sound(i.v)) continue;
    const at = list.findIndex((x) => x.id === i.id), had = at >= 0 ? list[at] : undefined;
    if ((had ? had.v ?? 1 : gone[i.id] ?? 0) >= i.v) continue;
    if (i.gone === true) { if (had) list = list.filter((x) => x.id !== i.id); gone[i.id] = i.v; changed = true; continue; }
    if (!had && list.length >= max) continue;
    const x = read(i.id, i.d, had);
    if (!x) continue;
    x.v = i.v; delete gone[i.id];
    if (had) list[at] = x; else list.push(x);
    changed = true;
  }
  return { list, changed };
}

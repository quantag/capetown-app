// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Entry, Place } from './place';

/**
 * Copying, moving and uploading for FM, between any two places (./place.ts). One file after the other: the file on
 * its way is finished when the person presses Stop, and what was done until then stays.
 */
export type Same = 'replace' | 'both' | 'skip';
/** What the window does for a piece of work. */
export interface Hand {
  /** Which file it is at, how much of this file is done (0 to 1), and how many files are done. */
  say: (name: string, part: number, done: number) => void;
  /** There is a file of this name already. Null: the person stops the work. */
  same: (name: string) => Promise<Same | null>;
  stopped: () => boolean;
}
export class Stopped extends Error { constructor() { super('Stopped.'); } }

/** "plan.txt" beside a "plan.txt" becomes "plan (2).txt". */
export function freeName(place: Place, list: Entry[], name: string): string {
  const has = (n: string) => list.some((e) => place.same(e.name, n));
  if (!has(name)) return name;
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) { const x = `${stem.slice(0, 180)} (${n})${end}`; if (!has(x)) return x; }
}

/** The folder a typed path leads to, seen from `dir`, and a new name where its last part is no folder yet. `self`: the thing that is renamed, whose own name in other letters is a new name. */
export async function target(place: Place, dir: string, typed: string, self?: Entry): Promise<{ dir: string; name?: string }> {
  const text = typed.trim(), parts = text.split('/').filter((x) => x && x !== '.');
  if (!text) throw new Error('Type a name or a folder.');
  let at = text.startsWith('/') ? place.top : dir;
  for (const [n, part] of parts.entries()) {
    if (part === '..') { at = place.up(at) ?? at; continue; }
    const last = n === parts.length - 1, there = (await place.list(at)).filter((e) => e.folder && place.same(e.name, part)), f = there.find((e) => e.name === part) ?? there[0];
    if (last && self && f?.id === self.id && !text.endsWith('/')) return { dir: at, name: part };
    if (f) { at = f.id; continue; }
    if (!last || text.endsWith('/')) throw new Error(`There is no folder "${part}". Make it first.`);
    const name = place.clean(part);
    if (!name) throw new Error('This cannot be a name.');
    return { dir: at, name };
  }
  return { dir: at };
}

/** How many files and bytes are in these, at any depth. */
export async function count(place: Place, list: Entry[]): Promise<{ files: number; folders: number; bytes: number }> {
  const n = { files: 0, folders: 0, bytes: 0 };
  for (const e of list) {
    if (!e.folder) { n.files++; n.bytes += e.size; continue; }
    const x = await count(place, await place.list(e.id)); n.folders += 1 + x.folders; n.files += x.files; n.bytes += x.bytes;
  }
  return n;
}
const inside = (place: Place, dir: string, folder: Entry): boolean => { for (let at: string | null = dir, n = 0; at !== null && n < 200; at = place.up(at), n++) if (at === folder.id) return true; return false; };

/** One file on its way into a folder: asks where there is one of its name. False: it was left out. */
async function put(place: Place, dir: string, name: string, self: Entry | null, hand: Hand, go: (name: string, instead?: Entry) => Promise<void>): Promise<boolean> {
  const list = await place.list(dir), there = list.find((e) => place.same(e.name, name) && e.id !== self?.id);
  if (!there) { await go(name); return true; }
  if (there.folder) throw new Error(`There is a folder "${there.name}" already, so a file cannot have this name.`);
  const how = await hand.same(there.name);
  if (how === null) throw new Stopped();
  if (how === 'skip') return false;
  await (how === 'both' ? go(freeName(place, list, name)) : go(there.name, there));
  return true;
}

/** The folder a step is meant for may have been deleted on another device. */
export const still = (place: Place, dir: string): void => { if (!place.has(dir)) throw new Error('This folder is no longer there.'); };

/** Copies or moves files and folders into a folder. A folder that is there already is filled up, not replaced. */
export async function carry(from: Place, list: Entry[], to: Place, dir: string, move: boolean, as: string | undefined, hand: Hand): Promise<void> {
  still(to, dir);
  if (from === to) for (const e of list) if (e.folder && inside(to, dir, e)) throw new Error(`"${e.name}" cannot be ${move ? 'moved' : 'copied'} into itself.`);
  let done = 0;
  const one = async (e: Entry, into: string, name: string): Promise<boolean> => {
    if (hand.stopped()) throw new Stopped();
    const here = await to.list(into), itself = from === to && here.some((x) => x.id === e.id);
    if (e.folder) {
      const there = here.find((x) => x.id !== e.id && to.same(x.name, name));
      if (there && !there.folder) throw new Error(`There is a file "${there.name}" already, so a folder cannot have this name.`);
      if (move && from === to && !there) { hand.say(e.name, 0, done); if (!itself || name !== e.name) await to.change(e, into, name); done++; return true; }
      const kids = await from.list(e.id);
      const at = there ? there.id : await to.makeFolder(into, itself ? freeName(to, here, name) : name);
      let all = true;
      for (const k of kids) all = await one(k, at, k.name) && all;
      if (move && all) await from.removeEmpty(e);
      return all;
    }
    hand.say(e.name, 0, done);
    let went = true;
    if (move && from === to) { if (!itself || name !== e.name) went = await put(to, into, name, e, hand, (n, instead) => to.change(e, into, n, instead)); }
    // Copied beside itself it is a second one; nobody has to be asked about that.
    else if (itself && to.same(name, e.name)) await to.write(into, freeName(to, here, name), await from.read(e), undefined, (p) => hand.say(e.name, p, done));
    else {
      went = await put(to, into, name, null, hand, async (n, instead) => to.write(into, n, await from.read(e), instead, (p) => hand.say(e.name, p, done)));
      if (move && went) await from.remove([e]);
    }
    done++;
    return went;
  };
  for (const e of list) await one(e, dir, as ?? e.name);
}

/** Files of the device into a folder. */
export async function bring(files: File[], to: Place, dir: string, hand: Hand): Promise<void> {
  still(to, dir);
  for (const [n, f] of files.entries()) {
    if (hand.stopped()) throw new Stopped();
    hand.say(f.name, 0, n);
    await put(to, dir, to.clean(f.name) ?? 'file', null, hand, (name, instead) => to.write(dir, name, f, instead, (p) => hand.say(f.name, p, n)));
  }
}

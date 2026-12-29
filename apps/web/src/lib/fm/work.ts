// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { canRun } from '../files/risky';
import { Stopped, type Entry, type Place } from './place';

export { Stopped };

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

/** "plan.txt" beside a "plan.txt" becomes "plan (2).txt". */
export function freeName(place: Place, list: Entry[], name: string): string {
  const has = (n: string) => list.some((e) => place.same(e.name, n));
  if (!has(name)) return name;
  const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : '';
  for (let n = 2; ; n++) { const x = `${stem.slice(0, 180)} (${n})${end}`; if (!has(x)) return x; }
}

/** A file that came from a chat by itself and can run a program: the person is asked before it leaves the Disk. */
export const chatRuns = (e: Entry): boolean => !e.folder && !!e.chat && canRun(e.name);
/** Those among these files and in these folders, at any depth. */
export async function chatRisks(place: Place, list: Entry[]): Promise<Entry[]> {
  const out: Entry[] = [];
  for (const e of list) if (e.folder) out.push(...(await chatRisks(place, await place.list(e.id)))); else if (chatRuns(e)) out.push(e);
  return out;
}

/** The folder a typed path leads to, seen from `dir`, and a new name where its last part is no folder yet. `self`: the thing that is renamed, whose own name in other letters is a new name. */
export async function target(place: Place, dir: string, typed: string, self?: Entry): Promise<{ dir: string; name?: string }> {
  if (place.seek && typed.trim()) { const r = await place.seek(dir, typed); return self && r.dir === self.id && !typed.trim().endsWith('/') ? { dir, name: self.name } : r; }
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

/** Everything in a folder, or nothing: a step with half of it would look as if it were done. */
async function whole(place: Place, dir: string): Promise<Entry[]> {
  const l = await place.list(dir);
  if (place.cut?.(dir)) throw new Error(`The folder ${place.path(dir)} holds more than FM can take in one step.`);
  return l;
}
/** How many files and bytes are in these, at any depth. A link counts as one file, and nothing behind it. */
export interface Sum { files: number; folders: number; bytes: number; /** There is more: counting stopped. */ more?: true }
/** After this many folders on a server the counting ends: each is a question to it. */
const COUNT_MAX = 500;
export async function count(place: Place, list: Entry[], stopped: () => boolean = () => false, left = { n: place.machine ? COUNT_MAX : Infinity }): Promise<Sum> {
  const n: Sum = { files: 0, folders: 0, bytes: 0 };
  for (const e of list) {
    if (!e.folder || e.odd) { n.files++; n.bytes += e.odd ? 0 : e.size; continue; }
    if (stopped()) throw new Stopped();
    if (--left.n < 0) { n.more = true; n.folders++; continue; }
    const x = await count(place, await place.list(e.id), stopped, left); n.folders += 1 + x.folders; n.files += x.files; n.bytes += x.bytes; if (x.more || place.cut?.(e.id)) n.more = true;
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

const second = (t: number) => Math.floor(t / 1000), alike = (a: Entry, b: Entry) => a.size === b.size && second(a.time) === second(b.time);
/**
 * One file moved by copying: `copy` writes it, then the one it came from is deleted. Two names may lead to the very same
 * file without anything telling so (a link, a mounted drive, another path): then it was just written over itself, and
 * deleting it would take the only one. Writing changes the time of a file, so what looks different after the copy stays;
 * so does a file that somebody changed on its way. False: it was copied and is still there.
 * `there`: the file that is replaced. If it looks like this one, a second passes first, as servers tell time in seconds.
 */
export async function swap(from: Place, e: Entry, to: Place, there: Entry | undefined, copy: () => Promise<void>): Promise<boolean> {
  const was = await from.look(e), old = there && await to.look(there);
  if (!was) throw new Error(`"${e.name}" is no longer there.`);
  if (old && alike(was, old)) await new Promise((ok) => setTimeout(ok, 1100));
  await copy();
  const now = await from.look(e);
  if (!now) return true;
  if (now.size !== was.size || now.time !== was.time || now.odd !== was.odd || now.folder !== was.folder) return false;
  await from.remove([e]);
  return true;
}

/** The folder a step is meant for may have been deleted on another device. */
export const still = (place: Place, dir: string): void => { if (!place.has(dir)) throw new Error('This folder is no longer there.'); };

/**
 * Copies or moves files and folders into a folder. A folder that is there already is filled up, not replaced. Between
 * two places a link is copied as the file it leads to; a link to a folder, a device and the like are left out, and
 * their names are given back in `left`. `kept`: files of a move that were copied, but not deleted where they were (swap).
 */
export async function carry(from: Place, list: Entry[], to: Place, dir: string, move: boolean, as: string | undefined, hand: Hand): Promise<{ left: string[]; kept: string[] }> {
  still(to, dir);
  // Two entries may lead to one machine: then the very same files are seen twice.
  const same = from === to || (!!from.machine && from.machine === to.machine), left: string[] = [], kept: string[] = [];
  // Another path may lead to the same folder there, so the real ones are compared, here and at every level below.
  const real = async (p: Place, d: string) => (p.real ? p.real(d) : d), twin = () => new Error('Both names lead to the same folder of the same server.'), goal = same ? await real(to, dir) : dir;
  if (from !== to && same) for (const d of new Set(list.map((e) => from.up(e.id)))) if (d !== null && await real(from, d) === goal) throw new Error('Both panels show the same folder of the same server.');
  if (same) for (const e of list) if (e.folder && (inside(to, dir, e) || (!e.odd && inside(to, goal, { ...e, id: await real(from, e.id) })))) throw new Error(`"${e.name}" cannot be ${move ? 'moved' : 'copied'} into itself.`);
  let done = 0;
  const one = async (e: Entry, into: string, wish: string): Promise<boolean> => {
    if (hand.stopped()) throw new Stopped();
    // A name that cannot stand there as it is gets the nearest one that can.
    const name = from === to ? wish : to.clean(wish) ?? 'file';
    if (e.odd && !(move && from === to) && (e.odd === 'other' || e.folder)) { left.push(e.name); return false; }
    const here = await to.list(into), itself = from === to && here.some((x) => x.id === e.id);
    if (e.folder) {
      const there = here.find((x) => x.id !== e.id && to.same(x.name, name));
      if (there && !there.folder) throw new Error(`There is a file "${there.name}" already, so a folder cannot have this name.`);
      if (move && from === to && !there) { hand.say(e.name, 0, done); if (!itself || name !== e.name) await to.change(e, into, name); done++; return true; }
      if (e.odd) { left.push(e.name); return false; }
      const kids = await whole(from, e.id);
      const at = there ? there.id : await to.makeFolder(into, itself ? freeName(to, here, name) : name);
      if (same && there && await real(from, e.id) === await real(to, at)) throw twin();
      let all = true;
      for (const k of kids) all = await one(k, at, k.name) && all;
      if (move && all) await from.removeEmpty(e);
      return all;
    }
    hand.say(e.name, 0, done);
    let went = true, stays = false;
    if (to.max !== undefined && e.size > to.max && !(move && from === to)) throw new Error(`"${e.name}" is larger than a file there may be (${Math.floor(to.max / 1_048_576)} MB).`);
    // On its way through this device a file is first fetched, then sent.
    const got = () => from.read(e, (p) => hand.say(e.name, p / 2, done)), sent = (p: number) => hand.say(e.name, 0.5 + p / 2, done);
    if (move && from === to) { if (!itself || name !== e.name) went = await put(to, into, name, e, hand, (n, instead) => to.change(e, into, n, instead)); }
    // Copied beside itself it is a second one; nobody has to be asked about that.
    else if (itself && to.same(name, e.name)) await to.write(into, freeName(to, here, name), await got(), undefined, sent, e.mode, e.chat);
    else {
      went = await put(to, into, name, null, hand, async (n, instead) => {
        const copy = async () => to.write(into, n, await got(), instead, sent, e.mode, e.chat);
        if (!move) await copy();
        else if (!(await swap(from, e, to, instead, copy))) { kept.push(e.name); stays = true; }
      });
      if (stays) went = false;
    }
    done++;
    return went;
  };
  for (const e of list) await one(e, dir, as ?? e.name);
  return { left, kept };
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

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { uuid } from '../bytes';
import { again, cleanName, diskNow, during, pathText, readFile, type DiskNow, type Item } from '../disk/files';
import { remove, within } from '../disk/disk';
import { putAll, type NewThing, type Step } from '../disk/pack';
import type { Diff } from './diff';
import { Engine, GitError, stopped, type Door, type Say } from './engine';
import { readRemote, remoteText, repoName, workUrl, type Remote } from './remote';
import type { Author, Change, CommitInfo, StateFiles, TreeChange } from './types';
import type { Leaf } from './worker';

/**
 * One repository on the person's Disk. It is a folder with the files, as any folder of the Disk, and in it a folder
 * ".git" with git's own packs and one file "state": where it comes from, git's small files (branches, new objects),
 * and which file of the Disk was written for which path. The files can be opened and changed by every app that works
 * with the Disk; what changed is found by comparing, as git does.
 *
 * The state is written last, in one step with taking away the one before. So a step that breaks off in the middle
 * leaves the repository as git knew it before; files that were already written show as changes and nothing is lost.
 * If another device wrote it meanwhile, the server refuses the step.
 */
export type Kind = 'changed' | 'new' | 'gone';
export interface Row { path: string; kind: Kind; /** What git has of it. */ was?: Leaf; /** What lies on the Disk. */ item?: Item }
export interface Odd { path: string; /** What was chosen. */ take?: 'mine' | 'theirs' }
/** A pull that needs the person: files with marks, and files that cannot be joined line by line. */
export interface Merge { theirs: string; name: string; clash: string[]; odd: Odd[]; files: { path: string; mode: string | null; oid?: string }[] }
interface State { v: 1; remote: string; account?: string; seen: [path: string, file: string, oid: string][]; skip: [path: string, why: string][]; merge?: Merge; packs: string[]; small: [path: string, size: number][] }
export interface Found { root: Item; path: string; at: number; /** A clone that broke off. */ unfinished: boolean }
export interface Where { branch: string; head: string | null; remote: string | null; ahead: number; behind: number; locals: string[]; shallow: boolean }
export type Pulled = { how: 'none' | 'forward' | 'both' | 'marks'; count: number };

const GIT = '.git', STATE = 'state', BEGUN = 'unfinished';
/** More files than this are not taken, whatever room the Disk has. */
export const FILES_MAX = 20_000;
const BATCH = 6 * 1024 * 1024, BATCH_N = 200, STATE_MAX = 60 * 1024 * 1024;
const enc = new TextEncoder(), dec = new TextDecoder();
const same = (name: string) => name.normalize('NFC').toLowerCase();
/** Only pictures a browser draws without running anything keep a type; a page or a drawing with a program in it is text here. */
const PICTURES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };
const typeOf = (name: string) => { const e = name.split('.').pop()!.toLowerCase(); return Object.hasOwn(PICTURES, e) ? PICTURES[e] : ''; };

/** The repositories on the Disk, found by their ".git" folder. */
export function reposOn(now: DiskNow): Found[] {
  const out: Found[] = [], by = new Map(now.items.map((i) => [i.id, i]));
  for (const g of now.items) {
    if (!g.folder || g.name !== GIT || !g.parent) continue;
    const root = by.get(g.parent), inside = now.items.filter((i) => i.parent === g.id && !i.folder), state = inside.find((i) => i.name === STATE);
    if (root && (state || inside.some((i) => i.name === BEGUN))) out.push({ root, path: pathText(now.items, root.id), at: state?.time ?? root.time, unfinished: !state });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Which files of a tree can lie on the Disk, and why the others cannot. */
export function placeable(leaves: Leaf[]): { put: Leaf[]; skip: Map<string, string> } {
  const put: Leaf[] = [], skip = new Map<string, string>(), names = new Map<string, string>();
  // Folders first: two that differ only in large and small letters are one on the Disk, and the second stays out.
  for (const l of leaves) {
    if (l.type === 'commit') { skip.set(l.path, 'another repository inside this one'); continue; }
    const parts = l.path.split('/');
    let bad = '';
    for (let i = 0; i < parts.length && !bad; i++) {
      const p = parts[i], own = parts.slice(0, i + 1).join('/'), folder = i < parts.length - 1;
      if (cleanName(p) !== p || p.length > 200 || same(p) === GIT || /^git~\d/i.test(p)) bad = 'its name cannot be used on the Disk';
      else {
        const k = same(own), had = names.get(k), mark = `${folder ? 'd' : 'f'}${own}`;
        if (had === undefined) names.set(k, mark); else if (had !== mark || !folder) bad = 'there is another file with the same name, only with other large and small letters';
      }
    }
    if (bad) skip.set(l.path, bad); else put.push(l);
  }
  return { put, skip };
}

const packState = (s: State, small: StateFiles): Uint8Array => {
  const head = enc.encode(JSON.stringify({ ...s, small: small.map(([p, b]) => [p, b.length]) })), out = new Uint8Array(4 + head.length + small.reduce((n, [, b]) => n + b.length, 0));
  new DataView(out.buffer).setUint32(0, head.length); out.set(head, 4);
  let at = 4 + head.length;
  for (const [, b] of small) { out.set(b, at); at += b.length; }
  return out;
};
const broken = () => new Error('What GateCape keeps about this repository on the Disk cannot be read. Clone it again into another folder; your files here stay.');
function readState(b: Uint8Array): { state: State; small: StateFiles } {
  try {
    const n = new DataView(b.buffer, b.byteOffset, b.length).getUint32(0), s = JSON.parse(dec.decode(b.subarray(4, 4 + n))) as State;
    if (s.v !== 1 || typeof s.remote !== 'string' || !Array.isArray(s.seen) || !Array.isArray(s.small) || !Array.isArray(s.packs) || !Array.isArray(s.skip)) throw broken();
    let at = 4 + n;
    const small: StateFiles = s.small.map(([p, size]) => { if (typeof p !== 'string' || !(size >= 0) || at + size > b.length) throw broken(); const x = b.slice(at, at + size); at += size; return [p, x]; });
    return { state: s, small };
  } catch { throw broken(); }
}

export interface Ways { say: Say; /** A door to the server for one action; it signs in with the account of this repository where there is one. */ door: (pushing: boolean) => Promise<Door> }

export class Repo {
  engine: Engine;
  files = new Map<string, Item>();
  private folders = new Map<string, Item>();
  private seen = new Map<string, { file: string; oid: string }>();
  skip = new Map<string, string>();
  private packs: string[] = [];
  private leaves: Leaf[] = [];
  private stopping = false;
  merge: Merge | undefined;
  account: string | undefined;
  where!: Where;
  rows: Row[] = [];

  private constructor(public now: DiskNow, readonly root: Item, readonly remote: Remote, private ways: Ways) { this.engine = new Engine(remote); this.engine.say = ways.say; }
  get title(): string { return this.root.name; }
  private gitFolder(): Item | undefined { return this.now.items.find((i) => i.parent === this.root.id && i.folder && i.name === GIT); }
  private inGit(name: string): Item | undefined { const g = this.gitFolder(); return g && this.now.items.find((i) => i.parent === g.id && !i.folder && i.name === name); }

  // ---------- opening and cloning ----------
  static open = (now: DiskNow, root: Item, ways: Ways): Promise<Repo> => during(async () => {
    const g = now.items.find((i) => i.parent === root.id && i.folder && i.name === GIT), at = g && now.items.find((i) => i.parent === g.id && !i.folder && i.name === STATE);
    if (!at || at.size > STATE_MAX) throw broken();
    ways.say('Opening…');
    const { state, small } = readState((await readFile(at)).bytes);
    let remote: Remote;
    try { remote = readRemote(state.remote); } catch { throw broken(); }
    const r = new Repo(now, root, remote, ways);
    try {
      r.account = typeof state.account === 'string' ? state.account : undefined;
      r.merge = state.merge; r.packs = state.packs.filter((p) => typeof p === 'string');
      for (const [p, file, oid] of state.seen) r.seen.set(p, { file, oid });
      for (const [p, why] of state.skip) r.skip.set(p, String(why));
      const files: StateFiles = [...small];
      for (const [i, p] of r.packs.entries()) {
        const item = r.inGit(p);
        if (!item) throw new Error('A part of this repository’s history is missing in its ".git" folder on the Disk. Clone it again into another folder; your files here stay.');
        ways.say('Opening the history…', i / r.packs.length);
        files.push([`objects/pack/${p}`, (await readFile(item)).bytes]);
      }
      await r.engine.do.open(workUrl(remote), files);
      await r.look();
      return r;
    } catch (e) { r.close(); throw e; }
  });

  /**
   * Clones into a new folder. Everything is fetched, walked and counted before anything is written; then the files go
   * to the Disk, and the state last. If it breaks off, what was written is taken away again.
   */
  static clone = (now: DiskNow, parent: string | null, name: string, remote: Remote, how: { branch?: string; depth?: number; account?: string }, ways: Ways, begun: (r: Repo) => void): Promise<Repo> => during(async () => {
    const folder = cleanName(name);
    if (!folder) throw new Error('Give the folder a name.');
    if (now.items.some((i) => i.parent === parent && same(i.name) === same(folder))) throw new Error(`There is something called "${folder}" in this folder of the Disk already. Choose another name.`);
    const root: Item = { id: uuid(), name: folder, parent, folder: true, size: 0, time: Date.now(), mime: '', v: 1, meta: { n: folder, p: parent } };
    const r = new Repo(now, root, remote, ways);
    r.account = how.account; begun(r);
    let wrote = false;
    try {
      await r.engine.begin();
      const door = await ways.door(false);
      ways.say('Asking the server…');
      const head = await r.engine.through(door, async () => {
        const { list, first } = await r.engine.do.branches();
        const b = how.branch || first;
        if (!list.length || !b) { await r.engine.do.empty('main'); return null; }
        if (!list.some((x) => x.name === b)) throw new Error(`The repository has no branch "${b}".`);
        return r.engine.do.clone(b, how.depth);
      });
      ways.say('Looking through the files…');
      const all = await r.engine.do.files(head, FILES_MAX), { put, skip } = placeable(all);
      const sizes = await r.engine.do.sizes(put.map((l) => l.oid)), fit = put.filter((l, i) => { if (sizes[i] <= now.fileMax) return true; skip.set(l.path, 'it is larger than a file on the Disk may be'); return false; });
      const packs = (await r.engine.do.keep()).packs, packBytes = [];
      for (const p of packs) packBytes.push((await r.engine.do.pack(p)).length);
      if (packBytes.some((n) => n > now.fileMax)) throw new Error('The history of this repository is larger than one file on the Disk may be. Take fewer commits of it.');
      const dirs = new Set(fit.flatMap((l) => l.path.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/')))), need = fit.length + dirs.size + packs.length + 4;
      if (need > now.free.items) throw new Error(`This repository needs ${need.toLocaleString('en')} places for files and folders on your Disk, and ${now.free.items.toLocaleString('en')} are free.`);
      const bytes = sizes.reduce((a, b) => a + b, 0) + packBytes.reduce((a, b) => a + b, 0);
      if (bytes > now.free.bytes) throw new Error(`This repository needs ${Math.ceil(bytes / 1_048_576).toLocaleString('en')} MB on your Disk, and ${Math.floor(now.free.bytes / 1_048_576).toLocaleString('en')} MB are free.`);
      const git = uuid();
      wrote = true;
      await r.write([{ add: [{ id: root.id, name: folder, parent }, { id: git, name: GIT, parent: root.id }, { id: uuid(), name: BEGUN, parent: git, bytes: enc.encode('This clone has not come to its end yet.\n') }], drop: [] }]);
      r.skip = skip;
      await r.toTree(fit);
      await r.save();
      await r.look();
      return r;
    } catch (e) {
      r.close();
      if (wrote) { ways.say('Taking away what was begun…'); await again(now).then((n) => remove(n.items, n.items.filter((i) => i.id === root.id))).catch(() => {}); }
      throw r.stopping ? stopped() : e;
    }
  });

  close(): void { this.engine.end(); }
  /** The person pressed Stop: the step ends where it is. */
  stop(): void { this.stopping = true; this.engine.end(); }

  // ---------- the Disk ----------
  private map(): void {
    this.files = new Map(); this.folders = new Map();
    const kids = new Map<string, Item[]>();
    for (const i of this.now.items) if (i.parent) { const l = kids.get(i.parent); if (l) l.push(i); else kids.set(i.parent, [i]); }
    const todo: [string, string][] = [[this.root.id, '']];
    while (todo.length) {
      const [id, at] = todo.pop()!;
      for (const i of kids.get(id) ?? []) {
        if (!at && i.folder && i.name === GIT) continue;
        const path = at + i.name;
        if (i.folder) { this.folders.set(path, i); todo.push([i.id, `${path}/`]); } else this.files.set(path, i);
      }
    }
  }
  private async write(steps: Step[]): Promise<void> {
    if (this.stopping) throw stopped();
    const made = await putAll(this.now, steps, undefined, () => this.stopping), out = new Set(steps.flatMap((s) => s.drop.map((d) => d.id)));
    this.now = { ...this.now, items: [...this.now.items.filter((i) => !out.has(i.id)), ...made.values()] };
    this.map();
  }
  /** The folders of a path, made where they are missing. Gives the id of the last. */
  private folderFor(path: string, add: NewThing[], fresh: Map<string, string>): string {
    const cut = path.lastIndexOf('/');
    if (cut < 0) return this.root.id;
    const dir = path.slice(0, cut), had = fresh.get(dir) ?? this.folders.get(dir)?.id;
    if (had) return had;
    const id = uuid(), parent = this.folderFor(dir, add, fresh);
    fresh.set(dir, id); add.push({ id, name: dir.slice(dir.lastIndexOf('/') + 1), parent });
    return id;
  }
  /** Writes files of the repository to their places, and takes others away; folders that are empty after it go too. */
  private async toTree(put: Leaf[], gone: string[] = []): Promise<void> {
    const total = put.length;
    for (let i = 0; i < put.length;) {
      const part: Leaf[] = [];
      let size = 0;
      const got: Uint8Array[] = [];
      while (i < put.length && part.length < BATCH_N && size < BATCH) { const few = put.slice(i, i + 20), b = await this.engine.do.blobs(few.map((l) => l.oid)); few.forEach((l, k) => { part.push(l); got.push(b[k]); size += b[k].length; }); i += few.length; }
      const add: NewThing[] = [], fresh = new Map<string, string>(), files: { l: Leaf; bytes: Uint8Array; parent: string }[] = part.map((l, k) => ({ l, bytes: got[k], parent: this.folderFor(l.path, add, fresh) }));
      const steps: Step[] = add.map((a) => ({ add: [a], drop: [] }));
      for (const f of files) { const name = f.l.path.slice(f.l.path.lastIndexOf('/') + 1), was = this.files.get(f.l.path); steps.push({ add: [{ id: uuid(), name, parent: f.parent, bytes: f.bytes, mime: typeOf(name) }], drop: was ? [was] : [] }); }
      await this.write(steps);
      for (const l of part) { const now = this.files.get(l.path); if (now?.file) this.seen.set(l.path, { file: now.file, oid: l.oid }); }
      this.ways.say('Writing the files to your Disk…', i / total);
    }
    await this.takeAway(gone);
  }
  private async takeAway(paths: string[]): Promise<void> {
    const drop = paths.flatMap((p) => { this.seen.delete(p); const i = this.files.get(p); return i ? [i] : []; });
    for (let i = 0; i < drop.length; i += BATCH_N) await this.write([{ add: [], drop: drop.slice(i, i + BATCH_N) }]);
    // From the deepest up, only folders that a file was taken from.
    const dirs = [...new Set(paths.flatMap((p) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))].sort((a, b) => b.length - a.length), empty: Item[] = [], out = new Set<string>();
    for (const d of dirs) { const f = this.folders.get(d); if (f && !this.now.items.some((i) => i.parent === f.id && !out.has(i.id))) { empty.push(f); out.add(f.id); } }
    for (let i = 0; i < empty.length; i += BATCH_N) await this.write([{ add: [], drop: empty.slice(i, i + BATCH_N) }]);
  }
  /** New packs first, then the state in one step with taking away the one before it. */
  private async save(): Promise<void> {
    await this.engine.do.tidy();
    const { small, packs } = await this.engine.do.keep(), git = this.gitFolder();
    if (!git) throw new Error('The ".git" folder of this repository is not on the Disk any more.');
    for (const p of packs) if (!this.inGit(p)) await this.write([{ add: [{ id: uuid(), name: p, parent: git.id, bytes: await this.engine.do.pack(p) }], drop: [] }]);
    this.packs = packs;
    const state: State = { v: 1, remote: remoteText(this.remote), ...(this.account ? { account: this.account } : {}), seen: [...this.seen].filter(([p]) => this.files.has(p)).map(([p, s]) => [p, s.file, s.oid]), skip: [...this.skip], ...(this.merge ? { merge: this.merge } : {}), packs, small: [] };
    const drop = [this.inGit(STATE), this.inGit(BEGUN)].filter((x): x is Item => !!x);
    await this.write([{ add: [{ id: uuid(), name: STATE, parent: git.id, bytes: packState(state, small) }], drop }]);
  }
  /** Reads the Disk again, and says no if another device wrote this repository since it was opened here. */
  private async fresh(): Promise<void> {
    if (this.engine.over) throw this.engine.over;
    const was = this.inGit(STATE);
    this.now = await again(this.now); this.map();
    if (was && this.inGit(STATE)?.id !== was.id) throw new GitError('This repository was changed on another of your devices meanwhile. Open it again.', 'moved');
  }

  // ---------- what changed ----------
  /** Holds the files on the Disk against git's. Only files that were written since are fetched. */
  private async look(): Promise<void> {
    this.map();
    this.where = await this.engine.do.where();
    this.leaves = await this.engine.do.files(this.where.head, FILES_MAX * 2);
    const rows: Row[] = [], known = new Set<string>();
    for (const l of this.leaves) {
      known.add(l.path);
      const item = this.files.get(l.path);
      if (!item) { if (!this.skip.has(l.path)) rows.push({ path: l.path, kind: 'gone', was: l }); continue; }
      if (this.seen.get(l.path)?.file !== item.file) { this.ways.say('Looking for changes…'); if (this.stopping) throw stopped(); this.seen.set(l.path, { file: item.file!, oid: await this.engine.do.hash((await readFile(item)).bytes) }); }
      if (this.seen.get(l.path)!.oid !== l.oid) rows.push({ path: l.path, kind: 'changed', was: l, item });
    }
    const extra = [...this.files.keys()].filter((p) => !known.has(p));
    if (extra.length) {
      const rules: [string, Uint8Array][] = [];
      for (const [p, i] of this.files) if ((p === '.gitignore' || p.endsWith('/.gitignore')) && i.size < 200_000 && rules.length < 200) rules.push([p, (await readFile(i)).bytes]);
      const out = new Set(rules.length ? await this.engine.do.ignored(rules, extra) : []);
      for (const p of extra) if (!out.has(p)) rows.push({ path: p, kind: 'new', item: this.files.get(p) });
    }
    this.rows = rows.sort((a, b) => (a.path < b.path ? -1 : 1));
  }
  status = (): Promise<void> => during(async () => { await this.fresh(); await this.look(); });
  private bytesOf = async (r: Row): Promise<Uint8Array | null> => (r.item ? (await readFile(r.item)).bytes : null);
  diffOf = (r: Row): Promise<Diff> => during(async () => this.engine.do.diff(r.was?.oid ?? null, await this.bytesOf(r)));
  diffIn = (c: TreeChange): Promise<Diff> => this.engine.do.diff(c.was && c.was.mode !== '160000' ? c.was.oid : null, c.now && c.now.mode !== '160000' ? c.now.oid : null);

  // ---------- commits ----------
  private async changesFrom(rows: Row[]): Promise<Change[]> {
    const out: Change[] = [];
    for (const r of rows) {
      if (r.item && r.item.size > 50 * 1024 * 1024) throw new Error(`"${r.path}" is larger than 50 MB. Files as large as that cannot be committed here.`);
      const b = await this.bytesOf(r);
      out.push({ path: r.path, to: b ? { mode: r.was?.mode ?? '100644', bytes: b } : null });
    }
    return out;
  }
  commit = (paths: string[], message: string, author: Author): Promise<void> => during(async () => {
    if (this.merge) throw new Error('A pull is not finished yet. Finish or cancel it first.');
    await this.fresh(); await this.look();
    const want = new Set(paths), rows = this.rows.filter((r) => want.has(r.path));
    if (!rows.length) throw new Error('None of these files is changed any more.');
    this.ways.say('Committing…');
    await this.engine.do.commit(await this.changesFrom(rows), message, author);
    await this.save(); await this.look();
  });
  /** Files go back to what the last commit has. New ones are deleted. */
  discard = (paths: string[]): Promise<void> => during(async () => {
    await this.fresh(); await this.look();
    const want = new Set(paths), rows = this.rows.filter((r) => want.has(r.path));
    await this.toTree(rows.flatMap((r) => (r.was ? [r.was] : [])), rows.filter((r) => !r.was).map((r) => r.path));
    await this.save(); await this.look();
  });
  log = (most: number, ref: string | null = null): Promise<{ list: CommitInfo[]; more: boolean }> => this.engine.do.log(ref, most);
  changesOf = (oid: string) => this.engine.do.changesOf(oid);

  // ---------- going to another commit ----------
  /** Puts the files of a commit in place of the ones of now. What the person changed is never written over: then it says which files stand in the way. */
  private async goTo(commit: string): Promise<void> {
    const target = await this.engine.do.files(commit, FILES_MAX), { put, skip } = placeable(target), had = new Map(this.leaves.map((l) => [l.path, l]));
    const news = put.filter((l) => { const h = had.get(l.path); return !h || h.oid !== l.oid || (!this.files.has(l.path) && this.skip.has(l.path)); }), sizes = await this.engine.do.sizes(news.map((l) => l.oid));
    const write: Leaf[] = [], own = new Map(this.rows.map((r) => [r.path, r])), block: string[] = [];
    for (const [i, l] of news.entries()) {
      if (sizes[i] > this.now.fileMax) { skip.set(l.path, 'it is larger than a file on the Disk may be'); continue; }
      const mine = this.files.get(l.path), r = own.get(l.path);
      if (mine && (r || !had.has(l.path))) {
        // Changed here, or a file git does not know: only if it is already what is to come.
        const oid = this.seen.get(l.path)?.file === mine.file ? this.seen.get(l.path)!.oid : await this.engine.do.hash((await readFile(mine)).bytes);
        if (oid !== l.oid) block.push(l.path); else this.seen.set(l.path, { file: mine.file!, oid });
        continue;
      }
      if (r?.kind === 'gone') { block.push(l.path); continue; }
      write.push(l);
    }
    const next = new Set(target.map((l) => l.path)), gone: string[] = [];
    for (const l of this.leaves) if (!next.has(l.path) && this.files.has(l.path)) { if (own.get(l.path)) block.push(l.path); else gone.push(l.path); }
    // A file of the person's own where a folder is to come, or the other way round.
    for (const l of write) for (const p of l.path.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))) if (this.files.has(p) && !gone.includes(p)) block.push(p);
    // A folder with files of the person's own where a file is to come.
    for (const l of write) if (this.folders.has(l.path)) for (const r of this.rows) if (r.item && r.path.startsWith(`${l.path}/`)) block.push(r.path);
    if (block.length) throw new GitError(`${[...new Set(block)].slice(0, 5).map((p) => `"${p}"`).join(', ')}${block.length > 5 ? ` and ${block.length - 5} more` : ''} ${block.length === 1 ? 'has a change' : 'have changes'} of yours that would be lost. Commit or discard ${block.length === 1 ? 'it' : 'them'} first.`, 'own');
    const dirs = new Set(write.flatMap((l) => l.path.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))).filter((d) => !this.folders.has(d)));
    if (write.length + dirs.size + 4 > this.now.free.items) throw new Error('There are not enough places for files and folders left on your Disk.');
    // A file gives way to a folder of its name before that folder is made, and folders that are left empty before a file takes their name.
    await this.takeAway(gone);
    await this.toTree(write);
    this.skip = skip;
  }

  // ---------- the server ----------
  private async withServer<T>(pushing: boolean, f: () => Promise<T>): Promise<T> { const d = await this.ways.door(pushing); this.ways.say('Asking the server…'); return this.engine.through(d, f); }
  /** What the server has, without touching a file. */
  fetch = (): Promise<void> => during(async () => { await this.fresh(); const b = this.where.branch; await this.withServer(false, async () => { const { list } = await this.engine.do.branches(); if (list.some((x) => x.name === b)) await this.engine.do.fetch(b); }); await this.save(); await this.look(); });
  pull = (author: () => Promise<Author>): Promise<Pulled> => during(async () => {
    if (this.merge) throw new Error('The pull before this one is not finished yet. Finish or cancel it first.');
    await this.fresh(); await this.look();
    const name = this.where.branch, oldHead = this.where.head;
    let theirs = '', merged!: Awaited<ReturnType<Engine['do']['join']>>;
    await this.withServer(false, async () => {
      const { list } = await this.engine.do.branches();
      if (!list.some((x) => x.name === name)) { if (!list.length) return; throw new Error(`The server has no branch "${name}" yet. Push to send yours there.`); }
      theirs = await this.engine.do.fetch(name);
      merged = await this.engine.do.join(theirs);
      // The two may meet in older commits than were fetched.
      for (const more of [200, 2000, 20_000]) { if (merged.how !== 'apart' || !(await this.engine.do.where()).shallow) break; await this.engine.do.fetch(name, more, true); merged = await this.engine.do.join(theirs); }
    });
    if (!theirs) return { how: 'none', count: 0 };
    const { behind } = await this.engine.do.where();
    if (merged.how === 'apart') throw new Error('Your branch and the one of the server have no commit in common, so they cannot be joined here.');
    if (merged.how === 'none') { await this.save(); await this.look(); return { how: 'none', count: 0 }; }
    if (merged.how === 'forward') { await this.goTo(theirs); await this.engine.do.forward(theirs); await this.save(); await this.look(); return { how: 'forward', count: behind }; }
    if (this.rows.length) { await this.save(); throw new GitError('You and the server both have new commits, so they have to be joined. Commit or discard your changes first, then pull again.', 'own'); }
    const who = await author(), m = merged as Extract<typeof merged, { how: 'both' }>;
    if (!m.clash.length && !m.odd.length) {
      const joined = await this.engine.do.commit(m.files, `Merge branch '${name}' from the server`, who, theirs);
      // A file that git leaves out may stand in the way: then the branch is where it was.
      try { await this.goTo(joined); } catch (e) { if (oldHead && e instanceof GitError && e.code === 'own') await this.engine.do.forward(oldHead); throw e; }
      await this.save(); await this.look();
      return { how: 'both', count: behind };
    }
    // The files lie on the Disk as they are joined so far; the commit is made when the person is done.
    this.ways.say('Joining…');
    const files: Merge['files'] = [], write: { path: string; bytes: Uint8Array }[] = [], gone: string[] = [];
    const ok = placeable(m.files.filter((f) => f.to).map((f) => ({ path: f.path, oid: '', mode: f.to!.mode, type: f.to!.mode === '160000' ? 'commit' as const : 'blob' as const }))).skip;
    for (const f of m.files) {
      const out = ok.get(f.path);
      if (!f.to) { files.push({ path: f.path, mode: null }); if (this.files.has(f.path)) gone.push(f.path); continue; }
      const oid = f.to.oid;
      if (out) { this.skip.set(f.path, out); files.push({ path: f.path, mode: f.to.mode, oid: oid ?? undefined }); continue; }
      files.push({ path: f.path, mode: f.to.mode }); write.push({ path: f.path, bytes: f.to.bytes ?? await this.engine.do.blob(oid!) });
    }
    await this.takeAway(gone);
    this.merge = { theirs, name, clash: m.clash, odd: m.odd.map((path) => ({ path })), files };
    // First the state: should it break off now, the pull can be cancelled.
    await this.save();
    await this.putBytes(write);
    await this.save(); await this.look();
    return { how: 'marks', count: behind };
  });
  private async putBytes(list: { path: string; bytes: Uint8Array }[]): Promise<void> {
    for (const f of list) {
      const add: NewThing[] = [], parent = this.folderFor(f.path, add, new Map()), name = f.path.slice(f.path.lastIndexOf('/') + 1), was = this.files.get(f.path);
      await this.write([...add.map((a) => ({ add: [a], drop: [] })), { add: [{ id: uuid(), name, parent, bytes: f.bytes, mime: typeOf(name) }], drop: was ? [was] : [] }]);
    }
  }
  /** For a file that cannot be joined line by line: the person's own, or the server's. */
  choose = (path: string, take: 'mine' | 'theirs'): Promise<void> => during(async () => {
    const m = this.merge, o = m?.odd.find((x) => x.path === path);
    if (!m || !o) return;
    await this.fresh();
    const from = take === 'theirs' ? await this.engine.do.files(m.theirs, FILES_MAX * 2) : this.leaves, l = from.find((x) => x.path === path);
    m.files = m.files.filter((f) => f.path !== path);
    if (take === 'theirs') m.files.push(l ? { path, mode: l.mode, ...(placeable([l]).skip.size ? { oid: l.oid } : {}) } : { path, mode: null });
    if (l && !placeable([l]).skip.size) await this.toTree([l]); else await this.takeAway([path]);
    o.take = take;
    await this.save(); await this.look();
  });
  /** The clashing files that still hold a mark. */
  marks = (): Promise<string[]> => during(async () => {
    await this.fresh(); await this.look();
    const out: string[] = [];
    for (const p of this.merge?.clash ?? []) { const i = this.files.get(p); if (i && /^(<<<<<<< |>>>>>>> )/m.test(dec.decode((await readFile(i)).bytes))) out.push(p); }
    return out;
  });
  finish = (author: Author): Promise<void> => during(async () => {
    const m = this.merge;
    if (!m) return;
    await this.fresh(); await this.look();
    if (m.odd.some((o) => !o.take)) throw new Error('Choose for every file whose version is to stay.');
    const modes = new Map(m.files.map((f) => [f.path, f])), list = await this.changesFrom(this.rows);
    for (const c of list) { const f = modes.get(c.path); if (c.to && f?.mode) c.to.mode = f.mode; }
    // What cannot lie on the Disk is taken as the server has it.
    for (const f of m.files) if (f.oid && f.mode) list.push({ path: f.path, to: { mode: f.mode, oid: f.oid } }); else if (!f.mode && this.skip.delete(f.path)) list.push({ path: f.path, to: null });
    await this.engine.do.commit(list, `Merge branch '${m.name}' from the server`, author, m.theirs);
    this.merge = undefined;
    await this.save(); await this.look();
  });
  cancelMerge = (): Promise<void> => during(async () => {
    if (!this.merge) return;
    await this.fresh(); await this.look();
    await this.toTree(this.rows.flatMap((r) => (r.was ? [r.was] : [])), this.rows.filter((r) => !r.was && this.merge!.files.some((f) => f.path === r.path)).map((r) => r.path));
    this.merge = undefined; this.skip = placeable(this.leaves).skip;
    await this.save(); await this.look();
  });
  push = (force: boolean): Promise<number> => during(async () => {
    if (this.merge) throw new Error('A pull is not finished yet. Finish or cancel it first.');
    await this.fresh();
    const { branch, ahead } = this.where;
    await this.withServer(true, () => this.engine.do.push(branch, force));
    await this.save(); await this.look();
    return ahead;
  });

  // ---------- branches ----------
  /** The branches of the server, asked now. */
  serverBranches = (): Promise<string[]> => during(async () => { await this.fresh(); return (await this.withServer(false, () => this.engine.do.branches())).list.map((b) => b.name); });
  newBranch = (name: string): Promise<void> => during(async () => {
    if (this.merge) throw new Error('A pull is not finished yet. Finish or cancel it first.');
    await this.fresh();
    if (this.where.locals.some((b) => same(b) === same(name))) throw new Error(`There is a branch "${name}" already.`);
    await this.engine.do.turnTo(name, this.where.head ?? undefined);
    await this.save(); await this.look();
  });
  turnTo = (name: string): Promise<void> => during(async () => {
    if (this.merge) throw new Error('A pull is not finished yet. Finish or cancel it first.');
    await this.fresh(); await this.look();
    if (name === this.where.branch) return;
    let to = await this.engine.do.commitOf(name), fresh = false;
    if (!to) { to = await this.withServer(false, () => this.engine.do.fetch(name, this.where.shallow ? 50 : undefined)); fresh = true; }
    this.ways.say('Changing the files…');
    await this.goTo(to);
    await this.engine.do.turnTo(name, fresh ? to : undefined);
    await this.save(); await this.look();
  });

  // ---------- away from the Disk ----------
  /** Everything of a real clone, for a folder of a computer or a ZIP: git's own files, then the files as they lie on the Disk. */
  async *whole(): AsyncGenerator<[path: string, bytes: Uint8Array, of: number]> {
    const git = await this.engine.do.plain(remoteText(this.remote)), changed = new Map(this.rows.map((r) => [r.path, r])), put = this.leaves.filter((l) => l.type === 'blob' && !changed.has(l.path)), own = this.rows.filter((r) => r.item), of = git.length + put.length + own.length;
    for (const [p, b] of git) yield [`${GIT}/${p}`, b, of];
    for (let i = 0; i < put.length; i += 20) { const few = put.slice(i, i + 20), b = await this.engine.do.blobs(few.map((l) => l.oid)); for (const [k, l] of few.entries()) yield [l.path, b[k], of]; }
    for (const r of own) yield [r.path, (await readFile(r.item!)).bytes, of];
  }
}
/** Takes a repository off the Disk, or what is left of a clone that broke off. */
export const removeRepo = (now: DiskNow, root: Item): Promise<void> => during(async () => { await remove(within(now.items, root.id), [root]); });
export { repoName, diskNow, type DiskNow, type Item };

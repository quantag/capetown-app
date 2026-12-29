// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { OPEN_BYTES } from '../code/store';
import { Stopped, type Entry, type Place } from './place';
import { swap } from './work';

/**
 * A folder of this computer as a place of FM, where the browser lets a page work in a folder the person chose (Chrome,
 * Edge and the Windows app; not Safari, Firefox or phones). FM sees this folder and what is in it, nothing beside or
 * above it, until its window is closed.
 *
 * Also what is dropped into a panel (dropped, below), which can only be read.
 */
type Picker = (o: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
export const hasLocal = (): boolean => typeof (globalThis as any).showDirectoryPicker === 'function';
const up = (p: string) => p.slice(0, p.lastIndexOf('/')) || '/', join = (dir: string, n: string) => (dir === '/' ? `/${n}` : `${dir}/${n}`), last = (p: string) => p.slice(p.lastIndexOf('/') + 1);

export class LocalPlace implements Place {
  title: string; top = '/'; free = null;
  private gone = new Set<string>();
  constructor(private root: FileSystemDirectoryHandle) { this.title = root.name || 'Computer'; }
  private async at(dir: string): Promise<FileSystemDirectoryHandle> {
    let h = this.root;
    try { for (const n of dir.split('/').filter(Boolean)) h = await h.getDirectoryHandle(n); } catch (e: any) { if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') { this.gone.add(dir); throw new Error('This folder is no longer there.'); } throw said(e); }
    return h;
  }
  async list(dir: string): Promise<Entry[]> {
    const h = await this.at(dir), all: FileSystemHandle[] = [], out: Entry[] = [];
    for await (const x of (h as any).values() as AsyncIterable<FileSystemHandle>) all.push(x);
    for (let i = 0; i < all.length; i += 64) out.push(...await Promise.all(all.slice(i, i + 64).map(async (x): Promise<Entry> => {
      const e = { id: join(dir, x.name), name: x.name, size: 0, time: 0, type: '' };
      if (x.kind === 'directory') return { ...e, folder: true };
      // A file that cannot be looked at now (in use, or gone) still has its name.
      const f = await (x as FileSystemFileHandle).getFile().catch(() => null);
      return { ...e, folder: false, size: f?.size ?? 0, time: f?.lastModified ?? 0, type: f?.type ?? '' };
    })));
    return out;
  }
  has(dir: string) { return !this.gone.has(dir); }
  up(dir: string) { return dir === '/' ? null : up(dir); }
  path(dir: string) { return dir; }
  same(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }
  clean(name: string) {
    // eslint-disable-next-line no-control-regex
    const n = name.replace(/[\x00-\x1f\x7f<>:"/\\|?*\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/[. ]+$/, '').trim();
    return n && n.length <= 255 ? n : null;
  }
  async look(e: Entry): Promise<Entry | null> {
    try { const f = await (await (await this.at(up(e.id))).getFileHandle(last(e.id))).getFile(); return { ...e, size: f.size, time: f.lastModified }; } catch (x: any) { if (x?.name === 'NotFoundError' || x?.name === 'TypeMismatchError' || !this.has(up(e.id))) return null; throw said(x, e.name); }
  }
  async read(e: Entry): Promise<Blob> { try { return await (await (await this.at(up(e.id))).getFileHandle(last(e.id))).getFile(); } catch (x) { throw said(x, e.name); } }
  async write(dir: string, name: string, data: Blob, instead?: Entry) {
    const h = await this.at(dir), n = instead?.name ?? this.name(name);
    try {
      if (!instead && await this.there(h, n)) throw new Error(`There is something called "${n}" here already.`);
      // What is written stands beside the file and takes its place only when it is whole; the browser sees to that.
      const w = await (await h.getFileHandle(n, { create: true })).createWritable();
      try { await w.write(data); await w.close(); } catch (x) { await w.abort().catch(() => {}); if (!instead) await h.removeEntry(n).catch(() => {}); throw x; }
    } catch (x) { throw said(x, n); }
  }
  private name(t: string) { const n = this.clean(t); if (!n) throw new Error('This cannot be a name.'); return n; }
  private async there(h: FileSystemDirectoryHandle, n: string): Promise<boolean> {
    for (const f of [() => h.getFileHandle(n), () => h.getDirectoryHandle(n)]) try { await f(); return true; } catch (x: any) { if (x?.name === 'TypeMismatchError') return true; if (x?.name !== 'NotFoundError') throw x; }
    return false;
  }
  async makeFolder(dir: string, name: string) {
    const h = await this.at(dir), n = this.name(name);
    try { if (await this.there(h, n)) throw new Error('There is something with this name here already.'); await h.getDirectoryHandle(n, { create: true }); } catch (x) { throw said(x, n); }
    this.gone.delete(join(dir, n));
    return join(dir, n);
  }
  /** The browser cannot rename in such a folder: the copy stands whole before the old one goes. */
  async change(e: Entry, dir: string, name: string, instead?: Entry) {
    const n = instead?.name ?? this.name(name), to = join(dir, n);
    if (to === e.id) return;
    if (!instead && this.same(to, e.id)) {
      // Only small and capital letters differ, which this computer may take for one name: by way of another one.
      const mid = `${n.slice(0, 200)}.${crypto.randomUUID().slice(0, 8)}`;
      await this.change(e, dir, mid); await this.change({ ...e, id: join(dir, mid), name: mid }, dir, n);
      return;
    }
    if (e.folder) return this.moveDir(e, dir, n);
    if (!(await swap(this, e, this, instead, async () => this.write(dir, n, await this.read(e), instead)))) throw new Error(`"${e.name}" was changed meanwhile, or both names lead to the same file. It was copied, and stays where it was too.`);
  }
  /** File by file, and the folder only when it is empty: what another program puts there meanwhile stays. */
  private async moveDir(e: Entry, dir: string, n: string): Promise<void> {
    const to = await this.makeFolder(dir, n);
    for (const k of await this.list(e.id)) if (k.folder) await this.moveDir(k, to, k.name); else await swap(this, k, this, undefined, async () => this.write(to, k.name, await this.read(k)));
    await this.removeEmpty(e);
  }
  async remove(list: Entry[], stopped?: () => boolean) { for (const e of list) { if (stopped?.()) throw new Stopped(); const h = await this.at(up(e.id)); try { await h.removeEntry(last(e.id), { recursive: e.folder }); } catch (x) { throw said(x, e.name); } if (e.folder) this.gone.add(e.id); } }
  async removeEmpty(e: Entry) { const h = await this.at(up(e.id)); try { await h.removeEntry(last(e.id)); this.gone.add(e.id); } catch (x: any) { if (x?.name !== 'InvalidModificationError') throw said(x, e.name); } }
  async again() { this.gone.clear(); }
  async open(e: Entry) { if (e.size > OPEN_BYTES) throw new Error(`"${e.name}" is too large: files up to 4 MB can be opened.`); return { bytes: new Uint8Array(await (await this.read(e)).arrayBuffer()) }; }
}
function said(e: any, name?: string): Error {
  const what = name ? `"${name}"` : 'This folder';
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return new Error(`The browser does not allow this for ${name ? what : 'this folder'}.`);
  if (e?.name === 'NotFoundError') return new Error(`${what} is no longer there.`);
  if (e?.name === 'NoModificationAllowedError') return new Error(`${what} is in use by another program or cannot be changed.`);
  if (e?.name === 'QuotaExceededError') return new Error('There is no room left on this computer.');
  return e instanceof Error ? e : new Error(String(e));
}
/** The person chooses a folder of this computer in the browser's own window. Null: none chosen. Call it right at the press. */
export async function openLocal(): Promise<LocalPlace | null> {
  try { return new LocalPlace(await ((globalThis as any).showDirectoryPicker as Picker)({ id: 'gatecape-fm', mode: 'readwrite' })); } catch (e: any) { if (e?.name === 'AbortError') return null; throw said(e); }
}

/** Files and whole folders that were dropped into a panel, as a place to copy from. Call it in the drop itself: afterwards the browser has let go of them. */
export function dropped(items: DataTransferItemList): { place: Place; list: Promise<Entry[]> } {
  const tops = [...items].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry?.() ?? i.getAsFile()).filter((x): x is FileSystemEntry | File => !!x);
  const found = new Map<string, FileSystemEntry | File>(), no = async (): Promise<never> => { throw new Error('What was dropped can only be copied.'); };
  const file = (x: FileSystemEntry | File) => (x instanceof File ? Promise.resolve(x) : new Promise<File>((ok, bad) => (x as FileSystemFileEntry).file(ok, bad)));
  const entry = async (x: FileSystemEntry | File, dir: string): Promise<Entry> => {
    let id = join(dir, x.name); for (let n = 2; found.has(id) && found.get(id) !== x; n++) id = join(dir, `${n}:${x.name}`);
    found.set(id, x);
    if (!(x instanceof File) && x.isDirectory) return { id, name: x.name, folder: true, size: 0, time: 0, type: '' };
    const f = await file(x); return { id, name: x.name, folder: false, size: f.size, time: f.lastModified, type: f.type };
  };
  const list = async (dir: string): Promise<Entry[]> => {
    const r = (found.get(dir) as FileSystemDirectoryEntry).createReader(), all: FileSystemEntry[] = [];
    for (;;) { const some = await new Promise<FileSystemEntry[]>((ok, bad) => r.readEntries(ok, bad)); if (!some.length) break; all.push(...some); }
    return Promise.all(all.map((x) => entry(x, dir)));
  };
  const place: Place = { title: 'Dropped', top: '/', free: null, list, look: async (e) => e, has: () => true, up: (d) => (d === '/' ? null : up(d)), path: (d) => d, same: (a, b) => a === b, clean: (n) => n, read: async (e) => file(found.get(e.id)!), write: no, makeFolder: no, change: no, remove: no, removeEmpty: no, again: async () => {}, open: no };
  return { place, list: Promise.all(tops.map((x) => entry(x, '/'))) };
}

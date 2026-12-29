// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { readDisk } from '../code/disk';
import type { Remote } from '../code/store';
import { moveAs, newFolder, remove, upload } from '../disk/disk';
import { again, childrenOf, cleanName, diskNow, pathOf, pathText, putFile, readFile, type DiskNow, type Item } from '../disk/files';
import { isGuest } from '../guest';
import type { Entry, Place } from './place';

/**
 * The person's Disk as a place of FM. How its key is asked for and let go is in ../disk/files.ts, the same for all
 * apps. After a step the list here is brought up to date by hand, so that many files do not ask the server for the
 * whole list each time; again() reads it anew when the work is done.
 */
const entry = (i: Item): Entry => ({ id: i.id, name: i.name, folder: i.folder, size: i.size, time: i.time, type: i.mime, ...(i.meta.c ? { chat: true as const } : {}) });
const at = (dir: string): string | null => dir || null;

export class DiskPlace implements Place {
  title = 'Disk'; top = '';
  /**
   * A list on its way tells of the Disk as it was when it was asked for. If something was done here since, or a newer
   * list has come, it is dropped: an old list says that moved files are still in their old folder, and deleting that
   * folder would take them with it.
   */
  private edits = 0; private asked = 0; private taken = 0;
  constructor(private now: DiskNow) {}
  private async edit<T>(f: () => Promise<T>): Promise<T> { this.edits++; try { return await f(); } finally { this.edits++; } }
  private item(e: Entry): Item { const i = this.now.items.find((x) => x.id === e.id); if (!i) throw new Error(`"${e.name}" is no longer on the Disk.`); return i; }
  private set(items: Item[]) { this.now = { ...this.now, items }; }
  get max() { return Math.floor(this.now.fileMax * 0.999); }
  get free() { return this.now.free.bytes; }
  async list(dir: string) { return childrenOf(this.now.items, at(dir)).map(entry); }
  has(dir: string) { return !dir || this.now.items.some((i) => i.folder && i.id === dir); }
  up(dir: string) { return dir ? this.now.items.find((i) => i.id === dir)?.parent ?? '' : null; }
  path(dir: string) { return pathText(this.now.items, at(dir)); }
  same(a: string, b: string) { return a.toLowerCase() === b.toLowerCase(); }
  clean(name: string) { return cleanName(name); }
  async look(e: Entry) { await this.again(); const i = this.now.items.find((x) => x.id === e.id); return i ? entry(i) : null; }
  async read(e: Entry) { const f = await readFile(this.item(e)); return new Blob([f.bytes], { type: f.type }); }
  write(dir: string, name: string, data: Blob, instead?: Entry, onProgress?: (p: number) => void, _mode?: number, chat?: true) { return this.edit(async () => {
    if (instead) { this.now = (await putFile(this.now, at(dir), name, data, this.item(instead), onProgress, chat)).now; return; }
    if (data.size > this.now.fileMax * 0.999) throw new Error(`"${name}" is larger than a file on the Disk may be (${Math.floor(this.now.fileMax / 1_048_576)} MB).`);
    const id = await upload(this.now.open, this.now.items, at(dir), new File([data], name, { type: data.type, lastModified: data instanceof File ? data.lastModified : Date.now() }), onProgress, chat);
    this.set([...this.now.items, { id, name, parent: at(dir), folder: false, size: data.size, time: Date.now(), mime: data.type, v: 1, meta: { n: name, p: at(dir), ...(chat ? { c: 1 as const } : {}) } }]);
  }); }
  makeFolder(dir: string, name: string) { return this.edit(async () => {
    const id = await newFolder(this.now.open, this.now.items, at(dir), name), n = cleanName(name)!;
    this.set([...this.now.items, { id, name: n, parent: at(dir), folder: true, size: 0, time: Date.now(), mime: '', v: 1, meta: { n, p: at(dir) } }]);
    return id;
  }); }
  change(e: Entry, dir: string, name: string, instead?: Entry) { return this.edit(async () => {
    const i = this.item(e), n = await moveAs(this.now.open, this.now.items, i, at(dir), name, instead && this.item(instead));
    this.set(this.now.items.map((x) => (x.id === i.id ? { ...x, name: n, parent: at(dir), v: x.v + 1, meta: { ...x.meta, n, p: at(dir) } } : x)));
    // The new file stands first, then the one before it goes, as when a file is saved over another (../disk/files.ts).
    if (instead) await this.remove([instead]).catch(() => { throw new Error(`"${n}" is in its place, but the file before it could not be taken away: there are two of this name now. Delete the older one.`); });
  }); }
  remove(list: Entry[]) { return this.edit(async () => {
    await remove(this.now.items, list.map((e) => this.item(e)));
    const gone = new Set(list.map((e) => e.id));
    this.set(this.now.items.filter((i) => !pathOf(this.now.items, i.id).some((x) => gone.has(x.id))));
  }); }
  removeEmpty(e: Entry) { return this.edit(async () => {
    this.now = await again(this.now);
    const i = this.now.items.find((x) => x.id === e.id);
    if (!i || this.now.items.some((x) => x.parent === i.id)) return;
    await remove([i], [i]);
    this.set(this.now.items.filter((x) => x.id !== i.id));
  }); }
  async again() {
    if (isGuest()) return;
    const n = ++this.asked, was = this.edits, got = await again(this.now);
    if (this.edits === was && n > this.taken) { this.taken = n; this.now = got; }
  }
  open(e: Entry): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> { return readDisk(this.now, this.item(e)); }
}

/** The Disk, opened: the Vault asks the person where its key is not held. On the public pages an example to look around in. */
export async function openDiskPlace(): Promise<Place> {
  if (!isGuest()) return new DiskPlace(await diskNow());
  const { info, items } = (await import('../disk/example')).example();
  // No key: whatever would need one asks for the sign-in first (../disk/disk.ts).
  return new DiskPlace({ open: null as never, items, fileMax: info.fileMax, free: { items: info.itemsMax, bytes: info.limit - info.used } });
}

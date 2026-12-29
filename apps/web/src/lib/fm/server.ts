// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { closeLines, lineBack, readRemote, lineTo, remoteAt, servers, writeRemote, type Asks, type Line } from '../code/server';
import type { Remote } from '../code/store';
import { RENAME, SftpError, joined, nameOf, parentOf, rawFrom, showOf, type Entry as Row } from '../ssh/sftp';
import { title } from '../ssh/store';
import { Stopped, type Entry, type Place } from './place';

/**
 * A server of the SSH client as a place of FM, over SFTP. How it is connected and signed in to is in ../code/server.ts,
 * the packets are in ../ssh/sftp.ts. Nothing here runs a command on the server.
 *
 * A folder is named by its real path, a file by its path, both in the server's own bytes; `name` is the same as text to
 * show, with what could mislead taken out. A name that the person did not change goes back to the server as it came.
 * Links are never followed by a step that changes something: deleting takes the link, and a folder behind a link is
 * not walked through.
 */
export { closeLines, servers, writeRemote, type Asks };
/** Files go through the memory of this device; more than this is not tried. */
export const FILE_MAX = 512 * 1024 * 1024;
const SHOWN_MAX = 5000, AHEAD = 24, LINKS_MAX = 400, DEEP = 60;
const NO_FILE = 2;
const type = (mode: number | undefined) => (mode ?? 0) & 0o170000, DIR = 0o040000, FILE = 0o100000, LINK = 0o120000;

export class ServerPlace implements Place {
  title: string; top = '/'; home: string; machine: string; max = FILE_MAX; free: number | null = null;
  /** Folders as they were listed since again(), brought up to date by hand after each step. */
  private known = new Map<string, { rows: Row[]; list: Entry[]; cut: boolean }>();
  /** Folders the server no longer has. */
  private gone = new Set<string>();
  /** Counts the steps: a list that was asked for before a step is not kept after it. */
  private edits = 0;
  constructor(readonly line: Line) { this.title = title(line.server); this.home = line.home; this.machine = line.print; }

  /** Where it leads: user, address and port. */
  get leads() { return this.line.at; }
  private get sftp() { return this.line.sftp; }
  private async edit<T>(f: () => Promise<T>): Promise<T> { this.edits++; try { return await f(); } finally { this.edits++; } }
  private forget(...dirs: string[]) { for (const d of dirs) this.known.delete(d); }
  private row(e: Entry): Row | undefined { return this.known.get(parentOf(e.id))?.rows.find((r) => r.raw === nameOf(e.id)); }

  async list(dir: string, fresh = false): Promise<Entry[]> {
    const had = this.known.get(dir);
    if (had && !fresh) return had.list;
    const was = this.edits;
    let got;
    try { got = await this.sftp.list(dir, SHOWN_MAX); } catch (e) { if (e instanceof SftpError && e.code === NO_FILE) this.gone.add(dir); throw e; }
    this.gone.delete(dir);
    // What a link leads to is asked for, a few hundred at most; one that leads nowhere is shown as a file.
    const links = got.entries.filter((r) => r.kind === 'link').slice(0, LINKS_MAX), to = new Map<string, { size?: number; mode?: number }>();
    for (let i = 0; i < links.length; i += 32) await Promise.all(links.slice(i, i + 32).map(async (r) => { const a = await this.sftp.stat(joined(dir, r.raw)).catch((e) => { if (this.sftp.ended) throw e; return null; }); if (a) to.set(r.raw, a); }));
    const list = got.entries.map((r): Entry => {
      const t = to.get(r.raw);
      return { id: joined(dir, r.raw), name: r.show, folder: r.kind === 'dir' || (!!t && type(t.mode) === DIR), size: (r.kind === 'link' ? t?.size : r.size) ?? 0, time: (r.mtime ?? 0) * 1000, type: '', ...(r.kind === 'link' ? { odd: 'link' as const } : r.kind === 'other' ? { odd: 'other' as const } : {}), ...(t?.mode !== undefined ? { mode: t.mode } : r.mode !== undefined ? { mode: r.mode } : {}) };
    });
    if (was === this.edits) this.known.set(dir, { rows: got.entries, list, cut: got.more });
    return list;
  }
  cut(dir: string) { return !!this.known.get(dir)?.cut; }
  has(dir: string) { return !this.gone.has(dir); }
  up(dir: string) { return dir === '/' ? null : parentOf(dir); }
  path(dir: string) { return showOf(dir); }
  same(a: string, b: string) { return a === b; }
  clean(name: string) {
    // eslint-disable-next-line no-control-regex
    const n = name.replace(/[\x00-\x1f\x7f]/g, '').replace(/\//g, '_');
    return n.trim() && n !== '.' && n !== '..' && rawFrom(n).length <= 255 ? n : null;
  }
  async real(dir: string) { return this.sftp.realpath(dir); }
  async seek(dir: string, typed: string): Promise<{ dir: string; name?: string }> {
    const t = typed.trim(), raw = rawFrom(t.startsWith('~') ? `${showOf(this.home)}${t.slice(1)}` : t), full = (raw.startsWith('/') ? raw : joined(dir, raw)).replace(/(.)\/+$/, '$1');
    const at = async (p: string) => { try { const real = await this.sftp.realpath(p); return type((await this.sftp.stat(real)).mode) === DIR ? real : null; } catch (e) { if (this.sftp.ended) throw e; return null; } };
    const there = await at(full);
    if (there) return { dir: there };
    const up = t.endsWith('/') ? null : await at(parentOf(full)), name = this.clean(showOf(nameOf(full)));
    if (!up) throw new Error(`There is no folder "${showOf(t.endsWith('/') ? full : parentOf(full))}" on ${this.title}. Make it first.`);
    if (!name) throw new Error('This cannot be a name.');
    return { dir: up, name };
  }
  private raw(dir: string, name: string): string { const n = this.clean(name); if (!n) throw new Error(`"${name}" cannot be a name on a server.`); return joined(dir, rawFrom(n)); }

  async look(e: Entry): Promise<Entry | null> {
    let a; try { a = await this.sftp.lstat(e.id); } catch (x) { if (x instanceof SftpError && x.code === NO_FILE) return null; throw x; }
    const { odd: _, ...plain } = e, t = type(a.mode);
    return { ...plain, folder: t === DIR, size: a.size ?? 0, time: (a.mtime ?? 0) * 1000, ...(t === DIR || t === FILE ? {} : { odd: t === LINK ? 'link' as const : 'other' as const }) };
  }
  async read(e: Entry, onProgress?: (p: number) => void) {
    try { return new Blob((await this.sftp.pieces(e.id, FILE_MAX, AHEAD, onProgress)).parts, { type: e.type }); } catch (x: any) {
      throw x.message === 'too large' ? new Error(`"${e.name}" is too large: files up to 512 MB go through FM.`) : x.message === 'This is not a plain file.' ? new Error(`"${e.name}" is not a plain file, so it cannot be read.`) : x;
    }
  }
  /** Puts a file of the server in the place of `instead`: with its rights and owner where that can be, as in the code editor. */
  private async over(instead: Entry, data: Blob, onProgress?: (p: number) => void) {
    if (instead.odd) throw new Error(`"${instead.name}" on the server is a link or a device, so it is not written over. Delete it first, or keep both.`);
    const r = this.row(instead) ?? (await this.sftp.list(parentOf(instead.id), SHOWN_MAX)).entries.find((x) => x.raw === nameOf(instead.id)), attrs = await this.sftp.lstat(instead.id);
    if (type(attrs.mode) !== FILE) throw new Error(`"${instead.name}" is another thing on the server now. Nothing was written.`);
    await this.sftp.writeBack(instead.id, data, { bytes: async () => (await this.sftp.read(instead.id, FILE_MAX / 8).catch((x) => { throw x.message === 'too large' ? new Error(`"${instead.name}" is too large to be written over safely on this server. Delete it first, or keep both.`) : x; })).bytes, attrs, links: r?.links, extra: r?.extra }, this.line.me, AHEAD, onProgress);
  }
  write(dir: string, name: string, data: Blob, instead?: Entry, onProgress?: (p: number) => void, mode?: number) { return this.edit(async () => {
    if (data.size > FILE_MAX) throw new Error(`"${name}" is too large: files up to 512 MB go through FM.`);
    const path = instead ? instead.id : this.raw(dir, name);
    if (instead) await this.over(instead, data, onProgress);
    else await this.sftp.create(path, data, AHEAD, onProgress, mode);
    this.note(dir, path, { raw: nameOf(path), show: showOf(nameOf(path)), kind: 'file', size: data.size, mtime: Date.now() / 1000 });
  }); }
  /** The list that is known, with what a step just put there. */
  private note(dir: string, path: string, r: Row) {
    const k = this.known.get(dir);
    if (!k) return;
    const e: Entry = { id: path, name: r.show, folder: r.kind === 'dir', size: r.size ?? 0, time: (r.mtime ?? 0) * 1000, type: '' };
    this.known.set(dir, { ...k, rows: [...k.rows.filter((x) => x.raw !== r.raw), r], list: [...k.list.filter((x) => x.id !== path), e] });
  }
  private drop(path: string) {
    const dir = parentOf(path), k = this.known.get(dir);
    if (k) this.known.set(dir, { ...k, rows: k.rows.filter((x) => x.raw !== nameOf(path)), list: k.list.filter((x) => x.id !== path) });
    for (const d of [...this.known.keys()]) if (d === path || d.startsWith(`${path}/`)) this.known.delete(d);
  }
  makeFolder(dir: string, name: string) { return this.edit(async () => {
    const path = this.raw(dir, name);
    if ((await this.list(dir)).some((e) => e.id === path)) throw new Error('There is something with this name here already.');
    await this.sftp.mkdir(path);
    this.gone.delete(path);
    this.note(dir, path, { raw: nameOf(path), show: showOf(nameOf(path)), kind: 'dir', mtime: Date.now() / 1000 });
    return path;
  }); }
  change(e: Entry, dir: string, name: string, instead?: Entry) { return this.edit(async () => {
    const to = instead ? instead.id : name === e.name ? joined(dir, nameOf(e.id)) : this.raw(dir, name);
    if (to === e.id) return;
    try {
      if (!instead) await this.sftp.rename(e.id, to);
      else if (this.sftp.has(RENAME)) await this.sftp.rename(e.id, to, true);
      else {
        // A server that does not rename over a file: the one before steps aside, and comes back if it does not work.
        const aside = `${to}.${crypto.randomUUID().slice(0, 8)}~`;
        await this.sftp.rename(to, aside);
        try { await this.sftp.rename(e.id, to); } catch (x) { await this.sftp.rename(aside, to).catch(() => { throw new Error(`"${instead.name}" could not be replaced. How it was before is in "${showOf(nameOf(aside))}" beside it.`); }); throw x; }
        await this.sftp.remove(aside);
      }
    } catch (x: any) { throw x instanceof SftpError && x.code === 4 ? new Error(`The server did not move "${e.name}". It may lie on another drive of the server than this folder: copy it there and delete it here.`) : x; }
    finally { this.forget(dir, parentOf(e.id)); }
    this.drop(e.id);
  }); }
  remove(list: Entry[], stopped: () => boolean = () => false) { return this.edit(async () => { for (const e of list) await this.one(e, 0, stopped); }); }
  /**
   * Each folder is looked at and listed anew right before it is emptied: a list may be old, and opening a folder follows
   * a link that somebody put in its place, so what lies behind it would go. Between the look and the list a very
   * small gap stays, which SFTP has no way to close.
   */
  private async one(e: Entry, deep: number, stopped: () => boolean): Promise<void> {
    if (stopped()) throw new Stopped();
    if (deep > DEEP) throw new Error(`"${e.name}" lies too deep in folders to be deleted here.`);
    if (e.folder && !e.odd) {
      for (;;) {
        if (stopped()) throw new Stopped();
        if (type((await this.sftp.lstat(e.id)).mode) !== DIR) throw new Error(`"${e.name}" is no folder any more, somebody changed it on the server. It was not deleted.`);
        const got = await this.sftp.list(e.id, SHOWN_MAX);
        for (const r of got.entries) if (r.kind === 'dir') await this.one({ id: joined(e.id, r.raw), name: r.show, folder: true, size: 0, time: 0, type: '' }, deep + 1, stopped);
        const files = got.entries.filter((r) => r.kind !== 'dir');
        for (let i = 0; i < files.length; i += AHEAD) { if (stopped()) throw new Stopped(); await Promise.all(files.slice(i, i + AHEAD).map((r) => this.sftp.remove(joined(e.id, r.raw)))); }
        if (!got.more) break;
      }
      await this.sftp.rmdir(e.id);
      this.gone.add(e.id);
    } else await this.sftp.remove(e.id);
    this.drop(e.id);
  }
  /** The server itself refuses to delete a folder that has something in it. */
  removeEmpty(e: Entry) { return this.edit(async () => {
    try { await this.sftp.rmdir(e.id); } catch (x) { if (!this.sftp.ended && (await this.sftp.list(e.id, 1)).entries.length) return; throw x; }
    this.gone.add(e.id); this.drop(e.id);
  }); }
  async again() { this.known.clear(); this.gone.clear(); this.free = await this.sftp.free(this.home).catch(() => null); if (this.sftp.ended) throw new SftpError('The connection to the server ended.'); }
  open(e: Entry): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> { return readRemote(this.line, e.id); }
}

export async function openServer(id: string, say: (text: string) => void, asks: Asks): Promise<ServerPlace> {
  const p = new ServerPlace(await lineTo(id, say, asks));
  await p.again();
  return p;
}
/** A new text of the editor, written into its folder. `at`: where the server led when the text was begun; it goes nowhere else. */
export async function newText(id: string, at: string, title: string, dir: string, name: string, data: Uint8Array<ArrayBuffer>, say: (text: string) => void, asks: Asks): Promise<Remote> {
  const line = await lineBack({ server: id, at, title }, 'text was begun on', say, asks), path = joined(dir, rawFrom(name));
  say('Saving…');
  await line.sftp.create(path, data);
  return remoteAt(line, path, data);
}

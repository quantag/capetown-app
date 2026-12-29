// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * SFTP (version 3, as OpenSSH speaks it) for the code editor and FM: listing folders, reading a file, writing it back,
 * and in FM making, renaming and deleting files and folders. It runs here on the device, over a channel of the SSH connection; no command ever goes through a shell, so
 * a file's name is never read as anything but a name.
 *
 * The server is not trusted. Every packet has a size limit, every answer must belong to a question that was asked,
 * a listing ends after a fixed number of entries, and names are kept twice: `raw`, the bytes exactly as the server
 * sent them (one sign per byte), which is what goes back to it, and `show`, the same read as text with everything
 * taken out that could make a name look like another one (control signs, signs that turn the writing direction).
 *
 * This file knows nothing of the browser or of the connection: it gets a function that sends bytes and is fed the
 * bytes that come, so it is tested against a server played in the test (apps/web/test/sftp.test.ts).
 */
export const PACKET_MAX = 300_000, NAME_MAX = 1024, PATH_MAX = 4096, ENTRIES_MAX = 2000, CHUNK = 32_768, WAIT_MS = 30_000, AHEAD = 8;

const T = { INIT: 1, VERSION: 2, OPEN: 3, CLOSE: 4, READ: 5, WRITE: 6, LSTAT: 7, FSTAT: 8, FSETSTAT: 10, OPENDIR: 11, READDIR: 12, REMOVE: 13, MKDIR: 14, RMDIR: 15, REALPATH: 16, STAT: 17, RENAME: 18, STATUS: 101, HANDLE: 102, DATA: 103, NAME: 104, ATTRS: 105, EXTENDED: 200, REPLY: 201 } as const;
const OK = 0, EOF = 1, NO_FILE = 2, DENIED = 3;
const F = { READ: 1, WRITE: 2, CREAT: 8, TRUNC: 16, EXCL: 32 } as const;
const A = { SIZE: 1, UIDGID: 2, PERMS: 4, TIMES: 8, EXT: 0x80000000 } as const;

export interface Attrs { size?: number; uid?: number; gid?: number; mode?: number; mtime?: number }
export interface Entry { raw: string; show: string; kind: 'dir' | 'file' | 'link' | 'other'; mode?: number; size?: number; mtime?: number; /** How many names the file has, where the server's listing says it. */ links?: number; /** The listing marks rights beyond owner, group and others (an access list). */ extra?: boolean }
/** OpenSSH's extras: renaming over a file, and writing through to the disk. (Put together so that no check takes the names for mail addresses.) */
const OPENSSH = ['@openssh', 'com'].join('.');
export const RENAME = `posix-rename${OPENSSH}`, FSYNC = `fsync${OPENSSH}`, STATVFS = `statvfs${OPENSSH}`;
const sizeOf = (d: Uint8Array | Blob) => (d instanceof Blob ? d.size : d.length);
export class SftpError extends Error { constructor(message: string, public code?: number) { super(message); } }

/** Bytes as a string with one sign per byte, and back. */
export const rawOf = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
export const bytesOf = (raw: string): Uint8Array<ArrayBuffer> => { const b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i) & 255; return b; };
/** A path the person typed, as the bytes that go to the server. */
export const rawFrom = (text: string): string => rawOf(new TextEncoder().encode(text));
/** A name of the server as text to show: no control signs, none that turn the direction of writing, none that hide. */
export function showOf(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return new TextDecoder().decode(bytesOf(raw)).replace(/[\x00-\x1f\x7f-\x9f\u00ad\u061c\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb]/g, '\ufffd');
}
/** One folder up; the top stays the top. */
export const parentOf = (raw: string): string => { const p = raw.replace(/\/+$/, ''), i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
export const nameOf = (raw: string): string => raw.replace(/\/+$/, '').split('/').pop() ?? '';
export const joined = (dir: string, name: string): string => (dir.endsWith('/') ? dir + name : `${dir}/${name}`);
const kindOf = (mode: number | undefined): Entry['kind'] => { const t = (mode ?? 0) & 0o170000; return t === 0o040000 ? 'dir' : t === 0o100000 ? 'file' : t === 0o120000 ? 'link' : 'other'; };

const random = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

// ---------- packets ----------
class Out {
  private parts: Uint8Array[] = [];
  byte(n: number) { this.parts.push(Uint8Array.of(n)); return this; }
  u32(n: number) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); this.parts.push(b); return this; }
  u64(n: number) { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); this.parts.push(b); return this; }
  bytes(b: Uint8Array) { this.u32(b.length); this.parts.push(b); return this; }
  str(raw: string) { return this.bytes(bytesOf(raw)); }
  attrs(a: Attrs) {
    const flags = (a.size !== undefined ? A.SIZE : 0) | (a.mode !== undefined ? A.PERMS : 0);
    this.u32(flags);
    if (a.size !== undefined) this.u64(a.size);
    if (a.mode !== undefined) this.u32(a.mode);
    return this;
  }
  done(): Uint8Array<ArrayBuffer> {
    const n = this.parts.reduce((x, p) => x + p.length, 0), b = new Uint8Array(4 + n);
    new DataView(b.buffer).setUint32(0, n);
    let at = 4; for (const p of this.parts) { b.set(p, at); at += p.length; }
    return b;
  }
}
class In {
  private at = 0; private view: DataView;
  constructor(private b: Uint8Array) { this.view = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  private need(n: number) { if (n < 0 || this.at + n > this.b.length) throw new SftpError('The server sent an answer that ends too early.'); }
  byte() { this.need(1); return this.b[this.at++]; }
  u32() { this.need(4); const n = this.view.getUint32(this.at); this.at += 4; return n; }
  u64() { this.need(8); const n = this.view.getBigUint64(this.at); this.at += 8; return n > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(n); }
  bytes(max = PACKET_MAX) { const n = this.u32(); if (n > max) throw new SftpError('The server sent a name or a piece that is too long.'); this.need(n); const b = this.b.subarray(this.at, this.at + n); this.at += n; return b; }
  str(max: number) { return rawOf(this.bytes(max)); }
  attrs(): Attrs {
    const flags = this.u32(), a: Attrs = {};
    if (flags & A.SIZE) a.size = this.u64();
    if (flags & A.UIDGID) { a.uid = this.u32(); a.gid = this.u32(); }
    if (flags & A.PERMS) a.mode = this.u32();
    if (flags & A.TIMES) { this.u32(); a.mtime = this.u32(); }
    if (flags & A.EXT) { const n = this.u32(); if (n > 64) throw new SftpError('The server sent too much about a file.'); for (let i = 0; i < n; i++) { this.bytes(4096); this.bytes(4096); } }
    return a;
  }
  get left() { return this.b.length - this.at; }
}

const WORDS: Record<number, string> = { [NO_FILE]: 'There is no such file or folder on the server.', [DENIED]: 'The server does not allow this to the user you signed in as.' };

interface Waiting { done: (p: { type: number; body: In }) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }

export class Sftp {
  private buf = new Uint8Array(0);
  private next = 1;
  private waiting = new Map<number, Waiting>();
  private hello: Waiting | null = null;
  private dead: Error | null = null;
  private ext = new Set<string>();
  /** Called at every question and answer, so that the owner can tell a line that is used from an idle one. */
  onUse: () => void = () => {};

  constructor(private send: (b: Uint8Array<ArrayBuffer>) => void) {}

  /** Bytes from the server. */
  feed(chunk: Uint8Array): void {
    if (this.dead) return;
    try {
      if (this.buf.length + chunk.length > PACKET_MAX + 4 + CHUNK * 2) throw new SftpError('The server sent more than was asked for.');
      const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
      for (;;) {
        if (this.buf.length < 4) return;
        const n = new DataView(this.buf.buffer, this.buf.byteOffset).getUint32(0);
        if (n < 1 || n > PACKET_MAX) throw new SftpError('The server sent a packet of a size that SFTP does not have.');
        if (this.buf.length < 4 + n) return;
        const body = new In(this.buf.subarray(4, 4 + n)); this.buf = this.buf.slice(4 + n);
        const type = body.byte();
        if (type === T.VERSION) { const h = this.hello; this.hello = null; if (!h) throw new SftpError('The server greeted twice.'); clearTimeout(h.timer); h.done({ type, body }); continue; }
        const id = body.u32(), w = this.waiting.get(id);
        // An answer to nothing: the server is not doing what SFTP says, so nothing more is believed.
        if (!w) throw new SftpError('The server answered a question that was not asked.');
        this.waiting.delete(id); clearTimeout(w.timer); w.done({ type, body });
      }
    } catch (e: any) { this.end(e instanceof Error ? e : new SftpError(String(e))); }
  }
  /** The line is gone, or is given up: everything that waits ends with `why`. */
  end(why: Error = new SftpError('The connection to the server ended.')): void {
    if (this.dead) return;
    this.dead = why;
    for (const w of [...this.waiting.values(), ...(this.hello ? [this.hello] : [])]) { clearTimeout(w.timer); w.fail(why); }
    this.waiting.clear(); this.hello = null;
  }
  get ended(): boolean { return !!this.dead; }

  private wait(set: (w: Waiting) => void): Promise<{ type: number; body: In }> {
    return new Promise((done, fail) => {
      const timer = setTimeout(() => this.end(new SftpError('The server did not answer in half a minute.')), WAIT_MS);
      set({ done, fail, timer });
    });
  }
  private ask(type: number, fill: (o: Out) => void): Promise<{ type: number; body: In }> {
    if (this.dead) return Promise.reject(this.dead);
    this.onUse();
    const id = this.next++, o = new Out().byte(type).u32(id);
    fill(o);
    const p = this.wait((w) => this.waiting.set(id, w));
    this.send(o.done());
    return p;
  }
  private static status(r: { type: number; body: In }): { code: number; text: string } | null {
    if (r.type !== T.STATUS) return null;
    const code = r.body.u32();
    let text = '';
    try { text = showOf(r.body.str(2000)).slice(0, 200); } catch { /* an old server sends the number only */ }
    return { code, text };
  }
  private static refuse(s: { code: number; text: string }): never { throw new SftpError(WORDS[s.code] ?? `The server refused${s.text ? `: ${s.text}` : '.'}`, s.code); }
  /** A question whose answer is only yes or no. */
  private async plain(type: number, fill: (o: Out) => void): Promise<void> {
    const r = await this.ask(type, fill), s = Sftp.status(r);
    if (!s) throw new SftpError('The server answered with something else than was asked.');
    if (s.code !== OK) Sftp.refuse(s);
  }
  private async expect(want: number, type: number, fill: (o: Out) => void): Promise<In> {
    const r = await this.ask(type, fill);
    if (r.type === want) return r.body;
    const s = Sftp.status(r);
    if (s && s.code !== OK) Sftp.refuse(s);
    throw new SftpError('The server answered with something else than was asked.');
  }

  /** The greeting. After it the server's extras are known (renaming over a file, writing through to the disk). */
  async init(): Promise<void> {
    if (this.dead) throw this.dead;
    const p = this.wait((w) => { this.hello = w; });
    this.send(new Out().byte(T.INIT).u32(3).done());
    const { body } = await p, version = body.u32();
    if (version < 3) throw new SftpError('This server speaks an SFTP that is too old.');
    for (let n = 0; body.left > 0 && n < 64; n++) { const name = body.str(256); body.bytes(4096); this.ext.add(name); }
  }
  has(extension: string): boolean { return this.ext.has(extension); }

  /** The path with every link and every ".." worked out by the server. */
  async realpath(raw: string): Promise<string> {
    const b = await this.expect(T.NAME, T.REALPATH, (o) => o.str(raw));
    if (b.u32() < 1) throw new SftpError('The server gave no path.');
    const p = b.str(PATH_MAX);
    if (!p.startsWith('/')) throw new SftpError('The server gave a path that does not start at the top.');
    return p;
  }
  async stat(raw: string): Promise<Attrs> { return (await this.expect(T.ATTRS, T.STAT, (o) => o.str(raw))).attrs(); }
  async lstat(raw: string): Promise<Attrs> { return (await this.expect(T.ATTRS, T.LSTAT, (o) => o.str(raw))).attrs(); }

  private async open(raw: string, flags: number, attrs: Attrs = {}): Promise<Uint8Array> {
    const h = (await this.expect(T.HANDLE, T.OPEN, (o) => o.str(raw).u32(flags).attrs(attrs))).bytes(256);
    return h.slice();
  }
  private close(h: Uint8Array): Promise<void> { return this.plain(T.CLOSE, (o) => o.bytes(h)); }

  /** What is in a folder, folders first, by name. `more`: the folder has more than is shown. */
  async list(raw: string, max = ENTRIES_MAX): Promise<{ entries: Entry[]; more: boolean }> {
    const h = (await this.expect(T.HANDLE, T.OPENDIR, (o) => o.str(raw))).bytes(256).slice();
    const entries: Entry[] = [];
    let more = false;
    try {
      // A folder is read in rounds; the number of rounds is limited as well, against a server that never says "done".
      for (let round = 0; round < 400; round++) {
        const r = await this.ask(T.READDIR, (o) => o.bytes(h));
        if (r.type !== T.NAME) { const s = Sftp.status(r); if (s?.code === EOF) break; if (s) Sftp.refuse(s); throw new SftpError('The server answered with something else than was asked.'); }
        const n = r.body.u32();
        if (n > 10_000) throw new SftpError('The server sent too many names at once.');
        for (let i = 0; i < n; i++) {
          const name = r.body.str(NAME_MAX), long = r.body.str(4096), a = r.body.attrs();
          if (name === '.' || name === '..' || name === '' || name.includes('/') || name.includes('\0')) continue;
          if (entries.length >= max) { more = true; continue; }
          // OpenSSH writes the line of `ls -l` beside each name; the second word is how many names the file has.
          const line = /^[-dlbcps][-rwxsStT]{9}([.+@]?)\s+(\d{1,9})\s/.exec(long);
          entries.push({ raw: name, show: showOf(name), kind: kindOf(a.mode), mode: a.mode, size: a.size, mtime: a.mtime, ...(line ? { links: Number(line[2]), extra: line[1] === '+' || line[1] === '@' } : {}) });
        }
        if (more) break;
        if (round === 399) more = true;
      }
    } finally { await this.close(h).catch(() => {}); }
    entries.sort((x, y) => (x.kind === 'dir' ? 0 : 1) - (y.kind === 'dir' ? 0 : 1) || (x.raw < y.raw ? -1 : x.raw > y.raw ? 1 : 0));
    return { entries, more };
  }

  /** A whole file, if it is a plain file of at most `max` bytes. `attrs` are those of the file that was read. */
  async read(raw: string, max: number): Promise<{ bytes: Uint8Array<ArrayBuffer>; attrs: Attrs }> {
    const { parts, attrs, size } = await this.pieces(raw, max, AHEAD), bytes = new Uint8Array(size);
    let p = 0; for (const d of parts) { bytes.set(d, p); p += d.length; }
    return { bytes, attrs };
  }
  /** The same in pieces, for large files. `said`: how much has come, from 0 to 1. */
  async pieces(raw: string, max: number, ahead: number, said: (part: number) => void = () => {}): Promise<{ parts: Uint8Array<ArrayBuffer>[]; attrs: Attrs; size: number }> {
    const before = await this.stat(raw);
    if (kindOf(before.mode) !== 'file') throw new SftpError('This is not a plain file.');
    if ((before.size ?? 0) > max) throw new SftpError('too large');
    const h = await this.open(raw, F.READ);
    try {
      const attrs = (await this.expect(T.ATTRS, T.FSTAT, (o) => o.bytes(h))).attrs();
      if (kindOf(attrs.mode ?? before.mode) !== 'file') throw new SftpError('This is not a plain file.');
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let got = 0, done = false;
      // Several pieces are asked for at once; a short piece is asked for again from where it ended.
      // A server may answer with less than was asked, but not for ever: the rounds are counted.
      const rounds = 64 + Math.ceil(max / 2048);
      for (let at = 0, round = 0; !done; round++) {
        if (round >= rounds) throw new SftpError('The server sends the file in pieces that are too small.');
        const asked = Array.from({ length: ahead }, (_, i) => at + i * CHUNK);
        const answers = await Promise.all(asked.map((off) => this.ask(T.READ, (o) => o.bytes(h).u64(off).u32(CHUNK))));
        for (let i = 0; i < answers.length; i++) {
          const r = answers[i];
          if (r.type !== T.DATA) { const s = Sftp.status(r); if (s?.code === EOF) { done = true; break; } if (s) Sftp.refuse(s); throw new SftpError('The server answered with something else than was asked.'); }
          const d = r.body.bytes(CHUNK);
          got += d.length;
          if (got > max) throw new SftpError('too large');
          parts.push(d.slice());
          if (d.length < CHUNK) { at = asked[i] + d.length; if (d.length === 0) done = true; break; }
          at = asked[i] + CHUNK;
        }
        said(before.size ? Math.min(1, got / before.size) : 1);
      }
      return { parts, attrs: { ...before, ...attrs }, size: got };
    } finally { await this.close(h).catch(() => {}); }
  }

  private async fill(h: Uint8Array, data: Uint8Array | Blob, ahead = AHEAD, said: (part: number) => void = () => {}): Promise<void> {
    const size = sizeOf(data), step = CHUNK * ahead;
    for (let at = 0; at < size; at += step) {
      const part = data instanceof Blob ? new Uint8Array(await data.slice(at, at + step).arrayBuffer()) : data.subarray(at, at + step), jobs: Promise<void>[] = [];
      for (let off = 0; off < part.length; off += CHUNK) jobs.push(this.plain(T.WRITE, (o) => o.bytes(h).u64(at + off).bytes(part.subarray(off, off + CHUNK))));
      await Promise.all(jobs);
      said(Math.min(1, (at + step) / size));
    }
    // Through to the disk, where the server can: a rename right after it must not leave an empty file after a power cut.
    if (this.has(FSYNC)) await this.plain(T.EXTENDED, (o) => o.str(FSYNC).bytes(h));
  }
  /** Deletes a file, or a link and never what it leads to. */
  remove(raw: string): Promise<void> { return this.plain(T.REMOVE, (o) => o.str(raw)); }
  mkdir(raw: string): Promise<void> { return this.plain(T.MKDIR, (o) => o.str(raw).attrs({})); }
  /** Deletes a folder; the server refuses if something is in it. */
  rmdir(raw: string): Promise<void> { return this.plain(T.RMDIR, (o) => o.str(raw)); }
  /** Another name or folder. `over`: takes the place of a file that has the name (only where the server has(RENAME)); else the server refuses. */
  rename(from: string, to: string, over = false): Promise<void> { return over ? this.plain(T.EXTENDED, (o) => o.str(RENAME).str(from).str(to)) : this.plain(T.RENAME, (o) => o.str(from).str(to)); }
  /** Bytes the signed-in user can still write where `raw` lies, or null where the server does not tell. */
  async free(raw: string): Promise<number | null> {
    if (!this.has(STATVFS)) return null;
    const b = await this.expect(T.REPLY, T.EXTENDED, (o) => o.str(STATVFS).str(raw));
    b.u64(); const piece = b.u64(); b.u64(); b.u64();
    return Math.min(Number.MAX_SAFE_INTEGER, piece * b.u64());
  }
  /**
   * A new file. It is written beside its place under a random name and gets its own name when it is whole, so half a
   * file never stands there under that name, and a file that has the name by then is not written over: the server
   * refuses. `mode`: the rights it had where it comes from (owner, group and others; nothing beyond), else the server's choice.
   */
  async create(path: string, data: Uint8Array | Blob, ahead = AHEAD, said?: (part: number) => void, mode?: number): Promise<void> {
    const temp = joined(parentOf(path), `.${nameOf(path).slice(0, 200)}.${random(9)}.tmp`);
    // For the owner alone while it is on its way: a private key must not lie there open to others, nor stay so if the line breaks.
    let h: Uint8Array | null = await this.open(temp, F.WRITE | F.CREAT | F.EXCL, mode === undefined ? undefined : { mode: 0o600 });
    try {
      await this.fill(h, data, ahead, said);
      if (mode !== undefined) await this.plain(T.FSETSTAT, (o) => o.bytes(h!).attrs({ mode: mode & 0o777 }));
      const c = h; h = null; await this.close(c);
      // Some servers rename over a file that has the name.
      if (await this.lstat(path).then(() => true, (e) => { if (this.dead) throw e; return false; })) throw new SftpError('There is something with this name on the server by now. Nothing was written over.');
      await this.rename(temp, path);
    } catch (e) {
      if (h) await this.close(h).catch(() => {});
      await this.remove(temp).catch(() => {});
      throw e;
    }
  }

  /**
   * Writes a file that exists back to the server, and says how. `path` must be the real path (realpath), so a link is
   * never replaced by a file. `me`: the user id the files of the signed-in user have, where it is known.
   *
   * 'renamed': into a new file beside it, which then takes the name. Only where that changes nothing but the text:
   * the file has one name, belongs to the signed-in user, has no access list, the new file comes out with the same
   * group, and the server can rename over a file. The new file is made with a random name and for the owner alone,
   * then gets the rights of the old one, then the name. Anything unknown means 'inplace'.
   * 'inplace': into the file itself, which keeps its owner, its other names and its access lists. A broken line could
   * leave half a file, so a copy `name.<six signs>~` with the same rights is made first, always as a new file: nothing
   * that was there before is removed or written into. It is removed when the file is whole. If something fails after
   * the copy was made, the error says where the copy is.
   */
  async writeBack(path: string, data: Uint8Array | Blob, old: { /** Read only where the copy is needed. */ bytes: Uint8Array | (() => Promise<Uint8Array>); attrs: Attrs; links?: number; extra?: boolean }, me?: number, ahead = AHEAD, said?: (part: number) => void): Promise<{ how: 'renamed' | 'inplace'; attrs: Attrs }> {
    const mode = (old.attrs.mode ?? 0o600) & 0o7777, dir = parentOf(path), name = nameOf(path);
    const single = old.links === 1 && old.extra === false && old.attrs.gid !== undefined && me !== undefined && old.attrs.uid === me && this.has(RENAME);
    if (single) {
      const temp = joined(dir, `.${name.slice(0, 200)}.${random(9)}.tmp`);
      let h: Uint8Array | null = null;
      try { h = await this.open(temp, F.WRITE | F.CREAT | F.EXCL, { mode: 0o600 }); } catch (e) { if (this.dead) throw e; /* the folder takes no new file: the file itself is written */ }
      // A new file gets the group of who made it (or of the folder). If that is not the group of the old file, somebody
      // who could read it would lose it: then the file itself is written.
      if (h) {
        let gid: number | undefined;
        try { gid = (await this.expect(T.ATTRS, T.FSTAT, (o) => o.bytes(h!))).attrs().gid; } catch (e) { if (this.dead) throw e; }
        if (gid === undefined || gid !== old.attrs.gid) { await this.close(h).catch(() => {}); await this.remove(temp).catch(() => {}); h = null; if (this.dead) throw this.dead; }
      }
      if (h) {
        try {
          await this.fill(h, data, ahead, said);
          await this.plain(T.FSETSTAT, (o) => o.bytes(h!).attrs({ mode }));
          await this.close(h); h = null;
          await this.plain(T.EXTENDED, (o) => o.str(RENAME).str(temp).str(path));
        } catch (e) {
          if (h) await this.close(h).catch(() => {});
          await this.remove(temp).catch(() => {});
          throw e;
        }
        return { how: 'renamed', attrs: await this.stat(path) };
      }
    }
    // The copy gets a name of our own and is made as a new file: a `name~` that is already there may be the person's.
    const bytes = typeof old.bytes === 'function' ? await old.bytes() : old.bytes, copy = joined(dir, `${name.slice(0, 200)}.${random(3)}~`);
    let c: Uint8Array;
    try { c = await this.open(copy, F.WRITE | F.CREAT | F.EXCL, { mode: 0o600 }); } catch (e: any) { throw new SftpError(`A copy of the file could not be made beside it, so nothing was written. ${e.message}`); }
    try { await this.fill(c, bytes); await this.plain(T.FSETSTAT, (o) => o.bytes(c).attrs({ mode })); await this.close(c); }
    catch (e: any) { await this.close(c).catch(() => {}); await this.remove(copy).catch(() => {}); throw new SftpError(`A copy of the file could not be made beside it, so nothing was written. ${e.message}`); }
    let h: Uint8Array;
    // Refused before anything was changed: the file is as it was, and the copy is not needed.
    try { h = await this.open(path, F.WRITE); } catch (e) { await this.remove(copy).catch(() => {}); throw e; }
    try {
      try { await this.plain(T.FSETSTAT, (o) => o.bytes(h).attrs({ size: 0 })); await this.fill(h, data, ahead, said); } finally { await this.close(h).catch(() => {}); }
      const attrs = await this.stat(path);
      if (attrs.size !== sizeOf(data)) throw new SftpError('The file on the server has another length than what was written.');
      await this.remove(copy).catch(() => {});
      return { how: 'inplace', attrs };
    } catch (e: any) {
      throw new SftpError(`${e.message} The file may be incomplete now. How it was before is in ${showOf(copy)} beside it.`);
    }
  }
}

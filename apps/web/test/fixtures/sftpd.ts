// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// An SFTP server in memory, for sftp.test.ts and fm-server.test.ts.
import { Sftp, bytesOf, rawOf, RENAME, FSYNC, STATVFS } from '../../src/lib/ssh/sftp';

export const enc = new TextEncoder(), dec = new TextDecoder();
export const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
export const u64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
export const cat = (...p: Uint8Array[]) => { const b = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { b.set(x, at); at += x.length; } return b; };
export const str = (s: string | Uint8Array) => { const b = typeof s === 'string' ? bytesOf(s) : s; return cat(u32(b.length), b); };
export const packet = (type: number, ...p: Uint8Array[]) => { const body = cat(Uint8Array.of(type), ...p); return cat(u32(body.length), body); };

export interface Node { dir?: true; /** A link, and where it leads. */ to?: string; bytes: Uint8Array; mode: number; uid: number; gid?: number; acl?: true; links: number; mtime: number }
/** A small SFTP server. `log` names what was done to which path. */
export function server(opts: { ext?: boolean; noNewFiles?: string; failWriteTo?: string; slow?: boolean; /** Every plain rename fails, as between two drives. */ otherDrive?: boolean; /** Files get the real time when they are written. */ clock?: boolean } = {}) {
  const fs = new Map<string, Node>(), log: string[] = [], handles = new Map<string, { path: string; dir?: string[]; write: boolean }>();
  const dir = (path: string, uid = 1000) => fs.set(path, { dir: true, bytes: new Uint8Array(0), mode: 0o040755, uid, links: 2, mtime: 1 });
  const file = (path: string, text: string, o: Partial<Node> = {}) => fs.set(path, { bytes: enc.encode(text), mode: 0o100644, uid: 1000, links: 1, mtime: 1, ...o });
  dir('/'); dir('/home'); dir('/home/ann'); dir('/etc', 0);
  let sftp!: Sftp, n = 0;
  const attrs = (x: Node) => cat(u32(1 | 2 | 4 | 8), u64(x.bytes.length), u32(x.uid), u32(x.gid ?? x.uid), u32(x.mode), u32(x.mtime), u32(x.mtime));
  const status = (id: number, code: number) => packet(101, u32(id), u32(code), str(''), str(''));
  const long = (name: string, x: Node) => `${x.dir ? 'd' : '-'}rw-r--r--${x.acl ? '+' : ''}    ${x.links} ann      ann      ${x.bytes.length} Jan  1 00:00 ${name}`;
  const answer = (b: Uint8Array): Uint8Array => {
    const v = new DataView(b.buffer, b.byteOffset), type = b[4];
    let at = 5;
    const rd32 = () => { const x = v.getUint32(at); at += 4; return x; };
    const rd64 = () => { const x = Number(v.getBigUint64(at)); at += 8; return x; };
    const rds = () => { const len = rd32(), s = b.subarray(at, at + len); at += len; return s; };
    const rda = () => { const f = rd32(), a: { size?: number; mode?: number } = {}; if (f & 1) a.size = rd64(); if (f & 4) a.mode = rd32(); return a; };
    if (type === 1) return packet(2, u32(3), ...(opts.ext === false ? [] : [str(RENAME), str('1'), str(FSYNC), str('1'), str(STATVFS), str('2')]));
    const id = rd32();
    if (type === 16) { const p = rawOf(rds()); const real = p === '.' ? '/home/ann' : p === '/link' ? '/home/ann/a.txt' : fs.get(p)?.to ?? p; return fs.has(real) ? packet(104, u32(id), u32(1), str(real), str(real), u32(0)) : status(id, 2); }
    if (type === 17 || type === 7) { const p = rawOf(rds()), x = fs.get(type === 17 ? fs.get(p)?.to ?? p : p); return x ? packet(105, u32(id), attrs(x)) : status(id, 2); }
    if (type === 3) {
      const asked = rawOf(rds()), path = fs.get(asked)?.to ?? asked, flags = rd32(), a = rda(), x = fs.get(path), write = !!(flags & 2);
      if (flags & 8) {
        if (x && flags & 32) return status(id, 4);
        if (opts.noNewFiles && path.startsWith(opts.noNewFiles)) return status(id, 3);
        if (!x) { fs.set(path, { bytes: new Uint8Array(0), mode: 0o100000 | (a.mode ?? 0o644), uid: 1000, links: 1, mtime: 2 }); log.push(`new ${tidy(path)} ${(a.mode ?? 0).toString(8)}`); }
      } else if (!x) return status(id, 2);
      if (write && x && x.uid !== 1000) return status(id, 3);
      if (flags & 16) fs.get(path)!.bytes = new Uint8Array(0);
      const h = `h${n++}`; handles.set(h, { path, write }); return packet(102, u32(id), str(enc.encode(h)));
    }
    if (type === 11) { const path = rawOf(rds()); if (!fs.get(path)?.dir) return status(id, 2); const pre = path === '/' ? '/' : `${path}/`; const h = `h${n++}`; handles.set(h, { path, write: false, dir: [...fs.keys()].filter((k) => k !== '/' && k.startsWith(pre) && !k.slice(pre.length).includes('/')).map((k) => k.slice(pre.length)) }); return packet(102, u32(id), str(enc.encode(h))); }
    if (type === 200) {
      const what = rawOf(rds());
      if (what === FSYNC) { log.push(`sync ${handles.get(dec.decode(rds()))!.path}`); return status(id, 0); }
      if (what === RENAME) { const from = rawOf(rds()), to = rawOf(rds()); fs.set(to, fs.get(from)!); fs.delete(from); log.push(`rename ${from.replace(/\.[0-9a-f]{18}\.tmp$/, '.RND.tmp')} ${to}`); return status(id, 0); }
      if (what === STATVFS) return packet(201, u32(id), ...[4096, 4096, 1000, 600, 500, 1, 1, 1, 1, 0, 255].map(u64));
      return status(id, 8);
    }
    if (type === 14) { const p = rawOf(rds()); if (fs.has(p)) return status(id, 4); dir(p); log.push(`mkdir ${p}`); return status(id, 0); }
    if (type === 15) { const p = rawOf(rds()); if (!fs.get(p)?.dir) return status(id, 2); if ([...fs.keys()].some((k) => k.startsWith(`${p}/`))) return status(id, 4); fs.delete(p); log.push(`rmdir ${p}`); return status(id, 0); }
    if (type === 18) { const from = rawOf(rds()), to = rawOf(rds()); if (!fs.has(from)) return status(id, 2); if (fs.has(to) || opts.otherDrive) return status(id, 4); for (const [k, x] of [...fs]) if (k === from || k.startsWith(`${from}/`)) { fs.delete(k); fs.set(to + k.slice(from.length), x); } log.push(`move ${tidy(from)} ${to}`); return status(id, 0); }
    if (type === 13) { const p = rawOf(rds()); if (!fs.has(p)) return status(id, 2); if (fs.get(p)!.dir) return status(id, 4); fs.delete(p); log.push(`remove ${tidy(p)}`); return status(id, 0); }
    const h = handles.get(dec.decode(rds()))!;
    if (type === 4) { handles.delete([...handles].find(([, x]) => x === h)![0]); return status(id, 0); }
    if (type === 8) return packet(105, u32(id), attrs(fs.get(h.path)!));
    if (type === 12) { const names = h.dir!.splice(0, 100); return names.length ? packet(104, u32(id), u32(names.length), ...names.flatMap((name) => { const x = fs.get(h.path === '/' ? `/${name}` : `${h.path}/${name}`)!; return [str(name), str(long(name, x)), attrs(x)]; })) : status(id, 1); }
    if (type === 5) { const off = rd64(), len = rd32(), x = fs.get(h.path)!; return off >= x.bytes.length ? status(id, 1) : packet(103, u32(id), str(x.bytes.subarray(off, off + (opts.slow ? 1 : len)))); }
    if (type === 6) { const off = rd64(), d = rds(), x = fs.get(h.path)!; if (opts.failWriteTo === h.path) return status(id, 4); const nb = new Uint8Array(Math.max(x.bytes.length, off + d.length)); nb.set(x.bytes); nb.set(d, off); x.bytes = nb; x.mtime = opts.clock ? Math.floor(Date.now() / 1000) : 3; return status(id, 0); }
    if (type === 10) { const a = rda(), x = fs.get(h.path)!; if (a.size !== undefined) x.bytes = x.bytes.slice(0, a.size); if (a.mode !== undefined) { x.mode = (x.mode & 0o170000) | a.mode; log.push(`mode ${tidy(h.path)} ${a.mode.toString(8)}`); } return status(id, 0); }
    return status(id, 8);
  };
  sftp = new Sftp((b) => queueMicrotask(() => sftp.feed(answer(b))));
  return { sftp, fs, log, file, dir, text: (p: string) => dec.decode(fs.get(p)!.bytes) };
}
/** Random parts of our own file names, made the same. */
export const tidy = (p: string) => p.replace(/\.[0-9a-f]{18}\.tmp$/, '.RND.tmp').replace(/\.[0-9a-f]{6}~$/, '.RND~');
export const copies = (s: { fs: Map<string, unknown> }) => [...s.fs.keys()].filter((k) => k.endsWith('~'));

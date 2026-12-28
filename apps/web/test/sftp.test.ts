// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// SFTP for the code editor (src/lib/ssh/sftp.ts) against a server played here: reading, listing, the two ways of
// writing back and when each is taken, and a server that does not keep to the rules.
// Run: npx tsx apps/web/test/sftp.test.ts
import { ENTRIES_MAX, Sftp, bytesOf, rawFrom, rawOf, showOf, RENAME, FSYNC } from '../src/lib/ssh/sftp';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const enc = new TextEncoder(), dec = new TextDecoder();
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; };
const u64 = (n: number) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(n)); return b; };
const cat = (...p: Uint8Array[]) => { const b = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { b.set(x, at); at += x.length; } return b; };
const str = (s: string | Uint8Array) => { const b = typeof s === 'string' ? bytesOf(s) : s; return cat(u32(b.length), b); };
const packet = (type: number, ...p: Uint8Array[]) => { const body = cat(Uint8Array.of(type), ...p); return cat(u32(body.length), body); };

interface Node { dir?: true; bytes: Uint8Array; mode: number; uid: number; gid?: number; acl?: true; links: number; mtime: number }
/** A small SFTP server. `log` names what was done to which path. */
function server(opts: { ext?: boolean; noNewFiles?: string; failWriteTo?: string; slow?: boolean } = {}) {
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
    if (type === 1) return packet(2, u32(3), ...(opts.ext === false ? [] : [str(RENAME), str('1'), str(FSYNC), str('1')]));
    const id = rd32();
    if (type === 16) { const p = rawOf(rds()); const real = p === '.' ? '/home/ann' : p === '/link' ? '/home/ann/a.txt' : p; return fs.has(real) ? packet(104, u32(id), u32(1), str(real), str(real), u32(0)) : status(id, 2); }
    if (type === 17 || type === 7) { const x = fs.get(rawOf(rds())); return x ? packet(105, u32(id), attrs(x)) : status(id, 2); }
    if (type === 3) {
      const path = rawOf(rds()), flags = rd32(), a = rda(), x = fs.get(path), write = !!(flags & 2);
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
      return status(id, 8);
    }
    if (type === 13) { const p = rawOf(rds()); if (!fs.has(p)) return status(id, 2); fs.delete(p); log.push(`remove ${tidy(p)}`); return status(id, 0); }
    const h = handles.get(dec.decode(rds()))!;
    if (type === 4) { handles.delete([...handles].find(([, x]) => x === h)![0]); return status(id, 0); }
    if (type === 8) return packet(105, u32(id), attrs(fs.get(h.path)!));
    if (type === 12) { const names = h.dir!.splice(0, 100); return names.length ? packet(104, u32(id), u32(names.length), ...names.flatMap((name) => { const x = fs.get(h.path === '/' ? `/${name}` : `${h.path}/${name}`)!; return [str(name), str(long(name, x)), attrs(x)]; })) : status(id, 1); }
    if (type === 5) { const off = rd64(), len = rd32(), x = fs.get(h.path)!; return off >= x.bytes.length ? status(id, 1) : packet(103, u32(id), str(x.bytes.subarray(off, off + (opts.slow ? 1 : len)))); }
    if (type === 6) { const off = rd64(), d = rds(), x = fs.get(h.path)!; if (opts.failWriteTo === h.path) return status(id, 4); const nb = new Uint8Array(Math.max(x.bytes.length, off + d.length)); nb.set(x.bytes); nb.set(d, off); x.bytes = nb; x.mtime = 3; return status(id, 0); }
    if (type === 10) { const a = rda(), x = fs.get(h.path)!; if (a.size !== undefined) x.bytes = x.bytes.slice(0, a.size); if (a.mode !== undefined) { x.mode = (x.mode & 0o170000) | a.mode; log.push(`mode ${tidy(h.path)} ${a.mode.toString(8)}`); } return status(id, 0); }
    return status(id, 8);
  };
  sftp = new Sftp((b) => queueMicrotask(() => sftp.feed(answer(b))));
  return { sftp, fs, log, file, dir, text: (p: string) => dec.decode(fs.get(p)!.bytes) };
}
/** Random parts of our own file names, made the same. */
const tidy = (p: string) => p.replace(/\.[0-9a-f]{18}\.tmp$/, '.RND.tmp').replace(/\.[0-9a-f]{6}~$/, '.RND~');
const copies = (s: { fs: Map<string, unknown> }) => [...s.fs.keys()].filter((k) => k.endsWith('~'));
const fails = (p: Promise<unknown>) => p.then(() => 'no error', (e: Error) => e.message);

// Names
is('a name with a turn of direction and a control sign', showOf(rawFrom('a\u202egnp.sh\x07')), 'a\ufffdgnp.sh\ufffd');
is('a name that is not UTF-8 goes back as it came', [...bytesOf(rawOf(Uint8Array.of(0x66, 0xe9, 0xff)))], [0x66, 0xe9, 0xff]);

// Reading and listing
{
  const s = server(); s.file('/home/ann/a.txt', 'hello'); s.file('/home/ann/big.bin', 'x'.repeat(100_000)); s.dir('/home/ann/src');
  await s.sftp.init();
  is('the extras of the server are known', [s.sftp.has(RENAME), s.sftp.has(FSYNC), s.sftp.has('other')], [true, true, false]);
  is('where the server starts', await s.sftp.realpath('.'), '/home/ann');
  const l = await s.sftp.list('/home/ann');
  is('a folder: folders first, then by name, with sizes and how many names', l.entries.map((e) => [e.show, e.kind, e.size, e.links]), [['src', 'dir', 0, 2], ['a.txt', 'file', 5, 1], ['big.bin', 'file', 100000, 1]]);
  is('a small file', dec.decode((await s.sftp.read('/home/ann/a.txt', 1000)).bytes), 'hello');
  is('a file of many pieces', (await s.sftp.read('/home/ann/big.bin', 200_000)).bytes.length, 100_000);
  is('a file over the limit is not read', await fails(s.sftp.read('/home/ann/big.bin', 50_000)), 'too large');
  is('a folder is no file', await fails(s.sftp.read('/home/ann/src', 1000)), 'This is not a plain file.');
  is('what is not there', await fails(s.sftp.read('/home/ann/none', 1000)), 'There is no such file or folder on the server.');
  for (let i = 0; i < ENTRIES_MAX + 50; i++) s.file(`/home/ann/src/f${i}`, '');
  const many = await s.sftp.list('/home/ann/src');
  is('a very full folder is cut, and says so', [many.entries.length, many.more], [ENTRIES_MAX, true]);
}

// Writing back: a new file takes the name, where that changes nothing else
{
  const s = server(); s.file('/home/ann/a.conf', 'old', { mode: 0o100640 });
  await s.sftp.init();
  const old = await s.sftp.read('/home/ann/a.conf', 1000);
  const r = await s.sftp.writeBack('/home/ann/a.conf', enc.encode('new text'), { ...old, links: 1, extra: false }, 1000);
  is('own file with one name: written beside it, then renamed', [r.how, s.text('/home/ann/a.conf'), s.fs.get('/home/ann/a.conf')!.mode.toString(8)], ['renamed', 'new text', '100640']);
  is('made for the owner alone, then the old rights, then the name', s.log.map((x) => x.replace(/\.[0-9a-f]{18}\.tmp/, '.RND.tmp')), ['new /home/ann/.a.conf.RND.tmp 600', 'sync /home/ann/.a.conf.RND.tmp', 'mode /home/ann/.a.conf.RND.tmp 640', 'rename /home/ann/.a.conf.RND.tmp /home/ann/a.conf']);
  is('nothing is left beside it', [...s.fs.keys()].filter((k) => k.startsWith('/home/ann/')), ['/home/ann/a.conf']);
}
// Writing back: into the file itself, with a copy first
for (const [why, links, me, ext, extra, gid] of [['a file with two names', 2, 1000, true, false, 1000], ['an unknown number of names', undefined, 1000, true, false, 1000], ['a user that is not known', 1, undefined, true, false, 1000], ['a server that cannot rename over a file', 1, 1000, false, false, 1000], ['a file with an access list', 1, 1000, true, true, 1000], ['a file with rights nobody told', 1, 1000, true, undefined, 1000], ['a file of another group', 1, 1000, true, false, 33]] as const) {
  const s = server({ ext }); s.file('/home/ann/a.conf', 'old', { mode: 0o100600, links: links ?? 1, gid });
  await s.sftp.init();
  const old = await s.sftp.read('/home/ann/a.conf', 1000);
  const r = await s.sftp.writeBack('/home/ann/a.conf', enc.encode('new'), { ...old, links, extra }, me);
  is(`${why}: written into the file itself`, [r.how, s.text('/home/ann/a.conf'), s.log.some((x) => x.startsWith('rename'))], ['inplace', 'new', false]);
  is(`${why}: the copy was made first for the owner alone, and is gone at the end`, [s.log.find((x) => x.endsWith('~ 600')), s.log.includes('mode /home/ann/a.conf.RND~ 600'), s.log[s.log.length - 1], copies(s), s.fs.get('/home/ann/a.conf')!.gid ?? 1000], ['new /home/ann/a.conf.RND~ 600', true, 'remove /home/ann/a.conf.RND~', [], gid]);
  if (gid !== 1000) is(`${why}: the new file beside it was taken away again`, [s.log[0], s.log[1], [...s.fs.keys()].filter((k) => k.endsWith('.tmp'))], ['new /home/ann/.a.conf.RND.tmp 600', 'remove /home/ann/.a.conf.RND.tmp', []]);
}
{
  // The file of another user in a folder where no file can be made.
  const s = server({ noNewFiles: '/etc/' }); s.file('/etc/hosts', 'old', { uid: 0 });
  await s.sftp.init();
  const old = await s.sftp.read('/etc/hosts', 1000);
  is('a file that may not be written: said, and nothing changed', [/copy of the file could not be made/.test(await fails(s.sftp.writeBack('/etc/hosts', enc.encode('new'), { ...old, links: 1, extra: false }, 1000))), s.text('/etc/hosts')], [true, 'old']);
}
{
  const s = server({ noNewFiles: '/home/ann/.' }); s.file('/home/ann/a', 'old');
  await s.sftp.init();
  const old = await s.sftp.read('/home/ann/a', 1000);
  const r = await s.sftp.writeBack('/home/ann/a', enc.encode('new'), { ...old, links: 1, extra: false }, 1000);
  is('no new file beside it: falls back to the file itself', [r.how, s.text('/home/ann/a')], ['inplace', 'new']);
}
{
  const s = server({ failWriteTo: '/home/ann/a' }); s.file('/home/ann/a', 'old', { links: 2 });
  await s.sftp.init();
  const old = await s.sftp.read('/home/ann/a', 1000);
  const said = await fails(s.sftp.writeBack('/home/ann/a', enc.encode('new'), { ...old, links: 2 }, 1000));
  is('a write that breaks: the copy stays and is named', [/may be incomplete now/.test(said), copies(s).length, said.includes(copies(s)[0]), /^\/home\/ann\/a\.[0-9a-f]{6}~$/.test(copies(s)[0]), s.text(copies(s)[0])], [true, 1, true, true, 'old']);
}
{
  const s = server(); s.file('/home/ann/a', 'old'); s.file('/home/ann/a~', 'older copy', { mode: 0o100666 });
  await s.sftp.init();
  const old = await s.sftp.read('/home/ann/a', 1000);
  await s.sftp.writeBack('/home/ann/a', enc.encode('new'), { ...old, links: 2 }, 1000);
  is('a file name~ that was there before is the person\'s: not removed, not written into', [s.text('/home/ann/a~'), s.fs.get('/home/ann/a~')!.mode.toString(8), s.log.some((x) => x === 'remove /home/ann/a~'), s.text('/home/ann/a')], ['older copy', '100666', false, 'new']);
}
{
  const s = server({ slow: true }); s.file('/home/ann/a', 'x'.repeat(5000));
  await s.sftp.init();
  is('a server that sends one byte at a time is not followed for ever', await fails(s.sftp.read('/home/ann/a', 4000 * 1000)), 'The server sends the file in pieces that are too small.');
  const t = server({ slow: true }); t.file('/home/ann/a', 'x'.repeat(50));
  await t.sftp.init();
  is('short pieces as such are fine', (await t.sftp.read('/home/ann/a', 1000)).bytes.length, 50);
}

// A server that does not keep to the rules
const hostile = async (reply: (id: number, type: number) => Uint8Array, act: (s: Sftp) => Promise<unknown>) => {
  let sftp!: Sftp;
  sftp = new Sftp((b) => queueMicrotask(() => { const type = b[4]; sftp.feed(type === 1 ? packet(2, u32(3)) : reply(new DataView(b.buffer).getUint32(5), type)); }));
  await sftp.init();
  return [await fails(act(sftp)), sftp.ended];
};
is('a packet larger than SFTP has', await hostile(() => cat(u32(50_000_000), Uint8Array.of(101)), (s) => s.stat('/a')), ['The server sent a packet of a size that SFTP does not have.', true]);
is('an answer to a question that was not asked', await hostile((id) => packet(101, u32(id + 7), u32(0), str(''), str('')), (s) => s.stat('/a')), ['The server answered a question that was not asked.', true]);
is('an answer that ends too early', await hostile((id) => packet(105, u32(id), u32(1)), (s) => s.stat('/a')), ['The server sent an answer that ends too early.', false]);
is('another kind of answer than was asked', await hostile((id) => packet(103, u32(id), str('x')), (s) => s.stat('/a')), ['The server answered with something else than was asked.', false]);
is('a path that does not start at the top', await hostile((id) => packet(104, u32(id), u32(1), str('../x'), str(''), u32(0)), (s) => s.realpath('.')), ['The server gave a path that does not start at the top.', false]);
is('a name longer than a name can be', await hostile((id, type) => (type === 11 ? packet(102, u32(id), str('h')) : type === 12 ? packet(104, u32(id), u32(1), str('n'.repeat(5000)), str(''), u32(0)) : packet(101, u32(id), u32(0), str(''), str(''))), (s) => s.list('/')), ['The server sent a name or a piece that is too long.', false]);
is('names with a path in them are left out', await (async () => { let sftp!: Sftp, sent = false; sftp = new Sftp((b) => queueMicrotask(() => { const type = b[4], id = type === 1 ? 0 : new DataView(b.buffer).getUint32(5); sftp.feed(type === 1 ? packet(2, u32(3)) : type === 11 ? packet(102, u32(id), str('h')) : type === 12 && !sent ? (sent = true, packet(104, u32(id), u32(4), str('../../etc/passwd'), str(''), u32(0), str('..'), str(''), u32(0), str(''), str(''), u32(0), str('ok'), str(''), u32(0))) : packet(101, u32(id), u32(type === 12 ? 1 : 0), str(''), str(''))); })); await sftp.init(); return (await sftp.list('/')).entries.map((e) => e.raw); })(), ['ok']);
is('a folder that never ends', await (async () => { let sftp!: Sftp, k = 0; sftp = new Sftp((b) => queueMicrotask(() => { const type = b[4], id = type === 1 ? 0 : new DataView(b.buffer).getUint32(5); sftp.feed(type === 1 ? packet(2, u32(3)) : type === 11 ? packet(102, u32(id), str('h')) : type === 12 ? packet(104, u32(id), u32(1), str(`f${k++}`), str(''), u32(0)) : packet(101, u32(id), u32(0), str(''), str(''))); })); await sftp.init(); const l = await sftp.list('/'); return [l.entries.length, l.more, k < ENTRIES_MAX + 500]; })(), [400, true, true]);

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all passed');

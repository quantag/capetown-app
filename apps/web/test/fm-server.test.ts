// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/lib/code/server', () => ({ lineTo: null, readRemote: null, remoteAt: null, closeLines: null, servers: null, writeRemote: null }));
import type { Line } from '../src/lib/code/server';
import { ServerPlace } from '../src/lib/fm/server';
import type { Entry } from '../src/lib/fm/place';
import { bring, carry, count, target, type Hand } from '../src/lib/fm/work';
import { server, tidy } from './fixtures/sftpd';
import { rawFrom } from '../src/lib/ssh/sftp';

type S = ReturnType<typeof server>;
async function place(s: S, print = 'one'): Promise<ServerPlace> { await s.sftp.init(); const p = new ServerPlace({ sftp: s.sftp, server: { name: 'web', user: 'ann', host: 'h', port: 22 }, title: 'ann', at: 'ann', home: '/home/ann', me: 1000, print, over: new Promise(() => {}), close: () => {} } as unknown as Line); await p.again(); return p; }
const hand = (a: 'replace' | 'both' | 'skip' | null = null): Hand => ({ say: () => {}, same: async () => a, stopped: () => false });
const pick = async (p: ServerPlace, dir: string, ...n: string[]): Promise<Entry[]> => (await p.list(dir)).filter((e) => n.includes(e.name));
const H = '/home/ann', names = async (p: ServerPlace, dir = H) => (await p.list(dir, true)).map((e) => e.name).sort().join();
const link = (s: S, path: string, to: string) => s.fs.set(path, { to, bytes: new Uint8Array(0), mode: 0o120777, uid: 1000, links: 1, mtime: 1 });

describe('FM on a server', () => {
  it('uploads a new file beside its place first, and never over another one', async () => {
    const s = server(), p = await place(s);
    expect(p.free).toBe(4096 * 500);
    await bring([new File(['hello'], 'a.txt'), new File(['x'.repeat(3_000_000)], 'big.bin')], p, H, hand());
    expect(s.text(`${H}/a.txt`)).toBe('hello'); expect(s.fs.get(`${H}/big.bin`)!.bytes.length).toBe(3_000_000); expect(await names(p)).toBe('a.txt,big.bin');
    expect(s.log.filter((l) => l.includes('a.txt'))).toEqual([`new ${H}/.a.txt.RND.tmp 0`, `sync ${H}/.a.txt.RND.tmp`, `move ${H}/.a.txt.RND.tmp ${H}/a.txt`].map((x) => expect.stringMatching(new RegExp(x.replace('RND', '(RND|[0-9a-f]{18})').replace(/[.]/g, '\\.')))));
    // Somebody else makes the file after the list was read.
    await p.again(); await p.list(H); s.file(`${H}/b.txt`, 'theirs');
    await expect(p.write(H, 'b.txt', new Blob(['mine']))).rejects.toThrow(); expect(s.text(`${H}/b.txt`)).toBe('theirs'); expect([...s.fs.keys()].some((k) => k.endsWith('.tmp'))).toBe(false);
  });
  it('asks about a file of the same name; Replace keeps its rights', async () => {
    const s = server(), p = await place(s); s.file(`${H}/run.sh`, 'old', { mode: 0o100750 });
    await expect(bring([new File(['new'], 'run.sh')], p, H, hand(null))).rejects.toThrow(/Stopped/); expect(s.text(`${H}/run.sh`)).toBe('old');
    await bring([new File(['new'], 'run.sh')], p, H, hand('replace')); expect(s.text(`${H}/run.sh`)).toBe('new'); expect(s.fs.get(`${H}/run.sh`)!.mode).toBe(0o100750);
    await p.again(); await bring([new File(['two'], 'run.sh')], p, H, hand('both')); expect(await names(p)).toBe('run (2).sh,run.sh');
    link(s, `${H}/l.sh`, `${H}/run.sh`); await p.again(); await expect(bring([new File(['no'], 'l.sh')], p, H, hand('replace'))).rejects.toThrow(/is a link/); expect(s.text(`${H}/run.sh`)).toBe('new');
  });
  it('deletes a folder with everything in it, and of a link only the link', async () => {
    const s = server(), p = await place(s); for (const d of ['w', 'w/in', 'keep']) s.dir(`${H}/${d}`); s.file(`${H}/w/1`, '1'); s.file(`${H}/w/in/2`, '2'); s.file(`${H}/keep/3`, '3');
    link(s, `${H}/w/l`, `${H}/keep`); link(s, `${H}/top`, `${H}/keep`);
    const l = await pick(p, H, 'w', 'top'); expect(l.map((e) => [e.name, e.folder, e.odd])).toEqual([['w', true, undefined], ['top', true, 'link']]);
    expect(await count(p, l)).toEqual({ files: 4, folders: 2, bytes: 2 });
    await p.remove(l); expect(await names(p)).toBe('keep'); expect(s.text(`${H}/keep/3`)).toBe('3');
  });
  it('moves and renames, also names that are no text', async () => {
    const s = server(), p = await place(s), odd = `${H}/a\xff\x01b`; s.dir(`${H}/w`); s.file(odd, 'odd'); s.file(`${H}/x`, 'x'); s.file(`${H}/w/x`, 'old');
    const e = (await p.list(H)).find((x) => x.id === odd)!; expect(e.name).toBe('a\ufffd\ufffdb');
    await carry(p, [e], p, `${H}/w`, true, undefined, hand()); expect(s.fs.has(`${H}/w/a\xff\x01b`)).toBe(true);
    await carry(p, await pick(p, H, 'x'), p, `${H}/w`, true, undefined, hand('replace')); expect(s.text(`${H}/w/x`)).toBe('x'); expect(await names(p)).toBe('w');
    await p.again(); await carry(p, await pick(p, `${H}/w`, 'x'), p, `${H}/w`, true, '\u0444.txt', hand()); expect(s.fs.has(`${H}/w/${rawFrom('\u0444.txt')}`)).toBe(true);
    const o = server({ otherDrive: true }), q = await place(o); o.file(`${H}/x`, 'x'); await expect(carry(q, await pick(q, H, 'x'), q, '/', true, undefined, hand())).rejects.toThrow(/another drive/); expect(o.text(`${H}/x`)).toBe('x');
  });
  it('replaces on a server that cannot rename over a file', async () => {
    const s = server({ ext: false }), p = await place(s); s.dir(`${H}/w`); s.file(`${H}/x`, 'new'); s.file(`${H}/w/x`, 'old');
    await carry(p, await pick(p, H, 'x'), p, `${H}/w`, true, undefined, hand('replace')); expect(s.text(`${H}/w/x`)).toBe('new'); expect([...s.fs.keys()].filter((k) => k.includes('~'))).toEqual([]); expect(p.free).toBe(null);
  });
  it('copies between two servers with rights; links to folders are left out and named; a move keeps what was left out', async () => {
    const s = server(), t = server(), a = await place(s), b = await place(t, 'two'); for (const d of ['w', 'w/in', 'far']) s.dir(`${H}/${d}`); s.file(`${H}/w/run`, 'go', { mode: 0o104755 }); s.file(`${H}/w/in/2`, '22'); link(s, `${H}/w/l`, `${H}/far`); link(s, `${H}/w/f`, `${H}/w/run`);
    expect(await carry(a, await pick(a, H, 'w'), b, H, true, undefined, hand())).toEqual({ left: ['l'], kept: [] });
    expect(t.text(`${H}/w/f`)).toBe('go'); expect(t.text(`${H}/w/in/2`)).toBe('22'); expect(t.fs.get(`${H}/w/run`)!.mode & 0o7777).toBe(0o755);
    expect([...s.fs.keys()].filter((k) => k.startsWith(`${H}/`)).sort()).toEqual([`${H}/far`, `${H}/w`, `${H}/w/l`]);
  });
  it('knows one machine behind two entries: a file is never copied onto itself', async () => {
    const s = server(), a = await place(s), b = await place(server()); s.file(`${H}/x`, 'x');
    await expect(carry(a, await pick(a, H, 'x'), b, H, true, undefined, hand('replace'))).rejects.toThrow(/same folder/); expect(s.text(`${H}/x`)).toBe('x');
  });
  it('finds typed paths, also through folders that may not be listed', async () => {
    const s = server(), p = await place(s); s.dir(`${H}/w`); s.file(`${H}/x`, 'x');
    expect(await target(p, H, 'w')).toEqual({ dir: `${H}/w` }); expect(await target(p, H, 'w/new.txt')).toEqual({ dir: `${H}/w`, name: 'new.txt' }); expect(await target(p, '/', '~/w/')).toEqual({ dir: `${H}/w` });
    await expect(target(p, H, 'no/x')).rejects.toThrow(/no folder/); await expect(target(p, H, 'no/')).rejects.toThrow(/no folder/); expect(await target(p, H, 'w', (await pick(p, H, 'w'))[0])).toEqual({ dir: H, name: 'w' });
    for (const n of ['.', '..', ' ', 'x'.repeat(300)]) expect(p.clean(n)).toBe(null); expect(p.clean('../etc')).toBe('.._etc');
  });
  it('a list on its way when a step was done is not kept', async () => {
    const s = server(), p = await place(s); s.file(`${H}/x`, 'x'); s.dir(`${H}/w`);
    const old = p.list(H, true); await p.makeFolder(H, 'mine'); await old; expect((await p.list(H)).some((e) => e.name === 'mine')).toBe(true);
    s.file(`${H}/w/new`, 'n'); await p.removeEmpty((await pick(p, H, 'w'))[0]); expect(s.fs.has(`${H}/w/new`)).toBe(true);
    expect(tidy('x')).toBe('x');
  });
  it('a move never deletes the only copy: a file that was written over itself, or changed on its way, stays', async () => {
    // Two entries whose addresses show different keys, and one of them has the folder under another path.
    const s = server({ clock: true }), a = await place(s), b = await place(s, 'two'); s.dir(`${H}/w`); s.file(`${H}/w/x`, 'only one', { mtime: Math.floor(Date.now() / 1000) });
    const own = b.line.sftp, there = (x: unknown) => (typeof x === 'string' && /^\/w(\/|$)/.test(x) ? H + x : x);
    (b.line as { sftp: unknown }).sftp = new Proxy(own, { get: (o, k) => { const v = Reflect.get(o, k, o); return typeof v === 'function' ? (...x: unknown[]) => v.apply(o, x.map(there)) : v; } });
    const r = await carry(a, await pick(a, `${H}/w`, 'x'), b, '/w', true, undefined, hand('replace'));
    expect(s.text(`${H}/w/x`)).toBe('only one'); expect(r).toEqual({ left: [], kept: ['x'] });
    // Somebody writes the file while it is copied.
    const c = server(), d = server(), from = await place(c), to = await place(d, 'two'); c.file(`${H}/log`, 'one'); const write = to.write.bind(to);
    to.write = async (...x) => { await write(...x); c.file(`${H}/log`, 'one and two'); };
    expect(await carry(from, await pick(from, H, 'log'), to, H, true, undefined, hand())).toEqual({ left: [], kept: ['log'] }); expect(c.text(`${H}/log`)).toBe('one and two'); expect(d.text(`${H}/log`)).toBe('one');
  });
  it('sees one folder behind two paths of a machine, at any depth', async () => {
    const s = server(), a = await place(s), b = await place(s); s.dir(`${H}/w`); s.dir(`${H}/w/in`); s.file(`${H}/w/in/x`, 'x'); s.dir(`${H}/t`); s.dir(`${H}/t/w`); link(s, `${H}/t/w/in`, `${H}/w/in`);
    await expect(carry(a, await pick(a, H, 'w'), b, `${H}/t`, true, undefined, hand('replace'))).rejects.toThrow(/same folder/); expect(s.text(`${H}/w/in/x`)).toBe('x');
  });
  it('Stop ends a delete before the next folder', async () => {
    const s = server(), p = await place(s); for (const d of ['w', 'w/1', 'w/2']) s.dir(`${H}/${d}`); s.file(`${H}/w/1/a`, 'a'); s.file(`${H}/w/2/b`, 'b');
    await expect(p.remove(await pick(p, H, 'w'), () => !s.fs.has(`${H}/w/1/a`))).rejects.toThrow('Stopped.'); expect(s.text(`${H}/w/2/b`)).toBe('b');
    await expect(count(p, await pick(p, H, 'w'), () => true)).rejects.toThrow('Stopped.');
  });
  it('a link that was put in the place of a folder is not followed by a delete', async () => {
    const s = server(), p = await place(s); s.dir(`${H}/w`); s.dir(`${H}/dear`); s.file(`${H}/dear/x`, 'x'); const l = await pick(p, H, 'w'); s.fs.delete(`${H}/w`); link(s, `${H}/w`, `${H}/dear`);
    await expect(p.remove(l)).rejects.toThrow(/is no folder any more/); expect(s.text(`${H}/dear/x`)).toBe('x');
  });
  it('a file whose rights are known is for the owner alone until it is whole', async () => {
    const s = server(), p = await place(s); await p.write(H, 'key', new Blob(['secret']), undefined, undefined, 0o100640);
    expect(s.log.find((l) => l.startsWith('new '))).toMatch(/ 600$/); expect(s.fs.get(`${H}/key`)!.mode & 0o777).toBe(0o640);
  });
});

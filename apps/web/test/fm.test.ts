// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { findName, hexOf, sorted } from '../src/lib/fm/look';
import type { Entry, Place } from '../src/lib/fm/place';
import { Stopped, bring, carry, count, target, type Hand } from '../src/lib/fm/work';

/** A place in memory whose folders are paths and whose names know small and capital letters, as on a server. */
function shelf(files: Record<string, string>, folders: string[] = []): Place & { all: () => string[] } {
  const f = new Map(Object.entries(files)), d = new Set(['/', ...folders]);
  const join = (dir: string, n: string) => (dir === '/' ? `/${n}` : `${dir}/${n}`), dirOf = (p: string) => p.slice(0, p.lastIndexOf('/')) || '/', name = (p: string) => p.slice(p.lastIndexOf('/') + 1);
  const file = (p: string): Entry => ({ id: p, name: name(p), folder: false, size: f.get(p)!.length, time: 0, type: '' });
  const place: Place & { all: () => string[] } = {
    title: 'Shelf', top: '/', free: null, all: () => [...[...d].filter((x) => x !== '/').map((x) => `${x}/`), ...[...f].map(([k, v]) => `${k}=${v}`)].sort(),
    list: async (dir) => [...[...d].filter((x) => x !== '/' && dirOf(x) === dir).map((x) => ({ id: x, name: name(x), folder: true, size: 0, time: 0, type: '' })), ...[...f.keys()].filter((x) => dirOf(x) === dir).map(file)],
    has: (x) => d.has(x), up: (x) => (x === '/' ? null : dirOf(x)), path: (x) => x, same: (a, b) => a === b, clean: (n) => n || null,
    look: async (e) => (f.has(e.id) ? file(e.id) : null), read: async (e) => new Blob([f.get(e.id)!]), write: async (dir, n, data) => { f.set(join(dir, n), await data.text()); }, makeFolder: async (dir, n) => { d.add(join(dir, n)); return join(dir, n); },
    change: async (e, dir, n) => { const to = join(dir, n); if (!e.folder) { const v = f.get(e.id)!; f.delete(e.id); f.set(to, v); return; } for (const x of [...d]) if (x === e.id || x.startsWith(`${e.id}/`)) { d.delete(x); d.add(to + x.slice(e.id.length)); } for (const [x, v] of [...f]) if (x.startsWith(`${e.id}/`)) { f.delete(x); f.set(to + x.slice(e.id.length), v); } },
    remove: async (l) => { for (const e of l) { d.delete(e.id); f.delete(e.id); for (const x of [...d]) if (x.startsWith(`${e.id}/`)) d.delete(x); for (const x of [...f.keys()]) if (x.startsWith(`${e.id}/`)) f.delete(x); } },
    removeEmpty: async (e) => { if (![...d, ...f.keys()].some((x) => x.startsWith(`${e.id}/`))) d.delete(e.id); },
    again: async () => {}, open: async () => { throw new Error('no'); },
  };
  return place;
}
const hand = (answer: 'replace' | 'both' | 'skip' | null = null, stopAfter = Infinity): Hand => { let n = 0; return { say: (_x, p) => { if (!p) n++; }, same: async () => answer, stopped: () => n >= stopAfter }; };
const pick = async (p: Place, dir: string, ...names: string[]) => (await p.list(dir)).filter((e) => names.includes(e.name));

describe('FM between two places', () => {
  it('copies a folder with everything in it', async () => {
    const a = shelf({ '/w/x': '1', '/w/in/y': '2' }, ['/w', '/w/in']), b = shelf({});
    await carry(a, await pick(a, '/', 'w'), b, '/', false, undefined, hand());
    expect(b.all()).toEqual(['/w/', '/w/in/', '/w/in/y=2', '/w/x=1']); expect(a.all().length).toBe(4);
  });
  it('moves, and takes away only what has arrived', async () => {
    const a = shelf({ '/w/x': 'new', '/w/y': '2' }, ['/w']), b = shelf({ '/w/x': 'old' }, ['/w']);
    await carry(a, await pick(a, '/', 'w'), b, '/', true, undefined, hand('skip'));
    expect(b.all()).toEqual(['/w/', '/w/x=old', '/w/y=2']); expect(a.all()).toEqual(['/w/', '/w/x=new']);
    await carry(a, await pick(a, '/', 'w'), b, '/', true, undefined, hand('replace'));
    expect(b.all()).toEqual(['/w/', '/w/x=new', '/w/y=2']); expect(a.all()).toEqual([]);
  });
  it('stops between files and leaves the rest', async () => {
    const a = shelf({ '/1': 'a', '/2': 'b', '/3': 'c' }), b = shelf({});
    await expect(carry(a, await a.list('/'), b, '/', true, undefined, hand(null, 2))).rejects.toBeInstanceOf(Stopped);
    expect(b.all()).toEqual(['/1=a', '/2=b']); expect(a.all()).toEqual(['/3=c']);
  });
  it('asks before it writes over a file, and Cancel writes nothing', async () => {
    const a = shelf({ '/1': 'a' }), b = shelf({ '/1': 'b' });
    await expect(carry(a, await a.list('/'), b, '/', false, undefined, hand(null))).rejects.toBeInstanceOf(Stopped); expect(b.all()).toEqual(['/1=b']);
    await carry(a, await a.list('/'), b, '/', false, undefined, hand('both')); expect(b.all()).toEqual(['/1 (2)=a', '/1=b']);
  });
});
it('does nothing in a folder that is gone', async () => {
  const a = shelf({ '/1': 'a' }), b = shelf({});
  await expect(carry(a, await a.list('/'), b, '/no', true, undefined, hand())).rejects.toThrow(/no longer there/); await expect(bring([new File(['x'], 'x')], b, '/no', hand())).rejects.toThrow(/no longer there/);
  expect(a.all()).toEqual(['/1=a']); expect(b.all()).toEqual([]);
});
describe('FM inside one place', () => {
  it('a copy beside itself gets a number, a folder never goes into itself', async () => {
    const a = shelf({ '/w/x.txt': '1' }, ['/w', '/w/in']);
    await carry(a, await pick(a, '/w', 'x.txt'), a, '/w', false, undefined, hand()); expect(a.all()).toContain('/w/x (2).txt=1');
    for (const move of [true, false]) await expect(carry(a, await pick(a, '/', 'w'), a, '/w/in', move, undefined, hand())).rejects.toThrow(/into itself/);
    const was = a.all(); await carry(a, await pick(a, '/w', 'x.txt'), a, '/w', true, undefined, hand()); expect(a.all()).toEqual(was);
  });
  it('reads a typed path', async () => {
    const a = shelf({ '/w/x': '1' }, ['/w', '/w/in']), w = (await pick(a, '/', 'w'))[0];
    expect(await target(a, '/', 'w/in')).toEqual({ dir: '/w/in' }); expect(await target(a, '/w/in', '../../w')).toEqual({ dir: '/w' }); expect(await target(a, '/w', 'new.txt')).toEqual({ dir: '/w', name: 'new.txt' });
    expect(await target(a, '/', 'w', w)).toEqual({ dir: '/', name: 'w' }); await expect(target(a, '/', 'no/x')).rejects.toThrow(/no folder "no"/); await expect(target(a, '/', 'no/')).rejects.toThrow(/no folder/);
    expect(await count(a, await a.list('/'))).toEqual({ files: 1, folders: 2, bytes: 1 });
  });
});
it('orders, finds and shows bytes', () => {
  const e = (name: string, size = 0, folder = false): Entry => ({ id: name, name, folder, size, time: 0, type: '' }), l = [e('b10.txt', 5), e('b9.txt', 1), e('Z', 0, true), e('a.zip', 3), e('A', 0, true)];
  expect(sorted(l, { by: 'name', down: false }).map((x) => x.name)).toEqual(['A', 'Z', 'a.zip', 'b9.txt', 'b10.txt']); expect(sorted(l, { by: 'size', down: true }).map((x) => x.name)).toEqual(['A', 'Z', 'b10.txt', 'a.zip', 'b9.txt']);
  expect(findName(l, 'B')?.name).toBe('b10.txt'); expect(findName(l, 'zip')?.name).toBe('a.zip'); expect(findName(l, 'q')).toBeUndefined();
  expect(hexOf(new Uint8Array([0, 65, 255]))).toMatch(/^00000000 {2}00 41 ff .*\.A\.$/);
});

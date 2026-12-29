// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The server's list of the Disk, played here. An answer can be held back: it tells of the Disk as it was when it was asked for. */
const server = vi.hoisted(() => ({ kid: '', rows: [] as { id: string; file?: string; size: number; meta: string; v: number; at: number }[], hold: null as Promise<void> | null, deleted: [] as string[][], onPut: null as (() => Promise<void> | void) | null }));
const vault = vi.hoisted(() => ({ secret: '', asked: 0 }));
vi.mock('../src/lib/api', () => ({
  ApiError: class extends Error {},
  api: async (how: string, path: string, body: any) => {
    if (how === 'GET' && path === '/disk') { const l = { head: { kid: server.kid, wrap: '' }, used: 0, limit: 1e9, fileMax: 1e8, itemsMax: 1000, items: structuredClone(server.rows) }, wait = server.hold; server.hold = null; await wait; return l; }
    if (how === 'POST' && path === '/disk/delete') { server.deleted.push(body.ids); server.rows = server.rows.filter((r) => !body.ids.includes(r.id)); return { used: 0 }; }
    const id = path.split('/').pop()!, was = server.rows.find((r) => r.id === id);
    if (was) { was.meta = body.meta; was.v++; } else server.rows.push({ id, meta: body.meta, size: 0, v: 1, at: 1 });
    await server.onPut?.();
    return { v: was?.v ?? 1, at: 1 };
  },
}));
vi.mock('../src/lib/vault/apps', () => ({ VaultClosed: class extends Error {}, vaultFind: async () => { vault.asked++; return { secret: vault.secret }; }, vaultSave: async () => '', vaultRemove: async () => {} }));

import { b64 } from '../src/lib/bytes';
import { kidOf, metaKey, newDiskKey, sealMeta } from '../src/lib/disk/crypto';
import { aside, closeDisk, diskNow, during, onDiskClosed } from '../src/lib/disk/files';
import { DiskPlace } from '../src/lib/fm/disk';
import { carry, type Hand } from '../src/lib/fm/work';

let key: CryptoKey;
/** Ids as the server has them, with a short name to read them by. */
const ID = { w: 1, one: 2, two: 3, to: 4, w2: 5, new: 6, three: 7 }, full = (n: string) => `00000000-0000-4000-8000-00000000000${ID[n as keyof typeof ID]}`, short = (id: string) => Object.keys(ID).find((n) => full(n) === id) ?? id;
const row = async (as: string, n: string, p: string | null, file = false) => { const id = full(as); server.rows.push({ id, ...(file ? { file: id } : {}), size: 0, v: 1, at: 1, meta: await sealMeta(key, id, { n, p: p && full(p), t: 1, ...(file ? { s: 1, f: { id, key: 'AAAA', nonce: 'AAAA', chunk: 65_536, sha256: 'AAAA' } } : {}) }) }); };
const hand: Hand = { say: () => {}, same: async () => 'both', stopped: () => false };
const ids = () => server.rows.map((r) => short(r.id)).sort().join();
const gate = () => { let open = () => {}; server.hold = new Promise<void>((ok) => { open = ok; }); return () => open(); };

beforeEach(async () => {
  const dk = newDiskKey(); server.kid = await kidOf(dk); vault.secret = b64(dk); vault.asked = 0; key = await metaKey(dk);
  server.rows = []; server.deleted = []; server.hold = null; server.onPut = null;
  // /w with two files, and /to with a "w" of its own.
  await row('w', 'w', null); await row('one', '1.txt', 'w', true); await row('two', '2.txt', 'w', true); await row('to', 'to', null); await row('w2', 'w', 'to');
});
afterEach(() => { closeDisk(); vi.useRealTimers(); });

describe('an old list of the Disk', () => {
  it('that comes in the middle of a move deletes nothing', async () => {
    const p = new DiskPlace(await diskNow()), w = (await p.list('')).find((e) => e.id === full('w'))!;
    const come = gate(), old = p.again();
    // It lands when both files are moved, before their folder is taken away.
    let puts = 0; server.onPut = async () => { if (++puts === 2) { come(); await old; } };
    await carry(p, [w], p, full('to'), true, undefined, hand);
    expect(puts).toBe(2); expect(ids()).toBe('one,to,two,w2'); expect(server.deleted).toEqual([[full('w')]]);
    expect((await p.list(full('w2'))).map((e) => e.name)).toEqual(['1.txt', '2.txt']);
  });
  it('never takes the place of a newer one, nor of what was done here since', async () => {
    const p = new DiskPlace(await diskNow()), come = gate(), old = p.again();
    await row('new', 'new', null); await p.again(); come(); await old; expect(p.has(full('new'))).toBe(true);
    const later = gate(), late = p.again(); const made = await p.makeFolder('', 'mine'); later(); await late; expect(p.has(made)).toBe(true);
  });
  it('a folder that got something new on another device stays, with only its own row ever sent', async () => {
    const p = new DiskPlace(await diskNow()), w = (await p.list('')).find((e) => e.id === full('w'))!;
    let puts = 0; server.onPut = async () => { if (++puts === 2) await row('three', '3.txt', 'w', true); };
    await carry(p, [w], p, full('to'), true, undefined, hand);
    expect(ids()).toBe('one,three,to,two,w,w2'); expect(server.deleted).toEqual([]); expect((await p.list(full('w'))).map((e) => short(e.id))).toEqual(['three']);
  });
});

it('the ten minutes run while a person is asked, and not while a step runs', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  let closed = 0; const off = onDiskClosed(() => { closed++; });
  await diskNow(); expect(vault.asked).toBe(1);
  let end = () => {}, answer = () => {};
  const step = during(async () => { await new Promise<void>((ok) => { end = ok; }); await aside(() => new Promise<void>((ok) => { answer = ok; })); });
  vi.advanceTimersByTime(30 * 60_000); expect(closed).toBe(0);
  end(); await new Promise((ok) => setTimeout(ok, 5));
  vi.advanceTimersByTime(9 * 60_000); expect(closed).toBe(0); vi.advanceTimersByTime(2 * 60_000); expect(closed).toBe(1);
  answer(); await step; off();
  await diskNow(); expect(vault.asked).toBe(2); vi.advanceTimersByTime(11 * 60_000); await diskNow(); expect(vault.asked).toBe(3);
});

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { kidOf, metaKey, newDiskKey, openMeta, sealMeta, type Meta } from '../src/lib/disk/crypto';
import { folderOf, inboxOf, putIn, tagOf, takeOut } from '../src/lib/disk/inbox';
import { b64, unb64 } from '../src/lib/bytes';

const id = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222', up = '33333333-3333-4333-8333-333333333333';
const file = (p: string | null, more: Partial<Meta> = {}): Meta => ({ n: 'a.jpg', p, t: 5, s: 3, m: 'image/jpeg', f: { id: up, key: 'AAAA', nonce: 'AAAA', chunk: 65_536, sha256: 'AAAA' }, ...more });
const made = async () => { const dk = newDiskKey(), kid = await kidOf(dk); return { dk, kid, box: inboxOf(dk, kid) }; };

describe('the letter box of the Disk', () => {
  it('comes from the Disk key, always the same', async () => {
    const { dk, kid, box } = await made();
    expect(inboxOf(dk, kid)).toEqual(box);
    expect(folderOf(box.slot)).toBe(box.dir);
    expect(box.dir).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // Fixed for good: another folder id or key would leave what is there unread.
    const known = inboxOf(new Uint8Array(32).fill(7) as Uint8Array<ArrayBuffer>, 'k');
    expect([known.dir, known.slot.pub, known.slot.s]).toMatchInlineSnapshot(`
      [
        "21ea2abe-fafe-4a74-9e7c-406bbd441401",
        "Z+fLQv1E2zvd4N0MNO6me8fgxzP3Y5OqCa+I1ts26Gw=",
        "3ODgx8r/bILhIbWbdmGwEGu4UdSKQPOQBdg0yhk0lsE=",
      ]
    `);
  });
  it('gives a row back, as a file in Attachments whatever the row says', async () => {
    const { box, dk } = await made(), row = await putIn(box.slot, id, file(other));
    expect(await takeOut(box, id, row, false)).toEqual({ ...file(box.dir), c: 1 });
    expect(await openMeta(await metaKey(dk), id, row)).toBeNull();
  });
  it('does not open for another row, another Disk, or a row of the Disk itself', async () => {
    const { box, dk } = await made(), row = await putIn(box.slot, id, file(null));
    expect(await takeOut(box, other, row, false)).toBeNull();
    expect(await takeOut((await made()).box, id, row, false)).toBeNull();
    expect(await takeOut(box, id, await sealMeta(await metaKey(dk), id, file(null)), false)).toBeNull();
  });
  it('does not take a row from somebody who knows the public half alone', async () => {
    const { box } = await made();
    expect(await takeOut(box, id, await putIn({ ...box.slot, s: b64(new Uint8Array(32)) }, id, file(null)), false)).toBeNull();
  });
  it('takes one folder only, and a changed row not at all', async () => {
    const { box } = await made(), plain = { n: 'Mine', p: other };
    expect(await takeOut(box, box.dir, await putIn(box.slot, box.dir, plain), true)).toEqual({ n: 'Attachments', p: null });
    expect(await takeOut(box, id, await putIn(box.slot, id, plain), true)).toBeNull();
    expect(await takeOut(box, id, await putIn(box.slot, id, plain), false)).toBeNull();
    expect(await takeOut(box, box.dir, await putIn(box.slot, box.dir, file(null)), false)).toBeNull();
    const b = unb64(await putIn(box.slot, id, file(null))); b[70] ^= 1;
    expect(await takeOut(box, id, b64(b), false)).toBeNull();
  });
  it('marks a file the same on every device, and differently for another account', async () => {
    const a = await made(), b = await made();
    const one = await tagOf(a.box.slot, 'ann', up);
    expect(one).toBe(await tagOf({ ...a.box.slot }, 'ann', up));
    expect(one).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(one).not.toBe(await tagOf(b.box.slot, 'ann', up));
    expect(one).not.toBe(await tagOf(a.box.slot, 'ann', id));
    // The same upload named by somebody else is another file.
    expect(one).not.toBe(await tagOf(a.box.slot, 'bob', up));
  });
});

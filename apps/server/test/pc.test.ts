// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
process.env.PC_KEY = 'k'.repeat(64); process.env.PC = 'admin';
const { frame, frames, machineOf } = await import('../src/pc.js');
// @ts-expect-error the door is plain JavaScript
const { unframed } = await import('../../../deploy/pc/door.mjs');

describe('PC', () => {
  it('names a machine by a keyed hash', () => {
    expect(machineOf('a')).toMatch(/^[0-9a-f]{64}$/); expect(machineOf('a')).toBe(machineOf('a')); expect(machineOf('a')).not.toBe(machineOf('b'));
  });
  it('takes frames apart however they arrive', () => {
    const all = Buffer.concat([frame(0, Buffer.from('ls\r')), frame(1, Buffer.from('{}')), frame(0, Buffer.alloc(0))]);
    let had: Buffer = Buffer.alloc(0); const got: [number, string][] = [];
    for (const b of all) { const r = frames(Buffer.concat([had, Buffer.from([b])]))!; had = r.rest; for (const [k, x] of r.out) got.push([k, x.toString()]); }
    expect(got).toEqual([[0, 'ls\r'], [1, '{}'], [0, '']]); expect(had.length).toBe(0);
  });
  it('refuses what are no frames', () => {
    expect(frames(Buffer.from([2, 0, 0, 0, 0]))).toBeNull(); expect(frames(Buffer.from([0, 0xff, 0, 0, 0]))).toBeNull();
  });
  it('takes what a program wrote out of Docker\u2019s frames, however they arrive', () => {
    const f = (kind: number, t: string) => { const h = Buffer.alloc(8); h[0] = kind; h.writeUInt32BE(t.length, 4); return Buffer.concat([h, Buffer.from(t)]); };
    const all = Buffer.concat([f(1, 'R'), f(2, 'a complaint'), f(1, ''), f(1, 'x'.repeat(300))]);
    for (const size of [1, 7, 8, 9, 100, all.length]) {
      let got = ''; const take = unframed((b: Buffer) => { got += b.toString(); });
      for (let i = 0; i < all.length; i += size) take(all.subarray(i, i + size));
      expect(got).toBe(`R${'x'.repeat(300)}`);
    }
  });
});

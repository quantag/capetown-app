// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
process.env.PC_KEY = 'k'.repeat(64); process.env.PC = 'admin';
const { frame, frames, machineOf } = await import('../src/pc.js');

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
});

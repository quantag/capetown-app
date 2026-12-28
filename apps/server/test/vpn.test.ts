// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { onePacket, Packets } from '../src/vpn.js';

const packet = (first: number, len: number) => { const b = Buffer.alloc(2 + len, 0xaa); b.writeUInt16BE(len, 0); b[2] = first; return b; };

describe('the first packet of the VPN line', () => {
  it('is one whole packet that begins as an OpenVPN client does', () => {
    expect(onePacket(packet(0x38, 54), [7, 10], 1100)).toBe(true);
    expect(onePacket(packet(0x50, 600), [7, 10], 1100)).toBe(true);
  });
  it('is nothing else', () => {
    expect(onePacket(Buffer.from('GET / HTTP/1.1\r\n\r\n'), [7, 10], 1100), 'a web request').toBe(false);
    expect(onePacket(Buffer.from('EHLO x\r\n'), [7, 10], 1100), 'mail').toBe(false);
    expect(onePacket(packet(0x20, 54), [7, 10], 1100), 'another opcode').toBe(false);
    expect(onePacket(packet(0x38, 1101), [7, 10], 1100), 'too long').toBe(false);
    expect(onePacket(Buffer.concat([packet(0x38, 54), packet(0x20, 10)]), [7, 10], 1100), 'two packets').toBe(false);
    expect(onePacket(packet(0x38, 54).subarray(0, 40), [7, 10], 1100), 'a part').toBe(false);
    expect(onePacket(Buffer.alloc(0), [7, 10], 1100)).toBe(false);
  });
});

describe('the packets after it', () => {
  const all = Buffer.concat([packet(0x20, 100), packet(0x48, 1500), packet(0x28, 1), packet(0x30, 20)]);
  it('pass whole, in any pieces', () => {
    for (const size of [1, 2, 3, 7, 100, 5000]) {
      const p = new Packets();
      for (let at = 0; at < all.length; at += size) expect(p.take(all.subarray(at, at + size)), `pieces of ${size}`).toBe(true);
    }
  });
  it('end the line with a foreign first byte, wherever a piece ends', () => {
    for (const bad of [0x00, 0x10, 0x60, 0xf8, 0x47 /* 'G' is opcode 8: by itself it passes */]) {
      const stream = Buffer.concat([packet(0x20, 10), packet(bad, 10)]);
      for (const size of [1, 2, 13, 14, 100]) {
        const p = new Packets();
        let ok = true;
        for (let at = 0; at < stream.length && ok; at += size) ok = p.take(stream.subarray(at, at + size));
        expect(ok, `0x${bad.toString(16)} in pieces of ${size}`).toBe(bad === 0x47);
      }
    }
  });
  it('end the line with a size no VPN packet has', () => {
    expect(new Packets().take(packet(0x20, 1701))).toBe(false);
    expect(new Packets().take(Buffer.from([0, 0]))).toBe(false);
    expect(new Packets().take(Buffer.from('HTTP/1.1 200 OK\r\n'))).toBe(false);
  });
});

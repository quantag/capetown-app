// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import pako from 'pako';

/**
 * Looks at a pack before anything reads it. A pack is written by whoever made the repository: a few KB of it can say
 * that they are gigabytes once they are unpacked. So it is walked once, one object at a time, holding none of them:
 * how many there are, how large each says it is, and that it is no larger than it says.
 */
export const PACK = { objects: 400_000, one: 50 * 1024 * 1024, sum: 400 * 1024 * 1024, made: 4 * 1024 ** 3 };
export class TooLarge extends Error {}
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Two numbers at the start of a delta: how large what it starts from is, and how large its result. */
function deltaSizes(b: Uint8Array): number | null {
  let at = 0;
  const next = (): number | null => { let n = 0, f = 1; for (let i = 0; i < 8; i++) { if (at >= b.length) return null; const c = b[at++]; n += (c & 127) * f; if (!(c & 128)) return n; f *= 128; } return null; };
  return next() === null ? null : next();
}

export function checkPack(b: Uint8Array, caps = PACK): number {
  const bad = () => new Error('What the server sent is not a pack that can be read.');
  if (b.length < 32 || String.fromCharCode(...b.subarray(0, 4)) !== 'PACK') throw bad();
  const v = new DataView(b.buffer, b.byteOffset, b.length), count = v.getUint32(8), end = b.length - 20;
  if (count > caps.objects) throw new TooLarge(`This repository has ${count.toLocaleString('en')} objects; up to ${caps.objects.toLocaleString('en')} can be opened here. Take fewer commits of its history.`);
  let at = 12, sum = 0, made = 0;
  for (let i = 0; i < count; i++) {
    if (at >= end) throw bad();
    let c = b[at++];
    const type = (c >> 4) & 7;
    let size = c & 15, f = 16;
    while (c & 128) { if (at >= end || f > 2 ** 45) throw bad(); c = b[at++]; size += (c & 127) * f; f *= 128; }
    if (type === 6) { let n = 0; do { if (at >= end || ++n > 10) throw bad(); c = b[at++]; } while (c & 128); } else if (type === 7) at += 20; else if (type < 1 || type > 4) throw bad();
    if (size > caps.one) throw new TooLarge(`One file of this repository is ${mb(size)} large; up to ${mb(caps.one)} can be opened here.`);
    if ((sum += size) > caps.sum) throw new TooLarge(`Unpacked, this repository is larger than ${mb(caps.sum)}, more than can be opened here. Take fewer commits of its history.`);
    let got = 0, head = new Uint8Array(0);
    const z = new pako.Inflate({ chunkSize: 65536 }) as pako.Inflate & { strm: { avail_in: number }; ended: boolean };
    z.onData = (x) => { const p = x as unknown as Uint8Array; if (type >= 6 && head.length < 20) { const h = new Uint8Array(head.length + p.length); h.set(head); h.set(p, head.length); head = h.slice(0, 20); } if ((got += p.length) > size) throw bad(); };
    z.onEnd = () => {};
    // In pieces, because the end of an object is known only once it was unpacked.
    let done = false;
    for (let step = 4096; !done; step = Math.min(step * 4, 1 << 20)) {
      if (at >= end) throw bad();
      const part = b.subarray(at, Math.min(end, at + step));
      z.push(part, false);
      if (z.err) throw bad();
      done = z.ended;
      at += part.length - (done ? z.strm.avail_in : 0);
    }
    if (got !== size) throw bad();
    if (type >= 6) {
      const r = deltaSizes(head);
      if (r === null) throw bad();
      if (r > caps.one) throw new TooLarge(`One file of this repository is ${mb(r)} large; up to ${mb(caps.one)} can be opened here.`);
      if ((made += r) > caps.made) throw new TooLarge('Unpacked, this repository is larger than can be opened here. Take fewer commits of its history.');
    }
  }
  if (at !== end) throw bad();
  return count;
}

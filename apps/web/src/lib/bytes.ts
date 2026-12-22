// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

export const enc = new TextEncoder();
export const dec = new TextDecoder();

export function b64(bytes: Uint8Array | ArrayBuffer): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export const uuid = () => crypto.randomUUID();

export function randomId(bytes = 12): string {
  return b64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Pads plaintext to fixed buckets so ciphertext sizes leak less (256 B, 1 KB, 4 KB, then 4 KB steps). */
export function pad(data: Uint8Array): Uint8Array {
  const len = data.length + 4;
  const bucket = len <= 256 ? 256 : len <= 1024 ? 1024 : Math.ceil(len / 4096) * 4096;
  const out = new Uint8Array(bucket);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(data, 4);
  return out;
}

export function unpad(data: Uint8Array): Uint8Array {
  const n = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
  if (n > data.length - 4) throw new Error('bad padding');
  return data.subarray(4, 4 + n);
}

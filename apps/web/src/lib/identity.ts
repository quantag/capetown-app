// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { concat, enc } from './bytes';

/** Must match apps/server/src/crypto.ts deviceCertMessage. */
export function deviceCertMessage(userId: string, deviceSignatureKey: Uint8Array): Uint8Array<ArrayBuffer> {
  return concat(enc.encode(`capetown-device-cert-v1:${userId}:`), deviceSignatureKey);
}

export async function generateIdentityKey(): Promise<{ privateKey: CryptoKey; publicKey: Uint8Array }> {
  // Non-extractable: the identity private key never leaves this browser's key store.
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { privateKey: kp.privateKey, publicKey };
}

export async function signDeviceCert(identityPrivate: CryptoKey, userId: string, deviceSigKey: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, identityPrivate, deviceCertMessage(userId, deviceSigKey)));
}

export async function verifyDeviceCert(identityPublic: Uint8Array<ArrayBuffer>, userId: string, deviceSigKey: Uint8Array, cert: Uint8Array<ArrayBuffer>): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', identityPublic, { name: 'Ed25519' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'Ed25519' }, key, cert, deviceCertMessage(userId, deviceSigKey));
  } catch {
    return false;
  }
}

/**
 * Certificate v2: a device approved by another approved device instead of by the identity key itself.
 * It carries the approver (id, signature key, its own certificate) and the approver's signature over
 * "capetown-device-cert-v2:" + userId + ":" + this device's key + ":" + approver id. Must match the server.
 */
export const CHAIN_MAX_DEPTH = 8;
export const CHAIN_MAX_BYTES = 8192;
const b64d = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64e = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export function chainCertMessage(userId: string, deviceSigKey: Uint8Array, approverId: string): Uint8Array<ArrayBuffer> {
  return concat(enc.encode(`capetown-device-cert-v2:${userId}:`), deviceSigKey, enc.encode(`:${approverId}`));
}

export function makeChainCert(approverId: string, approverKey: Uint8Array, approverCert: Uint8Array, sig: Uint8Array): Uint8Array {
  return enc.encode(JSON.stringify({ v: 2, by: approverId, key: b64e(approverKey), cert: b64e(approverCert), sig: b64e(sig) }));
}

/** The device that approved, or null for a certificate made by the identity key (or one that can't be read). */
export function certApprover(cert: Uint8Array): string | null {
  if (cert.length === 64) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(cert));
    return typeof c?.by === 'string' ? c.by : null;
  } catch {
    return null;
  }
}

/**
 * True when the certificate proves that the device belongs to the user: either signed by the identity key (v1),
 * or by a device whose own certificate is valid, link by link, ending at the identity key.
 */
export async function verifyDeviceChain(identityPublic: Uint8Array<ArrayBuffer>, userId: string, deviceSigKey: Uint8Array, cert: Uint8Array<ArrayBuffer>, depth = 0): Promise<boolean> {
  if (cert.length === 64) return verifyDeviceCert(identityPublic, userId, deviceSigKey, cert);
  if (depth >= CHAIN_MAX_DEPTH || cert.length > CHAIN_MAX_BYTES) return false;
  try {
    const c = JSON.parse(new TextDecoder().decode(cert));
    if (c?.v !== 2 || typeof c.by !== 'string' || !/^[0-9a-f-]{36}$/.test(c.by) || typeof c.key !== 'string' || typeof c.cert !== 'string' || typeof c.sig !== 'string') return false;
    const approverKey = b64d(c.key);
    const sig = b64d(c.sig);
    if (approverKey.length !== 32 || sig.length !== 64) return false;
    if (approverKey.every((x, i) => x === deviceSigKey[i])) return false; // nobody vouches for themselves
    const key = await crypto.subtle.importKey('raw', approverKey, { name: 'Ed25519' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, chainCertMessage(userId, deviceSigKey, c.by)))) return false;
    return verifyDeviceChain(identityPublic, userId, approverKey, b64d(c.cert), depth + 1);
  } catch {
    return false;
  }
}

/**
 * Safety number: 60 digits from both users' identity keys, the same on both sides.
 * Each side's half is SHA-512 iterated 5200 times over (version || key || userId), as in Signal.
 */
export async function safetyNumber(a: { userId: string; key: Uint8Array }, b: { userId: string; key: Uint8Array }): Promise<string> {
  const half = async (p: { userId: string; key: Uint8Array }) => {
    let h: Uint8Array = concat(new Uint8Array([0, 0]), p.key, enc.encode(p.userId));
    for (let i = 0; i < 5200; i++) h = new Uint8Array(await crypto.subtle.digest('SHA-512', concat(h, p.key)));
    let digits = '';
    for (let i = 0; i < 30; i += 5) {
      const n = ((h[i] * 2 ** 32 + ((h[i + 1] << 24) >>> 0) + (h[i + 2] << 16) + (h[i + 3] << 8) + h[i + 4]) % 100000);
      digits += n.toString().padStart(5, '0');
    }
    return digits;
  };
  const [x, y] = await Promise.all([half(a), half(b)]);
  const joined = a.userId < b.userId ? x + y : y + x;
  return joined.match(/.{5}/g)!.join(' ');
}

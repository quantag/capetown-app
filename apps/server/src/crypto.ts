// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';

export const b64 = (b: Uint8Array | Buffer) => Buffer.from(b).toString('base64');
export const unb64 = (s: string) => Buffer.from(s, 'base64');
export const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest();
export const randomToken = () => randomBytes(32).toString('base64url');

/** Short human-friendly code shown on a device waiting to be linked. */
export function linkCode(): string {
  const n = randomBytes(4).readUInt32BE() % 1_000_000;
  return n.toString().padStart(6, '0');
}

/**
 * Bytes an identity key signs to vouch for a device's MLS signature key.
 * Must match apps/web/src/crypto/identity.ts.
 */
export function deviceCertMessage(userId: string, deviceSignatureKey: Uint8Array): Buffer {
  return Buffer.concat([Buffer.from(`capetown-device-cert-v1:${userId}:`, 'utf8'), Buffer.from(deviceSignatureKey)]);
}

export function verifyEd25519(publicKeyRaw: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  if (publicKeyRaw.length !== 32 || signature.length !== 64) return false;
  try {
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(publicKeyRaw).toString('base64url') }, format: 'jwk' });
    return verify(null, message, key, signature);
  } catch {
    return false;
  }
}

/**
 * Certificate v2: a device approved by another approved device (see apps/web/src/lib/identity.ts).
 * Valid when every link verifies and the chain ends in a v1 certificate under the user's identity key.
 */
export const CHAIN_MAX_DEPTH = 8;
export const CHAIN_MAX_BYTES = 8192;

export function chainCertMessage(userId: string, deviceSignatureKey: Uint8Array, approverId: string): Uint8Array {
  return Buffer.concat([Buffer.from(`capetown-device-cert-v2:${userId}:`), deviceSignatureKey, Buffer.from(`:${approverId}`)]);
}

export interface ChainCert { by: string; key: Uint8Array; cert: Uint8Array; sig: Uint8Array }

export function parseChainCert(cert: Uint8Array): ChainCert | null {
  if (cert.length === 64 || cert.length > CHAIN_MAX_BYTES) return null;
  try {
    const c = JSON.parse(Buffer.from(cert).toString('utf8'));
    if (c?.v !== 2 || typeof c.by !== 'string' || !/^[0-9a-f-]{36}$/.test(c.by) || typeof c.key !== 'string' || typeof c.cert !== 'string' || typeof c.sig !== 'string') return null;
    const key = Buffer.from(c.key, 'base64'), sig = Buffer.from(c.sig, 'base64');
    if (key.length !== 32 || sig.length !== 64) return null;
    return { by: c.by, key, cert: Buffer.from(c.cert, 'base64'), sig };
  } catch {
    return null;
  }
}

export function verifyDeviceChain(identityKey: Uint8Array, userId: string, deviceSignatureKey: Uint8Array, cert: Uint8Array, depth = 0): boolean {
  if (cert.length === 64) return verifyEd25519(identityKey, deviceCertMessage(userId, deviceSignatureKey), cert);
  if (depth >= CHAIN_MAX_DEPTH) return false;
  const c = parseChainCert(cert);
  if (!c || Buffer.from(c.key).equals(Buffer.from(deviceSignatureKey))) return false;
  if (!verifyEd25519(c.key, chainCertMessage(userId, deviceSignatureKey, c.by), c.sig)) return false;
  return verifyDeviceChain(identityKey, userId, c.key, c.cert, depth + 1);
}

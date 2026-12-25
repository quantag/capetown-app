// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// What the QR codes for adding a device hold, and the proof that goes with them (the server's qrlink.ts tells the
// whole exchange). Two kinds:
//   capetown-link:1:<secret>:<name>            on a device that has not signed in: scanning it lets it in
//   capetown-device:1:<id>:<key>:<code>        on a device that signed in and waits for approval: scanning it
//                                              replaces typing the code, and compares the whole key
// They are deliberately not web addresses: a link somebody sends must not be able to start this, only a scan can.
import { concat, enc, unb64 } from './bytes';

export const url64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unurl64 = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/'));
const hash = async (b: Uint8Array<ArrayBuffer>) => url64(new Uint8Array(await crypto.subtle.digest('SHA-256', b)));

export type Scanned = { kind: 'link'; secret: string; name: string } | { kind: 'device'; id: string; key: string; code: string };

export const newSecret = () => url64(crypto.getRandomValues(new Uint8Array(32)));
/** The server gets only the hash of the claim. It hashes the text it is later shown. */
export const claimHash = (claim: string) => hash(enc.encode(claim));
export const linkId = (secret: string) => hash(concat(enc.encode('capetown-qr-id-1:'), unurl64(secret)));

export async function linkProof(secret: string, userId: string, deviceId: string, signatureKey: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', unurl64(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return url64(new Uint8Array(await crypto.subtle.sign('HMAC', key, concat(enc.encode(`capetown-qr-proof-1:${userId}:${deviceId}:`), signatureKey))));
}

export const linkText = (secret: string, name: string) => `capetown-link:1:${secret}:${encodeURIComponent(name.slice(0, 40))}`;
export const deviceText = (id: string, signatureKey: Uint8Array, code: string) => `capetown-device:1:${id}:${url64(signatureKey)}:${code}`;

/** Null for any QR code that is not one of ours. */
export function readCode(text: string): Scanned | null {
  const l = /^capetown-link:1:([A-Za-z0-9_-]{43}):(.{0,400})$/.exec(text);
  if (l) {
    let name = '';
    try { name = decodeURIComponent(l[2]); } catch { /* a name we cannot read is left out */ }
    return { kind: 'link', secret: l[1], name: name.replace(/[^\p{L}\p{N} .,'()_-]/gu, '').slice(0, 40).trim() };
  }
  const d = /^capetown-device:1:([0-9a-f-]{36}):([A-Za-z0-9_-]{43}):(\d{6})$/.exec(text);
  return d && { kind: 'device', id: d[1], key: d[2], code: d[3] };
}

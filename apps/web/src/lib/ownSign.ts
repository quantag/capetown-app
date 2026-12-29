// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from './api';
import { friendly, passkeysSupported, withConfirm } from './passkeys';
import type { ServerConfig, UserInfo } from './api';

/**
 * An account made here with a name and a passkey (the server's ownsign.ts). There is no password: the device proves
 * itself with a key that Face ID, a fingerprint or the device's PIN opens. For the day that every device is lost the
 * person keeps a recovery key. It is made up on this device; the server gets only its hash.
 */
const lib = () => import('@simplewebauthn/browser');

/** Not inside our own programs: their windows have no passkeys of the site yet. */
export const ownOffered = (cfg: ServerConfig) => !!cfg.ownSignIn && passkeysSupported() && !(window as any).capetownApp;

/** What the button names: what this device most likely has. */
export function proofName(): string {
  const a = navigator.userAgent;
  if (/iPhone|iPad/.test(a) || (/Macintosh/.test(a) && navigator.maxTouchPoints > 1)) return 'Face ID or Touch ID';
  if (/Android/.test(a)) return 'your fingerprint or face';
  if (/Windows/.test(a)) return 'Windows Hello';
  if (/Macintosh/.test(a)) return 'Touch ID';
  return 'a passkey';
}
/** A sensible name for a new passkey: the kind of device it is made on. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'This device';
}

type In = { token: string; user: UserInfo };
async function register(options: string, verify: string, body: Record<string, unknown>): Promise<In> {
  try {
    const { startRegistration } = await lib();
    const optionsJSON = await api('POST', options, body);
    return await api<In>('POST', verify, { response: await startRegistration({ optionsJSON }), passkey: deviceLabel() });
  } catch (e) { throw friendly(e); }
}
export const makeAccount = (name: string) => register('/auth/new/options', '/auth/new/verify', { name });
/** With the recovery key: a new passkey on this device. A cancelled prompt does not use the key up. */
export const recoverWithKey = (key: string) => register('/auth/recovery-key/options', '/auth/recovery-key/verify', { key });

// No look-alikes (0/O, 1/I/L), as in the server's codes: 26 of these 31 are about 128 bits.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRecoveryKey(): string {
  let s = '';
  while (s.length < 26) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && s.length < 26) s += LETTERS[b % 31]; // 248 = 8 * 31: every letter is as likely as the others
  return s.match(/.{1,5}/g)!.join('-');
}
export async function saveRecoveryKey(key: string): Promise<void> {
  const plain = `gatecape-recovery-key:${key.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain)))));
  await withConfirm(() => api('POST', '/me/recovery-key', { hash })).catch((e) => {
    if (!/^Not confirmed/.test(e?.message ?? '')) throw e;
    throw new Error('A recovery key is made only after a check with one of this account’s passkeys, and there was none. Try again. If you have no passkey of this account any more, no key can be made: your account stays open on this device, so keep it safe.');
  });
}

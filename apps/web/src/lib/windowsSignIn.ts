// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Signing in to the Windows program (apps/windows) through the person's own browser.
//
// Google's page does not work fully inside a program's window: passkeys fail there, and Google asks programs to use
// the browser. So the program's page makes a key pair and opens /windows-signin/ in the browser. There the person
// signs in as on any computer, and that page sends the new session, encrypted to the key, to an address on this
// same computer (127.0.0.1) where the program waits for it. The program hands it to its page, which alone holds the
// private key. So the session is readable neither in the browser's history nor to whoever else may see the address,
// and somebody else's link to /windows-signin/ can only ever send it to the person's own computer.
// This file has both halves and loads nothing else of the messenger.
import { concat, dec, enc } from './bytes';

export const SIGNIN_PATH = '/windows-signin/';
const INFO = enc.encode('capetown windows sign-in 1');
const POINT = 65, IV = 12;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

const url64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unurl64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const rawPublic = async (k: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey('raw', k));

/** Both public keys go into the derivation, so a message cannot be moved to another exchange. */
async function secretKey(mine: CryptoKey, other: Uint8Array<ArrayBuffer>, sender: Uint8Array, receiver: Uint8Array, use: 'encrypt' | 'decrypt') {
  const pub = await crypto.subtle.importKey('raw', other, CURVE, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, mine, 256);
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: concat(sender, receiver), info: INFO }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}

// ---------- in the program's page ----------

/** True in the Windows program from 1.1.0 on, which knows this way of signing in. */
export function viaBrowser(): boolean {
  const w = window as any;
  return w.capetownApp?.platform === 'windows' && !!w.chrome?.webview;
}

export interface Exchange { publicKey: string; open(message: string): Promise<string> }

export async function newExchange(): Promise<Exchange> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
  const mine = await rawPublic(pair.publicKey);
  return {
    publicKey: url64(mine),
    async open(message) {
      const m = unurl64(message);
      const sender = m.slice(0, POINT);
      const key = await secretKey(pair.privateKey, sender, sender, mine, 'decrypt');
      return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: m.slice(POINT, POINT + IV) }, key, m.slice(POINT + IV)));
    },
  };
}

/** Asks the program to open the browser. Must be called straight from a click, or the window is not let out. */
export const openInBrowser = (e: Exchange) => void window.open(`${location.origin}${SIGNIN_PATH}#k=${e.publicKey}`, '_blank', 'noopener');

/** What the program passes on when the browser is done (BrowserSignIn.cs). */
export function onBrowserAnswer(f: (message: string) => void): () => void {
  const l = (e: Event) => { const d = (e as CustomEvent).detail; if (typeof d === 'string') f(d); };
  window.addEventListener('capetown-signin', l);
  return () => window.removeEventListener('capetown-signin', l);
}

// ---------- in the browser ----------

export interface Asked { publicKey: string; port: number; path: string }

/** Reads the address the program opened: its page's key, and where on this computer the program waits. */
export function readAsked(hash: string): Asked | null {
  const m = /^#k=([A-Za-z0-9_-]{87})&to=(\d{4,5})\.([A-Za-z0-9_-]{43})$/.exec(hash);
  const port = m ? Number(m[2]) : 0;
  return m && port >= 1024 && port <= 65535 ? { publicKey: m[1], port, path: m[3] } : null;
}

/** The address that carries the session back to the program. */
export async function answerAddress(asked: Asked, token: string): Promise<string> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits']);
  const mine = await rawPublic(pair.publicKey), theirs = unurl64(asked.publicKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const key = await secretKey(pair.privateKey, theirs, mine, theirs, 'encrypt');
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(token)));
  return `http://127.0.0.1:${asked.port}/${asked.path}?d=${url64(concat(mine, iv, sealed))}`;
}

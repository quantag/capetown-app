// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { decryptFile } from './attachments';
import { b64, dec, enc, unb64 } from './bytes';
import { linkOrigin } from './place';
import { NEW_APP_URL, PAST_APP_URL, SITE_URL } from './site';
import { cleanGallery, type GalleryPhoto } from './gallery';

/**
 * Links to one private photo or video: https://<site>/shared/#<id>.<key>. Everything after the # stays in the
 * browser: neither the website nor the API is sent it. The key opens a description of the file, kept encrypted on
 * the server; the description holds the key of the file itself, a copy made for this link.
 */
const LINK = /^#?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;
export interface ShareAddress { id: string; key: string }

const url64 = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unurl64 = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/'));

export const newShareKey = () => url64(crypto.getRandomValues(new Uint8Array(32)));
export const shareUrl = (a: ShareAddress) => `${linkOrigin()}/shared/#${a.id}.${a.key}`;
export function readShareAddress(hash: string): ShareAddress | null {
  const m = LINK.exec(hash);
  return m ? { id: m[1], key: m[2] } : null;
}

async function aes(raw: Uint8Array<ArrayBuffer>, info: string) {
  const base = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(raw: Uint8Array<ArrayBuffer>, info: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(raw, info), enc.encode(text)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return b64(out);
}
async function unseal(raw: Uint8Array<ArrayBuffer>, info: string, sealed: string): Promise<string> {
  const b = unb64(sealed);
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(raw, info), b.slice(12)));
}

/** What the server keeps for whoever opens the link. */
export const sealItem = (key: string, p: GalleryPhoto) => seal(unurl64(key), 'capetown share item', JSON.stringify(p));
/** The link's key for my own devices: locked with the key of the photo it belongs to, which only they have. */
export const boxKey = (photo: GalleryPhoto, key: string) => seal(unb64(photo.file.key), 'capetown share box', key);
export const unboxKey = (photo: GalleryPhoto, box: string) => unseal(unb64(photo.file.key), 'capetown share box', box);

/** The description, checked like anything that comes from somebody else. */
export async function openItem(key: string, sealed: string): Promise<GalleryPhoto> {
  const p = cleanGallery([JSON.parse(await unseal(unurl64(key), 'capetown share item', sealed))])[0];
  if (!p) throw new Error('This link is not complete.');
  return p;
}
/** Loads one of the two files behind a link and decrypts it. */
export async function loadShared(p: GalleryPhoto, which: 'file' | 'thumb', url: string): Promise<Blob> {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error('This link does not work any more.');
  return decryptFile(p[which], new Uint8Array(await res.arrayBuffer()));
}

// A link for one person is opened inside the messenger. Its address must survive the sign-in, but not longer than
// this tab.
const KEY = 'capetown.shared';
export const APP_SHARE = '#shared=';
const waiting = new Set<() => void>();
function capture() {
  if (!location.hash.startsWith(APP_SHARE)) return;
  const a = readShareAddress(location.hash.slice(APP_SHARE.length));
  if (a) sessionStorage.setItem(KEY, `${a.id}.${a.key}`);
  history.replaceState(history.state, '', location.pathname + location.search);
  waiting.forEach((l) => l());
}
/** A link of this site written in a chat opens right there, not in a browser that knows nothing of the account. */
export function openShareHere(url: string): boolean {
  const start = [location.origin, SITE_URL, PAST_APP_URL, NEW_APP_URL].map((o) => `${o}/shared/#`).find((s) => url.startsWith(s));
  const a = start ? readShareAddress(url.slice(start.length)) : null;
  if (!a) return false;
  sessionStorage.setItem(KEY, `${a.id}.${a.key}`);
  waiting.forEach((l) => l());
  return true;
}
/** Called at start-up. */
export function captureShare() { capture(); window.addEventListener('hashchange', capture); }
export function takeShare(): ShareAddress | null {
  const a = readShareAddress(sessionStorage.getItem(KEY) ?? '');
  sessionStorage.removeItem(KEY);
  return a;
}
export function onShare(l: () => void): () => void { waiting.add(l); return () => waiting.delete(l); }

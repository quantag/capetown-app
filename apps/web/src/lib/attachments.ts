// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError } from './api';
import { b64, unb64 } from './bytes';
import { fileDelete, fileGet, filePut } from './storage';
import type { FileRef } from './engine';

/**
 * Encrypted attachments: the file is split into 64 KB chunks, each sealed with
 * AES-256-GCM under a fresh random key. Nonce = 8 random bytes || 4-byte chunk index;
 * AAD marks the final chunk so truncation is detected. Only ciphertext is uploaded.
 */
const CHUNK = 64 * 1024;
const TAG = 16;

function nonceFor(base: Uint8Array, i: number): Uint8Array<ArrayBuffer> {
  const n = new Uint8Array(12);
  n.set(base, 0);
  new DataView(n.buffer).setUint32(8, i);
  return n;
}
const aad = (last: boolean) => new Uint8Array([last ? 1 : 0]);

/** ttl (seconds): the server deletes the blob after it (stories). */
/** `onLost`: told the id when the upload broke off; the file may still have reached the server, and nobody will use it. */
/** `keep`: a file for Saved Messages, which the server does not remove after 30 days (limited per account). */
/** `keep` 'disk': a file of the person's Disk (lib/disk), which stays as well and has a limit of its own. */
/** Seals bytes for an upload: what goes to the server, and what opens it again. */
export async function sealFile(data: Uint8Array<ArrayBuffer>, onProgress?: (p: number) => void): Promise<{ out: Uint8Array<ArrayBuffer>; key: string; nonce: string; chunk: number; sha256: string }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const base = crypto.getRandomValues(new Uint8Array(8));
  const chunks = Math.max(1, Math.ceil(data.length / CHUNK));
  const out = new Uint8Array(data.length + chunks * TAG);
  for (let i = 0; i < chunks; i++) {
    const pt = data.subarray(i * CHUNK, (i + 1) * CHUNK);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonceFor(base, i), additionalData: aad(i === chunks - 1) }, key, pt));
    out.set(ct, i * (CHUNK + TAG));
    onProgress?.((i + 1) / chunks);
  }
  return { out, key: b64(raw), nonce: b64(base), chunk: CHUNK, sha256: b64(await crypto.subtle.digest('SHA-256', out)) };
}
export async function encryptAndUpload(file: File, onProgress?: (p: number) => void, ttl?: number, keep?: boolean | 'disk', onLost?: (id: string) => void): Promise<FileRef> {
  const { out, ...ref } = await sealFile(new Uint8Array(await file.arrayBuffer()), (p) => onProgress?.(p / 2));
  const { id, uploadUrl } = await api('POST', '/attachments', { size: out.length, ttl, keep: keep === true || undefined, disk: keep === 'disk' || undefined });
  const res = await fetch(uploadUrl, { method: 'PUT', body: out, headers: { 'content-type': 'application/octet-stream' } }).catch((e) => { onLost?.(id); throw e; });
  if (!res.ok) throw new Error(`upload failed (${res.status})`);
  onProgress?.(1);
  return { id, name: file.name.slice(0, 200), mime: file.type || 'application/octet-stream', size: file.size, ...ref };
}

/**
 * The sender chooses the type a file claims. Only picture, video and audio types are passed on to the browser;
 * anything else (HTML, SVG, scripts) becomes a plain download, so it can never open as a page of this site.
 */
export function safeMime(mime: string): string {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  if (/^image\/(png|jpeg|gif|webp|avif|heic|heif|bmp)$/.test(m)) return m;
  if (/^(video|audio)\/[a-z0-9.+-]+$/.test(m)) return (mime || '').toLowerCase();
  return 'application/octet-stream';
}

const cache = new Map<string, Promise<Blob>>();

export const GONE = 'No longer available. The server keeps files for 30 days, and this device has no copy.';

/**
 * Fetches and decrypts an attachment. With `keep` (the default) the ciphertext is also kept on this device, so
 * the file still opens after the server has removed it. Pass false for view-once messages, stories and
 * anything else that must not stay. A text keeps the copy under a name of its own (`<text>:<id>`), so that
 * deleting it can never touch the copy of a file from a chat.
 */
export function downloadAndDecrypt(ref: FileRef, keep: boolean | string = true): Promise<Blob> {
  if (ref.big) return Promise.reject(new Error('This large file can be downloaded in GateCape in the browser.'));
  const name = typeof keep === 'string' ? `${keep}:${ref.id}` : ref.id;
  let p = cache.get(name);
  if (!p) {
    p = (async () => {
      let ct = (keep ? await fileGet(name).catch(() => undefined) : undefined) as Uint8Array<ArrayBuffer> | undefined;
      if (ct && b64(await crypto.subtle.digest('SHA-256', ct as Uint8Array<ArrayBuffer>)) !== ref.sha256) ct = undefined;
      if (!ct) {
        const { downloadUrl } = await api('GET', `/attachments/${ref.id}`).catch((e) => {
          throw e instanceof ApiError && e.status === 404 ? new Error(GONE) : e;
        });
        const res = await fetch(downloadUrl);
        if (res.status === 404 || res.status === 410) throw new Error(GONE);
        if (!res.ok) throw new Error(`download failed (${res.status})`);
        ct = new Uint8Array(await res.arrayBuffer());
        if (b64(await crypto.subtle.digest('SHA-256', ct as Uint8Array<ArrayBuffer>)) !== ref.sha256) throw new Error('attachment hash mismatch');
        if (keep) filePut(name, ct).catch(() => {});
      }
      return decryptFile(ref, ct);
    })();
    cache.set(name, p);
    p.catch(() => cache.delete(name));
  }
  return p;
}

/** Checks and decrypts the ciphertext of a file. */
export async function decryptFile(ref: FileRef, ct: Uint8Array<ArrayBuffer>): Promise<Blob> {
  if (b64(await crypto.subtle.digest('SHA-256', ct)) !== ref.sha256) throw new Error('attachment hash mismatch');
  const key = await crypto.subtle.importKey('raw', unb64(ref.key), 'AES-GCM', false, ['decrypt']);
  const base = unb64(ref.nonce);
  const step = ref.chunk + TAG;
  const chunks = Math.max(1, Math.ceil(ct.length / step));
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < chunks; i++) {
    const c = ct.subarray(i * step, (i + 1) * step);
    parts.push(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonceFor(base, i), additionalData: aad(i === chunks - 1) }, key, c)));
  }
  return new Blob(parts, { type: safeMime(ref.mime) });
}

/** Removes this device's copy of a file that was kept under a name of its own (see downloadAndDecrypt). */
export async function forgetFile(id: string, keep: string): Promise<void> {
  cache.delete(`${keep}:${id}`);
  await fileDelete(`${keep}:${id}`);
}

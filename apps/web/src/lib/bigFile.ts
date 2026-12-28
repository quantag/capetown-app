// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, unb64, uuid } from './bytes';
import { secureGet, secureSet } from './storage';
import type { FileRef } from './engine';

/**
 * Files too large for our own server go through a Share-IT server in parts of
 * 16 MB. Every part is sealed on this device first, so Share-IT holds only ciphertext under neutral names; the key, the
 * name of the file and the ids of the parts travel inside the encrypted message. Where Share-IT stands comes from our
 * server's /config, never from a message: a sender must not be able to make other people's devices call an address.
 *
 * Sealing: AES-256-GCM in chunks of 1 MB under a fresh key; the nonce is 8 random bytes and the chunk's number in the
 * whole file, and the last chunk is marked, so parts that are swapped, missing or cut do not open.
 */
export interface BigInfo { ids: string[]; until: number }
/** `url`: where the paths of Share-IT's API begin (/upload, /status, /files/...). */
export interface BigConfig { url: string; over: number; max: number }

const CHUNK = 1024 * 1024, TAG = 16, PER_PART = 16;
export const PART = CHUNK * PER_PART;
export const BIG_DAYS = 7;
/** Nothing larger is taken from a message, whatever the server allows. */
const HARD_MAX = 4 * 1024 ** 3;
const DAY = 86_400_000;
const PART_ID = /^[A-Za-z0-9]{6,16}$/;
export const BIG_GONE = 'No longer available. Large files can be downloaded for a few days only.';

const partsOf = (size: number) => Math.max(1, Math.ceil(size / PART));
const plainLen = (size: number, part: number) => Math.min(PART, size - part * PART);
const sealedLen = (plain: number) => plain + Math.ceil(plain / CHUNK) * TAG;

/** What a message says about a large file, checked; null when it is not right in every point. */
export function readBig(f: { size?: unknown; chunk?: unknown; big?: unknown }): BigInfo | null {
  const b = f.big as BigInfo | undefined, size = f.size as number;
  if (!b || typeof b !== 'object' || !Number.isSafeInteger(size) || size <= 0 || size > HARD_MAX || f.chunk !== CHUNK) return null;
  if (!Array.isArray(b.ids) || b.ids.length !== partsOf(size) || !b.ids.every((x) => typeof x === 'string' && PART_ID.test(x))) return null;
  if (typeof b.until !== 'number' || !Number.isFinite(b.until) || b.until <= 0 || b.until > Date.now() + 40 * DAY) return null;
  return { ids: [...b.ids], until: b.until };
}

/** A name without signs that turn the text round or are not to be seen, so that "exe.jpg" is what it says. */
export const cleanName = (n: string) => n.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff/\\]/g, '').trim().slice(0, 200) || 'file';

/** The server's answer in /config, or null when this server does not use Share-IT. */
export function bigConfig(c: { bigFiles?: BigConfig } | undefined): BigConfig | null {
  const b = c?.bigFiles;
  if (!b || typeof b.url !== 'string' || !/^(https:\/\/[a-z0-9.-]+(:\d+)?|http:\/\/localhost:\d+)(\/[a-z0-9-]+)*$/.test(b.url)) return null;
  return b.over > 0 && b.max > b.over ? { url: b.url, over: b.over, max: Math.min(b.max, HARD_MAX) } : null;
}

export const fmtBytes = (n: number) => (n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`);
export const fmtDay = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

const nonce = (base: Uint8Array, i: number) => { const n = new Uint8Array(12); n.set(base, 0); new DataView(n.buffer).setUint32(8, i); return n; };
const aad = (last: boolean) => new Uint8Array([last ? 1 : 0]);
const plainFetch: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' };
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((ok, no) => {
  signal.throwIfAborted();
  const stop = () => { clearTimeout(t); no(signal.reason); };
  const t = setTimeout(() => { signal.removeEventListener('abort', stop); ok(); }, ms);
  signal.addEventListener('abort', stop, { once: true });
});
const reach = (url: string, init: RequestInit) => fetch(url, { ...plainFetch, ...init }).catch((e) => { throw init.signal?.aborted ? init.signal.reason : e instanceof TypeError ? new Error('Share-IT could not be reached.') : e; });
/** An answer that will not change by asking again. */
class Final extends Error {}
/** Five tries, with longer and longer waits: a phone changes networks in the middle of a large file. */
async function again<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    signal.throwIfAborted();
    try { return await work(); } catch (e) {
      if (signal.aborted || e instanceof Final || n >= 4) throw e;
      await wait(1000 * 3 ** n, signal);
    }
  }
}

// ---------- what this device has uploaded: the tokens that delete it. They never leave this device. ----------

interface Kept { at: number; until: number; parts: [string, string][]; sent?: boolean; drop?: boolean }
let queue: Promise<unknown> = Promise.resolve();
function withKept<T>(work: (k: Record<string, Kept>) => T | Promise<T>): Promise<T> {
  const p = queue.then(async () => {
    const k = (await secureGet<Record<string, Kept>>('bigUploads')) ?? {};
    const out = await work(k);
    await secureSet('bigUploads', k);
    return out;
  });
  queue = p.catch(() => {});
  return p;
}
/** From here on the file may be in the chat, so it is not cleared away as an upload that nobody sent. */
export const markSent = (fileId: string, sent: boolean) => withKept((k) => { if (k[fileId]) k[fileId].sent = sent; });

/** Deletes a file of mine from Share-IT. False: this device did not upload it as a large file. What fails is tried again later. */
export async function dropBig(cfg: BigConfig | null, fileId: string): Promise<boolean> {
  const known = await withKept((k) => { if (!Object.hasOwn(k, fileId)) return false; k[fileId].drop = true; return true; });
  if (known) await sweepBig(cfg);
  return known;
}
/** Deletes what is to go, and uploads that broke off a day ago or more. Runs whenever the connection comes back. */
export async function sweepBig(cfg: BigConfig | null): Promise<void> {
  const now = Date.now();
  const list = await withKept((k) => {
    for (const [id, x] of Object.entries(k)) if (x.until < now) delete k[id]; else if (!x.sent && x.at < now - DAY) x.drop = true;
    return Object.entries(k).filter(([, x]) => x.drop).map(([id, x]) => ({ id, parts: x.parts }));
  });
  if (!cfg) return;
  for (const { id, parts } of list) {
    const gone = new Set<string>();
    for (const [part, token] of parts) {
      const res = await reach(`${cfg.url}/files/${encodeURIComponent(part)}?token=${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => null);
      if (res && (res.ok || res.status === 404)) gone.add(part);
    }
    await withKept((k) => { const x = k[id]; if (!x) return; x.parts = x.parts.filter(([p]) => !gone.has(p)); if (!x.parts.length) delete k[id]; });
  }
}

// ---------- sending ----------

/** An upload that can go on where it stopped. */
export interface BigUpload {
  file: File; fileId: string; raw: Uint8Array<ArrayBuffer>; base: Uint8Array<ArrayBuffer>; ids: string[]; until: number; ttl: number;
  /** The part that is on its way, already sealed. It is sent again as it is: sealing it anew could use a nonce twice for different bytes, if the file has changed meanwhile. */
  part?: { n: number; data: Uint8Array<ArrayBuffer>; hash: string };
}
/** `ttl`: seconds the file is needed at most (disappearing messages). */
export function newBigUpload(file: File, ttl?: number): BigUpload {
  return { file, fileId: uuid(), raw: crypto.getRandomValues(new Uint8Array(32)), base: crypto.getRandomValues(new Uint8Array(8)), ids: [], until: 0, ttl: Math.min(BIG_DAYS * 86_400, ttl ?? Infinity) };
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** One part as a form, the way Share-IT takes it. XMLHttpRequest, because fetch tells nothing about how far an upload is. */
function putPart(cfg: BigConfig, u: BigUpload, data: Uint8Array<ArrayBuffer>, signal: AbortSignal, onBytes: (n: number) => void): Promise<{ id: string; token: string; hash: string }> {
  return new Promise((ok, no) => {
    const form = new FormData();
    form.append('expiration_days', String(u.ttl / 86_400));
    form.append('is_encrypted', 'true');
    form.append('file', new Blob([data], { type: 'application/octet-stream' }), 'capetown.bin');
    const x = new XMLHttpRequest();
    let idle: ReturnType<typeof setTimeout>;
    const alive = () => { clearTimeout(idle); idle = setTimeout(() => x.abort(), 120_000); };
    const stop = () => x.abort();
    const end = () => { clearTimeout(idle); signal.removeEventListener('abort', stop); };
    signal.addEventListener('abort', stop, { once: true });
    x.upload.onprogress = (e) => { alive(); onBytes(Math.min(e.loaded, data.length)); };
    x.onerror = () => { end(); no(new Error('Share-IT could not be reached.')); };
    x.onabort = () => { end(); no(signal.aborted ? signal.reason : new Error('The connection to Share-IT stood still.')); };
    x.onload = () => {
      end();
      if (x.status === 400 || x.status === 413 || x.status === 507) return no(new Final('Share-IT did not take the file: it may have no room left right now.'));
      const r = x.response;
      if (x.status !== 201 || !r || !PART_ID.test(String(r.id)) || typeof r.secret_token !== 'string') return no(new Error(`Share-IT answered with an error (${x.status}).`));
      ok({ id: r.id, token: r.secret_token, hash: String(r.sha256_checksum ?? '') });
    };
    x.open('POST', `${cfg.url}/upload`);
    x.responseType = 'json';
    alive();
    x.send(form);
  });
}

/** Seals and uploads what is still missing. Called again after an error, it goes on with the part that failed. */
export async function uploadBig(cfg: BigConfig, u: BigUpload, signal: AbortSignal, onProgress: (p: number) => void): Promise<FileRef> {
  const { file } = u, count = partsOf(file.size), chunks = Math.ceil(file.size / CHUNK);
  const key = await crypto.subtle.importKey('raw', u.raw, 'AES-GCM', false, ['encrypt']);
  if (!u.ids.length) {
    const s = await again(signal, async () => { const r = await reach(`${cfg.url}/status`, { signal }); if (!r.ok) throw new Error(`Share-IT answered with an error (${r.status}).`); return r.json(); });
    if (typeof s.free_bytes === 'number' && s.free_bytes < file.size * 1.01) throw new Error('Share-IT has no room for this file right now.');
  }
  for (let n = u.ids.length; n < count; n++) {
    signal.throwIfAborted();
    if (u.part?.n !== n) {
      let plain: Uint8Array<ArrayBuffer>;
      try { plain = new Uint8Array(await file.slice(n * PART, (n + 1) * PART).arrayBuffer()); } catch { throw new Error('The file could not be read. Was it moved or changed?'); }
      if (plain.length !== plainLen(file.size, n)) throw new Error('The file has changed while it was being sent.');
      const data = new Uint8Array(sealedLen(plain.length));
      for (let i = 0; i * CHUNK < plain.length; i++) {
        const at = n * PER_PART + i;
        data.set(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(u.base, at), additionalData: aad(at === chunks - 1) }, key, plain.subarray(i * CHUNK, (i + 1) * CHUNK))), i * (CHUNK + TAG));
      }
      u.part = { n, data, hash: hex(await crypto.subtle.digest('SHA-256', data)) };
    }
    const { data, hash } = u.part;
    // The file can be downloaded until its first part goes.
    u.until ||= Date.now() + u.ttl * 1000;
    const got = await again(signal, async () => {
      const r = await putPart(cfg, u, data, signal, (b) => onProgress((n * PART + b) / Math.max(file.size, 1)));
      await withKept((k) => { (k[u.fileId] ??= { at: Date.now(), until: u.until, parts: [] }).parts.push([r.id, r.token]); });
      if (r.hash !== hash) throw new Error('A part of the file arrived damaged.');
      return r;
    });
    u.ids.push(got.id);
    u.part = undefined;
  }
  onProgress(1);
  // sha256 is of no use here: every chunk proves itself, its place and the end of the file.
  return { id: u.fileId, name: cleanName(file.name), mime: 'application/octet-stream', size: file.size, key: b64(u.raw), nonce: b64(u.base), chunk: CHUNK, sha256: 'parts', big: { ids: [...u.ids], until: u.until } };
}

// ---------- receiving ----------

/** Downloads part after part and hands the opened bytes on in order, so that no more than one part is in memory. */
export async function downloadBig(cfg: BigConfig, f: FileRef, signal: AbortSignal, write: (b: Uint8Array<ArrayBuffer>) => Promise<void>, onProgress: (p: number) => void): Promise<void> {
  const big = readBig(f);
  if (!big) throw new Error('This file could not be read.');
  if (big.until < Date.now()) throw new Error(BIG_GONE);
  const key = await crypto.subtle.importKey('raw', unb64(f.key), 'AES-GCM', false, ['decrypt']);
  const base = unb64(f.nonce), chunks = Math.ceil(f.size / CHUNK);
  if (base.length !== 8) throw new Error('This file could not be read.');
  for (let n = 0; n < big.ids.length; n++) {
    const plain = plainLen(f.size, n), want = sealedLen(plain);
    const opened = await again(signal, async () => {
      const quiet = new AbortController(), stop = () => quiet.abort(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
      let idle = setTimeout(() => quiet.abort(new Error('The connection to Share-IT stood still.')), 120_000);
      try {
        const res = await reach(`${cfg.url}/files/${encodeURIComponent(big.ids[n])}/download`, { signal: quiet.signal });
        if (res.status === 404 || res.status === 410) throw new Final(BIG_GONE);
        if (!res.ok || !res.body) throw new Error(`Share-IT answered with an error (${res.status}).`);
        const data = new Uint8Array(want), r = res.body.getReader();
        let have = 0;
        for (;;) {
          const { done, value } = await r.read();
          if (done) break;
          // Never more than the message promised, whatever the server sends.
          if (have + value.length > want) { r.cancel().catch(() => {}); throw new Final('This file is damaged.'); }
          data.set(value, have);
          have += value.length;
          clearTimeout(idle);
          idle = setTimeout(() => quiet.abort(new Error('The connection to Share-IT stood still.')), 120_000);
          onProgress((n * PART + Math.min(have, plain)) / f.size);
        }
        if (have !== want) throw new Error('The download broke off.');
        const out = new Uint8Array(plain);
        for (let i = 0; i * CHUNK < plain; i++) {
          const at = n * PER_PART + i;
          const b = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(base, at), additionalData: aad(at === chunks - 1) }, key, data.subarray(i * (CHUNK + TAG), (i + 1) * (CHUNK + TAG))).catch(() => { throw new Final('This file is damaged.'); });
          out.set(new Uint8Array(b), i * CHUNK);
        }
        return out;
      } finally { clearTimeout(idle); signal.removeEventListener('abort', stop); }
    });
    await write(opened);
  }
  onProgress(1);
}

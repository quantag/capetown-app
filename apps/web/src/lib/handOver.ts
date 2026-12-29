// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64, dec, enc, unb64 } from './bytes';
// Types only: the tools themselves are fetched when a work is really on its way in (nothing of a tool is in the
// first download).
import type { Sheet } from './sheet/sheet';
import type { Song } from './synth/song';
import type { CodeFile } from './code/store';
import type { Paper } from './paper/model';
import type { Deck } from './slides/model';
import type { BoomMap } from './boomedit/model';
import { inApp } from './site';

/**
 * A table, a document, a presentation, a tape, a map of BoomEditor or a file of the code editor made on the public pages, on its way into the messenger: https://gatecape.app/apps/tools/
 * #keep=<tool>.<the work, packed>. The two are different sites and share no storage, so the link carries it, as
 * lib/record.ts does for a game's result. What follows the # stays in the browser: no server gets it.
 *
 * Anybody can write such a link, with anything in it. So everything read here is checked piece by piece like a file
 * from a stranger, and it only ever makes an offer (ui/KeepWork.tsx): nothing is kept before the person agrees.
 */
export type Work = { tool: 'sheet'; doc: Sheet } | { tool: 'synth'; doc: Song } | { tool: 'docs'; doc: Paper } | { tool: 'code'; doc: CodeFile } | { tool: 'slides'; doc: Deck } | { tool: 'boomedit'; doc: BoomMap };
const HASH = '#keep=';
/** Browsers take addresses of about two million signs, and what waits for the sign-in must fit into localStorage. */
const LINK_MAX = 1_000_000, OPEN_MAX = 5_000_000;

async function through(data: Uint8Array<ArrayBuffer>, by: GenericTransformStream, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(by).getReader() as ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>, parts: Uint8Array<ArrayBuffer>[] = [];
  // Counted while it comes: a few signs can be packed so that they open into gigabytes.
  for (let n = 0; ;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > max) { void reader.cancel(); throw new Error('too large'); } parts.push(value); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** The link that takes the work along, or null when it is too large for one. */
export async function workLink(w: Work): Promise<string | null> {
  const plain = enc.encode(JSON.stringify(w.doc));
  if (plain.length > OPEN_MAX) return null;
  const packed = b64(await through(plain, new CompressionStream('deflate-raw'), Infinity)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return packed.length > LINK_MAX ? null : `${inApp('tools/')}${HASH}${w.tool}.${packed}`;
}

export async function readWork(text: string): Promise<Work | null> {
  const m = text.length <= LINK_MAX + 10 ? /^(sheet|synth|docs|code|slides|boomedit)\.([\w-]+)$/.exec(text) : null;
  if (!m) return null;
  try {
    // A new id: what is in the link never takes the place of something that is kept here already.
    const x = { ...JSON.parse(dec.decode(await through(unb64(m[2].replace(/-/g, '+').replace(/_/g, '/')), new DecompressionStream('deflate-raw'), OPEN_MAX))), id: crypto.randomUUID(), at: Date.now() };
    if (m[1] === 'sheet') { const doc = (await import('./sheet/sheet')).sheetFrom(x); return doc && { tool: 'sheet', doc }; }
    // The code editor's part is downloaded only for a link that carries a file of it.
    if (m[1] === 'code') { const doc = (await import('./code/store')).fileFrom(x); return doc && { tool: 'code', doc }; }
    // The checks of a document are fetched when one comes: the first download of the app does without them.
    if (m[1] === 'boomedit') { const doc = (await import('./boomedit/model')).mapFrom(x); return doc && { tool: 'boomedit', doc }; }
    if (m[1] === 'docs') { const doc = (await import('./paper/model')).paperFrom(x); return doc && { tool: 'docs', doc }; }
    if (m[1] === 'slides') { const doc = (await import('./slides/model')).deckFrom(x); return doc && { tool: 'slides', doc }; }
    const doc = (await import('./synth/song')).songFrom(x); return doc && { tool: 'synth', doc };
  } catch { return null; }
}

// It waits here while the person signs in, which can take a while; a day later it is dropped.
const KEY = 'capetown.keep', DAY = 86_400_000;
const waiting = new Set<() => void>();
function capture() {
  if (!location.hash.startsWith(HASH)) return;
  const text = location.hash.slice(HASH.length);
  history.replaceState(history.state, '', location.pathname + location.search);
  try { localStorage.setItem(KEY, JSON.stringify({ w: text, at: Date.now() })); } catch { return; }
  waiting.forEach((l) => l());
}
/** Called at start-up. */
export function captureWork() { capture(); window.addEventListener('hashchange', capture); }
export const hasWork = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
export async function heldWork(): Promise<Work | null> {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { w: string; at: number } | null;
    if (!k) return null;
    const w = Date.now() - k.at < DAY ? await readWork(String(k.w)) : null;
    if (!w) dropWork();
    return w;
  } catch { return null; }
}
export function dropWork() { try { localStorage.removeItem(KEY); } catch { /* nothing is kept then */ } }
/** The table, document or file that was just kept: its tool opens with it. (The synthesizer always opens with its last tape.) */
let kept: string | undefined;
export const noteKept = (id: string) => { kept = id; };
export const takeKept = () => { const id = kept; kept = undefined; return id; };
export function onWork(l: () => void): () => void { waiting.add(l); return () => { waiting.delete(l); }; }

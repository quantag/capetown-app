// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from '../apiUrl';
import { pack, type Place } from './people';

/**
 * Where somebody walks who is in no room of the village: a visitor of the information site, or (`shadow`) somebody
 * in an account who hid from the others. The server passes it on to administrators and keeps it for some seconds
 * (apps/server/src/city.ts). It goes there without the session: with an id made here for this visit, six bytes of a
 * place and the kind, and nothing else. Nothing is told while the page is hidden or the village waits (`where` is
 * null then), and nothing at all to a server that does not know this.
 */
export const GHOST_MS = 2000, GHOST_STILL_MS = 10_000;
const plain = { credentials: 'omit', referrerPolicy: 'strict-origin' } as const;
/** What is sent: the id, the place, and ".s" for a shadow. */
export const ghostLine = (id: string, p: Place, shadow: boolean) => `${id}.${btoa(String.fromCharCode(...pack({ ...p, ride: 0 })))}${shadow ? '.s' : ''}`;

const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/\+/g, '-').replace(/\//g, '_');
/** A visitor's own number as long as the page is open, so that they are counted once whether they walk alone or meet the others. */
let visit = '';
export const visitId = () => (visit ||= newId());

export function walkAsGhost(where: () => Place | null, shadow: boolean): () => void {
  const id = shadow ? newId() : visitId();
  let gone = false, last = '', lastAt = 0, timer: ReturnType<typeof setInterval> | undefined;
  const tell = () => {
    const p = document.hidden ? null : where(); if (!p) return;
    const line = ghostLine(id, p, shadow), now = Date.now();
    if (line === last && now - lastAt < GHOST_STILL_MS) return;
    last = line; lastAt = now;
    // As plain text and without waiting for leave (no-cors): the answer says nothing, and this page cannot read it.
    void fetch(`${API_URL}/city/ghost`, { ...plain, method: 'POST', mode: 'no-cors', body: line }).catch(() => {});
  };
  void fetch(`${API_URL}/city/open`, plain).then((r) => (r.ok ? r.json() : null)).then((a) => {
    if (gone || a?.ghosts !== true) return;
    tell(); timer = setInterval(tell, GHOST_MS);
  }).catch(() => { /* nobody is told then */ });
  return () => { gone = true; clearInterval(timer); };
}

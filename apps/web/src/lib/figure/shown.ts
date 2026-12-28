// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { API_URL } from '../apiUrl';
import { api } from '../api';
import { lookOf, wordOf, type Look } from './look';

/**
 * What a public profile shows of its owner in the village: the figure they made and their photo. Asked from the
 * server by the @username with no account's word, as the profile's page is (apps/server/src/profiles.ts): only a
 * listed public profile has it. Somebody with no name over their head has neither, whatever they chose.
 */
export interface ShownLook { look?: Look; photo?: HTMLImageElement }

const pictureOf = (src: string) => new Promise<HTMLImageElement | undefined>((done) => {
  // A picture kept by us comes inside the answer; one that the sign-in service gave is fetched from there, and only
  // from there. It must be allowed into a 3D picture, or it is left out.
  if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(src) && !/^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//.test(src)) return done(undefined);
  const img = new Image(); img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
  img.onload = () => done(img.naturalWidth > 0 ? img : undefined); img.onerror = () => done(undefined);
  img.src = src;
});

const known = new Map<string, Promise<ShownLook | null>>();
let line: Promise<unknown> = Promise.resolve();
/** `name` with or without its @. One question per name while the page is open, and never many at once. */
export function shownLook(name: string, again = false): Promise<ShownLook | null> {
  const username = name.replace(/^@/, '').toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,31}$/.test(username)) return Promise.resolve(null);
  const had = known.get(username);
  if (had && !again) return had;
  const asked = line.then(async (): Promise<ShownLook | null> => {
    const r = await fetch(`${API_URL}/looks/${username}`, { credentials: 'omit' }).catch(() => null);
    const b = r?.ok ? await r.json().catch(() => null) : null;
    if (!b) return null;
    return { look: lookOf(typeof b.figure === 'string' ? b.figure : '') ?? undefined, photo: typeof b.picture === 'string' && b.picture ? await pictureOf(b.picture) : undefined };
  });
  line = asked.then(() => new Promise((r) => setTimeout(r, 250)), () => {});
  known.set(username, asked);
  return asked;
}

/** Puts my figure on my public page. `shown`: others see it; false with a profile that is private or not listed. */
export const publishLook = (look: Look) => api<{ shown: boolean }>('POST', '/me/figure', { figure: wordOf(look) }).then((a) => a.shown, () => false);

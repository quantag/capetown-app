// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { b64 } from '../bytes';
import { sendStream } from '../tester/http';
import { openLine, type LineKind } from '../tester/line';

/**
 * The pictures of a letter that lie at other sites, fetched only when the person asks for them, for one letter.
 *
 * The letter's frame still loads nothing. This window fetches the pictures by the line the Tester uses, as a kind of
 * its own (apps/server/src/tester.ts, PICTURES), and puts them into the letter as data. So the sender learns that the
 * letter was opened, because the address of a picture is often made for one reader, but not from where: the request
 * comes from GateCape's server, with no cookie and no word of the person, the browser or the page. The encryption runs
 * from this device to the picture's site, so GateCape's server sees the name of that site and not which picture.
 *
 * What comes back is a stranger's: only bytes that begin as one of five kinds of picture are taken, whatever the site
 * calls them, and never SVG, which is a page of its own.
 */
const LINE: LineKind = {
  path: '/picture-line',
  why: {
    admins: 'On this GateCape server pictures of letters are open only to its administrators.',
    busy: 'Too many pictures in a short time. Please wait a minute.',
    day: 'This account has loaded as many pictures as GateCape passes on in a day.',
    places: 'This account has asked as many different sites for pictures today as GateCape passes on in a day.',
    crowded: 'Too many requests go to this site through GateCape right now. Please try again in a minute.',
    address: 'The site of a picture has no proper address.',
    port: 'Pictures are fetched only from https addresses with the usual port.',
    name: 'The site of a picture does not exist.',
    private: 'GateCape does not connect to the address of a picture.',
    own: 'GateCape does not connect to the address of a picture.',
    unreachable: 'The site of a picture does not answer.',
    quiet: 'The site of a picture sent nothing for half a minute.',
    long: 'A picture took longer than a minute.',
    large: 'A picture is larger than GateCape passes on.',
    off: 'This GateCape server loads no pictures of letters.',
  },
};
const MANY = 80, ONE_MAX = 4 * 1024 * 1024, ALL_MAX = 24 * 1024 * 1024, AT_ONCE = 3, STEPS = 3, WAIT_MS = 30_000;

/** The tests play the pictures' site on this machine, at a port of its own. Only a development build looks. */
const testing = (): boolean => { try { return import.meta.env.DEV && !!localStorage.getItem('mail-test-root'); } catch { return false; } };

/** The address as it is asked: always encrypted, also where the letter says http. Null for one that is not asked. */
export function pictureAddress(src: string, port = false): string | null {
  try {
    const u = new URL(src.startsWith('//') ? `https:${src}` : src);
    if (u.protocol === 'http:' && !u.port) u.protocol = 'https:';
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && !port) || u.href.length > 8000) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}

/** What kind of picture the bytes are, by how they begin. Null: none that is shown. */
export function pictureKind(b: Uint8Array): string | null {
  const at = (i: number, s: string) => b.length >= i + s.length && [...s].every((c, n) => b[i + n] === c.charCodeAt(0));
  if (at(0, '\x89PNG\r\n\x1a\n')) return 'image/png';
  if (at(0, '\xff\xd8\xff')) return 'image/jpeg';
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(0, 'BM') && b.length > 26) return 'image/bmp';
  return null;
}

async function one(address: string, stop: AbortSignal): Promise<{ data: string; size: number } | null> {
  let url: string | null = address;
  for (let step = 0; url && step <= STEPS; step++) {
    const got = await sendStream({ method: 'GET', url, headers: [['User-Agent', 'Mozilla/5.0 (compatible; GateCape-Mail/1)'], ['Accept', 'image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1']], body: '' }, (t) => openLine(t, stop, LINE));
    const parts: Uint8Array[] = []; let n = 0;
    // Read to its end also where it is of no use: that closes the line.
    for await (const p of got.body) { if (got.status !== 200) break; parts.push(p); if ((n += p.length) > ONE_MAX) return null; }
    if ([301, 302, 303, 307, 308].includes(got.status)) {
      const to = got.headers.find(([k]) => k === 'location')?.[1];
      try { url = to ? pictureAddress(new URL(to, url).href, testing()) : null; } catch { url = null; }
      continue;
    }
    if (got.status !== 200) return null;
    const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    const type = pictureKind(all);
    return type ? { data: `data:${type};base64,${b64(all)}`, size: n } : null;
  }
  return null;
}

export interface Pictures { /** By the address as the letter has it. */ got: Map<string, string>; /** The words for why some are missing, where the line has some (too many in a short time). */ why?: string }
/** Fetches pictures, a few at a time. Those that do not come are left out. */
export async function fetchPictures(srcs: string[], stop: AbortSignal): Promise<Pictures> {
  const got = new Map<string, string>(), left = [...new Set(srcs)].slice(0, MANY);
  let room = ALL_MAX, why: string | undefined;
  const work = async () => {
    for (let s = left.shift(); s !== undefined && !stop.aborted && room > 0; s = left.shift()) {
      const url = pictureAddress(s, testing());
      if (!url) continue;
      const late = new AbortController(), end = () => late.abort(), t = setTimeout(end, WAIT_MS);
      stop.addEventListener('abort', end);
      try {
        const p = await one(url, late.signal);
        if (p && (room -= p.size) >= 0) got.set(s, p.data);
      } catch (e) { if (!late.signal.aborted) why ??= (e as Error).message; }
      finally { clearTimeout(t); stop.removeEventListener('abort', end); }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { got, ...(why ? { why } : {}) };
}

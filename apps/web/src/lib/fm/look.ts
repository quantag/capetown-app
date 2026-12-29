// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Entry } from './place';

/** How the panels of FM show a folder: names in columns or one line each with size and date, and in which order. The same on all devices (../tools/kept.ts). */
export type SortBy = 'name' | 'type' | 'size' | 'time';
export interface Look { view: 'brief' | 'full'; by: SortBy; down: boolean }
const KEY = 'capetown.fm', USUAL: Look = { view: 'brief', by: 'name', down: false };
export function readLook(): Look {
  let v: string | null = null;
  try { v = localStorage.getItem(KEY); } catch { /* no store: the usual look */ }
  const m = /^(brief|full)\.(name|type|size|time)\.(up|down)$/.exec(v ?? '');
  return m ? { view: m[1] as Look['view'], by: m[2] as SortBy, down: m[3] === 'down' } : USUAL;
}
export function keepLook(l: Look): void { try { localStorage.setItem(KEY, `${l.view}.${l.by}.${l.down ? 'down' : 'up'}`); } catch { /* as above */ } }

/** The ending of a name, in small letters, without the dot. */
export const endOf = (name: string): string => { const d = name.lastIndexOf('.'); return d > 0 ? name.slice(d + 1).toLowerCase() : ''; };
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** Folders first and by name, whatever the files go by; equal files by name. */
export function sorted(list: Entry[], l: Pick<Look, 'by' | 'down'>): Entry[] {
  const turn = l.down ? -1 : 1;
  const by = (a: Entry, b: Entry): number => l.by === 'size' ? a.size - b.size : l.by === 'time' ? a.time - b.time : l.by === 'type' ? byName.compare(endOf(a.name), endOf(b.name)) : byName.compare(a.name, b.name);
  return [...list].sort((a, b) => Number(b.folder) - Number(a.folder) || (a.folder ? (l.by === 'name' ? turn : 1) * byName.compare(a.name, b.name) : turn * by(a, b) || byName.compare(a.name, b.name)));
}

/** What a file is, by its name, for the colour of its line. */
const KINDS: [string, RegExp][] = [
  ['pic', /^(png|jpe?g|gif|webp|avif|bmp|svg|heic|heif|tiff?|ico|psd)$/], ['media', /^(mp[34]|m4[av]|mov|mkv|webm|avi|wav|ogg|oga|opus|flac|aac)$/],
  ['pack', /^(zip|7z|rar|gz|tgz|tar|bz2|xz|zst|iso|jar)$/], ['prog', /^(exe|msi|cmd|bat|com|ps1|sh|app|apk|deb|rpm|dmg)$/],
];
export const kindOf = (e: Entry): string => (e.folder ? 'dir' : KINDS.find(([, r]) => r.test(endOf(e.name)))?.[0] ?? '');

/** The first name after `from` that begins with what was typed, else one that holds it. */
export function findName(list: Entry[], typed: string, from = 0): Entry | undefined {
  const t = typed.toLowerCase();
  if (!t) return undefined;
  const round = [...list.slice(from), ...list.slice(0, from)];
  return round.find((e) => e.name.toLowerCase().startsWith(t)) ?? round.find((e) => e.name.toLowerCase().includes(t));
}

/** Bytes as a table of hexadecimal numbers with their signs beside it, sixteen in a line. */
export function hexOf(b: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += 16) {
    const row = [...b.subarray(i, i + 16)], hex = row.map((x) => x.toString(16).padStart(2, '0'));
    out.push(`${i.toString(16).padStart(8, '0')}  ${hex.slice(0, 8).join(' ').padEnd(23)}  ${hex.slice(8).join(' ').padEnd(23)}  ${row.map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('')}`);
  }
  return out.join('\n');
}

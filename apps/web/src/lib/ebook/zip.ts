// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { unzipSync } from 'fflate';
import { NotABook, UNPACKED_MAX } from './types';

/** The names in a packed file, with the size each one says it has. Nothing is unpacked. */
export function names(bytes: Uint8Array): { name: string; size: number }[] {
  const out: { name: string; size: number }[] = [];
  try { unzipSync(bytes, { filter: (f) => { out.push({ name: f.name, size: f.originalSize }); return false; } }); } catch { throw new NotABook('This file is damaged: it cannot be unpacked.'); }
  return out;
}
/**
 * The files of a packed book that are wanted. Each is no larger than it says, and all together stay within a limit:
 * a few kilobytes can be packed so that they open into gigabytes.
 */
export function unpack(bytes: Uint8Array, wanted: (name: string) => boolean = () => true): Map<string, Uint8Array> {
  let total = 0, out: Record<string, Uint8Array>;
  try {
    out = unzipSync(bytes, { filter: (f) => { if (f.name.endsWith('/') || !wanted(f.name)) return false; total += f.originalSize; if (total > UNPACKED_MAX) throw new NotABook('This book is too large when unpacked.'); return true; } });
  } catch (e) { throw e instanceof NotABook ? e : new NotABook('This file is damaged: it cannot be unpacked.'); }
  return new Map(Object.entries(out));
}
/** A path inside a packed book that `href` names, seen from the file `base`. Null: it leads out of the book. */
export function resolve(base: string, href: string): { path: string; frag: string } | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return null;
  const hash = href.indexOf('#'), frag = hash >= 0 ? safe(href.slice(hash + 1)) : '';
  const rel = safe((hash >= 0 ? href.slice(0, hash) : href).split('?')[0]);
  if (!rel) return { path: base, frag };
  const parts = rel.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const p of rel.split('/')) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); }
  return { path: parts.join('/'), frag };
}
const safe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

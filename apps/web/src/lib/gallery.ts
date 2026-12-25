// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { FileRef } from './engine';
import { VIDEO_MAX_BYTES } from './video';

/** The photos and videos on a profile: what a list of them looks like, and the checks on one that came from elsewhere. */
export interface GalleryPhoto {
  id: string;
  at: number;
  file: FileRef;
  /** The small square for the grid, a file of its own, so that opening a profile loads little. */
  thumb: FileRef;
  caption?: string;
  /** A video: how many seconds. */
  dur?: number;
}
export const isVideoItem = (p: GalleryPhoto): boolean => p.file.mime.startsWith('video/');

/**
 * Private is for the owner alone for now (the person's decision of 2026-12-24; version 1.125 showed it to
 * contacts). With `true` it would go to the contacts again, by the rules in engine.ts, shareGallery.
 */
export const PRIVATE_FOR_CONTACTS: boolean = false;

export const GALLERY_MAX = 200;
export const GALLERY_BATCH = 10;
export const CAPTION_MAX = 500;
/** Local copies are kept under this name (lib/attachments.ts). */
export const GALLERY_CACHE = 'gallery';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VIDEO = /^video\/(mp4|quicktime|webm)$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

function validRef(f: unknown, mime: string | RegExp, max: number): f is FileRef {
  const r = f as FileRef | null;
  return !!r && typeof r === 'object' && typeof r.id === 'string' && ID.test(r.id) && (typeof mime === 'string' ? r.mime === mime : typeof r.mime === 'string' && mime.test(r.mime)) && typeof r.name === 'string'
    && Number.isInteger(r.size) && r.size > 0 && r.size <= max && r.chunk === 64 * 1024
    && [r.key, r.nonce, r.sha256].every((x) => typeof x === 'string' && x.length <= 64 && B64.test(x));
}
/** The encrypted list itself. */
export const validGalleryRef = (f: unknown): f is FileRef => validRef(f, 'application/json', 1024 * 1024);

export const cleanCaption = (t: unknown): string | undefined => (typeof t === 'string' ? t.trim().slice(0, CAPTION_MAX) || undefined : undefined);

const ref = (f: FileRef): FileRef => ({ id: f.id, name: f.name.slice(0, 40), mime: f.mime, size: f.size, key: f.key, nonce: f.nonce, chunk: f.chunk, sha256: f.sha256 });

/** Only well-formed photos, each once, newest first, never more than a profile holds. */
export function cleanGallery(list: unknown): GalleryPhoto[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>(), out: GalleryPhoto[] = [];
  for (const p of list.slice(0, GALLERY_MAX * 2) as GalleryPhoto[]) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID.test(p.id) || seen.has(p.id)) continue;
    if (typeof p.at !== 'number' || !(Math.abs(p.at) <= 8.64e15) || !(validRef(p.file, 'image/jpeg', 8 * 1024 * 1024) || validRef(p.file, VIDEO, VIDEO_MAX_BYTES)) || !validRef(p.thumb, 'image/jpeg', 512 * 1024)) continue;
    seen.add(p.id);
    const caption = cleanCaption(p.caption);
    const dur = typeof p.dur === 'number' && p.dur > 0 && p.dur <= 61 ? p.dur : undefined;
    out.push({ id: p.id, at: p.at, file: ref(p.file), thumb: ref(p.thumb), ...(caption ? { caption } : {}), ...(dur ? { dur } : {}) });
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)).slice(0, GALLERY_MAX);
}

/** Two states of my own gallery joined: every photo of either, without the deleted ones. Captions of the first count. */
export function mergeGallery(first: GalleryPhoto[], second: GalleryPhoto[], gone: string[]): GalleryPhoto[] {
  const out = new Set(gone);
  return cleanGallery([...first, ...second].filter((p) => !out.has(p.id)));
}

export const sameGallery = (a: GalleryPhoto[], b: GalleryPhoto[]): boolean =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && (p.caption ?? '') === (b[i].caption ?? ''));

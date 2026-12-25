// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Photos and videos sent together carry the same random `album` id inside their encrypted messages and are shown as
 * one picture grid. Each stays a message of its own, so an older app simply shows them one under another.
 */
import type { Message } from './engine';
import { uuid } from './bytes';

export const ALBUM_MAX = 10;
/** Photos of one album are sent within seconds; one that claims to belong to a much older album stands alone. */
const ALBUM_SPAN = 60 * 60_000;

export const validAlbum = (a: unknown): a is string => typeof a === 'string' && /^[\w-]{8,64}$/.test(a);
export const isMedia = (mime: string) => /^(image|video)\//.test(mime);

/** The album of each file about to be sent: photos and videos, ten to an album; one left alone gets none. */
export function albumsFor(files: { type: string }[]): (string | undefined)[] {
  const media = files.flatMap((f, i) => (isMedia(f.type) ? [i] : []));
  const out: (string | undefined)[] = files.map(() => undefined);
  for (let i = 0; i < media.length; i += ALBUM_MAX) {
    const part = media.slice(i, i + ALBUM_MAX);
    if (part.length > 1) { const id = uuid(); for (const n of part) out[n] = id; }
  }
  return out;
}

/** The rows of the chat: every message, with the photos of an album gathered at the place of its first one. */
export function chatRows(msgs: Message[]): { m: Message; album?: Message[] }[] {
  const rows: { m: Message; album?: Message[] }[] = [];
  const open = new Map<string, { m: Message; album?: Message[] }>();
  for (const m of msgs) {
    if (m.type !== 'file' || !m.album || !m.file || m.once || m.voice || m.round || !isMedia(m.file.mime)) { rows.push({ m }); continue; }
    const key = `${m.from}:${m.album}`, row = open.get(key);
    if (row && (row.album?.length ?? 1) < ALBUM_MAX && m.at - row.m.at < ALBUM_SPAN) { (row.album ??= [row.m]).push(m); continue; }
    const fresh = { m };
    open.set(key, fresh);
    rows.push(fresh);
  }
  return rows;
}

/** How many pictures stand in each row of the grid. */
const LAYOUT: Record<number, number[]> = { 2: [2], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 2, 3], 8: [2, 3, 3], 9: [3, 3, 3], 10: [2, 2, 3, 3] };
export const albumSpans = (n: number): number[] => (LAYOUT[n] ?? [n]).flatMap((k) => Array<number>(k).fill(k));

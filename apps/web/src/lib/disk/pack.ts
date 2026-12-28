// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api, ApiError } from '../api';
import { encryptAndUpload, sealFile } from '../attachments';
import { uuid } from '../bytes';
import { sealMeta, type Meta } from './crypto';
import type { Item } from './disk';
import type { DiskNow } from './files';

/**
 * Many files to the Disk at once (the server's POST /disk/pack), for Git: a repository is hundreds of small files.
 * Each is sealed on this device with a key of its own, exactly as one that is saved alone; only the way there is
 * shared. A large file goes up alone first and is named in the pack.
 */
export interface NewThing { /** The id of its row, made by who asks, so that what lies in a new folder can name it. */ id: string; name: string; parent: string | null; /** None: a folder. */ bytes?: Uint8Array; mime?: string }
export interface Step { add: NewThing[]; drop: Item[] }
/** Somebody else, or another device, changed what this step was about to replace. */
export class DiskMoved extends Error { constructor() { super('This was changed on another of your devices meanwhile. Nothing was written over; look again.'); } }
const BODY = 7 * 1024 * 1024, ALONE = 4 * 1024 * 1024, COUNT = 240;
const enc = new TextEncoder();

/**
 * Writes steps in their order, several in one request where they fit. One step is never divided: what it adds and
 * what it drops happen together or not at all. Gives the new things as the Disk has them now, by their row's id.
 */
export async function putAll(now: DiskNow, steps: Step[], onStep: (done: number, of: number) => void = () => {}, stop?: () => boolean): Promise<Map<string, Item>> {
  const made = new Map<string, Item>();
  let list: { id: string; meta: string; file?: string; size?: number }[] = [], drop: { id: string; v: number }[] = [], blobs: Uint8Array[] = [], size = 0, items: Item[] = [], done = 0;
  const send = async () => {
    if (!list.length && !drop.length) return;
    const head = enc.encode(JSON.stringify({ items: list, drop })), body = new Uint8Array(4 + head.length + size);
    new DataView(body.buffer).setUint32(0, head.length);
    body.set(head, 4);
    let at = 4 + head.length;
    for (const b of blobs) { body.set(b, at); at += b.length; }
    let r: { rows: { id: string; v: number; at: number }[] };
    for (let round = 0; ; round++) {
      try { r = await api('POST', '/disk/pack', body); break; } catch (e) {
        if (e instanceof ApiError && e.status === 409) throw new DiskMoved();
        // Too many in this minute: a large clone is allowed to take longer.
        if (e instanceof ApiError && e.status === 429 && round < 8 && !/daily/.test(e.message) && !stop?.()) { await new Promise((ok) => setTimeout(ok, 10_000)); continue; }
        throw e;
      }
    }
    const v = new Map(r.rows.map((x) => [x.id, x.v]));
    for (const i of items) made.set(i.id, { ...i, v: v.get(i.id) ?? 1 });
    list = []; drop = []; blobs = []; size = 0; items = [];
  };
  for (const s of steps) {
    if (stop?.()) throw new Error('Stopped.');
    const ready: { row: (typeof list)[number]; blob?: Uint8Array; item: Item }[] = [];
    for (const a of s.add) {
      const at = Date.now(), base = { id: a.id, name: a.name, parent: a.parent, time: at, v: 1 };
      if (!a.bytes) { const meta: Meta = { n: a.name, p: a.parent, t: at }; ready.push({ row: { id: a.id, meta: await sealMeta(now.open.key, a.id, meta) }, item: { ...base, folder: true, size: 0, mime: '', meta } }); continue; }
      const bytes = a.bytes as Uint8Array<ArrayBuffer>, alone = bytes.length > ALONE;
      let file: string, f: Omit<NonNullable<Meta['f']>, 'id'>, blob: Uint8Array | undefined;
      if (alone) { const r = await encryptAndUpload(new File([bytes], 'file'), undefined, undefined, 'disk', (id) => { void api('DELETE', `/attachments/${id}`).catch(() => {}); }); file = r.id; f = { key: r.key, nonce: r.nonce, chunk: r.chunk, sha256: r.sha256 }; } else { const { out, ...r } = await sealFile(bytes); file = uuid(); f = r; blob = out; }
      const meta: Meta = { n: a.name, p: a.parent, t: at, m: a.mime ?? '', s: bytes.length, f: { id: file, ...f } };
      ready.push({ row: { id: a.id, meta: await sealMeta(now.open.key, a.id, meta), file, ...(blob ? { size: blob.length } : {}) }, blob, item: { ...base, folder: false, size: bytes.length, mime: a.mime ?? '', file, meta } });
    }
    const more = ready.reduce((n, r) => n + (r.blob?.length ?? 0) + r.row.meta.length + 200, 0);
    if (list.length + ready.length > COUNT || drop.length + s.drop.length > COUNT || size + list.reduce((n, r) => n + r.meta.length + 200, 0) + more > BODY) await send();
    for (const r of ready) { list.push(r.row); items.push(r.item); if (r.blob) { blobs.push(r.blob); size += r.blob.length; } }
    for (const d of s.drop) drop.push({ id: d.id, v: d.v });
    onStep(++done, steps.length);
  }
  await send();
  return made;
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isLocked } from '../applock';
import { DISK, remoteOf, writeDisk } from '../code/disk';
import type { Asks } from '../code/server';
import type { Remote } from '../code/store';
import { diskNow, putFile } from '../disk/files';
import { VaultClosed } from '../vault/apps';
import type { Entry, Place } from './place';

/** A text in FM's editor. `at`: the place it belongs to, 'disk', 'here' (this computer) or a server's id. */
export interface Editing {
  name: string; at: string; dir: string; text: string; crlf: boolean; /** The place's own name, where it is not the Disk. */ title?: string;
  /** Where the text came from, on the Disk or a server; a new one has none until it is saved. */
  remote?: Remote;
  /** A new text for a server: where that server led when it was begun (user, address and port). */
  leads?: string;
  /** On this computer: the folder's place, the file, and what was read from it. */
  local?: { place: Place; entry?: Entry; was?: Uint8Array<ArrayBuffer> };
}
const deep = (path: string) => path.lastIndexOf('/') > 0;
const done = (r: Remote) => r.path.split('/').pop()!;
const alike = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Saves a text to where it came from, and only if nobody changed it there meanwhile ('changed'; `force` writes all the
 * same). It keeps in `file` what the next save has to know. `lost`: on the Disk its folder was gone, it is at the top.
 */
export async function saveText(file: Editing, data: Uint8Array<ArrayBuffer>, force: boolean, say: (t: string) => void, asks: Asks): Promise<{ lost: boolean; name: string } | 'changed'> {
  const from = file.remote;
  if (file.at === DISK) {
    // Nothing is waited for between the press and diskNow(): a lock in between must not lead to a question of the Vault.
    if (from) { const w = await writeDisk(from, data, force, say); if (w === 'changed') return w; file.remote = w.remote; return { lost: force && deep(from.path) && !deep(w.remote.path), name: done(w.remote) }; }
    // A new file: into the folder it was begun in, if that is still there. A file made there meanwhile keeps its name.
    const now = await diskNow(), dir = now.items.some((i) => i.folder && i.id === file.dir) ? file.dir : null;
    const put = await putFile(now, dir, file.name, new Blob([data], { type: 'text/plain' }));
    file.remote = await remoteOf(put.now, put.item, data);
    return { lost: !!file.dir && !dir, name: done(file.remote) };
  }
  if (file.local) {
    const l = file.local, blob = new Blob([data], { type: 'text/plain' }), now = await l.place.list(file.dir), there = now.find((e) => !e.folder && l.place.same(e.name, file.name));
    if (!force && l.was && !(there && alike((await l.place.open(there)).bytes, l.was))) return 'changed';
    if (!l.was && !force && there) return 'changed';
    await l.place.write(file.dir, file.name, blob, there);
    l.was = data;
    return { lost: false, name: file.name };
  }
  const server = await import('./server');
  if (isLocked()) throw new VaultClosed();
  if (from) { const w = await server.writeRemote(from, data, force, say, asks); if (w === 'changed') return w; file.remote = w.remote; }
  else file.remote = await server.newText(file.at, file.leads ?? '', file.title ?? file.at, file.dir, file.name, data, say, asks);
  return { lost: false, name: file.name };
}

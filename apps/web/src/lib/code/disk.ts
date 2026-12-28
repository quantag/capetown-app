// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { closeDisk, cleanName, diskNow, pathText, putFile, readFile, type DiskNow, type Item } from '../disk/files';
import { OPEN_BYTES, type Remote } from './store';

/**
 * Files on the person's Disk, for the code editor. How the Disk's key is asked for and held is in ../disk/files.ts,
 * the same for all apps. Only in the messenger, never on the public pages.
 *
 * To the editor a file of the Disk is a file of a place like a server's (Remote, with `server` 'disk'): it is kept on
 * the device while it is worked on and reaches the Disk only by a press of Save.
 */
export const DISK = 'disk';
export { closeDisk, type DiskNow, type Item };

const sha = async (b: Uint8Array<ArrayBuffer>): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
export const remoteOf = async (now: DiskNow, i: Item, bytes: Uint8Array<ArrayBuffer>): Promise<Remote> => ({ server: DISK, title: 'Disk', at: `disk:${now.open.kid}`, path: pathText(now.items, i.id), hash: await sha(bytes), item: i.id, file: i.file });

/** Fetches a text file of the Disk. */
export async function readDisk(now: DiskNow, i: Item): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> {
  if (i.folder) throw new Error('This is a folder.');
  if (i.size > OPEN_BYTES) throw new Error(`"${i.name}" is too large: files up to 4 MB can be opened.`);
  const { bytes } = await readFile(i);
  return { remote: await remoteOf(now, i, bytes), bytes };
}

/**
 * Writes a file back. 'changed': the file on the Disk is not the one that was opened any more (another device wrote
 * or deleted it); nothing was written. With `force` the text is written all the same: over the file that is there
 * now, or as a new file where it is gone (in its folder if that is still there, else at the top).
 */
export async function writeDisk(remote: Remote, data: Uint8Array<ArrayBuffer>, force: boolean, say: (text: string) => void = () => {}): Promise<{ remote: Remote; how: 'inplace' } | 'changed'> {
  say('Opening the Disk…');
  const now = await diskNow();
  if (remote.at !== `disk:${now.open.kid}`) throw new Error('This file was opened from another Disk than the one you have now. Nothing was written.');
  const cur = now.items.find((x) => x.id === remote.item && !x.folder);
  if (!force && (!cur || cur.file !== remote.file)) return 'changed';
  say('Saving…');
  const name = cur?.name ?? cleanName(remote.path.split('/').pop() ?? '') ?? 'file';
  // A file that is gone goes back into its folder, found by the names of the path, if it is still there.
  let parent = cur?.parent ?? null;
  if (!cur) { const names = remote.path.split('/').slice(1, -1); let at: string | null = null; for (const n of names) { const f = now.items.find((x) => x.folder && x.parent === at && x.name === n); if (!f) { at = null; break; } at = f.id; } parent = at; }
  const done = await putFile(now, parent, name, new Blob([data], { type: cur?.mime || 'text/plain' }), cur);
  return { remote: await remoteOf(done.now, done.item, data), how: 'inplace' };
}

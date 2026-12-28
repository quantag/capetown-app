// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { childrenOf, cleanName, download, listing, openDisk, pathOf, readItems, remove, upload, type Item, type Open } from '../disk/disk';
import { isLocked, onLock } from '../applock';
import { OPEN_BYTES, type Remote } from './store';

/**
 * Files on the person's Disk, for the code editor. Only in the messenger, never on the public pages.
 *
 * The Disk's key is where the Disk keeps it, in the Vault, and nowhere else: it is asked for there (the Vault asks
 * the person), held while the editor works with the Disk and dropped when the editor is closed or after ten minutes
 * with nothing asked, as the Disk's own window does. A file is fetched and opened on this device and sealed on this
 * device before it goes back; the server sees of it what it sees of any file on the Disk.
 *
 * To the editor a file of the Disk is a file of a place like a server's (Remote, with `server` 'disk'): it is kept on
 * the device while it is worked on and reaches the Disk only by a press of Save.
 *
 * The server cannot put new bytes under a row of the list, so Save writes the text as a new file with the same name
 * in the same folder and then takes the old one away. In between both are there; if taking away fails, both stay.
 */
export const DISK = 'disk';
const IDLE_MS = 10 * 60_000;
let held: { open: Open; timer: ReturnType<typeof setTimeout> } | null = null;
/** The editor is closed: the key is let go. */
export function closeDisk(): void { if (held) clearTimeout(held.timer); held = null; }
// The app locks: the key goes, as the Vault shuts. (Signing out closes the editor's window, which calls closeDisk.)
onLock(() => { if (isLocked()) closeDisk(); });

export interface DiskNow { open: Open; items: Item[]; fileMax: number }
/** The Disk as it is now. Asks the Vault for the key where it is not held. */
export async function diskNow(): Promise<DiskNow> {
  const l = await listing();
  if (!l.head) throw new Error('You have no Disk yet. Open Disk in Apps, Tools once to make it.');
  let open = held && held.open.kid === l.head.kid ? held.open : null;
  if (!open) {
    open = await openDisk(l.head);
    if (!open) throw new Error('The Vault of this device has no key for your Disk yet. Open Disk in Apps, Tools once; it says how to bring the key here.');
  }
  if (held) clearTimeout(held.timer);
  held = { open, timer: setTimeout(closeDisk, IDLE_MS) };
  return { open, items: (await readItems(open, l.items)).items, fileMax: l.fileMax };
}
export { childrenOf, pathOf, type Item };

const sha = async (b: Uint8Array<ArrayBuffer>): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
/** Where a file is, as text to show: the names of its folders and its own. */
export const pathText = (items: Item[], i: Item): string => `/${pathOf(items, i.id).map((x) => x.name).join('/')}`;
const remoteOf = async (now: DiskNow, i: Item, bytes: Uint8Array<ArrayBuffer>): Promise<Remote> => ({ server: DISK, title: 'Disk', at: `disk:${now.open.kid}`, path: pathText(now.items, i), hash: await sha(bytes), item: i.id, file: i.file });

/** Fetches a text file of the Disk. */
export async function readDisk(now: DiskNow, i: Item): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }> {
  if (i.folder) throw new Error('This is a folder.');
  if (i.size > OPEN_BYTES) throw new Error(`"${i.name}" is too large: files up to 4 MB can be opened.`);
  const bytes = new Uint8Array(await (await download(i)).arrayBuffer());
  return { remote: await remoteOf(now, i, bytes), bytes };
}

async function put(now: DiskNow, parent: string | null, name: string, mime: string, data: Uint8Array<ArrayBuffer>, instead?: Item): Promise<Remote> {
  if (data.length > now.fileMax) throw new Error('This file is larger than a file on the Disk may be.');
  const before = new Set(now.items.map((x) => x.id));
  await upload(now.open, now.items.filter((x) => x.id !== instead?.id), parent, new File([data], name, { type: mime || 'text/plain' }));
  const then = await diskNow(), made = then.items.find((x) => !before.has(x.id) && !x.folder && x.parent === parent && x.name === name) ?? then.items.find((x) => !before.has(x.id) && !x.folder && x.parent === parent);
  if (!made) throw new Error('The file was sent, but the Disk does not show it. Look at the Disk before you save again.');
  if (instead) await remove(then.items, [instead]).catch(() => remove(then.items, [instead])).catch(() => { throw new Error(`Your text is on the Disk, but the file before it could not be taken away: there are two "${name}" in that folder now. Delete the older one in the Disk.`); });
  return remoteOf(then, made, data);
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
  return { remote: await put(now, parent, name, cur?.mime ?? '', data, cur), how: 'inplace' };
}

/** A file of the device goes onto the Disk, at the top, under a name that is free there. It is the Disk's file from then on. */
export async function toDisk(name: string, data: Uint8Array<ArrayBuffer>, say: (text: string) => void = () => {}): Promise<Remote> {
  say('Opening the Disk…');
  const now = await diskNow();
  say('Saving…');
  return put(now, null, cleanName(name) ?? 'file', '', data);
}

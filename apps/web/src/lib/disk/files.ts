// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { isLocked, onLock } from '../applock';
import { VaultClosed } from '../vault/apps';
import { childrenOf, cleanName, download, listing, newFolder, openDisk, pathOf, readItems, remove, upload, type Item, type Listing, type Open } from './disk';

/**
 * The person's Disk as the one place for files of all apps: Documents, Spreadsheet, Slides, PDFs, PhotoEdit, eBook, Convert,
 * Mail and the code editor open files from it and save files to it (ui/useDisk.tsx, ui/DiskFiles.tsx). Only in the
 * messenger, never on the public pages.
 *
 * The Disk's key is where the Disk keeps it, in the Vault, and nowhere else: it is asked for there (the Vault asks
 * the person), held while the app works with the Disk and dropped when the app's window is closed, when GateCape
 * locks, or after ten minutes with nobody at it, as the Disk's own window does. The windows that show the Disk hold
 * the key and the keys of its files too: they are told (onDiskClosed) and close. Only a step that runs at that moment,
 * a file on its way to the Disk, goes on to its end with the key it began with; it never holds the key again and
 * never asks the Vault. A file is fetched and opened on this device and sealed on this device before it goes back;
 * the server sees of it what it sees of any file on the Disk.
 */
const IDLE_MS = 10 * 60_000;
let held: Open | null = null;
let used = 0, clock: ReturnType<typeof setInterval> | null = null;
/** Steps that run now: the idle clock waits for them. */
let running = 0;
/** How often the Disk was closed. A step that began before the last closing must not hold the key again. */
let closings = 0;
const watchers = new Set<() => void>();
/** The folder the person was in last, where the next window begins. Forgotten with the key. */
let last: string | null = null;

/** The app that used the Disk is closed, or nobody is at it: the key is let go, here and in the windows. */
export function closeDisk(): void {
  closings++;
  if (clock) clearInterval(clock);
  clock = null;
  // A save that still runs may use the same Open. That is safe: rows are sealed and read with `key`, the CryptoKey made
  // from `dk`; `dk` itself serves the recovery code alone. Never seal with `dk` here: after this it is a key of zeros.
  held?.dk.fill(0); held = null; last = null;
  for (const f of [...watchers]) f();
}
/** Tells a window that the key was let go: it drops what it holds of the Disk. Gives the way to stop listening. */
export const onDiskClosed = (f: () => void): (() => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
/** The person does something with the Disk: the ten minutes begin again. */
export const touchDisk = (): void => { used = Date.now(); };
/** A step that may take long (a file on its way): the ten minutes begin when it is done. */
export async function during<T>(f: () => Promise<T>): Promise<T> {
  running++;
  try { return await f(); } finally { running--; touchDisk(); }
}
/** Inside such a step a question to the person, or the device's own share sheet: with nobody there the ten minutes do end. */
export async function aside<T>(f: () => Promise<T>): Promise<T> {
  running--; touchDisk();
  try { return await f(); } finally { running++; }
}
// GateCape locks: the key goes, as the Vault shuts. (Signing out closes the app's window, which calls closeDisk.)
onLock(() => { if (isLocked()) closeDisk(); });

export interface DiskNow { open: Open; items: Item[]; fileMax: number; /** How many more files and folders fit, and how many more bytes. */ free: { items: number; bytes: number } }
const freeOf = (l: Listing) => ({ items: Math.max(0, l.itemsMax - l.items.length), bytes: Math.max(0, l.limit - l.used) });
/** The Disk as it is now. Asks the Vault for the key where it is not held. If the Disk is closed meanwhile, it ends as if the Vault had been shut. */
export async function diskNow(): Promise<DiskNow> {
  const began = closings;
  const still = () => { if (closings !== began) throw new VaultClosed(); };
  const l = await listing();
  still();
  if (!l.head) throw new Error('You have no Disk yet. Open Disk in Apps once to make it.');
  let open = held && held.kid === l.head.kid ? held : null;
  if (!open) {
    open = await openDisk(l.head);
    if (!open) throw new Error('The Vault of this device has no key for your Disk yet. Open Disk in Apps once; it says how to bring the key here.');
    if (closings !== began) open.dk.fill(0);
    still();
    held = open;
  }
  touchDisk();
  // By the time of day, not one long timer: a computer that slept has let the ten minutes go by.
  clock ??= setInterval(() => { if (!running && Date.now() - used >= IDLE_MS) closeDisk(); }, 15_000);
  const { items } = await readItems(open, l.items);
  still();
  return { open, items, fileMax: l.fileMax, free: freeOf(l) };
}
/** The list again, for a step that has the key already: asks the Vault nothing and holds nothing. */
export async function again(now: DiskNow): Promise<DiskNow> {
  const l = await listing();
  if (l.head?.kid !== now.open.kid) throw new Error('Your Disk is another one now. Open it again.');
  return { open: now.open, items: (await readItems(now.open, l.items)).items, fileMax: l.fileMax, free: freeOf(l) };
}
export { childrenOf, cleanName, pathOf, type Item };

export const lastFolder = (now: DiskNow): string | null => (last && now.items.some((i) => i.id === last && i.folder) ? last : null);
export const setLastFolder = (id: string | null): void => { last = id; };

/** Where a file or folder is, as text to show: the names of its folders and its own. */
export const pathText = (items: Item[], id: string | null): string => `/${pathOf(items, id).map((x) => x.name).join('/')}`;
/** The file that has this name in a folder, as names are compared on the Disk (large and small letters are the same). */
export const fileCalled = (items: Item[], parent: string | null, name: string): Item | undefined => items.find((i) => !i.folder && i.parent === parent && i.name.toLowerCase() === name.toLowerCase());

/** Fetches a file whole. */
export const readFile = (i: Item): Promise<{ name: string; type: string; bytes: Uint8Array<ArrayBuffer> }> => during(async () => ({ name: i.name, type: i.mime, bytes: new Uint8Array(await (await download(i)).arrayBuffer()) }));

/**
 * Puts a file into a folder. Without `instead` it gets a name that is free there. With it, the file takes the place
 * and the name of that one: the server cannot put new bytes under a row of the list, so the new file is written first
 * and the old one is taken away after. In between both are there; if taking away fails, both stay, and it is said.
 * It ends with the key it began with, also when the Disk is closed meanwhile.
 */
export const putFile = (now: DiskNow, parent: string | null, name: string, data: Blob, instead?: Item, onProgress?: (p: number) => void, chat?: true): Promise<{ now: DiskNow; item: Item }> => during(async () => {
  if (data.size > now.fileMax) throw new Error(`This file is larger than a file on the Disk may be (${Math.floor(now.fileMax / 1_048_576)} MB).`);
  const id = await upload(now.open, now.items.filter((x) => x.id !== instead?.id), parent, new File([data], instead?.name ?? name, { type: data.type }), onProgress, chat);
  const both = `Your file is on the Disk, but the one before it could not be taken away: there are two "${instead?.name}" in that folder now. Delete the older one in the Disk.`;
  const then = await again(now).catch(() => again(now)).catch(() => { throw new Error(instead ? both : 'The file was sent, but the Disk could not be read after it. Look at the Disk before you save again.'); });
  const item = then.items.find((x) => x.id === id);
  if (!item) throw new Error('The file was sent, but the Disk does not show it. Look at the Disk before you save again.');
  if (!instead) return { now: then, item };
  await remove(then.items, [instead]).catch(() => remove(then.items, [instead])).catch(() => { throw new Error(both); });
  return { now: { ...then, items: then.items.filter((x) => x.id !== instead.id) }, item };
});

/** A new folder, and the Disk with it. */
export const makeFolder = (now: DiskNow, parent: string | null, name: string): Promise<{ now: DiskNow; id: string }> => during(async () => {
  const id = await newFolder(now.open, now.items, parent, name);
  return { now: await again(now), id };
});

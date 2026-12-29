// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Remote } from '../code/store';

/**
 * Where a panel of FM looks: the person's Disk (./disk.ts), a server of the SSH client (./server.ts) or a folder of
 * this computer (./local.ts). The window (ui/Fm.tsx) and the work on files (./work.ts) know a place only by what stands here. A folder is named by a word of the place's own (`dir`): on the Disk the id of its row, elsewhere its path.
 */
export class Stopped extends Error { constructor() { super('Stopped.'); } }
export interface Entry {
  /** For a folder this is also its `dir`. */
  id: string;
  name: string; folder: boolean; size: number; time: number;
  /** What the place says the file is, often empty. */
  type: string;
  /** It came from a chat by itself: somebody else chose what it is. */
  chat?: true;
  /** On a server: not a plain file or folder. A link is shown as what it leads to, but only the link itself is moved or deleted. */
  odd?: 'link' | 'other';
  /** On a server: the rights of the file. */
  mode?: number;
}
export interface Place {
  /** As it is shown before a path: "Disk". */
  title: string;
  /** The `dir` of the topmost folder. */
  top: string;
  /** The folder where the person begins, if that is not the top. */
  home?: string;
  /** What machine this is: two places with the same one may hold the very same files. */
  machine?: string;
  /** A server: the user, address and port it leads to. */
  leads?: string;
  /** The largest file that can be written here, in bytes. */
  max?: number;
  /** `fresh`: asked anew. Without it, a list that is known since again() will do. */
  list(dir: string, fresh?: boolean): Promise<Entry[]>;
  /** The folder has more in it than was listed: it can be looked at, but not copied or deleted as a whole. */
  cut?(dir: string): boolean;
  /** The folder a link leads to, by its real `dir`. */
  real?(dir: string): Promise<string>;
  /** Finds what a typed path leads to by asking the place, where the folders above may not be listed. */
  seek?(dir: string, typed: string): Promise<{ dir: string; name?: string }>;
  /** False: the folder is gone, for example deleted on another device. */
  has(dir: string): boolean;
  /** The folder above, or null at the top. */
  up(dir: string): string | null;
  /** "/Work/Plans", "/" at the top. */
  path(dir: string): string;
  /** Whether two names are the same name here. */
  same(a: string, b: string): boolean;
  /** A typed name as it can stand here, or null. */
  clean(name: string): string | null;
  /** Bytes that still fit, where the place knows it. */
  free: number | null;
  /** This one thing asked anew, or null if it is not there any more. A link is looked at itself. */
  look(e: Entry): Promise<Entry | null>;
  read(e: Entry, onProgress?: (p: number) => void): Promise<Blob>;
  /** Writes a new file, or puts it in the place of `instead`. `chat`: the file it is a copy of came from a chat, and the Disk keeps that in mind. */
  write(dir: string, name: string, data: Blob, instead?: Entry, onProgress?: (p: number) => void, mode?: number, chat?: true): Promise<void>;
  /** Makes a folder and gives its `dir`. */
  makeFolder(dir: string, name: string): Promise<string>;
  /** Another folder, another name or both, inside this place. */
  change(e: Entry, dir: string, name: string, instead?: Entry): Promise<void>;
  /** Folders go with everything in them. `stopped` is asked before each folder and each handful of files: then it ends with Stopped. */
  remove(list: Entry[], stopped?: () => boolean): Promise<void>;
  /** Takes a folder away whose content was moved out, after a fresh look: only if it is empty, and nothing but the folder. */
  removeEmpty(e: Entry): Promise<void>;
  /** Looks at the place anew. An answer that something done here has overtaken is dropped. */
  again(): Promise<void>;
  /** A text file for the editor, and where it goes back to (nothing for a file of this computer). */
  open(e: Entry): Promise<{ remote?: Remote; bytes: Uint8Array<ArrayBuffer> }>;
}

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Remote } from '../code/store';

/**
 * Where a panel of FM looks. The person's Disk is the first such place (./disk.ts); a server of the SSH client is
 * meant to be the next one, so the window (ui/Fm.tsx) and the work on files (./work.ts) know a place only by what
 * stands here. A folder is named by a word of the place's own (`dir`): on the Disk the id of its row, on a server its path.
 */
export interface Entry {
  /** For a folder this is also its `dir`. */
  id: string;
  name: string; folder: boolean; size: number; time: number;
  /** What the place says the file is, often empty. */
  type: string;
}
export interface Place {
  /** As it is shown before a path: "Disk". */
  title: string;
  /** The `dir` of the topmost folder. */
  top: string;
  list(dir: string): Promise<Entry[]>;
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
  read(e: Entry): Promise<Blob>;
  /** Writes a new file, or puts it in the place of `instead`. */
  write(dir: string, name: string, data: Blob, instead?: Entry, onProgress?: (p: number) => void): Promise<void>;
  /** Makes a folder and gives its `dir`. */
  makeFolder(dir: string, name: string): Promise<string>;
  /** Another folder, another name or both, inside this place. */
  change(e: Entry, dir: string, name: string, instead?: Entry): Promise<void>;
  /** Folders go with everything in them. */
  remove(list: Entry[]): Promise<void>;
  /** Takes a folder away whose content was moved out, after a fresh look: only if it is empty, and nothing but the folder. */
  removeEmpty(e: Entry): Promise<void>;
  /** Looks at the place anew. An answer that something done here has overtaken is dropped. */
  again(): Promise<void>;
  /** A text file for the editor, and where it goes back to. */
  open(e: Entry): Promise<{ remote: Remote; bytes: Uint8Array<ArrayBuffer> }>;
}

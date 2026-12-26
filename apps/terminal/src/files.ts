// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

/** What the server takes, with room for what encryption adds. */
export const FILE_MAX = 100 * 1024 * 1024 - 64 * 1024;
export const expand = (p: string): string => (p === '~' || p.startsWith('~/') ? join(homedir(), p.slice(1)) : p);

export function readForSending(path: string): { name: string; data: Buffer } {
  const p = expand(path), st = statSync(p);
  if (!st.isFile()) throw new Error(`${path} is not a file.`);
  if (st.size > FILE_MAX) throw new Error(`${path} is larger than 100 MB.`);
  return { name: basename(p), data: readFileSync(p) };
}


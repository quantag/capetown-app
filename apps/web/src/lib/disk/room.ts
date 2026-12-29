// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';

export { onDiskChanged } from './changed';

/** How large the person's Disk is and how much of it is used, in bytes. No key is needed for this, and no list comes with it. */
export interface DiskRoom { used: number; limit: number; /** False: the person has not made their Disk yet. */ made: boolean }
export async function diskRoom(): Promise<DiskRoom> {
  const l = await api<{ head: unknown; used: number; limit: number }>('GET', '/disk?room=1');
  return { used: l.used, limit: l.limit, made: !!l.head };
}
export function sizeText(n: number): string {
  if (n < 1000) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let x = n / 1024, k = 0;
  while (x >= 1000 && k < u.length - 1) { x /= 1024; k++; }
  return `${x >= 100 || Number.isInteger(+x.toFixed(1)) ? Math.round(x) : x.toFixed(1)} ${u[k]}`;
}

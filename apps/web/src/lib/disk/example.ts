// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Item, Listing } from './disk';

/**
 * What the Disk shows on the public page, where there is no account and so no Disk: made-up folders and files to look
 * around in. They have names and sizes only, no contents, and nothing is asked of the server.
 */
export function example(now = Date.now()): { info: Listing; items: Item[] } {
  const D = 86_400_000;
  const one = (id: string, name: string, parent: string | null, size: number, days: number, mime = ''): Item => ({ id, name, parent, folder: !mime && !size, size, time: now - days * D, mime, v: 1, meta: { n: name, p: parent } });
  const items = [
    one('f1', 'Bakery', null, 0, 20), one('f2', 'Photos', null, 0, 9), one('f3', 'Papers', null, 0, 40),
    one('a1', 'Price list 2027.xlsx', 'f1', 48_200, 3, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), one('a2', 'Recipes.docx', 'f1', 212_000, 12, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), one('a3', 'Shop front.jpg', 'f1', 1_840_000, 20, 'image/jpeg'),
    one('b1', 'Harbour at dawn.jpg', 'f2', 2_310_000, 9, 'image/jpeg'), one('b2', 'Table Mountain.jpg', 'f2', 3_120_000, 9, 'image/jpeg'), one('b3', 'Market day.mp4', 'f2', 48_600_000, 10, 'video/mp4'),
    one('c1', 'Lease.pdf', 'f3', 388_000, 40, 'application/pdf'), one('c2', 'Insurance.pdf', 'f3', 141_000, 35, 'application/pdf'),
    one('r1', 'Notes.txt', null, 2_400, 1, 'text/plain'), one('r2', 'Backup of the Vault.gcv', null, 18_300, 6, 'application/octet-stream'),
  ];
  return { items, info: { head: { kid: 'example', wrap: '' }, used: items.reduce((n, i) => n + i.size, 0), limit: 1_000_000_000, fileMax: 100_000_000, itemsMax: 5000, items: [] } };
}

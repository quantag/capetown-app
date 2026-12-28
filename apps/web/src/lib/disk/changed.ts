// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The server says that another device of mine changed the Disk: an open window reads the list again. The messenger
 * (lib/engine.ts) passes it on as an event of the page, so that it imports nothing of the Disk.
 */
export const onDiskChanged = (f: () => void) => { addEventListener('gatecape-disk', f); return () => removeEventListener('gatecape-disk', f); };

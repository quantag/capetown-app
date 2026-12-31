// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { PARTS_OF, convert, type WadParts } from './wad';

/** The work on a map from a .wad file beside the page (lib/boomedit/wad.ts), which ends this worker when it takes too long. */
self.onmessage = (e: MessageEvent<{ bufs: ArrayBuffer[]; name: string }>) => {
  try {
    const parts = Object.fromEntries(PARTS_OF.map((k, i) => [k, new DataView(e.data.bufs[i])])) as unknown as WadParts;
    self.postMessage(convert(parts, e.data.name));
  } catch (err) { self.postMessage({ bad: err instanceof Error ? err.message : '' }); }
};

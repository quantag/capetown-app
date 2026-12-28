// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Cost } from './crypto';
import { stretchHere } from './kdf';

/** The slow step of the master password beside the page. The page ends this worker after one answer, and its memory goes with it. */
self.onmessage = (e: MessageEvent<{ password: string; salt: Uint8Array; cost: Cost }>) => {
  try { self.postMessage({ key: stretchHere(e.data.password, e.data.salt, e.data.cost) }); } catch (err) { self.postMessage({ bad: String(err) }); }
};

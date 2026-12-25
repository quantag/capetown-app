// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { APPLE } from './emoji';

/**
 * Keeps a photo or a video from a chat on the device. An iPhone opens a downloaded file on a page of its own,
 * without the picture on it; there the share sheet is the way: it offers to save into Photos.
 */
export async function keepFile(blob: Blob, name: string): Promise<void> {
  if (APPLE && matchMedia('(pointer: coarse)').matches && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      // Closing the share sheet without choosing anything is not an error.
      try { await navigator.share({ files: [file] }); } catch (e: any) { if (e?.name !== 'AbortError') throw e; }
      return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

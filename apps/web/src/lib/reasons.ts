// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/** What a report can be about; the server knows the same words (apps/server/src/mod.ts). */
export const REASONS: { id: string; label: string }[] = [
  { id: 'spam', label: 'Spam or scam' },
  { id: 'harassment', label: 'Harassment or threats' },
  { id: 'impersonation', label: 'Pretending to be someone else' },
  { id: 'sexual', label: 'Unwanted sexual content' },
  { id: 'illegal', label: 'Illegal content' },
  { id: 'other', label: 'Something else' },
];

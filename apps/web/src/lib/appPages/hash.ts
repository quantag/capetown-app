// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

export type AppKind = 'game' | 'tool';
/** What follows the address when the app is open over its page. A press of Play or Try adds it, closing takes it away. Apart from ./index.ts, which holds the words of all pages. */
export const openHash = (kind: AppKind) => (kind === 'game' ? '#play' : '#try');
export const isOpenHash = (hash: string) => hash === '#play' || hash === '#try';

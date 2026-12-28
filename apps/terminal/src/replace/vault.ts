// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/vault/store.ts. The terminal has no Vault: it keeps nothing of what the person's
// other devices send about theirs, sends nothing and answers no question about it.
import type { VaultWire } from '../../../web/src/lib/vault/store';

export type { VaultWire };
export const changed = new Set<() => void>();
export const own: { devices: () => Set<string> | null; self: () => string | null; send: (w: VaultWire) => Promise<void> } = { devices: () => null, self: () => null, send: async () => {} };
export const outgoing = async (_all: boolean): Promise<{ pieces: VaultWire[]; done: () => Promise<void> } | null> => null;
export const question = async (): Promise<VaultWire> => ({ t: 'vault', ask: '' });
export const receive = async (_device: string, _w: VaultWire, _at?: number): Promise<boolean> => false;

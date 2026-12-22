// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import init, { MlsClient } from '../mls/pkg/capetown_mls.js';
import wasmUrl from '../mls/pkg/capetown_mls_bg.wasm?url';

let ready: Promise<unknown> | null = null;

/** Loads the OpenMLS wasm module once. */
export function loadMls(): Promise<unknown> {
  ready ??= init({ module_or_path: wasmUrl });
  return ready;
}

export { MlsClient };

export interface ProcessResult {
  groupId: string;
  kind: 'application' | 'commit' | 'proposal' | 'own';
  sender: string;
  epoch: number;
  data?: Uint8Array;
  removed?: boolean;
}

export interface Member {
  index: number;
  identity: string;
  signatureKey: Uint8Array;
}

/** Credential identity is "userId:deviceId". */
export function parseIdentity(identity: string): { userId: string; deviceId: string } {
  const [userId, deviceId] = identity.split(':');
  return { userId, deviceId };
}

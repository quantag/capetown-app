// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { argon2id } from '@noble/hashes/argon2.js';
import type { Cost } from './crypto';

/** Argon2id of a master password. Apart from crypto.ts, so that the messenger does not load it before it is used. */
export const stretchHere = (password: string, salt: Uint8Array, c: Cost): Uint8Array =>
  argon2id(password.normalize('NFKC'), salt, { m: c.m, t: c.t, p: 1, dkLen: 32, version: 0x13 });

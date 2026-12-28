// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { Buffer } from 'buffer';

/** isomorphic-git asks for Node's Buffer as a global. It runs only in the worker, so it is a global only there. Imported before it. */
(globalThis as { Buffer?: unknown }).Buffer ??= Buffer;

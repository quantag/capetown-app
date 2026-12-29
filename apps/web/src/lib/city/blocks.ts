// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { api } from '../api';

/** How many people I blocked in the village (apps/server/src/city.ts), and all of them no more. Only with an account. */
export const blocks = () => api<{ n: number }>('GET', '/city/blocks').then((a) => a.n);
export const unblock = () => api('POST', '/city/blocks/clear');

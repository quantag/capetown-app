// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/apiUrl.ts. Which server is chosen when the account is linked, and kept with it.
import { server } from '../env';

export const API_URL: string = server();

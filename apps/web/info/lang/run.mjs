// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Starts list.ts with what is there anyway: Vite reads TypeScript.
import { runnerImport } from 'vite';

await runnerImport(new URL('./list.ts', import.meta.url).pathname, { configFile: false, root: new URL('../..', import.meta.url).pathname, logLevel: 'error' });

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { defineConfig, mergeConfig } from 'vitest/config';
import program from './vite.config.ts';

export default mergeConfig(program, defineConfig({ test: { environment: 'node', include: ['test/*.test.ts'] } }));

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { APP_ID } from '../src/appuse.js';

describe('the name of an app that an account opened', () => {
  it('is a game or a tool by its short id', () => {
    for (const ok of ['g:mines', 't:sheet', 'g:3'.replace('3', 'pit'), 't:photo-edit', `g:${'a'.repeat(24)}`]) expect(APP_ID.test(ok)).toBe(true);
  });
  it('is nothing else', () => {
    for (const bad of ['', 'mines', 'x:mines', 'g:', 'g:Mines', 'g:1up', 'g:mines ', 'g:mi nes', "g:a'--", 'g:<b>', `g:${'a'.repeat(25)}`, 'g:mines\nt:sheet']) expect(APP_ID.test(bad)).toBe(false);
  });
});

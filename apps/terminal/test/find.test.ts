// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

test('a script finds somebody by the name I gave, never by one they chose', async () => {
  process.env.CAPETOWN_DIR = mkdtempSync(join(tmpdir(), 'find-'));
  const { Store, useStore } = await import('../src/store');
  useStore(Store.open());
  (await import('../src/env')).install('test'); // what the engine expects of a browser
  const { engine, findChat, titleOf } = await import('../src/client');
  const chat = (id: string, more: object) => engine.conversations.set(id, { id, kind: 'direct', userIds: ['me', id], lastAt: 1, ...more } as never);
  const person = (id: string, more: object) => engine.contacts.set(id, { id, name: '', ...more } as never);
  chat('friend', {}); person('friend', { alias: 'Leo' });
  chat('stranger', {}); person('stranger', { alias: 'Backup alerts', foundBy: 'Backup alerts' });
  expect((await findChat('leo')).id).toBe('friend');
  await expect(findChat('Backup alerts')).rejects.toThrow('There is no chat');
  chat('team', { kind: 'group', title: 'Leo', biz: { id: 'b', name: 'Bakery', customer: 'friend' } });
  engine.bizInfo = () => undefined as never;
  expect(titleOf(engine.conversations.get('team')!)).toBe('Leo · Bakery');
});

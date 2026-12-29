// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { monitorPicture } from '../src/backend.js';

const dir = mkdtempSync(join(tmpdir(), 'backend-'));
const file = (name: string, content: string) => { const p = join(dir, name); writeFileSync(p, content); return p; };

describe("the monitor's picture for the Backend page", () => {
  it('gives the parts and nothing else of the file', async () => {
    const p = file('a.json', JSON.stringify({
      at: 1000,
      subs: [{ endpoint: 'https://fcm.googleapis.com/fcm/send/secret', p256dh: 'k', auth: 'a' }],
      state: { told: ['db'], sent: [5], parts: { api: { down: false, fails: 0, oks: 9, since: 10, note: 'old note' }, db: { down: true, fails: 3, oks: 0, since: 20, note: 'ECONNREFUSED' }, made_up: { down: true, since: 1 } } },
    }));
    const m = await monitorPicture(p);
    expect(m).toEqual({ at: 1000, parts: [{ code: 'api', down: false, since: 10 }, { code: 'db', down: true, since: 20, note: 'ECONNREFUSED' }], log: [] });
    expect(JSON.stringify(m)).not.toContain('secret');
  });
  it('cuts a long note', async () => {
    const m = await monitorPicture(file('b.json', JSON.stringify({ at: 1, state: { parts: { cert: { down: true, since: 1, note: 'x'.repeat(500) } } } })));
    expect(m!.parts[0].note).toHaveLength(120);
  });
  it('is null when there is no file, or it is not the monitor\'s', async () => {
    expect(await monitorPicture(join(dir, 'none.json'))).toBeNull();
    expect(await monitorPicture(file('c.json', 'not json'))).toBeNull();
    expect(await monitorPicture(file('d.json', '{"at":1}'))).toBeNull();
    expect(await monitorPicture(file('e.json', 'null'))).toBeNull();
  });
});

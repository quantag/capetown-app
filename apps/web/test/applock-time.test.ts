// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// App Lock by time:  cd apps/server && npx tsx ../web/test/applock-time.test.ts
import '../node_modules/fake-indexeddb/auto/index.mjs';
import assert from 'node:assert/strict';
const on = new Map<string, () => void>(), real = Date.now; let shift = 0; Date.now = () => real() + shift;
(globalThis as any).window = { addEventListener: (e: string, f: () => void) => on.set(e, f) };
(globalThis as any).document = { addEventListener: () => {} };
const L = await import('../src/lib/applock');
await L.enableLock('2468', 1); L.startLockTimer();
for (let i = 0; i < 4; i++) { shift += 40_000; on.get('wheel')!(); }
assert.equal(L.isLocked(), false, 'scrolling is use');
for (const e of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
  shift += 3_600_000; on.get(e)!();
  assert.equal(L.isLocked(), true, `${e} after a long sleep locks, it does not revive`);
  assert.equal(await L.unlock('2468'), true);
}
L.setLockBusyCheck(() => true); shift += 3_600_000; on.get('wheel')!(); assert.equal(L.isLocked(), false, 'a running call keeps it open');
console.log('applock-time: ok'); process.exit(0);

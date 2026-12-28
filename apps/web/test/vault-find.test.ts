// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Search inside a text file of the Vault:  cd apps/server && npx tsx ../web/test/vault-find.test.ts
import assert from 'node:assert/strict';
import { findAll, MARKED, marked } from '../src/lib/vault/find';

const at = (t: string, q: string) => findAll(t, q).map(([a, b]) => t.slice(a, b));
assert.deepEqual(at('Token=1\ntoken=2', 'TOKEN'), ['Token', 'token']);
assert.deepEqual(at('Пароль и пароль', 'ПАРОЛЬ'), ['Пароль', 'пароль']);
assert.deepEqual(at('İİ key 🔑 key', 'KEY'), ['key', 'key'], 'letters that change their length do not move the places');
assert.deepEqual(findAll('abc', ''), []);
for (const q of ['.*', '\\', '(a+)+$', '[', '{2}', 'a|b', '^', '/', '-', '$&', '\u{1f511}']) assert.deepEqual(at(`x${q}y`, q), [q], `as it is: ${q}`);
assert.deepEqual(findAll('aaaa', 'aa'), [[0, 2], [2, 4]]);
const big = 'a'.repeat(200_000), all = findAll(big, 'a'), t = Date.now(), p = marked(big, all, 100_000);
assert.equal(all.length, 200_000);
assert.equal(p.filter((x) => x.n !== undefined).length, 2 * MARKED + 1);
assert.equal(p.map((x) => x.s).join(''), big);
assert.ok(p.some((x) => x.n === 100_000) && Date.now() - t < 500);
assert.equal(marked('abc', [], 0).map((x) => x.s).join(''), 'abc');
console.log('vault-find: ok');

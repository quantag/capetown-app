// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// The date of birth: what counts as one, how it is written, and the age it gives (npx tsx test/birth.test.ts).
import assert from 'node:assert/strict';
import { birthWords, isAged, isBirth } from '../src/lib/birth';

const now = new Date(2026, 11, 28, 12), at = now.getTime();
for (const v of ['1990-05-14', '--05-14', '--02-29', '2000-02-29', '1900-01-01', '2026-12-28']) assert.ok(isBirth(v, at), v);
for (const v of ['', null, undefined, 5, '1990-5-14', '1990-02-30', '2001-02-29', '1899-12-31', '2027-01-15', '--13-01', '1990-05-14x']) assert.ok(!isBirth(v, at), String(v));
assert.equal(birthWords('1990-05-14'), '14 May 1990');
assert.equal(birthWords('--05-04'), '4 May');
assert.ok(isAged('2008-12-28', 18, now), 'on the birthday');
assert.ok(!isAged('2008-12-29', 18, now), 'the day before');
assert.ok(isAged('2008-12-29', 16, now));
for (const v of ['--05-14', '', undefined, null, '1990-02-30', 'x']) assert.ok(!isAged(v, 18, now), String(v));
assert.ok(!isAged('2008-02-29', 18, new Date(2026, 1, 28, 12)) && isAged('2008-02-29', 18, new Date(2026, 2, 1, 12)), 'born on the 29th of February');
console.log('PASS birth');

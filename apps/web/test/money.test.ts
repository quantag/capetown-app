// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Money's reading of what the bank says, its sums and the joining of rows, without a browser.
// Run from apps/server: npx tsx ../web/test/money.test.ts
import { EUR, PAGE, UAH, USD, accountName, convert, inUah, join, money, nextEnd, own, readClient, readRates, readRows, sums, tail, tokenLike, total, type Row } from '../src/lib/money/mono';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

is('a token', [tokenLike('uA1b2C3d4E5f6G7h8I9j0K_lMnOpQrStUvWxYz-12345'), tokenLike('short'), tokenLike('has a space in it, and is long enough'), tokenLike('a'.repeat(129)), tokenLike('abc/../def0123456789012345')], [true, false, false, false, false]);

is('sums are written the same everywhere', [money(123456, UAH), money(-5, USD), money(0, EUR), money(100000000, UAH, true), money(-150, EUR, true), money(1500, 392)].map(plain), ['1 234.56 UAH', '−0.05 USD', '0.00 EUR', '+1 000 000.00 UAH', '−1.50 EUR', '15 JPY']);
is('a currency with no name', plain(money(100, 4217)), '1.00 #4217');

const c = readClient({ name: 'N'.repeat(500), accounts: [
  { id: 'a1', balance: 150000, creditLimit: 100000, type: 'black', currencyCode: 980, maskedPan: ['537541******1234', 'x'], iban: 'UA12' },
  { id: 'a2', balance: 1.5, creditLimit: -4, type: 7, currencyCode: '840' }, { id: '../x', balance: 1 }, null, 'text', { balance: 5 },
], jars: [{ id: 'j1', title: 'Sea', currencyCode: 978, balance: 10000, goal: 0 }, { id: 'j 2' }], managedClients: [{ name: 'FOP', accounts: [{ id: 'm1', balance: 5, type: 'fop', currencyCode: 980, iban: 'UA000000009876' }] }, { name: 'empty', accounts: [] }, 3] })!;
is('accounts are read field by field', [c.accounts.length, c.accounts[0].pan, own(c.accounts[0]), c.accounts[1], c.name.length], [2, '537541******1234', 50000, { id: 'a2', type: '', currency: 0, balance: 0, credit: 0, pan: '', iban: '' }, 120]);
is('jars and managed accounts', [c.jars.length, c.managed.length, accountName(c.managed[0].accounts[0]), tail(c.managed[0].accounts[0]), tail(c.accounts[0])], [1, 1, 'Business account (FOP)', '\u2022\u2022 9876', '\u2022\u2022 1234']);
is('what is no answer', [readClient(null), readClient([]), readClient({ accounts: 'x' }), readRows({}), readRates('x')], [null, null, null, null, null]);

const rates = readRates([{ currencyCodeA: 840, currencyCodeB: 980, rateBuy: 41, rateSell: 43 }, { currencyCodeA: 978, currencyCodeB: 980, rateBuy: 45, rateSell: 0 }, { currencyCodeA: 985, currencyCodeB: 980, rateCross: 10.5 }, { currencyCodeA: 978, currencyCodeB: 840, rateBuy: 1.1, rateSell: 1.2 }, { currencyCodeA: 826, currencyCodeB: 980, rateBuy: -3, rateSell: 'x' }, {}])!;
is('rates', [rates.length, inUah(rates, UAH), inUah(rates, USD), inUah(rates, EUR), inUah(rates, 985), inUah(rates, 826), inUah(rates, 1)], [5, 1, 42, 45, 10.5, null, null]);
is('from one currency into another', [convert(rates, 10000, USD, UAH), convert(rates, 420000, UAH, USD), convert(rates, 4500, EUR, USD), convert(rates, 5, 826, UAH), convert(rates, 7, 826, 826)], [420000, 10000, 4821, null, 7]);
const t = total({ name: '', accounts: [{ id: 'a', type: 'black', currency: UAH, balance: 150000, credit: 100000, pan: '', iban: '' }, { id: 'b', type: 'black', currency: USD, balance: 10000, credit: 0, pan: '', iban: '' }, { id: 'c', type: 'black', currency: 826, balance: 500, credit: 0, pan: '', iban: '' }, { id: 'd', type: 'black', currency: 1, balance: 0, credit: 0, pan: '', iban: '' }], jars: [{ id: 'j', title: '', currency: EUR, balance: 10000, goal: 0 }], managed: [{ name: 'x', accounts: [{ id: 'm', type: 'fop', currency: UAH, balance: 99999999, credit: 0, pan: '', iban: '' }] }] }, rates, UAH);
is('the sum of all: own money, no managed accounts, and what has no rate is named', t, { sum: 50000 + 420000 + 450000, left: [826] });
is('a debt lowers the sum', total({ name: '', accounts: [{ id: 'a', type: 'black', currency: UAH, balance: 20000, credit: 100000, pan: '', iban: '' }], jars: [], managed: [] }, rates, UAH).sum, -80000);

const raw = (id: string, time: number, amount: number, more = {}) => ({ id, time, description: 'd', amount, operationAmount: amount, currencyCode: 980, balance: 1, hold: false, ...more });
const rows = readRows([raw('r1', 100, -500), raw('r2', 90, 700, { hold: true, comment: 'c'.repeat(999) }), raw('r3', 80, -4200, { operationAmount: -100, currencyCode: 840 }), raw('bad id', 70, 1), raw('r5', 1.5, 1), { id: 'r6' }, null])!;
is('rows', [rows.length, rows[1].hold, rows[1].note.length, rows[2].paid, rows[0].paid], [3, true, 300, { amount: -100, currency: 840 }, undefined]);
is('in and out', sums(rows), { in: 700, out: 4700 });
const more: Row[] = readRows([raw('r3', 80, -4200), raw('r7', 60, 5), raw('r0', 200, 5)])!;
is('joined with no row twice, newest first', join(rows, more).map((r) => r.id), ['r0', 'r1', 'r2', 'r3', 'r7']);
is('at most a page is read from one answer', readRows(Array.from({ length: PAGE + 50 }, (_, i) => raw(`x${i}`, 1000 - i, 1)))!.length, PAGE);
const full = Array.from({ length: PAGE }, (_, i) => ({ id: `x${i}`, time: 5000 - i, text: '', note: '', amount: 1, hold: false, balance: 0, who: '' }));
is('a full answer goes on from its oldest row, any other from where it began', [nextEnd(full, 10), nextEnd(full.slice(1), 10), nextEnd([], 10)], [5000 - PAGE + 1, 10, 10]);

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

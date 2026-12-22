// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Removal from calls is retried and confirmed; cleanup jobs record failure, alert and catch up; a report that
// stays open loses its readable text after 30 days. Run by e2e/housekeeping.mjs (needs the test database).
import { kickSchedule, kickUntilGone, type KickPass } from '../src/calls.js';
import { cleanupState, jobReport, schedule } from '../src/jobs.js';
import { pool } from '../src/db.js';
import { tidyReports } from '../src/mod.js';

// The timers under test do not keep the process alive on purpose; this one does, until process.exit below.
setInterval(() => {}, 1000);
let failed = false;
const check = (what: string, ok: boolean) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed = true; };
const lines: { level: string; msg: string; o: any }[] = [];
const log = { info: (o: object, msg: string) => lines.push({ level: 'info', msg, o }), warn: (o: object, msg: string) => lines.push({ level: 'warn', msg, o }), error: (o: object, msg: string) => lines.push({ level: 'error', msg, o }) };
const kick = (passes: (() => Promise<KickPass>)[]) => new Promise<{ removed: number; ok: boolean }>((done) => {
  let i = 0;
  kickUntilGone(['u:d'], undefined, log, { schedule: passes.map(() => 0), pass: () => passes[i++]!(), done });
});
const gone = async () => ({ found: 0, removed: 0, failed: 0 }), hit = async () => ({ found: 1, removed: 1, failed: 0 }), stuck = async () => ({ found: 1, removed: 0, failed: 1 });
const down = async (): Promise<KickPass> => { throw new Error('connect ECONNREFUSED'); };

// ---- removal from calls ----
const s = kickSchedule(600);
check('the last check comes after the join token has run out', s[s.length - 1]! > 600 && s[0] === 0 && s.length >= 5);

lines.length = 0;
let r = await kick([down, hit, gone]);
check('a call server error is retried and the removal confirmed', r.ok && r.removed === 1 && lines.some((l) => l.level === 'warn' && /trying again/.test(l.msg)) && lines.some((l) => l.level === 'info' && /confirmed gone/.test(l.msg)));

lines.length = 0;
r = await kick([hit, hit, gone]);
check('a device that comes back on an old token is removed again', r.ok && r.removed === 2 && lines.some((l) => /again \(old join token\)/.test(l.msg)));

lines.length = 0;
r = await kick([stuck, stuck, stuck]);
check('one participant that cannot be removed is not ignored: alert at the deadline', !r.ok && lines.some((l) => l.level === 'error' && /^ALERT/.test(l.msg)));

lines.length = 0;
r = await kick([down, down, down]);
check('a call server that never answers ends in an alert', !r.ok && lines.some((l) => l.level === 'error' && /^ALERT/.test(l.msg)));
check('the log lines carry no device or chat id', !JSON.stringify(lines).includes('u:d'));

// ---- cleanup jobs ----
lines.length = 0;
let broken = true, overdue = 0;
const run = schedule('test-job', 10, async () => { if (broken) throw Object.assign(new Error('secret text in an error'), { code: 'E_TEST' }); return overdue; }, log, { timers: false, retryMs: 1 });
await run();
check('a failed cycle is recorded and logged', jobReport().find((j) => j.name === 'test-job')!.failsInRow === 1 && lines.some((l) => /cleanup failed|ALERT cleanup/.test(l.msg)));
await new Promise((res) => setTimeout(res, 40));
await run();
check('a missed deadline is an alert and shows on /health', lines.some((l) => l.level === 'error' && /^ALERT cleanup missed its deadline/.test(l.msg)) && cleanupState() === 'late');
check('the log has the kind of error, not its text', !JSON.stringify(lines).includes('secret text') && JSON.stringify(lines).includes('E_TEST'));
broken = false; overdue = 2;
await run();
check('items left past their deadline keep the state late', cleanupState() === 'late' && lines.some((l) => /items past their deadline remain/.test(l.msg)));
overdue = 0;
await run();
check('catch-up clears it', cleanupState() === 'ok' && jobReport().find((j) => j.name === 'test-job')!.failsInRow === 0);

// ---- readable text in a report that stays open ----
const tag = `hk-${Date.now()}`;
const mk = async (n: string) => (await pool.query(`INSERT INTO users (google_sub, email, name) VALUES ($1,$2,'t') RETURNING id`, [`${tag}-${n}`, `${tag}-${n}@invalid`])).rows[0].id as string;
const target = await mk('t'), reporter = await mk('r');
const ins = async (age: string) => (await pool.query(
  `INSERT INTO reports (target, reporter, reason, note, evidence, created_at) VALUES ($1,$2,'spam','a note',$3, now() - $4::interval) RETURNING id`,
  [target, reporter, JSON.stringify([{ text: 'disclosed words' }]), age])).rows[0].id as string;
const oldOpen = await ins('31 days'), newOpen = await ins('29 days');
await tidyReports();
const row = async (id: string) => (await pool.query('SELECT note, evidence, closed_at, reason FROM reports WHERE id=$1', [id])).rows[0];
check('open for more than 30 days: note and disclosed messages are erased, the report stays', (await row(oldOpen)).note === null && (await row(oldOpen)).evidence === null && (await row(oldOpen)).reason === 'spam' && (await row(oldOpen)).closed_at === null);
check('open for less: untouched', (await row(newOpen)).note === 'a note' && (await row(newOpen)).evidence !== null);
await pool.query('DELETE FROM users WHERE id = ANY($1)', [[target, reporter]]);
await pool.end();
process.exit(failed ? 1 : 0);

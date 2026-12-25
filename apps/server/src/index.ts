// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { buildApp } from './app.js';
import { config } from './config.js';
import { keepDeviceSessions } from './auth.js';
import { dbAccount, migrate, pool } from './db.js';
import { sendDueWakeups } from './push.js';
import { OPEN_EVIDENCE_DAYS, tidyReports } from './mod.js';
import { schedule } from './jobs.js';
import { KEEP_DAYS } from './screentime.js';
import { startHub } from './hub.js';
import { readMeta, removeAttachment } from './api.js';
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

// Last line of defence: an error that nothing caught is logged and the server keeps serving everyone else.
// Every such line is a bug to fix (search the log for ALERT); it must never be a way to switch the service off.
let app: Awaited<ReturnType<typeof buildApp>> | null = null;
const lastResort = (kind: string) => (e: unknown) => {
  const err = e as { name?: string; code?: string; stack?: string } | null;
  const line = { kind, err: String(err?.code ?? err?.name ?? 'error'), at: String(err?.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()).join(' | ') };
  if (app) app.log.error(line, 'ALERT uncaught error; the server keeps running');
  else { console.error(JSON.stringify({ level: 50, msg: 'uncaught error during start-up', ...line })); process.exit(1); }
};
process.on('unhandledRejection', lastResort('unhandledRejection'));
process.on('uncaughtException', lastResort('uncaughtException'));

await migrate();
await keepDeviceSessions();
await startHub();
app = await buildApp();
await app.listen({ port: config.port, host: config.host });

// The API should not hold database rights beyond its own tables. A new install starts on the administrative
// account for a moment (it creates the tables), and deploy/server-setup.sh then moves it to the limited one. With
// REQUIRE_LIMITED_DB=1 (set by that script once the move is done) the API refuses to run on anything else.
const account = await dbAccount();
if (!account.limited) {
  if (process.env.REQUIRE_LIMITED_DB === '1') {
    app.log.error({ account: account.name }, 'the database account has administrative rights and REQUIRE_LIMITED_DB=1 is set: stopping');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production') app.log.error({ account: account.name }, 'ALERT the API runs on a database account with administrative rights: run deploy/db-roles.sh apply');
}

// Reminders of scheduled calls: wake the devices that asked for this moment.
setInterval(() => { sendDueWakeups().catch((e) => app.log.warn({ err: String(e?.code ?? e?.name ?? 'error') }, 'could not send due reminders')); }, 20_000);

// Housekeeping. Each job is recorded (jobs.ts): a failure is logged and retried, a missed deadline is an ALERT
// line and shows as "cleanup: late" on /health. Every job returns how many items are still past their deadline.
const HOUR = 3_600_000;
const count = async (sql: string, args: unknown[] = []) => Number((await pool.query(sql, args)).rows[0].n);

schedule('reports', HOUR, async () => {
  await tidyReports();
  return count(`SELECT count(*)::int AS n FROM reports WHERE (reporter IS NOT NULL AND closed_at < now() - interval '30 days')
                   OR (closed_at IS NULL AND (evidence IS NOT NULL OR note IS NOT NULL) AND created_at < now() - make_interval(days => $1))`, [OPEN_EVIDENCE_DAYS]);
}, app.log);

// Undelivered ciphertext is dropped after 30 days.
schedule('queues', HOUR, async () => {
  await pool.query(`DELETE FROM inbox WHERE created_at < now() - interval '30 days'`);
  await pool.query(`DELETE FROM conversation_commits WHERE created_at < now() - interval '30 days'`);
  return (await count(`SELECT count(*)::int AS n FROM inbox WHERE created_at < now() - interval '30 days'`))
    + (await count(`SELECT count(*)::int AS n FROM conversation_commits WHERE created_at < now() - interval '30 days'`));
}, app.log);

schedule('sessions', HOUR, async () => {
  await pool.query(`DELETE FROM sessions WHERE expires_at < now()`);
  return count(`SELECT count(*)::int AS n FROM sessions WHERE expires_at < now()`);
}, app.log);

schedule('screentime', HOUR, async () => {
  await pool.query(`DELETE FROM screen_time WHERE day < current_date - $1::int`, [KEEP_DAYS]);
  return count(`SELECT count(*)::int AS n FROM screen_time WHERE day < current_date - $1::int`, [KEEP_DAYS]);
}, app.log);

// Encrypted files: gone 30 days after upload, or as soon as their own time has passed (stories). Files kept for
// Saved Messages have no deadline: they stay until their owner deletes them or the account.
schedule('attachments', HOUR, async () => {
  let overdue = 0;
  for (const f of await readdir(config.attachmentsDir)) {
    const p = join(config.attachmentsDir, f);
    const st = await stat(p).catch(() => null);
    if (!st) continue;
    const id = f.endsWith('.meta') ? f.slice(0, -5) : f;
    const meta = await readMeta(id);
    if (meta?.keep) continue;
    if (Date.now() - st.mtimeMs > 30 * 24 * 3600 * 1000) { await unlink(p).catch(() => { overdue++; }); continue; }
    if (f.endsWith('.meta') && meta?.exp && meta.exp < Date.now()) await removeAttachment(id).catch(() => { overdue++; });
  }
  return overdue;
}, app.log);

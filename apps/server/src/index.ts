// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { buildApp } from './app.js';
import { config } from './config.js';
import { keepDeviceSessions } from './auth.js';
import { accountsWithoutWay } from './signins.js';
import { dbAccount, migrate, pool } from './db.js';
import { sendDueWakeups } from './push.js';
import { OPEN_EVIDENCE_DAYS, tidyReports } from './mod.js';
import { schedule, type Turns } from './jobs.js';
import { sweepPcs } from './pc.js';
import { leaveNodes, nodeId, startNode } from './node.js';
import { startShared } from './shared.js';
import { KEEP_DAYS } from './screentime.js';
import { KEEP_DAYS as USE_DAYS, tidyUse } from './appuse.js';
import { tidyStars } from './favorites.js';
import { LINES_DAYS } from './ssh.js';
import { SOURCE_DAYS, SUM_DAYS, readHost, tidyAttacks } from './attacks.js';
import { KEEP_DAYS as VISIT_DAYS, tidyVisits } from './visits.js';
import { startHub } from './hub.js';
import { nameOldPasskeys } from './passkeys.js';
import { expire, startFiles, sweep } from './files.js';
import { HOURS_KEPT_DAYS } from './city.js';
import { expireLifts } from './newcomer.js';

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
await nameOldPasskeys();
await keepDeviceSessions();
await startHub();
startShared();
app = await buildApp();
await app.listen({ port: config.port, host: config.host });
startNode();
startFiles(app.log);

// Stopped in order (a new version, a node taken out): no new requests, the open ones finish, the sockets close and
// the apps connect to another node; this node leaves the list of nodes at once.
let leaving = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => {
  if (leaving) return;
  leaving = true;
  setTimeout(() => process.exit(0), 8_000).unref();
  Promise.allSettled([leaveNodes(), app!.close()]).then(() => process.exit(0));
});

// Every account should have a way to sign in (signins.ts says how one can end up without).
const lost = await accountsWithoutWay();
if (lost) app.log.warn({ accounts: lost }, 'accounts that no way to sign in leads to: look at them by hand');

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
// One run per interval among all nodes (jobs.ts). A run counts as taken for nine tenths of the interval, so the
// timers of the nodes, which do not tick together, cannot both skip one.
const turns: Turns = {
  take: async (name, everyMs) => ((await pool.query(
    `INSERT INTO job_runs (name, taken_by) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET taken_at = now(), taken_by = $2 WHERE job_runs.taken_at < now() - make_interval(secs => $3)
     RETURNING name`, [name, nodeId, everyMs * 0.9 / 1000])).rowCount ?? 0) > 0,
  done: async (name, overdue) => { await pool.query('UPDATE job_runs SET ok_at = now(), overdue = $2 WHERE name = $1', [name, overdue]); },
  last: async (name) => {
    const r = (await pool.query('SELECT ok_at, overdue FROM job_runs WHERE name = $1', [name])).rows[0];
    return r ? { okAt: r.ok_at ? new Date(r.ok_at).getTime() : null, overdue: r.overdue } : null;
  },
};

schedule('reports', HOUR, async () => {
  await tidyReports();
  return count(`SELECT count(*)::int AS n FROM reports WHERE (reporter IS NOT NULL AND closed_at < now() - interval '30 days')
                   OR (closed_at IS NULL AND (evidence IS NOT NULL OR note IS NOT NULL OR house_body IS NOT NULL) AND created_at < now() - make_interval(days => $1))`, [OPEN_EVIDENCE_DAYS]);
}, app.log, { turns });

// Undelivered ciphertext is dropped after 30 days.
schedule('queues', HOUR, async () => {
  await pool.query(`DELETE FROM inbox WHERE created_at < now() - interval '30 days'`);
  await pool.query(`DELETE FROM conversation_commits WHERE created_at < now() - interval '30 days'`);
  return (await count(`SELECT count(*)::int AS n FROM inbox WHERE created_at < now() - interval '30 days'`))
    + (await count(`SELECT count(*)::int AS n FROM conversation_commits WHERE created_at < now() - interval '30 days'`));
}, app.log, { turns });

schedule('sessions', HOUR, async () => {
  await pool.query(`DELETE FROM sessions WHERE expires_at < now()`);
  await expireLifts();
  return count(`SELECT count(*)::int AS n FROM sessions WHERE expires_at < now()`);
}, app.log, { turns });

schedule('village-hours', HOUR, async () => {
  await pool.query(`DELETE FROM city_hours WHERE hour < now() - make_interval(days => $1)`, [HOURS_KEPT_DAYS]);
  return count(`SELECT count(*)::int AS n FROM city_hours WHERE hour < now() - make_interval(days => $1)`, [HOURS_KEPT_DAYS]);
}, app.log, { turns });
schedule('mail-lines', HOUR, async () => {
  await pool.query(`DELETE FROM mail_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM mail_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('tester-lines', HOUR, async () => {
  await pool.query(`DELETE FROM tester_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM tester_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('db-lines', HOUR, async () => {
  await pool.query(`DELETE FROM db_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM db_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('calendar-lines', HOUR, async () => {
  await pool.query(`DELETE FROM calendar_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM calendar_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('picture-lines', HOUR, async () => {
  await pool.query(`DELETE FROM picture_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM picture_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('ai-lines', HOUR, async () => {
  await pool.query(`DELETE FROM ai_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM ai_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('git-lines', HOUR, async () => {
  await pool.query(`DELETE FROM git_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM git_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('vpn-lines', HOUR, async () => {
  await pool.query(`DELETE FROM vpn_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM vpn_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('probe-lines', HOUR, async () => {
  await pool.query(`DELETE FROM probe_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM probe_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });
schedule('ssh-lines', HOUR, async () => {
  await pool.query(`DELETE FROM ssh_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM ssh_lines WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });

// The machines of "PC" (pc.ts): on the server they run on, whatever happened to the accounts is done to them too.
if (config.pc.who !== 'off' && !config.away) schedule('pcs', 60_000, sweepPcs, app.log, { turns });
schedule('pc-starts', HOUR, async () => {
  await pool.query(`DELETE FROM pc_starts WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
  return count(`SELECT count(*)::int AS n FROM pc_starts WHERE at < now() - make_interval(days => $1)`, [LINES_DAYS]);
}, app.log, { turns });

schedule('screentime', HOUR, async () => {
  await pool.query(`DELETE FROM screen_time WHERE day < current_date - $1::int`, [KEEP_DAYS]);
  return count(`SELECT count(*)::int AS n FROM screen_time WHERE day < current_date - $1::int`, [KEEP_DAYS]);
}, app.log, { turns });
schedule('app-use', HOUR, async () => {
  await tidyUse();
  await tidyStars();
  return (await count(`SELECT count(*)::int AS n FROM app_use WHERE day < current_date - $1::int`, [USE_DAYS]))
    + (await count(`SELECT count(*)::int AS n FROM app_opens WHERE day < current_date - $1::int`, [USE_DAYS]));
}, app.log, { turns });
schedule('visits', HOUR, async () => {
  await tidyVisits();
  return (await count(`SELECT count(*)::int AS n FROM visits WHERE day < current_date - $1::int`, [VISIT_DAYS]))
    + (await count(`SELECT count(*)::int AS n FROM visit_sums WHERE day < current_date - $1::int`, [VISIT_DAYS]));
}, app.log, { turns });

schedule('attacks', HOUR, async () => {
  await tidyAttacks();
  return (await count(`SELECT count(*)::int AS n FROM attack_sums WHERE hour < now() - make_interval(days => $1)`, [SUM_DAYS]))
    + (await count(`SELECT count(*)::int AS n FROM attack_sources WHERE day < (now() AT TIME ZONE 'utc')::date - $1::int`, [SOURCE_DAYS]));
}, app.log, { turns });
// Every node reads the count of its own host, so this job is not shared out.
schedule('attacks-host', 5 * 60_000, readHost, app.log);

// Encrypted files: gone 30 days after upload, or as soon as their own time has passed (stories). Files kept for
// Saved Messages have no deadline: they stay until their owner deletes them or the account. Every node does this
// for the folder it has itself, so this job is not shared out like the others.
schedule('attachments', HOUR, async () => {
  // Marking what is past its time is done once among the nodes; removing the bytes is each server's own work.
  const overdue = (await turns.take('attachments-expire', HOUR).catch(() => true)) ? await expire() : 0;
  return overdue + (await sweep());
}, app.log);

// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Server monitor. A process of its own next to the API (service "monitor" in deploy/docker-compose.yml), so it
 * keeps working when the API does not. It checks the parts of the service and tells the official account's
 * devices by web push when one stops working and when it works again.
 *
 *   node dist/monitor.js          run (checks every MONITOR_INTERVAL_S seconds)
 *   node dist/monitor.js status   check everything once now and print it; sends nothing
 *   node dist/monitor.js test     send a test alert to the official account's devices
 *
 * Why a push and not a chat message: chats are end-to-end encrypted, the server has no key to write into one,
 * and it must stay that way. The push goes straight from here to the browser's push service, so it arrives when
 * the API, the database or Redis are down. It does not arrive when this whole machine or its network is down:
 * that needs a check from outside.
 *
 * It listens on no port and only reads the database (the push addresses of the official account's devices,
 * which it remembers in its state file so an alert can go out while the database is down).
 */
import { mkdirSync, readFileSync, renameSync, statfsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { connect } from 'node:tls';
import { once } from 'node:events';
import { Redis } from 'ioredis';
import * as webpush from 'web-push';
import { config } from './config.js';
import { ATTACK_SQL } from './attack-sql.js';
import { pool } from './db.js';
import { isPushEndpoint } from './push.js';
import { setJson, startShared } from './shared.js';
import { type Alert, type Code, type Result, type State, CODES, emptyState, isWave, noteApiStart, step } from './monitor-core.js';

const num = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback; };
const site = config.corsOrigins[0];
const cfg = {
  intervalMs: num('MONITOR_INTERVAL_S', 30) * 1000,
  api: (process.env.MONITOR_API_URL || `http://localhost:${config.port}`).replace(/\/$/, ''),
  site: (process.env.MONITOR_SITE_URL ?? site).replace(/\/$/, ''),
  gate: (process.env.MONITOR_PUBLIC_API_URL ?? config.publicUrl).replace(/\/$/, ''),
  calls: (process.env.MONITOR_CALLS_URL ?? config.livekit.url.replace(/^ws/, 'http')).replace(/\/$/, ''),
  stateFile: process.env.MONITOR_STATE || './data/monitor.json',
  /** What was done from the admin's app Server (deploy/control.py writes it, the API cannot). */
  doorFile: join(config.controlDir, 'state', 'state.json'),
  sealedFile: process.env.MONITOR_SEALED || join(dirname(process.env.MONITOR_STATE || './data/monitor.json'), 'sealed.json'),
  /** Alert when less than this share of the disk is free. */
  diskMinFree: num('MONITOR_DISK_MIN_FREE', 8) / 100,
  /** Alert when a certificate has fewer days left. Certbot renews at 30, so this means renewal is failing. */
  certDays: num('MONITOR_CERT_DAYS', 10),
};

interface Sub { endpoint: string; p256dh: string; auth: string }
/** `attackAt`: when an alert about attacks went out last. */
/** `log`: the last times a part went down or came back, for the admin's pages (backend.ts). */
interface Saved { state: State; subs: Sub[]; at: number; attackAt?: number; log?: { at: number; code: Code; down: boolean }[]; /** Until when actions of the app Server were told. */ doneAt?: number }

const LOG_MAX = 30;
const within = <T>(ms: number, p: Promise<T>): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms).unref())]);
const why = (e: unknown) => String((e as any)?.cause?.code ?? (e as any)?.code ?? (e as any)?.message ?? e).slice(0, 80);
const log = (msg: string, more: object = {}) => process.stdout.write(JSON.stringify({ time: new Date().toISOString(), msg, ...more }) + '\n');

function load(): Saved {
  try {
    const s = JSON.parse(readFileSync(cfg.stateFile, 'utf8')) as Saved;
    if (s && s.state && Array.isArray(s.subs)) {
      // The file is ours, but what it holds is still checked like anything read from outside the process.
      const subs = s.subs.filter((x) => x && typeof x.endpoint === 'string' && typeof x.p256dh === 'string' && typeof x.auth === 'string' && isPushEndpoint(x.endpoint));
      return { state: { ...emptyState(), ...s.state }, subs, at: s.at ?? 0, attackAt: Number(s.attackAt) || 0, log: Array.isArray(s.log) ? s.log.slice(-LOG_MAX) : [], doneAt: Number(s.doneAt) || undefined };
    }
  } catch { /* first run */ }
  return { state: emptyState(), subs: [], at: 0 };
}

function save(s: Saved): void {
  try {
    mkdirSync(dirname(cfg.stateFile), { recursive: true });
    writeFileSync(cfg.stateFile + '.tmp', JSON.stringify(s), { mode: 0o600 });
    renameSync(cfg.stateFile + '.tmp', cfg.stateFile);
  } catch (e) { log('cannot write the state file', { err: why(e) }); }
}

/**
 * For API nodes that cannot read these two files (nodes on other servers): the parts of the picture, and the sealed
 * alerts, in the shared store. Never the push addresses. Not reachable now: said again in the next round.
 */
async function tellNodes(s: Saved): Promise<void> {
  await setJson('monitor:picture', { at: s.at, state: { parts: s.state.parts }, log: s.log }, 10 * 60_000);
  let sealed: { until?: number };
  try { sealed = JSON.parse(readFileSync(cfg.sealedFile, 'utf8')); } catch { return; }
  const left = Number(sealed.until) - Date.now();
  if (left > 0) await setJson('monitor:sealed', sealed, left);
}

// ---------- checks ----------

async function get(url: string): Promise<{ status: number; text: string }> {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'manual', headers: { 'user-agent': 'capetown-monitor' } });
  return { status: r.status, text: (await r.text()).slice(0, 2000) };
}

/** A check that never throws: any error is a failed check with a short reason. */
async function check(code: Code, fn: () => Promise<string | void>): Promise<Result> {
  try {
    const bad = await fn();
    return bad ? { code, ok: false, note: bad } : { code, ok: true };
  } catch (e) { return { code, ok: false, note: why(e) }; }
}

let redis: Redis | null = null;
function redisClient(): Redis {
  if (!redis) {
    redis = new Redis(config.redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1, connectTimeout: 5000 });
    redis.on('error', () => {});
  }
  return redis;
}

/** Days until the certificate the host presents on 443 runs out. Fails when it is not valid for the host. */
function certDaysLeft(host: string): Promise<number> {
  return new Promise((ok, no) => {
    const s = connect({ host, port: 443, servername: host, timeout: 8000 }, () => {
      const to = Date.parse(s.getPeerCertificate().valid_to);
      s.end();
      Number.isFinite(to) ? ok((to - Date.now()) / 86_400_000) : no(new Error('no certificate'));
    });
    s.on('timeout', () => s.destroy(new Error('timeout')));
    s.on('error', no);
  });
}

let certAt = 0;
let certLast: Result = { code: 'cert', ok: true };

async function runChecks(state: State, now: number): Promise<Result[]> {
  let apiStart: number | null = null;
  const jobs: Promise<Result>[] = [
    check('api', async () => {
      const r = await get(`${cfg.api}/health`);
      if (r.status !== 200) return `answer ${r.status}`;
      const since = Number(JSON.parse(r.text).since);
      if (Number.isFinite(since)) apiStart = since;
    }),
    check('db', async () => { await within(5000, pool.query('SELECT 1')); }),
    check('disk', async () => {
      const d = statfsSync(dirname(cfg.stateFile));
      const free = Number(d.bavail) / Number(d.blocks);
      if (free < cfg.diskMinFree) return `${Math.round(free * 100)}% free`;
    }),
    // The copy of the uploaded files on another server (deploy/mirror). Without a mirror there is no row and nothing to report.
    check('mirror', async () => {
      const r = (await within(5000, pool.query('SELECT extract(epoch FROM now() - at)::int AS age, note FROM file_mirror WHERE id = 1'))).rows[0];
      if (r?.note) return r.note;
      if (r && r.age > 1800) return `nothing heard for ${Math.floor(r.age / 60)} minutes`;
      // Every data node has rows of its own (table services); the first one is the row above as well. A node that was
      // told to take nothing new, or no copies of the database, is not late; but one left off for a day is a copy less.
      const more = (await within(5000, pool.query(
        `SELECT server, kind, note, extract(epoch FROM now() - at)::int AS age FROM services
          WHERE kind IN ('mirror', 'dbcopy') AND state <> 'off' AND (note <> '' OR at < now() - interval '30 minutes') ORDER BY server, kind LIMIT 1`,
      )).catch(() => ({ rows: [] }))).rows[0];
      const off = (await within(5000, pool.query(
        `SELECT server, ((extract(epoch FROM now())::bigint - (facts->>'offSince')::bigint) / 3600)::int AS hours FROM services
          WHERE kind = 'mirror' AND state = 'off' AND facts->>'offSince' ~ '^[0-9]{1,12}$' AND (facts->>'offSince')::bigint < extract(epoch FROM now())::bigint - 86400 ORDER BY server LIMIT 1`,
      )).catch(() => ({ rows: [] }))).rows[0];
      if (off && !more) return `${off.server}: takes nothing new for ${off.hours} hours`;
      if (more) return `${more.server}: ${more.note || `${more.kind === 'dbcopy' ? 'no copy of the database' : 'nothing heard'} for ${Math.floor(more.age / 60)} minutes`}`.slice(0, 200);
    }),
  ];
  if (cfg.gate) jobs.push(check('gate', async () => { const r = await get(`${cfg.gate}/health`); if (r.status !== 200) return `answer ${r.status}`; }));
  if (cfg.site) jobs.push(check('site', async () => {
    const r = await get(`${cfg.site}/version.json`);
    if (r.status !== 200) return `answer ${r.status}`;
    if (!JSON.parse(r.text).version) return 'no version';
  }));
  if (cfg.calls) jobs.push(check('calls', async () => { const r = await get(`${cfg.calls}/`); if (r.status !== 200) return `answer ${r.status}`; }));
  if (config.redisUrl) jobs.push(check('redis', async () => {
    const r = redisClient();
    if (r.status !== 'ready') await within(5000, once(r, 'ready'));
    await within(5000, r.ping());
  }));
  const results = await Promise.all(jobs);
  results.push(noteApiStart(state, apiStart, now));
  // Certificates change slowly: once an hour is plenty.
  if (now - certAt > 3_600_000) {
    certAt = now;
    const hosts = [...new Set([cfg.site, cfg.gate, cfg.calls].filter((u) => u.startsWith('https://')).map((u) => new URL(u).hostname))];
    certLast = await check('cert', async () => {
      const bad: string[] = [];
      for (const h of hosts) {
        try { const d = await certDaysLeft(h); if (d < cfg.certDays) bad.push(`${h}: ${Math.floor(d)} days left`); } catch (e) { bad.push(`${h}: ${why(e)}`); }
      }
      if (bad.length) return bad.join('; ');
    });
  }
  results.push(certLast);
  return results;
}

// ---------- sending ----------

const pushOn = Boolean(config.vapid.publicKey && config.vapid.privateKey);

/** Subscriptions the push service said are no longer there. The API removes the rows; until then they are skipped here. */
const gone = new Set<string>();

/** The official account's approved devices that have notifications on. Kept from the last time the database answered. */
async function recipients(saved: Saved): Promise<Sub[]> {
  try {
    const { rows } = await within(5000, pool.query(
      `SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN devices d ON d.id=p.device_id JOIN users u ON u.id=d.user_id
        WHERE u.official AND d.cert IS NOT NULL AND d.revoked_at IS NULL`));
    saved.subs = rows.filter((r) => isPushEndpoint(r.endpoint));
  } catch { /* database down: use what we remembered */ }
  return saved.subs.filter((s) => !gone.has(s.endpoint));
}

/** Sends one payload to every recipient; returns how many push services took it. */
async function send(saved: Saved, payload: object): Promise<{ to: number; sent: number }> {
  const subs = await recipients(saved);
  if (!pushOn) return { to: subs.length, sent: 0 };
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        vapidDetails: { subject: config.vapid.subject, publicKey: config.vapid.publicKey, privateKey: config.vapid.privateKey },
        TTL: 6 * 3600,
        urgency: 'high',
        timeout: 10_000,
      });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) gone.add(s.endpoint);
      log('push not taken', { status: e?.statusCode ?? null, err: e?.statusCode ? undefined : why(e) });
    }
  }));
  return { to: subs.length, sent };
}

// ---------- sealed alerts for the check from outside ----------

/**
 * When this whole machine is down nothing here can send. So, ahead of time, the monitor makes finished push
 * requests for the few things a check from outside can find, and the API hands them to that check
 * (GET /monitor/sealed, token needed). Each is encrypted to one device and signed for the push service already:
 * the holder can send it as it is and cannot change what it says or send anything else. The signature lasts
 * 12 hours, so they are made anew every 3 hours and whenever the devices change.
 */
const SEALED = {
  server_down: { t: 'alert', out: 1, d: ['server'], u: [] },
  server_up: { t: 'alert', out: 1, d: [], u: ['server'] },
  api_down: { t: 'alert', out: 1, d: ['gate'], u: [] },
  api_up: { t: 'alert', out: 1, d: [], u: ['gate'] },
  watch: { t: 'alert', out: 1, d: ['watch'], u: [] },
};
const SEAL_EVERY = 3 * 3_600_000, SEAL_LIFE = 12 * 3_600_000;
let sealLooked = 0, sealedAt = 0, sealedFor = '';

async function seal(saved: Saved, now: number): Promise<void> {
  if (!pushOn || now - sealLooked < 5 * 60_000) return;
  sealLooked = now;
  const subs = await recipients(saved);
  const who = subs.map((s) => s.endpoint).sort().join('\n');
  if (now - sealedAt < SEAL_EVERY && who === sealedFor) return;
  const make = (payload: object) => subs.map((s) => {
    const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
      vapidDetails: { subject: config.vapid.subject, publicKey: config.vapid.publicKey, privateKey: config.vapid.privateKey },
      TTL: 6 * 3600,
      urgency: 'high',
    });
    return { endpoint: r.endpoint, headers: r.headers, body: Buffer.from(r.body as Buffer).toString('base64') };
  });
  try {
    const kinds = Object.fromEntries(Object.entries(SEALED).map(([k, payload]) => [k, make(payload)]));
    const bundle = { v: 1, made: now, until: now + SEAL_LIFE - 30 * 60_000, ...kinds };
    mkdirSync(dirname(cfg.sealedFile), { recursive: true });
    writeFileSync(cfg.sealedFile + '.tmp', JSON.stringify(bundle), { mode: 0o600 });
    renameSync(cfg.sealedFile + '.tmp', cfg.sealedFile);
    sealedAt = now;
    sealedFor = who;
    log('sealed alerts made for the check from outside', { devices: subs.length });
  } catch (e) { log('cannot make the sealed alerts', { err: why(e) }); }
}

// ---------- attacks ----------

/**
 * Far more refused requests in the last hour than usual (attacks.ts keeps the sums): one push with the number and no
 * address, at most one in six hours. Not a part that is down, so it is apart from the rest.
 */
const ATTACK_GAP = 6 * 3_600_000;
let attackLooked = 0;
async function attacks(saved: Saved, now: number): Promise<void> {
  if (now - attackLooked < 5 * 60_000 || now - (saved.attackAt ?? 0) < ATTACK_GAP) return;
  attackLooked = now;
  // The hour before this one counts in full, this one as far as it goes.
  const { rows } = await within(5000, pool.query(
    `SELECT coalesce(max(s) FILTER (WHERE hour >= date_trunc('hour', now()) - interval '1 hour'), 0) AS n,
            coalesce(sum(s) FILTER (WHERE hour < date_trunc('hour', now()) - interval '1 hour'), 0) / 168 AS usual
       FROM (SELECT hour, sum(n) AS s FROM attack_sums WHERE hour >= date_trunc('hour', now()) - interval '169 hours' AND ${ATTACK_SQL} GROUP BY hour) x`));
  const n = Number(rows[0].n);
  if (!isWave(n, Number(rows[0].usual))) return;
  const r = await send(saved, { t: 'alert', attack: n });
  log('attack alert', { refused: n, devices: r.to, sent: r.sent });
  if (r.sent) saved.attackAt = now;
}

// ---------- what was done from the app Server ----------

/**
 * One push for the actions since the last look, whoever asked for them: whoever took the API over could ask without a
 * passkey and without a line in the staff log, and this is how it is noticed. The file is written by the service on
 * the machine and is read-only here. Asks over the limit are left out: the ones before them were told.
 */
async function actions(saved: Saved): Promise<void> {
  let done: { do: string; to: string; how: string; ended: number }[];
  try { done = JSON.parse(readFileSync(cfg.doorFile, 'utf8')).done; } catch { return; }
  if (!Array.isArray(done)) return;
  const fresh = done.filter((d) => d && Number(d.ended) > (saved.doneAt ?? 0) && d.how !== 'limit');
  const newest = Math.max(saved.doneAt ?? 0, ...fresh.map((d) => Number(d.ended)));
  // The first look ever: what is there already is old.
  if (saved.doneAt !== undefined && fresh.length) {
    const r = await send(saved, { t: 'alert', did: fresh.slice(0, 5).map((d) => ({ do: String(d.do), to: String(d.to), ok: d.how === 'ok' })), more: Math.max(0, fresh.length - 5) || undefined });
    log('actions told', { actions: fresh.length, devices: r.to, sent: r.sent });
    if (r.to > 0 && r.sent === 0) return;
  }
  saved.doneAt = newest || 1;
}

// ---------- commands ----------

async function round(saved: Saved): Promise<void> {
  const now = Date.now();
  const before = Object.fromEntries(CODES.map((c) => [c, saved.state.parts[c]?.down ?? false]));
  const results = await runChecks(saved.state, now);
  const undo = { told: saved.state.told, sent: [...saved.state.sent], reminders: saved.state.reminders };
  const alert: Alert | null = step(saved.state, results, now);
  for (const c of CODES) {
    const is = saved.state.parts[c]?.down ?? false;
    if (before[c] !== is) saved.log = [...(saved.log ?? []), { at: now, code: c, down: is }].slice(-LOG_MAX);
    if (before[c] !== is) log(is ? 'down' : 'up again', { part: c, note: saved.state.parts[c]?.note });
  }
  if (alert) {
    const r = await send(saved, { t: 'alert', d: alert.d, u: alert.u });
    log('alert', { down: alert.d, upAgain: alert.u, devices: r.to, sent: r.sent, push: pushOn ? 'on' : 'off (no VAPID keys)' });
    // Nobody got it although somebody should have: it stays untold and is tried again after the shortest gap
    // between alerts (the time of this try is kept), without using up the hourly limit.
    if (r.to > 0 && r.sent === 0) Object.assign(saved.state, undo);
  }
  await actions(saved).catch((e) => log('actions not told', { err: why(e) }));
  await attacks(saved, now).catch(() => { /* the database is down: that alert is on its way */ });
  await seal(saved, now);
  saved.at = now;
  save(saved);
  await tellNodes(saved).catch(() => {});
}

const NAMES: Record<Code, string> = {
  api: 'API', loop: 'API restarts', gate: 'API from the internet side', site: 'Website', db: 'Database', redis: 'Redis',
  calls: 'Calls (LiveKit)', disk: 'Disk space', cert: 'Certificates', mirror: 'Mirror of the files',
};

async function status(): Promise<number> {
  const saved = load();
  const say = (s = '') => process.stdout.write(s + '\n');
  const results = await runChecks(structuredClone(saved.state), Date.now());
  say('Checked just now:');
  for (const r of results) say(`  ${r.ok ? 'OK  ' : 'FAIL'}  ${NAMES[r.code]}${r.note ? `  (${r.note})` : ''}`);
  const down = CODES.filter((c) => saved.state.parts[c]?.down);
  say();
  say(saved.at ? `The running monitor last checked ${Math.round((Date.now() - saved.at) / 1000)} s ago.` : 'The running monitor has not written anything yet.');
  say(down.length ? `It counts as not working: ${down.map((c) => NAMES[c]).join(', ')}.` : 'It counts everything as working.');
  say(saved.state.lastAt ? `Last alert: ${new Date(saved.state.lastAt).toISOString()}.` : 'No alert sent so far.');
  const subs = await recipients(saved);
  say();
  if (!pushOn) say('Alerts are OFF: the server has no VAPID keys.');
  else if (!subs.length) say('Alerts have NOBODY to go to: no approved device of the official account has notifications on.');
  else say(`Alerts go to ${subs.length} device(s) of the official account.`);
  return results.every((r) => r.ok) ? 0 : 1;
}

async function test(): Promise<number> {
  const saved = load();
  const r = await send(saved, { t: 'alert', test: 1 });
  process.stdout.write(!pushOn ? 'Alerts are off: the server has no VAPID keys.\n'
    : !r.to ? 'Nobody to send to: no approved device of the official account has notifications on.\n'
    : `Test alert: ${r.sent} of ${r.to} device(s) of the official account took it.\n`);
  return r.to > 0 && r.sent === r.to ? 0 : 1;
}

const cmd = process.argv[2] ?? 'run';
if (cmd === 'status' || cmd === 'test') {
  const code = await (cmd === 'status' ? status() : test()).catch((e) => { process.stderr.write(`Error: ${why(e)}\n`); return 1; });
  (redis as Redis | null)?.disconnect();
  await pool.end().catch(() => {});
  process.exit(code);
} else if (cmd === 'run') {
  // The pool reports a lost idle connection as an 'error' event; without a listener that would end the process.
  pool.on('error', () => {});
  process.on('unhandledRejection', (e) => log('unhandled error; the monitor keeps running', { err: why(e) }));
  process.on('uncaughtException', (e) => log('unhandled error; the monitor keeps running', { err: why(e) }));
  process.on('SIGTERM', () => process.exit(0));
  startShared();
  const saved = load();
  log('monitor started', { everySeconds: cfg.intervalMs / 1000, api: cfg.api, site: cfg.site, gate: cfg.gate, calls: cfg.calls, push: pushOn ? 'on' : 'off (no VAPID keys)' });
  let busy = false;
  const tick = () => {
    if (busy) return;
    busy = true;
    round(saved).catch((e) => log('round failed', { err: why(e) })).finally(() => { busy = false; });
  };
  tick();
  setInterval(tick, cfg.intervalMs);
} else {
  process.stdout.write('usage: monitor [run] | status | test\n');
  process.exit(2);
}

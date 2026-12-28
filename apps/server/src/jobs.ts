// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Housekeeping jobs (expired sessions, old ciphertext, attachments, reports): each run is recorded, so a job
 * that keeps failing is seen instead of passing silently.
 *
 * What is kept and logged per job: its name, when it last succeeded, how many times in a row it failed, and how
 * many items were still overdue after the last run. Never an id, a text, a file name or a link.
 */
export interface JobLog { info: (o: object, msg: string) => void; warn: (o: object, msg: string) => void; error: (o: object, msg: string) => void }

/**
 * With several API nodes on one database a job runs once per interval, on whichever node comes first; the others
 * learn from the database how that run ended, so "late" means the same on every node. index.ts gives this (table
 * job_runs); without it, as in the tests of this file, every process runs its own jobs.
 */
export interface Turns {
  /** True when this node takes the run that is due now; false when another node took it within the interval. */
  take: (name: string, everyMs: number) => Promise<boolean>;
  done: (name: string, overdue: number) => Promise<void>;
  last: (name: string) => Promise<{ okAt: number | null; overdue: number } | null>;
}

interface Job {
  name: string;
  everyMs: number;
  /** Does the work. May return how many items are still overdue afterwards (0 when all is in order). */
  run: () => Promise<number | void>;
  lastOk: number | null;
  lastTry: number | null;
  failsInRow: number;
  overdue: number;
}

const jobs = new Map<string, Job>();
const started = Date.now();
/** A job is late when it has not succeeded for this many of its own intervals. */
const LATE_AFTER = 3;
/** Tries within one cycle before the cycle counts as failed. */
const TRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms).unref());

async function cycle(j: Job, log: JobLog, retryMs: number, turns?: Turns): Promise<void> {
  if (turns) {
    // Should the database not answer here, the job is tried by this node anyway: its own failure is then recorded.
    const mine = await turns.take(j.name, j.everyMs).catch(() => true);
    if (!mine) {
      const l = await turns.last(j.name).catch(() => null);
      if (l) { if (l.okAt) j.lastOk = Math.max(j.lastOk ?? 0, l.okAt); j.overdue = l.overdue; }
      return;
    }
  }
  j.lastTry = Date.now();
  let err = '';
  for (let i = 0; i < TRIES; i++) {
    try {
      j.overdue = Number((await j.run()) ?? 0);
      const caughtUp = j.failsInRow > 0;
      j.lastOk = Date.now();
      j.failsInRow = 0;
      await turns?.done(j.name, j.overdue).catch(() => {});
      if (j.overdue > 0) log.warn({ job: j.name, overdue: j.overdue }, 'cleanup ran but items past their deadline remain');
      else if (caughtUp) log.info({ job: j.name }, 'cleanup caught up after earlier failures');
      return;
    } catch (e: any) {
      // Only the kind of error: a database or file message can carry a value.
      err = String(e?.code ?? e?.name ?? 'error');
      if (i < TRIES - 1) await sleep(retryMs * (i + 1));
    }
  }
  j.failsInRow++;
  const late = isLate(j);
  (late ? log.error : log.warn).call(log, { job: j.name, failsInRow: j.failsInRow, err, lastOk: j.lastOk ? new Date(j.lastOk).toISOString() : null },
    late ? 'ALERT cleanup missed its deadline' : 'cleanup failed; it runs again at the next interval');
}

function isLate(j: Job, now = Date.now()): boolean {
  return now - (j.lastOk ?? started) > LATE_AFTER * j.everyMs;
}

/**
 * Registers a job: first run shortly after start (a server that is restarted often must still clean up), then at
 * its interval. Returns a function that runs one cycle now, for tests.
 */
export function schedule(name: string, everyMs: number, run: Job['run'], log: JobLog, opts: { firstMs?: number; retryMs?: number; timers?: boolean; turns?: Turns } = {}): () => Promise<void> {
  const j: Job = { name, everyMs, run, lastOk: null, lastTry: null, failsInRow: 0, overdue: 0 };
  jobs.set(name, j);
  const go = () => cycle(j, log, opts.retryMs ?? 5_000, opts.turns);
  if (opts.timers !== false) {
    // On a timer, outside any request: nothing may be thrown from here.
    const safe = () => { go().catch(() => {}); };
    setTimeout(safe, opts.firstMs ?? 60_000).unref();
    setInterval(safe, everyMs).unref();
  }
  return go;
}

/** For /health and the server check: "ok", or "late" when a job missed its deadline or left overdue items. No details. */
export function cleanupState(now = Date.now()): 'ok' | 'late' {
  for (const j of jobs.values()) if (isLate(j, now) || j.overdue > 0) return 'late';
  return 'ok';
}

/** Names and times only, for the log line at start-up and for tests. */
export function jobReport(): { name: string; lastOk: string | null; failsInRow: number; overdue: number }[] {
  return [...jobs.values()].map((j) => ({ name: j.name, lastOk: j.lastOk ? new Date(j.lastOk).toISOString() : null, failsInRow: j.failsInRow, overdue: j.overdue }));
}

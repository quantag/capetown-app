// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * The deciding part of the server monitor (monitor.ts runs the checks and sends): which results count as an
 * outage, when an alert goes out and when it does not. No input or output here, so every rule can be tested.
 *
 * An alert names parts of the service by code only. The app's service worker owns the words for each code, so
 * whoever can send pushes still cannot put a text of their own on anybody's screen.
 */

/** What can be reported. The service worker (apps/web/public/sw.js, ALERT_PARTS) has a text for each. */
export const CODES = ['api', 'loop', 'gate', 'site', 'db', 'redis', 'calls', 'disk', 'cert', 'mirror'] as const;
export type Code = (typeof CODES)[number];

export interface Result {
  code: Code;
  ok: boolean;
  /** For the monitor's own log and `status` only; never sent. */
  note?: string;
}

interface Part {
  /** Counted as not working (after enough failed checks in a row). */
  down: boolean;
  fails: number;
  oks: number;
  /** When it went down, or came back. */
  since: number;
  note?: string;
}

export interface State {
  parts: Partial<Record<Code, Part>>;
  /** The down list of the last alert that went out, sorted. */
  told: Code[];
  /** When alerts went out in the past hour (for the hourly limit), and when the last one did. */
  sent: number[];
  lastAt: number;
  /** Reminders sent for the outage that is going on. */
  reminders: number;
  /** Start times the API reported lately: a new one is a restart. */
  apiStart: number | null;
  restarts: number[];
}

export const emptyState = (): State => ({ parts: {}, told: [], sent: [], lastAt: 0, reminders: 0, apiStart: null, restarts: [] });

export interface Rules {
  /** Failed checks in a row before a part counts as down. */
  failAfter: number;
  /** Good checks in a row before it counts as working again. */
  okAfter: number;
  /** Shortest time between two alerts. */
  minGapMs: number;
  /** Most alerts in any hour, whatever happens. */
  maxPerHour: number;
  /** While something stays down: first reminder after this long, each later one after twice the time before. */
  remindMs: number;
  remindMaxMs: number;
  /** This many API restarts within the window is a restart loop. */
  loopRestarts: number;
  loopWindowMs: number;
}

export const RULES: Rules = {
  failAfter: 2,
  okAfter: 4,
  minGapMs: 60_000,
  maxPerHour: 6,
  remindMs: 30 * 60_000,
  remindMaxMs: 4 * 3_600_000,
  loopRestarts: 3,
  loopWindowMs: 10 * 60_000,
};

export interface Alert {
  /** Not working now. */
  d: Code[];
  /** Working again since the alert before. */
  u: Code[];
}

/**
 * Notes the API's start time from its health answer and says whether it is in a restart loop. A process that is
 * restarted over and over answers its health check much of the time, so "does it answer" alone misses it.
 */
export function noteApiStart(state: State, start: number | null, now: number, rules: Rules = RULES): Result {
  if (start !== null && state.apiStart !== null && start !== state.apiStart) state.restarts.push(now);
  if (start !== null) state.apiStart = start;
  state.restarts = state.restarts.filter((t) => now - t < rules.loopWindowMs);
  const n = state.restarts.length;
  return { code: 'loop', ok: n < rules.loopRestarts, note: n ? `${n} restart(s) in the last ${Math.round(rules.loopWindowMs / 60_000)} min` : undefined };
}

/**
 * Takes one round of check results and returns the alert to send now, or null.
 * One alert carries the whole picture, so an outage of several parts is one notification, and a part that goes
 * up and down does not send one each time: there is a shortest gap, an hourly limit, and nothing is sent when
 * the picture is the same as in the alert before (reminders aside).
 */
export function step(state: State, results: Result[], now: number, rules: Rules = RULES): Alert | null {
  for (const r of results) {
    const p = (state.parts[r.code] ??= { down: false, fails: 0, oks: 0, since: now });
    p.note = r.note;
    if (r.ok) {
      p.oks++;
      p.fails = 0;
      if (p.down && p.oks >= rules.okAfter) { p.down = false; p.since = now; }
    } else {
      p.fails++;
      p.oks = 0;
      if (!p.down && p.fails >= rules.failAfter) { p.down = true; p.since = now; }
    }
  }
  const down = CODES.filter((c) => state.parts[c]?.down);
  state.sent = state.sent.filter((t) => now - t < 3_600_000);
  const last = state.lastAt;
  const changed = down.join() !== state.told.join();
  let due = changed;
  if (!changed && down.length) {
    const wait = Math.min(rules.remindMs * 2 ** state.reminders, rules.remindMaxMs);
    due = now - last >= wait;
  }
  if (!due) return null;
  if (now - last < rules.minGapMs || state.sent.length >= rules.maxPerHour) return null;
  const alert: Alert = { d: down, u: state.told.filter((c) => !down.includes(c)) };
  state.reminders = changed ? 0 : state.reminders + 1;
  state.told = down;
  state.sent.push(now);
  state.lastAt = now;
  return alert;
}

/** Whether an hour's refused requests are worth an alert: ten times the usual hour, and never under a thousand. */
export const isWave = (n: number, usual: number): boolean => n >= 1000 && n > 10 * usual;

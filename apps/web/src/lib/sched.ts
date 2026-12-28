// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * What a scheduled call is, apart from the engine: the Calendar reads it on the public pages too, where no engine is.
 * lib/engine.ts hands these on under the same names.
 */
/** A scheduled call. `when` is an instant (UTC milliseconds); every reader sees it in their own time zone. */
export interface Sched { when: number; /** How long it is planned to take, in minutes. */ mins?: number; video: boolean; topic?: string; cancelled?: boolean; changed?: number; rsvp: Record<string, boolean> }
export const SCHED_TOPIC_MAX = 120;
/** Without a planned length, as older versions send it, a call counts as half an hour in the calendar. */
export const SCHED_MINS = 30;
/** People may be late or talk longer: Join stays for an hour at least. */
export const schedOver = (sc: Sched, now = Date.now()) => now > sc.when + Math.max(60, sc.mins ?? 0) * 60_000;
/** Join is offered from 5 minutes before the time until an hour after it. */
export const schedJoinable = (sc: Sched, now = Date.now()) => !sc.cancelled && now >= sc.when - 5 * 60_000 && !schedOver(sc, now);
export const schedUpcoming = (sc: Sched, now = Date.now()) => !sc.cancelled && !schedOver(sc, now);

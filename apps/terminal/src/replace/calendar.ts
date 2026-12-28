// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/calendar/store.ts. The terminal has no calendar: it keeps nothing of what the
// person's other devices send about theirs, sends nothing and answers no question about it.
import type { CalEvent } from '../../../web/src/lib/calendar/dates';
import type { CalendarWire } from '../../../web/src/lib/calendar/store';

export type { CalendarWire };
export const onCalendar = (_l: () => void): (() => void) => () => {};
export const loadCalendar = async (): Promise<void> => {};
export const calendarEvents = (): CalEvent[] => [];
export const calendarQuestion = async (): Promise<CalendarWire> => ({ t: 'calendar' });
export const receiveCalendar = async (_w: CalendarWire): Promise<{ changed: boolean; answer: boolean }> => ({ changed: false, answer: false });
export const outgoingCalendar = async (_all: boolean): Promise<{ pieces: CalendarWire[]; done: () => Promise<void> } | null> => null;
/** The account leaves this device: only the erasing itself is left to do. */
export const forgetCalendar = (erase: () => Promise<void>): Promise<void> => erase();

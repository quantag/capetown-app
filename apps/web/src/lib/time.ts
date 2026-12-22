// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Times are written the 24-hour way everywhere (22:31, never 10:31 PM), whatever the device's language says.
 * Dates keep the device's own form.
 */
export const H24 = { hourCycle: 'h23' } as const;

/** 22:31 */
export const clock = (ms: number | string | Date): string => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...H24 });

/** The date in the device's form, then the time: "22 Dec 2026, 22:31". */
export const dateTime = (ms: number | string | Date): string => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', ...H24 });
